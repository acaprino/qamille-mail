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
 * window has a countdown, and so has a retry row waiting for its next attempt.
 * Both end by moving the action off the stack or into a static state. Failed
 * notices, sends waiting for delivery and a retry whose deadline has passed (its
 * attempt is in flight) are visible but static, and confirming actions are only a
 * counter.
 */
export function hasOpenUndoWindow(actions: UndoAction[], now: number): boolean {
  return actions.some(
    (action) =>
      canUndo(action, now) ||
      (isRetryNotice(action, now) && (retrySeconds(action, now) ?? 0) > 0),
  );
}

/**
 * A notice lives as long as its undo window. Once the window closes, the
 * action is confirmed in the background, which can take seconds while a sync
 * holds the mailbox; those actions are only counted (see below). A failure
 * comes back as its own notice, and so does a confirmation that is being
 * retried, because the user must see why and be able to give up. A send keeps
 * its notice until delivery, because nothing else tells the user it went out.
 */
export function visibleUndoActions(actions: UndoAction[], now: number): UndoAction[] {
  return actions.filter(
    (action) =>
      action.status === 'failed' ||
      action.operation.kind === 'send_draft' ||
      canUndo(action, now) ||
      isRetryNotice(action, now),
  );
}

/** A notice of the stack: `key` stays the same while actions join the notice and leave it. */
export type UndoNotice = { key: string; actions: UndoAction[] };

/**
 * The notices of the stack, oldest first as the actions come. Mail actions of one kind that can still be undone share
 * one notice, in the place of the newest: forty archived messages are one row with one Undo, not forty rows over the
 * page. Whatever else is shown (a send, a discarded draft) keeps a notice of its own.
 */
export function undoNoticeGroups(actions: UndoAction[], now: number): UndoNotice[] {
  const groups = new Map<string, UndoAction[]>();
  for (const action of actions) {
    const { operation } = action;
    const key = operation.kind === 'mail' && canUndo(action, now) ? `mail:${operation.action}` : `one:${action.id}`;
    const group = [...(groups.get(key) ?? []), action];
    // Put back at the end: a group stands where its newest action would.
    groups.delete(key);
    groups.set(key, group);
  }
  return [...groups].map(([key, group]) => ({ key, actions: group }));
}

/** Closed actions still being confirmed: closing the app now would interrupt them. */
export function confirmingUndoActions(actions: UndoAction[], now: number): UndoAction[] {
  const visible = new Set(visibleUndoActions(actions, now));
  return actions.filter(
    (action) => action.status !== 'failed' && !visible.has(action) && !isQuietRead(action),
  );
}
