import { Activity as KeepMounted, useEffect, useLayoutEffect, useReducer, useRef, useState } from 'react';
import { CommandPalette, CommandsProvider, useCommand, useCommandPalette, useMotionChoiceCommands } from './ui/Commands';
import Empty from './ui/Empty';
import { mailSearchQuery, mailSearchSort, rememberSearch, todayISO } from './lib/search';
import { ruleFrom, type RuleDraft } from './lib/mail-rules';
import { isOpen, proposal, savedRun } from './lib/saved-searches';
import { useLand } from './ui/motion';
import Button from './ui/Button';
import { notify as showNotice, type NoticeAction } from './ui/Toaster';
import { listen } from '@tauri-apps/api/event';
import Sidebar from './components/Sidebar';
import { AppShell, DrawerButton, QamilleBrand, TitleBar, ToolbarTab, ToolbarTabs, useMedia } from './ui/AppShell';
import { Toolbar, ToolbarButton, ToolbarSpacer } from './ui/Toolbar';
import { ItemList, ItemRow } from './ui/ItemList';
import ContentSplit from './ui/ContentSplit';
import { Cluster, Column, Heading, Page, Text } from './ui/Layout';
import Note from './ui/Note';
import WindowControls from './components/WindowControls';
import MailList from './components/MailList';
import { imeComposing } from './lib/ime';
import {
  arrowsMoveMail,
  isAppChord,
  shortcutCoveredByLayer,
  shortcutIgnored,
  undoesText,
  zoomKey,
} from './lib/shortcut-guard';
import { saidOnce, syncAlert, syncErrors, type MailSyncStatus } from './lib/mail-sync';
import SearchBar, { SearchResults } from './components/SearchBar';
import Reader from './components/Reader';
import PrintPreview from './components/PrintPreview';
import HistoryUnreadDialog from './components/HistoryUnreadDialog';
import SavedSearchDialog from './components/SavedSearchDialog';
import OriginalDialog from './components/OriginalDialog';
import RuleDialog from './components/RuleDialog';
import ConfirmDialog from './ui/ConfirmDialog';
import { latestUndo, queueSelection } from './lib/undo-notices';
import Onboarding from './components/Onboarding';
import UnfinishedActions from './components/UnfinishedActions';
import LegacyLocalNotice from './components/LegacyLocalNotice';
import VaultNotice from './components/VaultNotice';
import UpdateNotice, { useUpdateReady } from './components/UpdateNotice';
import type { AppEdition } from './components/ComputeSettings';
import Settings, { type SettingsHandle } from './components/Settings';
import UnsavedDialog from './components/UnsavedDialog';
import Assistant from './components/Assistant';
import { assistantSession } from './lib/assistant-server';
import Calendar from './components/Calendar';
import Contacts from './components/Contacts';
import Meetings from './components/Meetings';
import MeetingRecordingIndicator, { useRecordingCapture } from './components/meetings/MeetingRecordingIndicator';
import { captureActive, meetingCall, requestMeetingOpen, settleMeetingDeletions, type CaptureSnapshot } from './lib/meetings';
import { installWindowCloseHandler, registerCloseGuard } from './lib/window-close';
import { paintWindowBackground } from './lib/native-window';
import { installWindowShell, windowAppearance, zoomWindow } from './lib/window-shell';
import { installNotificationOpen } from './lib/notification-open';
import { installBackgroundNotices } from './lib/background-notices';
import { noticeTopic, type NoticeTopic } from './lib/notice-topic';
import Icon from './ui/Icon';
import Avatar, { AvatarGroup } from './ui/Avatar';
import Notices from './components/Notices';
import { refreshActivity } from './lib/activity-center';
import ActivityPage from './components/ActivityPage';
import { applyActivityEvent, type Activity } from './lib/activity';
import { call, CommandError, desktop, errorText } from './lib/api';
import { syncGoogleCalendars } from './lib/calendar';
import { readPreference, savePreference } from './lib/preferences';
import { appearancePreference, resolvedAppearance, saveAppearance, systemPrefersDark, type Appearance } from './lib/appearance';
import { applyLook, saveLook, savedLook } from './theme/apply-look';
import type { Look } from './theme/look';
import { configureRegional, configureRegionalWording, regionalLocale, regionalTimeZone, rowDate } from './lib/regional';
import { backendText, failureText, folderLabel, isItalian, setLanguageLocale, tr, useLanguage } from './lib/i18n';
import { draftRecipients, personIndex, type PersonIndex } from './lib/people';
import { ownAddresses, replyAllRecipients } from './lib/reply-all';
import { installMailtoRouting, mailtoDraft, type MailtoFields } from './lib/mailto';
import { savedFileActions, savedFileNotice } from './lib/saved-file';
import { PROTECTED, Reading } from './lib/reading';
import { canArchive, rowCanArchive, rowMenuAction, rowMenuEntries, showRowMenu } from './lib/row-menu';
import { patchExtraRead, repliesOf, threadState } from './lib/groups';
import type { ReadFailure } from './lib/read-failure';
import { useStore } from './lib/store';
import { distinctAccountColors } from './lib/account-color';
import { PRELOAD_WAIT, neighbours, nextGeneration, type PreloadRow, type PreloadView } from './lib/preload';
import { tick } from './lib/tick';
import {
  applyEvent,
  applyRows,
  carriesFlags,
  coalescing,
  enqueueHistoryNotice,
  type HistoryNotice,
  leavesList,
  parseAppEvent,
  readRowsMax,
  sameFilter,
  withPageRows,
} from './lib/events';
import type {
  Draft,
  Email,
  EmailSummary,
  Folder,
  ListFilter,
  MailPage,
  MailboxConnection,
  MailRow,
  SavedSearch,
  SyncPhase,
  Workspace,
  UndoAction,
} from './lib/types';
import SearchField from './ui/SearchField';
import ComposerDock from './components/ComposerDock';

export type AppProps = Record<string, never>;

/** What "Undo" in the search bar puts back: the list, the reader and the scroll as they were. */
interface SearchUndo {
  query: string;
  page: MailPage;
  sort: string;
  accountId: number | null;
  selected: Email | null;
  threadEmails: Email[];
  scroll: number;
}

/** The root's state, the role of App.svelte's `$state` variables. */
interface AppState {
  workspace: Workspace | null;
  appearance: Appearance;
  /** The look the person chose (accent, tone, density): theme/look.ts. */
  look: Look;
  systemDark: boolean;
  view: Folder;
  accountId: number | null;
  page: MailPage;
  selected: Email | null;
  openingId: number | null;
  /** The message asked for that could not be read: read it through `readFailure`, which knows whether the list still holds it. */
  readFailed: ReadFailure | null;
  threadEmails: Email[];
  // The name known for each address, for the reader. Replaced whole, never edited in place.
  people: PersonIndex;
  threads: boolean;
  sidebarCollapsed: boolean;
  // Rows opened in this view keep their group until the user leaves or syncs.
  sectionLocks: Record<number, string>;
  visibleOrder: number[];
  settingsDirty: boolean;
  leaveTarget: Folder | 'Mail' | 'close' | null;
  composers: Draft[];
  activeComposerId: number | null;
  closingWindow: boolean;
  searchInput: string;
  /** The filters panel under the search field is open. */
  filtersOpen: boolean;
  search: string;
  displayedQuery: string;
  searchError: string;
  listError: string;
  searchSort: string;
  remoteBusy: boolean;
  /** Where the server search stopped, for «Altri risultati dal server»; only for `remoteQuery`. */
  remoteNext: unknown;
  remoteQuery: string;
  remoteAccount: number | null;
  searchUndo: SearchUndo | null;
  /** The search being kept or changed, and the kept one about to be deleted. */
  searchEditor: SavedSearch | null;
  /** The message whose original is open. */
  original: { id: number; subject: string } | null;
  /** The rule being made from a message. */
  rule: RuleDraft | null;
  /** How many times the backend said that the rules changed: their settings read them again. */
  rulesVersion: number;
  searchRemoval: SavedSearch | null;
  loading: boolean;
  // Messages whose triage action the backend has not accepted yet (INV-006). Only the controls
  // of these messages are disabled; the set is replaced, never mutated, so views update.
  busyIds: Set<number>;
  manualSyncing: boolean;
  manualSyncError: string;
  syncStatus: MailSyncStatus;
  // The single activity registry (ADR-0007 decision 7, INV-009): fed only by the typed
  // events, rendered by the ActivityCenter in the sidebar footer.
  backendActivities: Activity[];
  outputBusy: boolean;
  printPreview: { emails: Email[]; title: string } | null;
  /** The history brought many unread messages into an account's Inbox (EX-9): asked once. */
  historyUnread: HistoryNotice[];
  /** Accounts whose Spam or Trash, open now, is being fetched from the server (W3.1). */
  fetchingFolder: number[];
  /** The Professional build's first start (spec A8): shown before the main window. */
  startup: { phase: 'checking' | 'ready' } | { phase: 'sign-in'; edition: AppEdition };
  /** The Professional build: its server is its own and already set up. */
  professional: boolean;
  fatal: string;
  // A message opened as shown-only stays so until the view changes (see shownOnly).
  openedShownOnly: Set<number>;
}

/**
 * Always-current state for the root: `state.x` reads the latest value also after an `await`, in a
 * timer or a listener, and `state.x = y` re-renders. It is shallow on purpose: every value is
 * replaced, never edited in place, so the children get plain objects (a deep proxy would reach
 * them, and `structuredClone` of a proxy throws).
 */
function useLiveState<T extends object>(init: () => T): T {
  const [, rerender] = useReducer((n: number) => n + 1, 0);
  const [state] = useState(() => {
    const target = init();
    return new Proxy(target, {
      set(object, key, value) {
        if (Reflect.get(object, key) !== value) {
          Reflect.set(object, key, value);
          rerender();
        }
        return true;
      },
    });
  });
  return state;
}

const emptyPage = (): MailPage => ({ items: [], total: 0, next_offset: null });
const special = new Set(['Settings', 'Calendar', 'Contacts', 'Meetings', 'Assistant', 'Drafts', 'Activity']);
/** The places of the app beside the mail, in the order of the title bar, each with its icon. */
const PLACES: [Folder, string][] = [
  ['Calendar', 'calendar'],
  ['Contacts', 'contacts'],
  ['Meetings', 'mic'],
  ['Assistant', 'spark'],
];
// The backend answers at most 100 rows per list_mail call (INV-007, mail.rs clamps the limit).
const mailCallMax = 100;

function NavigationCommand({ place, go }: { place: Folder; go: (place: Folder) => void }) {
  useCommand({ id: `go.${place}`, group: tr('Navigazione', 'Navigation'), label: folderLabel(place), run: () => go(place) });
  return null;
}

export default function App() {
  return <CommandsProvider palette={false}><MainWindow /></CommandsProvider>;
}

