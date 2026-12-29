// Every sentence that Rust gives to an error or to a notice has its Italian (`src/lib/backend-text.ts`, `vault.ts` or
// `search.ts`). PENDING holds the ones that still have none: the person reads `failureItalian` for them.
// Only the sentences written inside `AppError::…(…)` and a notice are read; an error that is a plain `String` is not.
//   node --test tests/backend-text-coverage.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { translated } from '../src/lib/failure-text.ts';

const root = path.resolve(import.meta.dirname, '../..');
// Read by an assistant or in a terminal, never in the interface. The calendar page works through its MCP tools.
const ELSEWHERE = /^app\/src\/(bin\/|adapters\/mcp(\.rs|\/(?!calendar\.rs))|infrastructure\/providers\/gmail\/command\.rs|infrastructure\/fake_compute\.rs)/;

/** The sentences with no Italian yet, as Rust writes them. The list only shrinks, and LEFT with it. */
const LEFT = 135;
const PENDING = [
  // application/accounts.rs
  'Mailbox identifiers exhausted',
  'Pending cleanup belongs to an active mailbox',
  // application/contact_sync.rs
  'Contacts write lock failed',
  'Cannot identify the Google contact creation',
  // application/contacts.rs
  'Contacts transaction ran twice',
  'Contacts transaction did not run',
  // application/mail.rs
  'Mail reader lock failed',
  'Announced mail lock failed',
  'Unknown schedule menu: {kind}',
  // application/mcp_outbox.rs
  '{key} is required',
  'Use RFC3339 or YYYY-MM-DDTHH:MM',
  'The key was already used for another delivery',
  'expected_revision is required',
  'idempotency_key is required',
  'date is required',
  'Invalid account_id',
  'Key already used with other message content',
  'format must be plain, html or rich',
  'Attachments must be authorized managed file handles',
  'Unknown outbox tool',
  'direction must be pull, push or both',
  // application/meeting_ports.rs
  'MCP AI authorization is unavailable',
  // application/ports.rs
  'Cannot identify the credential update',
  'No mailbox report for this account',
  'Named profile delivery authorization is unavailable',
  // application/sync.rs
  'No random numbers for the synchronization state',
  // infrastructure/assistant_install.rs
  'The user home directory is unavailable',
  'An interrupted integration recovery record is invalid; existing files were preserved',
  'An interrupted integration recovery record has an unexpected destination; existing files were preserved',
  'The integration ownership record is invalid; no client files were changed',
  'The integration ownership record belongs to another application',
  'The Qamille executable has no filename',
  'Assistant installation paths must be absolute',
  'The installed Qamille executable is unavailable',
  'The integration contains an invalid relative path',
  'Codex configuration is not UTF-8',
  'Assistant configuration must be a JSON object',
  'mcp_servers must be a TOML table',
  'The Qamille MCP environment must be a TOML table',
  'mcpServers must be a JSON object',
  'The personal plugin catalog must have a name and a plugins array',
  'Installation file has no filename',
  'Invalid interrupted integration destination',
  'Invalid interrupted integration recovery record; existing files were preserved',
  'An interrupted integration backup was modified; it was preserved for manual recovery',
  'Installation file has no parent directory',
  'Cannot open the Qamille executable: {e}',
  'Cannot stage the managed executable: {e}',
  'Cannot copy the managed executable: {e}',
  'Cannot publish the managed executable: {e}',
  // infrastructure/assistant_packages.rs
  'The Qamille executable and data directory are required',
  'Select a skill or MCP server to package',
  'Unknown assistant package target',
  'The Qamille executable is empty',
  'Package files need a safe relative archive path',
  'Duplicate file in assistant package',
  // infrastructure/browser_sign_in.rs
  'No randomness available',
  // infrastructure/contact_repository.rs
  'Contacts lock failed',
  // infrastructure/conversation_store.rs
  'The conversations could not be started',
  'The conversations do not match the messages',
  // infrastructure/google_people.rs
  'Unsupported contacts HTTP method',
  'Contacts field mask changed',
  // infrastructure/lexical_index.rs
  'Message identifier exceeds SQLite range',
  // infrastructure/portable_files.rs
  'A portable file reference leaves the data directory',
  'Attachment import identity unavailable',
  'Managed attachment directory is invalid',
  'Attachment import lock is invalid',
  'Attachment staging lock failed',
  'Attachment staging directory is invalid',
  'Invalid attachment import identity',
  'Attachment staging format is unsupported',
  'Attachment staging lock is invalid',
  'Attachment staging path leaves managed storage',
  // infrastructure/provider_registry.rs
  'Provider IDs use lowercase letters, digits, underscores and hyphens',
  'Provider adapter already registered',
  'No remote index for this account',
  // infrastructure/sqlite_messages.rs
  'The connection is gone',
  // infrastructure/sqlite_store.rs
  'A write was started while another write of the same store is running on this thread',
  'Expected a plain enum value, got {other}',
  'Saved search has no identity',
  'Saved searches are missing',
  'Mail database has an unreadable id counter',
  // infrastructure/store_migration.rs
  'The mail store engine marker is invalid',
  'The mail store engine marker could not be read: {error}',
  'The new mail database does not hold everything the mail file has',
  // adapters/mcp/calendar.rs
  '{key} must be a positive ID',
  'Calendar is outside this MCP profile',
  'Unknown calendar tool',
  'Calendar changes require Send access',
  'This profile has no remote calendars',
  'Calendar operation not found',
  'Operation belongs to another calendar/account',
  'Invalid calendar cursor',
  'This is a remote event: use its account_id, calendar_id and provider event ID',
  'minutes must be from 1 to 1440',
  'Attendees must be an array of addresses',
  'send_updates must be all, externalOnly, or none',
  'idempotency_key is too long',
  'Event edit is missing',
  'Invalid RSVP',
  'Following scope is only valid for an update or deletion',
  'Series ID missing',
  'Series boundary out of range',
  'Google event has no ID',
  'Calendar ID reservation missing',
  'weekdays must contain integers 1–7',
  'date must use YYYY-MM-DD',
  'Choose either an ICS file handle or inline ics text',
  'ICS input exceeds 1 MiB',
  'An ICS file handle or inline ics text is required',
  'Nested VEVENT',
  'Unexpected END:VEVENT',
  'ICS events need SUMMARY, DTSTART and DTEND',
  'Invalid all-day ICS date',
  'Invalid UTC ICS timestamp',
  'Floating ICS times need an explicit TZID',
  'Invalid ICS date-time',
  'Unclosed VEVENT',
  'ICS contains no VEVENT entries',
  'Import at most 100 events per request',
  // application/meetings/playback.rs
  'Invalid audio playback range',
  'Audio playback returned an incomplete range',
  // infrastructure/providers/gmail/gmail_drafts.rs
  'Invalid remote draft identifier',
  'Missing remote draft id',
  'Invalid Gmail pagination token',
  'Gmail label id missing',
  'Invalid label id returned by Gmail',
  'new_name is required',
  'action must be create, rename or delete',
  // infrastructure/providers/gmail/api/mailbox.rs
  'Invalid Gmail identifier',
  // infrastructure/providers/gmail/api/mod.rs
  'Invalid Gmail message identifier',
  'Invalid Gmail request',
  // src-tauri: runtime.rs
  '{first}. {second}',
  // src-tauri: commands/assistant_installation.rs
  'Assistant installation result is unavailable',
  'Unknown assistant',
];

