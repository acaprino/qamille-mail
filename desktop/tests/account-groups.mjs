// The address books under their mailbox, and the name a mailbox has over them.
import assert from 'node:assert/strict';
import test from 'node:test';
import { accountLabel, bookGroups } from '../src/lib/account-groups.ts';

const home = { name: 'Personale', email: 'casa@example.test' };
const work = { name: 'Studio', email: 'studio@example.test' };

test('a mailbox is called by its name, and by its address when the name is missing or shared', () => {
  assert.equal(accountLabel(home, [home, work]), 'Personale');
  assert.equal(accountLabel({ ...home, name: ' ' }, [home, work]), home.email);
  assert.equal(accountLabel(home, [home, { ...work, name: 'personale' }]), home.email);
});

test('the books stand under their mailbox, in the order they come', () => {
  const books = ['Locale', `Google · ${home.email}`, `Google · altri · ${home.email}`, `Posta · ${work.email}`, `Posta · ${home.email}`, 'Google · tolta@example.test']
    .map((label) => ({ label }));
  const { own, groups } = bookGroups(books, [home, work]);
  assert.deepEqual(own.map((book) => book.label), ['Locale']);
  assert.deepEqual(groups.map((group) => [group.heading, group.books.map((one) => one.label)]), [
    ['Personale', ['Google', 'Google · altri', 'Posta']],
    ['Studio', ['Posta']],
    ['tolta@example.test', ['Google']],
  ]);
});
