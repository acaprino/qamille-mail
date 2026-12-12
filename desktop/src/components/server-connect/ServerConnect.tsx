// The one guided form that connects this computer to a Qamille server (access wave 2, spec A8):
// for connecting, for «Change server» and for the first start of the Professional build. Its
// transitions are in lib/server-connect.ts; this component makes the calls. The password lives in
// this component's state only while the form is open.
import { useEffect, useRef, useState } from 'react';
import { useFocusAfterStep } from '../../lib/focus-after-step';
import Button from '../../ui/Button';
import { Disclosure, FormField } from '../../ui/Field';
import { ItemList, ItemRow } from '../../ui/ItemList';
import { Cluster, Column, Heading, Separator, Text } from '../../ui/Layout';
import Logo from '../../ui/Logo';
import Note from '../../ui/Note';
import { call, errorText } from '../../lib/api';
import { connectGoogle } from '../../lib/google-sign-in';
import type { Account } from '../../lib/types';
import DeviceName from './DeviceName';
import ResetPasswordStep from './ResetPasswordStep';
import SignUpStep from './SignUpStep';
import { consentText } from '../../lib/assistant-server';
import { consentLine } from '../../lib/mailbox-sync';
import { tr } from '../../lib/i18n';
import { acceptedTerms, needsTermsBox, termsBlock } from '../../lib/subscription-usage';
import TermsBox from './TermsBox';
import {
  canLeaveServer,
  cancelled,
  consentGiven,
  deviceDisabled,
  leaveServer,
  LOCAL_SERVER_URL,
  localSuggestion,
  probed,
  signedIn,
  start,
  typeUrl,
  type ConnectForm,
  type AccountInfo,
  type ConnectOutcome,
  type Probe,
  type ServerInfo,
} from '../../lib/server-connect';
import { Input, Textarea } from '../../ui/Input';

export type ServerConnectProps = {
  /** The Professional address; absent in the self-hosted build. */
  preset?: string | null;
  consented: string[];
  defaultDeviceName: string;
  /** «Change server»: the session in use stays until the new server accepts the sign-in. */
  changeServer?: boolean;
  /** Opens on «Create account» once consent is given (Professional first start). */
  signUp?: boolean;
  /** «Sign in again» (A8, EX-15): the session's address, the form opens on «Sign in». */
  reconnect?: string | null;
  /** The host already titles the form (the sign-in card): the «Sign in» and «Create account» steps show no
   *  heading of their own, and the host hears which of the two is open. */
  titled?: boolean;
  onCreatingChange?: (creating: boolean) => void;
  onDone: () => void;
  onCancel: () => void;
};

export function probeText(probe: Probe | null): string {
  if (!probe) return tr('Sto provando…', 'Trying…');
  switch (probe.kind) {
    case 'found':
      return tr(`Server Qamille trovato (versione ${probe.info.version})`, `Qamille server found (version ${probe.info.version})`);
    case 'incompatible':
      return tr(
        `Versione del server incompatibile (${probe.info.version}): aggiorna il server o l'app`,
        `Incompatible server version (${probe.info.version}): update the server or the app`,
      );
    case 'unreachable':
      return tr('Il server non risponde', 'The server does not answer');
    case 'not_qamille':
      return tr('Non sembra un server Qamille', 'This does not look like a Qamille server');
    case 'https_required':
      return tr("L'indirizzo deve iniziare con https://", 'The address must start with https://');
    case 'invalid':
      return tr('Scrivi un indirizzo come https://calcolo.example', 'Write an address such as https://compute.example');
  }
}

