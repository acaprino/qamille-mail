// A Google on this computer: sign-in, mail (IMAP, SMTP, drafts and labels), calendar and contacts,
// on the ports and under the names Qamille really calls. The tests in live.mjs run the real program
// against it, so that "sent", "synced" and "saved" mean that it arrived there. Everything is in
// memory and every address is `@example.invalid`; nothing leaves the computer.
//
// What the program asks and the fake does not know is refused and written in `problems`: a test
// reads the list at the end, so that a new request cannot pass unnoticed.
import crypto from 'node:crypto';
import https from 'node:https';
import tls from 'node:tls';
import { Calendars } from './calendar.mjs';
import { serveImap } from './imap.mjs';
import { compose, Mailbox } from './mailbox.mjs';
import { addresses, parseMime } from './mime.mjs';
import { People } from './people.mjs';
import { serveSmtp } from './smtp.mjs';

export { compose };
export const HOSTS = ['imap.gmail.com', 'smtp.gmail.com', 'accounts.google.com', 'oauth2.googleapis.com', 'www.googleapis.com', 'gmail.googleapis.com', 'people.googleapis.com'];
export const CLIENT = { id: 'live-test.apps.googleusercontent.com', secret: 'live-test-secret' };
const token = (kind) => `${kind}.${crypto.randomBytes(24).toString('hex')}`;
const norm = (scope) => scope.replace(/\/$/, '').replace(/^email$/, 'https://www.googleapis.com/auth/userinfo.email');

class OAuth {
  constructor() {
    this.codes = new Map();
    this.refresh = new Map(); // refresh token -> { email, scopes }
    this.access = new Map(); // access token -> { email, scopes, until }
    this.lifetime = 3600;
    this.refreshes = 0;
  }
  /** What a person does on Google's page: checks the request, then returns the address the browser goes to. */
  consent(page, email, { grant = (scopes) => scopes, deny = false } = {}) {
    const url = new URL(page);
    const query = url.searchParams;
    const wrong = (why) => { throw new Error(`Google would refuse this sign-in: ${why}`); };
    if (url.host !== 'accounts.google.com' || url.pathname !== '/o/oauth2/v2/auth') wrong(`address ${url.host}${url.pathname}`);
    if (query.get('client_id') !== CLIENT.id) wrong('client_id');
    if (query.get('response_type') !== 'code') wrong('response_type');
    if (query.get('code_challenge_method') !== 'S256' || !query.get('code_challenge')) wrong('PKCE');
    const back = new URL(query.get('redirect_uri'));
    if (back.hostname !== '127.0.0.1' || back.protocol !== 'http:') wrong('redirect_uri');
    if (deny) back.search = new URLSearchParams({ error: 'access_denied', state: query.get('state') });
    else {
      const code = `4/${crypto.randomBytes(12).toString('hex')}`;
      const scopes = grant(query.get('scope').split(' ')).map(norm);
      this.codes.set(code, { email, scopes, challenge: query.get('code_challenge'), redirect: query.get('redirect_uri'), offline: query.get('access_type') === 'offline' });
      back.search = new URLSearchParams({ state: query.get('state'), code, scope: scopes.join(' ') });
    }
    return back.href;
  }
  issue({ email, scopes }) {
    const access = token('ya29');
    this.access.set(access, { email, scopes, until: Date.now() + this.lifetime * 1000 });
    return { access_token: access, expires_in: this.lifetime, scope: scopes.join(' '), token_type: 'Bearer' };
  }
  tokens(form) {
    const refuse = (error, error_description, status = 400) => ({ status, body: { error, error_description } });
    if (form.get('client_id') !== CLIENT.id || form.get('client_secret') !== CLIENT.secret) return refuse('invalid_client', 'The OAuth client was not found.', 401);
    if (form.get('grant_type') === 'authorization_code') {
      const grant = this.codes.get(form.get('code'));
      this.codes.delete(form.get('code'));
      const challenge = crypto.createHash('sha256').update(form.get('code_verifier') ?? '').digest('base64url');
      if (!grant || grant.redirect !== form.get('redirect_uri') || challenge !== grant.challenge) return refuse('invalid_grant', 'Bad Request');
      const refresh = token('1//');
      if (grant.offline) this.refresh.set(refresh, grant);
      return { status: 200, body: { ...this.issue(grant), ...(grant.offline ? { refresh_token: refresh } : {}) } };
    }
    if (form.get('grant_type') === 'refresh_token') {
      const grant = this.refresh.get(form.get('refresh_token'));
      if (!grant) return refuse('invalid_grant', 'Token has been expired or revoked.');
      this.refreshes++;
      return { status: 200, body: this.issue(grant) };
    }
    return refuse('unsupported_grant_type', '');
  }
  who(access) {
    const found = this.access.get(access);
    return found && found.until > Date.now() ? found : undefined;
  }
  allows(access, scope, email) {
    const found = this.who(access);
    return Boolean(found && found.email === email?.toLowerCase() && found.scopes.includes(norm(scope)));
  }
  /** The person takes back what Qamille may do (every permission, or those of one scope). */
  revoke(email, scope) {
    const hit = (grant) => grant.email === email && (!scope || grant.scopes.includes(norm(scope)));
    for (const map of [this.refresh, this.access]) for (const [key, grant] of map) if (hit(grant)) map.delete(key);
  }
}

