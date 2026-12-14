// The name this computer gets in the account's list of devices: one line with the name and «Change», the
// field only when asked for. Almost nobody changes it, so it does not stand among the sign-in fields.
import { useState } from 'react';
import Button from '../../ui/Button';
import { FormField } from '../../ui/Field';
import { Cluster, Text } from '../../ui/Layout';
import { tr } from '../../lib/i18n';
import { Input } from '../../ui/Input';

export default function DeviceName({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const [editing, setEditing] = useState(false);
  if (editing)
    return (
      <FormField label={tr('Nome di questo dispositivo', 'Name of this device')}>
        <Input value={value} autoFocus onChange={(e) => onChange(e.currentTarget.value)} />
      </FormField>
    );
  return (
    <Cluster justify="between" gap="sm" wrap={false}>
      <Text variant="muted" truncate>
        {tr('Questo computer:', 'This computer:')} <Text variant="strong">{value}</Text>
      </Text>
      <Button variant="text" type="button" onClick={() => setEditing(true)}>
        {tr('Cambia', 'Change')}
      </Button>
    </Cluster>
  );
}
