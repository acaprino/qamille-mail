// The form that connects a certified mailbox (PEC), and the one that gives a new password to one already here: providers
// make them expire. The provider is chosen, never guessed from the address.
import { useEffect, useRef, useState } from 'react';
import Button from '../ui/Button';
import { FormField } from '../ui/Field';
import { Input } from '../ui/Input';
import { Cluster, Column, Text } from '../ui/Layout';
import Select from '../ui/Select';
import { call } from '../lib/api';
import { tr } from '../lib/i18n';
import { OTHER_PROVIDER, PEC_PROVIDERS, passwordHelp, providerOf, usernameHelp } from '../lib/pec';
import type { Account, MailboxConnection } from '../lib/types';

export type ConnectPecProps = {
  /** The mailbox to reconnect; absent for a new one. */
  account?: Account;
  disabled: boolean;
  /** Runs the connection with the page's own feedback; resolves to whether it worked. */
  run: (action: () => Promise<MailboxConnection>, message: string) => Promise<boolean>;
  connected: () => void;
};

export default function ConnectPec({ account, disabled, run, connected }: ConnectPecProps) {
  const [provider, setProvider] = useState(account ? providerOf(account) : PEC_PROVIDERS[0].id);
  const [name, setName] = useState(account?.name ?? '');
  const [email, setEmail] = useState(account?.email ?? '');
  const [username, setUsername] = useState(account && account.username !== account.email ? account.username ?? '' : '');
  const [password, setPassword] = useState('');
  const [imapHost, setImapHost] = useState(account?.imap_host ?? '');
  const [imapPort, setImapPort] = useState(String(account?.imap_port ?? 993));
  const [smtpHost, setSmtpHost] = useState(account?.smtp_host ?? '');
  const [smtpPort, setSmtpPort] = useState(String(account?.smtp_port ?? 465));
  const passwordInput = useRef<HTMLInputElement>(null);
  // Once, when the form opens: the account is a new object at every refresh of the workspace.
  const reconnecting = !!account;
  useEffect(() => {
    if (reconnecting) passwordInput.current?.focus();
  }, [reconnecting]);

  const servers = PEC_PROVIDERS.find((item) => item.id === provider)?.servers ?? {
    imapHost: imapHost.trim(), imapPort: Number(imapPort), smtpHost: smtpHost.trim(), smtpPort: Number(smtpPort),
  };
  const port = (value: number) => Number.isInteger(value) && value > 0 && value < 65536;
  const ready = !!email.trim() && !!password && !!servers.imapHost && !!servers.smtpHost && port(servers.imapPort) && port(servers.smtpPort);

  async function connect() {
    const done = await run(
      () => call<MailboxConnection>('connect_pec', { mailbox: { name, email, username, password, ...servers } }),
      tr('Casella PEC collegata', 'PEC mailbox connected'),
    );
    if (!done) return;
    // The form stays in the page while it is closed: the next mailbox starts from an empty one.
    for (const clear of [setPassword, setName, setEmail, setUsername, setImapHost, setSmtpHost]) clear('');
    connected();
  }

  return (
    <Column gap="md">
      <Text as="p" variant="muted">
        {tr(
          'Qamille scarica tutta la casella su questo computer e conserva ogni messaggio come l’ha consegnato il gestore.',
          'Qamille downloads the whole mailbox to this computer and keeps each message as the provider delivered it.',
        )}
      </Text>
      <FormField label={tr('Gestore', 'Provider')}>
        <Select
          value={provider}
          items={[
            ...PEC_PROVIDERS.map((item) => ({ value: item.id, label: item.name })),
            { value: OTHER_PROVIDER, label: tr('Altro gestore', 'Another provider') },
          ]}
          onChange={setProvider}
          disabled={disabled}
        />
      </FormField>
      <FormField label={tr('Indirizzo PEC', 'PEC address')} required>
        <Input type="email" value={email} onChange={(e) => setEmail(e.currentTarget.value)} disabled={disabled || !!account} />
      </FormField>
      <FormField label={tr('Nome utente', 'User name')} help={usernameHelp(provider)}>
        <Input value={username} onChange={(e) => setUsername(e.currentTarget.value)} autoComplete="off" disabled={disabled} />
      </FormField>
      <FormField label="Password" help={passwordHelp(provider)} required>
        <Input
          ref={passwordInput}
          type="password"
          value={password}
          onChange={(e) => setPassword(e.currentTarget.value)}
          autoComplete="off"
          disabled={disabled}
        />
      </FormField>
      {provider === OTHER_PROVIDER && (
        <>
          <FormField label={tr('Server della posta in arrivo (IMAP)', 'Incoming mail server (IMAP)')} required>
            <Input value={imapHost} onChange={(e) => setImapHost(e.currentTarget.value)} autoComplete="off" disabled={disabled} />
          </FormField>
          <FormField label={tr('Porta IMAP', 'IMAP port')} required>
            <Input value={imapPort} onChange={(e) => setImapPort(e.currentTarget.value)} inputMode="numeric" disabled={disabled} />
          </FormField>
          <FormField label={tr('Server della posta in uscita (SMTP)', 'Outgoing mail server (SMTP)')} required>
            <Input value={smtpHost} onChange={(e) => setSmtpHost(e.currentTarget.value)} autoComplete="off" disabled={disabled} />
          </FormField>
          <FormField label={tr('Porta SMTP', 'SMTP port')} required>
            <Input value={smtpPort} onChange={(e) => setSmtpPort(e.currentTarget.value)} inputMode="numeric" disabled={disabled} />
          </FormField>
        </>
      )}
      <FormField label={tr('Nome dell’account', 'Account name')} help={tr('Facoltativo: è il nome che vedi in Qamille.', 'Optional: the name you see in Qamille.')}>
        <Input value={name} onChange={(e) => setName(e.currentTarget.value)} disabled={disabled} />
      </FormField>
      <Cluster>
        <Button variant="secondary" disabled={disabled || !ready} onClick={() => void connect()}>
          {account ? tr('Ricollega la casella PEC', 'Reconnect the PEC mailbox') : tr('Collega la casella PEC', 'Connect the PEC mailbox')}
        </Button>
      </Cluster>
    </Column>
  );
}
