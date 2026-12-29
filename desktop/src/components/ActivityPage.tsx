// The Activity page (centro attività): the whole history of what the app did, for the user or on
// their behalf, newest first and grouped by day, with the live work on top. The sidebar panel is
// the glance, this is the record: filters, a "load more" that never moves what is on screen, and
// the same words, tones and icons as the panel (`lib/activity-log.ts`).
import { useEffect, useRef } from 'react';
import Badge from '../ui/Badge';
import Button from '../ui/Button';
import Empty from '../ui/Empty';
import Icon from '../ui/Icon';
import { ItemGroup, ItemList, ItemRow } from '../ui/ItemList';
import { Cluster, Column, Heading, Loading, Page, Skeleton, ToggleGroup, ToggleGroupItem } from '../ui/Layout';
import Note from '../ui/Note';
import { call } from '../lib/api';
import { displayableActivities, activitySeconds, isStale, type Activity } from '../lib/activity';
import { activityCenter } from '../lib/activity-center';
import {
  coalesceEntries,
  entryIcon,
  entrySubtitle,
  entryTitle,
  entryTone,
  isFailure,
  formatEntryTime,
  groupByDay,
  liveLabel,
} from '../lib/activity-log';
import { failureText, folderLabel, tr } from '../lib/i18n';
import { regionalLocale, regionalTimeZone } from '../lib/regional';
import { useReactive, useStore } from '../lib/store';
import { cn } from '../lib/utils';
import type { Account, ActivityEntry, ActivityFilter } from '../lib/types';

export type ActivityPageProps = { activities: Activity[]; accounts: Account[] };

/** Rows shown per request. One more is asked for: only with it is there something to load. */
const PAGE = 100;
const words = { tr, backendText: failureText };
const liveIcons: Record<Activity['kind'], string> = {
  sync: 'refresh',
  index: 'search',
  history: 'archive',
  model: 'download',
  contacts: 'contacts',
  confirming: 'check',
};

