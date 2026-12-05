// An on/off switch with its label: the children are the label, and a click anywhere on the row toggles it. For settings
// that apply at once; `checked` is controlled and `onChange` is told the new value. Drawn by Sigrid's Switch (Ark's
// switch: a hidden `role="switch"` checkbox in a label); without a visible label the name is the `aria-label`. In Sigrid's
// `FieldRow` the row's label names it and its help describes it (`id`, `aria-describedby`).
import type { ReactNode } from 'react';
import { Switch as SigridSwitch } from '@acaprino/sigrid/primitives';

export type SwitchProps = {
  id?: string;
  checked: boolean;
  disabled?: boolean;
  onChange?: (checked: boolean) => void;
  'aria-label'?: string;
  'aria-describedby'?: string;
  children?: ReactNode;
};

export default function Switch({ id, checked, disabled = false, onChange, 'aria-label': ariaLabel, 'aria-describedby': describedBy, children }: SwitchProps) {
  return (
    <SigridSwitch id={id} checked={checked} disabled={disabled} onCheckedChange={(next) => onChange?.(next)} aria-label={ariaLabel} aria-describedby={describedBy}>
      {children}
    </SigridSwitch>
  );
}
