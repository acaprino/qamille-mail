// Screenshots of the views of the Compatto look, for the user to look at (spec 2026-11-08 ark-compatto,
// §10.5; plan Tasks 12 and 20). Sample data only, in a Vite server of its own on a free port (or the one
// named with --url). Output goes to checks/compatto/, which git ignores.
//
//   node scripts/capture-compatto.mjs                 every view, both themes, 1440x900 and 1000x700, and a few at 480x800
//   node scripts/capture-compatto.mjs --only mail     one view (or several: --only mail,reader)
//   node scripts/capture-compatto.mjs --out <dir>     write there instead of checks/compatto/
//   node scripts/capture-compatto.mjs --scales        also the mail view and a dialog at Windows scales
//                                                      100, 125 and 150% (deviceScaleFactor 1, 1.25, 1.5)
//   node scripts/capture-compatto.mjs --locale it-IT  the language of the app (default en-US)
//   node scripts/capture-compatto.mjs --url <base>    use a running preview instead of starting Vite
//
// Files: <view>-<theme>-<width>x<height>.png, and with --scales scale-<theme>-<factor>-<view>.png.
// A view the preview cannot show yet (a screen not restyled, a control not built) is skipped with a
// note and the others are still taken.
import { chromium } from '@playwright/test';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { withConversation } from '../tests/support/conversation-fixture.mjs';
import { undoNotices } from '../tests/support/undo.mjs';

const desktop = path.resolve(import.meta.dirname, '..');
const repo = path.resolve(desktop, '..');

// ---------- Options ----------
const args = process.argv.slice(2);
const option = (name) => {
  const at = args.indexOf(name);
  return at >= 0 ? args[at + 1] : undefined;
};
const known = new Set(['--out', '--only', '--scales', '--locale', '--url']);
for (const arg of args.filter((a) => a.startsWith('--')))
  if (!known.has(arg)) {
    console.error(`Unknown option ${arg}. Options: ${[...known].join(' ')}`);
    process.exit(2);
  }
const outDir = path.resolve(option('--out') ?? path.join(repo, 'checks', 'compatto'));
const onlyViews = option('--only')?.split(',').map((v) => v.trim()).filter(Boolean);
const withScales = args.includes('--scales');
const locale = option('--locale') ?? 'en-US';
const baseOption = option('--url');

const THEMES = ['light', 'dark'];
const SIZES = [
  { width: 1440, height: 900 },
  { width: 1000, height: 700 },
];
const SCALES = [1, 1.25, 1.5];
const SCALE_VIEWS = ['mail', 'modal'];
// A window of a phone's width: the panes stack and the places move.
const NARROW = { width: 480, height: 800 };
const NARROW_VIEWS = ['list', 'reader', 'calendar', 'contacts', 'modal', 'drawer', 'settings-accounts', 'account-add'];

// ---------- Views ----------
// A view is reached from a fresh load of the app. `skip(reason)` ends it without a screenshot.
class Skip extends Error {}
const skip = (reason) => {
  throw new Skip(reason);
};

const either = (it, en) => new RegExp(`^(?:${it}|${en})(?:\\s*\\d+)?$`, 'i');
const button = (scope, it, en) => scope.getByRole('button', { name: either(it, en) }).first();
// The places are in the title bar, in a row under it, or at the foot of a narrow window.
const place = (page, it, en) => button(page.locator('[data-slot="toolbar-tabs"]'), it, en).click();
const visible = async (locator, ms = 4000) => {
  try {
    await locator.first().waitFor({ state: 'visible', timeout: ms });
    return true;
  } catch {
    return false;
  }
};
// A narrow window opens on the message: the list is one step back.
const showList = async (page) => {
  if (page.viewportSize().width === NARROW.width) await button(page, 'Torna ai messaggi', 'Back to messages').click();
};
const openMail = async (page, text) => {
  await showList(page);
  await page.locator('[data-mail-open]', { hasText: text }).first().click();
  await page.locator('.message-title').waitFor();
};
// On a narrow window the sidebar is a drawer, which closes at every choice.
const openDrawer = async (page) => {
  if (page.viewportSize().width !== NARROW.width) return;
  await page.getByRole('button', { name: either('Apri il menu', 'Open the menu') }).first().click();
  await page.locator('[data-slot="workspace-switcher"]').waitFor();
};
// A section of the settings, by its name in the sidebar.
const section = (it, en) => ({
  async go(page) {
    await openDrawer(page);
    await button(page, 'Impostazioni', 'Settings').click();
    await page.locator('.settings-content').waitFor();
    await openDrawer(page);
    await button(page.locator('.settings-nav'), it, en).click();
  },
});

