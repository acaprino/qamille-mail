import assert from 'node:assert/strict';
import test from 'node:test';
import {
  canUndo,
  confirmingUndoActions,
  hasOpenUndoWindow,
  isRetryNotice,
  latestUndo,
  mayHaveLeft,
  queueSelection,
  retrySeconds,
  undoNotices,
} from '../src/lib/undo-notices.ts';

test('partial local queue failure retries only the failed message and the unattempted tail', async () => {
  const attempted = [];
  const failed = await queueSelection([7, 9, 11], async (id) => {
    attempted.push(id);
    if (id === 9) throw new Error('refused');
  });
  assert.equal(failed.accepted, 1);
  assert.deepEqual(failed.remaining, [9, 11]);
  assert.equal(failed.error.message, 'refused');
  assert.equal(await queueSelection(failed.remaining, async (id) => attempted.push(id)), null);
  assert.deepEqual(attempted, [7, 9, 9, 11]);
});

const action = (id, overrides = {}) => ({
  id,
  operation: { kind: 'mail', email_id: id, action: 'markAsDone', value: null },
  subject: `Message ${id}`,
  created_at_ms: 0,
  expires_at_ms: 5000,
  status: 'pending',
  error: null,
  retry_at_ms: null,
  attempts: 0,
  ...overrides,
});
const ids = (actions) => actions.map((a) => a.id);
/** The actions that have a notice. */
const noticed = (actions, now) => undoNotices(actions, now).flatMap((notice) => ids(notice.actions));
const send = (id, overrides = {}) =>
  action(id, { operation: { kind: 'send_draft', draft_id: id }, ...overrides });
/** A confirmation that never reached the provider: queued again with a backoff. */
const retrying = (id, overrides = {}) =>
  action(id, {
    attempts: 1,
    retry_at_ms: 20_000,
    error: 'IMAP connect: os error 10060',
    ...overrides,
  });

test('a pending action can be undone only inside its window', () => {
  assert.equal(canUndo(action(1), 4999), true);
  assert.equal(canUndo(action(1), 5000), false);
  assert.equal(canUndo(action(1, { status: 'committing' }), 0), false);
});

test('a mail notice stays while its undo window is open', () => {
  assert.deepEqual(noticed([action(1)], 4999), [1]);
  assert.deepEqual(ids(confirmingUndoActions([action(1)], 4999)), []);
});

test('after the window an action has no notice and is counted as confirming, a send included', () => {
  const actions = [
    action(1),
    action(2, { status: 'committing' }),
    action(3, { operation: { kind: 'discard_draft', draft_id: 3 } }),
    action(4, { operation: { kind: 'schedule_draft', draft_id: 4, send_at: 9 } }),
    send(5),
    send(6, { status: 'committing' }),
  ];
  assert.deepEqual(noticed(actions, 5000), []);
  assert.deepEqual(ids(confirmingUndoActions(actions, 5000)), [1, 2, 3, 4, 5, 6]);
});

test('a failed action has no notice and is not counted as confirming', () => {
  const failed = action(1, { status: 'failed', error: 'Network unavailable' });
  for (const one of [failed, send(2, { status: 'failed' })]) {
    assert.deepEqual(noticed([one], 0), []);
    assert.deepEqual(ids(confirmingUndoActions([one], 60_000)), []);
  }
});

test('the countdown ticks only while some action still has an open undo window', () => {
  assert.equal(hasOpenUndoWindow([], 0), false);
  assert.equal(hasOpenUndoWindow([action(1)], 4999), true);
  // Window closed: the action is only being confirmed, nothing on screen changes with time.
  assert.equal(hasOpenUndoWindow([action(1)], 5000), false);
  assert.equal(hasOpenUndoWindow([action(1, { status: 'committing' })], 0), false);
  // A failure is visible but static, and a send waiting for delivery is only counted.
  assert.equal(hasOpenUndoWindow([action(1, { status: 'failed' })], 0), false);
  assert.equal(hasOpenUndoWindow([send(1), send(2, { status: 'committing' })], 60_000), false);
  // One open window among closed ones is enough.
  assert.equal(hasOpenUndoWindow([action(1, { status: 'committing' }), action(2)], 4999), true);
});

test('a retrying confirmation gets its own row instead of the generic counter', () => {
  assert.equal(isRetryNotice(retrying(1), 60_000), true);
  assert.deepEqual(noticed([retrying(1)], 60_000), []);
  assert.deepEqual(ids(confirmingUndoActions([retrying(1)], 60_000)), []);
});

