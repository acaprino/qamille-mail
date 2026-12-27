// Settings → Compute (access wave 2, spec A7, A8): no server, or a Qamille server. Nothing runs on this computer.
// Self-hosted builds write the address and see what that server does, whatever model does it. The Professional build
// comes with its own server, already set up: its page is «Qamille account», with nothing to choose about the compute.
// Connected: server, user, devices, change password, sign out, delete account.
import type { LlmStatus } from '../lib/assistant-server';
import { useEffect, useRef, useState } from 'react';
import Button from '../ui/Button';
import Checkbox from '../ui/Checkbox';
import ConfirmDialog from '../ui/ConfirmDialog';
import { FieldGroup, FieldRow } from '../ui/Field';
import Icon from '../ui/Icon';
import { DescriptionList, ItemList, ItemRow } from '../ui/ItemList';
import { Cluster, Column, Heading, Section, Separator, Text } from '../ui/Layout';
import Modal, { ModalFooter } from '../ui/Modal';
import Note from '../ui/Note';
import Select from '../ui/Select';
import { call, CommandError, errorText } from '../lib/api';
import { saveBeforeReload } from '../lib/window-close';
import { backendText, tr } from '../lib/i18n';
import type { AccountInfo, DeviceInfo } from '../lib/server-connect';
import { revokeChoice, type MailboxRevoke, type SyncStatus } from '../lib/mailbox-sync';
import { RevokeReport } from './MailboxSync';
import { notify } from '../ui/Toaster';
import { deleteWarning } from '../lib/subscription-usage';
import { assistantModel, functionState, type FunctionModel } from '../lib/server-functions';
import { SERVER_GUIDE_URL } from '../lib/types';
import ServerConnect from './server-connect/ServerConnect';
import SubscriptionPanel from './SubscriptionPanel';
import { Input } from '../ui/Input';

export type AppEdition = { kind: 'self-hosted' | 'professional'; server?: string; default_device_name: string };
type Status = {
  connected: boolean;
  url: string | null;
  username: string | null;
  device_id: string | null;
  compute_mode: 'server' | 'off';
  consented_urls: string[];
};

/** `compute_status`: what the remote server says to this device (D7). Never a key. */
type RemoteStatus = {
  route: 'server' | 'off' | 'not_connected';
  url: string | null;
  reachable: boolean;
  unlinked: boolean;
  version: string | null;
  search: FunctionModel;
  transcription: FunctionModel;
  assistant: FunctionModel;
  model_mismatch: object | null;
};

/** The name of this page: in Professional it holds the account, there is no compute to set up. */
export const computeTitle = (professional: boolean) => (professional ? tr('Account Qamille', 'Qamille account') : tr('Calcolo', 'Compute'));

export type ComputeSettingsProps = {
  professional: boolean;
  sessionChanged: () => void;
  /** The compute mode is one of the workspace's settings: the other sections read it from there. */
  changed: () => void;
};

