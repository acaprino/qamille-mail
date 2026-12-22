// Manual stdio tests on a release executable, with a separate Sample store for each group.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { spawn } from 'node:child_process';
import { executable, root } from './support/native-app.mjs';

const exe = executable();
fs.accessSync(exe);
const readJson = (name) => JSON.parse(fs.readFileSync(path.join(root, name), 'utf8'));
const raw = readJson('desktop/src/lib/sample.json');
const catalog = readJson('docs/mcp-tools.json').map((t) => t.name);
const version = readJson('desktop/package.json').version;
assert.equal(raw.accounts.length, 2);
assert.ok(raw.accounts.every((a) => a.kind === 'Sample' && !a.imap_host && !a.smtp_host));
assert.equal(raw.settings.ai_provider, 'Offline');
assert.equal((raw.outbox ?? []).length, 0);
const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'qamille-mcp-'));
function workspace(perm = 'Triage') {
  const dir = fs.mkdtempSync(path.join(scratch, 'box-'));
  const seed = structuredClone(raw);
  seed.settings.mcp_access = perm;
  seed.emails = seed.emails.map((e) => ({
    ...e,
    from_addr: 'sender' + e.id + '@example.invalid',
    to: ['test' + e.account_id + '@example.invalid'],
    cc: [],
  }));
  seed.accounts = seed.accounts.map((a) => ({ ...a, email: 'test' + a.id + '@example.invalid' }));
  fs.writeFileSync(path.join(dir, 'store.json'), JSON.stringify(seed));
  fs.writeFileSync(
    path.join(dir, 'mcp-config.json'),
    JSON.stringify({
      profiles: {
        audit: { access: 'ReadOnly', account_ids: [1] },
        none: { access: 'ReadOnly', account_ids: [] },
        all: { access: 'Send' },
        editor: { access: 'Triage', permanent_delete: true },
        ai: { access: 'Triage', ai_execute: true },
      },
    }),
  );
  return dir;
}
async function live(dir, name, run) {
  assert.equal(path.dirname(dir), scratch);
  const dead = 'http://127.0.0.1:9',
    env = {
      ...process.env,
      QAMILLE_DATA: dir,
      HTTP_PROXY: dead,
      HTTPS_PROXY: dead,
      ALL_PROXY: dead,
      NO_PROXY: '',
      QAMILLE_MCP_FILE_ROOTS: path.join(dir, 'source'),
      TEMP: dir,
      TMP: dir,
    };
  delete env.QAMILLE_DEMO;
  delete env.QAMILLE_SERVER;
  const child = spawn(exe, ['--mcp', '--mcp-profile', name], {
    cwd: dir,
    windowsHide: true,
    env,
    stdio: 'pipe',
  });
  let failed = '',
    seq = 0;
  const closed = new Promise((res) => child.once('close', res));
  child.once('error', (error) => {
    failed = error.message;
  });
  child.stderr.on('data', (s) => {
    failed = (failed + s).slice(-1024);
  });
  const lines = readline.createInterface({ input: child.stdout })[Symbol.asyncIterator]();
  async function rpc(method, params = {}, notification = false) {
    const id = ++seq,
      payload =
        typeof method === 'string'
          ? JSON.stringify({ jsonrpc: '2.0', ...(notification ? {} : { id }), method, params })
          : method.raw;
    child.stdin.write(payload + '\n');
    if (notification) return;
    const timer = setTimeout(() => {
      child.kill();
    }, 17000);
    let line;
    try {
      line = await lines.next();
    } finally {
      clearTimeout(timer);
    }
    if (line.done) throw new Error('Closed ' + failed.slice(0, 200));
    const obj = JSON.parse(line.value);
    if (typeof method === 'string') assert.equal(obj.id, id);
    return obj;
  }
  async function start() {
    let init = await rpc('initialize', {
      protocolVersion: '2025-11-25',
      capabilities: {},
      clientInfo: { name: 'qa-local', version: '1' },
    });
    await rpc('notifications/initialized', {}, true);
    return init.result;
  }
  const call = async (tool, args = {}) => {
    let r = await rpc('tools/call', { name: tool, arguments: args });
    return r.error ? { error: r.error } : r.result.structuredContent;
  };
  const list = async () => {
    let cursor,
      tools = [];
    do {
      const { result } = await rpc('tools/list', { cursor });
      tools.push(...result.tools);
      cursor = result.nextCursor;
    } while (cursor && tools.length < 500);
    return tools;
  };
  try {
    return await run({ rpc, start, call, list });
  } finally {
    child.stdin.end();
    let timer = setTimeout(() => {
      child.kill();
    }, 5500);
    let exit = await closed;
    clearTimeout(timer);
    if (exit !== 0) throw Error('Exit ' + exit + ' ' + failed.slice(0, 240));
  }
}

const suites = [],
  results = [],
  instruments = new Set();
