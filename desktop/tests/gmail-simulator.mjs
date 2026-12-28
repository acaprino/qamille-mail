// The Google of the tests shows one mailbox through the Gmail API, IMAP and SMTP. These checks are of
// the fake itself: the clients that rely on it are tested in app/tests/gmail_api.rs and in live.mjs.
import assert from 'node:assert/strict';
import { once } from 'node:events';
import net from 'node:net';
import { after, before, test } from 'node:test';
import { fillArchive, HIDDEN_LABEL, SHARED_LABEL } from './support/fake-google/archive.mjs';
import { toUtf7 } from './support/fake-google/imap.mjs';
import { CLIENT, compose, FakeGoogle } from './support/fake-google/index.mjs';
import { text } from './support/fake-google/mime.mjs';

const ME = 'alba@example.invalid';
const OTHER = 'studio@example.invalid';
const PEC = 'studio@pec.example.invalid';
const PASSWORD = 'abcdefghijklmnop';
const scope = (name) => `https://www.googleapis.com/auth/gmail.${name}`;
let google;
let held;

before(async () => {
  google = new FakeGoogle();
  google.addPerson(ME, 'Alba Neri', { password: PASSWORD });
  google.addPerson(OTHER, 'Studio Neri', { password: PASSWORD });
  google.addCertified(PEC, 'Studio Neri', PASSWORD);
  held = fillArchive(google, ME);
  await google.start({ ports: { https: 0, imap: 0, smtp: 0 } });
});
after(() => google.stop());

async function signedIn(email, ...scopes) {
  const refresh_token = google.oauth.grant(email, scopes);
  const answer = await fetch(`http://127.0.0.1:${google.ports.https}/token`, { method: 'POST', body: new URLSearchParams({ client_id: CLIENT.id, client_secret: CLIENT.secret, grant_type: 'refresh_token', refresh_token }) });
  const { access_token } = await answer.json();
  return async (path, options = {}) => {
    const response = await fetch(`http://127.0.0.1:${google.ports.https}${/^\/(batch|upload)/.test(path) ? path : `/gmail/v1/users/me${path}`}`, { ...options, headers: { authorization: `Bearer ${access_token}`, ...options.headers } });
    const text = await response.text();
    return { status: response.status, headers: response.headers, text, body: /json/.test(response.headers.get('content-type')) && text ? JSON.parse(text) : null };
  };
}
/** A conversation in clear: `say(line)` resolves with everything until the line that ends the answer. */
function talk(port, done) {
  const socket = net.connect(port, '127.0.0.1');
  let text = '';
  let waiting;
  const check = () => { if (waiting && waiting.end.test(text)) { const { resolve } = waiting; const all = text; text = ''; waiting = undefined; resolve(all); } };
  socket.setEncoding('utf8');
  socket.on('data', (data) => { text += data; check(); });
  const until = (end) => new Promise((resolve) => { waiting = { end, resolve }; check(); });
  let n = 0;
  return { until, close: () => socket.destroy(), say: (line) => { const tag = `a${++n}`; const end = done(tag); socket.write(`${done.tagged === false ? '' : `${tag} `}${line}\r\n`); return until(end); } };
}
async function imap(email) {
  const session = talk(google.ports.imap, (tag) => new RegExp(`^${tag} .*\r\n$`, 'm'));
  await session.until(/Gimap/);
  assert.match(await session.say(`LOGIN "${email}" "${PASSWORD}"`), /OK/);
  return session;
}
async function smtp(email) {
  const session = talk(google.ports.smtp, Object.assign(() => /^\d{3} .*\r\n$/m, { tagged: false }));
  await session.until(/220/);
  await session.say('EHLO test');
  assert.match(await session.say(`AUTH PLAIN ${Buffer.from(`\0${email}\0${PASSWORD}`).toString('base64')}`), /^235/);
  return async (to, raw) => {
    await session.say(`MAIL FROM:<${email}>`);
    await session.say(`RCPT TO:<${to}>`);
    await session.say('DATA');
    assert.match(await session.say(`${raw.toString('latin1')}\r\n.`), /^250/);
  };
}

