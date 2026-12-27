// One person's Gmail: messages with labels, seen through folders like Gmail's IMAP does. A folder is
// a label, "All Mail" is everything that is not in Spam or in the bin, and the system folders carry
// the names of the person's language (here Italian, as on the owner's account).
import crypto from 'node:crypto';
import { addresses, attachments, parseMime, text, words } from './mime.mjs';

export const FOLDERS = [
  { name: 'INBOX', label: '\\Inbox' },
  { name: '[Gmail]/Tutti i messaggi', role: '\\All' },
  { name: '[Gmail]/Posta inviata', role: '\\Sent', label: '\\Sent' },
  { name: '[Gmail]/Bozze', role: '\\Drafts', label: '\\Draft' },
  { name: '[Gmail]/Speciali', role: '\\Flagged', label: '\\Starred' },
  { name: '[Gmail]/Importanti', role: '\\Important', label: '\\Important' },
  { name: '[Gmail]/Spam', role: '\\Junk', place: 'spam' },
  { name: '[Gmail]/Cestino', role: '\\Trash', place: 'trash' },
];

const SYSTEM = { '\\Inbox': 'INBOX', '\\Sent': 'SENT', '\\Draft': 'DRAFT', '\\Important': 'IMPORTANT' };

// Beyond 2^53 from the first one: an identifier that passes through a JavaScript number is a wrong one.
let nextId = 1_700_000_000_000_000_000n;

