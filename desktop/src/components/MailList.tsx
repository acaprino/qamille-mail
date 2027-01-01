import { useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type MouseEvent, type ReactNode } from 'react';
import Button from '../ui/Button';
import Note from '../ui/Note';
import Avatar from '../ui/Avatar';
import { useMedia } from '../ui/AppShell';
import Checkbox from '../ui/Checkbox';
import Count from '../ui/Count';
import Empty from '../ui/Empty';
import Icon from '../ui/Icon';
import { Cluster, Column, Dot, Heading, Loading, Skeleton, Text, ToggleGroup, ToggleGroupItem } from '../ui/Layout';
import { SelectionToolbar, ToolbarButton } from '../ui/Toolbar';
import { AttachmentMarks, ItemGroup, ItemList, ItemRow } from '../ui/ItemList';
import { COLORS } from '../ui/colors';
import ThreadReplies from './ThreadReplies';
import { call, fullDate } from '../lib/api';
import { imeComposing } from '../lib/ime';
import { rowDate } from '../lib/regional';
import { markedParts } from '../lib/search';
import { presetWhen } from '../lib/schedule';
import { menuPoint, rowMenuEntries, type RowMenuEntry } from '../lib/row-menu';
import { MAIL_DRAG_TYPE } from '../lib/mail-drag';
import {
  conversationOf,
  groupState,
  hasUnreadReplies,
  isThreadOpen,
  reconcileThreads,
  repliesOf,
  threadState,
} from '../lib/groups';
import { pecLabel } from '../lib/pec';
import type { PersonIndex } from '../lib/people';
import { useStore } from '../lib/store';
import { visibleReplies } from '../lib/thread-tree';
import { backendText, categoryLabel, fixedBackendText, folderLabel, sectionLabel, tr as t } from '../lib/i18n';
import { cn } from '../lib/utils';
import type { Account, ConversationReply, EmailSummary, Folder, MailPage } from '../lib/types';

export type MailListProps = {
  page: MailPage;
  view: Folder;
  selected: number | null;
  listCursor?: number | null;
  sectionLocks: Record<number, string>;
  /** The rows in the order the arrow keys walk them (was `bind:visibleOrder`). */
  visibleOrder?: number[];
  onVisibleOrderChange?: (value: number[]) => void;
  setThreads: (value: boolean) => void;
  search: string;
  resultKey: string;
  loading: boolean;
  open: (id: number) => void;
  action: (id: number, action: string) => void;
  loadMore: () => void;
  selectionScope: string;
  outputBusy: boolean;
  printEmails: (ids: number[]) => void;
  exportEmails: (ids: number[]) => void;
  threads: boolean;
  busyIds: Set<number>;
  searchError?: string;
  listError: string;
  retryList: () => void;
  searchTools?: ReactNode;
  accounts?: Account[];
  emptyAction?: ReactNode;
  /** The name known for each address, for the "to ..." beside a reply's sender. */
  people?: PersonIndex;
  /** Spam or Trash is being fetched from the server for this view (W3.1). */
  fetchingFolder?: boolean;
  /**
   * A right-click, Shift+F10 or the Menu key on a row: the native menu (lib/row-menu.ts) at `at`, in
   * CSS pixels of the page, for `rows`: every ticked row when the row is one of them, else the row.
   */
  rowMenu?: (id: number, at: { x: number; y: number }, rows: number[]) => void;
  /** A button of the bar of the ticked rows: an entry of the row menu (lib/row-menu.ts) for every ticked row. */
  rowsAction?: (rows: number[], choice: string) => void;
};

// The row menu's group actions the bar of the ticked rows offers, with their icons, in its order.
const BULK: Record<string, string> = { archive: 'archive', markAsDone: 'check', markAsSeen: 'mail', markAsUnseen: 'mail', moveToTrash: 'trash' };

