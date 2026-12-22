// Sigrid supplies both the checkbox and its label. An unlabelled box receives the name from its caller.
import type { ReactNode } from 'react';
import { Checkbox as SigridCheckbox } from '@acaprino/sigrid/primitives';

export type CheckboxProps = {
  /** Given by Sigrid's `FieldRow`, whose label then names the box too. */
  id?: string;
  checked: boolean;
  indeterminate?: boolean;
  disabled?: boolean;
  animated?: boolean;
  'aria-label'?: string;
  onChange?: (checked: boolean) => void;
  children?: ReactNode;
  color?: string;
  tabIndex?: number;
};

export default function Checkbox({ id, checked, indeterminate = false, disabled = false, animated, 'aria-label': ariaLabel, onChange, children, color, tabIndex }: CheckboxProps) {
  return (
    <SigridCheckbox
      id={id}
      checked={indeterminate ? 'indeterminate' : checked}
      disabled={disabled}
      animated={animated}
      aria-label={ariaLabel}
      label={children}
      color={color}
      {...(tabIndex !== undefined ? { tabIndex } : {})}
      onCheckedChange={(next) => onChange?.(next === true)}
    />
  );
}
