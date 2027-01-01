// The notices at the foot of the window, in one pile: what the app says (`notify`) and, in front, the actions that can
// still be taken back. A notice of these lasts as long as its undo window, whose limit is the backend's. What failed or
// waits for another attempt can stay for long, so it is in the page (`UnfinishedActions`). What is being confirmed, a
// send included, is counted by the one activity indicator (ADR-0007 decision 7).
import { useEffect, useState } from 'react';
import Toaster from '../ui/Toaster';
import { noticeDetails, noticeText } from '../lib/undo';
import { canUndo, undoNotices, type UndoNotice } from '../lib/undo-notices';
import type { UndoAction } from '../lib/types';

export type NoticesProps = {
  actions: UndoAction[];
  /** Takes back what it is given, oldest first: the action of a notice, or every action its notice stands for. */
  undo: (actions: UndoAction[]) => Promise<void>;
};

/** The action a notice is closed with. */
const newest = ({ actions }: UndoNotice) => Math.max(...actions.map((action) => action.id));

export default function Notices({ actions, undo }: NoticesProps) {
  // For each kind of notice the newest action whose notice was closed: that one and the older ones are not shown again.
  const [closed, setClosed] = useState<ReadonlyMap<string, number>>(new Map());
  const notices = undoNotices(actions, Date.now(), closed);

  // Drawn again when the next window closes, and only then (INV-005): the count of a notice falls. The seconds are Sigrid's.
  const [turn, setTurn] = useState(0);
  const next = Math.min(...notices.flatMap((notice) => notice.actions.map((action) => action.expires_at_ms)));
  useEffect(() => {
    if (next === Infinity) return;
    const timer = setTimeout(() => setTurn((count) => count + 1), next - Date.now());
    return () => clearTimeout(timer);
  }, [next, turn]);

  const close = (notice: UndoNotice) => setClosed((map) => new Map(map).set(notice.key, newest(notice)));

  async function takeBack(notice: UndoNotice) {
    // A window that closed since the notice was drawn is no longer the notice's to take back.
    const open = notice.actions.filter((action) => canUndo(action, Date.now()));
    const before = closed.get(notice.key) ?? 0;
    close(notice);
    if (!open.length) return;
    try {
      await undo(open);
    } finally {
      // What could not be taken back has its notice again, while its window is open.
      setClosed((map) => (map.get(notice.key) === newest(notice) ? new Map(map).set(notice.key, before) : map));
    }
  }

  return (
    <Toaster
      undo={notices.map((notice) => ({
        id: notice.id,
        text: noticeText(notice.actions),
        // A line takes back its own message alone, while its window is open: the notice stays for the others.
        details: noticeDetails(notice.actions).map(({ action, text }) => ({
          id: String(action.id),
          text,
          onUndo: () => void (canUndo(action, Date.now()) && undo([action])),
        })),
        deadline: notice.deadline,
        onUndo: () => void takeBack(notice),
        // Closing a notice takes nothing back and hurries nothing: Ctrl+Z still works until the window closes.
        onClose: () => close(notice),
      }))}
    />
  );
}
