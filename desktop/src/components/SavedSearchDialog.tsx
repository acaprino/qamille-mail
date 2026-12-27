// Keeps the search on screen, or changes a kept one: its name, its words, the period computed again each time, the
// mailboxes it looks in and its order. What it asks for today stands under them. The backend decides whether it may be kept
// (`WorkspaceService::save_search`) and says why not.
import { useState, type RefObject } from 'react';
import { call, CommandError, errorText } from '../lib/api';
import { isItalian, tr } from '../lib/i18n';
import { savedRun, withPeriod } from '../lib/saved-searches';
import { regionalLocale } from '../lib/regional';
import { canonicalSearchQuery, searchErrorMessage } from '../lib/search';
import type { SavedPeriod, SavedSearch, Workspace } from '../lib/types';
import Button from '../ui/Button';
import Checkbox from '../ui/Checkbox';
import Dialog from '../ui/Dialog';
import { FieldGroup, FieldRow } from '../ui/Field';
import { Input } from '../ui/Input';
import { Column, Text } from '../ui/Layout';
import Note from '../ui/Note';
import Select from '../ui/Select';

export type SavedSearchDialogProps = {
  search: SavedSearch;
  workspace: Workspace;
  /** The day in the time zone of the mail, as YYYY-MM-DD. */
  today: string;
  opener: RefObject<HTMLElement | null>;
  onsaved: (search: SavedSearch) => void;
  /** Reads the kept searches again and answers this one as it is now. */
  onreload: () => Promise<SavedSearch | undefined>;
  onclose: () => void;
};

const said = (message: string) => searchErrorMessage(isItalian() ? 'it-IT' : 'en-US', errorText(message));

export default function SavedSearchDialog({ search, workspace, today, opener, onsaved, onreload, onclose }: SavedSearchDialogProps) {
  const { accounts } = workspace;
  // A mailbox that is gone is no longer a choice: the note says so, and the rest waits for the person's «Salva».
  const connected = (kept: SavedSearch): SavedSearch =>
    ({ ...kept, accounts: kept.accounts?.filter((id) => accounts.some((account) => account.id === id)) ?? null });
  const [draft, setDraft] = useState(() => connected(search));
  const [error, setError] = useState(search.problem ? said(search.problem) : '');
  const [changed, setChanged] = useState(false);
  const [busy, setBusy] = useState(false);
  const edit = (change: Partial<SavedSearch>) => setDraft((now) => ({ ...now, ...change }));
  const chosen = draft.accounts;

  async function save() {
    if (busy) return;
    setBusy(true);
    try {
      // A date typed as it reads here would be another day in another region.
      const query = canonicalSearchQuery(draft.query, regionalLocale());
      onsaved(await call<SavedSearch>('save_search', { search: { ...draft, query } }));
    } catch (failure) {
      setError(said(failure instanceof Error ? failure.message : String(failure)));
      setChanged(failure instanceof CommandError && failure.code === 'revision_conflict');
      setBusy(false);
    }
  }
  async function reload() {
    setBusy(true);
    try {
      const now = await onreload();
      if (!now) return onclose();
      setDraft(connected(now));
      setError(now.problem ? said(now.problem) : '');
      setChanged(false);
    } catch (failure) {
      setError(errorText(failure));
    }
    setBusy(false);
  }

  return (
    <Dialog
      open
      width="md"
      restoreFocusTo={opener}
      onOpenChange={(open) => { if (!open && !busy) onclose(); }}
      title={draft.id ? tr('Modifica ricerca salvata', 'Edit saved search') : tr('Salva ricerca', 'Save search')}
      description={tr('Conserva i criteri: i risultati si aggiornano ogni volta che la apri.', 'It keeps the criteria: the results are new each time you open it.')}
      footer={<>
        <Button variant="text" disabled={busy} onClick={onclose}>{tr('Annulla', 'Cancel')}</Button>
        <Button variant="primary" loading={busy} disabled={!draft.name.trim() || changed} onClick={() => void save()}>{tr('Salva', 'Save')}</Button>
      </>}
    >
      <Column gap="md">
        {error && (
          <Note tone="error" title={error} actions={changed && (
            <Button variant="secondary" disabled={busy} onClick={() => void reload()}>{tr('Ricarica', 'Reload')}</Button>
          )} />
        )}
        <FieldGroup variant="quiet" aria-label={tr('Criteri della ricerca', 'Search criteria')}>
          <FieldRow label={tr('Nome', 'Name')} layout="stack" required>
            <Input value={draft.name} autoComplete="off" onChange={(event) => edit({ name: event.target.value })} />
          </FieldRow>
          <FieldRow label={tr('Parole e filtri', 'Words and filters')} layout="stack">
            <Input value={draft.query} autoComplete="off" spellCheck={false} onChange={(event) => edit({ query: event.target.value })} />
          </FieldRow>
          <FieldRow label={tr('Periodo', 'Period')} layout="stack" help={tr('Si calcola di nuovo il giorno in cui apri la ricerca.', 'Computed again on the day you open the search.')}>
            <Select
              value={draft.period}
              onChange={(period) => setDraft((now) => withPeriod(now, period as SavedPeriod, today))}
              items={[
                { value: '', label: tr('Nessuno: valgono le date nei filtri', 'None: the dates in the filters apply') },
                { value: 'today', label: tr('Oggi', 'Today') },
                { value: 'yesterday', label: tr('Ieri', 'Yesterday') },
                { value: 'week', label: tr('Ultimi 7 giorni', 'Last 7 days') },
                { value: 'month', label: tr('Mese scorso', 'Last month') },
              ]}
            />
          </FieldRow>
          <FieldRow label={tr('Ordina per', 'Order by')} layout="stack">
            <Select
              value={draft.sort}
              onChange={(sort) => edit({ sort })}
              items={[
                { value: '', label: tr('Automatico', 'Automatic') },
                { value: 'date', label: tr('Più recenti', 'Newest first') },
                { value: 'relevance', label: tr('Più pertinenti', 'Most relevant') },
                ...(draft.sort === 'closest' ? [{ value: 'closest', label: tr('Più vicine alla data', 'Closest to date') }] : []),
              ]}
            />
          </FieldRow>
        </FieldGroup>
        <Column gap="sm" role="group" aria-label={tr('Dove cercare', 'Where to look')}>
          <Text variant="strong">{tr('Dove cercare', 'Where to look')}</Text>
          <Checkbox checked={!chosen} onChange={(all) => edit({ accounts: all ? null : accounts.map(({ id }) => id) })}>
            {tr('Tutti gli account, anche quelli che aggiungerai', 'All accounts, those you add later too')}
          </Checkbox>
          {chosen && accounts.map(({ id, name, email }) => (
            <Checkbox key={id} checked={chosen.includes(id)}
              onChange={(on) => edit({ accounts: on ? [...chosen, id] : chosen.filter((other) => other !== id) })}>
              {name && name !== email ? `${name} · ${email}` : email}
            </Checkbox>
          ))}
        </Column>
        <Text as="p" variant="note">
          {tr('Oggi cerca', 'Today it looks for')}: <Text mono>{savedRun(draft, accounts, today).query || tr('niente', 'nothing')}</Text>
        </Text>
      </Column>
    </Dialog>
  );
}
