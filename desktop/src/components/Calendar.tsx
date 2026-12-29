import { useEffect, useId, useRef, useState } from 'react';
import { calendarWords as dateWords } from '../lib/calendar-words';
import ConfirmDialog from '../ui/ConfirmDialog';
import SidePanel, { SheetBar, SheetBody, SheetFooter, SheetHeader } from '../ui/SidePanel';
import Button from '../ui/Button';
import { FieldGroup, FieldRow, FormField, SettingRow } from '../ui/Field';
import { Cluster, Column, Heading, Text, ToggleGroup, ToggleGroupItem } from '../ui/Layout';
import Note from '../ui/Note';
import { Schedule, monthWeeks, weekDays, type ScheduleSlot, type ScheduleView } from '../ui/Schedule';
import Select from '../ui/Select';
import Checkbox from '../ui/Checkbox';
import Switch from '../ui/Switch';
import DateField from '../ui/DateField';
import Icon from '../ui/Icon';
import { COLORS } from '../ui/colors';
import { call, desktop, errorText } from '../lib/api';
import { cancelGoogle, googleSignInPage } from '../lib/google-sign-in';
import {
  ACCESS_CODES,
  UNREACHABLE_CODES,
  calendarArgs,
  calendarCall,
  calendarEvents,
  calendarKey,
  errorCode,
  eventDateTime,
  eventKey,
  loadCalendarChoices,
  localCalendar,
  syncGoogleCalendars,
  visibleEvent,
  type CalendarChoice,
  type CalendarListError,
  type ProviderEvent,
  type VisibleCalendarEvent,
} from '../lib/calendar';
import { LoadGate } from '../lib/load-gate';
import { noticeTopic, type NoticeTopic } from '../lib/notice-topic';
import {
  calendarFormChanges,
  calendarTimeChanges,
  guestAddresses,
  invitationAnswer,
  recurrenceRule,
  selectedSeries,
  timedSpan,
  type CalendarForm,
} from '../lib/calendar-edit';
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
import { accountLabel } from '../lib/account-groups';
import { registerCloseGuard } from '../lib/window-close';
import { useViewSidebar, type SidebarEntry, type SidebarSection } from '../lib/view-sidebar';
import { Input, Textarea } from '../ui/Input';
import type { NoticeAction } from '../ui/Toaster';

export type CalendarProps = {
  active?: boolean;
  notify: (message: string, error?: boolean, actions?: NoticeAction[], topic?: NoticeTopic) => (() => void) | undefined;
  openSettings?: () => void;
  resume?: () => void;
};

