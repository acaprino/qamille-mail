// The native context menus of the mail rows (docs/aspetto-nativo.md, rule 33) and of the links of a
// message (rule 34) and, in the sidebar, of the kept searches (rule 35). The entries are decided here and only here; `src-tauri/src/row_menu.rs` draws them as a Windows menu under the pointer and
// answers with the one chosen. The actions are the row's and the reader's (`action`, `compose` in
// App.tsx), with their locks. Pure but for `showRowMenu`: the language comes in as `tr`, because
// `i18n.ts` uses the app's store and plain Node (tests/row-menu.mjs) cannot load it.
import type { MouseEvent } from 'react';
import type { EmailSummary, Folder } from './types';

/** One entry of the menu, as `show_row_menu` takes it; `value: null` is a separator. */
export interface RowMenuEntry {
  value: string | null;
  label: string;
  enabled: boolean;
  checked: boolean | null;
}
type Tr = (italian: string, english: string) => string;

declare global {
  interface Window {
    /**
     * Test hook: the browser preview has no native menu. Its `show_row_menu` appends what it was
     * asked to show to `calls` and answers `choice` (`null`: the menu closed without a choice).
     */
    __previewRowMenu?: { calls: { items: RowMenuEntry[]; x: number; y: number }[]; choice: string | null };
  }
}

// The entries that open the composer or a panel instead of acting on the message.
const opening = new Set(['reply', 'reply-all', 'forward', 'rule', 'original']);
// The entries that are actions of `queue_mail_action`, with the value some of them carry.
const actions: Record<string, string | undefined> = {
  archive: undefined,
  moveToTrash: undefined,
  markAsDone: undefined,
  snooze: 'Tomorrow',
  markAsSeen: undefined,
  markAsUnseen: undefined,
  pin: undefined,
  unpin: undefined,
  moveToInbox: undefined,
};

/** Whether archiving does anything to a message of this folder: sent mail is not in the Inbox, all that archiving takes it out of. */
export const canArchive = (folder: string) => folder !== 'Sent' && folder !== 'Archive';
/** A conversation listed outside Sent and Archive may show one's own reply and still hold mail of the Inbox. */
export const rowCanArchive = (row: EmailSummary, view: Folder, searching = false) =>
  canArchive(row.folder || view) || (row.message_ids.length > 1 && (searching || canArchive(view)));

/** Rules act on the mail that arrives: a sent message proposes the person's own address. */
export const canMakeRule = (folder: string) => folder !== 'Sent' && folder !== 'Drafts';

/**
 * What the menu offers for `rows`: the row that was right-clicked, or every checked row when it is
 * one of them. One row can be answered; several get the group actions only. `locked` (a message of
 * the rows is waiting for the backend) greys out what would change the messages, as in the reader.
 */
export function rowMenuEntries(rows: EmailSummary[], view: Folder, locked: boolean, tr: Tr, searching = false): RowMenuEntry[] {
  if (!rows.length) return [];
  const entry = (value: string, label: string, enabled = true): RowMenuEntry => ({
    value,
    label,
    enabled,
    checked: null,
  });
  const change = (value: string, label: string) => entry(value, label, !locked);
  const separator: RowMenuEntry = { value: null, label: '', enabled: false, checked: null };
  const entries: RowMenuEntry[] = [];
  if (rows.length === 1)
    entries.push(
      entry('reply', tr('Rispondi', 'Reply')),
      entry('reply-all', tr('Rispondi a tutti', 'Reply all')),
      entry('forward', tr('Inoltra', 'Forward')),
      separator,
    );
  entries.push(
    entry('archive', tr('Archivia', 'Archive'), !locked && rows.some((row) => rowCanArchive(row, view, searching))),
    change('moveToTrash', tr('Sposta nel cestino', 'Move to trash')),
    change('markAsDone', tr('Completa', 'Done')),
    change('snooze', tr('Posticipa a domani', 'Snooze until tomorrow')),
    separator,
  );
  if (rows.some((row) => !row.read)) entries.push(change('markAsSeen', tr('Segna come letto', 'Mark as read')));
  if (rows.some((row) => row.read)) entries.push(change('markAsUnseen', tr('Segna come non letto', 'Mark as unread')));
  entries.push(
    separator,
    rows.every((row) => row.pinned)
      ? change('unpin', tr('Rimuovi fissaggio', 'Unpin'))
      : change('pin', tr('Fissa', 'Pin')),
  );
  // Only for mail that is not in the Inbox, as in the reader: the folder of the row, not the view,
  // since the Tasks and Snoozed views hold Inbox mail and a search holds mail of every folder.
  if (rows.some((row) => (row.folder || view) !== 'Inbox'))
    entries.push(separator, change('moveToInbox', tr('Sposta in Posta in arrivo', 'Move to inbox')));
  if (rows.length === 1) {
    entries.push(separator);
    if (canMakeRule(rows[0].folder || view)) entries.push(entry('rule', tr('Crea regola…', 'Create rule…')));
    entries.push(entry('original', tr('Mostra originale', 'Show original')));
  }
  return entries;
}

