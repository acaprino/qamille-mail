import { useEffect, useId, useRef, useState } from 'react';
import { calendarWords as dateWords } from '../lib/calendar-words';
import ConfirmDialog from '../ui/ConfirmDialog';
import SidePanel, { SheetBar, SheetBody, SheetFooter, SheetHeader } from '../ui/SidePanel';
import Button from '../ui/Button';
import { FieldGroup, FieldRow, FormField } from '../ui/Field';
import { Cluster, Column, Heading, Text } from '../ui/Layout';
import Note from '../ui/Note';
import { Schedule, monthWeeks, weekDays, type ScheduleSlot, type ScheduleView } from '../ui/Schedule';
import Select from '../ui/Select';
import Checkbox from '../ui/Checkbox';
import DateField from '../ui/DateField';
import Icon from '../ui/Icon';
import { COLORS } from '../ui/colors';
import { call, desktop, errorText } from '../lib/api';
import { cancelGoogle, googleSignInPage } from '../lib/google-sign-in';
import {
  calendarArgs,
  calendarCall,
  calendarEvents,
  calendarKey,
  eventDateTime,
  eventKey,
  loadCalendarChoices,
  localCalendar,
  syncGoogleCalendars,
  type CalendarChoice,
  type CalendarListError,
  type ProviderEvent,
  type VisibleCalendarEvent,
} from '../lib/calendar';
import { LoadGate } from '../lib/load-gate';
import { calendarFormChanges, calendarTimeChanges, selectedSeries, type CalendarForm } from '../lib/calendar-edit';
import { scheduleItem, type ScheduleItem } from '../lib/calendar-schedule';
import { folderLabel, tr } from '../lib/i18n';
import { readPreference, savePreference } from '../lib/preferences';
import {
  regionalLocale,
  dateInput,
  dateKey,
  firstWeekday,
  formatDateTime,
  parseLocalDateTime,
  regionalTimeZone,
} from '../lib/regional';
import { useReactive } from '../lib/store';
import { tick } from '../lib/tick';
import { useDirtyCloseGuard } from '../lib/use-dirty-close-guard';
import { useViewSidebar, type SidebarEntry, type SidebarSection } from '../lib/view-sidebar';
import { Input, Textarea } from '../ui/Input';

export type CalendarProps = {
  active?: boolean;
  notify: (message: string, error?: boolean) => (() => void) | undefined;
  openSettings?: () => void;
  resume?: () => void;
};

type Account = { id: number; email: string; kind: string; provider_id?: string };
type AccountState = 'loading' | 'ready' | 'connecting' | 'consent' | 'expired' | 'signin' | 'error';
type View = 'day' | 'week' | 'month';
type CalendarDeletion = {
  id: string;
  title: string;
  revision?: string;
  calendar: CalendarChoice;
  scope: string;
  updates: string;
};

// The eight colours a calendar can be given, from Sigrid's palette of the colours the user's things take (an 8px dot,
// R10): blue, red, emerald, orange, orchid, turquoise, pink and slate, in the order the saved indices already name.
const PALETTE = [10, 0, 7, 2, 14, 9, 16, 11].map((index) => COLORS[index]);
const DAY_MINUTES = 24 * 60;
const DAY_MS = 86_400_000;
// Sigrid's views, in its order, without the agenda.
const VIEWS: View[] = ['month', 'week', 'day'];
// The new event being written, drawn in the grid among the others.
const DRAFT = 'draft';
const RECURRENCE: [string, string, string][] = [
  ['', 'Non si ripete', 'Does not repeat'],
  ['RRULE:FREQ=DAILY', 'Ogni giorno', 'Every day'],
  ['RRULE:FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR', 'Ogni giorno feriale (lun–ven)', 'Every weekday (Mon–Fri)'],
  ['RRULE:FREQ=WEEKLY', 'Ogni settimana', 'Every week'],
  ['RRULE:FREQ=MONTHLY', 'Ogni mese', 'Every month'],
  ['RRULE:FREQ=YEARLY', 'Ogni anno', 'Every year'],
];
// A Select cannot choose the empty value, so "does not repeat" travels as this word and is '' in the form.
const NO_REPEAT = 'none';

// Each calendar keeps the colour it was given the first time it appeared: the next colour map, or null.
function withColors(current: Record<string, number>, items: CalendarChoice[]): Record<string, number> | null {
  const next = { ...current };
  let changed = false;
  for (const item of items) {
    const key = calendarKey(item);
    if (typeof next[key] === 'number') continue;
    const used = PALETTE.map((_, i) => Object.values(next).filter((v) => v === i).length);
    next[key] = used.indexOf(Math.min(...used));
    changed = true;
  }
  return changed ? next : null;
}

const addDays = (day: string, count: number) => {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + count);
  return d.toISOString().slice(0, 10);
};
// Schedule starts a week on Sunday or Monday only: a region that starts it on Saturday gets Monday.
const weekStartDay = (): 0 | 1 => (firstWeekday() === 0 ? 0 : 1);

// Wall-clock arithmetic on the editor's "YYYY-MM-DD[THH:MM]" strings.
const wall = (value: string) => Date.parse(`${value.length === 10 ? `${value}T00:00` : value}:00Z`);
const fromWall = (ms: number, dateOnly: boolean) => new Date(ms).toISOString().slice(0, dateOnly ? 10 : 16);
const pad = (n: number) => String(n).padStart(2, '0');
const clockMinutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
function slotValue(day: string, minute: number) {
  if (minute >= DAY_MINUTES) return `${fromWall(wall(day) + DAY_MS, true)}T00:00`;
  return `${day}T${pad(Math.floor(minute / 60))}:${pad(minute % 60)}`;
}
function minuteOfDay(timestamp: number) {
  const match = formatDateTime(timestamp, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).match(/(\d+)\D+(\d+)/);
  return match ? Number(match[1]) * 60 + Number(match[2]) : 0;
}

