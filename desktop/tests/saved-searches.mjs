// The searches the person keeps (src/lib/saved-searches.ts, playbook PU10–PU12): what is proposed for the search on screen,
// and what the list is asked for when a kept one is opened, on another day or with other mailboxes.
import assert from 'node:assert/strict';
import test from 'node:test';
import { isOpen, proposal, savedRun, withPeriod } from '../src/lib/saved-searches.ts';

const accounts = [
  { id: 1, name: 'Lavoro', email: 'a@lavoro.example' },
  { id: 2, name: 'Casa', email: 'b@casa.example' },
];
const TODAY = '2026-12-27';
const propose = (query, accountId = null, sort = '') => proposal({ query, accountId, sort }, accounts, TODAY, 'it-IT');
const kept = (changes) => ({ ...propose(''), id: 7, revision: 1, name: 'Vista', ...changes });

test('PU10 a kept search asks the list for the same as the one it was made from', () => {
  for (const [query, accountId, sort] of [
    ['fattura -pagata has:attachment', null, 'relevance'],
    ['is:unread in:inbox', 2, ''],
    ['(from:a@x.example OR from:b@x.example) subject:"preventivo casa"', 1, 'date'],
    ['fattura OR ricevuta', null, ''],
  ]) {
    const search = propose(query, accountId, sort);
    assert.deepEqual({ ...savedRun(search, accounts, TODAY), sort: search.sort }, { query, accountId, sort });
  }
});

test('PU10 the mailboxes named in the text become a choice by number', () => {
  const one = propose('fattura account:b@casa.example');
  assert.deepEqual([one.query, one.accounts], ['fattura', [2]]);
  const both = propose('fattura (account:Lavoro OR account:b@casa.example)');
  assert.deepEqual([both.query, both.accounts], ['fattura', [1, 2]]);
  assert.deepEqual(savedRun(both, accounts, TODAY), {
    query: 'fattura (account:a@lavoro.example OR account:b@casa.example)', accountId: null,
  });
  assert.deepEqual(savedRun({ ...both, query: 'fattura OR ricevuta' }, accounts, TODAY).query,
    '(fattura OR ricevuta) (account:a@lavoro.example OR account:b@casa.example)');
  // The mailbox chosen in the sidebar still narrows the one in the text: never more than what was on screen.
  assert.deepEqual(propose('account:b@casa.example', 1).accounts, []);
  // One the form cannot take out stays in the text, where the backend refuses it and says why.
  for (const query of ['(from:x OR account:b@casa.example)', '-account:b@casa.example']) assert.equal(propose(query).query, query);
});

test('PU11 the dates of a period that moves with the day are proposed as that period', () => {
  for (const [dates, period] of [
    ['on:2026-12-27', 'today'], ['on:2026-12-26', 'yesterday'], ['on:26/12/2026', 'yesterday'],
    ['between:2026-12-21..2026-12-27', 'week'], ['between:2026-11-01..2026-11-30', 'month'],
  ]) {
    const search = propose(`fattura ${dates} is:unread`);
    assert.deepEqual([search.query, search.period], ['fattura is:unread', period], dates);
  }
  for (const fixed of ['on:2026-12-20', 'between:2026-12-20..2026-12-27', 'around:2026-12-27/6d', 'after:2026-12-27', 'on:2026-12-27 before:2026-12-28', 'on:2026-12-27 OR fattura',
    // Beside another date, excluded or in a group, the backend refuses a period.
    '-on:2026-12-25 between:2026-12-21..2026-12-27', 'on:2026-12-27 -before:2026-12-01', '(casa OR after:2026-12-01) on:2026-12-26']) {
    const search = propose(fixed);
    assert.deepEqual([search.query, search.period], [fixed, ''], fixed);
  }
});

test('PU11 a period is computed again for the day it is opened on, fixed dates are not', () => {
  const yesterday = kept({ query: 'fattura', period: 'yesterday' });
  assert.equal(savedRun(yesterday, accounts, TODAY).query, 'fattura on:2026-12-26');
  assert.equal(savedRun(yesterday, accounts, '2027-01-01').query, 'fattura on:2026-12-31');
  const month = kept({ period: 'month' });
  assert.equal(savedRun(month, accounts, '2027-01-01').query, 'between:2026-12-01..2026-12-31');
  assert.equal(savedRun(kept({ query: 'on:2026-12-26' }), accounts, '2027-01-01').query, 'on:2026-12-26');
});

test('PU11 the editor goes from a period to its dates and back', () => {
  const week = propose('fattura between:2026-12-21..2026-12-27');
  const fixed = withPeriod(week, '', TODAY);
  assert.deepEqual([fixed.query, fixed.period], ['fattura between:2026-12-21..2026-12-27', '']);
  assert.deepEqual(withPeriod(fixed, 'week', TODAY), week);
  const today = withPeriod(fixed, 'today', TODAY);
  assert.deepEqual([today.query, today.period], ['fattura', 'today']);
});

test('PU11 the editor leaves a date of the person where it was typed', () => {
  const typed = kept({ query: 'fattura before:2026-12-25' });
  const beside = withPeriod(typed, 'week', TODAY);
  assert.deepEqual(beside, { ...typed, period: 'week' }, 'the backend refuses the two together and says why');
  assert.deepEqual(withPeriod(beside, 'month', TODAY), { ...typed, period: 'month' });
  assert.deepEqual(withPeriod(beside, '', TODAY), typed, 'without a period the date typed is the one that applies');
  for (const query of ['fattura -on:2026-12-25', 'fattura (on:2026-12-25 OR on:2026-12-10)', 'fattura OR on:2026-12-25']) {
    const kind = kept({ query });
    assert.deepEqual(withPeriod(withPeriod(kind, 'week', TODAY), '', TODAY), kind, query);
  }
  // Words in quotes are not a date: a period stands beside them.
  const quoted = kept({ query: '"riunione on: lunedì"', period: 'week' });
  assert.equal(withPeriod(quoted, '', TODAY).query, '"riunione on: lunedì" between:2026-12-21..2026-12-27');
  assert.equal(propose('"riunione on: lunedì" between:2026-12-21..2026-12-27').period, 'week');
});

test('a kept search is the one open while the list asks for the same', () => {
  const search = kept({ query: 'fattura', period: 'yesterday', accounts: [2], sort: 'relevance' });
  const shown = { query: 'fattura on:2026-12-26', accountId: 2, sort: 'relevance' };
  assert.ok(isOpen(search, shown, accounts, TODAY));
  assert.ok(!isOpen(search, { ...shown, accountId: null }, accounts, TODAY));
  assert.ok(!isOpen(search, { ...shown, query: 'fattura' }, accounts, TODAY));
  assert.ok(!isOpen({ ...search, sort: 'date' }, shown, accounts, TODAY), 'saved with another order, it is run again');
  assert.ok(isOpen({ ...search, sort: '' }, { ...shown, sort: 'date' }, accounts, TODAY), 'the automatic order is the newest first');
  assert.ok(!isOpen({ ...search, sort: '' }, shown, accounts, TODAY));
  assert.ok(!isOpen({ ...search, problem: 'A mailbox is gone' }, shown, accounts, TODAY));
  // «Non letti» turned off and on again goes to the end of the text: the same search. Beside an OR the places count.
  const shows = (query, text) => isOpen(kept({ query }), { query: text, accountId: null, sort: '' }, accounts, TODAY);
  assert.ok(shows('is:unread fattura', 'fattura is:unread'));
  assert.ok(!shows('is:unread fattura', 'fattura is:read'));
  assert.ok(!shows('fattura OR casa is:unread', 'casa OR fattura is:unread'));
});
