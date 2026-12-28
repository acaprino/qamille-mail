import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';
import { chromium, expect } from '@playwright/test';

import { pickDate } from './support/dates.mjs';
const source = fs.readFileSync(new URL('../src/lib/search.ts', import.meta.url), 'utf8');
const compiled = ts.transpileModule(source, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
}).outputText;
const search = await import(
  `data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`
);
assert.deepEqual(search.queryParts('from:maria subject:"contratto firmato" (to:a OR to:b)'), [
  'from:maria',
  'subject:"contratto firmato"',
  '(to:a OR to:b)',
]);
assert.equal(
  search.withSearchFilter('(from:a OR from:b) around:2026-10-15/6d', 'around', '2026-10-15/14d'),
  '(from:a OR from:b) around:2026-10-15/14d',
);
assert.equal(
  search.withSearchFilter('from:a OR from:b', 'subject', 'contract'),
  '(from:a OR from:b) subject:contract',
);
// The people of the filters (filterValues, withPeople) are tests/search-query.mjs, which Verify runs.
assert.equal(search.removeSearchChip('(from:a OR from:b) subject:contract', 0), '');
assert.deepEqual(search.aroundRange('around:2026-10-15'), {
  day: '2026-10-15',
  radius: 6,
  start: '2026-10-09',
  end: '2026-10-21',
});
assert.equal(search.offsetISO('2028-02-29', 1), '2028-03-01');
assert.equal(search.canonicalSearchQuery('around:15/10/2026/3d', 'it-IT'), 'around:2026-10-15/3d');
assert.equal(search.canonicalSearchQuery('on:10/03/2026', 'en-US'), 'on:2026-10-03');
assert.equal(search.canonicalSearchQuery('on:10/03/2026', 'it-IT'), 'on:2026-03-10');
assert.equal(search.canonicalSearchDate('2026-02-31'), null);
assert.equal(search.recoverySuggestions('(from:a in:inbox OR from:b)', 'en-US', false).length, 0);
assert.equal(
  search.recoverySuggestions('from:maria between:2026-10-01..2026-10-31', 'it-IT', false)[0].query,
  'from:maria between:2026-09-24..2026-11-07',
);
assert.deepEqual(search.markedParts('A proposal for Q4', ['proposal']), [
  { text: 'A ', match: false },
  { text: 'proposal', match: true },
  { text: ' for Q4', match: false },
]);
console.log('PASS query builders preserve boolean groups, quoted phrases and calendar ranges');
if (process.argv.includes('--utilities-only')) process.exit(0);

const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--force-prefers-reduced-motion'] });
const context = await browser.newContext({
  viewport: { width: 1440, height: 1000 },
  locale: 'en-US',
  timezoneId: 'Europe/Rome',
});
const page = await context.newPage();
const errors = [];
page.on('pageerror', (error) => errors.push(error.message));
const screenshots = new URL('../../checks/search-ui/', import.meta.url);
fs.mkdirSync(screenshots, { recursive: true });

async function settled() {
  await expect(page.locator('.mail-list')).toHaveAttribute('aria-busy', 'false');
}
async function query(text) {
  const input = page.getByRole('searchbox', { name: 'Search mail', exact: true });
  await input.fill(text);
  await input.press('Enter');
  await settled();
}
// What narrows a search is one panel that opens from the search field; the form of every filter is behind «Advanced filters».
const panel = page.locator('#search-filters-popover');
async function openForm(name = 'Search mail', advanced = 'Advanced filters') {
  await page.getByRole('searchbox', { name, exact: true }).click();
  await panel.getByRole('button', { name: new RegExp(`^${advanced}`) }).click();
}

