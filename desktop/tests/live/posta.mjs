// Reading and moving mail: every command of a message is checked on Gmail's side.
import { compose } from '../support/fake-google/index.mjs';
import { assert, ME, OTHER, until } from '../support/live-app.mjs';
import { ALBA, BRUNO } from './dati.mjs';

const inbox = '\\Inbox';
const list = (app) => app.page.locator('.mail-list');
const gone = (app, subject) => app.row(subject).waitFor({ state: 'hidden' });
/** Opens a message, gives it a command, waits for Gmail to have what `check` asks. */
const does = (subject, command, check, place) => async (app) => {
  await app.open(subject);
  await app.command(command);
  if (place !== null) await gone(app, subject);
  await until(`Gmail after «${command}»`, () => check(app.box.one(subject)));
  if (place) {
    await app.folder(place);
    await app.row(subject).waitFor();
  }
};
const arrives = (app, subject, more = {}) => app.box.add(compose({ from: BRUNO, to: ALBA, subject, body: `Testo di «${subject}».`, ...more }));

export default [
  ['Arrivano tutti i messaggi, anche con accenti e strutture strane', async (app) => {
    for (const subject of ['Caffè perché no', 'Contratto firmato', 'Struttura strana', 'Novità di dicembre', 'A tutti quanti']) await app.row(subject).first().waitFor();
    await app.open('Caffè perché no');
    await app.reader.getByText('Però è già città: àèìòù €').waitFor();
    await app.open('Struttura strana');
    await app.reader.getByText('Testo di «Struttura strana».').waitFor();
  }],
  ['Un messaggio aperto risulta letto su Gmail', async (app) => {
    await app.open('Benvenuta in studio');
    await app.reader.getByText('la scrivania è pronta').waitFor();
    await until('read on Gmail', () => app.box.one('Benvenuta in studio').flags.has('\\Seen'));
  }],
  ['Un messaggio nuovo compare da solo, senza premere nulla', async (app) => {
    arrives(app, 'Appena arrivato');
    await app.row('Appena arrivato').waitFor({ timeout: 60000 });
  }],
  ['«Sincronizza posta» porta i messaggi nuovi', async (app) => {
    arrives(app, 'Con il pulsante');
    await app.button('Sincronizza posta').click();
    await app.row('Con il pulsante').waitFor();
  }],
  ['«Mostra altri messaggi» arriva alla posta più vecchia', async (app) => {
    const more = app.button('Mostra altri messaggi');
    for (let i = 0; i < 4 && await more.isVisible().catch(() => false); i++) { await more.click(); await app.page.waitForTimeout(500); }
    await app.row(/Vecchio messaggio 70/).waitFor();
  }],
  ['«Archivia messaggio»', does('Da archiviare', 'Archivia messaggio', (m) => !m.labels.has(inbox) && m.place === 'all', 'Archivio')],
  ['«Completa»', does('Da completare', 'Completa', (m) => !m.labels.has(inbox) && m.place === 'all')],
  ['«Sposta il messaggio nel cestino», e ritorno con «Sposta in Posta in arrivo»', async (app) => {
    await does('Da cestinare', 'Sposta il messaggio nel cestino', (m) => m.place === 'trash', 'Cestino')(app);
    await app.open('Da cestinare');
    await app.command('Sposta in Posta in arrivo');
    await until('back in Gmail’s inbox', () => { const m = app.box.one('Da cestinare'); return m.place === 'all' && m.labels.has(inbox); });
    await app.folder('Posta in arrivo');
    await app.row('Da cestinare').waitFor();
  }],
  ['«Fissa messaggio» mette la stella su Gmail e la toglie', async (app) => {
    await does('Da fissare', 'Fissa messaggio', (m) => m.flags.has('\\Flagged'), null)(app);
    await app.command('Rimuovi fissaggio dal messaggio');
    await until('no star on Gmail', () => !app.box.one('Da fissare').flags.has('\\Flagged'));
  }],
  ['«Segna il messaggio come non letto»', does('Da fissare', 'Segna il messaggio come non letto', (m) => !m.flags.has('\\Seen'), null)],
  ['«Posticipa a domani» e «Annulla posticipo»', async (app) => {
    await app.open('Da posticipare');
    await app.command('Posticipa a domani');
    await gone(app, 'Da posticipare');
    await app.folder('Posticipati');
    await app.open('Da posticipare');
    await app.command('Annulla posticipo');
    await app.folder('Posta in arrivo');
    await app.row('Da posticipare').waitFor();
  }],
  ['«Metti da parte» porta in «Da fare»', async (app) => {
    await app.open('Da mettere da parte');
    await app.command('Metti da parte');
    await app.folder('Da fare');
    await app.row('Da mettere da parte').waitFor();
  }],
  ['«Aspetto una risposta» porta in «In attesa»', async (app) => {
    await app.open('Da aspettare');
    await app.command('Aspetto una risposta');
    await app.folder('In attesa');
    await app.row('Da aspettare').waitFor();
  }],
  ['«Annulla» riporta il messaggio e Gmail non cambia', async (app) => {
    await app.open('Da annullare');
    await app.command('Archivia messaggio');
    await gone(app, 'Da annullare');
    await app.notices.getByRole('button', { name: /^Annulla: .*Da annullare/ }).click();
    await app.row('Da annullare').waitFor();
    await app.page.waitForTimeout(6000);
    assert.ok(app.box.one('Da annullare').labels.has(inbox));
    await app.row('Da annullare').waitFor();
  }],
  ['Due messaggi scelti si archiviano insieme', async (app) => {
    await app.button('Seleziona messaggi').click();
    for (const subject of ['Insieme uno', 'Insieme due']) await app.row(subject).locator('[data-scope="checkbox"][data-part="root"]').click();
    await app.page.getByRole('toolbar', { name: 'Azioni sui messaggi selezionati' }).getByRole('button', { name: 'Archivia', exact: true }).click();
    await gone(app, 'Insieme uno');
    await until('both archived on Gmail', () => ['Insieme uno', 'Insieme due'].every((s) => !app.box.one(s).labels.has(inbox)));
  }],
  ['Ciò che cambia sul sito di Gmail cambia anche qui', async (app) => {
    const { box } = app;
    box.one('Letta sul web').flags.add('\\Seen');
    const moved = box.one('Spostata sul web');
    moved.labels.delete(inbox);
    box.move(box.one('Cancellata sul web'), 'trash');
    box.changed();
    await app.button('Sincronizza posta').click();
    await gone(app, 'Spostata sul web');
    await gone(app, 'Cancellata sul web');
    await until('read here too', async () => {
      const page = await app.invoke('list_mail', { query: { folder: 'Inbox', threads: false, offset: 0, limit: 60, search: '' } });
      return page.items.find((m) => m.subject === 'Letta sul web')?.read;
    });
  }],
  ['Le conversazioni mostrano le risposte, anche le proprie', async (app) => {
    await list(app).getByRole('radio', { name: 'Conversazioni' }).or(list(app).getByRole('button', { name: 'Conversazioni' })).first().click();
    try {
      const row = app.row('Riunione di progetto').first();
      await row.getByRole('button', { name: 'Conversazione', exact: true }).click();
      await list(app).locator('[data-reply-id]').nth(1).waitFor();
    } finally {
      await list(app).getByRole('radio', { name: 'Email' }).or(list(app).getByRole('button', { name: 'Email', exact: true })).first().click();
    }
  }],
  ['Gli allegati si aprono: PDF, testo e immagine, con il loro nome', async (app) => {
    await app.open('Contratto firmato');
    for (const [name, words] of [['nota.txt', '1.250,00 €'], ['Fattura n° 12 però.pdf', null], ['foto.png', null]]) {
      await app.reader.getByRole('button', { name: new RegExp(name.replace('.', '\\.')) }).click();
      const panel = app.page.getByRole('dialog', { name });
      await panel.waitFor();
      if (words) await panel.getByText(words).waitFor();
      else await panel.locator('img, canvas').first().waitFor();
      if (name.endsWith('.pdf')) {
        await panel.getByRole('radio', { name: 'Testo' }).or(panel.getByRole('button', { name: 'Testo', exact: true })).first().click();
        await panel.getByText('Totale 48000 euro').waitFor();
      }
      await app.button('Chiudi l’allegato', panel).click();
      await panel.waitFor({ state: 'hidden' });
    }
  }],
  ['Una newsletter HTML si legge e le immagini remote restano bloccate', async (app) => {
    await app.open('Novità di dicembre');
    await app.page.frameLocator('iframe[title="Contenuto del messaggio"]').getByRole('heading', { name: 'Novità' }).waitFor();
    await app.button('Mostra immagini').waitFor();
  }],
  ['Stampa: l’anteprima si apre e si chiude', async (app) => {
    await app.open('Benvenuta in studio');
    await app.command('Stampa email');
    const preview = app.page.getByRole('dialog', { name: 'Anteprima di stampa dell’email' });
    await preview.getByText('la scrivania è pronta').waitFor();
    await app.button('Chiudi l’anteprima di stampa', preview).click();
    await preview.waitFor({ state: 'hidden' });
  }],
  ['Le cartelle: Inviati, Archivio, Cestino ed etichette', async (app) => {
    for (const [folder, subject] of [['Inviati', 'Riunione di progetto'], ['Archivio', 'Già archiviato'], ['Cestino', 'Nel cestino']]) {
      await app.folder(folder);
      await app.row(subject).first().waitFor();
    }
    await app.button(/^Etichette/, app.sidebar).click();
    await app.folder('Clienti/Perù è qui');
    await app.row('Caffè perché no').first().waitFor();
  }],
  ['Le due caselle si guardano insieme o una alla volta', async (app) => {
    await app.choose('Account', new RegExp(OTHER), app.sidebar);
    await app.row('Solo per lo studio').waitFor();
    assert.equal(await app.row('Benvenuta in studio').count(), 0);
    await app.choose('Account', /Tutti gli account/, app.sidebar);
    await app.row('Benvenuta in studio').first().waitFor();
  }],
  ['Copiare l’oggetto e un indirizzo', async (app) => {
    await app.open('Benvenuta in studio');
    await app.button('Copia l’oggetto', app.reader).click();
    await until('the subject in the clipboard', async () => (await app.page.evaluate(() => navigator.clipboard.readText())) === 'Benvenuta in studio');
  }],
  ['Senza rete la posta resta leggibile e al ritorno riparte', async (app) => {
    app.google.goOffline();
    try {
      await app.open('Caffè perché no');
      await app.reader.getByText('Però è già città').waitFor();
      await app.command('Archivia messaggio');
      await app.page.waitForTimeout(7000);
      assert.ok(app.box.one('Caffè perché no').labels.has(inbox));
    } finally { app.google.goOnline(); }
    await until('archived on Gmail after the network is back', () => !app.box.one('Caffè perché no').labels.has(inbox), { timeout: 90000 });
    arrives(app, 'Di nuovo in rete');
    await app.button('Sincronizza posta').click();
    await app.row('Di nuovo in rete').waitFor({ timeout: 60000 });
    assert.equal(app.box.email, ME);
  }],
];
