// Google Calendar's API v3, as much of it as Qamille uses, with the rules that a mock forgets: a PATCH
// merges, a time cannot carry both a date and a dateTime, a stale etag is refused (412), a sync token
// tells only what changed and can expire (410), a series is expanded in its own time zone, a guest's
// invitation is sent only when `sendUpdates` says so.
import crypto from 'node:crypto';

const DAYS = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
const fail = (status, reason, message) => { throw Object.assign(new Error(message), { status, body: { error: { code: status, message, errors: [{ domain: 'global', reason, message }] } } }); };
/** The refusals a test can ask for, by name (`Calendars.fail`), as https://developers.google.com/workspace/calendar/api/guides/errors words them. */
export const REFUSALS = {
  access: [403, 'requiredAccessLevel', 'You need to have writer access to this calendar.'],
  quota: [403, 'rateLimitExceeded', 'Rate Limit Exceeded'],
  tooMany: [429, 'rateLimitExceeded', 'Too Many Requests'],
  unavailable: [503, 'backendError', 'Backend Error'],
};

/** Minutes `zone` is ahead of UTC at `ms`. */
export function offset(zone, ms) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' })
    .formatToParts(ms).map((p) => [p.type, Number(p.value)]));
  return Math.round((Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second) - Math.floor(ms / 1000) * 1000) / 60000);
}
/** The instant of a wall-clock time (given as if it were UTC) in `zone`. */
function instant(wall, zone) {
  const guess = wall - offset(zone, wall) * 60000;
  return wall - offset(zone, guess) * 60000;
}
export function zoned(ms, zone) {
  const minutes = offset(zone, ms);
  const sign = minutes < 0 ? '-' : '+';
  const abs = Math.abs(minutes);
  return `${new Date(ms + minutes * 60000).toISOString().slice(0, 19)}${sign}${String(Math.floor(abs / 60)).padStart(2, '0')}:${String(abs % 60).padStart(2, '0')}`;
}
const stamp = (ms) => new Date(ms).toISOString().replace(/[-:]|\.\d{3}/g, '');

export class Calendars {
  constructor(google) {
    this.google = google;
    this.lists = new Map(); // email -> [{ id, summary, accessRole, … }]
    this.events = new Map(); // calendar id -> Map(id, event)
    this.version = 1;
    this.expiredTokens = false;
    this.failures = [];
    this.notified = []; // what Google mailed to the guests: { event, sendUpdates, method, to }
    this.pageSize = 250; // the largest page the fake answers with, to exercise pagination
  }
  /** The next `times` requests with this method are refused with `error`, a name of REFUSALS. */
  fail({ method, times = 1, error }) { this.failures.push({ method, times, refusal: REFUSALS[error] }); }
  addCalendar(email, { id = email, summary = email, accessRole = 'owner', timeZone = 'Europe/Rome', ...rest } = {}) {
    if (!this.lists.has(email)) this.lists.set(email, []);
    this.lists.get(email).push({ kind: 'calendar#calendarListEntry', id, summary, accessRole, timeZone, selected: true, ...(id === email ? { primary: true } : {}), ...rest });
    if (!this.events.has(id)) this.events.set(id, new Map());
  }
  /** Writes an event as if someone had done it on the web. */
  put(calendar, event, by = calendar) {
    const { zone } = this.entry(calendar);
    this.check(event, zone);
    const id = event.id ?? crypto.randomBytes(13).toString('hex');
    return this.save(calendar, {
      kind: 'calendar#event', status: 'confirmed', created: new Date().toISOString(), iCalUID: `${id}@google.com`, htmlLink: `https://www.google.com/calendar/event?eid=${id}`,
      creator: { email: by }, organizer: { email: by, ...(by === calendar ? { self: true } : {}) }, sequence: 0, reminders: { useDefault: true }, eventType: 'default', ...event, id,
    });
  }
  entry(calendar) {
    for (const list of this.lists.values()) {
      const found = list.find((c) => c.id === calendar);
      if (found) return { ...found, zone: found.timeZone };
    }
    return fail(404, 'notFound', 'Not Found');
  }
  save(calendar, event) {
    this.version++;
    const zone = this.entry(calendar).timeZone;
    for (const side of ['start', 'end', 'originalStartTime']) {
      if (event[side]?.dateTime) event[side] = { ...event[side], dateTime: zoned(Date.parse(event[side].dateTime), event[side].timeZone ?? zone), timeZone: event[side].timeZone ?? zone };
    }
    const saved = { ...event, etag: `"${this.version}"`, updated: new Date().toISOString(), version: this.version };
    this.events.get(calendar).set(saved.id, saved);
    return saved;
  }
  /** The events with this title that are still there, as Google holds them. */
  named(calendar, title) {
    return [...this.events.get(calendar).values()].filter((e) => e.summary === title && e.status !== 'cancelled');
  }

