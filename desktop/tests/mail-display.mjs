// Visual regressions in docs/playbook/visualizzazione-posta.md. Measure the rendered text, not the CSS rule.
import { chromium, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { openAllGroups } from './support/groups.mjs';

const sample = JSON.parse(readFileSync(new URL('../src/lib/sample.json', import.meta.url), 'utf8'));
const plain = sample.emails.find((email) => email.id === 3);
const report = sample.emails.find((email) => email.id === 4);
plain.body = 'First line\nSecond line — città\n' + 'x'.repeat(240);
report.subject = 'Weekly report — results for the latest run and all previous runs in December';
const address = 'https://example.invalid/' + 'a'.repeat(240);
report.body_html = `<div style="max-width:512px">
  <table style="width:100%">
    <tr><th scope="col" style="width:1%">Status</th><th>Job</th><th>Annotations</th></tr>
    <tr><td>✓</td><td>Build</td><td>1</td></tr>
  </table>
  <p><a href="${address}">${address}</a></p>
  <p dir="rtl">رسالة اختبار</p>
</div>`;

const browser = await chromium.launch({ channel: 'msedge', headless: true });
const errors = [];
async function inbox(hasTouch) {
  const page = await browser.newPage({
    locale: 'en-US', hasTouch, colorScheme: 'light', reducedMotion: 'reduce', viewport: { width: 1440, height: 900 },
  });
  page.on('pageerror', (error) => errors.push(error.message));
  await page.route(/\/src\/lib\/sample\.json/, (route) =>
    route.fulfill({ contentType: 'application/javascript', body: `export default ${JSON.stringify(sample)};` }),
  );
  await page.goto(process.env.QAMILLE_PREVIEW_URL || 'http://127.0.0.1:1420');
  await expect(page.locator('article.message-body')).toHaveText(plain.body);
  await openAllGroups(page);
  return page;
}

try {
  const page = await inbox(false);
  const row = (email) => page.locator(`.mail-row[data-row-id="${email.id}"]`);
  const pin = (item) => item.getByRole('button', { name: 'Pin message', exact: true });
  const done = (item) => item.getByRole('button', { name: /^Mark message done/ });
  const current = row(plain);
  const next = row(report);
  const opener = next.locator('[data-mail-open]');
  const title = next.locator('[data-slot="item-row-title"]');
  const width = () => title.evaluate((node) => node.getBoundingClientRect().width);
  const outside = page.getByRole('heading', { name: 'Inbox', exact: true });

  // V01–V02. Neither selection nor an invisible action should shorten the subject at rest.
  await outside.hover();
  for (const item of [current, next]) {
    await expect(pin(item)).toBeHidden();
    await expect(done(item)).toBeHidden();
    const unused = await item.evaluate((node) => node.clientWidth - node.querySelector('[data-mail-open]').offsetWidth);
    expect(unused, 'Only the row padding may remain outside the opener').toBeLessThan(16);
  }
  await expect(title).toContainText(report.subject);
  const available = await width();
  await opener.hover();
  await expect(done(next)).toBeVisible();
  await expect(pin(next)).toBeVisible();
  await expect(pin(current)).toBeHidden();
  await pin(next).hover();
  await expect(done(next)).toBeVisible();
  await outside.hover();
  await expect(pin(next)).toBeHidden();
  await expect(done(next)).toBeHidden();
  await expect.poll(width).toBe(available);
  await expect(next).toHaveClass(/unread/);

  // V03. The current row is the list's Tab stop. Leaving by keyboard releases the space too.
  await page.keyboard.press('Tab');
  await current.locator('[data-mail-open]').focus();
  await page.keyboard.press('Tab');
  await expect(done(current)).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(pin(current)).toBeFocused();
  await outside.focus();
  await expect(pin(current)).toBeHidden();

  // V05–V08. A real line break, a narrow table column and an unbroken URL in the reader.
  const article = page.locator('article.message-body');
  expect(await article.innerText()).toBe(plain.body);
  expect(await article.evaluate((node) => node.scrollWidth <= node.clientWidth + 1)).toBe(true);
  await opener.click();
  await outside.hover();
  await expect(pin(next)).toBeHidden();
  const frame = page.frameLocator('.html-body iframe');
  const status = frame.getByRole('columnheader', { name: 'Status' });
  for (const [width, colorScheme] of [[1440, 'light'], [1100, 'dark']]) {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme });
    await expect(frame.locator('html')).toHaveAttribute('data-scheme', colorScheme);
    await expect(status).toBeVisible();
    const lines = await status.evaluate((cell) => {
      const range = cell.ownerDocument.createRange();
      range.selectNodeContents(cell);
      return range.getClientRects().length;
    });
    expect(lines, `Status at ${width}px, ${colorScheme}`).toBe(1);
    await expect(frame.getByRole('link')).toHaveText(address);
    await expect(frame.locator('[dir=rtl]')).toHaveCSS('direction', 'rtl');
    expect(await frame.locator('body').evaluate((body) => body.scrollWidth <= body.clientWidth + 1)).toBe(true);
  }
  await page.close();

  // V04. A finger cannot hover to discover the row actions.
  const touch = await inbox(true);
  const touchRow = touch.locator(`.mail-row[data-row-id="${report.id}"]`);
  await expect(done(touchRow)).toBeVisible();
  await pin(touchRow).tap();
  await expect(touchRow.getByRole('button', { name: 'Unpin message', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(touch.locator('article.message-body')).toHaveText(plain.body);
  expect(errors).toEqual([]);
} finally {
  await browser.close();
}
