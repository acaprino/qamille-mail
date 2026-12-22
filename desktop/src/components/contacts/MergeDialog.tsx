import { useEffect, useRef, useState } from 'react';
import Badge from '../../ui/Badge';
import Button from '../../ui/Button';
import Checkbox from '../../ui/Checkbox';
import { ItemList, ItemRow } from '../../ui/ItemList';
import { Cluster, Column, Heading, Text, TextList } from '../../ui/Layout';
import Modal, { ModalFooter } from '../../ui/Modal';
import Note from '../../ui/Note';
import { errorText } from '../../lib/api';
import { bookLabel, tr } from '../../lib/i18n';
import { useReactive } from '../../lib/store';
import type {
  BookAction,
  BookView,
  ContactFields,
  DuplicateView,
  MergeOutcome,
  MergePreview,
} from '../../lib/types';
import ContactFieldsEditor from './ContactFieldsEditor';
import GoogleWait from './GoogleWait';

export type MergeDialogProps = {
  group: DuplicateView;
  books: BookView[];
  preview: (keys: string[], keep: string[]) => Promise<MergePreview>;
  apply: (keys: string[], keep: string[], fields: ContactFields) => Promise<MergeOutcome>;
  authorize: (book: string) => Promise<void>;
  /** Google's permission page is open. */
  authorizing: boolean;
  close: () => void;
  done: (outcome: MergeOutcome) => void;
};

const copy = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

