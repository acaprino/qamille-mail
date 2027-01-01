import { row } from '../setup.mjs';

const panel = page => page.locator('#search-filters-popover');
const search = page => page.getByRole('searchbox', { name: 'Cerca email', exact: true });
const select = (page, name) => panel(page).getByRole('combobox', { name, exact: true });
const apply = page => panel(page).getByRole('button', { name: 'Applica' });
const radius = page => panel(page).getByLabel('± giorni', { exact: true });
const more = page => panel(page).getByRole('button', { name: 'Altri filtri' });

async function open(page, query) {
  const box = search(page);
  if (query) {
    await box.fill(query);
    await box.press('Enter');
    await page.getByRole('heading', { name: 'Risultati di ricerca', level: 1 }).waitFor();
  }
  await box.click();
  await panel(page).getByRole('button', { name: 'Filtri avanzati' }).click();
  await apply(page).waitFor();
}

async function pick(page, field, option) {
  await select(page, field).click();
  await page.getByRole('option', { name: option, exact: true }).click();
  await select(page, field).filter({ hasText: option }).waitFor();
}

export default function filters(Stop) {
  async function check(page, query) {
    await panel(page).waitFor({ state: 'hidden' });
    if (await search(page).inputValue() !== query) throw new Stop('FILTER_QUERY_MISMATCH');
    await page.getByRole('heading', { name: query ? 'Risultati di ricerca' : 'Posta in arrivo', level: 1 }).waitFor();
    await page.locator('.mail-list[aria-busy=false]').waitFor();
    if (await page.locator('#mail-search-error').isVisible()) throw new Stop('FILTER_QUERY_REJECTED');
  }

  return [
    [/^scelgo "([^"]+)" in "([^"]+)" e applico$/, async ({ page }, option, field) => {
      if (!await panel(page).isVisible()) await open(page);
      if (['Account', 'Categoria'].includes(field)) await more(page).click();
      await pick(page, field, option);
      await apply(page).click();
    }],
    [/^scrivo "([^"]+)" in "([^"]+)" e premo Invio$/, async ({ page }, value, field) => {
      await open(page);
      if (field === 'Il nome contiene') await pick(page, 'Allegato', 'Nome del file');
      else if (!['Da', 'A'].includes(field)) await more(page).click();
      const input = panel(page).getByLabel(field, { exact: true });
      await input.fill(value);
      await input.press('Enter');
    }],
    [/^la ricerca contiene esattamente "([^"]+)" e il pannello si chiude$/, ({ page }, query) => check(page, query)],
    ["restano quattro messaggi senza la proposta aperta all'avvio", async ({ page }) => {
      await row(page, 'Q4 proposal').waitFor({ state: 'hidden' });
      if (await page.locator('.mail-row').count() !== 4) throw new Stop('FILTER_UNREAD_COUNT');
    }],
    ['scelgo "Tipo di file" in "Allegato" senza indicare il formato', async ({ page }) => {
      await open(page);
      await pick(page, 'Allegato', 'Tipo di file');
      await select(page, 'Tipo').waitFor();
    }],
    ['Applica è disabilitato e la ricerca è ancora vuota', async ({ page }) => {
      if (await apply(page).isEnabled() || await search(page).inputValue()) throw new Stop('FILTER_INVALID_SUBMIT');
    }],
    [/^scelgo "Intorno a una data" e imposto un raggio di (-?\d+) giorni$/, async ({ page }, days) => {
      await open(page);
      await pick(page, 'Quando', 'Intorno a una data');
      await radius(page).fill(days);
    }],
    [/^correggo il raggio a (\d+) giorni e vedo (\d+) giorni inclusi prima di applicare$/, async ({ page }, days, count) => {
      await radius(page).fill(days);
      const text = count === '1' ? '1 giorno incluso' : count + ' giorni inclusi';
      await panel(page).getByTestId('search-date-preview').filter({ hasText: '· ' + text }).waitFor();
      await apply(page).click();
    }],
    ['scelgo "Inviata" in "Cartella" e premo Esc senza applicare', async ({ page }) => {
      await open(page);
      await pick(page, 'Cartella', 'Inviata');
      await select(page, 'Cartella').press('Escape');
    }],
    ['il pannello si chiude e la ricerca rimane vuota', ({ page }) => check(page, '')],
    ['applico a "proposal" data, allegato, cartella e stato incompatibili', async ({ page }) => {
      await open(page, 'proposal');
      await pick(page, 'Quando', 'Oggi');
      await pick(page, 'Allegato', 'Con un allegato');
      await pick(page, 'Cartella', 'Inviata');
      await pick(page, 'Stato', 'Letta');
      await apply(page).click();
      await check(page, 'proposal on:2026-11-03 has:attachment in:sent is:read');
    }],
    ['non ho risultati e ritrovo i criteri nel modulo riaperto', async ({ page }) => {
      await page.getByText('Apri i filtri per modificare la ricerca').waitFor();
      await open(page);
      for (const [field, value] of [['Quando', 'Giorno preciso'], ['Allegato', 'Con un allegato'], ['Cartella', 'Inviata'], ['Stato', 'Letta']]) {
        await select(page, field).filter({ hasText: value }).waitFor();
      }
    }],
    ['azzero e applico i filtri', async ({ page }) => {
      await panel(page).getByRole('button', { name: 'Azzera' }).click();
      for (const [field, value] of [['Quando', 'Qualsiasi data'], ['Allegato', 'Indifferente'], ['Cartella', 'Qualsiasi cartella'], ['Stato', 'Qualsiasi']]) {
        await select(page, field).filter({ hasText: value }).waitFor();
      }
      await apply(page).click();
    }],
    [/^cerco "([^"]+)" e scelgo "([^"]+)" in "Ordina per"$/, async ({ page }, query, order) => {
      await open(page, query);
      await pick(page, 'Ordina per', order);
      await apply(page).click();
      await check(page, query);
    }],
    [/^sopra i risultati l'ordinamento è "([^"]+)"$/, ({ page }, order) =>
      page.getByRole('combobox', { name: 'Ordina per' }).filter({ hasText: order }).waitFor()],
    [/^cerco "([^"]+)" e ritrovo "Date della ricerca"$/, async ({ page }, query) => {
      await open(page, query);
      await select(page, 'Quando').filter({ hasText: 'Date della ricerca' }).waitFor();
    }],
  ];
}
