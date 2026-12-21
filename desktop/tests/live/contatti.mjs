// The address book: permission, search, creating, changing and deleting, checked on Google's side.
import { assert, FRIEND, ME, until } from '../support/live-app.mjs';

const book = new RegExp(`^Google · ${ME.replaceAll('.', '\\.')}`);
const rows = (app) => app.page.getByRole('list', { name: 'Contatti' });
const contact = (app, name) => rows(app).getByRole('button', { name: new RegExp(name) });
const people = (app, name) => app.google.people.named(ME, name);
const enter = async (app) => { await app.place('Rubrica'); await app.button('Nuovo contatto').waitFor(); };
async function menu(app, item) {
  await app.button('Altre azioni sulla rubrica').click();
  await app.page.getByRole('menuitem', { name: item }).or(app.page.getByRole('menuitemcheckbox', { name: item })).click();
}
async function contactMenu(app, item) {
  await app.button('Altre azioni sul contatto').click();
  await app.page.getByRole('menuitem', { name: item }).click();
}

export default [
  ['«Consenti la lettura» porta i contatti di Google', async (app) => {
    await enter(app);
    await app.button('Consenti la lettura').first().click();
    await app.approve();
    for (const name of ['Bruno Verdi', 'Carla Blu', 'Niccolò Però']) await contact(app, name).first().waitFor({ timeout: 60000 });
  }],
  ['La scheda mostra i recapiti e «Scrivi» apre un messaggio', async (app) => {
    await enter(app);
    await contact(app, 'Bruno Verdi').first().click();
    const detail = app.page.getByLabel('Recapiti e dettagli');
    await detail.getByText('+39 02 1234567').waitFor();
    await detail.getByText(/Verdi & Figli/).waitFor();
    await app.button('Scrivi').click();
    await app.composer.getByText(new RegExp(`Bruno Verdi|${FRIEND}`)).first().waitFor();
    await app.button('Elimina bozza', app.composer).click();
  }],
  ['Cercare per nome accentato, indirizzo e telefono', async (app) => {
    await enter(app);
    const search = app.page.getByRole('searchbox', { name: 'Cerca nei contatti' });
    for (const [words, name] of [['niccolo', 'Niccolò Però'], ['carla.blu', 'Carla Blu'], ['1234567', 'Bruno Verdi']]) {
      await search.fill(words);
      await contact(app, name).first().waitFor();
      await until(`only ${name}`, async () => (await rows(app).getByRole('button').count()) <= 2);
    }
    await search.fill('');
  }],
  ['«Consenti la scrittura» nelle impostazioni della rubrica', async (app) => {
    await app.section('Rubrica');
    await app.button('Consenti la scrittura').first().click();
    const page = await app.approve();
    assert.match(page.searchParams.get('scope'), /auth\/contacts( |$)/);
    await app.page.getByText('Scrittura consentita').first().waitFor();
  }],
  ['Un contatto nuovo, modificato ed eliminato lo è anche su Google', async (app) => {
    await enter(app);
    await app.button('Nuovo contatto').click();
    let form = app.page.getByRole('dialog', { name: 'Nuovo contatto' });
    await app.choose('Rubrica', book, form);
    await app.field('Nome', form).fill('Elena Però');
    await app.button('Aggiungi email', form).click();
    await app.field('Email 1', form).fill('elena@example.invalid');
    await app.button('Salva', form).click();
    await form.waitFor({ state: 'hidden' });
    const [created] = await until('the contact on Google', () => people(app, 'Elena Però').length && people(app, 'Elena Però'));
    assert.equal(created.emailAddresses[0].value, 'elena@example.invalid');

    await contact(app, 'Elena Però').first().click();
    await app.button('Modifica').click();
    form = app.page.getByRole('dialog', { name: 'Modifica contatto' });
    await app.field('Azienda', form).fill('Però & C.');
    await app.button('Salva', form).click();
    await form.waitFor({ state: 'hidden' });
    await until('the company on Google', () => people(app, 'Elena Però')[0]?.organizations?.[0]?.name === 'Però & C.');

    await contactMenu(app, 'Elimina…');
    await app.page.getByRole('dialog', { name: 'Elimina contatto' }).getByRole('button', { name: 'Elimina', exact: true }).click();
    await until('gone from Google', () => !people(app, 'Elena Però').length);
    await contact(app, 'Elena Però').waitFor({ state: 'hidden' });
  }],
  ['Ciò che cambia su Google arriva con «Aggiorna ora»', async (app) => {
    const [carla] = people(app, 'Carla Blu');
    app.google.people.save(ME, { ...carla, names: [{ givenName: 'Carla', familyName: 'Azzurri' }] });
    await enter(app);
    await menu(app, 'Aggiorna ora');
    await contact(app, 'Carla Azzurri').first().waitFor({ timeout: 40000 });
  }],
  ['Un contatto si nasconde e si ritrova con «Mostra nascosti»', async (app) => {
    await enter(app);
    await contact(app, 'Niccolò Però').first().click();
    await contactMenu(app, 'Nascondi');
    await contact(app, 'Niccolò Però').waitFor({ state: 'hidden' });
    await menu(app, 'Mostra nascosti');
    await app.page.keyboard.press('Escape');
    await contact(app, 'Niccolò Però').first().click();
    await contactMenu(app, 'Mostra di nuovo');
    await menu(app, 'Mostra nascosti');
    await app.page.keyboard.press('Escape');
    await contact(app, 'Niccolò Però').first().waitFor();
  }],
  ['Un contatto sul computer resta sul computer; i duplicati si uniscono', async (app) => {
    await enter(app);
    await app.button('Nuovo contatto').click();
    const form = app.page.getByRole('dialog', { name: 'Nuovo contatto' });
    await app.choose('Rubrica', 'Locale', form);
    await app.field('Nome', form).fill('Bruno Verdi');
    await app.button('Aggiungi telefono', form).click();
    await app.field('Telefono 1', form).fill('+39 333 7654321');
    await app.button('Salva', form).click();
    await form.waitFor({ state: 'hidden' });
    assert.equal(people(app, 'Bruno Verdi').length, 1);
    await app.button(/^Duplicati/, app.sidebar).click();
    const panel = app.page.getByRole('region', { name: 'Duplicati' });
    await panel.getByRole('article').filter({ hasText: 'Bruno' }).getByRole('button', { name: 'Stessa persona' }).click();
    await app.button('Chiudi duplicati').click();
    await contact(app, 'Bruno Verdi').first().click();
    const detail = app.page.getByLabel('Recapiti e dettagli');
    await detail.getByText('+39 02 1234567').waitFor();
    await detail.getByText('+39 333 7654321').waitFor();
  }],
  ['«Aggiungi ai contatti» dal messaggio', async (app) => {
    await app.folder('Posta in arrivo');
    await app.open('Novità di dicembre');
    await app.command('Dettagli del messaggio');
    await app.button('Aggiungi ai contatti', app.reader).click();
    const form = app.page.getByRole('dialog', { name: 'Nuovo contatto' });
    assert.equal(await app.field('Email 1', form).inputValue(), 'novita@example.invalid');
    await app.choose('Rubrica', 'Locale', form);
    await app.button('Salva', form).click();
    await form.waitFor({ state: 'hidden' });
    await enter(app);
    await contact(app, 'Bottega').first().waitFor();
  }],
];
