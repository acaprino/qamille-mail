// Task 2.4 (ADR-0007 v3 decision 7, INV-009): the single activity indicator.
// Unit tests for the pure reducers in src/lib/activity.ts.
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  activityHideDelayMs,
  activityStaleMs,
  activityMinVisibleMs,
  applyActivityEvent,
  displayableActivities,
  isStale,
  primaryActivity,
  withConfirming,
} from '../src/lib/activity.ts';
import { applyEvent, parseAppEvent as parseAppEventForTest } from '../src/lib/events.ts';
import { listedTotal, saidOnce, syncAlert, syncErrors } from '../src/lib/mail-sync.ts';
import { liveLabel } from '../src/lib/activity-log.ts';

test('a reconnect alert names the mailbox and keeps the full diagnosis available on the sync button', () => {
  const accounts = [{ id: 1, kind: 'Gmail', email: 'one@example.invalid' }, { id: 2, kind: 'Gmail', email: 'two@example.invalid' }];
  const refused = 'one@example.invalid: access refused (provider details)';
  const status = { accounts: [
    { account_id: 1, needs_reconnect: true, errors: [refused] },
    { account_id: 2, needs_reconnect: false, errors: ['two@example.invalid: offline'] },
    { account_id: 3, needs_reconnect: true, errors: ['old mailbox'] },
  ] };
  const errors = syncErrors(accounts, status, 'request failed');
  assert.equal(syncAlert(accounts, status, errors, 'Reconnect'), 'one@example.invalid: Reconnect\ntwo@example.invalid: offline\nrequest failed');
  // The hint is already in the language of the interface: only the errors are translated.
  assert.equal(syncAlert(accounts, status, errors, 'Reconnect', (error) => `[${error}]`), 'one@example.invalid: Reconnect\n[two@example.invalid: offline]\n[request failed]');
  assert.deepEqual(errors, [refused, 'two@example.invalid: offline', 'request failed']);
  assert.equal(syncAlert(accounts, status, [], 'Reconnect'), '');
});

test('a trouble of several mailboxes is said once, after their addresses', () => {
  assert.equal(saidOnce('one@example.invalid: no network\ntwo@example.invalid: no network'), 'one@example.invalid, two@example.invalid: no network');
  assert.equal(saidOnce('one@example.invalid: no network\ntwo@example.invalid: sign in\nrequest failed'), 'one@example.invalid: no network\ntwo@example.invalid: sign in\nrequest failed');
});

const deepFreeze = (value) => {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    Object.values(value).forEach(deepFreeze);
  }
  return value;
};
const ids = (list) => list.map((activity) => activity.id);
const syncing = (account_id, added = 0) => ({
  kind: 'sync-progress',
  account_id,
  phase: 'syncing',
  added,
});
const syncDone = (account_id, phase = 'complete') => ({
  kind: 'sync-progress',
  account_id,
  phase,
  added: 0,
});
const indexAt = (account_id, percent) => ({ kind: 'index-progress', account_id, percent });
const model = (percent, done = false) => ({ kind: 'model-progress', percent, done });
const contacts = (running, account_id = null) => ({ kind: 'contacts-sync', account_id, running });
const undoAction = (id, overrides = {}) => ({
  id,
  operation: { kind: 'mail', email_id: id, action: 'markAsDone', value: null },
  subject: `Message ${id}`,
  created_at_ms: 0,
  expires_at_ms: 5000,
  status: 'pending',
  error: null,
  ...overrides,
});
const workspaceOf = (actions = []) => ({ undo_actions: actions, accounts: [], counts: {} });
const emptyPage = () => ({ items: [], total: 0, next_offset: null });
const filter = { folder: 'Inbox', account_id: null, search: '', threads: false };