  time(side, zone) {
    if (side?.date) return instant(Date.parse(`${side.date}T00:00:00Z`), zone);
    return Date.parse(side?.dateTime);
  }
  check(event, zone) {
    for (const side of ['start', 'end']) {
      const time = event[side];
      if (!time) fail(400, 'required', `Missing ${side} time.`);
      if (time.date && time.dateTime) fail(400, 'invalid', 'Invalid start or end: only one of date and dateTime may be set.');
      if (!time.date && !time.dateTime) fail(400, 'required', `Missing ${side} time.`);
      if (time.date && !/^\d{4}-\d\d-\d\d$/.test(time.date)) fail(400, 'invalid', 'Invalid value for date');
      if (time.dateTime && !/T.*(Z|[+-]\d\d:\d\d)$/.test(time.dateTime) && !time.timeZone) fail(400, 'required', 'Missing time zone definition.');
    }
    if (Boolean(event.start.date) !== Boolean(event.end.date)) fail(400, 'invalid', 'The start and end times must either both be date or both be dateTime.');
    if (this.time(event.end, zone) <= this.time(event.start, zone)) fail(400, 'timeRangeEmpty', 'The specified time range is empty.');
    if (event.recurrence?.length) {
      if (event.start.dateTime && !event.start.timeZone) fail(400, 'required', 'Missing time zone definition for start time.');
      for (const line of event.recurrence) {
        if (!/^(RRULE|EXRULE|RDATE|EXDATE)[:;]/.test(line)) fail(400, 'invalid', 'Invalid recurrence rule.');
        const until = line.match(/UNTIL=([^;]+)/)?.[1];
        if (until && /^\d{8}$/.test(until) !== Boolean(event.start.date)) fail(400, 'invalid', 'Invalid recurrence rule: UNTIL does not have the type of the start.');
      }
    }
  }