// The kinds of mail the inbox narrows to: the classifier's categories by their key, each with the name its label is
// filed under. Only the urgent one marks its rows: its dot, amber as the reader's badge, and its word.
const KINDS: Record<string, string> = { priority: 'Priority', notification: 'Notification', newsletter: 'Newsletter' };
// The core sends a row's category as its key («priority»), the browser preview as its name («Priority»).
const kindOf = (email: EmailSummary) => email.category.toLowerCase();
// A conversation is urgent when any of its messages is: the core says so with the row's section, the category being the
// newest message's. The number on the filter counts by section too. A pinned row keeps its category alone.
const isKind = (email: EmailSummary, kind: string) => kindOf(email) === kind || (kind === 'priority' && email.section === 'Priority');
// «Da fare» in two groups: what has a date, the nearest first, then «Un giorno», what was set aside without one.
const taskGroups = (items: EmailSummary[]) => [
  { title: 'Dated', items: items.filter((e) => e.due != null).sort((a, b) => (a.due ?? 0) - (b.due ?? 0) || b.date - a.date) },
  { title: 'Someday', items: items.filter((e) => e.due == null) },
];
const noAccounts: Account[] = [];
const noPeople: PersonIndex = new Map();
function rowDescription(email: EmailSummary) {
  const date = email.date_missing ? t('Data non disponibile', 'Date unavailable') : fullDate(email.date);
  const parts = [date];
  if (!email.read) parts.push(t('Non letto', 'Unread'));
  if (email.pinned) parts.push(t('Fissato', 'Pinned'));
  const kind = Object.keys(KINDS).find((name) => isKind(email, name));
  if (kind) parts.push(categoryLabel(KINDS[kind]));
  // The row keeps two lines whatever the message has: its labels are read here and in the reader.
  parts.push(...email.labels);
  if (email.attachment_count)
    parts.push(
      `${email.attachment_count} ${email.attachment_count === 1 ? t('allegato', 'attachment') : t('allegati', 'attachments')}`,
    );
  return parts.join(', ');
}
// A conversation keeps its row when new mail makes another message its main one: the row is the
// conversation, not the message, and it changes in place instead of leaving and coming back.
const rowKey = (email: EmailSummary) => (email.conversation_id ? `c${email.conversation_id}` : `m${email.id}`);
function kindLabel(kind: string) {
  return kind === 'priority'
    ? t('Urgenti', 'Urgent')
    : kind === 'notification' ? t('Notifiche', 'Notifications') : kind === 'newsletter' ? 'Newsletter' : t('Tutte', 'All');
}
function marked(text: string, terms: string[]) {
  return markedParts(text, terms).map((part, i) => (
    part.match ? <mark key={i} className="bg-highlight text-ink underline">{part.text}</mark> : part.text
  ));
}

type RowProps = {
  email: EmailSummary;
  selected: number | null;
  checked: boolean;
  selecting: boolean;
  tabRow: number | null;
  persistentActions: boolean;
  threads: boolean;
  search: string;
  showKind: boolean;
  outputBusy: boolean;
  busyIds: Set<number>;
  accounts: Account[];
  people: PersonIndex;
  self: Set<string>;
  view: Folder;
  check: (id: number) => void;
  dragIds: (item: EmailSummary) => number[];
  open: (id: number) => void;
  action: (id: number, action: string) => void;
};

