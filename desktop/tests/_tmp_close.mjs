// Temporary: what Windows shows while a frozen page is asked to close.
import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import { delay, launchNative } from './support/native-app.mjs';
const run = promisify(execFile);
const win = async (...args) => (await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File',
  path.join(import.meta.dirname, 'support/win-windows.ps1'), ...args.map(String)])).stdout.trim();
for (const freeze of [false, true]) {
  const session = await launchNative('close-probe');
  const pid = session.child.pid;
  await delay(5000);
  const main = [JSON.parse(await win('windows', pid))].flat().find((w) => w.title.startsWith('Qamille'));
  console.log(`freeze ${freeze}`, JSON.stringify(main));
  const start = Date.now();
  let frozen = 'running';
  if (freeze) void session.page.evaluate(() => { const end = Date.now() + 60000; while (Date.now() < end); }).then(() => { frozen = 'ended'; }, (e) => { frozen = e.message; });
  await delay(2000);
  await win('post', main.hwnd, 0x0112, 0xf060);
  for (let i = 0; i < 12 && session.child.exitCode === null; i++) {
    console.log(`${Date.now() - start} ms, page ${frozen}, exit ${session.child.exitCode}:`, await win('windows', pid));
    await delay(2000);
  }
  console.log('exit', session.child.exitCode, 'after', Date.now() - start);
  console.log(session.output, await fs.readFile(path.join(session.data, 'native.log'), 'utf8').catch(() => 'no native.log'));
  session.child.kill();
  await session.browser.close().catch(() => {});
  await delay(3000);
}
process.exit(0);
