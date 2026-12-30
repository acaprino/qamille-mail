// One trouble with Google, one notice: what the services say of it, and what a new notice becomes beside those on screen.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { newNotice, noticeTopic } from '../src/lib/notice-topic.ts';

const rust = (file) => fs.readFileSync(path.join(import.meta.dirname, '../../app/src', file), 'utf8');
const UNKNOWN_NAME = 'io: failed to lookup address information (os error 11001)';

test('every service that cannot reach Google gives the same topic, in the words Rust writes', () => {
  // The words live in Rust: `CONNECT_CONTEXT` and `SETUP_PREFIXES` for the retries, and the request of each service.
  const retries = rust('application/connectivity.rs');
  for (const [file, words, known] of [
    ['infrastructure/oauth.rs', "Couldn't reach Google: ", '"couldn\'t reach google"'],
    ['infrastructure/providers/gmail/api/mod.rs', 'connection error: ', '"connection error"'],
    ['infrastructure/google_calendar.rs', 'Calendar request did not complete: '],
    ['infrastructure/google_people.rs', 'Google Contacts request did not complete: '],
  ]) {
    assert.ok(rust(file).includes(`"${words}`), `${file} no longer writes «${words}»`);
    if (known) assert.ok(retries.includes(known), `connectivity.rs no longer knows ${known}`);
    assert.equal(noticeTopic(`${words}${UNKNOWN_NAME}`), 'google-offline', words);
    assert.equal(noticeTopic({ code: 'provider_unavailable', message: `${words}${UNKNOWN_NAME}` }), 'google-offline', words);
  }
});

test('the account and the job before the words do not matter, and every account of the notice counts', () => {
  const offline = `Couldn't reach Google: ${UNKNOWN_NAME}`;
  for (const text of [
    `me@example.com: ${offline}`,
    `Account 2: history failed: connection error: ${UNKNOWN_NAME}`,
    `me@example.com: Live mail sync interrupted; reconnecting automatically. ${offline}`,
    `me@example.com: ${offline}\nother@example.com: connection error: ${UNKNOWN_NAME}`,
  ]) assert.equal(noticeTopic(text), 'google-offline', text);
});

test('a trouble of another kind, or one more in the same notice, has no topic', () => {
  const ended = 'Google no longer accepts this sign-in. Please sign in with Google again. With a project in Testing mode this happens every 7 days.';
  assert.ok(rust('infrastructure/oauth.rs').includes(ended));
  for (const text of [
    '',
    ended,
    `me@example.com: ${ended}`,
    `me@example.com: Couldn't reach Google: ${UNKNOWN_NAME}\nother@example.com: ${ended}`,
    'http status: 503',
    'io: No space left on device (os error 28)',
    "The mail said: Couldn't reach Google: later",
  ]) assert.equal(noticeTopic(text), undefined, text);
  for (const nothing of [undefined, null, {}]) assert.equal(noticeTopic(nothing), undefined);
});

test('a mailbox on another server, or a connection that broke, has a topic of its own', () => {
  const imap = `me@example.com: IMAP connect: ${UNKNOWN_NAME}`;
  for (const text of [
    imap,
    'me@example.com: io: An existing connection was forcibly closed by the remote host. (os error 10054)',
    `${imap}\nother@example.com: connection error: ${UNKNOWN_NAME}`,
  ]) assert.equal(noticeTopic(text), 'mailbox-offline', text);
});

test('without the network one notice is enough and goes by itself, any other error stays', () => {
  const mail = newNotice([], 'mail', true, 'google-offline');
  assert.deepEqual(mail, { text: 'mail', topic: 'google-offline' }, 'an error of a topic counts down like a status');
  assert.equal(newNotice([mail], 'calendar', true, 'google-offline'), undefined);
  assert.ok(newNotice([], 'calendar', true, 'google-offline'), 'the next one is said once the first has gone');
  assert.ok(newNotice([mail], 'studio', true, 'mailbox-offline'));
  const refused = newNotice([mail], 'refused', true);
  assert.equal(refused.kind, 'error');
  assert.equal(newNotice([mail, refused], 'refused', true), undefined, 'the same words are not said twice');
  assert.ok(newNotice([mail, refused], 'refused', false), 'a status with the words of an error is another notice');
});
