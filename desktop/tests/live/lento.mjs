// A Google as far away as the real one and a mailbox with years of mail: every other area runs against answers that
// come at once, and a person waits only here. Each step says how long the person may wait.
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { compose } from '../support/fake-google/index.mjs';
import { assert, delay, until } from '../support/live-app.mjs';
import { processes, running } from '../support/processes.mjs';
import { BRUNO } from './dati.mjs';
import { again, CLOSE, command, hidden, main, post, QUIT } from './riavvio.mjs';

const BIG = 'grande.archivio@example.invalid';
const PASSWORD = 'abcdefghijklmnop';
const MESSAGES = 4000;
const YEARS = 60_000;
const CLOSED_MB = 500;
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
  // An action that can still be taken back stands in the same pile, with its «Annulla» and a close button: it is no refusal.
  const notice = app.button(/^Chiudi la notifica/).locator('xpath=../..').filter({ hasNot: app.page.getByRole('button', { name: /^Annulla/ }) });
  if (await notice.count()) assert.fail(`on the screen: ${await notice.first().innerText({ timeout: 1000 }).catch(() => 'an error')}`);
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

/** The workspace as a version before the database left it: `store.json` and no engine chosen, its messages repeated up
 *  to `count`. Downloading that many would take an hour. Only while Qamille is closed. */
export function yearsOfMail(data, count) {
  const file = path.join(data, 'store.sqlite');
  const db = new DatabaseSync(file);
  const flags = ['local_sent', 'remote_deleted', 'remote_only', 'storage_evicted', 'date_missing', 'read', 'starred', 'pinned', 'done', 'muted', 'set_aside', 'replied', 'priority_thread', 'classified', 'bulk', 'auto_submitted', 'calendar', 'offline_sync_complete', 'signature_after_quote'];
  const documents = ['recipients_to', 'recipients_cc', 'search_index', 'reply_to_addresses', 'pec', 'reference_ids', 'color', 'signature', 'storage_policy', 'history', 'aliases', 'remote', 'remote_labels'];
  const names = { recipients_to: 'to', recipients_cc: 'cc', reference_ids: 'references' };
  // Gmail's ids are larger than the numbers of JavaScript.
  const number = (value) => typeof value === 'bigint' && Number.isSafeInteger(Number(value)) ? Number(value) : value;
  const all = (table) => { const query = db.prepare(`SELECT * FROM ${table} ORDER BY seq`); query.setReadBigInts(true); return query.all(); };
  const rows = (table) => all(table).map((row) => Object.fromEntries(Object.entries(row).map(([name, value]) =>
    [names[name] ?? name, flags.includes(name) ? !!value : documents.includes(name) ? JSON.parse(value) : number(value)])));
  const [accounts, old] = [rows('accounts'), rows('emails').map((email) => ({ ...email, attachments: [], labels: [] }))];
  const settings = JSON.parse(db.prepare('SELECT json FROM settings').get().json);
  db.close();
  const beyond = Math.max(...old.map((email) => email.id)) + 1000;
  const emails = [...old];
  for (let copy = 1; emails.length < count; copy++) {
    for (const email of old) emails.push({ ...email, id: email.id + copy * beyond, uid: email.uid && email.uid + copy * 100_000, remote_global_id: email.remote_global_id && BigInt(email.remote_global_id) + BigInt(copy * 100_000), message_id: `${copy}${email.message_id}`, thread_id: `${copy}${email.thread_id}`, date: email.date - copy });
  }
  fs.writeFileSync(path.join(data, 'store.json'), JSON.stringify({ accounts, emails, drafts: [], events: [], meetings: [], settings, next_id: beyond * (count + 1) }, (_, value) => typeof value === 'bigint' ? JSON.rawJSON(String(value)) : value));
  for (const name of ['store-engine.txt', 'store.sqlite', 'store.sqlite-wal', 'store.sqlite-shm']) fs.rmSync(path.join(data, name), { force: true });
}
const total = (all) => all.reduce((sum, one) => sum + one.mb, 0);

