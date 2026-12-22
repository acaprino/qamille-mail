import { dateInput, parseLocalDateTime, regionalTimeZone } from './regional.ts';

export interface EventTime {
  dateTime?: string;
  date?: string;
  timeZone?: string;
}
export interface EventSchedule { start: EventTime; end: EventTime; originalStartTime?: EventTime }

/** Both save and delete must use the master revision shown when choosing the scope. */
export function selectedSeries<T extends { id: string; revision: string }>(
  scope: string,
  seriesId: string | undefined,
  master: T | null,
): T | undefined {
  if (scope !== 'series' || !seriesId) return undefined;
  return master?.id === seriesId && master.revision ? master : undefined;
}
export interface CalendarForm {
  title: string;
  start: string;
  end: string;
  allDay: boolean;
  location: string;
  description: string;
  attendees: string;
  recurrence: string;
  link: string;
}

/** The addresses typed or pasted in the guests' field. */
export const guestAddresses = (value: string) =>
  value.replace(/"[^"]*"/g, ' ').split(/[,;\n]+/)
    .flatMap((part) => { const named = /<([^<>\s]+@[^<>\s]+)>/.exec(part); return named ? [named[1]] : part.split(/\s+/); })
    .filter(Boolean);
const wallMillis = (value: string) => Date.parse(`${value.length === 10 ? `${value}T00:00` : value}:00Z`);
const daysAfter = (day: string, count: number) => new Date(wallMillis(day) + count * 86_400_000).toISOString().slice(0, 10);

/** The rule of a series among its recurrence lines, which can also list single dates. */
export const recurrenceRule = (lines?: string[]) => lines?.find((line) => line.startsWith('RRULE:')) ?? '';

/** The person's answer to an invitation of somebody else, as Google writes it; undefined when the event is not one. */
export function invitationAnswer(event?: {
  attendees?: { responseStatus?: string; self?: boolean }[];
  organizer?: { self?: boolean };
}): string | undefined {
  if (event?.organizer?.self) return undefined;
  const own = event?.attendees?.find((attendee) => attendee.self);
  return own && (own.responseStatus || 'needsAction');
}

