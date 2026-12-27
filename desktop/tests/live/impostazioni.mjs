// Every section of the settings: what is saved is read back from the program, and used where it counts.
// The accounts and Google's sign-in are in accesso.mjs, the address books in contatti.mjs, the providers in assistente.mjs.
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { compose } from '../support/fake-google/index.mjs';
import { decoded, leaves, text, words } from '../support/fake-google/mime.mjs';
import { assert, FRIEND, MAIL, ME, OTHER, until } from '../support/live-app.mjs';
import { freePort } from '../support/native-app.mjs';
import { ALBA, BRUNO, pdf } from './dati.mjs';
import { answering } from './posta.mjs';

const THIRD = 'viola.prova@example.invalid';
const snapshot = (app) => app.invoke('workspace_snapshot');
const settings = async (app) => (await snapshot(app)).settings;
const account = async (app, email) => (await snapshot(app)).accounts.find((a) => a.email === email);
const content = (app) => app.page.locator('.settings-content');
const dialog = (app, name) => app.page.getByRole('dialog', { name }).or(app.page.getByRole('alertdialog', { name }));
const note = (app, says) => app.page.locator('[data-slot="note"]').filter({ hasText: says });
const part = (app, name) => app.page.locator('[data-slot="section"]').filter({ has: app.page.getByRole('heading', { name, exact: true }) }).last();
const toggle = (app, name, scope = app.page) => scope.getByRole('switch', { name }).first();
const reload = async (app) => {
  await app.page.reload();
  await app.page.locator('[data-compose-main]').waitFor();
};
const save = async (app, button = 'Salva modifiche') => {
  await app.button(button).click();
  await until('saved', async () => await app.button(button).isDisabled());
};
/** The notices stand over the bottom of the page, and an error stays until it is closed. */
const closeNotices = async (app) => {
  const close = app.button(/^Chiudi la notifica/).first();
  for (let i = 0; i < 10 && await close.isVisible(); i++) await close.click({ timeout: 2000 }).catch(() => {});
};
/** Opens the section anew: what it shows is read again. */
const reopen = async (app, name) => {
  await app.section(name === 'Generali' ? 'Riunioni' : 'Generali');
  await app.section(name);
};
/** Turns a switch or a checkbox on or off as the keyboard does. */
async function turn(control, wanted) {
  await until('the control answers', () => control.isEnabled());
  if ((await control.isChecked()) !== wanted) await control.press('Space');
  await until(`the control is ${wanted ? 'on' : 'off'}`, async () => (await control.isChecked()) === wanted);
}
/** Turns a switch over, checks the program agrees each time, and puts it back. */
async function flips(app, name, read, scope) {
  const before = await read();
  for (const wanted of [!before, before]) {
    await turn(toggle(app, name, scope), wanted);
    await until(`${name}: ${wanted}`, async () => (await read()) === wanted);
  }
}
/** «Sincronizza tra i miei computer» of one mailbox, in the menu of its row. */
async function shares(app, email, wanted) {
  await reopen(app, 'Account');
  const read = async () => {
    const [{ id }, { mailboxes }] = [await account(app, email), await app.invoke('sync_status')];
    return mailboxes.find((one) => one.account_id === id)?.enabled ?? true;
  };
  if (await read() === wanted) return;
  const item = await app.mailboxMenu(email, 'Sincronizza tra i miei computer');
  await until('the menu shows how it stands', async () => (await item.getAttribute('aria-checked')) === String(!wanted));
  await item.click();
  await until(`${email} is ${wanted ? 'shared' : 'only here'}`, async () => (await read()) === wanted);
}
/** The settings go back as they were, also when the step fails halfway. */
const restoring = (work) => async (app) => {
  const before = await settings(app);
  try { await work(app, before); } finally {
    if (JSON.stringify(await settings(app)) !== JSON.stringify(before)) {
      await app.invoke('save_settings', { update: { settings: before, ai_key: null, google_client_secret: null } });
      await reload(app);
    }
  }
};
/** Each area runs on a computer of its own, where the second mailbox may still be to connect. */
const studio = async (app) => {
  if (!(await account(app, OTHER))) {
    await app.invoke('connect_password', { name: 'Studio', email: OTHER, password: 'abcdefghijklmnop' });
    await reload(app);
  }
  return account(app, OTHER);
};
const receive = async (app, subject, more = {}) => {
  app.box.add(compose({ from: BRUNO, to: ALBA, subject, body: `Testo di «${subject}».`, ...more }));
  await app.button('Sincronizza posta').click();
  await app.row(subject).first().waitFor({ timeout: 60000 });
};
/** The first thing the program asked for in the place of `answering`. */
const first = (asked) => until('the program asks', async () => (await asked())[0]);
const zone = async (app, id) => {
  await app.page.getByRole('combobox', { name: 'Fuso orario' }).or(app.button(/Fuso orario/)).first().click();
  await app.page.getByPlaceholder('Cerca una città o un fuso').fill(id);
  await app.page.getByRole('option', { name: new RegExp(id) }).first().click();
};

// Signatures and senders.
const stored = async (app, name) => (await snapshot(app)).signatures.find((s) => s.name === name);
const editing = (app) => dialog(app, 'Modifica firma');
const editSignature = async (app, name) => {
  await app.section('Firme e alias');
  await app.page.getByRole('list', { name: 'Firme', exact: true }).getByRole('button', { name: new RegExp(`^(?!Elimina).*${name}`) }).click();
  await app.field('Testo della firma', editing(app)).waitFor();
};
/** Opens the row of a sender, lets `change` fill the dialog and saves it. */
const sender = async (app, email, change) => {
  await app.section('Firme e alias');
  await app.choose('Account', new RegExp(ME), content(app));
  await app.page.getByRole('list', { name: 'Mittenti' }).getByRole('button', { name: new RegExp(`^(?!Rimuovi).*${email}`) }).click();
  const box = dialog(app, 'Modifica mittente');
  await change(box);
  await app.button('Salva mittente', box).click();
  await box.waitFor({ state: 'hidden' });
};
const signed = (app) => app.composer.getByRole('combobox', { name: 'Firma', exact: true }).filter({ hasText: 'Studio' }).waitFor();

/** One more mailbox, for what cannot be tried on the other two. */
function viola(app) {
  if (app.google.mailbox(THIRD)) return;
  app.google.addPerson(THIRD, 'Viola Prova');
  app.google.mailbox(THIRD).add(compose({ from: BRUNO, to: THIRD, subject: 'Per Viola', body: 'Terza casella.' }));
}
const withViola = async (app, work) => {
  viola(app);
  try {
    if (!(await account(app, THIRD))) {
      const [connection] = await Promise.all([app.invoke('connect_google', { loginHint: THIRD }), app.approve(THIRD, MAIL)]);
      assert.ok(connection);
    }
    await work();
  } finally {
    const { id } = (await account(app, THIRD)) ?? {};
    if (id) await app.invoke('account_remove', { accountId: id });
    server.forget(THIRD);
  }
};