export default function Calendar({ active = true, notify, openSettings, resume }: CalendarProps) {
  // Timers and async continuations read the newest callback, as Svelte's live props did.
  const notifyRef = useRef(notify);
  const dismissResult = useRef<(() => void) | undefined>(undefined);
  notifyRef.current = notify;
  const say = (message: string, error?: boolean) => notifyRef.current(message, error);

  const s = useReactive(() => {
    // Calendars are shown together; the person hides the ones they don't want to see.
    const saved = (() => {
      try {
        return JSON.parse(readPreference('calendar-view') || '{}') ?? {};
      } catch {
        return {};
      }
    })();
    const colors: Record<string, number> = saved.colors && typeof saved.colors === 'object' ? { ...saved.colors } : {};
    return {
      // Calendar sources
      events: [] as VisibleCalendarEvent[],
      calendars: [localCalendar] as CalendarChoice[],
      calendarErrors: [] as CalendarListError[],
      calendarsLoaded: !desktop,
      // The list itself could not be read: an account without calendars may well be connected.
      calendarsFailed: false,
      hidden: (Array.isArray(saved.hidden) ? saved.hidden.filter((k: unknown) => typeof k === 'string') : []) as string[],
      colorIndex: withColors(colors, [localCalendar]) ?? colors,
      accounts: [] as Account[],
      connectingId: null as number | null,
      connectCancelled: false,
      syncing: false,
      syncedAt: null as number | null,
      // Event editor
      form: false,
      sheetVisible: false,
      busy: false,
      selected: null as VisibleCalendarEvent | null,
      title: '',
      start: '',
      end: '',
      allDay: false,
      location: '',
      attendees: '',
      link: '',
      description: '',
      recurrence: '',
      scope: 'instance',
      master: null as ProviderEvent | null,
      loadingSeries: false,
      online: false,
      sendUpdates: 'all',
      targetKey: calendarKey(localCalendar),
      initialTargetKey: calendarKey(localCalendar),
      deleteTarget: null as CalendarDeletion | null,
      sheetError: '',
      initialForm: null as CalendarForm | null,
      // The grid: the day it shows (YYYY-MM-DD, in the regional zone) and how.
      date: dateKey(Date.now() / 1000),
      regionalRevision: 0,
      view: (saved.view === 'day' || saved.view === 'month' ? saved.view : 'week') as View,
      now: Date.now(),
    };
  });
  const [loads] = useState(() => new LoadGate());
  const formId = useId();
  const creationKey = useRef('');
  const editGeneration = useRef(0);
  const seriesRequest = useRef(0);
  const choicesRequest = useRef(0);
  const titleInput = useRef<HTMLInputElement>(null);
  const newEventButton = useRef<HTMLButtonElement>(null);
  const closeEventButton = useRef<HTMLButtonElement>(null);

  const formValues = (): CalendarForm => ({
    title: s.title,
    start: s.start,
    end: s.end,
    allDay: s.allDay,
    location: s.location,
    description: s.description,
    attendees: s.attendees,
    recurrence: s.recurrence,
    link: s.link,
  });
  const colorOf = (calendar?: CalendarChoice) =>
    PALETTE[(calendar ? (s.colorIndex[calendarKey(calendar)] ?? 0) : 0) % PALETTE.length];
  function assignColors(items: CalendarChoice[]) {
    const next = withColors(s.colorIndex, items);
    if (next) s.colorIndex = next;
  }

  // Everything derived from the state, computed afresh wherever it is needed (render, timers,
  // continuations after an await), so nothing reads a stale snapshot.
  function derive() {
    const shown = s.calendars.filter((c) => !s.hidden.includes(calendarKey(c)));
    const allShown = shown.length === s.calendars.length;
    const hasGoogle = shown.some((c) => c.provider_id !== 'local');
    // Guests are invited, and the other devices see the event, only from Google: with it connected a new event goes to
    // the account's own calendar (Google gives it the account's address as its id), not to this computer.
    const defaultTarget =
      shown.length === 1 && shown[0].writable
        ? shown[0]
        : shown.find((c) => c.writable && s.accounts.some((a) => a.id === c.account_id && a.email.toLowerCase() === c.id.toLowerCase())) ||
          shown.find((c) => c.writable && c.provider_id === 'local') || shown.find((c) => c.writable) || localCalendar;
    const todayKey = dateKey(s.now / 1000);
    const nowMinute = minuteOfDay(s.now / 1000);
    // The days Schedule draws for its view: computed with its own helpers and week start, so the events read are
    // the ones on screen.
    const rangeDays =
      s.view === 'day'
        ? [s.date]
        : s.view === 'week'
          ? weekDays(s.date, weekStartDay())
          : monthWeeks(s.date, weekStartDay()).flat();
    const focusDay = s.view === 'month' ? `${s.date.slice(0, 7)}-01` : rangeDays[0];

    const writableCalendars = s.calendars.filter((c) => c.writable);
    // An existing event stays in its calendar; a new one goes where the person picks.
    const selectedCalendar = s.selected?.calendar ?? defaultTarget;
    // A vanished Google destination must never turn an invitation into a local event.
    const formCalendar = s.selected ? selectedCalendar : writableCalendars.find((c) => calendarKey(c) === s.targetKey);
    const formLocal = formCalendar?.provider_id === 'local';
    const readOnly = Boolean(s.selected) &&
      (!selectedCalendar.writable || !writableCalendars.some((c) => calendarKey(c) === calendarKey(selectedCalendar)));
    const isInstance = Boolean(s.selected?.raw?.recurringEventId);
    const isRecurring = isInstance || Boolean(s.selected?.raw?.recurrence?.length);
    const dirty = s.form && s.initialForm !== null && (
      JSON.stringify(formValues()) !== JSON.stringify(s.initialForm) ||
      s.targetKey !== s.initialTargetKey || s.scope !== 'instance' || s.online || s.sendUpdates !== 'all'
    );
    const timeError = s.form && s.start !== '' && s.end !== '' && !(wall(s.end) > wall(s.start));
    return {
      shown,
      allShown,
      hasGoogle,
      defaultTarget,
      todayKey,
      nowMinute,
      rangeDays,
      focusDay,
      writableCalendars,
      selectedCalendar,
      formCalendar,
      formLocal,
      readOnly,
      isInstance,
      isRecurring,
      dirty,
      timeError,
    };
  }
  const D = derive();
  const needsMaster = () => s.scope === 'series' && !!s.selected?.raw?.recurringEventId &&
    !selectedSeries(s.scope, s.selected.raw.recurringEventId, s.master);
  const {
    shown,
    allShown,
    hasGoogle,
    todayKey,
    nowMinute,
    rangeDays,
    writableCalendars,
    formCalendar,
    formLocal,
    readOnly,
    isInstance,
    isRecurring,
    timeError,
  } = D;
  const formGoogle = formCalendar?.provider_id === 'google';

  // Derived editor state
  const durationLabel = (() => {
    const minutes = Math.round((wall(s.end) - wall(s.start)) / 60000);
    if (!(minutes > 0)) return '';
    if (s.allDay) {
      const count = Math.round(minutes / DAY_MINUTES);
      return count === 1 ? tr('1 giorno', '1 day') : tr(`${count} giorni`, `${count} days`);
    }
    return [Math.floor(minutes / 60) ? `${Math.floor(minutes / 60)} h` : '', minutes % 60 ? `${minutes % 60} min` : '']
      .filter(Boolean)
      .join(' ');
  })();
  const guestCount = s.attendees
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean).length;
  const recurrenceItems = [
    ...RECURRENCE.map(([value, it, en]) => ({ value: value || NO_REPEAT, label: tr(it, en) })),
    ...(s.recurrence && !RECURRENCE.some(([value]) => value === s.recurrence)
      ? [{ value: s.recurrence, label: tr('Personalizzata', 'Custom') }]
      : []),
  ];
  const updateItems = [
    { value: 'all', label: tr('Tutti gli invitati', 'All guests') },
    { value: 'externalOnly', label: tr('Solo invitati esterni', 'External guests only') },
    { value: 'none', label: tr('Nessuno', 'Nobody') },
  ];
  const scopeItems = [
    { value: 'instance', label: tr('Solo questo evento', 'This event only') },
    { value: 'following', label: tr('Questo e i successivi', 'This and following') },
    { value: 'series', label: tr('Tutta la serie', 'All events in the series') },
  ];
  // The date fields write dates the way the regional format does; the calendar's own words follow the interface language.
  const dateLocale = regionalLocale();
  const calendarWords = dateWords();

  // Calendar list, grouped the way people think about it: this computer, then each Google account.
  const localCalendars = (() => {
    const own = s.calendars.filter((c) => c.provider_id === 'local');
    return own.length ? own : [localCalendar];
  })();
  const accountGroups = (() => {
    const ids = new Set<number>(s.accounts.map((a) => a.id));
    for (const c of s.calendars) if (c.account_id !== undefined) ids.add(c.account_id);
    for (const e of s.calendarErrors) if (e.account_id !== undefined) ids.add(e.account_id);
    return [...ids].map((id) => {
      const email = s.accounts.find((a) => a.id === id)?.email || `Google · ${id}`;
      const items = s.calendars.filter((c) => c.account_id === id);
      const error = s.calendarErrors.find((e) => e.account_id === id);
      const state: AccountState =
        s.connectingId === id
          ? 'connecting'
          : items.length
            ? 'ready'
            : error?.code === 'sign_in_required'
              ? 'signin'
              : error?.code === 'sign_in_expired'
                ? 'expired'
              : (error && error.code !== 'calendar_consent_required') || s.calendarsFailed
                ? 'error'
                : s.calendarsLoaded
                  ? 'consent'
                  : 'loading';
      return { id, email, items, error, state };
    });
  })();
  const looseErrors = s.calendarErrors.filter((e) => e.account_id === undefined);
  const accountEmail = (calendar: CalendarChoice) => s.accounts.find((a) => a.id === calendar.account_id)?.email;
  const calendarItems = writableCalendars.map((choice) => ({
    value: calendarKey(choice),
    label: `${choice.name}${
      choice.provider_id === 'local'
        ? ` · ${tr('questo computer', 'this computer')}`
        : accountEmail(choice) && accountEmail(choice) !== choice.name
          ? ` · ${accountEmail(choice)}`
          : ''
    }`,
  }));
  // Google names the primary calendar after the account, which the group heading already shows.
  const rowName = (calendar: CalendarChoice) =>
    calendar.account_id !== undefined && calendar.name.toLowerCase() === accountEmail(calendar)?.toLowerCase()
      ? tr('Calendario principale', 'Primary calendar')
      : calendar.name;

  function defaultSlot(): [string, number] {
    const { rangeDays, focusDay } = derive();
    const today = dateKey(Date.now() / 1000);
    if (!rangeDays.includes(today)) return [focusDay, 9 * 60];
    const next = Math.ceil((minuteOfDay(Date.now() / 1000) + 1) / 30) * 30;
    return [today, Math.min(next, DAY_MINUTES - 60)];
  }
  const busyEditing = () =>
    say(tr('Salva o annulla prima le modifiche all’evento aperto.', 'Save or discard the open event first.'), true);
  function requestSlot(day: string, from: number, until: number) {
    if (s.busy) return;
    if (s.form && !s.selected) {
      // A draft is open: move it instead of starting over, so typed details stay.
      s.allDay = false;
      s.start = slotValue(day, from);
      s.end = slotValue(day, until);
      resumeEditor();
      return;
    }
    if (s.form && derive().dirty) return busyEditing();
    openEditor(null, [day, from, until]);
  }
  function requestEvent(event: VisibleCalendarEvent) {
    if (s.busy) return;
    if (s.form && s.selected && eventKey(s.selected) === eventKey(event)) return resumeEditor();
    if (s.form && derive().dirty) return busyEditing();
    openEditor(event);
  }
  function newEvent() {
    if (s.busy) return;
    if (s.form && (!s.selected || derive().dirty)) return resumeEditor();
    openEditor(null);
  }
  function toggleCalendar(choice: CalendarChoice) {
    const key = calendarKey(choice);
    if (s.hidden.includes(key)) s.hidden = s.hidden.filter((k) => k !== key);
    else {
      const { selectedCalendar, dirty } = derive();
      if (s.form && s.selected && calendarKey(selectedCalendar) === key) {
        if (s.busy || dirty) return busyEditing();
        closeEditor();
      }
      s.hidden = [...s.hidden, key];
    }
  }
  function toggleAllCalendars() {
    const { allShown, dirty } = derive();
    if (allShown) {
      if (s.form && s.selected) {
        if (s.busy || dirty) return busyEditing();
        closeEditor();
      }
      s.hidden = s.calendars.map(calendarKey);
    } else s.hidden = [];
  }

  function openEditor(event: VisibleCalendarEvent | null, slot?: [string, number, number]) {
    // The last save/delete status would cover the new editor's footer. Keep unrelated notices.
    dismissResult.current?.();
    dismissResult.current = undefined;
    editGeneration.current++;
    s.selected = event;
    s.deleteTarget = null;
    s.sheetError = '';
    s.allDay = Boolean(event?.raw?.start.date);
    s.title = event?.title || '';
    if (event) {
      s.start = s.allDay ? event.raw!.start.date! : dateInput(event.start);
      s.end = s.allDay ? event.raw!.end.date! : dateInput(event.end);
    } else {
      const [day, from] = slot ?? defaultSlot();
      s.start = slotValue(day, from);
      s.end = slotValue(day, slot ? slot[2] : from + 60);
    }
    s.location = event?.location || '';
    s.attendees = event?.attendees.join(', ') || '';
    s.link = event?.meeting_link || '';
    s.description = event?.notes || '';
    s.recurrence = event?.raw?.recurrence?.[0] || '';
    s.scope = 'instance';
    ++seriesRequest.current;
    s.master = null;
    s.loadingSeries = false;
    s.online = false;
    s.sendUpdates = 'all';
    creationKey.current = crypto.randomUUID();
    s.targetKey = calendarKey(derive().defaultTarget);
    s.initialTargetKey = s.targetKey;
    s.initialForm = formValues();
    s.form = true;
    s.sheetVisible = true;
  }
  function resumeEditor() {
    s.sheetVisible = true;
    void tick().then(() => titleInput.current?.focus());
  }
  function closeEditor() {
    ++seriesRequest.current;
    s.form = false;
    s.sheetVisible = false;
    s.selected = null;
    s.deleteTarget = null;
    s.initialForm = null;
  }
  // A click on the calendar behind the panel closes it, unless there is unsaved work.
  function scrimClick() {
    if (s.busy) return;
    if (derive().dirty) return busyEditing();
    closeEditor();
  }
  function dismissEditor() {
    if (s.busy) return;
    s.deleteTarget = null;
    if (derive().dirty) s.sheetVisible = false;
    else closeEditor();
  }

  // Time fields: changing the start keeps the duration; all-day ends are exclusive in
  // storage but shown inclusive, the way people say "from Monday to Wednesday".
  function setStart(next: string) {
    if (!next || Number.isNaN(wall(next))) return;
    const duration = wall(s.end) - wall(s.start);
    s.start = next;
    if (duration > 0) s.end = fromWall(wall(next) + duration, s.allDay);
  }
  const startDate = () => s.start.slice(0, 10);
  const startTime = () => s.start.slice(11, 16);
  const endDate = () => (s.allDay ? fromWall(wall(s.end) - DAY_MS, true) : s.end.slice(0, 10));
  const endTime = () => s.end.slice(11, 16);
  const setStartDate = (value: string) => value && setStart(s.allDay ? value : `${value}T${startTime()}`);
  const setStartTime = (value: string) => value && setStart(`${startDate()}T${value}`);
  function setEndDate(value: string) {
    if (value) s.end = s.allDay ? fromWall(wall(value) + DAY_MS, true) : `${value}T${endTime()}`;
  }
  function setEndTime(value: string) {
    if (value) s.end = `${s.end.slice(0, 10)}T${value}`;
  }
  function setAllDay(on: boolean) {
    if (on === s.allDay) return;
    if (on) {
      const first = s.start.slice(0, 10);
      // A timed event ending after midnight still covers its last day.
      const lastExclusive = wall(s.end.slice(0, 10)) + (s.end.slice(11, 16) === '00:00' ? 0 : DAY_MS);
      s.start = first;
      s.end = fromWall(Math.max(lastExclusive, wall(first) + DAY_MS), true);
    } else {
      const last = fromWall(wall(s.end) - DAY_MS, true);
      s.start = `${s.start}T09:00`;
      s.end = `${last}T10:00`;
    }
    s.allDay = on;
  }

  async function load(cached = false) {
    const ticket = loads.begin(cached);
    const { shown: sources, rangeDays } = derive();
    const from = rangeDays[0];
    try {
      const to = addDays(rangeDays[rangeDays.length - 1], 1);
      // Google is read live (the cache holds a recurring series once, not its occurrences); the
      // 2-second refresh re-reads only local calendars and keeps the last Google read.
      const previous = s.events;
      const parts = await Promise.allSettled(
        sources.map(async (source) =>
          cached && source.provider_id !== 'local'
            ? previous.filter((event) => event.calendar && calendarKey(event.calendar) === calendarKey(source))
            : (await calendarEvents(source, from, to, false)).map((event) => ({ ...event, calendar: source })),
        ),
      );
      if (!loads.accept(ticket)) return;
      const errors: string[] = [];
      s.events = parts.flatMap((part, index) => {
        if (part.status === 'fulfilled') return part.value;
        const source = sources[index];
        errors.push(`${source.name} — ${errorText(part.reason)}`);
        return previous.filter((event) => event.calendar && calendarKey(event.calendar) === calendarKey(source)
          && dateKey(event.start) < to && dateKey(Math.max(event.start, event.end - 1)) >= from);
      });
      if (!cached && errors.length) say(errors.join('\n'), true);
      if (!cached && !errors.length && sources.length === 1 && sources[0].provider_id !== 'local') s.syncedAt = Date.now() / 1000;
    } catch (e) {
      if (!cached) say(errorText(e), true);
    }
  }
  async function choices() {
    const request = ++choicesRequest.current;
    try {
      const result = await loadCalendarChoices();
      if (request !== choicesRequest.current) return;
      assignColors(result.items);
      s.calendars = result.items;
      // A new event opened before the list was there had only this computer to go to.
      if (!s.calendarsLoaded && s.form && !s.selected && s.targetKey === s.initialTargetKey)
        s.targetKey = s.initialTargetKey = calendarKey(derive().defaultTarget);
      s.calendarErrors = result.errors;
      s.calendarsFailed = false;
      return { ...result, request };
    } catch (e) {
      if (request !== choicesRequest.current) return;
      s.calendarsFailed = true;
      say(errorText(e), true);
    } finally {
      if (request === choicesRequest.current) s.calendarsLoaded = true;
    }
  }
  async function connect(id: number) {
    if (s.connectingId !== null) return;
    s.connectingId = id;
    const request = choicesRequest.current;
    try {
      await calendarCall('authorize_calendar', { account_id: String(id) });
      if (request !== choicesRequest.current) return;
      const result = await choices();
      if (!result || result.request !== choicesRequest.current) return;
      const own = result.items.filter((c) => c.account_id === id);
      const failure = result.errors.find((error) => error.account_id === id);
      const checkAccess = tr('Verifica l’accesso a Google Calendar.', 'Check access to Google Calendar.');
      if (failure || !own.length) {
        const needsAccess = ['calendar_consent_required', 'sign_in_required', 'sign_in_expired'].includes(failure?.code ?? '');
        say(failure && !needsAccess ? errorText(failure.message) : checkAccess, true);
        return;
      }
      void syncGoogleCalendars(own).then(({ synced, errors }) => {
        if (result.request !== choicesRequest.current) return;
        if (errors.length) say(errorText(errors[0]), true);
        else if (synced !== own.length) say(checkAccess, true);
        else say(tr('Google Calendar collegato', 'Google Calendar connected'));
        if (synced) void load(true);
      });
    } catch (e) {
      // The person stopped it from the row: nothing went wrong.
      if (request === choicesRequest.current && !s.connectCancelled) say(errorText(e), true);
    } finally {
      s.connectingId = null;
      s.connectCancelled = false;
    }
  }
  // Google may never return to Qamille (the tab was closed, or Google showed an error page): the row stops the wait.
  function cancelConnect() {
    s.connectCancelled = true;
    void cancelGoogle().catch((e) => say(errorText(e), true));
  }
  // When no browser window appeared, the person pastes Google's page into a browser themselves.
  async function copyConsentPage() {
    try {
      const page = await googleSignInPage();
      if (!page) return;
      await navigator.clipboard.writeText(page);
      say(tr('Link copiato: incollalo nella barra degli indirizzi del browser', 'Link copied: paste it into your browser’s address bar'));
    } catch {
      say(tr('Non sono riuscito a copiare il link.', 'Couldn’t copy the link.'), true);
    }
  }
  async function sync() {
    const { hasGoogle, shown } = derive();
    if (!hasGoogle || s.syncing) return;
    s.syncing = true;
    try {
      const result = await syncGoogleCalendars(shown);
      if (result.synced) s.syncedAt = Date.now() / 1000;
      if (result.errors.length) say(errorText(result.errors[0]), true);
      // One that did not sync may have lost Google's permission: its row says so.
      if (result.synced < shown.filter((c) => c.provider_id !== 'local').length) await choices();
      await load();
    } catch (e) {
      say(errorText(e), true);
    } finally {
      s.syncing = false;
    }
  }

  async function selectScope(scope: string) {
    if (s.busy || scope === s.scope) return;
    const request = ++seriesRequest.current;
    const seriesId = s.selected?.raw?.recurringEventId;
    s.scope = scope;
    s.sheetError = '';
    s.master = null;
    s.loadingSeries = scope === 'series' && !!seriesId;
    if (!s.loadingSeries) return;
    try {
      const master = await calendarCall<ProviderEvent>('read_event', {
        ...calendarArgs(derive().selectedCalendar), id: seriesId,
      });
      if (request !== seriesRequest.current) return;
      if (!selectedSeries(scope, seriesId, master))
        throw new Error(tr('Riapri la serie per verificarne la versione.', 'Reopen the series to check its version.'));
      s.master = master;
    } catch (e) {
      if (request === seriesRequest.current) s.sheetError = errorText(e);
    } finally {
      if (request === seriesRequest.current) s.loadingSeries = false;
    }
  }

  // True when the event was saved; false when nothing was sent (invalid times, read-only, a save
  // already running) or the save failed.
  async function save(): Promise<boolean> {
    const { timeError, readOnly, formCalendar } = derive();
    if (s.busy || !formCalendar || timeError || readOnly || needsMaster()) return false;
    const generation = editGeneration.current;
    const event = s.selected;
    const edited = formValues();
    const calendar = { ...formCalendar };
    s.busy = true;
    s.sheetError = '';
    try {
      if (desktop) {
        const baseline = { ...s.initialForm! };
        const displayZone = regionalTimeZone();
        const editScope = s.scope;
        const local = calendar.id === 'local';
        const args: Record<string, unknown> = {
          ...calendarArgs(calendar),
          send_updates: s.sendUpdates,
          ...(event
            ? { id: event.id, expected_revision: event.raw?.revision, scope: editScope }
            : { idempotency_key: creationKey.current }),
        };
        if (calendar.provider_id === 'google' && s.online) args.online = true;
        if (event?.raw) {
          const master = selectedSeries(editScope, event.raw.recurringEventId, s.master);
          if (master) {
            args.id = master.id;
            args.expected_revision = master.revision;
          }
          Object.assign(
            args,
            calendarFormChanges(baseline, edited, local),
            calendarTimeChanges(baseline, edited, event.raw, master, calendar.time_zone || displayZone, displayZone),
          );
        } else {
          Object.assign(args, {
            title: edited.title,
            start: eventDateTime(edited.start, edited.allDay),
            end: eventDateTime(edited.end, edited.allDay),
            all_day: edited.allDay,
            time_zone: regionalTimeZone(),
            location: edited.location,
            description: edited.description,
            attendees: edited.attendees
              .split(',')
              .map((part) => part.trim())
              .filter(Boolean),
            ...(local ? { meeting_link: edited.link || null } : edited.recurrence ? { recurrence: [edited.recurrence] } : {}),
          });
        }
        await calendarCall(event ? 'update_event' : 'create_event', args);
      } else
        await call('save_event', {
          event: {
            id: Number(event?.id) || 0,
            title: edited.title,
            start: parseLocalDateTime(edited.start),
            end: parseLocalDateTime(edited.end),
            location: edited.location,
            attendees: edited.attendees
              .split(',')
              .map((part) => part.trim())
              .filter(Boolean),
            meeting_link: edited.link || null,
            conference: '',
            rsvp: event?.rsvp || 'None',
            notes: edited.description,
            color: [65, 106, 219],
          },
        });
      if (generation === editGeneration.current) closeEditor();
      // Show the calendar the new event went to, so it never seems to vanish.
      if (!event && s.hidden.includes(calendarKey(calendar))) s.hidden = s.hidden.filter((k) => k !== calendarKey(calendar));
      else await load();
      if (!s.form) dismissResult.current = say(tr('Evento salvato', 'Event saved'));
      return true;
    } catch (e) {
      s.sheetError = errorText(e);
      return false;
    } finally {
      s.busy = false;
    }
  }
  // Event drafts stay in memory while navigating. Only an explicit save can create an event or send invitations.
  useDirtyCloseGuard(
    'calendar-event',
    Boolean(D.dirty || s.busy),
    () => {
      resume?.();
      resumeEditor();
      busyEditing();
    },
    async () => false,
  );

  function askDelete() {
    const event = s.selected;
    const { selectedCalendar, readOnly } = derive();
    if (!event || s.busy || readOnly || needsMaster()) return;
    const master = selectedSeries(s.scope, event.raw?.recurringEventId, s.master);
    s.deleteTarget = {
      id: master?.id ?? event.id,
      title: (master?.summary ?? master?.title ?? event.title).trim(),
      revision: master?.revision ?? event.raw?.revision,
      calendar: { ...selectedCalendar },
      scope: s.scope,
      updates: s.sendUpdates,
    };
  }

  async function remove() {
    const target = s.deleteTarget;
    if (!target || s.busy) return;
    const { calendar, scope, updates } = target;
    s.busy = true;
    try {
      if (desktop) {
        await calendarCall('delete_event', {
          ...calendarArgs(calendar),
          id: target.id,
          expected_revision: target.revision,
          scope,
          send_updates: updates,
        });
      } else await call('delete_event', { id: Number(target.id) });
      closeEditor();
      await load();
      // The sheet gave the focus back to the event it came from, which is gone now: take it to the
      // calendar's own action instead of <body>.
      await tick();
      if (document.activeElement === document.body) newEventButton.current?.focus();
      if (!s.form) dismissResult.current = say(tr('Evento eliminato', 'Event deleted'));
    } catch (e) {
      s.sheetError = errorText(e);
    } finally {
      s.busy = false;
      s.deleteTarget = null;
    }
  }

  // Remember the view, the hidden calendars and the colours.
  const savedView = JSON.stringify({ view: s.view, hidden: s.hidden, colors: s.colorIndex });
  useEffect(() => {
    savePreference('calendar-view', savedView);
  }, [savedView]);

  // Read the events again when the calendars, the hidden ones or the range on screen change.
  // `s.hidden` and `s.calendars` change identity only when they are replaced, as in the Svelte effect.
  useEffect(() => {
    if (active) void load();
    else s.deleteTarget = null;
  }, [active, s.hidden, s.calendars, rangeDays[0], rangeDays[rangeDays.length - 1], s.regionalRevision, todayKey]);

  useEffect(() => {
    if (!active) return;
    let live = true;
    s.now = Date.now();
    if (desktop) {
      void choices();
      void call<{ accounts: Account[] }>('workspace_snapshot')
        .then((snapshot) => {
          if (!live) return;
          s.accounts = snapshot.accounts.filter((a) => a.kind === 'Gmail' && (!a.provider_id || a.provider_id === 'gmail'));
        })
        .catch((e) => { if (live) say(errorText(e), true); });
    }
    const poll = window.setInterval(() => {
      if (!s.sheetVisible && !s.syncing && s.connectingId === null && document.visibilityState === 'visible') void load(true);
    }, 2000);
    const clock = window.setInterval(() => (s.now = Date.now()), 30_000);
    const changed = () => s.regionalRevision++;
    window.addEventListener('regionalchange', changed);
    return () => {
      live = false;
      ++choicesRequest.current;
      window.clearInterval(poll);
      window.clearInterval(clock);
      window.removeEventListener('regionalchange', changed);
    };
  }, [active]);

  // The calendars are the sidebar's rows here, where the mail has its folders: a press shows or hides one.
  const calendarEntry = (choice: CalendarChoice): SidebarEntry => ({
    id: calendarKey(choice),
    label: rowName(choice),
    dot: colorOf(choice),
    pressed: !s.hidden.includes(calendarKey(choice)),
    description: choice.writable ? undefined : tr('Sola lettura', 'Read-only'),
    onSelect: () => toggleCalendar(choice),
  });
  // An account without its calendars yet has one row: what it needs next.
  function accountEntries(group: (typeof accountGroups)[number]): SidebarEntry[] {
    switch (group.state) {
      case 'ready':
        return group.items.map(calendarEntry);
      case 'loading':
        return [];
      case 'connecting':
        return [
          {
            id: 'connect',
            label: tr('Collegamento…', 'Connecting…'),
            icon: 'link',
            description: tr('Concedi l’accesso nel browser, o premi qui per annullare', 'Allow access in the browser, or press here to cancel'),
            onSelect: cancelConnect,
          },
          {
            id: 'copy-link',
            label: tr('Copia il link di Google', 'Copy the Google link'),
            icon: 'copy',
            description: tr('Se il browser non si è aperto, incollalo lì', 'If no browser opened, paste it there'),
            onSelect: () => void copyConsentPage(),
          },
        ];
      case 'consent':
        return [
          {
            id: 'connect',
            label: tr('Collega Google Calendar', 'Connect Google Calendar'),
            icon: 'link',
            description: tr('Non ancora collegato a questo account', 'Not connected to this account yet'),
            onSelect: () => void connect(group.id),
          },
        ];
      case 'expired':
        return [
          {
            id: 'connect',
            label: tr('Ricollega Google Calendar', 'Reconnect Google Calendar'),
            icon: 'link',
            description: tr('Il permesso di Google è scaduto o è stato revocato', 'Google’s permission expired or was revoked'),
            onSelect: () => void connect(group.id),
          },
        ];
      case 'signin':
        return openSettings
          ? [
              {
                id: 'signin',
                label: tr('Apri impostazioni account', 'Open account settings'),
                icon: 'settings',
                description: tr('Serve l’accesso con Google', 'Needs Google sign-in'),
                onSelect: openSettings,
              },
            ]
          : [];
      case 'error':
        return [
          {
            id: 'retry',
            label: tr('Riprova', 'Try again'),
            icon: 'refresh',
            description: group.error ? errorText(group.error.message) : tr('Impossibile caricare i calendari.', 'Couldn’t load calendars.'),
            onSelect: () => void choices(),
          },
        ];
    }
  }
  const sidebarSections: SidebarSection[] = [
    ...(desktop
      ? [
          {
            id: 'all',
            className: 'calendar-list',
            entries: [
              { id: 'all', label: tr('Tutti i calendari', 'All calendars'), icon: 'calendar', pressed: allShown, onSelect: toggleAllCalendars },
            ],
          },
        ]
      : []),
    { id: 'local', label: tr('Su questo computer', 'On this computer'), className: 'calendar-list', entries: localCalendars.map(calendarEntry) },
    ...accountGroups.map((group) => ({ id: `account-${group.id}`, label: group.email, className: 'calendar-list', entries: accountEntries(group) })),
    ...(desktop && s.calendarsLoaded && !accountGroups.length && openSettings
      ? [
          {
            id: 'google',
            label: 'Google Calendar',
            className: 'calendar-list',
            entries: [
              {
                id: 'add',
                label: tr('Aggiungi account', 'Add account'),
                icon: 'plus',
                description: tr('Per vedere qui i suoi calendari', 'To see its calendars here'),
                onSelect: openSettings,
              },
            ],
          },
        ]
      : []),
    ...(looseErrors.length
      ? [
          {
            id: 'errors',
            label: tr('Impossibile caricare i calendari.', 'Couldn’t load calendars.'),
            className: 'calendar-list',
            entries: [
              {
                id: 'retry',
                label: tr('Riprova', 'Try again'),
                icon: 'refresh',
                description: looseErrors.map((error) => errorText(error.message)).join(' · '),
                onSelect: () => void choices(),
              },
            ],
          },
        ]
      : []),
  ];
  useViewSidebar(sidebarSections, active);
  if (!active) return null;

  // The events as Sigrid's Schedule reads them, and the new event being written where it will go: it moves with its
  // times and takes its title as it is typed.
  const untitled = tr('(Senza titolo)', '(No title)');
  const scheduled: ScheduleItem<VisibleCalendarEvent>[] = s.events.map((event) =>
    scheduleItem(event, eventKey(event), colorOf(event.calendar), untitled, (seconds) => dateInput(seconds)),
  );
  if (s.form && !s.selected && !timeError && s.start)
    scheduled.push({
      id: DRAFT,
      title: s.title.trim() || tr('Nuovo evento', 'New event'),
      start: s.start,
      end: s.allDay ? addDays(s.end, -1) : s.end,
      allDay: s.allDay,
      color: colorOf(formCalendar),
    });
  // An empty slot of a day's hours starts an event there; a day of the month or of the all-day band, at nine.
  function selectSlot(slot: ScheduleSlot) {
    if (slot.startTime && slot.endTime) requestSlot(slot.date, clockMinutes(slot.startTime), clockMinutes(slot.endTime));
    else requestSlot(slot.date, 9 * 60, 10 * 60);
  }
  const selected = s.selected;
  const deleteName = s.deleteTarget?.title || tr('Evento', 'Event');
  const deleteScope = s.deleteTarget?.scope;
  const deletePrompt = deleteScope === 'series'
    ? {
        title: tr(`Eliminare tutta la serie «${deleteName}»?`, `Delete the entire series “${deleteName}”?`),
        description: tr('Verranno eliminati tutti gli eventi della serie. Non si può annullare.', 'Every occurrence in the series will be removed. This cannot be undone.'),
      }
    : deleteScope === 'following'
      ? {
          title: tr(`Eliminare «${deleteName}» da questo evento in poi?`, `Delete this and following occurrences of “${deleteName}”?`),
          description: tr('Verranno eliminati questo evento e tutti i successivi. Non si può annullare.', 'This occurrence and all later ones will be removed. This cannot be undone.'),
        }
      : {
          title: tr(`Eliminare «${deleteName}»?`, `Delete “${deleteName}”?`),
          description: tr('Verrà eliminato solo questo evento. Non si può annullare.', 'Only this event will be removed. This cannot be undone.'),
        };

  return (
    <Column as="section" fill aria-labelledby="calendar-page-title">
      <h1 id="calendar-page-title" className="sr-only">
        {folderLabel('Calendar')}
      </h1>
      <Schedule
        aria-label={folderLabel('Calendar')}
        events={scheduled}
        views={VIEWS}
        view={s.view}
        onViewChange={(view: ScheduleView) => (s.view = view as View)}
        date={s.date}
        onDateChange={(date) => (s.date = date)}
        today={todayKey}
        nowMinutes={nowMinute}
        locale={regionalLocale()}
        weekStart={weekStartDay()}
        // Three hours before now on today's grid; the working morning on the other days.
        scrollToHour={rangeDays.includes(todayKey) ? Math.max(0, Math.floor(nowMinute / 60) - 3) : 8}
        selectedEventId={s.form ? (selected ? eventKey(selected) : DRAFT) : null}
        onEventSelect={(item) => (item.source ? requestEvent(item.source) : resumeEditor())}
        onSlotSelect={selectSlot}
        actions={
          <>
            {hasGoogle && (
              <Button
                variant="icon"
                aria-label={tr('Sincronizza i calendari visibili', 'Sync visible calendars')}
                tip={
                  s.syncedAt
                    ? `${tr('Aggiornato alle', 'Updated at')} ${formatDateTime(s.syncedAt, { hour: '2-digit', minute: '2-digit' })}`
                    : undefined
                }
                loading={s.syncing}
                onClick={() => void sync()}
              >
                <Icon name="refresh" size={16} />
              </Button>
            )}
            <Button variant="primary" ref={newEventButton} onClick={newEvent} aria-disabled={s.busy || undefined}>
              <Icon name="plus" size={16} />
              {s.form && !s.sheetVisible ? tr('Riprendi la bozza', 'Resume event draft') : tr('Nuovo evento', 'New event')}
            </Button>
          </>
        }
      />

      {s.form && s.sheetVisible && (
        <SidePanel
          // Another event opened by keyboard while the sheet shows one is a new opening: Esc goes back to
          // that event, not to the first one.
          key={s.selected ? eventKey(s.selected) : 'new'}
          narrow
          data-sheet="event"
          aria-labelledby="event-editor-title"
          onOpen={() => (readOnly || s.busy ? closeEventButton.current : titleInput.current)?.focus()}
          onClose={dismissEditor}
          onScrim={scrimClick}
        >
          <SheetHeader>
            <SheetBar
              end={
                <Button ref={closeEventButton} type="button" variant="icon" aria-label={tr('Chiudi', 'Close')} tip={tr('Chiudi', 'Close')} onClick={dismissEditor} aria-disabled={s.busy || undefined}>
                  <Icon name="close" size={16} />
                </Button>
              }
            >
              <Heading level={2} size="card" id="event-editor-title">
                {selected ? tr('Modifica evento', 'Edit event') : tr('Nuovo evento', 'New event')}
              </Heading>
            </SheetBar>
          </SheetHeader>
          <SheetBody>
            <form
              id={formId}
              onSubmit={(e) => {
                e.preventDefault();
                void save();
              }}
            >
              <fieldset disabled={readOnly || s.busy}>
              <Column gap="lg">
                <FormField label={tr('Titolo', 'Title')} required>
                <Input
                  ref={titleInput}
                  value={s.title}
                  onChange={(e) => (s.title = e.target.value)}
                  required
                  placeholder={tr('Aggiungi un titolo', 'Add a title')}
                />
                </FormField>
                {readOnly && (
                  <Note announce={false} title={tr('Questo calendario è in sola lettura.', 'This calendar is read-only.')} />
                )}

                <FieldGroup label={tr('Data e ora', 'Date and time')} variant="quiet">
                  {!formCalendar && (
                    <Note tone="error" title={tr(
                      'Il calendario scelto non è disponibile. Scegli un altro calendario per salvare.',
                      'The selected calendar is unavailable. Choose another calendar to save.',
                    )} />
                  )}
                  {!formCalendar || (!selected && writableCalendars.length > 1) ? (
                    <FieldRow label={tr('Calendario', 'Calendar')}>
                      <Select
                        value={formCalendar ? s.targetKey : ''}
                        placeholder={tr('Scegli un calendario', 'Choose a calendar')}
                        onChange={(value) => (s.targetKey = value)}
                        items={calendarItems}
                        aria-label={tr('Calendario', 'Calendar')}
                      />
                    </FieldRow>
                  ) : (
                    <Text variant="note">{tr('Calendario', 'Calendar')} · {formCalendar.name}</Text>
                  )}

                  {/* Each end of the event is one row: its day and, beside it, its time. */}
                  <FieldRow
                    label={tr('Inizio', 'Start')}
                    end={
                      s.allDay ? undefined : (
                        <Input
                          type="time"
                          short="xs"
                          aria-label={tr('Ora di inizio', 'Start time')}
                          required
                          value={startTime()}
                          onChange={(e) => setStartTime(e.target.value)}
                        />
                      )
                    }
                  >
                    <DateField
                      value={startDate()}
                      onChange={setStartDate}
                      aria-label={tr('Data di inizio', 'Start date')}
                      locale={dateLocale}
                      translations={calendarWords}
                    />
                  </FieldRow>
                  <FieldRow
                    label={tr('Fine', 'End')}
                    end={
                      s.allDay ? undefined : (
                        <Input
                          type="time"
                          short="xs"
                          aria-label={tr('Ora di fine', 'End time')}
                          required
                          value={endTime()}
                          onChange={(e) => setEndTime(e.target.value)}
                        />
                      )
                    }
                  >
                    <DateField
                      value={endDate()}
                      onChange={setEndDate}
                      aria-label={tr('Data di fine', 'End date')}
                      locale={dateLocale}
                      translations={calendarWords}
                    />
                  </FieldRow>
                  <Cluster justify="between" gap="sm">
                    {desktop && (
                        <Checkbox checked={s.allDay} onChange={setAllDay}>
                          {tr('Tutto il giorno', 'All day')}
                        </Checkbox>
                    )}
                    {timeError ? (
                      <Note tone="error" title={tr('La fine deve essere dopo l’inizio', 'End must be after start')} />
                    ) : (
                      <Text variant="muted">{durationLabel}</Text>
                    )}
                  </Cluster>

                  {formGoogle && !isInstance && (
                    <FieldRow label={tr('Ripeti', 'Repeat')}>
                      <Select
                        value={s.recurrence || NO_REPEAT}
                        onChange={(value) => (s.recurrence = value === NO_REPEAT ? '' : value)}
                        items={recurrenceItems}
                        aria-label={tr('Ripeti', 'Repeat')}
                      />
                    </FieldRow>
                  )}
                </FieldGroup>

                <FieldGroup label={tr('Dettagli', 'Details')} variant="quiet">
                  <FieldRow label={tr('Luogo', 'Location')}>
                  <Input
                    value={s.location}
                    onChange={(e) => (s.location = e.target.value)}
                    placeholder={tr('Aggiungi un luogo', 'Add a location')}
                  />
                  </FieldRow>
                  <FieldRow label={tr('Invitati', 'Guests')} help={tr('Separa gli indirizzi con una virgola.', 'Separate addresses with a comma.')} layout="stack">
                  <Input
                    value={s.attendees}
                    onChange={(e) => (s.attendees = e.target.value)}
                    placeholder={tr('nome@esempio.it, …', 'name@example.com, …')}
                  />
                  </FieldRow>

                  {formLocal ? (
                    <FieldRow label={tr('Meeting', 'Meeting')}>
                      <Input
                        value={s.link}
                        onChange={(e) => (s.link = e.target.value)}
                        type="url"
                        placeholder="https://…"
                      />
                    </FieldRow>
                  ) : formGoogle && !selected?.meeting_link ? (
                        <Checkbox checked={s.online} onChange={(value) => (s.online = value)}>
                          {tr('Aggiungi videochiamata Google Meet', 'Add Google Meet video call')}
                        </Checkbox>
                  ) : null}
                  {selected?.meeting_link && (
                    <Cluster gap="sm">
                      <Button
                        type="button"
                        variant="secondary"
                        onClick={() => call('open_link', { url: selected.meeting_link }).catch((e) => say(errorText(e), true))}
                      >
                        <Icon name="link" size={14} />
                        {tr('Partecipa', 'Join')}
                      </Button>
                      {desktop && (
                          <Button
                            type="button"
                            variant="secondary"
                                onClick={() =>
                              call('event_join_record', {
                                url: selected.meeting_link,
                                key: `event:${selected.calendar ? calendarKey(selected.calendar) : ''}:${selected.id}:${selected.start}:${crypto.randomUUID()}`,
                                title: selected.title,
                                eventId: formLocal ? Number(selected.id) || null : null,
                                // A Google event has no numeric local id: the backend finds its local copy.
                                accountId: formLocal ? null : (selected.calendar?.account_id ?? null),
                                googleEventId: formLocal ? null : (selected.raw?.id ?? null),
                              }).then(
                                () => say(tr('Registrazione avviata', 'Recording started')),
                                (e) => say(errorText(e), true),
                              )
                            }
                          >
                            <Icon name="link" size={14} />
                            {tr('Partecipa e registra', 'Join and record')}
                          </Button>
                      )}
                    </Cluster>
                  )}

                  {formGoogle && (guestCount || selected?.attendees.length) ? (
                    <FieldRow label={tr('Avvisa', 'Notify')}>
                      <Select
                        value={s.sendUpdates}
                        onChange={(value) => (s.sendUpdates = value)}
                        items={updateItems}
                        aria-label={tr('Avvisa', 'Notify')}
                      />
                    </FieldRow>
                  ) : null}

                  <FieldRow label={tr('Note', 'Notes')} layout="stack">
                  <Textarea
                    rows={4}
                    value={s.description}
                    onChange={(e) => (s.description = e.target.value)}
                    placeholder={tr('Aggiungi una descrizione', 'Add a description')}
                  ></Textarea>
                  </FieldRow>
                </FieldGroup>
              </Column>
              </fieldset>
            </form>
          </SheetBody>
          <SheetFooter>
            {s.sheetError && <Note tone="error" title={s.sheetError} />}
            {isRecurring && !readOnly && (
              <FieldRow label={tr('Applica a', 'Apply to')}>
                <Select value={s.scope} onChange={(value) => void selectScope(value)} items={scopeItems} aria-label={tr('Applica a', 'Apply to')} disabled={s.busy} />
              </FieldRow>
            )}
            {s.loadingSeries && <Text role="status">{tr('Lettura della serie…', 'Loading series…')}</Text>}
            {s.master && <Text role="status">{tr('Serie', 'Series')} · {s.master.summary || s.master.title || s.master.id}</Text>}
            <Cluster justify="between">
              <Cluster>
                {selected && !readOnly && (
                  <Button type="button" variant="text" disabled={s.busy || needsMaster()} onClick={askDelete}>
                    <Icon name="trash" size={14} />
                    {tr('Elimina', 'Delete')}
                  </Button>
                )}
              </Cluster>
              <Cluster>
                <Button type="button" variant="secondary" onClick={closeEditor} disabled={s.busy}>
                  {D.dirty ? tr('Scarta modifiche', 'Discard changes') : readOnly ? tr('Chiudi', 'Close') : tr('Annulla', 'Cancel')}
                </Button>
                {!readOnly && (
                  <Button type="submit" form={formId} variant="primary" disabled={s.busy || !formCalendar || timeError || needsMaster()}>
                    {s.busy ? tr('Salvataggio…', 'Saving…') : tr('Salva', 'Save')}
                  </Button>
                )}
              </Cluster>
            </Cluster>
          </SheetFooter>
        </SidePanel>
      )}
      <ConfirmDialog
        open={s.sheetVisible && s.deleteTarget !== null}
        onOpenChange={(open) => {
          if (!open) s.deleteTarget = null;
        }}
        title={deletePrompt.title}
        description={deletePrompt.description}
        confirmLabel={tr('Elimina', 'Delete')}
        cancelLabel={tr('Annulla', 'Cancel')}
        busy={s.busy}
        onConfirm={() => void remove()}
      />
    </Column>
  );
}
