// Task 9 of the Ark Compatto plan: the reader and the attachments, measured in computed values
// (spec 2026-11-08 section 6, "Lettore") and driven through roles and accessible names.
// Sample data only. Run: node scripts/test-browser.mjs compatto-reader
import { chromium, expect } from '@playwright/test';
import assert from './support/soft-assert.mjs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { box, css, previewUrl } from './support/compatto.mjs';

const root = path.resolve(import.meta.dirname, '..');
const fixture = JSON.parse(await fs.readFile(path.join(root, 'src/lib/sample.json'), 'utf8'));
// The first message the app opens: 40 recipients, six in copy (as recipients.mjs does).
const first = fixture.emails.find((e) => e.subject === 'Q4 proposal: can you review by Thursday?');
first.to = Array.from({ length: 40 }, (_, i) => `person${String(i + 1).padStart(2, '0')}@example.test`);
first.to[4] = 'alex@studio-example.com';
first.cc = Array.from({ length: 6 }, (_, i) => `copy${i + 1}@example.test`);

const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--force-prefers-reduced-motion'] });
const errors = [];

async function open({ width = 1440, height = 900, theme = 'light', language } = {}) {
  const context = await browser.newContext({ locale: 'en-US', viewport: { width, height }, colorScheme: theme });
  // The interface language chosen on this device (Settings), when a check wants it: the words keep the regional format.
  if (language) await context.addInitScript((value) => localStorage.setItem('qamille:ui-language', value), language);
  const page = await context.newPage();
  page.on('pageerror', (error) => errors.push(error.message));
  await page.route(/\/src\/lib\/sample\.json/, (route) =>
    route.fulfill({ contentType: 'application/javascript', body: `export default ${JSON.stringify(fixture)};` }),
  );
  await page.goto(previewUrl);
  await expect(page.locator('.message-title')).toHaveText(first.subject);
  if (theme === 'dark') await page.evaluate(() => (document.documentElement.dataset.scheme = 'dark'));
  return page;
}
try {
  const page = await open();
  const toolbar = page.getByRole('toolbar', { name: 'Message actions' });
  const named = (name) => toolbar.getByRole('button', { name, exact: true });

  await expect(page.locator('.reader-toolbar [data-slot="toolbar"]')).toHaveCount(1);
  await expect(named('Reply')).toHaveAttribute('aria-keyshortcuts', 'R');
  await expect(named('Reply').locator('[data-slot=toolbar-button-shortcut]')).toHaveText('R');
  for (const name of ['Reply all', 'Forward', 'Archive message', 'Done']) {
    assert.equal((await named(name).innerText()).trim(), '', `${name} is icon only`);
    await expect(named(name).locator('svg')).toBeVisible();
  }
  await named('More message actions').click();
  for (const name of ['Snooze until tomorrow', 'Mark message unread', 'Move message to trash']) {
    await expect(page.getByRole('menuitem', { name, exact: true })).toBeVisible();
  }
  await page.keyboard.press('Escape');
  await expect(named('More message actions')).toBeFocused();
  console.log('PASS Reader prioritizes Reply and groups secondary message actions');

  // (b) Hints: an icon alone has its name as its hint, with its key when it has one (Archive E); the others have none.
  const tip = page.locator('[data-slot="tooltip-content"][data-state="open"]');
  const tipOf = async (name) => {
    await named(name).focus();
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('Tab');
    await expect(named(name)).toBeFocused();
    await expect(tip).toBeVisible();
    await expect(tip).toContainText(name);
    // The label and the shortcut are two parts side by side: read together, with a space between.
    const text = (await tip.evaluate((el) => [...el.childNodes].map((node) => node.textContent.trim()).filter(Boolean).join(' '))).trim();
    const keys = await tip.locator('[data-slot="tooltip-shortcut"]').count();
    console.log(`MOTION tip of ${name}: ${JSON.stringify({ text, keys })}`);
    await page.keyboard.press('Escape');
    await expect(tip).toHaveCount(0);
    return { text, keys };
  };
  assert.deepEqual(await tipOf('Archive message'), { text: 'Archive message E', keys: 1 });
  for (const name of ['Done']) {
    assert.deepEqual(await tipOf(name), { text: name, keys: 0 }, `${name} has a hint and no key`);
  }
  console.log('PASS Hints name the icons, with E on Archive and nothing on the others');

  // (c) How high the buttons of Sigrid's toolbar are is Sigrid's to test.

  // (d) "p of N" and the arrows (Sigrid's pager). The app opens the first message that asks to be read, which need
  // not be the first row (a read pinned message comes before it): the position starts where that message is.
  const position = toolbar.locator('[data-slot="toolbar-pager-count"]');
  await expect(position).toHaveText(/^\d+ of \d+$/);
  const [at, total] = (await position.innerText()).split(' of ').map(Number);
  assert.ok(at >= 1 && total > at, `a message after the open one (${at} of ${total})`);
  if (at === 1) await expect(named('Previous message')).toBeDisabled();
  else await expect(named('Previous message')).toBeEnabled();
  await named('Next message').click();
  await expect(position).toHaveText(`${at + 1} of ${total}`);
  await expect(page.locator('.message-title')).not.toHaveText(first.subject);
  await named('Previous message').click();
  await expect(position).toHaveText(`${at} of ${total}`);
  await expect(page.locator('.message-title')).toHaveText(first.subject);
  console.log('PASS Position and arrows');

  // (e) The subject, with the account label above it.
  const title = page.locator('.message-title [data-slot=heading]');
  assert.equal(await css(title, 'font-size'), '20px');
  assert.equal(await css(title, 'font-weight'), '600');
  await expect(page.locator('.message-location')).toContainText('Work');
  console.log('PASS Subject 20px, weight 600, account label');

  // (f) The grey From / To / Date box, three names and "and 37 more".
  const header = page.locator('.message-sender');
  assert.equal(await css(header, 'background-color'), 'rgba(0, 0, 0, 0)');
  const text = (await header.innerText()).replace(/\s+/g, ' ');
  assert.match(text, /From .*Maria/, 'the From row');
  assert.match(text, /To you, person01@example.test, person02@example.test, and 37 more/, 'three names and the rest counted');
  assert.match(text, /Date /, 'the Date row');
  console.log('PASS From / To / Date box');

  // (g) The body: 14px, line 1.6, at most 760px wide.
  const body = page.locator('article.message-body');
  assert.equal(await css(body, 'font-size'), '14px');
  assert.equal(parseFloat(await css(body, 'line-height')), 22.4);
  assert.equal(await css(body, 'max-width'), '760px');
  console.log('PASS Body 14px, line 1.6, 760px');

  // Attachments open the panel through a named row.
  const chip = page.getByRole('list', { name: 'Attachments', exact: true }).getByRole('button').first();
  await expect(chip).toBeVisible();
  await chip.click();
  await expect(page.locator('.attachment-panel')).toBeVisible();
  await page.locator('.attachment-panel').getByRole('button', { name: 'Close attachment' }).click();
  await expect(page.locator('.attachment-panel')).toHaveCount(0);
  console.log('PASS Attachment rows');

  // (i) Reply all opens the composer with the people of the message.
  await named('Reply all').click();
  // Recipients are chips (RecipientsInput): read the whole entry from each chip's title.
  const chipsOf = (label) =>
    page
      .locator('[data-slot="field-row"]')
      .filter({ has: page.getByRole('combobox', { name: label, exact: true }) })
      .locator('[data-scope="tags-input"][data-part="item-preview"]');
  await expect(page.getByRole('combobox', { name: 'To', exact: true })).toBeVisible();
  const toChips = await chipsOf('To').evaluateAll((nodes) => nodes.map((n) => n.getAttribute('data-value')));
  assert.ok(toChips.some((entry) => entry.includes(first.from_addr)), 'the sender is in To');
  assert.ok(toChips.some((entry) => entry.includes('person01@example.test')) && toChips.some((entry) => entry.includes('person40@example.test')), 'the other recipients are in To');
  assert.ok(!toChips.some((entry) => entry.includes('alex@studio-example.com')), 'the reader is not in To');
  assert.equal(toChips.length, 40, 'the sender and the 39 other recipients (the reader removed) are in To');
  await expect(chipsOf('Cc')).toHaveCount(6);
  console.log('PASS Reply all opens the composer with everyone');
  await page.context().close();

  // (j) Down to 850px nothing overflows and the buttons stay inside the pane.
  for (const [width, height] of [[1000, 640], [850, 640]]) {
    const narrow = await open({ width, height });
    const geometry = await narrow.evaluate(() => {
      const bar = document.querySelector('.reader-toolbar');
      const reader = document.querySelector('.reader').getBoundingClientRect();
      const out = [...bar.querySelectorAll('button')]
        .filter((b) => {
          const r = b.getBoundingClientRect();
          return r.right > reader.right + 0.5 || r.left < reader.left - 0.5;
        })
        .map((b) => b.getAttribute('aria-label') || b.textContent.trim());
      const scroller = document.querySelector('.reader-scroll');
      return {
        out,
        barOverflow: bar.scrollWidth - bar.clientWidth,
        page: document.documentElement.scrollWidth - innerWidth,
        scroll: scroller.scrollWidth - scroller.clientWidth,
      };
    });
    assert.deepEqual(geometry.out, [], `${width}: every button is inside the pane`);
    assert.ok(geometry.barOverflow <= 0 && geometry.page <= 0 && geometry.scroll <= 0, `${width}: no sideways scroll ${JSON.stringify(geometry)}`);
    await narrow.context().close();
  }
  console.log('PASS The toolbar fits down to 850px');

  // (j2) Each width and language leaves a picture of the bar in QAMILLE_SHOTS_DIR (CI's «screens») and its measure in the
  // log. When the words of Reply all and Forward give way and when the bar goes on to a second row is decided by Sigrid's
  // Toolbar, which measures it: that is Sigrid's to test. Qamille's part (every button inside the pane, no sideways scroll)
  // is (j) above.
  const shots = process.env.QAMILLE_SHOTS_DIR;
  if (shots) await fs.mkdir(shots, { recursive: true });
  for (const [width, height, language] of [1920, 1440, 1366, 1280, 1100, 1000].flatMap((w) => ['en', 'it'].map((l) => [w, Math.round(w * 0.6), l]))) {
    const sized = await open({ width, height, language });
    // Sigrid measures the bar when it is drawn and again when a tool changes size (a font that comes late).
    await sized.waitForTimeout(150);
    const rows = await sized.evaluate(() => {
      const bar = document.querySelector('.reader-toolbar [data-slot="toolbar"]');
      const tops = [...bar.children]
        .filter((child) => child.getBoundingClientRect().width > 1)
        .map((child) => {
          const r = child.getBoundingClientRect();
          return Math.round(r.top + r.height / 2);
        });
      return {
        reader: Math.round(document.querySelector('.reader').getBoundingClientRect().width),
        bar: Math.round(bar.getBoundingClientRect().height),
        rows: [...new Set(tops)].length,
        spread: Math.max(...tops) - Math.min(...tops),
      };
    });
    if (shots) await sized.locator('.reader-toolbar').screenshot({ path: path.join(shots, `reader-toolbar-${width}-${language}.png`) });
    console.log(`MEASURE reader toolbar at ${width} (${language}): ${JSON.stringify(rows)}`);
    await sized.context().close();
  }
  console.log('PASS The toolbar measured and pictured at six widths, in English and Italian');

  const dark = await open({ theme: 'dark' });
  await expect(dark.locator('html')).toHaveAttribute('data-scheme', 'dark');
  await expect(dark.locator('.message-title [data-slot=heading]')).toBeVisible();
  await expect(dark.getByRole('button', { name: 'Summarize with AI' })).toBeVisible();
  await dark.context().close();

  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