// A Qamille server in this process: the account, the devices, the synchronized mailboxes and the vectors, as docs/ and
// app/src/infrastructure/{server_account,sync_http,http_compute}.rs ask for them. Its flags make it fail.
const SERVER = 'http://127.0.0.1:8787'; // where «Server su questo PC (Docker)» looks
const VECTOR = Array.from({ length: 256 }, (_, i) => (i % 2 ? 0.0625 : -0.0625));
const device = (name) => ({ id: crypto.randomUUID(), key: crypto.randomBytes(24).toString('hex'), name, created_at: '2026-12-01T09:00:00Z', last_seen_at: '2026-12-01T09:00:00Z' });
const server = {
  password: 'le tegole del tetto 26', temporary: false, most: 9, code: '', gone: false,
  devices: [], items: new Map(), version: 0, seen: [],
  stranger: false, api: 1, unreadable: false, model: 'embeddinggemma-2',
  billing: undefined, subscription: null, checkout: 'open',
  llm: { model: 'prova', models: ['prova'], external: true, label: 'Fornitore di prova', consent_id: 'a'.repeat(64), context_tokens: 8192 },
  other: '',
  async start() {
    if (this.other) return;
    const listen = (port) => new Promise((resolve, reject) => {
      const one = http.createServer(async (request, response) => {
        const chunks = [];
        for await (const chunk of request) chunks.push(chunk);
        const raw = Buffer.concat(chunks).toString('latin1');
        const url = new URL(request.url, SERVER);
        const route = `${request.method} ${url.pathname}`;
        this.seen.push({ route, raw });
        const json = /json/.test(request.headers['content-type'] ?? '') && raw ? JSON.parse(Buffer.concat(chunks)) : {};
        const [status, body] = this.answer(route, json, raw, url.searchParams, request.headers.authorization?.replace('Bearer ', ''));
        response.writeHead(status, { 'content-type': typeof body === 'string' ? 'text/html' : 'application/json' });
        response.end(typeof body === 'string' ? body : JSON.stringify(body));
      });
      one.once('error', reject);
      one.listen(port, '127.0.0.1', () => { one.unref(); resolve(one.address().port); });
    });
    await listen(8787);
    this.other = `http://127.0.0.1:${await listen(0)}`;
  },
  asked(route) { return this.seen.filter((one) => one.route === route); },
  holds(email) { return [...this.items.values()].some((one) => !one.deleted && one.item.account.email === email); },
  /** Another computer of the person took this mailbox away. */
  remove(email) { for (const one of this.items.values()) if (!one.deleted && one.item.account.email === email) Object.assign(one, { deleted: true, item: null, version: ++this.version }); },
  forget(email) { for (const [id, one] of this.items) if (one.item?.account.email === email) this.items.delete(id); },
  answer(route, body, raw, query, key) {
    const no = (status, code, more) => [status, { error: { code, message: code, ...more } }];
    const known = !this.gone && ['alba', ME].includes(body.identifier) && [body.password, body.temporary_password].includes(this.password);
    const enter = () => {
      if (this.devices.length >= this.most) return no(409, 'device_limit', { devices: this.devices });
      const one = device(body.device_name);
      this.devices.push(one);
      return [200, { user_id: 'u-1', username: 'alba', device_id: one.id, device_key: one.key }];
    };
    if (route === 'GET /v1/info') return this.stranger ? [200, '<!doctype html>Un altro sito'] : [200, { version: '1.0.0', api: this.api, signup: false, password_reset: true, edition: 'self_hosted', login_providers: [], llm: this.llm, sync: { available: true }, billing: this.billing }];
    if (route === 'POST /v1/login') return !known ? no(401, 'invalid_credentials') : this.temporary && this.devices.length < this.most ? no(403, 'password_change_required') : enter();
    if (route === 'POST /v1/login/password') {
      if (!known) return no(401, 'invalid_credentials');
      Object.assign(this, { password: body.new_password, temporary: false });
      return enter();
    }
    if (route === 'POST /v1/login/disable-device') {
      if (!known) return no(401, 'invalid_credentials');
      this.devices = this.devices.filter((one) => one.id !== body.device_id);
      return [200, {}];
    }
    if (route === 'POST /v1/password-reset') { this.code = body.email === ME ? '482913' : ''; return [202, {}]; }
    if (route === 'POST /v1/password-reset/confirm') {
      if (body.email !== ME || body.code !== this.code) return no(400, 'invalid_code');
      this.password = body.new_password;
      return [200, {}];
    }
    const mine = this.devices.find((one) => one.key === key);
    if (route === 'GET /health') return [200, { version: '1.0.0', ...(mine ? { models: [{ id: this.model, state: 'ready' }], embedding: { model: this.model, dimensions: 256, quantization: 'q4f16' } } : {}) }];
    if (!mine) return no(401, 'unauthorized');
    const id = route.match(/^\w+ \/v1\/sync\/items\/(\w+)$/)?.[1];
    if (id) {
      const held = this.items.get(id);
      if (route.startsWith('PUT')) {
        if ((held?.version ?? 0) !== body.base_version) return no(409, 'sync_conflict', { current: held ?? null });
        this.items.set(id, { id, version: ++this.version, deleted: false, item: body.item });
        return [200, { version: this.version }];
      }
      if (!held || held.deleted) return no(404, 'not_found');
      if (query.has('base_version') && Number(query.get('base_version')) !== held.version) return no(409, 'sync_conflict', { current: held });
      Object.assign(held, { deleted: true, item: null, version: ++this.version });
      return [200, {}];
    }
    if (route.startsWith('DELETE /v1/account/devices/')) { this.devices = this.devices.filter((one) => !route.endsWith(one.id)); return [200, {}]; }
    switch (route) {
      case 'GET /v1/sync/items': return [200, { version: this.version, epoch: 1, items: [...this.items.values()].filter((one) => one.version > Number(query.get('since'))) }];
      case 'GET /v1/account': return [200, { user_id: 'u-1', username: 'alba', email: ME, has_password: true, identities: [], billing_enabled: !!this.billing, subscription: this.subscription }];
      case 'GET /v1/billing/checkout/pagamento-1': return [200, { id: 'pagamento-1', status: this.checkout, plan_id: 'mese' }];
      case 'GET /v1/account/devices': return [200, { devices: this.devices.map(({ key: _, ...one }) => ({ ...one, current: one.id === mine.id })) }];
      case 'DELETE /v1/devices/self': this.devices = this.devices.filter((one) => one !== mine); return [200, {}];
      case 'PUT /v1/account/password':
        if (body.current_password !== this.password) return no(403, 'invalid_credentials');
        this.password = body.new_password;
        if (body.sign_out_other_devices) this.devices = [mine];
        return [200, {}];
      case 'DELETE /v1/account':
        if (body.password !== this.password) return no(403, 'invalid_credentials');
        Object.assign(this, { gone: true, devices: [] });
        this.items.clear();
        return [200, {}];
      case 'POST /v1/embeddings': return [200, { data: body.input.map((_, index) => ({ index, embedding: VECTOR })) }];
      case 'POST /qamille/v1/chunks': return [200, { chunks: [body.text] }];
      case 'POST /qamille/v1/embeddings/image': return [200, { embedding: VECTOR }];
      case 'POST /qamille/v1/extract': return this.unreadable && raw.includes('illeggibile') ? no(422, 'document_unreadable') : [200, { text: 'Testo del documento' }];
      case 'POST /v1/audio/transcriptions': return [200, { segments: [] }];
      default: return no(404, 'not_found');
    }
  },
};
const status = (app) => app.invoke('server_status');
const form = (app) => app.page.getByRole('region', { name: 'Collegamento al server' });
/** The steps on the server work alone too: whoever finds no session makes one. */
const connected = async (app) => {
  await server.start();
  if ((await status(app)).connected) return;
  Object.assign(server, { gone: false, temporary: false, most: 9 });
  const { info } = await app.invoke('server_probe', { url: SERVER });
  await app.invoke('server_record_consent', { url: SERVER, shown: info });
  await app.invoke('server_connect', { url: SERVER, identifier: 'alba', password: server.password, deviceName: 'Banco di prova' });
  await reload(app);
};
const signIn = async (app, password = server.password) => {
  await app.field('Username o email', form(app)).fill('alba');
  await form(app).getByLabel('Password', { exact: true }).fill(password);
  await app.button('Accedi', form(app)).click();
};

