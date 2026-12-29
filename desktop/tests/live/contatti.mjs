// The address book: permission, search, creating, changing, merging and deleting, checked on Google's side
// and in what Qamille stores.
import crypto from 'node:crypto';
import { compose } from '../support/fake-google/index.mjs';
import { REFUSALS } from '../support/fake-google/people.mjs';
import { assert, CONTACTS, FRIEND, ME, until } from '../support/live-app.mjs';

const GOOGLE = `Google · ${ME}`;
const SCOPE = 'https://www.googleapis.com/auth/contacts';
const book = new RegExp(`^${GOOGLE.replaceAll('.', '\\.')}`);
const rows = (app) => app.page.getByRole('list', { name: 'Contatti', exact: true });
const contact = (app, name) => rows(app).getByRole('button', { name: new RegExp(name) });
const detail = (app) => app.page.getByLabel('Recapiti e dettagli');
const sources = (app) => app.page.getByRole('list', { name: 'Origini' });
const people = (app, name) => app.google.people.named(ME, name);
const toast = (app, text) => app.page.locator('[data-toast-id]').filter({ hasText: text }).first();
const tick = (scope, label) => scope.locator('[data-scope="checkbox"][data-part="root"]').filter({ hasText: label });
const enter = async (app) => { await app.place('Rubrica'); await app.button('Nuovo contatto').waitFor(); };
async function menu(app, item) {
  await app.button('Altre azioni sulla rubrica').click();
  await app.page.getByRole('menuitem', { name: item }).or(app.page.getByRole('menuitemcheckbox', { name: item })).click();
}
async function contactMenu(app, item) {
  await app.button('Altre azioni sul contatto').click();
  await app.page.getByRole('menuitem', { name: item }).click();
}
/** «Aggiorna ora», with a change on Google that the reading made on opening the page cannot have seen. */
async function refresh(app, change = () => {}) {
  await app.button('Altre azioni sulla rubrica').click();
  const item = app.page.getByRole('menuitem', { name: 'Aggiorna ora' });
  await item.waitFor(); // it is called «Aggiorno…» until that first reading ends
  change();
  await item.click();
}

/** What Qamille holds: the cards with these words, hidden ones too. */
const cards = async (app, text, id = null) => (await app.invoke('contacts_list', { query: { text, book: id, include_hidden: true, offset: 0, limit: 1000 } })).items;
const bookOf = async (app, label) => (await app.invoke('contacts_books')).find((b) => b.label === label);
const exported = (app) => app.invoke('contacts_export_vcf', { book: 'local' });
const values = (...list) => list.map((value) => ({ label: '', value }));
/** A contact the step needs before it starts. */
async function make(app, label, fields) {
  await app.invoke('contacts_create', { book: (await bookOf(app, label)).id, fields: { name: '', org: '', title: '', birthday: '', emails: [], phones: [], addresses: [], notes: '', ...fields } });
  if (label === GOOGLE) await until(`${fields.name} on Google`, () => people(app, fields.name).length);
}
async function erase(app, names, only = () => true) {
  for (const name of names) for (const card of await cards(app, name)) {
    const books = [...new Set(card.origins.filter((o) => o.writable && only(o.label)).map((o) => o.book))];
    if (books.length) await app.invoke('contacts_delete', { id: card.id, books });
  }
}

async function form(app, opener = 'Nuovo contatto') {
  await app.button(opener).click();
  const dialog = app.page.getByRole('dialog', { name: opener === 'Modifica' ? 'Modifica contatto' : 'Nuovo contatto' });
  await dialog.waitFor();
  return dialog;
}
const fill = async (app, dialog, fields) => { for (const [name, value] of Object.entries(fields)) await app.field(name, dialog).fill(value); };
async function save(app, dialog) {
  await app.button('Salva', dialog).click();
  await dialog.waitFor({ state: 'hidden' });
}
async function edit(app, name, fields, before = () => {}) {
  await contact(app, name).first().click();
  const dialog = await form(app, 'Modifica');
  before();
  await fill(app, dialog, fields);
  await save(app, dialog);
}

/** Google's page never answers: the wait is stopped, and nothing was granted. */
async function stopWaiting(app) {
  await until('Google’s page is open', () => app.invoke('google_sign_in_page'));
  await app.button('Interrompi l’attesa').click();
  await app.button('Interrompi l’attesa').waitFor({ state: 'hidden' });
  assert.equal(await app.invoke('google_sign_in_page'), null);
}
const writable = async (app) => (await bookOf(app, GOOGLE)).write_granted;

const panel = (app) => app.page.getByRole('region', { name: 'Duplicati' });
async function duplicate(app, name) {
  if (!(await panel(app).isVisible())) await app.button(/^Duplicati/, app.sidebar).click();
  const group = panel(app).getByRole('article').filter({ hasText: name });
  await group.waitFor();
  return group;
}
/** «Unisci…» of a pair: the dialog, and a wait for what it says will happen. */
async function merging(app, name) {
  await app.button('Unisci…', await duplicate(app, name)).click();
  const dialog = app.page.getByRole('dialog', { name: 'Unisci contatti' });
  const plan = (...lines) => until(`the plan is ${lines.join(', ')}`, async () => (await dialog.getByRole('list', { name: 'Cosa succederà' }).getByRole('listitem').allInnerTexts()).sort().join('|') === lines.sort().join('|'));
  return { dialog, plan };
}

