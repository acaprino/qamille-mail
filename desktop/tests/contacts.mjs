// Contacts flows against the browser preview backend: no real address book is touched.
import { chromium, expect } from '@playwright/test';
import assert from 'node:assert/strict';

const base = process.env.QAMILLE_PREVIEW_URL || 'http://127.0.0.1:1420';
const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--force-prefers-reduced-motion'] });
const context = await browser.newContext({ locale: 'en-US', viewport: { width: 1280, height: 860 } });
const page = await context.newPage();
const errors = [];
page.on('pageerror', (error) => errors.push(error.message));
await page.goto(base);
await page.locator('[data-compose-main]').waitFor();

const row = (name) => page.getByRole('list', { name: 'Contacts' }).getByRole('button', { name: new RegExp(name) });
// The Ark Checkbox draws its own box and hides the input: a click goes to the visible row.
const tick = (scope, name) => scope.locator('[data-scope="checkbox"][data-part="root"]').filter({ hasText: name });
// The notes of the contacts column (the consent, the merge undone) are Sigrid's Note: a region of its own, no role.
const note = (text) => page.locator('[data-slot="note"]').filter({ hasText: text });
// «Show hidden» is an item of the address book actions menu, a menu item that is checked or not.
async function showHidden(on) {
  const trigger = page.getByRole('button', { name: 'More address book actions' });
  await trigger.click();
  const item = page.getByRole('menuitemcheckbox', { name: 'Show hidden' });
  if ((await item.getAttribute('aria-checked') === 'true') !== on) await item.click();
  else await item.press('Escape');
  await expect(trigger).toHaveAttribute('aria-expanded', 'false');
  await expect(page.getByRole('menu', { name: 'Address book actions' })).toBeHidden();
}
// The rarer actions on the open contact (hide, show again, delete) are in its «More» menu.
const contactMenu = () => page.getByRole('button', { name: 'More contact actions' });
const contactAction = async (name) => {
  await contactMenu().click();
  await page.getByRole('menuitem', { name }).click();
};
const hasContactAction = async (name) => {
  await contactMenu().click();
  const count = await page.getByRole('menuitem', { name }).count();
  await page.keyboard.press('Escape');
  return count > 0;
};
const duplicatesButton = () => page.getByRole('button', { name: /^Duplicates/ });
const results = [];
async function step(name, work) {
  await work();
  results.push(name);
  console.log(`PASS ${name}`);
}
// The preview answers at once. Here Contacts opens in a page of its own where a command can wait: `held` runs in it first
// and sets `window.held(command)`, which returns the promise to answer with, or nothing to let the preview answer.
const slowPage = async (held) => {
  const other = await context.newPage();
  await other.route(/\/src\/lib\/api\.ts/, async (route) => {
    const response = await route.fetch();
    const code = await response.text();
    const body = code.replace('previewCommand(command, args)', 'window.held?.(command) ?? previewCommand(command, args)');
    assert.notEqual(body, code);
    await route.fulfill({ response, body });
  });
  await other.addInitScript(held);
  await other.goto(base);
  await other.locator('[data-slot="toolbar-tabs"]').getByRole('button', { name: 'Contacts' }).click();
  return other;
};

