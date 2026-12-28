// The searches the person keeps, in the sidebar (specification of 27 December 2026, section 4). What is kept are the criteria:
// here they are taken from the search on screen, and turned into what the list is asked for each time one is opened. The
// rules of what may be kept are the backend's (`app/src/domain/saved_search.rs`).
import { canonicalSearchQuery, filterValues, mailSearchQuery, mailSearchSort, queryParts, withPeople, withSearchDates } from './search.ts';
import type { Account, SavedPeriod, SavedSearch } from './types';

type Mailbox = Pick<Account, 'id' | 'name' | 'email'>;
/** What the list is asked for: the text of the search and the mailbox chosen in the sidebar. */
export type SearchRun = { query: string; accountId: number | null };

export const PERIODS: Exclude<SavedPeriod, ''>[] = ['today', 'yesterday', 'week', 'month'];
const dated = (query: string, when: string, today: string) => withSearchDates(query, { when, day: '', end: '', radius: '' }, today);
const sameParts = (a: string, b: string) => queryParts(a).sort().join(' ') === queryParts(b).sort().join(' ');
/** A day anywhere in the text, also excluded or in a group but not inside quotes: the backend keeps no period beside one. */
const namesDay = (query: string) => /(?:^|[\s(-])(?:on|between|around|after|before):/i.test(query.replace(/"(?:\\.|[^"\\])*"/g, '""'));

/**
 * The kept search with another period: '' puts the dates of the period it had into the text, where they stay fixed. A date
 * of the person's own stays where it was typed: beside a period the backend refuses it and says why.
 */
export function withPeriod(search: SavedSearch, period: SavedPeriod, today: string): SavedSearch {
  const undated = dated(search.query, 'none', today);
  const typed = namesDay(undated) || (!sameParts(undated, search.query)
    && !(period && PERIODS.some((when) => sameParts(dated(undated, when, today), search.query))));
  const query = typed ? search.query : period ? undated : dated(search.query, search.period || 'query', today);
  return { ...search, period, query };
}

/**
 * The search on screen as one to keep. The mailboxes its text names become a choice by number, and dates that are today's
 * «Ieri» or «Ultimi 7 giorni» become that period, which the editor can turn back into fixed dates. They stay fixed beside
 * another date, as in «-on:2026-12-25».
 */
export function proposal({ query, accountId, sort }: SearchRun & { sort: string }, accounts: Mailbox[], today: string, locale: string): SavedSearch {
  let text = canonicalSearchQuery(mailSearchQuery(query), locale);
  let chosen = accountId === null ? null : [accountId];
  const values = filterValues(text, 'account').map((value) => value.toLowerCase());
  const rest = withPeople(text, 'account', []);
  if (values.length && !filterValues(rest, 'account').length) {
    const named = accounts.filter(({ email, name }) => values.includes(email.toLowerCase()) || values.includes(name.toLowerCase()));
    chosen = named.map(({ id }) => id).filter((id) => accountId === null || id === accountId);
    text = rest;
  }
  const undated = dated(text, 'none', today);
  const period = undated === text || namesDay(undated)
    ? undefined
    : PERIODS.find((when) => sameParts(dated(undated, when, today), text));
  return { id: 0, revision: 0, name: '', query: period ? undated : text, period: period ?? '', accounts: chosen, sort };
}

/** What the list is asked for today. One mailbox is the sidebar's choice; several stand in the text, where they are seen. */
export function savedRun({ query, period, accounts: chosen }: SavedSearch, accounts: Mailbox[], today: string): SearchRun {
  const text = period ? dated(query, period, today) : query;
  if (!chosen || chosen.length === 1) return { query: text, accountId: chosen ? chosen[0] : null };
  return { query: withPeople(text, 'account', accounts.filter(({ id }) => chosen.includes(id)).map(({ email }) => email)), accountId: null };
}

/** Whether the list shows this kept search now, in its order: also with a filter that was turned off and on, now at the end. */
export function isOpen(search: SavedSearch, shown: SearchRun & { sort: string }, accounts: Mailbox[], today: string): boolean {
  if (search.problem) return false;
  const run = savedRun(search, accounts, today);
  const same = run.query === shown.query
    || (!queryParts(run.query).some((part) => part === 'OR' || part === 'AND') && sameParts(run.query, shown.query));
  return same && run.accountId === shown.accountId
    && mailSearchSort(run.query, search.sort) === mailSearchSort(shown.query, shown.sort);
}
