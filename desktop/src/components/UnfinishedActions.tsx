// The sends and the actions that did not go through, until the person dismisses them, and those that wait for another
// attempt, for as long as the network keeps them. They stand in the page, above what it shows and above an open composer:
// nothing is under them, while a notice that lasts as long as its undo window floats (`UndoStack`).
import { useEffect, useState } from 'react';
import Button from '../ui/Button';
import { Cell, Cluster, Column, ScrollArea, Text } from '../ui/Layout';
import Note from '../ui/Note';
import { failureText, tr } from '../lib/i18n';
import { failedLabel, undoLabel } from '../lib/undo';
import { hasOpenUndoWindow, isRetryNotice, retrySeconds } from '../lib/undo-notices';
import type { UndoAction } from '../lib/types';

export type UnfinishedActionsProps = {
  actions: UndoAction[];
  dismiss: (id: number) => Promise<void>;
  /** The button that took them away is gone, with the focus it had. */
  onDismissed: () => void;
};

const subjectOf = (action: UndoAction) => action.subject || tr('Messaggio senza oggetto', 'Untitled message');

export default function UnfinishedActions({ actions, dismiss, onDismissed }: UnfinishedActionsProps) {
  const [now, setNow] = useState(() => Date.now());
  // The clock runs only while a window or a wait is open (INV-005): an action waits here once its undo window is closed.
  const counting = hasOpenUndoWindow(actions, now);
  useEffect(() => {
    if (!counting) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [counting]);

  const failed = actions.filter((action) => action.status === 'failed');
  const waiting = actions.filter((action) => isRetryNotice(action, now));
  if (!failed.length && !waiting.length) return null;
  const takeAway = (gone: UndoAction[]) => void Promise.all(gone.map((action) => dismiss(action.id))).then(onDismissed);
  return (
    <Column pad="sm">
      <ScrollArea bounded aria-label={tr('Azioni non completate', 'Unfinished actions')}>
        <Column gap="sm">
          {failed.length > 0 && <Failed actions={failed} onDismiss={() => takeAway(failed)} />}
          {waiting.length > 0 && <Waiting actions={waiting} now={now} onGiveUp={(action) => takeAway([action])} />}
        </Column>
      </ScrollArea>
    </Column>
  );
}

function Failed({ actions, onDismiss }: { actions: UndoAction[]; onDismiss: () => void }) {
  const [first] = actions;
  // Every close of the app with work in flight leaves some: from two on they are one notice, dismissed at once.
  const several = actions.length > 1;
  return (
    // The key draws it anew: a screen reader announces an alert that appears, not one whose words change.
    <Note
      key={several ? 'several' : first.id}
      tone="error"
      title={several ? tr(`${actions.length} azioni non confermate`, `${actions.length} actions not confirmed`) : failedLabel(first)}
      actions={
        several ? (
          <Button variant="secondary" onClick={onDismiss}>{tr('Ignora tutte', 'Dismiss all')}</Button>
        ) : (
          <Button variant="secondary" aria-label={tr('Ignora l’azione non riuscita', 'Dismiss failed action')} onClick={onDismiss}>
            {tr('Ignora', 'Dismiss')}
          </Button>
        )
      }
    >
      {!several && <Text as="p" variant="soft" truncate>{subjectOf(first)}</Text>}
      {first.error && <Text as="p">{failureText(first.error)}</Text>}
    </Note>
  );
}

/** Nothing failed: the queue tries again by itself. One notice says why, and each action can be given up. */
function Waiting({ actions, now, onGiveUp }: { actions: UndoAction[]; now: number; onGiveUp: (action: UndoAction) => void }) {
  const reasons = [...new Set(actions.flatMap((action) => (action.error ? [failureText(action.error)] : [])))];
  return (
    // Not an alert: the seconds change inside it, and each change would be read. Its title alone is announced.
    <Note
      tone="warning"
      announce={false}
      title={
        <span role="status">
          {actions.length > 1
            ? tr(`${actions.length} azioni aspettano un nuovo tentativo`, `${actions.length} actions wait for another attempt`)
            : tr('Un’azione aspetta un nuovo tentativo', 'One action waits for another attempt')}
        </span>
      }
    >
      <Column>
        {reasons.map((reason) => <Text key={reason} as="p">{reason}</Text>)}
        <Column as="ul">
          {actions.map((action) => {
            const name = `${undoLabel(action)}: ${subjectOf(action)}`;
            const seconds = retrySeconds(action, now);
            const trying = action.status === 'committing';
            return (
              <Cluster key={action.id} as="li">
                <Cell grow>
                  <Text as="p" truncate title={name}>{name}</Text>
                  <Text as="p" variant="note">
                    {trying || !seconds
                      ? tr('nuovo tentativo in corso…', 'retrying now…')
                      : tr(`nuovo tentativo tra ${seconds}s`, `next attempt in ${seconds}s`)}
                  </Text>
                </Cell>
                <Button
                  variant="secondary"
                  disabled={trying}
                  disabledReason={trying ? tr('Tentativo in corso: non si può rinunciare ora', 'Attempt in progress: cannot give up right now') : undefined}
                  aria-label={`${tr('Rinuncia', 'Give up')}: ${name}`}
                  onClick={() => onGiveUp(action)}
                >
                  {tr('Rinuncia', 'Give up')}
                </Button>
              </Cluster>
            );
          })}
        </Column>
      </Column>
    </Note>
  );
}
