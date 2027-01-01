// The app's notices, in Sigrid's pile: the newest in front, the others behind it, listed while the pointer rests on them
// or from their count. `notify(message, error, actions)` raises one: a status for outcomes that goes by itself (10 s, and
// it waits while the pointer or focus is on it), an error that stays until it is closed. A notice may carry up to two
// actions, buttons inside it: a click runs the action and closes the notice. A notice with the same words and kind as one
// on screen is not added again, nor is one with the topic of a notice on screen (lib/notice-topic.ts): that one goes by
// itself, even for an error. The pile holds up to ten; more push the oldest out. In front of them all stand the actions
// that can still be taken back (`undo`): their time is the backend's and waits for nobody, so nothing may cover them.
// One that stands for several messages lists their subjects while the pointer rests on it, or from its arrow, and
// each line takes back its own message.
// The region's name and the words come from Sigrid's words (its Italian and English, in SigridRoot).
// Drawn by Sigrid's Toasts (Ark's toast).
import { Component, useSyncExternalStore } from 'react';
import { Toasts, type ToastItem } from '@acaprino/sigrid/components';
import { tr } from '../lib/i18n';
import { newNotice, type NoticeTopic } from '../lib/notice-topic';

/** A button in a notice, such as Open after a file was saved. Whatever it does is a convenience. */
export type NoticeAction = { label: string; run: () => void };

/** How long a status stays: Sigrid has one time for all (R8 of the plan's asks); an error never counts down. */
const STATUS_MS = 10000;
/** More do not fit beside the message and the close button. */
const MAX_ACTIONS = 2;

/** An action that can be taken back until `deadline` (as `Date.now()`). `onClose` is called at that moment too. */
export type UndoItem = { id: string; text: string; details: { id: string; text: string; onUndo: () => void }[]; deadline: number; onUndo: () => void; onClose: () => void };

type Notice = ToastItem & { topic?: NoticeTopic };

let notices: Notice[] = [];
let counter = 0;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((listener) => listener());
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

function show(next: Notice[]) {
  notices = next;
  emit();
}

function dismiss(id: string) {
  if (notices.some((notice) => notice.id === id)) show(notices.filter((notice) => notice.id !== id));
}

export function notify(message: string, error = false, actions: NoticeAction[] = [], topic?: NoticeTopic) {
  // A repeated failure must not stack copies over the mail.
  const said = newNotice(notices, message, error, topic);
  if (!said) return;
  const id = `notice-${++counter}`;
  const shown = actions.slice(0, MAX_ACTIONS);
  const item: Notice = {
    id,
    ...said,
    ...(shown.length
      ? {
          actions: [
            {
              label: tr('Azioni dell’avviso', 'Notice actions'),
              items: shown.map((action, index) => ({
                id: `${id}-${index}`,
                label: action.label,
                onClick: () => {
                  // The notice closes even when the action throws.
                  try {
                    action.run();
                  } finally {
                    dismiss(id);
                  }
                },
              })),
            },
          ],
        }
      : {}),
  };
  show([...notices, item]);
  // The caller can retire its own status as soon as the user starts the next action.
  return () => dismiss(id);
}

// If measuring the pile fails, keep the rest of the window alive. Present the newest
// notice on its own until it is dismissed, then the next. The store still owns every action.
class NoticeBoundary extends Component<{ items: ToastItem[]; onDismiss: (id: string) => void }, { single: boolean }> {
  state = { single: false };
  static getDerivedStateFromError() { return { single: true }; }
  static getDerivedStateFromProps({ items }: { items: ToastItem[] }, { single }: { single: boolean }) {
    return single && !items.length ? { single: false } : null;
  }
  componentDidCatch() {
    console.warn('Qamille: showing notices one at a time after a layout error');
  }
  render() {
    const { items, onDismiss } = this.props;
    if (this.state.single) {
      return <Toasts key={items.at(-1)?.id} items={items.slice(-1)} animated={false} durationMs={STATUS_MS} onDismiss={onDismiss} />;
    }
    // Keep persistent alerts stationary while a dialog opens above the page.
    const alert = items.some((item) => item.kind === 'error');
    return <Toasts items={items} variant="stack-up" animated={alert ? false : undefined} durationMs={STATUS_MS} onDismiss={onDismiss} />;
  }
}

export default function Toaster({ undo }: { undo: UndoItem[] }) {
  const said = useSyncExternalStore(subscribe, () => notices);
  const items: ToastItem[] = [...said, ...undo.map(({ id, text, details, deadline, onUndo }) => ({
    id,
    text,
    details: details.map((line) => ({ id: line.id, text: line.text, undo: { onClick: line.onUndo } })),
    deadline,
    undo: { onClick: onUndo },
  }))];
  const close = (id: string) => {
    const own = undo.find((item) => item.id === id);
    if (own) own.onClose();
    else dismiss(id);
  };
  return <NoticeBoundary items={items} onDismiss={close} />;
}
