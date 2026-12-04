// Sigrid supplies both the checkbox and its label. An unlabelled box receives the name from its caller.
import type { ReactNode } from 'react';
import { Checkbox as SigridCheckbox } from '@acaprino/sigrid/primitives';

export type CheckboxProps = {
  checked: boolean;
  indeterminate?: boolean;
  disabled?: boolean;
  'aria-label'?: string;
  onChange?: (checked: boolean) => void;
  children?: ReactNode;
  /** The class of the box (the app's rows place it by their own rules). */
  className?: string;
  color?: string;
  tabIndex?: number;
};

export default function Checkbox({ checked, indeterminate = false, disabled = false, 'aria-label': ariaLabel, onChange, children, className, color, tabIndex }: CheckboxProps) {
  return (
    <SigridCheckbox
      checked={indeterminate ? 'indeterminate' : checked}
      disabled={disabled}
      aria-label={ariaLabel}
      label={children}
      className={className}
      color={color}
      {...(tabIndex !== undefined ? { tabIndex } : {})}
      onCheckedChange={(next) => onChange?.(next === true)}
    />
  );
}
