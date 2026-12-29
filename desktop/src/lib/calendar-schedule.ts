// A calendar event in the shape Sigrid's Schedule reads (ui/Schedule.tsx): local wall times as "YYYY-MM-DDTHH:MM" in the
// regional zone, and the last day of an all-day event included, where Google and the local calendar store the day after.
// Pure, so tests/calendar-schedule.mjs runs it in node.

type Source = {
  title: string;
  /** Unix seconds. */
  start: number;
  end: number;
  location?: string;
  rsvp?: string;
  raw?: { start: { date?: string }; end: { date?: string } };
};

export type ScheduleItem<T> = {
  id: string;
  title: string;
  start: string;
  end: string;
  allDay: boolean;
  color: string;
  meta?: string;
  /** What the person answered to an invitation, when it is not a yes: Schedule marks it and says it in words. */
  response?: 'pending' | 'tentative' | 'declined';
  /** Drawn faded and struck through: the person declined it. */
  done?: boolean;
  /** The event it shows: Schedule hands it back on a press. Absent on the draft of a new event. */
  source?: T;
};

/** Google's answers that are not a yes, as Schedule names them. */
const RESPONSES: Record<string, ScheduleItem<unknown>['response']> = { needsAction: 'pending', tentative: 'tentative', declined: 'declined' };

const dayBefore = (day: string) => new Date(Date.parse(`${day}T12:00:00Z`) - 86_400_000).toISOString().slice(0, 10);

/**
 * `wall` writes a moment (unix seconds) as "YYYY-MM-DDTHH:MM" in the regional zone (lib/regional.ts `dateInput`);
 * `answer` is what the person answered to an invitation, as Google writes it (lib/calendar-edit.ts `invitationAnswer`).
 */
export function scheduleItem<T extends Source>(
  event: T,
  id: string,
  color: string,
  untitled: string,
  wall: (seconds: number) => string,
  answer?: string,
): ScheduleItem<T> {
  const first = event.raw?.start.date;
  const after = event.raw?.end.date;
  const allDay = Boolean(first);
  return {
    id,
    title: event.title || untitled,
    start: allDay ? first! : wall(event.start),
    // An end on or before the start is the start day: Schedule draws one day.
    end: allDay ? (after && after > first! ? dayBefore(after) : first!) : wall(event.end),
    allDay,
    color,
    meta: event.location || undefined,
    response: RESPONSES[answer ?? ''],
    done: event.rsvp === 'Declined',
    source: event,
  };
}