const date = new Date(Math.ceil(Date.now() / 86400000 + 7) * 86400000 + 9 * 3600000).toISOString();
const epoch = Date.parse(date) / 1000;
const bytes = (r) => Buffer.from(r.data, 'base64').toString('utf8');
const d = {
  account_id: 1,
  body: 'Prova locale • 15 €',
  subject: 'Bozza QA',
  to: ['utente@example.invalid'],
  cc: ['cc@example.invalid'],
  bcc: ['nascosto@example.invalid'],
  idempotency_key: 'draft-qa',
};
const ev = {
  title: 'Verifica gennaio',
  start: '2027-01-06T09:00:00+01:00',
  time_zone: 'Europe/Rome',
  minutes: 60,
  idempotency_key: 'event-qa',
};
const scope = { from: '2027-01-05T00:00:00+01:00', to: '2027-01-07T00:00:00+01:00' };
function suite(title, profile, run, perm = 'Triage') {
  suites.push(async () => {
    const dir = workspace(perm);
    async function use(profile, body) {
      await live(dir, profile, async (api) => {
        const log = (msg, pass, outcome = '') => {
          results.push(!!pass);
          console.log(pass ? 'OK' : 'KO', title, profile, msg, outcome);
        };
        const invoke = async (n, a = {}) => {
          instruments.add(n);
          return api.call(n, a);
        };
        async function check(n, a, msg, test = (x) => !!x, expected) {
          const res = await invoke(n, a),
            val = res.data ?? res;
          const pass = expected
            ? [expected].flat().includes(res.error?.code)
            : !res.error && test(val, res);
          log(msg, pass, res.error?.code);
          if (!pass) throw Error('Unexpected response for ' + n + ': ' + msg);
          return val;
        }
        const fail = (n, a, msg, reason) => check(n, a, msg, null, reason);
        if (!title.startsWith('Protocollo')) await api.start();
        await body({ ...api, check, fail, log, invoke, dir });
      });
    }
    try {
      await run(use, dir);
    } catch (e) {
      results.push(false);
      console.error(title, profile, e);
    }
  });
}
function group(title, profile, body, perm) {
  suite(title, profile, (use) => use(profile, body), perm);
}
group('Protocollo e catalogo', 'default', async ({ rpc, start, list, log, fail, check }) => {
  log(
    'Rifiuto della richiesta prima della negoziazione',
    (await rpc('tools/list')).error?.code === -32000,
  );
  log('Rifiuto di JSON incompleto', (await rpc({ raw: '{"broken":' })).error?.code === -32700);
  log('Connessione ancora attiva dopo errore', (await rpc('ping')).result !== undefined);
  const init = await start();
  log(
    'Negoziazione protocollo e versione eseguibile',
    init.protocolVersion === '2025-11-25' && init.serverInfo.version === version,
  );
  let all = await list();
  log(
    'Catalogo paginato, ID univoci e schema in tutti gli strumenti',
    all.length === catalog.length &&
      new Set(all.map((x) => x.name)).size === catalog.length &&
      all.every((x) => catalog.includes(x.name) && x.inputSchema.type === 'object'),
  );
  log(
    'Cursore non valido rifiutato',
    (await rpc('tools/list', { cursor: 'x' })).error?.code === -32602,
  );
  const meta = {
    'io.modelcontextprotocol/protocolVersion': '2026-07-28',
    'io.modelcontextprotocol/clientCapabilities': {},
  };
  log(
    'Protocollo moderno con metadati',
    (await rpc('server/discover', { _meta: meta })).result.supportedVersions.includes('2026-07-28'),
  );
  log(
    'Versione non supportata rifiutata',
    (
      await rpc('server/discover', {
        _meta: { ...meta, 'io.modelcontextprotocol/protocolVersion': 'invalid' },
      })
    ).error?.code === -32022,
  );
  log('Metodo inesistente rifiutato', (await rpc('qa-unknown')).error?.code === -32601);
  log(
    'Strumento inesistente rifiutato',
    (await rpc('tools/call', { name: 'qa-missing' })).error?.code === -32602,
  );
  await fail('read_email', {}, 'ID obbligatorio per leggere un messaggio', -32602);
  await fail('list_emails', { limit: 0 }, 'Limite 0 rifiutato', -32602);
  await check(
    'get_server_info',
    {},
    'Accesso Triage e due caselle isolate',
    (r) => r.accounts === 2 && r.access === 'triage' && !r.recording_available,
  );
});
group('Posta e ricerca', 'default', async ({ check, fail }) => {
  await check(
    'list_accounts',
    {},
    'Due provider Sample senza sincronizzazione remota',
    (r) =>
      r.total === 2 && r.items.every((x) => x.provider_id === 'sample' && !x.capabilities.sync),
  );
  await check(
    'get_account_status',
    { account_id: '2' },
    'Stato della seconda casella',
    (r) => r.total === 1 && r.items[0].id === '2',
  );
  await check(
    'list_folders',
    {},
    'Posta in arrivo divisa in due cartelle con 7 e 4 messaggi',
    (r) =>
      r.items
        .map((x) => x.count)
        .sort()
        .join() === '4,7',
  );
  await check(
    'list_labels',
    {},
    'Le sei etichette iniziali sono locali',
    (r) => r.total === 6 && r.items.every((x) => x.scope === 'local'),
  );
  const first = await check(
    'list_emails',
    { limit: 3 },
    'Prima pagina di tre messaggi con cursore',
    (r) => r.items.length === 3 && r.has_more && r.next_cursor,
  );
  await check(
    'list_emails',
    { limit: 3, cursor: first.next_cursor },
    'Seconda pagina senza sovrapposizioni',
    (r) => r.items.length === 3 && r.items.every((x) => first.items.every((z) => x.id !== z.id)),
  );
  await check(
    'search_emails',
    { query: 'Q4', scope: 'local' },
    'Ricerca testo Q4 trova la proposta',
    (r) => r.items.some((x) => x.id === '3'),
  );
  await check(
    'search_emails',
    { query: 'from:sender3@example.invalid', scope: 'local' },
    'Filtro mittente univoco',
    (r) => r.items.length === 1 && r.items[0].id === '3',
  );
  await check(
    'search_emails',
    { query: 'zzzznonesistente', scope: 'local' },
    'Zero risultati in assenza di corrispondenze',
    (r) => r.items.length === 0,
  );
  await fail(
    'search_emails',
    { query: 'around:2026-02-31' },
    'Data impossibile rifiutata',
    'validation',
  );
  await check(
    'semantic_search',
    { query: 'Q4' },
    'Senza server resta la ricerca testuale con avviso di modalità semantica assente',
    (r, res) =>
      res.meta.semantic === 'unavailable' &&
      res.meta.notice &&
      r.items.some((x) => x.email_id === '3'),
  );
  let mail = await check(
    'read_email',
    { id: '3', max_chars: 40 },
    'Lettura parziale del testo con prosecuzione',
    (r) => r.body.text.length === 40 && r.body.next_offset === 40,
  );
  await check(
    'read_email',
    { id: 3, offset: 40 },
    'Le pagine ricompongono il corpo del messaggio',
    (r) => mail.body.text + r.body.text === raw.emails[0].body,
  );
  await check(
    'read_thread',
    { id: 3, scope: 'local' },
    'Conversazione con il messaggio richiesto',
    (r) => r.items.some((x) => x.id === '3'),
  );
  await fail('read_email', { id: '999999' }, 'Messaggio assente segnalato', 'not_found');
  await check(
    'list_attachments',
    { email_id: 3 },
    'Elenco allegati con nome e ID corretti',
    (r) => r.total === 1 && r.items[0].id === '9001' && r.items[0].name === 'Q4-proposal.txt',
  );
  await check(
    'read_attachment',
    { email_id: 3, attachment_id: 9001 },
    'Lettura testo del preventivo',
    (r) => r.text.includes('48,000 EUR'),
  );
  const att = await check(
    'download_attachment',
    { email_id: 3, attachment_id: 9001 },
    'Download in archivio gestito, nome e dimensione',
    (r) => r.name === 'Q4-proposal.txt' && r.size > 0 && r.handle,
  );
  await check(
    'read_file',
    { handle: att.handle },
    'Contenuto scaricato uguale al testo originale',
    (r) => bytes(r) === raw.emails[0].attachments[0].inline_text,
  );
  await fail(
    'download_attachment',
    { email_id: 3, attachment_id: 99999 },
    'Allegato sconosciuto segnalato',
    'not_found',
  );
  for (const [format, ids] of [
    ['eml', [3]],
    ['mbox', [3, 4]],
  ]) {
    let file = await check(
      'export_emails',
      { ids, format },
      'Export ' + format + ' con ' + ids.length + ' messaggi',
      (r) => r.count === ids.length && r.name.endsWith('.' + format),
    );
    await check(
      'read_file',
      { handle: file.handle },
      'Export ' + format + ' contiene tutti i messaggi',
      (r) =>
        r.total_bytes === file.size &&
        ids.every((id) => bytes(r).includes('sender' + id + '@example.invalid')),
    );
  }
});
group('Autorizzazioni', 'audit', async ({ check, fail }) => {
  await check(
    'list_accounts',
    {},
    'ReadOnly limitato alla sola casella 1',
    (r) => r.total === 1 && r.items[0].id === '1' && r.items[0].access === 'read-only',
  );
  await check(
    'list_emails',
    {},
    'Solo i 7 messaggi della casella autorizzata',
    (r) => r.items.length === 7 && r.items.every((x) => x.account_id === '1'),
  );
  await check(
    'list_address_books',
    {},
    'Visibile solo la rubrica derivata dalla casella 1',
    (r) => r.total === 1 && r.items[0].id === 'mail:1',
  );
  await fail('read_email', { id: 5 }, 'Messaggio della casella 2 non leggibile', 'not_found');
  await fail(
    'get_account_status',
    { account_id: 2 },
    'Stato della casella 2 non visibile',
    'not_found',
  );
  await fail(
    'email_action',
    { ids: [3], action: 'pin' },
    'Fissare messaggi negato in sola lettura',
    'permission_denied',
  );
  await check(
    'read_email',
    { id: 3 },
    'Il messaggio resta senza contrassegno dopo il rifiuto',
    (r) => r.pinned === false,
  );
  await fail('create_draft', d, 'Creare bozze negato in sola lettura', 'permission_denied');
  await fail(
    'create_contact',
    { book: 'local', name: 'Test' },
    'Creare contatti negato in sola lettura',
    'permission_denied',
  );
  await fail('create_event', ev, 'Creare eventi negato in sola lettura', 'permission_denied');
  await fail(
    'update_preferences',
    { user_name: 'Alfa', expected_revision: 'stale' },
    'Modificare preferenze negato in sola lettura',
    'permission_denied',
  );
  await fail(
    'send_email',
    { account_id: 1, to: d.to, subject: d.subject, body: d.body, idempotency_key: 'qa-blocked' },
    'Invio negato in sola lettura',
    'permission_denied',
  );
  await check(
    'list_operations',
    {},
    'Coda vuota dopo il tentativo rifiutato',
    (r) => r.total === 0,
  );
});
group('Nessuna casella', 'none', async ({ check, fail }) => {
  await check('list_accounts', {}, 'Nessuna casella visibile', (r) => r.total === 0);
  await check('list_emails', {}, 'Nessun messaggio visibile', (r) => r.items.length === 0);
  await check('search_contacts', {}, 'Nessun contatto visibile', (r) => r.total === 0);
  await check('list_folders', {}, 'Nessuna cartella visibile', (r) => r.total === 0);
});
group(
  'Profilo sconosciuto',
  'inexistant',
  async ({ fail }) =>
    await fail('list_emails', {}, 'Profilo non configurato rifiutato', 'permission_denied'),
);
group('Permessi aggiuntivi', 'all', async ({ check, fail }) => {
  await check(
    'get_server_info',
    {},
    'Massimo Triage rispettato anche per profilo Send',
    (r) => r.access === 'triage',
  );
  await fail(
    'send_draft',
    { id: 14, expected_revision: 1793625738, idempotency_key: 'qa-deny' },
    'Invio bozza negato dal massimo Triage',
    'permission_denied',
  );
  await fail(
    'classify_email',
    { id: 3 },
    'Classificazione negata senza consenso IA',
    'permission_denied',
  );
  await fail(
    'generate_reply',
    { id: 3, idempotency_key: 'qa-ai' },
    'Risposta automatica negata senza consenso IA',
    'permission_denied',
  );
  for (const n of ['transcribe_meeting', 'summarize_meeting'])
    await fail(
      n,
      { id: 19, expected_revision: 0, idempotency_key: 'qa-ai' },
      n + ' rifiutato senza consenso IA',
      'permission_denied',
    );
  await fail(
    'delete_draft',
    { id: 14, expected_revision: 1793625738 },
    'Eliminazione definitiva negata senza permesso aggiuntivo',
    'permission_denied',
  );
  await check(
    'list_drafts',
    {},
    'Bozza iniziale ancora presente e nessuna aggiunta',
    (r) => r.total === 1 && r.items[0].id === '14',
  );
});

