// A Google on this computer: sign-in, mail (IMAP, SMTP, drafts and labels), calendar and contacts,
// on the ports and under the names Qamille really calls. The tests in live.mjs run the real program
// against it, so that "sent", "synced" and "saved" mean that it arrived there. Everything is in
// memory and every address is `@example.invalid`; nothing leaves the computer. The Gmail API, IMAP and
// SMTP show the same mailboxes (gmail-api.mjs, imap.mjs, smtp.mjs), a certified one stands beside them
// (pec.mjs) and archive.mjs fills one with tens of thousands of messages. serve.mjs runs it for a test
// that is not in JavaScript (app/tests/gmail_api.rs).
//
// What the program asks and the fake does not know is refused and written in `problems`: a test
// reads the list at the end, so that a new request cannot pass unnoticed.
import crypto from 'node:crypto';
import { once } from 'node:events';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import tls from 'node:tls';
import { Calendars } from './calendar.mjs';
import { GmailApi, related } from './gmail-api.mjs';
import { serveImap } from './imap.mjs';
import { compose, Mailbox } from './mailbox.mjs';
import { parseMime } from './mime.mjs';
import { CertifiedMailbox, certify } from './pec.mjs';
import { People } from './people.mjs';
import { serveSmtp } from './smtp.mjs';

export { compose };
export const HOSTS = ['imap.gmail.com', 'smtp.gmail.com', 'accounts.google.com', 'oauth2.googleapis.com', 'www.googleapis.com', 'gmail.googleapis.com', 'people.googleapis.com'];
export const CLIENT = { id: 'live-test.apps.googleusercontent.com', secret: 'live-test-secret' };
const token = (kind) => `${kind}.${crypto.randomBytes(24).toString('hex')}`;
const norm = (scope) => scope.replace(/\/$/, '').replace(/^email$/, 'https://www.googleapis.com/auth/userinfo.email');

