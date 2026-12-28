import { useEffect, useRef, useState, type DragEvent, type SyntheticEvent } from 'react';
import Avatar from '../ui/Avatar';
import Button from '../ui/Button';
import Icon from '../ui/Icon';
import { Disclosure, FieldGroup, FieldRow } from '../ui/Field';
import { ItemList, ItemRow } from '../ui/ItemList';
import { Heading, Text } from '../ui/Layout';
import SaveStatus from '../ui/SaveStatus';
import Note from '../ui/Note';
import Select from '../ui/Select';
import { call, CommandError, errorText } from '../lib/api';
import { accountHex } from '../lib/account-color';
import { isPec } from '../lib/pec';
import { isBlankDraft, senderChoices, senderKey, type ComposerHandle, type ComposerState } from '../lib/composer';
import { carriesFiles, fileFrame } from '../lib/file-drop';
import { isItalian, tr } from '../lib/i18n';
import { carriesMail, droppedMailIds } from '../lib/mail-drag';
import { holdPictures, releasePictures } from '../lib/remote-images';
import type { SendQuestion, SendWarning } from '../lib/send-review';
import { useReactive } from '../lib/store';
import { tick } from '../lib/tick';
import type { Draft, UndoAction, Workspace } from '../lib/types';
import { cn } from '../lib/utils';
import RecipientInput from './contacts/RecipientInput';
import { hasRecipients, splitRecipients, uniqueRecipients } from '../lib/people';
import { EMAIL_EDITOR_TOOLBAR, RichTextEditor, type RichTextEditorHandle } from '../ui/RichText';
import SendReviewDialog from './SendReviewDialog';
import SignaturePosition from './SignaturePosition';
import { imeComposing } from '../lib/ime';
import { Input } from '../ui/Input';

// The status value is a stable key: the dock compares it, so only its label is translated.
export function saveStatusLabel(status: ComposerState['status']): string {
  switch (status) {
    case 'saved': return tr('Salvato nelle bozze', 'Saved to drafts');
    case 'unsaved': return tr('Modifiche non salvate', 'Unsaved changes');
    case 'saving': return tr('Salvataggio…', 'Saving…');
    case 'failed': return tr('Salvataggio non riuscito', 'Could not save');
  }
}

export type ComposerProps = {
  initial: Draft;
  workspace: Workspace;
  close: () => void;
  changed: () => void;
  notify: (message: string, error?: boolean) => void;
  queued: (action: UndoAction) => void;
  active: boolean;
  windowClosing: boolean;
  minimize: () => void;
  /** Brings this draft in front of the others. */
  show: () => void;
  register: (handle: ComposerHandle) => () => void;
  stateChanged: (state: ComposerState) => void;
  copied: (draft: Draft) => void;
};

type Imported = { paths: string[]; lease_id: string | null };

// A plain deep copy: store values are proxies, which structuredClone (and the desktop bridge) refuse.
const copy = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
const plainHtml = (text: string) =>
  `<p>${text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\n/g, '<br>')}</p>`;
const withPending = (list: string | undefined, typed: string) =>
  typed.trim() ? uniqueRecipients([...splitRecipients(list ?? ''), ...splitRecipients(typed)]).join(', ') : (list ?? '').trim();

const OPEN_LAYER =
  ':is([data-slot="sheet-content"], [data-slot="dialog-content"], [data-slot="popover-content"]):is([data-open], [data-state="open"]), [role="menu"], [role="listbox"]';
/** Whether such a layer is on the page and shown (a closed list stays in the DOM, hidden). */
const openLayer = () => [...document.querySelectorAll(OPEN_LAYER)].some((layer) => layer.checkVisibility?.() ?? true);

