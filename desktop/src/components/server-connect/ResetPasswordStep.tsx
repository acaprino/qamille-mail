// «Forgot password?» (access wave 3, spec A10), in both editions when the server offers it:
// email → a code by mail (the same answer whether the email has an account or not) → code and new
// password → back to «Sign in» with the email filled in. Every device of the account is signed out.
import { useState } from 'react';
import Button from '../../ui/Button';
import { FormField } from '../../ui/Field';
import { Cluster, Column, Heading, Text } from '../../ui/Layout';
import Note from '../../ui/Note';
import { call, errorText } from '../../lib/api';
import { tr } from '../../lib/i18n';
import { Input } from '../../ui/Input';

export type ResetPasswordStepProps = {
  url: string;
  onDone: (email: string) => void;
  onBack: () => void;
};

export default function ResetPasswordStep({ url, onDone, onBack }: ResetPasswordStepProps) {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function run(work: () => Promise<void>) {
    setBusy(true);
    setError('');
    try {
      await work();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Column as="section" gap="md" aria-label={tr('Password dimenticata', 'Forgot password')}>
      <Heading level={3} size="small">{tr('Password dimenticata', 'Forgot password')}</Heading>
      <FormField label={tr('Email', 'Email')}>
        <Input type="email" value={email} autoComplete="email" disabled={sent} onChange={(e) => setEmail(e.currentTarget.value)} />
      </FormField>
      {!sent ? (
        <Cluster>
          <Button
            variant="primary"
            disabled={busy || !email.includes('@')}
            onClick={() =>
              void run(async () => {
                await call('server_reset_start', { url, email });
                setSent(true);
              })
            }
          >
            {tr('Mandami il codice', 'Send me the code')}
          </Button>
          <Button variant="text" onClick={onBack}>
            {tr('Indietro', 'Back')}
          </Button>
        </Cluster>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void run(async () => {
              await call('server_reset_confirm', { url, email, code, newPassword: password });
              setPassword('');
              onDone(email);
            });
          }}
        >
          <Column gap="md">
            <Text as="p" variant="muted" role="status">
              {tr("Se l'email è di un account, ti ho scritto un codice.", 'If the email belongs to an account, I sent you a code.')}
            </Text>
            <FormField label={tr('Codice', 'Code')}>
              <Input value={code} autoComplete="one-time-code" onChange={(e) => setCode(e.currentTarget.value)} />
            </FormField>
            <FormField label={tr('Nuova password', 'New password')}>
              <Input type="password" value={password} autoComplete="new-password" onChange={(e) => setPassword(e.currentTarget.value)} />
            </FormField>
            <Text as="p" variant="muted">
              {tr('Tutti i dispositivi dell’account verranno scollegati.', 'Every device of the account will be signed out.')}
            </Text>
            <Cluster>
              <Button variant="primary" type="submit" disabled={busy || !code.trim() || password.length < 10}>
                {tr('Imposta la nuova password', 'Set the new password')}
              </Button>
              <Button variant="text" type="button" onClick={onBack}>
                {tr('Indietro', 'Back')}
              </Button>
            </Cluster>
          </Column>
        </form>
      )}
      {error && <Note tone="error" title={error} />}
    </Column>
  );
}
