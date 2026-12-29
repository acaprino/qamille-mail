// The calendar's events in the shape Sigrid's Schedule reads (src/lib/calendar-schedule.ts): all-day ends included, timed
// events as wall times, the edges Schedule itself resolves (an end at midnight, one past it, one equal to the start)
// passed through as written.
//   node tests/calendar-schedule.mjs        (from desktop/)
import assert from 'node:assert/strict';
import { scheduleItem } from '../src/lib/calendar-schedule.ts';

// Wall time in UTC: the tests write their moments in UTC and read them back the same way.
const wall = (seconds) => new Date(seconds * 1000).toISOString().slice(0, 16);
const at = (text) => Date.parse(`${text}:00Z`) / 1000;
const item = (event) => scheduleItem(event, 'k', '#297abc', '(No title)', wall);

// One all-day day: stored with the next day as its end, shown on that one day.
let out = item({ title: 'Offsite', start: at('2026-12-07T00:00'), end: at('2026-12-08T00:00'), raw: { start: { date: '2026-12-07' }, end: { date: '2026-12-08' } } });
assert.deepEqual([out.start, out.end, out.allDay], ['2026-12-07', '2026-12-07', true]);

// Three days, across a month's end.
out = item({ title: 'Trip', start: 0, end: 0, raw: { start: { date: '2026-11-30' }, end: { date: '2026-12-03' } } });
assert.deepEqual([out.start, out.end], ['2026-11-30', '2026-12-02']);

// An all-day end that is not after the start stays on the start day.
out = item({ title: 'Odd', start: 0, end: 0, raw: { start: { date: '2026-12-07' }, end: { date: '2026-12-07' } } });
assert.deepEqual([out.start, out.end], ['2026-12-07', '2026-12-07']);

// Timed: wall times, with the location as its detail and the event handed back.
const standup = { title: 'Standup', start: at('2026-12-07T09:30'), end: at('2026-12-07T10:00'), location: 'Room 2' };
out = item(standup);
assert.deepEqual([out.start, out.end, out.allDay, out.meta, out.source], ['2026-12-07T09:30', '2026-12-07T10:00', false, 'Room 2', standup]);

// Ending at midnight, past midnight, and at its own start: written as they are (Schedule draws them to 24:00, as a span,
// and an hour long).
assert.equal(item({ title: 'Late', start: at('2026-12-07T22:00'), end: at('2026-12-08T00:00') }).end, '2026-12-08T00:00');
assert.equal(item({ title: 'Night', start: at('2026-12-07T23:00'), end: at('2026-12-08T01:00') }).end, '2026-12-08T01:00');
assert.equal(item({ title: 'Zero', start: at('2026-12-07T09:00'), end: at('2026-12-07T09:00') }).end, '2026-12-07T09:00');

// A missing title is said, and an empty location is no detail.
out = item({ title: '', start: at('2026-12-07T09:00'), end: at('2026-12-07T10:00'), location: '' });
assert.deepEqual([out.title, out.meta], ['(No title)', undefined]);

// The answer to an invitation has a field of its own, which Schedule says in words: the place stays alone in `meta`.
const invited = (answer, rsvp) => scheduleItem({ ...standup, rsvp }, 'k', '#297abc', '(No title)', wall, answer);
assert.deepEqual(['needsAction', 'tentative', 'declined', 'accepted', undefined].map((answer) => invited(answer).response), ['pending', 'tentative', 'declined', undefined, undefined]);
// A declined one is struck through.
out = invited('declined', 'Declined');
assert.deepEqual([out.meta, out.done], ['Room 2', true]);
assert.equal(item(standup).done, false);

console.log('PASS calendar events in the shape of Sigrid’s Schedule');
