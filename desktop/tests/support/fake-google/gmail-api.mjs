// The Gmail API of the fake: the same mailboxes that imap.mjs and smtp.mjs show, over HTTP. It
// charges Google's quota units, refuses what the granted permissions do not cover, and answers the
// failures a test asks for (`fail`), in the shapes Google documents. Units, permissions, batches and
// error bodies: docs/provider/gmail.md, with their sources.
import crypto from 'node:crypto';
import { addresses, decoded, leaves, text, words } from './mime.mjs';

const MAIL = 'https://mail.google.com';
const gmail = (...names) => [MAIL, ...names.map((name) => `https://www.googleapis.com/auth/gmail.${name}`)];
const READ = gmail('modify', 'readonly');
const HEADERS = gmail('modify', 'readonly', 'metadata');
const DRAFTS = gmail('modify', 'compose');

/** method, path, name, units, scopes. */
const ROUTES = [
  ['GET', /^\/profile$/, 'getProfile', 1, gmail('modify', 'readonly', 'metadata', 'compose')],
  ['GET', /^\/messages$/, 'messages.list', 5, HEADERS],
  ['GET', /^\/messages\/([\w-]+)$/, 'messages.get', 20, HEADERS],
  ['GET', /^\/messages\/([\w-]+)\/attachments\/([\w-]+)$/, 'messages.attachments.get', 20, READ],
  ['GET', /^\/settings\/sendAs$/, 'settings.sendAs.list', 1, gmail('modify', 'readonly', 'settings.basic')],
  ['GET', /^\/labels$/, 'labels.list', 1, gmail('modify', 'readonly', 'metadata', 'labels')],
  ['POST', /^\/labels$/, 'labels.create', 5, gmail('modify', 'labels')],
  ['PATCH', /^\/labels\/([\w-]+)$/, 'labels.patch', 5, gmail('modify', 'labels')],
  ['DELETE', /^\/labels\/([\w-]+)$/, 'labels.delete', 5, gmail('modify', 'labels')],
  ['GET', /^\/drafts$/, 'drafts.list', 5, gmail('modify', 'compose', 'readonly')],
  ['POST', /^\/drafts$/, 'drafts.create', 10, DRAFTS],
  ['POST', /^\/drafts\/send$/, 'drafts.send', 100, DRAFTS],
  ['GET', /^\/drafts\/([\w-]+)$/, 'drafts.get', 20, gmail('modify', 'compose', 'readonly')],
  ['PUT', /^\/drafts\/([\w-]+)$/, 'drafts.update', 15, DRAFTS],
  ['DELETE', /^\/drafts\/([\w-]+)$/, 'drafts.delete', 10, DRAFTS],
];
/** `full` and `raw` carry the content, and cost three times the headers. */
const unitsOf = (route, format) => (/^(messages|drafts)\.get$/.test(route.name) && /^(full|raw)$/.test(format) ? 60 : route.units);

const SYSTEM = { '\\Inbox': 'INBOX', '\\Sent': 'SENT', '\\Draft': 'DRAFT', '\\Important': 'IMPORTANT' };
const SYSTEM_LABELS = ['INBOX', 'SENT', 'DRAFT', 'STARRED', 'IMPORTANT', 'UNREAD', 'SPAM', 'TRASH', 'CATEGORY_PERSONAL', 'CATEGORY_SOCIAL', 'CATEGORY_PROMOTIONS', 'CATEGORY_UPDATES', 'CATEGORY_FORUMS'];

/** An error as Google writes it. `reason` and `domain` are those of `errors[0]`, `details` the newer form. */
export function refusal(code, message, { reason, domain = 'global', status, details, headers } = {}) {
  const body = { error: { code, message, ...(reason ? { errors: [{ message, domain, reason }] } : {}), ...(status ? { status } : {}), ...(details ? { details } : {}) } };
  return Object.assign(new Error(message), { status: code, body, headers });
}
const info = (reason, metadata) => [{ '@type': 'type.googleapis.com/google.rpc.ErrorInfo', reason, domain: 'googleapis.com', metadata: { service: 'gmail.googleapis.com', ...metadata } }];
const missing = () => refusal(404, 'Requested entity was not found.', { reason: 'notFound', status: 'NOT_FOUND' });

