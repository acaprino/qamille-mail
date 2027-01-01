// Reading and moving mail: every command of a message is checked on Gmail's side, or in what Qamille keeps of it.
import { execFile } from 'node:child_process';
import path from 'node:path';
import { promisify } from 'node:util';
import { compose } from '../support/fake-google/index.mjs';
import { leaves, words } from '../support/fake-google/mime.mjs';
import { assert, FRIEND, ME, OTHER, until } from '../support/live-app.mjs';
import { ALBA, BRUNO, date } from './dati.mjs';
import { undoButton } from '../support/undo.mjs';

const inbox = '\\Inbox';
const archived = (m) => m.place === 'all' && !m.labels.has(inbox);
const seen = (m) => m.flags.has('\\Seen');
const starred = (m) => m.flags.has('\\Flagged');
const trashed = (m) => m.place === 'trash';
const on = (app, subject, what, check, options) => until(`Gmail: «${subject}» ${what}`, () => check(app.box.one(subject)), options);

const list = (app) => app.page.locator('.mail-list');
const gone = (app, subject) => app.row(subject).waitFor({ state: 'hidden' });
const heading = (app, name) => app.reader.getByRole('heading', { name, exact: true }).waitFor();
const toggle = (name, scope) => scope.getByRole('radio', { name, exact: true }).or(scope.getByRole('button', { name, exact: true })).first();
const reload = async (app) => { await app.page.reload(); await app.page.locator('[data-compose-main]').waitFor(); };
/** The rows that are there: one on its way out is still drawn, without its id. */
const rowsOf = (app) => app.page.locator('.mail-list [data-row-id]');
const idOf = async (app, subject) => Number(await rowsOf(app).filter({ hasText: subject }).first().getAttribute('data-row-id'));
const actions = async (app) => (await app.invoke('workspace_snapshot')).undo_actions;
/** What Qamille keeps of a message once nothing is still to confirm on it. */
const kept = (app, id, what, check) => until(what, async () => !(await actions(app)).some((a) => a.operation.email_id === id) && check(await app.invoke('read_mail', { id })));

// What the steps add to Gmail leaves it afterwards: the seed stays on the first page of the inbox.
let added = [];
const arrives = (app, subject, { box = app.box, labels, flags, place, date, ...more } = {}) => {
  const message = box.add(compose({ from: BRUNO, to: ALBA, subject, body: `Testo di «${subject}».`, date, ...more }), { labels, flags, place, date });
  added.push({ box, message });
  return message;
};
/** New messages on screen, the first one on top, with their ids. */
async function fresh(app, subjects, more) {
  subjects.map((subject, i) => [subject, new Date(Date.now() - i * 1000)]).reverse().forEach(([subject, date]) => arrives(app, subject, { date, ...more }));
  for (const subject of subjects) await app.row(subject).first().waitFor({ timeout: 60000 });
  return Promise.all(subjects.map((subject) => idOf(app, subject)));
}
async function tidy(app) {
  const waiting = new Set((await actions(app)).map((a) => a.subject));
  const leaves = added.filter(({ message }) => !waiting.has(words(message.mime.get('subject'))));
  added = added.filter((one) => !leaves.includes(one));
  for (const { box, message } of leaves) box.remove(message);
}

/** Opens a message, gives it a command, waits for Gmail to have what `check` asks. */
const does = (subject, command, check, place) => async (app) => {
  await app.open(subject);
  await app.command(command);
  if (place !== null) await gone(app, subject);
  await on(app, subject, `after «${command}»`, check);
  if (place) {
    await app.folder(place);
    await app.row(subject).waitFor();
  }
};
/** The entries of a submenu of «Altre azioni sul messaggio», open. */
async function submenu(app, name) {
  await app.button('Altre azioni sul messaggio', app.reader).click();
  await app.page.getByRole('menuitem', { name, exact: true }).click();
  const entries = app.page.getByRole('menu', { name, exact: true }).getByRole('menuitem');
  await entries.first().waitFor();
  return entries;
}
const near = (a, b) => a != null && Math.abs(a - b) <= 3600;
const discard = (app) => app.button('Elimina bozza', app.composer).click();
/** Ctrl+click on rows: they are chosen, and the bar of what can be done with them is given back. */
async function pick(app, subjects) {
  for (const subject of subjects) await app.row(subject).locator('[data-mail-open]').click({ modifiers: ['Control'] });
  return app.page.getByRole('toolbar', { name: 'Azioni sui messaggi selezionati' });
}

/** Gmail stops saying that something changed: only a sync that is asked for brings it here. */
export async function silently(app, run) {
  const { box } = app;
  box.changed = () => { box.revision++; };
  try { await run(); } finally { delete box.changed; }
}
/**
 * Answers a command of the program in its place, where the real one opens a window nobody could close, or to make it
 * fail (`error`). `run` gets a function that gives back what was asked.
 */
export async function answering(app, command, answer, run, { error = false } = {}) {
  await app.page.evaluate(([command, answer, error]) => {
    const real = window.fetch;
    const asked = [];
    window.liveAnswer = { asked, end: () => { window.fetch = real; } };
    // Tauri's own way for an `invoke`: a request to ipc.localhost.
    window.fetch = (url, options) => {
      if (!String(url).endsWith(`/${command}`)) return real(url, options);
      asked.push(JSON.parse(options.body));
      return Promise.resolve(new Response(JSON.stringify(answer), { headers: { 'Tauri-Response': error ? 'error' : 'ok', 'content-type': 'application/json' } }));
    };
  }, [command, answer, error]);
  const asked = () => app.page.evaluate(() => window.liveAnswer.asked);
  try { return await run(asked); } finally { await app.page.evaluate(() => window.liveAnswer?.end()); }
}
/** The first request that `answering` got. */
const first = (asked) => until('the program asks', async () => (await asked())[0]);
/** The window as narrow as half a small screen. */
export async function narrow(app, run) {
  const view = await app.page.context().newCDPSession(app.page);
  await view.send('Emulation.setDeviceMetricsOverride', { width: 560, height: 800, deviceScaleFactor: 0, mobile: false });
  try { await run(); } finally {
    await view.send('Emulation.clearDeviceMetricsOverride');
    await view.detach();
  }
}
/** Errors stay on the screen until someone closes them. */
async function closeNotices(app) {
  const close = app.button(/^Chiudi la notifica/).first();
  for (let i = 0; i < 10 && await close.isVisible(); i++) await close.click({ timeout: 2000 }).catch(() => {});
}
async function windows(...args) {
  const { stdout } = await promisify(execFile)('pwsh', ['-NoProfile', '-File', path.join(import.meta.dirname, '../support/win-windows.ps1'), ...args.map(String)], { windowsHide: true });
  return stdout.trim();
}
const windowsOf = async (app) => [JSON.parse(await windows('windows', app.session.child.pid) || '[]')].flat();