test('offline refuses connections before any upload, then the same ports come back', async () => {
  const ports = Object.values(google.ports);
  const connect = async (port) => {
    const socket = net.connect(port, '127.0.0.1');
    try { await once(socket, 'connect'); } finally { socket.destroy(); }
  };
  await google.goOffline();
  try {
    for (const port of ports) await assert.rejects(connect(port), { code: 'ECONNREFUSED' });
  } finally { await google.goOnline(); }
  for (const port of ports) await connect(port);
});

test('fifty thousand messages are the same over HTTP and IMAP, whatever their labels', async (t) => {
  const api = await signedIn(ME, scope('modify'));
  const list = async (query) => {
    const ids = [];
    for (let page = ''; page !== undefined;) { const { body } = await api(`/messages?maxResults=500${query}${page && `&pageToken=${page}`}`); ids.push(...(body.messages ?? []).map((m) => m.id)); page = body.nextPageToken; }
    return ids;
  };
  let started = performance.now();
  const { body: first } = await api('/messages?maxResults=25&labelIds=INBOX');
  assert.equal(first.messages.length, 25);
  t.diagnostic(`first 25 identifiers over HTTP in ${Math.round(performance.now() - started)} ms`);
  started = performance.now();
  const all = await list('&includeSpamTrash=true');
  t.diagnostic(`the whole inventory over HTTP in ${Math.round(performance.now() - started)} ms`);
  assert.equal(all.length, 50_000);
  assert.equal(new Set(all).size, 50_000);
  assert.ok(all.every((id) => BigInt(`0x${id}`) > 2n ** 53n));
  assert.equal((await list('')).length, 50_000 - held.spam - held.trash);

  const session = await imap(ME);
  const folder = async (name) => {
    if (/ NO /.test(await session.say(`EXAMINE "${toUtf7(name)}"`))) return null;
    return [...(await session.say('UID FETCH 1:* (X-GM-MSGID)')).matchAll(/X-GM-MSGID (\d+)/g)].map(([, id]) => BigInt(id).toString(16));
  };
  started = performance.now();
  const places = [await folder('[Gmail]/Tutti i messaggi'), await folder('[Gmail]/Spam'), await folder('[Gmail]/Cestino')];
  t.diagnostic(`the whole inventory over IMAP in ${Math.round(performance.now() - started)} ms`);
  assert.deepEqual(new Set(places.flat()), new Set(all));

  // The same thousand messages under two labels: one folder over IMAP, because the other is hidden there.
  const { body: { labels } } = await api('/labels');
  const id = (name) => labels.find((label) => label.name === name).id;
  const shared = await list(`&labelIds=${id(SHARED_LABEL)}`);
  assert.equal(shared.length, 1000);
  assert.deepEqual(await list(`&labelIds=${id(HIDDEN_LABEL)}`), shared);
  assert.deepEqual(new Set(await folder(SHARED_LABEL)), new Set(shared));
  assert.equal(await folder(HIDDEN_LABEL), null);
  assert.doesNotMatch(await session.say('LIST "" "*"'), new RegExp(HIDDEN_LABEL));
  session.close();
  assert.deepEqual(google.problems, []);
});

test('what a permission does not cover is refused by the operation, not at the sign-in', async () => {
  const [modify, metadata, full] = [await signedIn(ME, scope('modify')), await signedIn(ME, scope('metadata')), await signedIn(ME, 'https://mail.google.com/')];
  const { id } = (await modify('/messages?maxResults=1')).body.messages[0];
  assert.equal((await metadata('/profile')).body.emailAddress, ME);
  assert.deepEqual((await metadata(`/messages/${id}?format=metadata&metadataHeaders=Subject`)).body.payload.headers.map((h) => h.name), ['Subject']);
  for (const path of [`/messages/${id}?format=full`, `/messages/${id}?format=raw`, '/messages?q=subject:x', '/settings/sendAs', '/drafts']) assert.equal((await metadata(path)).status, 403, path);
  for (const api of [modify, full]) for (const path of [`/messages/${id}?format=raw`, '/messages?q=subject:x&maxResults=1', '/settings/sendAs', '/drafts']) assert.equal((await api(path)).status, 200, path);
  // IMAP and SMTP want the whole permission, and gmail.modify is not that.
  const access = [...google.oauth.access].find(([, one]) => one.scopes.length === 1 && one.scopes[0] === scope('modify'))[0];
  assert.equal(google.oauth.allows(access, 'https://mail.google.com/', ME), false);
});