test('only a closed window with attempts behind it is a retry row', () => {
  // Inside its window the action is still cancellable, not retrying.
  assert.equal(isRetryNotice(retrying(1), 4999), false);
  // Closed but never attempted: it is being confirmed right now.
  assert.equal(isRetryNotice(action(1), 60_000), false);
  assert.deepEqual(ids(confirmingUndoActions([action(1)], 60_000)), [1]);
  // A retry attempt in flight keeps its row, so the reason stays on screen.
  assert.equal(isRetryNotice(retrying(1, { status: 'committing' }), 60_000), true);
  // A definitive failure keeps the red row: it is not a retry.
  assert.equal(isRetryNotice(retrying(1, { status: 'failed' }), 60_000), false);
  assert.deepEqual(ids(confirmingUndoActions([retrying(1, { status: 'failed' })], 60_000)), []);
});

test('the retry countdown counts the seconds left before the next attempt', () => {
  assert.equal(retrySeconds(retrying(1), 19_999), 1);
  assert.equal(retrySeconds(retrying(1), 15_000), 5);
  assert.equal(retrySeconds(retrying(1), 20_000), 0);
  // The deadline passed: the attempt is due, nothing is left to count.
  assert.equal(retrySeconds(retrying(1), 60_000), 0);
  assert.equal(retrySeconds(action(1), 60_000), null);
  assert.equal(retrySeconds(retrying(1, { retry_at_ms: null }), 60_000), null);
});

test('the tick also runs while a retry row counts down, and stops when it is due', () => {
  assert.equal(hasOpenUndoWindow([retrying(1)], 19_999), true);
  assert.equal(hasOpenUndoWindow([retrying(1)], 20_000), false);
  assert.equal(hasOpenUndoWindow([retrying(1, { retry_at_ms: null })], 19_999), false);
  assert.equal(hasOpenUndoWindow([retrying(1), action(2, { status: 'failed' })], 60_000), false);
  assert.equal(hasOpenUndoWindow([retrying(1), action(2)], 4999), true);
});

test('a send can be given up only once an attempt did not reach the provider', () => {
  // An open window is cancelled with Annulla, and a first attempt is still running.
  assert.equal(isRetryNotice(send(1), 4999), false);
  assert.equal(isRetryNotice(send(1), 60_000), false);
  assert.equal(isRetryNotice(send(1, { attempts: 2, retry_at_ms: 90_000 }), 60_000), true);
});

test('the read mark of an opened message waits for the connection without a notice', () => {
  const operation = { kind: 'mail', email_id: 1, action: 'markAsSeen', value: null };
  const opened = (overrides = {}) => retrying(1, { operation, expires_at_ms: 0, ...overrides });
  for (const quiet of [opened(), opened({ attempts: 0 }), opened({ status: 'committing' })]) {
    assert.deepEqual(noticed([quiet], 60_000), []);
    assert.equal(isRetryNotice(quiet, 60_000), false);
    assert.deepEqual(ids(confirmingUndoActions([quiet], 60_000)), []);
  }
  // «Segna come letto» chosen by the person keeps its undo window and its retry row.
  assert.deepEqual(noticed([retrying(1, { operation })], 4999), [1]);
  assert.equal(isRetryNotice(retrying(1, { operation }), 60_000), true);
});

test('a send waiting for its retry keeps one visible row', () => {
  const queued = send(1, { attempts: 3, retry_at_ms: 90_000, error: 'IMAP connect: os error 10060' });
  assert.equal(isRetryNotice(queued, 60_000), true);
  assert.deepEqual(ids(confirmingUndoActions([queued], 60_000)), []);
});

test('a send that nobody confirmed is told from one that was refused', () => {
  const failed = (error) => send(1, { status: 'failed', error });
  for (const error of [
    'Delivery result is uncertain; do not resend automatically. Gmail did not confirm this message. Qamille looks for it among the sent ones. http status: 503',
    'Delivery result is uncertain; do not resend automatically. response error: incomplete response',
    'Delivery claim expired; verify the provider before sending again',
    'The app closed before this action was confirmed',
  ]) assert.equal(mayHaveLeft(failed(error)), true, error);
  for (const error of [null, 'permanent error (550): 5.1.1 No such user', 'Gmail has not verified this sender address.']) assert.equal(mayHaveLeft(failed(error)), false, error);
  assert.equal(mayHaveLeft(retrying(2, { error: 'Delivery result is uncertain; x' })), false);
});