export default function ComputeSettings({ professional, sessionChanged, changed }: ComputeSettingsProps) {
  const [edition, setEdition] = useState<AppEdition | null>(null);
  const [status, setStatus] = useState<Status | null>(null);
  const [connecting, setConnecting] = useState<'connect' | 'change' | 'reconnect' | null>(null);
  const [remote, setRemote] = useState<RemoteStatus | null>(null);
  const [assistant, setAssistant] = useState<LlmStatus | null>(null);
  const [devices, setDevices] = useState<DeviceInfo[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [signOutOthers, setSignOutOthers] = useState(true);
  const [deleting, setDeleting] = useState(false);
  const keepAccount = useRef<HTMLButtonElement>(null);
  const [deletePassword, setDeletePassword] = useState('');
  // «Disattiva» of another device: the choice to revoke the mailboxes' access, and what it did (S5).
  const [disabling, setDisabling] = useState<DeviceInfo | null>(null);
  const [revokeMailboxes, setRevokeMailboxes] = useState(true);
  const [revoked, setRevoked] = useState<MailboxRevoke[]>([]);
  const [mailboxSync, setMailboxSync] = useState<SyncStatus | null>(null);
  const [readingSync, setReadingSync] = useState(true);
  const [retryRevoke, setRetryRevoke] = useState('');
  const [browserPending, setBrowserPending] = useState(false);
  const [stopping, setStopping] = useState(false);
  const loadId = useRef(0);
  // `GET /v1/account`: subscription, password or Google only. Absent on older servers.
  const [account, setAccount] = useState<AccountInfo | null>(null);
  const passwordless = account !== null && !account.has_password;

  async function load() {
    const request = ++loadId.current;
    setReadingSync(true);
    setError('');
    try {
      const [e, read] = await Promise.all([call<AppEdition>('app_edition'), call<Status>('server_status')]);
      let s = read;
      if (request !== loadId.current) return;
      setEdition(e);
      setStatus(s);
      // A part that cannot be read is said, never shown as empty, and the page keeps the rest. A server
      // older than a route (`not_available`) is not a failure: that part is simply not there.
      let failed = '';
      // The server's own address answers anyone: only a part that needs the session finds out the device is off it.
      let unlinked = false;
      const part = <T,>(request: Promise<T>, fallback: T) =>
        request.catch((error: unknown) => {
          const code = error instanceof CommandError ? error.code : undefined;
          if (code === 'unauthorized') unlinked = true;
          if (code !== 'not_available') failed ||= errorText(error);
          return fallback;
        });
      const reading = s.connected ? part(call<AccountInfo | null>('server_account_info'), null) : null;
      if (professional && s.connected) {
        // In Professional the account decides where the computation runs: reading it may have moved it.
        await reading;
        s = await call<Status>('server_status');
        if (request !== loadId.current) return;
        setStatus(s);
        if (s.compute_mode !== read.compute_mode) changed();
      }
      const onServer = s.connected && s.compute_mode === 'server';
      const [remote, assistant, devices, account, sync] = await Promise.all([
        onServer ? part(call<RemoteStatus | null>('compute_status'), null) : null,
        onServer && !professional ? part(call<LlmStatus | null>('server_llm_status'), null) : null,
        s.connected ? part(call<DeviceInfo[]>('server_devices'), []) : [],
        reading,
        s.connected ? part(call<SyncStatus | null>('sync_status'), null) : null,
      ]);
      if (request !== loadId.current) return;
      setRemote(remote && unlinked ? { ...remote, unlinked: true } : remote);
      setAssistant(assistant);
      setDevices(devices);
      setAccount(account);
      setMailboxSync(sync);
      // Only a failure is written: an action's error set while the parts were read stays.
      if (failed && !(remote && unlinked)) setError(failed);
    } catch (e) {
      if (request === loadId.current) setError(errorText(e));
    } finally {
      if (request === loadId.current) setReadingSync(false);
    }
  }
  useEffect(() => {
    void load();
  }, []);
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
  async function revoke() {
    try {
      setRevoked(await call<MailboxRevoke[]>('sync_revoke_all'));
      setRetryRevoke('');
    } catch (e) {
      setRetryRevoke(errorText(e));
    }
  }
  async function disable(device: DeviceInfo, revokeAccess: boolean) {
    await call('server_revoke_device', { deviceId: device.id });
    setDisabling(null);
    setDevices((old) => old.filter((d) => d.id !== device.id));
    notify(tr('Dispositivo disattivato', 'Device disabled'));
    if (revokeAccess) await revoke();
    setDevices(await call<DeviceInfo[]>('server_devices'));
  }
  async function beforeDisconnect() {
    if (professional && !(await saveBeforeReload())) {
      throw new Error(tr('Salva le modifiche aperte prima di uscire o eliminare l’account.', 'Save open changes before signing out or deleting the account.'));
    }
  }
  async function disconnected() {
    setRevoked([]);
    setRetryRevoke('');
    sessionChanged();
    if (professional) {
      if (await saveBeforeReload()) return window.location.reload();
      notify(tr('Sessione terminata. Salva le modifiche prima di ricaricare la finestra.', 'Signed out. Save your changes before reloading the window.'), true);
    }
    await load();
  }
  if (!edition || !status) return (
    <Column gap="md" aria-busy={!error}>
      <Heading level={2}>{computeTitle(professional)}</Heading>
      {error ? (
        <Note
          tone="error"
          title={error}
          actions={
            <Button variant="secondary" onClick={() => void load()}>
              {tr('Riprova', 'Try again')}
            </Button>
          }
        />
      ) : <Text variant="muted" role="status">{tr('Carico lo stato del server…', 'Loading server status…')}</Text>}
    </Column>
  );
  const closeDelete = () => {
    if (busy) return;
    setDeleting(false);
    setDeletePassword('');
  };
  const deleteNotice = deleteWarning(account?.subscription);

  return (
    <>
      <Heading level={2}>{computeTitle(professional)}</Heading>
      <Column gap="xl">
        {!professional && (
          <>
            <Text as="p" variant="muted">
              {tr(
                "Dove girano indicizzazione, ricerca per significato e trascrizione con il server. Senza server restano la posta e la ricerca per parole.",
                'Where indexing, semantic search and transcription run, with the server. Without a server the mail and the search by words remain.',
              )}{' '}
              <a
                href={SERVER_GUIDE_URL}
                onClick={(e) => {
                  e.preventDefault();
                  call('open_link', { url: SERVER_GUIDE_URL }).catch((error) => setError(errorText(error)));
                }}
              >
                {tr('Server sul tuo PC con Docker', 'Server on your PC with Docker')}
              </a>
            </Text>
            <FieldGroup variant="quiet" aria-label={tr('Calcolo', 'Compute')}>
              <FieldRow label={tr('Calcolo', 'Compute')}>
                <Select
                  aria-label={tr('Calcolo', 'Compute')}
                  value={status.compute_mode}
                  items={[
                    { value: 'off', label: tr('Nessun server', 'No server') },
                    { value: 'server', label: tr('Un server Qamille', 'A Qamille server') },
                  ]}
                  disabled={busy}
                  onChange={(mode) =>
                    void run(async () => {
                      if (mode === 'server' && !status.connected) return setConnecting('connect');
                      await call('compute_set_mode', { mode });
                      changed();
                      await load();
                    })
                  }
                />
              </FieldRow>
            </FieldGroup>
          </>
        )}
        {error && !deleting && <Note tone="error" title={error} />}
        {connecting && (
          <ServerConnect
            preset={professional ? edition.server : null}
            consented={status.consented_urls}
            defaultDeviceName={edition.default_device_name}
            changeServer={connecting === 'change'}
            reconnect={connecting === 'reconnect' ? status.url : null}
            onDone={() => {
              setRevoked([]);
              setRetryRevoke('');
              sessionChanged();
              setConnecting(null);
              void load();
            }}
            onCancel={() => setConnecting(null)}
          />
        )}
        {!connecting && !status.connected && (
          <Cluster>
            <Button variant="secondary" onClick={() => setConnecting('connect')}>
              {professional ? tr('Accedi a Qamille', 'Sign in to Qamille') : tr('Collegati a un server', 'Connect to a server')}
            </Button>
          </Cluster>
        )}
        {!connecting && status.connected && (
          <Section level={3} icon={<Icon name="account" size={16} />} title={professional ? tr('Il tuo account', 'Your account') : tr('Account del server', 'Server account')} gap="lg">
            {/* The address and the user are copied elsewhere: selectable (Sigrid's data-selectable). */}
            <Column gap="xs" data-selectable="">
              {!professional && (
                <Text as="p">
                  {tr('Server', 'Server')}: <Text variant="strong">{status.url}</Text>
                </Text>
              )}
              <Text as="p">
                {tr('Utente', 'User')}: <Text variant="strong">{status.username}</Text>
                {account?.identities.includes('google') && <Text variant="muted"> · {tr('accesso con Google', 'signs in with Google')}</Text>}
              </Text>
            </Column>
            {!professional && account?.billing_enabled && !account.subscription?.entitled && status.compute_mode === 'server' && (
              <Note
                tone="warning"
                title={tr("L'abbonamento non è attivo: il calcolo sul server è in pausa.", 'The subscription is not active: compute on the server is paused.')}
                actions={
                  <Button
                    variant="secondary"
                    disabled={busy}
                    onClick={() =>
                      void run(async () => {
                        await call('compute_set_mode', { mode: 'off' });
                        changed();
                        await load();
                      })
                    }
                  >
                    {tr('Continua senza server', 'Continue without a server')}
                  </Button>
                }
              />
            )}
            {account && status.url && (
              <SubscriptionPanel
                url={status.url}
                account={account}
                computeMode={status.compute_mode}
                onChanged={() => {
                  changed();
                  return load();
                }}
              />
            )}
            {remote?.unlinked && (
              <Note
                tone="error"
                title={backendText('This device is no longer connected to the server')}
                actions={
                  // Outline: the page's one solid action is «Save changes» (Sigrid R3).
                  <Button variant="secondary" disabled={busy} onClick={() => setConnecting('reconnect')}>
                    {tr('Accedi di nuovo', 'Sign in again')}
                  </Button>
                }
              />
            )}
            {remote?.model_mismatch && (
              <Note
                tone="warning"
                title={tr("L'indice della ricerca va rifatto: il server è cambiato", 'The search index must be made again: the server changed')}
                actions={
                  <Button
                    variant="secondary"
                    disabled={busy}
                    onClick={() =>
                      void run(async () => {
                        await call('search_reindex');
                        notify(tr('Reindicizzazione avviata', 'Reindexing started'));
                        await load();
                      })
                    }
                  >
                    {tr('Reindicizza', 'Reindex')}
                  </Button>
                }
              >
                {tr('Finché non reindicizzi, la ricerca trova solo le parole.', 'Until you reindex, search finds words only.')}
              </Note>
            )}
            {remote && !remote.unlinked && !remote.reachable && (
              <Text as="p" variant="muted">
                {tr('Il server non risponde: riprovo dal prossimo passo.', 'The server does not answer: trying again from the next step.')}
              </Text>
            )}
            {!professional && remote?.reachable && !remote.unlinked && (
              <Section level={4} icon={<Icon name="spark" size={16} />} title={tr('Che cosa fa il server', 'What the server does')}>
                <DescriptionList
                  aria-label={tr('Che cosa fa il server', 'What the server does')}
                  items={[
                    { name: tr('Ricerca per significato', 'Semantic search'), model: remote.search },
                    { name: tr('Trascrizione delle riunioni', 'Meeting transcription'), model: remote.transcription },
                    { name: tr('Assistente', 'Assistant'), model: assistantModel(assistant, remote.assistant) },
                  ].map(({ name, model }) => {
                    const state = functionState(model);
                    return { name, value: tr(state.it, state.en) };
                  })}
                />
                <Text as="p" variant="muted">
                  {tr(
                    'Si imposta sul server, nella sua pagina /admin: installando lì un modello o collegando un servizio compatibile con OpenAI. Qui non c’è altro da scegliere.',
                    'It is set up on the server, on its /admin page: by installing a model there or connecting an OpenAI-compatible service. There is nothing else to choose here.',
                  )}
                </Text>
              </Section>
            )}
            <Section level={4} icon={<Icon name="device" size={16} />} title={tr('Dispositivi', 'Devices')}>
              <ItemList aria-label={tr('Dispositivi', 'Devices')}>
                {devices.map((device) => (
                  <ItemRow
                    key={device.id}
                    plain
                    title={device.name}
                    description={device.current ? tr('questo dispositivo', 'this device') : undefined}
                    actions={
                      !device.current && (
                        <Button
                          variant="secondary"
                          disabled={busy || readingSync}
                          onClick={() => {
                            // Unknown status must never silently skip the revocation choice.
                            if (!mailboxSync || mailboxSync.consented) {
                              setRevokeMailboxes(revokeChoice(device).checked);
                              setDisabling(device);
                              return;
                            }
                            void run(() => disable(device, false));
                          }}
                        >
                          {tr('Disattiva', 'Disable')}
                        </Button>
                      )
                    }
                  />
                ))}
              </ItemList>
              {retryRevoke && (
                <Note tone="error" title={tr('Dispositivo disattivato. Revoca delle caselle da verificare.', 'Device disabled. Mailbox revocation unconfirmed.')}
                  actions={<Button variant="secondary" disabled={busy} onClick={() => void run(revoke)}>{tr('Riprova la revoca', 'Retry revocation')}</Button>}>
                  {retryRevoke}
                </Note>
              )}
              <RevokeReport
                results={revoked}
                busy={busy}
                onError={setError}
                onRetry={() =>
                  void run(async () => {
                    const again = await Promise.all(
                      revoked
                        .filter((result) => result.outcome === 'failed')
                        .map((result) => call<MailboxRevoke>('sync_revoke_mailbox', { accountId: result.account_id })),
                    );
                    setRevoked((old) => old.map((result) => again.find((a) => a.account_id === result.account_id) ?? result));
                  })
                }
              />
            </Section>
            {!passwordless && (
              <Section level={4} icon={<Icon name="key" size={16} />} title={tr('Cambia password', 'Change password')}>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void run(async () => {
                      await call('server_change_password', { currentPassword: current, newPassword: next, signOutOtherDevices: signOutOthers });
                      setCurrent('');
                      setNext('');
                      notify(tr('Password cambiata', 'Password changed'));
                      setDevices(await call<DeviceInfo[]>('server_devices').catch(() => devices));
                    });
                  }}
                >
                  <Column gap="md">
                    <FieldGroup variant="quiet" aria-label={tr('Cambia password', 'Change password')}>
                      <FieldRow label={tr('Password attuale', 'Current password')} layout="stack">
                        <Input type="password" value={current} autoComplete="current-password" onChange={(e) => setCurrent(e.currentTarget.value)} />
                      </FieldRow>
                      <FieldRow
                        label={tr('Nuova password', 'New password')}
                        layout="stack"
                        help={tr('Almeno 10 caratteri.', 'At least 10 characters.')}
                      >
                        <Input type="password" value={next} autoComplete="new-password" onChange={(e) => setNext(e.currentTarget.value)} />
                      </FieldRow>
                    </FieldGroup>
                    <Checkbox checked={signOutOthers} onChange={() => setSignOutOthers(!signOutOthers)}>
                      {tr('Scollega gli altri dispositivi', 'Sign out the other devices')}
                    </Checkbox>
                    <Cluster>
                      <Button variant="secondary" type="submit" disabled={busy || !current || next.length < 10}>
                        {tr('Cambia password', 'Change password')}
                      </Button>
                    </Cluster>
                  </Column>
                </form>
              </Section>
            )}
            <Cluster>
              {!professional && (
                <Button variant="secondary" disabled={busy} onClick={() => setConnecting('change')}>
                  {tr('Cambia server', 'Change server')}
                </Button>
              )}
              <Button
                variant="secondary"
                disabled={busy}
                onClick={() =>
                  void run(async () => {
                    await beforeDisconnect();
                    const outcome = await call<'signed_out' | 'signed_out_offline'>('server_sign_out');
                    notify(
                      outcome === 'signed_out_offline'
                        ? tr(
                            "Sei uscito, ma il server non ha risposto: il dispositivo resta nel suo elenco finché non lo disattivi da un altro dispositivo o dall'amministratore.",
                            'Signed out, but the server did not answer: the device stays in its list until you disable it from another device or the administrator does.',
                          )
                        : tr('Sei uscito da questo dispositivo', 'Signed out of this device'),
                    );
                    // Professional needs an account: back to its sign-in screen.
                    await disconnected();
                  })
                }
              >
                {tr('Esci da questo dispositivo', 'Sign out of this device')}
              </Button>
            </Cluster>
            <Separator />
            <Cluster>
              <Button variant="text" className="danger" disabled={busy} onClick={() => setDeleting(true)}>
                {tr('Elimina account', 'Delete account')}
              </Button>
            </Cluster>
          </Section>
        )}
      </Column>

      {/* Disabling another device cannot be taken back: Sigrid's question, with the choice to revoke the mailboxes. */}
      <ConfirmDialog
        open={disabling !== null}
        onOpenChange={(open) => {
          if (!open && !busy) setDisabling(null);
        }}
        title={
          disabling
            ? tr(`Disattivare «${disabling.name}»?`, `Disable "${disabling.name}"?`)
            : ''
        }
        description={tr(
          'Da ora non riceve più nulla dal server. Le credenziali che aveva già restano su quel computer. Con la revoca Google invalida i token e dovrai ricollegare le caselle qui; le password per app le revochi presso il fornitore.',
          'From now on it receives nothing from the server. The credentials it already had stay on that computer. Revoking makes Google invalidate the tokens and you connect the mailboxes again here; app passwords are revoked with their provider.',
        )}
        confirmLabel={tr('Disattiva', 'Disable')}
        cancelLabel={tr('Annulla', 'Cancel')}
        busy={busy}
        onConfirm={() =>
          void run(async () => {
            const device = disabling;
            if (!device) return;
            await disable(device, revokeMailboxes);
          })
        }
      >
        {disabling && revokeChoice(disabling).shown && (
          <Checkbox disabled={busy} checked={revokeMailboxes} onChange={() => setRevokeMailboxes(!revokeMailboxes)}>
            {tr('Revoca gli accessi alle caselle', "Revoke the mailboxes' access")}
          </Checkbox>
        )}
      </ConfirmDialog>

      {deleting && (
        <Modal
          size="sm"
          aria-labelledby="delete-account-title"
          onClose={closeDelete}
          initialFocus={passwordless ? () => keepAccount.current : undefined}
        >
          <Column gap="md">
            <Heading level={2} id="delete-account-title">
              {tr("Eliminare l'account?", 'Delete the account?')}
            </Heading>
            <Text as="p" variant="soft">
              {tr(
                "Utente, dispositivi e chiavi vengono cancellati dal server. La posta e l'indice su questo computer restano.",
                'User, devices and keys are deleted from the server. Mail and the index on this computer stay.',
              )}
            </Text>
            {/* A subscription that pays is ended by the server at the processor: say it before the button. */}
            {deleteNotice && (
              <Note
                tone="warning"
                announce={false}
                data-delete-warning
                title={tr(deleteNotice.it, deleteNotice.en)}
                actions={
                  account?.subscription?.manageable && (
                    <Button variant="secondary" disabled={busy} onClick={() => void run(async () => void (await call('server_open_billing_portal')))}>
                      {tr('Gestisci abbonamento', 'Manage subscription')}
                    </Button>
                  )
                }
              />
            )}
            {passwordless ? (
              <Text as="p" variant="muted">
                {tr(
                  "L'account non ha una password: per confermare accedi di nuovo con Google nel browser.",
                  'The account has no password: to confirm, sign in with Google again in the browser.',
                )}
              </Text>
            ) : (
              <FieldGroup variant="quiet" aria-label={tr('Conferma', 'Confirmation')}>
                <FieldRow label={tr('Password', 'Password')} layout="stack">
                  <Input disabled={busy} type="password" value={deletePassword} autoComplete="current-password" onChange={(e) => setDeletePassword(e.currentTarget.value)} />
                </FieldRow>
              </FieldGroup>
            )}
            {/* The error belongs here while the dialog is open: outside, it is under the inert veil. */}
            {error && <Note tone="error" title={error} />}
            {busy && <Text role="status">{browserPending
              ? tr('Puoi interrompere l’accesso finché Google non conferma. Poi l’eliminazione è definitiva.', 'You can stop sign-in until Google confirms. After that deletion is final.')
              : tr('Operazione in corso. Attendi l’esito.', 'Working. Wait for the result.')}</Text>}
          </Column>
          <ModalFooter>
            {browserPending && (
              <Button variant="secondary" disabled={stopping} onClick={() => {
                setStopping(true);
                void call('server_cancel_browser_sign_in').catch((e) => {
                  setStopping(false);
                  setError(errorText(e));
                });
              }}>{tr('Interrompi accesso Google', 'Stop Google sign-in')}</Button>
            )}
            <Button ref={keepAccount} variant="secondary" disabled={busy} onClick={closeDelete}>
              {tr('Annulla', 'Cancel')}
            </Button>
            {passwordless ? (
              <Button
                variant="primary"
                className="danger"
                disabled={busy}
                onClick={() =>
                  void run(async () => {
                    await beforeDisconnect();
                    setStopping(false);
                    setBrowserPending(true);
                    try {
                      await call('server_delete_account_browser', { provider: 'google' });
                    } finally {
                      setBrowserPending(false);
                    }
                    setDeleting(false);
                    notify(tr('Account eliminato', 'Account deleted'));
                    await disconnected();
                  })
                }
              >
                {tr('Conferma con Google ed elimina', 'Confirm with Google and delete')}
              </Button>
            ) : (
              <Button
                variant="primary"
                className="danger"
                disabled={busy || !deletePassword}
                onClick={() =>
                  void run(async () => {
                    await beforeDisconnect();
                    await call('server_delete_account', { password: deletePassword });
                    setDeleting(false);
                    setDeletePassword('');
                    notify(tr('Account eliminato', 'Account deleted'));
                    await disconnected();
                  })
                }
              >
                {tr('Elimina account', 'Delete account')}
              </Button>
            )}
          </ModalFooter>
        </Modal>
      )}
    </>
  );
}
