// The entries of the native menu of the mail rows (src/lib/row-menu.ts, docs/aspetto-nativo.md
// rule 33): what one row offers, what several checked rows offer, what a locked row still offers,
// and that the words are all of one language. Rust only draws the entries; they are decided here.
import assert from 'node:assert/strict';
import test from 'node:test';
import { canArchive, canMakeRule, linkMenuEntries, rowMenuAction, rowMenuEntries, searchMenuEntries, showRowMenu } from '../src/lib/row-menu.ts';

test('an empty or separator-only menu never calls the native window', async () => {
  const at = { x: 8, y: 12 };
  assert.equal(await showRowMenu([], at), null);
  assert.equal(await showRowMenu([{ value: null, label: '', enabled: false, checked: null }], at), null);
});

const italian = (it) => it;
const english = (_it, en) => en;
const row = (overrides = {}) => ({
  id: 1,
  message_ids: [1],
  account_id: 1,
  from_name: 'Maria',
  from_addr: 'maria@example.test',
  subject: 'Budget',
  snippet: '',
  date: 0,
  read: true,
  pinned: false,
  done: false,
  category: 'Personal',
  section: 'New',
  labels: [],
  attachment_count: 0,
  due: null,
  folder: 'Inbox',
  ...overrides,
});
const values = (entries) => entries.map((entry) => entry.value);
const chosen = (entries) => entries.filter((entry) => entry.value !== null);

test('a single row offers reply, triage, read state, pin and inbox', () => {
  const inbox = rowMenuEntries([row()], 'Inbox', false, english);
  assert.deepEqual(values(inbox), [
    'reply', 'reply-all', 'forward', null,
    'archive', 'moveToTrash', 'markAsDone', 'snooze', null,
    'markAsUnseen', null,
    'pin', null,
    'rule', 'original',
  ]);
  assert.deepEqual(chosen(inbox).map((entry) => entry.label), [
    'Reply', 'Reply all', 'Forward',
    'Archive', 'Move to trash', 'Done', 'Snooze until tomorrow',
    'Mark as unread',
    'Pin',
    'Create rule…', 'Show original',
  ]);
  assert.ok(chosen(inbox).every((entry) => entry.enabled), 'nothing is locked');
  for (const separator of inbox.filter((entry) => entry.value === null)) assert.equal(separator.enabled, false);

  // An unread, pinned row out of the Inbox: the other read state, Unpin, and back to the Inbox.
  const archived = rowMenuEntries([row({ read: false, pinned: true, folder: 'Archive' })], 'Archive', false, english);
  assert.deepEqual(values(archived).slice(-8), ['markAsSeen', null, 'unpin', null, 'moveToInbox', null, 'rule', 'original']);
  assert.equal(archived.find((entry) => entry.value === 'moveToInbox').label, 'Move to inbox');
  // A view that is not a folder (Tasks) holds Inbox mail too: nothing to move back.
  assert.ok(!values(rowMenuEntries([row()], 'Tasks', false, english)).includes('moveToInbox'));

  // What each entry does: the same actions as the row and the reader.
  assert.deepEqual(rowMenuAction('archive'), { action: 'archive' });
  assert.deepEqual(rowMenuAction('snooze'), { action: 'snooze', value: 'Tomorrow' });
  assert.deepEqual(rowMenuAction('markAsUnseen'), { action: 'markAsUnseen' });
  assert.equal(rowMenuAction('reply'), null, 'a reply opens the composer, it is not an action');
  assert.equal(rowMenuAction('original'), null, 'the original opens a panel');
  assert.equal(rowMenuAction('rule'), null, 'a rule opens its editor');
  assert.equal(rowMenuAction('nonsense'), null);
});

test('several checked rows offer only group actions', () => {
  const entries = rowMenuEntries([row({ id: 1 }), row({ id: 2, read: false })], 'Inbox', false, english);
  const offered = values(entries);
  for (const single of ['reply', 'reply-all', 'forward', 'rule', 'original']) assert.ok(!offered.includes(single), `${single} is for one message`);
  assert.equal(offered[0], 'archive', 'the menu does not start with a separator');
  // Read and unread rows together: both read states.
  assert.ok(offered.includes('markAsSeen') && offered.includes('markAsUnseen'));
  // Pin until every row is pinned.
  assert.ok(offered.includes('pin') && !offered.includes('unpin'));
  const pinned = values(rowMenuEntries([row({ id: 1, pinned: true }), row({ id: 2, pinned: true })], 'Inbox', false, english));
  assert.ok(pinned.includes('unpin') && !pinned.includes('pin'));
  assert.deepEqual(rowMenuEntries([], 'Inbox', false, english), [], 'no rows, no menu');
});