/**
 * What the menu offers for a web link of a message: as the app opens and copies it, without its advertising parameters, and as
 * its sender wrote it. `selected`: some text of the message is, and this menu takes the place of the one that copies it.
 */
export function linkMenuEntries(tr: Tr, selected: boolean): RowMenuEntry[] {
  const entry = (value: string | null, label = ''): RowMenuEntry => ({ value, label, enabled: value !== null, checked: null });
  return [
    entry('open', tr('Apri link', 'Open link')),
    entry('copy', tr('Copia link', 'Copy link')),
    entry(null),
    entry('open-original', tr('Apri link originale', 'Open original link')),
    entry('copy-original', tr('Copia link originale', 'Copy original link')),
    ...(selected ? [entry(null), entry('copy-text', tr('Copia testo selezionato', 'Copy selected text'))] : []),
  ];
}

/** What the menu offers for a kept search, at `index` of the `count` in the sidebar. */
export function searchMenuEntries(tr: Tr, index: number, count: number): RowMenuEntry[] {
  const entry = (value: string | null, label = '', enabled = value !== null): RowMenuEntry => ({ value, label, enabled, checked: null });
  return [
    entry('open', tr('Apri', 'Open')),
    entry('edit', tr('Rinomina o modifica…', 'Rename or edit…')),
    entry(null),
    entry('up', tr('Sposta su', 'Move up'), index > 0),
    entry('down', tr('Sposta giù', 'Move down'), index < count - 1),
    entry(null),
    entry('delete', tr('Elimina…', 'Delete…')),
  ];
}

/** The mail action behind a chosen entry; `null` for the entries that open the composer or a panel. */
export function rowMenuAction(value: string): { action: string; value?: string } | null {
  if (opening.has(value) || !Object.hasOwn(actions, value)) return null;
  const extra = actions[value];
  return extra === undefined ? { action: value } : { action: value, value: extra };
}

/**
 * Where the menu of `row` opens. Shift+F10 and the Menu key send the event of the right button without a button: Chromium
 * says `pointerType` 'mouse' and `button` -1 (the specification, an empty `pointerType`). The menu then opens below the
 * row, 16 px in, not at the pointer.
 */
export function menuPoint(event: MouseEvent, row: Element): { x: number; y: number } {
  const pointer = event.nativeEvent as PointerEvent;
  if (pointer.pointerType && pointer.button >= 0) return { x: event.clientX, y: event.clientY };
  const box = row.getBoundingClientRect();
  return { x: box.left + 16, y: box.bottom };
}

/**
 * Shows the menu at `at`, in CSS pixels of the page, and answers the chosen entry, or `null`
 * when the menu closes without a choice. Rust takes physical pixels of the client area, like the
 * system menu (`lib/window-shell.ts`): `devicePixelRatio` carries both the app zoom and the scale.
 */
export async function showRowMenu(items: RowMenuEntry[], at: { x: number; y: number }): Promise<string | null> {
  if (items.every((item) => item.value === null)) return null;
  const scale = window.devicePixelRatio || 1;
  // Loaded here, not at the top: Node, which tests the entries, cannot resolve the app's imports.
  const { call } = await import('./api');
  try {
    return (await call<string | null>('show_row_menu', { items, x: at.x * scale, y: at.y * scale })) ?? null;
  } catch {
    // No menu, as when it closes without a choice.
    return null;
  }
}