export default [
  ['L’attesa di Google aperta da «Consenti la lettura» si può interrompere', async (app) => {
    await enter(app);
    await app.button('Consenti la lettura').first().click();
    await stopWaiting(app);
    await app.button('Consenti la lettura').first().waitFor();
  }],
  ['Salvare in una rubrica Google senza permesso: si interrompe l’attesa e nulla è salvato', async (app) => {
    assert.equal(await writable(app), false);
    await enter(app);
    const dialog = await form(app);
    await app.choose('Rubrica', book, dialog);
    await fill(app, dialog, { Nome: 'Mai Salvata' });
    await app.button('Salva', dialog).click();
    await stopWaiting(app);
    await app.button('Annulla', dialog).click();
    await dialog.waitFor({ state: 'hidden' });
    assert.equal((await cards(app, 'Mai Salvata')).length + people(app, 'Mai Salvata').length, 0);
    assert.equal(await writable(app), false);
  }],
  ['«Consenti la scrittura» nelle impostazioni della rubrica', async (app) => {
    await app.section('Rubrica');
    const allow = app.button('Consenti la scrittura');
    await allow.click();
    await stopWaiting(app);
    assert.equal(await writable(app), false);
    await allow.click();
    const page = await app.approve(ME, CONTACTS);
    assert.match(page.searchParams.get('scope'), /auth\/contacts( |$)/);
    await until('the permission is stored', () => writable(app));
    await app.page.getByText('Scrittura consentita').first().waitFor();
  }],
  ['Lo stesso permesso porta i contatti di Google', async (app) => {
    await enter(app);
    await until('the three contacts of Google', async () => (await cards(app, '', (await bookOf(app, GOOGLE)).id)).length >= 3, { timeout: 60000 });
    for (const name of ['Bruno Verdi', 'Carla Blu', 'Niccolò Però', 'Dario Rosa']) await contact(app, name).first().waitFor();
    assert.equal(await app.button('Consenti la lettura').count(), 0);
  }],
  ['«Esporta .vcf» con la rubrica locale vuota lo dice', async (app) => {
    // With a contact in it the button opens the «Save as» window of Windows.
    assert.equal(await exported(app), '');
    await enter(app);
    await menu(app, 'Esporta .vcf');
    await toast(app, 'La rubrica locale è vuota').waitFor();
  }],
  ['La scheda mostra i recapiti, li copia e «Scrivi» manda un messaggio a quell’indirizzo', async (app) => {
    await enter(app);
    await contact(app, 'Bruno Verdi').first().click();
    await detail(app).getByText(/Verdi & Figli/).waitFor();
    for (const value of ['+39 02 1234567', FRIEND]) {
      await app.button(`Copia ${value}`, detail(app)).click();
      await until(`${value} in the clipboard`, async () => (await app.clipboard()) === value);
    }
    await app.button('Scrivi').click();
    await app.waitForDraftFocus();
    const subject = app.field('Oggetto', app.composer);
    await subject.fill('Dalla rubrica');
    await app.field('Corpo del messaggio', app.composer).fill('Ciao Bruno.');
    assert.equal(await subject.inputValue(), 'Dalla rubrica');
    await app.send();
    assert.deepEqual((await app.sent('Dalla rubrica')).to, [FRIEND]);
  }],
  ['Cercare per nome senza accenti, indirizzo, azienda e telefono, e «Cancella la ricerca»', async (app) => {
    // The address does not hold the name: only the name can answer.
    await make(app, 'Locale', { name: 'Zoë Àgosti', emails: values('zz9@example.invalid') });
    await enter(app);
    const field = app.page.getByRole('searchbox', { name: 'Cerca nei contatti' });
    for (const [words, name] of [['zoe agosti', 'Zoë Àgosti'], ['carla.blu', 'Carla Blu'], ['1234567', 'Bruno Verdi'], ['ZZ9', 'Zoë Àgosti'], ['& figli', 'Bruno Verdi']]) {
      await field.fill(words);
      await until(`«${words}» gives only ${name}`, async () => {
        const found = await rows(app).getByRole('button').allInnerTexts();
        return found.length && found.every((text) => text.includes(name));
      });
    }
    await app.button('Cancella la ricerca', app.page.locator('.contacts-page')).click();
    await contact(app, 'Carla Blu').first().waitFor();
    assert.equal(await field.inputValue(), '');
    await erase(app, ['Zoë Àgosti']);
  }],
  ['Un contatto nuovo con tutti i campi, modificato ed eliminato lo è anche su Google', async (app) => {
    await enter(app);
    let dialog = await form(app);
    await app.choose('Rubrica', book, dialog);
    await fill(app, dialog, {
      Nome: 'Elena Però', Azienda: 'Però & C.', Ruolo: 'Direttrice', 'Compleanno (AAAA-MM-GG)': '1990-04-23', Note: 'Preferisce il mattino.',
      'Email 1': 'elena@example.invalid', 'Email 1 etichetta': 'lavoro', 'Telefono 1': '+39 333 1112223', 'Telefono 1 etichetta': 'cellulare',
      'Indirizzo 1': 'Via Però 3, Torino', 'Indirizzo 1 etichetta': 'casa',
    });
    await app.button('Aggiungi email', dialog).click();
    await fill(app, dialog, { 'Email 2': 'elena.casa@example.invalid' });
    for (const [what, row] of [['email', 'Email 3'], ['telefono', 'Telefono 2'], ['indirizzo', 'Indirizzo 2']]) {
      await app.button(`Aggiungi ${what}`, dialog).click();
      await fill(app, dialog, { [row]: 'di troppo' });
      await app.button(`Rimuovi ${row.toLowerCase()}`, dialog).click();
      await app.field(row, dialog).waitFor({ state: 'hidden' });
    }
    await save(app, dialog);
    await until('the contact on Google', () => people(app, 'Elena Però').length);
    const plain = ({ names, emailAddresses, phoneNumbers, addresses, organizations, birthdays, biographies }) => [
      names[0].givenName, names[0].familyName, emailAddresses.map((e) => [e.value, e.type]), phoneNumbers.map((p) => [p.value, p.type]),
      addresses.map((a) => [a.streetAddress, a.type]), organizations[0].name, organizations[0].title, birthdays[0].date, biographies[0].value,
    ];
    assert.deepEqual(plain(people(app, 'Elena Però')[0]), [
      'Elena', 'Però', [['elena@example.invalid', 'lavoro'], ['elena.casa@example.invalid', undefined]], [['+39 333 1112223', 'cellulare']],
      [['Via Però 3, Torino', 'casa']], 'Però & C.', 'Direttrice', { year: 1990, month: 4, day: 23 }, 'Preferisce il mattino.',
    ]);
    await sources(app).getByText('Sincronizzato').waitFor();

    await edit(app, 'Elena Però', { Azienda: 'Però & Figlie', 'Compleanno (AAAA-MM-GG)': '24/05/1991' });
    const [changed] = await until('the company on Google', () => people(app, 'Elena Però')[0]?.organizations?.[0]?.name === 'Però & Figlie' && people(app, 'Elena Però'));
    assert.deepEqual(changed.birthdays[0].date, { year: 1991, month: 5, day: 24 });
    dialog = await form(app, 'Modifica');
    await fill(app, dialog, { 'Compleanno (AAAA-MM-GG)': '31/02/1990' });
    await app.button('Salva', dialog).click();
    await dialog.getByRole('alert').filter({ hasText: 'compleanno' }).waitFor();
    await app.button('Annulla', dialog).click();
    assert.deepEqual(people(app, 'Elena Però')[0].birthdays[0].date, { year: 1991, month: 5, day: 24 });

    const ask = app.page.getByRole('dialog', { name: 'Elimina contatto' });
    await contactMenu(app, 'Elimina…');
    assert.ok(await app.button('Elimina', ask).isDisabled());
    await app.button('Annulla', ask).click();
    await ask.waitFor({ state: 'hidden' });
    assert.equal(people(app, 'Elena Però').length, 1);
    await contactMenu(app, 'Elimina…');
    await tick(ask, GOOGLE).click();
    await app.button('Elimina', ask).click();
    await until('gone from Google', () => !people(app, 'Elena Però').length);
    await contact(app, 'Elena Però').waitFor({ state: 'hidden' });
  }],
  ['«Annulla» ed Esc chiudono la scheda senza salvare; un contatto simile è segnalato', async (app) => {
    await enter(app);
    let dialog = await form(app);
    await app.button('Salva', dialog).click();
    await dialog.getByRole('alert').waitFor(); // no address book, or no name
    await app.choose('Rubrica', 'Locale', dialog);
    await fill(app, dialog, { Nome: 'Verdi Bruno' });
    await app.page.keyboard.press('Tab');
    await dialog.getByRole('status').filter({ hasText: 'Esiste già un contatto simile: Bruno Verdi' }).waitFor();
    await fill(app, dialog, { Nome: 'Mai Salvato' });
    await app.button('Annulla', dialog).click();
    await dialog.waitFor({ state: 'hidden' });
    dialog = await form(app);
    await app.page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'hidden' }); // nothing typed: nothing asked
    dialog = await form(app);
    await fill(app, dialog, { Nome: 'Mai Salvato' });
    await app.page.keyboard.press('Escape');
    const ask = app.page.getByRole('dialog', { name: 'Scartare le modifiche?' });
    await app.button('Continua a modificare', ask).click();
    await ask.waitFor({ state: 'hidden' });
    const name = app.field('Nome', dialog);
    await until('the caret is back where it was, with nothing selected', () => name.evaluate((field) => field === document.activeElement && field.selectionStart === field.selectionEnd));
    assert.equal(await name.inputValue(), 'Mai Salvato');
    await app.page.keyboard.press('Escape');
    await app.button('Scarta', ask).click();
    await dialog.waitFor({ state: 'hidden' });
    assert.equal((await cards(app, 'Mai Salvato')).length, 0);
  }],
  ['Chiudere la finestra con un contatto non salvato avvisa e non perde nulla', async (app) => {
    await enter(app);
    const dialog = await form(app);
    await fill(app, dialog, { Nome: 'Non Ancora' });
    await app.page.evaluate(() => window.__TAURI_INTERNALS__.invoke('plugin:window|close', { label: 'main' }));
    await dialog.getByRole('alert').filter({ hasText: 'Salva o annulla prima' }).waitFor();
    assert.equal(await app.field('Nome', dialog).inputValue(), 'Non Ancora');
    await app.button('Annulla', dialog).click();
  }],
  ['Ciò che cambia su Google arriva con «Aggiorna ora»; il gruppo di un contatto resta quando lo si modifica', async (app) => {
    await enter(app);
    const memberships = [{ contactGroupMembership: { contactGroupResourceName: 'contactGroups/famiglia' } }];
    await refresh(app, () => app.google.people.save(ME, { names: [{ givenName: 'Gino', familyName: 'Gruppi' }], memberships }));
    await contact(app, 'Gino Gruppi').waitFor();
    await refresh(app, () => app.google.people.save(ME, { ...people(app, 'Gino Gruppi')[0], names: [{ givenName: 'Gino', familyName: 'Azzurri' }] }));
    await contact(app, 'Gino Azzurri').waitFor();
    await edit(app, 'Gino Azzurri', { 'Telefono 1': '+39 333 4440000' });
    await until('the phone on Google', () => people(app, 'Gino Azzurri')[0]?.phoneNumbers?.[0]?.value === '+39 333 4440000');
    assert.deepEqual(people(app, 'Gino Azzurri')[0].memberships, memberships);
    await refresh(app, () => removeOnGoogle(app, 'Gino Azzurri'));
    await contact(app, 'Gino Azzurri').waitFor({ state: 'hidden' });
  }],
  ['Le rubriche nella barra laterale mostrano ognuna le sue schede', async (app) => {
    await make(app, 'Locale', { name: 'Solo Qui' });
    await enter(app);
    const { accounts } = await app.invoke('workspace_snapshot');
    for (const { email } of accounts.filter((a) => a.email !== ME)) {
      // Connected with an app password: its mail has people, Google gives no address book.
      await app.button(`Posta · ${email}`, app.sidebar).waitFor();
      assert.equal(await app.button(`Google · ${email}`, app.sidebar).count(), 0);
    }
    for (const label of ['Locale', GOOGLE, `Google · altri · ${ME}`, `Posta · ${ME}`]) {
      const { id } = await bookOf(app, label);
      const { total } = await app.invoke('contacts_list', { query: { text: '', book: id, include_hidden: false, offset: 0, limit: 1 } });
      assert.ok(total > 0, label);
      await app.button(label, app.sidebar).click();
      await until(`the ${total} cards of ${label}`, async () => {
        const shown = await rows(app).getByRole('button').allInnerTexts();
        return shown.length === total && shown.every((text) => text.includes(label));
      });
    }
    await app.button('Tutte le rubriche', app.sidebar).click();
    for (const name of ['Solo Qui', 'Niccolò Però', 'Dario Rosa']) await contact(app, name).first().waitFor();
    await erase(app, ['Solo Qui']);
  }],
  ['Un contatto si nasconde e si ritrova con «Mostra nascosti»', async (app) => {
    await enter(app);
    const hidden = async (value) => until(`hidden is ${value}`, async () => (await cards(app, 'Niccolò Però'))[0].hidden === value);
    await contact(app, 'Niccolò Però').first().click();
    await contactMenu(app, 'Nascondi');
    await contact(app, 'Niccolò Però').waitFor({ state: 'hidden' });
    await hidden(true);
    await menu(app, 'Mostra nascosti');
    await app.page.keyboard.press('Escape');
    await contact(app, 'Niccolò Però').first().click();
    await contactMenu(app, 'Mostra di nuovo');
    await hidden(false);
    await menu(app, 'Mostra nascosti');
    await app.page.keyboard.press('Escape');
    await contact(app, 'Niccolò Però').first().waitFor();
    assert.equal(people(app, 'Niccolò Però').length, 1);
  }],
  ['Un contatto nascosto resta nascosto quando scrive per la prima volta', async (app) => {
    await make(app, 'Locale', { name: 'Silvio Schivo', emails: values('silvio@example.invalid') });
    await enter(app);
    await contact(app, 'Silvio Schivo').click();
    await contactMenu(app, 'Nascondi');
    await contact(app, 'Silvio Schivo').waitFor({ state: 'hidden' });
    app.box.add(compose({ from: 'Silvio Schivo <silvio@example.invalid>', to: ME, subject: 'Primo messaggio di Silvio', body: 'Buongiorno.' }));
    await app.invoke('sync_mail');
    const card = await until('the card is seen in the mail too', async () => (await cards(app, 'Silvio Schivo')).find((c) => c.origins.some((o) => o.label === `Posta · ${ME}`)), { timeout: 60000 });
    assert.equal(card.hidden, true);
    await app.invoke('contacts_hide', { id: card.id, hidden: false });
    await erase(app, ['Silvio Schivo']);
  }],
  ['«Aggiungi un contatto» sul computer resta sul computer; «Stessa persona» lo unisce a quello di Google', async (app) => {
    // The same name and nothing else in common: a pair the person decides about.
    await make(app, GOOGLE, { name: 'Rita Doppia', phones: values('+39 02 7654321') });
    await enter(app);
    const dialog = await form(app, 'Aggiungi un contatto');
    await app.choose('Rubrica', 'Locale', dialog);
    await fill(app, dialog, { Nome: 'Rita Doppia', 'Telefono 1': '+39 333 7654321' });
    await save(app, dialog);
    assert.match(await exported(app), /FN:Rita Doppia/);
    assert.equal(people(app, 'Rita Doppia').length, 1);
    const group = await duplicate(app, 'Rita Doppia');
    await app.button('Stessa persona', group).click();
    await group.waitFor({ state: 'hidden' });
    await app.button('Chiudi duplicati').click();
    await panel(app).waitFor({ state: 'hidden' });
    await until('one card with both', async () => (await cards(app, 'Rita Doppia')).map((c) => c.origins.length).join() === '2');
    await until('one row', async () => (await contact(app, 'Rita Doppia').count()) === 1);
    await contact(app, 'Rita Doppia').click();
    for (const phone of ['+39 02 7654321', '+39 333 7654321']) await detail(app).getByText(phone).waitFor();
    await erase(app, ['Rita Doppia']);
    await until('Google loses it too', () => !people(app, 'Rita Doppia').length);
  }],
  ['«Persone diverse» tiene separati due contatti con lo stesso nome', async (app) => {
    await make(app, GOOGLE, { name: 'Sara Doppia', phones: values('+39 02 1111111') });
    await make(app, 'Locale', { name: 'Sara Doppia', phones: values('+39 02 2222222') });
    await enter(app);
    const group = await duplicate(app, 'Sara Doppia');
    await app.button('Persone diverse', group).click();
    await group.waitFor({ state: 'hidden' });
    const proposed = await app.invoke('contacts_duplicates', { includePossible: true });
    assert.ok(!proposed.some((g) => g.members.some((m) => m.fields.name === 'Sara Doppia')));
    assert.equal((await cards(app, 'Sara Doppia')).length, 2);
    await erase(app, ['Sara Doppia']);
  }],
  ['«Unisci…»: Solo in una, In tutte, la scelta delle rubriche, un campo corretto e «Annulla unione»', async (app) => {
    const emails = values('teo@example.invalid');
    await make(app, GOOGLE, { name: 'Teo Unione', emails, phones: values('+39 02 3333333') });
    await make(app, 'Locale', { name: 'Teo Unione', emails, notes: 'Dal computer' });
    await enter(app);
    let { dialog, plan } = await merging(app, 'Teo Unione');
    const both = [`${GOOGLE}: verrà aggiornato`, 'Locale: verrà aggiornato'];
    await plan(...both);
    await app.button('Solo in una', dialog).click();
    await app.button('Unisci ed elimina 1', dialog).waitFor();
    await app.button('In tutte', dialog).click();
    await plan(...both);
    await app.button('Unisci', dialog).waitFor();
    await app.button('Annulla', dialog).click();
    await dialog.waitFor({ state: 'hidden' });
    await merging(app, 'Teo Unione');
    await app.page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'hidden' });
    assert.match(await exported(app), /FN:Teo Unione/);
    assert.equal(people(app, 'Teo Unione')[0].biographies, undefined);

    ({ dialog, plan } = await merging(app, 'Teo Unione'));
    await tick(dialog, 'Locale').click();
    await plan(`${GOOGLE}: verrà aggiornato`, 'Locale: verrà rimosso');
    await fill(app, dialog, { Ruolo: 'Capocantiere' });
    await app.button('Unisci ed elimina 1', dialog).click();
    await dialog.waitFor({ state: 'hidden' });
    const [merged] = await until('the merged card on Google', () => people(app, 'Teo Unione')[0]?.organizations?.[0]?.title === 'Capocantiere' && people(app, 'Teo Unione'));
    assert.deepEqual([merged.phoneNumbers[0].value, merged.biographies[0].value], ['+39 02 3333333', 'Dal computer']);
    assert.doesNotMatch(await exported(app), /FN:Teo Unione/);
    await app.button('Annulla unione').click();
    await until('both are as before', async () => /FN:Teo Unione/.test(await exported(app)) && !people(app, 'Teo Unione')[0].organizations && !people(app, 'Teo Unione')[0].biographies);
    await erase(app, ['Teo Unione']);
  }],
  ['Con un Google lento salvare, modificare, unire ed eliminare si vedono subito, e Google li riceve dopo', async (app) => {
    const emails = values('lea@example.invalid');
    await make(app, 'Locale', { name: 'Lea Lenta', emails });
    await enter(app);
    app.google.latency = 4000;
    const started = Date.now();
    try {
      const dialog = await form(app);
      await app.choose('Rubrica', book, dialog);
      await fill(app, dialog, { Nome: 'Lea Lenta', 'Email 1': 'lea@example.invalid' });
      await save(app, dialog);
      await contact(app, 'Lea Lenta').first().waitFor();
      await edit(app, 'Lea Lenta', { Ruolo: 'Fornaia' });
      await detail(app).getByText('Fornaia').waitFor();
      const merge = await merging(app, 'Lea Lenta');
      await fill(app, merge.dialog, { Ruolo: 'Pasticciera' });
      await app.button('Unisci', merge.dialog).click();
      await merge.dialog.waitFor({ state: 'hidden' });
      await detail(app).getByText('Pasticciera').waitFor();
      const took = Date.now() - started;
      assert.ok(!people(app, 'Lea Lenta')[0]?.organizations?.[0]?.title?.startsWith('Pastic'), 'Google was not slow: nothing is tested');
      assert.ok(took < 12000, `Three saves took ${took} ms: they waited for Google`);
    } finally {
      app.google.latency = 0;
    }
    await until('the merged card on Google, once', () => people(app, 'Lea Lenta').length === 1 && people(app, 'Lea Lenta')[0].organizations?.[0]?.title === 'Pasticciera', 60000);
    await app.button('Chiudi', app.page.locator('.contacts-page')).click();
    await erase(app, ['Lea Lenta']);
  }],
  ['Unire solo sul computer toglie la scheda da Google, «Annulla unione» la ricrea, «Chiudi» lascia l’unione', async (app) => {
    const emails = values('ivo@example.invalid');
    await make(app, GOOGLE, { name: 'Ivo Unione', emails });
    await make(app, 'Locale', { name: 'Ivo Unione', emails, notes: 'Dal computer' });
    await enter(app);
    let { dialog, plan } = await merging(app, 'Ivo Unione');
    await tick(dialog, GOOGLE).click();
    await plan(`${GOOGLE}: verrà rimosso`, 'Locale: verrà aggiornato');
    await app.button('Unisci ed elimina 1', dialog).click();
    await until('gone from Google', () => !people(app, 'Ivo Unione').length);
    await app.page.waitForTimeout(500); // Qamille has read Google's answer too
    await app.button('Annulla unione').click();
    await until('on Google again', () => people(app, 'Ivo Unione').length);
    await toast(app, /ricreato come nuovo contatto/).waitFor();
    ({ dialog, plan } = await merging(app, 'Ivo Unione'));
    await app.button('In tutte', dialog).click();
    await app.button('Unisci', dialog).click();
    await until('the note on Google', () => people(app, 'Ivo Unione')[0]?.biographies?.[0]?.value === 'Dal computer');
    await dialog.waitFor({ state: 'hidden' });
    await app.button('Chiudi', app.page.locator('.contacts-page')).click();
    await app.button('Annulla unione').waitFor({ state: 'hidden' });
    assert.deepEqual((await cards(app, 'Ivo Unione')).map((c) => c.origins.length), [2]);
    await erase(app, ['Ivo Unione']);
  }],
  ['«Consenti» nella finestra «Unisci contatti» quando Google ha tolto il permesso', async (app) => {
    const emails = values('lia@example.invalid');
    await make(app, GOOGLE, { name: 'Lia Consenso', emails });
    await make(app, 'Locale', { name: 'Lia Consenso', emails });
    await enter(app);
    app.google.oauth.revoke(ME, SCOPE);
    await edit(app, 'Lia Consenso', { Ruolo: 'Tecnica' });
    await until('the lost permission is known', async () => !(await writable(app)));
    const { dialog } = await merging(app, 'Lia Consenso');
    await dialog.getByText('permesso di scrittura non concesso').waitFor();
    await app.button('Consenti', dialog).click();
    await app.approve(ME, CONTACTS);
    await app.button('Consenti', dialog).waitFor({ state: 'hidden' });
    await app.button('In tutte', dialog).click();
    await app.button('Unisci', dialog).click();
    await dialog.waitFor({ state: 'hidden' });
    await until('the change on Google', () => people(app, 'Lia Consenso')[0]?.organizations?.[0]?.title === 'Tecnica');
    await erase(app, ['Lia Consenso']);
  }],
  ['«Consenti la lettura» non toglie la scrittura; senza rete il permesso resta e la modifica parte al ritorno', async (app) => {
    const { google } = app;
    await make(app, GOOGLE, { name: 'Olga Rete' });
    try {
      google.oauth.lifetime = 60; // the next permission is renewed at every request
      google.oauth.revoke(ME, SCOPE);
      await enter(app);
      await app.button('Consenti la lettura').click();
      assert.match((await app.approve(ME, CONTACTS)).searchParams.get('scope'), /auth\/contacts( |$)/);
      await app.button('Consenti la lettura').waitFor({ state: 'hidden' });
      await edit(app, 'Olga Rete', { Azienda: 'Con permesso' });
      await until('written without asking again', () => people(app, 'Olga Rete')[0].organizations?.[0]?.name === 'Con permesso');

      await google.goOffline();
      await refresh(app);
      await toast(app, 'Rubriche non aggiornate').waitFor({ timeout: 60000 });
      assert.equal(await app.button('Consenti la lettura').count(), 0);
      await edit(app, 'Olga Rete', { Azienda: 'Senza rete' });
      await sources(app).getByText('In attesa').waitFor();
      assert.ok(await writable(app));
    } finally {
      google.oauth.lifetime = 3600;
      await google.goOnline();
    }
    await refresh(app);
    await until('the change is on Google', () => people(app, 'Olga Rete')[0].organizations[0].name === 'Senza rete', { timeout: 60000 });
    assert.ok(await writable(app));
    await erase(app, ['Olga Rete']);
  }],
  ['Una modifica rifiutata da Google è annunciata e riparte con «Aggiorna ora»', async (app) => {
    const store = app.google.people;
    const notOnThePage = async (error) => assert.equal(await app.page.getByText(REFUSALS[error][2]).count(), 0, 'Google’s own words are not shown');
    await make(app, GOOGLE, { name: 'Piero Rifiuto' });
    await enter(app);
    try {
      store.fail({ method: 'PATCH', times: Infinity, error: 'denied' });
      await edit(app, 'Piero Rifiuto', { Ruolo: 'Sarto' });
      await toast(app, 'non è arrivata a Google: Google non permette questa operazione').waitFor(); // not the one of a step before
      await sources(app).getByText(/^Errore/).waitFor();
      await notOnThePage('denied');
      assert.equal(people(app, 'Piero Rifiuto')[0].organizations, undefined);
      for (const [error, words] of [['tooMany', 'Google limita le richieste ai contatti'], ['unavailable', 'I contatti Google non rispondono ora']]) {
        store.fail({ method: 'GET', times: Infinity, error });
        await refresh(app);
        await toast(app, words).waitFor({ timeout: 60000 });
        await notOnThePage(error);
        store.failures.pop();
      }
    } finally { store.failures.length = 0; }
    await refresh(app);
    await until('the job on Google', () => people(app, 'Piero Rifiuto')[0].organizations?.[0]?.title === 'Sarto');
    await erase(app, ['Piero Rifiuto']);
  }],
  ['Un conflitto si risolve con «Tieni la mia» o «Tieni quella di Google»', async (app) => {
    await make(app, GOOGLE, { name: 'Ugo Conflitto', org: 'Prima' });
    await enter(app);
    const company = () => people(app, 'Ugo Conflitto')[0].organizations[0].name;
    const theirs = (name) => app.google.people.save(ME, { ...people(app, 'Ugo Conflitto')[0], organizations: [{ name }] });
    for (const [mine, other, button, kept] of [['Mia', 'Loro', 'Tieni la mia', 'Mia'], ['Mia di nuovo', 'Loro di nuovo', 'Tieni quella di Google', 'Loro di nuovo']]) {
      await edit(app, 'Ugo Conflitto', { Azienda: mine }, () => theirs(other));
      await sources(app).getByText('Conflitto').waitFor();
      assert.equal(company(), other);
      await app.button(button).click();
      await sources(app).getByText('Sincronizzato').waitFor();
      await detail(app).getByText(kept, { exact: true }).waitFor();
      await until(`Google holds ${kept}`, () => company() === kept);
    }
    await erase(app, ['Ugo Conflitto']);
  }],
  ['Importare un .vcf aggiunge i contatti una volta sola; un file senza contatti è un errore', async (app) => {
    // «Importa .vcf» opens the file window of Windows: the file is given to the field behind it.
    await enter(app);
    const give = (name, text) => app.page.locator('.contacts-page input[type="file"]').setInputFiles({ name, mimeType: 'text/vcard', buffer: Buffer.from(text) });
    const file = [
      'BEGIN:VCARD', 'VERSION:3.0', 'FN:Zaccaria Perù', 'N:Perù;Zaccaria;;;', 'EMAIL;TYPE=WORK:zaccaria@example.invalid', 'END:VCARD',
      'BEGIN:VCARD', 'VERSION:2.1', 'N;CHARSET=UTF-8;ENCODING=QUOTED-PRINTABLE:Cos=C3=AC;Fabri=', 'zio;;;', 'TEL;CELL:+39 333 7770002', 'END:VCARD',
      'BEGIN:VCARD', 'VERSION:3.0', 'FN:Bruno Verdi', `EMAIL:${FRIEND}`, 'END:VCARD', '',
    ].join('\r\n');
    await give('rubrica.vcf', file);
    await toast(app, 'Importati 3, saltati 0').waitFor();
    assert.equal((await cards(app, 'Zaccaria Perù'))[0].fields.emails[0].value, 'zaccaria@example.invalid');
    assert.equal((await cards(app, 'Fabrizio Così'))[0].fields.phones[0].value, '+39 333 7770002');
    await panel(app).getByRole('article').filter({ hasText: 'Bruno Verdi' }).waitFor(); // it opens by itself
    await give('rubrica.vcf', file);
    await toast(app, 'Importati 0, saltati 3').waitFor();
    await give('lettera.vcf', 'Questa è una lettera.');
    await toast(app, 'Questo file non contiene contatti').waitFor();
    const text = await exported(app);
    for (const name of ['Zaccaria Perù', 'Fabrizio Così', 'Bruno Verdi']) assert.ok(text.includes(`FN:${name}`), name);
    await erase(app, ['Zaccaria Perù', 'Fabrizio Così', 'Bruno Verdi'], (label) => label === 'Locale');
    assert.equal(people(app, 'Bruno Verdi').length, 1);
  }],
  ['«Carica altri contatti» mostra quelli oltre i primi cinquecento', async (app) => {
    await enter(app);
    const names = Array.from({ length: 510 }, () => `Massa ${crypto.randomBytes(6).toString('hex')}`);
    await refresh(app, () => { for (const name of names) app.google.people.save(ME, { names: [{ givenName: name.split(' ')[0], familyName: name.split(' ')[1] }] }); });
    await app.page.getByRole('searchbox', { name: 'Cerca nei contatti' }).fill('massa');
    const more = app.button('Carica altri contatti');
    await more.waitFor({ timeout: 60000 });
    assert.equal(await rows(app).getByRole('button').count(), 500);
    await more.click();
    await until('all of them', async () => new Set((await rows(app).getByRole('button').allInnerTexts()).map((text) => text.match(/Massa \w+/)?.[0])).size === 510);
    await more.waitFor({ state: 'hidden' });
    await refresh(app, () => { for (const name of names) removeOnGoogle(app, name); });
    await until('they are gone', async () => !(await cards(app, 'massa')).length, { timeout: 60000 });
  }],
  ['«Aggiungi ai contatti» da un «altro contatto» di Google', async (app) => {
    await enter(app);
    await contact(app, 'Dario Rosa').first().click();
    await app.button('Aggiungi ai contatti').click();
    const dialog = app.page.getByRole('dialog', { name: 'Nuovo contatto' });
    assert.deepEqual([await app.field('Nome', dialog).inputValue(), await app.field('Email 1', dialog).inputValue()], ['Dario Rosa', 'dario.rosa@example.invalid']);
    await app.choose('Rubrica', book, dialog);
    await save(app, dialog);
    const [dario] = await until('Dario on Google', () => people(app, 'Dario Rosa').length && people(app, 'Dario Rosa'));
    assert.equal(dario.emailAddresses[0].value, 'dario.rosa@example.invalid');
    await app.button('Modifica').waitFor();
    await erase(app, ['Dario Rosa']);
    await until('gone again', () => !people(app, 'Dario Rosa').length);
  }],
  ['«Aggiungi ai contatti» dal messaggio', async (app) => {
    app.box.add(compose({ from: 'Bottega Nuova <bottega.nuova@example.invalid>', to: ME, subject: 'Catalogo nuovo', body: 'In allegato nulla.' }));
    await app.invoke('sync_mail');
    await app.row('Catalogo nuovo').first().waitFor({ timeout: 60000 });
    await app.open('Catalogo nuovo');
    await app.command('Dettagli del messaggio');
    await app.button('Aggiungi ai contatti', app.reader).click();
    const dialog = app.page.getByRole('dialog', { name: 'Nuovo contatto' });
    assert.equal(await app.field('Email 1', dialog).inputValue(), 'bottega.nuova@example.invalid');
    await app.choose('Rubrica', 'Locale', dialog);
    await save(app, dialog);
    assert.match(await exported(app), /FN:Bottega Nuova/);
    await enter(app);
    await contact(app, 'Bottega Nuova').filter({ hasText: 'Locale' }).waitFor();
    await erase(app, ['Bottega Nuova']);
  }],
  ['I suggerimenti nei campi A, Cc e Ccn scrivono l’indirizzo giusto, anche senza accenti', async (app) => {
    await app.write({ subject: 'Dai suggerimenti', body: 'A tutti.' });
    const chosen = [['A', 'niccolo pero', 'niccolo@example.invalid'], ['Cc', 'carla', 'carla.blu@example.invalid'], ['Ccn', 'verdi', FRIEND]];
    for (const [name, words, address] of chosen) {
      if (name !== 'A') await app.button(name, app.composer).click();
      await app.composer.getByRole('combobox', { name, exact: true }).fill(words);
      await app.page.getByRole('option', { name: new RegExp(address) }).first().click();
    }
    await app.send();
    const { to, message } = await app.sent('Dai suggerimenti');
    assert.deepEqual([...to].sort(), chosen.map(([, , address]) => address).sort());
    assert.match(message.mime.get('to'), /niccolo@example\.invalid/);
    assert.match(message.mime.get('cc'), /carla\.blu@example\.invalid/);
  }],
  ['In una finestra stretta «Torna ai contatti» riporta all’elenco', async (app) => {
    await enter(app);
    const window = await app.page.context().newCDPSession(app.page);
    try {
      await window.send('Emulation.setDeviceMetricsOverride', { width: 700, height: 800, deviceScaleFactor: 1, mobile: false });
      await contact(app, 'Carla Blu').first().click();
      await detail(app).getByText('carla.blu@example.invalid').waitFor();
      await contact(app, 'Carla Blu').first().waitFor({ state: 'hidden' });
      await app.button('Torna ai contatti').click();
      await contact(app, 'Carla Blu').first().waitFor();
      await detail(app).waitFor({ state: 'hidden' });
    } finally {
      await window.send('Emulation.clearDeviceMetricsOverride');
      await window.detach();
    }
  }],
  ['Impostazioni: una rubrica esclusa non si aggiorna, inclusa di nuovo sì', async (app) => {
    await app.section('Rubrica');
    const choice = tick(app.page.getByRole('list', { name: 'Rubriche collegate' }), GOOGLE);
    const enabled = (on) => until(`the book is ${on ? 'on' : 'off'}`, async () => (await bookOf(app, GOOGLE)).sync_enabled === on);
    const reads = () => app.google.requests.filter((r) => r.path === '/v1/otherContacts').length;
    const update = async () => {
      const before = reads();
      await app.button('Aggiorna ora').click();
      await until('Google was read', () => reads() > before); // the other contacts are read last
      await until('the update is over', () => app.button('Aggiorna ora').isEnabled());
    };
    await choice.click();
    await enabled(false);
    app.google.people.save(ME, { names: [{ givenName: 'Nadia', familyName: 'Spenta' }] });
    await update();
    assert.equal((await cards(app, 'Nadia Spenta')).length, 0);
    await choice.click();
    await enabled(true);
    await update();
    assert.equal((await cards(app, 'Nadia Spenta')).length, 1);
    await erase(app, ['Nadia Spenta']);
  }],
  ['Impostazioni: «Sposta su», «Sposta giù», «Indirizzi condivisi» e «Salva» cambiano la rubrica unificata', async (app) => {
    const emails = values('centralino@example.invalid');
    await make(app, GOOGLE, { name: 'Centralino Uno', emails, org: 'Da Google' });
    await make(app, 'Locale', { name: 'Centralino Due', emails, org: 'Dal computer' });
    const companies = async () => (await cards(app, 'centralino')).map((c) => c.fields.org).sort().join(', ');
    const before = await companies();
    await app.section('Rubrica');
    const [first, second] = (await until('the two books', async () => {
      const books = await app.page.getByRole('list', { name: 'Ordine delle rubriche' }).getByRole('listitem').allInnerTexts();
      return books.length === 2 && books;
    })).map((book) => book.trim());
    // The order on the screen is the one in use, also before anyone has saved one.
    assert.equal(before, first.includes('Locale') ? 'Dal computer' : 'Da Google');
    const store = async (expected) => {
      await app.button('Salva').click();
      await until(`the company is ${expected}`, async () => (await companies()) === expected);
    };
    await app.button(`Sposta su: ${second}`).click();
    await store(before === 'Da Google' ? 'Dal computer' : 'Da Google');
    await app.button(`Sposta giù: ${second}`).click();
    await store(before);
    const shared = app.page.getByLabel(/^Parti iniziali/);
    const old = await shared.inputValue();
    await shared.fill([old, 'centralino'].filter(Boolean).join(', '));
    await store('Da Google, Dal computer'); // two people now
    await shared.fill(old);
    await store(before);
    await erase(app, ['Centralino Uno', 'Centralino Due']);
  }],
];

function removeOnGoogle(app, name) {
  for (const { resourceName } of people(app, name)) app.google.people.handle({ method: 'DELETE', path: `/${resourceName}:deleteContact`, query: new URLSearchParams(), email: ME });
}
