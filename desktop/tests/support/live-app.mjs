// The real Qamille.exe on a new workspace, with a Google of its own on this computer (fake-google/):
// what tests/live.mjs and its areas in tests/live/ share. Only in GitHub Actions: Google's names are
// given to this computer for every program on it (live-google.ps1).
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { promisify } from 'node:util';
import { chromium } from '@playwright/test';
import { CLIENT, FakeGoogle, HOSTS } from './fake-google/index.mjs';
import { words } from './fake-google/mime.mjs';
import { assertNoQamilleWindow, delay, executable, openNativeWorkspace, root } from './native-app.mjs';

export { delay };
export const ME = 'alba.neri@example.invalid';
export const OTHER = 'studio.neri@example.invalid';
export const FRIEND = 'bruno.verdi@example.invalid';
export const out = path.join(root, 'checks/live');

export async function until(what, check, { timeout = 30000, every = 250 } = {}) {
  const deadline = Date.now() + timeout;
  let last;
  for (;;) {
    try {
      const found = await check();
      if (found) return found;
      last = undefined;
    } catch (error) { last = error; }
    if (Date.now() > deadline) throw new Error(`not in ${timeout / 1000} s: ${what}${last ? ` (${last.message.split('\n').slice(0, 12).join('\n       ')})` : ''}`);
    await delay(every);
  }
}

/** `seed(google)` fills Google before the program starts. */
export async function startLive(seed) {
  await fs.access(executable());
  await assertNoQamilleWindow();
  const data = path.join(out, `workspace-${Date.now()}`);
  await fs.mkdir(path.join(data, 'webview'), { recursive: true });
  await fs.writeFile(path.join(data, 'background.json'), JSON.stringify({ close_to_tray: false, tray_notice_shown: true }));
  const passphrase = crypto.randomBytes(12).toString('hex');
  const certificate = path.join(data, 'google.pfx');
  const { stdout } = await promisify(execFile)('pwsh', ['-NoProfile', '-File', path.join(import.meta.dirname, 'live-google.ps1'), '-Folder', data, '-Password', passphrase, '-Names', HOSTS.join(',')]);
  console.log(stdout.trim());
  // In the corner of the screen: a menu of Windows that opens under the pointer can start from the entry there, and
  // the arrows of a step then choose another one.
  await promisify(execFile)('pwsh', ['-NoProfile', '-File', path.join(import.meta.dirname, 'win-windows.ps1'), 'pointer', '32767', '32767']);
  const google = new FakeGoogle();
  google.addPerson(ME, 'Alba Neri');
  google.addPerson(OTHER, 'Studio Neri', { password: 'abcdefghijklmnop' });
  google.addPerson(FRIEND, 'Bruno Verdi');
  seed(google);
  await google.start({ pfx: await fs.readFile(certificate), passphrase });
  const env = { QAMILLE_GOOGLE_CLIENT_ID: CLIENT.id, QAMILLE_GOOGLE_CLIENT_SECRET: CLIENT.secret, HTTP_PROXY: '', HTTPS_PROXY: '', ALL_PROXY: '' };
  const app = new LiveApp(google, await openNativeWorkspace(executable(), data, '--force-prefers-reduced-motion', 'it', [], env));
  // The interface in Italian and the times of Rome whatever the computer says, before the first screen counts.
  const { settings } = await app.invoke('workspace_snapshot');
  await app.invoke('save_settings', { update: { settings: { ...settings, locale: 'it-IT', time_zone: 'Europe/Rome', undo_seconds: 5 }, ai_key: null, google_client_secret: null } });
  await app.page.reload();
  await app.page.locator('[data-compose-main]').waitFor();
  return app;
}

/** Google's page with the boxes of one service only ticked, for a step that starts without the permission of the others. */
const only = (...parts) => ({ grant: (scopes) => scopes.filter((scope) => [...parts, 'userinfo.email'].some((part) => scope.includes(part))) });
export const MAIL = only('gmail.modify');
export const CALENDAR = only('auth/calendar');
export const CONTACTS = only('auth/contacts');

export class LiveApp {
  constructor(google, session) {
    this.google = google;
    this.session = session;
  }
  get page() { return this.session.page; }
  get box() { return this.google.mailbox(ME); }
  invoke(command, args) { return this.session.invoke(command, args); }
  calendar(action, args) { return this.invoke('calendar_mcp', { action, args }); }

  /** Plays the person on Google's page: the browser the program opened is left alone. `back` is where that browser ends. */
  async approve(email = ME, choices) {
    const page = await until('the program waits on Google’s page', () => this.invoke('google_sign_in_page'));
    const back = this.google.oauth.consent(page, email, choices);
    await new Promise((resolve, reject) => http.get(back, (response) => response.resume().on('end', resolve)).on('error', reject));
    return Object.assign(new URL(page), { back });
  }

