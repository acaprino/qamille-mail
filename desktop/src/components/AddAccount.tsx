// «Aggiungi account»: one window that first asks what kind of mailbox it is, then only for what that kind needs. Google
// asks for nothing here: its page opens in the browser. A connection goes on if the window is closed meanwhile: a notice
// says how it ended, and what was typed is still here if it failed. For a mailbox whose password is no longer good the
// window is its form alone.
import { useEffect, useId, useRef, useState, type ComponentProps, type FormEvent } from 'react';
import Button from '../ui/Button';
import Dialog from '../ui/Dialog';
import { FormField } from '../ui/Field';
import Icon from '../ui/Icon';
import { Input } from '../ui/Input';
import { ItemList, ItemRow } from '../ui/ItemList';
import { Cell, Cluster, Column, Text } from '../ui/Layout';
import Logo from '../ui/Logo';
import Note from '../ui/Note';
import { call, errorText } from '../lib/api';
import { useReturnFocus } from '../lib/focus-return';
import { tr } from '../lib/i18n';
import { PEC_PROVIDERS, isPec, pecForm, pecMailbox } from '../lib/pec';
import { tick } from '../lib/tick';
import type { Account, MailboxConnection } from '../lib/types';
import PecFields from './PecFields';

type Step = 'kind' | 'pec' | 'password';

export type AddAccountProps = {
  open: boolean;
  close: () => void;
  /** The mailbox to give a new password to; absent to add one. */
  renewing?: Account;
  signInWithGoogle: () => void;
  /** The guide to one's own Google client, for the first Google account; absent where it is not needed. */
  googleGuide?: () => void;
  connected: (connection: MailboxConnection, message: string) => void;
  notify: (message: string, error?: boolean) => void;
};

/** The window while it is open: it closes by leaving the page, and gives the focus back to what opened it. */
function Window(props: Omit<ComponentProps<typeof Dialog>, 'open'>) {
  useReturnFocus(useRef<HTMLElement>(null));
  return <Dialog open width="lg" {...props} />;
}

