// The original of a message, to read: its headers or its whole source as text, for the message itself or for one it carries (the
// envelope and the message of a certified mail, an attached `.eml`). The backend keeps the bytes while this is open, answers a
// page at a time and saves them as they travelled (`application/original.rs`). Nothing in the text is followed or run.
import { useEffect, useRef, useState, type RefObject } from 'react';
import { call, CommandError, errorText } from '../lib/api';
import { humanSize } from '../lib/file-size';
import { isItalian, tr } from '../lib/i18n';
import { imeComposing } from '../lib/ime';
import { savedFileActions, savedFileNotice } from '../lib/saved-file';
import Button from '../ui/Button';
import CopyButton from '../ui/CopyButton';
import Dialog from '../ui/Dialog';
import { Cluster, Column, Loading, Skeleton, Text, ToggleGroup, ToggleGroupItem } from '../ui/Layout';
import Note from '../ui/Note';
import SearchField from '../ui/SearchField';
import Select from '../ui/Select';
import type { NoticeAction } from '../ui/Toaster';
import { Toolbar, ToolbarPager } from '../ui/Toolbar';

type Source = { kind: 'message' | 'envelope' | 'receipt' | 'certified' | 'attached'; section: string; name: string; size: number };
type Page = { text: string; page: number; pages: number; from: number; to: number; total: number };
type Found = { page: number; start: number; end: number };

export type OriginalDialogProps = {
  message: { id: number; subject: string };
  opener: RefObject<HTMLElement | null>;
  notify: (message: string, error?: boolean, actions?: NoticeAction[]) => void;
  /** Saves a copy made from what Qamille shows, when there is no original. */
  rebuild: (id: number) => void;
  onclose: () => void;
};

function sourceName(source: Source): string {
  if (source.kind === 'envelope') return tr('Busta del gestore', 'Envelope of the provider');
  if (source.kind === 'receipt') return tr('Ricevuta del gestore', 'Receipt of the provider');
  if (source.kind === 'message') return tr('Messaggio', 'Message');
  const part = tr(`parte ${source.section}`, `part ${source.section}`);
  return source.kind === 'certified'
    ? `${tr('Messaggio contenuto', 'Message inside')} (${part})`
    : `${source.name} (${tr('allegato', 'attached')}, ${part})`;
}

const size = (bytes: number) => (bytes ? humanSize(bytes) : '0 KB');

