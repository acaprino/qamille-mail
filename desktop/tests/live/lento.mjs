// A Google as far away as the real one and a mailbox with years of mail: every other area runs against answers that
// come at once, and a person waits only here. Each step says how long the person may wait.
import { compose } from '../support/fake-google/index.mjs';
import { assert, until } from '../support/live-app.mjs';
import { BRUNO } from './dati.mjs';
import { again, CLOSE, command, hidden } from './riavvio.mjs';

const BIG = 'grande.archivio@example.invalid';
const PASSWORD = 'abcdefghijklmnop';
const MESSAGES = 4000;
const LATENCY = 150; // ms before every answer: a request is a second or so with its connection
const day = 86_400_000;

let box;
const arrives = (subject) => box.add(compose({ from: BRUNO, to: BIG, subject, body: `Testo di «${subject}».` }));
const status = async (app) => (await app.invoke('workspace_snapshot')).accounts.find((account) => account.email === BIG);
/** `check` within `seconds`, and how long it took in the log of the run. */
const within = async (what, seconds, check) => {
  const start = Date.now();
  const found = await until(what, check, { timeout: seconds * 1000, every: 50 });
  console.log(`     ${what}: ${((Date.now() - start) / 1000).toFixed(1)} s (at most ${seconds})`);
  return found;
};
const shown = (app, subject) => async () => (await app.row(subject).count()) > 0;
const refused = async (app) => {
  const notice = app.button(/^Chiudi la notifica/);
  if (await notice.count()) assert.fail(`on the screen: ${await notice.first().locator('xpath=../..').innerText({ timeout: 1000 }).catch(() => 'an error')}`);
};
/** The click of a person on a Windows notification: Rust brings the window back, then tells the page what to open. */
const clicked = async (app, payload) => {
  await again(app);
  await app.page.evaluate((payload) => {
    // The page may listen to the events of the program, not send them: what Rust does is done to its listeners.
    for (const name of Object.getOwnPropertyNames(window)) {
      const listeners = Object.getOwnPropertyDescriptor(window, name)?.value?.['notification-open'];
      if (!listeners) continue;
      for (const id of Object.getOwnPropertyNames(listeners)) window.__TAURI_INTERNALS__.runCallback(listeners[id].handlerId, { event: 'notification-open', id: Number(id), payload });
      return;
    }
    throw new Error('nobody listens to notification-open');
  }, payload);
};

const steps = [
  ['Una casella con migliaia di messaggi appena collegata mostra subito la posta', async (app) => {
    box = app.google.addPerson(BIG, 'Grande archivio', { password: PASSWORD });
    for (let i = MESSAGES; i > 0; i--) {
      const when = new Date(Date.now() - day - i * 3_600_000);
      box.add(compose({ from: BRUNO, to: BIG, subject: `Storico ${i}`, body: 'Vecchio.', date: when }), { date: when, flags: ['\\Seen'] });
    }
    for (const subject of ['Aperto e completato', 'Completato senza aprirlo']) arrives(subject);
    app.google.latency = LATENCY;
    await app.invoke('connect_password', { name: 'Grande archivio', email: BIG, password: PASSWORD });
    await within('the first mail after signing in', 15, shown(app, 'Aperto e completato'));
  }],
  ['Mentre arriva la posta vecchia un messaggio si apre e si completa subito', async (app) => {
    assert.ok(!(await status(app)).history.complete, 'the old mail is already here: nothing is tested');
    await app.row('Aperto e completato').locator('[data-mail-open]').click();
    await within('its text', 5, () => app.reader.getByText('Testo di «Aperto e completato».').isVisible());
    // At once, as a person does: the read mark is still on its way.
    await app.command('Completa');
    await within('it leaves the list', 2, async () => !(await shown(app, 'Aperto e completato')()));
    const other = app.row('Completato senza aprirlo');
    await other.hover();
    await app.button('Completa messaggio · Completato senza aprirlo', other).click();
    await within('the other leaves it too', 2, async () => !(await shown(app, 'Completato senza aprirlo')()));
    await refused(app);
    // Five seconds to undo, then Gmail.
    await within('both are archived and read on Gmail', 25, () => ['Aperto e completato', 'Completato senza aprirlo'].map((subject) => box.one(subject)).every((message) => !message.labels.has('\\Inbox') && message.flags.has('\\Seen')));
    await refused(app);
  }],
  ['Mentre arriva la posta vecchia quella nuova compare da sola', async (app) => {
    arrives('Nuovo durante lo storico');
    await within('the new message', 20, shown(app, 'Nuovo durante lo storico'));
  }],
  ['Riaperto, Qamille mostra subito la posta arrivata mentre era chiuso', async (app) => {
    await until('the old mail is here', async () => (await status(app)).history.complete, { timeout: 150_000 });
    await app.restart(() => arrives('Arrivato a Qamille chiuso'));
    await app.page.locator('[data-compose-main]').waitFor();
    await within('the mail of before', 3, shown(app, 'Nuovo durante lo storico'));
    await within('the new mail', 15, shown(app, 'Arrivato a Qamille chiuso'));
  }],
  ['Il clic su una notifica apre il messaggio, già scaricato', async (app) => {
    const subject = 'Dalla notifica';
    const { enabled, new_mail, scheduled_send, sign_in } = await app.invoke('notifications_get');
    await app.invoke('notifications_set', { prefs: { enabled: true, new_mail: true, scheduled_send, sign_in } });
    await app.invoke('close_to_tray_set', { on: true });
    try {
      await until('the start is over', async () => (await app.invoke('mail_sync_status')).accounts.every((account) => account.phase === 'complete'), { timeout: 60000 });
      await command(app, CLOSE);
      await hidden(app);
      const { transferred } = app.google;
      arrives(subject);
      // The parts the reader asks for: the search index takes the whole message, once, on its own.
      const texts = () => transferred.filter((part) => part.subject === subject && /^1/.test(part.section)).length;
      await within('Qamille has the text before the click', 20, texts);
      const downloaded = texts();
      const { id: account_id } = await status(app);
      const query = { folder: 'Inbox', account_id, search: '', offset: 0, limit: 20, threads: false, sort: '' };
      const message = await until('it is in the list', async () => (await app.invoke('list_mail', { query })).items.find((email) => email.subject === subject));
      await clicked(app, { kind: 'mail', email_id: message.id, account_id });
      await within('the message is open', 2, () => app.reader.getByText(`Testo di «${subject}».`).isVisible());
      assert.equal(texts(), downloaded, 'the click downloaded the text again');
      await refused(app);
    } finally {
      await app.invoke('close_to_tray_set', { on: false });
      await app.invoke('notifications_set', { prefs: { enabled, new_mail, scheduled_send, sign_in } });
    }
  }],
];
export default steps;
