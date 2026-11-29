// A picture of each main screen of the preview (the mail with a message open, contacts, calendar, every section of
// Settings, the composer, and the mail in the dark scheme), saved in QAMILLE_SHOTS_DIR when it is set (CI keeps them
// in the «screens» artifact): the look of the whole app, before and after a change of it, at the window's usual size.
// Without the folder it walks the same screens and only checks that none of them throws.
// Sample data only. Run: node scripts/test-browser.mjs look-shots
import { expect } from '@playwright/test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { openApp } from './support/compatto.mjs';

const shots = process.env.QAMILLE_SHOTS_DIR;
if (shots) await fs.mkdir(shots, { recursive: true });
const shoot = async (page, name) => {
  // Overlays and hints finish where they are going before the picture.
  await page.waitForTimeout(250);
  if (shots) await page.screenshot({ path: path.join(shots, `look-${name}.png`) });
  console.log(`SHOT ${name}`);
};
const slug = (text) => text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

const { browser, page, errors } = await openApp();
page.setDefaultTimeout(15000);
const places = page.locator('[data-slot="toolbar-tabs"]');

try {
  await expect(page.locator('.message-title')).toBeVisible();
  await shoot(page, 'mail');

  await page.locator('.compose-main').click();
  await expect(page.getByRole('textbox', { name: /^(Subject|Oggetto)$/ }).first()).toBeVisible();
  await shoot(page, 'composer');
  await page.keyboard.press('Escape');

  for (const place of ['Contacts', 'Calendar']) {
    await places.getByRole('button', { name: place, exact: true }).click();
    await page.waitForTimeout(400);
    await shoot(page, slug(place));
  }
  await places.getByRole('button', { name: 'Mail', exact: true }).click();

  await page.getByRole('navigation', { name: /^(Sidebar|Barra laterale)$/ }).getByRole('button', { name: /^(Settings|Impostazioni)$/ }).click();
  await expect(page.getByRole('heading', { name: 'Settings', exact: true })).toBeVisible();
  const entries = page.locator('.settings-nav').getByRole('button');
  const count = await entries.count();
  for (let i = 0; i < count; i++) {
    const entry = entries.nth(i);
    const name = (await entry.innerText()).trim() || `section-${i}`;
    await entry.click();
    await shoot(page, `settings-${String(i + 1).padStart(2, '0')}-${slug(name)}`);
  }

  // The mail again in the dark scheme.
  await page.evaluate(() => (document.documentElement.dataset.scheme = 'dark'));
  await page.getByRole('navigation', { name: /^(Sidebar|Barra laterale)$/ }).getByRole('button', { name: /^Inbox/ }).click();
  // Back in the inbox nothing is open: the first message is.
  await page.locator('.mail-row .mail-open').first().click();
  await expect(page.locator('.message-title')).toBeVisible();
  await shoot(page, 'mail-dark');

  assert.deepEqual(errors, [], `Page errors: ${errors.join('; ')}`);
  console.log(`PASS every main screen opens${shots ? ', and its picture is in the screens' : ''}`);
} finally {
  await browser.close();
}
