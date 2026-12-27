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
  const latest = useRef(workspace);
  // Counting takes a twentieth of the time at most, however long the searches of a large mailbox take.
  const pause = useRef(500);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const run = useRef({ here: true, busy: false, changed: false });

  function plan() {
    if (!latest.current.saved_searches.length) return;
    run.current.busy = true;
    timer.current = setTimeout(() => void count(), pause.current);
  }
  async function count() {
    const { accounts, saved_searches: searches } = latest.current;
    run.current.changed = false;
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
      if (!run.current.here) return;
    }
    pause.current = Math.max(500, (performance.now() - started) * 20);
    setCounts(found);
    run.current.busy = false;
    if (run.current.changed) plan();
  }
  useEffect(() => {
    latest.current = workspace;
    // Mail that keeps coming does not push the count back: the one that waits reads the newest workspace, and one
    // under way is followed by another.
    if (run.current.busy) run.current.changed = true;
    else plan();
  }, [workspace]);
  useEffect(() => {
    run.current.here = true;
    return () => {
      run.current = { here: false, busy: false, changed: false };
      clearTimeout(timer.current);
    };
  }, []);
  return counts;
}
