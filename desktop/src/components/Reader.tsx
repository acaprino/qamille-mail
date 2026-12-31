import { useEffect, useLayoutEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { FOLLOW_UP_DAYS } from '../lib/waiting';
import { WAITING_DAYS, offered, presetName, presetWhen, waitingName, waitingValue, waitingWhen, type SchedulePreset } from '../lib/schedule';
import { useMedia } from '../ui/AppShell';
import { messageDate } from '../lib/regional';
import Kbd from '../ui/Kbd';
import Note from '../ui/Note';
import ConnectMailbox, { type ConnectMailboxProps } from './ConnectMailbox';
import Avatar from '../ui/Avatar';
import Badge from '../ui/Badge';
import Button from '../ui/Button';
import CopyButton from '../ui/CopyButton';
import Icon from '../ui/Icon';
import Empty from '../ui/Empty';
import { Card, Cell, Cluster, Column, Heading, Loading, Separator, Skeleton, Text } from '../ui/Layout';
import Menu, { type MenuItem } from '../ui/Menu';
import { Toolbar, ToolbarButton, ToolbarGroup, ToolbarPager, ToolbarSeparator, ToolbarSpacer } from '../ui/Toolbar';
import { MessageAttachments, MessageBody } from './MessageContent';
import AttachmentPanel from './AttachmentPanel';
import AddFromMail from './contacts/AddFromMail';
import ConversationSummary from './ConversationSummary';
import PecStatus from './PecStatus';
import Recipients, { Address } from './RecipientLine';
import type { PersonIndex } from '../lib/people';
import { canArchive, canMakeRule } from '../lib/row-menu';
import { call, errorText, fullDate } from '../lib/api';
import { repliesOf } from '../lib/groups';
import { categoryLabel, failureText, fixedBackendText, folderLabel, tr } from '../lib/i18n';
import { isReceipt } from '../lib/pec';
import { readFailureText, type ReadFailure } from '../lib/read-failure';
import { cn } from '../lib/utils';
import type { Account, Attachment, Email, EmailSummary } from '../lib/types';

export type ReaderProps = {
  singleKeyShortcuts?: boolean;
  email: Email | null;
  /** The message asked for that could not be read, with its row in the list; `email` is then null. */
  failure?: { failed: ReadFailure; row: EmailSummary } | null;
  retry?: (id: number) => void;
  opening: boolean;
  back?: () => void;
  accounts: Account[];
  busyIds: Set<number>;
  action: (id: number, a: string, value?: string) => void;
  reply: (id: number, forward?: boolean) => void;
  replyAll?: (id: number) => void;
  /** Where this message stands in the open list ("2 of 12"), and how to move to the one before or after. */
  position?: number;
  total?: number;
  step?: (delta: number) => void;
  notify: (message: string, error?: boolean) => void;
  /** No mailbox at all: the empty pane offers to connect one (see ConnectMailbox). */
  connectMailbox?: ConnectMailboxProps;
  outputBusy: boolean;
  printEmail: (id: number, thread: boolean) => void;
  exportEmail: (id: number) => void;
  /** Shows the original of the message; the focus goes back to `opener`. */
  showOriginal: (id: number, opener: HTMLElement | null) => void;
  /** Opens the editor of a rule with the mailbox and the sender of the message; the focus goes back to `opener`. */
  createRule: (message: Email, opener: HTMLElement | null) => void;
  /** The messages of the conversation; the list shows them, here it only decides the print menu. */
  conversation: Email[];
  dark: boolean;
  /** The name known for each address, from the people already seen in saved mail. */
  people?: PersonIndex;
  /**
   * Whether the open view holds this message. One that is only shown (a reply of the user's own
   * in Sent, under an Inbox conversation) can be read and answered, not managed from here.
   */
  inView?: boolean;
  /** The conversation is pinned: the list says so for every message of it, also a reply that came after the pin. */
  pinned?: boolean;
  /** Told when an attachment opens over the message and when it goes: the app's single-key shortcuts wait meanwhile. */
  attachmentShown?: (open: boolean) => void;
  /** Opens another message, here one that a summary comes from. */
  openMessage?: (id: number) => void;
};

const nothing = () => {};
const noPeople: PersonIndex = new Map();

export default function Reader({
  singleKeyShortcuts = true,
  email,
  failure = null,
  retry = nothing,
  opening,
  back,
  accounts,
  busyIds,
  action,
  reply,
  replyAll = nothing,
  position = 0,
  total = 0,
  step = nothing,
  notify,
  outputBusy,
  printEmail,
  exportEmail,
  showOriginal,
  createRule,
  conversation,
  dark,
  people = noPeople,
  inView = true,
  pinned: conversationPinned = false,
  connectMailbox,
  attachmentShown,
  openMessage = nothing,
}: ReaderProps) {
  // The message on screen now, for answers that arrive after it may have changed.
  const current = useRef(email);
  current.current = email;

  // Only this message's own actions wait for the backend (INV-006).
  const busy = !!email && busyIds.has(email.id);
  // The actions that change a message wait for the backend, and are not offered at all on a message
  // the open view does not hold (INV-002): they would act on mail in another folder.
  const locked = busy || !inView;
  const pinned = !!email && (email.pinned || conversationPinned);
  const whyLocked = inView
    ? ''
    : email?.folder === 'Sent'
      ? tr('Messaggio inviato: si gestisce da Inviati', 'Sent message: manage it from Sent')
      : tr(
          'Questo messaggio non è in questa vista: si gestisce dalla sua cartella',
          'This message is not in this view: manage it from its folder',
        );
  // Whether the sender is already in an address book; if not, the reader offers to add them.
  const [senderKnown, setSenderKnown] = useState(true);
  const [addingSender, setAddingSender] = useState(false);
  const senderCheck = useRef(0);
  async function checkSender() {
    const address = current.current?.from_addr?.trim().toLowerCase();
    const mine = ++senderCheck.current;
    if (!address) {
      setSenderKnown(true);
      return;
    }
    try {
      const page = await call<{
        items: { fields: { emails: { value: string }[] }; origins: { writable: boolean }[] }[];
      }>('contacts_list', {
        query: { text: address, book: null, include_hidden: true, offset: 0, limit: 20 },
      });
      if (mine !== senderCheck.current) return;
      setSenderKnown(
        page.items.some(
          (c) =>
            c.origins.some((o) => o.writable) && c.fields.emails.some((e) => e.value.trim().toLowerCase() === address),
        ),
      );
    } catch {
      if (mine === senderCheck.current) setSenderKnown(true);
    }
  }
  useEffect(() => {
    void checkSender();
    // checkSender reads the message through `current`.
  }, [email?.from_addr]);
  const [summary, setSummary] = useState('');
  const [summarizing, setSummarizing] = useState(false);
  const [showSummary, setShowSummary] = useState(false);
  const [details, setDetails] = useState(false);
  const summaryLabel = summarizing
    ? tr('Preparazione del riassunto…', 'Preparing summary…')
    : showSummary ? tr('Nascondi riassunto', 'Hide summary') : tr('Riassumi con l’IA', 'Summarize with AI');
  const summaryButton = useRef<HTMLButtonElement>(null);
  const moreActions = useRef<HTMLButtonElement>(null);
  const focusSummary = useRef(false);
  const [previewAttachment, setPreviewAttachment] = useState<Attachment | null>(null);
  const attachmentOpen = !!previewAttachment;
  // The cleanup says "gone" before each change and when the reader leaves the page.
  useEffect(() => {
    attachmentShown?.(attachmentOpen);
    return () => attachmentShown?.(false);
  }, [attachmentOpen]);
  const [menu, setMenu] = useState(false);
  // The dates of the menu's submenus, asked of the engine each time the menu opens: they follow the clock.
  const [presets, setPresets] = useState<{ snooze: SchedulePreset[]; reminder: SchedulePreset[] }>({ snooze: [], reminder: [] });
  useEffect(() => {
    if (!menu) return;
    let live = true;
    void Promise.all([
      call<SchedulePreset[]>('schedule_presets', { kind: 'snooze' }),
      call<SchedulePreset[]>('schedule_presets', { kind: 'reminder' }),
    ])
      .then(([snooze, reminder]) => live && setPresets({ snooze, reminder }))
      // Without them the menu offers what it always did: the buttons of the bar and Set aside.
      .catch(() => live && setPresets({ snooze: [], reminder: [] }));
    return () => {
      live = false;
    };
  }, [menu]);
  // The reading area outlives the message it shows: the next one starts at the top.
  const scroller = useRef<HTMLDivElement>(null);
  const touch = useMedia('(pointer: coarse)');
  const hasMessage = !!email;
  const [width, setWidth] = useState(0);
  // The reader can be narrow even on a large screen. Fold secondary commands into the existing menu.
  useLayoutEffect(() => {
    const area = scroller.current;
    if (!area) return;
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(area);
    return () => observer.disconnect();
  }, [hasMessage]);
  const folded = width < (touch ? 660 : 550);
  const tiny = width < (touch ? 350 : 286);
  const hasPager = total > 0 && position > 0;
  const pinLabel = pinned ? tr('Rimuovi fissaggio dal messaggio', 'Unpin message') : tr('Fissa messaggio', 'Pin message');
  // Another message drops what belonged to the last one before anything is drawn for it.
  const [shownId, setShownId] = useState(email?.id);
  if (shownId !== email?.id) {
    setShownId(email?.id);
    setSummary('');
    setShowSummary(false);
    setDetails(false);
    setAddingSender(false);
    // The request still running belongs to the message just left: this one is not waiting for it.
    setSummarizing(false);
    setPreviewAttachment(null);
    setMenu(false);
  }
  useLayoutEffect(() => {
    if (scroller.current) scroller.current.scrollTop = 0;
  }, [email?.id]);
  // The commands behind "More actions": the message's output, then what can change for it. Only what
  // can change is offered: nothing to move back from the Inbox, no snooze to remove on a message that
  // is not snoozed. Set aside is a switch and shows its state.
  function messageCommands(shown: Email): MenuItem[] {
    const commands: MenuItem[] = [
      {
        value: 'print',
        label: tr('Stampa email', 'Print email'),
        icon: 'print',
        disabled: outputBusy,
        onSelect: () => printEmail(shown.id, false),
      },
    ];
    if (conversation.length !== 1)
      commands.push({
        value: 'print-thread',
        label: tr('Stampa conversazione', 'Print thread'),
        icon: 'print',
        disabled: outputBusy,
        onSelect: () => printEmail(shown.id, true),
      });
    commands.push({
      value: 'eml',
      label: tr('Scarica .eml', 'Download .eml'),
      icon: 'download',
      disabled: outputBusy,
      onSelect: () => exportEmail(shown.id),
    });
    commands.push({
      value: 'original',
      label: tr('Mostra originale', 'Show original'),
      onSelect: () => showOriginal(shown.id, moreActions.current),
    });
    if (canMakeRule(shown.folder))
      commands.push({
        value: 'rule',
        label: tr('Crea regola…', 'Create rule…'),
        onSelect: () => createRule(shown, moreActions.current),
      });
    const state = { group: 'state', disabled: locked, title: whyLocked || undefined };
    if (shown.folder !== 'Inbox')
      commands.push({
        ...state,
        value: 'inbox',
        label: tr('Sposta in Posta in arrivo', 'Move to inbox'),
        onSelect: () => action(shown.id, 'moveToInbox'),
      });
    if (shown.snoozed_until != null)
      commands.push({
        ...state,
        value: 'unsnooze',
        label: tr('Annulla posticipo', 'Remove snooze'),
        onSelect: () => action(shown.id, 'unsnooze'),
      });
    // The dates the engine offers (rules.rs, `Preset`): a snooze, a due date that puts the message in «Da fare» with a date,
    // a wait for an answer of so many days. Set aside is the to-do of «Un giorno», without a date.
    const snoozes = offered(presets.snooze);
    if (snoozes.length)
      commands.push({
        ...state,
        value: 'snooze-at',
        label: tr('Posticipa a…', 'Snooze until…'),
        icon: 'clock',
        items: snoozes.map((preset) => ({
          value: `snooze:${preset.label}`,
          label: presetName(preset.label),
          hint: presetWhen(preset.at),
          onSelect: () => action(shown.id, 'snooze', preset.label),
        })),
      });
    const dues = offered(presets.reminder, ['Later Today']);
    if (dues.length)
      commands.push({
        ...state,
        value: 'due-at',
        label: tr('Da fare entro…', 'To do by…'),
        icon: 'task',
        items: [
          ...dues.map((preset) => ({
            value: `due:${preset.label}`,
            label: presetName(preset.label),
            hint: presetWhen(preset.at),
            onSelect: () => action(shown.id, 'setDue', preset.label),
          })),
          ...(shown.due != null
            ? [{ value: 'due:clear', group: 'clear', label: tr('Togli la scadenza', 'Remove the due date'), onSelect: () => action(shown.id, 'clearDue') }]
            : []),
        ],
      });
    commands.push({
      ...state,
      value: 'wait-for',
      label: tr('Aspetto una risposta…', 'Waiting for a reply…'),
      icon: 'waiting',
      items: WAITING_DAYS.map((days) => ({
        value: `wait:${days}`,
        label: waitingName(days),
        // The day in the person's zone; the engine sets the hour (9:00).
        hint: waitingWhen(days),
        onSelect: () => action(shown.id, 'changeReminder', waitingValue(days)),
      })),
    });
    commands.push({
      ...state,
      value: 'set-aside',
      label: tr('Metti da parte', 'Set aside'),
      checked: shown.set_aside,
      onSelect: () => action(shown.id, 'setAside'),
    });
    const waiting = shown.reminder_at != null;
    const quick = { group: 'quick', disabled: locked, title: whyLocked || undefined };
    commands.unshift(
      {
        ...quick,
        value: 'snooze-tomorrow',
        label: tr('Posticipa a domani', 'Snooze until tomorrow'),
        icon: 'clock',
        onSelect: () => action(shown.id, 'snooze', 'Tomorrow'),
      },
      {
        ...quick,
        value: 'follow-up',
        label: waiting ? tr('Non aspetto più una risposta', 'No longer waiting for a reply') : tr('Aspetto una risposta', 'Waiting for a reply'),
        icon: 'waiting',
        onSelect: () => action(shown.id, waiting ? 'clearReminder' : 'changeReminder', waiting ? undefined : waitingValue(FOLLOW_UP_DAYS)),
      },
      {
        ...quick,
        value: 'mark-unread',
        label: tr('Segna il messaggio come non letto', 'Mark message unread'),
        icon: 'mail',
        onSelect: () => action(shown.id, 'markAsUnseen'),
      },
    );
    commands.push({
      ...quick,
      value: 'trash',
      label: tr('Sposta il messaggio nel cestino', 'Move message to trash'),
      icon: 'trash',
      destructive: true,
      onSelect: () => action(shown.id, 'moveToTrash'),
    });
    commands.unshift({
      value: 'details',
      group: 'header',
      label: details ? tr('Nascondi dettagli', 'Hide details') : tr('Dettagli del messaggio', 'Message details'),
      icon: 'info',
      onSelect: () => setDetails(!details),
    });
    if (folded) {
      commands.unshift(
        { value: 'reply-all', group: 'reply', label: tr('Rispondi a tutti', 'Reply all'), icon: 'replyAll', disabled: isReceipt(shown.pec), onSelect: () => replyAll(shown.id) },
        { value: 'forward', group: 'reply', label: tr('Inoltra', 'Forward'), icon: 'forward', onSelect: () => reply(shown.id, true) },
        { ...state, value: 'archive', label: tr('Archivia messaggio', 'Archive message'), icon: 'archive', disabled: locked || !canArchive(shown.folder),
          shortcut: singleKeyShortcuts ? 'E' : undefined, onSelect: () => action(shown.id, 'archive') },
        { ...state, value: 'pin', label: pinLabel, icon: 'pin', onSelect: () => action(shown.id, pinned ? 'unpin' : 'pin') },
      );
    }
    if (tiny && hasPager) {
      commands.unshift(
        { value: 'previous', group: 'navigation', label: tr('Messaggio precedente', 'Previous message'), disabled: position <= 1, onSelect: () => step(-1) },
        { value: 'next', group: 'navigation', label: tr('Messaggio successivo', 'Next message'), disabled: position >= total, onSelect: () => step(1) },
      );
    }
    return commands;
  }
  async function summarize() {
    if (!email) return;
    const id = email.id;
    setSummarizing(true);
    try {
      const text = await call<string>('summarize_mail', { id });
      if (current.current?.id === id) {
        focusSummary.current = document.activeElement === summaryButton.current;
        setSummary(text);
        setShowSummary(!!text);
      }
    } catch (e) {
      notify(errorText(e), true);
    } finally {
      // A late answer for another message must not end the wait of the one on screen.
      if (current.current?.id === id) setSummarizing(false);
    }
  }
  const attachmentOpener = useRef<HTMLElement | null>(null);
  function toggleAttachment(file: Attachment, event: MouseEvent) {
    attachmentOpener.current = event.currentTarget instanceof HTMLElement ? event.currentTarget : null;
    setPreviewAttachment((open) => (open?.id === file.id ? null : file));
  }
  function closeAttachment() {
    setPreviewAttachment(null);
    attachmentOpener.current?.focus();
    attachmentOpener.current = null;
  }

  const pager = hasPager && (
    <ToolbarPager
      position={position}
      total={total}
      onPrevious={() => step(-1)}
      onNext={() => step(1)}
      previousLabel={tr('Messaggio precedente', 'Previous message')}
      nextLabel={tr('Messaggio successivo', 'Next message')}
      previousShortcut="↑"
      nextShortcut="↓"
    />
  );
  // The same bar with and without a message: the arrows stay where they are.
  const bar = (toolbar: ReactNode) => (
    <div className="reader-toolbar">
      {toolbar}
    </div>
  );

  return (
    <section
      className={cn('reader', opening && 'opening')}
      aria-label={tr('Pannello di lettura', 'Reading pane')}
      aria-busy={busy || opening}
    >
      {!email && (back || (failure && pager)) &&
        bar(
          <Toolbar aria-label={tr('Navigazione dei messaggi', 'Message navigation')}>
            {back && (
              <ToolbarButton label={tr('Torna ai messaggi', 'Back to messages')} icon={<Icon name="back" />} keepWord onClick={back}>
                {tr('Torna ai messaggi', 'Back to messages')}
              </ToolbarButton>
            )}
            {failure && (
              <>
                <ToolbarSpacer />
                {pager}
              </>
            )}
          </Toolbar>,
        )}
      {opening && !email ? (
        // Nothing to keep on screen yet: the first message of a view.
        <Loading label={tr('Apertura del messaggio…', 'Opening message…')}>
          <Column gap="lg" pad="lg">
            <Skeleton width="58%" line />
            <Skeleton width="35%" line />
            <Column gap="sm">
              <Skeleton width="87%" line />
              <Skeleton width="81%" line />
              <Skeleton width="64%" line />
            </Column>
          </Column>
        </Loading>
      ) : email ? (
        <>
          {bar(
            <Toolbar aria-label={tr('Azioni sul messaggio', 'Message actions')} size={folded ? 'sm' : 'md'}>
              {back && <ToolbarButton label={tr('Torna ai messaggi', 'Back to messages')} icon={<Icon name="back" size={16} />} onClick={back} />}
              <ToolbarGroup aria-label={tr('Risposte', 'Replies')}>
                <Cluster gap="sm" wrap={false}>
                  <ToolbarButton
                    label={tr('Rispondi', 'Reply')}
                    icon={<Icon name="reply" size={16} />}
                    shortcut={singleKeyShortcuts ? 'R' : undefined}
                    aria-keyshortcuts={singleKeyShortcuts ? 'R' : undefined}
                    variant="outline"
                    disabled={isReceipt(email.pec)}
                    title={isReceipt(email.pec) ? tr('A una ricevuta non si risponde', 'A receipt cannot be answered') : undefined}
                    onClick={() => reply(email.id)}
                  >
                    {tr('Rispondi', 'Reply')}
                  </ToolbarButton>
                  {!folded && (
                    <>
                      <ToolbarButton label={tr('Rispondi a tutti', 'Reply all')} icon={<Icon name="replyAll" size={16} />} disabled={isReceipt(email.pec)} onClick={() => replyAll(email.id)} />
                      <ToolbarButton label={tr('Inoltra', 'Forward')} icon={<Icon name="forward" size={16} />} onClick={() => reply(email.id, true)} />
                    </>
                  )}
                </Cluster>
              </ToolbarGroup>
              {!folded && <ToolbarSeparator />}
              <ToolbarGroup aria-label={tr('Sul messaggio', 'On the message')}>
                <Cluster gap="sm" wrap={false}>
                  <ToolbarButton
                    label={tr('Completa', 'Done')}
                    icon={<Icon name="check" size={16} />}
                    variant="default"
                    keepWord={!folded}
                    title={whyLocked || undefined}
                    disabled={locked}
                    onClick={() => action(email.id, 'markAsDone')}
                  >
                    {tr('Completa', 'Done')}
                  </ToolbarButton>
                  {!folded && (
                    <>
                      <ToolbarButton
                        label={tr('Archivia messaggio', 'Archive message')}
                        icon={<Icon name="archive" size={16} />}
                        shortcut={singleKeyShortcuts ? 'E' : undefined}
                        aria-keyshortcuts={singleKeyShortcuts ? 'E' : undefined}
                        title={whyLocked || undefined}
                        disabled={locked || !canArchive(email.folder)}
                        onClick={() => action(email.id, 'archive')}
                      />
                      <ToolbarButton
                        label={pinLabel}
                        icon={<Icon name="pin" size={16} />}
                        pressed={pinned}
                        title={whyLocked || undefined}
                        disabled={locked}
                        onClick={() => action(email.id, pinned ? 'unpin' : 'pin')}
                      />
                    </>
                  )}
                  <Menu
                    open={menu}
                    onOpenChange={setMenu}
                    label={tr('Azioni sul messaggio', 'Message actions')}
                    trigger={<ToolbarButton ref={moreActions} label={tr('Altre azioni sul messaggio', 'More message actions')} icon={<Icon name="more" size={16} />} />}
                    items={messageCommands(email)}
                  />
                </Cluster>
              </ToolbarGroup>
              <ToolbarSpacer />
              <ToolbarButton
                ref={summaryButton}
                label={summaryLabel}
                icon={<Icon name={summarizing ? 'refresh' : 'spark'} size={16} />}
                pressed={showSummary}
                aria-expanded={showSummary}
                aria-busy={summarizing}
                disabled={summarizing}
                onClick={() => {
                  if (summary) setShowSummary(!showSummary);
                  else void summarize();
                }}
              >
                {summaryLabel}
              </ToolbarButton>
              {!tiny && hasPager && (
                <>
                  {!folded && <ToolbarSeparator />}
                  {pager}
                </>
              )}
            </Toolbar>,
          )}
          <div className="reader-scroll" ref={scroller}>
            {outputBusy && (
              <p className="output-status" role="status">
                {tr('Preparazione messaggi…', 'Preparing messages…')}
              </p>
            )}
            <Column gap="md">
              <Column gap="md" selectable>
                <Cluster gap="xs" wrap={false}>
                  <div className="message-title">
                    <Heading level={2} size="card">{email.subject || tr('(Senza oggetto)', '(No subject)')}</Heading>
                  </div>
                  {!!email.subject && (
                    <CopyButton value={email.subject} label={tr('Copia l’oggetto', 'Copy the subject')} size="icon-xs" />
                  )}
                  {opening && (
                    <span className="opening-mark" role="status" aria-label={tr('Apertura del messaggio…', 'Opening message…')}>
                      <span className="spinning" aria-hidden="true">
                        <Icon name="refresh" size={16} />
                      </span>
                    </span>
                  )}
                </Cluster>
                {/* Who it is from and to, in one block beside the sender's initials; the date closes the first line. */}
                <Cluster gap="md" align="start" wrap={false}>
                  <Avatar name={email.from_name || email.from_addr || '?'} size="sm" decorative />
                  <Cell grow role="group" aria-label={tr('Indirizzi', 'Addresses')}>
                    <Cluster gap="md" wrap={false}>
                      <Cell grow>
                        <Cluster gap="xs">
                          <Text srOnly>{tr('Da', 'From')}</Text>
                          {email.from_name !== email.from_addr && email.from_name && <Text variant="strong" pre>{email.from_name}</Text>}
                          {!email.from_name && !email.from_addr && <Text variant="strong">{tr('Mittente sconosciuto', 'Unknown sender')}</Text>}
                          <Address address={email.from_addr} />
                        </Cluster>
                      </Cell>
                      <Cell>
                        <Text variant="note">
                          <time title={fullDate(email.date, email.date_missing)}>{messageDate(email.date, email.date_missing)}</time>
                        </Text>
                      </Cell>
                    </Cluster>
                    <Recipients key={email.id} to={email.to} cc={email.cc} index={people} />
                  </Cell>
                </Cluster>
                {email.labels.length > 0 && (
                  <Cluster as="ul" gap="sm" aria-label={tr('Etichette', 'Labels')}>
                    {/* A label can be a long path («Clienti/Studio Rossi/2026»): it is cut where the column ends, with the whole of it as its hint. */}
                    {email.labels.map((label) => <Cell as="li" key={label}><Text variant="note" truncate>{label}</Text></Cell>)}
                  </Cluster>
                )}
              </Column>
              {email.pec && <PecStatus key={`pec-${email.id}`} pec={email.pec} />}
              {details && (
                <Cluster gap="sm">
                  <Text variant="note">
                    {accounts.find((a) => a.id === email.account_id)?.name || tr('Casella di posta', 'Mailbox')}
                    {' · '}{folderLabel(email.folder)}{' · '}{fullDate(email.date, email.date_missing)}
                  </Text>
                  <Badge variant="secondary" tone={email.category === 'Priority' ? 'warning' : undefined}>
                    {categoryLabel(email.category)}
                  </Badge>
                  {email.reminder_at != null && <Badge variant="secondary">{folderLabel('Waiting')}</Badge>}
                  {!senderKnown && (
                    <Button variant="text" onClick={() => setAddingSender(true)}>
                      {tr('Aggiungi ai contatti', 'Add to contacts')}
                    </Button>
                  )}
                  <Button variant="icon" aria-label={tr('Chiudi dettagli', 'Close details')} onClick={() => setDetails(false)}>
                    <Icon name="close" size={16} />
                  </Button>
                </Cluster>
              )}
              {addingSender && (
                <AddFromMail
                  name={email.from_name}
                  address={email.from_addr}
                  notify={notify}
                  close={() => {
                    setAddingSender(false);
                    void checkSender();
                  }}
                />
              )}
              <Separator />
              {showSummary && (
                <Card gap="xs" pad="md" aria-live="polite">
                  <Heading
                    size="small"
                    level={3}
                    tabIndex={-1}
                    ref={(heading) => {
                      if (heading && focusSummary.current) {
                        focusSummary.current = false;
                        heading.focus();
                      }
                    }}
                  >
                    {tr('Riassunto del messaggio', 'Message summary')}
                  </Heading>
                  <Text as="p" pre selectable>{fixedBackendText(summary)}</Text>
                </Card>
              )}
              <ConversationSummary key={`conversation-${email.id}`} emailId={email.id} open={openMessage} />
              <MessageBody email={email} dark={dark} notify={notify} />
              <MessageAttachments files={email.attachments} currentId={previewAttachment?.id} onOpen={toggleAttachment} />
            </Column>
          </div>
          {previewAttachment && (
            <AttachmentPanel
              key={`${email.id}:${previewAttachment.id}`}
              emailId={email.id}
              attachment={previewAttachment}
              notify={notify}
              dark={dark}
              close={closeAttachment}
            />
          )}
        </>
      ) : failure ? (
        <Unopened {...failure} retry={() => retry(failure.failed.id)} />
      ) : connectMailbox && !accounts.length ? (
        <ConnectMailbox connected={connectMailbox.connected} otherWays={connectMailbox.otherWays} />
      ) : total > 0 ? (
        <Empty
          fill
          className="reader-empty"
          icon={<Icon name="mail" size={32} />}
          title={tr('Seleziona un messaggio', 'Select a message')}
          description={<><Kbd>↑</Kbd> <Kbd>↓</Kbd> {tr('Spostati tra i messaggi', 'Move between messages')}</>}
        />
      ) : null}
    </section>
  );
}

/** In place of a message that could not be read: what the list knows of it, and why its text is not here. */
function Unopened({ failed, row, retry }: { failed: ReadFailure; row: EmailSummary; retry: () => void }) {
  const said = readFailureText(failed, tr, failureText);
  // The row speaks for its own message; a reply says by itself who wrote it and when.
  const sender = failed.id === row.id ? row : repliesOf(row).find((reply) => reply.id === failed.id);
  return (
    <Column gap="md" pad="lg">
      <Heading level={2} size="card">{row.subject || tr('(Senza oggetto)', '(No subject)')}</Heading>
      {sender && (
        <Text variant="note">
          {sender.from_name || sender.from_addr || tr('Mittente sconosciuto', 'Unknown sender')}
          {' · '}{messageDate(sender.date, sender === row && row.date_missing)}
        </Text>
      )}
      <Note
        tone="error"
        title={said.title}
        actions={said.retry && <Button variant="secondary" onClick={retry}>{tr('Riprova', 'Retry')}</Button>}
      >
        {said.text}
      </Note>
    </Column>
  );
}
