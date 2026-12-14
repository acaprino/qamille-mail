// The app's button, drawn by Sigrid's Button. `variant` says the role: `primary` (the action; with the class `danger`, the
// action that destroys, Sigrid's destructive), `secondary`, `icon` (a quiet icon-only button) and `text` (a quiet text
// button). `className` adds page-level classes and `ref` hands out the DOM node. `tip` (with an optional `shortcut`)
// makes the button the trigger of a Tooltip: a hint, never the name, so an icon button still needs its aria-label.
// `inline` is Sigrid's inline size: no padding and no control height, and the button gives way in its row, so a
// `Text truncate` in it is cut (a way back named by a long name).
// The old names of the variants stay on the node (`primary`, `secondary`, `icon-button`, `text-button`): the pages'
// own rules place buttons by them. Sigrid's Button is `type="button"` unless told otherwise, so a button that sends
// a form says `type="submit"`.
import type { ButtonHTMLAttributes, ReactNode, Ref } from 'react';
import { Button as SigridButton } from '@acaprino/sigrid/primitives';
import { cn } from './cn';
import Tooltip from '../ui/Tooltip';

export type ButtonVariant = 'primary' | 'secondary' | 'icon' | 'text';

const NAMES: Record<ButtonVariant, string> = {
  primary: 'primary',
  secondary: 'secondary',
  icon: 'icon-button',
  text: 'text-button',
};

export type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant: ButtonVariant;
  tip?: string;
  shortcut?: string;
  loading?: boolean;
  loadingText?: ReactNode;
  /** Why it cannot be pressed now (Sigrid's `disabledReason`): with `disabled`, it stays in the Tab order and says it. */
  disabledReason?: string;
  inline?: boolean;
  ref?: Ref<HTMLButtonElement>;
};

export default function Button({ variant, className, tip, shortcut, inline = false, ref, children, ...rest }: ButtonProps) {
  const danger = /(?:^|\s)danger(?:\s|$)/.test(className ?? '');
  // A secondary action is Sigrid's outline: a hairline and no fill (R3: one solid action, the others outline or ghost).
  // The grey fill of Sigrid's `secondary` read as a dated tile beside the bare actions.
  const look = variant === 'primary' ? (danger ? 'destructive' : 'default') : variant === 'secondary' ? 'outline' : 'ghost';
  const button = (
    <SigridButton
      ref={ref}
      variant={look}
      size={variant === 'icon' ? 'icon' : inline ? 'inline' : 'default'}
      className={cn(NAMES[variant], variant === 'text' && danger && 'text-destructive', className)}
      {...rest}
    >
      {children}
    </SigridButton>
  );
  return tip ? (
    <Tooltip text={tip} shortcut={shortcut}>
      {button}
    </Tooltip>
  ) : (
    button
  );
}