suite('Bozze e allegati', 'editor', async (use, dir) => {
  let id, revision, handle;
  await use('editor', async ({ check, fail }) => {
    let dr = await check(
      'create_draft',
      d,
      'Creazione con A, Cc, Ccn e Unicode',
      (r) => r.body === d.body && r.to === d.to[0] && r.cc === d.cc[0] && r.bcc === d.bcc[0],
    );
    id = dr.id;
    await check(
      'create_draft',
      d,
      'Ripetizione della stessa richiesta senza duplicazione',
      (r) => r.id === id,
    );
    await fail(
      'create_draft',
      { ...d, body: 'modificato' },
      'Stessa chiave con testo diverso rifiutata',
      'idempotency_conflict',
    );
    await check(
      'list_drafts',
      {},
      'Una sola bozza aggiunta oltre a quella di partenza',
      (r) => r.total === 2,
    );
    let dr2 = await check(
      'update_draft',
      { id, expected_revision: dr.revision, subject: 'Aggiornata' },
      'Modifica oggetto preserva Ccn e cambia revisione',
      (r) => r.revision !== dr.revision && r.subject === 'Aggiornata' && r.bcc === d.bcc[0],
    );
    await fail(
      'update_draft',
      { id, expected_revision: dr.revision, body: 'Obsoleto' },
      'Revisione precedente respinta',
      'revision_conflict',
    );
    fs.mkdirSync(path.join(dir, 'source'));
    let source = path.join(dir, 'source', 'fattura.txt'),
      outside = path.join(dir, 'non-condiviso.txt');
    fs.writeFileSync(source, '€ 15 — prima');
    fs.writeFileSync(outside, 'Non condiviso');
    await fail(
      'register_file',
      { path: outside },
      'Rifiuto di file di prova fuori cartella condivisa',
      'permission_denied',
    );
    let file = await check(
      'register_file',
      { path: source },
      'Importazione di file autorizzato',
      (r) => r.handle && r.name === 'fattura.txt',
    );
    handle = file.handle;
    fs.writeFileSync(source, 'Seconda versione');
    await check(
      'read_file',
      { handle },
      'La copia importata resta invariata se cambia l’originale',
      (r) => bytes(r) === '€ 15 — prima',
    );
    let a = await check(
      'attach_to_draft',
      { id, expected_revision: dr2.revision, handle },
      'Aggiunta allegato alla bozza',
      (r) => r.attachments.length === 1,
    );
    let b = await check(
      'remove_draft_attachment',
      { id, expected_revision: a.revision, index: 0 },
      'Rimozione allegato preserva testo e file originale',
      (r) =>
        r.attachments.length === 0 &&
        r.body === d.body &&
        fs.readFileSync(source, 'utf8') === 'Seconda versione',
    );
    revision = b.revision;
    await fail(
      'remove_draft_attachment',
      { id, expected_revision: revision, index: 0 },
      'Rimozione di un allegato assente rifiutata',
      'not_found',
    );
    await check(
      'create_draft',
      { mode: 'reply_all', reply_to: 3, body: 'Grazie', idempotency_key: 'qa-all' },
      'Rispondi a tutti esclude l’indirizzo del mittente locale',
      (r) => r.to.includes('sender3@example.invalid') && !r.cc.includes('test1@example.invalid'),
    );
    await check(
      'create_draft',
      { mode: 'forward', reply_to: 3, body: 'Inoltro', idempotency_key: 'qa-fwd' },
      'Inoltro con oggetto originale e destinatario vuoto',
      (r) => r.subject.includes('Q4') && !r.to,
    );
  });
  await use(
    'audit',
    async ({ fail }) =>
      await fail(
        'read_file',
        { handle },
        'Altro profilo non può leggere la copia di un file',
        'permission_denied',
      ),
  );
  await use('editor', async ({ check, fail }) => {
    await check(
      'read_draft',
      { id },
      'Dopo riavvio restano testo, Ccn, oggetto e revisione',
      (r) =>
        r.body.text === d.body &&
        r.bcc === d.bcc[0] &&
        r.subject === 'Aggiornata' &&
        r.revision === revision,
    );
    await check(
      'delete_draft',
      { id, expected_revision: revision },
      'Rimozione della bozza di test col permesso dedicato',
      (r) => r.deleted === true,
    );
    await fail('read_draft', { id }, 'La bozza eliminata non è più leggibile', 'not_found');
  });
});
group('Calendario', 'default', async ({ check, fail }) => {
  await check('list_calendars', {}, 'Calendario locale scrivibile, senza ricorrenze', (r) =>
    r.items.some((c) => c.id === 'local' && c.writable && !c.supports_recurrence),
  );
  let evt = await check(
    'create_event',
    ev,
    'Evento alle 09:00 italiane della durata di un’ora',
    (r) =>
      Date.parse(r.start.dateTime) === Date.parse(ev.start) &&
      Date.parse(r.end.dateTime) - Date.parse(ev.start) === 3600000,
  );
  let id = evt.id;
  await check(
    'create_event',
    ev,
    'Creazione ripetuta restituisce lo stesso evento',
    (r) => r.id === id,
  );
  await check(
    'read_event',
    { id },
    'Lettura titolo e revisione',
    (r) => r.title === ev.title && r.revision === evt.revision,
  );
  await check(
    'list_events',
    scope,
    'Un solo evento il 6 gennaio',
    (r) => r.items.length === 1 && r.items[0].id === id,
  );
  await check(
    'search_events',
    { ...scope, query: 'GENNAIO' },
    'Ricerca senza distinzione di maiuscole',
    (r) => r.total === 1,
  );
  await check(
    'find_free_slots',
    { date: '2027-01-06', time_zone: 'Europe/Rome', minutes: 30 },
    'La prima finestra libera inizia alla fine dell’evento',
    (r) => Date.parse(r.slots[0].start) === Date.parse(evt.end.dateTime),
  );
  let edit = await check(
    'update_event',
    { id, expected_revision: evt.revision, title: 'Titolo aggiornato' },
    'Cambio titolo mantiene data e ora',
    (r) =>
      r.title === 'Titolo aggiornato' &&
      r.revision !== evt.revision &&
      r.start.dateTime === evt.start.dateTime,
  );
  await fail(
    'delete_event',
    { id, expected_revision: evt.revision },
    'Eliminazione con revisione precedente respinta',
    'revision_conflict',
  );
  let exp = await check(
    'export_events',
    scope,
    'Export ICS gestito con un evento',
    (r) => r.count === 1 && r.file.mime_type === 'text/calendar',
  );
  await check(
    'read_file',
    { handle: exp.file?.handle },
    'File ICS contiene il titolo aggiornato',
    (r) => bytes(r).includes('SUMMARY:Titolo aggiornato'),
  );
  await check(
    'import_events',
    { handle: exp.file?.handle, apply: false },
    'Anteprima dell’importazione senza scrivere',
    (r) => r.preview && r.count === 1,
  );
  await check(
    'delete_event',
    { id, expected_revision: edit.revision },
    'Eliminazione evento di test',
    (r) => r.status === 'deleted',
  );
  await check(
    'list_events',
    scope,
    'Nessuna copia duplicata dopo la cancellazione',
    (r) => r.total === 0,
  );
  await check(
    'import_events',
    { handle: exp.file?.handle, apply: true, idempotency_key: 'qa-import' },
    'Importazione effettiva di un evento locale',
    (r) => !r.preview && r.results.length === 1,
  );
  await check(
    'list_events',
    scope,
    'Il giro ICS conserva titolo e orario originario',
    (r) =>
      r.items.length === 1 &&
      r.items[0].title === edit.title &&
      Date.parse(r.items[0].start.dateTime) === Date.parse(ev.start),
  );
  await fail(
    'create_event',
    { ...ev, recurrence: ['RRULE:FREQ=DAILY;COUNT=3'], idempotency_key: 'test-repeat' },
    'Ricorrenza locale non supportata segnalata',
    'unsupported_capability',
  );
  await fail(
    'create_event',
    { ...ev, start: '2027-02-31', idempotency_key: 'test-date' },
    'Data impossibile rifiutata',
    'validation',
  );
  await fail(
    'get_calendar_operation',
    { id: 'missing' },
    'Operazione calendario inesistente segnalata',
    'not_found',
  );
});
group('Rubrica', 'default', async ({ check, fail }) => {
  await check(
    'list_address_books',
    {},
    'Rubrica locale modificabile, due fonti della posta in sola lettura',
    (r) =>
      r.total === 3 &&
      r.items
        .filter((x) => x.writable)
        .map((x) => x.id)
        .join() === 'local',
  );
  const c = {
    book: 'local',
    name: 'Pietà Tester',
    emails: ['qa@example.invalid'],
    org: 'Prova QA',
  };
  let a = await check(
    'create_contact',
    c,
    'Creazione di un contatto locale',
    (r) => r.fields.name === c.name && r.fields.emails[0].value === c.emails[0],
  );
  await check(
    'update_contact',
    { id: a.id, phones: ['+390000000000'] },
    'Modifica telefono senza perdere nome ed email',
    (r) =>
      r.fields.name === c.name &&
      r.fields.emails[0].value === c.emails[0] &&
      r.fields.phones[0].value === '+390000000000',
  );
  await check(
    'get_contact',
    { id: a.id },
    'Rilettura del contatto aggiornato',
    (r) => r.fields.org === c.org && r.fields.phones[0].value === '+390000000000',
  );
  await check('search_contacts', { query: 'Pietà' }, 'Ricerca di nome accentato', (r) =>
    r.items.some((c) => c.id === a.id),
  );
  await check('find_duplicates', {}, 'Nessun duplicato iniziale', (r) => r.total === 0);
  let b = await check(
    'create_contact',
    { book: 'local', name: 'Alfa Verifica', emails: ['qa2@example.invalid'] },
    'Creazione di una seconda scheda distinta',
    (r) => r.id !== a.id,
  );
  const keys = [a.origins[0].key, b.origins[0].key];
  await check(
    'link_contacts',
    { keys },
    'Collegamento delle due schede della stessa persona',
    (r) => r.linked.join() === keys.join(),
  );
  await check(
    'search_contacts',
    { query: 'qa2@example.invalid' },
    'La scheda collegata comprende entrambi gli indirizzi',
    (r) =>
      r.items.some(
        (x) => x.emails.includes('qa@example.invalid') && x.emails.includes('qa2@example.invalid'),
      ),
  );
});
group('Riunioni', 'default', async ({ check, fail }) => {
  let id = 19;
  await check(
    'list_meetings',
    {},
    'Una riunione disponibile, durata 29 minuti',
    (r) => r.total === 1 && r.items[0].duration_secs === 1740,
  );
  await check(
    'read_meeting',
    { id },
    'Note e trascrizione escluse se non richieste',
    (r) => !r.meeting.transcript && !r.meeting.notes && !r.notes.length,
  );
  await check(
    'read_meeting',
    { id, notes: true, transcript: true },
    'Note e trascrizione richieste sono presenti',
    (r) => r.meeting.transcript.includes('launch plan') && r.meeting.notes.includes('room'),
  );
  await check(
    'search_meetings',
    { query: 'Weekly' },
    'Ricerca per titolo',
    (r) => r.items[0].meeting_id === '19',
  );
  await fail(
    'read_meeting_segments',
    { id },
    'Trascrizione storica senza segmenti segnalata',
    'not_found',
  );
  await check(
    'update_meeting_notes',
    { id, notes: 'Note QA', expected_revision: 0 },
    'Nuove note, cronologia delle precedenti e revisione',
    (r) => r.meeting.notes === 'Note QA' && r.revision === 1 && r.note_history.length > 0,
  );
  await fail(
    'update_meeting_notes',
    { id, notes: 'Vecchie', expected_revision: 0 },
    'Scrittura su revisione obsoleta respinta',
    ['revision_conflict', 'conflict'],
  );
  await check(
    'read_meeting',
    { id, notes: true },
    'Le note più recenti restano salvate',
    (r) => r.meeting.notes === 'Note QA',
  );
  for (const format of ['markdown', 'json', 'txt']) {
    const x = await check(
      'export_meeting',
      { id, format },
      'Export ' + format + ' della riunione',
      (r) => r.size > 0 && r.handle,
    );
    await check(
      'read_file',
      { handle: x.handle },
      'Export ' + format + ' contiene le note aggiornate',
      (r) => bytes(r).includes('Note QA'),
    );
  }
  await fail(
    'get_meeting_job',
    { id, job_id: 'missing' },
    'Elaborazione inesistente segnalata',
    'not_found',
  );
  await fail(
    'cancel_meeting_job',
    { id, job_id: 'missing' },
    'Annullamento di un’elaborazione assente restituisce not_found',
    'not_found',
  );
});

