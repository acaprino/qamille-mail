// The app's notices, in Sigrid's column. `notify(message, error, actions)` raises one: a status for outcomes that goes by
// itself (10 s, and it waits while the pointer or focus is on it), an error that stays until it is closed. A notice may
// carry up to two actions, buttons inside it: a click runs the action and closes the notice. A notice with the same words
// and kind as one on screen is not added again. One with the topic of a notice on screen (lib/notice-topic.ts) is held
// until the person closes that one. The column holds up to ten, the newest at the bottom; more push the oldest out. The region's
// name and the words come from Sigrid's words (its Italian and English, in SigridRoot), so `Toaster` takes no labels.
// Drawn by Sigrid's Toasts (Ark's toast).
import { Component, useSyncExternalStore } from 'react';
import { Toasts, type ToastItem } from '@acaprino/sigrid/components';
import { tr } from '../lib/i18n';
import { retireNotice, settleNotices, type NoticeTopic } from '../lib/notice-topic';

/** A button in a notice, such as Open after a file was saved. Whatever it does is a convenience. */
export type NoticeAction = { label: string; run: () => void };

/** How long a status stays: Sigrid has one time for all (R8 of the plan's asks); an error never counts down. */
const STATUS_MS = 10000;
/** More do not fit beside the message and the close button. */
const MAX_ACTIONS = 2;

type Notice = ToastItem & { topic?: NoticeTopic };

let notices: Notice[] = [];
let held: Notice[] = [];
let counter = 0;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((listener) => listener());
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

function settle(shown: Notice[], waiting: Notice[]) {
  ({ shown: notices, held } = settleNotices(shown, waiting));
  emit();
}

function dismiss(id: string) {
  if (![...notices, ...held].some((notice) => notice.id === id)) return;
  settle(notices.filter((notice) => notice.id !== id), held.filter((notice) => notice.id !== id));
}

export function notify(message: string, error = false, actions: NoticeAction[] = [], topic?: NoticeTopic) {
  // The same words already on screen say nothing new: a repeated failure must not stack copies over the mail.
  if ([...notices, ...held].some((notice) => notice.text === message && (notice.kind === 'error') === error)) return;
  const id = `notice-${++counter}`;
  const shown = actions.slice(0, MAX_ACTIONS);
  const item: Notice = {
    id,
    text: message,
    topic,
    ...(error ? { kind: 'error' as const } : {}),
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
  settle(notices, [...held, item]);
  // The caller can retire its own status as soon as the user starts the next action.
  return () => {
    const left = retireNotice(notices, held, id);
    settle(left.shown, left.held);
  };
}

// If measuring the column fails, keep the rest of the window alive. Present the newest
// notice on its own until it is dismissed, then the next. The store still owns every action.
class NoticeBoundary extends Component<{ items: ToastItem[] }, { single: boolean }> {
  state = { single: false };
  static getDerivedStateFromError() { return { single: true }; }
  static getDerivedStateFromProps({ items }: { items: ToastItem[] }, { single }: { single: boolean }) {
    return single && !items.length ? { single: false } : null;
  }
  componentDidCatch() {
    console.warn('Qamille: showing notices one at a time after a layout error');
  }
  render() {
    const { items } = this.props;
    if (this.state.single) {
      return <Toasts key={items.at(-1)?.id} items={items.slice(-1)} animated={false} durationMs={STATUS_MS} onDismiss={dismiss} />;
    }
    // Keep persistent alerts stationary while a dialog opens above the page.
    const alert = items.some((item) => item.kind === 'error');
    return <Toasts items={items} animated={alert ? false : undefined} durationMs={STATUS_MS} onDismiss={dismiss} />;
  }
}

// The words are Sigrid's (WordsProvider in SigridRoot): the props are kept so the callers need not change.
export default function Toaster(_props: { label?: string; closeLabel?: string }) {
  const items = useSyncExternalStore(subscribe, () => notices);
  return <NoticeBoundary items={items} />;
}
