import assert from 'node:assert/strict';
import test from 'node:test';
import { calendarFormChanges, calendarTimeChanges, selectedSeries } from '../src/lib/calendar-edit.ts';
import { configureRegional } from '../src/lib/regional.ts';
import { copiedDraft } from '../src/lib/composer.ts';

const form = { title: 'Weekly', start: '2026-04-03T09:00', end: '2026-04-03T10:00', allDay: false, location: '', description: '', attendees: 'one@example.test', recurrence: '', link: '' };
const occurrence = { start: { dateTime: '2026-04-03T09:00:00+02:00', timeZone: 'Europe/Rome' }, end: { dateTime: '2026-04-03T10:00:00+02:00', timeZone: 'Europe/Rome' } };
const master = { start: { dateTime: '2026-03-20T09:00:00+01:00', timeZone: 'Europe/Rome' }, end: { dateTime: '2026-03-20T10:00:00+01:00', timeZone: 'Europe/Rome' } };

test('series writes use the captured revision and block an absent or unrelated master', () => {
  const shown = { id: 'm', revision: 'r1' };
  const newer = { ...shown, revision: 'r2' };
  assert.equal(selectedSeries('series', 'm', shown).revision, 'r1');
  assert.notDeepEqual(selectedSeries('series', 'm', shown), newer);
  assert.equal(selectedSeries('series', 'm', null), undefined);
  assert.equal(selectedSeries('series', 'other', shown), undefined);
  assert.equal(selectedSeries('series', 'm', { ...shown, revision: '' }), undefined);
  assert.equal(selectedSeries('instance', 'm', shown), undefined);
});

