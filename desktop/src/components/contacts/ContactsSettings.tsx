import { useEffect } from 'react';
import Button from '../../ui/Button';
import Checkbox from '../../ui/Checkbox';
import { FormField } from '../../ui/Field';
import Icon from '../../ui/Icon';
import { ItemList, ItemRow } from '../../ui/ItemList';
import { Cluster, Column, Heading, Section, Text } from '../../ui/Layout';
import { call, errorText } from '../../lib/api';
import { bookLabel, tr } from '../../lib/i18n';
import { contactSyncNotice } from '../../lib/contact-sync-notice';
import { signInStopped } from '../../lib/google-sign-in';
import { rowDate } from '../../lib/regional';
import { useSectionDraft, type SectionDraft } from '../../lib/section-draft';
import { useReactive } from '../../lib/store';
import type { BookView, ContactSettings, ContactSyncReport } from '../../lib/types';
import { Input } from '../../ui/Input';
import GoogleWait from './GoogleWait';

export type ContactsSettingsProps = {
  notify: (message: string, error?: boolean) => void;
  /** The edits not saved yet: the settings ask before they are lost. */
  onDraft: (draft: SectionDraft | null) => void;
};

export default function ContactsSettings({ notify, onDraft }: ContactsSettingsProps) {
  // Read again after awaits (labelOf after a sync): a store, always current.
  const s = useReactive(() => ({
    books: [] as BookView[],
    priority: [] as string[],
    roles: '',
    initial: '',
    busy: false,
    authorizing: false,
    syncing: false,
    saved: false,
  }));
  const writable = s.books.filter((b) => b.writable);
  const googleBooks = s.books.filter((b) => b.kind === 'Google' || b.kind === 'GoogleOther');
  const labelOf = (id: string) => bookLabel(s.books.find((b) => b.id === id)?.label ?? id);

  const snapshot = () => JSON.stringify([s.priority, s.roles]);
  const dirty = () => !!s.initial && s.initial !== snapshot();

  async function load() {
    try {
      const [list, settings] = await Promise.all([
        call<BookView[]>('contacts_books'),
        call<ContactSettings>('contacts_settings'),
      ]);
      s.books = list;
      const known = list.filter((b) => b.writable).map((b) => b.id);
      const complete = (order: string[]) => [
        ...order.filter((id) => known.includes(id)),
        ...known.filter((id) => !order.includes(id)),
      ];
      const roles = settings.roles.join(', ');
      // The first read, «Aggiorna ora» and a book's switch: each field edited since the last read stays as it is.
      const [readPriority, readRoles]: [string[], string] = s.initial ? JSON.parse(s.initial) : [[], ''];
      const priorityEdited = JSON.stringify(s.priority) !== JSON.stringify(readPriority);
      s.priority = complete(priorityEdited ? s.priority : settings.priority);
      if (s.roles === readRoles) s.roles = roles;
      s.initial = JSON.stringify([complete(settings.priority), roles]);
    } catch (e) {
      notify(errorText(e), true);
    }
  }
  useEffect(() => {
    void load();
  }, []);

  async function guard(work: () => Promise<void>): Promise<boolean> {
    s.busy = true;
    try {
      await work();
      return true;
    } catch (e) {
      if (!signInStopped(e)) notify(errorText(e), true);
      return false;
    } finally {
      s.busy = false;
    }
  }
  // Google may take long to answer: only the button that waits is held, the rest of the page stays usable.
  async function inBackground(waiting: 'authorizing' | 'syncing', work: () => Promise<void>) {
    s[waiting] = true;
    try {
      await work();
    } catch (e) {
      if (!signInStopped(e)) notify(errorText(e), true);
    } finally {
      s[waiting] = false;
    }
  }
  const toggle = (book: BookView, enabled: boolean) =>
    guard(async () => {
      await call('contacts_set_sync', { book: book.id, enabled });
      await load();
    });
  const allow = (book: BookView) =>
    inBackground('authorizing', async () => {
      await call('contacts_authorize', { book: book.id, write: true });
      await load();
      notify(tr('Permesso di scrittura concesso', 'Write permission granted'));
    });
  const syncNow = () =>
    inBackground('syncing', async () => {
      const report = await call<ContactSyncReport>('contacts_sync');
      await load();
      const notice = contactSyncNotice(report, labelOf);
      notify(notice.text, notice.error);
    });
  function move(index: number, delta: number) {
    const target = index + delta;
    if (target < 0 || target >= s.priority.length) return;
    const next = [...s.priority];
    [next[index], next[target]] = [next[target], next[index]];
    s.priority = next;
    s.saved = false;
  }
  const save = () =>
    guard(async () => {
      const sent = snapshot();
      const list = s.roles
        .split(/[,;\n]/)
        .map((r) => r.trim().toLowerCase())
        .filter(Boolean);
      await call('contacts_save_settings', { priority: [...s.priority], roles: list });
      s.initial = sent;
      s.saved = true;
      notify(tr('Impostazioni della rubrica salvate', 'Address book settings saved'));
    });
  function discard() {
    [s.priority, s.roles] = JSON.parse(s.initial) as [string[], string];
  }
  useSectionDraft(dirty(), { save: async () => !s.busy && (await save()), discard }, onDraft);

  return (
    <>
      <Heading level={2}>{tr('Rubrica', 'Contacts')}</Heading>
      <Column gap="xl">
        <Text as="p" variant="muted">
          {tr(
            'La rubrica unificata riunisce le rubriche qui sotto e le persone viste nella posta. Nulla viene scritto su Google senza il tuo permesso.',
            'The unified address book combines the books below and the people seen in your mail. Nothing is written to Google without your permission.',
          )}
        </Text>

        <Section
          title={tr('Rubriche', 'Address books')}
          level={3}
          end={
            <Button variant="secondary" disabled={s.syncing} onClick={() => void syncNow()}>
              {tr('Aggiorna ora', 'Refresh now')}
            </Button>
          }
        >
          {googleBooks.length ? (
            <Column as="ul" gap="md" aria-label={tr('Rubriche collegate', 'Connected address books')}>
              {googleBooks.map((book) => (
                <Cluster key={book.id} as="li" justify="between" gap="md">
                  <Checkbox
                    checked={book.sync_enabled}
                    disabled={s.busy}
                    onChange={(on) => void toggle(book, on)}
                  >
                    {bookLabel(book.label)}
                  </Checkbox>
                  <Cluster gap="md">
                    <Text variant="note">
                      {book.last_sync
                        ? `${tr('Aggiornata', 'Updated')}: ${rowDate(book.last_sync)}`
                        : tr('Mai sincronizzata', 'Never synchronized')}
                    </Text>
                    {book.kind === 'Google' &&
                      (book.write_granted ? (
                        <Text variant="note">{tr('Scrittura consentita', 'Write allowed')}</Text>
                      ) : (
                        <Button variant="text" disabled={s.authorizing} onClick={() => void allow(book)}>
                          {tr('Consenti la scrittura', 'Allow writing')}
                        </Button>
                      ))}
                  </Cluster>
                </Cluster>
              ))}
            </Column>
          ) : (
            <Text as="p" variant="muted">
              {tr(
                'Nessun account Google collegato: resta la rubrica locale.',
                'No Google account connected: only the local address book is used.',
              )}
            </Text>
          )}
          {s.authorizing && <GoogleWait />}
        </Section>

        <Section title={tr('Ordine di priorità', 'Priority order')} level={3}>
          <Text as="p" variant="muted">
            {tr(
              'Se lo stesso dato (per esempio l’azienda) è diverso tra due rubriche, vince quella più in alto. Le persone viste nella posta contano per ultime.',
              'When the same detail (such as the company) differs between two books, the one higher up wins. People seen in mail always come last.',
            )}
          </Text>
          <ItemList flush divided aria-label={tr('Ordine delle rubriche', 'Order of address books')}>
            {s.priority.map((id, index) => (
              <ItemRow
                key={id}
                plain
                title={labelOf(id)}
                contextualActions={false}
                actions={
                  <>
                    <Button
                      variant="icon"
                      disabled={index === 0}
                      aria-label={`${tr('Sposta su', 'Move up')}: ${labelOf(id)}`}
                      onClick={() => move(index, -1)}
                    >
                      <Icon name="up" size={16} />
                    </Button>
                    <Button
                      variant="icon"
                      disabled={index === s.priority.length - 1}
                      aria-label={`${tr('Sposta giù', 'Move down')}: ${labelOf(id)}`}
                      onClick={() => move(index, 1)}
                    >
                      <Icon name="down" size={16} />
                    </Button>
                  </>
                }
              />
            ))}
          </ItemList>
        </Section>

        <Section title={tr('Indirizzi condivisi', 'Shared addresses')} level={3}>
          <FormField
            label={tr(
              'Parti iniziali da non considerare della stessa persona (separate da virgola)',
              'Address names never treated as one person (comma-separated)',
            )}
            help={tr(
              'Indirizzi come info@ o segreteria@ sono usati da più persone: non vengono mai proposti come duplicati.',
              'Addresses such as info@ or office@ are shared by several people: they are never proposed as duplicates.',
            )}
          >
            <Input
              value={s.roles}
              placeholder={tr('info, vendite, segreteria', 'info, sales, office')}
              onChange={(event) => {
                s.roles = event.currentTarget.value;
                s.saved = false;
              }}
            />
          </FormField>
        </Section>

        <Cluster>
          <Button
            variant="primary"
            disabled={s.busy || writable.length === 0}
            onClick={() => void save()}
          >
            {s.saved ? tr('Salvato', 'Saved') : tr('Salva', 'Save')}
          </Button>
        </Cluster>
      </Column>
    </>
  );
}
