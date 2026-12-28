// The windows that open over the mail and the settings give the focus back to what opened them: a row, a menu's button, a
// button, the search field. Preview only: no account, no mail that leaves.
import { chromium, expect } from '@playwright/test';

const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--force-prefers-reduced-motion'] });
const failed = [];
try {
  const page = await browser.newPage({ locale: 'en-US', viewport: { width: 1440, height: 900 } });
  page.setDefaultTimeout(10000);
  page.on('pageerror', (error) => failed.push(error.message));
  await page.goto(process.env.QAMILLE_PREVIEW_URL || 'http://127.0.0.1:1420');
  const button = (name, scope = page) => scope.getByRole('button', { name, exact: true });
  const dialog = (name) => page.getByRole('dialog', { name, exact: true });
  /** Opens a window, closes it with its button at the foot, or with Esc, and looks at where the focus went. */
  async function returns(what, window, opener, open, close) {
    await open();
    await dialog(window).waitFor();
    // The window has the focus: closed before that, it would have none to give back.
    await expect(dialog(window).locator(':focus')).toHaveCount(1);
    if (close) await button(close, dialog(window)).first().click();
    else await page.keyboard.press('Escape');
    await expect(dialog(window)).toHaveCount(0);
    try {
      await expect(opener).toBeFocused({ timeout: 3000 });
      console.log(`PASS ${what}`);
    } catch {
      failed.push(what);
      console.log(`SOFT FAIL ${what}: the focus is on ${await page.evaluate(() => document.activeElement?.outerHTML.slice(0, 160))}`);
    }
  }
  // The row menu is Windows': the preview answers with the entry prepared here.
  const rightClick = (target, choice) => async () => {
    await page.evaluate((value) => { window.__previewRowMenu = { calls: [], choice: value }; }, choice);
    await target.click({ button: 'right' });
  };
  const fromMenu = (trigger, entry) => async () => {
    await trigger.click();
    await page.getByRole('menuitem', { name: entry, exact: true }).click();
  };

  const row = page.locator('.mail-row [data-mail-open]').nth(1);
  await returns('the original, from a row', 'Original of the message', row, rightClick(row, 'original'), 'Close');
  await returns('a new rule, from a row', 'Create rule', row, rightClick(row, 'rule'), 'Cancel');
  await row.click();
  const more = button('More message actions');
  await returns('the original with a word found, from the reader', 'Original of the message', more, async () => {
    await fromMenu(more, 'Show original')();
    await page.getByRole('searchbox', { name: 'Search the original' }).fill('subject');
    await button('Find next').click();
    await dialog('Original of the message').locator('mark').waitFor();
  });
  await returns('a new rule, from the reader', 'Create rule', more, fromMenu(more, 'Create rule…'), 'Cancel');

  // Kept for the settings, before a search takes the message off the reader.
  await fromMenu(more, 'Create rule…')();
  await page.getByRole('combobox', { name: /^Action/ }).click();
  await page.getByRole('option', { name: 'Archive', exact: true }).click();
  await button('Save rule', dialog('Create rule')).click();
  await button('Close', dialog('Apply to earlier mail')).first().click();

  const field = page.getByRole('searchbox', { name: 'Search mail' });
  await field.fill('Dinner');
  const save = async () => { await field.click(); await button('Save search').click(); };
  await returns('a search to keep', 'Save search', field, save, 'Cancel');
  await save();
  await dialog('Save search').getByLabel(/^Name/).fill('Dinners');
  await button('Save', dialog('Save search')).click();
  const kept = page.locator('[data-slot="sidebar"]').getByRole('button', { name: /^Dinners/ });
  await returns('a kept search, from the sidebar', 'Edit saved search', kept, rightClick(kept, 'edit'), 'Cancel');

  await button('Settings').click();
  await button('Rules').click();
  const actions = button('Actions for rule 1');
  await returns('a rule, from the settings', 'Edit rule', actions, fromMenu(actions, 'Edit…'), 'Cancel');
  await button('Signatures and aliases').click();
  await returns('a new signature', 'New signature', button('New signature'), () => button('New signature').click(), 'Cancel');
} catch (error) {
  // An error of the page takes away what the test was waiting for: it comes first.
  if (failed.length) console.log(`SOFT FAIL ${failed.join('; ')}`);
  throw error;
} finally {
  await browser.close();
}
if (failed.length) throw new Error(`Lost the focus, or the page: ${failed.join('; ')}`);