function MainWindow() {
  const { open: commandsOpen, setOpen: setCommandsOpen } = useCommandPalette();
  const paletteOpener = useRef<Element | null>(null);
  // The whole tree renders under the root: a language change re-renders every translated word.
  useLanguage();
  // `selectedInView` reads the replies loaded with "Show more".
  useStore(threadState);

  const s = useLiveState<AppState>(() => ({
    workspace: null,
    appearance: appearancePreference(),
    look: savedLook(),
    systemDark: systemPrefersDark(),
    view: 'Inbox',
    accountId: null,
    page: emptyPage(),
    selected: null,
    openingId: null,
    readFailed: null,
    threadEmails: [],
    people: new Map(),
    threads: readPreference('mail-display') === 'threads',
    sidebarCollapsed: readPreference('sidebar-collapsed') === 'true',
    sectionLocks: {},
    visibleOrder: [],
    settingsDirty: false,
    leaveTarget: null,
    composers: [],
    activeComposerId: null,
    closingWindow: false,
    searchInput: '',
    filtersOpen: false,
    search: '',
    displayedQuery: '',
    searchError: '',
    listError: '',
    searchSort: '',
    remoteBusy: false,
    remoteNext: null,
    remoteQuery: '',
    remoteAccount: null,
    searchUndo: null,
    searchEditor: null,
    original: null,
    rule: null,
    rulesVersion: 0,
    searchRemoval: null,
    loading: false,
    busyIds: new Set(),
    manualSyncing: false,
    manualSyncError: '',
    syncStatus: { revision: 0, accounts: [] },
    backendActivities: [],
    outputBusy: false,
    printPreview: null,
    historyUnread: [],
    fetchingFolder: [],
    startup: { phase: 'checking' },
    professional: false,
    fatal: '',
    openedShownOnly: new Set(),
  }));

  // Plain variables of the instance: they never show on screen, so changing them renders nothing.
  const [v] = useState(() => {
    configureRegionalWording(tr);
    return {
      // Account picked while unsaved settings held the user back; applied once they leave.
      leaveAccount: null as { id: number | null } | null,
      // What runs once that view is there (`navigate`'s `then`): dropped if the user stays.
      afterLeave: null as (() => void) | null,
      // The window close waiting for the unsaved-settings question (the `settings` close guard).
      closeAnswer: null as ((leave: boolean) => void) | null,
      // Accounts whose typed `sync-progress` the UI has seen: a snapshot pulled at startup never
      // overrides them (see seedSyncActivities).
      syncEventAccounts: new Set<number>(),
      listRequest: 0,
      // Rows asked with "Load more" that no answer has brought yet: a refresh that overtakes that request reads them.
      appending: 0,
      // Remember the location, never a copy of the message or its permissions.
      mailReturn: null as null | {
        folder: Folder; accountId: number | null; search: string; sort: string;
        id: number | undefined; loaded: number; reveal: boolean;
      },
      workspaceRequest: 0,
      startupRequest: 0,
      readRequest: 0,
      resumingId: null as number | null,
      rereadSeq: 0,
      // Messages shown as read before the backend has said so (INV-006): opening one marks it at once.
      // The value tells whether the Inbox counter was lowered for it, so that taking the mark back
      // puts back exactly that. While a mark waits, a snapshot of the backend, which still has the
      // message unread, must not undo it; the mark goes when the backend has answered.
      shownRead: new Map<number, boolean>(),
      // The open() that last marked a message answers for its mark: an older click for the same
      // message giving up later must not take it back.
      markOwner: new Map<number, number>(),
      // Marks made at the click, before read_mail has answered: id -> the open() that made it. When
      // the read is superseded they are taken back at once, so rows passed over while scanning do not
      // look read and the Inbox counter does not dip once per row.
      earlyMarks: new Map<number, number>(),
      // Workspace snapshots in flight: a patch from an event makes them stale (see onAppEvent).
      snapshotsRunning: 0,
      // The control that had the focus when each composer opened (by draft id): the place to go back to
      // when the composer closes and nothing in the list is selected.
      composerOpeners: new Map<number, HTMLElement>(),
      creatingDrafts: new Set<string>(),
      // The actions each command on several messages queued: Ctrl+Z takes them back together (`latestUndo`).
      batches: [] as number[][],
      // Actions being taken back, a call for each: until they are, neither Ctrl+Z nor a notice asks for them again.
      undoing: new Set<number>(),
      // The last workspace reload that a composer asked for (it saved or queued something): the lists it
      // rebuilds settle when this is done.
      workspaceSettling: Promise.resolve() as Promise<unknown>,
      searchTimer: undefined as ReturnType<typeof setTimeout> | undefined,
      // What the last preparation was about, and where the open message stood in the list then.
      preloadScope: '',
      preloadAt: -1,
      // Rows the events named, read together (see wantRows). `rowsLatest` remembers which read asked
      // for an id last, so an older answer never overwrites a newer one.
      pendingRows: new Set<number>(),
      rowsLatest: new Map<number, number>(),
      rowsTimer: undefined as ReturnType<typeof setTimeout> | undefined,
      rowsRequest: 0,
      refresh: null as null | (() => Promise<void>),
      refreshWorkspace: null as null | (() => Promise<void>),
    };
  });

  const settingsPanel = useRef<SettingsHandle>(null);
  const searchElement = useRef<HTMLInputElement>(null);
  const searchOpener = useRef<HTMLElement | null>(null);
  const originalOpener = useRef<HTMLElement | null>(null);
  const ruleOpener = useRef<HTMLElement | null>(null);
  const content = useRef<HTMLDivElement>(null);
  // An attachment open over the message the reader shows (Reader says when).
  const attachmentOpen = useRef(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [mailPanes, setMailPanes] = useState<1 | 2>(2);
  const [showReader, setShowReader] = useState(false);
  const [listCursor, setListCursor] = useState<number | null>(null);
  const [calendarVisited, setCalendarVisited] = useState(false);
  const [assistantVisited, setAssistantVisited] = useState(false);
  const [serverSession, setServerSession] = useState(0);
  const [singleKeyShortcuts, setSingleKeyShortcuts] = useState(() => readPreference('single-key-shortcuts') !== 'off');
  useEffect(() => setListCursor(null), [s.view, s.accountId, s.search, s.threads, mailPanes]);

  // The page has drawn: without this, src-tauri/src/recovery.rs offers to reload after 15 s. App's
  // first effect, not a frame after render() in main.tsx: a render that throws never commits, so an
  // empty window never passes for a ready one.
  useEffect(() => {
    if (desktop) void call('frontend_ready').catch(() => {});
  }, []);

  // Every function below reads the state through `s` and `v`, never a value of one render, so a
  // listener or timer that holds an older copy of a function still sees the current state.
  const dark = () => resolvedAppearance(s.appearance, s.systemDark);
  // The retained sync errors (pulled once per `sync-progress` that ends, see onSyncProgress): the
  // toolbar mark and the alert. The sync phase itself lives only in the indicator.
  const syncErrorList = () => syncErrors(s.workspace?.accounts || [], s.syncStatus, s.manualSyncError);
  const syncing = () => s.manualSyncing || s.backendActivities.some((activity) => activity.kind === 'sync');
  const isMailView = () => !special.has(s.view);

  async function loadPeople() {
    try {
      s.people = personIndex(
        await call<{ name: string; address: string }[]>('search_suggestions', { accountId: null }),
      );
    } catch {
      // Names are a convenience: without them the reader shows addresses.
    }
  }
  // A newer read supersedes the ones still waiting: returns the number of the new one.
  function supersedeReads() {
    v.resumingId = null;
    s.readFailed = null;
    for (const id of v.earlyMarks.keys()) {
      v.markOwner.delete(id);
      markReadLocally(id, false);
    }
    v.earlyMarks.clear();
    return ++v.readRequest;
  }
  // The list row that holds the message on screen, whatever is being opened next.
  function rowOfSelected() {
    if (!s.selected) return null;
    const current = s.selected;
    return (
      s.page.items.find(
        (item) =>
          item.message_ids.includes(current.id) ||
          (s.threads && item.message_ids.some((id) => s.threadEmails.some((email) => email.id === id))),
      )?.id ?? current.id
    );
  }
  /** The message that could not be read, with its row: once the list no longer holds it, nothing is left to say of it. */
  function readFailure() {
    const failed = s.readFailed;
    const row = failed && s.page.items.find((item) =>
      item.message_ids.includes(failed.id) || repliesOf(item).some((reply) => reply.id === failed.id));
    return failed && row ? { failed, row } : null;
  }
  /** The message the reader stands for: the one on screen, or the one that could not be read. */
  const shownMessageId = () => s.selected?.id ?? s.readFailed?.id;
  // A message the list shows by itself (a row, or a reply under an open conversation) is the one
  // selected there; any other stands in its row.
  function selectedListId() {
    const openingId = s.openingId;
    const failure = openingId === null ? readFailure() : null;
    if (failure) return s.visibleOrder.includes(failure.failed.id) ? failure.failed.id : failure.row.id;
    return openingId !== null
      ? s.visibleOrder.includes(openingId)
        ? openingId
        : (s.page.items.find((item) => item.message_ids.includes(openingId))?.id ?? openingId)
      : s.selected && s.visibleOrder.includes(s.selected.id)
        ? s.selected.id
        : rowOfSelected();
  }
  // Another message is being read while the reader still shows the previous one.
  const openingOther = () => s.openingId !== null && s.openingId !== s.selected?.id;
  function notify(message: string, error = false, actions: NoticeAction[] = [], topic?: NoticeTopic) {
    showNotice(message, error, actions, topic);
  }
  async function printEmails(ids: number[], thread = false) {
    if (s.outputBusy) return;
    s.outputBusy = true;
    try {
      const emails = await call<Email[]>('prepare_print', { ids, thread });
      if (!emails.length) throw new Error(tr('Nessun messaggio da stampare', 'No messages to print'));
      s.printPreview = {
        emails,
        title: thread
          ? tr('Conversazione completa', 'Complete conversation')
          : emails.length === 1
            ? emails[0].subject
            : tr('Messaggi selezionati', 'Selected messages'),
      };
    } catch (error) {
      notify(errorText(error), true);
    } finally {
      s.outputBusy = false;
    }
  }
  function showOriginal(id: number, opener: HTMLElement | null) {
    originalOpener.current = opener;
    const subject = (s.selected?.id === id ? s.selected : s.page.items.find((item) => item.id === id))?.subject ?? '';
    s.original = { id, subject };
  }
  function createRule(message: Pick<EmailSummary, 'account_id' | 'from_addr'>, opener: HTMLElement | null) {
    ruleOpener.current = opener;
    s.rule = ruleFrom(message);
  }
  async function exportEmails(ids: number[], format: 'eml' | 'mbox') {
    if (s.outputBusy) return;
    s.outputBusy = true;
    try {
      // The browser preview downloads instead of saving a file: it has no token and no actions.
      const saved = await call<{ count: number; path: string; token?: number; can_open?: boolean } | null>('export_mail', {
        italian: isItalian(),
        ids,
        format,
      });
      if (saved) {
        const message = saved.count === 1
          ? tr(`1 messaggio esportato: ${saved.path}`, `1 message exported: ${saved.path}`)
          : tr(
              `${saved.count} messaggi esportati: ${saved.path}`,
              `${saved.count} messages exported: ${saved.path}`,
            );
        notify(
          savedFileNotice(message, saved.can_open),
          false,
          savedFileActions(saved.token, notify, saved.can_open),
        );
      }
    } catch (error) {
      notify(errorText(error), true);
    } finally {
      s.outputBusy = false;
    }
  }
  /** Answers what it read, also when a later reading came first and is the one on screen. */
  async function loadWorkspace(): Promise<Workspace> {
    const request = ++v.workspaceRequest;
    v.snapshotsRunning++;
    try {
      let result = await call<Workspace>('workspace_snapshot');
      if (request === v.workspaceRequest) {
        configureRegional(result.settings, result.regional);
        setLanguageLocale(regionalLocale());
        // The local counter already accounts for the marks waiting for the backend.
        if (s.workspace && [...v.shownRead.values()].some(Boolean))
          result = { ...result, counts: { ...result.counts, Inbox: s.workspace.counts.Inbox } };
        const removed = s.workspace?.accounts.filter((old) => !result.accounts.some((a) => a.id === old.id));
        s.workspace = { ...result, accounts: distinctAccountColors(result.accounts) };
        if (removed?.length) {
          // A pending read or search undo must not bring a removed mailbox back on screen.
          s.searchUndo = null;
          v.mailReturn = null;
          if (s.accountId === null || removed.some((account) => account.id === s.accountId)) {
            if (isMailView()) selectAccount(null);
            else s.accountId = null;
          }
        }
      }
      return result;
    } finally {
      v.snapshotsRunning--;
    }
  }
  // Re-reads the first `wanted` rows as sequential calls of at most mailCallMax rows. Returns
  // null if `superseded()` turns true while waiting, so the caller keeps the page it has.
  async function listLoaded(
    query: Record<string, unknown>,
    wanted: number,
    superseded: () => boolean,
  ): Promise<MailPage | null> {
    const seen = new Set<number>();
    const items: MailPage['items'] = [];
    let last: MailPage | null = null;
    for (let offset = 0; offset < wanted; offset += mailCallMax) {
      last = await call<MailPage>('list_mail', {
        query: { ...query, offset, limit: Math.min(mailCallMax, wanted - offset) },
      });
      if (superseded()) return null;
      // The list can shift between two calls; a row seen twice is kept once, at its first place.
      for (const item of last.items)
        if (!seen.has(item.id)) {
          seen.add(item.id);
          items.push(item);
        }
      if (last.next_offset === null) break;
    }
    return last && { ...last, items };
  }
  // keepLoaded: a background refresh re-reads every page already on screen, so it neither
  // drops the rows loaded with "Load more" nor moves the list under the reader.
  async function loadMail(append = false, keepLoaded = false) {
    if (!isMailView()) return;
    const request = ++v.listRequest;
    s.loading = true;
    const pageSize = s.search ? 20 : 60;
    if (append) v.appending = pageSize;
    else if (!keepLoaded) v.appending = 0;
    const search = s.search;
    const resume = v.mailReturn;
    const query = {
      folder: s.view, account_id: s.accountId, search: mailSearchQuery(search), threads: s.threads,
      sort: search ? mailSearchSort(search, s.searchSort) : '',
    };
    try {
      const result =
        (keepLoaded || resume) && !append
          ? await listLoaded(
              query,
              // next_offset counts the rows already requested, even when a refresh dropped some.
              Math.max(pageSize, resume?.loaded ?? (s.page.next_offset ?? s.page.items.length) + v.appending),
              () => request !== v.listRequest,
            )
          : await call<MailPage>('list_mail', {
              query: {
                ...query,
                offset: append ? s.page.next_offset || 0 : 0,
                cursor: append ? s.page.cursor ?? null : null,
                limit: pageSize,
              },
            });
      if (!result || request !== v.listRequest) return;
      v.appending = 0;
      const shown = withPageRows(result, result.items.map(rowShownAsRead));
      s.page = append ? { ...shown, items: [...s.page.items, ...shown.items] } : shown;
      const selected = s.selected;
      if (
        !append &&
        s.search !== s.displayedQuery &&
        selected &&
        !result.items.some((item) => item.message_ids.includes(selected.id))
      ) {
        s.selected = null;
        s.threadEmails = [];
        s.openingId = null;
        supersedeReads();
      }
      s.displayedQuery = s.search;
      s.searchError = '';
      s.listError = '';
      v.mailReturn = null;
      const id = resume?.id;
      if (resume && id !== undefined && resume.accountId === s.accountId && resume.search === search &&
          result.items.some((item) => item.message_ids.includes(id) || item.replies?.some((reply) => reply.id === id))) {
        void open(id, resume.reveal, 'resume');
      }
    } catch (e) {
      // Rows came or went above the next page: the list is read again from the top, a page longer.
      if (append && request === v.listRequest && e instanceof CommandError && e.code === 'list_changed')
        return await loadMail(false, true);
      if (request === v.listRequest) {
        if (s.search) s.searchError = errorText(e);
        else if (!s.page.items.length) s.listError = errorText(e);
        else notify(errorText(e), true);
      }
    } finally {
      if (request === v.listRequest) s.loading = false;
    }
  }
  /** The next page, also while the list is being read again: that read is replaced by one that ends a page further. */
  function loadMore() {
    if (!s.loading) return void loadMail(true);
    if (v.appending) return;
    v.appending = s.search ? 20 : 60;
    void loadMail(false, true);
  }
  /** Receipts arrive while their message is open: what the provider says of it follows its row. */
  function followReceipts(rows: Pick<EmailSummary, 'id' | 'pec'>[]) {
    const pec = rows.find((row) => row.id === s.selected?.id)?.pec;
    if (s.selected && pec && JSON.stringify(pec) !== JSON.stringify(s.selected.pec)) s.selected = { ...s.selected, pec };
  }
  async function refreshOnce() {
    try {
      await loadWorkspace();
      await loadMail(false, true);
      if (!s.threads) followReceipts(s.page.items);
      if (s.threads && s.selected) {
        const id = s.selected.id;
        const request = v.readRequest;
        const result = await call<Email[]>('read_mail_thread', { id });
        if (request === v.readRequest && s.selected?.id === id) {
          s.threadEmails = result.map(emailShownAsRead);
          followReceipts(result);
        }
      }
    } catch (e) {
      notify(errorText(e), true);
    }
  }
  // At most one pass runs and one waits behind it. A caller gets the first pass that starts
  // after its call, so it waits for the running pass to end plus one more, however many events
  // keep arriving; callers that arrive in the same pass share it. Never rejects.
  v.refresh ??= coalescing(refreshOnce);
  // The same discipline for a snapshot of the workspace alone (counters, drafts).
  v.refreshWorkspace ??= coalescing(async () => {
    try {
      await loadWorkspace();
    } catch (e) {
      notify(errorText(e), true);
    }
  });
  const refresh = () => v.refresh!();
  const refreshWorkspace = () => v.refreshWorkspace!();
  function settingsChanged(connection?: MailboxConnection) {
    if (connection && s.workspace) {
      // Discard snapshots started before the commit. The refresh can wait behind a mail read.
      ++v.workspaceRequest;
      s.workspace = {
        ...s.workspace,
        accounts: distinctAccountColors(connection.accounts),
        settings: { ...s.workspace.settings, settings_credential_receipt: connection.settings_credential_receipt },
      };
    }
    void refresh();
  }
  const currentFilter = (): ListFilter => ({
    folder: s.view,
    account_id: s.accountId,
    search: s.search,
    threads: s.threads,
  });
  // Events from one write arrive one by one: the rows they name are read once, shortly after the
  // first of them, instead of once per event.
  function wantRows(ids: number[]) {
    for (const id of ids) v.pendingRows.add(id);
    v.rowsTimer ??= setTimeout(() => {
      v.rowsTimer = undefined;
      void flushRows();
    }, 25);
  }
  async function flushRows() {
    const ids = [...v.pendingRows];
    v.pendingRows.clear();
    if (!ids.length || !isMailView()) return;
    const filter = currentFilter();
    // The list may have become a search or a conversation list since the event: it is not
    // patched row by row.
    if (filter.search.trim() || filter.threads) {
      void refresh();
      return;
    }
    // A list load is under way, or the events together name more rows than one read answers: the
    // pass that follows reads the list itself, after the change.
    if (s.loading || ids.length > readRowsMax) {
      void refresh();
      return;
    }
    const seq = ++v.rowsRequest;
    for (const id of ids) v.rowsLatest.set(id, seq);
    let rows: unknown;
    try {
      rows = await call<MailRow[]>('read_rows', { ids });
    } catch {
      // The rows could not be read: show what the backend holds instead.
      for (const id of ids) if (v.rowsLatest.get(id) === seq) v.rowsLatest.delete(id);
      void refresh();
      return;
    }
    const mine = ids.filter((id) => v.rowsLatest.get(id) === seq);
    for (const id of mine) v.rowsLatest.delete(id);
    // A newer read of all these rows answers for them. And a list the user moved to meanwhile
    // (another view, account, search or display) has these rows already, in their new state.
    // "Load more" or a reload of the same list does not make the answer stale: the rows are
    // patched in whatever page is on screen now.
    if (!mine.length || !sameFilter(filter, currentFilter())) return;
    // Without the flags a snoozed or set-aside message would still match the Inbox.
    if (!carriesFlags(rows)) {
      console.warn('read_rows answered rows without snoozed_until, set_aside, reminder_at or sent; reloading');
      void refresh();
      return;
    }
    followReceipts(rows.filter((row) => mine.includes(row.id)));
    const unknownCounts = s.page.next_offset !== null && s.page.unread_total != null &&
      mine.some((id) => !s.page.items.some((item) => item.id === id));
    s.page = applyRows(
      s.page,
      mine,
      rows.filter((row) => mine.includes(row.id)).map(rowShownAsRead),
      filter,
      Date.now() / 1000,
    );
    // An unseen row may have already contributed to the totals before the change.
    if (unknownCounts) void refresh();
  }
  // The backend's typed events (ADR-0007 decision 5, INV-004): each one changes what it names and
  // nothing else. Undo events are applied here; a changed message is one read_rows; the counters
  // and drafts are one snapshot; only conversations, a search or a bulk change reload the list.
  function onAppEvent(payload: unknown) {
    if (!s.workspace) return;
    const event = parseAppEvent(payload);
    if (!event) {
      // The payload no longer matches the TypeScript mirror of the backend's events: say so, and
      // show what the backend holds instead of going quiet.
      const kind = (payload as { kind?: unknown } | null)?.kind;
      console.warn('app-event not understood; reloading', kind);
      void refresh();
      return;
    }
    if (event.kind === 'notice') return notify(failureText(event.text), false, [], noticeTopic(event.text));
    // The synchronization changed the mailboxes: take the snapshot again.
    if (event.kind === 'accounts-changed') return void refreshWorkspace();
    if (event.kind === 'rules-changed') return void s.rulesVersion++;
    if (event.kind === 'history-unread')
      return void (s.historyUnread = enqueueHistoryNotice(s.historyUnread, { accountId: event.account_id, count: event.count }));
    // The first batch after a request is written: the folder shows what the server has.
    if (event.kind === 'history-progress' && s.fetchingFolder.includes(event.account_id))
      s.fetchingFolder = s.fetchingFolder.filter((id) => id !== event.account_id);
    // The activity log changed (centro attività): the footer re-reads its few rows and nothing else.
    if (event.kind === 'activity-changed') return void refreshActivity();
    // Progress events move the single activity indicator and nothing else: the
    // default branch of applyEvent leaves the page and the workspace untouched.
    s.backendActivities = applyActivityEvent(s.backendActivities, event, Date.now());
    if (event.kind === 'sync-progress') onSyncProgress(event.account_id, event.phase);
    // Without a mail list on screen, the next visit loads it.
    if (event.kind === 'email-changed' && !isMailView()) return;
    const workspace = s.workspace;
    if (!workspace) return;
    const effects = applyEvent(s.page, workspace, event, currentFilter());
    if (effects.workspace !== workspace) {
      // A snapshot taken before this event would take the change back.
      ++v.workspaceRequest;
      s.workspace = effects.workspace;
      if (v.snapshotsRunning) void refreshWorkspace();
    }
    if (effects.page !== s.page) s.page = effects.page;
    if (effects.reload) void refresh();
    else {
      if (effects.snapshot) void refreshWorkspace();
      if (effects.needsRows.length) wantRows(effects.needsRows);
    }
  }
  // The phase went to the indicator through applyActivityEvent; what is left is the error text,
  // which the event does not carry. The backend updates its status before it emits, so one pull
  // when a sync ends holds the errors (and clears the last ones after a clean run).
  function onSyncProgress(accountId: number, phase: SyncPhase) {
    v.syncEventAccounts.add(accountId);
    if (phase !== 'error') s.manualSyncError = '';
    if (phase !== 'syncing') void refreshSyncStatus();
  }
  async function refreshSyncStatus(): Promise<MailSyncStatus | null> {
    if (!desktop) return null;
    try {
      const result = await call<MailSyncStatus>('mail_sync_status');
      // An earlier snapshot must not overwrite a newer sync event.
      if (result.revision >= s.syncStatus.revision) s.syncStatus = result;
      return result;
    } catch (error) {
      notify(errorText(error), true);
      return null;
    }
  }
  // At startup a sync may already be running (its events went out before the listener existed):
  // the retained status restores its activity, unless a typed event for that account got here first.
  async function seedSyncActivities() {
    const result = await refreshSyncStatus();
    if (!result) return;
    for (const state of result.accounts) {
      if (state.phase !== 'syncing' || v.syncEventAccounts.has(state.account_id)) continue;
      s.backendActivities = applyActivityEvent(
        s.backendActivities,
        { kind: 'sync-progress', account_id: state.account_id, phase: 'syncing', added: 0 },
        Date.now(),
      );
    }
  }
  async function refreshRegional() {
    if (s.startup.phase !== 'ready' || !s.workspace) return;
    const previous = `${regionalLocale()}|${regionalTimeZone()}`;
    try {
      await loadWorkspace();
      if (previous !== `${regionalLocale()}|${regionalTimeZone()}`) await loadMail();
    } catch (error) {
      notify(errorText(error), true);
    }
  }
  async function init() {
    const request = ++v.startupRequest;
    s.startup = { phase: 'checking' };
    s.fatal = '';
    try {
      const edition = await call<AppEdition>('app_edition');
      let signIn = false;
      if (edition.kind === 'professional') {
        // A server change may clear the previous session. Read the snapshot after that check.
        await call('server_startup_check');
        const status = await call<{ connected: boolean }>('server_status');
        signIn = status.connected !== true;
      } else if (edition.kind !== 'self-hosted') {
        throw new Error(tr('Edizione di Qamille sconosciuta.', 'Unrecognized Qamille edition.'));
      }
      if (request !== v.startupRequest) return;
      s.professional = edition.kind === 'professional';
      await loadWorkspace();
      if (request !== v.startupRequest) return;
      if (signIn) {
        s.startup = { phase: 'sign-in', edition };
        return;
      }
      s.startup = { phase: 'ready' };
      // In Professional the account decides where the computation runs: reading it once sets right a mode saved otherwise.
      if (s.professional) void call('server_account_info').then(loadWorkspace).catch(() => {});
      await loadMail();
      void loadPeople();
      await tick();
      // What opens at the start is the first message that still asks to be read, in the order of the list; a pinned
      // conversation that was read stays at the top without taking the reader's place.
      const unread = new Set(s.page.items.filter((item) => !item.read).map((item) => item.id));
      const first = s.visibleOrder.find((id) => unread.has(id)) ?? s.visibleOrder[0] ?? s.page.items[0]?.id;
      if (first !== undefined) await open(first);
    } catch (e) {
      if (request === v.startupRequest) {
        s.startup = { phase: 'checking' };
        s.fatal = errorText(e);
      }
    }
  }
  // A snapshot of the backend that predates a mark must not show its message unread again.
  function emailShownAsRead<T extends { id: number; read: boolean }>(email: T): T {
    return !email.read && v.shownRead.has(email.id) ? { ...email, read: true } : email;
  }
  // A row of one message follows that message; a conversation row reads as read once all its
  // messages do, and the ones the interface knows nothing about count as unread.
  function rowShownAsRead<T extends EmailSummary>(item: T): T {
    return repliesShownAsRead(rowReadByMarks(item));
  }
  function rowReadByMarks<T extends EmailSummary>(item: T): T {
    if (item.read || !item.message_ids.some((id) => v.shownRead.has(id))) return item;
    const read = item.message_ids.every(
      (id) => v.shownRead.has(id) || s.threadEmails.some((email) => email.id === id && email.read),
    );
    return read ? { ...item, read } : item;
  }
  // The replies a row carries follow the same marks: one the interface has shown read stays read
  // until the backend has said so too.
  function repliesShownAsRead<T extends EmailSummary>(item: T): T {
    if (!item.replies?.some((reply) => !reply.read && v.shownRead.has(reply.id))) return item;
    return {
      ...item,
      replies: item.replies.map((reply) =>
        !reply.read && v.shownRead.has(reply.id) ? { ...reply, read: true } : reply,
      ),
    };
  }
  // Whether the Inbox counter counts this message while it is unread: it sits in the Inbox, is
  // not done and not snoozed. A list row tells so only for a one-message row in the Inbox view.
  function countedInInbox(id: number) {
    const email = s.selected?.id === id ? s.selected : s.threadEmails.find((item) => item.id === id);
    if (email)
      return (
        email.folder === 'Inbox' &&
        !email.done &&
        !(email.snoozed_until && email.snoozed_until > Date.now() / 1000)
      );
    return s.view === 'Inbox' && !s.search && s.page.items.some((item) => item.message_ids.includes(id));
  }
  function setInboxCount(count: number) {
    const workspace = s.workspace;
    if (workspace) s.workspace = { ...workspace, counts: { ...workspace.counts, Inbox: count } };
  }
  // INV-006: the message reads as read before the backend has said so, in the list, on screen and
  // in the Inbox counter. `read = false` takes the mark back. Repeating a call changes nothing, so
  // a message is neither counted twice nor restored twice.
  function markReadLocally(id: number, read: boolean) {
    const lowered = v.shownRead.get(id);
    if (read && lowered === undefined) {
      const counted = countedInInbox(id);
      v.shownRead.set(id, counted);
      if (counted && s.workspace) setInboxCount(Math.max(0, (s.workspace.counts.Inbox ?? 0) - 1));
    } else if (!read) {
      // Only a mark made here can be taken back: a message that was read all along stays read.
      if (lowered === undefined) return;
      v.shownRead.delete(id);
      if (lowered && s.workspace) setInboxCount((s.workspace.counts.Inbox ?? 0) + 1);
    }
    if (s.selected?.id === id && s.selected.read !== read) s.selected = { ...s.selected, read };
    if (s.threadEmails.some((email) => email.id === id && email.read !== read))
      s.threadEmails = s.threadEmails.map((email) => (email.id === id ? { ...email, read } : email));
    if (s.page.items.some((item) => item.message_ids.includes(id)))
      s.page = withPageRows(
        s.page,
        s.page.items.map((item) =>
          !item.message_ids.includes(id)
            ? item
            : read
              ? rowShownAsRead(item)
              : item.read
                ? { ...item, read: false }
                : item,
        ),
      );
    // A reply under a row is a message of its own: its dot and the blue mark of the arrow follow.
    if (s.page.items.some((item) => item.replies?.some((reply) => reply.id === id && reply.read !== read)))
      s.page = {
        ...s.page,
        items: s.page.items.map((item) =>
          item.replies?.some((reply) => reply.id === id && reply.read !== read)
            ? { ...item, replies: item.replies.map((reply) => (reply.id === id ? { ...reply, read } : reply)) }
            : item,
        ),
      };
    // So is one that "Show more" loaded after the list was read: it is a copy kept beside the page.
    patchExtraRead(id, read);
  }
  async function open(id: number, reveal = true, intent: 'read' | 'resume' = 'read') {
    if (reveal) {
      setShowReader(true);
      setListCursor(null);
    }
    if (s.openingId === id && v.resumingId === null) return;
    if (shownOnly(id) && !s.openedShownOnly.has(id)) s.openedShownOnly = new Set([...s.openedShownOnly, id]);
    const request = supersedeReads();
    if (intent === 'resume') v.resumingId = id;
    const row =
      s.page.items.find((item) => item.message_ids.includes(id)) ||
      s.page.items.find((item) => item.replies?.some((reply) => reply.id === id)) ||
      ((listed) => s.page.items.find((item) => item.id === listed))(selectedListId());
    const section = row ? (s.sectionLocks[row.id] ?? row.section) : undefined;
    // The reader keeps the message it shows until this one arrives (INV-006), or cannot be read.
    s.openingId = id;
    if (section && row && s.sectionLocks[row.id] !== section)
      s.sectionLocks = { ...s.sectionLocks, [row.id]: section };
    // A row that stands for this one message tells at once that it is unread: show it read from
    // the click on. A conversation row cannot say which of its messages is unread; that waits
    // for the message itself.
    if (intent === 'read' && (
      v.shownRead.has(id) ||
      s.page.items.some((item) => !item.read && item.message_ids.length === 1 && item.message_ids[0] === id) ||
      // A reply says for itself whether it is unread, so it reads as read from the click on too.
      s.page.items.some((item) => item.replies?.some((reply) => reply.id === id && !reply.read))
    )) {
      if (!v.shownRead.has(id)) v.earlyMarks.set(id, request);
      markReadLocally(id, true);
      v.markOwner.set(id, request);
    }
    let sent = false;
    let answered = false;
    try {
      const email = await call<Email>('read_mail', { id });
      // The answer settles the mark made at the click: from here it is the ordinary one.
      if (v.earlyMarks.get(id) === request) v.earlyMarks.delete(id);
      if (request !== v.readRequest) return;
      // Opening a message of the conversation on screen keeps the conversation.
      if (!s.threadEmails.some((item) => item.id === email.id)) s.threadEmails = [];
      s.selected = email;
      s.openingId = null;
      if (s.threads) {
        void call<Email[]>('read_mail_thread', { id })
          .then((conversation) => {
            if (request === v.readRequest && s.selected?.id === id)
              s.threadEmails = conversation.map(emailShownAsRead);
          })
          .catch((error) => {
            if (request === v.readRequest) notify(errorText(error), true);
          });
      }
      // Navigating back must preserve an explicit unread mark, even one made on another device.
      if (intent === 'resume') return;
      if (email.read) {
        // The backend had it read already, so the row that said otherwise was out of date.
        answered = true;
        if (v.shownRead.delete(id)) void refresh();
      } else {
        markReadLocally(id, true);
        v.markOwner.set(id, request);
        sent = true;
        await call('mail_action', { id, action: 'markAsSeen', value: null });
        answered = true;
        v.shownRead.delete(id);
        if (request !== v.readRequest) return;
        // A search is not run again, which could reorder it; the mark is already in its rows.
        if (s.search) await loadWorkspace();
        else await refresh();
      }
    } catch (e) {
      if (request === v.readRequest) {
        s.readFailed = { id, message: e instanceof Error ? e.message : String(e), code: e instanceof CommandError ? e.code : undefined };
        if (id === s.selected?.id || !readFailure()) {
          // The message is on screen, or no row stands for it: there is nothing to put in the reader.
          s.readFailed = null;
          notify(errorText(e), true);
        } else {
          s.selected = null;
          s.threadEmails = [];
          // The reload drops the row of a message that is gone, and the reader's words with it.
          if (s.readFailed.code === 'not_found')
            void refresh().then(() => {
              if (s.readFailed?.id === id && !readFailure()) notify(errorText(e), true);
            });
        }
      }
      // The backend did not take the mark: show what it holds.
      if (sent) void refresh();
    } finally {
      if (v.earlyMarks.get(id) === request) v.earlyMarks.delete(id);
      if (v.markOwner.get(id) === request) {
        v.markOwner.delete(id);
        // Nothing was marked on the backend (older click, error): the message is still unread.
        if (!answered) markReadLocally(id, false);
      }
      if (request === v.readRequest) {
        s.openingId = null;
        v.resumingId = null;
      }
    }
  }
  /** Goes to `next` (and `account`). `then` runs once the view is there: at once, or after the
   *  unsaved-settings question let the user leave; never if they stay. */
  function navigate(next: Folder | 'Mail', account?: { id: number | null }, then?: () => void) {
    if (s.view === 'Settings' && next !== 'Settings' && s.settingsDirty) {
      // A close waiting for the question is over: the question is about this view now.
      answerClose(false);
      s.leaveTarget = next;
      v.leaveAccount = account ?? null;
      v.afterLeave = then ?? null;
      return;
    }
    if (account) s.accountId = account.id;
    goTo(next);
    then?.();
  }
  async function finishLeaving(save: boolean) {
    const target = s.leaveTarget;
    const account = v.leaveAccount;
    const after = v.afterLeave;
    v.leaveAccount = null;
    v.afterLeave = null;
    if (save && !(await settingsPanel.current?.save())) {
      s.leaveTarget = null;
      // The save failed and says why: the window stays.
      answerClose(false);
      return;
    }
    if (!save) settingsPanel.current?.discard();
    s.leaveTarget = null;
    s.settingsDirty = false;
    if (target === 'close') answerClose(true);
    else if (target) {
      if (account) s.accountId = account.id;
      goTo(target);
      after?.();
    }
  }
  /** Answers the window close waiting for the unsaved-settings question: `true` lets it go on through the
   *  other guards. It never closes the window again by itself: «Esci» and «Riavvia e aggiorna» stay what
   *  they were, instead of ending with the window in the tray. */
  function answerClose(leave: boolean) {
    const answer = v.closeAnswer;
    v.closeAnswer = null;
    answer?.(leave);
  }
  function goTo(target: Folder | 'Mail') {
    if (target === 'Mail' && isMailView()) return;
    const next = target === 'Mail' ? v.mailReturn?.folder ?? 'Inbox' : target;
    if (special.has(next)) {
      if (isMailView() && !v.mailReturn) {
        v.mailReturn = {
          folder: s.view, accountId: s.accountId, search: s.displayedQuery, sort: s.searchSort,
          id: shownMessageId() ?? v.resumingId ?? undefined, loaded: s.page.items.length, reveal: showReader,
        };
      }
    } else if (target !== 'Mail') v.mailReturn = null;
    const resume = target === 'Mail' ? v.mailReturn : null;
    if (next === 'Calendar') setCalendarVisited(true);
    if (next === 'Assistant') setAssistantVisited(true);
    setSidebarOpen(false);
    setShowReader(false);
    s.filtersOpen = false;
    clearTimeout(v.searchTimer);
    s.view = next;
    s.search = resume?.search ?? '';
    s.searchInput = s.search;
    s.searchError = '';
    s.listError = '';
    s.displayedQuery = '';
    s.searchSort = resume?.sort ?? '';
    s.searchUndo = null;
    s.selected = null;
    s.openingId = null;
    s.threadEmails = [];
    s.sectionLocks = {};
    supersedeReads();
    ++v.listRequest;
    s.page = emptyPage();
    s.fetchingFolder = [];
    void loadMail();
    fetchFolder(next);
  }
  // Gmail's Trash is not in All Mail: opening it asks the server for its newest messages, unless
  // the account already lists Spam and Trash (Settings → Search). Spam has no view of its own: a
  // search with in:spam reads it on the server.
  function fetchFolder(next: Folder) {
    if (!desktop || next !== 'Trash') return;
    const accounts = (s.workspace?.accounts ?? []).filter(
      (account) =>
        account.kind === 'Gmail' &&
        (s.accountId === null || account.id === s.accountId) &&
        !account.storage_policy.include_spam_trash,
    );
    s.fetchingFolder = accounts.map((account) => account.id);
    // A batch that fails sends no progress: the line does not stay forever.
    const shown = s.fetchingFolder;
    setTimeout(() => {
      if (s.fetchingFolder === shown) s.fetchingFolder = [];
    }, 60_000);
    for (const account of accounts)
      void call('history_fetch_folder', { accountId: account.id, folder: next }).catch((e) => {
        s.fetchingFolder = s.fetchingFolder.filter((id) => id !== account.id);
        notify(errorText(e), true);
      });
  }
  /** The settings, at one of their sections. */
  function openSettings(section: string) {
    navigate('Settings');
    void tick().then(() => settingsPanel.current?.showSection(section));
  }
  function selectAccount(id: number | null) {
    // Account buttons filter mail, so pages without mail hand over to the inbox.
    if (!isMailView()) return navigate('Inbox', { id });
    v.mailReturn = null;
    s.searchUndo = null;
    s.accountId = id;
    s.selected = null;
    s.openingId = null;
    s.threadEmails = [];
    s.sectionLocks = {};
    supersedeReads();
    s.page = emptyPage();
    void loadMail();
  }
  function setThreads(value: boolean) {
    if (s.threads === value) return;
    v.mailReturn = null;
    s.searchUndo = null;
    s.threads = value;
    savePreference('mail-display', value ? 'threads' : 'emails');
    s.selected = null;
    s.openingId = null;
    s.threadEmails = [];
    s.sectionLocks = {};
    supersedeReads();
    s.page = emptyPage();
    void loadMail();
  }
  function setSidebarCollapsed(collapsed: boolean) {
    s.sidebarCollapsed = collapsed;
    savePreference('sidebar-collapsed', String(collapsed));
  }
  /** A click on an activity row opens the list or the settings page it belongs to. */
  function openActivity(activity: Activity) {
    switch (activity.kind) {
      case 'index':
      case 'history':
      case 'model':
        openSettings('Search');
        break;
      case 'contacts':
        navigate('Contacts');
        break;
      case 'sync':
        navigate('Inbox');
        break;
      case 'confirming':
        break;
    }
  }
  function find(immediate = false) {
    v.mailReturn = null;
    s.listError = '';
    // The old message can still match the new search while the pending one does not.
    if (s.openingId !== null) {
      supersedeReads();
      s.openingId = null;
    }
    s.readFailed = null;
    setShowReader(false);
    clearTimeout(v.searchTimer);
    ++v.listRequest;
    const run = () => {
      s.search = s.searchInput.trim();
      if (!s.search) s.searchSort = '';
      void loadMail();
    };
    if (immediate) run();
    else v.searchTimer = setTimeout(run, 250);
  }
  function sortSearch(value: string) {
    s.searchSort = value;
    void loadMail();
  }
  function applySearch(query: string, recovery?: 'broaden' | 'allAccounts') {
    if (recovery) {
      // The values are replaced, never edited in place, so keeping them is a snapshot.
      s.searchUndo = {
        query: s.searchInput,
        page: s.page,
        sort: s.searchSort,
        accountId: s.accountId,
        selected: s.selected,
        threadEmails: s.threadEmails,
        scroll: document.querySelector('.mail-scroll')?.scrollTop || 0,
      };
      if (recovery === 'allAccounts') s.accountId = null;
    } else s.searchUndo = null;
    s.searchInput = query;
    find(true);
  }
  function undoSearch() {
    if (!s.searchUndo) return;
    clearTimeout(v.searchTimer);
    ++v.listRequest;
    supersedeReads();
    s.openingId = null;
    const previous = s.searchUndo;
    s.searchInput = s.search = s.displayedQuery = previous.query;
    s.searchSort = previous.sort;
    s.accountId = previous.accountId;
    s.page = previous.page;
    s.selected = previous.selected;
    s.threadEmails = previous.threadEmails;
    s.searchUndo = null;
    s.searchError = '';
    s.loading = false;
    requestAnimationFrame(() => {
      const list = document.querySelector('.mail-scroll');
      if (list) list.scrollTop = previous.scroll;
    });
  }
  const mailToday = () => todayISO(regionalTimeZone());
  /** The kept search the list shows now. */
  const openSearch = () => {
    const { workspace } = s;
    if (!workspace || !isMailView() || !s.search) return undefined;
    const shown = { query: s.search, accountId: s.accountId, sort: s.searchSort };
    const open = workspace.saved_searches.filter((search) => isOpen(search, shown, workspace.accounts, mailToday()));
    // Of two with the same filters in another order, the one written as the text on screen.
    return open.find((search) => savedRun(search, workspace.accounts, mailToday()).query === s.search) ?? open[0];
  };
  /** Runs a kept search. One that cannot run as it was kept opens in its editor: it never becomes a wider search. */
  function runSearch(search: SavedSearch) {
    if (search.problem) return editSearch(search);
    if (!isMailView()) return navigate('Inbox', undefined, () => runSearch(search));
    const run = savedRun(search, s.workspace?.accounts ?? [], mailToday());
    clearTimeout(v.searchTimer);
    setShowReader(false);
    setSidebarOpen(false);
    s.filtersOpen = false;
    s.searchError = '';
    s.searchInput = s.search = run.query;
    s.searchSort = search.sort;
    selectAccount(run.accountId);
  }
  function editSearch(search: SavedSearch, opener = document.activeElement as HTMLElement | null) {
    searchOpener.current = opener;
    s.filtersOpen = false;
    s.searchEditor = search;
  }
  function keepSearch() {
    const accounts = s.workspace?.accounts ?? [];
    editSearch(
      openSearch() ?? proposal({ query: s.search, accountId: s.accountId, sort: s.searchSort }, accounts, mailToday(), regionalLocale()),
      searchElement.current,
    );
  }
  async function searchSaved(saved: SavedSearch) {
    const before = s.searchEditor;
    const run = !before?.id || !!before.problem || openSearch()?.id === saved.id;
    s.searchEditor = null;
    await loadWorkspace();
    if (run && openSearch()?.id !== saved.id) runSearch(saved);
  }
  async function searchAction(search: SavedSearch, action: string) {
    if (action === 'open') return runSearch(search);
    if (action === 'edit') return editSearch(search);
    if (action === 'delete') return void (s.searchRemoval = search);
    const ids = (s.workspace?.saved_searches ?? []).map(({ id }) => id);
    const from = ids.indexOf(search.id);
    ids.splice(from + (action === 'up' ? -1 : 1), 0, ...ids.splice(from, 1));
    await changeSearches('order_searches', { ids });
  }
  async function changeSearches(command: 'order_searches' | 'delete_search', args: Record<string, unknown>) {
    try {
      await call(command, args);
    } catch (error) {
      notify(errorText(error), true);
    }
    // Also after a refusal: something else changed them, and the sidebar shows what they are now.
    await loadWorkspace();
  }
  async function searchRemote(more = false) {
    if (s.remoteBusy || !s.search || s.search !== s.searchInput.trim()) return;
    s.remoteBusy = true;
    const activeQuery = s.search;
    const accountId = s.accountId;
    const inScope = () => isMailView() && s.search === activeQuery && s.accountId === accountId;
    const cursor = more && s.remoteQuery === activeQuery && s.remoteAccount === accountId ? s.remoteNext : null;
    try {
      const result = await call<{
        added: number;
        errors: string[];
        next: unknown;
        local_only: boolean;
        notice: string | null;
      }>('search_remote_mail', {
        query: mailSearchQuery(activeQuery),
        accountId,
        cursor,
      });
      if (!inScope()) return;
      if (result.errors.length) notify(result.errors.map((error) => failureText(error)).join('\n'), true);
      if (result.local_only && result.notice) notify(backendText(result.notice));
      s.remoteQuery = activeQuery;
      s.remoteAccount = accountId;
      s.remoteNext = result.next ?? null;
      await refresh();
    } catch (error) {
      if (inScope()) notify(errorText(error), true);
    } finally {
      s.remoteBusy = false;
    }
  }
  async function cancelRemote() {
    try {
      await call('cancel_remote_search');
    } catch (error) {
      notify(errorText(error), true);
    }
  }
  function setBusy(ids: number[], on: boolean) {
    s.busyIds = on
      ? new Set([...s.busyIds, ...ids])
      : new Set([...s.busyIds].filter((id) => !ids.includes(id)));
  }
  // Messages with a queued action that takes them out of the list.
  function departingMessages() {
    const gone = new Set<number>();
    const filter = currentFilter();
    for (const pending of s.workspace?.undo_actions ?? [])
      if (
        pending.status !== 'failed' &&
        pending.operation.kind === 'mail' &&
        leavesList(pending.operation.action, filter)
      )
        gone.add(pending.operation.email_id);
    return gone;
  }
  // Rows whose every message has a queued action that takes it out of the list. The reload that
  // drops them may still be running, so triage must not step onto them.
  function departingRows() {
    const gone = departingMessages();
    return new Set(
      s.page.items
        .filter((item) => item.message_ids.length && item.message_ids.every((m) => gone.has(m)))
        .map((item) => item.id),
    );
  }
  // The ids are busy only while the backend accepts the action. Reloading the list, moving on
  // to the next message and re-reading the current one start afterwards and block nothing.
  // A message the list shows without holding it (the user's own reply in Sent, under an Inbox
  // conversation) can be read and answered, but nothing is done to it from this view (INV-002).
  // A message opened as shown-only stays so until the view changes, even once its conversation has
  // left the list (moved to another folder, a rule, another window): it still lives in Sent.
  function shownOnly(id: number) {
    return (
      !s.page.items.some((item) => item.message_ids.includes(id)) &&
      (s.openedShownOnly.has(id) || s.page.items.some((item) => repliesOf(item).some((reply) => reply.id === id)))
    );
  }
  const selectedInView = () => !s.selected || !shownOnly(s.selected.id);
  // A pin holds the whole conversation (mail.rs, `list_mail`): the row of the list says so for a reply that came after
  // the pinned message, the message itself does not.
  const selectedPinned = () => {
    const id = s.selected?.id;
    return id !== undefined && s.page.items.some((item) => item.pinned && (item.id === id || item.message_ids.includes(id)));
  };
  async function action(id: number, a: string, value?: string, ids: number[] = [id]) {
    if (ids.some((messageId) => s.busyIds.has(messageId) || shownOnly(messageId))) return;
    // The reader keeps a message that was just sent away until the next one arrives, with its
    // buttons live: sending it away twice would queue the action twice.
    if (
      openingOther() &&
      leavesList(a, currentFilter()) &&
      s.selected &&
      ids.includes(s.selected.id) &&
      departingMessages().has(s.selected.id)
    )
      return;
    const shown = shownMessageId();
    const leaving = shown !== undefined && ids.includes(shown) && leavesList(a, currentFilter());
    // The list order and the position in it when the action was pressed.
    const orderBefore = [...s.visibleOrder];
    // The entry of the list the reader's message stands for: its own line when the list shows it by
    // itself (a reply under an open conversation), else the row that holds it. Triage goes on from
    // there, not from the row of the whole conversation.
    const leftEntry = s.selected && orderBefore.includes(s.selected.id) ? s.selected.id : rowOfSelected() ?? selectedListId();
    const positionBefore = leftEntry === null ? -1 : orderBefore.indexOf(leftEntry);
    setBusy(ids, true);
    const batch: number[] = [];
    if (ids.length > 1) v.batches.push(batch);
    try {
      const failure = await queueSelection(ids, async (messageId) => {
        const pending = await call<UndoAction>('queue_mail_action', {
          id: messageId,
          action: a,
          value: value || null,
        });
        batch.push(pending.id);
        queued(pending);
      });
      if (failure) {
        const { accepted, remaining, error } = failure;
        if (ids.length === 1) notify(errorText(error), true);
        else notify(tr(
          `Accodati in locale ${accepted} di ${ids.length}. Errore sul messaggio #${remaining[0]}, saltati ${remaining.length - 1}. L’esito sul server è separato. ${errorText(error)}`,
          `Queued locally ${accepted} of ${ids.length}. Error on message #${remaining[0]}, skipped ${remaining.length - 1}. Server processing is separate. ${errorText(error)}`,
        ), true, [{
          label: tr(`Riprova i restanti (${remaining.length})`, `Retry remaining (${remaining.length})`),
          run: () => void action(remaining[0], a, value, remaining),
        }]);
        void refresh();
        return;
      }
      // Nothing to say here: the messages already have one notice, with their count and Undo.
    } finally {
      setBusy(ids, false);
    }
    const reloaded = refresh();
    // The selection may have moved while the backend was answering.
    const stillShown = shownMessageId();
    if (stillShown === undefined || !ids.includes(stillShown)) return;
    try {
      if (leaving) {
        // Triage continues on the next message, so the reader never goes blank mid-flow. The next
        // row comes from the order before the reload; if it has vanished by now, open() reports
        // the failed read and the reload that follows drops the row.
        const departing = departingRows();
        const goneMessages = departingMessages();
        const isRow = (entryId: number) => s.page.items.some((item) => item.id === entryId);
        const next = [
          ...orderBefore.slice(positionBefore + 1),
          ...orderBefore.slice(0, Math.max(positionBefore, 0)).reverse(),
        ].find(
          (entryId) =>
            entryId !== leftEntry &&
            !departing.has(entryId) &&
            // A reply on its own line leaves with its message; and one that is only shown (the
            // user's own reply in Sent) cannot be triaged, so the reader would stall on it.
            !(!isRow(entryId) && (goneMessages.has(entryId) || shownOnly(entryId))) &&
            s.visibleOrder.includes(entryId),
        );
        let opened: Promise<void> | undefined;
        if (next !== undefined) opened = open(next);
        else {
          s.selected = null;
          s.threadEmails = [];
          supersedeReads();
        }
        // Focus is restored once the list has settled; rows can be rebuilt by the reload.
        await Promise.all([reloaded, opened]);
        // If the next message could not be opened, the one sent away must not stay on screen.
        if (s.openingId === null && s.selected && ids.includes(s.selected.id)) {
          s.selected = null;
          s.threadEmails = [];
        }
        await restoreListFocus();
      } else if (s.selected) {
        const selectedId = s.selected.id;
        const request = v.readRequest;
        // Actions on one message are no longer serialised, so their re-reads overlap: only the
        // newest one may show its result. A separate counter, because ++readRequest would also
        // cancel an open() of another message.
        const seq = ++v.rereadSeq;
        const email = await call<Email>('read_mail', { id: selectedId });
        if (seq === v.rereadSeq && request === v.readRequest && s.selected?.id === selectedId)
          s.selected = emailShownAsRead(email);
      }
    } catch (e) {
      notify(errorText(e), true);
      await refresh();
    }
  }
  // The rows as the list holds them now, and the messages they stand for: a conversation row
  // acts on every message of it the view holds, as its pin button does.
  const listedRows = (rowIds: number[]) =>
    rowIds
      .map((rowId) => s.page.items.find((item) => item.id === rowId))
      .filter((row): row is EmailSummary => !!row);
  const messagesOf = (rows: EmailSummary[]) => rows.flatMap((row) => (s.threads ? row.message_ids : [row.id]));
  // The native menu of list rows (lib/row-menu.ts, docs/aspetto-nativo.md rule 33). `rowIds` are the
  // rows it is for: the one right-clicked, or every ticked one. It acts without opening the row,
  // through the paths the row and the reader use and with their locks; the focus is back on the row.
  async function openRowMenu(id: number, at: { x: number; y: number }, rowIds: number[]) {
    const rows = listedRows(rowIds);
    if (!rows.length) return;
    const locked = messagesOf(rows).some((messageId) => s.busyIds.has(messageId) || shownOnly(messageId));
    const choice = await showRowMenu(rowMenuEntries(rows, s.view, locked, tr, !!s.search.trim()), at);
    mailRowButton(id)?.focus();
    if (choice) await rowsChoice(id, rowIds, choice, true);
  }
  // What the row menu, or the bar of the ticked rows, chose for `rowIds`; `id` is the row it was asked
  // from. `moveFocus`: rows sent away leave the focus on the next row, as triage does (the bar keeps it).
  async function rowsChoice(id: number, rowIds: number[], choice: string, moveFocus: boolean) {
    if (choice === 'reply' || choice === 'reply-all' || choice === 'forward') {
      await compose(id, choice === 'forward', choice === 'reply-all');
      return;
    }
    if (choice === 'original') return showOriginal(id, mailRowButton(id));
    if (choice === 'rule') {
      const [row] = listedRows([id]);
      if (row) createRule(row, mailRowButton(id));
      return;
    }
    const command = rowMenuAction(choice);
    // The list may have changed while the menu was open: a row that left is not acted on.
    const rows = listedRows(rowIds);
    const messages = messagesOf(choice === 'archive' ? rows.filter((row) => rowCanArchive(row, s.view, !!s.search.trim())) : rows);
    if (!command || !messages.length) return;
    // `action` moves the focus itself when the message on show is among them.
    if (moveFocus && leavesList(command.action, currentFilter()) && !messages.some((message) => message === shownMessageId())) {
      const listed = s.visibleOrder.filter((entry) => s.page.items.some((item) => item.id === entry));
      const from = listed.indexOf(id);
      const next = [...listed.slice(from + 1), ...listed.slice(0, Math.max(from, 0)).reverse()].find(
        (entry) => !rowIds.includes(entry),
      );
      (next === undefined ? document.querySelector<HTMLElement>('.mail-list h1') : mailRowButton(next))?.focus();
    }
    await action(id, command.action, command.value, messages);
  }
  async function restoreListFocus() {
    if (mailPanes === 1) setShowReader(false);
    await tick();
    const active = document.activeElement;
    // A button of the reader belonged to the message that was sent away.
    if (
      active &&
      active !== document.body &&
      !(active as HTMLButtonElement).disabled &&
      !active.matches('[data-slot="content-split-aside"]') &&
      !active.closest('.reader')
    )
      return;
    (selectedRowButton() || document.querySelector<HTMLElement>('.mail-list h1'))?.focus();
  }
  // An exit animation or a single-pane layout can leave a row mounted but unreachable.
  function mailRowButton(id: number | null) {
    if (id === null) return null;
    return document.querySelector<HTMLElement>(
      `:is([data-row-id="${id}"] [data-mail-open], [data-reply-id="${id}"] [data-reply-open]):not([hidden] *, [inert] *)`,
    );
  }
  function selectedRowButton() {
    return mailRowButton(selectedListId());
  }
  function queued(pending: UndoAction) {
    ++v.workspaceRequest;
    const workspace = s.workspace;
    if (workspace)
      s.workspace = {
        ...workspace,
        undo_actions: [...workspace.undo_actions.filter((a) => a.id !== pending.id), pending],
      };
  }
  /** Takes back the actions of a notice, or of the last command: one, or the messages that share it. */
  async function undoPending(actions: UndoAction[]) {
    const asked = actions.filter(({ id }) => !v.undoing.has(id));
    if (!asked.length) return;
    for (const { id } of asked) v.undoing.add(id);
    try {
      // Newest first, as steps are taken back, and each is tried: one that can no longer be taken back does not keep
      // the others. What follows (the message opened again, the draft) is for the newest that came back.
      let restored: UndoAction | undefined;
      const failures: unknown[] = [];
      for (const action of [...asked].reverse()) {
        try {
          await call('undo_action', { id: action.id });
          restored ??= action;
        } catch (error) {
          failures.push(error);
        }
      }
      if (failures.length) notify(errorText(failures[0]), true);
      await refresh();
      if (!restored) return;
      const op = restored.operation;
      if (op.kind === 'mail') {
        // A message put away from its row without being opened comes back as it was: opening it would mark it read.
        if (s.page.items.some((e) => e.read && e.message_ids.includes(op.email_id))) await open(op.email_id);
      } else {
        // The page may still wait for its newest snapshot: what it holds can be older than the last save, or miss the draft.
        const { drafts } = await call<Workspace>('workspace_snapshot');
        const draft = drafts.find((d) => d.id === op.draft_id);
        if (draft) openComposer(draft);
      }
    } catch (error) {
      notify(errorText(error), true);
      await refresh();
    } finally {
      for (const { id } of asked) v.undoing.delete(id);
    }
  }
  async function dismissPending(id: number) {
    try {
      await call('dismiss_action', { id });
      await loadWorkspace();
    } catch (error) {
      notify(errorText(error), true);
    }
  }
  /** The notice of an unfinished action went with the focus its button had: the focus goes back to the list, where the
   *  arrows move, or to the page. */
  async function afterDismissal() {
    await tick();
    if (document.activeElement !== document.body) return;
    (selectedRowButton() ||
      document.querySelector<HTMLElement>('.mail-list h1:not([hidden] *, [inert] *)') ||
      document.querySelector<HTMLElement>('[data-slot=app-shell-content]'))?.focus();
  }
  async function compose(replyTo: number | null = null, forward = false, everyone = false) {
    const accountId = replyTo === null ? s.accountId : null;
    const key = JSON.stringify([accountId, replyTo, forward, everyone]);
    if (v.creatingDrafts.has(key)) return false;
    v.creatingDrafts.add(key);
    // The control that asked for the composer, before the draft is made: that wait can move the focus.
    const opener = commandsOpen ? paletteOpener.current : document.activeElement;
    try {
      // Reply All keeps this source even if the reader moves on during the request.
      const selected = s.selected;
      const source = everyone && replyTo !== null
        ? selected?.id === replyTo ? selected : await call<Email>('read_mail', { id: replyTo })
        : null;
      let draft = await call<Draft>('create_draft', { accountId, replyTo, forward });
      if (source) {
        const own = ownAddresses(s.workspace?.accounts ?? []);
        try {
          draft = await call<Draft>('save_draft', {
            draft: { ...draft, ...replyAllRecipients(source, draft.to, own) },
            importLeaseIds: [],
          });
        } catch (error) {
          await call('discard_draft', { id: draft.id }).catch(() => {});
          throw error;
        }
      }
      if (commandsOpen) {
        setCommandsOpen(false);
        await tick();
      }
      openComposer(draft, opener);
      void refreshWorkspace();
      return true;
    } catch (e) {
      notify(errorText(e), true);
      return false;
    } finally {
      v.creatingDrafts.delete(key);
    }
  }
  // A mailto: link, of a message or of another program (lib/mailto.ts, rule 32): a new message from the
  // account in view, as «Nuovo messaggio» makes it, filled with the link's fields and opened. Never sent
  // from here: the person reads it and sends it.
  async function composeMailto(fields: MailtoFields) {
    const opener = document.activeElement;
    try {
      const created = await call<Draft>('create_draft', { accountId: s.accountId, replyTo: null, forward: false });
      let draft: Draft;
      try {
        draft = await call<Draft>('save_draft', { draft: { ...created, ...mailtoDraft(fields) }, importLeaseIds: [] });
      } catch (e) {
        // Without the link's fields the new draft is empty: it does not stay in Drafts.
        await call('discard_draft', { id: created.id }).catch(() => {});
        throw e;
      }
      openComposer(draft, opener);
      await loadWorkspace();
    } catch (e) {
      notify(errorText(e), true);
    }
  }
  // The reader's arrows: the row before or after the one on show, in the order the list shows them.
  function readerPosition() {
    const listed = selectedListId();
    return listed === null ? 0 : s.visibleOrder.indexOf(listed) + 1;
  }
  function stepReader(delta: number) {
    const position = readerPosition();
    const next = position - 1 + delta;
    if (position > 0 && next >= 0 && next < s.visibleOrder.length) void openFromReader(s.visibleOrder[next]);
  }
  /** Opens a message from a button of the reader. The buttons of a message that could not be read go with it: the focus
   *  one of them had goes to the row, or to the reader. */
  async function openFromReader(id: number) {
    const failed = !!readFailure();
    await open(id);
    if (!failed) return;
    await tick();
    if (document.activeElement !== document.body) return;
    (selectedRowButton() ?? document.querySelector<HTMLElement>('[data-slot="content-split-main"]'))?.focus();
  }
  function openComposer(draft: Draft, opener: Element | null = document.activeElement) {
    if (opener instanceof HTMLElement && opener !== document.body && !opener.closest('.composer-panel'))
      v.composerOpeners.set(draft.id, opener);
    if (!s.composers.some((item) => item.id === draft.id)) {
      s.composers = [...s.composers, structuredClone(draft)];
    }
    s.activeComposerId = draft.id;
  }
  // `returnFocus` is false when another composer takes the place of this one (a copy of the draft).
  function closeComposer(id: number, returnFocus = true) {
    s.composers = s.composers.filter((draft) => draft.id !== id);
    if (s.activeComposerId === id) s.activeComposerId = null;
    const opener = v.composerOpeners.get(id);
    v.composerOpeners.delete(id);
    if (returnFocus) void restoreComposerFocus(id, opener);
  }
  // A composer that closes (sent, saved, discarded) fades out with the focus still in it, or leaves it on
  // <body> when its tab was what had it. The focus goes to the row on show in the list, else to the control
  // that opened the composer, else to the heading of the list or of the Drafts page; a focus that is
  // already somewhere else stays.
  async function restoreComposerFocus(id: number, opener: HTMLElement | undefined) {
    await tick();
    const placed = placeFocusAfterComposer(id, opener);
    // The reload the same action started can take away what was just focused (a draft that was sent
    // leaves the Drafts list): once it has landed, a focus that fell to <body> goes to the next place.
    await v.workspaceSettling;
    await tick();
    if (placed && !placed.isConnected && document.activeElement === document.body) placeFocusAfterComposer(id, opener);
  }
  function placeFocusAfterComposer(id: number, opener: HTMLElement | undefined) {
    const active = document.activeElement;
    if (active && active !== document.body && !document.getElementById(`compose-panel-${id}`)?.contains(active)) return null;
    const target = selectedRowButton() ||
      (opener?.isConnected && !opener.closest('[hidden], [inert]') ? opener : null) ||
      document.querySelector<HTMLElement>(':is(.mail-list h1, .drafts-page h1):not([hidden] *, [inert] *)') ||
      document.querySelector<HTMLElement>('[data-slot=app-shell-content]');
    target?.focus();
    return target;
  }
  async function sync() {
    if (syncing()) return false;
    s.manualSyncError = '';
    s.manualSyncing = true;
    s.sectionLocks = {};
    try {
      const result = await call<{ added: number; errors: string[] }>('sync_mail');
      await refresh();
      void loadPeople();
      if (!desktop)
        notify(
          result.errors.length
            ? backendText(result.errors.join('\n'))
            : result.added
              ? result.added === 1
                ? tr('1 nuovo messaggio', '1 new message')
                : tr(`${result.added} nuovi messaggi`, `${result.added} new messages`)
              : tr('La posta in arrivo è aggiornata', 'Your inbox is up to date'),
          !!result.errors.length,
        );
      return result.errors.length === 0;
    } catch (e) {
      s.manualSyncError = e instanceof Error ? e.message : String(e);
      return false;
    } finally {
      s.manualSyncing = false;
    }
  }
  function theme() {
    s.appearance = dark() === 'dark' ? 'light' : 'dark';
  }
  function showCommands() {
    paletteOpener.current = document.activeElement;
    s.filtersOpen = false;
    setCommandsOpen(true);
  }

  function searchMail() {
    const focusSearch = () => {
      setShowReader(false);
      void tick().then(() => {
        if (!searchElement.current) return;
        searchElement.current.focus();
        s.filtersOpen = true;
      });
    };
    if (isMailView()) focusSearch();
    else navigate('Inbox', undefined, focusSearch);
  }

  // Let the palette release focus before opening a search or the unsaved-settings dialog.
  function leavePalette(action: () => void) {
    setCommandsOpen(false);
    void tick().then(action);
  }

  function keyboard(e: KeyboardEvent) {
    if (e.defaultPrevented) return;
    // The app's zoom replaces the browser's, in every field and dialog (docs/aspetto-nativo.md).
    const zoom = desktop ? zoomKey(e) : null;
    if (zoom) {
      e.preventDefault();
      void zoomWindow(zoom);
      return;
    }
    if (s.startup.phase !== 'ready' || s.printPreview || shortcutCoveredByLayer(e.target)) return;
    const inComposer = e.target instanceof HTMLElement && e.target.closest('.composer-panel,.composer-dock');
    const editing = shortcutIgnored(e.target);
    // AltGr is Ctrl+Alt on Windows: a typed character, never a chord (Ctrl+AltGr+K, Ctrl+AltGr+Z).
    const chord = isAppChord(e);
    if (!inComposer && !undoesText(e.target) && chord && !e.shiftKey && e.key.toLowerCase() === 'z') {
      const waiting = (s.workspace?.undo_actions ?? []).filter(({ id }) => !v.undoing.has(id));
      const latest = latestUndo(waiting, Date.now(), v.batches);
      if (latest.length) {
        e.preventDefault();
        void undoPending(latest);
      }
      return;
    }
    if (chord && e.key.toLowerCase() === 'k' && !imeComposing(e)) {
      e.preventDefault();
      if (e.shiftKey) {
        if (!e.repeat) showCommands();
      } else searchMail();
      return;
    }
    if (
      inComposer ||
      editing ||
      // An open attachment covers the message: shortcuts must not act on it.
      attachmentOpen.current
    )
      return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    // N, R and E act once per press: a held key repeats, and would archive message after message.
    const once = !e.repeat;
    const singleKeys = once && singleKeyShortcuts;
    if (singleKeys && e.key.toLowerCase() === 'n') {
      e.preventDefault();
      void compose();
    }
    // While another message is being read the shortcuts wait for it, as they did when the reader
    // went blank: the target would be the one on screen, not the one just picked.
    const selected = s.selected;
    // At narrow widths the list can browse ahead of the hidden reader.
    const readerVisible = isMailView() && (mailPanes === 2 || showReader);
    // Closing a row menu can focus a different message with the reader unchanged.
    const focusedRow = e.target instanceof Element ? e.target.closest<HTMLElement>('[data-reply-id], [data-row-id]') : null;
    const focusMatchesReader = !focusedRow || Number(focusedRow.dataset.replyId ?? focusedRow.dataset.rowId) === selected?.id;
    if (singleKeys && readerVisible && focusMatchesReader && selected && !openingOther() && e.key.toLowerCase() === 'r') {
      e.preventDefault();
      void compose(selected.id);
    }
    if (
      singleKeys &&
      readerVisible &&
      focusMatchesReader &&
      selected &&
      !openingOther() &&
      e.key.toLowerCase() === 'e' &&
      !s.busyIds.has(selected.id) &&
      canArchive(selected.folder) &&
      selectedInView()
    ) {
      e.preventDefault();
      void action(selected.id, 'archive');
    }
    // The arrows step through the messages only from the page, the list or the reader: in the
    // sidebar, on a top-bar button or in the activity panel they belong to that control.
    if (
      isMailView() &&
      ['ArrowUp', 'ArrowDown'].includes(e.key) &&
      arrowsMoveMail(e.target) &&
      s.visibleOrder.length
    ) {
      e.preventDefault();
      const inList = e.target instanceof Element && !!e.target.closest('.mail-list');
      const browseWithoutOpening = mailPanes === 1 && (inList || !showReader);
      const listed = browseWithoutOpening ? listCursor ?? selectedListId() : selectedListId();
      const at = listed === null ? -1 : s.visibleOrder.indexOf(listed);
      const next = Math.max(0, Math.min(s.visibleOrder.length - 1, at + (e.key === 'ArrowDown' ? 1 : -1)));
      const id = s.visibleOrder[next];
      if (browseWithoutOpening) {
        setListCursor(id);
        mailRowButton(id)?.focus();
        return;
      }
      void open(id, !inList).then(async () => {
        await tick();
        if (inList) mailRowButton(id)?.focus();
      });
    }
  }

  // The window listeners call the functions of the latest render (they read the same state).
  const latest = useRef({ keyboard, refreshRegional });
  latest.current = { keyboard, refreshRegional };

  const darkNow = dark();
  const italianNow = isItalian();
  useLayoutEffect(() => {
    applyLook(document.documentElement, s.look, darkNow);
    saveAppearance(s.appearance);
    void paintWindowBackground();
    void windowAppearance(s.appearance, italianNow);
  }, [darkNow, s.appearance, s.look, italianNow]);

  // Sorting/grouping in MailList supplies the actual visible row order.
  const mailView = isMailView();
  const workspaceReady = s.startup.phase === 'ready';
  // The rows beside the open message are prepared from this computer, once the selection has been
  // still for a moment. Moving the pointer or the focus over the list asks for nothing. Another view
  // or account frees what was prepared for the one before at once, also when it has no open message.
  const preloadView: PreloadView = s.search ? 'search' : s.threads ? 'conversations' : 'messages';
  const preloadScope = [mailView, preloadView, s.view, s.accountId, s.search].join('\n');
  const preloadAt = mailView ? s.visibleOrder.indexOf(selectedListId() ?? -1) : -1;
  const preloadRows = neighbours(s.visibleOrder, s.page.items, s.visibleOrder[preloadAt] ?? null);
  const preloadKey = JSON.stringify([s.visibleOrder[preloadAt], preloadRows]);
  useEffect(() => {
    if (!workspaceReady) return;
    const ask = (rows: PreloadRow[]) =>
      void call('prefetch_mail', { request: { generation: nextGeneration(), view: preloadView, rows } }).catch(() => {});
    if (v.preloadScope && v.preloadScope !== preloadScope) ask([]);
    v.preloadScope = preloadScope;
    const prepare = () => {
      // Going up the list, the next message to open is more likely the one before.
      const upwards = preloadAt >= 0 && preloadAt < v.preloadAt;
      v.preloadAt = preloadAt;
      ask(upwards ? [...preloadRows].reverse() : preloadRows);
    };
    const timer = setTimeout(prepare, PRELOAD_WAIT);
    // Back from the notification area, where what was prepared is freed.
    const shown = () => {
      if (document.visibilityState === 'visible') prepare();
    };
    document.addEventListener('visibilitychange', shown);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', shown);
    };
  }, [preloadKey, preloadScope, workspaceReady]);

  // The text already covers every failing account. Retire this alert when the diagnosis
  // changes or clears, so reconnecting does not stack obsolete sign-in errors over the form.
  // Dismissing an unchanged error leaves it dismissed and keeps the account diagnosis.
  const errors = syncErrorList();
  const syncErrorText = errors.map((error) => failureText(error)).join('\n');
  const alertOf = (say?: (error: string) => string) => syncAlert(s.workspace?.accounts ?? [], s.syncStatus, errors,
    tr('Ricollega questa casella in Impostazioni → Account.', 'Reconnect this mail account in Settings → Accounts.'), say);
  const alertText = alertOf();
  useEffect(() => {
    if (!alertText) return;
    return showNotice(`${tr('Sincronizzazione non completata', 'Sync incomplete')}: ${saidOnce(alertOf(failureText))}`, true, [], noticeTopic(alertText));
  }, [alertText]);

  // A message opened as shown-only stops being one when the view or the account changes.
  useEffect(() => {
    if (s.openedShownOnly.size) s.openedShownOnly = new Set();
  }, [s.view, s.accountId]);

  // The main view settles into place when it changes (enter only: two views never share the screen).
  useLand(content, s.view);

  useEffect(() => {
    void init();
    const onKeyDown = (event: KeyboardEvent) => latest.current.keyboard(event);
    const onFocus = () => void latest.current.refreshRegional();
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('focus', onFocus);
    const colorScheme = window.matchMedia('(prefers-color-scheme: dark)');
    const systemThemeChanged = (event: MediaQueryListEvent) => {
      s.systemDark = event.matches;
    };
    s.systemDark = colorScheme.matches;
    colorScheme.addEventListener('change', systemThemeChanged);
    let disposed = false;
    const unsubscribers: (() => void)[] = [];
    // A file or a link dropped outside any drop target (native file drop is off: HTML5 drag needs
    // it on Windows) is stopped by installBrowserGuards (lib/browser-guards.ts, main.tsx).
    unsubscribers.push(
      registerCloseGuard(
        'meetings',
        async () => {
          const capture = await meetingCall<CaptureSnapshot>('meeting_capture_status');
          if (captureActive(capture) && !(await call<boolean>('meeting_confirm_close', { italian: isItalian() })))
            return false;
          await settleMeetingDeletions();
          if (captureActive(capture)) await meetingCall('meeting_stop');
          await call('meeting_cancel_all_jobs');
          return true;
        },
        {
          last: true,
          // Session end: the recording only once the session really ends. A stop or cancel that
          // fails throws, and endSession counts that.
          sessionEnd: async (last) => {
            await settleMeetingDeletions();
            if (!last) return true;
            if (captureActive(await meetingCall<CaptureSnapshot>('meeting_capture_status'))) await meetingCall('meeting_stop');
            await call('meeting_cancel_all_jobs');
            return true;
          },
        },
      ),
    );
    unsubscribers.push(installWindowShell());
    void installWindowCloseHandler(notify)
      .then((unsubscribe) => (disposed ? unsubscribe() : unsubscribers.push(unsubscribe)))
      .catch((error) => notify(errorText(error), true));
    unsubscribers.push(
      registerCloseGuard(
        'settings',
        async () => {
          if (s.view !== 'Settings' || !s.settingsDirty) return true;
          // In view before the question («Esci» from the tray), and the close waits for the answer, as
          // the other guards' questions do: after «Salva» it goes on, still the «Esci» or the update it was.
          await call('restore_main_window');
          return new Promise<boolean>((resolve) => {
            v.closeAnswer = resolve;
            s.leaveTarget = 'close';
            v.leaveAccount = null;
          });
        },
        // Session end: nobody can answer "Vuoi salvare?", so the changes are saved. Nothing to save
        // counts as saved; a save that fails answers false.
        {
          sessionEnd: async () =>
            s.view !== 'Settings' || !s.settingsDirty || (await settingsPanel.current?.save()) === true,
        },
      ),
    );
    return () => {
      disposed = true;
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('focus', onFocus);
      colorScheme.removeEventListener('change', systemThemeChanged);
      unsubscribers.forEach((fn) => fn());
    };
  }, []);

  useEffect(() => {
    if (!workspaceReady) return;
    let disposed = false;
    const unsubscribers: (() => void)[] = [];
    void refreshActivity();
    // A click on a Windows notification (lib/notification-open.ts): Rust brought the window back.
    unsubscribers.push(
      installNotificationOpen({
        // The Inbox of the message's account, so the list shows it; a message gone meanwhile (deleted,
        // moved) leaves the Inbox open without an error.
        openMail: (id, accountId) =>
          navigate('Inbox', { id: accountId }, () =>
            void call<{ folder?: string }[]>('read_rows', { ids: [id] })
              .then((rows) => {
                if (rows.some((row) => (row.folder ?? 'Inbox') === 'Inbox')) void open(id);
              })
              .catch(() => {}),
          ),
        openDrafts: () => navigate('Drafts'),
        openAccounts: () => openSettings('Accounts'),
        openServer: () => openSettings('Compute'),
      }),
    );
    // Mail links to the composer: a message's, and in the desktop app those Windows hands to Qamille.
    unsubscribers.push(
      installMailtoRouting({
        compose: (fields) => void composeMailto(fields),
        refused: () => notify(tr('Questo link di posta non si può aprire.', 'This mail link cannot be opened.'), true),
        failed: (error) => notify(errorText(error), true),
        native: desktop ? { listen, call } : undefined,
      }),
    );
    // `workspace-changed` and its preview twin carry no content: until the backend stops sending
    // them (Task 2.2) they stay as a coalesced full refresh next to the typed `app-event`.
    const previewChanged = () => void refresh();
    const previewAppEvent = (event: Event) => onAppEvent((event as CustomEvent<unknown>).detail);
    if (!desktop) {
      window.addEventListener('preview-workspace-changed', previewChanged);
      window.addEventListener('app-event', previewAppEvent);
    }
    if (desktop) {
      void listen<unknown>('app-event', (event) => onAppEvent(event.payload))
        .then((unsubscribe) => {
          if (disposed) return unsubscribe();
          unsubscribers.push(unsubscribe);
          // Subscribe first so startup cannot miss an already running sync.
          void seedSyncActivities();
        })
        .catch((error) => notify(errorText(error), true));
      // Startup recovery runs off the main thread. Refresh once after the listener is attached so a
      // recovery that finished earlier is still visible; one finishing later emits the event.
      void listen('startup-recovery-done', () => void refresh())
        .then((unsubscribe) => (disposed ? unsubscribe() : unsubscribers.push(unsubscribe)))
        .catch((error) => notify(errorText(error), true));
      void listen('workspace-changed', () => void refresh()).then((unsubscribe) => {
        if (disposed) return unsubscribe();
        unsubscribers.push(unsubscribe);
        void refresh();
      });
      unsubscribers.push(
        installBackgroundNotices({
          say: (text) => notify(failureText(text), true, [], noticeTopic(text)),
          failed: (error) => notify(errorText(error), true),
          listen,
          call,
        }),
      );
    }
    // Google calendars are read into the local cache at startup and every 5 minutes, so the
    // calendar page already shows every appointment when it opens.
    let calendarTrouble = '';
    let retireCalendarNotice: (() => void) | undefined;
    const syncCalendars = () =>
      void syncGoogleCalendars().then(({ errors }) => {
        const message = errors.length ? errorText(errors[0]) : '';
        if (message === calendarTrouble) return;
        calendarTrouble = message;
        retireCalendarNotice?.();
        retireCalendarNotice = message ? showNotice(message, true, [], noticeTopic(errors[0])) : undefined;
      });
    const calendarSync = desktop ? window.setInterval(syncCalendars, 5 * 60_000) : 0;
    const calendarFirstSync = desktop ? window.setTimeout(syncCalendars, 3000) : 0;
    return () => {
      disposed = true;
      window.clearInterval(calendarSync);
      window.clearTimeout(calendarFirstSync);
      window.removeEventListener('preview-workspace-changed', previewChanged);
      window.removeEventListener('app-event', previewAppEvent);
      unsubscribers.forEach((fn) => fn());
      clearTimeout(v.rowsTimer);
      clearTimeout(v.searchTimer);
    };
  }, [workspaceReady]);

  const workspace = workspaceReady ? s.workspace : null;
  const view = s.view;
  const unreadNotice = s.historyUnread[0];
  const listedId = selectedListId();
  const failure = readFailure();
  const syncingNow = syncing();
  const paletteLabel = tr('Palette comandi', 'Command palette');
  useCommand({ id: 'mail.search', label: tr('Cerca nella posta', 'Search mail'), run: () => leavePalette(searchMail) });
  useCommand({ id: 'mail.compose', label: tr('Nuovo messaggio', 'New message'), run: () => compose() });
  useCommand({ id: 'mail.sync', label: tr('Sincronizza posta', 'Sync mail'), when: !syncingNow, run: sync });
  useMotionChoiceCommands();
  const viewsInTitleBar = useMedia('(width >= 1140px)'); // What the bar needs in Italian with the views in it.
  const twoPanes = useMedia('(width >= 860px)');
  const stackedViews = useMedia('(width < 620px)');
  const viewsAtFoot = stackedViews && !desktop;
  const lastFocused = useRef<EventTarget | null>(null);
  useEffect(() => {
    const followFocus = (event: FocusEvent) => { lastFocused.current = event.target; };
    document.addEventListener('focusin', followFocus);
    return () => document.removeEventListener('focusin', followFocus);
  }, []);
  useLayoutEffect(() => {
    const previous = lastFocused.current;
    if (document.activeElement === document.body && previous instanceof HTMLElement && !previous.isConnected && previous.dataset.slot === 'toolbar-tab') {
      document.querySelector<HTMLElement>('[data-slot=toolbar-tab][aria-current=page]')?.focus({ preventScroll: true });
    }
  }, [viewsInTitleBar, viewsAtFoot]);
  const viewLabel = tr('Navigazione principale', 'Main navigation');
  const places = workspace && (
    <ToolbarTabs
      aria-label={viewLabel}
      edge={viewsAtFoot ? 'top' : 'bottom'}
      layout={stackedViews ? 'stacked' : 'inline'}
      value={mailView || view === 'Drafts' ? 'Mail' : view}
      onValueChange={(place) => navigate(place as Folder | 'Mail')}
    >
      <ToolbarTab value="Mail" icon={stackedViews ? <Icon name="mail" /> : undefined}>
        {tr('Posta', 'Mail')}
      </ToolbarTab>
      {PLACES.map(([place, icon]) => (
        <ToolbarTab key={place} value={place} icon={stackedViews ? <Icon name={icon} /> : undefined}>
          {folderLabel(place)}
        </ToolbarTab>
      ))}
    </ToolbarTabs>
  );
  const viewBar = workspace && <Toolbar aria-label={viewLabel}>{places}</Toolbar>;
  // A sync that failed stays said in the frame's status strip, with the way to try again, until one goes through.
  const syncFailed = errors.length > 0 && !syncingNow;
  // The recording going on, on every page: the same strip, there only while there is one.
  const recording = useRecordingCapture(Boolean(workspace), notify);
  // An update ready to install, said in the same strip until the person restarts.
  const update = useUpdateReady();

  return (
    <Reading.Provider value={workspace?.settings ?? PROTECTED}>
      {desktop && s.startup.phase === 'checking' && (
        <TitleBar
          className="startup-window-bar"
          dragProps={{ 'data-tauri-drag-region': '' }}
          windowControls={<WindowControls onerror={(message) => notify(message, true)} />}
        >
          <Toolbar aria-label="Qamille"><QamilleBrand /></Toolbar>
        </TitleBar>
      )}
      {s.fatal ? (
        <main className="startup-state">
          <Icon name="info" size={32} />
          <h1>{tr('Qamille non è riuscito ad aprire il tuo spazio di lavoro', 'Qamille couldn’t open your workspace')}</h1>
          <p role="alert">{s.fatal}</p>
          <Button variant="primary" onClick={() => void init()}>
            {tr('Riprova', 'Try again')}
          </Button>
        </main>
      ) : s.startup.phase === 'sign-in' ? (
        <Onboarding
          edition={s.startup.edition}
          consented={s.workspace?.settings.compute_consented_urls ?? []}
          onerror={(message) => notify(message, true)}
          onDone={() => void init()}
        />
      ) : workspace ? (
        <div
          className="app-shell"
          inert={s.closingWindow}
        >
          <AppShell
            frame="sheet"
            desktop={desktop}
            status={
              recording || update || syncFailed ? (
                <Cluster gap="xl" wrap={false}>
                  {recording && <MeetingRecordingIndicator capture={recording} onopen={() => navigate('Meetings')} />}
                  {update && <UpdateNotice update={update} onerror={(message) => notify(message, true)} />}
                  {syncFailed && (
                    <Cluster gap="sm" wrap={false}>
                      <Text variant="strong" title={syncErrorText}>
                        {tr('Sincronizzazione non riuscita', 'Sync failed')}
                      </Text>
                      <Button variant="text" onClick={() => void sync()}>{tr('Riprova', 'Retry')}</Button>
                    </Cluster>
                  )}
                </Cluster>
              ) : undefined
            }
            contentLabel={folderLabel(view)}
            titleBar={
              <TitleBar
                dragProps={desktop ? { 'data-tauri-drag-region': '' } : undefined}
                windowControls={desktop ? <WindowControls onerror={(message) => notify(message, true)} /> : undefined}
              >
                <Toolbar aria-label="Qamille">
                  <DrawerButton onOpen={() => setSidebarOpen(true)} />
                  <QamilleBrand />
                  {viewsInTitleBar && <nav aria-label={viewLabel} className="flex self-stretch">{places}</nav>}
                  <ToolbarSpacer />
                  {!desktop && (
                    <span
                      className="preview-badge"
                      title={tr('Solo dati di esempio. L’invio è disattivato.', 'Sample data only. Sending is disabled.')}
                    >
                      {tr('Anteprima', 'Preview')}
                    </span>
                  )}
                  {mailView && (
                  <SearchField
                    className="global-search w-48 min-w-24 shrink"
                    variant="inset"
                    ref={searchElement}
                    value={s.searchInput}
                    onValueChange={(value) => {
                      if (value === '') applySearch('');
                      else {
                        s.searchUndo = null;
                        s.searchInput = value;
                        find();
                      }
                    }}
                    onClick={() => (s.filtersOpen = true)}
                    onKeyDown={(event) => {
                      // The Enter that picks an IME candidate is not a search, and the Escape that drops
                      // one is not a clear (aspetto-nativo.md, rule 24).
                      if (event.key === 'Enter' && !imeComposing(event.nativeEvent)) {
                        event.preventDefault();
                        rememberSearch(s.searchInput);
                        s.filtersOpen = false;
                        find(true);
                      } else if ((event.key === 'ArrowDown' || (event.key === 'Tab' && !event.shiftKey && s.filtersOpen)) && !imeComposing(event.nativeEvent)) {
                        event.preventDefault();
                        s.filtersOpen = true;
                        void tick().then(() => document.getElementById('search-filters-popover')?.querySelector('button')?.focus());
                      } else if (event.key === 'Escape' && !imeComposing(event.nativeEvent)) {
                        // The first Esc closes the panel under the field; the next empties a field that has text, and
                        // the list goes back to the whole view; on an empty field it does what it did before: nothing.
                        if (s.filtersOpen) {
                          event.preventDefault();
                          s.filtersOpen = false;
                        } else if (s.searchInput) {
                          event.preventDefault();
                          applySearch('');
                        }
                      }
                    }}
                    aria-label={tr('Cerca email', 'Search mail')}
                    aria-keyshortcuts="Control+K"
                    aria-haspopup="dialog"
                    aria-controls="search-filters-popover"
                    aria-expanded={s.filtersOpen}
                    aria-invalid={!!s.searchError}
                    aria-describedby={s.searchError ? 'mail-search-error' : undefined}
                    placeholder={tr('Cerca nella posta', 'Search mail')}
                    title={tr('Cerca nella posta', 'Search mail') + ' (Ctrl+K)'}
                  />
                  )}
                  <ToolbarButton
                    label={paletteLabel}
                    aria-keyshortcuts="Control+Shift+K"
                    title={`${paletteLabel} (Ctrl+Shift+K)`}
                    icon={<Icon name="keyboard" size={18} />}
                    onClick={showCommands}
                  />
                  <ToolbarButton
                    label={tr('Sincronizza posta', 'Sync mail')}
                    icon={<Icon name="refresh" size={18} />}
                    title={
                      errors.length
                        ? `${tr('Premi per riprovare la sincronizzazione', 'Click to retry sync')}\n${syncErrorText}`
                        : tr('Sincronizza posta', 'Sync mail')
                    }
                    disabled={syncingNow}
                    onClick={() => void sync()}
                  />
                  <ToolbarButton
                    label={tr('Attiva o disattiva l’aspetto scuro', 'Toggle dark appearance')}
                    icon={<Icon name={darkNow === 'dark' ? 'sun' : 'moon'} size={18} />}
                    onClick={theme}
                  />
                  <ToolbarButton
                    data-compose-main=""
                    label={tr('Nuovo messaggio', 'New message')}
                    icon={<Icon name="edit" size={18} />}
                    // One solid button in sight (Sigrid's R3) is the page's own: Done, New event, Record, Send.
                    variant="outline"
                    keepWord
                    shortcut={singleKeyShortcuts ? 'N' : undefined}
                    aria-keyshortcuts={singleKeyShortcuts ? 'N' : undefined}
                    onClick={() => void compose()}
                  >
                    {tr('Nuovo messaggio', 'New message')}
                  </ToolbarButton>
                </Toolbar>
              </TitleBar>
            }
            tabs={viewsInTitleBar || viewsAtFoot ? undefined : viewBar}
            bottomBar={viewsAtFoot ? <nav aria-label={viewLabel} className="flex flex-1">{viewBar}</nav> : undefined}
            sidebar={
              <Sidebar
                workspace={workspace}
                view={view}
                accountId={s.accountId}
                open={sidebarOpen}
                onOpenChange={setSidebarOpen}
                navigate={navigate}
                selectAccount={selectAccount}
                collapsed={s.sidebarCollapsed}
                onCollapsedChange={setSidebarCollapsed}
                activities={s.backendActivities}
                undoActions={workspace.undo_actions}
                openActivity={openActivity}
                showAllActivity={() => navigate('Activity')}
                openAccounts={() => openSettings('Accounts')}
                openSearch={openSearch()}
                onSearch={(search, action) => void searchAction(search, action)}
              />
            }
          >
          <Column fill gap="xs">
          {/* Out of the main shell, whose composer stands over what the shell holds. */}
          <UnfinishedActions actions={workspace.undo_actions} dismiss={dismissPending} onDismissed={() => void afterDismissal()} />
          <div className="main-shell">
            {/* Under the title bar: above it, it would push the window buttons down and take the drag strip. */}
            <LegacyLocalNotice onerror={(message) => notify(message, true)} />
            {mailView && (
              <SearchBar
                anchor={searchElement}
                filtersOpen={s.filtersOpen}
                onclosefilters={() => (s.filtersOpen = false)}
                query={s.searchInput}
                workspace={workspace}
                accountId={s.accountId}
                page={s.page}
                sort={s.searchSort}
                onquery={applySearch}
                onsort={sortSearch}
                focusSearch={() => searchElement.current?.focus()}
                saved={openSearch()}
                onsave={s.search && s.search === s.searchInput.trim() && s.search === s.displayedQuery && !s.searchError ? keepSearch : undefined}
              />
            )}
            <div className="workspace-content" ref={content}>
              {mailView ? (
                <div className="mail-workspace">
                <ContentSplit
                  asideLabel={tr('Posta', 'Mail')}
                  width="lg"
                  step={twoPanes ? undefined : Infinity}
                  show={showReader && (s.selected || s.openingId !== null || failure) ? 'main' : 'aside'}
                  onPanesChange={setMailPanes}
                  aside={<MailList
                    selectionScope={`${view}:${s.accountId}:${s.search}:${s.threads}`}
                    threads={s.threads}
                    busyIds={s.busyIds}
                    outputBusy={s.outputBusy}
                    printEmails={(ids) => void printEmails(ids)}
                    exportEmails={(ids) => void exportEmails(ids, 'mbox')}
                    sectionLocks={s.sectionLocks}
                    visibleOrder={s.visibleOrder}
                    onVisibleOrderChange={(order) => {
                      // A new array with the same rows changes nothing.
                      if (order.join(',') !== s.visibleOrder.join(',')) s.visibleOrder = order;
                    }}
                    setThreads={setThreads}
                    page={s.page}
                    view={view}
                    search={s.search}
                    resultKey={`${s.displayedQuery}:${s.searchSort}`}
                    loading={s.loading}
                    listError={s.listError}
                    retryList={() => void loadMail()}
                    searchError={s.searchError}
                    searchTools={
                      <SearchResults
                        query={s.search}
                        workspace={workspace}
                        accountId={s.accountId}
                        page={s.page}
                        loading={s.loading || s.search !== s.searchInput.trim()}
                        error={s.searchError}
                        displayedQuery={s.displayedQuery}
                        sort={s.searchSort}
                        remoteBusy={s.remoteBusy}
                        remoteMore={!!s.remoteNext && s.remoteQuery === s.search && s.remoteAccount === s.accountId}
                        canUndo={!!s.searchUndo}
                        onopenfilters={searchMail}
                        onquery={applySearch}
                        onsort={sortSearch}
                        onremote={() => void searchRemote()}
                        onremotemore={() => void searchRemote(true)}
                        oncancel={() => void cancelRemote()}
                        onundo={undoSearch}
                      />
                    }
                    accounts={workspace.accounts}
                    emptyAction={mailPanes === 1 && workspace.accounts.length === 0 && (
                      <Button variant="primary" onClick={() => openSettings('Accounts')}>
                        {tr('Collega un account', 'Connect an account')}
                      </Button>
                    )}
                    people={s.people}
                    fetchingFolder={s.fetchingFolder.length > 0}
                    selected={listedId}
                    listCursor={listCursor}
                    open={(id) => void open(id)}
                    action={(id, choice) => void rowsChoice(id, [id], choice, true)}
                    loadMore={loadMore}
                    rowMenu={(id, at, rows) => void openRowMenu(id, at, rows)}
                    rowsAction={(rows, choice) => void rowsChoice(rows[0], rows, choice, false)}
                  />}
                >
                  <Reader
                    back={mailPanes === 1 ? () => void restoreListFocus() : undefined}
                    singleKeyShortcuts={singleKeyShortcuts}
                    dark={darkNow === 'dark'}
                    opening={openingOther()}
                    outputBusy={s.outputBusy}
                    printEmail={(id, thread) => void printEmails([id], thread)}
                    exportEmail={(id) => void exportEmails([id], 'eml')}
                    showOriginal={showOriginal}
                    createRule={createRule}
                    email={s.selected}
                    failure={failure}
                    retry={(id) => void openFromReader(id)}
                    conversation={s.threads ? s.threadEmails : []}
                    people={s.people}
                    inView={selectedInView()}
                    pinned={selectedPinned()}
                    accounts={workspace.accounts}
                    busyIds={s.busyIds}
                    action={(id, a, value) => void action(id, a, value)}
                    reply={(id, forward) => void compose(id, forward)}
                    replyAll={(id) => void compose(id, false, true)}
                    position={readerPosition()}
                    total={s.visibleOrder.length}
                    step={stepReader}
                    openMessage={(id) => void open(id)}
                    notify={notify}
                    attachmentShown={(open) => {
                      attachmentOpen.current = open;
                    }}
                    connectMailbox={{
                      connected: (connection) => {
                        settingsChanged(connection);
                        notify(tr('Account Google collegato', 'Google account connected'));
                      },
                      otherWays: () => openSettings('Accounts'),
                    }}
                  />
                </ContentSplit>
                </div>
              ) : view === 'Settings' ? (
                <Settings
                  ref={settingsPanel}
                  professional={s.professional}
                  syncStatus={s.syncStatus}
                  sessionChanged={() => setServerSession((current) => current + 1)}
                  openDrafts={() => navigate('Drafts')}
                  dirty={s.settingsDirty}
                  onDirtyChange={(dirty) => {
                    s.settingsDirty = dirty;
                  }}
                  workspace={workspace}
                  rulesVersion={s.rulesVersion}
                  singleKeyShortcuts={singleKeyShortcuts}
                  singleKeyShortcutsChanged={(enabled) => {
                    setSingleKeyShortcuts(enabled);
                    savePreference('single-key-shortcuts', enabled ? 'on' : 'off');
                  }}
                  changed={settingsChanged}
                  appearance={s.appearance}
                  appearanceChanged={(value) => {
                    s.appearance = value;
                  }}
                  scheme={darkNow}
                  look={s.look}
                  lookChanged={(look) => {
                    s.look = look;
                    saveLook(look);
                  }}
                  notify={notify}
                />
              ) : view === 'Contacts' ? (
                <Contacts
                  accounts={workspace.accounts}
                  notify={notify}
                  // A message to a contact is a new message with its address in «A»: the path of a mailto: link.
                  writeTo={(address) => void composeMailto({ to: [address], cc: [], bcc: [], subject: '', body: '' })}
                />
              ) : view === 'Meetings' ? (
                <Meetings
                  notify={notify}
                  settings={workspace.settings}
                  openSettings={openSettings}
                />
              ) : view === 'Activity' ? (
                <ActivityPage activities={s.backendActivities} accounts={workspace.accounts} />
              ) : view === 'Drafts' ? (
                <section className="drafts-page">
                <Page
                  fit
                  header={
                    // The head sits on the column of the list under it: one edge for the title and the rows.
                    <Column width="prose">
                      <Cluster gap="md">
                        <Heading level={1} size="page" tabIndex={-1}>{folderLabel('Drafts')}</Heading>
                        <Text variant="muted">{workspace.drafts.length}</Text>
                      </Cluster>
                    </Column>
                  }
                >
                  {workspace.drafts.length > 0 ? (
                    <Column width="prose" gap="md">
                      <Note title={tr('Le bozze restano su questo computer finché non le invii.', 'Drafts stay on this computer until you send them.')}>
                        {tr('Non compaiono nelle bozze di Gmail o degli altri dispositivi.', 'They do not appear in the drafts of Gmail or of your other devices.')}
                      </Note>
                      <ItemList aria-label={folderLabel('Drafts')}>
                        {workspace.drafts.map((draft) => {
                          const people = draftRecipients(s.people, draft);
                          return (
                            <ItemRow
                              key={draft.id}
                              title={draft.subject || tr('Messaggio senza oggetto', 'Untitled message')}
                              description={draft.to || (draft.cc ? `Cc · ${draft.cc}` : tr('Ancora nessun destinatario', 'No recipient yet'))}
                              leading={people.length > 1
                                ? <AvatarGroup items={people} max={3} size="xs" label={tr('Destinatari', 'Recipients')} />
                                : people.length ? <Avatar name={people[0].name} size="xs" decorative /> : <Icon name="edit" size={16} />}
                              meta={<time>{rowDate(draft.updated)}</time>}
                              facts={draft.send_at ? [{ text: tr('Programmata', 'Scheduled') }] : undefined}
                              onClick={() => openComposer(draft)}
                            />
                          );
                        })}
                      </ItemList>
                    </Column>
                  ) : (
                    <Empty
                      fill
                      icon={<Icon name="edit" size={32} />}
                      title={tr('Ancora nessuna bozza', 'No drafts yet')}
                      description={tr('Le modifiche ai messaggi vengono salvate automaticamente su questo computer.', 'Message edits are saved automatically on this computer.')}
                      action={<Button variant="primary" onClick={() => void compose()}>{tr('Nuovo messaggio', 'New message')}</Button>}
                    />
                  )}
                </Page>
                </section>
              ) : null}
              {calendarVisited && (
                <Calendar
                  active={view === 'Calendar'}
                  notify={showNotice}
                  resume={() => navigate('Calendar')}
                  openSettings={() => openSettings('Accounts')}
                />
              )}
              {assistantVisited && (
                <KeepMounted mode={view === 'Assistant' ? 'visible' : 'hidden'}>
                  <Assistant
                    key={assistantSession(workspace.settings, serverSession, workspace.accounts.map((account) => account.id))}
                    dark={darkNow === 'dark'}
                    notify={notify}
                    openMeeting={(source) => {
                      requestMeetingOpen(source);
                      navigate('Meetings');
                    }}
                  />
                </KeepMounted>
              )}
            </div>
            {s.composers.length > 0 && (
              <ComposerDock
                drafts={s.composers}
                activeId={s.activeComposerId}
                onActiveIdChange={(id) => {
                  s.activeComposerId = id;
                }}
                windowClosing={s.closingWindow}
                onWindowClosingChange={(closing) => {
                  s.closingWindow = closing;
                }}
                workspace={workspace}
                close={closeComposer}
                changed={() => {
                  v.workspaceSettling = loadWorkspace().catch((e) => notify(errorText(e), true));
                }}
                notify={notify}
                queued={queued}
                copied={(id, saved) => {
                  closeComposer(id, false);
                  openComposer(saved);
                }}
              />
            )}
          </div>
          </Column>
          </AppShell>
          {(['Inbox', ...PLACES.map(([place]) => place), 'Activity', 'Settings'] as Folder[]).map((place) => (
            <NavigationCommand key={place} place={place} go={(next) => leavePalette(() => navigate(next))} />
          ))}
          <CommandPalette label={paletteLabel} />
        </div>
      ) : (
        <main className="startup-state" role="status">
          <span className="brand-mark">
            <svg width="13" height="16" viewBox="0 0 21 25" fill="none" aria-hidden="true">
              <path d="M12 1 2 14h8l-1 10 10-14h-8l1-9Z" fill="currentColor" />
            </svg>
          </span>
          <h1>{tr('Apertura del tuo spazio di lavoro', 'Opening your workspace')}</h1>
          <p>{tr('I tuoi messaggi saranno qui tra un attimo.', 'Your messages will be here in a moment.')}</p>
        </main>
      )}
      {workspace && s.leaveTarget && (
        <UnsavedDialog
          save={() => void finishLeaving(true)}
          discard={() => void finishLeaving(false)}
          stay={() => {
            s.leaveTarget = null;
            v.afterLeave = null;
            answerClose(false);
          }}
        />
      )}
      {workspace && s.searchEditor && (
        <SavedSearchDialog
          key={s.searchEditor.id}
          search={s.searchEditor}
          workspace={workspace}
          today={mailToday()}
          opener={searchOpener}
          onsaved={(saved) => void searchSaved(saved)}
          onreload={async () => {
            const id = s.searchEditor?.id;
            return (await loadWorkspace()).saved_searches.find((search) => search.id === id);
          }}
          onclose={() => (s.searchEditor = null)}
        />
      )}
      {workspace && s.original && (
        <OriginalDialog
          key={s.original.id}
          message={s.original}
          opener={originalOpener}
          notify={notify}
          rebuild={(id) => void exportEmails([id], 'eml')}
          onclose={() => (s.original = null)}
        />
      )}
      {workspace && s.rule && (
        <RuleDialog rule={s.rule} workspace={workspace} opener={ruleOpener} notify={notify} onclose={() => (s.rule = null)} />
      )}
      {s.searchRemoval && (
        <ConfirmDialog
          open
          onOpenChange={(open) => { if (!open) s.searchRemoval = null; }}
          title={tr(`Eliminare la ricerca «${s.searchRemoval.name}»?`, `Delete the search “${s.searchRemoval.name}”?`)}
          description={tr('I messaggi che trova restano dove sono.', 'The messages it finds stay where they are.')}
          confirmLabel={tr('Elimina ricerca', 'Delete search')}
          onConfirm={() => {
            const removal = s.searchRemoval;
            s.searchRemoval = null;
            if (removal) void changeSearches('delete_search', { id: removal.id, revision: removal.revision });
          }}
        />
      )}
      {workspace && unreadNotice && (
        <HistoryUnreadDialog
          key={unreadNotice.accountId}
          accountId={unreadNotice.accountId}
          account={workspace.accounts.find((a) => a.id === unreadNotice.accountId)?.email ?? ''}
          count={unreadNotice.count}
          onClose={(message, error) => {
            s.historyUnread = s.historyUnread.filter((notice) => notice.accountId !== unreadNotice.accountId);
            if (message) notify(message, error);
          }}
        />
      )}
      <VaultNotice
        notify={notify}
        setAside={s.workspace?.credentials_set_aside}
        changed={() => {
          // A recovered vault can hold the missing session. An open workspace keeps its current view.
          if (s.startup.phase === 'ready') void refreshWorkspace();
          else void init();
        }}
      />
      {workspace && s.printPreview && (
        <PrintPreview emails={s.printPreview.emails} title={s.printPreview.title} close={() => (s.printPreview = null)} />
      )}
      <Notices actions={workspace?.undo_actions ?? []} undo={undoPending} />
    </Reading.Provider>
  );
}