group('Preferenze, firme e attività', 'default', async ({ check, fail }) => {
  let p = await check(
    'get_preferences',
    {},
    'Preferenze iniziali e revisione',
    (r) => r.user_name === 'Alex' && r.revision,
  );
  await fail(
    'update_preferences',
    { working_hours: { start: '12:00', end: '11:00' }, expected_revision: p.revision },
    'Orario di lavoro invertito respinto',
    'validation',
  );
  let p2 = await check(
    'update_preferences',
    {
      user_name: 'Luìsa',
      time_zone: 'Europe/Rome',
      working_hours: { start: '08:00', end: '19:00' },
      expected_revision: p.revision,
    },
    'Aggiornamento nome, fuso e orari',
    (r) =>
      r.revision !== p.revision &&
      r.user_name === 'Luìsa' &&
      r.working_hours.end === '19:00' &&
      r.time_zone === 'Europe/Rome',
  );
  await fail(
    'update_preferences',
    { user_name: 'Stale', expected_revision: p.revision },
    'Preferenze obsolete rifiutate',
    'revision_conflict',
  );
  await check(
    'get_preferences',
    {},
    'Le preferenze restano quelle aggiornate',
    (r) => r.user_name === 'Luìsa' && r.revision === p2.revision,
  );
  const sig = { name: 'Assistenza QA', body: 'Grazie.', idempotency_key: 'qa-sig' };
  let a = await check(
    'save_signature',
    sig,
    'Creazione firma',
    (r) => r.name === sig.name && r.body === sig.body,
  );
  await check('save_signature', sig, 'Stessa chiave, stessa firma', (r) => r.id === a.id);
  let b = await check(
    'save_signature',
    { id: a.id, name: sig.name, body: 'A presto!', expected_revision: a.revision },
    'Modifica firma incrementa revisione',
    (r) => r.body === 'A presto!' && r.revision > a.revision,
  );
  await fail(
    'delete_signature',
    { id: a.id, expected_revision: a.revision },
    'Eliminazione con revisione non più attuale respinta',
    'revision_conflict',
  );
  await check(
    'delete_signature',
    { id: b.id, expected_revision: b.revision },
    'Eliminazione della firma temporanea',
    (r) => r.deleted,
  );
  await check('list_signatures', {}, 'Restano le due firme iniziali', (r) => r.total === 2);
  let task = {
    source_type: 'email',
    source_id: 3,
    title: 'Verifica locale',
    idempotency_key: 'qa-task',
  };
  let t = await check(
    'create_task_from_source',
    task,
    'Creazione attività da una mail',
    (r) => r.source_id === '3' && r.revision === 1 && r.title === task.title,
  );
  let id = t.id;
  await check(
    'create_task_from_source',
    task,
    'Identità conservata col secondo tentativo',
    (r) => r.id === id,
  );
  await fail(
    'update_task',
    { id, due: '2027-02-31', expected_revision: 1 },
    'Scadenza impossibile respinta',
    'validation',
  );
  await check(
    'update_task',
    { id, due: '2027-02-28', expected_revision: 1 },
    'Cambio scadenza con data valida',
    (r) => r.revision === 2 && r.due === '2027-02-28',
  );
  await fail(
    'complete_task',
    { id, expected_revision: 1 },
    'Completamento obsoleto respinto',
    'revision_conflict',
  );
  await check(
    'complete_task',
    { id, expected_revision: 2 },
    'Completamento attività',
    (r) => r.completed && r.revision === 3,
  );
  await check(
    'list_tasks',
    { completed: false },
    'Filtro incompleti esclude il lavoro concluso',
    (r) => r.total === 0,
  );
  await check(
    'complete_task',
    { id, completed: false, expected_revision: 3 },
    'Riapertura attività',
    (r) => !r.completed && r.revision === 4,
  );
  await check(
    'list_activity',
    {},
    'Cronologia delle quattro modifiche riuscite',
    (r) => r.items.filter((x) => x.kind === 'task' && x.id === id).length === 4,
  );
});
group(
  'Programmazione e invio Sample',
  'default',
  async ({ check, fail, invoke }) => {
    const accounts = await check(
      'list_accounts',
      {},
      'Conferma preventiva dei soli due provider Sample',
      (r) =>
        r.total === 2 && r.items.every((x) => x.provider_id === 'sample' && x.access === 'send'),
    );
    assert.ok(
      accounts.items.length === 2 &&
        accounts.items.every(
          (x) => x.provider_id === 'sample' && x.email.endsWith('@example.invalid'),
        ),
    );
    const dr = await check(
      'create_draft',
      d,
      'Preparazione della bozza locale',
      (r) => r.to === d.to[0],
    );
    const args = { id: dr.id, expected_revision: dr.revision, idempotency_key: 'qa-sched' };
    await fail('schedule_draft', args, 'Programmazione con data assente rifiutata', 'validation');
    await fail(
      'schedule_draft',
      { ...args, date: '2000-01-01T10:00:00+01:00' },
      'Programmazione nel passato rifiutata',
      'validation',
    );
    const payload = { ...args, date };
    let op = await check(
      'schedule_draft',
      payload,
      'Operazione futura programmata e annullabile',
      (r) =>
        r.status === 'scheduled' && r.can_cancel && r.send_at === Date.parse(payload.date) / 1000,
    );
    await check(
      'schedule_draft',
      payload,
      'Programmazione ripetuta non crea due invii',
      (r) => r.id === op.id,
    );
    await check(
      'list_outbox',
      {},
      'Una sola operazione in uscita',
      (r) => r.total === 1 && r.items[0].id === op.id,
    );
    await check(
      'get_operation',
      { id: op.id },
      'Stato programmato disponibile per ID',
      (r) => r.status === 'scheduled',
    );
    await check(
      'cancel_scheduled_send',
      { id: op.id },
      'Annullamento dell’operazione futura',
      (r) => r.status === 'cancelled',
    );
    await fail(
      'cancel_operation',
      { id: op.id },
      'Secondo annullamento senza effetto',
      'cannot_cancel',
    );
    await fail(
      'retry_operation',
      { id: op.id },
      'Conferma necessaria per riprovare l’operazione annullata',
      'review_required',
    );
    await check(
      'read_draft',
      { id: dr.id },
      'Il testo della bozza annullata è recuperabile',
      (r) => r.body.text === d.body,
    );
    await fail(
      'sync_drafts',
      { account_id: 1 },
      'Bozze remote indisponibili su Sample',
      'unsupported_capability',
    );
    await fail(
      'authorize_calendar',
      { account_id: 1 },
      'Account Sample non avvia il consenso Google',
      'sign_in_required',
    );
    await check(
      'sync_calendar',
      { calendar_id: 'local' },
      'Sincronizzazione del calendario locale',
      (r) => r.status === 'complete' && r.source === 'local',
    );
    let evt = await check(
      'create_event',
      ev,
      'Preparazione evento locale per RSVP',
      (r) => r.calendar_id === 'local',
    );
    await fail(
      'respond_to_event',
      { id: evt.id, expected_revision: evt.revision, rsvp: 'accepted' },
      'RSVP non disponibile in calendario locale',
      'unsupported_capability',
    );
    const msg = {
      account_id: 1,
      to: d.to,
      subject: 'Qatest Invio simulato',
      body: 'Test senza recapito',
      idempotency_key: 'qa-sample-only',
    };
    let sent = await check('send_email', msg, 'Invio simulato con provider Sample', (r) =>
      ['sent', 'queued'].includes(r.status),
    );
    await check(
      'send_email',
      msg,
      'Ripetizione idempotente dell’invio su Sample',
      (r) => r.id === sent.id,
    );
    await fail(
      'send_email',
      { ...msg, body: 'Cambio testo' },
      'Contenuto cambiato a parità di chiave respinto',
      'idempotency_conflict',
    );
    // The worker of the MCP process delivers it at its next pass, up to a second later.
    for (let i = 0; i < 50; i++) {
      if ((await invoke('get_operation', { id: sent.id })).data?.status === 'sent') break;
      await new Promise((r) => setTimeout(r, 200));
    }
    await check(
      'list_operations',
      {},
      'Una consegna simulata distinta dall’operazione annullata',
      (r) => r.total === 2 && r.items.some((i) => i.id === sent.id && i.status === 'sent'),
    );
    await check(
      'list_emails',
      { folder: 'Sent' },
      'Una sola copia del messaggio inviato nella posta Sample',
      (r) => r.items.filter((x) => x.subject === msg.subject).length === 1,
    );
  },
  'Send',
);
group('Etichette e disponibilità', 'default', async ({ check, fail }) => {
  let a = await check(
    'manage_label',
    { scope: 'local', account_id: 1, action: 'create', name: 'QA' },
    'Creazione etichetta locale',
    (r) => r.labels.includes('QA'),
  );
  let b = await check(
    'manage_label',
    {
      scope: 'local',
      account_id: 1,
      action: 'rename',
      name: 'QA',
      new_name: 'QA2',
      expected_revision: a.revision,
    },
    'Rinomina dell’etichetta locale',
    (r) => r.labels.includes('QA2') && !r.labels.includes('QA'),
  );
  await fail(
    'manage_label',
    { scope: 'local', account_id: 1, action: 'delete', name: 'QA2', expected_revision: a.revision },
    'Eliminazione obsoleta dell’etichetta respinta',
    'revision_conflict',
  );
  await check(
    'manage_label',
    { scope: 'local', account_id: 1, action: 'delete', name: 'QA2', expected_revision: b.revision },
    'Eliminazione etichetta con revisione corretta',
    (r) => !r.labels.includes('QA2'),
  );
  await check(
    'list_labels',
    { account_id: 1 },
    'Restano le cinque etichette iniziali della casella 1',
    (r) => r.total === 5,
  );
  await check(
    'sync_accounts',
    {},
    'Entrambe le caselle Sample segnalano sincronizzazione remota non supportata',
    (r) =>
      r.items.length === 2 &&
      r.items.every((i) => i.status === 'failed' && i.error.code === 'unsupported_capability'),
  );
  await fail(
    'undo_operation',
    { id: 999999 },
    'Richiesta di annullare una voce sconosciuta respinta',
    ['not_found', 'undo_expired', 'validation'],
  );
  await fail(
    'email_action',
    { ids: [3, 999999], action: 'pin' },
    'Insieme con ID sconosciuto respinto',
    'not_found',
  );
  await check(
    'read_email',
    { id: 3 },
    'Il rifiuto non modifica il messaggio valido',
    (r) => !r.pinned,
  );
  await check(
    'email_action',
    { ids: [3, 4, 4], action: 'pin' },
    'Selezione multipla, ID duplicato applicato una sola volta',
    (r) => r.items.length === 2 && r.items.every((x) => x.status === 'succeeded'),
  );
  await check(
    'list_emails',
    { account_id: 1 },
    'Entrambe le righe risultano fissate oltre alla n. 10 già presente',
    (r) => ['3', '4', '10'].every((id) => r.items.some((x) => x.id === id && x.pinned)),
  );
  await check(
    'email_action',
    { ids: [3], action: 'setDue', value: '2027-02-31' },
    'Errore di data segnalato per il singolo messaggio',
    (r) => r.items[0].status === 'failed',
  );
});

