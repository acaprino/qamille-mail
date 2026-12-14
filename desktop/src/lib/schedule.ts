// The dates the menus offer: the engine's presets (app/src/domain/rules.rs, `Preset`), which `schedule_presets` answers
// with the moment each lands at in the person's zone, and the days of «In attesa». The value a date action takes is the
// preset's English label (`snooze`, `setDue`, `changeReminder` read it back), so this file only names and shows them.
import { tr } from './i18n';
import { dateKey, formatDateTime } from './regional';

/** One preset as `schedule_presets` answers it. */
export type SchedulePreset = { label: string; at: number; someday: boolean };
/** Which menu: the presets of Snooze, of a reminder (Waiting, a due date) or of a delayed send. */
export type ScheduleKind = 'snooze' | 'reminder' | 'sendLater';

const NAMES: Record<string, [string, string]> = {
  'Later Today': ['Più tardi oggi', 'Later today'],
  'This Evening': ['Stasera', 'This evening'],
  Tomorrow: ['Domani', 'Tomorrow'],
  'Tomorrow Evening': ['Domani sera', 'Tomorrow evening'],
  Weekend: ['Nel fine settimana', 'At the weekend'],
  'Next Week': ['La settimana prossima', 'Next week'],
  'Later This Week': ['Più avanti in settimana', 'Later this week'],
  'In a Month': ['Tra un mese', 'In a month'],
  Someday: ['Un giorno', 'Someday'],
};

/** A preset's name in the interface language. */
export function presetName(label: string): string {
  const name = NAMES[label];
  return name ? tr(name[0], name[1]) : label;
}

/** When a preset lands, short: the time today, the weekday and the time within a week («gio 09:00»), else the day. */
export function presetWhen(at: number, now = Date.now() / 1000): string {
  const days = (at - now) / 86_400;
  if (dateKey(at) === dateKey(now)) return formatDateTime(at, { hour: '2-digit', minute: '2-digit' });
  if (days > 0 && days < 7) return formatDateTime(at, { weekday: 'short', hour: '2-digit', minute: '2-digit' });
  return formatDateTime(at, { day: 'numeric', month: 'short' });
}

/**
 * The presets a menu offers, in the engine's order. Someday is not one of them: «Un giorno» is a to-do without a date
 * (set aside), not a snooze of a hundred years, and a preset that lands on the same moment as one before it is left out.
 */
export function offered(presets: SchedulePreset[], leave: string[] = []): SchedulePreset[] {
  const seen = new Set<number>();
  return presets.filter((preset) => {
    if (preset.someday || leave.includes(preset.label) || seen.has(preset.at)) return false;
    seen.add(preset.at);
    return true;
  });
}

/** The waits «In attesa» offers, in days without an answer; the first is what the reader's button does. */
export const WAITING_DAYS = [3, 1, 2, 7, 14];

/** A wait as the person reads it («Tra 3 giorni», «Tra una settimana»). */
export function waitingName(days: number): string {
  if (days === 1) return tr('Domani', 'Tomorrow');
  if (days === 7) return tr('Tra una settimana', 'In a week');
  if (days === 14) return tr('Tra due settimane', 'In two weeks');
  return tr(`Tra ${days} giorni`, `In ${days} days`);
}

/** The value `changeReminder` takes for a wait of `days`. */
/** The value `changeReminder` takes for a wait of `days`: that day in the person's zone (the engine reads it at 9:00). */
export const waitingValue = (days: number, from = Date.now() / 1000) => dateKey(from + days * 86_400);

/** That day as the menu shows it («gio 3 dic»): the day only, the hour is the engine's. */
export const waitingWhen = (days: number, from = Date.now() / 1000) =>
  formatDateTime(from + days * 86_400, { weekday: 'short', day: 'numeric', month: 'short' });

// ---- The browser preview plays the engine: the same presets, in the browser's own zone. ----