export class Mailbox {
  constructor(email, name) {
    this.email = email;
    this.name = name;
    this.messages = [];
    this.byId = new Map();
    this.byMessageId = new Map(); // Message-ID -> the first message that has it
    this.userLabels = new Map(); // name -> id
    this.hiddenLabels = new Set(); // "Show in IMAP" off, in Gmail's settings
    this.uids = new Map(); // folder -> { next, of: Map(message, uid), revision, view }
    this.listeners = new Set();
    this.revision = 0;
    this.journal = []; // what changed, for history.list: { id, message, thread, added, deleted, labelsAdded, labelsRemoved }
    this.told = null; // message id -> the labels the journal knows it with; null until somebody asks for the history
    this.oldest = 0; // the journal goes back to here
  }
  addLabel(name) {
    if (!this.userLabels.has(name)) this.userLabels.set(name, `Label_${this.userLabels.size + 1}`);
  }
  /** The ids the API gives the labels of a message. Unread, starred, spam and bin are labels there. */
  labelIds(message) {
    const ids = [...message.labels].map((label) => SYSTEM[label] ?? this.userLabels.get(label)).filter(Boolean);
    if (!message.flags.has('\\Seen')) ids.push('UNREAD');
    if (message.flags.has('\\Flagged')) ids.push('STARRED');
    if (message.place !== 'all') ids.push(message.place.toUpperCase());
    return ids;
  }
  /** What the ids of labels do to a message. `false` for one that nobody may give or take. */
  relabel(message, add = [], remove = []) {
    const names = new Map([...this.userLabels].map(([name, id]) => [id, name]));
    const known = (id) => names.has(id) || ['INBOX', 'UNREAD', 'STARRED', 'IMPORTANT', 'SPAM', 'TRASH'].includes(id);
    if (![...add, ...remove].every(known)) return false;
    const system = Object.fromEntries(Object.entries(SYSTEM).map(([name, id]) => [id, name]));
    const set = (id, on) => {
      const put = (all, value, yes) => (yes ? all.add(value) : all.delete(value));
      if (id === 'UNREAD') put(message.flags, '\\Seen', !on);
      else if (id === 'STARRED') put(message.flags, '\\Flagged', on);
      else if (id === 'SPAM' || id === 'TRASH') {
        const place = id.toLowerCase();
        if (on) { message.place = place; message.labels.delete('\\Inbox'); } else if (message.place === place) message.place = 'all';
      } else put(message.labels, system[id] ?? names.get(id), on);
    };
    for (const id of remove) set(id, false);
    for (const id of add) set(id, true);
    this.changed();
    return true;
  }
  get historyId() { return 1_000_000 + this.revision * 3; }
  /** Writes in the journal what has changed since the last time, one record for every message. */
  settle() {
    if (this.settled === this.revision) return;
    this.settled = this.revision;
    const now = new Map(this.messages.map((message) => [message.id, message]));
    if (this.told) {
      for (const [id, before] of this.told) {
        const message = now.get(id);
        if (!message) this.journal.push({ id: this.historyId, message: id, thread: before.thread, deleted: true });
        else {
          const labels = this.labelIds(message);
          const labelsAdded = labels.filter((label) => !before.labels.includes(label));
          const labelsRemoved = before.labels.filter((label) => !labels.includes(label));
          if (labelsAdded.length || labelsRemoved.length) { message.history = this.historyId; this.journal.push({ id: this.historyId, message: id, thread: message.thread, labelsAdded, labelsRemoved }); }
        }
      }
      for (const [id, message] of now) if (!this.told.has(id)) { message.history = this.historyId; this.journal.push({ id: this.historyId, message: id, thread: message.thread, added: true }); }
    } else this.oldest = this.historyId;
    this.told = new Map([...now].map(([id, message]) => [id, { thread: message.thread, labels: this.labelIds(message) }]));
  }
  /** Google keeps the history for as long as it likes: from now on it begins here. */
  forgetHistory() { this.settle(); this.journal = []; this.settled = ++this.revision; this.oldest = this.historyId; }
  folders() {
    return [...FOLDERS, ...[...this.userLabels.keys()].filter((name) => !this.hiddenLabels.has(name)).map((name) => ({ name, label: name }))];
  }
  folder(name) {
    return this.folders().find((f) => f.name === name || (f.name === 'INBOX' && name.toUpperCase() === 'INBOX'));
  }
  holds(folder, message) {
    if (folder.place) return message.place === folder.place;
    if (message.place !== 'all') return false;
    return folder.role === '\\All' || (folder.label === '\\Starred' ? message.flags.has('\\Flagged') : message.labels.has(folder.label));
  }
  /**
   * The messages of a folder with their UIDs, ascending. A message that comes back gets a new UID.
   * Whoever touches the labels or the flags of a message calls `changed()`, or this is the view of before.
   */
  view(folder) {
    let known = this.uids.get(folder.name);
    if (!known) this.uids.set(folder.name, known = { next: 1, of: new Map() });
    if (known.revision === this.revision) return known.view;
    for (const message of [...known.of.keys()]) if (!this.holds(folder, message) || this.byId.get(message.id) !== message) known.of.delete(message);
    for (const message of this.messages) if (this.holds(folder, message) && !known.of.has(message)) known.of.set(message, known.next++);
    known.revision = this.revision;
    // A UID is only ever given to the last one: the map is already in order.
    return known.view = { next: known.next, rows: [...known.of].map(([message, uid]) => ({ uid, message })) };
  }
  /** Adds a message; `labels` are Gmail's (`\Inbox`, `\Sent`, or a user label). */
  add(raw, { labels = ['\\Inbox'], flags = [], place = 'all', date = new Date(), id = nextId++ } = {}) {
    const bytes = Buffer.isBuffer(raw) ? raw : Buffer.from(raw.replace(/\r?\n/g, '\r\n'));
    const message = { id, thread: id, raw: bytes, mime: parseMime(bytes), labels: new Set(labels), flags: new Set(flags), place, date };
    const parents = `${message.mime.get('in-reply-to')} ${message.mime.get('references')}`.match(/<[^>]+>/g) ?? [];
    const parent = parents.map((of) => this.byMessageId.get(of)).find(Boolean);
    if (parent) message.thread = parent.thread;
    for (const label of labels) if (!label.startsWith('\\')) this.addLabel(label);
    return this.put(message);
  }
  put(message) {
    this.messages.push(message);
    this.byId.set(message.id, message);
    const messageId = message.mime.get('message-id');
    if (messageId && !this.byMessageId.has(messageId)) this.byMessageId.set(messageId, message);
    this.changed();
    return message;
  }
  remove(message) {
    this.messages = this.messages.filter((m) => m !== message);
    this.byId.delete(message.id);
    const messageId = message.mime.get('message-id');
    if (this.byMessageId.get(messageId) === message) {
      this.byMessageId.delete(messageId);
      const other = this.messages.find((m) => m.mime.get('message-id') === messageId);
      if (other) this.byMessageId.set(messageId, other);
    }
    this.changed();
  }
  move(message, place) {
    message.place = place;
    if (place !== 'all') message.labels.delete('\\Inbox');
    this.changed();
  }
  changed() {
    this.revision++;
    for (const listener of this.listeners) listener();
  }
  find(subject) {
    return this.messages.filter((m) => words(m.mime.get('subject')) === subject);
  }
  one(subject) {
    const found = this.find(subject);
    if (found.length !== 1) throw new Error(`${this.email} has ${found.length} messages called "${subject}"`);
    return found[0];
  }
  /** Gmail's search box (X-GM-RAW): the operators Qamille writes. An unknown one is an error, not "no results". */
  matches(message, query) {
    const terms = query.match(/-?(?:[a-z_]+:)?(?:"[^"]*"|\([^)]*\)|\{[^}]*\}|[^\s"(){}]+)/gi) ?? [];
    const lower = (value) => value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase(); // Gmail ignores accents
    const inText = (word) => lower(`${words(message.mime.get('subject'))} ${words(message.mime.get('from'))} ${message.mime.get('to')} ${text(message.mime)}`).includes(lower(word));
    const people = (header, word) => addresses(message.mime.get(header)).some((a) => lower(`${a.name} ${a.email}`).includes(lower(word)));
    const day = (value) => { const [y, m, d] = value.split(/[/-]/).map(Number); return Date.UTC(y, m - 1, d); };
    const test = (term) => {
      if (term.startsWith('-')) return !test(term.slice(1));
      if (term.startsWith('{')) return term.slice(1, -1).trim().split(/\s+(?:OR\s+)?/).some(test);
      const [, operator, rawValue] = term.match(/^([a-z_]+):(.*)$/is) ?? [];
      if (!operator) return term === 'AND' || inText(term.replace(/^"|"$/g, ''));
      if (rawValue.startsWith('(')) return rawValue.slice(1, -1).trim().split(/\s+OR\s+|\s+/).some((v) => test(`${operator}:${v}`));
      const value = rawValue.replace(/^"|"$/g, '');
      switch (lower(operator)) {
        case 'from': return people('from', value);
        case 'to': return people('to', value) || people('cc', value);
        case 'cc': return people('cc', value);
        case 'subject': return lower(words(message.mime.get('subject'))).includes(lower(value));
        case 'is': return { unread: !message.flags.has('\\Seen'), read: message.flags.has('\\Seen'), starred: message.flags.has('\\Flagged') }[lower(value)] ?? unknown(term);
        case 'in': return { inbox: message.labels.has('\\Inbox'), sent: message.labels.has('\\Sent'), anywhere: true, spam: message.place === 'spam', trash: message.place === 'trash', drafts: message.labels.has('\\Draft') }[lower(value)] ?? unknown(term);
        case 'label': return [...message.labels].some((l) => lower(l).replace(/[ /]/g, '-') === lower(value).replace(/[ /]/g, '-'));
        case 'has': return lower(value) === 'attachment' ? attachments(message.mime).length > 0 : unknown(term);
        case 'filename': return attachments(message.mime).some((a) => lower(a.disposition.params.filename ?? a.params.name ?? '').includes(lower(value)));
        case 'after': return message.date.getTime() >= (/^\d+$/.test(value) ? Number(value) * 1000 : day(value));
        case 'before': return message.date.getTime() < (/^\d+$/.test(value) ? Number(value) * 1000 : day(value));
        case 'larger': return message.raw.length > parseInt(value, 10) * (/m$/i.test(value) ? 1 << 20 : /k$/i.test(value) ? 1024 : 1);
        case 'rfc822msgid': return message.mime.get('message-id').replace(/[<>]/g, '') === value;
        default: return unknown(term);
      }
    };
    // "a OR b" binds the two terms beside it.
    const groups = [];
    for (let i = 0; i < terms.length; i++) {
      if (terms[i] === 'OR' && groups.length && i + 1 < terms.length) groups.at(-1).push(terms[++i]);
      else groups.push([terms[i]]);
    }
    return groups.every((group) => group.some(test));
  }
}
function unknown(term) {
  throw new Error(`the fake Gmail does not know the search term ${term}`);
}