// Keep the samples, including the PIDs: WebView2 can drop a process and the runner can page memory out.
// Only the transition and the next keystroke are requirements. RAM and commit are separate measurements.
async function openMemory(app, start) {
  assert.equal((await main(app))?.minimized, false, 'the main window must be on screen');
  const used = (group) => `${group.reduce((sum, one) => sum + one.resident, 0)}/${total(group)}`;
  for (let i = 0; i < 3; i++) {
    if (i) await delay(1000);
    const all = await processes(app.session.child.pid);
    const web = all.filter((one) => one.name === 'msedgewebview2.exe');
    const host = all.filter((one) => one.pid === app.session.child.pid);
    console.log(`     +${Date.now() - start} ms private RAM/commit MiB: total ${used(all)}, Qamille ${used(host)}, WebView2 ${used(web)}, PIDs ${all.map((one) => one.pid).sort()}`);
  }
}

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
    // The list is still closing over it: until then the row under the mouse changes, and its buttons with it.
    await app.page.locator('[data-slot="item-exit"]').first().waitFor({ state: 'detached' });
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
  [`Con ${YEARS} messaggi, Qamille si apre e passa al database da solo`, async (app) => {
    const from = Date.now();
    await app.restart(() => yearsOfMail(app.session.data, YEARS));
    console.log(`     closed, filled and open again: ${((Date.now() - from) / 1000).toFixed(1)} s`);
    await within('the list', 10, async () => (await app.page.locator('[data-mail-open]').count()) > 0);
    assert.equal(fs.readFileSync(path.join(app.session.data, 'store-engine.txt'), 'utf8').trim(), 'sqlite');
    assert.ok(fs.existsSync(path.join(app.session.data, 'store.json')), 'the old file is kept');
    await refused(app);
  }],
  [`Chiusa nell’area di notifica con ${YEARS} messaggi, Qamille tiene meno di ${CLOSED_MB} MB`, async (app) => {
    await app.invoke('close_to_tray_set', { on: true });
    await command(app, CLOSE);
    await hidden(app);
    await delay(60_000);
    const all = await processes(app.session.child.pid);
    console.log(`     ${total(all)} MB: ${all.map((one) => `${one.name} ${one.mb}`).join(', ')}`);
    assert.ok(total(all) < CLOSED_MB, `${total(all)} MB`);
    await again(app);
  }],
  ['«Esci» a finestra chiusa ferma subito ogni processo, WebView2 compreso', async (app) => {
    await app.invoke('close_to_tray_set', { on: true });
    const { hwnd } = await until('the window is there', () => main(app));
    const { child } = app.session;
    await command(app, CLOSE);
    await hidden(app);
    const before = await processes(app.session.child.pid);
    assert.ok(before.length > 1, JSON.stringify(before));
    // The same «Esci» as in the menu of the icon (background::quit), from the menu of the window.
    await post(hwnd, QUIT);
    await within('Qamille quits', 10, () => child.exitCode !== null);
    assert.equal(child.exitCode, 0);
    await within('nothing of it still runs', 10, async () => !(await running()).some((one) => before.some((old) => old.pid === one.pid)));
    app.session = await app.session.relaunch();
    await app.page.locator('[data-compose-main]').waitFor();
    await app.invoke('close_to_tray_set', { on: false });
  }],
  [`Con ${YEARS} messaggi, dopo un minuto senza input Ctrl+K riattiva la finestra e apre la ricerca`, async (app) => {
    const { page } = app;
    const panel = page.locator('#search-filters-popover');
    const search = async () => {
      const from = Date.now();
      await page.keyboard.press('Control+k');
      await panel.waitFor();
      console.log(`     Ctrl+K to search: ${Date.now() - from} ms`);
      return from;
    };
    await search();
    await page.keyboard.press('Escape');
    await panel.waitFor({ state: 'hidden' });
    const start = Date.now();
    // See both the requested target and Tauri's reply without answering for the program (posta.mjs).
    await page.evaluate(() => {
      const real = window.fetch;
      const log = [];
      window.idleCalls = { log, end: () => { window.fetch = real; delete window.idleCalls; } };
      window.fetch = async (url, options) => {
        const reply = await real(url, options);
        if (String(url).endsWith('/window_idle')) log.push({ idle: JSON.parse(options.body).idle, at: Date.now(), result: reply.headers.get('Tauri-Response') });
        return reply;
      };
    });
    let log, before, after, wake;
    try {
      await delay(40_000);
      await openMemory(app, start);
      before = Date.now();
      await delay(Math.max(0, start + 80_000 - Date.now()));
      after = Date.now();
      await openMemory(app, start);
      wake = await search();
      await until('WebView2 back to normal', () => page.evaluate(() => window.idleCalls.log.at(-1)?.idle === false), { timeout: 5000 });
    } finally {
      log = await page.evaluate(() => { const { log, end } = window.idleCalls; end(); return log; });
      console.log('     window_idle:', log.map(({ idle, at, result }) => `+${at - start} ms ${idle ? 'low' : 'normal'} ${result}`).join(', '));
    }
    assert.ok(log.every((entry) => entry.result === 'ok'), 'a WebView2 memory change failed');
    assert.ok(log.some(({ idle, at }) => idle && at >= before && at <= after), 'no low target between the readings');
    assert.ok(log.filter(({ at }) => at < wake).at(-1)?.idle, 'already active before Ctrl+K');
  }],
];
export default steps;