const actions = [
  [
    ['pin', 'pinned', true],
    ['unpin', 'pinned', false],
    ['mute', 'muted', true],
    ['unmute', 'muted', false],
    ['markAsSeen', 'read', true],
    ['markAsUnseen', 'read', false],
    ['setAside', 'set_aside', true],
    ['markAsDone', 'done', true],
    ['markAsUndone', 'done', false],
  ],
  [
    ['snooze', 'snoozed_until', epoch, date],
    ['unsnooze', 'snoozed_until', null],
    ['changeReminder', 'reminder_at', epoch, date],
    ['clearReminder', 'reminder_at', null],
    ['setDue', 'due', epoch, date],
    ['clearDue', 'due', null],
    ['attachLabel', 'labels', true, 'QA'],
    ['detachLabel', 'labels', false, 'QA'],
  ],
  [
    ['archive', 'folder', 'Archive'],
    ['moveToTrash', 'folder', 'Trash'],
    ['moveToFolder', 'folder', 'Prove', 'Prove'],
    ['markAsSpam', 'folder', 'Spam'],
    ['moveToInbox', 'folder', 'Inbox'],
    ['markThreadAsPriority', 'priority_thread', true],
    ['unmarkThreadAsPriority', 'priority_thread', false],
    ['changeCategoryNotification', 'category', 'Notification'],
    ['changeCategoryNewsletters', 'category', 'Newsletter'],
    ['changeCategoryPersonal', 'category', 'Personal'],
  ],
];
for (let range of actions)
  group('Azioni sulla posta', 'default', async ({ invoke, log }) => {
    for (let [action, key, expect, value] of range) {
      let result = await invoke('email_action', { ids: [3], action, value }),
        mail = await invoke('read_email', { id: 3 });
      let observed = key === 'labels' ? mail.data?.labels.includes('QA') : mail.data?.[key];
      let pass = result.data?.items?.[0]?.status === 'succeeded' && observed === expect;
      log(action + ' → ' + key + ' = ' + expect, pass, pass ? '' : String(observed));
    }
  });

