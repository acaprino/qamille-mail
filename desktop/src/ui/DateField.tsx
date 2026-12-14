// A date field: a button with the date written the way `locale` writes it, and a calendar it opens (Sigrid's DateField, on
// Ark's date picker). `value` is the string 'YYYY-MM-DD', or '' for no date; it is the only thing that crosses the
// boundary. The date is chosen in the calendar, not typed (R6 of the plan's asks). `clearable` puts a quiet button beside
// the field that takes the date away, for a date that is optional. The name for screen readers is the `aria-label`, as a
// label the field is tied to. The calendar's words are Sigrid's (its Italian and English, in SigridRoot): `translations` is kept so the callers
// need not change, and is not read.
import { Button } from '@acaprino/sigrid/primitives';
export { DateRangeField } from '@acaprino/sigrid/components';
import { DateField as SigridDateField, type DateFieldProps as SigridDateProps } from '@acaprino/sigrid/components';
import Icon from '../ui/Icon';
import { tr } from '../lib/i18n';

export type DateFieldProps = Pick<SigridDateProps, 'id' | 'aria-label' | 'aria-labelledby' | 'aria-describedby' | 'aria-invalid' | 'required'> & {
  value: string;
  onChange?: (value: string) => void;
  min?: string;
  max?: string;
  locale?: string;
  disabled?: boolean;
  /** An optional date: a button beside the field takes it away. */
  clearable?: boolean;
  /** Not read: the words are Sigrid's. */
  translations?: unknown;
};

export default function DateField({ value, onChange, locale = 'en-US', disabled = false, clearable = false, translations: _translations, ...trigger }: DateFieldProps) {
  const field = <SigridDateField {...trigger} value={value || null} onChange={(next) => onChange?.(next ?? '')} locale={locale} disabled={disabled} />;
  if (!clearable || !value) return field;
  return (
    <span className="date-field-row">
      {field}
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label={tr('Togli la data', 'Remove the date')}
          disabled={disabled}
          onClick={() => onChange?.('')}
        >
          <Icon name="close" size={14} />
        </Button>
    </span>
  );
}