/** The refusals a test can ask for, by name (`fail({ error })`). */
export const REFUSALS = {
  unauthorized: () => refusal(401, 'Request had invalid authentication credentials.', { reason: 'authError', status: 'UNAUTHENTICATED', headers: { 'www-authenticate': 'Bearer realm="https://accounts.google.com/", error="invalid_token"' } }),
  policy: () => refusal(403, 'The domain administrators have disabled Gmail apps.', { reason: 'domainPolicy' }),
  userQuota: () => refusal(403, 'User Rate Limit Exceeded', { reason: 'userRateLimitExceeded', domain: 'usageLimits' }),
  projectQuota: () => refusal(403, 'Rate Limit Exceeded', { reason: 'rateLimitExceeded', domain: 'usageLimits' }),
  tooMany: ({ retryAfter, until }) => refusal(429, `Too many requests: User-rate limit exceeded.${until ? `  Retry after ${new Date(until).toISOString()}` : ''}`, { reason: 'rateLimitExceeded', domain: 'usageLimits', status: 'RESOURCE_EXHAUSTED', headers: retryAfter === undefined ? {} : { 'retry-after': String(retryAfter) } }),
  sending: ({ until }) => refusal(429, `Too many requests: User-rate limit exceeded (Mail sending).${until ? `  Retry after ${new Date(until).toISOString()}` : ''}`, { reason: 'rateLimitExceeded', domain: 'usageLimits', status: 'RESOURCE_EXHAUSTED' }),
  daily: () => refusal(403, 'Daily Limit Exceeded', { reason: 'dailyLimitExceeded', domain: 'usageLimits' }),
  concurrent: () => refusal(429, 'Too many requests: Too many concurrent requests for user', { reason: 'rateLimitExceeded', domain: 'usageLimits', status: 'RESOURCE_EXHAUSTED' }),
  unavailable: ({ retryAfter }) => refusal(503, 'The service is currently unavailable.', { reason: 'backendError', status: 'UNAVAILABLE', headers: retryAfter === undefined ? {} : { 'retry-after': String(retryAfter) } }),
};

export class GmailApi {
  constructor(google) {
    this.google = google;
    this.limits = { user: 6000, project: 1_200_000, window: 60_000 };
    this.spent = []; // { at, email, project, units } of the last minute
    this.disabled = new Set(); // projects without the Gmail API
    this.failures = [];
    this.log = []; // one line for every request, also inside a batch
    this.attempts = new Map();
    this.sorted = new WeakMap(); // mailbox -> its messages, newest first
  }