export default function AddAccount({ open, close, renewing, signInWithGoogle, googleGuide, connected, notify }: AddAccountProps) {
  const first: Step = !renewing ? 'kind' : isPec(renewing) ? 'pec' : 'password';
  const [step, setStep] = useState<Step>(first);
  const [pec, setPec] = useState(() => pecForm(renewing));
  const [login, setLogin] = useState({ name: renewing?.name ?? '', email: renewing?.email ?? '', password: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const formId = useId();
  const body = useRef<HTMLDivElement>(null);
  // Read when a connection ends: a window closed meanwhile cannot say how it went, a notice does.
  const shown = useRef(open);
  useEffect(() => {
    shown.current = open;
    return () => {
      shown.current = false;
    };
  }, [open]);

  // Let the dialog mount and place its initial focus before choosing the renewal field.
  // A native autoFocus during mount competes with the dialog's own focus management.
  const renewalId = renewing?.id;
  useEffect(() => {
    if (!open || renewalId === undefined) return;
    let active = true;
    void tick().then(() => {
      if (!active) return;
      const field = body.current?.querySelector<HTMLInputElement>('input[type="password"]');
      if (field && field !== document.activeElement) field.focus();
    });
    return () => { active = false; };
  }, [open, renewalId]);

  function go(next: Step) {
    setError('');
    setStep(next);
    // The row or the button that was pressed left with the step before.
    void tick().then(() => body.current?.querySelector<HTMLElement>('button, input')?.focus());
  }
  /** Back to the first step for the next time. What was typed stays, the passwords do not. */
  function reset() {
    setStep(first);
    setError('');
    setPec((form) => ({ ...form, password: '' }));
    setLogin((form) => ({ ...form, password: '' }));
  }
  function hide() {
    if (!busy) reset();
    close();
  }
  async function leaveFor(next: () => void) {
    hide();
    // The next window opens once this one has given the focus back: it returns it to the same place when it closes.
    await tick();
    next();
  }

  const mailbox = pecMailbox(pec);
  const ready = step === 'pec' ? !!mailbox : !!login.email.trim() && !!login.password;
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || !ready) return;
    setBusy(true);
    setError('');
    try {
      if (step === 'pec') {
        connected(await call<MailboxConnection>('connect_pec', { mailbox }), tr('Casella PEC collegata', 'PEC mailbox connected'));
        if (!renewing) setPec(pecForm());
      } else {
        connected(await call<MailboxConnection>('connect_password', login), tr('Account collegato', 'Account connected'));
        if (!renewing) setLogin({ name: '', email: '', password: '' });
      }
      reset();
      if (shown.current) close();
    } catch (e) {
      setError(errorText(e));
      if (!shown.current) notify(errorText(e), true);
    } finally {
      setBusy(false);
    }
  }

  if (!open) return null;
  if (step === 'kind')
    return (
      <Window
        title={tr('Aggiungi un account', 'Add an account')}
        description={tr('Che casella vuoi collegare?', 'Which mailbox do you want to connect?')}
        onOpenChange={(next) => !next && hide()}
      >
        <div ref={body}>
          <Column gap="lg">
            <ItemList divided aria-label={tr('Tipo di account', 'Kind of account')}>
              <ItemRow
                leading={<Logo src="/brand/google.svg" icon="account" />}
                title="Google"
                description={tr('Gmail o Google Workspace, con l’accesso nel browser', 'Gmail or Google Workspace, signing in from your browser')}
                wrapDescription
                onClick={() => void leaveFor(signInWithGoogle)}
              />
              <ItemRow
                leading={<Icon name="shield" size={16} />}
                title={tr('Posta certificata (PEC)', 'Certified mail (PEC)')}
                description={tr(
                  `${PEC_PROVIDERS.map((item) => item.name).join(', ')} o un altro gestore`,
                  `${PEC_PROVIDERS.map((item) => item.name).join(', ')} or another provider`,
                )}
                wrapDescription
                onClick={() => go('pec')}
              />
              <ItemRow
                leading={<Icon name="key" size={16} />}
                title={tr('Password per le app di Google', 'Google app password')}
                description={tr('Se non puoi accedere dal browser', 'If you cannot sign in from the browser')}
                wrapDescription
                onClick={() => go('password')}
              />
            </ItemList>
            {googleGuide && (
              <Cluster gap="xs">
                <Text variant="muted">{tr('Prima configurazione di Qamille?', 'Setting up Qamille for the first time?')}</Text>
                <Button variant="text" onClick={() => void leaveFor(googleGuide)}>
                  {tr("Come attivare l'accesso Google", 'How to set up Google sign-in')}
                </Button>
              </Cluster>
            )}
          </Column>
        </div>
      </Window>
    );
  const certified = step === 'pec';
  return (
    <Window
      title={
        renewing
          ? tr(`Ricollega ${renewing.email}`, `Reconnect ${renewing.email}`)
          : certified
            ? tr('Collega una casella PEC', 'Connect a PEC mailbox')
            : tr('Collega con una password per le app', 'Connect with an app password')
      }
      description={
        certified
          ? tr(
              'Qamille scarica tutta la casella su questo computer e conserva ogni messaggio come l’ha consegnato il gestore.',
              'Qamille downloads the whole mailbox to this computer and keeps each message as the provider delivered it.',
            )
          : tr('La crei nel tuo account Google, tra le impostazioni di sicurezza.', 'You create it in your Google account, among the security settings.')
      }
      onOpenChange={(next) => !next && hide()}
      footer={
        <>
          <Cell grow>
            {error && <Note tone="error" title={error} />}
            {busy && (
              <Text variant="muted" role="status">
                {tr('Collegamento in corso. Puoi chiudere: ti avviso quando è finito.', 'Connecting. You can close this window: a notice tells you when it is done.')}
              </Text>
            )}
          </Cell>
          {!renewing && (
            <Button variant="secondary" disabled={busy} onClick={() => go('kind')}>
              {tr('Indietro', 'Back')}
            </Button>
          )}
          <Button variant="primary" type="submit" form={formId} loading={busy} disabled={!ready}>
            {!certified ? tr('Collega account', 'Connect account') : renewing ? tr('Ricollega la casella PEC', 'Reconnect the PEC mailbox') : tr('Collega la casella PEC', 'Connect the PEC mailbox')}
          </Button>
        </>
      }
    >
      <form id={formId} noValidate onSubmit={(event) => void submit(event)}>
        <div ref={body} inert={busy}>
          {certified ? (
            <PecFields form={pec} onChange={setPec} renewing={!!renewing} />
          ) : (
            <Column gap="md">
              <FormField label="Email" required>
                <Input type="email" value={login.email} onChange={(e) => setLogin({ ...login, email: e.currentTarget.value })} disabled={!!renewing} />
              </FormField>
              <FormField label={tr('Password per le app', 'App password')} required>
                <Input type="password" value={login.password} onChange={(e) => setLogin({ ...login, password: e.currentTarget.value })} autoComplete="off" />
              </FormField>
              <FormField label={tr("Nome dell'account", 'Account name')} help={tr('Facoltativo: è il nome che vedi in Qamille.', 'Optional: the name you see in Qamille.')}>
                <Input value={login.name} onChange={(e) => setLogin({ ...login, name: e.currentTarget.value })} />
              </FormField>
            </Column>
          )}
        </div>
      </form>
    </Window>
  );
}