class OAuth {
  constructor(now) {
    this.now = now;
    this.clients = new Map([[CLIENT.id, { secret: CLIENT.secret, project: '100000000001' }]]); // each one's Google project
    this.codes = new Map();
    this.refresh = new Map(); // refresh token -> { email, scopes, client }
    this.access = new Map(); // access token -> { email, scopes, until, project }
    this.lifetime = 3600;
    this.refreshes = 0;
  }
  /** The permission of somebody who has already signed in: what `consent` and the exchange of its code leave. */
  grant(email, scopes, client = CLIENT.id) {
    const refresh = token('1//');
    this.refresh.set(refresh, { email, scopes: scopes.map(norm), client });
    return refresh;
  }
  /** What a person does on Google's page: checks the request, then returns the address the browser goes to. */
  consent(page, email, { grant = (scopes) => scopes, deny = false } = {}) {
    const url = new URL(page);
    const query = url.searchParams;
    const wrong = (why) => { throw new Error(`Google would refuse this sign-in: ${why}`); };
    if (url.host !== 'accounts.google.com' || url.pathname !== '/o/oauth2/v2/auth') wrong(`address ${url.host}${url.pathname}`);
    if (!this.clients.has(query.get('client_id'))) wrong('client_id');
    if (query.get('response_type') !== 'code') wrong('response_type');
    if (query.get('code_challenge_method') !== 'S256' || !query.get('code_challenge')) wrong('PKCE');
    const back = new URL(query.get('redirect_uri'));
    if (back.hostname !== '127.0.0.1' || back.protocol !== 'http:') wrong('redirect_uri');
    if (deny) back.search = new URLSearchParams({ error: 'access_denied', state: query.get('state') });
    else {
      const code = `4/${crypto.randomBytes(12).toString('hex')}`;
      const scopes = grant(query.get('scope').split(' ')).map(norm);
      this.codes.set(code, { email, scopes, client: query.get('client_id'), challenge: query.get('code_challenge'), redirect: query.get('redirect_uri'), offline: query.get('access_type') === 'offline' });
      back.search = new URLSearchParams({ state: query.get('state'), code, scope: scopes.join(' ') });
    }
    return back.href;
  }
  issue({ email, scopes, client }) {
    const access = token('ya29');
    this.access.set(access, { email, scopes, project: this.clients.get(client).project, until: this.now() + this.lifetime * 1000 });
    return { access_token: access, expires_in: this.lifetime, scope: scopes.join(' '), token_type: 'Bearer' };
  }
  tokens(form) {
    const refuse = (error, error_description, status = 400) => ({ status, body: { error, error_description } });
    const client = this.clients.get(form.get('client_id'));
    if (!client || form.get('client_secret') !== client.secret) return refuse('invalid_client', 'The OAuth client was not found.', 401);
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
      if (grant.client !== form.get('client_id')) return refuse('unauthorized_client', 'Unauthorized', 401);
      this.refreshes++;
      return { status: 200, body: this.issue(grant) };
    }
    return refuse('unsupported_grant_type', '');
  }
  who(access) {
    const found = this.access.get(access);
    return found && found.until > this.now() ? found : undefined;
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
    this.skew = 0; // ms: how far a test has moved the clock of the quotas and of the permissions
    this.now = () => Date.now() + this.skew;
    this.oauth = new OAuth(this.now);
    this.gmail = new GmailApi(this);
    this.shownAddress = new Map(); // the address the profile shows, when it is not the one of the sign-in
    this.held = []; // answers that wait for release()
    this.denyMail = false; // the ports of IMAP and SMTP are closed
    this.cutOpening = false; // a firewall: every new HTTPS connection is cut before the TLS handshake ends
    this.holdMail = null; // the next IMAP command like this waits for release(), with those after it on its connection
    this.connections = { imap: 0, smtp: 0 };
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
  /** A certified mailbox: only IMAP and SMTP with a password, and nothing of Google's. */
  addCertified(email, name, password) {
    this.mailboxes.set(email, new CertifiedMailbox(email, name));
    this.passwords.set(email, password);
    return this.mailboxes.get(email);
  }
  mailbox(email) { return this.mailboxes.get(email?.toLowerCase()); }
  passwordOf(email) { return this.passwords.get(email?.toLowerCase()); }

  /** Keeps the sender's copy and puts the message in the inbox of every recipient who lives here. */
  deliver(sender, raw, recipients, received = raw) {
    const mime = parseMime(raw);
    const box = this.mailbox(sender);
    if (box.certified) return certify(this, sender, raw, recipients);
    const same = box.byMessageId.get(mime.get('message-id')); // none without a Message-ID: `add` keeps no empty one
    const date = new Date(this.now());
    const sent = same ?? box.add(raw, { date, labels: recipients.includes(sender) ? ['\\Sent', '\\Inbox'] : ['\\Sent'], flags: recipients.includes(sender) ? [] : ['\\Seen'] });
    const parent = box.messages.find((m) => m !== sent && mime.get('in-reply-to') && m.mime.get('message-id') === mime.get('in-reply-to'));
    parent?.flags.add('\\Answered');
    for (const email of new Set(recipients)) if (email !== sender) this.mailbox(email)?.add(received, { date });
    return sent;
  }

  /** Refuse the connection before a send can leave. A reset after the connection is open is an uncertain delivery. */
  goOffline() { return this.stop(); }
  async goOnline() {
    for (const [server, name] of this.servers) {
      if (server.listening) continue;
      await once(server.listen(this.ports[name], this.host), 'listening');
      this.ports[name] = server.address().port;
    }
  }
  /** The answers kept back by a failure with `hold` leave now. */
  release() { for (const send of this.held.splice(0)) send(); }

  /**
   * Without a certificate everything is in clear, for a client that is told the address of the API.
   * A port 0 is any free one: `this.ports` says which. `smtp` speaks TLS at once like Gmail's 465, and
   * `submission`, when asked, begins in clear with STARTTLS like its 587.
   */
  async start({ pfx, passphrase, key, cert, ports = { https: 443, imap: 993, smtp: 465 }, host = '127.0.0.1' }) {
    const secure = pfx || cert ? { pfx, passphrase, key, cert } : null;
    const listen = (serve) => (secure ? tls.createServer(secure, serve) : net.createServer(serve));
    const api = (secure ? https : http).createServer(secure ?? {}, (request, response) => {
      const chunks = [];
      request.on('data', (c) => chunks.push(c));
      request.on('end', () => setTimeout(() => this.answer(request, Buffer.concat(chunks), response), this.latency));
    });
    const servers = {
      https: api,
      imap: listen((socket) => serveImap(socket, this)),
      smtp: listen((socket) => serveSmtp(socket, this)),
      submission: net.createServer((socket) => serveSmtp(socket, this, secure)),
    };
    this.servers = [];
    this.host = host;
    this.ports = { ...ports };
    for (const name of Object.keys(ports)) {
      const server = servers[name];
      const mail = { imap: 'imap', smtp: 'smtp', submission: 'smtp' }[name];
      server.on('connection', (socket) => {
        if (mail) this.connections[mail]++;
        if ((mail && this.denyMail) || (name === 'https' && this.cutOpening)) return socket.destroy();
        this.sockets.add(socket);
        socket.on('close', () => this.sockets.delete(socket));
      });
      server.on('tlsClientError', () => {});
      this.servers.push([server, name]);
    }
    await this.goOnline();
    return this;
  }
  async stop() {
    for (const socket of this.sockets) socket.destroy();
    await Promise.all(this.servers.map(([server]) => new Promise((resolve) => server.close(resolve))));
  }

  /** The name a request is for. A client that was told this computer's address says it with the path. */
  #host(request) {
    const host = request.headers.host?.split(':')[0] ?? '';
    if (host !== '127.0.0.1' && host !== 'localhost') return host;
    return { '/token': 'oauth2.googleapis.com', '/revoke': 'oauth2.googleapis.com', '/oauth2': 'www.googleapis.com', '/calendar': 'www.googleapis.com', '/v1': 'people.googleapis.com' }[request.url.match(/^\/[^/?]*/)?.[0]] ?? 'gmail.googleapis.com';
  }

  answer(request, bytes, response) {
    const host = this.#host(request);
    const url = new URL(request.url, `https://${host}`);
    const record = { method: request.method, host, path: url.pathname, query: url.searchParams, status: 0 };
    this.requests.push(record);
    const reply = (status, body, headers = {}) => {
      record.status = status;
      const text = body === null || body === undefined ? '' : typeof body === 'string' ? body : JSON.stringify(body);
      response.writeHead(status, { 'content-type': typeof body === 'string' ? 'text/html; charset=utf-8' : 'application/json; charset=UTF-8', ...headers });
      response.end(text);
    };
    /** What a failure asked by a test does to an answer that is ready. */
    const deliver = (failure, send) => {
      if (failure?.hold) this.held.push(send);
      else if (failure?.lost) response.socket.destroy();
      else send();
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
      if (host === 'gmail.googleapis.com' && url.pathname === '/batch' && request.method === 'POST') {
        const { type, body, hold } = this.gmail.batch(person, request.headers['content-type'], bytes);
        return deliver({ hold }, () => reply(200, body, { 'content-type': type }));
      }
      const auth = 'https://www.googleapis.com/auth/';
      // What carries a file goes to an address of its own.
      const upload = host === 'gmail.googleapis.com' && url.pathname.startsWith('/upload/') && url.searchParams.get('uploadType') === 'multipart';
      const gmailPath = upload ? url.pathname.slice('/upload'.length) : url.pathname;
      const body = upload ? related(request.headers['content-type'], bytes) : bytes.length ? JSON.parse(bytes) : {};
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
      } else if (host === 'gmail.googleapis.com' && gmailPath.startsWith('/gmail/v1/users/me/')) {
        const { status, body: answer, headers, failure } = this.gmail.request(person, { ...call, path: gmailPath.slice('/gmail/v1/users/me'.length) });
        return deliver(failure, () => reply(status, answer, headers));
      }
      if (result === undefined) {
        this.problems.push(`HTTPS: ${request.method} ${host}${url.pathname}`);
        return reply(404, { error: { code: 404, message: 'Not Found' } });
      }
      return result === null ? reply(204) : reply(200, result);
    } catch (error) {
      if (!error.status) this.problems.push(`HTTPS: ${request.method} ${host}${url.pathname}: ${error.stack}`);
      return reply(error.status ?? 500, error.body ?? { error: { code: 500, message: error.message } }, error.headers);
    }
  }
}
