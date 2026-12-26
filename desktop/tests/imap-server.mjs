// Exercise the scripted cases used by the installed app, without opening a socket.
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { serveImap } from './support/fake-google/imap.mjs';
import { Mailbox } from './support/fake-google/mailbox.mjs';

const box = new Mailbox('test@example.org', 'Test');
const message = box.add('From: sender@example.org\r\nSubject: Example\r\n\r\nTest');
const replies = [];
const socket = Object.assign(new EventEmitter(), {
  writable: true,
  write: (data) => replies.push(data.toString('utf8')),
  end: () => socket.emit('close'),
});
const google = {
  imapLog: [], imapSessions: new Set(), problems: [], latency: 0, uidValidity: 0,
  passwordOf: () => 'synthetic', mailbox: (email) => email === box.email ? box : null,
  folderWarning: true, refuseMove: true,
};

serveImap(socket, google);
socket.emit('data', Buffer.from([
  'a1 LOGIN "test@example.org" "synthetic"',
  'a2 SELECT "INBOX"',
  'a3 UID MOVE 1 "[Gmail]/Cestino"',
  'a4 UID SEARCH ALL',
  'a5 LOGOUT',
  '',
].join('\r\n')));
await new Promise((resolve) => setImmediate(resolve));
const reply = replies.join('');
assert.deepEqual(google.problems, []);
assert.match(reply, /\* NO \[ALERT\][\s\S]*a2 OK /);
assert.match(reply, /a3 NO \[CANNOT\]/);
assert.match(reply, /\* SEARCH 1\r\na4 OK /);
assert.equal(message.place, 'all');
assert.ok(message.labels.has('\\Inbox'));
assert.equal(google.imapSessions.size, 0);
assert.ok(!google.imapLog.join('\n').includes('synthetic'));