test('a locked section disables what would change the message', () => {
  const entries = chosen(rowMenuEntries([row({ folder: 'Archive' })], 'Archive', true, english));
  const enabled = entries.filter((entry) => entry.enabled).map((entry) => entry.value);
  assert.deepEqual(enabled, ['reply', 'reply-all', 'forward', 'rule', 'original'], 'answering and reading change nothing in the message');
  assert.ok(entries.some((entry) => entry.value === 'moveToInbox' && !entry.enabled), 'locked entries stay in sight, greyed');
});

test('Archive is off where it would do nothing', () => {
  const archive = (rows, view) => rowMenuEntries(rows, view, false, english).find((entry) => entry.value === 'archive').enabled;
  assert.equal(archive([row({ folder: 'Sent' })], 'Sent'), false);
  assert.equal(archive([row({ folder: 'Archive' })], 'Inbox'), false, 'the folder of the row, not the view');
  assert.equal(archive([row({ folder: undefined })], 'Sent'), false);
  assert.equal(archive([row({ folder: 'Sent' }), row({ id: 2 })], 'Inbox'), true, 'one of the rows can be archived');
  const talk = [row({ folder: 'Sent', message_ids: [1, 2] })];
  assert.equal(archive(talk, 'label:Work'), true, 'the reply on show is not the whole conversation');
  assert.equal(archive(talk, 'Sent'), false);
  assert.ok(canArchive('Inbox') && canArchive('Trash'));
});

test('PU13 a rule starts from one message, received', () => {
  const offers = (folder, view) => values(rowMenuEntries([row({ folder })], view, false, english)).includes('rule');
  assert.ok(offers('Inbox', 'Inbox') && offers('Archive', 'Tasks'));
  assert.ok(!offers('Sent', 'Inbox') && !offers(undefined, 'Sent') && !canMakeRule('Drafts'), 'a sent message proposes the address of the person');
});

test('PU21 a link of a message always offers its original, and its text only when some is selected', () => {
  const values = (selected) => chosen(linkMenuEntries(english, selected)).map((entry) => entry.value);
  assert.deepEqual(values(false), ['open', 'copy', 'open-original', 'copy-original']);
  assert.deepEqual(values(true), ['open', 'copy', 'open-original', 'copy-original', 'copy-text']);
  assert.ok(chosen(linkMenuEntries(english, true)).every((entry) => entry.enabled));
  assert.deepEqual(
    chosen(linkMenuEntries(italian, false)).map((entry) => entry.label),
    ['Apri link', 'Copia link', 'Apri link originale', 'Copia link originale'],
  );
});

test('PU11 a kept search moves only where there is room', () => {
  const enabled = (index, count) => chosen(searchMenuEntries(english, index, count)).filter((entry) => entry.enabled).map((entry) => entry.value);
  assert.deepEqual(enabled(0, 1), ['open', 'edit', 'delete']);
  assert.deepEqual(enabled(0, 3), ['open', 'edit', 'down', 'delete']);
  assert.deepEqual(enabled(1, 3), ['open', 'edit', 'up', 'down', 'delete']);
  assert.deepEqual(enabled(2, 3), ['open', 'edit', 'up', 'delete']);
});

test('labels are Italian or English, never mixed', () => {
  const cases = [
    [[row()], 'Inbox'],
    [[row({ read: false, pinned: true, folder: 'Archive' })], 'Archive'],
    [[row({ id: 1 }), row({ id: 2, read: false })], 'Inbox'],
  ];
  const words = (tr) =>
    cases.flatMap(([rows, view]) => chosen(rowMenuEntries(rows, view, false, tr)).map((entry) => entry.label));
  // Every label goes through the language helper: none is written in one language only.
  const tagged = words((it, en) => `«${it}|${en}»`);
  assert.ok(tagged.every((label) => /^«[^|]+\|[^»]+»$/.test(label)), `a label skips tr(): ${tagged.join(', ')}`);
  const it = new Set(words(italian));
  const en = new Set(words(english));
  assert.deepEqual([...it].filter((label) => en.has(label)), [], 'an Italian label is also an English one');
  assert.ok(it.has('Rispondi a tutti') && it.has('Sposta in Posta in arrivo') && it.has('Segna come letto'));
  assert.ok(en.has('Reply all') && en.has('Move to inbox') && en.has('Mark as read'));
});
