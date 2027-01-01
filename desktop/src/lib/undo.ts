import { tr } from './i18n';
import type { UndoAction } from './types';
import { mailActionLabels } from './undo-labels';
import { listedActions, mayHaveLeft } from './undo-notices';

export function undoLabel(action: UndoAction): string {
  const op = action.operation;
  if (op.kind === 'send_draft') return tr('Invio del messaggio', 'Sending message');
  if (op.kind === 'discard_draft') return tr('Bozza eliminata', 'Draft discarded');
  if (op.kind === 'schedule_draft') return tr('Messaggio programmato', 'Message scheduled');
  const label = mailActionLabels[op.action];
  return label ? tr(label[0], label[1]) : tr('Messaggio aggiornato', 'Message updated');
}

/** The longest subject a notice says whole: two lines at most, so the pile fits in the room the composer makes for it. */
const SUBJECT_MAX = 40;

/** The words of a notice: the action and its message, or the number of the messages that had it. */
export function noticeText(actions: UndoAction[]): string {
  const [action] = actions;
  if (actions.length > 1) return `${undoLabel(action)}: ${tr(`${actions.length} messaggi`, `${actions.length} messages`)}`;
  const subject = [...(action.subject.trim() || tr('Messaggio senza oggetto', 'Untitled message'))];
  return `${undoLabel(action)}: ${subject.length > SUBJECT_MAX ? `${subject.slice(0, SUBJECT_MAX - 1).join('').trimEnd()}…` : subject.join('')}`;
}

/** What a notice of several messages lists when it is opened: each action with its subject, newest first. */
export function noticeDetails(actions: UndoAction[]): { action: UndoAction; text: string }[] {
  return listedActions(actions).map((action) => ({ action, text: action.subject.trim() || tr('Messaggio senza oggetto', 'Untitled message') }));
}

/** The title of an action that did not go through. */
export function failedLabel(action: UndoAction): string {
  if (mayHaveLeft(action)) {
    return tr('Invio da verificare', 'Check whether this message was sent');
  }
  return tr(`Impossibile confermare: ${undoLabel(action)}`, `Could not confirm: ${undoLabel(action)}`);
}