  /** The occurrences of `master` that start before `limit`, exceptions and cancellations applied. */
  occurrences(calendar, master, limit) {
    const { zone: calendarZone } = this.entry(calendar);
    const allDay = Boolean(master.start.date);
    const zone = allDay ? 'UTC' : master.start.timeZone ?? calendarZone;
    const rule = Object.fromEntries((master.recurrence.find((l) => l.startsWith('RRULE:')) ?? 'RRULE:').slice(6).split(';').filter(Boolean).map((p) => p.split('=')));
    const excluded = new Set(master.recurrence.filter((l) => l.startsWith('EXDATE')).flatMap((l) => l.split(':')[1].split(',')));
    const first = allDay ? Date.parse(`${master.start.date}T00:00:00Z`) : Date.parse(master.start.dateTime) + offset(zone, Date.parse(master.start.dateTime)) * 60000;
    const length = allDay ? Date.parse(`${master.end.date}T00:00:00Z`) - first : Date.parse(master.end.dateTime) - Date.parse(master.start.dateTime);
    const until = rule.UNTIL && (rule.UNTIL.length === 8 ? Date.parse(`${rule.UNTIL.replace(/(....)(..)(..)/, '$1-$2-$3')}T23:59:59Z`) : Date.parse(rule.UNTIL.replace(/(....)(..)(..)T(..)(..)(..)Z?/, '$1-$2-$3T$4:$5:$6Z')));
    const interval = Number(rule.INTERVAL ?? 1);
    const start = new Date(first);
    const byDay = (rule.BYDAY ?? '').split(',').filter(Boolean);
    const known = new Set(['FREQ', 'INTERVAL', 'COUNT', 'UNTIL', 'BYDAY', 'BYMONTHDAY', 'BYMONTH', 'WKST']);
    for (const part of Object.keys(rule)) if (!known.has(part)) throw new Error(`the fake calendar does not know ${part}`);
    const on = (day) => { // whether the wall-clock day is in the rule
      const d = new Date(day);
      const days = Math.round((day - first) / 86400000);
      const months = (d.getUTCFullYear() - start.getUTCFullYear()) * 12 + d.getUTCMonth() - start.getUTCMonth();
      const weekday = DAYS[d.getUTCDay()];
      const monthDay = !byDay.length ? d.getUTCDate() === Number(rule.BYMONTHDAY ?? start.getUTCDate()) : byDay.some((b) => {
        const [, nth, name] = b.match(/^([+-]?\d+)?(..)$/);
        const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
        return name === weekday && (!nth || (Number(nth) > 0 ? Math.ceil(d.getUTCDate() / 7) === Number(nth) : Math.ceil((last - d.getUTCDate() + 1) / 7) === -Number(nth)));
      });
      switch (rule.FREQ) {
        case 'DAILY': return days % interval === 0 && (!byDay.length || byDay.includes(weekday));
        case 'WEEKLY': {
          const week = Math.floor((days + ((start.getUTCDay() + 6) % 7)) / 7);
          return week % interval === 0 && (byDay.length ? byDay.includes(weekday) : weekday === DAYS[start.getUTCDay()]);
        }
        case 'MONTHLY': return months % interval === 0 && monthDay;
        case 'YEARLY': return months % (12 * interval) === 0 && monthDay;
        default: throw new Error(`the fake calendar does not know FREQ=${rule.FREQ}`);
      }
    };
    const found = [];
    let count = 0;
    for (let day = first; count < 5000; day += 86400000) {
      const at = allDay ? day : instant(day, zone);
      if (at >= limit || (until && (allDay ? day : at) > until) || (rule.COUNT && count >= Number(rule.COUNT))) break;
      if (!on(day)) continue;
      count++;
      const key = allDay ? new Date(day).toISOString().slice(0, 10).replace(/-/g, '') : stamp(at);
      if (excluded.has(key)) continue;
      const side = (ms) => (allDay ? { date: new Date(ms).toISOString().slice(0, 10) } : { dateTime: zoned(ms, zone), timeZone: zone });
      const { recurrence: _series, version, ...shared } = master;
      const own = this.events.get(calendar).get(`${master.id}_${key}`);
      found.push(own ?? { ...shared, version, id: `${master.id}_${key}`, recurringEventId: master.id, originalStartTime: side(allDay ? day : at), start: side(allDay ? day : at), end: side((allDay ? day : at) + length) });
    }
    return found;
  }
  find(calendar, id) {
    const events = this.events.get(calendar);
    const direct = events.get(id);
    if (direct) return direct;
    const [, master, key] = id.match(/^(.+)_(\d{8}(?:T\d{6}Z)?)$/) ?? [];
    const series = events.get(master);
    if (!series?.recurrence) return undefined;
    const day = Date.parse(`${key.replace(/(....)(..)(..).*/, '$1-$2-$3')}T00:00:00Z`);
    return this.occurrences(calendar, series, day + 3 * 86400000).find((e) => e.id === id);
  }
  notify(calendar, event, query, method) {
    const to = (event.attendees ?? []).map((a) => a.email).filter((email) => email !== calendar);
    const sendUpdates = query.get('sendUpdates') ?? 'none';
    if (to.length && sendUpdates !== 'none') this.notified.push({ title: event.summary, method, sendUpdates, to });
  }

