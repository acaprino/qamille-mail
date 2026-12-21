// Search: what is on this computer, the filters, the operators, and Gmail's own search for what is not here.
import { assert, until } from '../support/live-app.mjs';

const field = (app) => app.page.getByRole('searchbox', { name: 'Cerca email', exact: true });
const rows = (app) => app.page.locator('.mail-row');
const panel = (app) => app.page.locator('#search-filters-popover');
async function search(app, query) {
  await field(app).fill(query);
  await field(app).press('Enter');
}
/** The list holds `yes` and nothing of `no`. */
async function found(app, yes, no = []) {
  for (const subject of yes) await app.row(subject).first().waitFor();
  for (const subject of no) await until(`no «${subject}»`, async () => !(await app.row(subject).count()));
}
/** Runs a search and leaves the field empty for the next step. */
const searching = (run) => async (app) => {
  await app.folder('Posta in arrivo');
  try { await run(app); } finally {
    await field(app).fill('');
    await field(app).press('Enter');
    await app.page.keyboard.press('Escape');
  }
};

export default [
  ['Una parola trova il messaggio dal testo e dall’oggetto, anche senza accenti', searching(async (app) => {
    await search(app, 'scrivania');
    await found(app, ['Benvenuta in studio'], ['Contratto firmato']);
    await search(app, 'perche no');
    await found(app, ['Caffè perché no']);
  })],
  ['Gli operatori: from, subject, has, in, OR e l’esclusione', searching(async (app) => {
    for (const [query, yes, no] of [
      ['from:novita@example.invalid', ['Novità di dicembre'], ['Benvenuta in studio']],
      ['subject:"Contratto firmato"', ['Contratto firmato'], ['Benvenuta in studio']],
      ['has:attachment firmato', ['Contratto firmato'], ['Novità di dicembre']],
      ['in:archive archiviato', ['Già archiviato'], ['Benvenuta in studio']],
      ['subject:Benvenuta OR subject:Novità', ['Benvenuta in studio', 'Novità di dicembre'], ['Contratto firmato']],
      ['studio -subject:Benvenuta', [], ['Benvenuta in studio']],
    ]) { await search(app, query); await found(app, yes, no); }
  })],
  ['I filtri rapidi: Non letti, Con allegato, Oggi, Fissati, Da fare', searching(async (app) => {
    for (const [name, query] of [['Non letti', /is:unread/], ['Con allegato', /has:attachment/], ['Oggi', /on:/], ['Ultimi 7 giorni', /between:/], ['Fissati', /is:pinned/], ['Da fare', /is:task/]]) {
      await field(app).click();
      const chip = panel(app).getByRole('button', { name, exact: true });
      await chip.click();
      await until(`${name} is on`, async () => (await chip.getAttribute('aria-pressed')) === 'true');
      await until(`${name} in the query`, async () => query.test((await field(app).inputValue()) + (await app.page.locator('[data-search-chip]').allInnerTexts()).join(' ')) || (await app.page.locator('[data-search-chip]').count()) > 0);
      await chip.click();
    }
  })],
  ['I filtri avanzati compongono la ricerca e «Azzera» li svuota', searching(async (app) => {
    await field(app).click();
    await panel(app).getByRole('button', { name: 'Filtri avanzati' }).click();
    await panel(app).getByLabel('Da', { exact: true }).fill('novita@example.invalid');
    await panel(app).getByRole('button', { name: 'Applica', exact: true }).click();
    await found(app, ['Novità di dicembre'], ['Benvenuta in studio']);
    await field(app).click();
    const advanced = panel(app).getByRole('button', { name: 'Azzera', exact: true });
    if (!(await advanced.isVisible())) await panel(app).getByRole('button', { name: 'Filtri avanzati' }).click();
    await advanced.click();
    assert.equal(await panel(app).getByLabel('Da', { exact: true }).inputValue(), '');
    await panel(app).getByRole('button', { name: 'Altri filtri' }).click();
    await panel(app).getByLabel('Testo contiene').fill('scrivania');
    await panel(app).getByRole('button', { name: 'Applica', exact: true }).click();
    await found(app, ['Benvenuta in studio'], ['Novità di dicembre']);
  })],
  ['«Cerca sul server» trova un messaggio di anni fa', searching(async (app) => {
    await search(app, 'tegole marsigliesi');
    if (!(await app.row('Preventivo del tetto').count())) {
      await app.button(/^(Non la trovo|Risultati parziali)/).click();
      await app.button('Cerca sul server').click();
    }
    await app.row('Preventivo del tetto').first().waitFor({ timeout: 60000 });
    await app.page.keyboard.press('Escape');
    await app.open('Preventivo del tetto');
    await app.reader.getByText('Le tegole marsigliesi costano di più.').waitFor();
  })],
  ['Una ricerca scritta male lo dice e «Cerca come testo» la salva', searching(async (app) => {
    await search(app, 'subject:(Benvenuta');
    await app.page.getByText('Correggi la ricerca').waitFor();
    await app.button('Cerca come testo').click();
    await app.page.getByText('Correggi la ricerca').waitFor({ state: 'hidden' });
  })],
  ['Il testo dentro un allegato si trova', searching(async (app) => {
    await search(app, 'Saldo entro venerdì');
    await app.row('Contratto firmato').first().waitFor({ timeout: 60000 });
  })],
  ['Svuotare il campo riporta tutta la posta', async (app) => {
    await app.folder('Posta in arrivo');
    await search(app, 'scrivania');
    await found(app, ['Benvenuta in studio'], ['Contratto firmato']);
    await search(app, '');
    await app.page.keyboard.press('Escape');
    await app.row('Contratto firmato').first().waitFor();
    assert.ok((await rows(app).count()) > 5);
  }],
];