export default function ActivityPage({ activities, accounts }: ActivityPageProps) {
  const center = useStore(activityCenter);
  const state = useReactive(() => ({
    filter: 'all' as ActivityFilter,
    entries: [] as ActivityEntry[],
    more: false,
    loading: false,
    loaded: false,
    // The last read failed: an unreadable history must not look like an empty one.
    failed: false,
    moreError: false,
    now: Date.now(),
  }));
  // Whether the user loaded past the first page: new rows then wait, the list stays where they read.
  const paged = useRef(false);
  const lastFilter = useRef<ActivityFilter | null>(null);
  const sequence = useRef(0);

  const zone = () => ({ locale: regionalLocale(), timeZone: regionalTimeZone() });
  const groups = groupByDay(coalesceEntries(state.entries), state.now, words, zone());
  const live = displayableActivities(activities, state.now);
  const accountName = (id: number): string | null =>
    accounts.find((account) => account.id === id)?.name ?? null;
  const timeOf = (atMs: number) => formatEntryTime(atMs, atMs, zone());

  const filters: { value: ActivityFilter; label: string }[] = [
    { value: 'all', label: tr('Tutto', 'All') },
    { value: 'action', label: tr('Azioni', 'Actions') },
    { value: 'event', label: tr('Eventi', 'Events') },
    { value: 'error', label: tr('Errori', 'Errors') },
  ];

  async function loadFirst() {
    const mine = ++sequence.current;
    state.loading = true;
    try {
      const rows = await call<ActivityEntry[]>('activity_page', {
        beforeSeq: null,
        limit: PAGE + 1,
        filter: state.filter,
      });
      if (mine !== sequence.current) return;
      state.entries = rows.slice(0, PAGE);
      state.more = rows.length > PAGE;
      paged.current = false;
      state.moreError = false;
      state.failed = false;
      // Looking at the page is the "seen".
      activityCenter.unseen = 0;
      void call('activity_mark_seen').catch(() => {});
    } catch {
      if (mine === sequence.current) state.failed = true;
    } finally {
      if (mine === sequence.current) {
        state.loading = false;
        state.loaded = true;
      }
    }
  }

  async function loadMore() {
    const last = state.entries[state.entries.length - 1];
    if (!last || state.loading) return;
    const mine = ++sequence.current;
    // Keep this cursor even if a new entry arrives while fetching or retrying the next page.
    paged.current = true;
    state.loading = true;
    try {
      const rows = await call<ActivityEntry[]>('activity_page', {
        beforeSeq: last.seq,
        limit: PAGE + 1,
        filter: state.filter,
      });
      if (mine !== sequence.current) return;
      state.entries = [...state.entries, ...rows.slice(0, PAGE)];
      state.more = rows.length > PAGE;
      state.moreError = false;
    } catch {
      // The rows already shown stay; the page says the next ones could not be read.
      if (mine === sequence.current) state.moreError = true;
    } finally {
      if (mine === sequence.current) state.loading = false;
    }
  }

  // A new filter, or a row announced by the backend, reads the first page again — unless the user
  // has scrolled on to older rows: then the list stays exactly where it is.
  const filter = state.filter;
  const version = center.version;
  useEffect(() => {
    if (filter !== lastFilter.current) paged.current = false;
    lastFilter.current = filter;
    if (paged.current) return;
    void loadFirst();
  }, [filter, version]);

  // The clock runs only while live work is listed (its duration), never on an idle page.
  const working = activities.length > 0;
  useEffect(() => {
    if (!working) return;
    const timer = setInterval(() => (state.now = Date.now()), 1000);
    return () => clearInterval(timer);
  }, [working, state]);

  function durationOf(activity: Activity): string {
    const seconds = activitySeconds(activity, state.now);
    if (seconds < 60) return `${seconds}s`;
    const minutes = Math.floor(seconds / 60);
    return minutes < 60
      ? `${minutes}m ${String(seconds % 60).padStart(2, '0')}s`
      : `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
  }

  return (
    <section className="activity-page" aria-label={folderLabel('Activity')}>
    <Page
      fit
      header={
        // The head sits on the column of the feed under it: one edge for the title, the rows and the filter.
        <Column width="page">
          <Cluster justify="between" gap="md">
            <Heading level={1} size="page">{folderLabel('Activity')}</Heading>
            <ToggleGroup
              value={state.filter}
              onValueChange={(value) => (state.filter = value)}
              aria-label={tr('Filtra l’attività', 'Filter activity')}
            >
              {filters.map(({ value, label }) => <ToggleGroupItem key={value} value={value}>{label}</ToggleGroupItem>)}
            </ToggleGroup>
          </Cluster>
        </Column>
      }
    >
      <div className="feed">
      <Column gap="lg" width="page">
        {live.length > 0 && (
          <ItemGroup title={tr('In corso', 'In progress')}>
            <ItemList aria-label={tr('In corso', 'In progress')}>
              {live.map((activity) => (
                <ItemRow
                  key={activity.id}
                  className="feed-row tone-event"
                  data-activity-id={activity.id}
                  plain
                  title={liveLabel(activity, words)}
                  description={activity.accountId === null
                    ? tr('Tutti gli account', 'All accounts')
                    : accountName(activity.accountId) ?? `#${activity.accountId}`}
                  leading={<Icon name={liveIcons[activity.kind]} size={16} />}
                  facts={isStale(activity, state.now) ? [{ text: tr('Nessun aggiornamento da alcuni minuti', 'No update for several minutes') }] : undefined}
                  meta={<span className="feed-time">{durationOf(activity)}</span>}
                />
              ))}
            </ItemList>
          </ItemGroup>
        )}
        {state.failed ? (
          <Note tone="error" title={tr('La cronologia non è disponibile in questo momento.', 'History is unavailable right now.')} />
        ) : !center.available ? (
          <Note title={tr('La cronologia non è disponibile in questa modalità.', 'History is not available in this mode.')} />
        ) : (
          <>
            {groups.map((group) => (
              <ItemGroup key={group.label} title={group.label}>
                <ItemList aria-label={group.label}>
                  {group.entries.map((entry) => {
                    const subtitle = entrySubtitle(entry, words, accountName);
                    return (
                      <ItemRow
                        key={entry.seq}
                        className={cn(
                          'feed-row',
                          `tone-${entryTone(entry)}`,
                          entry.outcome === 'undone' && 'undone',
                        )}
                        data-activity-seq={String(entry.seq)}
                        plain
                        leading={<Icon name={entryIcon(entry)} size={16} />}
                        description={subtitle}
                        title={
                          <>
                            {entryTitle(entry, words)}
                            {isFailure(entry) && (
                              <Badge className="ms-2" tone="danger">
                                {tr('Errore', 'Error')}
                              </Badge>
                            )}
                            {entry.outcome === 'undone' && (
                              <Badge className="ms-2" variant="outline">
                                {tr('Annullato', 'Undone')}
                              </Badge>
                            )}
                            {entry.source === 'assistant' && (
                              <Badge className="ms-2" variant="secondary">
                                <Icon name="spark" size={12} />
                                {tr('Assistente', 'Assistant')}
                              </Badge>
                            )}
                          </>
                        }
                        meta={<time className="feed-time" dateTime={new Date(entry.at_ms).toISOString()}>{timeOf(entry.at_ms)}</time>}
                      />
                    );
                  })}
                </ItemList>
              </ItemGroup>
            ))}
            {state.moreError && (
              <Note tone="error" title={tr('Impossibile caricare le attività precedenti.', 'Could not load earlier activity.')} />
            )}
            {state.more && (
              <Cluster justify="center">
                <Button
                  variant="secondary"
                  onClick={() => void loadMore()}
                  disabled={state.loading}
                >
                  {state.moreError ? tr('Riprova', 'Retry') : tr('Carica altri', 'Load more')}
                </Button>
              </Cluster>
            )}
            {!state.loaded && <Loading label={tr('Caricamento attività', 'Loading activity')}><Skeleton line /></Loading>}
            {state.loaded && !state.entries.length && !live.length && (
              <Empty
                title={state.filter === 'all' ? tr('Nessuna attività', 'No activity') : tr('Niente in questa categoria.', 'Nothing in this category.')}
                description={state.filter === 'all' ? tr('Qui compaiono le azioni sulla posta, le sincronizzazioni e gli errori.', 'Mail actions, syncs and errors appear here.') : undefined}
              />
            )}
          </>
        )}
      </Column>
      </div>
    </Page>
    </section>
  );
}
