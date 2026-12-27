// How many unread messages each kept search has, for the sidebar. One command counts them all, in what is on this computer:
// no server is asked, no file is read, and a search it cannot run has no count.
import { useEffect, useRef, useState } from 'react';
import { call } from './api';
import { regionalTimeZone } from './regional';
import { todayISO } from './search';
import { savedRun } from './saved-searches';
import type { SavedSearch, Workspace } from './types';

export type SavedCount = { count: number; partial: boolean };

const keyOf = ({ id, revision }: SavedSearch) => `${id}.${revision}`;

/** Answers the count of a kept search: one that was changed has none until it is counted again. */
export function useSavedCounts(workspace: Workspace): (search: SavedSearch) => SavedCount | undefined {
  const [counts, setCounts] = useState<ReadonlyMap<string, SavedCount>>(new Map());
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
    const { accounts, saved_searches: kept } = latest.current;
    const searches = kept.filter(({ problem }) => !problem);
    const today = todayISO(regionalTimeZone());
    run.current.changed = false;
    const started = performance.now();
    try {
      const found = await call<(SavedCount | null)[]>('count_unread', {
        searches: searches.map((search) => savedRun(search, accounts, today)).map(({ query, accountId }) => ({ search: query, account_id: accountId })),
      });
      const next = new Map<string, SavedCount>();
      searches.forEach((search, at) => {
        const one = found[at];
        if (one) next.set(keyOf(search), one);
      });
      setCounts(next);
    } catch {
      // The numbers stay as they were until the mail changes again.
    }
    if (!run.current.here) return;
    pause.current = Math.max(500, (performance.now() - started) * 20);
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
  return (search) => counts.get(keyOf(search));
}