function MailRow({
  email,
  selected,
  checked,
  selecting,
  tabRow,
  persistentActions,
  threads,
  search,
  showKind,
  outputBusy,
  busyIds,
  accounts,
  people,
  self,
  view,
  check,
  dragIds,
  open,
  action,
}: RowProps) {
  useStore(threadState);
  // In «Da fare» a row with a date shows its date, the day it is due, not the day the message came.
  const due = !search && view === 'Tasks' && email.due != null ? email.due : null;
  const when = due !== null ? presetWhen(due) : email.date_missing ? '—' : rowDate(email.date);
  const isSelected = selected === email.id;
  const threadOpen = threads && isThreadOpen(email);
  const pinLabel = email.pinned
    ? threads
      ? t('Rimuovi fissaggio dalla conversazione', 'Unpin thread')
      : t('Rimuovi fissaggio dal messaggio', 'Unpin message')
    : threads
      ? t('Fissa conversazione', 'Pin thread')
      : t('Fissa messaggio', 'Pin message');
  const terms = search ? email.match_terms || [] : [];
  const tab = tabRow === email.id ? 0 : -1;

  function toggleThread() {
    const key = conversationOf(email);
    threadState.open[key] = !threadState.open[key];
  }
  // The view is part of the question: the Trash and Spam views hold their own members.
  const readReplies = (offset: number): Promise<ConversationReply[]> =>
    call<ConversationReply[]>('read_replies', { mainId: email.id, folder: view, offset, limit: 30 });

  const descriptionId = `mail-row-${email.id}`;
  const inbox = view === 'Inbox';
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const showActions = persistentActions || hovered || focused;
  // ItemRow owns its opening button. Only the current message is in the list's Tab sequence.
  const describeOpeningButton = useCallback((details: HTMLSpanElement | null) => {
    const opener = details?.closest<HTMLButtonElement>('button:is([data-slot=item-row-button], [data-slot=item-row])');
    if (!opener) return;
    opener.tabIndex = tab;
    opener.dataset.mailOpen = '';
    opener.setAttribute('aria-describedby', descriptionId);

    // Keep hover and focus local to this row, including its actions but excluding the replies below it.
    const row = opener.closest<HTMLElement>('[data-slot=item-row]');
    if (!row) return;
    const enter = (event: PointerEvent) => setHovered(event.pointerType !== 'touch');
    const leave = () => setHovered(false);
    const focus = (event: FocusEvent) => setFocused(event.target instanceof Element && event.target.matches(':focus-visible'));
    // Going to one of the row's own actions is not leaving it: they would be gone before the focus arrives.
    const blur = (event: FocusEvent) => {
      if (!(event.relatedTarget instanceof Node && row.contains(event.relatedTarget))) setFocused(false);
    };
    row.addEventListener('pointerenter', enter);
    row.addEventListener('pointerleave', leave);
    row.addEventListener('focusin', focus);
    row.addEventListener('focusout', blur);
    return () => {
      row.removeEventListener('pointerenter', enter);
      row.removeEventListener('pointerleave', leave);
      row.removeEventListener('focusin', focus);
      row.removeEventListener('focusout', blur);
    };
  }, [tab, descriptionId]);

  const subject = email.subject || t('(Senza oggetto)', '(No subject)');
  const sender = email.from_name || email.from_addr || t('Mittente sconosciuto', 'Unknown sender');
  const account = search && accounts.length > 1 ? accounts.find((item) => item.id === email.account_id)?.email : '';
  const context = search ? [email.folder && folderLabel(email.folder), account].filter(Boolean).join(' · ') : '';
  const senderLine = (
    <span data-mail-sender="" title={[email.from_addr || sender, context].filter(Boolean).join(' · ')}>
      <Text variant="soft">{marked(sender, terms)}</Text>{context && ` · ${context}`}
    </span>
  );
  const snippet = fixedBackendText(email.snippet);
  const excerpt = terms.length > 0 && snippet !== subject && markedParts(snippet, terms).some((part) => part.match);
  const matchedCount = threads && email.message_ids.length > 1 && !email.replies?.length ? email.message_ids.length : 0;
  const replies = email.replies?.length ?? 0;
  const threadTotal = 1 + replies + (email.replies_more ?? 0);
  const unreadReplies = threads && replies > 0 && !threadOpen && hasUnreadReplies(email);
  const threadHint = `${threadTotal} ${t('messaggi nella conversazione', 'messages in this thread')}${unreadReplies ? t(', con messaggi non letti', ', with unread messages') : ''}`;
  const ids = dragIds(email);
  // Where the inbox shows every kind, an urgent row says so after its sender, who is never cut to make room for it.
  const urgent = showKind && !search && isKind(email, 'priority');
  // What a certified message is comes before who sent it: a receipt always comes from the provider.
  const certified = pecLabel(email.pec);
  const certifiedLine = certified && (
    <><Text variant={certified.tone === 'danger' || certified.tone === 'warning' ? 'strong' : 'body'}>{certified.text}</Text>{' · '}</>
  );

  return (
    <ItemRow
      className={cn('mail-row', isSelected && 'selected', !email.read && 'unread')}
      data-section={email.section.toLowerCase()}
      data-row-id={String(email.id)}
      current={isSelected}
      unread={!email.read}
      onClick={(event) => {
        if (event.ctrlKey || event.metaKey || event.shiftKey) {
          if (!outputBusy) check(email.id);
        } else open(email.id);
      }}
      leading={!selecting && <Avatar name={email.from_name || email.from_addr || '?'} size="xs" decorative />}
      title={
        <>
          <span ref={describeOpeningButton} hidden className="visually-hidden" id={descriptionId}>{rowDescription(email)}</span>
          <span className="visually-hidden">{t('Apri', 'Open')}</span>{' '}
          <span className="mail-subject-text" title={subject}>{marked(subject, terms)}</span>
        </>
      }
      description={excerpt ? <>{certifiedLine}{senderLine}</> : undefined}
      ledger={{
        start: <time title={due === null ? rowDescription(email) : t(`Da fare entro ${fullDate(due)}`, `To do by ${fullDate(due)}`)}>{when}</time>,
        text: excerpt
          ? <span title={email.match_reason && backendText(email.match_reason)}>{marked(snippet, terms)}</span>
          : <>{certifiedLine}{senderLine}{urgent && <>{' · '}<Text variant="strong">{categoryLabel('Priority')}</Text></>}{!search && email.section !== 'Seen' && snippet && ` · ${snippet}`}</>,
        color: urgent ? COLORS[4] : undefined,
        end: email.attachment_count > 0 && <AttachmentMarks kinds={[]} count={email.attachment_count} />,
      }}
      end={<>
        {matchedCount > 0 && <Count value={matchedCount} />}
        {email.pinned && !showActions && <Icon name="pin" size={14} />}
      </>}
      control={selecting && (
        <Checkbox
          animated
          tabIndex={tab}
          aria-label={`${t('Seleziona', 'Select')} ${subject}`}
          checked={checked}
          disabled={outputBusy}
          onChange={() => check(email.id)}
        />
      )}
      drag={!outputBusy && ids.length ? {
        data: { [MAIL_DRAG_TYPE]: JSON.stringify(ids) },
        effect: 'copy',
        label: ids.length > 1 ? t(`${ids.length} email`, `${ids.length} emails`) : undefined,
      } : undefined}
      contextualActions={false}
      actions={
        <>
          {showActions && inbox && !search && !selecting && (
            <ToolbarButton
              label={`${threads ? t('Completa conversazione', 'Mark thread done') : t('Completa messaggio', 'Mark message done')} · ${subject}`}
              icon={<Icon name="check" size={16} />}
              variant="outline"
              tabIndex={tab}
              disabled={outputBusy || email.message_ids.some((id) => busyIds.has(id))}
              onClick={() => action(email.id, 'markAsDone')}
            />
          )}
          <Button
            variant="icon"
            hidden={!showActions}
            className={cn('row-pin', email.pinned && 'pinned')}
            tabIndex={tab}
            tip={pinLabel}
            aria-label={pinLabel}
            aria-pressed={email.pinned}
            disabled={email.message_ids.some((id) => busyIds.has(id))}
            onClick={() => action(email.id, email.pinned ? 'unpin' : 'pin')}
          >
            <Icon name="pin" size={14} />
          </Button>
          {threads && replies > 0 && (
            <Button
              variant="text"
              className={cn('thread-toggle', unreadReplies && 'has-unread')}
              tabIndex={tab}
              aria-expanded={threadOpen}
              aria-label={t('Conversazione', 'Conversation')}
              aria-description={threadHint}
              tip={threadHint}
              onClick={toggleThread}
            >
              <Icon name={threadOpen ? 'up' : 'down'} size={14} />
              <Count value={threadTotal} />
              {/* An unread row has its own mark: this one is for a read row over an unread reply. */}
              {unreadReplies && email.read && <Dot tone="spot" />}
            </Button>
          )}
        </>
      }
      // Keep the row's button mounted when its replies fold so the arrow keys retain focus.
      below={threads && replies > 0 && (
        <>
          {threadOpen && (
            <ThreadReplies
              row={email}
              index={people}
              self={self}
              selectedId={selected}
              tabId={tabRow}
              open={open}
              more={readReplies}
            />
          )}
        </>
      )}
    />
  );
}