  handle({ method, path, query, body, email, headers }) {
    const failure = this.failures.find((one) => one.times > 0 && one.method === method);
    if (failure) { failure.times--; fail(...failure.refusal); }
    const list = this.lists.get(email) ?? [];
    if (path === '/users/me/calendarList' && method === 'GET') return this.page(list, query, 'calendar#calendarList');
    if (path === '/freeBusy' && method === 'POST') {
      const [from, to] = [Date.parse(body.timeMin), Date.parse(body.timeMax)];
      return { kind: 'calendar#freeBusy', calendars: Object.fromEntries(body.items.map(({ id }) => {
        const known = list.find((c) => c.id === (id === 'primary' ? email : id));
        if (!known) return [id, { errors: [{ domain: 'global', reason: 'notFound' }], busy: [] }];
        const busy = this.expanded(known.id, from, to).filter((e) => e.transparency !== 'transparent')
          .map((e) => ({ start: new Date(this.time(e.start, known.timeZone)).toISOString(), end: new Date(this.time(e.end, known.timeZone)).toISOString() }));
        return [id, { busy }];
      })) };
    }
    const [, encoded, eventId, instances] = path.match(/^\/calendars\/([^/]+)\/events(?:\/([^/]+)(\/instances)?)?$/) ?? [];
    if (!encoded) return undefined;
    const asked = decodeURIComponent(encoded);
    const calendar = asked === 'primary' ? email : asked;
    const entry = list.find((c) => c.id === calendar) ?? fail(404, 'notFound', 'Not Found');
    if (method !== 'GET' && !['owner', 'writer'].includes(entry.accessRole)) fail(403, 'requiredAccessLevel', 'You need to have writer access to this calendar.');
    const id = eventId && decodeURIComponent(eventId);
    if (!id) {
      if (method === 'GET') return this.list(calendar, entry, query);
      if (method === 'POST') return this.insert(calendar, entry, query, body);
      return undefined;
    }
    const event = this.find(calendar, id);
    if (!event) fail(404, 'notFound', 'Not Found');
    if (instances) {
      const limit = query.get('timeMax') ? Date.parse(query.get('timeMax')) : Date.now() + 730 * 86400000;
      const items = this.occurrences(calendar, event, limit).filter((e) => query.get('showDeleted') === 'true' || e.status !== 'cancelled');
      return this.page(items.map(shown), query, 'calendar#events');
    }
    if (method === 'GET') return shown(event);
    if (event.status === 'cancelled') fail(410, 'deleted', 'Resource has been deleted');
    if (headers['if-match'] && headers['if-match'] !== event.etag) fail(412, 'conditionNotMet', 'Precondition Failed');
    if (method === 'DELETE') {
      this.notify(calendar, event, query, 'DELETE');
      this.save(calendar, { ...event, status: 'cancelled' });
      for (const own of this.events.get(calendar).values()) if (own.recurringEventId === id) this.save(calendar, { ...own, status: 'cancelled' });
      return null;
    }
    if (method === 'PATCH') {
      if (event.organizer && !event.organizer.self && !event.guestsCanModify && ['summary', 'start', 'end', 'location', 'description', 'recurrence'].some((key) => key in body)) fail(403, 'forbiddenForNonOrganizer', 'Shared properties can only be changed by the organizer of the event.');
      const merged = merge(event, body);
      this.check(merged, entry.timeZone);
      this.complete(merged, body, query, calendar);
      const saved = this.save(calendar, { ...merged, sequence: (event.sequence ?? 0) + 1 });
      this.notify(calendar, saved, query, 'PATCH');
      return shown(saved);
    }
    return undefined;
  }
  complete(event, body, query, calendar) {
    for (const guest of event.attendees ?? []) {
      if (!/^[^\s@]+@[^\s@]+$/.test(guest.email ?? '')) fail(400, 'invalid', 'Invalid attendee email.');
      guest.responseStatus ??= 'needsAction';
      if (guest.email === calendar) guest.self = true;
    }
    if (body.conferenceData?.createRequest && query.get('conferenceDataVersion') === '1') {
      event.hangoutLink = `https://meet.google.com/${crypto.randomBytes(2).toString('hex').slice(0, 3)}-test-abc`;
      event.conferenceData = { createRequest: { ...body.conferenceData.createRequest, status: { statusCode: 'success' } }, entryPoints: [{ entryPointType: 'video', uri: event.hangoutLink }], conferenceId: 'test' };
    }
  }
  insert(calendar, entry, query, body) {
    if (body.id !== undefined && !/^[a-v0-9]{5,1024}$/.test(body.id)) fail(400, 'invalid', 'Invalid resource id value.');
    if (this.events.get(calendar).has(body.id)) fail(409, 'duplicate', 'The requested identifier already exists.');
    const event = structuredClone(body);
    this.check(event, entry.timeZone);
    this.complete(event, body, query, calendar);
    const saved = this.put(calendar, event);
    this.notify(calendar, saved, query, 'POST');
    return shown(saved);
  }
  expanded(calendar, from, to) {
    const { zone } = this.entry(calendar);
    return [...this.events.get(calendar).values()].filter((e) => !e.recurringEventId)
      .flatMap((e) => (e.recurrence?.length ? (e.status === 'cancelled' ? [] : this.occurrences(calendar, e, to)) : [e]))
      .filter((e) => e.status !== 'cancelled' && this.time(e.end, zone) > from && this.time(e.start, zone) < to)
      .sort((a, b) => this.time(a.start, zone) - this.time(b.start, zone));
  }
  list(calendar, entry, query) {
    const token = query.get('syncToken');
    if (token) {
      for (const other of ['timeMin', 'timeMax', 'orderBy', 'q', 'iCalUID']) if (query.has(other)) fail(400, 'invalid', `Sync token cannot be used with ${other}`);
      if (this.expiredTokens || !/^v\d+$/.test(token)) fail(410, 'fullSyncRequired', 'Sync token is no longer valid, a full sync is required.');
      const since = Number(token.slice(1));
      const changed = [...this.events.get(calendar).values()].filter((e) => e.version > since);
      return { ...this.page(changed.map((e) => (e.status === 'cancelled' ? gone(e) : shown(e))), query, 'calendar#events', `v${this.version}`) };
    }
    let items;
    if (query.get('singleEvents') === 'true') {
      const from = query.get('timeMin') ? Date.parse(query.get('timeMin')) : -Infinity;
      const to = query.get('timeMax') ? Date.parse(query.get('timeMax')) : Date.now() + 730 * 86400000;
      if (Number.isNaN(from) || Number.isNaN(to)) fail(400, 'badRequest', 'Bad Request');
      items = this.expanded(calendar, from, to);
    } else {
      if (query.get('orderBy') === 'startTime') fail(400, 'invalid', 'The requested ordering is not available for the particular query.');
      items = [...this.events.get(calendar).values()].filter((e) => e.status !== 'cancelled' || e.recurringEventId || query.get('showDeleted') === 'true');
    }
    const words = query.get('q')?.toLowerCase();
    if (words) items = items.filter((e) => `${e.summary} ${e.description ?? ''} ${e.location ?? ''}`.toLowerCase().includes(words));
    return this.page(items.map((e) => (e.status === 'cancelled' ? gone(e) : shown(e))), query, 'calendar#events', query.has('timeMin') ? undefined : `v${this.version}`);
  }
  page(items, query, kind, syncToken) {
    const start = Number(query.get('pageToken') ?? 0);
    const size = Math.min(Number(query.get('maxResults') ?? 250), this.pageSize);
    const more = start + size < items.length;
    return { kind, items: items.slice(start, start + size), ...(more ? { nextPageToken: String(start + size) } : syncToken ? { nextSyncToken: syncToken } : {}) };
  }
}
const shown = ({ version: _version, ...event }) => structuredClone(event);
const gone = (event) => ({ kind: event.kind, etag: event.etag, id: event.id, status: 'cancelled', ...(event.recurringEventId ? { recurringEventId: event.recurringEventId, originalStartTime: event.originalStartTime } : {}) });

/** JSON merge patch: null deletes, objects merge, arrays replace. */
function merge(base, patch) {
  const merged = structuredClone(base);
  for (const [key, value] of Object.entries(patch)) {
    if (value === null) delete merged[key];
    else if (typeof value === 'object' && !Array.isArray(value)) merged[key] = merge(typeof merged[key] === 'object' && !Array.isArray(merged[key]) ? merged[key] : {}, value);
    else merged[key] = structuredClone(value);
  }
  return merged;
}
