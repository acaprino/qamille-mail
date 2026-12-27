// The field owns the filter popover. Only the list changes while searching, so its reader keeps its full height.
import { useEffect, useState, type RefObject } from 'react';
import Button from '../ui/Button';
import CopyButton from '../ui/CopyButton';
import { Disclosure } from '../ui/Field';
import Icon from '../ui/Icon';
import { Cluster, Column, Text } from '../ui/Layout';
import Popover, { AnchoredPopover, PopoverContent } from '../ui/Popover';
import Note from '../ui/Note';
import Select from '../ui/Select';
import { notify } from '../ui/Toaster';
import { backendText, isItalian, tr as t } from '../lib/i18n';
import { regionalLocale, regionalTimeZone } from '../lib/regional';
import { imeComposing } from '../lib/ime';
import {
  aroundRange,
  calendarLabel,
  canonicalSearchQuery,
  filterValue,
  mailSearchQuery,
  mailSearchSort,
  quoteSearch,
  recoverySuggestions,
  rememberSearch,
  removeSearchChip,
  searchChips,
  searchErrorMessage,
} from '../lib/search';
import type { MailPage, SavedSearch, Workspace } from '../lib/types';
import SearchPanel from './SearchPanel';

type SearchProps = {
  query: string;
  workspace: Workspace;
  accountId: number | null;
  page: MailPage;
  sort: string;
  onquery: (query: string, recovery?: 'broaden' | 'allAccounts') => void;
  onsort: (sort: string) => void;
};

export type SearchBarProps = SearchProps & {
  anchor: RefObject<HTMLInputElement | null>;
  filtersOpen: boolean;
  onclosefilters: () => void;
  focusSearch: () => void;
  /** The kept search the list shows now. */
  saved: SavedSearch | undefined;
  /** Keeps the search the list shows, or changes the kept one; absent until its results are there. */
  onsave?: () => void;
};

export default function SearchBar({
  anchor, filtersOpen, onclosefilters, query, workspace, accountId, page, sort, onquery, onsort, focusSearch, saved, onsave,
}: SearchBarProps) {
  const [advanced, setAdvanced] = useState(false);
  useEffect(() => {
    if (!filtersOpen) setAdvanced(false);
  }, [filtersOpen]);
  useEffect(() => {
    if (!filtersOpen) return;
    function escape(event: KeyboardEvent) {
      const { target } = event;
      if (event.defaultPrevented || !(target instanceof Element)) return;
      const field = target === anchor.current;
      const panel = target.closest('#search-filters-popover');
      if (!field && !panel) return;
      // The popover handles Escape in document capture. Leave the key's default action to the IME.
      if (event.key === 'Escape' && imeComposing(event)) {
        event.stopPropagation();
        return;
      }
      if (event.key === 'Escape' && !imeComposing(event) && !panel?.querySelector('[aria-haspopup][aria-expanded="true"]')) {
        event.preventDefault();
        event.stopPropagation();
        onclosefilters();
        focusSearch();
      }
    }
    window.addEventListener('keydown', escape, true);
    return () => window.removeEventListener('keydown', escape, true);
  }, [anchor, filtersOpen, focusSearch, onclosefilters]);

  if (!filtersOpen) return null;
  const locale = workspace.settings.locale || regionalLocale();
  const zone = page.search?.timezone || regionalTimeZone();
  const chips = searchChips(query, isItalian() ? 'it-IT' : 'en-US');
  const around = aroundRange(query, locale);
  const account = workspace.accounts.find((item) => item.id === accountId);
  const operators = canonicalSearchQuery(mailSearchQuery(query), locale);
  return (
    <AnchoredPopover anchor={anchor} open={filtersOpen} onOpenChange={(open) => {
      if (!open) onclosefilters();
    }} restoreFocus={false}>
      <PopoverContent width="lg" side="bottom" align="end" initialFocus={false} aria-label={t('Filtri di ricerca', 'Search filters')}>
        <Column id="search-filters-popover" gap="lg">
          {!!chips.length && (
            <Cluster gap="xs" role="group" aria-label={t('Filtri applicati', 'Applied filters')}>
              {chips.map(({ index, text, operator }) => (
                <Cluster key={`${index}:${text}`} gap="xs" wrap={false} data-search-chip="">
                  <Button variant="secondary" onClick={() => {
                    if (operator && operator !== 'query') setAdvanced(true);
                    else focusSearch();
                  }} tip={t('Modifica filtro', 'Edit filter')}>
                    <Text truncate>{text}</Text>
                  </Button>
                  <Button
                    data-search-chip-remove=""
                    variant="icon"
                    aria-label={`${t('Rimuovi', 'Remove')} ${text}`}
                    onClick={() => {
                      setAdvanced(false);
                      onquery(removeSearchChip(query, index));
                      focusSearch();
                    }}
                  >
                    <Icon name="close" size={14} />
                  </Button>
                </Cluster>
              ))}
            </Cluster>
          )}
          <SearchPanel
            query={query}
            locale={locale}
            zone={zone}
            accountId={accountId}
            accounts={workspace.accounts.map((item) => ({ value: item.email, label: `${item.name} · ${item.email}` }))}
            labels={workspace.labels}
            sort={sort}
            closest={!!around}
            advanced={advanced}
            onadvanced={setAdvanced}
            onapply={(value, keepOpen) => {
              onquery(value);
              if (keepOpen) {
                setAdvanced(false);
                return;
              }
              rememberSearch(value);
              onclosefilters();
              focusSearch();
            }}
            onsort={onsort}
          />
          {!!query.trim() && (
            <Column gap="sm">
              <Text variant="note" as="p">
                {filterValue(query, 'account') || account?.name || t('Tutti gli account', 'All accounts')}
                {' · '}{filterValue(query, 'in') || t('Tutta la posta, esclusi Spam e Cestino', 'All mail except Spam and Trash')}
                {around && ` · ${calendarLabel(around.start, locale)} — ${calendarLabel(around.end, locale)}`}
                {' · '}{zone}
              </Text>
              <Cluster>
                <Button variant="secondary" disabled={!onsave} onClick={onsave}>
                  {saved ? t('Modifica ricerca salvata', 'Edit saved search') : t('Salva ricerca', 'Save search')}
                </Button>
              </Cluster>
              <Disclosure label={t('Mostra operatori', 'Show operators')}>
                <Column gap="sm" align="start">
                  <Text mono pre>{operators}</Text>
                  <CopyButton value={operators} label={t('Copia ricerca', 'Copy search')} showLabel
                    onCopyError={() => {
                      notify(t('Non sono riuscito a copiare.', 'Could not copy.'), true);
                      focusSearch();
                    }}
                  />
                </Column>
              </Disclosure>
            </Column>
          )}
        </Column>
      </PopoverContent>
    </AnchoredPopover>
  );
}

