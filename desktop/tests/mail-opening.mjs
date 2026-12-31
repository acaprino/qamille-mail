// Delayed provider responses exercise the real UI with synthetic mail only.
import { chromium, expect } from '@playwright/test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { openAllGroups } from './support/groups.mjs';

const port = 28151;
const url = `http://127.0.0.1:${port}`;
const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', String(port), '--strictPort'], {
  cwd: path.resolve(import.meta.dirname, '..'), windowsHide: true, stdio: 'pipe',
});
let output = '';
server.stdout.on('data', data => output += data);
server.stderr.on('data', data => output += data);
let browser;
try {
  for (let i = 0; i < 60; i++) {
    if (server.exitCode != null) throw new Error(output);
    try { if ((await fetch(url)).ok) break; } catch {}
    if (i === 59) throw new Error(`Preview did not start: ${output}`);
    await new Promise(resolve => setTimeout(resolve, 200));
  }
  browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--force-prefers-reduced-motion'] });
  const page = await browser.newPage({ locale: 'en-US', viewport: { width: 1440, height: 1000 } });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(() => {
    localStorage.setItem('qamille:mail-display', 'threads');
    window.mailReads = [];
    window.mailPrefetches = [];
    window.mailGates = new Map();
    window.delayMail = false;
  });
  await page.route(/\/src\/lib\/preview\.ts(?:\?|$)/, async route => {
    const response = await route.fetch();
    const source = await response.text();
    assert.match(source, /export async function previewCommand\(/);
    await route.fulfill({ response, body: source.replace('export async function previewCommand(', 'async function originalPreviewCommand(') + `
      export async function previewCommand(command, args = {}) {
        if (command === 'prefetch_mail') { window.mailPrefetches.push(args.request); return; }
        if (window.delayMail && (command === 'read_mail' || command === 'read_mail_thread')) {
          window.mailReads.push([command, args.id]);
          await new Promise((resolve, reject) => window.mailGates.set(command + ':' + args.id, { resolve, reject }));
        }
        return originalPreviewCommand(command, args);
      }
    ` });
  });
  await page.goto(url);
  await expect(page.locator('.message-body')).toBeVisible();
  const rows = page.locator('.mail-row');
  const ids = await page.evaluate(async () => (await (await import('/src/lib/api.ts')).call('list_mail', { query: { folder: 'Inbox', search: '', offset: 0, limit: 60, threads: true } })).items.map(item => item.id));
  assert.ok(ids.length >= 4);
  const idAt = async index => {
    const text = await rows.nth(index).locator('.mail-subject-text').innerText();
    return page.evaluate(async subject => (await (await import('/src/lib/api.ts')).call('list_mail', { query: { folder: 'Inbox', search: '', offset: 0, limit: 60, threads: true } })).items.find(item => item.subject === subject.trim()).id, text);
  };
  // Two rows that are not the message open at the start (the first one that asks to be read, which need not be row 0):
  // opening them has to wait for a read.
  const open = await rows.evaluateAll((nodes) => nodes.findIndex((node) => node.classList.contains('selected')));
  const [one, two] = [0, 1, 2, 3].filter((index) => index !== open);
  const first = await idAt(one);
  const second = await idAt(two);
  // PU01: the rows beside the open one, and no others, also with the pointer or the focus on another row.
  const beside = [];
  for (const index of [open + 1, open - 1]) if (index >= 0 && index < await rows.count()) beside.push(await idAt(index));
  const asked = () => page.evaluate(() => window.mailPrefetches.map(({ generation, rows }) => ({ generation, ids: rows.map(row => row.id) })));
  await expect.poll(async () => (await asked()).at(-1)?.ids.toSorted(), { timeout: 1500 }).toEqual(beside.toSorted());
  const requests = (await asked()).length;
  for (const index of [one, two]) {
    await rows.nth(index).locator('[data-mail-open]').hover();
    await page.waitForTimeout(200);
  }
  assert.equal((await asked()).length, requests, 'The pointer over the list prepares nothing');
  const generations = (await asked()).map(({ generation }) => generation);
  assert.ok(generations.every((value, index) => !index || value > generations[index - 1]), 'Each request replaces the one before');
  console.log('PASS The rows beside the open message are prepared; the pointer over the list asks for nothing');
  await page.evaluate(() => { window.delayMail = true; });
  await rows.nth(one).locator('[data-mail-open]').click();
  await expect(rows.nth(one)).toHaveClass(/(^|\s)selected(\s|$)/, { timeout: 1000 });
  const reader = page.getByRole('region', { name: 'Reading pane' });
  await expect(reader).toHaveAttribute('aria-busy', 'true');
  // A message is already open: it stays on screen, with a discreet mark instead of a blank page.
  await expect(reader.getByRole('status', { name: 'Opening message…' })).toBeVisible();
  await expect(page.locator('.message-body')).toBeVisible();
  await expect(page.locator('.reader-empty')).toHaveCount(0);
  await rows.nth(one).locator('[data-mail-open]').click();
  assert.equal(await page.evaluate(id => window.mailReads.filter(([command, value]) => command === 'read_mail' && value === id).length, first), 1, 'Repeated clicks share the pending read');
  await page.evaluate(id => window.mailGates.get('read_mail:' + id).resolve(), first);
  await expect(page.locator('.message-body')).toBeVisible({ timeout: 1000 });
  await expect(reader).toHaveAttribute('aria-busy', 'false');
  console.log('PASS Immediate selection and feedback; message appears without waiting for thread details');

  await rows.nth(two).locator('[data-mail-open]').click();
  await page.getByRole('list', { name: 'Folders' }).getByRole('button', { name: /^Sent\s*\d*$/ }).click();
  await page.evaluate(ids => { for (const id of ids) for (const command of ['read_mail', 'read_mail_thread']) window.mailGates.get(command + ':' + id)?.resolve(); }, [first, second]);
  await expect(page.locator('.message-body')).toHaveCount(0);
  await expect(reader).toHaveAttribute('aria-busy', 'false');
  console.log('PASS Leaving the folder cancels loading and ignores late provider responses');

  // INV-006: opening a message never blanks the reader and reads as read at once. The mock backend
  // is slowed through `window.__previewCommandDelay` (src/lib/preview.ts); a reload gives the
  // fixture back. "Done" then "Undo" within a second is covered in tests/undo.mjs.
  const subjects = {
    a: 'Q4 proposal: can you review by Thursday?',
    b: 'Design review moved to 3 pm',
    c: 'Dinner on Saturday?',
  };
  const heading = (subject) => reader.getByRole('heading', { name: subject, exact: true });
  const row = (subject) => page.locator('.mail-row', { hasText: subject });
  const inboxCount = async (on = page) => {
    const folders = on.locator('[data-slot="sidebar"]');
    // The count is the last word of the row: «Inbox 4».
    const text = await folders.getByRole('button', { name: /^Inbox\s*\d*$/ }).innerText();
    const count = /(\d+)\s*$/.exec(text);
    return count ? Number(count[1]) : 0;
  };
  const calls = (name) =>
    page.evaluate((command) => window.__previewCalls.filter((call) => call === command).length, name);
  const isUnread = async (subject) => (await row(subject).getAttribute('class')).includes('unread');
  const listPasses = () =>
    page.evaluate(() => window.__previewListQueries.filter((query) => query.offset === 0).length);
  // The first message opens by itself and is marked read; its follow-up reload must be over
  // before a step slows the backend down.
  const settle = async (on = page) => {
    let last = -1;
    for (;;) {
      const now = await on.evaluate(() => window.__previewCalls.length);
      if (now === last) return;
      last = now;
      await on.waitForTimeout(250);
    }
  };
  // The reload that follows the backend's answer to the last mail_action has started.
  const reloadedAfterMark = (on = page) =>
    on.evaluate(() => {
      const sent = window.__previewCalls;
      return sent.slice(sent.lastIndexOf('mail_action')).includes('workspace_snapshot');
    });
  const ready = async () => {
    await page.goto(url);
    await expect(heading(subjects.a)).toBeVisible();
    await expect(row(subjects.a)).not.toHaveClass(/unread/);
    await expect(row(subjects.b)).toHaveClass(/unread/);
    // The quiet groups start closed; this test opens messages that live in them.
    await openAllGroups(page);
    await settle();
  };

  // R5/R6: a paused list must not announce an empty folder. Returning to Mail must
  // revalidate the previous message without silently marking it read again.
  await ready();
  const place = (name) => page.locator('[data-slot="toolbar-tabs"]').getByRole('button', { name, exact: true }).click();
  const folders = page.locator('[data-slot="sidebar"]');
  await folders.getByRole('button', { name: /^To do\s*\d*$/ }).click();
  await row(subjects.a).locator('[data-mail-open]').click();
  await expect(heading(subjects.a)).toBeVisible();
  const sentBeforeReturn = await calls('mail_action');
  await place('Contacts');
  await place('Calendar');
  await page.evaluate(() => {
    window.__previewEdit(3, { read: false });
    window.__previewCommandBarrier = {
      list_mail: new Promise(resolve => { window.resumeList = resolve; }),
      read_mail: new Promise(resolve => { window.resumeBody = resolve; }),
    };
  });
  await place('Mail');
  const list = page.locator('.mail-list');
  await expect(list).toHaveAttribute('aria-busy', 'true');
  await expect(list.locator('.list-title')).not.toContainText(/\b0\s+(messages|threads)\b/);
  await page.evaluate(() => window.resumeList());
  await expect(list.getByRole('heading', { name: 'To do' })).toBeVisible();
  await expect(reader).toHaveAttribute('aria-busy', 'true');
  await place('Contacts');
  await place('Mail');
  await expect(reader).toHaveAttribute('aria-busy', 'true');
  await page.evaluate(() => window.resumeBody());
  await expect(heading(subjects.a)).toBeVisible();
  await place('Mail');
  await expect(list.getByRole('heading', { name: 'To do' })).toBeVisible();
  await expect(row(subjects.a)).toHaveClass(/unread/);
  assert.equal(await calls('mail_action'), sentBeforeReturn);
  await place('Contacts');
  await page.evaluate(() => {
    window.__previewEdit(3, { due: null, set_aside: false });
    window.__previewCommandFail = { list_mail: 'Folder unavailable' };
  });
  await place('Mail');
  await expect(list).toContainText('Folder unavailable');
  await expect(list.locator('.list-title')).not.toContainText('0 threads');
  await expect(list).not.toContainText('all caught up');
  await page.evaluate(() => { delete window.__previewCommandFail.list_mail; });
  await list.getByRole('button', { name: 'Retry' }).click();
  await expect(list.locator('.list-title')).toContainText('0 threads');
  await expect(heading(subjects.a)).toHaveCount(0);
  console.log('PASS Mail returns to the validated selection, and a real empty result clears it');

  await ready();
  await place('Contacts');
  await page.evaluate(() => {
    window.__previewCommandBarrier = { read_mail: new Promise(resolve => { window.resumeBody = resolve; }) };
  });
  await place('Mail');
  await expect(reader).toHaveAttribute('aria-busy', 'true');
  await page.getByRole('searchbox', { name: 'Search mail' }).fill('Dinner');
  await expect(row(subjects.a)).toHaveCount(0);
  await expect(row(subjects.c)).toBeVisible();
  await page.evaluate(() => window.resumeBody());
  await settle();
  await expect(heading(subjects.a)).toHaveCount(0);
  console.log('PASS a late reader cannot overwrite a new search');

  // The already visible Q4 message also matches this search. Previously that kept
  // the pending Design review read alive and it replaced Q4 after the results arrived.
  await ready();
  const marksBeforeSearch = await calls('mail_action');
  await page.evaluate(() => {
    window.__previewCommandBarrier = { read_mail: new Promise(resolve => { window.resumeBody = resolve; }) };
  });
  await row(subjects.b).locator('[data-mail-open]').click();
  await expect(reader).toHaveAttribute('aria-busy', 'true');
  const search = page.getByRole('searchbox', { name: 'Search mail' });
  await search.fill('Q4');
  await search.press('Enter');
  await expect(row(subjects.b)).toHaveCount(0);
  await expect(row(subjects.a)).toBeVisible();
  await page.evaluate(() => window.resumeBody());
  await settle();
  await expect(reader).toHaveAttribute('aria-busy', 'false');
  await expect(heading(subjects.a)).toBeVisible();
  assert.equal(await calls('mail_action'), marksBeforeSearch);
  await search.clear();
  await expect(row(subjects.b)).toHaveClass(/unread/);
  console.log('PASS searching supersedes an ordinary pending read even if the previous selection still matches');

  await ready();
  const accounts = page.getByRole('button', { name: /^Account · / });
  await accounts.click();
  await page.getByRole('menuitemradio', { name: /Work/ }).click();
  await search.fill('Dinner');
  await search.press('Enter');
  await list.getByRole('button', { name: /I can’t find it|Partial results/ }).click();
  await page.getByRole('button', { name: 'Search all accounts' }).click();
  await expect(row(subjects.c)).toBeVisible();
  const undoQuery = list.getByRole('button', { name: 'Undo change' });
  await expect(undoQuery).toBeVisible();
  await accounts.click();
  await page.getByRole('menuitemradio', { name: /Personal/ }).click();
  await expect(undoQuery).toHaveCount(0);
  await expect(row(subjects.c)).toBeVisible();
  console.log('PASS changing accounts invalidates the search undo snapshot');

  await ready();
  await place('Contacts');
  await page.evaluate(() => {
    window.__previewCommandBarrier = { read_mail: new Promise(resolve => { window.resumeBody = resolve; }) };
  });
  await place('Mail');
  await expect(reader).toHaveAttribute('aria-busy', 'true');
  await accounts.click();
  await page.getByRole('menuitemradio', { name: /Personal/ }).click();
  await expect(row(subjects.c)).toBeVisible();
  await page.evaluate(() => window.resumeBody());
  await settle();
  await expect(reader).toHaveAttribute('aria-busy', 'false');
  await expect(heading(subjects.a)).toHaveCount(0);
  await expect(row(subjects.a)).toHaveCount(0);
  console.log('PASS a delayed Work message cannot reappear in Personal');

  // Repeat the measured route with a consistent selection. Report wall time through
  // usable content, without treating machine-dependent timings as a universal threshold.
  await ready();
  const laps = [];
  const initialUnread = await inboxCount();
  const initialMarks = await calls('mail_action');
  for (let i = 0; i < 5; i++) {
    for (const name of ['Calendar', 'Contacts', 'Meetings', 'Assistant']) await place(name);
    const start = performance.now();
    await place('Mail');
    await expect(heading(subjects.a)).toBeVisible();
    await expect(reader).toHaveAttribute('aria-busy', 'false');
    await expect(list).toHaveAttribute('aria-busy', 'false');
    laps.push(Math.round(performance.now() - start));
    await expect(row(subjects.a)).toHaveCount(1);
    assert.equal(await inboxCount(), initialUnread);
    assert.equal(await calls('mail_action'), initialMarks);
  }
  console.log('PASS 25 view changes without duplicate mail or unintended read marks. Return times (ms):', laps);

  await ready();
  const before = await inboxCount();
  assert.ok(before >= 3, 'The fixture has several unread messages');
  const marks = await calls('mail_action');
  await page.evaluate(() => (window.__previewCommandDelay = { read_mail: 1000, mail_action: 1000 }));
  await row(subjects.b).locator('[data-mail-open]').click();
  // Neither the message nor its read mark has come back from the backend yet.
  await expect(row(subjects.b)).not.toHaveClass(/unread/, { timeout: 100 });
  await expect.poll(inboxCount, { timeout: 100 }).toBe(before - 1);
  // A reload that reads the backend before it has the mark (a sync, another action) must not undo it.
  const passes = await listPasses();
  await page.evaluate(() => window.dispatchEvent(new Event('preview-workspace-changed')));
  await expect.poll(listPasses).toBeGreaterThan(passes);
  await page.waitForTimeout(150);
  // Read at this very moment: expect() would wait for the row to turn read once the backend answers.
  assert.equal(await isUnread(subjects.b), false, 'A reload during the wait keeps the row read');
  assert.equal(await inboxCount(), before - 1, 'A reload during the wait keeps the counter');
  await expect(heading(subjects.b)).toBeVisible({ timeout: 2000 });
  await expect.poll(() => calls('mail_action')).toBe(marks + 1);
  // The backend answers a second later, and the reload that follows is the one that must not
  // flip anything back.
  await expect.poll(() => reloadedAfterMark()).toBe(true);
  await settle();
  assert.equal(await isUnread(subjects.b), false, 'The backend confirming does not flip the row back');
  assert.equal(await inboxCount(), before - 1, 'The backend confirming does not change the counter');
  // Opening it again changes nothing: not read twice, not counted twice.
  await page.evaluate(() => (window.__previewCommandDelay = {}));
  await row(subjects.c).locator('[data-mail-open]').click();
  await expect(heading(subjects.c)).toBeVisible();
  await row(subjects.b).locator('[data-mail-open]').click();
  await expect(heading(subjects.b)).toBeVisible();
  await settle();
  assert.equal(await calls('mail_action'), marks + 2, 'Only the two unread messages were marked');
  assert.equal(await inboxCount(), before - 2);
  console.log('PASS An unread message reads as read at once and the counter follows, once');

  await ready();
  await page.evaluate(() => {
    window.__fullPage = false;
    const watch = () => {
      const text = document.querySelector('.reader')?.textContent ?? '';
      if (document.querySelector('.reader-empty') || text.includes('Opening message')) window.__fullPage = true;
    };
    new MutationObserver(watch).observe(document.body, { childList: true, subtree: true, characterData: true });
    window.__previewCommandDelay = { read_mail: 1000 };
  });
  const clicked = Date.now();
  await row(subjects.b).locator('[data-mail-open]').click();
  await expect(reader.getByRole('status', { name: 'Opening message…' })).toBeVisible({ timeout: 300 });
  await expect(heading(subjects.a)).toBeVisible();
  await expect(page.locator('.message-body')).toBeVisible();
  await expect(page.locator('.reader-empty')).toHaveCount(0);
  await expect(heading(subjects.b)).toBeVisible({ timeout: 2000 });
  await expect(heading(subjects.a)).toHaveCount(0);
  await expect(reader.getByRole('status', { name: 'Opening message…' })).toHaveCount(0);
  await page.waitForTimeout(Math.max(0, 1200 - (Date.now() - clicked)));
  assert.equal(await page.evaluate(() => window.__fullPage), false, 'The full-page placeholder never showed');
  console.log('PASS The open message stays until the next one arrives; no full-page placeholder');

  await ready();
  const intact = await inboxCount();
  await page.evaluate(() => {
    window.__previewCommandDelay = { mail_action: 800 };
    window.__previewCommandFail = { mail_action: 'Synthetic markAsSeen failure' };
  });
  await row(subjects.b).locator('[data-mail-open]').click();
  await expect(row(subjects.b)).not.toHaveClass(/unread/, { timeout: 500 });
  await expect.poll(inboxCount, { timeout: 500 }).toBe(intact - 1);
  await expect(page.locator('[role="alert"], [data-scope="toast"][data-part="root"]').filter({ hasText: 'Synthetic markAsSeen failure' }).first()).toBeVisible();
  await expect(row(subjects.b)).toHaveClass(/unread/);
  await expect.poll(inboxCount).toBe(intact);
  await expect(heading(subjects.b)).toBeVisible();
  await page.evaluate(() => {
    window.__previewCommandDelay = {};
    window.__previewCommandFail = {};
  });
  console.log('PASS A read mark the backend refuses is taken back, counter included, and reported');

  // A message that cannot be read says so in the reader, keeps its row, and the arrows go on from it.
  const failReads = (message) => page.evaluate((read_mail) => (window.__previewCommandFail = read_mail ? { read_mail } : {}), message);
  const OFFLINE = 'connection error: the network is unreachable';
  const retry = reader.getByRole('button', { name: 'Retry', exact: true });
  const chosen = /(^|\s)selected(\s|$)/;
  await ready();
  const order = (await rows.locator('.mail-subject-text').allInnerTexts()).map((text) => text.trim());
  const after = order[order.indexOf(subjects.b) + 1];
  assert.ok(after, 'a message comes after the one that fails');
  const stillUnread = await inboxCount();
  await failReads(OFFLINE);
  await row(subjects.b).locator('[data-mail-open]').click();
  await expect(reader.getByRole('alert')).toContainText('Connect to read the message');
  await expect(heading(subjects.b)).toBeVisible();
  await expect(heading(subjects.a)).toHaveCount(0);
  await expect(page.locator('.message-body')).toHaveCount(0);
  await expect(row(subjects.b)).toHaveClass(chosen);
  await expect(row(subjects.b)).toHaveClass(/unread/);
  await expect.poll(inboxCount).toBe(stillUnread);
  const drafts = await calls('create_draft');
  await page.keyboard.press('r');
  const reads = await calls('read_mail');
  await retry.click();
  await expect.poll(() => calls('read_mail')).toBe(reads + 1);
  await expect(retry).toBeVisible();
  assert.equal(await calls('create_draft'), drafts, 'No message is open to reply to');
  // The button went with the first answer: the focus is on the row, and the arrows start there.
  await expect(row(subjects.b).locator('[data-mail-open]')).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(heading(after)).toBeVisible();
  await expect(row(after)).toHaveClass(chosen);
  await failReads(null);
  await retry.click();
  await expect(page.locator('.message-body')).toBeVisible();
  await expect(heading(after)).toBeVisible();
  await expect(retry).toHaveCount(0);
  console.log('PASS A message that cannot be read says so, keeps its row, and Retry opens it');

  // In one pane it takes the place of the message too, and the way back leads to its row.
  await ready();
  await failReads(OFFLINE);
  await row(subjects.b).locator('[data-mail-open]').click();
  await expect(retry).toBeVisible();
  await page.setViewportSize({ width: 720, height: 850 });
  await expect(retry).toBeVisible();
  await reader.getByRole('button', { name: 'Back to messages' }).click();
  await expect(row(subjects.b).locator('[data-mail-open]')).toBeFocused();
  await page.setViewportSize({ width: 1440, height: 1000 });
  console.log('PASS The failure of a message fills the only pane of a narrow window');

  // Its words go when the list no longer holds it: a search that leaves it out, or its row sent away.
  await expect(retry).toBeVisible();
  await page.getByRole('searchbox', { name: 'Search mail' }).fill(subjects.c);
  await expect(retry).toHaveCount(0);
  await ready();
  await failReads('Synthetic read failure');
  await row(subjects.b).locator('[data-mail-open]').click();
  await expect(reader.getByRole('alert')).toContainText('Synthetic read failure');
  await failReads(null);
  await row(subjects.b).hover();
  await row(subjects.b).getByRole('button', { name: /^Mark (message|thread) done/ }).click();
  await expect(row(subjects.b)).toHaveCount(0);
  await expect(heading(after)).toBeVisible();
  await expect(row(after)).toHaveClass(chosen);
  await expect(retry).toHaveCount(0);
  console.log('PASS The failure of a message goes with its row, and triage goes on from there');

  await ready();
  const untouched = await inboxCount();
  const sent = await calls('mail_action');
  // The first answer (the older click) is the slow one.
  await page.evaluate(() => (window.__previewCommandDelay = { read_mail: [1500, 0] }));
  await row(subjects.b).locator('[data-mail-open]').click();
  await row(subjects.c).locator('[data-mail-open]').click();
  await expect(heading(subjects.c)).toBeVisible({ timeout: 1000 });
  await expect(row(subjects.c)).toHaveClass(/(^|\s)selected(\s|$)/);
  await page.waitForTimeout(1800);
  await expect(heading(subjects.c)).toBeVisible();
  await expect(heading(subjects.b)).toHaveCount(0);
  await expect(row(subjects.b)).not.toHaveClass(/(^|\s)selected(\s|$)/);
  // The older message was never read: it is unread again, and only the newer one was marked.
  await expect(row(subjects.b)).toHaveClass(/unread/);
  await expect(row(subjects.c)).not.toHaveClass(/unread/);
  await expect.poll(inboxCount).toBe(untouched - 1);
  await settle();
  assert.equal((await calls('mail_action')) - sent, 1);
  console.log('PASS A slower answer for an older click cannot take the reader back');

  // An older click that gives up must take back only what it marked itself.
  await ready();
  const statement = 'Your monthly statement is ready';
  const typography = 'Typography trends for 2027';
  await expect(row(statement)).not.toHaveClass(/unread/);
  const kept = await inboxCount();
  const noMarks = await calls('mail_action');
  await page.evaluate(() => (window.__previewCommandDelay = { read_mail: [1500, 0] }));
  await row(statement).locator('[data-mail-open]').click();
  await row(typography).locator('[data-mail-open]').click();
  await expect(heading(typography)).toBeVisible({ timeout: 1000 });
  await page.waitForTimeout(1800);
  assert.equal(await isUnread(statement), false, 'A message that was read stays read');
  assert.equal(await inboxCount(), kept);
  assert.equal(await calls('mail_action'), noMarks, 'Nothing was marked');
  console.log('PASS Giving up on a message that was already read leaves it read');

  // A, then B, then A again: the first answer for A comes late, while the mark of the second
  // click for A still waits for the backend. It must not take that mark back.
  await ready();
  const twice = await inboxCount();
  await page.evaluate(() => (window.__previewCommandDelay = { read_mail: [1500, 0, 0], mail_action: 3000 }));
  await row(subjects.b).locator('[data-mail-open]').click();
  await row(subjects.c).locator('[data-mail-open]').click();
  await row(subjects.b).locator('[data-mail-open]').click();
  await expect(heading(subjects.b)).toBeVisible({ timeout: 1000 });
  await page.waitForTimeout(1700);
  assert.equal(await isUnread(subjects.b), false, 'The late first answer does not make it unread again');
  assert.equal(await isUnread(subjects.c), false);
  assert.equal(await inboxCount(), twice - 2);
  console.log('PASS A late answer for an older click does not take back a newer mark of the same message');

  // A search that drops the message on screen while another one is still being read supersedes
  // that read: the reader must not stay on the full-page placeholder.
  await ready();
  await page.evaluate(() => (window.__previewCommandDelay = { read_mail: [4000] }));
  await row(subjects.b).locator('[data-mail-open]').click();
  await expect(reader.getByRole('status', { name: 'Opening message…' })).toBeVisible({ timeout: 1000 });
  await page.getByRole('searchbox', { name: 'Search mail' }).fill('Dinner');
  await expect(heading(subjects.a)).toHaveCount(0, { timeout: 1500 });
  await expect(page.locator('.reader-empty', { hasText: 'Opening message' })).toHaveCount(0, { timeout: 1500 });
  await expect(reader).toHaveAttribute('aria-busy', 'false');
  console.log('PASS A search that drops the open message ends the pending read; no stuck placeholder');

  // Scanning down faster than read_mail answers: rows passed over must not look read, and the
  // counter must not dip, once the next open has begun.
  await ready();
  const scanOrder = await page.locator('.mail-row').evaluateAll((nodes) =>
    nodes.map((node) => ({
      subject: node.querySelector('.mail-subject-text')?.textContent?.trim(),
      unread: node.classList.contains('unread'),
      selected: node.classList.contains('selected'),
    })),
  );
  const scanFrom = scanOrder.findIndex((item) => item.selected);
  const scanned = scanOrder.slice(scanFrom + 1, scanFrom + 4);
  assert.equal(scanned.length, 3);
  // The two rows passed over have to be unread (they must stay so); the third, the one opened, may already be read:
  // the list's groups decide what follows the open message.
  assert.ok(scanned[0].unread && scanned[1].unread, `Two unread rows follow the open one: ${JSON.stringify(scanned)}`);
  const openedUnread = scanned[2].unread;
  const scanBefore = await inboxCount();
  await page.evaluate(() => (window.__previewCommandDelay = { read_mail: [1500, 1500, 0] }));
  // From the message's title, which answers to no press: on a control the arrows would be its own.
  await heading(subjects.a).click();
  const samples = [];
  const sample = async () =>
    samples.push({
      counter: await inboxCount(),
      unread: await page.locator('.mail-row.unread').evaluateAll((nodes) =>
        nodes.map((node) => node.querySelector('.mail-subject-text')?.textContent?.trim()),
      ),
    });
  for (let i = 0; i < 3; i++) {
    await page.keyboard.press('ArrowDown');
    await page.waitForTimeout(40);
  }
  const scanStart = Date.now();
  while (Date.now() - scanStart < 2200) {
    await sample();
    await page.waitForTimeout(100);
  }
  const [passedA, passedB, opened] = scanned.map((item) => item.subject);
  await expect(heading(opened)).toBeVisible();
  const worst = Math.min(...samples.map((item) => item.counter));
  assert.ok(worst >= scanBefore - 1, `The counter dipped to ${worst} from ${scanBefore} while scanning`);
  for (const [index, item] of samples.entries())
    assert.ok(
      item.unread.includes(passedA) && item.unread.includes(passedB),
      `Rows passed over looked read at sample ${index}: ${JSON.stringify(item)}`,
    );
  assert.equal((await inboxCount()), scanBefore - (openedUnread ? 1 : 0), 'Only the opened message counts as read');
  assert.equal(await isUnread(opened), false);
  assert.equal(await isUnread(passedA), true);
  assert.equal(await isUnread(passedB), true);
  console.log('PASS Rows passed over while scanning stay unread and the counter dips at most once');

  // A conversation row cannot say which of its messages is unread, so the message is marked when
  // it arrives; the row reads as read once all its messages do. A context of its own, with a
  // conversation of two messages: the newer one is read, the older one is not.
  const fixture = JSON.parse(await fs.readFile(new URL('../src/lib/sample.json', import.meta.url), 'utf8'));
  const root = fixture.emails.find((email) => email.id === 4);
  root.cc = ['colleague@example.net'];
  fixture.emails.push({
    ...structuredClone(root),
    id: 99001,
    message_id: '<mail-opening-reply@test>',
    thread_id: root.message_id,
    date: root.date + 60,
    read: true,
    pinned: false,
    body: 'A reply in the same conversation.',
  });
  fixture.next_id = 100000;
  const threadContext = await browser.newContext({ locale: 'en-US', viewport: { width: 1440, height: 1000 } });
  const tp = await threadContext.newPage();
  tp.on('pageerror', (error) => errors.push(error.message));
  await tp.addInitScript(() => localStorage.setItem('qamille:mail-display', 'threads'));
  await tp.route(/\/src\/lib\/sample\.json/, (route) =>
    route.fulfill({ contentType: 'application/javascript', body: `export default ${JSON.stringify(fixture)};` }),
  );
  await tp.goto(url);
  // The conversation row says how many messages it holds on its arrow; opened, the other messages
  // are rows under it (ADR-0010), where an older unread one can be read.
  const tThread = tp.locator('.mail-row', { has: tp.locator('.thread-toggle', { hasText: '2' }) });
  const tUnreadMessage = tp.locator('[data-reply-id][data-unread-reply]');
  await expect(tThread).toHaveCount(1);
  await tThread.locator('.thread-toggle').click();
  await tThread.locator('[data-mail-open]').click();
  await expect(tThread).toHaveClass(/(^|\s)selected(\s|$)/);
  await expect(tp.locator('[data-reply-id]')).toHaveCount(1);
  // Opening the row shows the newer, read message: the older one keeps the conversation unread.
  await expect(tThread).toHaveClass(/unread/);
  await expect(tUnreadMessage).toHaveCount(1);
  await settle(tp);
  const unreadBefore = await inboxCount(tp);
  const sentBefore = await tp.evaluate(() => window.__previewCalls.filter((call) => call === 'mail_action').length);
  await tp.evaluate(() => (window.__previewCommandDelay = { mail_action: 1000 }));
  await tUnreadMessage.locator('[data-reply-open]').click();
  await expect(tThread).not.toHaveClass(/unread/, { timeout: 100 });
  await expect.poll(() => inboxCount(tp), { timeout: 100 }).toBe(unreadBefore - 1);
  await expect(tp.locator('[data-reply-id][data-unread-reply]')).toHaveCount(0, { timeout: 100 });
  // The conversation stays on screen, and the list that comes with it does not undo the mark.
  await tp.waitForTimeout(300);
  await expect(tp.locator('[data-reply-id]')).toHaveCount(1);
  await expect(tp.locator('[data-reply-id][data-unread-reply]')).toHaveCount(0);
  await expect.poll(() => reloadedAfterMark(tp)).toBe(true);
  await settle(tp);
  await expect(tThread).not.toHaveClass(/unread/);
  assert.equal(await inboxCount(tp), unreadBefore - 1);
  assert.equal(
    (await tp.evaluate(() => window.__previewCalls.filter((call) => call === 'mail_action').length)) - sentBefore,
    1,
  );
  console.log('PASS A message of a conversation is marked read once it arrives; the row follows');

  // Hold the draft operation while the reader changes messages.
  await tp.evaluate(() => {
    window.__previewCommandBarrier = {
      create_draft: new Promise((resolve) => (window.finishReplyDraft = resolve)),
    };
  });
  await tp.getByRole('button', { name: 'Reply all', exact: true }).click();
  await expect.poll(() => tp.evaluate(() => window.__previewCalls.includes('create_draft'))).toBe(true);
  await tp.locator('.mail-row').filter({ hasNot: tp.locator('.thread-toggle', { hasText: '2' }) })
    .locator('[data-mail-open]').first().click();
  await expect(tp.getByRole('region', { name: 'Reading pane' })).toHaveAttribute('aria-busy', 'false');
  await tp.evaluate(() => window.finishReplyDraft());
  await expect.poll(() => tp.evaluate(async (id) => {
    const { call } = await import('/src/lib/api.ts');
    const { drafts } = await call('workspace_snapshot');
    return drafts.find((draft) => draft.reply_to === id)?.cc;
  }, root.id)).toContain('colleague@example.net');
  console.log('PASS Reply all keeps the original recipients after the reader moves');

  const narrow = await browser.newPage({ locale: 'en-US', viewport: { width: 720, height: 850 } });
  await narrow.goto(url);
  const narrowReader = narrow.getByRole('region', { name: 'Reading pane' });
  const narrowBack = narrowReader.getByRole('button', { name: 'Back to messages' });
  const firstNarrowRow = narrow.locator('.mail-row [data-mail-open]').first();
  await expect.poll(async () => await narrowBack.isVisible() || await firstNarrowRow.isVisible()).toBe(true);
  if (!(await narrowBack.isVisible())) await firstNarrowRow.click();
  await expect(narrowBack).toBeVisible();
  // While the message loads the button is in a bar of its own, which the message's bar replaces: measure the second.
  await expect(narrowReader.locator('h2').first()).toBeVisible();
  const backHeight = await narrowBack.evaluate((button) => ({
    toolbar: button.closest('[role="toolbar"]').getBoundingClientRect().height,
    button: button.getBoundingClientRect().height,
  }));
  assert.ok(backHeight.toolbar < backHeight.button * 2, `Back navigation takes a single toolbar row: ${JSON.stringify(backHeight)}`);
  const previous = await narrowReader.locator('h2').first().textContent();
  await narrowBack.click();
  const rowFocus = () => narrow.evaluate(() => document.activeElement?.closest('[data-row-id]')?.getAttribute('data-row-id') ?? null);
  await expect.poll(rowFocus).not.toBeNull();
  const previousRow = await rowFocus();
  await narrow.keyboard.press('ArrowDown');
  await expect.poll(async () => {
    const focused = await rowFocus();
    return focused !== null && focused !== previousRow;
  }).toBe(true);
  await narrow.keyboard.press('e');
  await narrow.keyboard.press('r');
  assert.deepEqual(await narrow.evaluate(() => window.__previewCalls.filter((command) =>
    command === 'queue_mail_action' || command === 'create_draft')), []);
  await narrow.keyboard.press('Enter');
  await expect(narrowBack).toBeVisible();
  await expect(narrowReader.locator('h2').first()).not.toHaveText(previous ?? '');
  await narrow.close();
  console.log('PASS Mail shortcuts never act on the hidden reader while browsing a narrow list');

  assert.deepEqual(errors, []);
} finally {
  await browser?.close();
  server.kill();
}