test('SyncProgress syncing adds the account activity; the closing phase removes it', () => {
  const started = applyActivityEvent(deepFreeze([]), syncing(2), 1000);
  assert.deepEqual(ids(started), ['sync:2']);
  assert.deepEqual(started[0], {
    id: 'sync:2',
    kind: 'sync',
    accountId: 2,
    phase: 'syncing',
    percent: null,
    since: 1000,
    last: 1000,
  });
  // A following event keeps the start and moves the last-seen instant.
  const moved = applyActivityEvent(started, syncing(2, 5), 4000);
  assert.equal(moved[0].since, 1000);
  assert.equal(moved[0].last, 4000);
  assert.deepEqual(ids(applyActivityEvent(moved, syncDone(2), 5000)), []);
  assert.deepEqual(ids(applyActivityEvent(moved, syncDone(2, 'error'), 5000)), []);
  // Another account syncs on its own row.
  const both = applyActivityEvent(moved, syncing(3), 4200);
  assert.deepEqual(ids(both), ['sync:2', 'sync:3']);
  assert.deepEqual(ids(applyActivityEvent(both, syncDone(2), 4300)), ['sync:3']);
});

test('IndexProgress creates and updates the account activity; 100% ends it', () => {
  const first = applyActivityEvent(deepFreeze([]), indexAt(2, 40), 1000);
  assert.deepEqual(first[0], {
    id: 'index:2',
    kind: 'index',
    accountId: 2,
    phase: 'indexing',
    percent: 40,
    since: 1000,
    last: 1000,
  });
  const moved = applyActivityEvent(first, indexAt(2, 55), 2000);
  assert.equal(moved[0].percent, 55);
  assert.equal(moved[0].since, 1000, 'the start does not move');
  assert.equal(moved[0].last, 2000);
  assert.deepEqual(ids(applyActivityEvent(moved, indexAt(2, 100), 3000)), []);
});

test('HistoryProgress keeps one account activity with counts, no percent; complete ends it', () => {
  const event = (fetched, complete = false) => ({ kind: 'history-progress', account_id: 3, fetched, total: 48300, complete });
  const first = applyActivityEvent([], event(500), 1000);
  assert.deepEqual(ids(first), ['history:3']);
  assert.equal(first[0].percent, null);
  assert.equal(first[0].phase, '500/48300');
  const second = applyActivityEvent(first, event(1000), 2000);
  assert.equal(second[0].since, 1000, 'the start never moves');
  assert.equal(second[0].phase, '1000/48300');
  assert.deepEqual(applyActivityEvent(second, event(48300, true), 3000), []);
});

test('ModelProgress adds the single model activity; done removes it', () => {
  const started = applyActivityEvent(deepFreeze([]), model(null), 1000);
  assert.deepEqual(ids(started), ['model']);
  assert.equal(started[0].percent, null);
  const moved = applyActivityEvent(started, model(42), 2000);
  assert.equal(moved[0].percent, 42);
  assert.equal(moved[0].since, 1000);
  assert.deepEqual(ids(applyActivityEvent(moved, model(100, true), 3000)), []);
  // A failed install also ends the activity: errors surface elsewhere, never here.
  assert.deepEqual(ids(applyActivityEvent(moved, model(null, true), 3000)), []);
});

test('ContactsSync running adds the single contacts activity; the end removes it', () => {
  const started = applyActivityEvent(deepFreeze([]), contacts(true), 1000);
  assert.deepEqual(ids(started), ['contacts']);
  assert.equal(started[0].accountId, null);
  // Per-book announcements move the same activity to the account being read.
  const moved = applyActivityEvent(started, contacts(true, 2), 2000);
  assert.deepEqual(ids(moved), ['contacts']);
  assert.equal(moved[0].accountId, 2);
  assert.equal(moved[0].since, 1000, 'a per-book event is not a restart');
  assert.deepEqual(ids(applyActivityEvent(moved, contacts(false), 3000)), []);
});

test('events of other kinds leave the registry untouched (same object)', () => {
  const list = deepFreeze(applyActivityEvent([], syncing(2), 1000));
  for (const event of [
    { kind: 'email-changed', account_id: 2, ids: [1] },
    { kind: 'counts-changed', account_id: 2 },
    { kind: 'notice', text: 'hello' },
    { kind: 'drafts-changed', ids: [] },
    { kind: 'undo-removed', id: 1 },
  ])
    assert.equal(applyActivityEvent(list, event, 2000), list, `${event.kind} changes nothing`);
});