export default function Composer(props: ComposerProps) {
  const { initial, workspace, active, windowClosing, minimize } = props;
  /** The question open before a send. */
  const [question, setQuestion] = useState<SendQuestion | null>(null);
  // The callbacks and flags as they are now, for timers, awaits and the handle given to the dock.
  const p = useRef(props);
  p.current = props;

  const s = useReactive(() => ({
    draft: copy(initial),
    // Text typed in To, Cc or Bcc and not yet confirmed as a recipient: it counts as part of the field
    // (Send, autosave, minimize and close all see it) until it becomes a chip.
    toPending: '',
    ccPending: '',
    bccPending: '',
    editorHtml: '',
    /** The pictures of the web wait for the person: a draft that comes from the provider can quote a received message. */
    picturesHeld: false,
    ready: false,
    cc: !!initial.cc,
    bcc: !!initial.bcc,
    revision: 0,
    savedRevision: 0,
    status: 'saved' as ComposerState['status'],
    sending: false,
    closing: false,
    attaching: false,
    saving: false,
    saveProblem: '',
    dropDepth: 0,
    droppingFiles: false,
    attachingMail: 0,
  }));
  // Not drawn: plain mutable values.
  const m = useRef({
    timer: undefined as ReturnType<typeof setTimeout> | undefined,
    pending: null as Promise<boolean> | null,
    importLeaseIds: [] as string[],
    unmounted: false,
    lastFocus: null as HTMLElement | null,
    typedSeen: JSON.stringify(['', '', '']),
  }).current;
  const panel = useRef<HTMLDivElement>(null);
  const recipientInput = useRef<HTMLInputElement>(null);
  const ccInput = useRef<HTMLInputElement>(null);
  const bccInput = useRef<HTMLInputElement>(null);
  const subjectInput = useRef<HTMLInputElement>(null);
  const editor = useRef<RichTextEditorHandle>(null);

  const draft = s.draft;
  const fullOf = () => ({
    to: withPending(s.draft.to, s.toPending),
    cc: withPending(s.draft.cc, s.cc ? s.ccPending : ''),
    bcc: withPending(s.draft.bcc, s.bcc ? s.bccPending : ''),
  });
  const recipients = fullOf();
  const fullTo = recipients.to;
  const hasRecipient = hasRecipients(recipients);
  const senders = senderChoices(workspace.accounts, workspace.signatures,
    draft.remote_id || draft.cloud_sync_pending ? draft.account_id : undefined);
  const certified = isPec(workspace.accounts.find((account) => account.id === draft.account_id));
  const selectedSender = senderKey(draft.account_id, draft.from_alias);
  const missingSender = !senders.some((sender) => sender.value === selectedSender);
  const signatureItems = [
    { value: 'none', label: tr('Nessuna firma', 'No signature') },
    ...workspace.signatures.map((signature) => ({
      value: String(signature.id),
      label: signature.name,
    })),
  ];
  const locked = s.sending || s.closing || s.attaching || windowClosing;
  useEffect(() => {
    // Deletion also cleared the stored draft, including drafts open in another tab.
    if (s.draft.signature_id != null && !workspace.signatures.some((sig) => sig.id === s.draft.signature_id)) {
      s.draft.signature_id = null;
    }
  }, [workspace.signatures, s]);
  const isLocked = () => s.sending || s.closing || s.attaching || p.current.windowClosing;

  useEffect(() => {
    const unregister = p.current.register({
      flush: persist,
      close: leave,
      isBusy: () => s.sending || s.closing || s.attaching,
    });
    async function prepare() {
      try {
        const text =
          s.draft.format === 'Html'
            ? s.draft.body
            : s.draft.format === 'Rich'
              ? await call<string>('render_body', { body: s.draft.body, format: s.draft.format })
              : plainHtml(s.draft.body);
        const { html, held } = p.current.workspace.settings.block_remote_images ? holdPictures(text) : { html: text, held: false };
        s.editorHtml = html;
        s.picturesHeld = held;
        s.ready = true;
      } catch (e) {
        p.current.notify(errorText(e), true);
      }
    }
    void prepare();
    return () => {
      m.unmounted = true;
      unregister();
      clearTimeout(m.timer);
      void (async () => {
        if (m.pending) await m.pending;
        if (m.importLeaseIds.length) {
          await call('release_attachment_imports', { importLeaseIds: [...m.importLeaseIds] });
        }
      })().catch(() => {});
    };
  }, []);

  const dirtyNow = s.revision !== s.savedRevision;
  useEffect(() => {
    p.current.stateChanged({
      subject: draft.subject,
      recipient: fullTo,
      status: s.status,
      dirty: dirtyNow,
      busy: locked,
      asking: !!question,
    });
  }, [draft.subject, fullTo, s.status, dirtyNow, locked, question]);

  useEffect(() => {
    // A question that brought the draft in front has the focus.
    if (!(active && s.ready) || question) return;
    void tick().then(() => {
      if (!p.current.active || isLocked()) return;
      const focused = document.activeElement;
      // A field pressed while the draft was opening keeps the focus: what is typed goes there.
      if (focused !== panel.current && panel.current?.contains(focused)) return;
      const last = m.lastFocus;
      if (last?.isConnected && panel.current?.contains(last)) last.focus({ preventScroll: true });
      // A reply already has its recipients: it starts in the text. A new message or a forward starts in To.
      else if (s.draft.reply_to !== null && s.draft.to.trim()) editor.current?.focus();
      else recipientInput.current?.focus({ preventScroll: true });
    });
  }, [active, s.ready]);

  // Typing in a recipient box changes what is saved before there is a chip to say so.
  const typed = JSON.stringify([s.toPending, s.cc ? s.ccPending : '', s.bcc ? s.bccPending : '']);
  useEffect(() => {
    if (typed === m.typedSeen) return;
    m.typedSeen = typed;
    dirty();
  }, [typed]);

  // The draft as it is saved and sent: the typed text counts as recipients.
  function current(): Draft {
    const snapshot = copy(s.draft);
    const full = fullOf();
    snapshot.to = full.to;
    snapshot.cc = full.cc;
    snapshot.bcc = full.bcc;
    return snapshot;
  }
  // The typed text becomes part of the fields (before a send, whatever the focus did).
  function commitPending() {
    if (!s.toPending.trim() && !s.ccPending.trim() && !s.bccPending.trim()) return;
    const full = fullOf();
    s.draft.to = full.to;
    s.draft.cc = full.cc;
    s.draft.bcc = full.bcc;
    s.toPending = s.ccPending = s.bccPending = '';
    dirty();
  }
  function dirty() {
    s.revision++;
    s.status = 'unsaved';
    clearTimeout(m.timer);
    m.timer = setTimeout(() => void persist(), 1200);
  }
  /** The composer on screen says it itself, with what to do: a notice too would stay after the draft is settled. */
  function saveFailed(e: unknown) {
    s.saveProblem = errorText(e);
    if (!p.current.active) p.current.notify(s.saveProblem, true);
  }
  async function persist(): Promise<boolean> {
    clearTimeout(m.timer);
    if (m.pending) {
      const ok = await m.pending;
      if (!ok) return false;
      return persist();
    }
    if (s.revision === s.savedRevision) return true;
    const snapshot = current();
    const captured = s.revision;
    const capturedImports = [...m.importLeaseIds];
    s.saving = true;
    s.status = 'saving';
    m.pending = (async () => {
      try {
        const saved = await call<Draft>('save_draft', {
          draft: snapshot,
          importLeaseIds: capturedImports,
        });
        m.importLeaseIds = m.importLeaseIds.filter((id) => !capturedImports.includes(id));
        s.draft.updated = saved.updated;
        s.savedRevision = captured;
        s.saveProblem = '';
        s.status = s.revision === captured ? 'saved' : 'unsaved';
        p.current.changed();
        return true;
      } catch (e) {
        s.status = 'failed';
        saveFailed(e);
        return false;
      } finally {
        s.saving = false;
        m.pending = null;
      }
    })();
    const ok = await m.pending;
    return ok && s.revision !== s.savedRevision ? persist() : ok;
  }
  async function leave() {
    if (isLocked()) return;
    s.closing = true;
    try {
      if (s.revision === 0 && isBlankDraft(s.draft) && !s.draft.remote_id && !s.draft.cloud_sync_pending) {
        // Refused when the draft changed elsewhere: then it is not blank any more, and it stays.
        await call('discard_draft', { id: s.draft.id, expectedRevision: s.draft.updated }).catch(() => {});
        p.current.changed();
        p.current.close();
      } else if (await persist()) p.current.close();
    } finally {
      s.closing = false;
    }
  }
  async function saveCopy() {
    if (isLocked() || s.saving) return;
    s.closing = true;
    clearTimeout(m.timer);
    try {
      const saved = await call<Draft>('save_draft', {
        draft: current(),
        asCopy: true,
        importLeaseIds: [...m.importLeaseIds],
      });
      m.importLeaseIds = [];
      p.current.changed();
      p.current.copied(saved);
    } catch (e) {
      saveFailed(e);
    } finally {
      s.closing = false;
    }
  }
  async function queue(
    action: 'send' | 'discard',
    sendAt: number | null,
    commit: boolean,
    answered?: SendQuestion,
  ) {
    if (s.sending) return;
    s.sending = true;
    try {
      if (commit) commitPending();
      if (!(await persist())) return;
      const revision = s.draft.updated;
      try {
        p.current.queued(
          await call<UndoAction>('queue_draft_action', {
            id: s.draft.id,
            expectedRevision: revision,
            action,
            sendAt,
            accepted: answered?.revision === revision ? answered.warnings : [],
          }),
        );
      } catch (e) {
        // The core queued nothing: this revision raises warnings nobody has read yet.
        if (!(e instanceof CommandError && e.code === 'send_confirmation_required')) throw e;
        const warnings = await call<SendWarning[]>('send_warnings', { id: s.draft.id, revision });
        if (!warnings.length) throw e;
        if (m.unmounted) return;
        // The person may be writing another draft by now: the question comes with the message it is about.
        setQuestion({ revision, warnings });
        p.current.show();
        return;
      }
      p.current.changed();
      p.current.close();
    } catch (e) {
      p.current.notify(errorText(e), true);
    } finally {
      s.sending = false;
    }
  }
  async function send() {
    if (isLocked() || missingSender || !hasRecipient || !s.ready) return;
    await queue('send', null, true);
  }
  /** Closes the question on the draft as it was: the focus goes to the field to fill, or back where the person was writing. */
  async function backToDraft(field: HTMLElement | null = m.lastFocus) {
    setQuestion(null);
    await tick();
    if (p.current.active && !m.unmounted) field?.focus({ preventScroll: true });
  }
  async function attachAsked() {
    setQuestion(null);
    await attach();
    await backToDraft();
  }
  /** Takes staged files into the draft; a reply after the composer closed only releases them. */
  function adoptImport(imported: Imported) {
    const lease = imported.lease_id;
    const newLease = lease && !m.importLeaseIds.includes(lease) ? lease : null;
    if (m.unmounted || imported.paths.every((path) => s.draft.attachments.includes(path))) {
      // A repeated pick may have its own lease. An earlier save still owns the original.
      if (newLease)
        void call('release_attachment_imports', { importLeaseIds: [newLease] }).catch((e) => {
          if (!m.unmounted) p.current.notify(errorText(e), true);
        });
      return;
    }
    if (newLease) m.importLeaseIds.push(newLease);
    s.draft.attachments = [...new Set([...s.draft.attachments, ...imported.paths])];
    dirty();
  }
  async function attach() {
    if (isLocked()) return;
    s.attaching = true;
    try {
      adoptImport(await call<Imported>('pick_attachments', {
        italian: isItalian(),
        existing: [...s.draft.attachments],
      }));
    } catch (e) {
      p.current.notify(errorText(e), true);
    } finally {
      s.attaching = false;
    }
  }
  async function attachFiles(files: File[]) {
    if (isLocked() || !files.length) return;
    s.attaching = true;
    try {
      adoptImport(await call<Imported>('attach_files_to_draft', await fileFrame(files, [...s.draft.attachments])));
    } catch (e) {
      p.current.notify(errorText(e), true);
    } finally {
      s.attaching = false;
    }
    await tick();
    // The fields were disabled meanwhile, which takes the focus from the text being written.
    if (p.current.active && document.activeElement === document.body) m.lastFocus?.focus({ preventScroll: true });
  }
  // React also sends here the events of the dialogs the editor opens elsewhere in the page: those are not the composer's.
  function filesFor(event: SyntheticEvent, data: DataTransfer | null) {
    return carriesFiles(data) && !!panel.current?.contains(event.target as Node);
  }
  function takesDrop(event: DragEvent<HTMLDivElement>) {
    return carriesMail(event.nativeEvent) || filesFor(event, event.dataTransfer);
  }
  function dragEnter(event: DragEvent<HTMLDivElement>) {
    if (!takesDrop(event)) return;
    event.preventDefault();
    s.dropDepth += 1;
    s.droppingFiles = !carriesMail(event.nativeEvent);
  }
  function dragOver(event: DragEvent<HTMLDivElement>) {
    if (!takesDrop(event)) return;
    // Capture phase: the rich editor must not treat dropped messages as text.
    event.preventDefault();
    event.stopPropagation();
    if (event.dataTransfer) event.dataTransfer.dropEffect = isLocked() ? 'none' : 'copy';
  }
  function dragLeave(event: DragEvent<HTMLDivElement>) {
    if (!takesDrop(event)) return;
    s.dropDepth = Math.max(0, s.dropDepth - 1);
  }
  async function drop(event: DragEvent<HTMLDivElement>) {
    if (!takesDrop(event)) return;
    event.preventDefault();
    event.stopPropagation();
    s.dropDepth = 0;
    if (!carriesMail(event.nativeEvent)) return attachFiles([...event.dataTransfer.files]);
    const ids = droppedMailIds(event.nativeEvent);
    if (isLocked() || !ids.length) return;
    s.attaching = true;
    s.attachingMail = ids.length;
    try {
      const imported = await call<Imported>('attach_mail_to_draft', {
        ids,
        existing: [...s.draft.attachments],
      });
      adoptImport(imported);
    } catch (e) {
      p.current.notify(errorText(e), true);
    } finally {
      s.attaching = false;
      s.attachingMail = 0;
    }
  }
  async function discard() {
    if (isLocked()) return;
    await queue('discard', null, false);
  }
  async function loadPictures() {
    // Only an HTML text has pictures: what is saved is already what the editor reads.
    s.editorHtml = s.draft.body;
    s.picturesHeld = false;
    await tick();
    editor.current?.focus();
  }

  const fileName = (path: string) => path.split(/[\\/]/).pop();

  return (
    <div
      ref={panel}
      id={`compose-panel-${draft.id}`}
      className={cn('composer-panel', s.dropDepth > 0 && 'mail-drop')}
      role="tabpanel"
      tabIndex={-1}
      hidden={!active}
      aria-labelledby={`compose-tab-${draft.id}`}
      onFocus={(event) => {
        if (
          event.target instanceof HTMLElement &&
          event.target.matches('input,textarea,select,[contenteditable="true"]')
        )
          m.lastFocus = event.target;
      }}
      onDragEnterCapture={dragEnter}
      onDragOverCapture={dragOver}
      onDragLeaveCapture={dragLeave}
      onDropCapture={(event) => void drop(event)}
      onPasteCapture={(event) => {
        if (!filesFor(event, event.clipboardData)) return;
        event.preventDefault();
        event.stopPropagation();
        void attachFiles([...event.clipboardData.files]);
      }}
      onKeyDown={(event) => {
        // A layer that is open (a side panel, a dialog, a popover, a menu, a list) takes the Esc before the composer minimizes.
        // The text of the message cancels every Esc and does nothing with it (ProseMirror), unless the editor fills the
        // window, which that Esc ends: there the key is still the composer's.
        const text = event.target instanceof Element ? event.target.closest('[contenteditable="true"]') : null;
        const idleInText = text !== null && !text.closest('[data-slot="rich-text-editor"][data-fullscreen]');
        if (event.key === 'Escape' && (!event.defaultPrevented || idleInText) && !locked && !imeComposing(event.nativeEvent) && !openLayer()) {
          event.preventDefault();
          event.stopPropagation();
          minimize();
        }
      }}
    >
      {s.dropDepth > 0 && (
        <div className="mail-drop-hint" aria-hidden="true">
          <Icon name="clip" size={18} />
          {s.droppingFiles ? tr('Rilascia per allegare', 'Drop to attach') : tr('Rilascia per allegare come .eml', 'Drop to attach as .eml')}
        </div>
      )}
      <header>
        <div>
          {/* The composer is named as its tab is: the subject, once there is one. */}
          <Heading level={2} size="small">{draft.subject.trim() || (draft.reply_to ? tr('Rispondi', 'Reply') : tr('Nuovo messaggio', 'New message'))}</Heading>
        </div>
        <SaveStatus state={s.status} label={saveStatusLabel(s.status)} />
        <Button
          variant="icon"
          aria-label={tr('Riduci la bozza', 'Minimize draft')}
          tip={tr('Riduci nelle schede delle bozze', 'Minimize to draft tabs')}
          disabled={locked}
          onClick={minimize}
        >
          <Icon name="minimize" size={18} />
        </Button>
        <Button
          variant="icon"
          aria-label={tr('Salva e chiudi la bozza', 'Save and close draft')}
          tip={tr('Salva e chiudi', 'Save and close')}
          disabled={locked}
          onClick={() => void leave()}
        >
          <Icon name="close" />
        </Button>
      </header>
      {s.saveProblem && (
        <Note tone="error" title={s.saveProblem} actions={<>
          <Button variant="secondary" disabled={locked || s.saving} onClick={() => void saveCopy()}>
            {tr('Salva modifiche come nuova bozza', 'Save edits as a new draft')}
          </Button>
          <Button
            variant="secondary"
            disabled={locked || s.saving}
            onClick={() => {
              clearTimeout(m.timer);
              p.current.close();
            }}
          >
            {tr('Scarta solo le modifiche locali e chiudi', 'Discard only local edits and close')}
          </Button>
        </>}>
          {tr('Puoi salvare le modifiche in una nuova bozza.', 'You can save your edits as a new draft.')}
        </Note>
      )}
      <div className="compose-fields">
        <FieldGroup variant="quiet" aria-label={tr('Intestazione del messaggio', 'Message header')}>
        <FieldRow layout="fill" label={tr('Da', 'From')}>
          <Select
            aria-label={tr('Da', 'From')}
            value={missingSender ? '' : selectedSender}
            placeholder={draft.from_alias || tr('Scegli un mittente', 'Choose a sender')}
            aria-invalid={missingSender}
            items={senders.map(({ value, label, name, color, via }) => ({
              value, label, description: via && tr(`Tramite ${via}`, `Via ${via}`),
              mark: <Avatar name={name} color={accountHex(color)} size="xs" decorative />,
            }))}
            disabled={locked}
            onChange={(next) => {
              const sender = senders.find((item) => item.value === next);
              if (!sender || next === selectedSender) return;
              Object.assign(s.draft, sender.defaults);
              dirty();
            }}
          />
        </FieldRow>
        {missingSender && (
          <Note tone="error" title={tr('Scegli un mittente configurato o aggiungi l’alias nelle impostazioni.',
            'Choose a configured sender or add the alias in Settings.')} />
        )}
        <FieldRow
          layout="fill"
          label={tr('A', 'To')}
          end={<>
            {/* A row that holds an address stays open: hidden, it would still send to it. Its button goes there. */}
            <Button variant="text" disabled={locked} aria-expanded={s.cc} onClick={() => (s.draft.cc?.trim() ? ccInput.current?.focus() : (s.cc = !s.cc))}>Cc</Button>
            {/* Certified mail has no blind copies: the button stays only to clear a Bcc written before the sender was chosen. */}
            {(!certified || s.bcc) && (
              <Button variant="text" disabled={locked} aria-expanded={s.bcc} onClick={() => (s.draft.bcc?.trim() ? bccInput.current?.focus() : (s.bcc = !s.bcc))}>{tr('Ccn', 'Bcc')}</Button>
            )}
          </>}
        >
          <RecipientInput
            label={tr('A', 'To')}
            input={recipientInput}
            pending={s.toPending}
            onPendingChange={(text) => (s.toPending = text)}
            value={draft.to}
            onValueChange={(next) => (s.draft.to = next)}
            oninput={dirty}
            placeholder="name@example.com"
            disabled={locked}
          />
        </FieldRow>
        {s.cc && (
          <FieldRow layout="fill" label="Cc">
            <RecipientInput
              label="Cc"
              input={ccInput}
              pending={s.ccPending}
              onPendingChange={(text) => (s.ccPending = text)}
              value={draft.cc}
              onValueChange={(next) => (s.draft.cc = next)}
              oninput={dirty}
              disabled={locked}
            />
          </FieldRow>
        )}
        {s.bcc && (
          <FieldRow layout="fill" label={tr('Ccn', 'Bcc')}>
            <RecipientInput
              label={tr('Ccn', 'Bcc')}
              input={bccInput}
              pending={s.bccPending}
              onPendingChange={(text) => (s.bccPending = text)}
              value={draft.bcc}
              onValueChange={(next) => (s.draft.bcc = next)}
              oninput={dirty}
              disabled={locked}
            />
          </FieldRow>
        )}
        <FieldRow layout="fill" label={tr('Oggetto', 'Subject')}>
          <Input
            ref={subjectInput}
            aria-label={tr('Oggetto', 'Subject')}
            value={draft.subject}
            onChange={(event) => {
              s.draft.subject = event.currentTarget.value;
              dirty();
            }}
            placeholder={tr('Aggiungi un oggetto', 'Add a subject')}
            disabled={locked}
          />
        </FieldRow>
        </FieldGroup>
      </div>
      <div className="composer-body">
        {s.picturesHeld && (
          <Note
            announce={false}
            title={tr('Immagini remote bloccate', 'Remote images blocked')}
            actions={
              <Button variant="text" disabled={locked} onClick={() => void loadPictures()}>
                {tr('Carica immagini', 'Load images')}
              </Button>
            }
          >
            {tr('Qui al loro posto vedi un riquadro grigio. Nel messaggio inviato restano.', 'Here you see a grey box in their place. The message you send keeps them.')}
          </Note>
        )}
        {s.ready ? (
          <RichTextEditor
            // The editor reads its text once: with the pictures it is another one.
            key={s.picturesHeld ? 'held' : 'shown'}
            ref={editor}
            aria-label={tr('Corpo del messaggio', 'Message body')}
            defaultValue={s.editorHtml}
            viewMode="visual"
            sanitized
            hideInlineToolbar
            toolbarViewMode="multiRow"
            toolbarItems={EMAIL_EDITOR_TOOLBAR}
            disabled={locked}
            onChange={(html) => {
              s.draft.body = releasePictures(html);
              s.draft.format = 'Html';
              dirty();
            }}
          />
        ) : (
          <p className="muted">{tr('Apertura dell’editor…', 'Opening editor…')}</p>
        )}
        {draft.quote && draft.signature_id !== null && (
          <FieldGroup variant="quiet" aria-label={tr('Posizione della firma', 'Signature position')}>
            <SignaturePosition
              afterQuote={!!draft.signature_after_quote}
              disabled={locked}
              onChange={(afterQuote) => {
                s.draft.signature_after_quote = afterQuote;
                dirty();
              }}
            />
          </FieldGroup>
        )}
        {draft.quote ? (
          <Disclosure label={tr('Messaggio citato', 'Quoted message')}>
            <pre>{draft.quote}</pre>
          </Disclosure>
        ) : null}
        {s.attachingMail > 0 && (
          <p className="compose-attaching" role="status">
            {s.attachingMail === 1
              ? tr(
                  'Preparazione dell’email come allegato…',
                  'Preparing the email as an attachment…',
                )
              : tr(
                  `Preparazione di ${s.attachingMail} email come allegati…`,
                  `Preparing ${s.attachingMail} emails as attachments…`,
                )}
          </p>
        )}
        {draft.attachments.length > 0 && (
          <Text as="p" variant="muted" role="status">
            {draft.attachments.length === 1
              ? tr('1 allegato', '1 attachment')
              : tr(`${draft.attachments.length} allegati`, `${draft.attachments.length} attachments`)}
          </Text>
        )}
        {draft.attachments.length > 0 && (
          <ItemList data-compose-attachments="" aria-label={tr('Allegati', 'Attachments')}>
            {draft.attachments.map((path) => (
              <ItemRow
                key={path}
                plain
                title={fileName(path)}
                leading={<Icon name="clip" size={14} />}
                actions={
                  <Button
                    variant="icon"
                    aria-label={`${tr('Rimuovi', 'Remove')} ${fileName(path)}`}
                    tip={`${tr('Rimuovi', 'Remove')} ${fileName(path)}`}
                    disabled={locked}
                    onClick={() => {
                      s.draft.attachments = s.draft.attachments.filter((item) => item !== path);
                      dirty();
                    }}
                  >
                    <Icon name="close" size={14} />
                  </Button>
                }
              />
            ))}
          </ItemList>
        )}
      </div>
      <footer>
        <div className="send-group">
          <Button
            variant="primary"
            disabled={locked || missingSender || !hasRecipient || !s.ready}
            onClick={() => void send()}
          >
            <Icon name="send" size={16} />
            {s.sending ? tr('Invio…', 'Sending…') : certified ? tr('Invia PEC', 'Send PEC') : tr('Invia', 'Send')}
          </Button>
          {/* Beside Send, the tools look alike and weigh less than it. */}
          <Button
            variant="icon"
            aria-label={tr('Allega file', 'Attach files')}
            tip={tr('Allega file', 'Attach files')}
            disabled={locked}
            onClick={() => void attach()}
          >
            <Icon name="clip" size={18} />
          </Button>
        </div>
        <span className="signature-caption" aria-hidden="true">
          {tr('Firma', 'Signature')}
        </span>
        <Select
          className="signature-select"
          aria-label={tr('Firma', 'Signature')}
          value={draft.signature_id === null ? 'none' : String(draft.signature_id)}
          items={signatureItems}
          disabled={locked}
          onChange={(next) => {
            s.draft.signature_id = next === 'none' ? null : Number(next);
            dirty();
          }}
        />
        <Button
          variant="icon"
          aria-label={tr('Elimina bozza', 'Discard draft')}
          tip={tr('Elimina bozza', 'Discard draft')}
          disabled={locked || s.saving}
          onClick={() => void discard()}
        >
          <Icon name="trash" size={18} />
        </Button>
      </footer>
      {question && active && (
        <SendReviewDialog
          warnings={question.warnings}
          attach={() => void attachAsked()}
          addSubject={() => void backToDraft(subjectInput.current)}
          back={() => void backToDraft()}
          send={() => {
            if (isLocked()) return;
            setQuestion(null);
            void queue('send', null, false, question);
          }}
        />
      )}
    </div>
  );
}