const steps = [
  ['Arrivano tutti i messaggi, anche con accenti e strutture strane', async (app) => {
    for (const subject of ['Caffè perché no', 'Contratto firmato', 'Struttura strana', 'Novità di dicembre', 'A tutti quanti']) await app.row(subject).first().waitFor();
    await app.open('Caffè perché no');
    await app.reader.getByText('Però è già città: àèìòù €').waitFor();
    await app.open('Struttura strana');
    await app.reader.getByText('Testo di «Struttura strana».').waitFor();
  }],
  ['Un messaggio aperto risulta letto su Gmail', async (app) => {
    await fresh(app, ['Da leggere']);
    assert.ok(!seen(app.box.one('Da leggere')));
    await app.open('Da leggere');
    await app.reader.getByText('Testo di «Da leggere».').waitFor();
    await on(app, 'Da leggere', 'is read', seen);
  }],
  ['Un messaggio nuovo compare da solo, senza premere nulla', async (app) => { await fresh(app, ['Appena arrivato']); }],
  ['«Sincronizza posta» porta i messaggi nuovi, ogni volta che si preme', async (app) => {
    await silently(app, async () => {
      for (const subject of ['Con il pulsante', 'Con il pulsante ancora']) {
        arrives(app, subject);
        await app.button('Sincronizza posta').click();
        await app.row(subject).first().waitFor();
      }
    });
  }],
  ['«Mostra altri messaggi» arriva alla posta più vecchia, anche se intanto arriva posta', async (app) => {
    const more = app.button('Mostra altri messaggi');
    const rows = () => app.page.locator('.mail-row').count();
    // The old mail has a share of each minute's requests, and goes on a minute later when the steps before used it up.
    await until('the old mail is here', async () => (await app.invoke('workspace_snapshot')).accounts.find((a) => a.email === ME).history.complete, { timeout: 150_000 });
    // A list that was whole when the old mail came has grown with it, to the last message: opened again, it has one page.
    await app.folder('Archivio');
    await app.folder('Posta in arrivo');
    arrives(app, 'Mentre si carica');
    await more.waitFor();
    for (let i = 0; i < 5 && await more.isVisible(); i++) {
      const before = await rows();
      await more.click();
      await until('more rows', async () => await rows() > before + 1 || !(await more.isVisible()));
    }
    await app.row(/Vecchio messaggio 70/).waitFor();
    await app.row('Mentre si carica').waitFor();
  }],

  // One message, one command.
  ['«Archivia messaggio»', does('Da archiviare', 'Archivia messaggio', archived, 'Archivio')],
  ['Dagli Inviati non si archivia, neanche con E', async (app) => {
    await app.folder('Inviati');
    await app.open('Re: Riunione di progetto');
    const inBar = app.button('Archivia messaggio', app.reader);
    if (!(await inBar.isVisible())) await app.button('Altre azioni sul messaggio', app.reader).click();
    assert.ok(await inBar.or(app.page.getByRole('menuitem', { name: 'Archivia messaggio' })).first().isDisabled());
    await app.page.keyboard.press('Escape');
    await app.open('Re: Riunione di progetto');
    await app.page.keyboard.press('e');
    // A key that did something would have queued it before the answer to this.
    assert.ok(!(await actions(app)).some((a) => a.subject === 'Re: Riunione di progetto'));
    await app.row('Re: Riunione di progetto').first().waitFor();
  }],
  ['«Completa» toglie da Posta in arrivo; se il messaggio ci torna su Gmail, ricompare', async (app) => {
    await does('Da completare', 'Completa', archived)(app);
    // Until Qamille has seen the end of its own action, a message back in the inbox is one still to archive.
    await until('nothing is still to confirm', async () => !(await actions(app)).some((a) => a.subject === 'Da completare'));
    const message = app.box.one('Da completare');
    message.labels.add(inbox);
    app.box.changed();
    await app.row('Da completare').waitFor({ timeout: 60000 });
  }],
  ['«Sposta il messaggio nel cestino», e ritorno con «Sposta in Posta in arrivo»', async (app) => {
    await does('Da cestinare', 'Sposta il messaggio nel cestino', trashed, 'Cestino')(app);
    await app.open('Da cestinare');
    await app.command('Sposta in Posta in arrivo');
    await on(app, 'Da cestinare', 'is back in the inbox', (m) => m.place === 'all' && m.labels.has(inbox));
    await app.folder('Posta in arrivo');
    await app.row('Da cestinare').waitFor();
  }],
  ['«Fissa messaggio» mette la stella su Gmail e la toglie', async (app) => {
    await does('Da fissare', 'Fissa messaggio', starred, null)(app);
    await app.command('Rimuovi fissaggio dal messaggio');
    await on(app, 'Da fissare', 'has no star', (m) => !starred(m));
  }],
  ['«Segna il messaggio come non letto»', async (app) => {
    await app.open('Da fissare');
    await on(app, 'Da fissare', 'is read', seen);
    await app.command('Segna il messaggio come non letto');
    await on(app, 'Da fissare', 'is unread', (m) => !seen(m));
  }],
  ['«Posticipa a domani» e «Annulla posticipo»', async (app) => {
    const id = await idOf(app, 'Da posticipare');
    await app.open('Da posticipare');
    await app.command('Posticipa a domani');
    await gone(app, 'Da posticipare');
    const day = await app.invoke('schedule_presets', { kind: 'snooze' }).then((all) => all.find((p) => p.label === 'Tomorrow').at);
    await kept(app, id, 'kept until tomorrow', (m) => near(m.snoozed_until, day));
    await app.folder('Posticipati');
    await app.open('Da posticipare');
    await app.command('Annulla posticipo');
    await kept(app, id, 'no longer snoozed', (m) => m.snoozed_until == null);
    await app.folder('Posta in arrivo');
    await app.row('Da posticipare').waitFor();
  }],
  ['«Posticipa a…» offre ogni data e la tiene', async (app) => {
    const [id] = await fresh(app, ['Tante date']);
    const moments = new Set();
    const presets = (await app.invoke('schedule_presets', { kind: 'snooze' })).filter((p) => !p.someday && !moments.has(p.at) && moments.add(p.at));
    for (const [index, preset] of presets.entries()) {
      await app.open('Tante date');
      const entries = await submenu(app, 'Posticipa a…');
      assert.equal(await entries.count(), presets.length);
      await entries.nth(index).click();
      await until(`snoozed: ${preset.label}`, async () => near((await app.invoke('read_mail', { id })).snoozed_until, preset.at));
      await app.folder('Posticipati');
    }
    await kept(app, id, 'the last date stays', (m) => near(m.snoozed_until, presets.at(-1).at));
  }],
  ['«Metti da parte» e «Da fare entro…» portano in «Da fare», in due gruppi che si chiudono', async (app) => {
    const [dated] = await fresh(app, ['Con scadenza']);
    const aside = await idOf(app, 'Da mettere da parte');
    await app.open('Da mettere da parte');
    await app.command('Metti da parte');
    await app.open('Con scadenza');
    const moments = new Set();
    const presets = (await app.invoke('schedule_presets', { kind: 'reminder' })).filter((p) => !p.someday && p.label !== 'Later Today' && !moments.has(p.at) && moments.add(p.at));
    for (const [index, preset] of presets.entries()) {
      const entries = await submenu(app, 'Da fare entro…');
      await entries.nth(index).click();
      await until(`due: ${preset.label}`, async () => near((await app.invoke('read_mail', { id: dated })).due, preset.at));
    }
    await kept(app, aside, 'set aside', (m) => m.set_aside);
    await app.folder('Da fare');
    for (const [group, subject] of [['Con una data', 'Con scadenza'], ['Un giorno', 'Da mettere da parte']]) {
      const head = app.button(new RegExp(`^${group}`), list(app));
      await app.row(subject).waitFor();
      await head.click();
      await gone(app, subject);
      await head.click();
      await app.row(subject).waitFor();
    }
    await app.open('Con scadenza');
    await (await submenu(app, 'Da fare entro…')).filter({ hasText: 'Togli la scadenza' }).click();
    await gone(app, 'Con scadenza');
    await app.open('Da mettere da parte');
    await app.command('Metti da parte');
    await gone(app, 'Da mettere da parte');
    await kept(app, dated, 'no date left', (m) => m.due == null);
    await kept(app, aside, 'no longer aside', (m) => !m.set_aside);
  }],
  ['«Aspetto una risposta» e «Aspetto una risposta…» portano in «In attesa», «Non aspetto più» riporta', async (app) => {
    const id = await idOf(app, 'Da aspettare');
    await app.open('Da aspettare');
    await app.command('Aspetto una risposta');
    await gone(app, 'Da aspettare');
    await app.folder('In attesa');
    await app.open('Da aspettare');
    const at = async (days) => {
      const reminder = (await app.invoke('read_mail', { id })).reminder_at;
      return reminder && new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Rome', dateStyle: 'short', timeStyle: 'short' }).format(reminder * 1000) === `${date(days)} 09:00`;
    };
    await until('three days', () => at(3));
    for (const [name, days] of [[/^Domani/, 1], [/^Tra 2 giorni/, 2], [/^Tra una settimana/, 7], [/^Tra due settimane/, 14], [/^Tra 3 giorni/, 3]]) {
      await (await submenu(app, 'Aspetto una risposta…')).filter({ hasText: name }).click();
      await until(`a wait of ${days} days`, () => at(days));
    }
    await app.command('Non aspetto più una risposta');
    await gone(app, 'Da aspettare');
    await kept(app, id, 'no wait left', (m) => m.reminder_at == null);
    await app.folder('Posta in arrivo');
    await app.row('Da aspettare').waitFor();
  }],
  ['Quando il messaggio lascia l’elenco si apre il seguente', async (app) => {
    const ids = await fresh(app, ['Attesa uno', 'Attesa due', 'Posticipo uno', 'Posticipo due', 'Cestino uno', 'Cestino due']);
    for (const [index, action] of [[2, 'snooze'], [3, 'snooze'], [4, 'moveToTrash'], [5, 'moveToTrash']]) await app.invoke('queue_mail_action', { ids: [ids[index]], action, value: action === 'snooze' ? 'Tomorrow' : null });
    for (const [name, folder, command] of [['Attesa', 'Posta in arrivo', 'Aspetto una risposta'], ['Posticipo', 'Posticipati', 'Annulla posticipo'], ['Cestino', 'Cestino', 'Sposta in Posta in arrivo']]) {
      if (name === 'Cestino') await on(app, 'Cestino uno', 'is in the bin', trashed);
      await app.folder(folder);
      await app.open(`${name} uno`);
      await app.command(command);
      await heading(app, `${name} due`);
      await gone(app, `${name} uno`);
    }
    await on(app, 'Cestino uno', 'is back in the inbox', (m) => m.place === 'all' && m.labels.has(inbox));
    await kept(app, ids[0], 'waits', (m) => m.reminder_at != null);
    await kept(app, ids[2], 'not snoozed', (m) => m.snoozed_until == null);
  }],
  ['«Annulla» riporta il messaggio e Gmail non cambia', async (app) => {
    await app.open('Da annullare');
    await app.command('Archivia messaggio');
    await gone(app, 'Da annullare');
    await undoButton(app.page, 'Da annullare').click();
    await app.row('Da annullare').waitFor();
    await app.page.waitForTimeout(6000);
    assert.ok(app.box.one('Da annullare').labels.has(inbox));
    await app.row('Da annullare').waitFor();
  }],

  // The keyboard.
  ['I tasti N, R, E e Ctrl+Z', async (app) => {
    await fresh(app, ['Dai tasti']);
    const subject = app.field('Oggetto', app.composer);
    await app.open('Dai tasti');
    await app.page.keyboard.press('n');
    await subject.waitFor();
    assert.equal(await subject.inputValue(), '');
    await discard(app);
    await app.open('Dai tasti');
    await app.page.keyboard.press('r');
    await until('an answer to the message', async () => await subject.inputValue() === 'Re: Dai tasti');
    await discard(app);
    await until('no draft left', async () => !(await app.invoke('workspace_snapshot')).drafts.some((d) => d.subject === 'Re: Dai tasti'));
    await app.open('Dai tasti');
    await app.page.keyboard.press('e');
    await gone(app, 'Dai tasti');
    await app.page.keyboard.press('Control+z');
    await app.row('Dai tasti').waitFor();
    assert.ok(!(await actions(app)).some((a) => a.subject === 'Dai tasti' && a.status === 'pending'));
    assert.ok(app.box.one('Dai tasti').labels.has(inbox));
    await app.open('Dai tasti');
    await app.page.keyboard.press('e');
    await on(app, 'Dai tasti', 'is archived', archived);
  }],
  ['Le frecce, «Messaggio successivo» e «Messaggio precedente» scorrono i messaggi', async (app) => {
    await fresh(app, ['Prima di tutti', 'Seconda di tutti']);
    await app.open('Prima di tutti');
    await app.page.keyboard.press('ArrowDown');
    await heading(app, 'Seconda di tutti');
    await on(app, 'Seconda di tutti', 'is read', seen);
    await app.page.keyboard.press('ArrowUp');
    await heading(app, 'Prima di tutti');
    await app.command('Messaggio successivo');
    await heading(app, 'Seconda di tutti');
    await app.command('Messaggio precedente');
    await heading(app, 'Prima di tutti');
  }],
  ['Ctrl con più, meno e zero cambia lo zoom', async (app) => {
    const user = async () => (await app.invoke('window_zoom', { step: null })).user;
    const ratio = () => app.page.evaluate(() => window.devicePixelRatio);
    const [normal, drawn] = [await user(), await ratio()];
    await app.page.keyboard.press('Control+=');
    await until('larger', async () => await user() > normal && await ratio() > drawn);
    await app.page.keyboard.press('Control+0');
    await until('as it was', async () => await user() === 1);
    await app.page.keyboard.press('Control+-');
    await until('smaller', async () => await user() < 1 && await ratio() < drawn);
    await app.page.keyboard.press('Control+0');
    await until('as before', async () => await user() === 1 && await ratio() === drawn);
    // With the caret in the text of a message too, which stays as it is.
    await app.write({ to: FRIEND, subject: 'Zoom mentre si scrive', body: 'prima' });
    const body = app.field('Corpo del messaggio', app.composer);
    await body.click();
    await app.page.keyboard.press('Control+=');
    await until('larger while writing', async () => await user() > normal);
    assert.equal(await body.locator('sub').count(), 0);
    await app.page.keyboard.press('Control+0');
    await until('back again', async () => await user() === 1);
    await discard(app);
  }],

  // Rows and groups of rows.
  ['Sulla riga: «Completa messaggio», la puntina, e i vicini del messaggio aperto si preparano', async (app) => {
    // Only a pin of Qamille's goes with the message done: a star given on Gmail stays.
    await fresh(app, ['Riga da completare', 'Riga da fissare']);
    for (const subject of ['Riga da completare', 'Riga da fissare']) {
      await app.row(subject).hover();
      await app.button('Fissa messaggio', app.row(subject)).click();
      await on(app, subject, 'has the star', starred);
    }
    const pin = app.row('Riga da fissare');
    await pin.hover();
    await app.button('Rimuovi fissaggio dal messaggio', pin).click();
    const done = app.row('Riga da completare');
    await done.hover();
    await app.button('Completa messaggio · Riga da completare', done).click();
    await gone(app, 'Riga da completare');
    await on(app, 'Riga da completare', 'is done, read and without a star', (m) => archived(m) && seen(m) && !starred(m));
    await on(app, 'Riga da fissare', 'has no star', (m) => !starred(m));
    const id = await idOf(app, 'A tutti quanti');
    await answering(app, 'prefetch_mail', null, async (asked) => {
      await app.row('A tutti quanti').locator('[data-mail-open]').click();
      await heading(app, 'A tutti quanti');
      await until('the rows beside the open message are asked, and only those', async () => {
        const order = await rowsOf(app).evaluateAll((rows) => rows.map((row) => Number(row.dataset.rowId)));
        const rows = (await asked()).at(-1)?.request.rows ?? [];
        return rows.length > 0 && rows.every((row) => Math.abs(order.indexOf(row.id) - order.indexOf(id)) === 1);
      });
    });
  }],
  ['Il menu del tasto destro: ogni voce', async (app) => {
    await fresh(app, ['Menu stella', 'Menu lettura', 'Menu archivio', 'Menu cestino', 'Menu fatto', 'Menu domani']);
    const snoozed = await idOf(app, 'Menu domani');
    // The menu of Windows is answered here: the next step chooses from the real one.
    const choose = (subject, value) => answering(app, 'show_row_menu', value, async (asked) => {
      await app.row(subject).locator('[data-mail-open]').click({ button: 'right' });
      const { items } = await first(asked);
      assert.ok(items.find((item) => item.value === value)?.enabled, `${value} is not offered`);
    });
    for (const [value, subject, to] of [['reply', /^Re: Menu stella$/, FRIEND], ['reply-all', /^Re: Menu stella$/, FRIEND], ['forward', /^(Fwd|I|Fw): Menu stella$/]]) {
      await choose('Menu stella', value);
      await until(`${value} opens the message`, async () => subject.test(await app.field('Oggetto', app.composer).inputValue()));
      if (to) await app.composer.getByText(/Bruno Verdi|bruno\.verdi/).first().waitFor();
      await discard(app);
      await app.field('Oggetto', app.composer).waitFor({ state: 'hidden' });
    }
    for (const [subject, value] of [['Menu stella', 'pin'], ['Menu lettura', 'markAsSeen'], ['Menu archivio', 'archive'], ['Menu cestino', 'moveToTrash'], ['Menu fatto', 'markAsDone'], ['Menu domani', 'snooze']]) await choose(subject, value);
    await on(app, 'Menu stella', 'has the star', starred);
    await on(app, 'Menu lettura', 'is read', seen);
    await on(app, 'Menu archivio', 'is archived', archived);
    await on(app, 'Menu cestino', 'is in the bin', trashed);
    await on(app, 'Menu fatto', 'is done', (m) => archived(m) && seen(m));
    await kept(app, snoozed, 'snoozed', (m) => m.snoozed_until != null);
    await choose('Menu stella', 'unpin');
    await choose('Menu lettura', 'markAsUnseen');
    await app.folder('Cestino');
    await choose('Menu cestino', 'moveToInbox');
    await on(app, 'Menu stella', 'has no star', (m) => !starred(m));
    await on(app, 'Menu lettura', 'is unread', (m) => !seen(m));
    await on(app, 'Menu cestino', 'is back', (m) => m.place === 'all' && m.labels.has(inbox));
  }],
  ['Il menu del tasto destro di Windows si apre e «Fissa» fissa', async (app) => {
    await fresh(app, ['Menu di Windows']);
    await app.row('Menu di Windows').locator('[data-mail-open]').click({ button: 'right' });
    const menu = () => windowsOf(app).then((all) => all.find((w) => w.cls === '#32768'));
    const { hwnd } = await until('the menu of Windows', menu);
    try {
      // WM_KEYDOWN: Up goes to the last entry, «Mostra originale», then to «Crea regola…» and to «Fissa», and Enter chooses it.
      for (let up = 0; up < 3; up++) await windows('post', hwnd, 0x100, 0x26);
      await windows('post', hwnd, 0x100, 0x0d);
      await on(app, 'Menu di Windows', 'has the star', starred);
    } finally {
      if (await menu()) await windows('post', hwnd, 0x100, 0x1b);
    }
  }],
  ['Due messaggi scelti si archiviano insieme, e Ctrl+Z li riporta insieme', async (app) => {
    const both = ['Insieme uno', 'Insieme due'];
    const archive = async () => {
      for (const subject of both) await app.row(subject).locator('[data-scope="checkbox"][data-part="root"]').click();
      await app.page.getByRole('toolbar', { name: 'Azioni sui messaggi selezionati' }).getByRole('button', { name: 'Archivia', exact: true }).click();
      for (const subject of both) await gone(app, subject);
    };
    for (let press = 0; press < 2; press += 1) await app.page.getByRole('checkbox', { name: 'Seleziona i messaggi caricati' }).press('Space');
    await archive();
    // One command, one time to undo: a longer choice comes back whole too.
    const ends = (await actions(app)).filter((a) => both.includes(a.subject)).map((a) => a.expires_at_ms);
    assert.ok(ends.length === 2 && ends[0] === ends[1], `both end together: ${ends}`);
    // The focus is still on «Archivia», in the bar.
    await app.page.keyboard.press('Control+z');
    for (const subject of both) await app.row(subject).waitFor();
    await archive();
    await until('both archived on Gmail', () => both.every((s) => archived(app.box.one(s))));
  }],
  ['Con i messaggi scelti: letti, non letti, completati, nel cestino e «Annulla selezione»', async (app) => {
    const pairs = [['Scelto uno', 'Scelto due'], ['Finito uno', 'Finito due'], ['Buttato uno', 'Buttato due']];
    await fresh(app, pairs.flat());
    const both = (pair, what, check) => until(`Gmail: ${what}`, () => pair.every((subject) => check(app.box.one(subject))));
    const bar = await pick(app, pairs[0]);
    await app.button('Segna come letto', bar).click();
    await both(pairs[0], 'both read', seen);
    await app.button('Segna come non letto', bar).click();
    await both(pairs[0], 'both unread', (m) => !seen(m));
    await app.button('Annulla selezione', bar).click();
    await bar.waitFor({ state: 'hidden' });
    for (const [pair, command] of [[pairs[1], 'Completa'], [pairs[2], 'Sposta nel cestino']]) {
      await pick(app, pair);
      await app.button(command, bar).click();
      await gone(app, pair[0]);
      await gone(app, pair[1]);
      if (await bar.isVisible()) await app.button('Annulla selezione', bar).click();
    }
    await both(pairs[1], 'both done', (m) => archived(m) && seen(m));
    await both(pairs[2], 'both in the bin', trashed);
    assert.ok(pairs[0].every((subject) => app.box.one(subject).labels.has(inbox)));
  }],
  ['«Seleziona i messaggi caricati», «Stampa selezionati» e «Scarica .mbox»', async (app) => {
    const ids = await fresh(app, ['In stampa uno', 'In stampa due']);
    const bar = app.page.getByRole('toolbar', { name: 'Azioni sui messaggi selezionati' });
    const all = app.page.getByRole('checkbox', { name: 'Seleziona i messaggi caricati' });
    await all.press('Space');
    await bar.getByText(`${await rowsOf(app).count()} selezionati`).waitFor();
    await all.press('Space');
    await bar.getByText('0 selezionati', { exact: true }).waitFor();
    await pick(app, ['In stampa uno', 'In stampa due']);
    await app.button('Stampa selezionati', bar).click();
    const preview = app.page.getByRole('dialog', { name: 'Anteprima di stampa dell’email' });
    for (const text of ['1 / 2', '2 / 2', 'Testo di «In stampa uno».', 'Testo di «In stampa due».']) await preview.getByText(text, { exact: true }).waitFor();
    await app.button('Chiudi l’anteprima di stampa', preview).click();
    await answering(app, 'export_mail', { count: 2, path: 'C:\\prova.mbox', token: 41, can_open: true }, async (asked) => {
      await app.button('Scarica .mbox', bar).click();
      const { format, ids: chosen } = await first(asked);
      assert.equal(format, 'mbox');
      assert.deepEqual([...chosen].sort(), [...ids].sort());
    });
    await answering(app, 'saved_file_open', null, async (asked) => {
      await app.button('Apri').click();
      assert.equal((await first(asked)).token, 41);
    });
  }],
  ['Se i messaggi scelti non si accodano nessuno cambia, e «Riprova» li archivia tutti', async (app) => {
    const subjects = ['Resto uno', 'Resto due', 'Resto tre'];
    const ids = await fresh(app, subjects);
    const bar = await pick(app, subjects);
    const refused = app.page.locator('[data-toast-id]').filter({ hasText: 'Nessuno dei 3 messaggi è stato modificato.' });
    await answering(app, 'queue_mail_action', { code: 'storage', message: 'Prova di errore' }, async (asked) => {
      await app.button('Archivia', bar).click();
      await refused.waitFor();
      assert.deepEqual((await asked()).map((command) => command.ids.sort()), [ids.sort()], 'one command for the three');
    }, { error: true });
    await app.button('Riprova', refused).click();
    await until('Gmail: all archived', () => subjects.every((subject) => archived(app.box.one(subject))));
  }],
  ['Un elenco che non si carica lo dice, e «Riprova» lo carica', async (app) => {
    const again = app.button('Riprova', list(app));
    await answering(app, 'list_mail', { code: 'storage', message: 'Prova di elenco' }, async () => {
      await app.folder('Archivio');
      await list(app).getByText('Prova di elenco').waitFor();
    }, { error: true });
    await again.click();
    await app.row('Da archiviare').waitFor();
    await again.waitFor({ state: 'hidden' });
  }],
  ['Urgenti, Notifiche, Newsletter e Tutte', async (app) => {
    await fresh(app, ['Scadenza urgente']);
    await fresh(app, ['Avviso automatico'], { headers: { 'Auto-Submitted': 'auto-generated' } });
    await fresh(app, ['Lettera del mese'], { headers: { 'List-Unsubscribe': '<mailto:basta@example.invalid>' } });
    const kinds = { Urgenti: 'Scadenza urgente', Notifiche: 'Avviso automatico', Newsletter: 'Lettera del mese' };
    const filter = app.page.getByRole('group', { name: 'Tipo di posta' });
    for (const [kind, subject] of Object.entries(kinds)) {
      await app.button(kind, filter).click();
      await app.row(subject).waitFor();
      for (const other of [...Object.values(kinds).filter((s) => s !== subject), 'Da rispondere']) await gone(app, other);
    }
    await app.button('Tutte', filter).click();
    for (const subject of Object.values(kinds)) await app.row(subject).waitFor();
    // A second press on the chosen kind keeps it: only «Tutte» brings the whole list back.
    await app.button('Notifiche', filter).click();
    await gone(app, 'Lettera del mese');
    await app.button('Notifiche', filter).click();
    assert.equal(await app.button('Notifiche', filter).getAttribute('aria-pressed'), 'true');
    await gone(app, 'Lettera del mese');
    await app.button('Tutte', filter).click();
    await app.row('Lettera del mese').waitFor();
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

  // Conversations.
  ['Una conversazione lunga: si apre anche con le frecce, le risposte si leggono e si piegano', async (app) => {
    const start = Date.now() - 40 * 60_000;
    const id = (n) => `filo-${n}@example.invalid`;
    await silently(app, () => {
      arrives(app, 'Filo lungo', { id: id(0), date: new Date(start), flags: ['\\Seen'] });
      // The first answer has an answer of its own; the others answer the first message.
      for (let n = 1; n <= 32; n++) arrives(app, 'Re: Filo lungo', { id: id(n), inReplyTo: id(n === 2 ? 1 : 0), body: `Risposta numero ${n}.`, date: new Date(start + n * 60_000), flags: n === 5 ? [] : ['\\Seen'] });
    });
    app.box.changed();
    await toggle('Conversazioni', list(app)).click();
    try {
      const row = app.row('Filo lungo').first();
      await row.waitFor({ timeout: 60000 });
      const open = app.button('Conversazione', row);
      const expanded = (is) => until(`the conversation is ${is ? 'open' : 'closed'}`, async () => await open.getAttribute('aria-expanded') === String(is));
      const more = list(app).locator('[data-reply-more]');
      const replies = list(app).locator('[data-reply-id]');
      const shown = (count) => until(`${count} answers`, async () => await replies.count() === count);
      await until('the whole conversation is here', async () => {
        const { items } = await app.invoke('list_mail', { query: { folder: 'Inbox', threads: true, offset: 0, limit: 60, search: '' } });
        return items.find((item) => /Filo lungo/.test(item.subject))?.message_ids.length === 33;
      }, { timeout: 60000 });
      await row.locator('[data-mail-open]').focus();
      await app.page.keyboard.press('ArrowRight');
      await expanded(true);
      await shown(30);
      await app.page.keyboard.press('ArrowLeft');
      await expanded(false);
      await open.click();
      await expanded(true);
      await more.click();
      await shown(32);
      await more.waitFor({ state: 'hidden' });
      const fold = app.button('Risposte a questo messaggio', list(app)).first();
      await fold.click();
      await until('answers folded', async () => await replies.count() < 32);
      await fold.click();
      await shown(32);
      // The row of an answer still on the server says who wrote it, not its words: the only one to read is number 5.
      const unread = list(app).locator('[data-reply-id][data-unread-reply]');
      assert.equal(await unread.count(), 1);
      await unread.locator('[data-reply-open]').click();
      await app.reader.getByText('Risposta numero 5.').first().waitFor();
      await until('Gmail: the answer is read', () => app.box.find('Re: Filo lungo').every(seen));
    } finally { await toggle('Email', list(app)).click(); }
  }],
  ['«Fissa conversazione» e «Completa conversazione» valgono per tutti i suoi messaggi', async (app) => {
    const id = (n) => `breve-${n}@example.invalid`;
    arrives(app, 'Filo breve', { id: id(0), date: new Date(Date.now() - 2000) });
    arrives(app, 'Re: Filo breve', { id: id(1), inReplyTo: id(0) });
    const all = () => [app.box.one('Filo breve'), app.box.one('Re: Filo breve')];
    await toggle('Conversazioni', list(app)).click();
    try {
      const row = app.row('Filo breve').first();
      await app.button('Conversazione', row).waitFor({ timeout: 60000 });
      await row.hover();
      await app.button('Fissa conversazione', row).click();
      await until('Gmail: a star on the conversation', () => all().some(starred));
      await row.hover();
      await app.button('Rimuovi fissaggio dalla conversazione', row).click();
      await until('Gmail: no star', () => !all().some(starred));
      await row.hover();
      await app.button(/^Completa conversazione · /, row).click();
      await gone(app, 'Filo breve');
      await until('Gmail: the whole conversation is done', () => all().every((m) => archived(m) && seen(m)));
    } finally { await toggle('Email', list(app)).click(); }
  }],

  // The message being read.
  ['Gli allegati si aprono: PDF, testo e immagine, con zoom e rotazione', async (app) => {
    await app.row('Contratto firmato').getByRole('img', { name: '3 allegati', exact: true }).waitFor();
    assert.equal(await app.row('Novità di dicembre').getByRole('img', { name: /allegat/ }).count(), 0);
    await app.open('Contratto firmato');
    for (const [name, words] of [['nota.txt', '1.250,00 €'], ['Fattura n° 12 però.pdf', null], ['foto.png', null]]) {
      await app.reader.getByRole('button', { name: new RegExp(name.replace('.', '\\.')) }).click();
      const panel = app.page.getByRole('dialog', { name });
      await panel.waitFor();
      if (words) await panel.getByText(words).waitFor();
      else {
        const page = panel.locator('[data-page]').first();
        await page.locator('img').waitFor();
        const width = () => page.locator('xpath=..').evaluate((pages) => parseFloat(pages.style.width));
        const turned = (degrees) => until(`turned by ${degrees}`, () => page.locator('img').evaluate((img, degrees) => img.style.transform.includes(`rotate(${degrees}deg)`), degrees));
        const before = await width();
        await app.button('Aumenta lo zoom', panel).click();
        await until('larger', async () => await width() > before);
        await app.button('Riduci lo zoom', panel).click();
        await until('as before', async () => await width() === before);
        await app.button('Ruota a destra', panel).click();
        await turned(90);
        await app.button('Ruota a sinistra', panel).click();
        await turned(0);
      }
      if (name.endsWith('.pdf')) {
        // The pages reach the foot of the panel.
        const empty = await panel.evaluate((node) => (node.getBoundingClientRect().bottom - node.querySelector('[data-slot="attachment-viewer"]').getBoundingClientRect().bottom) / window.innerHeight);
        assert.ok(empty <= 0.1, `${Math.round(empty * 100)} % of the window is empty under the pages`);
        // The words of a PDF come from the Qamille server, which this workspace does not have: it says so, and the pages stay.
        await toggle('Testo', panel).click();
        await panel.getByText(/Non collegato al server Qamille/).first().waitFor();
        await closeNotices(app);
        await toggle('Pagine', panel).click();
        await panel.locator('[data-page] img').first().waitFor();
      }
      await answering(app, 'attachment_save', { path: `C:\\${name}`, token: 42, can_open: true }, async (asked) => {
        await app.button('Scarica l’allegato', panel).click();
        assert.ok((await first(asked)).attachmentId !== undefined);
        await app.page.getByText(`Allegato salvato: C:\\${name}`).first().waitFor();
      });
      await answering(app, 'saved_file_reveal', null, async (asked) => {
        await app.button('Mostra nella cartella').click();
        assert.equal((await first(asked)).token, 42);
      });
      await app.button('Chiudi l’allegato', panel).click();
      await panel.waitFor({ state: 'hidden' });
    }
  }],
  ['Un’anteprima che non riesce: «Riprova l’anteprima» e «Mostra il testo estratto»', async (app) => {
    await app.open('Contratto firmato');
    for (const [name, button, shown] of [['foto.png', 'Riprova l’anteprima', (panel) => panel.locator('[data-page] img').first()], ['nota.txt', 'Mostra il testo estratto', (panel) => panel.getByText('1.250,00 €')]]) {
      const panel = app.page.getByRole('dialog', { name });
      await answering(app, 'attachment_preview_source', { code: 'mail', message: 'Prova di anteprima' }, async () => {
        await app.reader.getByRole('button', { name: new RegExp(name) }).click();
        await panel.getByText('Prova di anteprima').waitFor();
      }, { error: true });
      await app.button(button, panel).click();
      await shown(panel).waitFor();
      await app.button('Chiudi l’allegato', panel).click();
    }
  }],
  ['Un messaggio allegato si apre, con dentro i suoi allegati; uno rotto si apre come file', async (app) => {
    const deep = compose({ from: BRUNO, to: ALBA, subject: 'Messaggio profondo', body: 'In fondo a tutto.' });
    const inner = compose({ from: BRUNO, to: ALBA, subject: 'Messaggio interno', body: 'Dentro il primo.', files: [{ name: 'profondo.eml', bytes: deep }, { name: 'dentro.txt', type: 'text/plain', bytes: Buffer.from('Testo di dentro') }] });
    await fresh(app, ['Con messaggi dentro'], { files: [{ name: 'interno.eml', bytes: inner }, { name: 'rotto.eml', bytes: Buffer.from('solo parole sciolte') }, { name: 'rovinata.png', type: 'image/png', bytes: Buffer.from('non una foto') }] });
    const panel = (name) => app.page.getByRole('dialog', { name, exact: true });
    const show = (name) => app.reader.getByRole('button', { name: new RegExp(name) }).click();
    const close = async (name) => { await app.button('Chiudi l’allegato', panel(name)).click(); await panel(name).waitFor({ state: 'hidden' }); };
    await app.open('Con messaggi dentro');
    await answering(app, 'read_attached_message', { code: 'mail', message: 'Prova di apertura' }, async () => {
      await show('interno.eml');
      await panel('interno.eml').getByText('Prova di apertura').waitFor();
    }, { error: true });
    await app.button('Riprova', panel('interno.eml')).click();
    await panel('interno.eml').getByText('Dentro il primo.').waitFor();
    for (const [name, words] of [['profondo.eml', 'In fondo a tutto.'], ['dentro.txt', 'Testo di dentro']]) {
      await app.button(new RegExp(name), panel('interno.eml')).click();
      await panel(name).getByText(words).waitFor();
      await app.button('Torna a interno.eml', panel(name)).click();
      await panel('interno.eml').getByRole('heading', { name: 'Messaggio interno' }).waitFor();
    }
    await close('interno.eml');
    await show('rotto.eml');
    await app.button('Apri come file', panel('rotto.eml')).click();
    await panel('rotto.eml').getByText('solo parole sciolte').waitFor();
    await close('rotto.eml');
    await show('rovinata.png');
    await panel('rovinata.png').getByText('Il file dell’immagine è danneggiato o non è leggibile.').waitFor();
    await close('rovinata.png');
  }],
  ['«Mostra originale»: intestazioni, sorgente, ricerca, il messaggio allegato e il suo file, con il fuoco che torna', async (app) => {
    const inner = compose({ from: BRUNO, to: ALBA, subject: 'Offerta interna', body: 'Prezzo riservato.' });
    const [id] = await fresh(app, ['Con originale'], { files: [{ name: 'offerta.eml', bytes: inner }] });
    const panel = app.page.getByRole('dialog', { name: 'Originale del messaggio' });
    // From the row, without opening the message: it stays unread on Gmail.
    await answering(app, 'show_row_menu', 'original', async () => {
      await app.row('Con originale').locator('[data-mail-open]').click({ button: 'right' });
      await panel.waitFor();
    });
    await panel.getByText('Subject: Con originale').waitFor();
    await app.button('Chiudi', panel).last().click();
    await panel.waitFor({ state: 'hidden' });
    await until('the row has the focus back', () => app.page.evaluate((row) => !!document.activeElement?.closest(`[data-row-id="${row}"]`), id));
    assert.ok(!seen(app.box.one('Con originale')));

    await app.open('Con originale');
    await app.command('Mostra originale');
    await panel.getByText('Message-ID:').waitFor();
    assert.equal(await panel.getByText('Content-Transfer-Encoding').count(), 0, 'the headers alone');
    await toggle('Sorgente', panel).click();
    await panel.getByText('Content-Transfer-Encoding').waitFor();
    await panel.getByRole('searchbox', { name: 'Cerca nell’originale' }).fill('content-transfer');
    await app.button('Trova successivo', panel).click();
    await panel.locator('mark').filter({ hasText: 'Content-Transfer' }).waitFor();
    await panel.getByRole('combobox', { name: 'Quale messaggio' }).click();
    await app.page.getByRole('option', { name: /offerta\.eml/ }).click();
    await panel.getByText('Subject: Offerta interna').waitFor();
    await answering(app, 'save_original', null, async (asked) => {
      await app.button('Scarica originale .eml', panel).click();
      assert.equal((await first(asked)).source, 1);
    });
    await app.page.keyboard.press('Escape');
    await panel.waitFor({ state: 'hidden' });
    await until('«Altre azioni» has the focus back', () => app.button('Altre azioni sul messaggio', app.reader).evaluate((button) => button === document.activeElement));
    await answering(app, 'open_original', { code: 'original_missing', message: 'This message has no original, neither here nor on its server' }, async () => {
      await app.command('Mostra originale');
      await panel.getByText('Originale non disponibile').waitFor();
    }, { error: true });
    await answering(app, 'export_mail', null, async (asked) => {
      await app.button('Esporta copia ricostruita', panel).click();
      assert.deepEqual((await first(asked)).ids, [id]);
    });
  }],
  ['«Crea regola…»: l’anteprima non cambia nulla, la regola vale per la posta che arriva e per quella precedente solo dopo conferma', async (app) => {
    const from = 'Ordini Prova <ordini.prova@example.invalid>';
    const dialog = (name) => app.page.getByRole('dialog', { name, exact: true });
    const rules = () => app.invoke('list_rules');
    const inInbox = (m) => m.labels.has(inbox);
    await fresh(app, ['Offerta di ieri'], { from });
    await app.open('Offerta di ieri');
    await app.command('Crea regola…');
    const editor = dialog('Crea regola');
    assert.equal(await app.field('Mittente', editor).inputValue(), 'ordini.prova@example.invalid');
    await app.choose('Azione', 'Archivia', editor);
    await app.button('Anteprima', editor).click();
    await editor.getByText('Cambierebbero: 1.').waitFor();
    assert.deepEqual(await rules(), [], 'a preview keeps no rule');
    await app.button('Salva regola', editor).click();
    const earlier = dialog('Applica alla posta precedente');
    await earlier.getByText('Cambierebbero: 1.').waitFor();
    await app.button('Chiudi', earlier).last().click();
    await earlier.waitFor({ state: 'hidden' });
    try {
      arrives(app, 'Offerta di oggi', { from });
      await on(app, 'Offerta di oggi', 'archived by the rule', archived, { timeout: 60000 });
      assert.ok(inInbox(app.box.one('Offerta di ieri')), 'saving a rule leaves the earlier mail alone');
      // The earlier mail, after a confirmation that says how many, and back again.
      await app.section('Regole');
      const row = app.page.getByRole('list', { name: 'Regole', exact: true });
      await row.getByText(/Posta arrivata: riusciti 1/).waitFor();
      const menu = async (entry) => {
        await app.button('Azioni per la regola 1').click();
        await app.page.getByRole('menuitem', { name: entry, exact: true }).click();
      };
      await menu('Applica alla posta precedente…');
      await app.button('Applica ai messaggi in anteprima', earlier).click();
      const question = app.page.getByRole('alertdialog').or(app.page.getByRole('dialog', { name: /^Applicare la regola/ })).last();
      await question.getByText('Applicare la regola a 1 messaggio?').waitFor();
      await app.button('Applica', question).click();
      await on(app, 'Offerta di ieri', 'archived after the confirmation', archived);
      await row.getByText(/Posta precedente: riusciti 1/).waitFor();
      await menu('Annulla sulla posta precedente…');
      await app.button('Annulla le modifiche').click();
      await on(app, 'Offerta di ieri', 'back in the inbox', inInbox);
      await row.getByText(/Posta precedente: annullati 1/).waitFor();
      // Off, it leaves the mail that arrives alone.
      await app.page.getByRole('switch', { name: 'Regola 1 attiva' }).press('Space');
      await until('the rule is off', async () => !(await rules())[0].enabled);
      await app.folder('Posta in arrivo');
      await fresh(app, ['Offerta a regola spenta'], { from });
    } finally {
      for (const { id, revision } of await rules()) await app.invoke('delete_rule', { id, revision });
    }
  }],
  ['Una newsletter HTML si legge, le immagini aspettano «Carica immagini» e i collegamenti vanno al posto giusto', async (app) => {
    await fresh(app, ['Listino'], { html: '<h1>Novità</h1><p><a href="https://example.invalid/listino?id=1&amp;utm_source=x&amp;id=2#prezzi">Il listino</a>, oppure <a href="mailto:carla.blu@example.invalid?subject=Una%20domanda">scrivi</a>.</p><img src="https://example.invalid/foto.png" width="10" height="10">' });
    const pictures = [];
    const spy = (request) => { if (request.url() === 'https://example.invalid/foto.png') pictures.push(request); };
    // A picture the message's own policy stops is announced by DevTools all the same.
    const stopped = (request) => /csp|blocked/i.test(request.failure()?.errorText ?? '');
    app.page.on('request', spy);
    try {
      await app.open('Listino');
      const body = app.page.frameLocator('iframe[title="Contenuto del messaggio"]');
      await body.getByRole('heading', { name: 'Novità' }).waitFor();
      // The name does not exist: a picture that was let out fails for that.
      const letOut = () => pictures.some((request) => request.failure() && !stopped(request));
      const load = app.button('Carica immagini', app.reader);
      await load.waitFor();
      await app.page.waitForTimeout(1500);
      assert.equal(letOut(), false, 'a new profile asks nothing of the web before the person does');
      await load.click();
      await until('the picture is asked with «Carica immagini»', letOut);
      await load.waitFor({ state: 'hidden' });
      // The next opening is protected again.
      await app.open('Benvenuta in studio');
      pictures.length = 0;
      await app.open('Listino');
      await load.waitFor();
      assert.equal(letOut(), false, 'the permission ended with the first opening');
      await answering(app, 'open_link', null, async (asked) => {
        await body.getByRole('link', { name: 'Il listino' }).click();
        assert.equal((await first(asked)).url, 'https://example.invalid/listino?id=1&id=2#prezzi');
      });
      // The menu is Windows': the answer stands for the entry chosen.
      for (const [choice, address] of [['copy', 'https://example.invalid/listino?id=1&id=2#prezzi'], ['copy-original', 'https://example.invalid/listino?id=1&utm_source=x&id=2#prezzi']]) {
        await answering(app, 'show_row_menu', choice, async (asked) => {
          await body.getByRole('link', { name: 'Il listino' }).click({ button: 'right' });
          assert.deepEqual((await first(asked)).items.map((item) => item.value), ['open', 'copy', null, 'open-original', 'copy-original']);
          await until(`${choice} in the clipboard`, async () => (await app.clipboard()) === address);
        });
      }
      await body.getByRole('link', { name: 'scrivi' }).click();
      await until('a message about the question', async () => await app.field('Oggetto', app.composer).inputValue() === 'Una domanda');
      await app.composer.getByText(/carla\.blu@example\.invalid|Carla Blu/).first().waitFor();
      await discard(app);
    } finally { app.page.off('request', spy); }
  }],
  ['Le schede alte e il testo in fondo si leggono per intero, la barra fissa lascia libero il titolo', async (app) => {
    const card = (position) => `<div style="position:${position};top:50%;left:50%;transform:translate(-50%,-50%);width:70%;height:330px">${position}</div>`;
    const cases = [
      ['Scheda fissa', `${card('fixed')}<div style="position:fixed;top:300%;height:900px">Fuori pagina</div>`, 'fixed'],
      ['Scheda laterale', '<html><head><style>aside{position:fixed;right:4px;top:12px;width:25%;height:330px}</style></head><body><aside>Laterale</aside></body></html>', 'Laterale'],
      ['Scheda sulla pagina', `<body style="position:relative;height:100vh">${card('absolute')}</body>`, 'absolute'],
      ['Testo in fondo', '<body style="padding:0"><div style="height:60px"><div style="height:330px">Codice</div></div></body>', 'Codice'],
    ];
    for (const [subject, html] of cases) arrives(app, subject, { html });
    await fresh(app, ['Ricevuta con barra'], { html: '<div style="position:relative;margin-top:70px"><div style="position:fixed;top:0;height:60px">Negozio</div><h1>Ricevuta</h1></div>' });
    await app.open('Ricevuta con barra');
    const body = app.page.frameLocator('iframe[title="Contenuto del messaggio"]');
    const bar = await body.getByText('Negozio').evaluate((node) => node.getBoundingClientRect().toJSON());
    assert.equal(bar.top, 0);
    assert.equal(bar.height, 60);
    assert.ok(bar.bottom <= await body.getByRole('heading', { name: 'Ricevuta' }).evaluate((node) => node.getBoundingClientRect().top));
    for (const [subject, , text] of cases) {
      await app.row(subject).first().waitFor({ timeout: 60000 });
      await app.open(subject);
      const content = body.getByText(text, { exact: true });
      await content.waitFor();
      await until(subject, async () => {
        const [top, bottom, height, whole] = await content.evaluate((node) => {
          const box = node.getBoundingClientRect();
          const doc = node.ownerDocument;
          // A nested scrollbar can hide the last line even if the frame itself is tall enough.
          return [box.top, box.bottom, doc.documentElement.clientHeight, doc.elementFromPoint(box.left + 5, box.bottom - 2) === node];
        });
        // The 330px card plus at most the message's two 16px paddings and rounding.
        assert.ok(Math.round(bottom - top) === 330 && top >= -1 && bottom <= height + 1 && height <= 365 && whole, JSON.stringify({ top, bottom, height, whole }));
        return true;
      });
    }
  }],
  ['Un’immagine contenuta nel messaggio si vede al suo posto, e si scarica solo lei', async (app) => {
    // The index can cache the original before the reader opens it. Measure the reader alone.
    const index = (await app.invoke('indexing_status')).find((row) => row.account === ME);
    const configure = (enabled) => app.invoke('configure_indexing', { accountId: index.account_id, enabled, retryPartial: false });
    if (index.progress.enabled) await configure(false);
    try {
      const gif = Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64');
      await fresh(app, ['Con il logo'], { html: '<p>Saluti</p><img src="cid:logo%40studio" alt="Logo">', pictures: [{ id: 'logo@studio', name: 'logo.gif', type: 'image/gif', bytes: gif }], files: [{ name: 'grande.bin', bytes: Buffer.alloc(300_000, 7) }] });
      await app.open('Con il logo');
      const logo = app.page.frameLocator('iframe[title="Contenuto del messaggio"]').getByRole('img', { name: 'Logo' });
      await until('the logo is drawn', () => logo.evaluate((image) => image.naturalWidth === 1));
      const message = app.box.one('Con il logo');
      const part = leaves(message.mime).findIndex((leaf) => leaf.type === 'image/gif');
      const path = `/gmail/v1/users/me/messages/${message.id.toString(16)}`;
      const files = app.google.requests.filter((r) => r.path.startsWith(`${path}/attachments/`));
      assert.deepEqual(files.map((r) => [r.path, r.status]), [[`${path}/attachments/ANGjdJ_${part}`, 200]]);
      assert.ok(!app.google.requests.some((r) => r.path === path && r.query.get('format') === 'raw'));
    } finally { if (index.progress.enabled) await configure(true); }
  }],
  ['Stampa di un messaggio e di tutta la conversazione', async (app) => {
    const preview = app.page.getByRole('dialog', { name: 'Anteprima di stampa dell’email' });
    for (const [subject, command, pages, words] of [['Benvenuta in studio', 'Stampa email', 1, 'la scrivania è pronta'], ['Riunione di progetto', 'Stampa conversazione', 3, 'Va bene giovedì.']]) {
      await app.open(subject);
      await app.command(command);
      await preview.getByText(words).waitFor();
      assert.equal(await preview.locator('.print-message').count(), pages);
      await answering(app, 'print_mail', null, async (asked) => {
        await app.button('Stampa / Salva PDF', preview).click();
        await first(asked);
      });
      await app.button('Chiudi l’anteprima di stampa', preview).click();
      await preview.waitFor({ state: 'hidden' });
    }
  }],
  ['«Scarica .eml», i dettagli e le copie dell’oggetto e dell’indirizzo', async (app) => {
    const id = await idOf(app, 'Benvenuta in studio');
    await app.open('Benvenuta in studio');
    await answering(app, 'export_mail', null, async (asked) => {
      await app.command('Scarica .eml');
      const { ids, format } = await first(asked);
      assert.deepEqual([ids, format], [[id], 'eml']);
    });
    const close = app.button('Chiudi dettagli', app.reader);
    await app.command('Dettagli del messaggio');
    await close.click();
    await close.waitFor({ state: 'hidden' });
    await app.command('Dettagli del messaggio');
    await close.waitFor();
    await app.command('Nascondi dettagli');
    await close.waitFor({ state: 'hidden' });
    for (const [button, words] of [['Copia l’oggetto', 'Benvenuta in studio'], [`Copia ${FRIEND}`, FRIEND]]) {
      await app.button(button, app.reader).first().click();
      await until(`${words} in the clipboard`, async () => await app.clipboard() === words);
    }
  }],

  // Places and window.
  ['Le cartelle: Inviati, Archivio, Cestino ed etichette', async (app) => {
    const more = app.button('Mostra altri messaggi');
    for (const [folder, subject] of [['Inviati', 'Riunione di progetto'], ['Archivio', 'Già archiviato'], ['Cestino', 'Nel cestino']]) {
      await app.folder(folder);
      await list(app).getByRole('heading', { name: folder }).waitFor();
      // The Trash holds all that the steps before threw away: on a slow computer the row is past the first page.
      await until(`${subject} in ${folder}`, async () => {
        if (await app.row(subject).first().isVisible()) return true;
        if (await more.isVisible()) await more.click();
      });
    }
    await app.folder('Clienti/Perù è qui');
    await app.row('Caffè perché no').first().waitFor();
  }],
  ['Le due caselle si guardano insieme o una alla volta', async (app) => {
    await studio(app);
    await app.account(new RegExp(OTHER));
    await app.row('Solo per lo studio').waitFor();
    await gone(app, 'Benvenuta in studio');
    await app.account(new RegExp(ME));
    await app.row('Benvenuta in studio').first().waitFor();
    await gone(app, 'Solo per lo studio');
    await app.account(/^Tutti gli account/);
    await app.row('Solo per lo studio').waitFor();
  }],
  ['La «Palette comandi» esegue ogni comando', async (app) => {
    const palette = app.page.getByRole('dialog', { name: 'Palette comandi' });
    const run = async (command) => {
      await app.page.keyboard.press('Control+Shift+K');
      await palette.getByRole('combobox').fill(command);
      await palette.getByRole('option', { name: command }).first().click();
      await palette.waitFor({ state: 'hidden' });
    };
    const here = app.page.locator('[data-slot="toolbar-tabs"] [aria-current="page"]');
    await app.button('Palette comandi').click();
    await palette.waitFor();
    await app.page.keyboard.press('Escape');
    await palette.waitFor({ state: 'hidden' });
    for (const place of ['Calendario', 'Rubrica', 'Riunioni', 'Assistente']) {
      await run(place);
      await until(`the place is ${place}`, async () => (await here.innerText()).includes(place));
    }
    await run('Attività');
    await app.page.locator('.activity-page').waitFor();
    await run('Impostazioni');
    await app.page.getByRole('heading', { name: 'Impostazioni', exact: true }).first().waitFor();
    await run('Posta in arrivo');
    await list(app).getByRole('heading', { name: 'Posta in arrivo' }).waitFor();
    await run('Cerca nella posta');
    const search = app.page.getByRole('searchbox', { name: 'Cerca email' });
    await until('the search has the focus', () => search.evaluate((field) => field === document.activeElement));
    await app.page.keyboard.press('Escape');
    await silently(app, async () => {
      arrives(app, 'Dalla palette');
      await run('Sincronizza posta');
      await app.row('Dalla palette').waitFor();
    });
    await run('Nuovo messaggio');
    await app.field('Oggetto', app.composer).waitFor();
    await discard(app);
  }],
  ['Senza bozze, «Bozze» offre un «Nuovo messaggio»', async (app) => {
    await until('no draft', async () => !(await app.invoke('workspace_snapshot')).drafts.length);
    await app.folder('Bozze');
    await app.button('Nuovo messaggio', app.page.locator('.drafts-page')).click();
    await app.waitForDraftFocus();
    await app.field('Oggetto', app.composer).fill('Dalla pagina delle bozze');
    await app.button('Salva e chiudi la bozza', app.composer).click();
    await app.page.getByRole('list', { name: 'Bozze' }).getByRole('button', { name: /Dalla pagina delle bozze/ }).click();
    await discard(app);
    await until('no draft again', async () => !(await app.invoke('workspace_snapshot')).drafts.length);
  }],
  ['«Attiva o disattiva l’aspetto scuro» resta dopo la riapertura', async (app) => {
    const button = app.button('Attiva o disattiva l’aspetto scuro');
    const scheme = () => app.page.evaluate(() => document.documentElement.dataset.scheme);
    const saved = await app.page.evaluate(() => localStorage.getItem('qamille:appearance'));
    const before = await scheme();
    const other = before === 'dark' ? 'light' : 'dark';
    await button.click();
    await until(`the ${other} appearance`, async () => await scheme() === other);
    await reload(app);
    await until(`still ${other}`, async () => await scheme() === other);
    await button.click();
    await until('as before', async () => await scheme() === before);
    await app.page.evaluate((saved) => { if (saved) localStorage.setItem('qamille:appearance', saved); else localStorage.removeItem('qamille:appearance'); }, saved);
    await reload(app);
  }],
  ['La barra laterale si allarga e si comprime, e resta così', async (app) => {
    const handle = app.page.getByRole('separator', { name: 'Ridimensiona la barra laterale' });
    const width = async () => Number(await handle.getAttribute('aria-valuenow'));
    const drawn = async () => (await app.sidebar.boundingBox()).width;
    const before = await width();
    const wide = await drawn();
    await handle.press('Shift+ArrowRight');
    await until('wider', async () => await width() > before && await drawn() > wide);
    const after = await width();
    await app.button('Comprimi la barra laterale').click();
    await until('a rail', async () => await drawn() < wide);
    await reload(app);
    await app.button('Espandi la barra laterale').click();
    await until('as wide as it was left', async () => await width() === after);
    await handle.dblclick();
    await until('the first width', async () => await width() === before);
  }],
  ['«Cronologia delle attività», «Vedi tutta l’attività», i suoi filtri e il menu utente', async (app) => {
    await fresh(app, ['Da ricordare']);
    await app.open('Da ricordare');
    await app.command('Archivia messaggio');
    await until('the history has it', async () => (await app.invoke('activity_recent', { limit: 50 })).some((entry) => entry.subject === 'Da ricordare' && entry.code === 'archive'));
    const history = app.button(/^Cronologia delle attività/, app.sidebar);
    const panel = app.page.locator('#activity-panel');
    await history.click();
    await panel.locator('[data-activity-seq]').filter({ hasText: 'Da ricordare' }).first().waitFor();
    await history.click();
    await panel.waitFor({ state: 'hidden' });
    await history.click();
    await app.button('Vedi tutta l’attività', panel).click();
    const page = app.page.locator('.activity-page');
    const row = page.locator('[data-activity-seq]').filter({ hasText: 'Da ricordare' }).first();
    await row.waitFor();
    for (const [filter, state] of [['Eventi', 'hidden'], ['Azioni', 'visible'], ['Errori', 'hidden'], ['Tutto', 'visible']]) {
      await toggle(filter, page).click();
      await row.waitFor({ state });
    }
    const user = app.page.locator('[data-slot="sidebar-account"]').getByRole('button').first();
    await user.click();
    await app.page.getByRole('menuitem', { name: 'Cronologia delle attività' }).click();
    await panel.waitFor();
    await user.click();
    await app.page.getByRole('menuitem', { name: 'Impostazioni' }).click();
    await app.page.getByRole('heading', { name: 'Impostazioni', exact: true }).first().waitFor();
  }],
  ['A finestra stretta: «Apri il menu» e «Torna ai messaggi»', async (app) => {
    await narrow(app, async () => {
      const back = app.button('Torna ai messaggi', app.reader);
      await app.row('Benvenuta in studio').first().locator('[data-mail-open]').click();
      await app.reader.getByText('la scrivania è pronta').waitFor();
      await gone(app, 'Contratto firmato');
      await back.click();
      await app.row('Contratto firmato').waitFor();
      await app.button('Apri il menu').click();
      const drawer = app.page.getByRole('dialog', { name: 'Barra laterale' });
      await app.button(/^Archivio/, drawer).click();
      await drawer.waitFor({ state: 'hidden' });
      await app.row('Da archiviare').waitFor();
    });
  }],
  ['«Ingrandisci», «Ripristina» e «Riduci a icona»', async (app) => {
    const maximized = (is) => until(is ? 'maximized' : 'as it was', async () => await app.invoke('plugin:window|is_maximized', { label: 'main' }) === is);
    await app.button('Ingrandisci').click();
    await maximized(true);
    await app.button('Ripristina').click();
    await maximized(false);
    const main = async () => (await windowsOf(app)).find((w) => w.cls !== '#32770' && w.title.startsWith('Qamille'));
    await app.button('Riduci a icona').click();
    const { hwnd } = await until('minimized', async () => { const window = await main(); return window.minimized && window; });
    // WM_SYSCOMMAND, SC_RESTORE: what the button of the taskbar does.
    await windows('post', hwnd, 0x112, 0xf120);
    await until('back on the screen', async () => !(await main()).minimized);
  }],

  // What goes wrong.
  ['Un’azione rifiutata si legge: «Ignora» una alla volta, «Ignora tutte» insieme', async (app) => {
    await studio(app);
    const box = app.google.mailbox(OTHER);
    const subjects = ['Rifiutato uno', 'Rifiutato due', 'Rifiutato tre'];
    await fresh(app, subjects, { box, to: OTHER });
    const ids = await Promise.all(subjects.map((subject) => idOf(app, subject)));
    const failed = async () => (await actions(app)).filter((a) => a.status === 'failed').length;
    const signIns = () => app.google.imapLog.filter((line) => line.startsWith('LOGIN')).length;
    const password = app.google.passwords.get(OTHER);
    app.google.passwords.set(OTHER, 'cambiata altrove');
    try {
      const archive = async (from, to) => {
        await app.invoke('queue_mail_action', { ids: ids.slice(from, to), action: 'archive', value: null });
        for (const session of app.google.imapSessions) session.destroy();
        await until('Gmail refused', async () => await failed() === to - from, { timeout: 60000 });
      };
      await archive(0, 1);
      await app.unfinished.getByText(/Impossibile confermare/).waitFor();
      await app.button('Ignora l’azione non riuscita', app.unfinished).click();
      await until('nothing left to say', async () => !(await failed()));
      const before = signIns();
      await archive(1, 3);
      await app.unfinished.getByText('2 azioni non confermate').waitFor();
      assert.equal(signIns(), before, 'a refused password is not tried again');
      await app.button('Ignora tutte', app.unfinished).click();
      await until('nothing left again', async () => !(await failed()));
    } finally { app.google.passwords.set(OTHER, password); }
    assert.ok(subjects.every((subject) => box.one(subject).labels.has(inbox)));
    // Qamille would try it again in an hour: the person who gives it again does not wait.
    await app.invoke('connect_password', { name: 'Studio', email: OTHER, password });
    await app.button('Sincronizza posta').click();
    for (const subject of subjects) await app.row(subject).waitFor();
    await app.page.getByText('Sincronizzazione non riuscita', { exact: true }).waitFor({ state: 'hidden', timeout: 60000 });
    await closeNotices(app);
  }],
  ['Senza rete la posta resta leggibile, si può rinunciare a un’azione e al ritorno tutto riparte', async (app) => {
    // The index keeps in memory the last two messages it read: that they are these two, and not the one never opened.
    const indexed = (subject) => until(`the index has read «${subject}»`, () => app.google.requests.some((r) => r.path.endsWith(`/messages/${app.box.one(subject).id.toString(16)}`) && r.query.get('format') === 'raw'), { timeout: 120000 });
    await fresh(app, ['Mai aperto']);
    await indexed('Mai aperto');
    await fresh(app, ['Letto senza rete', 'Da rinunciare']);
    // Only what was opened can be read again without the network: the list downloads nothing on its own.
    for (const subject of ['Da rinunciare', 'Letto senza rete']) {
      await app.open(subject);
      await app.reader.getByText(`Testo di «${subject}».`).waitFor();
      await on(app, subject, 'is read before the network goes', seen);
    }
    await app.command('Segna il messaggio come non letto');
    await on(app, 'Letto senza rete', 'is unread before the network goes', (m) => !seen(m));
    await app.open('Caffè perché no');
    await app.reader.getByText('Però è già città').waitFor();
    for (const subject of ['Letto senza rete', 'Da rinunciare']) await indexed(subject);
    await app.google.goOffline();
    try {
      await app.open('Letto senza rete');
      await app.reader.getByText('Testo di «Letto senza rete».').waitFor();
      for (const subject of ['Caffè perché no', 'Da rinunciare']) {
        await app.open(subject);
        await app.command('Archivia messaggio');
        await gone(app, subject);
      }
      // An attempt that did not reach Gmail is a notice of its own, not one of the confirmations the activity counts.
      // On Windows a refused TCP connection takes two seconds per attempt, before the API backoff.
      for (const subject of ['Caffè perché no', 'Da rinunciare']) await app.button(new RegExp(`^Rinuncia: .*${subject}`), app.unfinished).waitFor({ timeout: 60000 });
      await app.button(/^Rinuncia: .*Da rinunciare/, app.unfinished).click();
      await app.row('Da rinunciare').waitFor();
      assert.ok(app.box.one('Caffè perché no').labels.has(inbox));
      assert.ok(!seen(app.box.one('Letto senza rete')));
      assert.equal(await app.unfinished.getByText(/Impossibile confermare/).count(), 0);
      // A message that was never opened is not on this computer: the reader says so, and the arrows go on from its row.
      const chosen = async () => await app.page.locator('.mail-row.selected').filter({ hasText: 'Mai aperto' }).count() === 1;
      const asksToConnect = async () => {
        await app.reader.getByRole('heading', { name: 'Mai aperto' }).waitFor();
        await app.reader.getByText('Connettiti per leggere il messaggio').waitFor({ timeout: 60000 });
        assert.ok(await chosen());
      };
      await app.open('Mai aperto');
      await asksToConnect();
      await app.page.keyboard.press('ArrowDown');
      await until('the arrow leaves the message that did not open', async () => !(await chosen()));
      await app.page.keyboard.press('ArrowUp');
      await asksToConnect();
      // The strip says that the mail is not up to date for as long as it lasts, the notice over the page goes by itself.
      await app.button('Sincronizza posta').click();
      const strip = app.page.getByText('Sincronizzazione non riuscita', { exact: true });
      await strip.waitFor({ timeout: 60000 });
      await until('no notice of the sync stays over the page', async () => !(await app.page.locator('[data-toast-id]').filter({ hasText: 'Sincronizzazione non completata' }).count()), { timeout: 60000 });
      await strip.waitFor();
    } finally { await app.google.goOnline(); }
    await app.button('Riprova', app.reader).click();
    await app.reader.getByText('Testo di «Mai aperto».').waitFor({ timeout: 60000 });
    await on(app, 'Caffè perché no', 'is archived once the network is back', archived, { timeout: 90000 });
    await on(app, 'Letto senza rete', 'is read once the network is back', seen, { timeout: 90000 });
    assert.ok(app.box.one('Da rinunciare').labels.has(inbox));
    arrives(app, 'Di nuovo in rete');
    await app.button('Sincronizza posta').click();
    await app.row('Di nuovo in rete').waitFor({ timeout: 60000 });
    await closeNotices(app);
  }],
];
/** The second mailbox, when «accesso» did not run whole. */
async function studio(app) {
  if ((await app.invoke('workspace_snapshot')).accounts.some((a) => a.email === OTHER)) return;
  await app.invoke('connect_password', { name: 'Studio', email: OTHER, password: 'abcdefghijklmnop' });
  await reload(app);
  await app.row('Solo per lo studio').waitFor({ timeout: 60000 });
}

export default steps.map(([title, run]) => [title, async (app) => { try { await run(app); } finally { await tidy(app).catch(() => {}); } }]);
