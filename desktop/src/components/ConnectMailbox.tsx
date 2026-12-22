// The first screen of an app with no mailbox yet: one button that connects the Gmail of the Qamille account
// (its address comes from the server, so Google's page opens on it), instead of an empty inbox that says nothing.
// Another address or provider stays in Settings > Accounts.
import { useEffect, useState } from 'react';
import Button from '../ui/Button';
import Empty from '../ui/Empty';
import Icon from '../ui/Icon';
import { Column } from '../ui/Layout';
import Logo from '../ui/Logo';
import Note from '../ui/Note';
import { call, errorText } from '../lib/api';
import { cancelGoogle, connectGoogle, signInStopped } from '../lib/google-sign-in';
import { tr } from '../lib/i18n';
import type { AccountInfo } from '../lib/server-connect';
import type { MailboxConnection } from '../lib/types';

export type ConnectMailboxProps = {
  connected: (connection: MailboxConnection) => void;
  /** Opens Settings > Accounts. */
  otherWays: () => void;
};

export default function ConnectMailbox({ connected, otherWays }: ConnectMailboxProps) {
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    let live = true;
    void call<AccountInfo>('server_account_info')
      .then((info) => live && setEmail(info.email?.trim() ?? ''))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);
  async function connect() {
    setBusy(true);
    setError('');
    try {
      connected(await connectGoogle(email));
    } catch (e) {
      if (!signInStopped(e)) setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  // Sigrid's empty state, whole pane: what is missing, why, and the one way in (with the other ways under it).
  return (
    <Empty
      fill
      icon={<Icon name="mail" size={32} />}
      title={tr('Collega la tua posta', 'Connect your mail')}
      description={
        email
          ? tr(
              `Qamille legge la posta di ${email} dopo che lo consenti nella pagina di Google.`,
              `Qamille reads the mail of ${email} once you allow it on Google's page.`,
            )
          : tr(
              'Qamille legge la tua posta Gmail dopo che lo consenti nella pagina di Google.',
              "Qamille reads your Gmail once you allow it on Google's page.",
            )
      }
      action={
        <Column gap="sm" align="center">
          <Button variant="secondary" loading={busy} loadingText={tr('Conferma nel browser…', 'Confirm in your browser…')} onClick={() => void connect()}>
            <Logo src="/brand/google.svg" icon="link" />
            {email ? tr(`Collega ${email}`, `Connect ${email}`) : tr('Collega un account Google', 'Connect a Google account')}
          </Button>
          {busy && (
            <Button variant="text" onClick={() => void cancelGoogle().catch((e) => setError(errorText(e)))}>
              {tr('Annulla accesso', 'Cancel sign-in')}
            </Button>
          )}
          <Button variant="text" onClick={otherWays}>
            {tr('Un altro indirizzo o provider', 'Another address or provider')}
          </Button>
          {error && <Note tone="error" title={error} />}
        </Column>
      }
    />
  );
}