type Account = { id: number; name?: string; email: string; kind: string; provider_id?: string };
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
/** A change on its way to its calendar: the panel is closed and the grid already shows it. */
type CalendarWrite = {
  key: string;
  calendar: CalendarChoice;
  /** The event it changes or removes, or whose series it does. */
  id?: string;
  /** What the grid shows in its place until the calendar answers. */
  shown?: VisibleCalendarEvent;
  /** Ends with the error, or with nothing. It never rejects. */
  done: Promise<unknown>;
};
/** What needs no network answers sooner than this, a guest's wrong address too: the panel is still open to say so. */
const ANSWER_MS = 150;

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
  const say = (message: string, error?: boolean, actions?: NoticeAction[]) => notifyRef.current(message, error, actions);
  /** What Google answered to a reading: when it cannot be reached, one notice says it for the mail and the contacts too. */
  const sayFailure = (error: unknown) => notifyRef.current(errorText(error), true, [], noticeTopic(error));
  const activeRef = useRef(active);
  activeRef.current = active;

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
      // Google did not answer the last read, or refused it: its calendars show what the last sync saved.
      stale: '' as '' | 'unreachable' | 'access',
      // Event editor
      form: false,
      sheetVisible: false,
      /** «Salva» was pressed and the panel is still open (`ANSWER_MS`). */
      busy: false,
      /** An answer to an invitation is on its way. */
      answering: false,
      writes: [] as CalendarWrite[],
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
  const seriesRequest = useRef(0);
  const choicesRequest = useRef(0);
  const accessLost = useRef(false);
  // The hours of the open event, kept while it is switched to all day.
  const hours = useRef<{ start: string; end: string } | undefined>(undefined);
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
    // Google keeps a guest's change on the guest's own copy, and may lose it at the organiser's next one.
    const organizer = s.selected?.raw?.organizer;
    const guest = Boolean(organizer && !organizer.self && !s.selected?.raw?.guestsCanModify);
    const locked = readOnly || guest;
    const isInstance = Boolean(s.selected?.raw?.recurringEventId);
    const isRecurring = isInstance || Boolean(s.selected?.raw?.recurrence?.length);
    const dirty = s.form && s.initialForm !== null && !guest && (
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
      guest,
      locked,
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
    guest,
    locked,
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
  const guestCount = guestAddresses(s.attendees).length;
  // A rule outside the list stays among the choices, also after another one is picked.
  const savedRule = s.initialForm?.recurrence;
  const recurrenceItems = [
    ...RECURRENCE.map(([value, it, en]) => ({ value: value || NO_REPEAT, label: tr(it, en) })),
    ...(savedRule && !RECURRENCE.some(([value]) => value === savedRule)
      ? [{ value: savedRule, label: tr('Personalizzata', 'Custom') }]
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
      const account = s.accounts.find((a) => a.id === id);
      const name = account ? accountLabel(account, s.accounts) : `Google · ${id}`;
      const items = s.calendars.filter((c) => c.account_id === id);
      const error = s.calendarErrors.find((e) => e.account_id === id);
      const state: AccountState =
        s.connectingId === id
          ? 'connecting'
          : error?.code === 'sign_in_required'
            ? 'signin'
            // Calendars already read once: the permission was there, and ended.
            : error?.code === 'sign_in_expired' || (error?.code === 'calendar_consent_required' && items.length)
              ? 'expired'
            : items.length
              ? 'ready'
              : (error && error.code !== 'calendar_consent_required') || s.calendarsFailed
                ? 'error'
                : s.calendarsLoaded
                  ? 'consent'
                  : 'loading';
      return { id, name, items, error, state };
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
  // Said in the panel, beside the buttons it asks for: a notice would lie over them, and stay after the answer.
  function busyEditing() {
    s.sheetError = tr('Salva o annulla prima le modifiche all’evento aperto.', 'Save or discard the open event first.');
    if (!s.sheetVisible) resumeEditor();
  }
  function requestSlot(slot: { start: string; end: string; allDay: boolean }) {
    if (s.busy) return;
    if (s.form && !s.selected) {
      // A draft is open: move it instead of starting over, so typed details stay.
      s.allDay = slot.allDay;
      s.start = slot.start;
      s.end = slot.end;
      resumeEditor();
      return;
    }
    if (s.form && derive().dirty) return busyEditing();
    openEditor(null, slot);
  }
  // An event whose change is on its way opens, or moves again, once its calendar has answered with its new revision.
  function whenSaved(event: VisibleCalendarEvent, then: (saved: VisibleCalendarEvent) => void): boolean {
    const write = s.writes.find((one) => one.shown && eventKey(one.shown) === eventKey(event));
    if (!write) return false;
    void write.done.then((error) => {
      if (error) return;
      const saved = write.id !== undefined && s.events.find((one) => isEvent(one, write.id!, write.calendar));
      if (saved && !s.form) then(saved);
    });
    return true;
  }
  function requestEvent(event: VisibleCalendarEvent) {
    if (s.busy || whenSaved(event, requestEvent)) return;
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

  const eventForm = (event: VisibleCalendarEvent): CalendarForm => {
    const allDay = Boolean(event.raw?.start.date);
    return {
      title: event.title || '',
      start: allDay ? event.raw!.start.date! : dateInput(event.start),
      end: allDay ? event.raw!.end.date! : dateInput(event.end),
      allDay,
      location: event.location || '',
      description: event.notes || '',
      attendees: event.attendees.join(', '),
      recurrence: recurrenceRule(event.raw?.recurrence),
      // The field holds the event's own link, not one found in its place or notes.
      link: (event.raw ? event.raw.hangoutLink : event.meeting_link) || '',
    };
  };
  function openEditor(event: VisibleCalendarEvent | null, slot?: { start: string; end: string; allDay: boolean }) {
    // The last save/delete status would cover the new editor's footer. Keep unrelated notices.
    dismissResult.current?.();
    dismissResult.current = undefined;
    s.selected = event;
    s.deleteTarget = null;
    s.sheetError = '';
    hours.current = undefined;
    const [day, from] = defaultSlot();
    const { start, end, allDay } = slot ?? { start: slotValue(day, from), end: slotValue(day, from + 60), allDay: false };
    Object.assign(s, event ? eventForm(event)
      : { title: '', start, end, allDay, location: '', description: '', attendees: '', recurrence: '', link: '' } satisfies CalendarForm);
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
  /** The open event with all that was written in it, to put back in the panel if its calendar refuses it. */
  const draft = () => ({
    ...formValues(),
    selected: s.selected,
    scope: s.scope,
    master: s.master,
    online: s.online,
    sendUpdates: s.sendUpdates,
    targetKey: s.targetKey,
    initialTargetKey: s.initialTargetKey,
    initialForm: s.initialForm,
    creationKey: creationKey.current,
  });
  // A refused change comes back as it was written. Over another open event, or from another page, a notice offers it.
  async function giveBack(kept: ReturnType<typeof draft>, error: unknown, asked = false) {
    const offer = () =>
      say(`${kept.title.trim() || tr('Evento', 'Event')}: ${errorText(error)}`, true, [
        { label: tr('Riapri l’evento', 'Reopen the event'), run: () => (resume?.(), void giveBack(kept, error, true)) },
      ]);
    if (s.form && (!asked || derive().dirty)) {
      if (!asked) return void offer();
      busyEditing();
      // The notice just pressed is still closing.
      return void tick().then(offer);
    }
    const { creationKey: key, ...form } = kept;
    ++seriesRequest.current;
    creationKey.current = key;
    Object.assign(s, form, { deleteTarget: null, loadingSeries: false, form: true, sheetVisible: true });
    await refused(error);
    if (!activeRef.current && s.form)
      say(`${kept.title.trim() || tr('Evento', 'Event')}: ${s.sheetError}`, true, [
        { label: tr('Riapri l’evento', 'Reopen the event'), run: () => (resume?.(), resumeEditor()) },
      ]);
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
      hours.current = { start: startTime(), end: endTime() };
      const first = s.start.slice(0, 10);
      // A timed event ending after midnight still covers its last day.
      const lastExclusive = wall(s.end.slice(0, 10)) + (s.end.slice(11, 16) === '00:00' ? 0 : DAY_MS);
      s.start = first;
      s.end = fromWall(Math.max(lastExclusive, wall(first) + DAY_MS), true);
    } else {
      const span = timedSpan(s.start, s.end, hours.current);
      s.start = span.start;
      s.end = span.end;
    }
    s.allDay = on;
  }

  // A quiet read runs by itself, so its failure is not a notice.
  async function load(cached = false, quiet = false) {
    const ticket = loads.begin(cached);
    const { shown: sources, rangeDays } = derive();
    const from = rangeDays[0];
    try {
      const to = addDays(rangeDays[rangeDays.length - 1], 1);
      // Google is read live, or from the last sync when it cannot be reached or refuses the access; the
      // 2-second refresh re-reads only local calendars and keeps the last Google read.
      const previous = s.events;
      // Known to be refused: Google is asked again when the list of the calendars is.
      const denied = new Set(s.calendarErrors.filter((e) => ACCESS_CODES.includes(errorCode(e))).map((e) => e.account_id));
      let unreachable = false;
      let lost = false;
      const parts = await Promise.allSettled(
        sources.map(async (source): Promise<VisibleCalendarEvent[]> => {
          if (cached && source.provider_id !== 'local')
            return previous.filter((event) => event.calendar && calendarKey(event.calendar) === calendarKey(source));
          const read = async (saved: boolean) =>
            (await calendarEvents(source, from, to, saved)).map((event) => ({ ...event, calendar: source }));
          if (source.provider_id !== 'local' && denied.has(source.account_id)) return read(true);
          try {
            return await read(false);
          } catch (error) {
            const refused = ACCESS_CODES.includes(errorCode(error));
            if (source.provider_id === 'local' || !(refused || UNREACHABLE_CODES.includes(errorCode(error)))) throw error;
            if (refused) lost = true;
            const saved = await read(true).catch(() => {
              throw error;
            });
            unreachable ||= !refused;
            return saved;
          }
        }),
      );
      if (!loads.accept(ticket)) return;
      const errors: string[] = [];
      s.events = parts.flatMap((part, index) => {
        if (part.status === 'fulfilled') return part.value;
        const source = sources[index];
        // An access that ended is the account's, not one calendar's: its row and the note above the calendar say it.
        if (!ACCESS_CODES.includes(errorCode(part.reason))) errors.push(`${source.name} — ${errorText(part.reason)}`);
        return previous.filter((event) => event.calendar && calendarKey(event.calendar) === calendarKey(source)
          && dateKey(event.start) < to && dateKey(Math.max(event.start, event.end - 1)) >= from);
      });
      if (!cached) {
        s.stale = lost || sources.some((source) => source.provider_id !== 'local' && denied.has(source.account_id)) ? 'access' : unreachable ? 'unreachable' : '';
        // Its account's row must offer to connect again; asked once per loss, because new calendars start a new read.
        if (lost && !accessLost.current) void choices();
        accessLost.current = lost;
      }
      if (!cached && !quiet && errors.length) say([...new Set(errors)].join('\n'), true);
      if (!cached && !errors.length && !s.stale && sources.length === 1 && sources[0].provider_id !== 'local') s.syncedAt = Date.now() / 1000;
    } catch (e) {
      if (!cached && !quiet) sayFailure(e);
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
      sayFailure(e);
    } finally {
      if (request === choicesRequest.current) s.calendarsLoaded = true;
    }
  }
  async function connect(id: number) {
    if (s.connectingId !== null) return;
    s.connectingId = id;
    try {
      await calendarCall('authorize_calendar', { account_id: String(id) });
      const result = await choices();
      if (!result || result.request !== choicesRequest.current) return;
      const own = result.items.filter((c) => c.account_id === id);
      const failure = result.errors.find((error) => error.account_id === id);
      const checkAccess = tr('Verifica l’accesso a Google Calendar.', 'Check access to Google Calendar.');
      if (failure || !own.length) {
        const needsAccess = ACCESS_CODES.includes(errorCode(failure));
        if (failure && !needsAccess) sayFailure(failure);
        else say(checkAccess, true);
        return;
      }
      void syncGoogleCalendars(own).then(({ synced, errors }) => {
        if (result.request !== choicesRequest.current) return;
        if (errors.length) sayFailure(errors[0]);
        else if (synced !== own.length) say(checkAccess, true);
        else say(tr('Google Calendar collegato', 'Google Calendar connected'));
        if (synced) void load(true);
      });
    } catch (e) {
      // The person stopped it from the row: nothing went wrong.
      if (!s.connectCancelled) sayFailure(e);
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
      if (result.errors.length) sayFailure(result.errors[0]);
      // One that did not sync may have lost Google's permission, and one that had lost it may have it again: its row says so.
      const regained = shown.some((c) => c.provider_id !== 'local' && s.calendarErrors.some((e) => e.account_id === c.account_id));
      if (regained || result.synced < shown.filter((c) => c.provider_id !== 'local').length) await choices();
      await load();
    } catch (e) {
      sayFailure(e);
    } finally {
      s.syncing = false;
    }
  }

  async function selectScope(scope: string) {
    if (s.busy || s.answering || scope === s.scope) return;
    const request = ++seriesRequest.current;
    const seriesId = s.selected?.raw?.recurringEventId;
    s.scope = scope;
    s.sheetError = '';
    s.master = null;
    s.loadingSeries = scope === 'series' && !!seriesId;
    // An occurrence has no rule of its own: the form shows the series' one only while it edits the whole series.
    if (seriesId) showRule('');
    if (!s.loadingSeries) return;
    try {
      const master = await calendarCall<ProviderEvent>('read_event', {
        ...calendarArgs(derive().selectedCalendar), id: seriesId,
      });
      if (request !== seriesRequest.current) return;
      if (!selectedSeries(scope, seriesId, master))
        throw new Error(tr('Riapri la serie per verificarne la versione.', 'Reopen the series to check its version.'));
      s.master = master;
      showRule(recurrenceRule(master.recurrence));
    } catch (e) {
      if (request === seriesRequest.current) s.sheetError = errorText(e);
    } finally {
      if (request === seriesRequest.current) s.loadingSeries = false;
    }
  }

  function showRule(rule: string) {
    s.recurrence = rule;
    if (s.initialForm) s.initialForm = { ...s.initialForm, recurrence: rule };
  }

  // The grid shows a change at once; the next read confirms it.
  const isEvent = (event: VisibleCalendarEvent, id: string, calendar: CalendarChoice) =>
    event.calendar !== undefined && calendarKey(event.calendar) === calendarKey(calendar) && (event.id === id || event.raw?.recurringEventId === id);
  function showSaved(raw: ProviderEvent, calendar: CalendarChoice) {
    s.events = [...s.events.filter((event) => !isEvent(event, raw.id, calendar)), { ...visibleEvent(raw), calendar }];
  }
  /** Sends a change while the grid already shows it. The promise ends with the error, or with nothing. */
  function send({ key, ...change }: Omit<CalendarWrite, 'done' | 'key'> & { key?: string }, work: (write: CalendarWrite) => Promise<unknown>): Promise<unknown> {
    const write: CalendarWrite = { ...change, key: key ?? crypto.randomUUID(), done: Promise.resolve() };
    write.done = work(write)
      .then(() => undefined, (error) => error ?? new Error())
      .finally(() => (s.writes = s.writes.filter((one) => one.key !== write.key)));
    s.writes = [...s.writes, write];
    return write.done;
  }
  /** The event as it was written, for the grid. */
  function written(form: CalendarForm, calendar: CalendarChoice, event: VisibleCalendarEvent | null, id: string): VisibleCalendarEvent {
    const when = (value: string) => (form.allDay ? { date: value } : { dateTime: eventDateTime(value, false) });
    const guests = event?.raw?.attendees ?? [];
    return {
      ...visibleEvent({
        ...event?.raw,
        id,
        revision: event?.raw?.revision ?? '',
        summary: form.title,
        start: when(form.start),
        end: when(form.end),
        location: form.location,
        description: form.description,
        attendees: guestAddresses(form.attendees).map((email) => guests.find((guest) => guest.email === email) ?? { email }),
      }),
      calendar,
    };
  }

  // Takes the open event as it is now, with its new revision, and keeps what the person wrote. False when it is gone.
  async function reread(): Promise<boolean> {
    const event = s.selected;
    if (!event) return false;
    const calendar = { ...derive().selectedCalendar };
    const seriesId = s.scope === 'series' ? event.raw?.recurringEventId : undefined;
    const read = (id: string) => calendarCall<ProviderEvent>('read_event', { ...calendarArgs(calendar), id });
    try {
      const [fresh, master] = await Promise.all([read(event.id), seriesId ? read(seriesId) : null]);
      if (fresh.status === 'cancelled' || master?.status === 'cancelled') return false;
      show({ ...visibleEvent(fresh), calendar }, master);
      return true;
    } catch (e) {
      if (errorCode(e) === 'not_found') return false;
      throw e;
    }
  }
  // The open event as Google has it now: what the person did not touch follows it, what they wrote stays.
  function show(event: VisibleCalendarEvent, master: ProviderEvent | null) {
    s.selected = event;
    s.master = master;
    const before = s.initialForm;
    if (!before) return;
    const now = eventForm(event);
    if (event.raw?.recurringEventId) now.recurrence = master ? recurrenceRule(master.recurrence) : '';
    for (const field of ['title', 'location', 'description', 'attendees', 'link', 'recurrence'] as const)
      if (s[field] === before[field]) s[field] = now[field];
    // Together: a new start with an old end could end before it begins.
    if (s.start === before.start && s.end === before.end && s.allDay === before.allDay) {
      s.start = now.start;
      s.end = now.end;
      s.allDay = now.allDay;
    }
    s.initialForm = now;
  }
  // A change was refused. When the event changed elsewhere the next attempt starts from its new revision.
  async function refused(error: unknown) {
    s.sheetError = errorText(error);
    if (!s.selected || !['revision_conflict', 'not_found'].includes(errorCode(error))) return;
    try {
      if (await reread())
        s.sheetError = tr('L’evento è cambiato altrove nel frattempo. Controllalo e riprova.', 'The event changed elsewhere in the meantime. Check it and try again.');
      else {
        const gone = tr('L’evento non c’è più: è stato eliminato altrove.', 'The event is gone: it was deleted elsewhere.');
        // What was written can still be copied from the panel.
        if (derive().dirty) s.sheetError = gone;
        else {
          closeEditor();
          say(gone, true);
        }
      }
    } catch (e) {
      s.sheetError = errorText(e);
    }
    void load();
  }

  // Answers an invitation at once, apart from the fields being edited.
  async function respond(rsvp: string) {
    const event = s.selected;
    const { selectedCalendar, readOnly } = derive();
    if (!event?.raw || s.busy || s.answering || readOnly || needsMaster()) return;
    const master = selectedSeries(s.scope, event.raw.recurringEventId, s.master);
    const open = () => s.selected !== null && eventKey(s.selected) === eventKey(event);
    s.answering = true;
    s.sheetError = '';
    const attendees = event.raw.attendees?.map((guest) => (guest.self ? { ...guest, responseStatus: rsvp } : guest));
    s.selected = { ...event, raw: { ...event.raw, attendees } };
    try {
      const answered = await calendarCall<ProviderEvent>('respond_to_event', {
        ...calendarArgs(selectedCalendar),
        id: master?.id ?? event.id,
        expected_revision: master?.revision ?? event.raw.revision,
        rsvp,
        scope: s.scope,
      });
      if (open()) {
        if (master) {
          s.master = answered;
          // The answer has left, whatever happens to this read.
          await reread().catch(() => false);
        } else show({ ...visibleEvent(answered), calendar: { ...selectedCalendar } }, null);
      }
      void load();
    } catch (e) {
      if (open()) {
        s.selected = event;
        await refused(e);
      } else say(`${event.title.trim() || tr('Evento', 'Event')}: ${errorText(e)}`, true);
    } finally {
      s.answering = false;
    }
  }

  // The panel closes at once and the grid shows the event as written, while it travels to its calendar. False when
  // nothing was sent (invalid times, read-only, a press already taken) or it was refused with the panel still open.
  async function save(): Promise<boolean> {
    const { timeError, locked, formCalendar } = derive();
    if (s.busy || s.answering || !formCalendar || timeError || locked || needsMaster()) return false;
    const kept = draft();
    const event = s.selected;
    const edited = formValues();
    const calendar = { ...formCalendar };
    const editScope = s.scope;
    const key = crypto.randomUUID();
    const id = event?.id ?? key;
    let change: Parameters<typeof send>[0];
    try {
      // A whole series is not drawn before its calendar says which occurrences it has.
      change = editScope === 'series' ? { calendar } : { key, calendar, id, shown: written(edited, calendar, event, id) };
    } catch (error) {
      // An hour the time zone skips.
      s.sheetError = errorText(error);
      return false;
    }
    let drawn = false;
    s.busy = true;
    s.sheetError = '';
    const sent = send(change, async (write) => {
      if (desktop) {
        const baseline = { ...kept.initialForm! };
        const displayZone = regionalTimeZone();
        const local = calendar.id === 'local';
        const args: Record<string, unknown> = {
          ...calendarArgs(calendar),
          send_updates: kept.sendUpdates,
          ...(event
            ? { id: event.id, expected_revision: event.raw?.revision, scope: editScope }
            : { idempotency_key: kept.creationKey }),
        };
        if (calendar.provider_id === 'google' && kept.online) args.online = true;
        if (event?.raw) {
          const master = selectedSeries(editScope, event.raw.recurringEventId, kept.master);
          if (master) {
            args.id = master.id;
            args.expected_revision = master.revision;
          }
          Object.assign(
            args,
            calendarFormChanges(baseline, edited, local, (master ?? event.raw).recurrence),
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
            attendees: guestAddresses(edited.attendees),
            ...(local ? { meeting_link: edited.link || null } : edited.recurrence ? { recurrence: [edited.recurrence] } : {}),
          });
        }
        const saved = await calendarCall<Partial<ProviderEvent>>(event ? 'update_event' : 'create_event', args);
        // Who pressed it meanwhile finds it by the id its calendar gave it.
        if (saved.id) write.id = saved.id;
        // A series answers with its rule, not with the occurrences to draw.
        drawn = editScope === 'instance' && Boolean(saved.start) && !saved.recurrence?.length;
        if (drawn) showSaved(saved as ProviderEvent, calendar);
      } else
        await call('save_event', {
          event: {
            id: Number(event?.id) || 0,
            title: edited.title,
            start: parseLocalDateTime(edited.start),
            end: parseLocalDateTime(edited.end),
            location: edited.location,
            attendees: guestAddresses(edited.attendees),
            meeting_link: edited.link || null,
            conference: '',
            rsvp: event?.rsvp || 'None',
            notes: edited.description,
            color: [65, 106, 219],
          },
        });
      if (!drawn) await load();
    });
    const answer = await Promise.race([sent.then((error) => ({ error })), new Promise<null>((resolve) => setTimeout(resolve, ANSWER_MS, null))]);
    s.busy = false;
    if (answer?.error) {
      await refused(answer.error);
      return false;
    }
    closeEditor();
    // Show the calendar the new event goes to, so it never seems to vanish.
    if (!event && s.hidden.includes(calendarKey(calendar))) s.hidden = s.hidden.filter((k) => k !== calendarKey(calendar));
    void sent.then((error) => {
      if (error) return giveBack(kept, error);
      if (!s.form) dismissResult.current = say(tr('Evento salvato', 'Event saved'));
      if (drawn) void load();
    });
    return true;
  }
  // An event dragged to another time, or made longer: the form carries the change. One that others see, or that repeats,
  // waits for «Salva», where the person chooses whom to tell and which occurrences move.
  async function reschedule(event: VisibleCalendarEvent, next: { start: string; end: string; allDay: boolean }) {
    if (s.busy || whenSaved(event, (saved) => void reschedule(saved, next))) return;
    if (s.form && derive().dirty) return busyEditing();
    openEditor(event);
    const { locked, isRecurring } = derive();
    if (locked) return;
    const last = next.end.slice(0, 10);
    // Schedule counts the last day of an all-day event in it, and calls midnight the hour 24 of the day it ends.
    const end = next.allDay ? addDays(last, 1) : next.end.endsWith('T24:00') ? `${addDays(last, 1)}T00:00` : next.end;
    Object.assign(s, { start: next.allDay ? next.start.slice(0, 10) : next.start, end, allDay: next.allDay });
    if (isRecurring || event.attendees.length) return;
    s.sheetVisible = false;
    if (!(await save())) s.sheetVisible = s.form;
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
  // What was saved or deleted reaches its calendar before the window closes; a refusal comes back and keeps it open.
  useEffect(() => {
    const sent = async () => (await Promise.all(s.writes.map((write) => write.done))).every((error) => !error);
    return registerCloseGuard('calendar-writes', sent, { sessionEnd: sent });
  }, []);

  function askDelete() {
    const event = s.selected;
    const { selectedCalendar, readOnly } = derive();
    if (!event || s.busy || s.answering || readOnly || needsMaster()) return;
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
    const { id, revision, scope, updates } = target;
    const calendar = { ...target.calendar };
    const kept = draft();
    closeEditor();
    const sent = send({ calendar, id }, async () => {
      if (desktop)
        await calendarCall('delete_event', { ...calendarArgs(calendar), id, expected_revision: revision, scope, send_updates: updates });
      else await call('delete_event', { id: Number(id) });
      s.events = s.events.filter((event) => !isEvent(event, id, calendar));
    });
    void sent.then((error) => {
      if (error) return giveBack(kept, error);
      if (!s.form) dismissResult.current = say(tr('Evento eliminato', 'Event deleted'));
      void load();
    });
    // The sheet gave the focus back to the event it came from, which is gone now: take it to the
    // calendar's own action instead of <body>.
    await tick();
    if (document.activeElement === document.body) newEventButton.current?.focus();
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
    const idle = () => !s.sheetVisible && !s.syncing && s.connectingId === null && document.visibilityState === 'visible';
    const poll = window.setInterval(() => {
      if (idle()) void load(true);
    }, 2000);
    // What changed on Google, from the phone or by a guest, appears by itself.
    const google = window.setInterval(() => {
      if (desktop && idle()) void load(false, true);
    }, 60_000);
    const clock = window.setInterval(() => (s.now = Date.now()), 30_000);
    const changed = () => s.regionalRevision++;
    window.addEventListener('regionalchange', changed);
    return () => {
      live = false;
      ++choicesRequest.current;
      window.clearInterval(poll);
      window.clearInterval(google);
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
  // What an account needs next; its calendars, when it has them, are the rows after it.
  function accountSteps(group: (typeof accountGroups)[number]): SidebarEntry[] {
    switch (group.state) {
      case 'ready':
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
            entries: [
              { id: 'all', label: tr('Tutti i calendari', 'All calendars'), icon: 'calendar', pressed: allShown, onSelect: toggleAllCalendars },
            ],
          },
        ]
      : []),
    { id: 'local', label: tr('Su questo computer', 'On this computer'), entries: localCalendars.map(calendarEntry) },
    ...accountGroups.map((group) => ({ id: `account-${group.id}`, label: group.name, entries: [...accountSteps(group), ...group.items.map(calendarEntry)] })),
    ...(desktop && s.calendarsLoaded && !accountGroups.length && openSettings
      ? [
          {
            id: 'google',
            label: 'Google Calendar',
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
  const answers: Record<string, string> = {
    needsAction: tr('Da confermare', 'Not answered'),
    tentative: tr('Forse', 'Maybe'),
    declined: tr('Rifiutato', 'Declined'),
  };
  // A read made while a change travels still holds the event as it was.
  const drawnEvents = s.writes.reduce<VisibleCalendarEvent[]>(
    (events, { id, calendar, shown }) => [
      ...(id === undefined ? events : events.filter((event) => !isEvent(event, id, calendar))),
      ...(shown ? [shown] : []),
    ],
    s.events,
  );
  const scheduled: ScheduleItem<VisibleCalendarEvent>[] = drawnEvents.map((event) =>
    scheduleItem(event, eventKey(event), colorOf(event.calendar), untitled, (seconds) => dateInput(seconds), answers[invitationAnswer(event.raw) ?? '']),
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
  // An empty slot of a day's hours starts an event there, the all-day band one that lasts all day; a day of the month, at
  // nine. The preview has no all-day events.
  function selectSlot(slot: ScheduleSlot) {
    if (desktop && slot.allDay && s.view !== 'month') return requestSlot({ start: slot.date, end: addDays(slot.date, 1), allDay: true });
    const [from, until] = slot.startTime && slot.endTime ? [clockMinutes(slot.startTime), clockMinutes(slot.endTime)] : [9 * 60, 10 * 60];
    requestSlot({ start: slotValue(slot.date, from), end: slotValue(slot.date, until), allDay: false });
  }
  const selected = s.selected;
  const answer = readOnly || s.scope === 'following' ? undefined : invitationAnswer(selected?.raw);
  const organizer = selected?.raw?.organizer;
  const organizerName = organizer?.displayName || organizer?.email;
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
      {s.stale && (
        <Note
          tone="warning"
          title={s.stale === 'access' ? tr('Manca l’accesso a Google Calendar', 'Google Calendar needs your permission') : tr('Google Calendar non risponde', 'Google Calendar isn’t answering')}
        >
          {tr(
            'Vedi gli appuntamenti dell’ultima sincronizzazione: potrebbero non essere aggiornati.',
            'These are the appointments of the last sync: they may be out of date.',
          )}
          {s.stale === 'access' && tr(' Ricollega l’account dall’elenco dei calendari.', ' Reconnect the account from the list of calendars.')}
        </Note>
      )}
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
        onEventMove={desktop ? (item, next) => void (item.source && reschedule(item.source, next)) : undefined}
        onEventResize={desktop ? (item, next) => void (item.source && reschedule(item.source, { ...next, allDay: false })) : undefined}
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
          onOpen={() => (locked || s.busy ? closeEventButton.current : titleInput.current)?.focus()}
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
              <Column gap="lg">
              <fieldset disabled={locked || s.busy}>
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
                {guest && !readOnly && (
                  <Note announce={false} title={organizerName ? tr(`Organizzato da ${organizerName}`, `Organised by ${organizerName}`) : tr('Organizzato da altri', 'Organised by someone else')}>
                    {tr(
                      'Solo chi lo organizza può cambiarlo. Puoi eliminarlo dal tuo calendario.',
                      'Only the organiser can change it. You can delete it from your calendar.',
                    )}
                  </Note>
                )}

                {!formCalendar && (
                  <Note tone="error" title={tr(
                    'Il calendario scelto non è disponibile. Scegli un altro calendario per salvare.',
                    'The selected calendar is unavailable. Choose another calendar to save.',
                  )} />
                )}
                <FieldGroup
                  label={tr('Data e ora', 'Date and time')}
                  variant="quiet"
                  end={!timeError && <Text variant="note">{durationLabel}</Text>}
                >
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
                    <SettingRow label={tr('Calendario', 'Calendar')} control={<Text variant="muted">{formCalendar.name}</Text>} />
                  )}

                  {/* Each end of the event is one row: its day and, beside it, its time. */}
                  <FieldRow
                    label={tr('Inizio', 'Start')}
                    end={
                      s.allDay ? undefined : (
                        <Input
                          type="time"
                          // The narrowest step that holds «11:00 AM»: the field writes the time as Windows does.
                          short="sm"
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
                          // The narrowest step that holds «11:00 AM»: the field writes the time as Windows does.
                          short="sm"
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
                  {desktop && (
                    <FieldRow label={tr('Tutto il giorno', 'All day')}>
                      <Switch checked={s.allDay} onChange={setAllDay} />
                    </FieldRow>
                  )}

                  {formGoogle && (!isInstance || (s.scope === 'series' && s.master)) && (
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
                {timeError && (
                  <Note tone="error" title={tr('La fine deve essere dopo l’inizio', 'End must be after start')} />
                )}
              </Column>
              </fieldset>

              {/* What someone who cannot change the event still does with it. */}
              {answer && (
                <FieldRow label={tr('Partecipi?', 'Going?')} help={answer === 'needsAction' ? tr('Non hai ancora risposto all’invito.', 'You haven’t answered the invitation yet.') : undefined}>
                  <ToggleGroup aria-label={tr('Risposta all’invito', 'Answer to the invitation')} value={answer} onValueChange={(value) => void respond(value)}>
                    <ToggleGroupItem value="accepted">{tr('Sì', 'Yes')}</ToggleGroupItem>
                    <ToggleGroupItem value="tentative">{tr('Forse', 'Maybe')}</ToggleGroupItem>
                    <ToggleGroupItem value="declined">{tr('No', 'No')}</ToggleGroupItem>
                  </ToggleGroup>
                </FieldRow>
              )}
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

              <fieldset disabled={locked || s.busy}>
                <FieldGroup label={tr('Dettagli', 'Details')} variant="quiet">
                  <FieldRow label={tr('Luogo', 'Location')} layout="fill">
                  <Input
                    value={s.location}
                    onChange={(e) => (s.location = e.target.value)}
                    placeholder={tr('Aggiungi un luogo', 'Add a location')}
                  />
                  </FieldRow>
                  <FieldRow label={tr('Invitati', 'Guests')} help={tr('Separa gli indirizzi con una virgola, un punto e virgola o uno spazio.', 'Separate addresses with a comma, a semicolon or a space.')} layout="fill">
                  <Input
                    value={s.attendees}
                    onChange={(e) => (s.attendees = e.target.value)}
                    placeholder={tr('nome@esempio.it, …', 'name@example.com, …')}
                  />
                  </FieldRow>
                  {formLocal && guestCount > 0 && (
                    <Note title={tr('Nessuno riceverà un invito', 'Nobody will get an invitation')}>
                      {tr(
                        'Questo evento resta su questo computer. Per invitare qualcuno crealo in un calendario Google.',
                        'This event stays on this computer. To invite people, create it in a Google calendar.',
                      )}
                    </Note>
                  )}

                  {formLocal ? (
                    <FieldRow label={tr('Meeting', 'Meeting')} layout="fill">
                      <Input
                        value={s.link}
                        onChange={(e) => (s.link = e.target.value)}
                        type="url"
                        placeholder="https://…"
                      />
                    </FieldRow>
                  ) : formGoogle && !locked && !selected?.meeting_link ? (
                    <FieldRow label={tr('Meeting', 'Meeting')} layout="fill">
                      <Checkbox checked={s.online} onChange={(value) => (s.online = value)}>
                        {tr('Aggiungi videochiamata Google Meet', 'Add Google Meet video call')}
                      </Checkbox>
                    </FieldRow>
                  ) : null}

                  {formGoogle && !locked && (guestCount || selected?.attendees.length) ? (
                    <FieldRow label={tr('Avvisa', 'Notify')} layout="fill">
                      <Select
                        value={s.sendUpdates}
                        onChange={(value) => (s.sendUpdates = value)}
                        items={updateItems}
                        aria-label={tr('Avvisa', 'Notify')}
                      />
                    </FieldRow>
                  ) : null}

                  <FieldRow label={tr('Note', 'Notes')} layout="fill">
                  <Textarea
                    rows={4}
                    value={s.description}
                    onChange={(e) => (s.description = e.target.value)}
                    placeholder={tr('Aggiungi una descrizione', 'Add a description')}
                  ></Textarea>
                  </FieldRow>
                </FieldGroup>
              </fieldset>
              </Column>
            </form>
          </SheetBody>
          <SheetFooter>
            {s.sheetError && <Note tone="error" title={s.sheetError} />}
            {isRecurring && !readOnly && (
              <FieldRow label={tr('Applica a', 'Apply to')}>
                <Select value={s.scope} onChange={(value) => void selectScope(value)} items={scopeItems} aria-label={tr('Applica a', 'Apply to')} disabled={s.busy || s.answering} />
              </FieldRow>
            )}
            {s.loadingSeries && <Text role="status">{tr('Lettura della serie…', 'Loading series…')}</Text>}
            {s.master && <Text role="status">{tr('Serie', 'Series')} · {s.master.summary || s.master.title || s.master.id}</Text>}
            <Cluster justify="between">
              <Cluster>
                {selected && !readOnly && (
                  <Button type="button" variant="text" disabled={s.busy || s.answering || needsMaster()} onClick={askDelete}>
                    <Icon name="trash" size={14} />
                    {tr('Elimina', 'Delete')}
                  </Button>
                )}
              </Cluster>
              <Cluster>
                <Button type="button" variant="secondary" onClick={closeEditor} disabled={s.busy}>
                  {D.dirty ? tr('Scarta modifiche', 'Discard changes') : locked ? tr('Chiudi', 'Close') : tr('Annulla', 'Cancel')}
                </Button>
                {!locked && (
                  <Button type="submit" form={formId} variant="primary" disabled={s.busy || s.answering || !formCalendar || timeError || needsMaster()}>
                    {tr('Salva', 'Save')}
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
