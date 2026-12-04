import { useEffect, useLayoutEffect, useRef, useState, type MouseEvent } from 'react';
import { FOLLOW_UP_DAYS } from '../lib/waiting';
import { WAITING_DAYS, offered, presetName, presetWhen, waitingName, waitingValue, waitingWhen, type SchedulePreset } from '../lib/schedule';
import Kbd from '../ui/Kbd';
import ConnectMailbox from './ConnectMailbox';
import Badge from '../ui/Badge';
import Button from '../ui/Button';
import CopyButton from '../ui/CopyButton';
import Icon from '../ui/Icon';
import Empty from '../ui/Empty';
import { Column, Heading, Loading, Skeleton, Text } from '../ui/Layout';
import { ItemGroup, ItemList, ItemRow } from '../ui/ItemList';
import Menu, { type MenuItem } from '../ui/Menu';
import { Toolbar, ToolbarButton, ToolbarGroup, ToolbarPager, ToolbarSpacer } from '../ui/Toolbar';
import MessageHtml from './MessageHtml';
import AttachmentPanel from './AttachmentPanel';
import AddFromMail from './contacts/AddFromMail';
import RecipientLine from './RecipientLine';
import type { PersonIndex } from '../lib/people';
import { call, errorText, fullDate } from '../lib/api';
import { isMessageAttachment } from '../lib/attached-message';
import { humanSize } from '../lib/file-size';
import { categoryLabel, fixedBackendText, folderLabel, tr } from '../lib/i18n';
import { cn } from '../lib/utils';
import type { Account, Attachment, Email } from '../lib/types';

export type ReaderProps = {
  email: Email | null;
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
  connectMailbox?: { connected: () => void; otherWays: () => void };
  outputBusy: boolean;
  printEmail: (id: number, thread: boolean) => void;
  exportEmail: (id: number) => void;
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
};

const nothing = () => {};
const noPeople: PersonIndex = new Map();

