import { useEffect, useRef, type ChangeEvent } from 'react';
import Button from '../ui/Button';
import Avatar from '../ui/Avatar';
import Checkbox from '../ui/Checkbox';
import ContentSplit from '../ui/ContentSplit';
import CopyButton from '../ui/CopyButton';
import Empty from '../ui/Empty';
import Icon from '../ui/Icon';
import { DescriptionList, ItemList, ItemRow } from '../ui/ItemList';
import { Cell, Cluster, Column, Heading, Section, Text } from '../ui/Layout';
import Menu from '../ui/Menu';
import Modal, { ModalFooter } from '../ui/Modal';
import Note from '../ui/Note';
import Panel from '../ui/Panel';
import SearchField from '../ui/SearchField';
import { call, CommandError, desktop, errorText, initials } from '../lib/api';
import { bookLabel, folderLabel, isItalian, tr } from '../lib/i18n';
import { vcfText } from '../lib/contact-edit';
import { contactSyncNotice } from '../lib/contact-sync-notice';
import { signInStopped } from '../lib/google-sign-in';
import type { NoticeTopic } from '../lib/notice-topic';
import { bookGroups } from '../lib/account-groups';
import { useViewSidebar, type SidebarEntry } from '../lib/view-sidebar';
import { useReactive } from '../lib/store';
import { cn } from '../lib/utils';
import type { NoticeAction } from '../ui/Toaster';
import {
  emptyContact,
  type Account,
  type BookView,
  type ContactFields,
  type ContactPage,
  type ContactSettings,
  type ContactSyncReport,
  type ContactView,
  type DuplicateView,
  type MergeOutcome,
  type MergePreview,
} from '../lib/types';
import ContactForm from './contacts/ContactForm';
import DuplicatesPanel from './contacts/DuplicatesPanel';
import GoogleWait from './contacts/GoogleWait';
import MergeDialog from './contacts/MergeDialog';

const CONTACT_PAGE_SIZE = 500;
const BOOK_ICONS: Record<BookView['kind'], string> = { Local: 'device', Google: 'contacts', GoogleOther: 'account', Mail: 'mail' };

export type ContactsProps = {
  /** The mailboxes, whose names head their address books in the sidebar. */
  accounts: Account[];
  notify: (message: string, error?: boolean, actions?: NoticeAction[], topic?: NoticeTopic) => void;
  /** Opens a new message to this address. */
  writeTo: (address: string) => void;
};

type FormState = {
  initial: ContactFields;
  book: string;
  targets: BookView[];
} & ({ mode: 'create' } | { mode: 'edit'; id: string; originKeys: string[] });

// A plain copy (store values are proxies, which structuredClone refuses).
const copy = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

