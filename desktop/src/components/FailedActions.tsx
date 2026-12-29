// The sends and the actions that did not go through, until the person dismisses them. They stand in the page, above what it
// shows and above an open composer: nothing is under them, while a notice that counts down floats (`UndoStack`).
import Button from '../ui/Button';
import { Column, ScrollArea, Text } from '../ui/Layout';
import Note from '../ui/Note';
import { backendText, tr } from '../lib/i18n';
import { failedLabel } from '../lib/undo';
import type { UndoAction } from '../lib/types';

export type FailedActionsProps = {
  actions: UndoAction[];
  dismiss: (id: number) => Promise<void>;
  /** The button that dismissed them is gone, with the focus it had. */
  onDismissed: () => void;
};

export default function FailedActions({ actions, dismiss, onDismissed }: FailedActionsProps) {
  const failed = actions.filter((action) => action.status === 'failed');
  if (!failed.length) return null;
  const [first] = failed;
  // Every close of the app with work in flight leaves some: from two on they are one notice, dismissed at once.
  const several = failed.length > 1;
  const why = first.error ? backendText(first.error) : null;
  const dismissAll = () => void Promise.all(failed.map((action) => dismiss(action.id))).then(onDismissed);
  return (
    <Column pad="sm">
      <ScrollArea bounded aria-label={tr('Azioni non riuscite', 'Failed actions')}>
        {/* The key draws it anew: a screen reader announces an alert that appears, not one whose words change. */}
        <Note
          key={several ? 'several' : first.id}
          tone="error"
          title={several ? tr(`${failed.length} azioni non confermate`, `${failed.length} actions not confirmed`) : failedLabel(first)}
          actions={
            several ? (
              <Button variant="secondary" onClick={dismissAll}>{tr('Ignora tutte', 'Dismiss all')}</Button>
            ) : (
              <Button variant="secondary" aria-label={tr('Ignora l’azione non riuscita', 'Dismiss failed action')} onClick={dismissAll}>
                {tr('Ignora', 'Dismiss')}
              </Button>
            )
          }
        >
          {!several && <Text as="p" variant="soft" truncate>{first.subject || tr('Messaggio senza oggetto', 'Untitled message')}</Text>}
          {why && <Text as="p">{why}</Text>}
        </Note>
      </ScrollArea>
    </Column>
  );
}
