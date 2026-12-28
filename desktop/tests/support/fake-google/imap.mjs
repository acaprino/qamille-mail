// Gmail's IMAP (imap.gmail.com), as much of it as Qamille uses, with its rules: a space outside quotes
// is another argument, names travel in modified UTF-7, X-GM-* answers, MOVE and COPY work on labels.
// A certified mailbox (pec.mjs) is a plain IMAP4rev1 server: folders, no labels, nothing of Gmail's.
// A command it does not know is refused and written in `problems`, which the tests read at the end.
import { bodyStructure, partAt } from './mime.mjs';

export const toUtf7 = (name) => name.replace(/&/g, '&-').replace(/[^\x20-\x7e]+/g, (run) =>
  `&${Buffer.from(run, 'utf16le').swap16().toString('base64').replace(/=+$/, '').replace(/\//g, ',')}-`);
export const fromUtf7 = (name) => name.replace(/&([^-]*)-/g, (_, run) =>
  (run ? Buffer.from(Buffer.from(run.replace(/,/g, '/'), 'base64')).swap16().toString('utf16le') : '&'));
const quoted = (value) => `"${value.replace(/[\\"]/g, '\\$&')}"`;
const CAPABILITIES = 'IMAP4rev1 UNSELECT IDLE NAMESPACE QUOTA ID XLIST CHILDREN X-GM-EXT-1 UIDPLUS COMPRESS=DEFLATE ENABLE MOVE CONDSTORE ESEARCH UTF8=ACCEPT LIST-EXTENDED LIST-STATUS LITERAL- SPECIAL-USE APPENDLIMIT=35651584';
const CERTIFIED_CAPABILITIES = 'IMAP4rev1 IDLE NAMESPACE UIDPLUS MOVE';
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const internalDate = (d) => `${String(d.getUTCDate()).padStart(2, ' ')}-${MONTHS[d.getUTCMonth()]}-${d.getUTCFullYear()} ${d.toISOString().slice(11, 19)} +0000`;

/** Splits a command into atoms (strings), `{ string }` for quoted or literal text, and lists. */
function parse(text) {
  let at = 0;
  const items = (close) => {
    const found = [];
    while (at < text.length) {
      const c = text[at];
      if (c === ' ') at++;
      else if (c === ')') { if (!close) throw new Error('unbalanced list'); at++; return found; }
      else if (c === '(') { at++; found.push(items(true)); }
      else if (c === '"') {
        let value = '';
        for (at++; text[at] !== '"'; at++) { if (at >= text.length) throw new Error('unterminated string'); if (text[at] === '\\') at++; value += text[at]; }
        at++;
        found.push({ string: value });
      } else if (c === '\0') { // a literal, already read: \0<length>\0<bytes>
        const end = text.indexOf('\0', at + 1);
        const size = Number(text.slice(at + 1, end));
        found.push({ string: text.slice(end + 1, end + 1 + size) });
        at = end + 1 + size;
      } else {
        const start = at;
        let depth = 0;
        for (; at < text.length; at++) {
          if (text[at] === '[') depth++;
          else if (text[at] === ']') depth--;
          else if (!depth && ' ()"'.includes(text[at])) break;
        }
        found.push(text.slice(start, at));
      }
    }
    if (close) throw new Error('unbalanced list');
    return found;
  };
  return items(false);
}
const str = (item) => (typeof item === 'object' && !Array.isArray(item) ? item.string : item);
const utf8 = (latin1) => Buffer.from(latin1, 'latin1').toString('utf8');

/** Whether a number is in an IMAP set; `*` is `last`. */
function inSet(set, last) {
  const ranges = set.split(',').map((range) => {
    const [a, b = a] = range.split(':').map((v) => (v === '*' ? last : Number(v)));
    return [Math.min(a, b), Math.max(a, b)];
  });
  const single = new Set(ranges.filter(([a, b]) => a === b).map(([a]) => a));
  const wide = ranges.filter(([a, b]) => a !== b);
  return (number) => single.has(number) || wide.some(([a, b]) => number >= a && number <= b);
}

