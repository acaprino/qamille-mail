import { useId, useRef, useState, type FormEvent } from 'react';
import Button from '../../ui/Button';
import ConfirmDialog from '../../ui/ConfirmDialog';
import Dialog from '../../ui/Dialog';
import { Cell, Column, Text } from '../../ui/Layout';
import Note from '../../ui/Note';
import Select from '../../ui/Select';
import { errorText } from '../../lib/api';
import { contactPatch } from '../../lib/contact-edit';
import { useReturnFocus } from '../../lib/focus-return';
import { signInStopped } from '../../lib/google-sign-in';
import { bookLabel, tr } from '../../lib/i18n';
import { tick } from '../../lib/tick';
import type { BookView, ContactFields, ContactView } from '../../lib/types';
import { useDirtyCloseGuard } from '../../lib/use-dirty-close-guard';
import ContactFieldsEditor from './ContactFieldsEditor';
import GoogleWait from './GoogleWait';

export type ContactFormProps = {
  mode: 'create' | 'edit';
  books: BookView[];
  initial: ContactFields;
  initialBook?: string;
  targets?: BookView[];
  similar: (fields: ContactFields) => Promise<ContactView[]>;
  save: (book: string, fields: ContactFields) => Promise<void>;
  cancel: () => void;
};

// A plain copy (the caller may hand a store proxy, which structuredClone refuses).
const copy = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

// The fields as they are saved: trimmed, with the empty rows dropped.
function tidy(fields: ContactFields): ContactFields {
  const keep = (list: { label: string; value: string }[]) =>
    list
      .filter((item) => item.value.trim())
      .map((item) => ({ label: item.label.trim(), value: item.value.trim() }));
  return {
    ...fields,
    name: fields.name.trim(),
    emails: keep(fields.emails),
    phones: keep(fields.phones),
    addresses: keep(fields.addresses),
  };
}

