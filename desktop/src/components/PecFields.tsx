// The fields of a certified mailbox (PEC): a new one, or one already here whose password is given again, since providers
// make them expire. The provider is chosen, never guessed from the address.
import { FormField } from '../ui/Field';
import { Input } from '../ui/Input';
import { Column } from '../ui/Layout';
import Select from '../ui/Select';
import { tr } from '../lib/i18n';
import { OTHER_PROVIDER, PEC_PROVIDERS, passwordHelp, providerHelp, usernameHelp, type PecForm } from '../lib/pec';

export type PecFieldsProps = {
  form: PecForm;
  onChange: (form: PecForm) => void;
  /** The mailbox is already here: its address stays, and the focus starts on the password. */
  renewing: boolean;
};

export default function PecFields({ form, onChange, renewing }: PecFieldsProps) {
  const set = (change: Partial<PecForm>) => onChange({ ...form, ...change });
  return (
    <Column gap="md">
      <FormField label={tr('Gestore', 'Provider')} help={providerHelp(form.provider)}>
        <Select
          value={form.provider}
          items={[
            ...PEC_PROVIDERS.map((item) => ({ value: item.id, label: item.name })),
            { value: OTHER_PROVIDER, label: tr('Altro gestore', 'Another provider') },
          ]}
          onChange={(provider) => set({ provider })}
        />
      </FormField>
      <FormField label={tr('Indirizzo PEC', 'PEC address')} required>
        <Input type="email" value={form.email} onChange={(e) => set({ email: e.currentTarget.value })} disabled={renewing} />
      </FormField>
      <FormField label={tr('Nome utente', 'User name')} help={usernameHelp(form.provider)}>
        <Input value={form.username} onChange={(e) => set({ username: e.currentTarget.value })} autoComplete="off" />
      </FormField>
      <FormField label="Password" help={passwordHelp(form.provider)} required>
        <Input type="password" autoFocus={renewing} value={form.password} onChange={(e) => set({ password: e.currentTarget.value })} autoComplete="off" />
      </FormField>
      {form.provider === OTHER_PROVIDER && (
        <>
          <FormField label={tr('Server della posta in arrivo (IMAP)', 'Incoming mail server (IMAP)')} required>
            <Input value={form.imapHost} onChange={(e) => set({ imapHost: e.currentTarget.value })} autoComplete="off" />
          </FormField>
          <FormField label={tr('Porta IMAP', 'IMAP port')} required>
            <Input value={form.imapPort} onChange={(e) => set({ imapPort: e.currentTarget.value })} inputMode="numeric" />
          </FormField>
          <FormField label={tr('Server della posta in uscita (SMTP)', 'Outgoing mail server (SMTP)')} required>
            <Input value={form.smtpHost} onChange={(e) => set({ smtpHost: e.currentTarget.value })} autoComplete="off" />
          </FormField>
          <FormField label={tr('Porta SMTP', 'SMTP port')} required>
            <Input value={form.smtpPort} onChange={(e) => set({ smtpPort: e.currentTarget.value })} inputMode="numeric" />
          </FormField>
        </>
      )}
      <FormField label={tr('Nome dell’account', 'Account name')} help={tr('Facoltativo: è il nome che vedi in Qamille.', 'Optional: the name you see in Qamille.')}>
        <Input value={form.name} onChange={(e) => set({ name: e.currentTarget.value })} />
      </FormField>
    </Column>
  );
}