test('an undo action past its window is counted as confirming, with a stable start', () => {
  // Inside the window the action is UndoStack's: the indicator does not count it.
  assert.deepEqual(withConfirming([], [undoAction(1)], 4999), []);
  // The window closes (or the event says `committing`): the count appears.
  const committing = undoAction(1, { status: 'committing' });
  const counted = withConfirming([], [committing], 6000);
  assert.deepEqual(ids(counted), ['confirming']);
  assert.deepEqual(counted[0], {
    id: 'confirming',
    kind: 'confirming',
    accountId: null,
    phase: '1',
    percent: null,
    since: 6000,
    last: 6000,
  });
  // A second action joins: the count moves, the start does not.
  const two = withConfirming(counted, [committing, undoAction(2)], 7000);
  assert.equal(two[0].phase, '2');
  assert.equal(two[0].since, 6000);
  // Confirmed: the count leaves.
  assert.deepEqual(withConfirming(two, [], 8000), []);
  // A failed action is a notice of its own, never a confirmation in progress.
  assert.deepEqual(withConfirming([], [undoAction(1, { status: 'failed', error: 'x' })], 6000), []);
  // A retrying confirmation keeps its own row in the stack: not counted here.
  assert.deepEqual(
    withConfirming([], [undoAction(1, { attempts: 1, retry_at_ms: 20_000 })], 6000),
    [],
  );
});

test('withConfirming is stable: an unchanged count returns the very same list (safe on every tick)', () => {
  const committing = undoAction(1, { status: 'committing' });
  const counted = withConfirming([], [committing], 6000);
  const again = withConfirming(counted, [committing], 60_000);
  assert.equal(again, counted, 'the entry is not rebuilt while the count stands');
  assert.equal(again[0].since, 6000);
  assert.equal(again[0].last, 6000, 'the stale wait runs from the last real change');
  const empty = deepFreeze([]);
  assert.equal(withConfirming(empty, [], 6000), empty, 'no actions, no rebuild');
});

test('the confirming count follows the workspace the undo events build', () => {
  // The event path of Task 2.2/2.3: undo-changed updates workspace.undo_actions,
  // and the indicator derives its confirming count from that list.
  let workspace = deepFreeze(workspaceOf());
  const committing = undoAction(9, { status: 'committing', expires_at_ms: 1000 });
  workspace = applyEvent(emptyPage(), workspace, { kind: 'undo-changed', action: committing }, filter)
    .workspace;
  const counted = withConfirming([], workspace.undo_actions, 5000);
  assert.deepEqual(ids(counted), ['confirming'], 'UndoChanged with committing creates the count');
  assert.equal(counted[0].phase, '1');
  const removed = applyEvent(emptyPage(), workspace, { kind: 'undo-removed', id: 9 }, filter);
  assert.deepEqual(withConfirming(counted, removed.workspace.undo_actions, 6000), []);
});

test('primaryActivity follows confirming > sync > model > index > contacts', () => {
  const at = (kind, id, since = 0) => ({
    id,
    kind,
    accountId: null,
    phase: kind,
    percent: null,
    since,
    last: since,
  });
  assert.equal(primaryActivity([]), null);
  const at5 = [
    at('contacts', 'contacts'),
    at('index', 'index:1'),
    at('model', 'model'),
    at('sync', 'sync:2'),
    at('confirming', 'confirming'),
  ];
  assert.equal(primaryActivity(at5).kind, 'confirming');
  assert.equal(
    primaryActivity(at5.filter((activity) => activity.kind !== 'confirming')).kind,
    'sync',
  );
  assert.equal(primaryActivity(at5.slice(0, 3)).kind, 'model');
  assert.equal(primaryActivity(at5.slice(0, 2)).kind, 'index');
  assert.equal(primaryActivity(at5.slice(0, 1)).kind, 'contacts');
  // One kind, several accounts: the one that started first leads.
  assert.equal(primaryActivity([at('sync', 'sync:2', 500), at('sync', 'sync:1', 100)]).id, 'sync:1');
});

test('an activity is displayable only after 400 ms (a 200 ms one never shows)', () => {
  const list = applyActivityEvent([], syncing(2), 1000);
  assert.deepEqual(displayableActivities(list, 1000 + activityMinVisibleMs - 1), []);
  assert.deepEqual(ids(displayableActivities(list, 1000 + activityMinVisibleMs)), ['sync:2']);
  // The brief's boundary: an activity that lives 200 ms is never displayable.
  const gone = applyActivityEvent(list, syncDone(2), 1200);
  for (const now of [1000, 1100, 1200, 1300, 2000])
    assert.deepEqual(displayableActivities(now < 1200 ? list : gone, now), []);
  assert.equal(activityMinVisibleMs, 400);
  assert.equal(activityHideDelayMs, 1000);
});

