import { Item, Presence } from '../ui/motion';
import { useEffect, useState, type RefCallback } from 'react';
import Button from '../ui/Button';
import Count from '../ui/Count';
import Icon from '../ui/Icon';
import Progress from '../ui/Progress';
import { reportBottomRoom } from '../lib/bottom-room';
import { undoLabel } from '../lib/undo';
import { canUndo, hasOpenUndoWindow, isRetryNotice, undoNoticeGroups, visibleUndoActions } from '../lib/undo-notices';
import { failureText, tr } from '../lib/i18n';
import type { UndoAction } from '../lib/types';

export type UndoStackProps = {
  actions: UndoAction[];
  /** Takes back what it is given, oldest first: the action of a notice, or every action its notice stands for. */
  undo: (actions: UndoAction[]) => Promise<void>;
};

/** The space under the stack (`.undo-stack` in styles.css). */
const FOOT = 20;
// Sigrid's notices stand above the stack and the open composer lifts its buttons over both: none covers another's buttons.
const keepRoom: RefCallback<HTMLElement> = (stack) => {
  if (!stack) return;
  const watch = new ResizeObserver(() => reportBottomRoom('undo', stack.offsetHeight + FOOT));
  watch.observe(stack);
  return () => {
    watch.disconnect();
    reportBottomRoom('undo', 0);
  };
};

export default function UndoStack({ actions, undo }: UndoStackProps) {
  const [now, setNow] = useState(() => Date.now());
  const [working, setWorking] = useState<number[]>([]);
  const isWorking = (group: UndoAction[]) => group.some((action) => working.includes(action.id));
  // What failed or waits for another attempt can stay for long, so it does not float: it is in the page (`UnfinishedActions`).
  const visible = visibleUndoActions(actions, now).filter((action) => action.status !== 'failed' && !isRetryNotice(action, now));
  // The tick exists only while a countdown is on screen (INV-005): it starts with the first open undo window and stops
  // when the last one closes, even if actions are still being confirmed. Closed actions being confirmed are counted by
  // the single activity indicator (ADR-0007 decision 7), no longer by a row of this stack.
  const counting = hasOpenUndoWindow(visible, now);
  useEffect(() => {
    if (!counting) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 50);
    return () => clearInterval(timer);
  }, [counting]);

  async function cancel(group: UndoAction[]) {
    // A window that closed since the last tick is no longer the notice's to take back.
    const open = group.filter((action) => canUndo(action, Date.now()));
    if (!open.length) return;
    const ids = open.map((action) => action.id);
    setWorking((list) => [...list, ...ids]);
    try {
      await undo(open);
    } finally {
      setWorking((list) => list.filter((id) => !ids.includes(id)));
    }
  }

  if (!visible.length) return null;
  return (
    <section
      ref={keepRoom}
      className="undo-stack"
      style={{ marginBottom: 'var(--panel-foot, 0px)' }}
      aria-label={tr('Azioni recenti sulle email', 'Recent email actions')}
    >
      <Presence>
        {undoNoticeGroups(visible, now).reverse().map(({ key, actions: group }) => (
          <Notice
            key={key}
            group={group}
            now={now}
            working={isWorking(group)}
            onUndo={() => void cancel(group)}
          />
        ))}
      </Presence>
    </section>
  );
}

function Notice({
  group,
  now,
  working,
  onUndo,
}: {
  /** The actions the notice stands for, oldest first: one, or the messages that had the same action. */
  group: UndoAction[];
  now: number;
  working: boolean;
  onUndo: () => void;
}) {
  // The newest closes last: its time is the time left to press Undo, and the count falls as the older ones close.
  const action = group.at(-1)!;
  const remaining = Math.max(0, action.expires_at_ms - now);
  const available = canUndo(action, now);
  const subject =
    group.length > 1
      ? tr(`${group.length} messaggi`, `${group.length} messages`)
      : action.subject || tr('Messaggio senza oggetto', 'Untitled message');
  const title = group.length > 1 ? undefined : action.subject;
  const error = group.find((member) => member.error)?.error;
  return (
    <Item className="undo-notice" data-action-id={action.id}>
      <span className="undo-icon">
        <Icon name={action.operation.kind === 'send_draft' ? 'send' : 'check'} size={18} />
      </span>
      <div className="undo-copy">
        <strong role="status">{undoLabel(action)}</strong>
        <span className="undo-subject" title={title}>
          {subject}
        </span>
        {error && <p role="alert">{failureText(error)}</p>}
      </div>
      <span className="undo-seconds" aria-hidden="true">
        {available ? (
          <>
            <Count value={Math.ceil(remaining / 1000)} />s
          </>
        ) : (
          '…'
        )}
      </span>
      <Button
        variant="secondary"
        className="undo-button"
        type="button"
        disabled={!available || working}
        onClick={onUndo}
        aria-label={`${tr('Annulla', 'Undo')}: ${undoLabel(action)} — ${subject}`}
      >
        {available ? tr('Annulla', 'Undo') : tr('In corso…', 'Applying…')}
      </Button>
      <div className="undo-track">
        <Progress
          countdown
          size="sm"
          aria-label={tr('Tempo rimasto per annullare', 'Time left to undo')}
          value={remaining / 1000}
          max={(action.expires_at_ms - action.created_at_ms) / 1000}
          valueText={tr(`${Math.ceil(remaining / 1000)} s rimasti`, `${Math.ceil(remaining / 1000)} seconds left`)}
        />
      </div>
    </Item>
  );
}
