import type { UndoAction } from './types';

/** Only the unconfirmed message and the untouched tail can be retried. */
export async function queueSelection(ids: number[], enqueue: (id: number) => Promise<void>) {
  for (const [accepted, id] of ids.entries()) {
    try {
      await enqueue(id);
    } catch (error) {
      return { accepted, remaining: ids.slice(accepted), error };
    }
  }
  return null;
}

/** How the backend begins what it says of a message that may have left (`mcp_outbox`, `undo`). */
const NOBODY_KNOWS = /^(?:Delivery (?:result is uncertain|is uncertain|claim expired)|The app closed before this action was confirmed)/;

/** A failed send that nobody can tell the end of: the person checks it, and it is never sent again by itself. */
export function mayHaveLeft(action: UndoAction): boolean {
  return action.status === 'failed' && action.operation.kind === 'send_draft' && NOBODY_KNOWS.test(action.error ?? '');
}

export function canUndo(action: UndoAction, now: number): boolean {
  return action.status === 'pending' && action.expires_at_ms > now;
}

/**
 * What Ctrl+Z takes back: the newest action that still can be, with the others its command queued. `batches` holds the
 * ids each command on several messages queued. An action in none of them goes alone, although its notice may hold more:
 * messages marked as done one after the other come back one press at a time.
 */
export function latestUndo(actions: UndoAction[], now: number, batches: readonly number[][]): UndoAction[] {
  const open = actions.filter((action) => canUndo(action, now));
  const latest = open.at(-1);
  if (!latest) return [];
  const batch = batches.find((ids) => ids.includes(latest.id)) ?? [latest.id];
  return open.filter((action) => batch.includes(action.id));
}

/** The read mark of an opened message (`UndoService::mark_seen`): it never
 *  had an undo window, because nobody asked for it, and it is news only if it fails for good. */
function isQuietRead({ operation, status, created_at_ms, expires_at_ms }: UndoAction): boolean {
  return (
    status !== 'failed' &&
    operation.kind === 'mail' &&
    operation.action === 'markAsSeen' &&
    expires_at_ms <= created_at_ms
  );
}

/**
 * A confirmation that never reached the provider: its undo window is closed, it
 * was attempted at least once, and the queue is waiting for its next try. It is
 * not a failure, so the local state stays applied and its row in the page shows the
 * reason, the countdown and a way to give up (ADR-0007 v3, decision 8 / INV-010).
 */
export function isRetryNotice(action: UndoAction, now: number): boolean {
  return (
    action.status !== 'failed' &&
    (action.attempts ?? 0) > 0 &&
    !canUndo(action, now) &&
    !isQuietRead(action)
  );
}

/** Seconds left before the next attempt, or null when none is scheduled. */
export function retrySeconds(action: UndoAction, now: number): number | null {
  const retryAt = action.retry_at_ms ?? null;
  if (retryAt === null) return null;
  return Math.max(0, Math.ceil((retryAt - now) / 1000));
}

/**
 * Whether anything on screen still changes with time: an action with an open undo
 * window has a notice, and a retry row waiting for its next attempt has a countdown.
 * Both end by leaving the screen or by a static state: a failure and a retry whose
 * deadline has passed (its attempt is in flight) are visible but static, and
 * confirming actions are only a counter.
 */
export function hasOpenUndoWindow(actions: UndoAction[], now: number): boolean {
  return actions.some(
    (action) =>
      canUndo(action, now) ||
      (isRetryNotice(action, now) && (retrySeconds(action, now) ?? 0) > 0),
  );
}

/**
 * A notice of the pile. `key` is its kind and `id` its own name: both stay the same while actions join the notice and
 * leave it, and a notice that comes after a closed one of the same kind has another `id`. `deadline` is the moment the
 * last of its windows closes.
 */
export type UndoNotice = { key: string; id: string; actions: UndoAction[]; deadline: number };

/**
 * The actions that can still be undone as notices, oldest first as the actions come. Mail actions of one kind share
 * one notice, in the place of the newest: forty archived messages are one notice with one Undo. Whatever else can be
 * undone (a send, a discarded draft) keeps a notice of its own. `closed` holds, by key, the newest action whose notice
 * was closed: it and the older ones have none. The ids only grow (`next_id` of the store).
 */
export function undoNotices(actions: UndoAction[], now: number, closed: ReadonlyMap<string, number> = new Map()): UndoNotice[] {
  const groups = new Map<string, UndoAction[]>();
  for (const action of actions) {
    const key = action.operation.kind === 'mail' ? `mail:${action.operation.action}` : `one:${action.id}`;
    if (!canUndo(action, now) || action.id <= (closed.get(key) ?? 0)) continue;
    const group = [...(groups.get(key) ?? []), action];
    // Put back at the end: a group stands where its newest action would.
    groups.delete(key);
    groups.set(key, group);
  }
  return [...groups].map(([key, group]) => ({
    key,
    id: `undo:${key}:${closed.get(key) ?? 0}`,
    actions: group,
    deadline: Math.max(...group.map((action) => action.expires_at_ms)),
  }));
}

/**
 * Closed actions still being confirmed, which can take seconds while a sync holds the mailbox: closing the app now
 * would interrupt them. A failure and a confirmation that is being retried are not among them: they have a row in the
 * page, because the person must see why and be able to give up.
 */
export function confirmingUndoActions(actions: UndoAction[], now: number): UndoAction[] {
  return actions.filter(
    (action) => action.status !== 'failed' && !canUndo(action, now) && !isRetryNotice(action, now) && !isQuietRead(action),
  );
}