test('a batch answers 200 with an outcome for every part, and each part has its price', async () => {
  const api = await signedIn(OTHER, scope('modify'));
  const box = google.mailbox(OTHER);
  const ids = Array.from({ length: 25 }, (_, i) => box.add(compose({ from: 'Bruno <bruno@example.invalid>', to: OTHER, subject: `Lotto ${i}` })).id.toString(16));
  const batch = (paths) => api('/batch', {
    method: 'POST', headers: { 'content-type': 'multipart/mixed; boundary=limite' },
    body: `${paths.map((path, i) => `--limite\r\nContent-Type: application/http\r\nContent-ID: <item-${i}>\r\n\r\nGET /gmail/v1/users/me${path}\r\n\r\n`).join('')}--limite--\r\n`,
  });
  const before = google.gmail.units(OTHER);
  google.gmail.fail({ method: 'messages.get', email: OTHER, error: 'unavailable' });
  const { status, text } = await batch(ids.map((id) => `/messages/${id}?format=metadata`));
  assert.equal(status, 200);
  assert.equal(google.gmail.units(OTHER) - before, 500);
  assert.equal(text.match(/HTTP\/1\.1 200/g).length, 24);
  assert.match(text, /Content-ID: <response-item-0>\r\n\r\nHTTP\/1\.1 503/);

  google.gmail.limits.user = 500;
  try {
    const refused = await batch(ids.slice(0, 5).map((id) => `/messages/${id}?format=metadata`));
    assert.match(refused.text, /userRateLimitExceeded/);
    google.skew += 61_000;
    assert.equal((await api('/profile')).status, 200);
  } finally { google.gmail.limits.user = 6000; google.skew = 0; }
});

test('a conversation is whole, and a file comes with it or by itself', async () => {
  const api = await signedIn(ME, scope('modify'));
  const box = google.mailbox(ME);
  const inner = compose({ from: 'Carla <carla@example.invalid>', to: OTHER, subject: 'Dentro', body: 'Testo interno.' });
  const first = box.add(compose({
    from: 'Bruno <bruno@example.invalid>', to: ME, subject: 'Due file', body: 'Testo.', id: 'due-file@example.invalid',
    files: [{ name: 'a.pdf', type: 'application/pdf', bytes: 'breve' }, { name: 'a.pdf', type: 'application/pdf', bytes: 'lungo'.repeat(20) }, { name: 'dentro.eml', type: 'message/rfc822', bytes: inner }],
  }));
  box.add(compose({ from: ME, to: 'bruno@example.invalid', subject: 'Re: Due file', inReplyTo: 'due-file@example.invalid' }), { labels: ['\\Sent'], flags: ['\\Seen'] });
  const before = google.gmail.units(ME);
  google.gmail.limits.included = 50;
  try {
    const { body } = await api(`/threads/${first.thread.toString(16)}`);
    assert.equal(google.gmail.units(ME) - before, 120);
    assert.deepEqual(body.messages.map((message) => message.labelIds.includes('SENT')), [false, true]);
    const [, brief, long, message] = body.messages[0].payload.parts;
    assert.equal(Buffer.from(brief.body.data, 'base64url').toString(), 'breve');
    assert.equal(long.body.data, undefined);
    assert.equal(message.parts[0].headers.find((header) => header.name === 'Subject').value, 'Dentro');
    const { data } = (await api(`/messages/${body.messages[0].id}/attachments/${long.body.attachmentId}`)).body;
    assert.equal(Buffer.from(data, 'base64url').toString(), 'lungo'.repeat(20));
  } finally { delete google.gmail.limits.included; }
});