  /** The window of the reminders as the debugger of WebView2 lists it, and the other windows for a message. */
  async reminderTarget() {
    const open = await (await fetch(`http://127.0.0.1:${this.session.port}/json/list`)).json();
    return { target: open.find(({ url }) => url.endsWith('reminder.html')), open: open.map(({ type, url }) => `${type} ${url}`).join(', ') };
  }
  /** The window of the reminders, once the program has opened it. Only that window may call the commands of the reminders
   *  (capabilities/reminder.json), so they are read in it, as a person does. By a connection of its own: WebView2 can
   *  announce a window before it is a page, and the connection made at the start then leaves it out for good. */
  async reminders(timeout) {
    const target = await until('the window of the reminders', async () => {
      const { target, open } = await this.reminderTarget();
      if (!target) throw new Error(`open: ${open}`);
      return target;
    }, { timeout });
    if (target.type === 'other') process.env.PW_CHROMIUM_ATTACH_TO_OTHER = '1';
    let browser;
    try {
      // Without the defaults of Playwright, that would change the main window too.
      browser = await chromium.connectOverCDP(`http://127.0.0.1:${this.session.port}`, { noDefaults: true });
      const page = await until('the page of the reminders', () => browser.contexts().flatMap((context) => context.pages()).find((one) => one.url().endsWith('reminder.html')));
      page.setDefaultTimeout(20000);
      // The window never takes the focus by itself: the keys reach it as after a click of the person.
      await (await page.context().newCDPSession(page)).send('Emulation.setFocusEmulationEnabled', { enabled: true });
      return { browser, page };
    } catch (error) {
      await browser?.close();
      throw error;
    } finally { delete process.env.PW_CHROMIUM_ATTACH_TO_OTHER; }
  }
  /** No reminder is left. The program looks every 15 s, and would open the window again for one. */
  async noReminders(page) {
    await until('the window of the reminders closes', () => page.isClosed(), { timeout: 40000 });
    await delay(17_000);
    const { target, open } = await this.reminderTarget();
    assert.ok(!target, `the window of the reminders is back: ${open}`);
  }

  // The places of the program.
  async place(name) {
    await this.page.locator('[data-slot="toolbar-tabs"]').getByRole('button', { name, exact: true }).click();
  }
  get sidebar() { return this.page.locator('[data-slot="sidebar"]'); }
  async folder(name) {
    if (!(await this.sidebar.getByRole('button', { name: /^Posta in arrivo/ }).count())) await this.place('Posta');
    await this.sidebar.getByRole('button', { name: new RegExp(`^${name}`) }).click();
  }
  /** Looks at one mailbox, or at all of them, from the chooser at the head of the sidebar. */
  async account(name) {
    await this.sidebar.getByRole('button', { name: /^Account · / }).click();
    await this.page.getByRole('menuitemradio', { name }).click();
  }
  async section(name) {
    if (!(await this.page.getByRole('heading', { name: 'Impostazioni', exact: true }).count())) await this.sidebar.getByRole('button', { name: 'Impostazioni', exact: true }).click();
    // «Account · Tutti gli account» is the chooser at the head, not the section.
    await this.sidebar.getByRole('button', { name: new RegExp(`^${name}(?! ·)`) }).click();
  }
  /** Impostazioni → Account: «Aggiungi account», then the kind of account by how its row starts. */
  async addAccount(kind) {
    await this.section('Account');
    await this.button('Aggiungi account').click();
    await this.button(new RegExp(`^${kind}`), this.page.getByRole('dialog', { name: 'Aggiungi un account' })).click();
  }
  /** Impostazioni → Account: the command of a mailbox, from the menu at the end of its row. */
  async mailboxMenu(email, command) {
    await this.section('Account');
    await this.button(`Azioni per ${email}`).click();
    return this.page.getByRole('menuitem', { name: command }).or(this.page.getByRole('menuitemcheckbox', { name: command }));
  }
  /** The rows that are there, not the drawing of one on its way out. */
  row(subject) { return this.page.locator('.mail-row:not([data-slot="item-exit"] *)').filter({ hasText: subject }); }
  async open(subject) {
    await this.row(subject).first().locator('[data-mail-open]').click();
    await this.page.getByRole('heading', { name: subject }).first().waitFor();
  }
  get reader() { return this.page.getByRole('region', { name: 'Pannello di lettura' }); }
  get composer() { return this.page.getByRole('tabpanel').filter({ visible: true }); }
  get notices() { return this.page.getByRole('region', { name: 'Azioni recenti sulle email' }); }
  /** What failed, and what waits for another attempt, stands in the page; the notices above float while they count down. */
  get unfinished() { return this.page.getByRole('region', { name: 'Azioni non completate' }); }
  /** A command of the message being read, from its bar or from «Altre azioni». */
  async command(name) {
    const inBar = this.button(name, this.reader).first();
    if (await inBar.isVisible()) return inBar.click();
    await this.button('Altre azioni sul messaggio', this.reader).click();
    await this.page.getByRole('menuitem', { name, exact: true }).or(this.page.getByRole('menuitemcheckbox', { name, exact: true })).click();
  }
  // The recipient input takes focus again on the next frame. Wait before writing in another field.
  async waitForDraftFocus() {
    await until('the caret is in the draft', () => this.composer.evaluate((panel) => panel.contains(document.activeElement) && document.activeElement.matches('input, textarea, [contenteditable="true"]')));
    await this.page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
  }
  /** A new message, filled in and left open. */
  async write({ to, cc, bcc, subject, body }) {
    await this.page.locator('[data-compose-main]').click();
    // The draft that was open is on the screen until the new one takes its place.
    await until('the new message is open', async () => !(await this.field('Oggetto', this.composer).inputValue({ timeout: 1000 })));
    if (!to) await this.waitForDraftFocus();
    const to_ = this.composer.getByRole('combobox', { name: 'A', exact: true });
    if (to) await to_.fill(to);
    for (const [name, value] of [['Cc', cc], ['Ccn', bcc]]) {
      if (!value) continue;
      await this.button(name, this.composer).click();
      await this.composer.getByRole('combobox', { name, exact: true }).fill(value);
    }
    if (subject) await this.field('Oggetto', this.composer).fill(subject);
    if (body) await this.field('Corpo del messaggio', this.composer).fill(body);
  }
  async send() { await this.button('Invia', this.composer).click(); }
  /** What Google received from the program with this subject, once the time to undo is over. */
  sent(subject, timeout = 30000) {
    return until(`Google receives «${subject}»`, () => this.google.outbox.find((mail) => words(mail.message.mime.get('subject')) === subject), { timeout });
  }
  /** What is in the clipboard of Windows: the page itself may not read it. */
  async clipboard() {
    const { stdout } = await promisify(execFile)('pwsh', ['-NoProfile', '-Command', '[Console]::OutputEncoding = [Text.Encoding]::UTF8; Get-Clipboard -Raw']);
    return stdout.trim();
  }
  button(name, scope = this.page) { return scope.getByRole('button', { name, exact: typeof name === 'string' }); }
  field(name, scope = this.page) { return scope.getByRole('textbox', { name, exact: true }); }
  async choose(select, option, scope = this.page) {
    await scope.getByRole('combobox', { name: select, exact: true }).click();
    await this.page.getByRole('option', { name: option }).first().click();
  }