export default function Contacts({ accounts, notify, writeTo }: ContactsProps) {
  // Read after awaits, in the listener and in timers: a deep store, always current.
  const s = useReactive(() => ({
    books: [] as BookView[],
    items: [] as ContactView[],
    total: 0,
    nextOffset: null as number | null,
    loadingMore: false,
    text: '',
    // 'all' is the "All address books" choice; the Select cannot hold an empty value as a choice.
    bookFilter: 'all',
    showHidden: false,
    selectedId: null as string | null,
    duplicates: [] as DuplicateView[],
    panel: false,
    lastBook: '',
    busy: false,
    syncing: false,
    loaded: false,
    form: null as FormState | null,
    merging: null as DuplicateView | null,
    deleting: null as ContactView | null,
    deleteBooks: [] as string[],
    consent: [] as string[],
    consentTitle: '',
    // The book whose permission page is open in the browser.
    authorizing: '',
    undoId: null as number | null,
    // The split shows two panes side by side or one at a time (a narrow window): with one, the detail has a way back.
    panes: 2 as 1 | 2,
  }));
  const fileInput = useRef<HTMLInputElement>(null);
  const sequence = useRef(0);
  const requested = useRef<{ query: string; limit: number; reach?: string }>({ query: '', limit: CONTACT_PAGE_SIZE });
  const notifyRef = useRef(notify);
  notifyRef.current = notify;
  const say = (message: string, error?: boolean) => notifyRef.current(message, error);

  const selected = s.items.find((c) => c.id === s.selectedId) ?? null;
  // An equal name alone is shown in the panel, but it does not ask for attention.
  const toReview = s.duplicates.filter((group) => group.level !== 'Possible').length;
  const writableOrigins = (c: ContactView) => c.origins.filter((o) => o.writable);

  async function load(more = false) {
    const { text, bookFilter, showHidden } = s;
    const query = JSON.stringify([text, bookFilter, showHidden]);
    if (more && (s.loadingMore || s.nextOffset === null || requested.current.query !== query)) return;
    const mine = ++sequence.current;
    const offset = more ? (s.nextOffset ?? 0) : 0;
    if (query !== requested.current.query) requested.current = { query, limit: CONTACT_PAGE_SIZE };
    if (more) requested.current.limit = offset + CONTACT_PAGE_SIZE;
    s.loadingMore = more;
    const limit = more ? CONTACT_PAGE_SIZE : requested.current.limit;
    try {
      const [nextBooks, page, groups, settings] = await Promise.all([
        call<BookView[]>('contacts_books'),
        call<ContactPage>('contacts_list', {
          query: {
            text,
            book: bookFilter === 'all' ? null : bookFilter,
            include_hidden: showHidden,
            offset,
            limit,
            reach: requested.current.reach,
          },
        }),
        call<DuplicateView[]>('contacts_duplicates', { includePossible: true }),
        call<ContactSettings>('contacts_settings'),
      ]);
      if (mine !== sequence.current || text !== s.text || bookFilter !== s.bookFilter || showHidden !== s.showHidden) return;
      s.nextOffset = page.next_offset;
      s.books = nextBooks;
      if (more) {
        const existing = new Set(s.items.map((contact) => contact.id));
        s.items = [...s.items, ...page.items.filter((contact) => !existing.has(contact.id))];
      } else {
        s.items = page.items;
      }
      s.total = page.total;
      s.duplicates = groups;
      s.lastBook = settings.last_book ?? '';
      if (s.selectedId && !s.items.some((c) => c.id === s.selectedId)) s.selectedId = null;
      s.loaded = true;
    } catch (e) {
      if (mine === sequence.current) say(errorText(e), true);
    } finally {
      if (mine === sequence.current) s.loadingMore = false;
    }
  }

  async function attempt(work: () => Promise<void>) {
    try {
      await work();
    } catch (e) {
      if (!signInStopped(e)) say(errorText(e), true);
    }
  }
  /** For what is done on this computer. What waits for Google goes through `attempt` and holds nothing. */
  async function run(work: () => Promise<void>) {
    s.busy = true;
    await attempt(work);
    s.busy = false;
  }

  async function sync(announce: boolean) {
    s.syncing = true;
    try {
      const report = await call<ContactSyncReport>('contacts_sync');
      s.consent = [
        ...new Set(
          report.books
            .filter((b) => b.consent_required)
            .map((b) => b.book.replace('google-other:', 'google:')),
        ),
      ];
      s.consentTitle = '';
      if (announce) {
        const notice = contactSyncNotice(report, (id) => bookLabel(bookName(id)));
        // Keep permission feedback on the request itself so it disappears as soon as access is granted.
        if (notice.consentTitle) s.consentTitle = notice.consentTitle;
        else notifyRef.current(notice.text, notice.error, [], notice.topic);
      }
      await load();
    } catch (e) {
      if (announce) say(errorText(e), true);
    } finally {
      s.syncing = false;
    }
  }

  useEffect(() => {
    const timer = setTimeout(() => void load(), 150);
    return () => clearTimeout(timer);
  }, [s.text, s.bookFilter, s.showHidden]);

  useEffect(() => {
    void sync(false);
    let unlisten: (() => void) | undefined;
    let gone = false;
    if (desktop)
      void import('@tauri-apps/api/event').then(async ({ listen }) => {
        const stop = await listen('contacts-changed', () => void load());
        if (gone) stop();
        else unlisten = stop;
      });
    return () => {
      gone = true;
      unlisten?.();
    };
  }, []);

  // Creating, editing and removing
  function newContact(initial: ContactFields = emptyContact()) {
    s.form = { mode: 'create', initial, book: s.lastBook, targets: [] };
  }
  async function addToContacts(c: ContactView) {
    await run(async () => {
      newContact(await call<ContactFields>('contacts_prefill', { id: c.id }));
    });
  }
  async function editContact(c: ContactView) {
    await run(async () => {
      const initial = copy(c.fields);
      const originKeys = writableOrigins(c).map((origin) => origin.key);
      const targets = await call<BookView[]>('contacts_update_targets', { id: c.id });
      s.form = { mode: 'edit', initial, originKeys, book: '', id: c.id, targets };
    });
  }
  async function saveForm(book: string, fields: ContactFields) {
    if (!s.form) return;
    const current = s.form;
    const result =
      current.mode === 'create'
        ? await call<ContactView>('contacts_create', { book, fields })
        : await call<ContactView>('contacts_update', {
            id: current.id, fields, base: copy(current.initial), originKeys: [...current.originKeys],
          }).catch((error: unknown) => {
            if (error instanceof CommandError && error.code === 'contact_changed') {
              // Refresh the list behind the dialog, never the draft or its opening snapshot.
              void load();
              throw new Error(tr(
                'Il contatto è cambiato. Le tue modifiche sono ancora qui. Copiale prima di chiudere e riaprire la scheda aggiornata.',
                'This contact changed. Your edits are still here. Copy them before closing and reopening the updated contact.',
              ));
            }
            throw error;
          });
    s.form = null;
    s.selectedId = result.id;
    requested.current.reach = result.id; // also for the reading that `contacts-changed` starts
    await load();
  }
  function askDelete(c: ContactView) {
    s.deleting = c;
    s.deleteBooks = [];
  }
  async function confirmDelete() {
    const target = s.deleting;
    if (!target || !s.deleteBooks.length) return;
    await run(async () => {
      await call('contacts_delete', { id: target.id, books: [...s.deleteBooks] });
      s.deleting = null;
      await load();
      say(tr('Contatto eliminato', 'Contact deleted'));
    });
  }
  async function setHidden(c: ContactView, hidden: boolean) {
    await run(async () => {
      await call('contacts_hide', { id: c.id, hidden });
      await load();
    });
  }
  async function resolve(key: string, keep: 'mine' | 'theirs') {
    await run(async () => {
      await call('contacts_resolve_conflict', { key, keep });
      await load();
    });
  }

  // Duplicates
  const keysOf = (g: DuplicateView) => g.members.map((m) => m.key);
  async function same(g: DuplicateView) {
    await run(async () => {
      await call('contacts_same_person', { keys: keysOf(g) });
      await load();
    });
  }
  async function different(g: DuplicateView) {
    await run(async () => {
      await call('contacts_different_people', { keys: keysOf(g) });
      await load();
    });
  }
  const preview = (keys: string[], keepBooks: string[]) =>
    call<MergePreview>('contacts_merge_preview', { keys, keepBooks });
  const applyMerge = (keys: string[], keepBooks: string[], fields: ContactFields) =>
    call<MergeOutcome>('contacts_merge_apply', { keys, keepBooks, fields });
  async function mergeDone(outcome: MergeOutcome) {
    s.merging = null;
    s.undoId = outcome.journal_id;
    await load();
  }
  async function undoLastMerge() {
    const id = s.undoId;
    if (id === null) return;
    await run(async () => {
      const result = await call<MergeOutcome>('contacts_merge_undo', { journalId: id });
      s.undoId = null;
      await load();
      say(
        result.recreated.length
          ? tr(
              `Unione annullata. Su Google ${result.recreated.join(', ')} è stato ricreato come nuovo contatto.`,
              `Merge undone. On Google, ${result.recreated.join(', ')} came back as a new contact.`,
            )
          : tr('Unione annullata', 'Merge undone'),
      );
    });
  }
  const bookName = (id: string) => s.books.find((b) => b.id === id)?.label ?? id;
  const sideBooks = bookGroups(s.books.map((b) => ({ ...b, label: bookLabel(b.label) })), accounts);
  const bookRow = (book: BookView, label: string): SidebarEntry => ({
    id: book.id,
    label,
    name: book.label,
    icon: BOOK_ICONS[book.kind],
    active: s.bookFilter === book.id,
    onSelect: () => (s.bookFilter = book.id),
  });
  // The address books and the duplicates to sort out are the sidebar's rows while this view is in sight.
  useViewSidebar([
    {
      id: 'books',
      label: tr('Rubriche', 'Address books'),
      entries: [
        { id: 'all', label: tr('Tutte le rubriche', 'All address books'), icon: 'contacts', active: s.bookFilter === 'all', onSelect: () => (s.bookFilter = 'all') },
        ...sideBooks.own.map((book) => bookRow(book, book.label)),
      ],
    },
    // One group for each mailbox, whose name its rows need not repeat.
    ...sideBooks.groups.map((group) => ({
      id: `books-${group.address}`,
      label: group.heading,
      entries: group.books.map(({ book, label }) => bookRow(book, label)),
    })),
    ...(s.duplicates.length > 0
      ? [
          {
            id: 'order',
            label: tr('Ordine', 'Tidy up'),
            entries: [
              {
                id: 'duplicates',
                label: tr('Duplicati', 'Duplicates'),
                icon: 'copy',
                active: s.panel,
                count: toReview || undefined,
                onSelect: () => (s.panel = !s.panel),
              },
            ],
          },
        ]
      : []),
  ]);
  async function askGoogle(book: string, write: boolean) {
    s.authorizing = book;
    try {
      await call('contacts_authorize', { book, write });
    } finally {
      s.authorizing = '';
    }
  }
  async function allowRead(book: string) {
    await attempt(async () => {
      await askGoogle(book, false);
      await sync(true);
    });
  }
  async function authorize(book: string) {
    await attempt(async () => {
      await askGoogle(book, true);
      await load();
    });
  }

  // Files
  async function importFile(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    await run(async () => {
      const report = await call<{ added: number; skipped: number }>('contacts_import_vcf', {
        text: vcfText(await file.arrayBuffer()),
      });
      await load();
      say(
        tr(
          `Importati ${report.added}, saltati ${report.skipped}`,
          `Imported ${report.added}, skipped ${report.skipped}`,
        ),
      );
      // Asked here and not read from the state: a reading of the page begun meanwhile (the refresh on opening it)
      // takes the place of the one above, which then leaves the old duplicates there.
      const groups = await call<DuplicateView[]>('contacts_duplicates', { includePossible: true });
      if (groups.some((group) => group.level !== 'Possible')) s.panel = true;
    });
  }
  async function exportLocal() {
    await run(async () => {
      if (desktop) {
        // The Windows "Save as" dialog, owned by the window; never a WebView2 download (audit F3).
        const result = await call<
          { status: 'empty' } | { status: 'cancelled' } | { status: 'saved'; path: string; count: number }
        >('contacts_save_vcf', { book: 'local', italian: isItalian() });
        if (result.status === 'empty') say(tr('La rubrica locale è vuota', 'The local address book is empty'));
        if (result.status === 'saved')
          say(tr(`Esportati ${result.count} contatti in ${result.path}`, `Exported ${result.count} contacts to ${result.path}`));
        return;
      }
      // Browser preview: the sample book is downloaded by the browser.
      const vcf = await call<string>('contacts_export_vcf', { book: 'local' });
      if (!vcf) {
        say(tr('La rubrica locale è vuota', 'The local address book is empty'));
        return;
      }
      const url = URL.createObjectURL(new Blob([vcf], { type: 'text/vcard;charset=utf-8' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = 'qamille-contacts.vcf';
      link.click();
      URL.revokeObjectURL(url);
    });
  }

  const syncLabel = (sync: ContactView['origins'][number]['sync']) =>
    sync === 'Synced'
      ? tr('Sincronizzato', 'Synced')
      : sync === 'Pending'
        ? tr('In attesa', 'Pending')
        : sync === 'Conflict'
          ? tr('Conflitto', 'Conflict')
          : `${tr('Errore', 'Error')}: ${sync.Error}`;
  const primaryLine = (c: ContactView) =>
    c.fields.emails[0]?.value || c.fields.phones[0]?.value || '';
  const displayName = (c: ContactView) => c.fields.name || primaryLine(c) || '—';
  // The row's second line: what the name line does not already say, and the books the person is in.
  const detailLine = (c: ContactView) =>
    [
      c.fields.name ? primaryLine(c) : c.fields.emails[0] ? c.fields.phones[0]?.value : '',
      c.hidden ? tr('nascosto', 'hidden') : '',
      ...c.origins.map((origin) => bookLabel(origin.label)),
    ]
      .filter(Boolean)
      .join(' · ');

  const form = s.form;
  const merging = s.merging;
  const target = s.deleting;

  return (
    <section className="contacts-page" aria-labelledby="contacts-title">
      <h1 id="contacts-title" className="sr-only">
        {folderLabel('Contacts')}
      </h1>
      <ContentSplit
        asideLabel={tr('Elenco dei contatti', 'Contact list')}
        width="lg"
        show={selected ? 'main' : 'aside'}
        onPanesChange={(panes) => (s.panes = panes)}
        aside={
          <Panel
            title={s.bookFilter === 'all' ? tr('Contatti', 'Contacts') : bookLabel(bookName(s.bookFilter))}
            subtitle={`${s.total} ${tr('contatti', 'contacts')}`}
            actions={
              <>
                <Button
                  variant="icon"
                  aria-label={tr('Nuovo contatto', 'New contact')}
                  tip={tr('Nuovo contatto', 'New contact')}
                  onClick={() => newContact()}
                >
                  <Icon name="plus" size={18} />
                </Button>
                <Menu
                  label={tr('Azioni sulla rubrica', 'Address book actions')}
                  tip={tr('Altre azioni', 'More actions')}
                  trigger={
                    <Button variant="icon" aria-label={tr('Altre azioni sulla rubrica', 'More address book actions')}>
                      <Icon name="more" size={18} />
                    </Button>
                  }
                  items={[
                    {
                      value: 'sync',
                      label: s.syncing ? tr('Aggiorno…', 'Updating…') : tr('Aggiorna ora', 'Refresh now'),
                      icon: 'refresh',
                      disabled: s.syncing,
                      group: 'sync',
                      onSelect: () => void sync(true),
                    },
                    {
                      value: 'hidden',
                      label: tr('Mostra nascosti', 'Show hidden'),
                      checked: s.showHidden,
                      group: 'view',
                      onSelect: () => (s.showHidden = !s.showHidden),
                    },
                    {
                      value: 'import',
                      label: tr('Importa .vcf', 'Import .vcf'),
                      icon: 'upload',
                      group: 'file',
                      onSelect: () => fileInput.current?.click(),
                    },
                    {
                      value: 'export',
                      label: tr('Esporta .vcf', 'Export .vcf'),
                      icon: 'download',
                      group: 'file',
                      onSelect: () => void exportLocal(),
                    },
                  ]}
                />
              </>
            }
            tools={
              <>
                <SearchField
                  aria-label={tr('Cerca nei contatti', 'Search contacts')}
                  placeholder={tr('Cerca nome, email, telefono…', 'Search name, email, phone…')}
                  value={s.text}
                  onValueChange={(value) => (s.text = value)}
                />
              </>
            }
          >
            <input
              ref={fileInput}
              className="sr-only"
              type="file"
              accept=".vcf,text/vcard"
              tabIndex={-1}
              aria-hidden="true"
              onChange={(event) => void importFile(event)}
            />
            <Column pad="xs" gap="xs">
              {/* The notices stand on the line of the title, as the names under them. */}
              {(!!s.authorizing || s.consent.length > 0 || s.undoId !== null || s.panel) && (
                <Column pad="md" gap="md">
                  {s.authorizing && <GoogleWait />}
                  {s.consent.filter((book) => book !== s.authorizing).map((book) => (
                    <Note
                      key={book}
                      title={s.consentTitle || tr('Serve il tuo permesso', 'Permission needed')}
                      actions={
                        <Button variant="secondary" disabled={s.authorizing !== ''} onClick={() => void allowRead(book)}>
                          {tr('Consenti la lettura', 'Allow reading')}
                        </Button>
                      }
                    >
                      {tr(
                        `Per leggere i contatti di ${bookName(book)} serve il tuo permesso.`,
                        `Reading the contacts of ${bookName(book)} needs your permission.`,
                      )}
                    </Note>
                  ))}
                  {s.undoId !== null && (
                    <Note
                      tone="success"
                      title={tr('Contatti uniti', 'Contacts merged')}
                      actions={
                        <>
                          <Button variant="text" disabled={s.busy} onClick={() => void undoLastMerge()}>
                            {tr('Annulla unione', 'Undo merge')}
                          </Button>
                          <Button
                            variant="icon"
                            aria-label={tr('Chiudi', 'Dismiss')}
                            tip={tr('Chiudi', 'Dismiss')}
                            onClick={() => (s.undoId = null)}
                          >
                            <Icon name="close" size={14} />
                          </Button>
                        </>
                      }
                    />
                  )}
                  {s.panel && (
                    <DuplicatesPanel
                      groups={s.duplicates}
                      busy={s.busy}
                      same={(g) => void same(g)}
                      different={(g) => void different(g)}
                      merge={(g) => (s.merging = g)}
                      close={() => (s.panel = false)}
                    />
                  )}
                </Column>
              )}
              {s.items.length > 0 && (
                <ItemList aria-label={tr('Contatti', 'Contacts')}>
                  {s.items.map((c) => (
                    <ItemRow
                      key={c.id}
                      leading={<Avatar name={displayName(c)} size="sm" decorative />}
                      title={displayName(c)}
                      description={detailLine(c)}
                      current={c.id === s.selectedId}
                      onClick={() => (s.selectedId = c.id)}
                    />
                  ))}
                </ItemList>
              )}
              {s.nextOffset !== null && (
                <Column pad="lg" align="center">
                  <Button variant="secondary" disabled={s.loadingMore} onClick={() => void load(true)}>
                    {tr('Carica altri contatti', 'Load more contacts')}
                  </Button>
                </Column>
              )}
              {s.loaded && !s.items.length && (
                <Empty
                  title={tr('Nessun contatto', 'No contacts')}
                  description={tr('Cambia la ricerca o la rubrica.', 'Change the search or the address book.')}
                />
              )}
            </Column>
          </Panel>
        }
      >
        {/* With no contact chosen the region is the empty state alone, at its centre, as in the mail and the meetings. */}
        {!selected ? (
          <Empty
            fill
            icon={<Icon name="contacts" size={32} />}
            title={tr('Seleziona un contatto', 'Select a contact')}
            description={tr('Qui vedrai i suoi dettagli.', 'Its details show here.')}
            action={
              <Button variant="secondary" onClick={() => newContact()}>
                <Icon name="plus" size={15} />
                {tr('Aggiungi un contatto', 'Add a contact')}
              </Button>
            }
          />
        ) : (
        <article aria-live="polite">
          <Column pad="xl" gap="xl" width="page" selectable>
            <Cluster gap="md" justify="between">
              <Cell grow>
                <Cluster gap="md" wrap={false}>
                  {s.panes === 1 && (
                    <Button
                      variant="icon"
                      aria-label={tr('Torna ai contatti', 'Back to contacts')}
                      tip={tr('Torna ai contatti', 'Back to contacts')}
                      onClick={() => (s.selectedId = null)}
                    >
                      <Icon name="back" size={18} />
                    </Button>
                  )}
                  <Avatar name={displayName(selected)} size="md" decorative />
                  <Heading level={2}>{displayName(selected)}</Heading>
                </Cluster>
              </Cell>
              {/* What one comes here to do is to write to the person: the solid action, last. The rarer ones are in the menu. */}
              <Cluster>
                {writableOrigins(selected).length ? (
                  <Button variant="secondary" disabled={s.busy} onClick={() => void editContact(selected)}>
                    {tr('Modifica', 'Edit')}
                  </Button>
                ) : (
                  <Button variant="secondary" disabled={s.busy} onClick={() => void addToContacts(selected)}>
                    {tr('Aggiungi ai contatti', 'Add to contacts')}
                  </Button>
                )}
                <Menu
                  label={tr('Altre azioni sul contatto', 'More contact actions')}
                  tip={tr('Altre azioni', 'More actions')}
                  trigger={
                    <Button variant="icon" aria-label={tr('Altre azioni sul contatto', 'More contact actions')}>
                      <Icon name="more" size={18} />
                    </Button>
                  }
                  items={[
                    selected.hidden
                      ? { value: 'show', label: tr('Mostra di nuovo', 'Show again'), disabled: s.busy, onSelect: () => void setHidden(selected, false) }
                      : { value: 'hide', label: tr('Nascondi', 'Hide'), disabled: s.busy, onSelect: () => void setHidden(selected, true) },
                    ...(writableOrigins(selected).length
                      ? [{ value: 'delete', label: tr('Elimina…', 'Delete…'), icon: 'trash', disabled: s.busy, group: 'danger', onSelect: () => askDelete(selected) }]
                      : []),
                  ]}
                />
                {selected.fields.emails[0] && (
                  <Button variant="primary" onClick={() => writeTo(selected.fields.emails[0].value)}>
                    <Icon name="edit" size={15} />
                    {tr('Scrivi', 'Write')}
                  </Button>
                )}
              </Cluster>
            </Cluster>
            {contactFacts(selected.fields).length > 0 && (
              // Whole, whatever its length: a long address wraps, and one without spaces breaks where the column ends.
              <DescriptionList
                aria-label={tr('Recapiti e dettagli', 'Contact details')}
                items={contactFacts(selected.fields).map((fact) => ({
                  name: fact.name,
                  value: (
                    <Cluster justify="between" align="start" wrap={false}>
                      <Cell grow>{fact.value}</Cell>
                      {fact.copy && <CopyButton value={fact.value} label={`${tr('Copia', 'Copy')} ${fact.value}`} size="icon-xs" />}
                    </Cluster>
                  ),
                }))}
              />
            )}
            {selected.fields.notes && (
              <Section title={tr('Note', 'Notes')} level={3}>
                <Text as="p" pre>{selected.fields.notes}</Text>
              </Section>
            )}
            <Section title={tr('Origini', 'Sources')} level={3}>
              <ItemList flush divided aria-label={tr('Origini', 'Sources')}>
                {selected.origins.map((origin) => (
                  <ItemRow
                    key={origin.key}
                    plain
                    title={bookLabel(origin.label)}
                    description={origin.writable ? syncLabel(origin.sync) : tr('Sola lettura', 'Read-only')}
                    wrapDescription
                    contextualActions={false}
                    actions={origin.sync === 'Conflict' && (
                      <>
                        <Button variant="text" onClick={() => void resolve(origin.key, 'mine')}>
                          {tr('Tieni la mia', 'Keep mine')}
                        </Button>
                        <Button variant="text" onClick={() => void resolve(origin.key, 'theirs')}>
                          {tr('Tieni quella di Google', "Keep Google's version")}
                        </Button>
                      </>
                    )}
                  />
                ))}
              </ItemList>
            </Section>
          </Column>
        </article>
        )}
      </ContentSplit>

      {form && (
        <ContactForm
          mode={form.mode}
          books={s.books}
          initial={form.initial}
          initialBook={form.book}
          targets={form.targets}
          similar={(fields) => call<ContactView[]>('contacts_similar', { fields })}
          save={saveForm}
          cancel={() => (s.form = null)}
        />
      )}
      {merging && (
        <MergeDialog
          group={merging}
          books={s.books}
          preview={preview}
          apply={applyMerge}
          authorize={authorize}
          authorizing={s.authorizing !== ''}
          close={() => (s.merging = null)}
          done={(outcome) => void mergeDone(outcome)}
        />
      )}
      {target && (
        <Modal
          size="sm"
          aria-label={tr('Elimina contatto', 'Delete contact')}
          onClose={() => (s.deleting = null)}
        >
          <Column gap="xs">
            <Heading level={2}>{tr('Elimina contatto', 'Delete contact')}</Heading>
            <Text as="p" variant="muted">
              {tr('Scegli da quali rubriche eliminare', 'Choose which address books to delete from')}{' '}
              {tr('«', '“')}
              {displayName(target)}
              {tr('».', '”.')}
            </Text>
          </Column>
          <Column gap="md">
            {writableOrigins(target).map((origin) => (
              <Checkbox
                key={origin.key}
                checked={s.deleteBooks.includes(origin.book)}
                onChange={(on) =>
                  (s.deleteBooks = on
                    ? [...new Set([...s.deleteBooks, origin.book])]
                    : s.deleteBooks.filter((b) => b !== origin.book))
                }
              >
                {bookLabel(origin.label)}
              </Checkbox>
            ))}
          </Column>
          <Text as="p" variant="note">
            {tr(
              'Le schede viste nella posta non si eliminano: si possono nascondere.',
              'Cards seen in mail cannot be deleted; you can hide them.',
            )}
          </Text>
          <ModalFooter>
            <Button variant="secondary" onClick={() => (s.deleting = null)}>
              {tr('Annulla', 'Cancel')}
            </Button>
            <Button
              variant="primary"
              className="danger"
              disabled={s.busy || !s.deleteBooks.length}
              onClick={() => void confirmDelete()}
            >
              {tr('Elimina', 'Delete')}
            </Button>
          </ModalFooter>
        </Modal>
      )}
    </section>
  );
}

// The kind of an address or a number as a source gives it ("work", "home", "mobile"…) is a code, not a word: the known
// ones are said in the app's language, and a label the person wrote stays as written, with a capital.
function fieldLabel(label: string, fallback: string): string {
  const known: Record<string, string> = {
    work: tr('Lavoro', 'Work'),
    home: tr('Casa', 'Home'),
    other: tr('Altro', 'Other'),
    mobile: tr('Cellulare', 'Mobile'),
    main: tr('Principale', 'Main'),
    homefax: tr('Fax di casa', 'Home fax'),
    workfax: tr('Fax di lavoro', 'Work fax'),
    pager: tr('Cercapersone', 'Pager'),
  };
  const text = label.trim();
  if (!text) return fallback;
  return known[text.toLowerCase().replace(/[\s_-]/g, '')] ?? text.charAt(0).toUpperCase() + text.slice(1);
}

type ContactFact = { name: string; value: string; copy?: boolean };

// What the card says of a person, one line each. The notes are apart: they are a text, not a value.
function contactFacts(fields: ContactFields): ContactFact[] {
  const entries = (list: ContactFields['emails'], fallback: string): ContactFact[] =>
    list.map((entry) => ({ name: fieldLabel(entry.label, fallback), value: entry.value, copy: true }));
  const work = [fields.title, fields.org].filter(Boolean).join(' · ');
  return [
    ...(work ? [{ name: tr('Azienda', 'Company'), value: work }] : []),
    ...entries(fields.emails, 'Email'),
    ...entries(fields.phones, tr('Telefono', 'Phone')),
    ...entries(fields.addresses, tr('Indirizzo', 'Address')),
    ...(fields.birthday ? [{ name: tr('Compleanno', 'Birthday'), value: fields.birthday }] : []),
  ];
}