export class FakeGoogle {
  constructor() {
    this.oauth = new OAuth();
    this.calendars = new Calendars(this);
    this.people = new People();
    this.mailboxes = new Map();
    this.passwords = new Map();
    this.drafts = new Map(); // email -> Map(draft id, message)
    this.outbox = [];
    this.problems = [];
    this.requests = [];
    this.imapLog = [];
    this.imapSessions = new Set();
    this.transferred = [];
    this.refusedRecipients = new Set();
    this.uidValidity = 10;
    this.latency = 0; // ms before every IMAP and HTTPS answer
    this.offline = false;
    this.sockets = new Set();
  }
  addPerson(email, name, { password } = {}) {
    this.mailboxes.set(email, new Mailbox(email, name));
    if (password) this.passwords.set(email, password);
    this.drafts.set(email, new Map());
    this.calendars.addCalendar(email);
    this.people.of(email);
    return this.mailboxes.get(email);
  }
  mailbox(email) { return this.mailboxes.get(email?.toLowerCase()); }
  passwordOf(email) { return this.passwords.get(email?.toLowerCase()); }

  /** Keeps the sender's copy and puts the message in the inbox of every recipient who lives here. */
  deliver(sender, raw, recipients) {
    const mime = parseMime(raw);
    const box = this.mailbox(sender);
    const same = box.messages.find((m) => m.mime.get('message-id') && m.mime.get('message-id') === mime.get('message-id'));
    const sent = same ?? box.add(raw, { labels: recipients.includes(sender) ? ['\\Sent', '\\Inbox'] : ['\\Sent'], flags: recipients.includes(sender) ? [] : ['\\Seen'] });
    const parent = box.messages.find((m) => m !== sent && mime.get('in-reply-to') && m.mime.get('message-id') === mime.get('in-reply-to'));
    parent?.flags.add('\\Answered');
    for (const email of new Set(recipients)) if (email !== sender) this.mailbox(email)?.add(raw);
    return sent;
  }

  /** A connection lost, and back. */
  goOffline() { this.offline = true; for (const socket of this.sockets) socket.destroy(); }
  goOnline() { this.offline = false; }

  async start({ pfx, passphrase, key, cert, ports = { https: 443, imap: 993, smtp: 465 }, host = '127.0.0.1' }) {
    const secure = { pfx, passphrase, key, cert };
    const api = https.createServer(secure, (request, response) => {
      const chunks = [];
      request.on('data', (c) => chunks.push(c));
      request.on('end', () => setTimeout(() => this.answer(request, Buffer.concat(chunks), response), this.latency));
    });
    const imap = tls.createServer(secure, (socket) => serveImap(socket, this));
    const smtp = tls.createServer(secure, (socket) => serveSmtp(socket, this));
    this.servers = [[api, ports.https], [imap, ports.imap], [smtp, ports.smtp]];
    for (const [server, port] of this.servers) {
      server.on('connection', (socket) => {
        if (this.offline) return socket.destroy();
        this.sockets.add(socket);
        socket.on('close', () => this.sockets.delete(socket));
      });
      server.on('tlsClientError', () => {});
      await new Promise((resolve, reject) => { server.once('error', reject); server.listen(port, host, resolve); });
    }
    return this;
  }
  async stop() {
    for (const socket of this.sockets) socket.destroy();
    await Promise.all(this.servers.map(([server]) => new Promise((resolve) => server.close(resolve))));
  }