try {
  await page.goto(process.env.QAMILLE_PREVIEW_URL || 'http://127.0.0.1:1420');
  await page.getByRole('searchbox', { name: 'Search mail', exact: true }).waitFor();
  assert.equal(
    await page.evaluate(() => '__TAURI_INTERNALS__' in window),
    false,
    'Search UI tests must use the isolated browser preview',
  );

  const search = page.getByRole('searchbox', { name: 'Search mail', exact: true });
  const head = page.locator('[data-slot="sidebar-head"]');
  await expect(head.locator('[data-slot="sidebar-collapse"]')).toBeVisible();
  await expect(head.getByRole('button', { name: /^Account · / })).toBeVisible();
  const reader = page.locator('[data-slot="content-split-main"]');
  const original = await reader.boundingBox();
  assert.ok(original);
  await query('Dinner on');
  await expect(search).toHaveValue('Dinner on');
  await expect(page.locator('[data-slot="item-row-title"] mark').filter({ hasText: /^Dinner$/ }).first()).toBeVisible();
  await expect(page.locator('[data-search-chip]')).toHaveCount(0);
  await expect(page.getByRole('combobox', { name: 'Order by' })).toContainText('Newest first');
  assert.deepEqual(await reader.boundingBox(), original, 'search must not move or shrink the reader');
  await query('');
  await search.click();
  await panel.getByRole('button', { name: 'With attachment', exact: true }).click();
  await panel.getByRole('button', { name: 'Advanced filters', exact: true }).click();
  await panel.getByRole('button', { name: 'Apply', exact: true }).click();
  await expect(search).toHaveValue(/has:attachment/);
  // What the form cannot show whole stays as it is written: only the field that changed goes into the query.
  await query('subject:Dinner OR subject:Photos');
  await openForm();
  await panel.getByRole('combobox', { name: 'State', exact: true }).click();
  await page.getByRole('option', { name: 'Unread', exact: true }).click();
  await panel.getByRole('button', { name: 'Apply', exact: true }).click();
  await expect(search).toHaveValue('(subject:Dinner OR subject:Photos) is:unread');
  await query('');

  const bounds = 'after:2026-10-01 before:2026-11-01';
  await query(bounds);
  await openForm();
  await panel.getByRole('combobox', { name: 'From', exact: true }).fill('maria@example.com');
  await panel.getByRole('button', { name: 'Apply', exact: true }).click();
  await expect(search).toHaveValue(/after:2026-10-01/);
  await expect(search).toHaveValue(/before:2026-11-01/);
  await expect(search).toHaveValue(/from:maria@example.com/);
  await openForm();
  await panel.getByRole('button', { name: 'Clear', exact: true }).click();
  await panel.getByRole('button', { name: 'Apply', exact: true }).click();
  await expect(search).toHaveValue('');

  await openForm();
  await panel.getByRole('combobox', { name: 'When' }).click();
  await page.getByRole('option', { name: 'Around a date', exact: true }).click();
  // The date field is Sigrid's: a button that opens a calendar, where the day is chosen.
  await pickDate(page, panel.getByLabel('Date', { exact: true }), '2026-10-15');
  assert.match(
    await panel.getByTestId('search-date-preview').innerText(),
    /October 9, 2026.*October 21, 2026/s,
  );
  assert.match(await panel.getByTestId('search-date-preview').innerText(), /13 days included/);
  await page.screenshot({
    path: new URL('around-desktop.png', screenshots).pathname.replace(/^\/([A-Z]:)/, '$1'),
  });
  await page.setViewportSize({ width: 900, height: 900 });
  const box = await panel.boundingBox();
  assert.ok(
    box && box.x >= 0 && box.x + box.width <= 900,
    'Date filter remains in the viewport at 900px',
  );
  await page.screenshot({
    path: new URL('around-900.png', screenshots).pathname.replace(/^\/([A-Z]:)/, '$1'),
  });
  await panel.getByRole('button', { name: 'Apply', exact: true }).click();
  assert.equal(
    await page.getByRole('searchbox', { name: 'Search mail', exact: true }).inputValue(),
    'around:2026-10-15/6d',
  );
  await settled();
  console.log('PASS visual around-date filter includes ±6 days and fits desktop/narrow viewports');

  await page.getByRole('button', { name: 'I can’t find it', exact: true }).click();
  await page.getByRole('button', { name: 'Try 14 days before and after', exact: true }).click();
  assert.equal(
    await page.getByRole('searchbox', { name: 'Search mail', exact: true }).inputValue(),
    'around:2026-10-15/14d',
  );
  await settled();
  await page.getByRole('button', { name: 'Undo change', exact: true }).click();
  assert.equal(
    await page.getByRole('searchbox', { name: 'Search mail', exact: true }).inputValue(),
    'around:2026-10-15/6d',
  );
  console.log('PASS recovery widens one filter and undo restores the original query');

  await page.setViewportSize({ width: 1440, height: 1000 });
  await query('Dinner');
  await page.locator('[data-mail-open]', { hasText: 'Dinner on Saturday?' }).waitFor();
  const before = await page.locator('[data-mail-open]').count();
  await query('around:2026-02-31');
  await page.locator('[data-search-error]').waitFor();
  assert.equal(
    await page.locator('[data-mail-open]').count(),
    before,
    'Invalid queries keep the last valid results',
  );
  assert.match(await page.locator('[data-search-error]').innerText(), /Dinner/);
  await page.getByRole('button', { name: 'Search as text', exact: true }).click();
  assert.equal(
    await page.getByRole('searchbox', { name: 'Search mail', exact: true }).inputValue(),
    '"around:2026-02-31"',
  );
  await settled();
  console.log(
    'PASS invalid date stays visible, preserves results, and offers literal-text recovery',
  );

  await query('');
  await openForm();
  await panel.getByPlaceholder('Name or email, several allowed').first().fill('maria@client-example.com');
  await page.screenshot({
    path: new URL('person-desktop.png', screenshots).pathname.replace(/^\/([A-Z]:)/, '$1'),
  });
  await panel.getByRole('button', { name: 'Apply', exact: true }).click();
  await settled();
  await page
    .locator('[data-mail-open]', { hasText: 'Q4 proposal: can you review by Thursday?' })
    .waitFor();
  await expect(page.locator('[data-mail-open]')).toHaveCount(1);
  await openForm();
  await panel.getByRole('combobox', { name: 'When' }).click();
  await page.getByRole('option', { name: 'Exact day', exact: true }).click();
  await panel.getByLabel('Date', { exact: true }).press('Escape');
  assert.equal(
    await page
      .getByRole('searchbox', { name: 'Search mail', exact: true })
      .evaluate((input) => input === document.activeElement),
    true,
  );
  console.log('PASS exact sender filtering and Escape restores search focus');

  await query('(from:maria@client-example.com OR from:alex.home@example.org)');
  await search.click();
  await panel.waitFor();
  assert.equal(await page.locator('[data-search-chip]').count(), 1);
  await page.locator('[data-search-chip-remove]').click();
  assert.equal(
    await page.getByRole('searchbox', { name: 'Search mail', exact: true }).inputValue(),
    '',
  );
  console.log('PASS boolean query chips preserve grouping and clear safely');
  await search.press('Escape');

  await page.getByRole('button', { name: /^Settings/ }).click();
  await page.getByRole('combobox', { name: 'Regional format', exact: true }).click();
  await page.getByRole('option', { name: 'it-IT', exact: true }).click();
  await page.getByRole('button', { name: 'Save changes', exact: true }).click();
  // Back to the mail (the sidebar of Settings has its own sections), in the language the settings just changed.
  await page.locator('[data-slot="toolbar-tabs"]').getByRole('button', { name: /^(Mail|Posta)$/ }).click();
  await page.locator('[data-slot="sidebar"]').getByRole('button', { name: /^(Inbox|Posta in arrivo)/ }).first().click();
  await page.getByRole('searchbox', { name: 'Cerca email', exact: true }).waitFor();
  await openForm('Cerca email', 'Filtri avanzati');
  await panel.getByRole('combobox', { name: 'Quando' }).click();
  await page.getByRole('option', { name: 'Intorno a una data', exact: true }).click();
  await pickDate(page, panel.getByLabel('Data', { exact: true }), '2026-10-15');
  assert.match(
    await panel.getByTestId('search-date-preview').innerText(),
    /9 ottobre 2026.*21 ottobre 2026/s,
  );
  await page.screenshot({
    path: new URL('around-italian.png', screenshots).pathname.replace(/^\/([A-Z]:)/, '$1'),
  });
  console.log('PASS Italian search labels and readable dates');

  await panel.getByLabel('Data', { exact: true }).press('Escape');
  await panel.waitFor({ state: 'hidden' });
  const field = () => page.evaluate(() => {
    const box = document.querySelector('.global-search');
    const input = box.querySelector('input').getBoundingClientRect();
    return { wide: box.getBoundingClientRect().width >= 96, own: box.contains(document.elementFromPoint(input.right - 4, input.top + input.height / 2)) };
  });
  for (let width = 1280; width >= 620; width -= 20) {
    await page.setViewportSize({ width, height: 640 });
    await expect.poll(field, { message: `${width} px` }).toEqual({ wide: true, own: true });
  }
  // The list and the message stay side by side in the smallest window.
  await page.setViewportSize({ width: 984, height: 640 });
  await page.locator('[data-mail-open]').first().click();
  await expect(page.locator('.mail-row').first()).toBeVisible();
  await expect(page.locator('[data-slot="content-split-main"]')).toBeVisible();
  console.log('PASS the search field keeps its room at every width');
  assert.deepEqual(errors, [], `Uncaught browser errors: ${errors.join('; ')}`);
} catch (error) {
  await page
    .screenshot({ path: new URL('failure.png', screenshots).pathname.replace(/^\/([A-Z]:)/, '$1') })
    .catch(() => {});
  console.error('Browser errors:', errors);
  throw error;
} finally {
  await browser.close();
}