/** Sentences put together from two pieces: an example of what the person gets. */
const COMPOSED = {
  '{what}: {}': 'Gmail draft read failed: http status: 503',
  '{LIMITS}{what}. Qamille can ask again in {} min.': 'Gmail limits the requests for this mailbox. Qamille can ask again in 3 min.',
  '{} {error}': 'Windows did not accept the change: os error 5',
};

/** The code with its comments and strings blanked, in the same places, and the text of each string by where it starts. */
function split(source) {
  const texts = new Map();
  const code = source.replace(
    /\/\/[^\n]*|\/\*[\s\S]*?\*\/|\b[bc]?r(#*)"[\s\S]*?"\1|\b[bc]?"(?:[^"\\]|\\[\s\S])*"|"(?:[^"\\]|\\[\s\S])*"|'(?:[^'\\\n]|\\(?:u\{[^}]*\}|x..|.))'/g,
    (token, hashes, at) => {
      if (/["#]$/.test(token) && !token.startsWith('/')) {
        const inner = token.slice(token.indexOf('"') + 1, token.lastIndexOf('"'));
        texts.set(at, hashes !== undefined ? inner : inner.replace(/\\\r?\n\s*/g, '')
          .replace(/\\u\{(\w+)\}/g, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
          .replace(/\\(.)/g, (_, one) => ({ n: '\n', r: '\r', t: '\t' })[one] ?? one));
      }
      return token.replace(/[^\n]/g, ' ');
    },
  );
  return { code, texts };
}

/** Where the bracket that opens at `at` closes. */
function closing(code, at) {
  let depth = 0;
  for (let i = at; i < code.length; i++) {
    if ('({['.includes(code[i])) depth++;
    else if (')}]'.includes(code[i]) && --depth === 0) return i;
  }
  return code.length;
}

/** The code without its test modules, everything else in the same place. */
function withoutTests(code) {
  let left = code;
  for (const { 0: mark, index } of code.matchAll(/#\[cfg\((?:test|all\(test[^\]]*)\)\]/g)) {
    const next = index + mark.length + code.slice(index + mark.length).search(/[{;]/);
    const end = code[next] === '{' ? closing(code, next) + 1 : next + 1;
    left = left.slice(0, index) + ' '.repeat(end - index) + left.slice(end);
  }
  return left;
}

/** The sentences of one source, with their line: `constants` are the texts that it can name. */
function sentences({ code, texts }, constants) {
  const found = [];
  for (const { 0: call, 1: kind, index } of code.matchAll(/\bAppError::(new|validation|external|storage|missing|delivery_not_started)\s*\(|\bAppEvent::Notice\s*\{|\bnotices(?:::say|\.once)\s*\(/g)) {
    const open = index + call.length - 1;
    const end = closing(code, open);
    // The arguments after the first of `format!` fill it, and `expect` speaks to the programmer.
    const aside = [...code.slice(open, end).matchAll(/\b(format!|expect|join|contains|starts_with)\s*\(/g)].flatMap((inner) => {
      const from = open + inner.index + inner[0].length - 1;
      const own = [...texts.keys()].filter((at) => at > from && at < closing(code, from)).sort((a, b) => a - b);
      return inner[1] === 'format!' ? own.slice(1) : own;
    });
    const said = [...texts].filter(([at]) => at > open && at < end && !aside.includes(at)).map(([, text]) => text);
    for (const [name] of code.slice(open, end).matchAll(/\b[A-Z][A-Z0-9_]{3,}\b/g)) if (constants.has(name)) said.push(constants.get(name));
    const line = code.slice(0, index).split('\n').length;
    // A code, a reason or a method has no space.
    for (const text of said) if (kind === 'missing' || /\S \S/.test(text)) found.push({ line, text: kind === 'missing' ? `${text} not found` : text });
  }
  return found;
}

/** Whether somebody translated it: each `{…}` is tried as a number, as a word and as a code of Windows. */
function known(sentence, constants) {
  const [first, ...rest] = sentence.replace(/\{([A-Z_]+)\}/g, (hole, name) => constants.get(name) ?? hole).split(/\{[^{}]*\}/);
  let tried = [first];
  for (const part of rest) tried = tried.flatMap((text) => (tried.length > 200 ? ['7'] : ['7', 'abc', '80070005']).map((hole) => text + hole + part));
  return tried.some((text) => translated(text) !== null);
}

/** One source, ready to be searched. */
function read(source) {
  const { code, texts } = split(source);
  return { code: withoutTests(code), texts };
}

/** The texts with a name (`const NAME: &str = "…"`). */
function named({ code, texts }) {
  return [...code.matchAll(/\b(?:const|static) ([A-Z][A-Z0-9_]*): &(?:'static )?str =/g)].flatMap(({ 0: head, 1: name, index }) => {
    const from = index + head.length;
    const text = [...texts].find(([at]) => at >= from && !/\S/.test(code.slice(from, at)))?.[1];
    return text === undefined ? [] : [[name, text]];
  });
}

test('the sentences are read out of Rust without its comments, its codes and its tests', () => {
  const source = read(String.raw`
    // AppError::storage("Only in a comment")
    const GONE: &str = "Two things are gone";
    fn a(n: usize) -> AppError { AppError::new("not_found", if n == 1 { "One \"thing\" is gone" } else { GONE }) }
    fn b(of: Option<char>) -> AppError { AppError::validation(format!("Choose {} of {GONE}", of.expect("a bug here"))) }
    fn c<'a>(app: &'a App) { notices::say(app, "Look at this"); AppError::missing("Draft"); }
    #[cfg(test)]
    mod tests { fn d() { AppError::storage("Only in a test"); } }`);
  const constants = new Map(named(source));
  assert.deepEqual(sentences(source, constants).map(({ text }) => text),
    ['One "thing" is gone', 'Two things are gone', 'Choose {} of {GONE}', 'Look at this', 'Draft not found']);
});

test('every sentence of Rust has its Italian, but the ones of PENDING', () => {
  const sources = ['app/src', 'desktop/src-tauri/src']
    .flatMap((folder) => fs.readdirSync(path.join(root, folder), { recursive: true }).map((file) => `${folder}/${file.replaceAll('\\', '/')}`))
    .filter((file) => file.endsWith('.rs') && !ELSEWHERE.test(file))
    .map((file) => ({ file, ...read(fs.readFileSync(path.join(root, file), 'utf8')) }));
  const constants = new Map(sources.flatMap(named));
  const written = new Map();
  for (const source of sources) for (const { line, text } of sentences(source, constants)) if (!written.has(text)) written.set(text, `${source.file}:${line}`);
  assert.ok(written.size > 700, `only ${written.size} sentences found: the scan no longer reads the sources`);

  const missing = [...written.keys()].filter((text) => !known(COMPOSED[text] ?? text, constants));
  const added = missing.filter((text) => !PENDING.includes(text));
  assert.deepEqual(added, [], `give these an Italian in desktop/src/lib/backend-text.ts:\n${added.map((text) => `${written.get(text)}  ${text}`).join('\n')}`);
  const done = PENDING.filter((text) => !missing.includes(text));
  assert.deepEqual(done, [], `translated or gone, remove from PENDING and lower LEFT:\n${done.join('\n')}`);
});

test('PENDING only shrinks', () => {
  assert.equal(new Set(PENDING).size, PENDING.length, 'PENDING has a sentence twice');
  assert.equal(PENDING.length, LEFT, 'PENDING never grows, and LEFT is only ever lowered');
});