// Settings → Accounts, and the window that adds one.
const accounts = section('Account', 'Accounts');
const addAccount = async (page) => {
  await accounts.go(page);
  await button(page, 'Aggiungi account', 'Add account').click();
  await page.getByRole('dialog').waitFor();
};

const VIEWS = {
  // The list alone, as the app opens.
  list: { conversation: true, go: showList },
  // The list with a conversation open and a message of it in the reader.
  mail: {
    conversation: true,
    async go(page) {
      const row = page.locator('.mail-row', { hasText: 'Launch plan' }).first();
      if (!(await visible(row))) skip('the conversation fixture is not in the list');
      const toggle = row.locator('.thread-toggle').first();
      if (await toggle.count()) await toggle.click();
      await row.locator('[data-mail-open]').first().click();
      await page.locator('.message-title').waitFor();
    },
  },
  // The sidebar shrunk to its icons, as a drawer on a narrow window, and with the account chooser open.
  rail: { conversation: true, go: (page) => button(page, 'Comprimi la barra laterale', 'Collapse the sidebar').click() },
  drawer: {
    async go(page) {
      if (page.viewportSize().width !== NARROW.width) skip('the sidebar is a drawer only on a narrow window');
      await showList(page);
      await openDrawer(page);
    },
  },
  chooser: {
    mailboxes: true,
    async go(page) {
      await page.locator('[data-slot="workspace-switcher"]').click();
      await page.getByRole('menu').waitFor();
    },
  },
  // A single message with an attachment, as the reader shows it.
  reader: { go: (page) => openMail(page, 'Q4') },
  summary: {
    async go(page) {
      await openMail(page, 'Q4');
      await button(page, 'Riassumi con l’IA', 'Summarize with AI').click();
      await page.getByRole('heading', { name: either('Riassunto del messaggio', 'Message summary') }).waitFor();
    },
  },
  selection: {
    async go(page) {
      await button(page, 'Seleziona messaggi', 'Select messages').click();
      // The box covers its input, which a press never reaches.
      const boxes = page.locator('.mail-row [data-scope="checkbox"][data-part="root"]');
      await boxes.nth(0).click();
      await boxes.nth(1).click();
    },
  },
  search: {
    async go(page) {
      await page.locator('.global-search').getByRole('searchbox').or(page.getByRole('searchbox')).first().fill('review');
      await page.waitForTimeout(900);
      await page.keyboard.press('Escape');
    },
  },
  filters: {
    async go(page) {
      await page.getByRole('searchbox').first().click();
      await page.locator('#search-filters-popover').waitFor();
    },
  },
  tasks: { go: (page) => button(page, 'Da fare', 'Tasks').click() },
  drafts: {
    async go(page) {
      await page.locator('[data-compose-main]').click();
      await page.locator('.composer-panel').waitFor();
      await page.getByRole('textbox', { name: either('Oggetto', 'Subject') }).fill('Note per la riunione di giovedì');
      await button(page, 'Salva e chiudi la bozza', 'Save and close draft').click();
      await button(page, 'Bozze', 'Drafts').click();
    },
  },
  composer: {
    async go(page) {
      await page.locator('[data-compose-main]').click();
      await page.locator('.composer-panel').waitFor();
    },
  },
  undo: {
    async go(page) {
      await openMail(page, 'Q4');
      await button(page, 'Completa', 'Done').click();
      await undoNotices(page).first().waitFor();
    },
  },
  history: {
    async go(page) {
      await page.locator('[data-activity="toggle"]').click();
    },
  },
  // The menu behind "More actions" in the reader.
  menu: {
    async go(page) {
      await openMail(page, 'Q4');
      await page.getByRole('button', { name: either('Altre azioni sul messaggio', 'More message actions') }).first().click();
      if (!(await visible(page.getByRole('menu')))) skip('the menu did not open');
    },
  },
  calendar: { go: (page) => place(page, 'Calendario', 'Calendar') },
  event: {
    async go(page) {
      await place(page, 'Calendario', 'Calendar');
      await button(page, 'Nuovo evento', 'New event').click();
      await page.getByRole('dialog').first().waitFor();
    },
  },
  meetings: { go: (page) => place(page, 'Riunioni', 'Meetings') },
  contacts: { go: (page) => place(page, 'Rubrica', 'Contacts') },
  contact: {
    async go(page) {
      await place(page, 'Rubrica', 'Contacts');
      await page.locator('.contacts-page [data-slot=item-row]').first().click();
    },
  },
  // A centred dialog: the new-contact form.
  modal: {
    async go(page) {
      await place(page, 'Rubrica', 'Contacts');
      await button(page.locator('.contacts-page'), 'Nuovo contatto', 'New contact').click();
      if (!(await visible(page.getByRole('dialog')))) skip('the dialog did not open');
    },
  },
  // The same dialog when Save is refused: the reason stands beside the button, whatever the height of the window.
  'modal-error': {
    async go(page) {
      await VIEWS.modal.go(page);
      await button(page.getByRole('dialog'), 'Salva', 'Save').click();
      await page.getByRole('dialog').getByRole('alert').waitFor();
    },
  },
  merge: {
    async go(page) {
      await place(page, 'Rubrica', 'Contacts');
      await page.getByRole('button', { name: /^(Duplicati|Duplicates)/ }).first().click();
      await button(page, 'Unisci…', 'Merge…').click();
      await page.getByRole('dialog').waitFor();
    },
  },
  assistant: { go: (page) => place(page, 'Assistente', 'Assistant') },
  settings: section('Generali', 'General'),
  'settings-look': section('Colori e densità', 'Colours and density'),
  'settings-accounts': { mailboxes: true, go: accounts.go },
  'account-menu': {
    mailboxes: true,
    async go(page) {
      await accounts.go(page);
      await page.getByRole('button', { name: /^(Azioni per|Actions for) / }).first().click();
      await page.getByRole('menu').waitFor();
    },
  },
  'account-add': { mailboxes: true, go: addAccount },
  'account-pec': {
    mailboxes: true,
    async go(page) {
      await addAccount(page);
      await page.getByRole('dialog').getByRole('button', { name: /^(PEC|Posta certificata|Certified)/ }).click();
      await page.getByRole('dialog').getByLabel(/^Password/).waitFor();
    },
  },
  'settings-signatures': section('Firme e alias', 'Signatures and aliases'),
  'settings-storage': section('Archivio locale', 'Local storage'),
  'settings-search': section('Ricerca', 'Search'),
  'settings-assistant': section('Assistente', 'Assistant'),
  'settings-compute': section('Calcolo', 'Compute'),
  'settings-agents': section('Accesso agenti', 'Agent access'),
  'settings-contacts': section('Rubrica', 'Contacts'),
  'settings-meetings': section('Riunioni', 'Meetings'),
};