export default function MailList({
  page,
  view,
  selected,
  sectionLocks,
  listCursor,
  onVisibleOrderChange,
  setThreads,
  search,
  resultKey,
  loading,
  open,
  action,
  loadMore,
  selectionScope,
  outputBusy,
  printEmails,
  exportEmails,
  threads,
  busyIds,
  searchError = '',
  listError,
  retryList,
  searchTools,
  accounts = noAccounts,
  emptyAction,
  people = noPeople,
  fetchingFolder = false,
  rowMenu,
  rowsAction,
}: MailListProps) {
  useStore(groupState);
  useStore(threadState);
  const persistentActions = useMedia('(hover: none), (pointer: coarse)');
  // The reader's own addresses: one person, named "you".
  const self = new Set(accounts.map((account) => account.email.trim().toLowerCase()));
  // The kind of mail the inbox shows: a key of KINDS, or 'all'.
  const [mode, setMode] = useState('all');
  const [checked, setChecked] = useState<number[]>([]);
  const [selecting, setSelecting] = useState(false);
  // The focus goes to the title when the selection ends: N, R, E and the arrows work from there, not from a box.
  const heading = useRef<HTMLHeadingElement>(null);
  // The row ticked last, where a Shift+click starts from, and whether the click being handled held Shift: a
  // checkbox tells only its new state, so the list reads the key from the click on its way down.
  const anchor = useRef<number | null>(null);
  const shiftHeld = useRef(false);
  useEffect(() => {
    setChecked([]);
    setSelecting(false);
  }, [selectionScope, mode]);
  const stableItems = page.items.map((e) =>
    sectionLocks[e.id] && !e.pinned ? { ...e, section: sectionLocks[e.id] } : e,
  );
  const narrowed = view === 'Inbox' && !search && mode !== 'all';
  // shortcut: a kind narrows the rows already loaded (60 a page, more with «Mostra altri messaggi»), ask the server by category when a kind is routinely deeper than that
  const items = narrowed ? stableItems.filter((e) => isKind(e, mode)) : stableItems;
  const checkedItems = checked.filter((id) => items.some((e) => e.id === id));
  const selectedIds = new Set(checkedItems);
  const checkedRows = items.filter((item) => selectedIds.has(item.id));
  const allChecked = items.length > 0 && checkedItems.length === items.length;
  const checkedMessageIds = checkedRows.flatMap((item) => item.message_ids);
  function dragIds(item: EmailSummary) {
    return selectedIds.has(item.id) ? checkedMessageIds : item.message_ids;
  }
  // Drop the ticks of rows that left the list. An updater, so that it works on the latest list: the
  // reset above (a new scope or tab) runs in the same commit, and a stale `checkedItems` written after
  // it brought the old selection back.
  useEffect(() => {
    if (checked.length === checkedItems.length) return;
    setChecked((list) => {
      const kept = list.filter((id) => items.some((e) => e.id === id));
      return kept.length === list.length ? list : kept;
    });
  });
  function check(id: number) {
    setSelecting(true);
    // With Shift, every row on screen from the one ticked last, if it still is, to this one; a row in a closed group is not on screen.
    const order = shownItems.map((item) => item.id);
    const from = anchor.current !== null && selectedIds.has(anchor.current) ? order.indexOf(anchor.current) : -1;
    const to = order.indexOf(id);
    anchor.current = id;
    if (shiftHeld.current && from >= 0 && to >= 0) {
      const range = order.slice(Math.min(from, to), Math.max(from, to) + 1);
      setChecked((list) => [...new Set([...list, ...range])]);
    } else setChecked((list) => (list.includes(id) ? list.filter((value) => value !== id) : [...list, id]));
  }
  function endSelection() {
    setSelecting(false);
    setChecked([]);
  }
  // The native menu of a row (docs/aspetto-nativo.md, rule 33). The row takes the event, so neither
  // WebView2's menu nor the system menu opens on it.
  function openRowMenu(event: MouseEvent<HTMLElement>) {
    if (!rowMenu || !(event.target instanceof Element) || event.target.closest('[data-reply-id]')) return;
    const row = event.target.closest<HTMLElement>('[data-row-id]');
    const item = row && items.find((entry) => entry.id === Number(row.dataset.rowId));
    if (!row || !item) return;
    event.preventDefault();
    rowMenu(item.id, menuPoint(event, row), selectedIds.has(item.id) ? [...checkedItems] : [item.id]);
  }
  const tasks = view === 'Tasks' && !search;
  // Only «Da fare» has groups: the inbox is one list by date, so nothing that arrives is out of sight.
  const grouped = tasks;
  const groups = tasks
    ? taskGroups(items).filter((g) => g.items.length)
    : [{ title: search ? 'Search results' : 'Messages', items }];
  const shownItems = groups.flatMap((g) => (groupState.collapsed.includes(g.title) ? [] : g.items));
  // What the reader needs, not how much mail there is. Only the Inbox carries the counts.
  const headline =
    !search && page.unread_total != null ? { unread: page.unread_total, priority: page.priority_total ?? 0 } : null;
  // The rows in the order the arrow keys walk them: each row, then the replies on screen under it
  // (an open conversation, minus what a folded reply hides).
  const rowOrder = shownItems.flatMap((item) => [
    item.id,
    ...(threads && isThreadOpen(item)
      ? visibleReplies(repliesOf(item), threadState.folded[conversationOf(item)] ?? []).map((shown) => shown.reply.id)
      : []),
  ]);
  const rowOrderKey = rowOrder.join(',');
  const orderChange = useRef(onVisibleOrderChange);
  orderChange.current = onVisibleOrderChange;
  // Told during the commit, before the browser paints: the app reads the order right after a tick.
  useLayoutEffect(() => {
    orderChange.current?.(rowOrderKey ? rowOrderKey.split(',').map(Number) : []);
  }, [rowOrderKey]);
  // The list is one Tab stop: only the current row's controls join the tab order, and the
  // arrow keys move between rows.
  const preferred = listCursor ?? selected;
  const tabRow = preferred !== null && rowOrder.includes(preferred) ? preferred : (rowOrder[0] ?? null);
  useEffect(() => {
    if (selected === null) return;
    const row = document.querySelector(':is(.mail-row.selected, [data-current-reply]):not([inert] *)');
    if (!row) return;
    // Only a row out of sight is scrolled to: Chromium also moves the Tab starting point to the
    // element scrolled into view, which must not happen for a row that is already on screen.
    const area = row.closest('.mail-scroll')?.getBoundingClientRect();
    const box = row.getBoundingClientRect();
    if (area && box.top >= area.top && box.bottom <= area.bottom) return;
    row.scrollIntoView({ block: 'nearest' });
  }, [selected]);
  function toggle(title: string) {
    groupState.collapsed = groupState.collapsed.includes(title)
      ? groupState.collapsed.filter((x) => x !== title)
      : [...groupState.collapsed, title];
  }
  // What "Show more" loaded follows the list: see reconcileThreads.
  useEffect(() => {
    reconcileThreads(page.items);
  }, [page.items]);

  const rowProps = {
    selected,
    selecting,
    tabRow,
    persistentActions,
    threads,
    search,
    showKind: !grouped && !narrowed,
    outputBusy,
    busyIds,
    accounts,
    people,
    self,
    view,
    check,
    dragIds,
    open,
    action,
  };
  function openingRow(target: EventTarget | null) {
    if (!(target instanceof Element)) return;
    const button = target.closest('[data-mail-open]');
    const row = button?.closest<HTMLElement>('[data-row-id]');
    if (row) return items.find((entry) => entry.id === Number(row.dataset.rowId));
  }
  function listKey(event: KeyboardEvent) {
    // Ctrl+A ticks every loaded row, as the box over the list does.
    if ((event.ctrlKey || event.metaKey) && !event.shiftKey && !event.altKey && event.key.toLowerCase() === 'a') {
      event.preventDefault();
      if (outputBusy || !items.length) return;
      setSelecting(true);
      setChecked(items.map((item) => item.id));
      return;
    }
    // Esc ends the selection from the list too, as from the bar. The box of a row goes with it: the focus moves to the title.
    if (event.key === 'Escape' && selecting && !imeComposing(event.nativeEvent)) {
      event.preventDefault();
      if (!(event.target instanceof Element && event.target.closest('[data-mail-open]'))) heading.current?.focus({ preventScroll: true });
      endSelection();
      return;
    }
    if (!threads || (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft')) return;
    const item = openingRow(event.target);
    if (!item?.replies?.length) return;
    const shouldOpen = event.key === 'ArrowRight';
    if (isThreadOpen(item) === shouldOpen) return;
    threadState.open[conversationOf(item)] = shouldOpen;
    event.preventDefault();
  }
  const rows = groups.map((group) => {
    const title = sectionLabel(group.title);
    const list = (
      <ItemList aria-label={title} animated divided currentMark="ink">
        {group.items.map((email) => (
          <MailRow key={rowKey(email)} email={email} checked={selectedIds.has(email.id)} {...rowProps} />
        ))}
      </ItemList>
    );
    if (!grouped) return <Column key={group.title}>{list}</Column>;
    const collapsed = groupState.collapsed.includes(group.title);
    const unread = collapsed && group.items.some((email) => !email.read);
    return (
      <ItemGroup
        key={group.title}
        title={title}
        count={group.items.length}
        icon={unread ? <Dot tone="spot" /> : undefined}
        aria-description={unread ? t('Contiene messaggi non letti', 'Contains unread messages') : undefined}
        collapsible
        open={!collapsed}
        onOpenChange={() => toggle(group.title)}
      >
        {!collapsed && list}
      </ItemGroup>
    );
  });

  const word = threads
    ? page.total === 1
      ? t('conversazione', 'thread')
      : t('conversazioni', 'threads')
    : page.total === 1
      ? t('messaggio', 'message')
      : t('messaggi', 'messages');

  // «All caught up» is the news of the views that ask for work (the inbox, the to-do list); elsewhere an empty view
  // simply holds no messages.
  const caughtUp = view === 'Inbox' || view === 'Tasks';
  const selectionCount = `${checkedItems.length} ${checkedItems.length === 1 ? t('selezionato', 'selected') : t('selezionati', 'selected')}`;
  const messageCount = `${checkedMessageIds.length} ${checkedMessageIds.length === 1 ? 'email' : t('email', 'emails')}`;
  // The row menu's group actions for the ticked rows (its locks and its folder rules), with one of read and unread:
  // read while any of them is unread.
  const hiddenChecked = checkedRows.length && grouped
    ? checkedRows.length - shownItems.filter((item) => selectedIds.has(item.id)).length
    : 0;
  const lockedRows = checkedMessageIds.some((id) => busyIds.has(id));
  const bulkEntries = rowMenuEntries(checkedRows.length ? checkedRows : items.slice(0, 1), view, lockedRows, t, !!search.trim())
    .filter((entry): entry is RowMenuEntry & { value: string } => entry.value !== null && Object.hasOwn(BULK, entry.value))
    .filter((entry, _, all) => entry.value !== 'markAsUnseen' || !all.some((other) => other.value === 'markAsSeen'));
  return (
    <section
      className="mail-list"
      aria-label={threads ? t('Elenco conversazioni', 'Thread list') : t('Elenco messaggi', 'Message list')}
      aria-busy={loading}
    >
      <div className="list-heading">
        <div className="list-title">
          <Heading ref={heading} level={1} size="small" tabIndex={-1} onKeyDown={listKey}>{search ? t('Risultati di ricerca', 'Search results') : folderLabel(view)}</Heading>{' '}
          <span className="muted" aria-live="polite">
            {(loading || listError || searchError) && !page.items.length ? null : headline ? (
              headline.unread === 0 ? (
                t('Tutto letto', 'All read')
              ) : (
                <>
                  <b>{headline.unread}</b> {t('da leggere', 'to read')}
                  {/* Seen on the «Urgent» filter, whose name stays one word. */}
                  {headline.priority > 0 && <Text srOnly>, {headline.priority} {t(headline.priority === 1 ? 'urgente' : 'urgenti', 'urgent')}</Text>}
                </>
              )
            ) : search ? (
              <>
                {page.items.length < page.total && `${page.items.length} / `}{page.total}
                <Text srOnly> {word}</Text>
              </>
            ) : `${page.total} ${word}`}
          </span>
        </div>{' '}
        <Cluster gap="xs" justify="end" wrap={false} onKeyDown={listKey}>
          {/* Always in sight: one press ticks every loaded row and brings the bar of their actions. */}
          <Checkbox
            animated
            aria-label={t('Seleziona i messaggi caricati', 'Select loaded messages')}
            checked={allChecked}
            indeterminate={checkedItems.length > 0 && !allChecked}
            disabled={!items.length || outputBusy}
            onChange={() => {
              setSelecting(true);
              setChecked(allChecked ? [] : items.map((e) => e.id));
            }}
          />
          <ToggleGroup
            value={threads ? 'threads' : 'emails'}
            onValueChange={(value) => setThreads(value === 'threads')}
            aria-label={t('Visualizzazione della posta', 'Mail display')}
          >
            <ToggleGroupItem value="emails">
              <Icon name="mail" size={16} />
              <span className="sr-only">{t('Email', 'Emails')}</span>
            </ToggleGroupItem>
            <ToggleGroupItem value="threads">
              <Icon name="threads" size={16} />
              <span className="sr-only">{t('Conversazioni', 'Threads')}</span>
            </ToggleGroupItem>
          </ToggleGroup>
        </Cluster>
      </div>{' '}
      {fetchingFolder && !search && (
        <p className="list-fetching" role="status">
          {t(
            'Sto recuperando i messaggi di questa cartella dal server',
            'Fetching the messages of this folder from the server',
          )}
        </p>
      )}
      {(view === 'Inbox' || search) && (
        <div className="mail-tabs">
          {search ? searchTools : (
            <ToggleGroup fill value={mode} onValueChange={setMode} aria-label={t('Tipo di posta', 'Kind of mail')}>
              {['all', ...Object.keys(KINDS)].map((kind) => (
                <ToggleGroupItem key={kind} value={kind}>
                  {kindLabel(kind)}
                  {kind === 'priority' && !!headline?.priority && <span aria-hidden="true"><Count value={headline.priority} /></span>}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          )}
        </div>
      )}
      {selecting && (
        <Column pad="xs" gap="xs">
          <SelectionToolbar
            size="sm"
            wrap
            aria-label={t('Azioni sui messaggi selezionati', 'Selected message actions')}
            summary={outputBusy ? t('Preparazione messaggi…', 'Preparing messages…') : [
              selectionCount,
              threads && checkedItems.length > 0 && messageCount,
              hiddenChecked > 0 && t(`${hiddenChecked} in gruppi chiusi`, `${hiddenChecked} in collapsed groups`),
            ].filter(Boolean).join(' · ')}
            clearLabel={t('Annulla selezione', 'Cancel selection')}
            onClear={endSelection}
            returnFocus={heading}
          >
            {bulkEntries.map((entry) => (
              <ToolbarButton
                key={entry.value}
                label={entry.label}
                icon={<Icon name={BULK[entry.value]} size={15} />}
                disabled={!entry.enabled || !checkedItems.length || outputBusy}
                onClick={() => rowsAction?.([...checkedItems], entry.value)}
              />
            ))}
            <ToolbarButton
              label={t('Stampa selezionati', 'Print selected')}
              icon={<Icon name="print" size={15} />}
              disabled={!checkedItems.length || outputBusy}
              onClick={() => printEmails([...checkedMessageIds])}
            />
            <ToolbarButton
              label={t('Scarica .mbox', 'Download .mbox')}
              icon={<Icon name="download" size={15} />}
              disabled={!checkedItems.length || outputBusy}
              onClick={() => exportEmails([...checkedMessageIds])}
            />
          </SelectionToolbar>
        </Column>
      )}
      {/* Only a different result set starts at the top. Refresh, pagination and invalid queries keep the scroll. */}
      <div
        key={resultKey}
        className="mail-scroll"
        onKeyDown={listKey}
        onClickCapture={(event) => {
          shiftHeld.current = event.shiftKey;
        }}
        onContextMenu={openRowMenu}
      >
        {loading && !page.items.length && (
          <Loading label={t('Caricamento dei messaggi', 'Loading messages')}>
            <Column gap="md" pad="md">
              <Skeleton width="84%" line />
              <Skeleton width="62%" line />
              <Skeleton width="75%" line />
            </Column>
          </Loading>
        )}
        {/* A change of view, account, mode or display is a new list: it starts over, without motion. */}
        <Column key={`${selectionScope}:${mode}`} gap="xs" pad="xs">{rows}</Column>
        {!loading && listError && (
          <Note tone="error" title={listError} actions={
            <Button variant="secondary" onClick={retryList}>{t('Riprova', 'Retry')}</Button>
          } />
        )}
        {!loading && !items.length && !searchError && !listError && (
            <Empty
              icon={<Icon name={search ? 'search' : caughtUp && !narrowed ? 'check' : 'mail'} size={30} />}
              title={
                search
                  ? page.search?.coverage !== 'complete'
                    ? t('Nessun risultato nella posta disponibile', 'No results in available mail')
                    : t('Nessuna email corrisponde ai filtri', 'No email matches these filters')
                  : narrowed
                    ? t('Nessun messaggio di questo tipo', 'No messages of this kind')
                    : caughtUp ? t('Sei in pari', 'You’re all caught up') : t('Nessun messaggio', 'No messages')
              }
              description={
                search
                  ? t('Apri i filtri per modificare la ricerca.', 'Open the filters to adjust your search.')
                  : narrowed && page.next_offset !== null ? t('Tra i messaggi caricati finora.', 'Among the messages loaded so far.') : undefined
              }
              action={emptyAction}
            />
        )}
        {page.next_offset !== null && (
          <Column pad="lg" align="center">
            <Button variant="secondary" onClick={loadMore}>
              {t('Mostra altri messaggi', 'Load more messages')}
            </Button>
          </Column>
        )}
      </div>
    </section>
  );
}
