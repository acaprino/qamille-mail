// Quitting and starting again: nothing is lost and nothing has to be set up twice. Then what Windows asks of the
// window: closed to the notification area, back with a second start, reloaded and quit from its own menu.
import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import { compose } from '../support/fake-google/index.mjs';
import { assert, FRIEND, until } from '../support/live-app.mjs';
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
      await app.row('Arrivato a finestra chiusa').waitFor({ state: 'attached', timeout: 60000 });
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
];
