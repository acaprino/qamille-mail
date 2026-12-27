import assert from 'node:assert/strict';
import test from 'node:test';
import {
  configureRegional,
  configureRegionalWording,
  dateInput,
  dateKey,
  firstWeekday,
  fullDate,
  messageDate,
  parseLocalDateTime,
  regionalLocale,
  regionalTimeZone,
  regionalWarning,
  shortDate,
  timeZoneChoices,
} from '../src/lib/regional.ts';

test('configured time zone controls displayed calendar date and input value', () => {
  configureRegional({ time_zone: 'Europe/Rome', locale: 'it-IT' });
  const timestamp = Date.parse('2026-10-15T22:30:00Z') / 1000;
  assert.equal(dateKey(timestamp), '2026-10-16');
  assert.equal(dateInput(timestamp), '2026-10-16T00:30');
  assert.equal(parseLocalDateTime('2026-10-16T00:30'), timestamp);
  configureRegional({ time_zone: 'UTC', locale: 'en-US' });
  assert.equal(dateKey(timestamp), '2026-10-15');
});

test('the reader keeps the local time and adds the year only for older or future years', () => {
  configureRegional({ time_zone: 'Europe/Rome', locale: 'it-IT' });
  const timestamp = Date.parse('2001-01-01T23:30:00Z') / 1000;
  assert.match(messageDate(timestamp), /2 gen.*2001.*00:30/);
  const now = Date.now() / 1000;
  assert.ok(!messageDate(now).includes(dateKey(now).slice(0, 4)));
  assert.equal(messageDate(0, true), fullDate(0, true));
});

test('repeated local time chooses first instant, nonexistent local time is rejected', () => {
  configureRegional({ time_zone: 'Europe/Rome', locale: 'it-IT' });
  assert.equal(parseLocalDateTime('2026-10-25T02:30'), Date.parse('2026-10-25T00:30:00Z') / 1000);
  configureRegional({ time_zone: 'America/Havana', locale: 'en-US' });
  assert.throws(() => parseLocalDateTime('2026-03-08T00:30'), /does not exist/);
  assert.equal(parseLocalDateTime('2026-03-08T01:00'), Date.parse('2026-03-08T05:00:00Z') / 1000);
});

test('an hour that does not exist is said in the language of the interface, not of the regional format', (t) => {
  t.after(() => configureRegionalWording((it, en) => (regionalLocale().startsWith('it') ? it : en)));
  for (const [locale, words, said] of [
    ['en-GB', (it) => it, /non esiste/],
    ['it-IT', (it, en) => en, /does not exist/],
  ]) {
    configureRegional({ time_zone: 'Europe/Rome', locale });
    configureRegionalWording(words);
    assert.throws(() => parseLocalDateTime('2027-03-28T02:30'), said);
  }
});

test('unknown zone is declared rather than using an unrelated system zone', () => {
  configureRegional({ time_zone: 'Invalid/Zone', locale: 'it-IT' });
  assert.equal(regionalTimeZone(), 'UTC');
  assert.match(regionalWarning(), /UTC/);
});

test('a renamed city is found by its name of today and by the old one', () => {
  const found = (text) => timeZoneChoices().filter((zone) => zone.label.toLowerCase().includes(text.toLowerCase())).map((zone) => zone.value);
  for (const [zone, today, before] of [
    ['Asia/Calcutta', 'Kolkata', 'Calcutta'], ['Europe/Kiev', 'Kyiv', 'Kiev'], ['Asia/Saigon', 'Ho Chi Minh', 'Saigon'],
    ['Asia/Katmandu', 'Kathmandu', 'Katmandu'], ['Asia/Rangoon', 'Yangon', 'Rangoon'], ['America/Godthab', 'Nuuk', 'Godthab'],
    ['America/Coral_Harbour', 'Atikokan', 'Coral Harbour'], ['Africa/Asmera', 'Asmara', 'Asmera'], ['Atlantic/Faeroe', 'Faroe', 'Faeroe'],
    ['Pacific/Enderbury', 'Kanton', 'Enderbury'], ['Pacific/Ponape', 'Pohnpei', 'Ponape'], ['Pacific/Truk', 'Chuuk', 'Truk'],
  ]) {
    assert.ok(found(today).includes(zone), today);
    assert.ok(found(before).includes(zone), before);
  }
});

test('regional calendar week starts follow locale', () => {
  configureRegional({ time_zone: 'UTC', locale: 'it-IT' });
  assert.equal(firstWeekday(), 1);
  configureRegional({ time_zone: 'UTC', locale: 'en-US' });
  assert.equal(firstWeekday(), 0);
});

test('a refresh does not rebuild the Intl formatters (ADR-0007)', () => {
  configureRegional({ time_zone: 'Europe/Rome', locale: 'it-IT' });
  const timestamp = Date.parse('2026-10-15T22:30:00Z') / 1000;
  const recent = Date.now() / 1000 - 3600;
  const first = [shortDate(timestamp), shortDate(recent)];
  const Real = Intl.DateTimeFormat;
  let built = 0;
  Intl.DateTimeFormat = new Proxy(Real, {
    construct(target, args) {
      built += 1;
      return new target(...args);
    },
  });
  try {
    const again = [shortDate(timestamp), shortDate(recent)];
    for (let i = 0; i < 50; i++) shortDate(timestamp);
    assert.deepEqual(again, first, 'the text does not change');
    assert.equal(built, 0, 'repeated shortDate calls build no new formatter');
    configureRegional({ time_zone: 'UTC', locale: 'en-US' });
    assert.notEqual(shortDate(timestamp), first[0], 'a changed locale or zone still formats differently');
  } finally {
    Intl.DateTimeFormat = Real;
  }
});

