import type { EmailSummary } from './types';

/** How long the open message must stay the same before its neighbours are prepared. */
export const PRELOAD_WAIT = 120;

/** What a row stands for; part of what names a prepared text. */
export type PreloadView = 'conversations' | 'messages' | 'search';

/** A row beside the open one, as `prefetch_mail` wants it. */
export interface PreloadRow {
  account_id: number;
  id: number;
  revision: string;
  members_revision: string;
}

/**
 * The rows just before and just after the open one, in the order on screen: at most two, one at an
 * edge, none without an open message. Only rows already loaded. `order` also holds the replies of
 * the open conversations: they belong to the row above them, so a neighbour is always another
 * conversation. The row after comes first.
 */
export function neighbours(order: number[], items: EmailSummary[], active: number | null): PreloadRow[] {
  const at = active === null ? -1 : order.indexOf(active);
  if (at < 0) return [];
  const rows = new Map(items.map((item) => [item.id, item]));
  const isRow = (id: number) => rows.has(id);
  // The row the open message is in, itself or the one its reply hangs under, then the row before it.
  const [, before] = order.slice(0, at + 1).filter(isRow).reverse();
  const after = order.slice(at + 1).find(isRow);
  return [after, before].flatMap((id) => {
    const row = id === undefined ? undefined : rows.get(id);
    return row?.revision
      ? [{ account_id: row.account_id, id: row.id, revision: row.revision, members_revision: row.members_revision ?? '' }]
      : [];
  });
}

let last = 0;
/** Grows at every call, also after the page reloads: an older request that arrives late is ignored. */
export const nextGeneration = () => (last = Math.max(last + 1, Date.now()));
