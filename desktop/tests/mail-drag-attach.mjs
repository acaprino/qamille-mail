// Dragging messages from the list onto an open composer attaches each one as .eml.
import { chromium, expect } from '@playwright/test';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { undoButton } from './support/undo.mjs';

const port = 28166;
const url = `http://127.0.0.1:${port}`;
const server = spawn(
  process.execPath,
  ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', String(port), '--strictPort'],
  { cwd: path.resolve(import.meta.dirname, '..'), windowsHide: true, stdio: 'pipe' },
);
let output = '';
server.stdout.on('data', (data) => (output += data));
server.stderr.on('data', (data) => (output += data));

async function waitForServer() {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    if (server.exitCode != null) throw new Error(output);
    try {
      if ((await fetch(url)).ok) return;
    } catch {}
    if (attempt === 59) throw new Error(`Preview did not start: ${output}`);
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
}

let browser;
try {
  await waitForServer();
  browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--force-prefers-reduced-motion'] });
  const context = await browser.newContext({ locale: 'en-US', viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  page.setDefaultTimeout(30000);
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(url);
  await page.locator('[data-compose-main]').waitFor();
  await page.getByRole('button', { name: /^Account · / }).click();
  await page.getByRole('menuitemradio', { name: /^All accounts/ }).click();
  await page.getByRole('button', { name: 'Emails', exact: true }).click();
  await page.getByRole('button', { name: /^Inbox\s*\d*$/ }).click();

  await page.getByRole('button', { name: /^New message/ }).click();
  const composer = page.getByRole('tabpanel');
  await composer.waitFor();
  const chips = composer.locator('[data-compose-attachments] [data-slot=item-row]');
  // Drop on the rich editor itself: it must not swallow the drop as text.
  const editor = composer.locator('[contenteditable="true"]');
  await expect(editor).toHaveCount(1);

  const rows = page.locator('.mail-row');
  const first = rows.nth(0).locator('[data-mail-open]');
  await first.dragTo(editor);
  await expect(chips).toHaveCount(1);
  await expect(chips.first()).toContainText(/^email-\d+-.+\.eml/);
  await expect(composer.getByRole('status').filter({ hasText: '1 attachment' })).toBeVisible();
  await composer.getByRole('combobox', { name: 'Signature', exact: true }).click({ timeout: 1500 });
  await expect(page.getByRole('listbox')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(composer).toBeVisible();
  await expect(composer.locator('.mail-drop-hint')).toHaveCount(0);
  await expect(editor).not.toContainText('email-');
  await expect(editor).not.toContainText('[');
  console.log('PASS one dragged message is attached as .eml');

  // Two presses on the box over the list: every row ticked, then none, with the boxes left on the rows.
  for (let press = 0; press < 2; press += 1) await page.getByRole('checkbox', { name: 'Select loaded messages' }).press('Space');
  await rows.nth(1).getByRole('checkbox').press('Space');
  await rows.nth(2).getByRole('checkbox').press('Space');
  // The open draft lies over the list's middle: the row is taken by its start, which a person can see.
  await rows.nth(2).locator('[data-mail-open]').dragTo(editor, { sourcePosition: { x: 12, y: 12 } });
  await expect(chips).toHaveCount(3);
  await expect(composer.getByRole('status').filter({ hasText: '3 attachments' })).toBeVisible();
  console.log('PASS dragging a checked row attaches the whole selection');

  await first.dragTo(editor);
  await expect(chips).toHaveCount(3);
  console.log('PASS dropping the same message again does not duplicate it');

  // The drag label follows the interface language.
  await expect(rows.nth(1).getByRole('checkbox')).toBeChecked();
  const label = await rows.nth(1).locator('[data-mail-open]').evaluate((row) => {
    const transfer = new DataTransfer();
    row.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: transfer }));
    return [...document.body.children].find((item) => item.getAttribute('aria-hidden') === 'true' && item.textContent === '2 emails')?.textContent ?? null;
  });
  if (label !== '2 emails') throw new Error(`Unexpected drag label: ${label}`);
  console.log('PASS the multi-message drag label is translated');

  // Carry the actual attachments through a save, reopen, send and real undo click.
  const files = await chips.allTextContents();
  const subject = 'QA three messages attached';
  await composer.getByRole('combobox', { name: 'To', exact: true }).fill('qa@example.invalid');
  await composer.getByRole('textbox', { name: 'Subject', exact: true }).fill(subject);
  await editor.fill('Keep the attached messages.');
  await composer.getByRole('button', { name: 'Save and close draft' }).click();
  await expect(composer).toHaveCount(0);
  await page.getByRole('button', { name: /^Drafts\s*\d*$/ }).click();
  await page.getByRole('button', { name: new RegExp(subject) }).first().click();
  await expect(chips).toHaveText(files);
  await composer.getByRole('button', { name: 'Send', exact: true }).click();
  await undoButton(page, 'QA three messages attached').click({ timeout: 3000 });
  await expect(chips).toHaveText(files);
  await expect(editor).toContainText('Keep the attached messages.');
  await chips.nth(1).getByRole('button', { name: /^Remove / }).click();
  await expect(chips).toHaveText([files[0], files[2]]);
  console.log('PASS reopening and undoing Send preserve the three files, removing one keeps its neighbours');

  // Files from Explorer, and a screenshot in the clipboard. Cells copied in Excel carry a picture too, but are text.
  const give = (type, name, text) => editor.evaluate((target, [type, name, text]) => {
    const data = new DataTransfer();
    data.items.add(new File(['synthetic'], name));
    if (text) data.setData('text/plain', text);
    const init = { bubbles: true, cancelable: true };
    target.dispatchEvent(type === 'paste'
      ? new ClipboardEvent(type, { ...init, clipboardData: data })
      : new DragEvent(type, { ...init, dataTransfer: data }));
  }, [type, name, text]);
  await give('dragenter', 'report.pdf');
  await expect(composer.locator('.mail-drop-hint')).toHaveText('Drop to attach');
  await give('drop', 'report.pdf');
  await expect(chips).toHaveText([files[0], files[2], /report\.pdf/]);
  await expect(composer.locator('.mail-drop-hint')).toHaveCount(0);
  await editor.click();
  await give('paste', 'image.png');
  await expect(chips).toHaveCount(4);
  await expect(editor).toBeFocused();
  await give('paste', 'cells.png', 'A1 B1');
  await expect(chips).toHaveCount(4);
  console.log('PASS a dropped file and a pasted screenshot are attached, copied cells stay text');

  if (errors.length) throw new Error(`Page errors: ${errors.join('\n')}`);
} finally {
  await browser?.close();
  server.kill();
}
