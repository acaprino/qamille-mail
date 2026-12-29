import { Item, Presence } from '../ui/motion';
import { useEffect, useState, type RefCallback } from 'react';
import Button from '../ui/Button';
import Count from '../ui/Count';
import Icon from '../ui/Icon';
import Note from '../ui/Note';
import Progress from '../ui/Progress';
import { reportBottomRoom } from '../lib/bottom-room';
import { undoLabel } from '../lib/undo';
import { canUndo, hasOpenUndoWindow, isRetryNotice, visibleUndoActions } from '../lib/undo-notices';
import { failureText, tr } from '../lib/i18n';
import type { UndoAction } from '../lib/types';

export type UndoStackProps = {
  actions: UndoAction[];
  undo: (action: UndoAction) => Promise<void>;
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

  async function cancel(action: UndoAction) {
    setWorking((list) => [...list, action.id]);
    try {
      await undo(action);
    } finally {
      setWorking((list) => list.filter((other) => other !== action.id));
    }
  }

  if (!visible.length) return null;
  const pendingMessages = new Set(visible.flatMap((action) =>
    action.operation.kind === 'mail' && canUndo(action, now) ? [action.operation.email_id] : [],
  )).size;
  return (
    <section
      ref={keepRoom}
      className="undo-stack"
      style={{ marginBottom: 'var(--panel-foot, 0px)' }}
      aria-label={tr('Azioni recenti sulle email', 'Recent email actions')}
    >
      <Presence>
        {[...visible].reverse().map((action) => (
          <Notice
            key={action.id}
            action={action}
            now={now}
            working={working.includes(action.id)}
            onUndo={() => void cancel(action)}
          />
        ))}
      </Presence>
      {pendingMessages > 1 && (
        <Note title={tr(
          `${pendingMessages} messaggi accodati in locale. L’esito sul server è separato.`,
          `${pendingMessages} messages queued locally. Server processing is separate.`,
        )} />
      )}
    </section>
  );
}

function Notice({
  action,
  now,
  working,
  onUndo,
}: {
  action: UndoAction;
  now: number;
  working: boolean;
  onUndo: () => void;
}) {
  const remaining = Math.max(0, action.expires_at_ms - now);
  const available = canUndo(action, now);
  const subject = action.subject || tr('Messaggio senza oggetto', 'Untitled message');
  return (
    <Item className="undo-notice" data-action-id={action.id}>
      <span className="undo-icon">
        <Icon name={action.operation.kind === 'send_draft' ? 'send' : 'check'} size={18} />
      </span>
      <div className="undo-copy">
        <strong role="status">{undoLabel(action)}</strong>
        <span className="undo-subject" title={action.subject}>
          {subject}
        </span>
        {action.error && <p role="alert">{failureText(action.error)}</p>}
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