  /**
   * The next `times` requests that match are refused with `error`, a name of REFUSALS. With `hold`
   * the answer is ready but waits for `release()`; with `lost` part of it (or all) never leaves.
   * `batch` is the method of a whole batch.
   */
  fail({ method, email, times = 1, ...how }) { this.failures.push({ method, email, times, ...how }); }
  #failure(name, email) {
    const found = this.failures.find((f) => f.times > 0 && (f.method ? f.method === name : name !== 'batch') && (!f.email || f.email === email));
    if (found) found.times--;
    return found;
  }

  units(email) {
    return this.spent.reduce((sum, one) => sum + (!email || one.email === email ? one.units : 0), 0);
  }
  #charge(person, units) {
    const now = this.google.now();
    this.spent = this.spent.filter((one) => one.at > now - this.limits.window);
    const mine = this.spent.filter((one) => one.project === person.project);
    const total = (all) => all.reduce((sum, one) => sum + one.units, units);
    const over = total(mine.filter((one) => one.email === person.email)) > this.limits.user ? 'user' : total(mine) > this.limits.project ? 'project' : null;
    // A refused request counts too (docs/provider/gmail.md).
    this.spent.push({ at: now, email: person.email, project: person.project, units });
    if (over) throw REFUSALS[over === 'user' ? 'userQuota' : 'projectQuota']();
  }

  /** One request, alone or part of a batch: `{ status, body, headers, failure }`. Every one is in `log`. */
  request(person, { method, path, query, body, batch }) {
    const route = ROUTES.map(([verb, pattern, name, units, scopes]) => ({ verb, name, units, scopes, found: path.match(pattern) })).find((r) => r.verb === method && r.found);
    if (!route) { this.google.problems.push(`HTTPS: ${method} gmail.googleapis.com${path}`); return { status: 404, body: missing().body }; }
    const format = route.name.endsWith('.get') ? query.get('format') ?? 'full' : '';
    const units = unitsOf(route, format);
    const key = `${person.email} ${method} ${path}?${query}`;
    const attempt = (this.attempts.get(key) ?? 0) + 1;
    this.attempts.set(key, attempt);
    const line = { at: this.google.now(), email: person.email, method: route.name, format, units, attempt, batch, status: 200, bytes: 0, write: method !== 'GET' };
    this.log.push(line);
    const failure = this.#failure(route.name, person.email);
    let answer;
    try {
      if (this.disabled.has(person.project)) {
        throw refusal(403, `Gmail API has not been used in project ${person.project} before or it is disabled.`, { reason: 'accessNotConfigured', domain: 'usageLimits', status: 'PERMISSION_DENIED', details: info('SERVICE_DISABLED', { consumer: `projects/${person.project}` }) });
      }
      this.#charge(person, units);
      if (failure?.error) throw REFUSALS[failure.error](failure);
      if (!person.scopes.some((scope) => route.scopes.includes(scope))) throw this.#scope();
      answer = { status: 200, body: this.handle(person, route, format, query, body) };
      if (answer.body === null) answer.status = 204;
    } catch (error) {
      if (!error.status) throw error;
      answer = { status: error.status, body: error.body, headers: error.headers };
    }
    line.status = answer.status;
    line.bytes = answer.body ? Buffer.byteLength(JSON.stringify(answer.body)) : 0;
    return { ...answer, failure };
  }
  #scope() {
    return refusal(403, 'Request had insufficient authentication scopes.', { reason: 'insufficientPermissions', status: 'PERMISSION_DENIED', details: info('ACCESS_TOKEN_SCOPE_INSUFFICIENT', { method: 'caribou.api.proto.MailboxService' }) });
  }

  /** `multipart/mixed` with one HTTP request per part. The answer is 200 whatever its parts say. */
  batch(person, type, bytes) {
    const refused = this.#failure('batch', person.email);
    if (refused) throw REFUSALS[refused.error](refused);
    const boundary = type?.match(/boundary="?([^";]+)"?/)?.[1];
    if (!boundary) throw refusal(400, 'Failed to parse batch request, no boundary.', { reason: 'badRequest' });
    const parts = bytes.toString('utf8').split(`--${boundary}`).slice(1, -1).map((part) => {
      const [, head, request] = part.replace(/^\r\n/, '').match(/^([\s\S]*?)\r\n\r\n([\s\S]*)$/) ?? [];
      const [, method, target] = request?.match(/^([A-Z]+) (\/gmail\/v1\/users\/me\/\S*)/) ?? [];
      if (!method || !/^content-type:\s*application\/http\s*$/im.test(head)) throw refusal(400, 'Failed to parse batch request, a part is not application/http.', { reason: 'badRequest' });
      return { id: head.match(/^content-id:\s*<([^>]*)>/im)?.[1], method, url: new URL(target, 'https://gmail.googleapis.com'), body: request.split('\r\n\r\n').slice(1).join('\r\n\r\n').trim() };
    });
    if (!parts.length || parts.length > 100) throw refusal(400, 'The batch request must have between 1 and 100 parts.', { reason: 'badRequest' });
    const separator = `batch_${crypto.randomBytes(12).toString('base64url')}`;
    const answers = parts.map(({ id, method, url, body }) => {
      const { status, body: answer, headers = {}, failure } = this.request(person, { method, path: url.pathname.slice('/gmail/v1/users/me'.length), query: url.searchParams, body: body ? JSON.parse(body) : {}, batch: parts.length });
      if (failure?.lost) return '';
      const content = answer ? JSON.stringify(answer) : '';
      const lines = Object.entries({ 'content-type': 'application/json; charset=UTF-8', ...headers, 'content-length': Buffer.byteLength(content) }).map(([name, value]) => `${name}: ${value}\r\n`).join('');
      return `--${separator}\r\nContent-Type: application/http\r\n${id ? `Content-ID: <response-${id}>\r\n` : ''}\r\nHTTP/1.1 ${status} ${status === 200 ? 'OK' : 'Refused'}\r\n${lines}\r\n${content}\r\n`;
    });
    return { type: `multipart/mixed; boundary=${separator}`, body: `${answers.join('')}--${separator}--\r\n` };
  }

  labelIds(message, box) {
    const ids = [...message.labels].map((label) => SYSTEM[label] ?? box.userLabels.get(label)).filter(Boolean);
    if (!message.flags.has('\\Seen')) ids.push('UNREAD');
    if (message.flags.has('\\Flagged')) ids.push('STARRED');
    if (message.place !== 'all') ids.push(message.place.toUpperCase());
    return ids;
  }
  /** Gmail lists the newest first. */
  #newest(box) {
    const known = this.sorted.get(box);
    if (known?.revision === box.revision) return known.messages;
    const messages = [...box.messages].sort((a, b) => b.date - a.date || (b.id > a.id ? 1 : -1));
    this.sorted.set(box, { revision: box.revision, messages });
    return messages;
  }

  handle({ email, scopes }, route, format, query, body) {
    const { google } = this;
    const box = google.mailbox(email);
    const drafts = google.drafts.get(email);
    const [, id, part] = route.found;
    const hex = (number) => number.toString(16);
    const reads = scopes.some((scope) => READ.includes(scope));
    const find = (value) => (/^[0-9a-f]+$/.test(value) ? box.byId.get(BigInt(`0x${value}`)) : undefined) ?? (() => { throw missing(); })();
    const draft = (name) => drafts.get(name) ?? (() => { throw missing(); })();
    const shown = (name, how) => {
      const message = draft(name);
      return { id: name, message: { id: hex(message.id), threadId: hex(message.thread), labelIds: ['DRAFT'], ...(how === 'raw' ? { raw: message.raw.toString('base64url') } : {}) } };
    };
    const write = () => box.add(Buffer.from(body.message.raw, 'base64url'), { labels: ['\\Draft'], flags: ['\\Draft', '\\Seen'] });
    const label = ([name, labelId]) => ({ id: labelId, name, type: 'user', messageListVisibility: 'show', labelListVisibility: 'labelShow' });
    const named = (labelId) => [...box.userLabels].find(([, one]) => one === labelId)?.[0] ?? (() => { throw missing(); })();
    switch (route.name) {
      case 'getProfile': return { emailAddress: google.shownAddress.get(email) ?? email, messagesTotal: box.messages.length, threadsTotal: new Set(box.messages.map((m) => m.thread)).size, historyId: String(1_000_000 + box.revision) };
      case 'messages.list': {
        const q = query.get('q');
        if (q && !reads) throw refusal(403, "Metadata scope does not support 'q' parameter", { reason: 'forbidden', status: 'PERMISSION_DENIED' });
        const labels = query.getAll('labelIds');
        const all = query.get('includeSpamTrash') === 'true' || labels.some((one) => one === 'SPAM' || one === 'TRASH');
        const size = Math.min(500, Number(query.get('maxResults') ?? 100));
        const messages = this.#newest(box);
        let at = 0;
        if (query.get('pageToken')) {
          // The page goes on after the last message shown, wherever new mail has pushed it.
          const last = box.byId.get(BigInt(query.get('pageToken')));
          if (!last) throw refusal(400, 'Invalid pageToken', { reason: 'invalidArgument', status: 'INVALID_ARGUMENT' });
          at = messages.indexOf(last) + 1;
        }
        const page = [];
        for (; at < messages.length && page.length <= size; at++) {
          const message = messages[at];
          if (!all && message.place !== 'all') continue;
          if (labels.length) { const has = this.labelIds(message, box); if (!labels.every((one) => has.includes(one))) continue; }
          if (q && !box.matches(message, q)) continue;
          page.push(message);
        }
        const more = page.length > size;
        if (more) page.pop();
        return { ...(page.length ? { messages: page.map((m) => ({ id: hex(m.id), threadId: hex(m.thread) })) } : {}), ...(more ? { nextPageToken: String(page.at(-1).id) } : {}), resultSizeEstimate: page.length };
      }
      case 'messages.get': {
        if (/^(full|raw)$/.test(format) && !reads) throw refusal(403, `Metadata scope doesn't allow format ${format.toUpperCase()}`, { reason: 'forbidden', status: 'PERMISSION_DENIED' });
        return this.message(box, find(id), format, query.getAll('metadataHeaders'));
      }
      case 'messages.attachments.get': {
        const bytes = decoded(leaves(find(id).mime)[Number(part.replace('ANGjdJ_', ''))] ?? (() => { throw missing(); })());
        return { size: bytes.length, data: bytes.toString('base64url') };
      }
      case 'settings.sendAs.list': return { sendAs: [{ sendAsEmail: email, displayName: box.name, isPrimary: true }, ...(box.aliases ?? [])] };
      case 'drafts.list': return { drafts: [...drafts.keys()].map((name) => { const { message } = shown(name); return { id: name, message: { id: message.id, threadId: message.threadId } }; }), resultSizeEstimate: drafts.size };
      case 'drafts.create': { const name = `r${crypto.randomInt(1e12)}`; drafts.set(name, write()); return shown(name); }
      case 'drafts.get': return shown(id, format);
      case 'drafts.update': { const old = draft(id); const next = write(); box.remove(old); drafts.set(id, next); return shown(id); }
      case 'drafts.delete': box.remove(draft(id)); drafts.delete(id); return null;
      case 'drafts.send': {
        const message = draft(body.id);
        drafts.delete(body.id);
        box.remove(message);
        const to = ['to', 'cc', 'bcc'].flatMap((header) => addresses(message.mime.get(header))).map((a) => a.email);
        const raw = Buffer.from(message.raw.toString('latin1').replace(/^Bcc: .*\r\n(?:[ \t].*\r\n)*/im, ''), 'latin1');
        const sent = google.deliver(email, raw, to);
        google.outbox.push({ user: email, from: email, to, message: sent, via: 'api' });
        return { id: hex(sent.id), threadId: hex(sent.thread), labelIds: ['SENT'] };
      }
      case 'labels.list': return { labels: [...SYSTEM_LABELS.map((name) => ({ id: name, name, type: 'system' })), ...[...box.userLabels].map(label)] };
      case 'labels.create':
        if (box.userLabels.has(body.name)) throw refusal(409, 'Label name exists or conflicts', { reason: 'aborted', status: 'ABORTED' });
        box.addLabel(body.name);
        return label([body.name, box.userLabels.get(body.name)]);
      case 'labels.patch': case 'labels.delete': {
        const name = named(id);
        const next = route.name === 'labels.patch' ? body.name ?? name : undefined;
        box.userLabels.delete(name);
        if (next) box.userLabels.set(next, id);
        for (const message of box.messages) if (message.labels.delete(name) && next) message.labels.add(next);
        box.changed();
        return next ? label([next, id]) : null;
      }
    }
  }

  message(box, message, format, only) {
    const labelIds = this.labelIds(message, box);
    const base = { id: message.id.toString(16), threadId: message.thread.toString(16), labelIds, snippet: text(message.mime).slice(0, 100), historyId: String(1_000_000 + box.revision), internalDate: String(message.date.getTime()), sizeEstimate: message.raw.length };
    if (format === 'minimal') return base;
    if (format === 'raw') return { ...base, raw: message.raw.toString('base64url') };
    const wanted = only.map((name) => name.toLowerCase());
    const headers = (part) => part.headerBytes.toString('latin1').replace(/\r\n[ \t]+/g, ' ').split('\r\n').filter((line) => line.includes(':')).map((line) => {
      const at = line.indexOf(':');
      return { name: line.slice(0, at), value: words(Buffer.from(line.slice(at + 1).trim(), 'latin1').toString('utf8')) };
    }).filter(({ name }) => !wanted.length || wanted.includes(name.toLowerCase()));
    if (format === 'metadata') return { ...base, payload: { mimeType: message.mime.type, headers: headers(message.mime) } };
    const all = leaves(message.mime);
    const shape = (part, partId) => {
      const filename = words(part.disposition.params.filename ?? part.params.name ?? '');
      const bytes = part.parts.length ? Buffer.alloc(0) : decoded(part);
      return {
        partId, mimeType: part.type, filename, headers: headers(part),
        // A file travels by itself, its text comes with the message.
        body: { size: bytes.length, ...(filename ? { attachmentId: `ANGjdJ_${all.indexOf(part)}` } : bytes.length ? { data: bytes.toString('base64url') } : {}) },
        ...(part.parts.length ? { parts: part.parts.map((child, i) => shape(child, partId ? `${partId}.${i}` : String(i))) } : {}),
      };
    };
    return { ...base, payload: shape(message.mime, '') };
  }
}
