// The reader shows the original addresses in order. A long distribution list scrolls independently.
import { chromium, expect } from '@playwright/test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';

const port = 28173;
const url = `http://127.0.0.1:${port}`;
const root = path.resolve(import.meta.dirname, '..');
const fixture = JSON.parse(await fs.readFile(path.join(root, 'src/lib/sample.json'), 'utf8'));

// The first message the app opens: 40 recipients, the reader is the fifth, one is a known sender,
// one address is far too long for the pane; six more people are in copy.
const subject = 'Q4 proposal: can you review by Thursday?';
const message = fixture.emails.find((e) => e.subject === subject);
const longAddress = `${'a-very-long-local-part-'.repeat(3)}x@a-very-long-domain-name-for-a-test.example.test`;
const to = Array.from({ length: 40 }, (_, i) => `person${String(i + 1).padStart(2, '0')}@example.test`);
to[1] = 'maria@client-example.com'; // Maria Rossi, a sender in the sample mail
to[4] = 'alex@studio-example.com'; // the reader
to[5] = longAddress;
to[2] = '"Ada" <Ada+Mail@Example.test>';
message.to = to;
message.cc = Array.from({ length: 6 }, (_, i) => `copy${i + 1}@example.test`);

const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', String(port), '--strictPort'], {
  cwd: root, windowsHide: true, stdio: 'pipe',
});
let output = '';
server.stdout.on('data', (data) => (output += data));
server.stderr.on('data', (data) => (output += data));
let browser;
const errors = [];

try {
  for (let i = 0; i < 60; i++) {
    if (server.exitCode != null) throw new Error(output);
    try { if ((await fetch(url)).ok) break; } catch {}
    if (i === 59) throw new Error(`Preview did not start: ${output}`);
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--force-prefers-reduced-motion'] });

  for (const [width, height] of [[1440, 900], [1000, 640]]) {
    const at = `${width}x${height}`;
    const page = await browser.newPage({ locale: 'en-US', viewport: { width, height } });
    page.on('pageerror', (error) => errors.push(error.message));
    await page.route(/\/src\/lib\/sample\.json/, (route) =>
      route.fulfill({ contentType: 'application/javascript', body: `export default ${JSON.stringify(fixture)};` }),
    );
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'clipboard', {
        value: { writeText: async (value) => { window.copiedAddress = value; } },
      });
    });
    await page.goto(url);
    await expect(page.locator('.message-title')).toHaveText(subject);
    const addresses = page.getByRole('group', { name: 'Addresses', exact: true });
    const list = addresses.getByRole('region', { name: 'All recipients' });
    const toLine = list.getByRole('group', { name: 'To', exact: true });
    const ccLine = list.getByRole('group', { name: 'Cc', exact: true });
    const buttons = (line) => line.getByRole('button', { name: /^Copy / });
    await expect(toLine.locator('[data-slot="avatar-group"]')).toBeVisible();
    await expect(toLine.locator('[data-slot="avatar-overflow"]')).toContainText('+37');
    await expect(ccLine.locator('[data-slot="avatar-overflow"]')).toContainText('+3');
    await expect(buttons(toLine)).toHaveCount(40);
    await expect(buttons(ccLine)).toHaveCount(6);
    await expect(buttons(toLine).first()).toHaveAccessibleName('Copy person01@example.test');
    await expect(toLine.getByText('maria@client-example.com', { exact: true })).toBeVisible();
    await expect(toLine.getByText('alex@studio-example.com', { exact: true })).toBeVisible();
    await expect(toLine.getByText(longAddress, { exact: true })).toBeVisible();

    const scroll = page.locator('.reader-scroll');
    assert.ok(await scroll.evaluate((el) => el.scrollWidth <= el.clientWidth), at + ': no sideways scroll');
    assert.ok(await list.evaluate((el) => el.scrollHeight > el.clientHeight &&
      el.clientHeight <= parseFloat(getComputedStyle(el).maxHeight) + 1 &&
      el.scrollWidth <= el.clientWidth), at + ': recipients scroll vertically within their own limit');
    const before = await scroll.evaluate((el) => el.scrollTop);
    for (const address of [message.from_addr, 'Ada+Mail@Example.test', 'copy6@example.test']) {
      const copy = addresses.getByRole('button', { name: 'Copy ' + address, exact: true }).first();
      await copy.focus();
      await copy.press('Enter');
      await expect.poll(() => page.evaluate(() => window.copiedAddress)).toBe(address);
    }
    assert.ok(await list.evaluate((el) => el.scrollTop > 0), at + ': keyboard reaches the last Cc');
    assert.equal(await scroll.evaluate((el) => el.scrollTop), before, 'mail stays in place');
    console.log('PASS ' + at + ': explicit addresses with individual copy actions and bounded scrolling');
    await page.close();
  }

  assert.deepEqual(errors, []);
} finally {
  await browser?.close();
  server.kill();
}
