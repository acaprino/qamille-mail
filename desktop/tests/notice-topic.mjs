// One trouble with Google, one notice: what the services say of it, and how the notices of a topic follow each other.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { noticeTopic, retireNotice, settleNotices } from '../src/lib/notice-topic.ts';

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
    // The server of a mailbox that is not Google's says it like this too.
    `me@example.com: IMAP connect: ${UNKNOWN_NAME}`,
    "The mail said: Couldn't reach Google: later",
  ]) assert.equal(noticeTopic(text), undefined, text);
  for (const nothing of [undefined, null, {}]) assert.equal(noticeTopic(nothing), undefined);
});

test('one notice of a topic is on screen, and the next one comes when it closes', () => {
  const notice = (id, topic) => ({ id, topic });
  const ids = ({ shown, held }) => [shown.map((one) => one.id), held.map((one) => one.id)];
  const add = (now, one) => settleNotices(now.shown, [...now.held, one]);
  const close = (now, id) => settleNotices(now.shown.filter((one) => one.id !== id), now.held.filter((one) => one.id !== id));

  let now = add({ shown: [], held: [] }, notice('mail', 'google-offline'));
  now = add(now, notice('calendar', 'google-offline'));
  now = add(now, notice('contacts', 'google-offline'));
  now = add(now, notice('saved'));
  now = add(now, notice('saved again'));
  assert.deepEqual(ids(now), [['mail', 'saved', 'saved again'], ['calendar', 'contacts']]);
  now = close(now, 'saved');
  assert.deepEqual(ids(now), [['mail', 'saved again'], ['calendar', 'contacts']]);
  // Its own service takes back a held one.
  assert.deepEqual(ids(close(now, 'calendar')), [['mail', 'saved again'], ['contacts']]);
  now = close(now, 'mail');
  assert.deepEqual(ids(now), [['saved again', 'calendar'], ['contacts']]);
  now = close(now, 'calendar');
  assert.deepEqual(ids(now), [['saved again', 'contacts'], []]);
  assert.deepEqual(ids(close(now, 'contacts')), [['saved again'], []]);
});

test('a service that takes its notice back ends the trouble for the ones that waited behind it', () => {
  const notice = (id, topic) => ({ id, topic });
  const ids = ({ shown, held }) => [shown.map((one) => one.id), held.map((one) => one.id)];
  const retire = (now, id) => { const left = retireNotice(now.shown, now.held, id); return settleNotices(left.shown, left.held); };
  const now = {
    shown: [notice('mail', 'google-offline'), notice('saved')],
    held: [notice('calendar', 'google-offline'), notice('contacts', 'google-offline')],
  };
  // The network is back: nobody hears from the calendar that Google cannot be reached.
  const back = retire(now, 'mail');
  assert.deepEqual(ids(back), [['saved'], []]);
  // Only its words changed: the new ones are on screen at once.
  assert.deepEqual(ids(settleNotices(back.shown, [...back.held, notice('mail again', 'google-offline')])), [['saved', 'mail again'], []]);
  // One of the waiting ones, a notice of no topic, one already closed: nothing else moves.
  assert.deepEqual(ids(retire(now, 'calendar')), [['mail', 'saved'], ['contacts']]);
  assert.deepEqual(ids(retire(now, 'saved')), [['mail'], ['calendar', 'contacts']]);
  assert.deepEqual(ids(retire(now, 'closed')), [['mail', 'saved'], ['calendar', 'contacts']]);
});