export default function ContactForm({
  mode,
  books,
  initial,
  initialBook = '',
  targets = [],
  similar,
  save,
  cancel,
}: ContactFormProps) {
  // The form edits a copy: later changes of the props must not overwrite what is typed.
  const [fields, setFields] = useState<ContactFields>(() => copy(initial));
  // What the form held when it opened, tidied the way it is saved: typing that changes nothing once
  // tidied (a space, an empty row) is not unsaved work.
  const [opening] = useState(() => JSON.stringify(tidy(fields)));
  // The tidied fields the last successful save sent.
  const saved = useRef<string | null>(null);
  const [book, setBook] = useState(initialBook);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [matches, setMatches] = useState<ContactView[]>([]);
  const asked = useRef(0);
  // The question before typed details are thrown away: a press outside the window or Esc is easily a slip.
  const [discarding, setDiscarding] = useState(false);
  // The field being typed in when that question opens: «Keep editing» goes back to it. Left alone, the window takes the
  // focus back on its first field with all its text selected, and the next key would replace the contact's name.
  const lastField = useRef<HTMLElement | null>(null);
  // Its caret, read before the question opens: as that takes the focus, the window under it selects all the field's text.
  const caret = useRef<[number | null, number | null]>([null, null]);
  const formId = useId();
  // The caller closes the window by unmounting it: the focus goes back when it falls to <body> with it.
  useReturnFocus(useRef<HTMLElement>(null));
  const choices = books.filter((b) => b.writable);
  // Saving in a Google book without the write permission opens Google's page and waits for it.
  const asksGoogle = books.some(
    (b) => b.kind === 'Google' && !b.write_granted && (mode === 'create' ? b.id === book : targets.some((t) => t.id === b.id)),
  );
  const title =
    mode === 'create'
      ? tr('Nuovo contatto', 'New contact')
      : tr('Modifica contatto', 'Edit contact');

  const typingIn = (field: HTMLElement | null) =>
    field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement ? field : null;

  function askToDiscard() {
    const typing = typingIn(lastField.current);
    caret.current = [typing?.selectionStart ?? null, typing?.selectionEnd ?? null];
    setDiscarding(true);
  }

  async function keepEditing() {
    const field = lastField.current;
    const [start, end] = caret.current;
    const back = () => {
      if (document.activeElement !== field) field?.focus();
      // An address field has no caret to put back (`selectionStart` is null).
      if (start !== null) typingIn(field)?.setSelectionRange(start, end);
    };
    // As the question closes the window takes the focus on a field of its own choice, all selected, sooner or later
    // than a frame: each time it does, until the person acts, the focus and the caret go back where they were.
    const over = new AbortController();
    field?.closest('form')?.addEventListener('focusin', () => queueMicrotask(back), { signal: over.signal });
    for (const act of ['keydown', 'pointerdown']) window.addEventListener(act, () => over.abort(), { capture: true, signal: over.signal });
    setTimeout(() => over.abort(), 1000);
    setDiscarding(false);
    await tick();
    if (!over.signal.aborted) back();
  }

  const clean = (): ContactFields => tidy(fields);
  const dirty = JSON.stringify(clean()) !== opening;

  async function checkSimilar() {
    if (mode !== 'create') return;
    const request = ++asked.current;
    const probe = clean();
    const found = probe.name || probe.emails.length ? await similar(probe).catch(() => []) : [];
    // Only the answer on what is written now.
    if (request === asked.current) setMatches(found);
  }

  // True once the contact is saved. False when nothing was saved: a save already running, no address
  // book chosen, or the save failed (the form shows why). The window-close guard calls it with no event.
  async function submit(event?: FormEvent<HTMLFormElement>): Promise<boolean> {
    event?.preventDefault();
    if (busy) return false;
    setError('');
    if (mode === 'create' && !book) {
      setError(tr('Scegli una rubrica.', 'Choose an address book'));
      return false;
    }
    setBusy(true);
    try {
      const fieldsToSave = clean();
      // Trimming a field the user never touched must not turn it into an edit.
      await save(book, mode === 'edit'
        ? { ...copy(initial), ...contactPatch(tidy(initial), fieldsToSave) }
        : fieldsToSave);
      saved.current = JSON.stringify(fieldsToSave);
      return true;
    } catch (e) {
      if (!signInStopped(e)) setError(errorText(e));
      return false;
    } finally {
      setBusy(false);
    }
  }
  // Closing the window over typed details asks first; at session end or on a reload the contact is
  // saved. Session end asks twice (Windows asks, then ends): what was just saved is not sent again.
  useDirtyCloseGuard(
    'contact-form',
    dirty,
    () =>
      setError(
        tr('Salva o annulla prima le modifiche al contatto.', 'Save or discard the contact first.'),
      ),
    async () => saved.current === JSON.stringify(clean()) || (await submit()),
  );

  return (
    <>
      <Dialog
        open
        width="lg"
        title={title}
        onOpenChange={(open) => {
          if (open || busy) return;
          if (dirty) askToDiscard();
          else cancel();
        }}
        // The foot stays in sight while the fields scroll: what matters before saving, and what stopped it, is said there.
        footer={
          <>
            <Cell grow>
              <Column gap="sm">
                {matches.length > 0 && (
                  <Cell role="status">
                    <Note
                      title={`${tr('Esiste già un contatto simile:', 'A similar contact already exists:')} ${matches
                        .map(
                          (m) =>
                            `${m.fields.name || m.fields.emails[0]?.value || '—'} (${m.origins.map((o) => bookLabel(o.label)).join(', ')})`,
                        )
                        .join('; ')}`}
                    />
                  </Cell>
                )}
                {busy && asksGoogle && <GoogleWait />}
                {error && <Note tone="error" title={error} />}
              </Column>
            </Cell>
            <Button type="button" variant="secondary" disabled={busy} onClick={cancel}>
              {tr('Annulla', 'Cancel')}
            </Button>
            <Button type="submit" form={formId} variant="primary" disabled={busy}>
              {tr('Salva', 'Save')}
            </Button>
          </>
        }
      >
        {/* `noValidate`: the form says what is missing itself; the browser's own check would stop Save before it can. */}
        <form id={formId} noValidate onFocusCapture={(event) => (lastField.current = event.target)} onSubmit={(event) => void submit(event)}>
          <Column gap="lg">
            {mode === 'create' ? (
              <Select
                label={tr('Rubrica', 'Address book')}
                placeholder={tr('Scegli una rubrica…', 'Choose an address book…')}
                value={book}
                disabled={busy}
                onChange={setBook}
                aria-required="true"
                items={choices.map((choice) => ({ value: choice.id, label: bookLabel(choice.label) }))}
              />
            ) : targets.length ? (
              <Text as="p" variant="muted">
                {tr('Verrà aggiornato in:', 'Will be updated in:')}{' '}
                {targets.map((t) => bookLabel(t.label)).join(', ')}
              </Text>
            ) : null}
            <Cell
              role="group"
              inert={busy}
              aria-label={tr('Dati del contatto', 'Contact details')}
              onBlur={() => void checkSimilar()}
            >
              <ContactFieldsEditor fields={fields} onFieldsChange={setFields} />
            </Cell>
          </Column>
        </form>
      </Dialog>
      <ConfirmDialog
        open={discarding}
        onOpenChange={(open) => !open && void keepEditing()}
        title={tr('Scartare le modifiche?', 'Discard changes?')}
        confirmLabel={tr('Scarta', 'Discard')}
        cancelLabel={tr('Continua a modificare', 'Keep editing')}
        onConfirm={cancel}
      />
    </>
  );
}
