// Quitting and starting again: nothing is lost and nothing has to be set up twice. Then what Windows asks of the
// window: closed to the notification area, back with a second start, reloaded and quit from its own menu. Last, what
// goes wrong meanwhile: a scheduled message that cannot leave, a page that is stuck, two starts at once.
import { execFile, spawn } from 'node:child_process';
import { once } from 'node:events';
import fs from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import { chromium } from '@playwright/test';
import { compose } from '../support/fake-google/index.mjs';
import { assert, delay, FRIEND, until } from '../support/live-app.mjs';
import { executable } from '../support/native-app.mjs';
import { ALBA, BRUNO } from './dati.mjs';

const run = promisify(execFile);
const windows = async (action, target, ...values) => (await run('pwsh', ['-NoProfile', '-File', path.join(import.meta.dirname, '../support/win-windows.ps1'), action, ...[target, ...values].map(String)])).stdout.trim();
const seen = async (app) => [JSON.parse((await windows('windows', app.session.child.pid)) || '[]')].flat();
const QUESTION = '#32770';
// The reminder of a meeting is a «Qamille» too, but without a minimize box (WS_MINIMIZEBOX).
export const main = async (app) => (await seen(app)).find((window) => window.cls !== QUESTION && window.title.startsWith('Qamille') && window.style & 0x20000);
const asked = async (app) => (await seen(app)).find((window) => window.cls === QUESTION);
export const post = (hwnd, id) => windows('post', hwnd, 0x0112, id);
/** A command of the system menu of the window (Alt+Space, or a right click on the title bar). */
export const command = async (app, id) => {
  const { hwnd, enabled } = await until('the window is there', () => main(app));
  // Windows drops «Chiudi» for a window that waits behind a question.
  assert.ok(enabled, `the window waits behind «${(await asked(app))?.title}»`);
  await post(hwnd, id);
};
export const [CLOSE, RELOAD, QUIT] = [0xF060, 0x5C10, 0x5C20];
export const hidden = (app) => until('the window is hidden', async () => !(await main(app)));
/** As the icon on the desktop does: the program that runs comes back in front. */
export const again = async (app) => {
  await run(executable(), [], { env: { ...process.env, QAMILLE_DATA: app.session.data }, timeout: 30000 });
  await until('the window is back', () => main(app));
};
const quits = async (app, press) => {
  const { child } = app.session;
  await press();
  await until('Qamille quits', () => child.exitCode !== null, { timeout: 60000 });
  assert.equal(child.exitCode, 0);
  app.session = await app.session.relaunch();
  await app.page.locator('[data-compose-main]').waitFor();
};
const kept = async (app, subject) => (await app.invoke('workspace_snapshot')).drafts.find((draft) => draft.subject === subject);
const arrives = (app, subject) => app.box.add(compose({ from: BRUNO, to: ALBA, subject, body: subject }));
const preferences = (app) => path.join(app.session.data, 'background.json');
/** The next start is the first of a person who never closed the window. */
const neverClosed = async (app) => {
  await fs.writeFile(preferences(app), JSON.stringify({ close_to_tray: true, tray_notice_shown: false }));
  await app.restart();
  await app.page.locator('[data-compose-main]').waitFor();
  assert.equal(await app.invoke('close_to_tray_get'), true);
};
/** Closes the window for the first time and presses a button of the message that explains the icon. */
const firstClose = async (app, button) => {
  await command(app, CLOSE);
  const { hwnd, title, owner } = await until('Windows shows the message', () => asked(app));
  // Alone on the screen: every other question of Qamille belongs to its window.
  assert.deepEqual([title, owner], ['Qamille', 0]);
  await windows('post', hwnd, 0x466, button); // TDM_CLICK_BUTTON
};
/** Whether the page is drawn again after its process ended. By a connection of its own, since the first one went with
 *  the process: a try on a page still stuck ends by itself. */
const drawnAgain = async (app) => {
  const browser = await chromium.connectOverCDP(`http://127.0.0.1:${app.session.port}`, { timeout: 3000, noDefaults: true });
  try {
    const page = browser.contexts()[0]?.pages().find((one) => URL.parse(one.url())?.pathname === '/');
    return page && await Promise.race([page.evaluate(() => !window.__before && !!document.querySelector('[data-compose-main]')), delay(3000)]);
  } finally { await browser.close(); }
};