test('a message goes up as it is, alone or in the place of its draft, and what is wrong with it is not said', async () => {
  const api = await signedIn(ME, scope('modify'));
  const box = google.mailbox(ME);
  const question = box.add(compose({ from: 'Bruno <bruno@example.invalid>', to: ME, subject: 'Sopralluogo', id: 'sopralluogo@example.invalid' }));
  const thread = question.thread.toString(16);
  const mail = (more) => compose({ from: ME, to: OTHER, subject: 'Re: Sopralluogo', body: 'Va bene', inReplyTo: 'sopralluogo@example.invalid', ...more });
  const up = (path, about, message) => api(`/upload/gmail/v1/users/me${path}?uploadType=multipart`, {
    method: 'POST', headers: { 'content-type': 'multipart/related; boundary=xyz' },
    body: Buffer.concat([Buffer.from(`--xyz\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(about)}\r\n--xyz\r\nContent-Type: message/rfc822\r\n\r\n`), message, Buffer.from('\r\n--xyz--\r\n')]),
  });
  const kept = (id) => box.byId.get(BigInt(`0x${id}`));

  const raw = mail({ headers: { Bcc: 'carla@example.invalid' } });
  const sent = await up('/messages/send', { threadId: thread }, raw);
  assert.deepEqual([sent.status, sent.body.threadId, sent.body.labelIds], [200, thread, ['SENT']]);
  assert.equal(kept(sent.body.id).raw.toString('latin1'), raw.toString('latin1').replace('Bcc: carla@example.invalid\r\n', ''));
  assert.deepEqual(google.outbox.at(-1).to, [OTHER, 'carla@example.invalid']);
  // Another subject begins another conversation, and one that is gone is an error.
  const apart = await up('/messages/send', { threadId: thread }, mail({ subject: 'Altro' }));
  assert.equal(apart.body.threadId, apart.body.id);
  assert.equal((await up('/messages/send', { threadId: 'abc' }, mail())).status, 404);

  // A draft with a content of its own leaves with that one, and an address nobody verified becomes the main one.
  const draft = (await api('/drafts', { method: 'POST', body: JSON.stringify({ message: { raw: mail({ body: 'Prima' }).toString('base64url') } }) })).body;
  box.aliases = [{ sendAsEmail: 'ufficio@example.invalid', verificationStatus: 'pending' }];
  google.gmail.limits.ownIds = true;
  google.gmail.limits.late = true;
  const last = await up('/drafts/send', { id: draft.id, message: { threadId: thread } }, mail({ from: 'Ufficio <ufficio@example.invalid>', body: 'Dopo' }));
  delete google.gmail.limits.ownIds;
  delete google.gmail.limits.late;
  assert.deepEqual([last.status, google.drafts.get(ME).has(draft.id), kept(last.body.id)], [200, false, undefined]);
  google.gmail.show();
  const { mime } = kept(last.body.id);
  assert.equal(mime.get('from'), ME);
  assert.match(mime.get('message-id'), /@mail\.example\.invalid>$/);
  assert.equal(text(mime).trim(), 'Dopo');
  assert.equal((await up('/messages/send', {}, Buffer.from('To: a'))).status, 400);
  assert.deepEqual(google.problems, []);
});

test('a certified mailbox has folders, an envelope and receipts, and nothing of Gmail', async () => {
  const session = await imap(PEC);
  assert.doesNotMatch(await session.say('CAPABILITY'), /X-GM/);
  assert.doesNotMatch(await session.say('LIST "" "*"'), /Gmail/);
  const send = await smtp(PEC);
  await send(PEC, compose({ from: PEC, to: PEC, subject: 'Diffida', body: 'Testo.' }));
  assert.match(await session.say('SELECT "INBOX"'), /\* 3 EXISTS/);
  const mail = await session.say('UID FETCH 1:* (BODY.PEEK[HEADER])');
  for (const mark of ['X-Ricevuta: accettazione', 'X-Ricevuta: avvenuta-consegna', 'X-Trasporto: posta-certificata']) assert.ok(mail.includes(mark), mark);
  session.close();
  // A mailbox with an app password sends over SMTP, and its copy is there for the Gmail API too.
  await (await smtp(OTHER))(ME, compose({ from: OTHER, to: ME, subject: 'Dalla password per app' }));
  const api = await signedIn(OTHER, scope('readonly'));
  assert.equal((await api('/messages?labelIds=SENT')).body.messages.length, 1);
  assert.deepEqual(google.problems, []);
});