const kind = (id, name) => action(id, { operation: { kind: 'mail', email_id: id, action: name, value: null } });
const groups = (actions, now = 0) => undoNotices(actions, now).map((notice) => [notice.key, ids(notice.actions)]);

test('messages that had the same action share one notice', () => {
  assert.deepEqual(groups([action(1), action(2), action(3), action(4)]), [['mail:markAsDone', [1, 2, 3, 4]]]);
});

test('one action is a notice of its own, under the key it keeps when others join it', () => {
  assert.deepEqual(groups([action(1)]), [['mail:markAsDone', [1]]]);
  assert.deepEqual(groups([]), []);
});

test('different actions keep separate notices, each where its newest action stands', () => {
  // Done, archived, done again: the notice of the done messages is the newest, so it comes last.
  assert.deepEqual(groups([action(1), kind(2, 'archive'), action(3)]), [
    ['mail:archive', [2]],
    ['mail:markAsDone', [1, 3]],
  ]);
});

test('a send and a discarded draft never join the notice of a mail action', () => {
  const discard = action(9, { operation: { kind: 'discard_draft', draft_id: 9 } });
  assert.deepEqual(groups([action(1), send(2), discard, send(3), action(4)]), [
    ['one:2', [2]],
    ['one:9', [9]],
    ['one:3', [3]],
    ['mail:markAsDone', [1, 4]],
  ]);
});

test('an action whose window closed leaves the notice of the others', () => {
  const early = action(1, { expires_at_ms: 2000 });
  assert.deepEqual(groups([early, action(2)], 1999), [['mail:markAsDone', [1, 2]]]);
  assert.deepEqual(groups([early, action(2)], 2000), [['mail:markAsDone', [2]]]);
});

test('a notice ends with the last of its windows', () => {
  // The time to undo was made shorter between the two actions.
  const [notice] = undoNotices([action(1, { expires_at_ms: 9000 }), action(2)], 0);
  assert.equal(notice.deadline, 9000);
});

test('a closed notice does not come back, and the next action has a new one', () => {
  const [first] = undoNotices([action(1), action(2)], 0);
  const closed = new Map([[first.key, 2]]);
  assert.deepEqual(undoNotices([action(1), action(2)], 0, closed), []);
  const [second] = undoNotices([action(1), action(2), action(3)], 0, closed);
  assert.deepEqual(ids(second.actions), [3]);
  assert.notEqual(second.id, first.id);
  // The name stays while actions join.
  assert.equal(undoNotices([action(3), action(4)], 0, closed)[0].id, second.id);
  // Another kind is not closed with it.
  assert.deepEqual(undoNotices([kind(1, 'archive')], 0, closed).map((notice) => notice.key), ['mail:archive']);
});

/** What one press of Ctrl+Z takes back. `batches` are the ids each command on several messages queued. */
const takenBack = (actions, batches, now = 0) => ids(latestUndo(actions, now, batches));

test('Ctrl+Z takes back every message of the last command', () => {
  assert.deepEqual(takenBack([action(1), action(2), action(3), action(4)], [[2, 3, 4]]), [2, 3, 4]);
  // Two in a row: the second first, and the first is whole for the next press.
  assert.deepEqual(takenBack([action(1), action(2), action(3), action(4)], [[1, 2], [3, 4]]), [3, 4]);
  assert.deepEqual(takenBack([action(1), action(2)], [[1, 2], [3, 4]]), [1, 2]);
});

test('Ctrl+Z takes back separate commands one at a time, although one notice holds them', () => {
  const actions = [action(1), action(2), action(3)];
  assert.deepEqual(groups(actions), [['mail:markAsDone', [1, 2, 3]]]);
  assert.deepEqual(takenBack(actions, []), [3]);
  assert.deepEqual(takenBack(actions, [[1, 2]]), [3]);
  assert.deepEqual(takenBack([...actions, send(4)], [[1, 2, 3]]), [4]);
});

test('Ctrl+Z asks only for the messages that can still be taken back', () => {
  const early = action(1, { expires_at_ms: 2000 });
  assert.deepEqual(takenBack([early, action(2), action(3)], [[1, 2, 3]], 1999), [1, 2, 3]);
  assert.deepEqual(takenBack([early, action(2), action(3)], [[1, 2, 3]], 2000), [2, 3]);
  assert.deepEqual(takenBack([action(1), action(2), action(3, { status: 'committing' })], [[1, 2, 3]]), [1, 2]);
  assert.deepEqual(takenBack([action(1), action(2)], [[1, 2]], 5000), []);
  assert.deepEqual(takenBack([], [[1, 2]]), []);
});