export default [
  ['Dopo il riavvio ci sono ancora caselle, posta, eventi, contatti, bozze e impostazioni', async (app) => {
    const subject = 'Bozza prima di uscire';
    await app.folder('Posta in arrivo');
    await app.write({ to: FRIEND, subject, body: 'Resto qui' });
    await until('the draft is saved', async () => (await kept(app, subject))?.body.includes('Resto qui'));
    const before = await app.invoke('workspace_snapshot');
    const events = (await app.invoke('list_events')).length;
    await app.restart();
    await app.page.locator('[data-compose-main]').waitFor();
    const after = await app.invoke('workspace_snapshot');
    assert.deepEqual(after.accounts.map((a) => a.email), before.accounts.map((a) => a.email));
    assert.deepEqual(after.settings, before.settings);
    assert.deepEqual(after.signatures, before.signatures);
    const draft = await kept(app, subject);
    assert.ok(draft?.body.includes('Resto qui') && draft.to.includes(FRIEND), JSON.stringify(draft));
    assert.equal((await app.invoke('list_events')).length, events);
    await app.folder('Posta in arrivo');
    await app.row('Benvenuta in studio').first().waitFor();
    await app.place('Rubrica');
    await app.page.getByRole('list', { name: 'Contatti' }).getByRole('button', { name: /Bruno Verdi/ }).first().waitFor();
    await app.invoke('discard_draft', { id: draft.id });
    assert.equal((await asked(app))?.title, undefined, 'a start that went well asks nothing');
  }],
  ['Dopo il riavvio si riceve e si invia senza un nuovo accesso', async (app) => {
    await app.folder('Posta in arrivo');
    await app.write({ to: FRIEND, subject: 'Dopo il riavvio', body: 'Tutto come prima' });
    await app.send();
    await app.sent('Dopo il riavvio');
    arrives(app, 'Arrivato dopo il riavvio');
    await app.button('Sincronizza posta').click();
    await app.row('Arrivato dopo il riavvio').waitFor({ timeout: 60000 });
    const { accounts } = await app.invoke('workspace_snapshot');
    await until('every mailbox is up to date with its old access', async () => {
      const rows = (await app.invoke('mail_sync_status')).accounts;
      return rows.length === accounts.length && rows.every((row) => row.phase === 'complete' && !row.needs_reconnect);
    }, { timeout: 60000 });
  }],
  ['«Ricarica la finestra» nel menu della finestra ricarica la pagina e tiene ciò che si scrive', async (app) => {
    const subject = 'Bozza prima di ricaricare';
    const menu = [JSON.parse(await windows('menu', (await until('the window is there', () => main(app))).hwnd))].flat().map((entry) => entry.text);
    for (const name of ['Ricarica la finestra', 'Esci da Qamille']) assert.ok(menu.includes(name), `«${name}» is not in ${menu.join()}`);
    await app.write({ to: FRIEND, subject, body: 'Scritto un attimo prima' });
    await app.page.evaluate(() => { window.__before = true; });
    await command(app, RELOAD);
    await until('another page', () => app.page.evaluate(() => !window.__before));
    await app.page.locator('[data-compose-main]').waitFor();
    assert.equal((await asked(app))?.title, undefined, 'a reload that went well asks nothing');
    const draft = await kept(app, subject);
    assert.match(draft?.body ?? '', /Scritto un attimo prima/);
    await app.invoke('discard_draft', { id: draft.id });
  }],
  ['Chiusa nell’area di notifica, Qamille riceve ancora e un secondo avvio riporta la finestra', async (app) => {
    const { pid } = app.session.child;
    await app.folder('Posta in arrivo');
    await app.invoke('close_to_tray_set', { on: true });
    try {
      await command(app, CLOSE);
      await hidden(app);
      arrives(app, 'Arrivato a finestra chiusa');
      // With gmail.modify there is no IDLE signal. Allow a full 60-second History interval and the response.
      await app.row('Arrivato a finestra chiusa').waitFor({ state: 'attached', timeout: 75000 });
      assert.equal(app.session.child.exitCode, null);
      await again(app);
      assert.equal(app.session.child.pid, pid);
      await app.row('Arrivato a finestra chiusa').waitFor();
    } finally {
      if (app.session.child.exitCode === null) await app.invoke('close_to_tray_set', { on: false });
    }
  }],
  ['La prima chiusura spiega l’area di notifica, una volta sola; «OK» lascia Qamille aperto', async (app) => {
    await neverClosed(app);
    try {
      await firstClose(app, 1000);
      await hidden(app);
      await until('the message is closed', async () => !(await asked(app)));
      assert.equal(app.session.child.exitCode, null);
      assert.equal(JSON.parse(await fs.readFile(preferences(app), 'utf8')).tray_notice_shown, true);
      await again(app);
      await command(app, CLOSE);
      await hidden(app);
      assert.ok(!(await asked(app)), 'the message came back');
      await again(app);
    } finally {
      if (app.session.child.exitCode === null) await app.invoke('close_to_tray_set', { on: false });
    }
  }],
  ['«Esci, e d’ora in poi chiudi Qamille» esce, e da allora la X chiude', async (app) => {
    await neverClosed(app);
    await quits(app, () => firstClose(app, 1001));
    assert.equal(await app.invoke('close_to_tray_get'), false);
    await quits(app, () => command(app, CLOSE));
  }],
  ['«Esci da Qamille» nel menu della finestra esce anche quando la X la nasconde', async (app) => {
    await app.invoke('close_to_tray_set', { on: true });
    try { await quits(app, () => command(app, QUIT)); } finally {
      if (app.session.child.exitCode === null) await app.invoke('close_to_tray_set', { on: false });
    }
    await app.row('Benvenuta in studio').first().waitFor();
  }],
  ['L’ora di una bozza senza destinatari passa a Qamille chiuso, e all’avvio si legge perché non è partita', async (app) => {
    const subject = 'Programmata senza destinatari';
    const at = Date.now() + 30_000;
    const draft = await app.invoke('create_draft', { accountId: null, replyTo: null, forward: false });
    await app.invoke('save_draft', { draft: { ...draft, subject, body: '<p>Nessuno la riceve</p>', send_at: Math.floor(at / 1000) }, importLeaseIds: [] });
    await app.restart(() => until('the hour passes', () => Date.now() > at + 1000, { timeout: 60000 }));
    await app.page.getByText(`Messaggio programmato ‘${subject}’: Aggiungi almeno un destinatario.`).first().waitFor({ timeout: 15000 });
    const left = await kept(app, subject);
    assert.equal(left.send_at, null);
    await app.button(/^Chiudi la notifica/).first().click();
    await app.invoke('discard_draft', { id: left.id });
  }],
  ['Una pagina bloccata si ricarica con «Ricarica adesso» mentre è ancora bloccata', async (app) => {
    const subject = 'Bozza prima del blocco';
    await app.write({ to: FRIEND, subject, body: 'Salvata prima' });
    await until('the draft is saved', async () => (await kept(app, subject))?.body.includes('Salvata prima'));
    const { hwnd } = await until('the window is there', () => main(app));
    const free = Date.now() + 75_000;
    void app.page.evaluate((end) => { window.__before = true; while (Date.now() < end); }, free).catch(() => {});
    await command(app, RELOAD);
    const question = await until('Windows asks', () => asked(app)); // After ten seconds without an answer.
    assert.match(question.title, /^(La finestra non ha risposto|Qamille non risponde)$/);
    await windows('post', question.hwnd, 0x466, 1001); // «Ricarica adesso»
    try { await until('the page is drawn again', () => drawnAgain(app)); } catch (error) {
      // The next step needs a window that answers: the page frees itself, and the question left behind is answered.
      await delay(free - Date.now());
      for (let left; (left = await asked(app)); await delay(1000)) await windows('post', left.hwnd, 0x466, 1000);
      throw error;
    }
    assert.ok(Date.now() < free, 'the page came back while the old one was still stuck');
    assert.equal((await main(app)).hwnd, hwnd);
    assert.equal((await asked(app))?.title, undefined, 'nothing more is asked');
    await quits(app, () => command(app, QUIT));
    const draft = await kept(app, subject);
    assert.match(draft?.body ?? '', /Salvata prima/);
    await app.invoke('discard_draft', { id: draft.id });
  }],
  ['Due avvii insieme con la finestra nascosta la riportano, e Qamille risponde ancora', async (app) => {
    const { hwnd } = await until('the window is there', () => main(app));
    await app.invoke('close_to_tray_set', { on: true });
    await command(app, CLOSE);
    await hidden(app);
    // While the window's thread stands still both starts wait on it, so it finds the second one while it works on the first.
    const held = spawn('pwsh', ['-NoProfile', '-File', path.join(import.meta.dirname, '../support/win-windows.ps1'), 'hold', String(hwnd), '8000'], { stdio: ['ignore', 'pipe', 'inherit'] });
    await once(held.stdout, 'readable');
    assert.match(String(held.stdout.read()), /held/);
    const starts = [1, 2].map(() => spawn(executable(), [], { env: { ...process.env, QAMILLE_DATA: app.session.data }, stdio: 'ignore' }));
    await delay(5000); // Still held; a start gives up after ten seconds.
    assert.deepEqual(starts.map((start) => start.exitCode), [null, null], 'both starts wait for the window');
    try { await until('the window is back', () => main(app)); } catch (error) {
      app.session.child.kill(); // Stuck for good: asked to close, it would never answer.
      throw error;
    }
    await until('both starts are over', () => starts.every((start) => start.exitCode === 0), { timeout: 15000 });
    assert.equal(await app.invoke('close_to_tray_get'), true); // The window's thread answers.
    await app.invoke('close_to_tray_set', { on: false });
  }],
];
