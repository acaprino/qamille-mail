// What the reader says in place of a message that could not be read (src/lib/read-failure.ts).
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFailureText } from '../src/lib/read-failure.ts';

const italian = (it) => it;
const reason = (message) => `Tradotto: ${message}`;
const said = (message, code) => readFailureText({ id: 1, message, code }, italian, reason);

test('without a connection it asks to connect, in the words of the person and not of the transport', () => {
  // Gmail, an IMAP mailbox, and the renewal of the Google sign-in, the first to fail when Qamille starts without a network.
  for (const message of [
    'connection error: tcp connect error (os error 10061)',
    'IMAP connect: failed to lookup address (os error 11001)',
    "Couldn't reach Google: io: failed to lookup address (os error 11001)",
  ]) {
    const offline = said(message);
    assert.equal(offline.title, 'Connettiti per leggere il messaggio', message);
    assert.doesNotMatch(offline.text, /os error|Tradotto/);
    assert.equal(offline.retry, true);
  }
});

test('a message that is gone is not asked for again', () => {
  assert.deepEqual(said('Message not found', 'not_found'), {
    title: 'Questo messaggio non c’è più', text: 'Tradotto: Message not found', retry: false,
  });
});

test('any other failure gives its reason and can be tried again', () => {
  // A connection that opened and then failed is not a missing network.
  for (const message of ['http status: 503', 'Gmail connection error: closed'])
    assert.deepEqual(said(message, 'transient'), {
      title: 'Impossibile aprire il messaggio', text: `Tradotto: ${message}`, retry: true,
    });
});
