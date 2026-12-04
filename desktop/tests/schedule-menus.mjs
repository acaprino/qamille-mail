// The dates of the reader's «More actions» (lib/schedule.ts): the engine's presets (rules.rs, `Preset`, through
// `schedule_presets`) as submenus — Snooze until…, To do by…, Waiting for a reply… — and «To do» in two groups, what has a
// date (the nearest first, the date on the row) and «Someday», what was set aside without one. Browser preview, which
// plays the engine; synthetic data only (sample.json).
import { chromium, expect } from '@playwright/test';
import assert from './support/soft-assert.mjs';
import { openAllGroups } from './support/groups.mjs';

const url = process.env.QAMILLE_PREVIEW_URL || 'http://127.0.0.1:1420';
const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--force-prefers-reduced-motion'] });
const page = await browser.newPage({ locale: 'en-US', viewport: { width: 1440, height: 900 } });
const errors = [];
page.on('pageerror', (error) => errors.push(error.message));
page.setDefaultTimeout(15000);

const subjects = {
  dated: 'Q4 proposal: can you review by Thursday?', // due in the sample
  aside: 'Design review moved to 3 pm',
  due: 'Dinner on Saturday?',
  snooze: 'Invoice #2291 for October',
  wait: 'Photos from the trip',
};
const reader = page.getByRole('region', { name: 'Reading pane' });
const row = (subject) => page.locator('.mail-row', { hasText: subject });
const sidebar = page.getByRole('navigation', { name: 'Sidebar' });
const folder = (name) => sidebar.getByRole('button', { name: new RegExp(`^${name}`) });
async function openMessage(subject) {
  await openAllGroups(page);
  await row(subject).locator('[data-slot=item-row-button]').click();
  await expect(reader.getByRole('heading', { name: subject, exact: true })).toBeVisible();
}
/** More actions → `submenu` → the item whose name starts with `item` (the name also holds when it lands). */
async function choose(submenu, item) {
  await reader.getByRole('button', { name: 'More message actions', exact: true }).click();
  const menu = page.getByRole('menu', { name: 'Message actions' });
  await menu.getByRole('menuitem', { name: submenu, exact: true }).click();
  const sub = page.getByRole('menu', { name: submenu });
  await expect(sub).toBeVisible();
  const texts = await sub.getByRole('menuitem').allInnerTexts();
  const entry = sub.getByRole('menuitem', { name: item });
  await expect(entry).toHaveCount(1);
  await entry.click();
  // A choice closes the submenu and the menu, as any command of the menu does.
  await expect(page.getByRole('menu')).toHaveCount(0);
  return texts;
}
/** The headings and the rows of the list, in order, by their text. */
const listOrder = () =>
  page.locator('[data-slot=item-group-heading] button, .mail-row').evaluateAll((nodes) =>
    nodes.map((node) => (node.matches('[data-slot=item-group-heading] button') ? `# ${node.textContent.replace(/\d+/g, '').trim()}` : node.textContent)),
  );

try {
  await page.goto(url);
  await expect(page.locator('.mail-row').first()).toBeVisible();

  // Snooze until… offers the engine's presets with when they land; Someday is not a snooze.
  await openMessage(subjects.snooze);
  const snoozes = await choose('Snooze until…', /^Tomorrow(?! evening)/);
  assert.ok(snoozes.length >= 3, `the presets of a snooze: ${snoozes}`);
  assert.ok(snoozes.every((text) => !/Someday/.test(text)), 'Someday is not a snooze');
  assert.ok(snoozes.every((text) => /\d/.test(text)), `each preset says when it lands: ${snoozes}`);
  await expect(row(subjects.snooze)).toHaveCount(0);
  await folder('Snoozed').click();
  await expect(row(subjects.snooze)).toHaveCount(1);
  console.log('PASS Snooze until… offers the presets with their time, and Tomorrow snoozes the message');

  // Waiting for a reply… offers the days; one week takes the message out of the inbox into Waiting.
  await folder('Inbox').click();
  await openMessage(subjects.wait);
  await choose('Waiting for a reply…', /^In a week/);
  await expect(row(subjects.wait)).toHaveCount(0);
  await folder('Waiting').click();
  await expect(row(subjects.wait)).toHaveCount(1);
  console.log('PASS Waiting for a reply… waits a chosen number of days');

  // To do by… gives a date; Set aside is «Someday». The To do list shows both groups, the dated first.
  await folder('Inbox').click();
  await openMessage(subjects.due);
  // In a month is always offered: Next week is left out on a Sunday, when it lands with Tomorrow (Monday, 9:00).
  await choose('To do by…', /^In a month/);
  await openMessage(subjects.aside);
  await reader.getByRole('button', { name: 'More message actions', exact: true }).click();
  await page.getByRole('menuitemcheckbox', { name: 'Set aside' }).click();
  await folder('To do').click();
  await expect(page.locator('[data-slot=item-group-heading] button', { hasText: 'Someday' })).toBeVisible();
  const order = await listOrder();
  const at = (text) => order.findIndex((entry) => entry.includes(text));
  assert.equal(order[0], '# With a date', `the dated group comes first: ${order}`);
  assert.ok(at('# Someday') > at(subjects.due), `Someday comes after the dated rows: ${order}`);
  assert.ok(at(subjects.dated) < at(subjects.due), 'the nearest date first (the sample one is earlier than a month from now)');
  assert.ok(at(subjects.aside) > at('# Someday'), 'a message set aside is in Someday');
  await expect(row(subjects.due).locator('time')).toHaveAttribute('title', /^To do by /);
  await expect(row(subjects.aside).locator('time')).not.toHaveAttribute('title', /^To do by /);
  console.log('PASS To do by… dates a message; To do shows With a date (nearest first, the date on the row) and Someday');

  // Remove the due date: the message goes back among the rest, and out of the dated group.
  await openMessage(subjects.due);
  await choose('To do by…', 'Remove the due date');
  await expect.poll(async () => (await listOrder()).findIndex((entry) => entry.includes(subjects.due))).toBe(-1);
  console.log('PASS Remove the due date takes the message out of To do');

  assert.deepEqual(errors, [], `Page errors: ${errors.join('; ')}`);
} finally {
  await browser.close();
}
