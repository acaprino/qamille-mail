// A command menu anchored to its button, drawn by Sigrid's DropdownMenu (Base UI's menu): role menu with menu items, so the
// arrows move between the items, Home and End go to the ends, a letter jumps to the item that starts with it, and Enter
// or a click chooses. Esc and a choice close it and give the focus back to the trigger. `trigger` is the one button
// element, `label` is the menu's accessible name, `items` are the commands in order: a separator goes between two groups,
// and the destructive items go last, after a separator of their own. `tip` gives an icon-only trigger its hint.
// `onOpenChange` tells the caller when it opens and closes, and `open={false}` closes it. An item with `items` opens them
// as a submenu (Sigrid's DropdownMenuSub: the right arrow or the pointer opens it, the left arrow closes it). A filter, a
// picker or a small form is not a menu: that stays a Popover.
import { Fragment, cloneElement, useCallback, useEffect, useRef, useState, type ReactElement, type Ref } from 'react';
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from '@acaprino/sigrid/primitives';
import Icon from '../ui/Icon';

export type MenuItem = {
  value: string;
  label: string;
  /** What choosing it does; an item with `items` has none of its own. */
  onSelect?: () => void;
  /** Deleting and the like: the item goes last, after a separator. */
  destructive?: boolean;
  disabled?: boolean;
  /** A shortcut the app really has: shown at the end of the item, announced as aria-keyshortcuts. */
  shortcut?: string;
  /** An Icon name, drawn at 15px before the label. */
  icon?: string;
  /** Items of one group stay together: a separator goes between two groups. */
  group?: string;
  /** Makes the item a switch (menuitemcheckbox), with its check mark in place of an icon. */
  checked?: boolean;
  /** A hint on the item, such as why it is disabled. */
  title?: string;
  /** A short text at the end of the item that is not a key, such as when a preset lands («Thu 9:00»). */
  hint?: string;
  /** The item opens these as a submenu instead of running a command. */
  items?: MenuItem[];
};

export type MenuProps = {
  trigger: ReactElement<{ ref?: Ref<HTMLElement> }>;
  label: string;
  items: MenuItem[];
  tip?: string;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
};

export default function Menu({ trigger, label, items, tip, open, onOpenChange }: MenuProps) {
  const [own, setOwn] = useState(false);
  // The trigger keeps the id Sigrid gives it: Ark finds it by that id to place the menu and to give the focus back on
  // Esc. The menu reaches it by a ref, kept beside the caller's own.
  const button = useRef<HTMLElement | null>(null);
  const callerRef = trigger.props.ref;
  const setButton = useCallback(
    (node: HTMLElement | null) => {
      button.current = node;
      if (typeof callerRef === 'function') callerRef(node);
      else if (callerRef) callerRef.current = node;
    },
    [callerRef],
  );
  // The caller closes it (the reader, when the message changes): only a change of `open` is an order; the menu's own
  // state answers in onOpenChange.
  useEffect(() => {
    if (open !== undefined) setOwn(open);
  }, [open]);
  function choose(item: MenuItem) {
    // The focus is back on the trigger before the command runs: a Modal or a SidePanel the command opens remembers the
    // trigger, and gives the focus back to it when it closes.
    button.current?.focus({ preventScroll: true });
    item.onSelect?.();
  }
  // The hint is the trigger's own (`hint`): Sigrid gives the tooltip and the menu one id on the button. A Tooltip
  // around the trigger would write its id over the menu's, and the menu would lose its button (the focus on Esc).
  const anchored = (
    <DropdownMenuTrigger asChild hint={tip}>
      {cloneElement(trigger, { ref: setButton })}
    </DropdownMenuTrigger>
  );
  return (
    <DropdownMenu
      open={own}
      onOpenChange={(next) => {
        setOwn(next);
        onOpenChange?.(next);
      }}
    >
      {anchored}
      {/* After a choice made with the pointer too, the focus goes back to the menu's button (`finalFocus`), as after Enter. */}
      <DropdownMenuContent aria-label={label} align="end" side="bottom" sideOffset={4} finalFocus={button}>
        <Entries items={items} choose={choose} />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** The items of a menu or a submenu, a separator between two groups, the destructive ones last. */
function Entries({ items, choose }: { items: MenuItem[]; choose: (item: MenuItem) => void }) {
  const regular = items.filter((item) => !item.destructive);
  const destructive = items.filter((item) => item.destructive);
  return (
    <>
      {regular.map((item, index) => (
        <Fragment key={item.value}>
          {index > 0 && item.group !== regular[index - 1]?.group && <DropdownMenuSeparator />}
          <Entry item={item} choose={choose} />
        </Fragment>
      ))}
      {regular.length > 0 && destructive.length > 0 && <DropdownMenuSeparator />}
      {destructive.map((item) => (
        <Entry key={item.value} item={item} choose={choose} />
      ))}
    </>
  );
}

/** One item: a menu item, a menu item checkbox when it has a `checked` state, or a submenu when it has `items`. */
function Entry({ item, choose }: { item: MenuItem; choose: (item: MenuItem) => void }) {
  // Sigrid draws the check mark of a switch itself, in the room kept at its start.
  const mark = item.checked === undefined ? item.icon : undefined;
  if (item.items)
    return (
      <DropdownMenuSub>
        <DropdownMenuSubTrigger disabled={item.disabled} title={item.title}>
          {mark && <Icon name={mark} size={15} />}
          <span>{item.label}</span>
        </DropdownMenuSubTrigger>
        <DropdownMenuSubContent aria-label={item.label}>
          <Entries items={item.items} choose={choose} />
        </DropdownMenuSubContent>
      </DropdownMenuSub>
    );
  const inside = (
    <>
      {mark && <Icon name={mark} size={15} />}
      <span>{item.label}</span>
      {item.shortcut && <DropdownMenuShortcut aria-hidden="true">{item.shortcut}</DropdownMenuShortcut>}
      {!item.shortcut && item.hint && <DropdownMenuShortcut>{item.hint}</DropdownMenuShortcut>}
    </>
  );
  const common = { disabled: item.disabled, title: item.title, 'aria-keyshortcuts': item.shortcut };
  return item.checked === undefined ? (
    <DropdownMenuItem {...common} variant={item.destructive ? 'destructive' : 'default'} onSelect={() => choose(item)}>
      {inside}
    </DropdownMenuItem>
  ) : (
    <DropdownMenuCheckboxItem {...common} checked={item.checked} closeOnSelect onCheckedChange={() => choose(item)}>
      {inside}
    </DropdownMenuCheckboxItem>
  );
}