export default function MergeDialog({
  group,
  books,
  preview,
  apply,
  authorize,
  authorizing,
  close,
  done,
}: MergeDialogProps) {
  const keys = group.members.map((m) => m.key);
  const choices = books.filter((b) => b.writable);
  // Read after awaits and right after a change of `keep`: a deep store, always current.
  const s = useReactive(() => ({
    keep: [] as string[],
    actions: [] as BookAction[],
    error: '',
    busy: false,
    failures: [] as string[],
    refreshing: false,
    finished: null as MergeOutcome | null,
  }));
  // The edited result: replaced as a whole on each edit (ContactFieldsEditor never mutates it).
  const [fields, setFields] = useState<ContactFields | null>(null);
  const sequence = useRef(0);
  const deletes = s.actions.filter((a) => a.action === 'Delete').length;
  const usable = (b: BookView) => b.kind === 'Local' || b.write_granted;

  // The latest props for the async work below.
  const latest = useRef({ keys, preview });
  latest.current = { keys, preview };

  useEffect(() => {
    s.keep = [...new Set(group.members.filter((m) => m.writable).map((m) => m.book))].filter(
      (id) => {
        const book = choices.find((b) => b.id === id);
        return book ? usable(book) : false;
      },
    );
    void refresh();
  }, []);

  // Only the answer to the latest choice may be shown, and the button waits for it.
  async function refresh() {
    const mine = ++sequence.current;
    s.error = '';
    if (!s.keep.length) {
      s.actions = [];
      s.refreshing = false;
      return;
    }
    s.refreshing = true;
    try {
      const plan = await latest.current.preview(latest.current.keys, [...s.keep]);
      if (mine !== sequence.current) return;
      s.actions = plan.actions;
      setFields((current) => current ?? copy(plan.result));
    } catch (e) {
      if (mine === sequence.current) s.error = errorText(e);
    } finally {
      if (mine === sequence.current) s.refreshing = false;
    }
  }
  function toggle(id: string, on: boolean) {
    s.keep = on ? [...new Set([...s.keep, id])] : s.keep.filter((k) => k !== id);
    void refresh();
  }
  function onlyInOne() {
    s.keep = s.keep.slice(0, 1).length
      ? s.keep.slice(0, 1)
      : choices
          .filter(usable)
          .slice(0, 1)
          .map((b) => b.id);
    void refresh();
  }
  function inAll() {
    s.keep = choices.filter(usable).map((b) => b.id);
    void refresh();
  }
  function describe(action: BookAction): string {
    if (action.action === 'Create') return tr('verrà creato', 'will be created');
    if (action.action === 'Update') return tr('verrà aggiornato', 'will be updated');
    if (action.action === 'Delete') return tr('verrà rimosso', 'will be removed');
    return action.action.Unavailable;
  }
  async function confirm() {
    if (!fields || !s.keep.length) return;
    s.busy = true;
    s.error = '';
    try {
      const clean = (list: { label: string; value: string }[]) =>
        list
          .filter((i) => i.value.trim())
          .map((i) => ({ label: i.label.trim(), value: i.value.trim() }));
      const result = await apply(keys, [...s.keep], {
        ...fields,
        emails: clean(fields.emails),
        phones: clean(fields.phones),
        addresses: clean(fields.addresses),
      });
      const failures = result.per_book
        .filter((o) => !o.ok)
        .map((o) => `${choices.find((b) => b.id === o.book)?.label ?? o.book}: ${o.error ?? ''}`);
      s.failures = failures;
      if (!failures.length) done(result);
      else s.finished = result;
    } catch (e) {
      s.error = errorText(e);
    } finally {
      s.busy = false;
    }
  }

  const finished = s.finished;
  return (
    <Modal aria-label={tr('Unisci contatti', 'Merge contacts')} onClose={close}>
      <Heading level={2}>{tr('Unisci contatti', 'Merge contacts')}</Heading>
      {/* The Column gives way to the window: straight in the window's grid the list would be as wide as its longest line. */}
      <Column>
        <ItemList flush divided aria-label={tr('Schede da unire', 'Cards to merge')}>
          {group.members.map((member) => (
            <ItemRow
              key={member.key}
              plain
              title={member.fields.name || member.fields.emails[0]?.value || '—'}
              description={member.fields.emails.map((e) => e.value).join(', ')}
              wrapDescription
              end={<Badge variant="secondary">{bookLabel(member.label)}</Badge>}
            />
          ))}
        </ItemList>
      </Column>
      {/* Where the card is kept comes first, in view: below the long editor it was under the buttons. */}
      <Column role="group" aria-label={tr('Dove tenerlo?', 'Where to keep it?')} gap="md">
        <Cluster justify="between">
          <Text variant="strong">{tr('Dove tenerlo?', 'Where to keep it?')}</Text>
          <Cluster>
            <Button type="button" variant="secondary" onClick={onlyInOne}>
              {tr('Solo in una', 'Only in one')}
            </Button>
            <Button type="button" variant="secondary" onClick={inAll}>
              {tr('In tutte', 'In all')}
            </Button>
          </Cluster>
        </Cluster>
        {choices.map((book) => (
          <Cluster key={book.id} gap="md">
            <Checkbox
              checked={s.keep.includes(book.id)}
              disabled={!usable(book)}
              onChange={(on) => toggle(book.id, on)}
            >
              {bookLabel(book.label)}
            </Checkbox>
            {!usable(book) && (
              <>
                <Text variant="note">
                  {tr('permesso di scrittura non concesso', 'write permission not granted')}
                </Text>
                <Button type="button" variant="text" disabled={authorizing} onClick={() => void authorize(book.id)}>
                  {tr('Consenti', 'Allow')}
                </Button>
              </>
            )}
          </Cluster>
        ))}
        {authorizing && <GoogleWait />}
      </Column>
      {fields && (
        <Column gap="lg">
          <Heading level={3} size="small">{tr('Contatto risultante', 'Merged contact')}</Heading>
          <ContactFieldsEditor fields={fields} onFieldsChange={setFields} />
        </Column>
      )}
      {s.actions.length > 0 && (
        <Column gap="sm">
          <Text variant="strong">{tr('Cosa succederà', 'What will happen')}</Text>
          <TextList
            aria-label={tr('Cosa succederà', 'What will happen')}
            items={s.actions.map((action) => {
              const line = `${bookLabel(action.label)}: ${describe(action)}`;
              return action.action === 'Delete' ? <Text tone="danger">{line}</Text> : line;
            })}
          />
        </Column>
      )}
      {s.error && <Note tone="error" title={s.error} />}
      {s.failures.length > 0 && <Note tone="error" title={s.failures.join('; ')} />}
      {finished && (
        <Text as="p" variant="muted">
          {tr(
            'Le operazioni non riuscite restano in coda e verranno ritentate.',
            'Operations that failed stay queued and will be retried.',
          )}
        </Text>
      )}
      <ModalFooter>
        {finished ? (
          <Button type="button" variant="primary" onClick={() => done(finished)}>
            {tr('Chiudi', 'Close')}
          </Button>
        ) : (
          <>
            <Button type="button" variant="secondary" onClick={close}>
              {tr('Annulla', 'Cancel')}
            </Button>
            <Button
              type="button"
              variant="primary"
              disabled={s.busy || s.refreshing || !s.keep.length || !fields}
              onClick={() => void confirm()}
            >
              {deletes
                ? tr(`Unisci ed elimina ${deletes}`, `Merge and delete ${deletes}`)
                : tr('Unisci', 'Merge')}
            </Button>
          </>
        )}
      </ModalFooter>
    </Modal>
  );
}