  answer(request, bytes, response) {
    const host = request.headers.host?.split(':')[0] ?? '';
    const url = new URL(request.url, `https://${host}`);
    const record = { method: request.method, host, path: url.pathname, query: url.searchParams, status: 0 };
    this.requests.push(record);
    const reply = (status, body, headers = {}) => {
      record.status = status;
      const text = body === null || body === undefined ? '' : typeof body === 'string' ? body : JSON.stringify(body);
      response.writeHead(status, { 'content-type': typeof body === 'string' ? 'text/html; charset=utf-8' : 'application/json; charset=UTF-8', ...headers });
      response.end(text);
    };
    try {
      if (host === 'accounts.google.com') return reply(200, '<!doctype html><title>Google (test)</title>This page is part of a test.');
      if (host === 'oauth2.googleapis.com') {
        const form = new URLSearchParams(bytes.toString());
        if (url.pathname === '/token') { const { status, body } = this.oauth.tokens(form); return reply(status, body); }
        if (url.pathname === '/revoke') {
          const known = this.oauth.refresh.get(form.get('token')) ?? this.oauth.access.get(form.get('token'));
          this.oauth.refresh.delete(form.get('token'));
          this.oauth.access.delete(form.get('token'));
          return known ? reply(200, {}) : reply(400, { error: 'invalid_token' });
        }
      }
      const access = request.headers.authorization?.replace(/^Bearer /, '');
      const person = this.oauth.who(access);
      if (!person) return reply(401, { error: { code: 401, message: 'Request had invalid authentication credentials.', status: 'UNAUTHENTICATED' } });
      const needs = (...scopes) => {
        if (!scopes.some((s) => person.scopes.includes(norm(s)))) throw Object.assign(new Error('scope'), { status: 403, body: { error: { code: 403, message: 'Request had insufficient authentication scopes.', status: 'PERMISSION_DENIED', errors: [{ reason: 'insufficientPermissions', message: 'Insufficient Permission' }] } } });
      };
      const auth = 'https://www.googleapis.com/auth/';
      const body = bytes.length ? JSON.parse(bytes) : {};
      const call = { method: request.method, query: url.searchParams, body, email: person.email, headers: request.headers };
      let result;
      if (host === 'www.googleapis.com' && url.pathname === '/oauth2/v3/userinfo') { needs(`${auth}userinfo.email`); result = { sub: '1', email: person.email, email_verified: true }; }
      else if (host === 'www.googleapis.com' && url.pathname.startsWith('/calendar/v3/')) {
        const path = url.pathname.slice('/calendar/v3'.length);
        needs(path.startsWith('/users') ? `${auth}calendar.calendarlist.readonly` : path === '/freeBusy' ? `${auth}calendar.freebusy` : `${auth}calendar.events`);
        result = this.calendars.handle({ ...call, path });
      } else if (host === 'people.googleapis.com' && url.pathname.startsWith('/v1/')) {
        const path = url.pathname.slice(3);
        if (path.startsWith('/otherContacts')) needs(`${auth}contacts.other.readonly`);
        else if (request.method === 'GET') needs(`${auth}contacts`, `${auth}contacts.readonly`);
        else needs(`${auth}contacts`);
        result = this.people.handle({ ...call, path });
      } else if (host === 'gmail.googleapis.com' && url.pathname.startsWith('/gmail/v1/users/me/')) {
        needs('https://mail.google.com/');
        result = this.gmail({ ...call, path: url.pathname.slice('/gmail/v1/users/me'.length) });
      }
      if (result === undefined) {
        this.problems.push(`HTTPS: ${request.method} ${host}${url.pathname}`);
        return reply(404, { error: { code: 404, message: 'Not Found' } });
      }
      return result === null ? reply(204) : reply(200, result);
    } catch (error) {
      if (!error.status) this.problems.push(`HTTPS: ${request.method} ${host}${url.pathname}: ${error.stack}`);
      return reply(error.status ?? 500, error.body ?? { error: { code: 500, message: error.message } });
    }
  }

