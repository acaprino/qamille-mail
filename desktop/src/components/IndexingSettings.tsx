import { listen } from '@tauri-apps/api/event';
import { useEffect, useRef } from 'react';
import Button from '../ui/Button';
import { FieldGroup, FieldRow } from '../ui/Field';
import Icon from '../ui/Icon';
import { Cluster, Column, Heading, Section, Text } from '../ui/Layout';
import Note from '../ui/Note';
import Progress from '../ui/Progress';
import Switch from '../ui/Switch';
import { call, desktop, errorText } from '../lib/api';
import { parseAppEvent } from '../lib/events';
import { listedTotal } from '../lib/mail-sync';
import { rowDate, shortDate } from '../lib/regional';
import { backendText, failureText, tr } from '../lib/i18n';
import { useReactive } from '../lib/store';

type Status = {
  account_id: number;
  account: string;
  indexed_present: number;
  total: number | null;
  percent: number | null;
  progress: {
    enabled: boolean;
    state: string;
    scanned: number;
    partial: number;
    notice: string | null;
    storage_limited: boolean;
    folders: { name: string; complete: boolean }[];
  };
  /** Messages of the account in the list (W3.3). */
  listed?: number;
  /** The history walk of a Gmail account; null for other providers. */
  history?: History | null;
  /** When the account was last brought up to date with its provider. */
  last_sync?: number | null;
  include_spam_trash?: boolean;
  /** Messages with vectors of the server in use, and with those of another one. */
  vectors: { ready: number; other_space: number; unreadable: boolean };
};
type History = {
  total: number;
  fetched: number;
  complete: boolean;
  last_error: string | null;
  stopped_for_space: number | null;
};
type ModelStatus = {
  installed: boolean;
  running: boolean;
  done_bytes: number;
  total_bytes: number;
  error: string | null;
};

export type IndexingSettingsProps = { professional: boolean };