try {
  await step('Contacts opens from the sidebar with a heading and the unified list', async () => {
    await page.locator('[data-slot="toolbar-tabs"]').getByRole('button', { name: 'Contacts' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Contacts' })).toHaveCount(1);
    await expect(row('Ada Lovelace')).toHaveCount(1);
  });

  await step('A Google book without read consent shows a bar that asks for it', async () => {
    const bar = note('needs your permission');
    await expect(bar).toContainText('alex@studio-example.com');
    await page.getByRole('button', { name: 'More address book actions' }).click();
    await page.getByRole('menuitem', { name: 'Refresh now' }).click();
    await expect(bar).toContainText('Address books not updated.');
    await expect(page.getByText('Address books updated', { exact: true })).toHaveCount(0);
    await bar.getByRole('button', { name: 'Allow reading' }).click();
    await expect(note('needs your permission')).toHaveCount(0);
    await expect(page.getByText('Address books not updated.')).toHaveCount(0);
    await expect(page.getByText('Address books updated', { exact: true })).toBeVisible();
  });

  await step('A person in two books is one row that shows both origins', async () => {
    const ada = row('Ada Lovelace');
    await expect(ada).toContainText('Local');
    await expect(ada).toContainText('Google · alex@studio-example.com');
    await expect(page.getByRole('list', { name: 'Contacts' }).getByRole('button', { name: /Ada L\./ })).toHaveCount(0);
  });

  await step('Search narrows the list and the origin filter keeps only that book', async () => {
    await page.getByRole('searchbox', { name: 'Search contacts' }).fill('bea');
    await expect(row('Bea Verdi')).toHaveCount(1);
    await expect(row('Ada Lovelace')).toHaveCount(0);
    await page.getByRole('searchbox', { name: 'Search contacts' }).fill('');
    // The address books are rows of the sidebar while the contacts are in sight.
    await page.locator('[data-slot="sidebar"]').getByRole('button', { name: 'Google · alex.home@example.org', exact: true }).click();
    await expect(row('Mario Rossi')).toHaveCount(1);
    await expect(row('Bea Verdi')).toHaveCount(0);
    await page.locator('[data-slot="sidebar"]').getByRole('button', { name: 'All address books', exact: true }).click();
  });

  await step('A new contact cannot be saved without choosing an address book', async () => {
    await page.getByRole('button', { name: 'New contact' }).click();
    const dialog = page.getByRole('dialog', { name: 'New contact' });
    await dialog.getByLabel('Name', { exact: true }).fill('Carla Neri');
    await dialog.getByRole('button', { name: 'Save' }).click();
    await expect(dialog.getByRole('alert')).toContainText('Choose an address book');
    await expect(dialog).toBeVisible();
    await dialog.getByRole('combobox', { name: 'Address book', exact: true }).click();
    await page.getByRole('option', { name: 'Local' }).click();
    await dialog.getByRole('button', { name: 'Save' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(row('Carla Neri')).toHaveCount(1);
  });

  await step('Saving a name preserves a company changed during editing and keeps a conflicting draft open', async () => {
    const changeElsewhere = (patch) => page.evaluate(async (update) => {
      const { previewCommand } = await import('/src/lib/preview.ts');
      const { items } = await previewCommand('contacts_list', { query: { text: 'Carla' } });
      const card = items[0];
      await previewCommand('contacts_update', {
        id: card.id, base: card.fields, fields: { ...card.fields, ...update },
        originKeys: card.origins.filter((origin) => origin.writable).map((origin) => origin.key),
      });
    }, patch);
    await row('Carla Neri').click();
    const edit = page.getByRole('button', { name: 'Edit', exact: true });
    const dialog = page.getByRole('dialog', { name: 'Edit contact' });
    const name = dialog.getByLabel('Name', { exact: true });
    const save = dialog.getByRole('button', { name: 'Save', exact: true });
    await edit.click();
    await name.fill('Carla Nuova');
    await changeElsewhere({ org: 'Changed elsewhere' });
    await save.click();
    await expect(dialog).toHaveCount(0);
    await expect(row('Carla Nuova')).toBeVisible();
    await edit.click();
    await expect(dialog.getByLabel('Company', { exact: true })).toHaveValue('Changed elsewhere');
    await name.fill('Carla Draft');
    await changeElsewhere({ name: 'Carla Remote' });
    await save.click();
    await expect(dialog.getByRole('alert')).toContainText('This contact changed');
    await expect(name).toHaveValue('Carla Draft');
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    await expect(row('Carla Remote')).toBeVisible();
  });

  await step('The form warns about a similar contact before saving', async () => {
    await page.getByRole('button', { name: 'New contact' }).click();
    const dialog = page.getByRole('dialog', { name: 'New contact' });
    await dialog.getByLabel('Email 1', { exact: true }).fill('ada@example.test');
    await dialog.getByLabel('Email 1', { exact: true }).blur();
    await expect(dialog.getByRole('status')).toContainText('Ada Lovelace');
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    await expect(dialog).toHaveCount(0);
  });

  await step('The warning of a double stays when the answer on the name alone comes last', async () => {
    const other = await slowPage(() => {
      let asked = 0;
      window.held = (command) => {
        if (command === 'contacts_similar' && ++asked === 1) return new Promise((resolve) => (window.answerTheName = () => resolve([])));
      };
    });
    await other.getByRole('button', { name: 'New contact' }).click();
    const dialog = other.getByRole('dialog', { name: 'New contact' });
    await dialog.getByLabel('Name', { exact: true }).fill('Zed Nobody');
    await dialog.getByLabel('Email 1', { exact: true }).fill('ada@example.test');
    await dialog.getByLabel('Email 1', { exact: true }).blur();
    await expect(dialog.getByRole('status')).toContainText('Ada Lovelace');
    await other.evaluate(() => {
      window.answerTheName();
      return new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    });
    await expect(dialog.getByRole('status')).toContainText('Ada Lovelace', { timeout: 1000 });
    await other.close();
  });

  await step('A contact seen only in mail is read-only and can be added to a book', async () => {
    await row('Maria Rossi').click();
    await expect(page.getByRole('heading', { level: 2, name: 'Maria Rossi' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Edit' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Add to contacts' }).click();
    const dialog = page.getByRole('dialog', { name: 'New contact' });
    await expect(dialog.getByLabel('Name', { exact: true })).toHaveValue('Maria Rossi');
    await expect(dialog.getByRole('combobox', { name: 'Address book', exact: true })).toContainText('Local');
    await dialog.getByRole('button', { name: 'Cancel' }).click();
  });

  await step('Duplicates panel offers exactly three answers per group', async () => {
    await expect(duplicatesButton()).toContainText('2');
    await duplicatesButton().click();
    const panel = page.getByRole('region', { name: 'Duplicates' });
    const groups = panel.getByRole('article');
    await expect(groups).toHaveCount(2);
    for (const group of await groups.all()) {
      await expect(group.getByRole('button')).toHaveCount(3);
      await expect(group.getByRole('button', { name: 'Same person' })).toBeVisible();
      await expect(group.getByRole('button', { name: 'Merge…' })).toBeVisible();
      await expect(group.getByRole('button', { name: 'Different people' })).toBeVisible();
    }
  });

  await step('Same person silences the signal without removing anything', async () => {
    const panel = page.getByRole('region', { name: 'Duplicates' });
    await panel.getByRole('article').filter({ hasText: 'Ada' }).getByRole('button', { name: 'Same person' }).click();
    await expect(panel.getByRole('article')).toHaveCount(1);
    await expect(duplicatesButton()).toContainText('1');
    await page.getByRole('button', { name: 'Close duplicates' }).click();
    await expect(row('Ada Lovelace')).toContainText('Google · alex@studio-example.com');
  });

  await step('Merge asks where to keep the contact, previews each book and blocks zero books', async () => {
    await duplicatesButton().click();
    await page.getByRole('region', { name: 'Duplicates' }).getByRole('article').getByRole('button', { name: 'Merge…' }).click();
    const dialog = page.getByRole('dialog', { name: 'Merge contacts' });
    const confirm = dialog.getByRole('button', { name: /^Merge/ }).last();
    await dialog.getByRole('button', { name: 'Only in one' }).click();
    await expect(dialog.getByRole('checkbox', { checked: true })).toHaveCount(1);
    await dialog.locator('[data-scope="checkbox"][data-part="root"][data-state="checked"]').click();
    await expect(confirm).toBeDisabled();
    await tick(dialog, 'Local').click();
    await expect(dialog.getByRole('checkbox', { name: 'Local' })).toBeChecked();
    const preview = dialog.getByRole('list', { name: 'What will happen' });
    await expect(preview).toContainText('Local');
    await expect(preview).toContainText('will be removed');
    await expect(confirm).toContainText('delete');
    await confirm.click();
    await expect(dialog).toHaveCount(0);
    await expect(row('Mario Rossi')).toHaveCount(1);
    await expect(row('Mario Rossi')).not.toContainText('Google');
    await expect(duplicatesButton()).toHaveCount(0);
  });

  await step('Undo merge brings the removed copy back and the duplicate signal returns', async () => {
    const banner = note('Contacts merged');
    await expect(banner).toBeVisible();
    await banner.getByRole('button', { name: 'Undo merge' }).click();
    await expect(note('Contacts merged')).toHaveCount(0);
    await expect(row('Mario Rossi')).toHaveCount(2);
    await expect(page.getByRole('list', { name: 'Contacts' }).getByRole('button', { name: /Mario Rossi.*Google/s })).toHaveCount(1);
    await expect(duplicatesButton()).toHaveCount(1);
    await page.getByRole('button', { name: 'Close duplicates' }).click();
  });

  await step('Delete asks per book and Hide removes a mail-only contact from the list', async () => {
    await row('Bea Verdi').click();
    await contactAction('Delete…');
    const dialog = page.getByRole('dialog', { name: 'Delete contact' });
    await tick(dialog, 'Local').click();
    await dialog.getByRole('button', { name: 'Delete', exact: true }).click();
    await expect(row('Bea Verdi')).toHaveCount(0);
    await row('Sofia').click();
    assert.equal(await hasContactAction('Delete…'), false);
    await contactAction('Hide');
    await expect(row('Sofia')).toHaveCount(0);
  });

  await step('Show hidden lists a hidden contact and Show again restores it for good', async () => {
    await showHidden(true);
    await expect(row('Sofia')).toHaveCount(1);
    await row('Sofia').click();
    assert.equal(await hasContactAction('Hide'), false);
    await contactAction('Show again');
    await showHidden(false);
    await expect(row('Sofia')).toHaveCount(1);
  });

  await step('Two contacts with only the same name can be reviewed, without a count that asks for it', async () => {
    const before = await duplicatesButton().textContent();
    await page.evaluate(async () => {
      const { previewCommand } = await import('/src/lib/preview.ts');
      const { emptyContact } = await import('/src/lib/types.ts');
      for (const [book, value] of [['local', '333 1234567'], ['google:1', '333 7654321']])
        await previewCommand('contacts_create', { book, fields: { ...emptyContact(), name: 'Bruno Verdi', phones: [{ label: '', value }] } });
    });
    await showHidden(true);
    await showHidden(false);
    await expect(row('Bruno Verdi')).toHaveCount(2);
    assert.equal(await duplicatesButton().textContent(), before);
    await duplicatesButton().click();
    const pair = page.getByRole('region', { name: 'Duplicates' }).getByRole('article').filter({ hasText: 'Bruno Verdi' });
    await expect(pair).toHaveCount(1);
    await page.getByRole('button', { name: 'Close duplicates' }).click();
  });

  await step('The wait for Google can be stopped while a contact is saved', async () => {
    // As when Google's page is never answered.
    const other = await slowPage(() => {
      window.held = (command) => {
        if (command === 'contacts_authorize')
          return new Promise((_, reject) => (window.stopConsent = () => reject(new Error('Sign-in stopped.'))));
        if (command === 'cancel_google_sign_in') return window.stopConsent(), Promise.resolve(true);
      };
    });
    const allow = other.getByRole('button', { name: 'Allow reading' });
    await allow.click();
    await expect(allow).toHaveCount(0);
    await other.getByRole('button', { name: 'Stop waiting' }).click();
    await expect(allow).toBeEnabled();
    await expect(other.getByText('Sign-in stopped.')).toHaveCount(0);
    await other.close();
  });

  await step('Later contact pages can be opened and a new search returns to the first page', async () => {
    await page.evaluate(async () => {
      const { previewCommand } = await import('/src/lib/preview.ts');
      const { emptyContact } = await import('/src/lib/types.ts');
      for (let i = 0; i <= 500; i++) {
        const name = 'Page fixture ' + String(i).padStart(3, '0');
        await previewCommand('contacts_create', { book: 'local', fields: { ...emptyContact(), name } });
      }
    });
    const search = page.getByRole('searchbox', { name: 'Search contacts' });
    await search.fill('Page fixture');
    const more = page.getByRole('button', { name: 'Load more contacts' });
    await expect(row('Page fixture 500')).toHaveCount(0);
    await row('Page fixture 499').click();
    await more.click();
    await expect(row('Page fixture 500')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Page fixture 499' })).toBeVisible();
    await row('Page fixture 500').click();
    await expect(page.getByRole('heading', { name: 'Page fixture 500' })).toBeVisible();
    await search.fill('Page fixture 000');
    await expect(row('Page fixture 000')).toBeVisible();
    await expect(row('Page fixture 500')).toHaveCount(0);
    await expect(more).toHaveCount(0);
    await search.fill('');
  });

  await step('A contact saved after the first page opens and is in the list', async () => {
    const opened = (name) => page.getByRole('heading', { level: 2, name, exact: true });
    await expect(row('Ada Lovelace')).toHaveCount(1); // the search of the step before is over: the whole list is back
    await page.getByRole('button', { name: 'New contact' }).click();
    const created = page.getByRole('dialog', { name: 'New contact' });
    await created.getByLabel('Name', { exact: true }).fill('Zz last of all');
    await created.getByRole('button', { name: 'Save' }).click();
    await expect(opened('Zz last of all')).toBeVisible();
    await expect(row('Zz last of all')).toHaveCount(1);
    await expect(row('Page fixture 500')).toHaveCount(1); // the ones in between are there too
    // Another reading that nobody asked for, as the program starts after every save: «Refresh now» is there again when it is over.
    const actions = page.getByRole('button', { name: 'More address book actions' });
    await actions.click();
    await page.getByRole('menuitem', { name: 'Refresh now' }).click();
    await expect(actions).toHaveAttribute('aria-expanded', 'false');
    await actions.click();
    await expect(page.getByRole('menuitem', { name: 'Refresh now' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(opened('Zz last of all')).toBeVisible();
  });

  await step('The composer completes recipients from the unified book', async () => {
    await page.getByRole('button', { name: /^New message/ }).click();
    const to = page.getByRole('combobox', { name: 'To', exact: true });
    await to.fill('mar');
    const options = page.getByRole('listbox', { name: 'Suggestions from your contacts' });
    await expect(options.getByRole('option', { name: /Mario Rossi/ }).first()).toBeVisible();
    await options.getByRole('option', { name: /Mario Rossi/ }).first().click();
    // The pick is a chip that carries the whole entry, and the box is empty for the next address.
    await expect(page.locator('.composer-panel [data-part="item-preview"]').first()).toHaveAttribute('data-value', /^Mario Rossi <[^>]+@acme\.test>$/);
    await expect(to).toHaveValue('');
  });

  await step('Settings has a Contacts section that saves the priority order', async () => {
    await page.goto(base);
    await page.locator('[data-compose-main]').waitFor();
    await page.getByRole('button', { name: /^Settings/ }).click();
    await page.locator('.settings-nav').getByRole('button', { name: 'Contacts', exact: true }).click();
    await expect(page.getByRole('heading', { level: 2, name: 'Contacts' })).toBeVisible();
    const order = page.getByRole('list', { name: 'Order of address books' });
    await expect(order.getByRole('listitem').first()).toContainText('Local');
    await order.getByRole('button', { name: /^Move down: Local/ }).click();
    await expect(order.getByRole('listitem').first()).not.toContainText('Local');
    await page.getByLabel('Address names never treated as one person (comma-separated)').fill('ciao, info');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Saved', exact: true })).toBeVisible();
  });

  await step('What is typed before the settings are read stays, and the order of the books still comes in', async () => {
    await page.goto(base);
    await page.locator('[data-compose-main]').waitFor();
    await page.getByRole('button', { name: /^Settings/ }).click();
    await page.evaluate(() => {
      window.__previewCommandBarrier = { contacts_settings: new Promise((resolve) => { window.answerSettings = resolve; }) };
    });
    await page.locator('.settings-nav').getByRole('button', { name: 'Contacts', exact: true }).click();
    const shared = page.getByLabel('Address names never treated as one person (comma-separated)');
    await shared.fill('reception');
    await page.evaluate(() => {
      window.__previewCommandBarrier = {};
      window.answerSettings();
    });
    await expect(page.getByRole('list', { name: 'Order of address books' }).getByRole('listitem').first()).toContainText('Local');
    await expect(shared).toHaveValue('reception');
    await expect(page.getByRole('button', { name: 'Save', exact: true })).toBeEnabled();
  });

  assert.deepEqual(errors, [], `Page errors: ${errors.join('; ')}`);
  console.log(`${results.length} contacts steps passed`);
} finally {
  await browser.close();
}