type SearchResultsProps = SearchProps & {
  loading: boolean;
  error: string;
  displayedQuery: string;
  remoteBusy: boolean;
  remoteMore: boolean;
  canUndo: boolean;
  onopenfilters: () => void;
  onremote: () => void;
  onremotemore: () => void;
  oncancel: () => void;
  onundo: () => void;
};

export function SearchResults({
  query, workspace, accountId, page, loading, error, displayedQuery, sort, remoteBusy, remoteMore,
  canUndo, onopenfilters, onquery, onsort, onremote, onremotemore, oncancel, onundo,
}: SearchResultsProps) {
  const [details, setDetails] = useState(false);
  const language = isItalian() ? 'it-IT' : 'en-US';
  const locale = workspace.settings.locale || regionalLocale();
  const partial = !!page.search && page.search.coverage !== 'complete';
  const notice = page.search?.notice || (partial && t('La copertura della posta non è ancora verificata.', 'Mail coverage has not been verified yet.'));
  const help = t('Non la trovo', 'I can’t find it');
  const label = partial ? t('Risultati parziali', 'Partial results') : help;
  const filters = t('Filtri di ricerca', 'Search filters');
  const alternatives = recoverySuggestions(query, locale, accountId !== null, language);
  if (error) return (
    <Column data-search-error="">
      <Note
        tone="error"
        title={t('Correggi la ricerca', 'Check your search')}
        actions={
          <Button variant="secondary" onClick={() => onquery(quoteSearch(query))}>
            {t('Cerca come testo', 'Search as text')}
          </Button>
        }
      >
        <Text id="mail-search-error">{searchErrorMessage(language, error)}</Text>
        <Text as="p" variant="note">
          {t('Ultima ricerca valida', 'Last valid search')}: {displayedQuery || t('elenco precedente', 'previous message list')}
        </Text>
      </Note>
    </Column>
  );
  return (
    <Cluster gap="xs" justify="between" wrap={false}>
      <Select
        aria-label={t('Ordina per', 'Order by')}
        variant="quiet"
        size="sm"
        edge="start"
        value={mailSearchSort(query, sort)}
        onChange={onsort}
        items={[
          { value: 'date', label: t('Più recenti', 'Newest first'), mark: <Icon name="clock" size={16} /> },
          { value: 'relevance', label: t('Pertinenza', 'Relevance'), mark: <Icon name="sort" size={16} /> },
          ...(filterValue(query, 'around')
            ? [{ value: 'closest', label: t('Più vicine', 'Closest'), mark: <Icon name="calendar" size={16} /> }]
            : []),
        ]}
      />
      <Cluster gap="xs" wrap={false}>
        {loading && <Text srOnly role="status">{t('Sto cercando…', 'Searching…')}</Text>}
        {canUndo && (
          <Button variant="icon" aria-label={t('Annulla modifica', 'Undo change')} tip={t('Annulla modifica', 'Undo change')} onClick={onundo}>
            <Icon name="undo" size={16} />
          </Button>
        )}
        <Popover
          open={details}
          onOpenChange={setDetails}
          label={label}
          trigger={
            <Button variant="text" aria-label={label}>
              {partial && <Icon name="alert" size={16} />}
              {partial ? t('Parziali', 'Partial') : help}
            </Button>
          }
        >
          <Column gap="md">
            {notice && <Text data-search-coverage="" role="status" variant="note">{backendText(notice)}</Text>}
            {remoteBusy ? (
              <Button variant="secondary" onClick={oncancel}>
                {t('Annulla ricerca sul server', 'Cancel server search')}
              </Button>
            ) : page.search?.remote_available && (partial || remoteMore) ? (
              <Button variant="secondary" disabled={loading} onClick={remoteMore ? onremotemore : onremote}>
                <Icon name="search" size={16} />
                {remoteMore ? t('Altri risultati dal server', 'More results from the server') : t('Cerca sul server', 'Search server')}
              </Button>
            ) : null}
            <Text variant="strong">
              {alternatives.length ? t('Amplia la ricerca', 'Broaden your search') : t('Modifica i gruppi nel campo di ricerca', 'Edit groups in the search field')}
            </Text>
            {alternatives.map((alternative) => (
              <Button key={alternative.query} variant="text" onClick={() => {
                setDetails(false);
                onquery(alternative.query, alternative.allAccounts ? 'allAccounts' : 'broaden');
              }}>
                {alternative.label}
              </Button>
            ))}
          </Column>
        </Popover>
        <Button variant="icon" aria-label={filters} tip={filters} aria-haspopup="dialog" onClick={onopenfilters}>
          <Icon name="filter" size={16} />
        </Button>
      </Cluster>
    </Cluster>
  );
}