  /** Gmail's own API: drafts, labels and sender addresses. */
  gmail({ method, path, query, body, email }) {
    const box = this.mailbox(email);
    const drafts = this.drafts.get(email);
    const missing = () => { throw Object.assign(new Error('missing'), { status: 404, body: { error: { code: 404, message: 'Requested entity was not found.' } } }); };
    const shown = (id, format) => {
      const message = drafts.get(id) ?? missing();
      return { id, message: { id: message.id.toString(16), threadId: message.thread.toString(16), labelIds: ['DRAFT'], ...(format === 'raw' ? { raw: message.raw.toString('base64url') } : {}) } };
    };
    const write = () => box.add(Buffer.from(body.message.raw, 'base64url'), { labels: ['\\Draft'], flags: ['\\Draft', '\\Seen'] });
    if (path === '/settings/sendAs' && method === 'GET') return { sendAs: [{ sendAsEmail: email, displayName: box.name, isPrimary: true }, ...(box.aliases ?? [])] };
    if (path === '/drafts' && method === 'GET') return { drafts: [...drafts.keys()].map((id) => { const { message } = shown(id); return { id, message: { id: message.id, threadId: message.threadId } }; }), resultSizeEstimate: drafts.size };
    if (path === '/drafts' && method === 'POST') { const id = `r${crypto.randomInt(1e12)}`; drafts.set(id, write()); return shown(id); }
    if (path === '/drafts/send' && method === 'POST') {
      const message = drafts.get(body.id) ?? missing();
      drafts.delete(body.id);
      box.remove(message);
      const bcc = addresses(message.mime.get('bcc'));
      const to = [...addresses(message.mime.get('to')), ...addresses(message.mime.get('cc')), ...bcc].map((a) => a.email);
      const raw = Buffer.from(message.raw.toString('latin1').replace(/^Bcc: .*\r\n(?:[ \t].*\r\n)*/im, ''), 'latin1');
      const sent = this.deliver(email, raw, to);
      this.outbox.push({ user: email, from: email, to, message: sent, via: 'api' });
      return { id: sent.id.toString(16), threadId: sent.thread.toString(16), labelIds: ['SENT'] };
    }
    const draft = path.match(/^\/drafts\/([\w-]+)$/)?.[1];
    if (draft) {
      if (method === 'GET') return shown(draft, query.get('format'));
      if (method === 'PUT') { const old = drafts.get(draft) ?? missing(); const next = write(); box.remove(old); drafts.set(draft, next); return shown(draft); }
      if (method === 'DELETE') { box.remove(drafts.get(draft) ?? missing()); drafts.delete(draft); return null; }
    }
    const label = ([name, id]) => ({ id, name, type: 'user', messageListVisibility: 'show', labelListVisibility: 'labelShow' });
    if (path === '/labels' && method === 'GET') return { labels: [{ id: 'INBOX', name: 'INBOX', type: 'system' }, { id: 'SENT', name: 'SENT', type: 'system' }, ...[...box.userLabels].map(label)] };
    if (path === '/labels' && method === 'POST') {
      if (box.userLabels.has(body.name)) throw Object.assign(new Error('exists'), { status: 409, body: { error: { code: 409, message: 'Label name exists or conflicts' } } });
      box.addLabel(body.name);
      return label([body.name, box.userLabels.get(body.name)]);
    }
    const labelId = path.match(/^\/labels\/(\w+)$/)?.[1];
    if (labelId) {
      const [name] = [...box.userLabels].find(([, id]) => id === labelId) ?? missing();
      const next = method === 'PATCH' ? body.name : undefined;
      if (!next && method !== 'DELETE') return undefined;
      box.userLabels.delete(name);
      if (next) box.userLabels.set(next, labelId);
      for (const message of box.messages) if (message.labels.delete(name) && next) message.labels.add(next);
      box.changed();
      return next ? label([next, labelId]) : null;
    }
    return undefined;
  }
}
