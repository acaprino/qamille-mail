// The tests of tests/, against one Vite server of the preview on a free port. Synthetic data only.
//
//   npm run test:browser                    every browser test, one at a time
//   npm run test:browser -- --group mail    the browser tests of one group (the release runs the groups before its build)
//   npm run test:browser -- smoke undo      those
//   npm run test:unit                       the tests that drive no browser, without Vite
//
// The *-native tests need the built app and are not part of this: see their own npm scripts.
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';

const desktop = path.resolve(import.meta.dirname, '..');
const tests = path.join(desktop, 'tests');

// The browser tests, by the part of Qamille a person uses: each one a flow of the app on the preview.
const GROUPS = {
  mail: [
    'attachment-panel', 'attachment-preview', 'done-latency', 'mail-display', 'mail-export', 'mail-html', 'mail-opening', 'original', 'recipients',
    'refresh-coalesce', 'schedule-menus', 'shortcut-guard', 'smoke', 'thread-rows', 'undo', 'window-focus',
  ],
  compose: [
    'attachment-import-leases', 'calendar-flow', 'composer-tabs', 'contacts', 'mail-drag-attach', 'meetings', 'remote-search',
    'search', 'send-review',
  ],
  settings: [
    'account-storage', 'account-visibility', 'assistant-server-ui', 'compute-settings', 'google-sign-in', 'mailbox-sync-ui', 'mcp-settings',
    'onboarding-professional', 'password-reset', 'server-connect', 'signup-professional', 'subscription-professional',
    'signatures', 'vault-key',
  ],
};
// These are written for node --test; the rest are plain scripts.
const NODE_TEST = new Set([
  'activity', 'clean-link', 'gmail-simulator', 'assistant-server', 'backend-text', 'backend-text-coverage', 'background-notices', 'calendar-gate', 'close-guards', 'calendar-series', 'conversation-rows', 'events', 'failure-text', 'file-drop', 'github-release',
  'meetings-follow', 'meetings-highlight', 'meetings-view', 'pec', 'people', 'preview-search', 'regional', 'reply-all', 'search-query', 'shortcut-guard', 'thread-tree',
  'message-height', 'notice-topic', 'preload', 'read-failure', 'remote-images', 'saved-searches', 'send-question', 'senders', 'sigrid-sync', 'sigrid-wiring', 'theme-css', 'undo-notices', 'undo-close', 'mailto', 'row-menu', 'notification-open',
]);
// Tools, and checks run by Verify (.github/verify.json) or by themselves, or that take arguments.
// glance-scale also drives the built executable; build-check and first-paint make a production build of their own;
// native-feel, only-sigrid and the checks of test:ui run in Verify's linux job.
const OTHERS = new Set([
  'capture', 'style-tokens', 'ui-usage', 'visual-snapshot', 'visual-compare', 'release-theme-probe',
  'glance-scale', 'tokens-compatto', 'contrast', 'build-check', 'first-paint', 'native-feel', 'only-sigrid',
  'live', // The real program against a Google of its own, only in GitHub Actions: `npm run test:live`.
]);

const files = fs
  .readdirSync(tests)
  .filter((name) => name.endsWith('.mjs') && !name.startsWith('_tmp_'))
  .map((name) => name.slice(0, -'.mjs'.length))
  .filter((name) => !name.endsWith('-native') && !OTHERS.has(name))
  .sort();
const browser = Object.values(GROUPS).flat();
const missing = browser.filter((name) => !files.includes(name));
if (missing.length) {
  console.error(`A group names a test that is not in tests/: ${missing.join(', ')}`);
  process.exit(2);
}
// Every other test drives no browser: a new browser test goes into a group, or it fails here without its preview.
const unit = files.filter((name) => !browser.includes(name));

const args = process.argv.slice(2);
let names;
if (args[0] === '--unit') {
  names = unit;
} else if (args[0] === '--group') {
  names = GROUPS[args[1]];
  if (!names) {
    console.error(`Unknown group: ${args[1]}\nGroups: ${Object.keys(GROUPS).join(', ')}`);
    process.exit(2);
  }
} else if (args.length) {
  const unknown = args.filter((name) => !files.includes(name));
  if (unknown.length) {
    console.error(`Unknown test: ${unknown.join(', ')}\nAvailable: ${files.join(', ')}`);
    process.exit(2);
  }
  names = args;
} else {
  names = browser.toSorted();
}
const needsPreview = names.some((name) => browser.includes(name));

const freePort = () =>
  new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
  });

const port = needsPreview ? await freePort() : 0;
const url = `http://127.0.0.1:${port}`;
// The unit tests need no preview: no server, and no QAMILLE_PREVIEW_URL.
const server = needsPreview
  ? spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', String(port), '--strictPort'], {
      cwd: desktop,
      windowsHide: true,
      stdio: 'pipe',
    })
  : null;
let serverOutput = '';
server?.stdout.on('data', (data) => (serverOutput += data));
server?.stderr.on('data', (data) => (serverOutput += data));

const failures = [];
try {
  for (let attempt = 0; server; attempt++) {
    if (server.exitCode !== null) throw new Error(`Vite stopped: ${serverOutput}`);
    try {
      if ((await fetch(url)).ok) break;
    } catch {
      // Still starting.
    }
    if (attempt === 100) throw new Error(`Vite did not start: ${serverOutput}`);
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  for (const name of names) {
    const started = Date.now();
    const args = NODE_TEST.has(name) ? ['--test', `tests/${name}.mjs`] : [`tests/${name}.mjs`];
    const run = spawnSync(process.execPath, args, {
      cwd: desktop,
      encoding: 'utf8',
      timeout: 300_000,
      maxBuffer: 64 * 1024 * 1024,
      env: server ? { ...process.env, QAMILLE_PREVIEW_URL: url } : process.env,
    });
    const text = `${run.stdout ?? ''}${run.stderr ?? ''}`;
    const seconds = Math.round((Date.now() - started) / 1000);
    const passed = run.status === 0;
    const timedOut = run.error?.code === 'ETIMEDOUT';
    console.log(`${passed ? 'ok  ' : 'FAIL'} ${name} (${seconds}s)${timedOut ? ' TIMED OUT after 300 s' : ''}`);
    if (!passed) {
      failures.push(name);
      const lines = text.split('\n').filter((line) => line.trim());
      // The failures a test tells and goes on from (SOFT FAIL, FAIL STEP) are all printed; of the rest, the last of it.
      const told = lines.filter((line) => /^(SOFT FAIL|FAIL STEP|MOTION)/.test(line));
      // What went wrong first (the error, its locator, the line of the test) comes before the tail, which is often a page snapshot.
      const first = lines
        .filter((line) => /^\s*(\w*Error\b|Locator:|Expected|Received|.*waiting for|.*tests[\\/][\w-]+\.mjs:\d+)/.test(line))
        .slice(0, 14)
        .map((line) => line.slice(0, 240));
      console.log([...told.slice(0, 160), ...first, ...lines.slice(-40)].join('\n'));
    }
  }
} finally {
  server?.kill();
}
console.log(`\n${names.length - failures.length}/${names.length} passed${failures.length ? `; failed: ${failures.join(', ')}` : ''}`);
process.exit(failures.length ? 1 : 0);
