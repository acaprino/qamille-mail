import { Item, Presence } from '../ui/motion';
import { useEffect, useState, type RefCallback } from 'react';
import Button from '../ui/Button';
import Count from '../ui/Count';
import Icon from '../ui/Icon';
import Note from '../ui/Note';
import Progress from '../ui/Progress';
import { reportBottomRoom } from '../lib/bottom-room';
import { cn } from '../lib/utils';
import { undoLabel } from '../lib/undo';
import {
  canGiveUp,
  canUndo,
  hasOpenUndoWindow,
  isRetryNotice,
  retrySeconds,
  visibleUndoActions,
} from '../lib/undo-notices';
import { backendText, tr } from '../lib/i18n';
import type { UndoAction } from '../lib/types';

export type UndoStackProps = {
  actions: UndoAction[];
  undo: (action: UndoAction) => Promise<void>;
  dismiss: (id: number) => Promise<void>;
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

export default function UndoStack({ actions, undo, dismiss }: UndoStackProps) {
  const [now, setNow] = useState(() => Date.now());
  const [working, setWorking] = useState<number[]>([]);
  const visible = visibleUndoActions(actions, now);
  // The tick exists only while a countdown is on screen (INV-005): it starts with the first open
  // undo window or retry row and stops when the last countdown ends, even if actions are still
  // being confirmed. Closed actions being confirmed are counted by the single activity
  // indicator (ADR-0007 decision 7), no longer by a row of this stack.
  const counting = hasOpenUndoWindow(actions, now);
  useEffect(() => {
    if (!counting) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 50);
    return () => clearInterval(timer);
  }, [counting]);

  async function busyWhile(id: number, work: () => Promise<void>) {
    setWorking((list) => [...list, id]);
    try {
      await work();
    } finally {
      setWorking((list) => list.filter((other) => other !== id));
    }
  }
  const cancel = (action: UndoAction) => busyWhile(action.id, () => undo(action));
  /** "Rinuncia": the only case where a queued confirmation returns the local state. */
  const giveUp = (action: UndoAction) => busyWhile(action.id, () => dismiss(action.id));

  if (!visible.length) return null;
  // Failed confirmations pile up (every close of the app with work in flight leaves some): from two on they are one notice
  // with a way to dismiss them all, not a card each that covers the sidebar.
  const failed = visible.filter((action) => action.status === 'failed');
  const grouped = failed.length > 1;
  const shown = grouped ? visible.filter((action) => action.status !== 'failed') : visible;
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
        {grouped && (
          <FailedGroup
            key="failed-group"
            actions={failed}
            onDismissAll={() => void Promise.all(failed.map((action) => dismiss(action.id)))}
          />
        )}
        {[...shown].reverse().map((action) => (
          <Notice
            key={action.id}
            action={action}
            now={now}
            working={working.includes(action.id)}
            onUndo={() => void cancel(action)}
            onGiveUp={() => void giveUp(action)}
            onDismiss={() => void dismiss(action.id)}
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

/** Several failed confirmations in one notice: how many, why, and one button to dismiss them all. */
function FailedGroup({ actions, onDismissAll }: { actions: UndoAction[]; onDismissAll: () => void }) {
  const why = actions[0]?.error ? backendText(actions[0].error) : null;
  return (
    <Item className="undo-notice failed" data-failed-group>
      <span className="undo-icon">
        <Icon name="info" size={18} />
      </span>
      <div className="undo-copy">
        <strong role="status">
          {tr(`${actions.length} azioni non confermate`, `${actions.length} actions not confirmed`)}
        </strong>
        {why ? <p role="alert">{why}</p> : null}
      </div>
      <Button variant="secondary" type="button" onClick={onDismissAll}>
        {tr('Ignora tutte', 'Dismiss all')}
      </Button>
    </Item>
  );
}

function Notice({
  action,
  now,
  working,
  onUndo,
  onGiveUp,
  onDismiss,
}: {
  action: UndoAction;
  now: number;
  working: boolean;
  onUndo: () => void;
  onGiveUp: () => void;
  onDismiss: () => void;
}) {
  const remaining = Math.max(0, action.expires_at_ms - now);
  const available = canUndo(action, now);
  const retrying = isRetryNotice(action, now);
  const seconds = retrySeconds(action, now);
  const subject = action.subject || tr('Messaggio senza oggetto', 'Untitled message');
  return (
    <Item className={cn('undo-notice', action.status === 'failed' && 'failed')} data-action-id={action.id}>
      <span className="undo-icon">
        <Icon
          name={
            action.status === 'failed'
              ? 'info'
              : retrying
                ? 'refresh'
                : action.operation.kind === 'send_draft'
                  ? 'send'
                  : 'check'
          }
          size={18}
        />
      </span>
      <div className="undo-copy">
        <strong role="status">
          {action.status === 'failed'
            ? tr(
                `Impossibile confermare: ${undoLabel(action)}`,
                `Could not confirm: ${undoLabel(action)}`,
              )
            : undoLabel(action)}
        </strong>
        <span className="undo-subject" title={action.subject}>
          {subject}
        </span>
        {retrying ? (
          // One line: why the confirmation is waiting, and when it tries again.
          <p role="status">
            {action.error ? `${backendText(action.error)} — ` : null}
            {seconds === null || seconds === 0
              ? tr('nuovo tentativo in corso…', 'retrying now…')
              : tr(`nuovo tentativo tra ${seconds}s`, `next attempt in ${seconds}s`)}
          </p>
        ) : action.error ? (
          <p role="alert">{backendText(action.error)}</p>
        ) : null}
      </div>
      {action.status === 'failed' ? (
        <Button
          variant="icon"
          type="button"
          aria-label={tr('Ignora l’azione non riuscita', 'Dismiss failed action')}
          tip={tr('Ignora', 'Dismiss')}
          onClick={onDismiss}
        >
          <Icon name="close" size={16} />
        </Button>
      ) : canGiveUp(action, now) ? (
        // A retry to abandon: the exported predicate, not a local re-derivation.
        <Button
          variant="secondary"
          className="undo-button"
          type="button"
          disabled={working || action.status === 'committing'}
          title={
            action.status === 'committing'
              ? tr(
                  'Tentativo in corso: non si può rinunciare ora',
                  'Attempt in progress: cannot give up right now',
                )
              : undefined
          }
          onClick={onGiveUp}
          aria-label={`${tr('Rinuncia', 'Give up')}: ${undoLabel(action)} — ${subject}`}
        >
          {tr('Rinuncia', 'Give up')}
        </Button>
      ) : (
        <>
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
        </>
      )}
    </Item>
  );
}
