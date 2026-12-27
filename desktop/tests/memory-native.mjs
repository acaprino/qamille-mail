// What Qamille takes with 5,000, 50,000 and 100,000 messages: the time to the first row of the list, what the page asked
// for meanwhile, and the memory a minute later with the window open, with an assistant connected, and closed to the notification area. It prints a table
// for the plan of the conversations (phase 6) and has no limit of its own: tests/live/lento.mjs has the one of the
// release. By hand, on Windows, with the program of a build and no other Qamille open:
//   node tests/memory-native.mjs [messages …]
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { again, CLOSE, command, hidden } from './live/riavvio.mjs';
import { delay, LiveApp, until } from './support/live-app.mjs';
import { assertNoQamilleWindow, executable, openNativeWorkspace, root } from './support/native-app.mjs';
import { processes } from './support/processes.mjs';

const STARTS = 30;
const sizes = process.argv.slice(2).length ? process.argv.slice(2).map(Number) : [5_000, 50_000, 100_000];
const sample = JSON.parse(await fs.readFile(path.join(root, 'desktop/src/lib/sample.json'), 'utf8'));

/** The sample repeated up to `count` messages, each a conversation of its own with some 1,500 characters. Nobody pins
 *  thousands of messages, so only the first ones keep their pin and their dates. */
function mailbox(count) {
  const emails = Array.from({ length: count }, (_, at) => {
    const email = sample.emails[at % sample.emails.length];
    return { ...email, ...(at < sample.emails.length ? {} : { pinned: false, snoozed_until: null, reminder_at: null, due: null }), id: at + 1, message_id: `<${at}@qamille.local>`, thread_id: `t${at}`, attachments: [], body: `${email.body}\n`.repeat(13), date: email.date - at * 600 };
  });
  return { ...sample, emails, drafts: [], next_id: count + 1 };
}
const dead = 'http://127.0.0.1:9';
/** Qamille on a new folder with `count` messages: not a demo, which keeps its mail in store.json. */
async function launch(count) {
  await assertNoQamilleWindow();
  const data = path.join(root, 'checks/memory', `${count}-${Date.now()}`);
  await fs.mkdir(path.join(data, 'webview'), { recursive: true });
  await fs.writeFile(path.join(data, 'background.json'), JSON.stringify({ close_to_tray: false, tray_notice_shown: true }));
  await fs.writeFile(path.join(data, 'mcp-config.json'), JSON.stringify({ profiles: { default: { access: 'ReadOnly' } } }));
  await fs.writeFile(path.join(data, 'store.json'), JSON.stringify(mailbox(count)));
  return new LiveApp(undefined, await openNativeWorkspace(executable(), data, '', 'en', [], { HTTP_PROXY: dead, HTTPS_PROXY: dead, ALL_PROXY: dead, NO_PROXY: '' }));
}
/** An assistant that has asked for a list and stays connected, as a client leaves it. */
async function assistant(data) {
  const child = spawn(executable(), ['--mcp', '--mcp-profile', 'default'], { windowsHide: true, stdio: ['pipe', 'pipe', 'inherit'], env: { ...process.env, QAMILLE_DATA: data } });
  let answers = '';
  child.stdout.on('data', (bytes) => { answers += bytes; });
  const send = (message) => child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', ...message })}\n`);
  send({ id: 1, method: 'initialize', params: { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'memory', version: '1' } } });
  send({ method: 'notifications/initialized' });
  send({ id: 2, method: 'tools/call', params: { name: 'semantic_search', arguments: { query: 'proposal budget' } } });
  await until('the assistant has its answer', () => answers.trim().split('\n').length >= 2, { timeout: 60_000 });
  return child;
}
/** What the page of a start did before its first row: when it began, and the commands it asked for. */
async function asked(app, from) {
  const { origin, calls } = await app.page.evaluate(() => ({
    origin: performance.timeOrigin,
    calls: performance.getEntriesByType('resource').filter((entry) => entry.name.includes('ipc.localhost')).map((entry) => [entry.name.split('/').pop(), entry.startTime, entry.duration]),
  }));
  return `the page began at ${Math.round(origin - from)} ms and asked ${calls.map(([name, at, took]) => `${name} at ${Math.round(at)} for ${Math.round(took)}`).join(', ')}`;
}
/** Whether every account has its conversations: until then a list reads the headers of all its messages. */
function built(data) {
  const store = new DatabaseSync(path.join(data, 'store.sqlite'), { readOnly: true });
  try {
    return store.prepare("SELECT (SELECT count(DISTINCT account_id) FROM emails) = (SELECT count(*) FROM conversation_state WHERE status = 'ready') AS all_of_them").get().all_of_them === 1;
  } finally { store.close(); }
}
const kind = (one, app) => one.name !== 'Qamille.exe' ? 'WebView2' : one.pid === app.session.child.pid ? 'Qamille' : 'its helpers';
async function measured(size, state, app, mcp) {
  await delay(60_000);
  const groups = new Map();
  const add = (name, one) => { const [mb, resident] = groups.get(name) ?? [0, 0]; groups.set(name, [mb + one.mb, resident + one.resident]); };
  for (const one of await processes(app.session.child.pid)) add(kind(one, app), one);
  if (mcp) for (const one of await processes(mcp.pid)) add('MCP', one);
  const all = [...groups.values()].reduce(([a, b], [mb, resident]) => [a + mb, b + resident], [0, 0]);
  const cell = ([mb, resident]) => `${mb} / ${resident}`;
  console.log(`| ${size} | ${state} | ${[...groups].map(([name, value]) => `${name} ${cell(value)}`).join(', ')} | ${cell(all)} |`);
}

console.log('| messages | state after a minute | MB committed / in RAM, both private | together |\n| ---: | --- | --- | ---: |');
for (const size of sizes) {
  const app = await launch(size);
  const row = () => app.page.locator('[data-mail-open]').first().waitFor({ timeout: 120_000 });
  try {
    await row();
    // The conversations are made in the first minutes: the times are of the starts after them.
    const opened = Date.now();
    await until('the conversations are made', () => built(app.session.data), { timeout: 900_000 });
    console.log(`the conversations were ready ${Math.round((Date.now() - opened) / 1000)} s after the first row`);
    const times = [];
    for (let n = 0; n < STARTS; n++) {
      let from;
      await app.restart(() => { from = Date.now(); });
      await row();
      times.push(Date.now() - from);
      if (n === STARTS - 1) console.log(`the last start: ${await asked(app, from)}`);
    }
    const indexed = await app.invoke('indexing_status');
    console.log(`the words of ${indexed.map((account) => `${account.indexed_present} messages of ${account.listed} (${account.progress.state})`).join(', ')} are in the index`);
    const [first] = times;
    times.sort((a, b) => a - b);
    console.log(`${size} messages, from the start to the first row: first ${first} ms, median ${times[STARTS / 2]} ms, p95 ${times[Math.ceil(STARTS * 0.95) - 1]} ms (${STARTS} starts, looked at every 250 ms)`);
    await measured(size, 'window open', app);
    const mcp = await assistant(app.session.data);
    await measured(size, 'window open, assistant connected', app, mcp);
    await app.invoke('close_to_tray_set', { on: true });
    await command(app, CLOSE);
    await hidden(app);
    await measured(size, 'closed, assistant connected', app, mcp);
    mcp.stdin.end();
    await measured(size, 'closed', app);
    await again(app);
    await app.invoke('close_to_tray_set', { on: false });
  } finally { await app.session.stop(); }
}
