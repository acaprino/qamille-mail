// The Google of the tests as a program of its own, for a test that is not in JavaScript
// (app/tests/gmail_api.rs, app/tests/gmail_mailbox, app/tests/gmail_shared.rs). It writes one line of JSON
// with its ports, takes orders on the `control` port as JSON objects with a `do`, and ends when its input
// closes: a test that dies does not leave it behind.
//
//   node serve.mjs [--key key.pem --cert cert.pem]
//
// Without a certificate everything is in clear. Every port is a free one of 127.0.0.1.
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import { parseArgs } from 'node:util';
import { fillArchive } from './archive.mjs';
import { compose, FakeGoogle } from './index.mjs';
import { text, words } from './mime.mjs';

const { values } = parseArgs({ options: { key: { type: 'string' }, cert: { type: 'string' } } });
const google = new FakeGoogle();
const secure = values.cert ? { key: fs.readFileSync(values.key), cert: fs.readFileSync(values.cert) } : {};
await google.start({ ...secure, ports: { https: 0, imap: 0, smtp: 0, submission: 0 } });

const box = (order) => google.mailbox(order.email) ?? (() => { throw new Error(`no mailbox ${order.email}`); })();
const described = (message) => ({ id: message.id.toString(16), thread: message.thread.toString(16), subject: words(message.mime.get('subject')), place: message.place, labels: [...message.labels], flags: [...message.flags] });
const orders = {
  person: ({ email, name = 'Prova', password, certified }) => { if (certified) google.addCertified(email, name, password); else google.addPerson(email, name, { password }); },
  /** The permission of who has signed in: the refresh token Qamille would keep. */
  grant: ({ email, scopes, client }) => ({ refresh_token: google.oauth.grant(email, scopes, client) }),
  client: ({ id, secret, project }) => { google.oauth.clients.set(id, { secret, project }); },
  revoke: ({ email }) => { google.oauth.revoke(email); },
  /** After the 401, the renewed token can carry fewer permissions. */
  expire: ({ email, scopes }) => {
    for (const [token, one] of google.oauth.access) if (one.email === email) google.oauth.access.delete(token);
    if (scopes) {
      for (const grant of google.oauth.refresh.values()) if (grant.email === email) grant.scopes = grant.scopes.filter((scope) => scopes.includes(scope));
    }
  },
  archive: ({ email, count }) => fillArchive(google, email, { count }),
  /** A message from outside. `labels`, `flags`, `place`, `at` (ms, or now) and `id` (hexadecimal) say how Gmail has it. */
  arrive: ({ email, labels, flags, place, at = google.now(), id, messageId, ...mail }) => described(box({ email }).add(
    compose({ from: 'Bruno Verdi <bruno@example.invalid>', to: email, date: new Date(at), ...(messageId ? { id: messageId } : {}), ...mail }),
    { ...(labels ? { labels } : {}), ...(flags ? { flags } : {}), ...(place ? { place } : {}), date: new Date(at), ...(id ? { id: BigInt(`0x${id}`) } : {}) })),
  /** What the person does elsewhere: labels by the ids of the API, a label for ever, a name that changes. */
  relabel: ({ email, subject, add, remove }) => { const one = box({ email }); const message = one.one(subject); if (!one.relabel(message, add, remove)) throw new Error('unknown label'); one.settle(); return described(message); },
  label: ({ email, name, rename, gone }) => {
    const one = box({ email });
    one.addLabel(name);
    const id = one.userLabels.get(name);
    if (rename || gone) {
      one.userLabels.delete(name);
      if (rename) one.userLabels.set(rename, id);
      for (const message of one.messages) if (message.labels.delete(name) && rename) message.labels.add(rename);
      one.changed();
    }
    return { id };
  },
  erase: ({ email, subject }) => { const one = box({ email }); one.remove(one.one(subject)); one.settle(); },
  forgetHistory: ({ email }) => { box({ email }).forgetHistory(); },
  flag: ({ email, subject, flag, on = true }) => { const [message] = box({ email }).find(subject); if (on) message.flags.add(flag); else message.flags.delete(flag); box({ email }).changed(); return described(message); },
  alias: ({ email, ...alias }) => { (box({ email }).aliases ??= []).push(alias); },
  messages: ({ email, subject }) => ({ messages: box({ email }).find(subject).map((message) => ({ ...described(message), sha256: crypto.createHash('sha256').update(message.raw).digest('hex') })) }),
  original: ({ email, subject }) => ({ raw: box({ email }).one(subject).raw.toString('latin1') }),
  /** The same message once more in the mailbox, with its Message-ID or with another one. */
  again: ({ email, subject, messageId }) => {
    const { raw, labels, flags, date } = box({ email }).find(subject)[0];
    const copy = messageId ? Buffer.from(raw.toString('latin1').replace(/^Message-ID:.*\r\n(?:[ \t].*\r\n)*/im, `Message-ID: <${messageId}>\r\n`), 'latin1') : raw;
    return described(box({ email }).add(copy, { labels: [...labels], flags: [...flags], date }));
  },
  show: () => { google.gmail.show(); },
  /** The person writes in a draft from the web: Gmail gives it a new message. */
  redraft: ({ email, ...mail }) => {
    const [[id, old]] = google.drafts.get(email);
    const next = box({ email }).add(compose({ from: email, ...mail }), { labels: ['\\Draft'], flags: ['\\Draft', '\\Seen'] });
    box({ email }).remove(old);
    google.drafts.get(email).set(id, next);
    return { id, ...described(next) };
  },
  drafts: ({ email }) => ({ drafts: [...google.drafts.get(email)].map(([id, message]) => ({ id, revision: message.id.toString(16), subject: words(message.mime.get('subject')), body: text(message.mime) })) }),
  fail: ({ do: _, ...how }) => { google.gmail.fail(how); },
  release: () => { google.release(); },
  limits: ({ do: _, ...limits }) => { Object.assign(google.gmail.limits, limits); },
  disable: ({ project }) => { google.gmail.disabled.add(project); },
  profile: ({ email, shown }) => { google.shownAddress.set(email, shown); },
  mail: ({ open }) => { google.denyMail = !open; },
  /** What a firewall does. Only with a certificate: in clear the connection is open before it is cut. */
  opening: ({ cut }) => { google.cutOpening = cut; },
  holdMail: ({ command }) => { google.holdMail = new RegExp(command, 'i'); },
  advance: ({ ms }) => { google.skew += ms; },
  /** What has happened since the last `state`, and what has always been. */
  state: () => {
    const { gmail } = google;
    return {
      requests: gmail.log.splice(0), renewals: google.oauth.refreshes, held: google.held.length, connections: google.connections, problems: google.problems,
      imap: google.imapLog.splice(0), transferred: google.transferred.splice(0).reduce((sum, part) => sum + part.size, 0),
      outbox: google.outbox.map(({ from, to, via, message }) => ({ from, to, via, subject: words(message.mime.get('subject')) })),
    };
  },
};

const control = http.createServer((request, response) => {
  const chunks = [];
  request.on('data', (chunk) => chunks.push(chunk));
  request.on('end', () => {
    const answer = (status, body) => { response.writeHead(status, { 'content-type': 'application/json' }); response.end(JSON.stringify(body)); };
    try {
      const order = JSON.parse(Buffer.concat(chunks));
      if (!Object.hasOwn(orders, order.do)) throw new Error(`unknown order ${order.do}`);
      answer(200, orders[order.do](order) ?? {});
    } catch (error) { answer(500, { error: error.message }); }
  });
});
control.listen(0, '127.0.0.1', () => console.log(JSON.stringify({ ...google.ports, control: control.address().port })));
process.stdin.on('end', () => process.exit(0)).on('error', () => process.exit(0)).resume();
