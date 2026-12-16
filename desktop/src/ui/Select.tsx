// A choice from a short list, drawn by Sigrid's Select (Base UI's select): a button, as high as a control, that shows the
// chosen item's label, and a list that opens under it. Keyboard: Enter, Space or the arrows open it; arrows move, Enter
// chooses, Escape closes and the focus stays on the button; typing a letter jumps to the item that starts with it.
// `label` is the visible label and the button's name, and the open list carries it too; without it pass `aria-label`, or put it
// in Sigrid's `FieldRow`, which names it and links its help (`id`, `aria-describedby`). `onChange` is told the new value
// ('' = nothing chosen). `className` goes on the button. The native form uses Sigrid’s required flag.
import { useId, type ReactNode } from 'react';
import { Select as SigridSelect } from '@acaprino/sigrid/primitives';
import { cn } from './cn';

export { SearchableSelect } from '@acaprino/sigrid/components';

/** Sigrid shows the mark in the trigger and the list, the description only in the list. */
export type SelectItem = { value: string; label: string; mark?: ReactNode; description?: string };

export type SelectProps = {
  id?: string;
  value: string;
  onChange?: (value: string) => void;
  items: SelectItem[];
  label?: string;
  /** Shown, muted, while `value` is '' (nothing chosen yet). */
  placeholder?: string;
  'aria-label'?: string;
  'aria-describedby'?: string;
  'aria-required'?: 'true' | 'false' | boolean;
  'aria-invalid'?: 'true' | 'false' | boolean;
  disabled?: boolean;
  /** Sigrid's weight of the field: `soft` (a light fill, no border) where the choice is not part of a form. */
  variant?: 'outline' | 'soft' | 'quiet';
  size?: 'sm' | 'default';
  edge?: 'start' | 'end' | 'both';
  className?: string;
};

export default function Select({ id: controlId, value, onChange, items, label, placeholder, 'aria-label': ariaLabel, 'aria-describedby': describedBy, 'aria-required': ariaRequired, 'aria-invalid': ariaInvalid, disabled = false, variant, size, edge, className }: SelectProps) {
  const generatedId = useId();
  const id = controlId ?? generatedId;
  const select = (
    <SigridSelect
      id={id}
      options={items.map(({ value, label, description }) => ({ value, label, description }))}
      renderMark={(option) => items.find((item) => item.value === option.value)?.mark}
      value={value}
      onValueChange={(next) => onChange?.(next)}
      aria-label={label ?? ariaLabel}
      aria-describedby={describedBy}
      aria-invalid={ariaInvalid}
      required={ariaRequired === true || ariaRequired === 'true'}
      placeholder={placeholder}
      disabled={disabled}
      variant={variant}
      size={size}
      edge={edge}
      className={label ? undefined : className}
    />
  );
  if (!label) return select;
  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      <label htmlFor={id} className="text-sm font-medium text-ink">
        {label}
      </label>
      {select}
    </div>
  );
}
