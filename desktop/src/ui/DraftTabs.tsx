// The strip of open drafts under the composer: a tab for each draft (the pencil of a draft, the title, a dot while it
// has changes not saved or a save that failed) with the cross that closes it, then the arrows of a row too long. It has
// no `+`: a new message starts from the title bar's button.
// Drawn by Sigrid's `DocumentTabs`, joined to the panel above it (`edge="top"`, `surface="raised"`): the tab of the
// open draft hangs from the composer as one piece with it, and the others are quiet text on the ground. `flush` says
// whether the composer starts where that tab does (its side then drops straight from the composer's side). Activation is
// manual: the arrows, Home and End move the focus, Enter or Space picks. `onPick` hears a pick of another tab,
// `onReselect` a press on the open one, which the composer uses to minimize it. A tab closes with its cross, a middle
// press or Delete.
import type { ComponentPropsWithoutRef } from 'react';
import { DocumentTab, DocumentTabs } from '@acaprino/sigrid/layout';
import Icon from './Icon';

export type DraftTab = {
  value: string;
  label: string;
  /** Changes not saved yet (`accent`), a save that failed or a question before the send (`danger`). */
  tone?: 'accent' | 'danger' | undefined;
  closeLabel: string;
  closeDisabled: boolean;
  onClose: () => void;
  /** The caller's own attributes on the tab (`aria-expanded`, a `title`). */
  props?: Omit<ComponentPropsWithoutRef<'button'>, 'value' | 'disabled' | 'className' | 'children' | 'type' | 'role' | 'color'>;
};

export type DraftTabsProps = {
  /** The draft whose composer is open; `null` when all are minimized. */
  value: string | null;
  items: DraftTab[];
  'aria-label': string;
  ids: { trigger: (value: string) => string; content: (value: string) => string };
  /** The composer starts where the open draft's tab does. */
  flush: boolean;
  onPick: (value: string) => void;
  onReselect: (value: string) => void;
};

export default function DraftTabs({ value, items, 'aria-label': ariaLabel, ids, flush, onPick, onReselect }: DraftTabsProps) {
  return (
    <DocumentTabs
      aria-label={ariaLabel}
      value={value}
      onValueChange={onPick}
      onReselect={onReselect}
      activation="manual"
      ids={ids}
      appearance="attached"
      edge="top"
      surface="raised"
      flush={flush ? 'chosen' : 'none'}
    >
      {items.map((item) => (
        <DocumentTab
          key={item.value}
          value={item.value}
          icon={<Icon name="edit" size={16} />}
          tone={item.tone}
          closeLabel={item.closeLabel}
          closeDisabled={item.closeDisabled}
          onClose={item.onClose}
          {...item.props}
        >
          {item.label}
        </DocumentTab>
      ))}
    </DocumentTabs>
  );
}
