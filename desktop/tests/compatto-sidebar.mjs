// The sidebar in the Compatto look: it is Sigrid's (its Sidebar, rows, rail and foot), so this reads what the app owes it as
// computed values at 1440x900 in en-US, and behaviour through role and name: the column's paper and its line, the account
// at its head, the rows of the folders and of the app's own group (the history and the settings), the labels that start
// closed, the current row and its count, the rail, and the user at the foot with the user menu. The places (calendar,
// contacts…) are in the title bar, not here. Synthetic data only (the preview's sample workspace).
import { expect } from '@playwright/test';
import assert from './support/soft-assert.mjs';
import { openApp, css, box } from './support/compatto.mjs';

const { browser, page, errors } = await openApp();
const token = (name) =>
  page.evaluate((value) => {
    const probe = document.createElement('i');
    probe.style.color = `var(${value})`;
    document.body.append(probe);
    const resolved = getComputedStyle(probe).color;
    probe.remove();
    return resolved;
  }, name);

try {
  const sidebar = page.getByRole('navigation', { name: 'Sidebar' });
  const folders = sidebar.getByRole('list', { name: 'Folders' });
  // The app's own group has no heading: the history and the settings.
  const tools = sidebar.getByRole('list').filter({ has: page.getByRole('button', { name: /^Settings/ }) });
  const column = page.locator('[data-slot="sidebar"]');

  // (a) The column is Sigrid's: its own paper, and a line against the work. The account is its head.
  await expect(column.getByRole('combobox', { name: 'Account' })).toBeVisible();
  assert.equal(await css(column, 'background-color'), await token('--color-sidebar-paper'), 'the sidebar paper is Sigrid\'s');
  assert.equal(await css(column, 'border-right-width'), '1px', 'a line against the work');
  console.log('PASS The sidebar is Sigrid\'s column: its paper and a 1px line against the work');

  // (b) New message: a row of the sidebar that shows the key N.
  const compose = sidebar.getByRole('button', { name: 'New message' });
  await expect(compose.locator('kbd')).toHaveText('N');
  console.log('PASS New message is a row of the sidebar and shows N');

  // (c) The rows of a group are the same height, and not shorter than a dense control.
  await expect(tools).toHaveCount(1);
  assert.deepEqual(
    (await tools.getByRole('button').allInnerTexts()).map((text) => text.replace(/\d+/g, '').trim()),
    ['Activity history', 'Settings'],
    'the app\'s own group: the history, then the settings',
  );
  const height = (await box(folders.getByRole('button').first())).height;
  assert.ok(height >= 28, `a row is at least 28 px high (${height})`);
  for (const group of [folders, tools]) {
    const rows = group.getByRole('button');
    const count = await rows.count();
    assert.ok(count >= 2, 'the group has rows');
    for (let i = 0; i < count; i++) assert.equal((await box(rows.nth(i))).height, height, `row ${i} is as high as the first folder`);
  }
  console.log('PASS The rows of the folders and of the app\'s own group are all as high, and at least 28 px');

  // (c2) The labels start closed: their heading opens them.
  const labels = sidebar.getByRole('button', { name: 'Labels' });
  await expect(labels).toHaveAttribute('aria-expanded', 'false');
  await expect(sidebar.getByRole('list', { name: 'Labels' })).toBeHidden();
  await labels.click();
  await expect(labels).toHaveAttribute('aria-expanded', 'true');
  await expect(sidebar.getByRole('list', { name: 'Labels' }).getByRole('button').first()).toBeVisible();
  console.log('PASS The labels start closed and their heading opens them');

  // (d) The current folder is marked, and its count is shown.
  const inbox = folders.getByRole('button', { name: /^Inbox/ });
  await expect(inbox).toHaveAttribute('aria-current', 'page');
  await expect(inbox.locator('[data-slot="count"]')).toBeVisible();
  assert.equal(await folders.locator('[aria-current="page"]').count(), 1, 'one current row');
  console.log('PASS The current folder is marked and shows its count');

  // (e) The foot: the user, with the user menu at its end (Settings and the activity history).
  const foot = column.locator('[data-slot="sidebar-row"]');
  await expect(foot).toContainText('Alex');
  const menu = column.getByRole('button', { name: 'User menu' });
  await menu.click();
  const items = await page.getByRole('menuitem').allInnerTexts();
  assert.deepEqual(items.map((text) => text.trim()), ['Settings', 'Activity history']);
  await page.keyboard.press('Escape');
  await expect(menu).toBeFocused();
  console.log('PASS The user is at the foot, and the user menu offers Settings and the activity history');

  // (f) The rail: the column shrinks to icons, the account and the foot go, the rows keep their names, and the user menu
  //     is the user's avatar at the bottom.
  const collapse = column.getByRole('button', { name: 'Collapse the sidebar' });
  await expect(collapse).toBeVisible();
  // The rail is as wide as Sigrid makes it in the frame: well under the column, whatever its own measure.
  const wide = (await box(column)).width;
  await collapse.click();
  await expect(column).toHaveAttribute('data-collapsed');
  await expect.poll(async () => (await box(column)).width, { message: `the rail is narrow (the column is ${wide}px)` }).toBeLessThan(wide / 2);
  await expect(column.getByRole('combobox', { name: 'Account' })).toHaveCount(0);
  await expect(column.locator('[data-slot="sidebar-row"]')).toHaveCount(0);
  await expect(column.getByRole('button', { name: 'User menu' })).toHaveCount(1);
  await expect(folders.getByRole('button', { name: /^Inbox/ })).toBeVisible();
  await column.getByRole('button', { name: 'Expand the sidebar' }).click();
  await expect(column).not.toHaveAttribute('data-collapsed');
  await expect(column.getByRole('combobox', { name: 'Account' })).toBeVisible();
  console.log('PASS The rail drops the account and the foot, keeps the rows by name and the user menu, and widens again');

  assert.deepEqual(errors, [], `Page errors: ${errors.join('; ')}`);
} finally {
  await browser.close();
}