  /** Whatever a step left open is closed, so that the next one starts from the inbox. */
  async settle() {
    const press = async (button) => { if (await button.isVisible().catch(() => false)) await button.click({ timeout: 2000 }).catch(() => {}); };
    for (let i = 0; i < 4; i++) {
      await this.page.keyboard.press('Escape').catch(() => {});
      await delay(100); // The question that Escape opens is answered now: another Escape would only close it.
      for (const name of [/^Chiudi la notifica/, 'Scarta modifiche', 'Riprendi la bozza', 'Annulla modifiche', 'Scarta', 'Annulla selezione']) await press(this.button(name).first());
    }
    if (await this.page.locator('[role="dialog"], [role="alertdialog"]').filter({ visible: true }).count().catch(() => 0)) {
      await this.page.reload();
      await this.page.locator('[data-compose-main]').waitFor();
    }
    await this.folder('Posta in arrivo').catch(() => {});
  }
  /** `closed()` is what happens while Qamille is closed. */
  async restart(closed) {
    // As a person does it: the X, and the program finishes what it was doing (up to 10 s of actions still to undo).
    const { child, page } = this.session;
    await this.invoke('close_to_tray_set', { on: false });
    await page.evaluate(() => window.__TAURI_INTERNALS__.invoke('plugin:window|close', { label: 'main' })).catch(() => {});
    await until('Qamille quits', () => child.exitCode !== null, { timeout: 60000 });
    await closed?.();
    this.session = await this.session.relaunch();
  }
  async stop() {
    await this.session.stop();
    await this.google.stop();
  }
  async evidence(name) {
    await this.page.screenshot({ path: path.join(out, `${name}.png`) }).catch(() => {});
    const tree = await this.page.locator('body').ariaSnapshot({ timeout: 3000 }).catch(() => '');
    // A Windows dialog is neither in the picture nor in the tree.
    const { stdout: windows } = await promisify(execFile)('pwsh', ['-NoProfile', '-File', path.join(import.meta.dirname, 'win-windows.ps1'), 'windows', String(this.session.child.pid)]).catch((error) => ({ stdout: error.message }));
    const native = await fs.readFile(path.join(this.session.data, 'native.log'), 'utf8').catch(() => '');
    // The native log limits a failure to 500 characters. Keep the React stack in the test evidence.
    const react = this.session.consoleProblems.filter((line) => line.includes('Minified React error')).slice(-2);
    if (react.length) console.log(react.map((line) => line.slice(0, 3000)).join('\n'));
    await fs.writeFile(path.join(out, `${name}.txt`), `${tree}\n\n--- windows\n${windows.trim()}\n\n--- native.log\n${native.slice(-4000)}\n\n--- IMAP\n${this.google.imapLog.slice(-60).join('\n')}\n\n--- HTTPS\n${this.google.requests.slice(-40).map((r) => `${r.status} ${r.method} ${r.host}${r.path}?${r.query}`).join('\n')}\n\n--- problems\n${this.google.problems.join('\n')}\n\n--- output\n${this.session.output.slice(-4000)}`);
  }
}
export { assert };
