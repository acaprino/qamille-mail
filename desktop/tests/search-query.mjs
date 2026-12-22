// The people of a search (src/lib/search.ts): what the form of the filters reads from a query and writes back into it.
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  filterValues, mailSearchQuery, mailSearchSort, markedParts, removeSearchChip, searchChips,
  withPeople, withSearchDates,
} from '../src/lib/search.ts';

test('words are asked as typed: only quotes make a phrase', () => {
  const phrase = "banca d'italia";
  assert.equal(mailSearchQuery(phrase), phrase);
  assert.equal(mailSearchQuery(`"${phrase}"`), `"${phrase}"`);
  assert.equal(mailSearchQuery(`  from:maria  ${phrase}   has:attachment`), `from:maria ${phrase} has:attachment`);
  assert.equal(mailSearchQuery(`${phrase} (from:a OR from:b)`), `${phrase} (from:a OR from:b)`);
  for (const raw of ['maria', 'a AND b', 'a OR b', 'a -b', '"a b" c', 'subject:"a b" in:inbox', '(a OR b) -c', '"open quote']) {
    assert.equal(mailSearchQuery(raw), raw);
  }
  assert.deepEqual(searchChips(phrase, 'it'), []);
  const query = `${phrase} has:attachment`;
  const chips = searchChips(query, 'it');
  assert.equal(chips.length, 1);
  assert.equal(chips[0].operator, 'has');
  assert.equal(removeSearchChip(query, chips[0].index), phrase);
});

test('a hyphen between spaces is punctuation, one attached to a word excludes it', () => {
  assert.equal(mailSearchQuery('Fattura 12 - Rossi Srl'), 'Fattura 12 Rossi Srl');
  assert.equal(mailSearchQuery('Fattura 12 -- Rossi -'), 'Fattura 12 Rossi');
  assert.equal(mailSearchQuery('"12 - Rossi" -bozza'), '"12 - Rossi" -bozza');
  assert.deepEqual(searchChips('Fattura - Rossi -bozza', 'it').map((chip) => chip.text), ['-bozza']);
});

test('highlight one whole phrase, preserving the original apostrophe and punctuation', () => {
  const hits = (text, term) => markedParts(text, [term]).filter((p) => p.match).map((p) => p.text);
  assert.deepEqual(hits("Re: Banca d’Italia / BANCA D'ITALIA", "banca d'italia"), ['Banca d’Italia', "BANCA D'ITALIA"]);
  assert.deepEqual(hits("Banca d'Italia", 'banca d’Italia'), ["Banca d'Italia"]);
  assert.deepEqual(hits("Banca centrale d'Italia", "banca d'italia"), []);
  assert.deepEqual(hits('A+B (1)', 'a+b (1)'), ['A+B (1)']);
});

test('show newest mail first unless the user chooses relevance or searches around a date', () => {
  assert.equal(mailSearchSort('a b', ''), 'date');
  assert.equal(mailSearchSort('a b', 'relevance'), 'relevance');
  assert.equal(mailSearchSort('around:2026-10-15', ''), 'closest');
  assert.equal(mailSearchSort('around:2026-10-15', 'date'), 'date');
  assert.equal(mailSearchSort('a b', 'closest'), 'date');
});

test('the form reads every person of an operator, its OR group included', () => {
  assert.deepEqual(filterValues('(from:a OR from:"b c") has:attachment', 'from'), ['a', 'b c']);
  assert.deepEqual(filterValues('from:a to:b', 'to'), ['b']);
});

test('people are written as one filter, one OR group, or nothing', () => {
  assert.equal(withPeople('has:attachment', 'from', ['a', ' b ']), 'has:attachment (from:a OR from:b)');
  assert.equal(withPeople('from:a has:attachment', 'from', []), 'has:attachment');
  assert.equal(withPeople('has:attachment', 'from', ['x']), 'has:attachment from:x');
});

test('the OR group the form wrote is replaced, not added to', () => {
  const two = 'has:attachment (from:a OR from:b)';
  assert.equal(withPeople(two, 'from', ['c']), 'has:attachment from:c', 'another person instead of the two');
  assert.equal(withPeople(two, 'from', []), 'has:attachment', 'an emptied field takes the group out');
  assert.equal(withPeople(two, 'from', ['a', 'b', 'c']), 'has:attachment (from:a OR from:b OR from:c)', 'a third person joins the group');
  assert.equal(withPeople('(from:"a b" OR from:c)', 'from', ['d']), 'from:d', 'quoted people are found too');
  assert.equal(withPeople('from:a OR from:b', 'from', ['c']), 'from:c', 'an OR of only these people, typed without parentheses');
});

test('the people of another operator stay where a later change finds them', () => {
  const both = withPeople('subject:x (to:p OR to:q)', 'from', ['a', 'b']);
  assert.equal(both, 'subject:x (to:p OR to:q) (from:a OR from:b)');
  assert.equal(withPeople(both, 'to', ['r']), 'subject:x (from:a OR from:b) to:r');
  assert.equal(withPeople(both, 'from', []), 'subject:x (to:p OR to:q)');
});

test('a query joined by OR with other filters is kept whole', () => {
  assert.equal(withPeople('(from:a OR from:b) OR subject:x', 'from', ['c']), '((from:a OR from:b) OR subject:x) from:c');
});

test('advanced date filters keep typed bounds until cleared or replaced', () => {
  const values = { day: '2026-10-10', end: '2026-10-12', radius: '2' };
  const sender = 'from:maria@example.com';
  for (const bounds of ['after:2026-10-01', 'before:2026-11-01', 'after:2026-10-01 before:2026-11-01']) {
    const query = withPeople(bounds, 'from', ['maria@example.com']);
    const apply = (when) => withSearchDates(query, { ...values, when }, '2026-12-10');
    assert.equal(apply('query'), `${bounds} ${sender}`);
    assert.equal(apply('any'), sender);
    assert.equal(apply('between'), `${sender} between:2026-10-10..2026-10-12`);
  }
});
