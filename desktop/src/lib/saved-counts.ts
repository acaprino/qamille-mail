// How many unread messages each kept search has, for the sidebar. The list itself counts them, in the mail that is on this
// computer: no server is asked, and a search it cannot run has no count.
import { useEffect, useRef, useState } from 'react';
import { call } from './api';
import { regionalTimeZone } from './regional';
import { todayISO } from './search';
import { savedRun } from './saved-searches';
import type { MailPage, Workspace } from './types';

export type SavedCount = { count: number; partial: boolean };

export function useSavedCounts(workspace: Workspace): ReadonlyMap<number, SavedCount> {
  const [counts, setCounts] = useState<ReadonlyMap<number, SavedCount>>(new Map());
  // Counting takes a twentieth of the time at most, however long the searches of a large mailbox take.
  const pause = useRef(500);
  useEffect(() => {
    const { accounts, saved_searches: searches } = workspace;
    if (!searches.length) return;
    let current = true;
    const timer = setTimeout(async () => {
      const started = performance.now();
      const found = new Map<number, SavedCount>();
      for (const search of searches.filter(({ problem }) => !problem)) {
        const { query, accountId } = savedRun(search, accounts, todayISO(regionalTimeZone()));
        try {
          const page = await call<MailPage>('list_mail', {
            query: { folder: 'Inbox', account_id: accountId, search: `(${query}) is:unread`, threads: false, sort: 'date', offset: 0, limit: 1 },
          });
          found.set(search.id, { count: page.total, partial: page.search?.coverage !== 'complete' });
        } catch {
          // No count: opening the search says what is wrong.
        }
        if (!current) return;
      }
      pause.current = Math.max(500, (performance.now() - started) * 20);
      setCounts(found);
    }, pause.current);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [workspace]);
  return counts;
}