group('Importazione audio sintetico', 'default', async ({ check, invoke, log, dir }) => {
  const samples = 2 * 16000;
  const wave = Buffer.alloc(44 + samples * 2);
  wave.write('RIFF');
  wave.writeUInt32LE(wave.length - 8, 4);
  wave.write('WAVEfmt ', 8);
  wave.writeUInt32LE(16, 16);
  wave.writeUInt16LE(1, 20);
  wave.writeUInt16LE(1, 22);
  wave.writeUInt32LE(16000, 24);
  wave.writeUInt32LE(32000, 28);
  wave.writeUInt16LE(2, 32);
  wave.writeUInt16LE(16, 34);
  wave.write('data', 36);
  wave.writeUInt32LE(samples * 2, 40);
  for (let i = 0; i < samples; i++)
    wave.writeInt16LE(Math.round(1800 * Math.sin((440 * 2 * Math.PI * i) / 16000)), 44 + i * 2);
  fs.mkdirSync(path.join(dir, 'source'));
  let file = path.join(dir, 'source', 'QA-440.wav');
  fs.writeFileSync(file, wave);
  let f = await check(
    'register_file',
    { path: file },
    'Importazione di due secondi di tono WAV generato',
    (r) => r.handle && r.size === wave.length,
  );
  let args = { handle: f.handle, idempotency_key: 'qa-audio' };
  let m = await check(
    'import_meeting',
    args,
    'Creazione della riunione tramite WAV',
    (r) => r.id && r.jobs.length === 1 && r.jobs[0].kind === 'import',
  );
  let job;
  for (let i = 0; i < 15; i++) {
    job = await invoke('get_meeting_job', { id: m.id, job_id: m.jobs[0].id });
    if (job.data?.state === 'completed' || job.data?.state === 'failed' || job.error) break;
    await new Promise((r) => setTimeout(r, 200));
  }
  log(
    'Operazione di importazione completata',
    job.data?.state === 'completed',
    job.data?.state ?? job.error?.code,
  );
  await check(
    'read_meeting',
    { id: m.id },
    'La riunione contiene due secondi di audio',
    (r) => r.has_audio && r.capture.saved_ms === 2000,
  );
  await check(
    'import_meeting',
    args,
    'Ripetere la richiesta dà la stessa registrazione',
    (r) => r.id === m.id,
  );
  await check('list_meetings', {}, 'Una sola registrazione aggiunta', (r) => r.total === 2);
});
group('Assistente offline', 'ai', async ({ check }) => {
  await check(
    'classify_email',
    { id: 3 },
    'Proposta di classificazione senza modifica automatica',
    (r) => r.applied === false && r.category,
  );
  await check(
    'generate_reply',
    { id: 3, idempotency_key: 'qa-ai-reply' },
    'Generazione di una bozza offline diretta al mittente Sample',
    (r) => r.to === 'sender3@example.invalid' && r.body.trim(),
  );
  await check(
    'list_operations',
    {},
    'Nessuna consegna dopo la sola generazione',
    (r) => r.total === 0,
  );
});

try {
  for (const run of suites) await run();
  const missing = catalog.filter((name) => !instruments.has(name));
  console.log(
    results.filter(Boolean).length,
    '/',
    results.length,
    'checks passed;',
    instruments.size,
    'tools called',
  );
  assert.deepEqual(missing, [], 'Untested tools');
  assert.ok(results.every(Boolean), 'MCP failures');
  const cases = fs
    .readFileSync(path.join(root, 'docs/playbook/mcp.md'), 'utf8')
    .match(/^\| \d+ \|/gm);
  assert.equal(results.length, cases.length, 'Each MCP check needs a row in the playbook');
} finally {
  fs.rmSync(scratch, { recursive: true, force: true, maxRetries: 3 });
}