const MORNING = 9;
const EVENING = 20;
const LISTS: Record<ScheduleKind, [string[], string[]]> = {
  snooze: [
    ['Later Today', 'This Evening', 'Tomorrow', 'Weekend'],
    ['Tomorrow Evening', 'Next Week', 'Later This Week', 'In a Month', 'Someday'],
  ],
  reminder: [
    ['Later Today', 'This Evening', 'Tomorrow', 'Weekend', 'Next Week'],
    ['Tomorrow Evening', 'In a Month'],
  ],
  sendLater: [
    ['Later Today', 'This Evening', 'Tomorrow', 'Weekend'],
    ['Tomorrow Evening', 'Next Week', 'In a Month'],
  ],
};

/** When `label` lands after `now`, as rules.rs computes it (Monday starts the week), or null when it no longer applies. */
export function presetTime(label: string, now = new Date()): number | null {
  const ts = Math.floor(now.getTime() / 1000);
  const at = (day: Date, hours: number) => {
    const moment = new Date(day.getFullYear(), day.getMonth(), day.getDate(), hours, 0, 0);
    return Math.floor(moment.getTime() / 1000);
  };
  const plus = (days: number) => new Date(now.getFullYear(), now.getMonth(), now.getDate() + days);
  // The next day after today that is `weekday` (0 Sunday … 6 Saturday).
  const next = (weekday: number) => plus(((weekday - now.getDay() + 6) % 7) + 1);
  let t: number;
  switch (label) {
    case 'Later Today': {
      // Three hours ahead, never past midnight, on the nearest half hour of the local clock, always in the future.
      const midnight = at(plus(1), 0);
      const half = 1800;
      const target = Math.min(ts + 3 * 3600, midnight);
      const offset = -new Date(target * 1000).getTimezoneOffset() * 60;
      const rounded = Math.min(Math.round((target + offset) / half) * half - offset, midnight);
      t = rounded <= ts ? Math.min(rounded + half, midnight) : rounded;
      break;
    }
    case 'This Evening':
      t = at(now, EVENING);
      break;
    case 'Tomorrow':
      t = at(plus(1), MORNING);
      break;
    case 'Tomorrow Evening':
      t = at(plus(1), EVENING);
      break;
    case 'Weekend':
      t = at(next(0), MORNING);
      break;
    case 'Next Week':
      t = at(next(1), MORNING);
      break;
    case 'Later This Week':
      t = at(plus(Math.min(1, (7 - now.getDay()) % 7)), 0);
      break;
    case 'In a Month': {
      // Like chrono's `checked_add_months`: the 31st of a month of 30 days is its last day, not the 1st after it.
      const last = new Date(now.getFullYear(), now.getMonth() + 2, 0).getDate();
      t = at(new Date(now.getFullYear(), now.getMonth() + 1, Math.min(now.getDate(), last)), MORNING);
      break;
    }
    case 'Someday':
      t = ts + 3_153_600_000;
      break;
    default:
      return null;
  }
  return t > ts ? t : null;
}

/** `schedule_presets` as the preview answers it. */
export function previewPresets(kind: ScheduleKind, now = new Date()): SchedulePreset[] {
  const [list, more] = LISTS[kind];
  const ts = Math.floor(now.getTime() / 1000);
  return [...list, ...more].flatMap((label) => {
    const at = presetTime(label, now);
    return at === null ? [] : [{ label, at, someday: at >= ts + 315_360_000 }];
  });
}

/** A moment as the value of a date action that the preview reads back as the same moment (local `YYYY-MM-DDTHH:mm`). */
export function previewStamp(at: number): string {
  const d = new Date(at * 1000);
  const two = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}T${two(d.getHours())}:${two(d.getMinutes())}`;
}

/** A date action's value as the engine reads it: a preset's label, a day (9:00) or a day and a time, in the browser's zone. */
export function previewWhen(value: string, now = new Date()): number | null {
  const preset = presetTime(value, now);
  if (preset !== null) return preset;
  const day = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?$/.exec(value.trim());
  if (!day) return null;
  const [, y, m, d, h, min] = day;
  return Math.floor(new Date(Number(y), Number(m) - 1, Number(d), h ? Number(h) : MORNING, min ? Number(min) : 0).getTime() / 1000);
}
