// How much memory Qamille and its WebView2 take with a large mailbox: open, reading, closed to the notification area,
// and what is still running after «Esci». Only on GitHub Actions: node tests/memory-probe.mjs <messages>.
import { execFile, spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { promisify } from 'node:util';
import { compose } from './support/fake-google/index.mjs';
import { delay, startLive, until } from './support/live-app.mjs';
import { executable } from './support/native-app.mjs';
import { CLOSE, command, hidden, again, QUIT } from './live/riavvio.mjs';
import { BRUNO } from './live/dati.mjs';

const MESSAGES = Number(process.argv[2] || 4000);
// The list grows to this many messages with rows copied in the database (the simulated Gmail would take an hour).
const LISTED = Number(process.argv[3] || 0);
const BIG = 'grande.archivio@example.invalid';
const PASSWORD = 'abcdefghijklmnop';
const run = promisify(execFile);
const start = Date.now();
const at = () => `${((Date.now() - start) / 1000).toFixed(0).padStart(4)} s`;
const processes = async () => {
  const script = "Get-CimInstance Win32_Process -Filter \"Name='Qamille.exe' or Name='msedgewebview2.exe'\" | Select-Object ProcessId,ParentProcessId,Name,CommandLine,PrivatePageCount,WorkingSetSize,KernelModeTime,UserModeTime,PeakPageFileUsage | ConvertTo-Json -Compress";
  const { stdout } = await run('pwsh', ['-NoProfile', '-Command', script], { maxBuffer: 1e8 });
  return [stdout.trim() ? JSON.parse(stdout) : []].flat().map((p) => ({
    pid: p.ProcessId, mb: p.PrivatePageCount / 1048576, set: p.WorkingSetSize / 1048576, top: p.PeakPageFileUsage / 1024, cpu: (p.KernelModeTime + p.UserModeTime) / 1e7,
    kind: p.Name === 'Qamille.exe' ? `qamille${/--(mcp|worker)/.exec(p.CommandLine ?? '')?.[0] ?? ''}` : /--utility-sub-type=([\w.]+)/.exec(p.CommandLine)?.[1]?.split('.').at(-1) ?? /--type=([\w-]+)/.exec(p.CommandLine)?.[1] ?? 'browser',
  }));
};
const peak = {};
const sample = async (what) => {
  const all = await processes();
  const total = all.reduce((sum, p) => sum + p.mb, 0);
  for (const p of all) peak[p.kind] = Math.max(peak[p.kind] ?? 0, p.top);
  peak.total = Math.max(peak.total ?? 0, total);
  if (what) console.log(`${at()} ${what}: ${total.toFixed(0)} MB private, ${all.reduce((s, p) => s + p.set, 0).toFixed(0)} MB working set\n        ${all.map((p) => `${p.kind} ${p.mb.toFixed(0)}/${p.set.toFixed(0)}${p.kind.startsWith('qamille') ? ` [highest ${p.top.toFixed(0)}]` : ''}${p.cpu > 5 ? ` (${p.cpu.toFixed(0)} s of CPU)` : ''}`).join(', ')}`);
  return all;
};

let seedWord = 1;
const word = () => { seedWord = (seedWord * 48271) % 2147483647; return (seedWord % 60000).toString(36).padStart(4, 'a'); };
const text = (bytes) => { let out = ''; while (out.length < bytes) out += `${word()} `; return out; };

const app = await startLive(() => {});
let watching = true;
const watch = (async () => { while (watching) { await sample().catch(() => {}); await delay(3000); } })();
try {
  await sample('empty, open');
  const box = app.google.addPerson(BIG, 'Grande archivio', { password: PASSWORD });
  for (let i = MESSAGES; i > 0; i--) {
    const when = new Date(Date.now() - i * 3_600_000);
    const body = text(4000);
    box.add(compose({ from: BRUNO, to: BIG, subject: `Storico ${i} ${word()}`, body, date: when, html: `<table>${body.split(' ').map((w) => `<tr><td style="padding:4px;color:#333">${w}</td></tr>`).join('')}</table>` }), { date: when, flags: ['\\Seen'] });
  }
  console.log(`${at()} ${MESSAGES} messages are on Google`);
  await app.invoke('connect_password', { name: 'Grande archivio', email: BIG, password: PASSWORD });
  await sample('just connected');
  await until('the list of the old mail is here', async () => (await app.invoke('workspace_snapshot')).accounts.find((a) => a.email === BIG)?.history?.complete, { timeout: 900_000, every: 3000 });
  await sample('the old mail is listed');
  if (LISTED) {
    const file = path.join(app.session.data, 'store.json');
    await app.restart(() => {
      const store = JSON.parse(fs.readFileSync(file, 'utf8'));
      const old = store.emails;
      const step = Math.max(...old.map((e) => e.id)) + 1000;
      store.emails = [];
      for (let copy = 0; store.emails.length < LISTED; copy++) for (const e of old) store.emails.push(copy ? { ...e, id: e.id + copy * step, uid: e.uid && e.uid + copy * step, remote_global_id: e.remote_global_id && e.remote_global_id + copy * step, message_id: `${copy}${e.message_id}`, thread_id: `${copy}${e.thread_id}`, date: e.date - copy, remote_locations: e.remote_locations.map((l) => ({ ...l, uid: l.uid + copy * step })) } : e);
      store.next_id = LISTED * 100 + step * 1000;
      fs.writeFileSync(file, JSON.stringify(store, null, 2));
      console.log(`${at()} ${store.emails.length} messages, store.json is ${(fs.statSync(file).size / 1048576).toFixed(0)} MB`);
      fs.rmSync(path.join(app.session.data, 'store.sqlite'), { force: true });
    });
    if (process.argv[4] === 'sqlite') {
      // The start above has copied the mail into store.sqlite, which nothing uses without the marker.
      await app.restart(() => { fs.writeFileSync(path.join(app.session.data, 'store-engine.txt'), 'sqlite\n'); });
    }
    const opened = Date.now();
    await app.page.locator('[data-mail-open]').first().waitFor({ timeout: 300_000 });
    console.log(`${at()} the list is on screen ${Date.now() - opened} ms after the window`);
    await sample('restarted with the long list');
    for (let i = 0; i < 3; i++) { const from = Date.now(); await app.invoke('workspace_snapshot'); console.log(`${at()} workspace_snapshot: ${Date.now() - from} ms`); }
    await delay(30_000);
    await sample('30 s later');
  }
  const indexing = async () => { const [one] = await app.invoke('indexing_status'); return `${one.progress.state}, ${one.progress.indexed} of ${one.listed} indexed`; };
  console.log(`${at()} index: ${await indexing()}`);
  const rows = app.page.locator('[data-mail-open]');
  await rows.first().waitFor();
  for (let i = 0; i < Math.min(12, await rows.count()); i++) { await rows.nth(i).click().catch(() => {}); await delay(700); }
  await sample('after twelve messages opened');
  await delay(20_000);
  await sample('20 s later, still open');
  await app.invoke('close_to_tray_set', { on: true });
  await command(app, CLOSE);
  await hidden(app);
  for (const seconds of [5, 30, 60, 60]) { await delay(seconds * 1000); await sample(`${seconds} s more, closed to the notification area`); }
  console.log(`${at()} index: ${await indexing()}`);

  // A process an assistant keeps: it has the mail of its own.
  await app.invoke('save_mcp_configuration', { config: (await app.invoke('mcp_configuration')).config }).catch((error) => console.log(error.message));
  const mcp = spawn(executable(), ['--mcp'], { env: { ...process.env, QAMILLE_DATA: app.session.data }, stdio: ['pipe', 'pipe', 'inherit'] });
  const lines = readline.createInterface({ input: mcp.stdout })[Symbol.asyncIterator]();
  const ask = async (id, method, params) => { mcp.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`); const from = Date.now(); const { value } = await lines.next(); console.log(`${at()} mcp ${method} ${params?.name ?? ''}: ${Date.now() - from} ms, ${String(value).slice(0, 160)}`); };
  await ask(1, 'initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'probe', version: '1' } });
  mcp.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' })}\n`);
  await sample('with an assistant connected');
  await ask(2, 'tools/list', {});
  await ask(3, 'tools/call', { name: 'list_accounts', arguments: {} });
  await sample('after a tool');
  await delay(15_000);
  await sample('the assistant does nothing');
  const { child } = app.session;
  await again(app);
  await sample('open again');
  await command(app, QUIT);
  await until('Qamille quits', () => child.exitCode !== null, { timeout: 60_000 });
  for (const seconds of [1, 5, 15]) { await delay(seconds * 1000); await sample(`${seconds} s more, after «Esci», the assistant still connected`); }
  mcp.stdin.end();
  await delay(3000);
  await sample('after the assistant closed');
} finally {
  watching = false;
  await watch;
  console.log(`peaks: ${Object.entries(peak).map(([kind, mb]) => `${kind} ${mb.toFixed(0)}`).join(', ')}`);
  await app.stop().catch(() => {});
}
process.exit(0);