export default function Reader({
  email,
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
  conversation,
  dark,
  people = noPeople,
  inView = true,
  pinned: conversationPinned = false,
  connectMailbox,
}: ReaderProps) {
  // The reader's own addresses: on a message they are one person, named "you".
  const self = new Set(accounts.map((account) => account.email.trim().toLowerCase()));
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
  const summaryButton = useRef<HTMLButtonElement>(null);
  const focusSummary = useRef(false);
  const [previewAttachment, setPreviewAttachment] = useState<Attachment | null>(null);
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
  // Another message drops what belonged to the last one before anything is drawn for it.
  const [shownId, setShownId] = useState(email?.id);
  if (shownId !== email?.id) {
    setShownId(email?.id);
    setSummary('');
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


  return (
    <section
      className={cn('reader', opening && 'opening')}
      aria-label={tr('Pannello di lettura', 'Reading pane')}
      aria-busy={busy || opening}
    >
      {back && (
        <Toolbar aria-label={tr('Navigazione dei messaggi', 'Message navigation')}>
          <ToolbarButton label={tr('Torna ai messaggi', 'Back to messages')} onClick={back}>
            {tr('Torna ai messaggi', 'Back to messages')}
          </ToolbarButton>
        </Toolbar>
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
          <div className="reader-toolbar">
            <Toolbar aria-label={tr('Azioni sul messaggio', 'Message actions')} size="sm" wrap>
              <ToolbarGroup aria-label={tr('Risposte', 'Replies')}>
                <ToolbarButton
                  label={tr('Rispondi', 'Reply')}
                  icon={<Icon name="reply" size={16} />}
                  shortcut="R"
                  aria-keyshortcuts="R"
                  variant="default"
                  keepWord
                  onClick={() => reply(email.id)}
                >
                  {tr('Rispondi', 'Reply')}
                </ToolbarButton>
                <ToolbarButton label={tr('Rispondi a tutti', 'Reply all')} icon={<Icon name="replyAll" size={16} />} onClick={() => replyAll(email.id)} />
                <ToolbarButton label={tr('Inoltra', 'Forward')} icon={<Icon name="forward" size={16} />} onClick={() => reply(email.id, true)} />
              </ToolbarGroup>
              <ToolbarGroup aria-label={tr('Sul messaggio', 'On the message')}>
                <ToolbarButton
                  label={tr('Archivia messaggio', 'Archive message')}
                  icon={<Icon name="archive" size={16} />}
                  shortcut="E"
                  aria-keyshortcuts="E"
                  title={whyLocked || undefined}
                  disabled={locked}
                  onClick={() => action(email.id, 'archive')}
                />
                <ToolbarButton
                  label={tr('Fatto', 'Done')}
                  icon={<Icon name="check" size={16} />}
                  title={whyLocked || undefined}
                  disabled={locked}
                  onClick={() => action(email.id, 'markAsDone')}
                />
                <ToolbarButton
                  label={pinned ? tr('Rimuovi fissaggio dal messaggio', 'Unpin message') : tr('Fissa messaggio', 'Pin message')}
                  icon={<Icon name="pin" size={16} />}
                  pressed={pinned}
                  title={whyLocked || undefined}
                  disabled={locked}
                  // Unpinning one message unpins its whole conversation (mail.rs), the pinned message among them.
                  onClick={() => action(email.id, pinned ? 'unpin' : 'pin')}
                />
                <Menu
                  open={menu}
                  onOpenChange={setMenu}
                  label={tr('Azioni sul messaggio', 'Message actions')}
                  trigger={<ToolbarButton label={tr('Altre azioni sul messaggio', 'More message actions')} icon={<Icon name="more" size={16} />} />}
                  items={messageCommands(email)}
                />
              </ToolbarGroup>
              {total > 0 && position > 0 && (
                <>
                  <ToolbarSpacer />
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
                </>
              )}
            </Toolbar>
          </div>
          <div className="reader-scroll" ref={scroller}>
            {outputBusy && (
              <p className="output-status" role="status">
                {tr('Preparazione messaggi…', 'Preparing messages…')}
              </p>
            )}
            <div className="message-location">
              <span>{accounts.find((a) => a.id === email.account_id)?.name || tr('Casella di posta', 'Mailbox')}</span>
              <Icon name="chevron" size={12} />
              <span>{folderLabel(email.folder)}</span>
              <Badge variant="secondary" tone={email.category === 'Priority' ? 'warning' : undefined}>
                {categoryLabel(email.category)}
              </Badge>
              {email.reminder_at != null && <Badge variant="secondary">{folderLabel('Waiting')}</Badge>}
            </div>
            <div className="message-heading">
              <div className="message-title">
                <Heading level={2}>{email.subject || tr('(Senza oggetto)', '(No subject)')}</Heading>
              </div>
              {!!email.subject && (
                <CopyButton className="ms-1 size-6 min-w-0 align-middle" value={email.subject} label={tr('Copia l’oggetto', 'Copy the subject')} size="icon-xs" />
              )}
              {opening && (
                // The next message is being read; this one stays until it arrives.
                <span className="opening-mark" role="status" aria-label={tr('Apertura del messaggio…', 'Opening message…')}>
                  <span className="spinning" aria-hidden="true">
                    <Icon name="refresh" size={16} />
                  </span>
                </span>
              )}
            </div>
            <div className="message-sender">
              <div className="header-row">
                <span className="header-label">{tr('Da', 'From')}</span>{' '}
                <span className="header-value">
                  <strong>{email.from_name || email.from_addr}</strong>
                  <span className="sender-address">&lt;{email.from_addr}&gt;</span>
                  <CopyButton
                    className="ms-1 size-6 min-w-0 align-middle"
                    value={email.from_addr}
                    label={`${tr('Copia', 'Copy')} ${email.from_addr}`}
                    size="icon-xs"
                  />
                  {!senderKnown && (
                    <Button variant="text" className="add-sender" onClick={() => setAddingSender(true)}>
                      {tr('Aggiungi ai contatti', 'Add to contacts')}
                    </Button>
                  )}
                </span>
              </div>{' '}
              <RecipientLine label={tr('A', 'To')} kind="to" addresses={email.to} index={people} self={self} />{' '}
              <RecipientLine label="Cc" kind="cc" addresses={email.cc} index={people} self={self} />{' '}
              <div className="header-row">
                <span className="header-label">{tr('Data', 'Date')}</span>{' '}
                <time className="header-value">{fullDate(email.date, email.date_missing)}</time>
              </div>
            </div>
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
            <div className="ai-summary" aria-live="polite">
              {summary ? (
                <Column gap="xs">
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
                  <Text as="p" pre>{fixedBackendText(summary)}</Text>
                </Column>
              ) : (
                <Button
                  ref={summaryButton}
                  variant="text"
                  onClick={summarize}
                  loading={summarizing}
                  loadingText={tr('Preparazione del riassunto…', 'Preparing summary…')}
                >
                  <Icon name="spark" size={16} />
                  {tr('Riassumi con l’AI', 'Summarize with AI')}
                </Button>
              )}
            </div>
            {email.body_html ? (
              <MessageHtml html={email.body_html} notify={notify} dark={dark} />
            ) : (
              <article className="message-body">{email.body}</article>
            )}
            {!!email.attachments.length && (
              <ItemGroup level={3} title={tr('Allegati', 'Attachments')} count={email.attachments.length}>
                <ItemList aria-label={tr('Allegati', 'Attachments')}>
                  {email.attachments.map((file) => (
                    <ItemRow
                      key={file.id}
                      title={file.name}
                      leading={<Icon name={isMessageAttachment(file.name, file.mime) ? 'mail' : 'clip'} size={16} />}
                      description={isMessageAttachment(file.name, file.mime) ? tr('Apri messaggio', 'Open message') : tr('Anteprima', 'Preview')}
                      meta={humanSize(file.size)}
                      current={previewAttachment?.id === file.id}
                      onClick={(event) => toggleAttachment(file, event)}
                    />
                  ))}
                </ItemList>
              </ItemGroup>
            )}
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
      ) : connectMailbox && !accounts.length ? (
        <Column fill align="center" pad="lg">
          <ConnectMailbox connected={connectMailbox.connected} otherWays={connectMailbox.otherWays} />
        </Column>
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