export default [
  ['Generali: «Il tuo nome» entra nei messaggi che partono, mai la parola «You»', restoring(async (app, before) => {
    const from = async (subject) => {
      await app.write({ to: FRIEND, subject, body: 'Eccomi' });
      await app.send();
      return words((await app.sent(subject)).message.mime.get('from'));
    };
    const unnamed = before.user_name === 'You';
    if (unnamed) assert.doesNotMatch(await from('Senza aver scelto un nome'), /You/);
    await app.section('Generali');
    if (unnamed) assert.equal(await app.field('Il tuo nome').inputValue(), '');
    await app.field('Il tuo nome').fill('Alba Però');
    await save(app);
    assert.equal((await settings(app)).user_name, 'Alba Però');
    await app.folder('Posta in arrivo');
    assert.match(await from('Con il nome nuovo'), /^"?Alba Però"? </);
  })],
  ['Generali: «Annulla modifiche» rimette ciò che c’era', async (app) => {
    await app.section('Generali');
    const name = app.field('Il tuo nome');
    const before = await name.inputValue();
    await name.fill('Un altro nome');
    await app.button('Annulla modifiche').click();
    await until('the name is back', async () => (await name.inputValue()) === before);
    assert.ok(await app.button('Salva modifiche').isDisabled());
  }],
  ['Generali: «Tempo per annullare», «Fuso orario», «Formato regionale», «Organizza la posta in arrivo», «Suggerisci etichette», «Blocca immagini remote» e «Rimuovi parametri pubblicitari»', restoring(async (app, before) => {
    const kept = ({ undo_seconds, time_zone, locale, auto_classify, auto_tag, block_remote_images, strip_link_tracking }) => [undo_seconds, time_zone, locale, auto_classify, auto_tag, block_remote_images, strip_link_tracking];
    const time = app.page.locator('.mail-row time').first();
    const inRome = await time.textContent();
    await app.section('Generali');
    await app.choose('Lingua', /^Automatica/);
    await app.choose('Tempo per annullare', '10 secondi');
    await zone(app, 'Asia/Tokyo');
    await app.choose('Formato regionale', 'en-GB');
    await turn(toggle(app, 'Organizza la posta in arrivo'), !before.auto_classify);
    await turn(toggle(app, 'Suggerisci etichette'), !before.auto_tag);
    await turn(toggle(app, 'Blocca immagini remote'), !before.block_remote_images);
    await turn(toggle(app, 'Rimuovi parametri pubblicitari'), !before.strip_link_tracking);
    await app.button('Salva modifiche').click();
    // The automatic language follows the format that was just saved.
    await app.page.getByRole('heading', { name: 'Settings', exact: true }).waitFor();
    await until('saved', () => app.button('Save changes').isDisabled());
    assert.deepEqual(kept(await settings(app)), [10, 'Asia/Tokyo', 'en-GB', !before.auto_classify, !before.auto_tag, !before.block_remote_images, !before.strip_link_tracking]);
    await app.choose('Language', 'Italiano');
    await app.page.getByRole('heading', { name: 'Impostazioni', exact: true }).waitFor();
    await app.folder('Posta in arrivo');
    await until('the rows show the time of Tokyo', async () => (await time.textContent()) !== inRome);
  })],
  ['Generali: «Lingua» cambia subito tutta l’interfaccia', async (app) => {
    const kept = () => app.page.evaluate(() => localStorage.getItem('qamille:ui-language'));
    await app.section('Generali');
    try {
      await app.choose('Lingua', 'English');
      await app.page.getByRole('heading', { name: 'Settings', exact: true }).waitFor();
      await app.sidebar.getByRole('button', { name: /^Local storage/ }).waitFor();
      assert.equal(await kept(), 'en');
      await app.choose('Language', 'Italiano');
      await app.page.getByRole('heading', { name: 'Impostazioni', exact: true }).waitFor();
    } finally {
      if ((await kept()) !== 'it') {
        await app.page.evaluate(() => localStorage.setItem('qamille:ui-language', 'it'));
        await reload(app);
      }
    }
  }],
  ['Generali: «Aspetto» scuro, chiaro e automatico, e «Attiva o disattiva l’aspetto scuro» nella barra del titolo', async (app) => {
    const is = (wanted) => until(`the page is ${wanted}`, async () => (await app.page.evaluate(() => document.documentElement.dataset.scheme)) === wanted);
    await app.section('Generali');
    try {
      await app.choose('Aspetto', 'Scuro');
      await is('dark');
      await app.choose('Aspetto', 'Chiaro');
      await is('light');
      await app.button('Attiva o disattiva l’aspetto scuro').click();
      await is('dark');
      await app.button('Attiva o disattiva l’aspetto scuro').click();
      await is('light');
      await app.page.emulateMedia({ colorScheme: 'dark' });
      await app.choose('Aspetto', /^Automatico/);
      await is('dark');
      await app.page.emulateMedia({ colorScheme: 'light' });
      await is('light');
    } finally {
      await app.page.emulateMedia({ colorScheme: null });
      await app.choose('Aspetto', /^Automatico/);
    }
  }],
  ['Generali: «Scorciatoie a un tasto» spegne e accende N, R ed E', async (app) => {
    const subject = 'Con i tasti';
    const compose_ = app.page.locator('[data-compose-main]');
    const set = async (on) => {
      await app.section('Generali');
      await turn(toggle(app, 'Scorciatoie a un tasto'), on);
      await until('the button says its key only when it works', async () => (await compose_.getAttribute('aria-keyshortcuts')) === (on ? 'N' : null));
      await app.folder('Posta in arrivo');
      await app.open(subject);
    };
    await receive(app, subject);
    try {
      await set(false);
      for (const key of ['n', 'r', 'e']) await app.page.keyboard.press(key);
    } finally { await set(true); }
    assert.equal(await app.field('Corpo del messaggio').count(), 0);
    assert.ok(app.box.one(subject).labels.has('\\Inbox'));
    await app.page.keyboard.press('e');
    await until('archived on Gmail', () => !app.box.one(subject).labels.has('\\Inbox'));
  }],
  ['Generali: area di notifica, «Avvia Qamille all’accesso a Windows» e ogni notifica di Windows', async (app) => {
    const prefs = () => app.invoke('notifications_get');
    const all = 'Notifiche di Windows';
    await app.section('Generali');
    await flips(app, 'Chiudendo la finestra, Qamille resta nell’area di notifica', () => app.invoke('close_to_tray_get'));
    await flips(app, /^Avvia Qamille all’accesso a Windows/, async () => (await app.invoke('autostart_status')).enabled);
    const { enabled } = await prefs();
    await flips(app, all, async () => (await prefs()).enabled);
    await turn(toggle(app, all), true);
    try {
      for (const [name, kind] of [['Posta nuova in Posta in arrivo', 'new_mail'], ['Invii programmati non riusciti', 'scheduled_send'], [/^Accessi da rinnovare/, 'sign_in']]) await flips(app, name, async () => (await prefs())[kind]);
    } finally { await turn(toggle(app, all), enabled); }
  }],
  ['Generali: «Usa Qamille per i link mailto», «Apri le app predefinite di Windows» e «Smetti» lo chiedono a Windows', async (app) => {
    // The real commands open the settings of Windows: only what is asked is seen here.
    const handler = await app.invoke('mail_handler_status');
    const registered = () => answering(app, 'mail_handler_status', { ...handler, supported: true, registered: true, installed: false }, async () => {
      await reopen(app, 'Generali');
      await app.button('Apri le app predefinite di Windows').waitFor();
    });
    for (const [name, command] of [['Apri le app predefinite di Windows', 'mail_handler_register'], ['Smetti di usare Qamille per i link mailto', 'mail_handler_unregister'], ['Usa Qamille per i link mailto', 'mail_handler_register']]) {
      if (!name.startsWith('Usa')) await registered();
      await answering(app, command, null, async (asked) => {
        await app.button(name).click();
        await first(asked);
        // The page then reads what Windows really has: nothing was written.
        await app.button('Usa Qamille per i link mailto').waitFor();
      });
    }
  }],
  ['Uscire dalle impostazioni con modifiche: «Continua a modificare», «Annulla modifiche» e «Salva»', restoring(async (app, { user_name }) => {
    const ask = dialog(app, 'Vuoi salvare le modifiche?');
    const name = app.field('Il tuo nome');
    const leave = async () => {
      await name.fill('Nome a metà');
      await app.place('Posta');
    };
    // The person's menu at the bottom of the sidebar opens them too.
    await app.page.locator('[data-slot="sidebar-account"]').getByRole('button').first().click();
    await app.page.getByRole('menuitem', { name: 'Impostazioni' }).click();
    await leave();
    await app.button('Continua a modificare', ask).click();
    await ask.waitFor({ state: 'hidden' });
    assert.equal(await name.inputValue(), 'Nome a metà');
    await leave();
    await app.button('Annulla modifiche', ask).click();
    await app.button(/^Posta in arrivo/, app.sidebar).waitFor();
    await app.section('Generali');
    assert.equal(await name.inputValue(), user_name === 'You' ? '' : user_name);
    await leave();
    await app.button('Salva', ask).click();
    await until('saved on the way out', async () => (await settings(app)).user_name === 'Nome a metà');
    await app.button(/^Posta in arrivo/, app.sidebar).waitFor();
  })],
  ['Archivio locale, Accesso agenti e Rubrica: ciò che non è salvato si chiede, uscendo e cambiando sezione', async (app) => {
    const ask = dialog(app, 'Vuoi salvare le modifiche?');
    const { id } = (await snapshot(app)).accounts[0];
    const over = async (name) => {
      const control = toggle(app, name);
      await until(`${name} answers`, () => control.isEnabled());
      await turn(control, !(await control.isChecked()));
    };
    const roles = app.page.getByLabel(/^Parti iniziali/);
    const old = (await app.invoke('contacts_settings')).roles.join(', ');
    for (const [name, change, read] of [
      ['Archivio locale', () => over('Tieni tutta la posta offline'), async () => (await app.invoke('get_account_storage', { accountId: id })).policy.keep_all_offline],
      ['Accesso agenti', () => over('Consenti elaborazione AI di messaggi e meeting'), async () => !!(await app.invoke('mcp_configuration')).config.profiles.default?.ai_execute],
      ['Rubrica', async () => { await app.page.getByRole('list', { name: 'Ordine delle rubriche' }).getByRole('listitem').first().waitFor(); await roles.fill((await roles.inputValue()) === old ? 'sportello, banco' : old); }, async () => (await app.invoke('contacts_settings')).roles.join(', ')],
    ]) {
      const before = await read();
      await app.section(name);
      await change();
      await app.place('Posta');
      await app.button('Continua a modificare', ask).click();
      await ask.waitFor({ state: 'hidden' });
      await app.section('Generali');
      await app.button('Annulla modifiche', ask).click();
      await app.field('Il tuo nome').waitFor();
      assert.deepEqual(await read(), before, `${name}: discarded`);
      for (const back of [false, true]) {
        await app.section(name);
        await change();
        await app.section('Generali');
        await app.button('Salva', ask).click();
        await app.field('Il tuo nome').waitFor();
        await until(`${name}: ${back ? 'as before' : 'saved'}`, async () => ((await read()) === before) === back);
      }
    }
  }],
  ['Colori e densità: ogni densità, colore, tono e movimento si applica e resta', async (app) => {
    const keys = ['qamille:look', 'qamille:motion'];
    const read = (key) => app.page.evaluate((key) => JSON.parse(localStorage.getItem(key)), key);
    const before = await app.page.evaluate((keys) => keys.map((key) => localStorage.getItem(key)), keys);
    const painted = () => app.page.evaluate(() => document.documentElement.getAttribute('style'));
    const radio = (name) => app.page.getByRole('radio', { name: new RegExp(`^${name}`) });
    /** Presses, then waits until the colours of the page and the kept choice are the new ones. */
    const paints = async (what, press, kept) => {
      const old = await painted();
      await press();
      await until(what, async () => kept(await read('qamille:look')) && (await painted()) !== old);
    };
    const moves = async (what, press, kept = () => true) => {
      const old = JSON.stringify(await read('qamille:motion'));
      await press();
      await until(what, async () => { const now = await read('qamille:motion'); return JSON.stringify(now) !== old && kept(now); });
    };
    await app.section('Colori e densità');
    // Those of the step before lie over the cards at the bottom, and would take the press.
    await closeNotices(app);
    try {
      for (const [name, id] of [['Ampia', 'large'], ['Normale', 'normal'], ['Compatta', 'compact']]) {
        await radio(name).click();
        await until(`the density ${id}`, async () => (await read('qamille:look')).density === id && (await app.page.evaluate(() => document.documentElement.dataset.density)) === id);
      }
      const swatches = await content(app).locator('[data-slot="radio-group-item"][data-color]').all();
      assert.ok(swatches.length > 5, `${swatches.length} colours`);
      for (const swatch of swatches) {
        const color = await swatch.getAttribute('data-color');
        await paints(`the colour ${color}`, () => swatch.click(), (look) => look.accent === color);
      }
      for (const [name, id] of [['Tenue', 'calm'], ['Vivace', 'vivid'], ['Equilibrato', 'balanced']]) await paints(`the tone ${id}`, () => radio(name).click(), (look) => look.tone === id);
      await paints('the colour of Qamille', () => app.button('Blu oceano di Qamille').click(), (look) => look.accent === null);

      await turn(toggle(app, 'Animazioni'), false);
      assert.equal((await read('qamille:motion')).enabled, false);
      await turn(toggle(app, 'Animazioni'), true);
      await app.button('Preset, curva e ritmo').click();
      for (const [name, id] of [['Minimo', 'quiet'], ['Calmo', 'calm'], ['Ricco', 'premium']]) await moves(`the preset ${id}`, () => radio(name).click(), (motion) => motion.settings.preset === id);
      for (const name of ['Rimbalzo', 'Uno dopo l\'altro', 'Assestamento', 'Rifiuto ampio', 'Si muove da solo', 'Segue il puntatore', 'Segnali da altrove']) await moves(name, () => toggle(app, name, content(app)).press('Space'));
      await moves('the curve', () => app.page.getByRole('radio', { name: 'ease-in-out', exact: true }).click({ force: true }), (motion) => motion.ease === 'ease-in-out');
      await moves('the curve of the preset', () => app.button('Ripristina', content(app)).click(), (motion) => motion.ease !== 'ease-in-out');
      await moves('the pace', () => app.page.getByRole('slider', { name: 'Ritmo' }).press('ArrowRight'));
      await app.button('Movimenti singoli').click();
      await moves('the speed of one movement', async () => { await app.page.getByRole('combobox', { name: 'Velocità: Pressione', exact: true }).click(); await app.page.getByRole('option', { name: 'Più lenta', exact: true }).click(); });
      await moves('one movement off', () => content(app).getByRole('switch', { name: 'Pressione', exact: true }).press('Space'));
    } finally {
      await app.page.evaluate(([keys, values]) => keys.forEach((key, i) => (values[i] === null ? localStorage.removeItem(key) : localStorage.setItem(key, values[i]))), [keys, before]);
      await reload(app);
    }
  }],

  ['Firme: «Nuova firma» diventa «Firma predefinita» della casella e parte con il messaggio', async (app) => {
    await app.section('Firme e alias');
    await app.button('Nuova firma').first().click();
    const box = dialog(app, 'Nuova firma');
    await box.getByLabel(/^Nome della firma/).fill('Studio');
    await app.field('Testo della firma', box).fill('Alba Neri, Studio Però');
    await app.button('Salva firma', box).click();
    await box.waitFor({ state: 'hidden' });
    const { id } = await stored(app, 'Studio');
    await sender(app, ME, (mine) => app.choose('Firma predefinita', 'Studio', mine));
    assert.deepEqual((await account(app, ME)).signature, { Id: id });
    await app.folder('Posta in arrivo');
    await app.write({ to: FRIEND, subject: 'Con la firma' });
    await signed(app);
    await app.send();
    assert.match(text((await app.sent('Con la firma')).message.mime), /Alba Neri, Studio Però/);
  }],
  ['Firme: ogni pulsante di «Modifica firma», «HTML» e «Affiancata» finiscono nella firma salvata', async (app) => {
    await editSignature(app, 'Studio');
    const box = editing(app);
    const body = app.field('Testo della firma', box);
    const bar = box.getByRole('toolbar', { name: 'Formattazione del testo' });
    const view = (name) => box.getByRole('group', { name: 'Vista della firma' }).getByText(name, { exact: true }).click();
    const press = (name) => app.button(name, bar).click();
    const pick = async (menu, name) => {
      await press(menu);
      await app.page.getByRole('menuitemradio', { name, exact: true }).click();
    };
    await body.getByText('Alba Neri, Studio Però').click({ clickCount: 3 });
    await press('Grassetto');
    await body.locator('strong').waitFor();
    await press('Annulla');
    await body.locator('strong').waitFor({ state: 'detached' });
    await press('Ripeti');
    await body.locator('strong').waitFor();
    await press('Corsivo');
    await press('Sottolineato');
    await pick('Carattere', 'Source Serif 4');
    await pick('Dimensione', '18 px');
    await pick('Allineamento', 'Allinea al centro');
    await press('Colore testo');
    await app.button('Rosso').click();
    await body.press('Control+End');
    await app.page.keyboard.press('Enter');
    await press('Collegamento');
    const link = dialog(app, 'Collegamento');
    await link.getByLabel(/^Indirizzo web/).fill('https://example.invalid/studio');
    await link.getByLabel(/^Testo visualizzato/).fill('Il sito');
    await app.button('Inserisci', link).click();
    await body.getByRole('link', { name: 'Il sito' }).waitFor();
    await press('Immagine');
    const image = dialog(app, 'Immagine');
    await image.getByLabel(/^URL immagine/).fill('https://example.invalid/logo.png');
    await image.getByLabel(/^Testo alternativo/).fill('Logo dello studio');
    await app.button('Inserisci', image).click();
    // No picture answers at that address: it is in the text, whatever is drawn in its place.
    await body.locator('img[alt="Logo dello studio"]').waitFor({ state: 'attached' });
    // The picture is still selected: the table goes after it, not in its place.
    await body.locator('p').last().click();
    await press('Tabella');
    await app.button('Tabella 2 × 2').click();
    await body.locator('table').waitFor();
    await view('HTML');
    const source = box.getByRole('textbox', { name: 'Sorgente HTML' });
    await source.fill(`${await source.inputValue()}<p>Dal sorgente</p>`);
    await view('Affiancata');
    await source.waitFor();
    await body.getByText('Dal sorgente').waitFor();
    await view('Grafica');
    await source.waitFor({ state: 'hidden' });
    await app.button('Salva firma', box).click();
    await box.waitFor({ state: 'hidden' });
    const { body: kept } = await stored(app, 'Studio');
    for (const part of [/<strong/, /<em/, /<u\b/, /Source Serif 4/, /font-size:\s*18px/, /text-align:\s*center/, /[^-]color:\s*(#|rgb)/, /href="https:\/\/example\.invalid\/studio"/, /src="https:\/\/example\.invalid\/logo\.png"/, /alt="Logo dello studio"/, /<table/, /Dal sorgente/]) assert.match(kept, part);
  }],
  ['Firme: «Rimuovi formato», poi «Annulla» chiede: «Continua a modificare» resta, «Scarta» non cambia la firma', async (app) => {
    const made = await stored(app, 'Studio');
    if (!made?.body.includes('<strong')) {
      await app.invoke('save_signature', { signature: { id: made?.id ?? 0, name: 'Studio', body: '<p><strong>Alba Neri, Studio Però</strong></p>', modified: made?.modified ?? 0, html: true } });
      await reload(app);
    }
    const before = (await stored(app, 'Studio')).body;
    await editSignature(app, 'Studio');
    const box = editing(app);
    const body = app.field('Testo della firma', box);
    const ask = dialog(app, 'Scartare le modifiche?');
    // «Annulla» of the bar undoes the text, the one at the bottom closes.
    const close = () => box.getByRole('button', { name: 'Annulla', exact: true }).last().click();
    await body.locator('strong').first().waitFor();
    await body.getByText('Alba Neri, Studio Però').click({ clickCount: 3 });
    await app.button('Rimuovi formato', box.getByRole('toolbar', { name: 'Formattazione del testo' })).click();
    await until('the bold is gone', async () => !(await body.locator('strong').count()));
    await close();
    await app.button('Continua a modificare', ask).click();
    await ask.waitFor({ state: 'hidden' });
    assert.equal(await body.locator('strong').count(), 0);
    await close();
    await app.button('Scarta', ask).click();
    await box.waitFor({ state: 'hidden' });
    assert.equal((await stored(app, 'Studio')).body, before);
  }],
  ['Firme: «In fondo alla conversazione» mette la firma dopo il messaggio citato', async (app) => {
    const place = (choice) => sender(app, ME, (box) => app.choose('Posizione della firma', choice, box));
    await receive(app, 'Da firmare in fondo');
    await place('In fondo alla conversazione');
    try {
      assert.equal((await account(app, ME)).signature_after_quote, true);
      await app.folder('Posta in arrivo');
      await app.open('Da firmare in fondo');
      await app.command('Rispondi');
      await signed(app);
      await app.field('Corpo del messaggio', app.composer).fill('Mia risposta');
      await app.send();
      const { message } = await app.sent('Re: Da firmare in fondo');
      const page = decoded(leaves(message.mime).find((part) => part.type === 'text/html')).toString('utf8');
      const at = ['Mia risposta', 'Testo di «Da firmare in fondo»', 'Alba Neri, Studio Però'].map((part) => page.indexOf(part));
      assert.ok(at[0] >= 0 && at[0] < at[1] && at[1] < at[2], `${at.join()} in ${page}`);
    } finally { await place('Dopo il mio testo'); }
    assert.equal(!!(await account(app, ME)).signature_after_quote, false);
  }],
  ['Alias: «Importa alias da Gmail» e invio con l’alias', async (app) => {
    app.box.aliases = [{ sendAsEmail: 'info@example.invalid', displayName: 'Sportello', verificationStatus: 'accepted' }];
    await app.section('Firme e alias');
    await app.choose('Account', new RegExp(ME), content(app));
    await app.button('Importa alias da Gmail').click();
    await app.page.getByRole('list', { name: 'Mittenti' }).getByText('info@example.invalid').first().waitFor();
    await app.folder('Posta in arrivo');
    await app.write({ to: FRIEND, subject: 'Dallo sportello', body: 'Con l’alias' });
    await app.choose('Da', /info@example\.invalid/, app.composer);
    await app.send();
    assert.match(words((await app.sent('Dallo sportello')).message.mime.get('from')), /Sportello.*info@example\.invalid/);
  }],
  ['Alias: «Aggiungi alias», «Modifica mittente» e «Rimuovi alias»', async (app) => {
    const email = 'assistenza@example.invalid';
    const aliases = async () => (await account(app, ME)).aliases;
    await app.section('Firme e alias');
    await app.choose('Account', new RegExp(ME), content(app));
    await app.button('Aggiungi alias').click();
    const box = dialog(app, 'Aggiungi alias');
    await box.getByLabel(/^Indirizzo alias/).fill(email);
    await app.field('Nome mittente', box).fill('Assistenza');
    await app.choose('Firma predefinita', 'Studio', box);
    assert.equal(await box.getByText('Qamille non può controllarlo').count(), 0);
    // Added in Gmail but not confirmed yet: a message sent with it would arrive from the main address.
    const listed = { sendAsEmail: email, verificationStatus: 'pending' };
    app.box.aliases = [...(app.box.aliases ?? []), listed];
    app.google.latency = 3000;
    try {
      await app.button('Salva mittente', box).click();
      await app.button('Controllo in Gmail…', box).waitFor();
    } finally { app.google.latency = 0; }
    await note(app, `Gmail non ha verificato ${email}`).waitFor();
    assert.ok(!(await aliases()).some((a) => a.email === email));
    listed.verificationStatus = 'accepted';
    await app.button('Salva mittente', box).click();
    await box.waitFor({ state: 'hidden' });
    const made = (await aliases()).find((a) => a.email === email);
    assert.deepEqual([made.name, made.signature_id], ['Assistenza', (await stored(app, 'Studio')).id]);
    await sender(app, email, (mine) => app.field('Nome mittente', mine).fill('Assistenza clienti'));
    await app.folder('Posta in arrivo');
    await app.write({ to: FRIEND, subject: 'Dall’assistenza', body: 'Con il nome nuovo' });
    await app.choose('Da', new RegExp(email), app.composer);
    await signed(app);
    await app.send();
    const { message } = await app.sent('Dall’assistenza');
    assert.match(words(message.mime.get('from')), /Assistenza clienti.*assistenza@example\.invalid/);
    assert.match(text(message.mime), /Alba Neri, Studio Però/);
    await app.section('Firme e alias');
    await app.choose('Account', new RegExp(ME), content(app));
    for (const one of [email, 'info@example.invalid']) {
      const ask = dialog(app, `Rimuovere ${one}?`);
      const held = (await aliases()).length;
      await app.button(`Rimuovi alias ${one}`).click();
      await app.button('Annulla', ask).click();
      await ask.waitFor({ state: 'hidden' });
      assert.equal((await aliases()).length, held);
      await app.button(`Rimuovi alias ${one}`).click();
      await app.button('Rimuovi alias', ask).click();
      await until(`${one} is gone`, async () => !(await aliases()).some((a) => a.email === one));
    }
    app.box.aliases = [];
  }],
  ['Alias con una password per le app: la pagina dice che Qamille non può controllarlo, e lo salva', async (app) => {
    const email = 'reception@example.invalid';
    await studio(app);
    const aliases = async () => (await account(app, OTHER)).aliases.map((a) => a.email);
    await app.section('Firme e alias');
    await app.choose('Account', new RegExp(OTHER), content(app));
    await app.button('Aggiungi alias').click();
    const box = dialog(app, 'Aggiungi alias');
    await box.getByText('Con una password per le app Qamille non può controllarlo').waitFor();
    await box.getByLabel(/^Indirizzo alias/).fill(email);
    await app.button('Salva mittente', box).click();
    await box.waitFor({ state: 'hidden' });
    assert.deepEqual(await aliases(), [email]);
    await app.button(`Rimuovi alias ${email}`).click();
    await app.button('Rimuovi alias', dialog(app, `Rimuovere ${email}?`)).click();
    await until('the alias is gone', async () => !(await aliases()).length);
  }],
  ['Firme: «Elimina firma» la toglie anche dall’indirizzo che la usava', async (app) => {
    const { id } = await stored(app, 'Studio');
    await app.section('Firme e alias');
    await app.button('Elimina firma Studio').click();
    await app.button('Elimina firma', dialog(app, 'Eliminare “Studio”?')).click();
    await until('no signature', async () => !(await stored(app, 'Studio')));
    assert.notDeepEqual((await account(app, ME)).signature, { Id: id });
    await sender(app, ME, (box) => app.choose('Firma predefinita', 'Ultima usata', box));
    assert.equal((await account(app, ME)).signature, 'MostRecent');
  }],

  ['Archivio locale: limite, archivio illimitato, copia offline e «Aggiorna lo stato dell\'archivio» di una casella', async (app) => {
    const { id } = await studio(app);
    const policy = async () => (await app.invoke('get_account_storage', { accountId: id })).policy;
    const before = await policy();
    const store = async (what, check) => {
      await app.button('Salva l\'archivio dell\'account').click();
      await until(what, async () => check(await policy()));
    };
    const limit = app.page.getByRole('spinbutton', { name: 'Limite dell\'archivio dell\'account in GB' });
    await app.section('Archivio locale');
    try {
      await app.choose('Account dell\'archivio', new RegExp(OTHER));
      await app.choose('Archivio locale', before.limit.mode === 'unlimited' ? 'Limitato' : 'Illimitato');
      if (before.limit.mode === 'unlimited') await limit.fill('9');
      await store('the other kind of limit', (now) => now.limit.mode !== before.limit.mode);
      await app.choose('Archivio locale', 'Limitato');
      await limit.fill('0');
      await app.page.getByText('Inserisci un limite maggiore di zero.').waitFor();
      assert.ok(await app.button('Salva l\'archivio dell\'account').isDisabled());
      await limit.fill('3');
      await turn(toggle(app, 'Tieni tutta la posta offline'), !before.keep_all_offline);
      await store('three GB', (now) => now.limit.max_bytes === 3e9 && now.keep_all_offline === !before.keep_all_offline);
      await app.invoke('update_account_storage', { accountId: id, policy: { ...before, limit: { mode: 'limited', max_bytes: 7e9 } }, confirmCleanup: true });
      await app.button('Aggiorna lo stato dell\'archivio').click();
      await app.page.getByText(/Limite di 7/).waitFor();
    } finally { await app.invoke('update_account_storage', { accountId: id, policy: before, confirmCleanup: true }); }
    // What the page still has to save is no longer what the program holds.
    await reload(app);
  }],
  ['Archivio locale: un limite più piccolo chiede prima, poi libera il computer e lascia Gmail com’è', async (app) => {
    const subject = 'Da alleggerire';
    const { id } = await studio(app);
    const usage = () => app.invoke('get_account_storage', { accountId: id });
    const change = (policy) => app.invoke('update_account_storage', { accountId: id, policy, confirmCleanup: true });
    const { policy: before } = await usage();
    app.google.mailbox(OTHER).add(compose({ from: BRUNO, to: OTHER, subject, body: 'Una riga lunga per occupare spazio.\n'.repeat(8000) }));
    await app.button('Sincronizza posta').click();
    await app.row(subject).first().waitFor({ timeout: 60000 });
    await app.open(subject);
    await app.reader.getByText('Una riga lunga per occupare spazio.').first().waitFor();
    await app.folder('Posta in arrivo');
    try {
      // What is read online leaves no copy here: the offline copy does, and it stays when offline is turned off, until
      // the space is needed. A sync that was already running still follows the settings of before.
      await change({ ...before, keep_all_offline: true });
      await until('the text is on this computer', async () => { await app.invoke('sync_mail'); return (await usage()).content_bytes > 100_000; }, { timeout: 60000 });
      await change(before);
      const full = await until('there is something to clear', async () => { const now = await usage(); return now.reclaimable_bytes > 100_000 && now; });
      // New content stops at 90% of the limit.
      const limit = Math.round((full.protected_bytes + full.reclaimable_bytes / 2) / 0.9);
      await app.section('Archivio locale');
      await app.choose('Account dell\'archivio', new RegExp(OTHER));
      await app.choose('Archivio locale', 'Limitato');
      await app.page.getByRole('spinbutton', { name: 'Limite dell\'archivio dell\'account in GB' }).fill((limit / 1e9).toFixed(9));
      const apply = app.button('Applica il limite e cancella le copie locali');
      await app.button('Salva l\'archivio dell\'account').click();
      await apply.waitFor();
      await app.button('Annulla').last().click();
      await apply.waitFor({ state: 'hidden' });
      assert.deepEqual((await usage()).policy, before);
      await app.button('Salva l\'archivio dell\'account').click();
      await apply.click();
      await until('the local copies are gone', async () => { const now = await usage(); return now.policy.limit.max_bytes === limit && now.used_bytes < full.used_bytes; });
      assert.ok(app.google.mailbox(OTHER).one(subject), 'the message left Gmail');
    } finally { await change(before); }
    await reload(app);
    await app.folder('Posta in arrivo');
    // The cleanup takes the message out of the list too: it comes back from Gmail, with its text.
    await until('the message is listed again', async () => { await app.invoke('sync_mail'); return app.row(subject).first().isVisible(); }, { timeout: 60000 });
    await app.open(subject);
    await app.reader.getByText('Una riga lunga per occupare spazio.').first().waitFor();
  }],
  ['Ricerca: «Pausa», «Riprendi» e «Includi Spam e Cestino» di ogni casella', async (app) => {
    const rows = () => app.invoke('indexing_status');
    await app.section('Ricerca');
    const all = await rows();
    assert.equal(all.length, (await snapshot(app)).accounts.length);
    for (const { account_id, account: name, history } of all) {
      const now = async () => (await rows()).find((row) => row.account_id === account_id);
      const box = part(app, name);
      const before = (await now()).progress.enabled;
      for (const wanted of [!before, before]) {
        await app.button(wanted ? 'Riprendi' : 'Pausa', box).click();
        await until(`the index of ${name} is ${wanted ? 'on' : 'paused'}`, async () => (await now()).progress.enabled === wanted);
      }
      if (history) await flips(app, 'Includi Spam e Cestino', async () => !!(await now()).include_spam_trash, box);
    }
  }],

  ['Accesso agenti: «Livello di accesso», e un profilo con le sue caselle, calendari e permessi', restoring(async (app) => {
    const read = async () => (await app.invoke('mcp_configuration')).config;
    const before = await read();
    const permissions = async () => {
      await app.button('Salva permessi assistenti').click();
      await until('saved', async () => !(await note(app, 'Usa «Salva permessi assistenti»').count()));
      return (await read()).profiles;
    };
    await app.section('Accesso agenti');
    try {
      await app.choose('Livello di accesso', 'Lettura, organizzazione e invio');
      await save(app);
      assert.equal((await settings(app)).mcp_access, 'Send');
      await app.choose('Livello di accesso', 'Solo lettura');
      await save(app);
      assert.equal((await settings(app)).mcp_access, 'ReadOnly');

      const access = before.profiles.default?.access;
      await app.choose('Permesso del profilo', access === 'ReadOnly' ? 'Invio e calendario remoto' : 'Solo lettura');
      await app.button('Scarta modifiche ai permessi').click();
      await note(app, 'Usa «Salva permessi assistenti»').waitFor({ state: 'hidden' });
      await app.choose('Permesso del profilo', access === 'ReadOnly' ? 'Invio e calendario remoto' : 'Solo lettura');
      assert.equal((await permissions()).default.access, access === 'ReadOnly' ? 'Send' : 'ReadOnly');

      const { id } = await account(app, ME);
      await app.field('Profilo assistente').fill('non va bene!');
      await note(app, 'Scegli un nome di 1–80 caratteri').waitFor();
      await app.field('Profilo assistente').fill('prova');
      await app.choose('Permesso del profilo', 'Organizzazione e bozze');
      await turn(toggle(app, 'Tutti gli account'), false);
      await turn(toggle(app, ME), true);
      await turn(toggle(app, 'Tutti i calendari'), false);
      await app.field('Calendari consentiti').fill('local\nprimary');
      await turn(toggle(app, 'Consenti elaborazione AI di messaggi e meeting'), true);
      await turn(toggle(app, 'Consenti eliminazione definitiva delle bozze'), true);
      assert.deepEqual((await permissions()).prova, { access: 'Triage', account_ids: [id], calendar_ids: ['local', 'primary'], ai_execute: true, permanent_delete: true });

      await app.button('Configurazione da copiare nel client MCP').click();
      const { client_config } = await app.invoke('mcp_configuration');
      const shown = app.page.getByText('"mcpServers"').last();
      await shown.waitFor();
      assert.deepEqual(JSON.parse(await shown.textContent()), client_config);
    } finally { await app.invoke('save_mcp_configuration', { config: before }); }
  })],
  ['Accesso agenti: «Avvia background» avvia davvero il processo', async (app) => {
    const running = async () => (await app.invoke('mcp_configuration')).worker_running;
    await app.section('Accesso agenti');
    await app.page.getByText('Processo in background fermo').waitFor();
    try {
      await app.button('Avvia background').click();
      await app.page.getByText('Processo in background attivo').waitFor();
      assert.ok(await running());
    } finally {
      const { pid } = JSON.parse(await fs.readFile(path.join(app.session.data, 'mcp-worker.json'), 'utf8').catch(() => '{}'));
      if (pid) process.kill(pid);
      await until('the worker is closed', async () => !(await running()));
    }
  }],
  ['Accesso agenti: «Controlla installazione» e «Installa» scrivono i file di ogni assistente', async (app) => {
    const pieces = ['Collegamento MCP', 'Skill Qamille'].map((name) => toggle(app, name));
    const review = (name) => app.button(`Controlla installazione ${name}`);
    await app.section('Accesso agenti');
    for (const piece of pieces) await turn(piece, false);
    await app.page.getByText('Seleziona almeno una voce da installare.').waitFor();
    assert.ok(await review('Codex').isDisabled());
    for (const piece of pieces) await turn(piece, true);
    for (const [name, id] of [['Codex', 'codex'], ['Claude Code', 'claude_code'], ['Claude Desktop', 'claude_desktop'], ['ChatGPT Work', 'chatgpt'], ['Claude Cowork', 'claude_cowork']]) {
      const row = app.page.getByRole('list', { name: 'Assistenti', exact: true }).locator(':scope > li').filter({ has: review(name) });
      const planned = row.locator('[data-slot="note"]').filter({ hasText: 'File previsti' });
      await review(name).click();
      await app.button('Annulla', planned).click();
      await planned.waitFor({ state: 'hidden' });
      await review(name).click();
      await app.button(/^(Installa|Prepara)/, planned).click();
      await row.locator('[data-slot="note"]').filter({ hasText: /Configurazione completata|Pronto da importare/ }).waitFor();
      await app.button('File salvati', row).click();
      const finish = app.button('Apri per completare', row);
      if (await finish.count()) await answering(app, 'assistant_installation_open', null, async (asked) => {
        await finish.click();
        assert.equal((await first(asked)).target, id);
      });
      const files = (await row.getByRole('listitem').allTextContents()).map((file) => file.trim()).filter((file) => path.isAbsolute(file));
      assert.ok(files.length, `${name}: no file`);
      for (const file of files) await fs.access(file);
      const now = (await app.invoke('assistant_installation_status')).targets.find((target) => target.id === id);
      assert.ok((now.mcp_installed || now.mcp_prepared) && (now.skill_installed || now.skill_prepared), `${name}: ${JSON.stringify(now)}`);
      if (now.mcp_installed && now.config_path) assert.match(await fs.readFile(now.config_path, 'utf8'), /qamille[^]*--mcp/i);
    }
  }],

  ['Una lettura non riuscita si dice, e «Riprova», «Ricarica permessi» e «Riprova il controllo» la rifanno', async (app) => {
    for (const [section, command, name, back] of [
      ['Archivio locale', 'get_account_storage', 'Riprova', () => app.button('Salva l\'archivio dell\'account')],
      ['Calcolo', 'server_status', 'Riprova', () => app.page.getByRole('combobox', { name: 'Calcolo', exact: true })],
      ['Accesso agenti', 'mcp_configuration', 'Ricarica permessi', () => app.field('Profilo assistente')],
      ['Accesso agenti', 'assistant_installation_status', 'Riprova il controllo', () => app.button('Controlla installazione Codex')],
    ]) {
      const again = app.button(name, content(app));
      await answering(app, command, { code: 'storage', message: 'Prova di errore' }, async () => {
        await reopen(app, section);
        await again.waitFor();
      }, { error: true });
      await again.click();
      await back().waitFor();
      await again.waitFor({ state: 'hidden' });
      await closeNotices(app);
    }
  }],
  ['Account: «Imposta una frase di trasferimento», «Cambia la frase» e «Rimuovi la frase»', async (app) => {
    const set = async () => (await app.invoke('vault_status')).transfer;
    const [phrase, again] = [/^Nuova frase di trasferimento/, /^Ripeti la frase/].map((name) => app.page.getByLabel(name));
    await app.section('Account');
    await app.button('Credenziali').click();
    await app.button('Imposta una frase di trasferimento').click();
    await app.button('Annulla', app.page.locator('form').filter({ has: phrase })).click();
    await phrase.waitFor({ state: 'hidden' });
    await app.button('Imposta una frase di trasferimento').click();
    await phrase.fill('corta');
    await again.fill('corta');
    assert.ok(await app.button('Salva la frase').isDisabled());
    await phrase.fill('una frase lunga di prova 2026');
    await again.fill('una frase diversa di prova');
    await app.button('Salva la frase').click();
    await app.page.getByText('Le due frasi non coincidono.').waitFor();
    assert.equal(await set(), false);
    await again.fill('una frase lunga di prova 2026');
    await app.button('Salva la frase').click();
    await until('the passphrase is set', set);
    await app.button('Cambia la frase').click();
    await phrase.fill('una seconda frase di prova');
    await again.fill('una seconda frase di prova');
    await app.button('Salva la frase').click();
    await phrase.waitFor({ state: 'hidden' });
    assert.equal(await set(), true);
    await app.button('Rimuovi la frase').click();
    await until('the passphrase is gone', async () => !(await set()));
    await app.button('Imposta una frase di trasferimento').waitFor();
  }],
  ['Account: un accesso Google che finisce fuori dalle impostazioni lo dice', async (app) => {
    viola(app);
    const waiting = dialog(app, 'Accedi con Google');
    const start = async () => {
      await app.addAccount('Google');
      await app.button('Nascondi', waiting).click();
      await waiting.waitFor({ state: 'hidden' });
      await app.folder('Posta in arrivo');
    };
    await start();
    await app.approve(THIRD, { deny: true });
    await app.page.getByText(/L'accesso è stato annullato nel browser/).first().waitFor();
    await closeNotices(app);
    await start();
    try {
      await app.approve(THIRD, MAIL);
      await app.page.getByText('Account Google collegato').first().waitFor({ timeout: 60000 });
      await app.row('Per Viola').first().waitFor({ timeout: 60000 });
    } finally {
      const { id } = (await account(app, THIRD)) ?? {};
      if (id) await app.invoke('account_remove', { accountId: id });
    }
  }],

  ['Calcolo › «Collegati a un server»: ogni indirizzo sbagliato dice perché, «Riprova» trova il server', async (app) => {
    await server.start();
    await app.section('Calcolo');
    const mode = app.page.getByRole('combobox', { name: 'Calcolo', exact: true });
    await mode.filter({ hasText: 'Nessun server' }).waitFor();
    await answering(app, 'open_link', null, async (asked) => {
      const guide = app.page.getByRole('link', { name: 'Server sul tuo PC con Docker' });
      await guide.click();
      assert.equal((await first(asked)).url, await guide.getAttribute('href'));
    });
    await app.choose('Calcolo', 'Un server Qamille');
    const said = (what) => form(app).getByRole('status').filter({ hasText: what }).waitFor();
    const address = app.field('Indirizzo del server', form(app));
    const next = app.button('Avanti', form(app));
    for (const [url, what] of [['calcolo', 'Scrivi un indirizzo come'], ['http://calcolo.example.invalid', 'L\'indirizzo deve iniziare con https://'], [`http://127.0.0.1:${await freePort()}`, 'Il server non risponde']]) {
      await address.fill(url);
      await said(what);
      assert.ok(await next.isDisabled(), url);
    }
    server.stranger = true;
    try {
      await address.fill(SERVER);
      await said('Non sembra un server Qamille');
      Object.assign(server, { stranger: false, api: 99 });
      await app.button('Riprova', form(app)).click();
      await said('Versione del server incompatibile');
      assert.ok(await next.isDisabled());
    } finally { Object.assign(server, { stranger: false, api: 1 }); }
    await app.button('Riprova', form(app)).click();
    await said('Server Qamille trovato (versione 1.0.0)');
    assert.ok(await next.isEnabled());
    await app.button('Autorità di certificazione personalizzata', form(app)).click();
    const pem = form(app).getByLabel('Certificato PEM della tua organizzazione');
    const wrong = note(app, /non contiene un certificato PEM/);
    await pem.fill('non è un certificato');
    await app.button('Usa questo certificato', form(app)).click();
    await wrong.waitFor();
    await pem.fill('');
    await app.button('Usa questo certificato', form(app)).click();
    await wrong.waitFor({ state: 'hidden' });
    await app.button('Annulla', form(app)).click();
    await form(app).waitFor({ state: 'hidden' });
    await mode.filter({ hasText: 'Nessun server' }).waitFor();
  }],
  ['Calcolo: consenso, «Password dimenticata?», troppi dispositivi, password provvisoria e accesso', async (app) => {
    await server.start();
    await app.section('Calcolo');
    await app.button('Collegati a un server').click();
    const box = form(app);
    const password = box.getByLabel('Password', { exact: true });
    await app.button('Server su questo PC (Docker)', box).click();
    await app.button('Avanti', box).click();
    await app.button('Acconsento, continua', box).click();
    await app.button('Password dimenticata?', box).click();
    assert.ok((await status(app)).consented_urls.includes(SERVER));
    await app.button('Indietro', box).click();
    await password.waitFor();
    await app.button('Password dimenticata?', box).click();
    await app.field('Email', box).fill(ME);
    await app.button('Mandami il codice', box).click();
    await app.field('Codice', box).fill(await until('the server writes a code', () => server.code));
    await box.getByLabel('Nuova password', { exact: true }).fill('una scala di legno 27');
    await app.button('Imposta la nuova password', box).click();
    await password.waitFor();
    assert.equal(server.password, 'una scala di legno 27');
    assert.equal(await app.field('Username o email', box).inputValue(), ME);

    server.devices = [device('Vecchio portatile'), device('Tablet')];
    Object.assign(server, { most: 2, temporary: true });
    await app.button('Cambia', box).click();
    await app.field('Nome di questo dispositivo', box).fill('Banco di prova');
    await signIn(app, 'non è questa');
    await box.getByText('Username, email o password non corretti.').waitFor();
    await signIn(app);
    await app.button('Disattiva', box.getByRole('list', { name: 'Dispositivi' }).getByRole('listitem').filter({ hasText: 'Tablet' })).click();
    await until('the tablet is out', () => !server.devices.some((one) => one.name === 'Tablet'));
    await signIn(app);
    const [fresh, repeat] = ['Nuova password', 'Ripeti la nuova password'].map((name) => box.getByLabel(name, { exact: true }));
    await fresh.fill('il cancello verde 28');
    await repeat.fill('il cancello rosso 28');
    await app.button('Cambia ed entra', box).click();
    await box.getByText('Le due password non coincidono.').waitFor();
    await repeat.fill('il cancello verde 28');
    await app.button('Cambia ed entra', box).click();
    await app.page.getByText('questo dispositivo', { exact: true }).waitFor();
    const { connected: is, url, compute_mode } = await status(app);
    assert.deepEqual([is, url, compute_mode, server.password], [true, SERVER, 'server', 'il cancello verde 28']);
    assert.ok(server.devices.some((one) => one.name === 'Banco di prova'));
    server.most = 9;
  }],
  ['Calcolo: «Nessun server» e «Un server Qamille», e Riunioni lo sa subito', async (app) => {
    await connected(app);
    for (const [choice, mode, help] of [['Nessun server', 'off', /Senza server le registrazioni/], ['Un server Qamille', 'server', /Trascrive il server indicato/]]) {
      await app.section('Calcolo');
      await app.choose('Calcolo', choice);
      await until(`the mode is ${mode}`, async () => (await status(app)).compute_mode === mode);
      // What the server does and whether it is on: never which models it has.
      if (mode === 'server') await content(app).getByText('Trascrizione delle riunioni', { exact: true }).waitFor();
      assert.equal(await content(app).getByText(/Whisper|Gemma/i).count(), 0);
      await app.section('Riunioni');
      await app.page.getByText(help).waitFor();
      // The server transcribes with its own model. Having no server is a choice, not an error.
      assert.equal(await app.page.getByRole('combobox', { name: 'Modello', exact: true }).count(), 0);
      assert.equal(await note(app, /collegato al server/i).count(), 0);
    }
  }],
  ['Riunioni: promemoria, «Microfono» e «Audio del computer» si salvano; senza audio non c’è nulla da eliminare', async (app) => {
    await restoring(async (app, before) => {
      await app.section('Riunioni');
      await app.button('Elimina l\'audio…').click();
      await app.page.getByText('Non c’è audio da eliminare.').first().waitFor();
      await turn(toggle(app, 'Promemoria riunioni'), !before.meeting_reminders);
      // A runner has no sound card: the system's default is then the only choice.
      const chosen = {};
      const devices = await app.invoke('meeting_devices');
      const options = app.page.getByRole('option');
      for (const [name, field, kinds] of [['Microfono', 'meeting_microphone', ['microphone', 'input']], ['Audio del computer', 'meeting_system_audio', ['system', 'output']]]) {
        const mine = devices.filter((one) => kinds.includes(one.kind));
        // The list before is still closing: its options are not this one's.
        await options.first().waitFor({ state: 'detached' });
        await app.page.getByRole('combobox', { name, exact: true }).click();
        await until(`${name}: the system's default and ${mine.length} devices`, async () => (await options.count()) === mine.length + 1);
        if (mine.length) {
          await options.last().click();
          chosen[field] = mine.at(-1).id;
        } else await app.page.keyboard.press('Escape');
      }
      await save(app);
      const now = await settings(app);
      assert.equal(now.meeting_reminders, !before.meeting_reminders);
      for (const [field, id] of Object.entries(chosen)) assert.equal(now[field], id, `${field} is not saved`);
    })(app);
  }],
  ['Calcolo: «Disattiva» un altro dispositivo e «Cambia password»', async (app) => {
    await connected(app);
    server.devices.push(device('Tablet'));
    await reopen(app, 'Calcolo');
    const has = (name) => server.devices.some((one) => one.name === name);
    const disable = app.button('Disattiva', content(app).getByRole('list', { name: 'Dispositivi' }).getByRole('listitem').filter({ hasText: 'Tablet' }));
    const ask = dialog(app, 'Disattivare «Tablet»?');
    await disable.click();
    await app.button('Annulla', ask).click();
    await ask.waitFor({ state: 'hidden' });
    assert.ok(has('Tablet'));
    const revoked = () => app.google.requests.filter((request) => request.path === '/revoke').length;
    const before = revoked();
    await disable.click();
    await turn(ask.getByRole('checkbox', { name: 'Revoca gli accessi alle caselle' }), false);
    await app.button('Disattiva', ask).click();
    await until('the tablet is out', () => !has('Tablet'));
    await disable.waitFor({ state: 'hidden' });
    assert.equal(revoked(), before);

    for (const [fresh, others] of [['la cassetta blu 29', true], ['la cassetta gialla 30', false]]) {
      server.devices.push(device('Portatile'));
      await content(app).getByLabel('Password attuale', { exact: true }).fill(server.password);
      await content(app).getByLabel('Nuova password', { exact: true }).fill(fresh);
      await turn(app.page.getByRole('checkbox', { name: 'Scollega gli altri dispositivi' }), others);
      await app.button('Cambia password', content(app)).click();
      await until('the password is the new one', () => server.password === fresh);
      assert.equal(has('Portatile'), !others);
    }
  }],
  ['Calcolo › Abbonamento: i piani, «Continua senza server», «Abbonati», «Smetti di aspettare», «Aggiorna» e la pagina di gestione', async (app) => {
    await connected(app);
    const state = (wanted) => app.page.locator(`[data-subscription="${wanted}"]`).waitFor();
    const meter = (used) => ({ used, limit: 100 });
    const subscription = (is) => ({
      status: is, entitled: is === 'active', plan_id: 'mese', plan_name: 'Mensile', provider: 'prova', current_period_end: '2027-01-31T00:00:00Z', cancel_at_period_end: false, manageable: true,
      usage: { period_start: '2026-12-01T00:00:00Z', renews_at: '2027-01-01T00:00:00Z', audio_minutes: meter(100), embedded_tokens: meter(1), llm_tokens: meter(1) },
    });
    const plan = (id, name, price_cents, most) => ({ id, name, interval: 'month', price_cents, currency: 'EUR', quotas: { audio_minutes: most, embedded_tokens: most, llm_tokens: most } });
    const mode = (wanted) => until(`the mode is ${wanted}`, async () => (await status(app)).compute_mode === wanted);
    const plans = app.page.getByRole('list', { name: 'Piani' });
    // The page of the payment would open in the browser: here it is only asked for.
    const subscribe = () => answering(app, 'server_start_checkout', { id: 'pagamento-1', url: 'https://example.invalid/paga', expires_at: '2027-01-01T00:00:00Z' }, async (asked) => {
      await app.button('Abbonati', plans.getByRole('listitem').filter({ hasText: 'Mensile' })).click();
      assert.equal((await first(asked)).planId, 'mese');
      await app.button('Smetti di aspettare').waitFor();
    });
    Object.assign(server, { stranger: true, billing: { provider: 'prova', test_mode: true, currency: 'EUR', trial_days: 0, plans: [plan('mese', 'Mensile', 900, 100), plan('grande', 'Grande', 1900, 1000)] } });
    try {
      await reopen(app, 'Calcolo');
      await state('none');
      const unread = note(app, 'I piani non si leggono dal server');
      await unread.waitFor();
      server.stranger = false;
      await app.button('Riprova', unread).click();
      await plans.waitFor();
      await app.button('Continua senza server').click();
      await mode('off');
      await subscribe();
      await app.button('Smetti di aspettare').click();
      await plans.waitFor();
      await subscribe();
      Object.assign(server, { checkout: 'completed', subscription: subscription('active') });
      await state('active');
      await mode('server');

      await answering(app, 'server_open_billing_portal', { id: 'gestione-1', url: 'https://example.invalid/gestisci', expires_at: '2027-01-01T00:00:00Z' }, async (asked) => {
        const opens = async (button, times) => {
          await button.click();
          await until('the page of the payments is asked for', async () => (await asked()).length === times);
        };
        await opens(app.button('Passa a un piano più grande'), 1);
        await opens(app.button('Gestisci abbonamento'), 2);
        await app.button('Elimina account', content(app)).click();
        const ask = dialog(app, 'Eliminare l\'account?');
        await opens(app.button('Gestisci abbonamento', ask), 3);
        await app.button('Annulla', ask).click();
      });
      server.subscription = subscription('canceled');
      await app.button('Aggiorna', content(app)).click();
      await state('canceled');
    } finally {
      Object.assign(server, { stranger: false, billing: undefined, subscription: null, checkout: 'open' });
      await app.invoke('compute_set_mode', { mode: 'server' });
    }
  }],
  ['Calcolo: un dispositivo che il server non conosce più entra con «Accedi di nuovo»', async (app) => {
    await connected(app);
    server.devices = [];
    await reopen(app, 'Calcolo');
    await app.button('Accedi di nuovo').click();
    await signIn(app);
    await app.page.getByText('questo dispositivo', { exact: true }).waitFor();
    assert.equal(server.devices.length, 1);
    await until('the server knows this computer', async () => (await app.invoke('compute_status')).unlinked === false);
  }],
  ['Account: «Sincronizza le caselle tra i miei computer», per tutte e per una sola', async (app) => {
    await studio(app);
    await connected(app);
    await reopen(app, 'Account');
    await until('both mailboxes are on the server', () => server.holds(ME) && server.holds(OTHER), { timeout: 60000 });
    await flips(app, 'Sincronizza le caselle tra i miei computer', async () => (await app.invoke('sync_status')).enabled);
    await shares(app, OTHER, false);
    await until('the mailbox left the server', () => !server.holds(OTHER));
    assert.ok(server.holds(ME));
    await shares(app, OTHER, true);
    await until('the mailbox is back on the server', () => server.holds(OTHER));
  }],
  ['Account: una casella tolta su un altro computer: «Tienila solo qui» e «Rimuovi anche qui»', async (app) => {
    const { id } = await studio(app);
    await connected(app);
    await until('the mailbox is on the server', () => server.holds(OTHER), { timeout: 60000 });
    const elsewhere = async (email) => {
      server.remove(email);
      await until('the program learns it', async () => {
        await app.invoke('sync_now');
        return (await app.invoke('sync_status')).removals.some((one) => one.email === email);
      });
      await reopen(app, 'Account');
    };
    await elsewhere(OTHER);
    await app.button(`Tienila solo qui: casella ${OTHER}`).click();
    await until('it stays only here', async () => { const now = await app.invoke('sync_status'); return !now.removals.length && now.mailboxes.find((one) => one.account_id === id).enabled === false; });
    await shares(app, OTHER, true);
    await until('it is shared again', () => server.holds(OTHER));
    await withViola(app, async () => {
      await until('the third mailbox is on the server', () => server.holds(THIRD), { timeout: 60000 });
      await elsewhere(THIRD);
      await app.button(`Rimuovi anche qui: casella ${THIRD}`).click();
      await app.button('Rimuovi la casella', dialog(app, `Rimuovere ${THIRD} da questo computer?`)).click();
      await until('it is gone from here', async () => !(await account(app, THIRD)));
      assert.ok(app.google.mailbox(THIRD).one('Per Viola'));
    });
  }],
  ['Calcolo: disattivare un dispositivo con «Revoca gli accessi alle caselle» li toglie anche a Google', async (app) => {
    await studio(app);
    await connected(app);
    const answer = app.google.answer;
    await withViola(app, async () => {
      await until('the other two mailboxes are on the server', () => server.holds(OTHER) && server.holds(THIRD), { timeout: 60000 });
      // The access that the server gave to the other computers. Those of her earlier sign-ins are not on it any more.
      const given = [...server.items.values()].find((one) => one.item?.account.email === THIRD).item.credential.value;
      const alive = () => app.google.oauth.refresh.has(given);
      // Alba's own access stays: what is not synchronized is not revoked.
      await shares(app, ME, false);
      try {
        await until('her mailbox left the server', () => !server.holds(ME));
        server.devices.push(device('Tablet'));
        await reopen(app, 'Calcolo');
        let refusing = true;
        app.google.answer = (request, bytes, response) => {
          if (refusing && request.url.startsWith('/revoke')) return response.writeHead(503).end();
          return answer.call(app.google, request, bytes, response);
        };
        await answering(app, 'sync_revoke_all', { code: 'storage', message: 'Prova di errore' }, async () => {
          await app.button('Disattiva', content(app).getByRole('listitem').filter({ hasText: 'Tablet' })).click();
          await app.button('Disattiva', dialog(app, 'Disattivare «Tablet»?')).click();
          await app.button('Riprova la revoca').waitFor();
        }, { error: true });
        await closeNotices(app);
        await app.button('Riprova la revoca').click();
        const report = note(app, 'Accessi alle caselle');
        await report.getByText(`${THIRD}: revoca non riuscita`).waitFor();
        await report.getByText(`${OTHER}: la password per app la revochi`).waitFor();
        assert.ok(alive() && !server.devices.some((one) => one.name === 'Tablet'));
        await answering(app, 'open_link', null, async (asked) => {
          await report.getByRole('link', { name: 'Permessi del tuo account Google' }).click();
          assert.equal((await first(asked)).url, 'https://myaccount.google.com/permissions');
        });
        refusing = false;
        await closeNotices(app);
        await app.button('Riprova', report).click();
        await report.getByText(`${THIRD}: accesso revocato`).waitFor();
        assert.ok(!alive(), 'Google still knows the access');
      } finally {
        app.google.answer = answer;
        await shares(app, ME, true);
      }
      await until('her mailbox is back on the server', () => server.holds(ME));
    });
  }],
  ['Ricerca: «Riprova contenuti incompleti» rilegge un allegato che il server non apriva', async (app) => {
    await connected(app);
    const { id } = await account(app, ME);
    const mine = async () => (await app.invoke('indexing_status')).find((one) => one.account_id === id);
    const partial = async () => (await mine()).progress.partial;
    const asked = () => server.asked('POST /qamille/v1/extract').filter((one) => one.raw.includes('illeggibile')).length;
    server.unreadable = true;
    try {
      await receive(app, 'Con un allegato rovinato', { files: [{ name: 'illeggibile.pdf', type: 'application/pdf', bytes: pdf('Rovinato') }] });
      await until('the attachment is refused and counted', async () => asked() && (await partial()) > 0, { timeout: 90000 });
    } finally { server.unreadable = false; }
    const [row, times] = [await mine(), asked()];
    await app.section('Ricerca');
    await app.button('Riprova contenuti incompleti', part(app, row.account)).click();
    await until('the attachment is read again', async () => asked() > times && (await partial()) < row.progress.partial, { timeout: 90000 });
  }],
  ['Calcolo e Ricerca: «Reindicizza» rifà l’indice quando il server cambia modello', async (app) => {
    await connected(app);
    const mismatch = async () => (await app.invoke('compute_status')).model_mismatch;
    const was = server.model;
    try {
      for (const [model, section] of [['embeddinggemma-3', 'Calcolo'], [was, 'Ricerca']]) {
        server.model = model;
        await until('the program sees another model', mismatch, { timeout: 60000 });
        const made = server.asked('POST /v1/embeddings').length;
        await reopen(app, section);
        // In «Ricerca» the button comes when the indexing meets the new model, with a notice that covers it.
        await until('«Reindicizza» is pressed', async () => {
          await closeNotices(app);
          await app.button('Reindicizza').first().click({ timeout: 2000 });
          return true;
        }, { timeout: 90000 });
        await until('the vectors are made again', async () => server.asked('POST /v1/embeddings').length > made && !(await mismatch()), { timeout: 90000 });
      }
    } finally { server.model = was; }
  }],
  ['Assistente: se il server cambia fornitore, «Conferma» lo chiede di nuovo', async (app) => {
    await connected(app);
    const kind = async () => (await app.invoke('server_llm_status')).kind;
    server.llm = { ...server.llm, label: 'Un altro fornitore', consent_id: 'b'.repeat(64) };
    await until('the program asks again', async () => (await kind()) === 'consent_needed');
    await app.section('Assistente');
    await app.button('Conferma', note(app, 'Un altro fornitore')).click();
    await until('confirmed', async () => (await kind()) === 'ready');
    await note(app, 'Un altro fornitore').waitFor({ state: 'hidden' });
  }],
  ['Calcolo: «Cambia server», poi «Esci da questo dispositivo»', async (app) => {
    await connected(app);
    await reopen(app, 'Calcolo');
    await app.button('Cambia server').click();
    await app.field('Indirizzo del server', form(app)).fill(server.other);
    await app.button('Avanti', form(app)).click();
    await app.button('Acconsento, continua', form(app)).click();
    const { device_id: old } = await status(app);
    await signIn(app);
    await until('the program is on the other server', async () => (await status(app)).url === server.other);
    await until('the old session is closed', () => !server.devices.some((one) => one.id === old));
    await app.button('Esci da questo dispositivo').click();
    await app.button('Collegati a un server').waitFor();
    await until('the server closed it too', () => server.asked('DELETE /v1/devices/self').length >= 2);
    const { compute_mode, ai_provider } = await settings(app);
    assert.deepEqual([(await status(app)).connected, compute_mode, ai_provider], [false, 'off', 'Offline']);
  }],
  ['Calcolo: «Elimina account» chiede la password e cancella l’account dal server', async (app) => {
    await connected(app);
    const mailboxes = async () => (await snapshot(app)).accounts.map((one) => one.email);
    const before = await mailboxes();
    try {
      await reopen(app, 'Calcolo');
      const ask = dialog(app, 'Eliminare l\'account?');
      await app.button('Elimina account', content(app)).click();
      await app.button('Annulla', ask).click();
      await ask.waitFor({ state: 'hidden' });
      assert.equal(server.gone, false);
      await app.button('Elimina account', content(app)).click();
      await ask.getByLabel('Password', { exact: true }).fill('non è questa');
      await app.button('Elimina account', ask).click();
      await ask.getByText('Username, email o password non corretti.').waitFor();
      assert.equal(server.gone, false);
      await ask.getByLabel('Password', { exact: true }).fill(server.password);
      await app.button('Elimina account', ask).click();
      await until('the account is gone', () => server.gone);
      await app.button('Collegati a un server').waitFor();
      assert.equal((await status(app)).connected, false);
      assert.ok(before.length);
      assert.deepEqual(await mailboxes(), before);
    } finally {
      // The areas that follow work without a server.
      if ((await status(app)).connected) {
        await app.invoke('server_sign_out');
        await reload(app);
      }
    }
  }],
];
