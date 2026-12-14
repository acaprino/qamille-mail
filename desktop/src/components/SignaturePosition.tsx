import { tr } from '../lib/i18n';
import { FieldRow } from '../ui/Field';
import Select from '../ui/Select';

export function positionLabel(afterQuote: boolean): string {
  return afterQuote
    ? tr('In fondo alla conversazione', 'At the end of the conversation')
    : tr('Dopo il mio testo', 'After my text');
}

export default function SignaturePosition({ afterQuote, disabled, onChange }: {
  afterQuote: boolean;
  disabled?: boolean;
  onChange: (afterQuote: boolean) => void;
}) {
  const label = tr('Posizione della firma', 'Signature position');
  return (
    <FieldRow layout="fill" label={label}>
      <Select
        aria-label={label}
        value={afterQuote ? 'end' : 'body'}
        items={[{ value: 'body', label: positionLabel(false) }, { value: 'end', label: positionLabel(true) }]}
        disabled={disabled}
        onChange={(value) => onChange(value === 'end')}
      />
    </FieldRow>
  );
}