export default function OriginalDialog({ message, opener, notify, rebuild, onclose }: OriginalDialogProps) {
  const [attempt, setAttempt] = useState(0);
  // `token` names one opening for the backend: what arrives for another one is not shown.
  const [original, setOriginal] = useState<{ token: string; sources: Source[] } | null>(null);
  const [failure, setFailure] = useState<{ text: string; missing: boolean } | null>(null);
  const [view, setView] = useState({ source: 0, headers: true, page: 0 });
  const [page, setPage] = useState<Page | null>(null);
  const [query, setQuery] = useState('');
  const [found, setFound] = useState<Found | null>(null);
  const [nowhere, setNowhere] = useState(false);
  const [saving, setSaving] = useState(false);
  const mark = useRef<HTMLElement>(null);
  const start = useRef<HTMLSpanElement>(null);
  const asked = useRef({ view, query });
  asked.current = { view, query };

  function failed(error: unknown) {
    setOriginal(null);
    setPage(null);
    setFailure({ text: errorText(error), missing: error instanceof CommandError && error.code === 'original_missing' });
  }
  useEffect(() => {
    let live = true;
    const token = crypto.randomUUID();
    void call<Source[]>('open_original', { id: message.id, token })
      .then((sources) => live && setOriginal({ token, sources }))
      .catch((error) => live && failed(error));
    return () => {
      live = false;
      void call('close_original', { token }).catch(() => {});
    };
  }, [message.id, attempt]);
  useEffect(() => {
    if (!original) return;
    let live = true;
    void call<Page>('read_original', { token: original.token, ...view })
      .then((read) => live && setPage(read))
      .catch((error) => live && failed(error));
    return () => {
      live = false;
    };
  }, [original, view]);
  // In braces: a recent Chromium answers a scroll with a promise, that React would call as the clean-up of the effect.
  useEffect(() => {
    mark.current?.scrollIntoView({ block: 'center' });
  }, [page, found]);
  // The commands that turn the part are under the text: the next one would open at its end.
  useEffect(() => {
    if (!mark.current) start.current?.scrollIntoView({ block: 'nearest' });
  }, [page]);

  function show(next: Partial<typeof view>) {
    setView((now) => ({ ...now, page: 0, ...next }));
    setFound(null);
    setNowhere(false);
  }
  function retry() {
    setFailure(null);
    setAttempt(attempt + 1);
  }
  async function search() {
    if (!query || !original) return;
    try {
      const next = await call<Found | null>('find_in_original', { token: original.token, ...view, text: query, from: found?.end ?? 0 });
      // Another message, another view or other words were chosen meanwhile: the place is not there.
      if (asked.current.view !== view || asked.current.query !== query) return;
      setNowhere(!next);
      setFound(next);
      if (next && next.page !== view.page) setView({ ...view, page: next.page });
    } catch (error) {
      failed(error);
    }
  }
  async function save() {
    if (!original) return;
    setSaving(true);
    try {
      const saved = await call<{ path: string; token: number; can_open: boolean } | null>('save_original', { token: original.token, source: view.source, italian: isItalian() });
      if (saved)
        notify(
          savedFileNotice(tr(`Originale salvato: ${saved.path}`, `Original saved: ${saved.path}`), saved.can_open),
          false,
          savedFileActions(saved.token, notify, saved.can_open),
        );
    } catch (error) {
      notify(errorText(error), true);
    } finally {
      setSaving(false);
    }
  }

  // A place found on a page still on its way is not marked on the one before it.
  const sources = original?.sources ?? [];
  const hit = found && page?.page === found.page && view.page === found.page ? found : null;
  return (
    <Dialog
      open
      width="xl"
      restoreFocusTo={opener}
      onOpenChange={(open) => { if (!open) onclose(); }}
      title={tr('Originale del messaggio', 'Original of the message')}
      description={message.subject}
      footer={<>
        <Button variant="text" onClick={onclose}>{tr('Chiudi', 'Close')}</Button>
        {failure?.missing ? (
          <Button variant="secondary" onClick={() => { onclose(); rebuild(message.id); }}>{tr('Esporta copia ricostruita', 'Export rebuilt copy')}</Button>
        ) : failure ? (
          <Button variant="primary" onClick={retry}>{tr('Riprova', 'Try again')}</Button>
        ) : (
          <Button variant="primary" disabled={!original} loading={saving} onClick={() => void save()}>{tr('Scarica originale .eml', 'Download original .eml')}</Button>
        )}
      </>}
    >
      {failure ? (
        <Note
          tone={failure.missing ? 'info' : 'error'}
          title={failure.missing ? tr('Originale non disponibile', 'Original not available') : failure.text}
        >
          {failure.missing && tr(
            'Qamille ha il contenuto di questo messaggio ma non il file con cui è arrivato. La copia ricostruita si legge come email, ma non è l’originale.',
            'Qamille has the content of this message but not the file it came with. The rebuilt copy reads as an email, but it is not the original.',
          )}
        </Note>
      ) : !original || !page ? (
        <Loading label={tr('Lettura dell’originale…', 'Reading the original…')}>
          <Column gap="sm"><Skeleton width="84%" line /><Skeleton width="62%" line /><Skeleton width="71%" line /></Column>
        </Loading>
      ) : (
        <Column gap="md">
          <Note announce={false} title={tr(
            'Le intestazioni possono contenere indirizzi, nomi di server e altri dati personali. Controllale prima di condividerle.',
            'The headers may hold addresses, names of servers and other personal data. Check them before you share them.',
          )}>
            {['envelope', 'receipt'].includes(sources[0].kind) && tr('Qamille non verifica qui la firma del gestore.', 'Qamille does not check the signature of the provider here.')}
          </Note>
          {sources.length > 1 && (
            <Select
              aria-label={tr('Quale messaggio', 'Which message')}
              value={String(view.source)}
              onChange={(source) => show({ source: Number(source) })}
              items={sources.map((source, index) => ({ value: String(index), label: `${sourceName(source)} · ${humanSize(source.size)}` }))}
            />
          )}
          <Cluster>
            <ToggleGroup
              aria-label={tr('Che cosa mostrare', 'What to show')}
              value={view.headers ? 'headers' : 'source'}
              onValueChange={(value) => { if (value) show({ headers: value === 'headers' }); }}
            >
              <ToggleGroupItem value="headers">{tr('Intestazioni', 'Headers')}</ToggleGroupItem>
              <ToggleGroupItem value="source">{tr('Sorgente', 'Source')}</ToggleGroupItem>
            </ToggleGroup>
            <SearchField
              value={query}
              onValueChange={(value) => { setQuery(value); setFound(null); setNowhere(false); }}
              onKeyDown={(event) => { if (event.key === 'Enter' && !imeComposing(event.nativeEvent)) { event.preventDefault(); void search(); } }}
              aria-label={tr('Cerca nell’originale', 'Search the original')}
              placeholder={tr('Cerca nell’originale', 'Search the original')}
              autoComplete="off"
            />
            <Button variant="secondary" disabled={!query} onClick={() => void search()}>{tr('Trova successivo', 'Find next')}</Button>
            <CopyButton value={page.text} label={tr('Copia il testo mostrato', 'Copy the text shown')} showLabel />
          </Cluster>
          <Text role="status" variant="note">
            {nowhere ? tr('Nessun risultato.', 'No results.') : hit ? tr('Trovato: è evidenziato nel testo.', 'Found: it is highlighted in the text.') : ''}
          </Text>
          <Text as="div" pre mono>
            <span ref={start} />
            {hit ? <>{page.text.slice(0, hit.start)}<mark ref={mark}>{page.text.slice(hit.start, hit.end)}</mark>{page.text.slice(hit.end)}</> : page.text}
          </Text>
          {page.pages > 1 && (
            <Cluster>
              <Toolbar aria-label={tr('Parti dell’originale', 'Parts of the original')}>
                <ToolbarPager
                  position={page.page + 1}
                  total={page.pages}
                  onPrevious={() => show({ page: page.page - 1 })}
                  onNext={() => show({ page: page.page + 1 })}
                  previousLabel={tr('Parte precedente', 'Previous part')}
                  nextLabel={tr('Parte successiva', 'Next part')}
                />
              </Toolbar>
              <Text variant="note">
                {tr(`Da ${size(page.from)} a ${size(page.to)} di ${size(page.total)}`, `From ${size(page.from)} to ${size(page.to)} of ${size(page.total)}`)}
              </Text>
            </Cluster>
          )}
        </Column>
      )}
    </Dialog>
  );
}
