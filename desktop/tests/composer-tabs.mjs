import { chromium, expect } from '@playwright/test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { settled } from './support/composer.mjs';
import { openAllGroups } from './support/groups.mjs';

const native = process.env.QAMILLE_CDP;
const browser = native
  ? await chromium.connectOverCDP(native)
  : await chromium.launch({ channel: 'msedge', headless: true, args: ['--force-prefers-reduced-motion'] });
const context = native
  ? browser.contexts()[0]
  : await browser.newContext({ locale: 'en-US', viewport: { width: 1440, height: 900 } });
const page = native ? context.pages()[0] : await context.newPage();
page.setDefaultTimeout(15000);
const errors = [];
page.on('pageerror', (error) => errors.push(error.message));
if (!native) await page.goto(process.env.QAMILLE_PREVIEW_URL || 'http://127.0.0.1:1420');
await page.locator('[data-compose-main]').waitFor();
const snapshot = () =>
  page.evaluate(async () =>
    window.__TAURI_INTERNALS__
      ? window.__TAURI_INTERNALS__.invoke('workspace_snapshot')
      : (await import('/src/lib/api.ts')).call('workspace_snapshot'),
  );
if (native) {
  const state = await snapshot();
  assert.ok(
    state.accounts.length && state.accounts.every((account) => account.kind === 'Sample'),
    'Composer tests require only Sample accounts.',
  );
}
const tabs = page.getByRole('tablist', { name: 'Draft tabs' });
const panel = page.getByRole('tabpanel');
const to = panel.getByRole('combobox', { name: 'To', exact: true });
const subject = () => panel.getByRole('textbox', { name: 'Subject', exact: true });
const body = () => panel.getByRole('textbox', { name: 'Message body' });
const titleA = 'Q4 review — draft A';
const titleB = 'Design notes — draft B';
const tab = (title) => tabs.getByRole('tab', { name: title, exact: true });
const activate = async (title) => {
  if ((await tab(title).getAttribute('aria-selected')) !== 'true') await tab(title).click();
  await expect(subject()).toHaveValue(title);
};
async function expectAttached(title) {
  await expect(tab(title)).toHaveAttribute('aria-controls', await panel.getAttribute('id'));
  await expect.poll(async () => {
    const [editor, dock] = await Promise.all([panel.boundingBox(), page.locator('.composer-dock').boundingBox()]);
    return Math.abs(editor.y + editor.height - dock.y);
  }).toBeLessThan(1);
  // The tab of the open draft hangs from the composer as one piece: it starts where the composer does wherever the
  // workspace leaves the room, and lies over the composer's bottom line.
  const item = tab(title).locator('xpath=ancestor::*[@data-slot="document-tab"]');
  await expect(item).toHaveAttribute('data-selected', '');
  const [editor, anchor, dock] = await Promise.all([
    panel.boundingBox(), item.boundingBox(), page.locator('.composer-dock').boundingBox(),
  ]);
  assert.ok(anchor.x >= editor.x - 1 && anchor.x + anchor.width <= editor.x + editor.width + 1, 'the tab hangs inside the width of its composer');
  assert.ok(Math.abs(anchor.y - (editor.y + editor.height - 1)) < 1, 'the tab covers the bottom line of its composer');
  if (anchor.x >= dock.x + 14 && anchor.x + editor.width <= dock.x + dock.width - 14) {
    assert.ok(Math.abs(editor.x - anchor.x) < 1, 'the composer starts where its tab does');
    await expect(item.locator('[data-slot="document-tab-fillet"]')).toHaveCount(1);
  } else {
    await expect(item.locator('[data-slot="document-tab-fillet"]')).toHaveCount(2);
  }
}
async function openNew() {
  const previousPanel = (await panel.count()) ? await panel.getAttribute('id') : null;
  await page.locator('[data-compose-main]').click();
  await expect
    .poll(async () => ((await panel.count()) ? await panel.getAttribute('id') : null))
    .not.toBe(previousPanel);
  await settled(to);
}
async function write(title, text) {
  await subject().fill(title);
  await to.fill('sample@example.com');
  await settled(to);
  await body().fill(text);
}
async function create(title, text) {
  await openNew();
  await write(title, text);
}
const results = [];
async function step(name, work) {
  await work();
  results.push(name);
  console.log(`PASS ${name}`);
}
// Where the focus goes when a composer closes: the row on show in the list, else the control that opened
// the composer, else the heading of the page (the Drafts page's when the draft that opened it is gone).
const selectedRow = page.locator('.mail-row.selected [data-mail-open], [data-reply-id][data-current-reply] [data-reply-open]');
const composeMain = page.locator('[data-compose-main]');
const draftsHeading = page.locator('.drafts-page h1');
// The preview cannot send, and a send left to run out its undo time fails with a notice that covers the page:
// take it back and discard the draft.
async function takeBackSend(title) {
  await page.getByRole('button', { name: /^Undo: Sending message/ }).click();
  await expect(subject()).toHaveValue(title);
  await panel.getByRole('button', { name: 'Discard draft' }).click();
  await expect(tab(title)).toHaveCount(0);
}
try {
  if (!native) {
    await step('Repeated New while waiting creates one draft, failed recovery leaves no empty copy', async () => {
      const before = (await snapshot()).drafts.length;
      await page.evaluate(() => {
        window.__previewCommandBarrier = {
          create_draft: new Promise(resolve => { window.resumeCreate = resolve; }),
        };
      });
      await composeMain.dblclick();
      await expect.poll(() => page.evaluate(() => window.__previewCalls.filter(c => c === 'create_draft').length)).toBe(1);
      await page.evaluate(() => window.resumeCreate());
      await expect(subject()).toBeVisible();
      await settled(to);
      await subject().fill('Recovery original');
      await to.fill('one@example.invalid');
      await to.press('Enter');
      await expect(to).toHaveValue('');
      await to.fill('ONE@example.invalid');
      const original = async () => (await snapshot()).drafts.find(d => d.subject === 'Recovery original');
      await expect.poll(async () => (await original())?.to).toBe('one@example.invalid');
      await expect(to).toBeFocused();
      await page.evaluate(() => { window.__previewCommandFail = { save_draft: 'No space left' }; });
      await subject().fill('Only in the editor');
      await panel.getByRole('button', { name: 'Save and close draft' }).click();
      const copy = panel.getByRole('button', { name: 'Save edits as a new draft' });
      await copy.click();
      await expect(copy).toBeEnabled();
      await expect(subject()).toHaveValue('Only in the editor');
      assert.equal((await snapshot()).drafts.length, before + 1);
      await page.evaluate(() => { delete window.__previewCommandFail.save_draft; });
      await copy.click();
      await expect(copy).toHaveCount(0);
      await expect(subject()).toHaveValue('Only in the editor');
      const all = (await snapshot()).drafts;
      assert.equal(all.length, before + 2);
      assert.equal(all.filter(d => d.subject === 'Only in the editor').length, 1);
      assert.equal((await original()).to, 'one@example.invalid');
      await page.reload();
      await expect(composeMain).toBeVisible();
    });
  }
  await step('A new message closed untouched leaves no draft', async () => {
    const before = (await snapshot()).drafts.length;
    await composeMain.click();
    await expect(subject()).toBeVisible();
    await panel.getByRole('button', { name: 'Save and close draft' }).click();
    await expect(panel).toHaveCount(0);
    assert.equal((await snapshot()).drafts.length, before);
  });
  await step('Two drafts keep separate recipients, formatting and text', async () => {
    await create(titleA, 'Replace this selection.');
    await panel.getByRole('button', { name: 'Paste format' }).click();
    await page.getByRole('menuitemradio', { name: 'Ask every time' }).click();
    await expect(body()).toBeFocused();
    await body().press('Control+a');
    await body().evaluate((node) => {
      const clipboardData = new DataTransfer();
      clipboardData.setData('text/plain', 'First draft content.');
      clipboardData.setData('text/html', '<em>Styled</em>');
      node.dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true }));
    });
    await panel.getByRole('button', { name: 'Plain text' }).click();
    await expect(body()).toHaveText('First draft content.');
    await body().press('Control+a');
    await panel.getByRole('button', { name: 'Bold', exact: true }).click();
    await create(titleB, 'Second draft content.');
    await expect(tabs.getByRole('tab')).toHaveCount(2);
    await expect(panel).toHaveCount(1);
    await activate(titleA);
    await expectAttached(titleA);
    assert.match(await body().innerHTML(), /<strong>First draft content\.<\/strong>/);
    await activate(titleB);
    await expectAttached(titleB);
    await expect(body()).toHaveText('Second draft content.');
    await expect
      .poll(async () => (await snapshot()).drafts.find((draft) => draft.subject === titleA)?.body)
      .toContain('First draft content.');
  });
  await step('A Cc or Bcc row that holds an address stays: hidden, it would still send to it', async () => {
    await activate(titleB);
    for (const name of ['Cc', 'Bcc']) {
      const toggle = panel.getByRole('button', { name, exact: true });
      const field = panel.getByRole('combobox', { name, exact: true });
      await toggle.click();
      await expect(field).toBeVisible();
      await toggle.click();
      await expect(field).toHaveCount(0);
      await toggle.click();
      await field.fill(`copy-${name.toLowerCase()}@example.com`);
      await field.press(',');
      await expect(field).toHaveValue('');
      // The button of a row with an address goes there instead of hiding it.
      await toggle.click();
      await expect(field).toBeFocused();
      await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    }
  });
  await step('The editor toolbar is one Tab stop and moves with the arrows, Home and End', async () => {
    const toolbar = panel.getByRole('toolbar', { name: 'Text format', exact: true });
    const stops = toolbar.locator('button[tabindex="0"]');
    const focusedName = () => page.evaluate(() => document.activeElement?.getAttribute('aria-label'));
    await expect(stops).toHaveCount(1);
    await body().focus();
    await page.keyboard.press('Shift+Tab');
    assert.equal(await focusedName(), 'Bold', 'Shift+Tab from the text lands on the toolbar, on its first button');
    await page.keyboard.press('ArrowRight');
    assert.equal(await focusedName(), 'Italic', 'the right arrow moves to the next button');
    await expect(stops).toHaveCount(1);
    assert.equal(await stops.getAttribute('aria-label'), 'Italic', 'the one Tab stop follows the focus');
    await page.keyboard.press('End');
    // Redo is off with nothing to redo: the end of the toolbar is the last button that works.
    const last = await toolbar.locator('button:not(:disabled)').last().getAttribute('aria-label');
    assert.equal(await focusedName(), last, 'End goes to the last button');
    await page.keyboard.press('Home');
    assert.equal(await focusedName(), 'Bold', 'Home goes to the first button');
    await page.keyboard.press('ArrowLeft');
    assert.equal(await focusedName(), last, 'the left arrow from the first button wraps to the last');
    await page.keyboard.press('Home');
    await page.keyboard.press('Tab');
    await expect(body()).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    assert.equal(await focusedName(), 'Bold', 'Tab leaves the toolbar for the text, Shift+Tab comes back to where it was');
    await expect(stops).toHaveCount(1);
    await body().focus();
  });
  await step('Escape exits the Sigrid editor fullscreen mode before minimizing the draft', async () => {
    const editor = panel.locator('[data-slot="rich-text-editor"]');
    await body().press('Control+Shift+f');
    await expect(editor).toHaveAttribute('data-fullscreen', '');
    await body().press('Escape');
    await expect(editor).not.toHaveAttribute('data-fullscreen', '');
    await expect(body()).toBeVisible();
  });
  await step('Clicking the active tab hides the popup and preserves the draft', async () => {
    const separator = page.locator('.main-shell > [data-slot="separator"]');
    const open = await separator.boundingBox();
    await tab(titleB).click();
    await expect(panel).toHaveCount(0);
    await expect(tabs.getByRole('tab')).toHaveCount(2);
    await expect(page.locator('.composer-dock [data-slot="document-tab"][data-selected]')).toHaveCount(0);
    assert.deepEqual(await separator.boundingBox(), open, 'opening the popup does not move or remove the dock divider');
    await page.getByRole('button', { name: 'Calendar', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Calendar', exact: true })).toBeVisible();
    await activate(titleB);
    await expect(body()).toHaveText('Second draft content.');
    await body().press('Escape');
    await expect(panel).toHaveCount(0);
    await expect(tab(titleB)).toBeFocused();
  });
  await step('Opening the same draft from Drafts reuses its existing tab', async () => {
    // The step before left the Calendar open, whose sidebar lists calendars: the folders are the Mail's.
    await page.locator('[data-slot="toolbar-tab"]').filter({ hasText: 'Mail' }).first().click();
    await page.getByRole('button', { name: /^Drafts\s*\d*$/ }).click();
    await page
      .getByRole('list', { name: 'Drafts' })
      .getByRole('button', { name: new RegExp(titleA) })
      .click();
    await expect(subject()).toHaveValue(titleA);
    await expect(tabs.getByRole('tab')).toHaveCount(2);
    await panel.getByRole('button', { name: 'Minimize draft' }).click();
    await page.getByRole('button', { name: /^Inbox\s*\d*$/ }).click();
  });
  await step(
    'Closing an inactive tab saves its latest text and leaves the other tabs open',
    async () => {
      await activate(titleA);
      await body().fill('Latest A edit before closing its inactive tab.');
      await create('Temporary third draft', 'Temporary text.');
      await page.getByRole('button', { name: `Save and close ${titleA}`, exact: true }).click();
      await expect(tab(titleA)).toHaveCount(0);
      await expect(tab(titleB)).toHaveCount(1);
      await expect
        .poll(async () => (await snapshot()).drafts.find((draft) => draft.subject === titleA)?.body)
        .toContain('Latest A edit');
      // No message is selected here and the composer was opened from the New message button.
      await expect(selectedRow).toHaveCount(0);
      await panel.getByRole('button', { name: 'Save and close draft' }).click();
      await expect(composeMain).toBeFocused();
      await page.getByRole('button', { name: /^Drafts\s*\d*$/ }).click();
      await page
        .getByRole('list', { name: 'Drafts' })
        .getByRole('button', { name: new RegExp(titleA) })
        .click();
      await expect(body()).toHaveText('Latest A edit before closing its inactive tab.');
      await expect(tabs.getByRole('tab')).toHaveCount(2);
    },
  );
  await step('Undo Send restores its tab without replacing another open draft', async () => {
    await panel.getByRole('button', { name: 'Send', exact: true }).click();
    await expect(tab(titleA)).toHaveCount(0);
    // Opened from the Drafts page, whose item goes away with the draft: the page's heading takes the focus.
    await expect(draftsHeading).toBeFocused();
    await page.getByRole('button', { name: /^Undo: Sending message/ }).click();
    await expect(subject()).toHaveValue(titleA);
    await expect(tabs.getByRole('tab')).toHaveCount(2);
    await activate(titleB);
    await expect(body()).toHaveText('Second draft content.');
  });
  await step('Discard and Undo affect only the selected draft', async () => {
    await activate(titleA);
    await panel.getByRole('button', { name: 'Discard draft' }).click();
    await expect(tab(titleA)).toHaveCount(0);
    await expect(draftsHeading).toBeFocused();
    await expect(tab(titleB)).toHaveCount(1);
    await page.getByRole('button', { name: /^Undo: Draft discarded/ }).click();
    await expect(subject()).toHaveValue(titleA);
    await expect(tabs.getByRole('tab')).toHaveCount(2);
  });
  if (!native) {
    await step('A send taken back at once opens the draft as it was sent, not as the page last read it', async () => {
      await openNew();
      // The page has read the new draft, still empty. From here every reading of the workspace takes a second, and an
      // event makes the page throw away the one that Undo asked for.
      const held = (await snapshot()).drafts.length;
      await expect(page.getByRole('button', { name: new RegExp(`^Drafts\\s*${held}$`) })).toBeVisible();
      await page.evaluate(() => { window.__previewCommandDelay = { workspace_snapshot: 1000 }; });
      await write('Taken back', 'Written just before Send.');
      await panel.getByRole('button', { name: 'Send', exact: true }).click();
      await page.getByRole('button', { name: /^Undo: Sending message/ }).click();
      await page.waitForTimeout(500);
      await page.evaluate(() => {
        const action = {
          id: 987654321, operation: { kind: 'mail', email_id: 1, action: 'markAsRead', value: null }, subject: '',
          created_at_ms: 0, expires_at_ms: 0, status: 'pending', error: null,
        };
        window.__previewAnnounce({ kind: 'undo-changed', action });
        window.__previewAnnounce({ kind: 'undo-removed', id: action.id });
      });
      await expect(subject()).toHaveValue('Taken back');
      await expect(body()).toHaveText('Written just before Send.');
      await page.evaluate(() => { window.__previewCommandDelay = {}; });
      await panel.getByRole('button', { name: 'Discard draft' }).click();
      await expect(tab('Taken back')).toHaveCount(0);
      await expect(tabs.getByRole('tab')).toHaveCount(2);
    });
    await step('PU16 a draft of the provider asks for its pictures only when the person does, and never loses their addresses', async () => {
      const address = 'https://pictures.example/open.gif?a=1&b=2';
      const asked = [];
      await context.route('https://pictures.example/**', (route) => {
        asked.push(route.request().url());
        return route.fulfill({ contentType: 'image/gif', body: Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64') });
      });
      const id = await page.evaluate(async (address) => {
        const { call } = await import('/src/lib/api.ts');
        const draft = await call('create_draft', { accountId: null, replyTo: null, forward: false });
        const body = `<p>Look <img alt="Chart" src="${address.replace('&', '&amp;')}" width="40" height="30"></p>`;
        await call('save_draft', { draft: { ...draft, subject: 'With a picture', format: 'Html', body }, importLeaseIds: [] });
        window.__previewAnnounce({ kind: 'drafts-changed', ids: [draft.id] });
        return draft.id;
      }, address);
      const saved = async () => (await snapshot()).drafts.find((draft) => draft.id === id).body;
      await page.getByRole('list', { name: 'Drafts' }).getByRole('button', { name: /With a picture/ }).click();
      const picture = body().getByRole('img', { name: 'Chart' });
      await expect(picture).toHaveAttribute('src', /^data:image\/png/);
      await settled(to);
      await body().press('Control+End');
      await page.keyboard.type(' at it');
      await expect.poll(saved).toContain('at it');
      assert.ok((await saved()).replace(/&(?:amp|#38);/g, '&').includes(`src="${address}"`), await saved());
      assert.deepEqual(asked, [], 'nobody was told that the draft was opened');
      await panel.getByRole('button', { name: 'Load images' }).click();
      await expect(picture).toHaveAttribute('src', address);
      await expect(body()).toBeFocused();
      await expect(body()).toContainText('at it');
      await expect(panel.getByText('Remote images blocked')).toHaveCount(0);
      await expect.poll(() => asked[0]).toBe(address);
      await panel.getByRole('button', { name: 'Discard draft' }).click();
      await expect(tabs.getByRole('tab')).toHaveCount(2);
    });
  }
  await step('Send and Discard hand the focus back to the control that opened the composer', async () => {
    // On the Drafts page there is no list: the New message button that opened the composer takes it back.
    for (const name of ['Send', 'Discard draft']) {
      await create(`Focus after ${name}`, 'Some text.');
      await panel.getByRole('button', { name, exact: true }).click();
      await expect(tab(`Focus after ${name}`)).toHaveCount(0);
      await expect(composeMain).toBeFocused();
      if (name === 'Send') await takeBackSend(`Focus after ${name}`);
    }
    // With a message on show in the list, the focus goes to its row.
    await page.getByRole('button', { name: /^Inbox\s*\d*$/ }).click();
    await page.locator('[data-mail-open]').first().click();
    await expect(selectedRow).toHaveCount(1);
    for (const name of ['Send', 'Discard draft']) {
      await create(`Row after ${name}`, 'Some text.');
      await panel.getByRole('button', { name, exact: true }).click();
      await expect(tab(`Row after ${name}`)).toHaveCount(0);
      await expect(selectedRow).toBeFocused();
      if (name === 'Send') await takeBackSend(`Row after ${name}`);
    }
    await expect(tabs.getByRole('tab')).toHaveCount(2);
  });
  await step('Send from a composer opened from Drafts with the keyboard lands on the page heading, ring shown', async () => {
    await create('Keyboard send', 'Some text.');
    await panel.getByRole('button', { name: 'Minimize draft' }).click();
    await page.getByRole('button', { name: /^Drafts\s*\d*$/ }).click();
    await page.getByRole('list', { name: 'Drafts' }).getByRole('button', { name: /Keyboard send/ }).focus();
    await page.keyboard.press('Enter');
    await expect(subject()).toHaveValue('Keyboard send');
    await panel.getByRole('button', { name: 'Send', exact: true }).focus();
    await page.keyboard.press('Enter');
    await expect(tab('Keyboard send')).toHaveCount(0);
    await expect(draftsHeading).toBeFocused();
    const ring = await draftsHeading.evaluate((el) => {
      const { outlineStyle, outlineWidth } = getComputedStyle(el);
      return `${outlineStyle} ${outlineWidth}`;
    });
    assert.equal(ring, 'solid 2px', 'the heading shows the focus ring of every control');
    await takeBackSend('Keyboard send');
    await expect(tabs.getByRole('tab')).toHaveCount(2);
  });
  await step('Keyboard tab navigation and overflow work at the minimum window size', async () => {
    if (!native) await page.setViewportSize({ width: 1000, height: 640 });
    for (let i = 1; i <= 4; i++) await create(`Extra draft ${i}`, `Independent message ${i}.`);
    await expectAttached('Extra draft 4');
    await panel.getByRole('button', { name: 'Minimize draft' }).click();
    await tab('Extra draft 4').press('Home');
    const firstTitle = await tabs.getByRole('tab').first().getAttribute('aria-label');
    await expect(tabs.getByRole('tab').first()).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(subject()).toHaveValue(firstTitle);
    await expectAttached(firstTitle);
    const bounds = await panel.boundingBox();
    const viewport = await page.evaluate(() => ({ width: innerWidth, height: innerHeight }));
    assert.ok(
      bounds.x >= 0 &&
        bounds.y >= 48 &&
        bounds.x + bounds.width <= viewport.width &&
        bounds.y + bounds.height < viewport.height,
    );
    await page.screenshot({ path: '../checks/composer-tabs-small.png' });
    for (let i = 1; i <= 4; i++)
      await page
        .getByRole('button', { name: `Save and close Extra draft ${i}`, exact: true })
        .click();
    if (!native) await page.setViewportSize({ width: 1440, height: 900 });
    await expect(tabs.getByRole('tab')).toHaveCount(2);
  });
  if (native && process.env.QAMILLE_TEST_DATA_DIR)
    await step('A failed save keeps the tab and its text available for retry', async () => {
      await activate(titleA);
      const file = path.resolve(process.env.QAMILLE_TEST_DATA_DIR, 'store.json');
      const relative = path.relative(path.resolve('../checks'), file);
      assert.ok(
        !relative.startsWith('..') && !path.isAbsolute(relative),
        'Fault injection is limited to the project checks directory.',
      );
      const mode = fs.statSync(file).mode & 0o777;
      // Windows rejects replacing a read-only store. Exercise a real disk error,
      // then restore its permissions even if an assertion fails.
      fs.chmodSync(file, 0o444);
      try {
        await body().fill('Text survives a failed save.');
        await panel.getByRole('button', { name: 'Save and close draft' }).click();
        await expect(panel.getByText('Could not save', { exact: true })).toBeVisible();
        await expect(body()).toHaveText('Text survives a failed save.');
        await expect(tab(titleA)).toHaveCount(1);
      } finally {
        fs.chmodSync(file, mode);
      }
      await panel.getByRole('button', { name: 'Minimize draft' }).click();
      await expect
        .poll(async () => (await snapshot()).drafts.find((draft) => draft.subject === titleA)?.body)
        .toContain('Text survives a failed save.');
    });
  await activate(titleA);
  await panel.getByRole('button', { name: 'Minimize draft' }).click();
  await page.getByRole('button', { name: /^Inbox\s*\d*$/ }).click();
  await openAllGroups(page);
  await page.locator('[data-mail-open]', { hasText: 'Q4 proposal: can you review by Thursday?' }).click();
  await activate(titleB);
  await page.screenshot({
    path: native ? '../checks/composer-tabs-native.png' : '../checks/composer-tabs.png',
  });
  assert.deepEqual(errors, []);
  if (native && process.env.QAMILLE_TEST_DATA_DIR) {
    await step('Closing the app flushes active and collapsed drafts before exiting', async () => {
      await activate(titleA);
      await body().fill('A: saved when the app closes.');
      // Opening a new message leaves A collapsed while its autosave is pending.
      await create('Window close — new draft', 'New draft: saved when the app closes.');
      const closed = page.waitForEvent('close');
      // The close button closes Qamille in this test window, instead of putting it in the tray.
      await page.evaluate(() => window.__TAURI_INTERNALS__.invoke('close_to_tray_set', { on: false }));
      await page.evaluate(() =>
        window.__TAURI_INTERNALS__.invoke('plugin:window|close', { label: 'main' }),
      );
      await closed;
      const store = JSON.parse(
        fs.readFileSync(path.join(process.env.QAMILLE_TEST_DATA_DIR, 'store.json'), 'utf8'),
      );
      assert.ok(
        store.drafts.some(
          (draft) =>
            draft.subject === titleA && draft.body.includes('A: saved when the app closes.'),
        ),
      );
      assert.ok(
        store.drafts.some(
          (draft) =>
            draft.subject === 'Window close — new draft' &&
            draft.body.includes('New draft: saved when the app closes.'),
        ),
      );
    });
  }
  console.log(JSON.stringify({ native: !!native, passed: results.length, errors }));
} catch (error) {
  await page.screenshot({ path: '../checks/composer-tabs-failure.png' }).catch(() => {});
  throw error;
} finally {
  await browser.close().catch(() => {});
}