export function serveImap(socket, google) {
  let buffer = Buffer.alloc(0);
  let box = null;
  let selected = null; // { folder, readOnly, uids }
  let idle = null;
  let waiting = null; // the next line belongs to AUTHENTICATE
  let answers = Promise.resolve();
  /** In order, each `google.latency` ms after its command: a distant server, not one on this computer. */
  const later = (act) => {
    const due = Date.now() + google.latency;
    answers = answers.then(async () => {
      const wait = due - Date.now();
      if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
      if (socket.writable) act();
    });
  };
  const send = (...parts) => {
    const bytes = Buffer.concat(parts.map((p) => (Buffer.isBuffer(p) ? p : Buffer.from(p, 'utf8'))));
    later(() => socket.write(bytes));
  };

  /** Tells the client what changed in its folder since it last heard. */
  function announce() {
    if (!selected) return;
    const rows = box.view(selected.folder).rows.map((r) => r.uid);
    const here = new Set(rows);
    for (let i = selected.uids.length - 1; i >= 0; i--) {
      if (!here.has(selected.uids[i])) { send(`* ${i + 1} EXPUNGE\r\n`); selected.uids.splice(i, 1); }
    }
    if (rows.length > selected.uids.length) { selected.uids = rows; send(`* ${rows.length} EXISTS\r\n`); }
  }
  const listener = () => { if (idle) announce(); };
  socket.on('close', () => { box?.listeners.delete(listener); google.imapSessions.delete(socket); });
  google.imapSessions.add(socket);
  send(`* OK Gimap ready for requests from 127.0.0.1\r\n`);
  const capabilities = () => (box?.certified ? CERTIFIED_CAPABILITIES : CAPABILITIES);

  function authenticate(tag, email, ok) {
    box = ok ? google.mailbox(email) : null;
    if (!box) return send(`${tag} NO [AUTHENTICATIONFAILED] Invalid credentials (Failure)\r\n`);
    box.listeners.add(listener);
    send(`* CAPABILITY ${capabilities()}\r\n${tag} OK ${email} authenticated (Success)\r\n`);
  }
  const folderOf = (item) => box.folder(fromUtf7(str(item)));
  const flagsOf = (message) => [...message.flags].join(' ');
  // Google does not say whether X-GM-LABELS names a label hidden from IMAP: here IMAP knows nothing of it.
  const labelsOf = (message) => [...message.labels].filter((l) => l !== selected.folder.label && !box.hiddenLabels.has(l))
    .map((l) => (l.startsWith('\\') ? `"\\${l}"` : /^[\w-]+$/.test(l) ? l : quoted(toUtf7(l)))).join(' ');

  function open(tag, item, readOnly) {
    const folder = folderOf(item);
    if (!folder) { selected = null; return send(`${tag} NO [NONEXISTENT] Unknown Mailbox: ${str(item)} (Failure)\r\n`); }
    if (google.folderWarning) send('* NO [ALERT] Storage almost full\r\n');
    const { next, rows } = box.view(folder);
    selected = { folder, readOnly, uids: rows.map((r) => r.uid) };
    const validity = 1 + box.folders().findIndex((f) => f.name === folder.name) + google.uidValidity;
    send('* FLAGS (\\Answered \\Flagged \\Draft \\Deleted \\Seen $NotPhishing $Phishing)\r\n',
      readOnly ? '* OK [PERMANENTFLAGS ()] Flags permitted.\r\n' : '* OK [PERMANENTFLAGS (\\Answered \\Flagged \\Draft \\Deleted \\Seen $NotPhishing $Phishing \\*)] Flags permitted.\r\n',
      `* OK [UIDVALIDITY ${validity}] UIDs valid.\r\n* ${rows.length} EXISTS\r\n* 0 RECENT\r\n* OK [UIDNEXT ${next}] Predicted next UID.\r\n* OK [HIGHESTMODSEQ ${1000 + box.revision}]\r\n`,
      `${tag} OK [${readOnly ? 'READ-ONLY' : 'READ-WRITE'}] ${str(item)} ${readOnly ? 'examined' : 'selected'}. (Success)\r\n`);
  }
  /** The rows of a set, as this session knows them, with their sequence numbers. */
  function rowsOf(set, byUid) {
    const byId = new Map(box.view(selected.folder).rows.map((r) => [r.uid, r.message]));
    const wanted = inSet(set, byUid ? selected.uids.at(-1) ?? 0 : selected.uids.length);
    return selected.uids.map((uid, i) => ({ uid, seq: i + 1, message: byId.get(uid) }))
      .filter((r) => r.message && wanted(byUid ? r.uid : r.seq));
  }

  function search(args) {
    const last = selected.uids.at(-1) ?? 0;
    let i = 0;
    const next = () => str(args[i++]);
    const criterion = () => {
      const key = String(next()).toUpperCase();
      if (key === 'ALL') return () => true;
      if (key === 'CHARSET') { next(); return () => true; }
      if (key === 'OR') { const [a, b] = [criterion(), criterion()]; return (r) => a(r) || b(r); }
      if (key === 'UID') { const wanted = inSet(next(), last); return (r) => wanted(r.uid); }
      if (key === 'X-GM-MSGID') { const id = next(); return (r) => String(r.message.id) === id; }
      if (key === 'X-GM-THRID') { const id = next(); return (r) => String(r.message.thread) === id; }
      if (key === 'X-GM-RAW') { const query = utf8(next()); return (r) => box.matches(r.message, query); }
      if (key === 'HEADER') { const name = next(); const value = next().toLowerCase(); return (r) => r.message.mime.get(name).toLowerCase().includes(value); }
      if (key === 'UNSEEN') return (r) => !r.message.flags.has('\\Seen');
      if (key === 'SEEN') return (r) => r.message.flags.has('\\Seen');
      throw new Error(`search key ${key}`);
    };
    const tests = [];
    while (i < args.length) tests.push(criterion());
    return rowsOf('1:*', false).filter((r) => tests.every((test) => test(r)));
  }

  function fetch(rows, wanted, byUid) {
    const asked = Array.isArray(wanted) ? wanted : [wanted];
    // The answer to a UID FETCH always names the UID, asked or not (RFC 3501, 6.4.8).
    const items = byUid && !asked.some((item) => item.toUpperCase() === 'UID') ? ['UID', ...asked] : asked;
    for (const { uid, seq, message } of rows) {
      const parts = [`* ${seq} FETCH (`];
      items.forEach((item, i) => {
        if (i) parts.push(' ');
        const name = item.toUpperCase();
        if (box.certified && name.startsWith('X-GM-')) throw new Error(`fetch item ${item}`);
        const body = name.match(/^BODY(\.PEEK)?\[(.*)\]$/);
        if (name === 'UID') parts.push(`UID ${uid}`);
        else if (name === 'FLAGS') parts.push(`FLAGS (${flagsOf(message)})`);
        else if (name === 'RFC822.SIZE') parts.push(`RFC822.SIZE ${message.raw.length}`);
        else if (name === 'INTERNALDATE') parts.push(`INTERNALDATE "${internalDate(message.date)}"`);
        else if (name === 'BODYSTRUCTURE') parts.push(`BODYSTRUCTURE ${message.structure ?? bodyStructure(message.mime)}`);
        else if (name === 'X-GM-MSGID') parts.push(`X-GM-MSGID ${message.id}`);
        else if (name === 'X-GM-THRID') parts.push(`X-GM-THRID ${message.thread}`);
        else if (name === 'X-GM-LABELS') parts.push(`X-GM-LABELS (${labelsOf(message)})`);
        else if (body) {
          const bytes = section(message, body[2]);
          if (!body[1] && !selected.readOnly && !message.flags.has('\\Seen')) message.flags.add('\\Seen');
          parts.push(`BODY[${body[2]}] ${bytes ? `{${bytes.length}}\r\n` : 'NIL'}`, bytes ?? '');
          if (bytes) google.transferred.push({ subject: message.mime.get('subject'), section: body[2], size: bytes.length });
        } else throw new Error(`fetch item ${item}`);
      });
      send(...parts, ')\r\n');
    }
  }
  function section(message, name) {
    if (!name) return message.raw;
    if (name === 'HEADER') return message.mime.headerBytes;
    if (name === 'TEXT') return message.mime.body;
    const [, path, , what] = name.match(/^((\d+\.)*\d+)(?:\.(MIME|HEADER|TEXT))?$/) ?? [];
    if (!path) throw new Error(`section ${name}`);
    const part = partAt(message.mime, path.split('.').map(Number));
    if (!part) return null;
    return what === 'MIME' ? part.headerBytes : what ? part.message?.[what === 'HEADER' ? 'headerBytes' : 'body'] : part.body;
  }

  function store(rows, change, value) {
    const [, sign, what, silent] = change.toUpperCase().match(/^([+-]?)(FLAGS|X-GM-LABELS)(\.SILENT)?$/) ?? [];
    if (!what || (box.certified && what === 'X-GM-LABELS')) throw new Error(`store ${change}`);
    const values = (Array.isArray(value) ? value : [value]).map(str);
    for (const { uid, seq, message } of rows) {
      if (what === 'FLAGS') {
        if (!sign) message.flags.clear();
        for (const flag of values) if (sign === '-') message.flags.delete(flag); else message.flags.add(flag);
        if (!silent) send(`* ${seq} FETCH (UID ${uid} FLAGS (${flagsOf(message)}))\r\n`);
      } else {
        for (const item of values) {
          const label = fromUtf7(item);
          // With INBOX open Gmail answers OK and keeps the message there (seen on two real mailboxes, December 2026).
          if (sign === '-') { if (label !== '\\Inbox' || selected.folder.label !== label) message.labels.delete(label); }
          else { if (!label.startsWith('\\')) box.addLabel(label); message.labels.add(label); }
        }
        if (!silent) send(`* ${seq} FETCH (X-GM-LABELS (${labelsOf(message)}) UID ${uid})\r\n`);
      }
    }
    box.changed();
  }
  function copy(message, folder) {
    if (box.certified) message.place = folder.name;
    else if (folder.place) box.move(message, folder.place);
    else {
      message.place = 'all';
      if (folder.label === '\\Starred') message.flags.add('\\Flagged');
      else if (folder.label) message.labels.add(folder.label);
    }
  }
  function leave(message, from, to) {
    if (from.label && from.label !== to?.label) message.labels.delete(from.label);
  }
  function expunge(rows) {
    for (const { message } of rows) {
      if (selected.folder.place || box.certified) box.remove(message);
      else if (selected.folder.role === '\\All') box.move(message, 'trash');
      else leave(message, selected.folder);
      message.flags.delete('\\Deleted');
    }
    box.changed();
  }

  function run(line) {
    const [tag, first, ...rest] = parse(line);
    let name = String(first ?? '').toUpperCase();
    let args = rest;
    google.imapLog.push(line.replace(/^\S+ (LOGIN|AUTHENTICATE) .*/i, '$1 …').slice(0, 300));
    if (google.holdMail?.test(line)) {
      google.holdMail = null;
      answers = answers.then(() => new Promise((resolve) => google.held.push(resolve)));
    }
    const ok = (text = `${name} completed`) => { announce(); send(`${tag} OK ${text} (Success)\r\n`); };
    if (name === 'CAPABILITY') { send(`* CAPABILITY ${capabilities()}${box ? '' : ' SASL-IR AUTH=XOAUTH2 AUTH=PLAIN'}\r\n`); return ok('Thats all she wrote!'); }
    if (name === 'NOOP') return ok();
    if (name === 'LOGOUT') { send(`* BYE LOGOUT Requested\r\n${tag} OK 73 good day (Success)\r\n`); return later(() => socket.end()); }
    if (!box) {
      if (name === 'LOGIN') return authenticate(tag, str(args[0]), google.passwordOf(str(args[0])) === str(args[1]));
      if (name === 'AUTHENTICATE' && String(args[0]).toUpperCase() === 'XOAUTH2') {
        const answer = (encoded) => {
          const [, user, token] = Buffer.from(encoded, 'base64').toString().match(/^user=([^\x01]*)\x01auth=Bearer ([^\x01]*)\x01\x01$/) ?? [];
          if (google.oauth.allows(token, 'https://mail.google.com/', user)) return authenticate(tag, user, true);
          waiting = () => send(`${tag} NO [AUTHENTICATIONFAILED] Invalid credentials (Failure)\r\n`);
          send(`+ ${Buffer.from(JSON.stringify({ status: '400', schemes: 'Bearer', scope: 'https://mail.google.com/' })).toString('base64')}\r\n`);
        };
        if (args[1]) return answer(args[1]);
        waiting = answer;
        return send('+ \r\n');
      }
      return send(`${tag} BAD Unknown command\r\n`);
    }
    if (name === 'LIST' || name === 'XLIST') {
      if (!box.certified) send('* LIST (\\HasChildren \\Noselect) "/" "[Gmail]"\r\n');
      for (const f of box.folders()) send(`* LIST (\\HasNoChildren${f.role ? ` ${f.role}` : ''}) "/" ${quoted(toUtf7(f.name))}\r\n`);
      return ok('Success');
    }
    if (name === 'SELECT' || name === 'EXAMINE') {
      if (args.length !== 1) return bad(tag, line, 'Could not parse command');
      return open(tag, args[0], name === 'EXAMINE');
    }
    if (name === 'CREATE') {
      if (args.length !== 1) return bad(tag, line, 'Could not parse command');
      const label = fromUtf7(str(args[0]));
      if (box.folder(label)) return send(`${tag} NO [ALREADYEXISTS] Duplicate folder name ${str(args[0])} (Failure)\r\n`);
      box.addLabel(label);
      return ok('Success');
    }
    if (name === 'APPEND' && box.certified) {
      const folder = folderOf(args[0]);
      if (!folder) return send(`${tag} NO [TRYCREATE] No folder ${str(args[0])}\r\n`);
      const flags = args.find(Array.isArray) ?? [];
      box.add(Buffer.from(str(args.at(-1)), 'latin1'), { place: folder.name, flags });
      return ok('Success');
    }
    if (!selected) return bad(tag, line, 'No mailbox selected');
    if (name === 'IDLE') { idle = tag; send('+ idling\r\n'); return announce(); }
    if (name === 'CLOSE' || name === 'UNSELECT') { selected = null; return ok(); }
    const byUid = name === 'UID';
    if (byUid) { name = String(args[0]).toUpperCase(); args = args.slice(1); }
    if (name === 'SEARCH') {
      const found = search(args).map((r) => (byUid ? r.uid : r.seq));
      send(`* SEARCH${found.length ? ` ${found.join(' ')}` : ''}\r\n`);
      return ok('SEARCH completed');
    }
    if (name === 'FETCH' && args.length === 2) { fetch(rowsOf(args[0], byUid), args[1], byUid); return ok('Success'); }
    if (!['STORE', 'COPY', 'MOVE', 'EXPUNGE'].includes(name)) return bad(tag, line, 'Unknown command');
    if (selected.readOnly) return send(`${tag} NO [READ-ONLY] ${name} not permitted on EXAMINEd folder (Failure)\r\n`);
    if (name === 'STORE' && args.length === 3) { store(rowsOf(args[0], byUid), args[1], args[2]); return ok('Success'); }
    if ((name === 'COPY' || name === 'MOVE') && args.length === 2) {
      if (name === 'MOVE' && google.refuseMove) return send(tag + ' NO [CANNOT] Move refused\r\n');
      const folder = folderOf(args[1]);
      if (!folder) return send(`${tag} NO [TRYCREATE] No folder ${str(args[1])} (Failure)\r\n`);
      for (const { message } of rowsOf(args[0], byUid)) {
        copy(message, folder);
        if (name === 'MOVE' && folder !== selected.folder) leave(message, selected.folder, folder);
      }
      box.changed();
      return ok('Success');
    }
    if (name === 'EXPUNGE') {
      expunge((byUid ? rowsOf(args[0], true) : rowsOf('1:*', false)).filter((r) => r.message.flags.has('\\Deleted')));
      return ok('Success');
    }
    return bad(tag, line, 'Could not parse command');
  }
  function bad(tag, line, why) {
    google.problems.push(`IMAP: ${why}: ${line.slice(0, 200)}`);
    send(`${tag} BAD ${why}\r\n`);
  }

  let line = '';
  let missing = 0; // bytes still to come of a literal
  socket.on('error', () => {});
  socket.on('data', (bytes) => {
    buffer = Buffer.concat([buffer, bytes]);
    for (;;) {
      if (missing) {
        if (buffer.length < missing) return;
        line += buffer.toString('latin1', 0, missing);
        buffer = buffer.subarray(missing);
        missing = 0;
        continue;
      }
      const end = buffer.indexOf('\r\n');
      if (end < 0) return;
      const read = buffer.toString('latin1', 0, end);
      buffer = buffer.subarray(end + 2);
      if (waiting) { const answer = waiting; waiting = null; answer(read); continue; }
      if (idle) {
        if (read.toUpperCase() === 'DONE') { const tag = idle; idle = null; send(`${tag} OK IDLE terminated (Success)\r\n`); }
        else google.problems.push(`IMAP: ${read} during IDLE`);
        continue;
      }
      const literal = read.match(/\{(\d+)(\+?)\}$/);
      if (literal) {
        missing = Number(literal[1]);
        line += `${read.slice(0, literal.index)}\0${missing}\0`;
        if (!literal[2]) send('+ go ahead\r\n');
        if (!missing) continue;
        continue;
      }
      const command = line + read;
      line = '';
      try { run(command); } catch (error) { bad(command.split(' ')[0], command, `Could not parse command (${error.message})`); }
    }
  });
}
