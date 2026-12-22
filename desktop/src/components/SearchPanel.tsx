// What opens under the search field when it is clicked or reached with Ctrl K: the filters that take one click (unread, with an
// attachment, today, the last seven days, pinned, to do), the searches run last, the people to write «da:» for, and, behind
// «Filtri avanzati», the form with every filter. The query is the one source: a quick filter reads it to know whether it is on
// and writes it when it is pressed. Recent searches and people show while the field is empty; typing leaves the quick filters.
import { useEffect, useState } from 'react';
import { call } from '../lib/api';
import { tr } from '../lib/i18n';
import { filterValue, offsetISO, recentSearches, todayISO, withSearchFilter } from '../lib/search';
import Avatar from '../ui/Avatar';
import Button from '../ui/Button';
import { Disclosure } from '../ui/Field';
import Icon from '../ui/Icon';
import { ChipStrip, ItemGroup, ItemList, ItemRow } from '../ui/ItemList';
import { Cluster, Column } from '../ui/Layout';
import SearchFilters, { type Person } from './SearchFilters';

export type SearchPanelProps = {
  query: string;
  locale: string;
  zone: string;
  accountId: number | null;
  /** The accounts and the labels the form of the filters chooses among. */
  accounts: { value: string; label: string }[];
  labels: string[];
  sort: string;
  closest: boolean;
  /** The disclosure and the applied filters both open the same form. */
  advanced: boolean;
  onadvanced: (open: boolean) => void;
  /** `keepOpen`: a quick filter leaves the panel open, to press another. */
  onapply: (query: string, keepOpen?: boolean) => void;
  onsort: (sort: string) => void;
};

export default function SearchPanel({ query, locale, zone, accountId, accounts, labels, sort, closest, advanced, onadvanced, onapply, onsort }: SearchPanelProps) {
  const [people, setPeople] = useState<Person[]>([]);
  const [frequent, setFrequent] = useState<Person[]>([]);
  const t = tr;
  const recent = recentSearches();
  const today = todayISO(zone);
  const week = `${offsetISO(today, -6)}..${today}`;

  useEffect(() => {
    let current = true;
    (async () => {
      try {
        // The people of the mail, those written to most first.
        const seen = await call<Person[]>('search_suggestions', { accountId });
        let result: Person[];
        try {
          // All accounts: the unified address book. One account: people seen in that mailbox.
          if (accountId !== null) throw new Error('mailbox scope');
          const list = await call<{ items: { fields: { name: string; emails: { value: string }[] } }[] }>('contacts_list', {
            query: { text: '', book: null, include_hidden: false, offset: 0, limit: 500 },
          });
          result = list.items.flatMap((c) => c.fields.emails.map((e) => ({ name: c.fields.name, address: e.value })));
        } catch {
          result = seen;
        }
        if (!current) return;
        setPeople(result);
        // Mail often has only the address of a recipient: the address book knows the name.
        setFrequent(
          seen.slice(0, 6).map((person) => result.find((known) => known.name && known.address.toLowerCase() === person.address.toLowerCase()) ?? person),
        );
      } catch {
        if (!current) return;
        setPeople([]);
        setFrequent([]);
      }
    })();
    return () => {
      current = false;
    };
  }, [accountId]);

  const dateOps = ['on', 'between', 'around', 'after', 'before'];
  const withoutDates = (value: string) => dateOps.reduce((result, op) => withSearchFilter(result, op, ''), value);
  const quick: { label: string; on: boolean; toggle: () => string }[] = [
    {
      label: t('Non letti', 'Unread'),
      on: filterValue(query, 'is') === 'unread',
      toggle: () => withSearchFilter(query, 'is', filterValue(query, 'is') === 'unread' ? '' : 'unread'),
    },
    {
      label: t('Con allegato', 'With attachment'),
      on: filterValue(query, 'has') === 'attachment',
      toggle: () => withSearchFilter(query, 'has', filterValue(query, 'has') === 'attachment' ? '' : 'attachment'),
    },
    {
      label: t('Oggi', 'Today'),
      on: filterValue(query, 'on') === today,
      toggle: () => (filterValue(query, 'on') === today ? withoutDates(query) : withSearchFilter(withoutDates(query), 'on', today)),
    },
    {
      label: t('Ultimi 7 giorni', 'Last 7 days'),
      on: filterValue(query, 'between') === week,
      toggle: () => (filterValue(query, 'between') === week ? withoutDates(query) : withSearchFilter(withoutDates(query), 'between', week)),
    },
    {
      label: t('Fissati', 'Pinned'),
      on: filterValue(query, 'is') === 'pinned',
      toggle: () => withSearchFilter(query, 'is', filterValue(query, 'is') === 'pinned' ? '' : 'pinned'),
    },
    {
      label: t('Da fare', 'To do'),
      on: filterValue(query, 'is') === 'task',
      toggle: () => withSearchFilter(query, 'is', filterValue(query, 'is') === 'task' ? '' : 'task'),
    },
  ];
  const idle = !query.trim();

  return (
    <Column gap="lg">
      <ChipStrip
        aria-label={t('Filtri rapidi', 'Quick filters')}
        wrap
        surface="sheet"
        items={quick.map((item, index) => ({ value: String(index), label: item.label, pressed: item.on }))}
        onToggle={(value) => {
          const item = quick[Number(value)];
          if (item) onapply(item.toggle(), true);
        }}
      />
      {idle && recent.length > 0 && (
        <ItemGroup title={t('Ricerche recenti', 'Recent searches')} flush>
          <ItemList flush aria-label={t('Ricerche recenti', 'Recent searches')}>
            {recent.map((item) => (
              <ItemRow key={item} title={item} leading={<Icon name="history" size={14} />} onClick={() => onapply(item)} />
            ))}
          </ItemList>
        </ItemGroup>
      )}
      {idle && frequent.length > 0 && (
        <ItemGroup title={t('Persone', 'People')} flush>
          <Cluster>
            {frequent.map((person) => (
              <Button key={person.address} type="button" variant="secondary" onClick={() => onapply(withSearchFilter(query, 'from', person.address))}>
                <Avatar name={person.name || person.address} size="xs" decorative />
                <span className="max-w-40 truncate">{person.name || person.address}</span>
              </Button>
            ))}
          </Cluster>
        </ItemGroup>
      )}
      <Disclosure open={advanced} onOpenChange={onadvanced} label={t('Filtri avanzati', 'Advanced filters')}>
        {advanced && <SearchFilters query={query} locale={locale} zone={zone} people={people} accounts={accounts} labels={labels} sort={sort} closest={closest} onapply={onapply} onsort={onsort} />}
      </Disclosure>
    </Column>
  );
}
