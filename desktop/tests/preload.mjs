// Which rows are prepared beside the open one (docs/specs/2026-12-27-posta-uso-quotidiano-design.md, section 1).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { neighbours, nextGeneration, PRELOAD_WAIT } from '../src/lib/preload.ts';

const row = (id, extra = {}) => ({ id, account_id: 1, message_ids: [id], revision: `r${id}`, ...extra });
const ids = (rows) => rows.map((entry) => entry.id);
const items = [row(1), row(2), row(3), row(4)];

test('PU01: the rows just after and just before the open one, in the order on screen', () => {
  assert.deepEqual(ids(neighbours([1, 2, 3, 4], items, 2)), [3, 1]);
  assert.deepEqual(ids(neighbours([1, 2, 3, 4], items, 3)), [4, 2]);
  // Sorted the other way, and with a filter or a closed group that hides 3.
  assert.deepEqual(ids(neighbours([4, 3, 2, 1], items, 3)), [2, 4]);
  assert.deepEqual(ids(neighbours([1, 2, 4], items, 2)), [4, 1]);
});

test('one neighbour at an edge, none without an open message or with one the list does not show', () => {
  assert.deepEqual(ids(neighbours([1, 2, 3, 4], items, 1)), [2]);
  assert.deepEqual(ids(neighbours([1, 2, 3, 4], items, 4)), [3]);
  assert.deepEqual(neighbours([1], items, 1), []);
  assert.deepEqual(neighbours([1, 2, 3, 4], items, null), []);
  assert.deepEqual(neighbours([1, 2, 3, 4], items, 99), []);
  assert.deepEqual(neighbours([], [], 1), []);
});

test('with a conversation open the neighbours are the other conversations, never its own replies', () => {
  const talks = [row(1, { members_revision: 'm1' }), row(2, { members_revision: 'm2' }), row(3, { members_revision: 'm3' })];
  // 21 and 22 hang under 2, 11 under 1.
  const order = [1, 11, 2, 21, 22, 3];
  for (const open of [2, 21, 22]) assert.deepEqual(ids(neighbours(order, talks, open)), [3, 1], `open ${open}`);
  assert.deepEqual(ids(neighbours(order, talks, 11)), [2]);
  assert.deepEqual(neighbours(order, talks, 3), [{ account_id: 1, id: 2, revision: 'r2', members_revision: 'm2' }]);
});

test('a row without its revision cannot be named, so it is left alone', () => {
  assert.deepEqual(ids(neighbours([1, 2, 3], [row(1), row(2), row(3, { revision: undefined })], 2)), [1]);
});

test('each request replaces the one before', () => {
  const asked = Array.from({ length: 5 }, nextGeneration);
  assert.ok(asked.every((value, index) => !index || value > asked[index - 1]));
  assert.equal(PRELOAD_WAIT, 120);
});

test('the list asks for nothing when the pointer or the focus moves over it', () => {
  const list = fs.readFileSync(new URL('../src/components/MailList.tsx', import.meta.url), 'utf8');
  assert.doesNotMatch(list, /prefetch|preload|onPointerOver/);
});