test('an activity without events for 5 min is stale, and a new event clears it', () => {
  const list = applyActivityEvent([], syncing(2), 1000);
  assert.equal(isStale(list[0], 1000 + activityStaleMs), false, 'exactly the threshold is not stale yet');
  assert.equal(isStale(list[0], 1000 + activityStaleMs + 1), true);
  const moved = applyActivityEvent(list, syncing(2), 1000 + activityStaleMs + 1);
  assert.equal(isStale(moved[0], 1000 + activityStaleMs + 1), false, 'an event resets the wait');
  assert.equal(activityStaleMs, 300_000);
});

test('an index-progress at the same percent is a heartbeat: it moves "last", never "since"', () => {
  // The backend repeats an unchanged percent after 30 s of work (INDEX_HEARTBEAT_SECS, indexing.rs).
  const heartbeatMs = 30_000;
  const started = applyActivityEvent([], indexAt(2, 0), 1000);
  const beat = applyActivityEvent(started, indexAt(2, 0), 1000 + heartbeatMs);
  assert.equal(beat[0].since, 1000, 'the start never moves');
  assert.equal(beat[0].last, 1000 + heartbeatMs, 'the heartbeat resets the stale wait');
  assert.equal(isStale(beat[0], 1000 + activityStaleMs + 1), false, 'kept alive by the heartbeat');
  assert.equal(isStale(beat[0], 1000 + heartbeatMs + activityStaleMs + 1), true, 'without the next one it goes stale');
});

test('a pause is the state of the indexing activity, and says for whom it waits (INV-6)', () => {
  let list = applyActivityEvent([], indexAt(1, 40), 0);
  list = applyActivityEvent(list, { kind: 'index-waiting', account_id: 1, waiting: true, provider: false }, 10);
  assert.deepEqual(ids(list), ['index:1']);
  assert.equal(list[0].phase, 'waiting');
  assert.equal(list[0].percent, 40, 'the percent stays');
  const mail = applyActivityEvent(list, { kind: 'index-waiting', account_id: 1, waiting: true, provider: true }, 15);
  assert.equal(mail[0].phase, 'waiting-provider');
  const words = { tr: (it) => it };
  assert.notEqual(liveLabel(mail[0], words), liveLabel(list[0], words));
  list = applyActivityEvent(list, indexAt(1, 45), 20);
  assert.equal(list[0].phase, 'indexing', 'a moving percent ends the pause');
  // Nothing more to do below 100% (no server, contents set aside, a failure): the activity leaves.
  assert.deepEqual(ids(applyActivityEvent(list, { kind: 'index-idle', account_id: 1 }, 30)), []);
  assert.deepEqual(parseAppEventForTest({ kind: 'index-idle', account_id: 1 }), { kind: 'index-idle', account_id: 1 });
  const none = [];
  assert.equal(applyActivityEvent(none, { kind: 'index-waiting', account_id: 2, waiting: false, provider: false }, 0), none, 'nothing to end');
  assert.deepEqual(parseAppEventForTest({ kind: 'index-waiting', account_id: 1, waiting: true, provider: false }), { kind: 'index-waiting', account_id: 1, waiting: true, provider: false });
  assert.equal(parseAppEventForTest({ kind: 'index-waiting', account_id: 1, waiting: 'yes', provider: false }), null);
});

test('«In elenco» never counts more messages than its total', () => {
  // The list also holds Spam, Trash and the mail that arrived after the walk of All Mail.
  assert.equal(listedTotal(107, { total: 105, complete: true }), 107);
  assert.equal(listedTotal(107, { total: 105, complete: false }), 107);
  assert.equal(listedTotal(60, { total: 105, complete: false }), 105);
  // Messages deleted since then are not missing: all the mail there is, is listed.
  assert.equal(listedTotal(100, { total: 105, complete: true }), 100);
});