/** A message as a mail program would send it. */
export function compose({ from, to, cc, subject, body = '', html, date = new Date(), inReplyTo, references, headers = {}, files = [], pictures = [], id = `${crypto.randomUUID()}@example.invalid` }) {
  const encode = (value) => (/^[\x20-\x7e]*$/.test(value) ? value : `=?UTF-8?B?${Buffer.from(value).toString('base64')}?=`);
  const base64 = (bytes) => Buffer.from(bytes).toString('base64').replace(/.{76}/g, '$&\r\n');
  const textPart = (type, value) => `Content-Type: ${type}; charset=utf-8\r\nContent-Transfer-Encoding: base64\r\n\r\n${base64(value)}`;
  const multipart = (type, parts) => {
    const boundary = `b${crypto.randomBytes(8).toString('hex')}`;
    return `Content-Type: multipart/${type}; boundary="${boundary}"\r\n\r\n${parts.map((p) => `--${boundary}\r\n${p}\r\n`).join('')}--${boundary}--\r\n`;
  };
  const page = () => pictures.length
    ? multipart('related', [textPart('text/html', html), ...pictures.map((p) => `Content-Type: ${p.type}\r\nContent-ID: <${p.id}>\r\nContent-Disposition: inline; filename="${p.name}"\r\nContent-Transfer-Encoding: base64\r\n\r\n${base64(p.bytes)}`)])
    : textPart('text/html', html);
  let content = html === undefined ? textPart('text/plain', body) : multipart('alternative', [textPart('text/plain', body), page()]);
  if (files.length) {
    // A message inside another travels as it is (RFC 2046, 5.2.1).
    const written = (f) => (f.type === 'message/rfc822' ? `\r\n${f.bytes}` : `Content-Transfer-Encoding: base64\r\n\r\n${base64(f.bytes)}`);
    content = multipart('mixed', [content, ...files.map((f) => `Content-Type: ${f.type ?? 'application/octet-stream'}; name="${encode(f.name)}"\r\nContent-Disposition: attachment; filename="${encode(f.name)}"\r\n${written(f)}`)]);
  }
  const lines = [
    `From: ${from}`, `To: ${to}`, cc && `Cc: ${cc}`, `Subject: ${encode(subject)}`, `Date: ${date.toUTCString().replace('GMT', '+0000')}`,
    `Message-ID: <${id}>`, inReplyTo && `In-Reply-To: <${inReplyTo}>`, (references ?? inReplyTo) && `References: <${references ?? inReplyTo}>`,
    ...Object.entries(headers).map(([k, v]) => `${k}: ${v}`), 'MIME-Version: 1.0',
  ].filter(Boolean);
  return Buffer.from(`${lines.join('\r\n')}\r\n${content}`);
}