/** The hours of an event that no longer lasts all day (`after` is the day after its last): the ones it had, or nine to ten. */
export function timedSpan(first: string, after: string, hours = { start: '09:00', end: '10:00' }): { start: string; end: string } {
  const start = `${first}T${hours.start}`;
  // Midnight belongs to the day after the last one the all-day event covers.
  const last = hours.end === '00:00' ? after : daysAfter(after, -1);
  const end = `${last}T${hours.end}`;
  return { start, end: wallMillis(end) > wallMillis(start) ? end : `${daysAfter(last, 1)}T${hours.end}` };
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
// Only names HTML has, so that an address between angle brackets stays.
const htmlTag = (names: string) => `</?(?:${names})(?:\\s[^>]*|/)?>`;
const BREAKS = new RegExp(`(?:${htmlTag('p|div|li|ul|ol|h[1-6]|blockquote|pre|table|thead|tbody|tr|hr')}\\s*)+`, 'gi');
const MARKS = new RegExp(htmlTag('a|b|i|u|s|em|strong|span|font|html-blob|code|small|sub|sup|strike|del|ins|td|th|img|wbr'), 'gi');

/** The notes of a Google event, which may be HTML, as the text they show. */
export function plainNotes(value: string): string {
  return value
    .replace(/<a\s[^>]*?href="([^"]*)"[^>]*>(.*?)<\/a>/gis, (_, href: string, text: string) => (text.includes(href) ? text : `${text} (${href})`))
    .replace(/<br(?:\s[^>]*|\/)?>\n?/gi, '\n')
    .replace(BREAKS, '\n')
    .replace(MARKS, '')
    .replace(/&(?:#(\d{1,6})|(amp|lt|gt|quot|apos|nbsp));/g, (_, code: string | undefined, name: string) => (code ? String.fromCodePoint(Number(code)) : ENTITIES[name]))
    .trim();
}

// Updates contain only edited fields. A title edit must not rewrite an event's
// recurrence, attendee responses, original time zone, or instance exceptions.
// `lines` are the event's recurrence lines: a new rule leaves the dates excluded or added one by one.
export function calendarFormChanges(before: CalendarForm, after: CalendarForm, local: boolean, lines: string[] = []): Record<string, unknown> {
  const changes: Record<string, unknown> = {};
  for (const field of ['title', 'location', 'description'] as const) {
    if (before[field] !== after[field]) changes[field] = after[field];
  }
  if (JSON.stringify(guestAddresses(before.attendees)) !== JSON.stringify(guestAddresses(after.attendees)))
    changes.attendees = guestAddresses(after.attendees);
  if (local && before.link !== after.link) changes.meeting_link = after.link || null;
  if (!local && before.recurrence !== after.recurrence)
    changes.recurrence = after.recurrence ? [after.recurrence, ...lines.filter((line) => !line.startsWith('RRULE:'))] : [];
  return changes;
}

/**
 * What a timed occurrence moved on its own is measured from: its own day at its slot's time in the series, and the
 * series' length after it. An edit then gives the series the times the form shows and leaves it on its own days, also
 * when the occurrence was moved to another day. Nothing when its time was not moved, or for an all-day occurrence,
 * whose dates shift the series by the edit alone.
 */
function movedSlot(occurrence: EventSchedule, master: EventSchedule, zone: string): EventSchedule | undefined {
  const slot = occurrence.originalStartTime?.dateTime;
  const shown = occurrence.start.dateTime;
  if (!slot || !shown || !master.start.dateTime || !master.end.dateTime) return undefined;
  const day = dateInput(Date.parse(shown) / 1000, zone).slice(0, 10);
  const time = dateInput(Date.parse(slot) / 1000, zone).slice(10);
  let start: number;
  try {
    start = parseLocalDateTime(`${day}${time}`, zone) * 1000;
  } catch {
    // The slot's time does not exist on that day (a clock change): measured from where the occurrence is, as before.
    return undefined;
  }
  if (start === Date.parse(shown)) return undefined;
  const end = start + Date.parse(master.end.dateTime) - Date.parse(master.start.dateTime);
  return { start: { dateTime: new Date(start).toISOString(), timeZone: zone }, end: { dateTime: new Date(end).toISOString(), timeZone: zone } };
}

export function calendarTimeChanges(
  before: CalendarForm,
  after: CalendarForm,
  occurrence: EventSchedule,
  master?: EventSchedule,
  calendarZone = regionalTimeZone(),
  displayZone = regionalTimeZone(),
): Record<string, unknown> {
  const changes: Record<string, unknown> = {};
  const typeChanged = before.allDay !== after.allDay;
  const seriesZone = master?.start.timeZone || master?.end.timeZone || calendarZone;
  // An occurrence moved on its own is measured from its slot's time on its own day, not from where it was moved, and a
  // time edit sends both its times: the series takes the times the form shows, not the move plus the edit.
  const slot = master ? movedSlot(occurrence, master, seriesZone) : undefined;
  const timesEdited = typeChanged || before.start !== after.start || before.end !== after.end;
  for (const boundary of ['start', 'end'] as const) {
    if (!typeChanged && before[boundary] === after[boundary] && !(slot && timesEdited)) continue;
    let edited = after[boundary];
    if (master) {
      const original = (slot ?? occurrence)[boundary];
      const first = master[boundary];
      if (!typeChanged && !after.allDay) {
        // Use the recurrence zone's civil delta, not elapsed seconds: the chosen
        // occurrence and the master can be on opposite sides of a DST transition.
        const originalWall = dateInput(Date.parse(original.dateTime!) / 1000, seriesZone);
        const editedWall = dateInput(parseLocalDateTime(edited, displayZone), seriesZone);
        const firstWall = dateInput(Date.parse(first.dateTime!) / 1000, seriesZone);
        const shifted = wallMillis(firstWall) + wallMillis(editedWall) - wallMillis(originalWall);
        edited = new Date(shifted).toISOString().slice(0, 16);
      } else {
        // Date-only moves and type conversions preserve the master's calendar
        // date relative to the selected occurrence; all-day ends stay exclusive.
        const originalDay = before.allDay ? original.date! : dateInput(Date.parse(original.dateTime!) / 1000, displayZone).slice(0, 10);
        const firstDay = before.allDay ? first.date! : dateInput(Date.parse(first.dateTime!) / 1000, displayZone).slice(0, 10);
        const shifted = wallMillis(firstDay) + wallMillis(edited.slice(0, 10)) - wallMillis(originalDay);
        edited = `${new Date(shifted).toISOString().slice(0, 10)}${after.allDay ? '' : edited.slice(10)}`;
      }
    }
    const zone = master && !typeChanged ? seriesZone : displayZone;
    changes[boundary] = after.allDay ? edited : new Date(parseLocalDateTime(edited, zone) * 1000).toISOString();
    changes.time_zone = zone;
  }
  if (Object.keys(changes).length) changes.all_day = after.allDay;
  return changes;
}
