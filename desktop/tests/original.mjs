// The original of a message, on the preview (PU22, docs/playbook/posta-uso-quotidiano.md): every part is read from its start,
// and the answer of a search marks only the words that are still the ones asked.
import { chromium, expect } from '@playwright/test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';

const { emails } = JSON.parse(await fs.readFile(new URL('../src/lib/sample.json', import.meta.url), 'utf8'));
const message = emails.find((email) => email.folder === 'Inbox');
const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--force-prefers-reduced-motion'] });
try {
  const page = await browser.newPage({ locale: 'en-US', viewport: { width: 1200, height: 800 } });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(process.env.QAMILLE_PREVIEW_URL || 'http://127.0.0.1:1420');
  const row = page.locator('[data-mail-open]', { hasText: message.subject });
  await expect(row).toBeVisible();
  const lines = Array.from({ length: 4000 }, (_, line) => `Line ${String(line).padStart(4, '0')} of a long message`);
  await page.evaluate(([id, body]) => window.__previewEdit(id, { body }), [message.id, lines.join('\n')]);
  await row.click();
  await page.getByRole('button', { name: 'More message actions' }).click();
  await page.getByRole('menuitem', { name: 'Show original', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Original of the message' });
  const button = (name) => dialog.getByRole('button', { name, exact: true });
  await dialog.getByRole('radio', { name: 'Source', exact: true }).or(button('Source')).first().click();

  /** The part on show, and whether the window shows its first character. */
  const part = () => dialog.evaluate((panel) => {
    const texts = document.createTreeWalker(panel, NodeFilter.SHOW_TEXT);
    while (texts.nextNode()) {
      const text = texts.currentNode;
      if (text.data.length < 10_000) continue;
      const first = document.createRange();
      first.setStart(text, 0);
      first.setEnd(text, 1);
      const { left, top } = first.getBoundingClientRect();
      const seen = document.elementFromPoint(left + 2, top + 2);
      return { begins: text.data.slice(0, 40), atStart: !!seen && seen.contains(text) };
    }
    return null;
  });
  await expect.poll(async () => (await part())?.atStart).toBe(true);
  const first = (await part()).begins;
  for (const next of ['Next part', 'Previous part']) {
    await button(next).scrollIntoViewIfNeeded();
    assert.equal((await part()).atStart, false, 'the commands are under the text');
    const before = (await part()).begins;
    await button(next).click();
    await expect.poll(async () => { const now = await part(); return now.begins !== before && now.atStart; }).toBe(true);
  }
  assert.equal((await part()).begins, first);
  console.log('PASS every part of an original opens at its start');

  const field = dialog.getByRole('searchbox', { name: 'Search the original' });
  await page.evaluate(() => { window.__previewCommandDelay = { find_in_original: 500 }; });
  await field.fill('subject');
  await button('Find next').click();
  await field.fill('content-type');
  await page.waitForTimeout(900);
  await expect(dialog.locator('mark')).toHaveCount(0);
  await button('Find next').click();
  await expect(dialog.locator('mark')).toHaveText('Content-Type');
  console.log('PASS a late answer does not mark words nobody asks for any more');
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