const unknownViews = (onlyViews ?? []).filter((v) => !(v in VIEWS));
if (unknownViews.length) {
  console.error(`Unknown view: ${unknownViews.join(', ')}. Views: ${Object.keys(VIEWS).join(', ')}`);
  process.exit(2);
}
const viewNames = onlyViews ?? Object.keys(VIEWS);

// ---------- Server ----------
const freePort = () =>
  new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
  });

let server;
let base = baseOption;
if (!base) {
  const port = await freePort();
  base = `http://127.0.0.1:${port}`;
  server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', String(port), '--strictPort'], {
    cwd: desktop,
    windowsHide: true,
    stdio: 'pipe',
  });
  let output = '';
  server.stdout.on('data', (data) => (output += data));
  server.stderr.on('data', (data) => (output += data));
  for (let attempt = 0; ; attempt++) {
    if (server.exitCode !== null) throw new Error(`Vite stopped: ${output}`);
    try {
      if ((await fetch(base)).ok) break;
    } catch {
      // Still starting.
    }
    if (attempt === 150) {
      server.kill();
      throw new Error(`Vite did not start: ${output}`);
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
}

// ---------- Capture ----------
const sample = JSON.parse(fs.readFileSync(path.join(desktop, 'src/lib/sample.json'), 'utf8'));
const withThread = withConversation(sample);
// The sample's accounts are not real mailboxes: these are two of Google and a certified one, on a server that keeps them.
const withMailboxes = {
  ...sample,
  accounts: [
    ...sample.accounts.map((account) => ({ ...account, kind: 'Gmail', provider_id: 'gmail' })),
    { ...sample.accounts[0], id: 3, name: 'Studio PEC', email: 'studio@pec.example.it', color: [56, 142, 110], kind: 'Gmail', provider_id: 'pec', imap_host: 'imaps.pec.aruba.it' },
  ],
};
fs.mkdirSync(outDir, { recursive: true });

const saved = [];
const skipped = [];
const failed = [];
let browser;

// One fresh page per shot: the app starts from its sample data every time.
async function shoot(view, { theme, size, scale = 1 }, file) {
  const context = await browser.newContext({
    locale,
    viewport: size,
    deviceScaleFactor: scale,
    colorScheme: theme,
    reducedMotion: 'reduce',
  });
  try {
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.addInitScript(() => localStorage.setItem('qamille:mail-display', 'threads'));
    const { conversation, mailboxes, go } = VIEWS[view];
    if (mailboxes) await page.addInitScript(() => (window.__previewServer = { connected: true, sync: { available: true } }));
    // Swapped in place of the sample, as the tests do: it adds one conversation to the list.
    await page.route(/\/src\/lib\/sample\.json/, (route) =>
      route.fulfill({ contentType: 'application/javascript', body: `export default ${JSON.stringify(conversation ? withThread : mailboxes ? withMailboxes : sample)};` }),
    );
    page.setDefaultTimeout(12_000);
    await page.goto(base);
    // Attached, not visible: a narrow window may open on the message, with the list one step back.
    await page.locator('.mail-row').first().waitFor({ state: 'attached', timeout: 60000 });
    await go(page);
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(350);
    await page.screenshot({ path: file });
    if (errors.length) console.log(`  note: ${errors.length} page error(s), the first: ${errors[0]}`);
    return true;
  } finally {
    await context.close();
  }
}

async function take(view, shot, file) {
  const name = path.relative(outDir, file);
  try {
    if (await shoot(view, shot, file)) {
      saved.push(name);
      console.log(`saved   ${name}`);
    }
  } catch (error) {
    if (error instanceof Skip) {
      skipped.push(`${view}: ${error.message}`);
      console.log(`skipped ${view} (${shot.theme}${shot.size ? ` ${shot.size.width}x${shot.size.height}` : ''}): ${error.message}`);
    } else {
      failed.push(`${view}: ${String(error.message).split('\n')[0]}`);
      console.log(`FAILED  ${view} (${shot.theme}): ${String(error.message).split('\n')[0]}`);
    }
  }
}

// Every shot on its own page, a few side by side: each loads the whole app from the unbundled preview.
const shots = [];
const shot = (view, how, name) => shots.push(() => take(view, how, path.join(outDir, `${name}.png`)));
for (const view of viewNames) {
  for (const theme of THEMES)
    for (const size of SIZES) shot(view, { theme, size }, `${view}-${theme}-${size.width}x${size.height}`);
  if (NARROW_VIEWS.includes(view)) shot(view, { theme: 'light', size: NARROW }, `${view}-light-${NARROW.width}x${NARROW.height}`);
  if (withScales && SCALE_VIEWS.includes(view))
    for (const theme of THEMES)
      for (const scale of SCALES) shot(view, { theme, size: SIZES[0], scale }, `scale-${theme}-${scale}-${view}`);
}
try {
  browser = await chromium.launch({ channel: 'msedge', headless: true });
  const work = async () => {
    for (let next = shots.shift(); next; next = shots.shift()) await next();
  };
  await Promise.all(Array.from({ length: 4 }, work));
} finally {
  await browser?.close();
  server?.kill();
}

console.log(`\n${saved.length} saved, ${skipped.length} skipped, ${failed.length} failed -> ${outDir}`);
for (const line of skipped) console.log(`  skipped ${line}`);
for (const line of failed) console.log(`  failed  ${line}`);
process.exit(failed.length ? 1 : 0);
