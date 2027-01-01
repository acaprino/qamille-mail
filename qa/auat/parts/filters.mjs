import { row } from '../setup.mjs';

const panel = page => page.locator('#search-filters-popover');
const search = page => page.getByRole('searchbox', { name: 'Cerca email', exact: true });
const select = (page, name) => panel(page).getByRole('combobox', { name, exact: true });
const apply = page => panel(page).getByRole('button', { name: 'Applica' });
const radius = page => panel(page).getByLabel('± giorni', { exact: true });
const more = page => panel(page).getByRole('button', { name: 'Altri filtri' });

async function submit(page, query) {
  await search(page).fill(query);
  await search(page).press('Enter');
}

async function open(page, query) {
  if (query) {
    await submit(page, query);
    await page.getByRole('heading', { name: 'Risultati di ricerca', level: 1 }).waitFor();
  }
  await search(page).click();
  await panel(page).getByRole('button', { name: 'Filtri avanzati' }).click();
  await apply(page).waitFor();
}

async function pick(page, field, option) {
  await select(page, field).click();
  await page.getByRole('option', { name: option, exact: true }).click();
  await select(page, field).filter({ hasText: option }).waitFor();
}

async function calendar(page, days) {
  await panel(page).locator('[data-slot="date-field"]').click();
  const card = page.locator('[data-scope="date-picker"][data-part="content"][data-state="open"]');
  for (const day of days) {
    await card.locator('[data-part="table-cell-trigger"][data-view="day"][data-value="' + day + '"]:not([data-outside-range])').click();
  }
  await card.waitFor({ state: 'hidden' });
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
    [/^scelgo "([^"]+)" in "([^"]+)"$/, async ({ page }, option, field) => {
      if (!await panel(page).isVisible()) await open(page);
      if (['Account', 'Categoria'].includes(field)) await more(page).click();
      await pick(page, field, option);
    }],
    ['applico i filtri', ({ page }) => apply(page).click()],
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
    [/^correggo il raggio a (\d+) giorni$/, ({ page }, days) => radius(page).fill(days)],
    [/^l'anteprima include (\d+) giorni$/, async ({ page }, count) => {
      const text = count === '1' ? '1 giorno incluso' : count + ' giorni inclusi';
      await panel(page).getByTestId('search-date-preview').filter({ hasText: '· ' + text }).waitFor();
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
    }],
    ['la lista segnala che non ci sono risultati', ({ page }) => page.getByText('Apri i filtri per modificare la ricerca').waitFor()],
    ['riapro i filtri avanzati', ({ page }) => open(page)],
    ['il modulo mostra i quattro criteri applicati', async ({ page }) => {
      for (const [field, value] of [['Quando', 'Giorno preciso'], ['Allegato', 'Con un allegato'], ['Cartella', 'Inviata'], ['Stato', 'Letta']]) {
        await select(page, field).filter({ hasText: value }).waitFor();
      }
    }],
    ['azzero i filtri', ({ page }) => panel(page).getByRole('button', { name: 'Azzera' }).click()],
    ['i quattro criteri tornano ai valori iniziali', async ({ page }) => {
      for (const [field, value] of [['Quando', 'Qualsiasi data'], ['Allegato', 'Indifferente'], ['Cartella', 'Qualsiasi cartella'], ['Stato', 'Qualsiasi']]) {
        await select(page, field).filter({ hasText: value }).waitFor();
      }
    }],
    [/^apro i filtri della ricerca "([^"]+)"$/, ({ page }, query) => open(page, query)],
    [/^sopra i risultati l'ordinamento è "([^"]+)"$/, async ({ page }, order) => {
      await panel(page).waitFor({ state: 'hidden' });
      await page.getByRole('combobox', { name: 'Ordina per' }).filter({ hasText: order }).waitFor();
    }],
    [/^le tre righe iniziano con "([^"]+)" e "([^"]+)"$/, async ({ page }, first, second) => {
      const items = page.locator('.mail-row');
      await items.nth(0).filter({ hasText: first }).waitFor();
      await items.nth(1).filter({ hasText: second }).waitFor();
      if (await items.count() !== 3) throw new Stop('FILTER_SORT_COUNT');
    }],
    ['il periodo indica "Date della ricerca"', ({ page }) => select(page, 'Quando').filter({ hasText: 'Date della ricerca' }).waitFor()],
    [/^seleziono il giorno "([0-9-]+)" nel calendario$/, ({ page }, day) => calendar(page, [day])],
    [/^seleziono dal "([0-9-]+)" al "([0-9-]+)" nel calendario$/, ({ page }, start, end) => calendar(page, [start, end])],
    ['la lista include i messaggi dei due estremi ed esclude il 31 ottobre', async ({ page }) => {
      await row(page, 'Invoice #2291').waitFor();
      await row(page, 'Design review').waitFor();
      await row(page, 'Photos from').waitFor({ state: 'hidden' });
    }],
    [/^invio la ricerca "([^"]+)"$/, ({ page }, query) => submit(page, query)],
    [/^il campo segnala "([^"]+)"$/, async ({ page }, message) => {
      await page.locator('#mail-search-error').filter({ hasText: message }).waitFor();
      await page.locator('[data-search-error]').getByText('Ultima ricerca valida: subject:Invoice').waitFor();
      if (await search(page).getAttribute('aria-invalid') !== 'true') throw new Stop('FILTER_INVALID_UNMARKED');
    }],
    [/^la fattura (?:è l'unico risultato|resta l'unico risultato dell'ultima ricerca valida)$/, async ({ page }) => {
      await page.getByRole('heading', { name: 'Risultati di ricerca', level: 1 }).waitFor();
      await page.locator('.mail-list[aria-busy=false]').waitFor();
      await row(page, 'Invoice #2291').waitFor();
      if (await page.locator('.mail-row').count() !== 1) throw new Stop('FILTER_LAST_VALID_RESULT');
    }],
  ];
}