test('title-only series edits do not change dates, attendees, recurrence or time zone', () => {
  configureRegional({ time_zone: 'Europe/Rome', locale: 'en-US' });
  const after = { ...form, title: 'Renamed' };
  assert.deepEqual(calendarFormChanges(form, after, false), { title: 'Renamed' });
  assert.deepEqual(calendarTimeChanges(form, after, occurrence, master), {});
});
test('a one-hour series edit keeps master date and civil hour across DST', () => {
  configureRegional({ time_zone: 'Europe/Rome', locale: 'en-US' });
  assert.deepEqual(calendarTimeChanges(form, { ...form, start: '2026-04-03T10:00', end: '2026-04-03T11:00' }, occurrence, master), {
    start: '2026-03-20T09:00:00.000Z', end: '2026-03-20T10:00:00.000Z', all_day: false, time_zone: 'Europe/Rome',
  });
});
test('series edits use the recurrence zone when the app displays another zone', () => {
  configureRegional({ time_zone: 'America/New_York', locale: 'en-US' });
  const before = { ...form, start: '2026-04-03T03:00', end: '2026-04-03T04:00' };
  const result = calendarTimeChanges(before, { ...before, start: '2026-04-03T04:00', end: '2026-04-03T05:00' }, occurrence, master);
  assert.equal(result.start, '2026-03-20T09:00:00.000Z');
  assert.equal(result.time_zone, 'Europe/Rome');
});
test('a pending series edit uses its captured display zone after preferences change', () => {
  configureRegional({ time_zone: 'Asia/Tokyo', locale: 'en-US' });
  const before = { ...form, start: '2026-04-03T03:00', end: '2026-04-03T04:00' };
  const result = calendarTimeChanges(before, { ...before, start: '2026-04-03T04:00', end: '2026-04-03T05:00' }, occurrence, master, 'Europe/Rome', 'America/New_York');
  assert.equal(result.start, '2026-03-20T09:00:00.000Z');
  assert.equal(result.end, '2026-03-20T10:00:00.000Z');
  assert.equal(result.time_zone, 'Europe/Rome');
});
test('all-day series shifts preserve master dates and exclusive ends', () => {
  configureRegional({ time_zone: 'Europe/Rome', locale: 'en-US' });
  const before = { ...form, allDay: true, start: '2026-04-03', end: '2026-04-04' };
  assert.deepEqual(calendarTimeChanges(before, { ...before, start: '2026-04-04', end: '2026-04-05' }, { start: { date: '2026-04-03' }, end: { date: '2026-04-04' } }, { start: { date: '2026-03-20' }, end: { date: '2026-03-21' } }), {
    start: '2026-03-21', end: '2026-03-22', time_zone: 'Europe/Rome', all_day: true,
  });
});
test('all-day conversion retains the series origin instead of the selected occurrence', () => {
  configureRegional({ time_zone: 'Europe/Rome', locale: 'en-US' });
  assert.deepEqual(calendarTimeChanges(form, { ...form, allDay: true, start: '2026-04-03', end: '2026-04-04' }, occurrence, master), {
    start: '2026-03-20', end: '2026-03-21', time_zone: 'Europe/Rome', all_day: true,
  });
});
// The 8 April occurrence of the 09:00 series, moved on its own to 14:00: a series edit starts from its slot (09:00), not
// from where it was moved, so the series takes the times the form shows.
const moved = {
  start: { dateTime: '2026-04-08T14:00:00+02:00', timeZone: 'Europe/Rome' },
  end: { dateTime: '2026-04-08T15:00:00+02:00', timeZone: 'Europe/Rome' },
  originalStartTime: { dateTime: '2026-04-08T09:00:00+02:00', timeZone: 'Europe/Rome' },
};
const movedForm = { ...form, start: '2026-04-08T14:00', end: '2026-04-08T15:00' };
test('a series edit of a moved occurrence sets the series to the times the form shows', () => {
  configureRegional({ time_zone: 'Europe/Rome', locale: 'en-US' });
  assert.deepEqual(calendarTimeChanges(movedForm, { ...movedForm, start: '2026-04-08T15:00', end: '2026-04-08T16:00' }, moved, master), {
    start: '2026-03-20T14:00:00.000Z', end: '2026-03-20T15:00:00.000Z', all_day: false, time_zone: 'Europe/Rome',
  });
});
test('a new end for a moved occurrence sends its start too, as the form shows it', () => {
  configureRegional({ time_zone: 'Europe/Rome', locale: 'en-US' });
  assert.deepEqual(calendarTimeChanges(movedForm, { ...movedForm, end: '2026-04-08T16:00' }, moved, master), {
    start: '2026-03-20T13:00:00.000Z', end: '2026-03-20T15:00:00.000Z', all_day: false, time_zone: 'Europe/Rome',
  });
});
test('a title-only series edit of a moved occurrence changes no time', () => {
  configureRegional({ time_zone: 'Europe/Rome', locale: 'en-US' });
  assert.deepEqual(calendarTimeChanges(movedForm, { ...movedForm, title: 'Renamed' }, moved, master), {});
});
test('an occurrence in its own slot sends only the time that changed', () => {
  configureRegional({ time_zone: 'Europe/Rome', locale: 'en-US' });
  const inPlace = { ...occurrence, originalStartTime: occurrence.start };
  const result = calendarTimeChanges(form, { ...form, end: '2026-04-03T11:00' }, inPlace, master);
  assert.equal(result.start, undefined);
  assert.equal(result.end, '2026-03-20T10:00:00.000Z');
});
// The same occurrence moved to 14:00 of the next day: the form's times go to the series, which stays on its own day
// unless the form's date changes too.
const movedAcross = {
  start: { dateTime: '2026-04-09T14:00:00+02:00', timeZone: 'Europe/Rome' },
  end: { dateTime: '2026-04-09T15:00:00+02:00', timeZone: 'Europe/Rome' },
  originalStartTime: { dateTime: '2026-04-08T09:00:00+02:00', timeZone: 'Europe/Rome' },
};
const acrossForm = { ...form, start: '2026-04-09T14:00', end: '2026-04-09T15:00' };
test('a series edit of an occurrence moved to another day keeps the series on its own day', () => {
  configureRegional({ time_zone: 'Europe/Rome', locale: 'en-US' });
  assert.deepEqual(calendarTimeChanges(acrossForm, { ...acrossForm, start: '2026-04-09T15:00', end: '2026-04-09T16:00' }, movedAcross, master), {
    start: '2026-03-20T14:00:00.000Z', end: '2026-03-20T15:00:00.000Z', all_day: false, time_zone: 'Europe/Rome',
  });
  assert.deepEqual(calendarTimeChanges(acrossForm, { ...acrossForm, start: '2026-04-10T15:00', end: '2026-04-10T16:00' }, movedAcross, master), {
    start: '2026-03-21T14:00:00.000Z', end: '2026-03-21T15:00:00.000Z', all_day: false, time_zone: 'Europe/Rome',
  });
});
test('a moved occurrence whose slot time does not exist on its day is measured from where it is', () => {
  configureRegional({ time_zone: 'Europe/Rome', locale: 'en-US' });
  // A 02:30 series; the 27 March occurrence moved to 10:00 on 29 March, when 02:30 does not exist in Rome.
  const night = { start: { dateTime: '2026-03-20T02:30:00+01:00', timeZone: 'Europe/Rome' }, end: { dateTime: '2026-03-20T03:30:00+01:00', timeZone: 'Europe/Rome' } };
  const movedIntoGap = {
    start: { dateTime: '2026-03-29T10:00:00+02:00', timeZone: 'Europe/Rome' },
    end: { dateTime: '2026-03-29T11:00:00+02:00', timeZone: 'Europe/Rome' },
    originalStartTime: { dateTime: '2026-03-27T02:30:00+01:00', timeZone: 'Europe/Rome' },
  };
  const gapForm = { ...form, start: '2026-03-29T10:00', end: '2026-03-29T11:00' };
  assert.deepEqual(calendarTimeChanges(gapForm, { ...gapForm, start: '2026-03-29T11:00', end: '2026-03-29T12:00' }, movedIntoGap, night), {
    start: '2026-03-20T02:30:00.000Z', end: '2026-03-20T03:30:00.000Z', all_day: false, time_zone: 'Europe/Rome',
  });
});
test('an all-day occurrence moved a day shifts the series by the edit alone', () => {
  configureRegional({ time_zone: 'Europe/Rome', locale: 'en-US' });
  const before = { ...form, allDay: true, start: '2026-04-09', end: '2026-04-10' };
  const movedDay = { start: { date: '2026-04-09' }, end: { date: '2026-04-10' }, originalStartTime: { date: '2026-04-08' } };
  assert.deepEqual(calendarTimeChanges(before, { ...before, start: '2026-04-10', end: '2026-04-11' }, movedDay, { start: { date: '2026-03-20' }, end: { date: '2026-03-21' } }), {
    start: '2026-03-21', end: '2026-03-22', time_zone: 'Europe/Rome', all_day: true,
  });
});
test('a shifted nonexistent master time fails before contacting the provider', () => {
  configureRegional({ time_zone: 'Europe/Rome', locale: 'en-US' });
  const before = { ...form, start: '2026-04-05T01:30' };
  assert.throws(() => calendarTimeChanges(before, { ...before, start: '2026-04-05T02:30' }, { ...occurrence, start: { dateTime: '2026-04-05T01:30:00+02:00' } }, { ...master, start: { dateTime: '2026-03-29T01:30:00+01:00', timeZone: 'Europe/Rome' } }), /does not exist/);
});
test('recovered draft copies preserve message content without cloud identity or schedule', () => {
  const original = { id: 1, account_id: 2, to: 'to@test', cc: 'cc@test', bcc: 'bcc@test', subject: 'Local', body: '<p>Unsaved text</p>', reply_to: 3, send_at: 123, attachments: ['file.txt'], updated: 1, format: 'Html', signature_id: 4, quote: 'Quote', remote_id: 'provider-original', cloud_sync_pending: true };
  const created = { ...original, id: 5, updated: 6, remote_id: null, cloud_sync_pending: false };
  const result = copiedDraft(original, created);
  assert.equal(result.id, 5);
  assert.equal(result.updated, 6);
  assert.equal(result.remote_id, null);
  assert.equal(result.cloud_sync_pending, false);
  assert.equal(result.send_at, null);
  assert.equal(result.body, original.body);
  assert.equal(result.bcc, original.bcc);
  assert.deepEqual(result.attachments, original.attachments);
});