export default function ServerConnect({ preset = null, consented, defaultDeviceName, changeServer = false, signUp = false, reconnect = null, titled = false, onCreatingChange, onDone, onCancel }: ServerConnectProps) {
  const [form, setForm] = useState<ConnectForm>(() => start({ preset, consented, reconnect }));
  const [deviceName, setDeviceName] = useState(defaultDeviceName);
  const [newPassword, setNewPassword] = useState('');
  const [repeat, setRepeat] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [caPem, setCaPem] = useState('');
  // «Create account» and «Forgot password?» replace the sign-in step while open.
  const [side, setSide] = useState<'signup' | 'reset' | null>(signUp && preset ? 'signup' : null);
  useEffect(() => onCreatingChange?.(side === 'signup'), [side]);
  // «Continue with Google» (spec «Vendita Professional», V3): the browser signs in on the server.
  const [browserWaiting, setBrowserWaiting] = useState(false);
  // The server asks the Terms to be accepted before a Google sign-in may create an account (wave 9).
  const [terms, setTerms] = useState(false);
  // The device list came from a browser sign-in: «Disable» uses its code, not a password.
  const [browserLimit, setBrowserLimit] = useState(false);
  // After «Continue with Google», the address whose mail Google is asked for (see connectMailboxOf).
  const [mailboxOf, setMailboxOf] = useState<string | null>(null);
  // A fixed address (Professional, or «Sign in again») is asked what it offers by itself.
  const fixedUrl = preset ?? reconnect;
  useEffect(() => {
    if (!fixedUrl) return;
    let active = true;
    void call<Probe>('server_probe', { url: fixedUrl })
      .then((result) => active && setForm((current) => probed(current, fixedUrl, result)))
      .catch(() => active && setForm((current) => probed(current, fixedUrl, { kind: 'unreachable' })));
    return () => { active = false; };
  }, [fixedUrl]);
  const probeResult = form.probe?.url === form.url ? form.probe.result : null;
  const info = probeResult?.kind === 'found' ? probeResult.info : null;
  // One probe of the server of the Docker guide on this PC, when the step opens empty (wave 2).
  const [localProbe, setLocalProbe] = useState<Probe | null>(null);
  useEffect(() => {
    if (fixedUrl) return;
    void call<Probe>('server_probe', { url: LOCAL_SERVER_URL })
      .then((result) => live.current && setLocalProbe(result))
      .catch(() => {});
  }, [fixedUrl]);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const live = useRef(true);
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
      clearTimeout(timer.current);
      void call('compute_forget_pending_ca').catch(() => {});
      void call('server_cancel_browser_sign_in').catch(() => {});
    };
  }, []);

  function probe(url: string) {
    clearTimeout(timer.current);
    if (!url.trim()) return;
    // About 400 ms after the last keystroke (spec A8).
    timer.current = setTimeout(() => {
      void call<Probe>('server_probe', { url })
        .then((result) => live.current && setForm((current) => probed(current, url, result)))
        .catch((e) => live.current && (setForm((current) => probed(current, url, { kind: 'unreachable' })), setError(errorText(e))));
    }, 400);
  }
  function cancel() {
    setForm((current) => cancelled(current));
    onCancel();
  }
  async function run(work: () => Promise<void>) {
    setBusy(true);
    setError('');
    try {
      await work();
    } catch (e) {
      if (live.current) setError(errorText(e));
    } finally {
      if (live.current) setBusy(false);
    }
  }
  const outcome = (result: ConnectOutcome) => {
    const next = signedIn(form, result);
    setForm(next);
    if (next.step === 'done') {
      setNewPassword('');
      setRepeat('');
      onDone();
    }
  };
  const signIn = () =>
    run(async () => {
      setBrowserLimit(false);
      const args = { url: form.url, identifier: form.identifier, password: form.password, deviceName };
      outcome(await call<ConnectOutcome>(changeServer ? 'server_change_server' : 'server_connect', args));
    });
  // Signing in with Google also brings that Google account's mail into the app (owner, 2026-11-19), as mail
  // apps do: the mailboxes already kept on the server arrive first; when that address is not among them, Google
  // is asked for mail access on the same account (its page opens on it). The sign-in stands whatever happens
  // here: a refused or failed mail access leaves «Sign in with Google» in Settings to try again.
  async function connectMailboxOf() {
    try {
      await call('sync_now').catch(() => {});
      const account = await call<AccountInfo>('server_account_info');
      const email = account.email?.trim();
      if (!email) return;
      const { accounts } = await call<{ accounts: Account[] }>('workspace_snapshot');
      if (accounts.some((one) => one.kind !== 'Sample' && one.email.toLowerCase() === email.toLowerCase())) return;
      if (live.current) setMailboxOf(email);
      await connectGoogle(email);
    } catch {
      // Nothing to undo: the account is signed in, the mailbox can be connected from Settings.
    } finally {
      if (live.current) setMailboxOf(null);
    }
  }
  const signInWithBrowser = (provider: string) =>
    run(async () => {
      setBrowserWaiting(true);
      try {
        const result = await call<ConnectOutcome>('server_connect_browser', { url: form.url, provider, deviceName, changeServer, acceptedTerms: signUpWithGoogle ? acceptedTerms(info?.legal, terms) : null });
        setBrowserLimit(result.kind === 'device_limit');
        if (provider === 'google' && result.kind === 'connected') await connectMailboxOf();
        outcome(result);
      } finally {
        if (live.current) setBrowserWaiting(false);
      }
    });
  const google = !!info?.login_providers?.includes('google');
  // «Continue with Google» may create the account: the box comes first, like in «Create account».
  const signUpWithGoogle = !!preset && !!info?.google_signup && needsTermsBox(info?.legal);
  const section = useRef<HTMLElement>(null);
  useFocusAfterStep(section, `${form.step}:${side}:${browserWaiting}`);
  const assistantConsent = consentText(info?.llm);
  const mailboxConsent = consentLine(info);
  // Google first, then «or» and the email form: the order of every sign-in page people know.
  const googleBlock = (withTerms: boolean) =>
    google && (
    <Column gap="md">
      {withTerms && signUpWithGoogle && !browserWaiting && <TermsBox legal={info!.legal!} checked={terms} onChange={setTerms} onError={setError} />}
      {browserWaiting ? (
        <Text as="p" variant="muted" role="status">
          {mailboxOf
            ? tr(
                `Ora Google chiede di consentire a Qamille la posta di ${mailboxOf}: conferma nel browser, poi torna qui.`,
                `Google now asks to let Qamille use the mail of ${mailboxOf}: confirm in the browser, then come back here.`,
              )
            : tr(
                "Completa l'accesso nella finestra del browser che si è aperta, poi torna qui.",
                'Finish signing in in the browser window that opened, then come back here.',
              )}{' '}
          <Button
            variant="text"
            type="button"
            onClick={() => void (mailboxOf ? call('cancel_google_sign_in') : call('server_cancel_browser_sign_in'))}
          >
            {mailboxOf ? tr('Salta', 'Skip') : tr('Annulla', 'Cancel')}
          </Button>
        </Text>
      ) : (
        <Button
          variant="secondary"
          type="button"
          disabled={busy || (signUpWithGoogle && termsBlock(info?.legal, terms))}
          onClick={() => void signInWithBrowser('google')}
        >
          <Logo src="/brand/google.svg" icon="link" />
          {preset && info?.google_signup ? tr('Continua con Google', 'Continue with Google') : tr('Accedi con Google', 'Sign in with Google')}
        </Button>
      )}
      <Separator label={tr('oppure', 'or')} />
    </Column>
    );

  return (
    <section ref={section} aria-label={tr('Collegamento al server', 'Server connection')}>
      <Column gap="md">
        {form.step === 'server' && (
          <>
            <Heading level={3} size="small">{tr('Server', 'Server')}</Heading>
            <FormField label={tr('Indirizzo del server', 'Server address')}>
              <Input
                value={form.url}
                placeholder="https://calcolo.example"
                autoComplete="url"
                onChange={(e) => {
                  const url = e.currentTarget.value;
                  setForm((current) => typeUrl(current, url));
                  probe(url);
                }}
              />
            </FormField>
            {form.url.trim() && (
              <Text as="p" variant="muted" role="status">
                {probeText(form.probe?.url === form.url ? form.probe.result : null)}
              </Text>
            )}
            {!form.preset && !form.url.trim() && (
              <>
                {localSuggestion(form, localProbe) && (
                  <Cluster>
                    <Button
                      variant="secondary"
                      onClick={() => {
                        setForm((current) => typeUrl(current, LOCAL_SERVER_URL));
                        probe(LOCAL_SERVER_URL);
                      }}
                    >
                      {tr('Server su questo PC (Docker)', 'Server on this PC (Docker)')}
                    </Button>
                  </Cluster>
                )}
                <Text as="p" variant="muted">
                  {tr(
                    'Non lo hai? La guida spiega come avviarlo con Docker',
                    "Don't have it? The guide explains how to start it with Docker",
                  )}
                </Text>
              </>
            )}
            <Disclosure label={tr('Autorità di certificazione personalizzata', 'Custom certificate authority')}>
              <Column gap="sm" align="start">
              <FormField label={tr('Certificato PEM della tua organizzazione', "Your organization's PEM certificate")}>
                <Textarea value={caPem} rows={4} onChange={(e) => setCaPem(e.currentTarget.value)} />
              </FormField>
              <Button
                variant="secondary"
                disabled={busy}
                onClick={() =>
                  void run(async () => {
                    await call('compute_set_ca_pem', { pem: caPem.trim() || null });
                    probe(form.url);
                  })
                }
              >
                {tr('Usa questo certificato', 'Use this certificate')}
              </Button>
              </Column>
            </Disclosure>
            <Cluster>
              <Button variant="secondary" onClick={() => probe(form.url)} disabled={!form.url.trim()}>
                {tr('Riprova', 'Retry')}
              </Button>
              <Button variant="primary" disabled={!canLeaveServer(form)} onClick={() => setForm(leaveServer(form))}>
                {tr('Avanti', 'Next')}
              </Button>
              <Button variant="text" onClick={cancel}>
                {tr('Annulla', 'Cancel')}
              </Button>
            </Cluster>
          </>
        )}
        {form.step === 'consent' && (
          <>
            <Heading level={3} size="small">{tr('Prima di collegarti', 'Before you connect')}</Heading>
            <Text as="p" variant="soft">
              {tr(
                'Testo delle mail, allegati e audio delle riunioni verranno inviati a questo server per il calcolo, che non li conserva.',
                'Mail text, attachments and meeting audio will be sent to this server for computation; it does not keep them.',
              )}
            </Text>
            {assistantConsent && <Text as="p" variant="soft">{tr(assistantConsent.it, assistantConsent.en)}</Text>}
            {mailboxConsent && <Text as="p" variant="soft">{tr(mailboxConsent.it, mailboxConsent.en)}</Text>}
            {!info && <Text as="p" variant="muted" role="status">{probeText(probeResult)}</Text>}
            {!info && probeResult && <Button variant="text" onClick={() => probe(form.url)}>{tr('Riprova', 'Retry')}</Button>}
            <Cluster>
              <Button
                variant="primary"
                disabled={busy || !info}
                onClick={() =>
                  void run(async () => {
                    if (!info) return;
                    const changed = await call<ServerInfo | null>('server_record_consent', { url: form.url, shown: info });
                    if (changed) {
                      setForm((current) => probed(current, form.url, { kind: 'found', info: changed }));
                      setError(tr('Le impostazioni del server sono cambiate. Verifica le informazioni aggiornate.', 'The server settings changed. Review the updated information.'));
                      return;
                    }
                    setForm(consentGiven(form));
                  })
                }
              >
                {tr('Acconsento, continua', 'I agree, continue')}
              </Button>
              <Button variant="text" onClick={cancel}>
                {tr('Annulla', 'Cancel')}
              </Button>
            </Cluster>
          </>
        )}
        {form.step === 'sign_in' && side === 'signup' && (
          <SignUpStep
            url={form.url}
            defaultDeviceName={defaultDeviceName}
            legal={info?.legal}
            titled={titled}
            google={googleBlock(false)}
            terms={terms}
            onTermsChange={setTerms}
            onDone={onDone}
            onBack={() => setSide(null)}
          />
        )}
        {form.step === 'sign_in' && side === 'reset' && (
          <ResetPasswordStep
            url={form.url}
            onBack={() => setSide(null)}
            onDone={(email) => {
              setSide(null);
              setForm({ ...form, identifier: email, password: '' });
            }}
          />
        )}
        {form.step === 'sign_in' && !side && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void signIn();
            }}
          >
            <Column gap="md">
              {!titled && <Heading level={3} size="small">{tr('Accedi', 'Sign in')}</Heading>}
              {googleBlock(true)}
              <FormField label={tr('Username o email', 'Username or email')}>
                <Input value={form.identifier} autoComplete="username" onChange={(e) => setForm({ ...form, identifier: e.currentTarget.value })} />
              </FormField>
              <FormField label={tr('Password', 'Password')}>
                <Input type="password" value={form.password} autoComplete="current-password" onChange={(e) => setForm({ ...form, password: e.currentTarget.value })} />
              </FormField>
              {info?.password_reset && (
                <Cluster justify="end">
                  <Button variant="text" type="button" onClick={() => setSide('reset')}>
                    {tr('Password dimenticata?', 'Forgot password?')}
                  </Button>
                </Cluster>
              )}
              <DeviceName value={deviceName} onChange={setDeviceName} />
              <Cluster>
                <Button variant="primary" type="submit" disabled={busy || !form.identifier.trim() || !form.password}>
                  {tr('Accedi', 'Sign in')}
                </Button>
                <Button variant="text" type="button" onClick={cancel}>
                  {tr('Annulla', 'Cancel')}
                </Button>
              </Cluster>
              {/* Sign-up only in the Professional build (INV-17), when the server offers it. */}
              {preset && info?.signup && (
                <Text as="p" variant="muted">
                  {tr('Non hai un account?', 'No account yet?')}{' '}
                  <Button variant="text" type="button" onClick={() => setSide('signup')}>
                    {tr('Crea account', 'Create account')}
                  </Button>
                </Text>
              )}
            </Column>
          </form>
        )}
        {form.step === 'new_password' && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (newPassword !== repeat) return setError(tr('Le due password non coincidono.', 'The two passwords differ.'));
              void run(async () => {
                outcome(
                  await call<ConnectOutcome>('server_change_temporary_password', {
                    url: form.url,
                    identifier: form.identifier,
                    temporaryPassword: form.password,
                    newPassword,
                    deviceName,
                    changeServer,
                  }),
                );
              });
            }}
          >
            <Column gap="md">
              <Heading level={3} size="small">{tr('Nuova password', 'New password')}</Heading>
              <Text as="p" variant="muted">
                {tr(
                  "Hai usato una password provvisoria: scegline una tua di almeno 10 caratteri.",
                  'You used a temporary password: choose your own, at least 10 characters long.',
                )}
              </Text>
              <FormField label={tr('Nuova password', 'New password')}>
                <Input type="password" value={newPassword} autoComplete="new-password" onChange={(e) => setNewPassword(e.currentTarget.value)} />
              </FormField>
              <FormField label={tr('Ripeti la nuova password', 'Repeat the new password')}>
                <Input type="password" value={repeat} autoComplete="new-password" onChange={(e) => setRepeat(e.currentTarget.value)} />
              </FormField>
              <Cluster>
                <Button variant="primary" type="submit" disabled={busy || newPassword.length < 10}>
                  {tr('Cambia ed entra', 'Change and sign in')}
                </Button>
                <Button variant="text" type="button" onClick={cancel}>
                  {tr('Annulla', 'Cancel')}
                </Button>
              </Cluster>
            </Column>
          </form>
        )}
        {form.step === 'device_limit' && (
          <>
            <Heading level={3} size="small">{tr('Troppi dispositivi', 'Too many devices')}</Heading>
            <Text as="p" variant="muted">
              {tr(
                "L'account ha già il massimo di dispositivi: disattivane uno per entrare da qui.",
                'The account already has its maximum of devices: disable one to sign in here.',
              )}
            </Text>
            <ItemList aria-label={tr('Dispositivi', 'Devices')}>
              {form.devices.map((device) => (
                <ItemRow
                  key={device.id}
                  plain
                  title={device.name}
                  actions={
                    <Button
                      variant="secondary"
                      disabled={busy}
                      onClick={() =>
                        void run(async () => {
                          if (browserLimit) {
                            // The browser sign-in's code disables the device and finishes the sign-in.
                            const result = await call<ConnectOutcome>('server_browser_disable_device', { deviceId: device.id });
                            setBrowserLimit(result.kind === 'device_limit');
                            if (result.kind === 'connected') await connectMailboxOf();
                            outcome(result);
                            return;
                          }
                          await call('server_disable_device_with_password', {
                            url: form.url,
                            identifier: form.identifier,
                            password: form.password,
                            deviceId: device.id,
                          });
                          setForm(deviceDisabled(form, device.id));
                        })
                      }
                    >
                      {tr('Disattiva', 'Disable')}
                    </Button>
                  }
                />
              ))}
            </ItemList>
            <Button variant="text" onClick={cancel}>
              {tr('Annulla', 'Cancel')}
            </Button>
          </>
        )}
        {error && <Note tone="error" title={error} />}
      </Column>
    </section>
  );
}