export default function IndexingSettings({ professional }: IndexingSettingsProps) {
  const state = useReactive(() => ({
    rows: [] as Status[],
    error: '',
    busy: false,
    model: {
      installed: false,
      running: false,
      done_bytes: 0,
      total_bytes: 0,
      error: null,
    } as ModelStatus,
  }));
  const active = useRef(true);
  const generation = useRef(0);
  const refreshing = useRef(false);
  const again = useRef(false);
  const { model } = state;
  const labels: Record<string, string> = {
    counting: tr('Calcolo del totale', 'Counting messages'),
    needs_server: professional
      ? tr('Ricerca per significato: serve un abbonamento attivo', 'Semantic search: an active subscription is needed')
      : tr('Ricerca per significato: serve un server', 'Semantic search: a server is needed'),
    waiting_model: tr('In attesa che il server sia pronto', 'Waiting for the server to be ready'),
    queued: tr('In coda', 'Queued'),
    scanning: tr('Indicizzazione in corso', 'Indexing'),
    watching: tr('In attesa di nuove email', 'Watching for new mail'),
    partial: tr('Copertura parziale', 'Partial coverage'),
    paused: tr('In pausa', 'Paused'),
    blocked: tr('Spazio account insufficiente', 'Account storage full'),
    error: tr('In attesa di riprovare', 'Waiting to retry'),
    unlinked: tr('Dispositivo non più collegato al server', 'Device no longer connected to the server'),
    provider_paused: tr('In attesa del gestore della posta', 'Waiting for the mail provider'),
    model_mismatch: tr("L'indice va rifatto: il server è cambiato", 'The index must be made again: the server changed'),
  };

  async function refresh() {
    if (!active.current) return;
    // An event that lands mid-refresh must not be lost: run once more when this pass ends.
    if (refreshing.current) {
      again.current = true;
      return;
    }
    refreshing.current = true;
    again.current = false;
    const request = ++generation.current;
    try {
      const [status, ready] = await Promise.all([
        call<Status[]>('indexing_status'),
        call<ModelStatus>('search_model_status'),
      ]);
      if (active.current && request === generation.current) {
        state.rows = status;
        state.model = ready;
        state.error = '';
      }
    } catch (e) {
      if (active.current && request === generation.current) {
        state.rows = [];
        state.error = errorText(e);
      }
    } finally {
      refreshing.current = false;
      if (again.current) void refresh();
    }
  }
  async function configure(accountId: number, enabled: boolean, retryPartial = false) {
    state.busy = true;
    ++generation.current;
    try {
      await call('configure_indexing', { accountId, enabled, retryPartial });
      await refresh();
    } catch (e) {
      state.error = errorText(e);
    } finally {
      state.busy = false;
    }
  }
  /** D4: the server serves another model, or some vectors are lost: they are made again. */
  async function reindex() {
    state.busy = true;
    ++generation.current;
    try {
      await call('search_reindex');
      await refresh();
    } catch (e) {
      state.error = errorText(e);
    } finally {
      state.busy = false;
    }
  }
  async function includeSpamTrash(accountId: number, enabled: boolean) {
    state.busy = true;
    ++generation.current;
    try {
      await call('set_include_spam_trash', { accountId, enabled });
      await refresh();
    } catch (e) {
      state.error = errorText(e);
    } finally {
      state.busy = false;
    }
  }
  // Where the history of a Gmail account stands, in words: no percentages and no motion (INV-7).
  function historyState(history: History) {
    if (history.stopped_for_space !== null)
      return tr(
        `Fermo per spazio: in elenco la posta dal ${shortDate(history.stopped_for_space)}. Aumenta lo spazio dell'account per continuare.`,
        `Stopped for space: the list holds mail since ${shortDate(history.stopped_for_space)}. Increase the account's storage to continue.`,
      );
    if (history.complete) return tr('Tutta la posta è in elenco', 'All mail is in the list');
    if (history.last_error)
      return `${tr('Recupero in pausa, riprova da solo', 'Paused, it retries on its own')}: ${failureText(history.last_error)}`;
    return tr('Recupero della posta precedente in corso', 'Bringing in older mail');
  }
  useEffect(() => {
    active.current = true;
    let unlisten: (() => void) | undefined;
    let unlistenApp: (() => void) | undefined;
    // Typed progress events (ADR-0007 decision 7): the model download announces
    // `model-progress` while it runs and the indexer `index-progress`; the table keeps
    // reading its detail from the status commands, but no fast poll is needed any more.
    const onAppEvent = (payload: unknown) => {
      const event = parseAppEvent(payload);
      if (
        !state.busy &&
        (event?.kind === 'model-progress' ||
          event?.kind === 'index-progress' ||
          event?.kind === 'index-idle' ||
          (event?.kind === 'history-progress' && event.complete))
      )
        void refresh();
    };
    const domAppEvent = (event: Event) => onAppEvent((event as CustomEvent<unknown>).detail);
    if (desktop) {
      // The backend announces most indexing steps and the end of the model download. Subscribe
      // first and read afterwards, so an event between the read and the subscription is not lost.
      listen('indexing-changed', () => {
        if (!state.busy) void refresh();
      })
        .then((stop) => {
          if (active.current) unlisten = stop;
          else stop();
          void refresh();
        })
        .catch(() => void refresh());
      listen('app-event', (event) => onAppEvent(event.payload))
        .then((stop) => {
          if (active.current) unlistenApp = stop;
          else stop();
        })
        .catch(() => {});
    } else {
      // The browser preview sends the same typed events as DOM events.
      window.addEventListener('app-event', domAppEvent);
      void refresh();
    }
    // Polling is the exception (INV-005, INV-009): a 30 s safety poll covers what no event
    // announces (the indexer's retry and error transitions; browser preview, where no backend
    // runs at all). The brisk model-download poll is gone: `model-progress` events, emitted
    // while `install()` runs, announce every visible movement of that download (Task 2.4).
    const timer = setInterval(() => {
      if (!state.busy) void refresh();
    }, 30_000);
    return () => {
      active.current = false;
      ++generation.current;
      unlisten?.();
      unlistenApp?.();
      window.removeEventListener('app-event', domAppEvent);
      clearInterval(timer);
    };
  }, []);

  return (
    <>
      <Heading level={2}>{tr('Indice completo della posta', 'Full mail index')}</Heading>
      <Column gap="xl">
        <Column gap="xs">
          <Text as="p" variant="muted">
            {tr(
              "Prima scansione di tutte le cartelle accessibili, poi nuove email aggiunte automaticamente in background. Puoi chiudere l'app: l'avanzamento viene salvato.",
              'Scans all accessible folders, then adds new mail automatically in the background. Progress is saved when you close the app.',
            )}
          </Text>
          <Text as="p" variant="muted">
            {tr(
              'Include oggetto, metadati, testo, documenti leggibili e, se il server le sa leggere, immagini. Originali e allegati restano online, salvo la tua scelta di conservarli offline. File cifrati, formati non leggibili e contenuti oltre il budget vengono segnalati: una copertura parziale non viene presentata come completa.',
              'Includes subjects, metadata, text, readable documents and, when the server can read them, images. Originals and attachments stay online unless you choose to keep them offline. Encrypted files, unreadable formats and content above the memory budget are reported: partial coverage is never shown as complete.',
            )}
          </Text>
        </Column>
        {state.rows.some((row) => row.progress.state !== 'needs_server') &&
          (model.installed ? (
            <Note tone="success" title={tr('La ricerca per significato è attiva', 'Semantic search is on')} />
          ) : (
            <Note
              tone="warning"
              announce={false}
              title={tr('La ricerca per significato non è ancora attiva sul server', 'Semantic search is not on yet on the server')}
            >
              {tr('Intanto trovi le parole esatte. Quando il server è pronto Qamille continua da solo.', 'Exact words are found meanwhile. Qamille goes on by itself when the server is ready.')}
            </Note>
          ))}
        {state.error && <Note tone="error" title={state.error} />}
        {state.rows.map((row) => {
          const folders = row.progress.folders;
          const retry =
            row.progress.partial > 0 ||
            row.progress.storage_limited ||
            row.progress.state === 'error' ||
            row.progress.state === 'blocked';
          return (
            <Section key={row.account_id} level={3} icon={<Icon name="mail" size={16} />} title={<Text truncate>{row.account}</Text>}>
              <Text as="p" variant="strong" role="status">
                {labels[row.progress.state] ?? row.progress.state}
              </Text>
              {row.percent !== null && row.percent !== undefined ? (
                <Progress
                  value={row.percent}
                  showValue
                  valueText={tr(
                    `${row.percent}% · ${row.indexed_present} di ${row.total} email complete`,
                    `${row.percent}% · ${row.indexed_present} of ${row.total} complete messages`,
                  )}
                  aria-label={tr('Percentuale di indicizzazione', 'Indexing percentage')}
                />
              ) : (
                <Column gap="xs">
                  <Progress value={null} aria-label={tr('Censimento email', 'Counting messages')} />
                  <Text as="p" variant="muted">
                    {tr('Calcolo del totale univoco delle email…', 'Counting unique messages…')}
                  </Text>
                </Column>
              )}
              <Text as="p" variant="muted">
                {row.indexed_present} {tr('email indicizzate completamente', 'fully indexed messages')} ·{' '}
                {row.progress.partial} {tr('email con contenuti incompleti', 'messages with incomplete content')}
                {folders.length > 0 &&
                  ` · ${folders.filter((folder) => folder.complete).length} / ${folders.length} ${tr('cartelle controllate nel passaggio corrente', 'folders checked in this pass')}`}
              </Text>
              {row.history && (
                <>
                  <Text as="p" variant="muted" data-testid="history-coverage">
                    {tr('In elenco', 'Listed')}: {row.listed ?? 0}
                    {row.history.total ? ` ${tr('di', 'of')} ${listedTotal(row.listed ?? 0, row.history)}` : ''} ·{' '}
                    {tr('Indicizzati per contenuto', 'Indexed by content')}: {row.indexed_present}
                  </Text>
                  <Text as="p" variant="muted">
                    {historyState(row.history)}
                    {row.last_sync ? ` · ${tr('Ultimo aggiornamento', 'Last updated')}: ${rowDate(row.last_sync)}` : ''}
                  </Text>
                  <FieldGroup variant="quiet" aria-label={tr(`Cartelle di ${row.account}`, `Folders of ${row.account}`)}>
                    <FieldRow label={tr('Includi Spam e Cestino', 'Include Spam and Trash')}>
                      <Switch
                        checked={!!row.include_spam_trash}
                        disabled={state.busy}
                        onChange={(enabled) => void includeSpamTrash(row.account_id, enabled)}
                      />
                    </FieldRow>
                  </FieldGroup>
                </>
              )}
              {row.progress.storage_limited && (
                <Note tone="warning" announce={false} title={tr('Parte dell’indice è stata rimossa', 'Part of the index was removed')}>
                  {tr(
                    'Per rispettare lo spazio dell’account. Aumenta il limite e riprova per recuperare lo storico.',
                    'To respect account storage. Increase the limit and retry to recover historical mail.',
                  )}
                </Note>
              )}
              {row.vectors.unreadable && (
                <Note tone="warning" announce={false} title={backendText('Part of the search index could not be read. Reindex to restore all semantic results.')} />
              )}
              {row.progress.notice && (
                <Note tone="info" title={backendText(row.progress.notice)}>
                  {row.progress.state === 'model_mismatch'
                    ? tr(
                        `Email da rifare: ${row.vectors.ready + row.vectors.other_space}. Decidi tu quando: fino ad allora le trovi per parola.`,
                        `Messages to redo: ${row.vectors.ready + row.vectors.other_space}. You decide when: until then they are found by their words.`,
                      )
                    : null}
                </Note>
              )}
              {/* Outline only: the page's one solid action is «Save changes» (Sigrid R3). */}
              <Cluster>
                <Button
                  variant="secondary"
                  disabled={state.busy}
                  onClick={() => void configure(row.account_id, !row.progress.enabled)}
                >
                  {row.progress.enabled ? tr('Pausa', 'Pause') : tr('Riprendi', 'Resume')}
                </Button>
                {retry && (
                  <Button variant="secondary" disabled={state.busy} onClick={() => void configure(row.account_id, true, true)}>
                    {tr('Riprova contenuti incompleti', 'Retry incomplete content')}
                  </Button>
                )}
                {(row.progress.state === 'model_mismatch' || row.vectors.unreadable) && (
                  <Button variant="secondary" disabled={state.busy} onClick={() => void reindex()}>
                    {tr('Reindicizza', 'Reindex')}
                  </Button>
                )}
              </Cluster>
            </Section>
          );
        })}
      </Column>
    </>
  );
}
