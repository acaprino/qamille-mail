// Settings → Accounts → Credentials (phase 3, Task 7): how the key of the credentials is kept, and
// the optional transfer passphrase that opens it on another Windows user or computer. Changing or
// removing the passphrase needs the key open here; Windows vouches for this user, so the old
// passphrase is not asked. The passphrase is never shown again and never saved.
import { useEffect, useState } from 'react';
import Badge from '../ui/Badge';
import Button from '../ui/Button';
import { Disclosure, FormField, SettingRow } from '../ui/Field';
import { Input } from '../ui/Input';
import { Cluster, Column, Text } from '../ui/Layout';
import Note from '../ui/Note';
import { call, errorText } from '../lib/api';
import { useFocusBack } from '../lib/focus-return';
import { tr } from '../lib/i18n';
import { longEnough, MIN_TRANSFER_PASSPHRASE, type VaultStatus } from '../lib/vault';
import VaultUnlock from './VaultUnlock';

type Props = {
  notify: (message: string, error?: boolean) => void;
  changed: () => void;
};

export default function VaultSettings({ notify, changed }: Props) {
  const [status, setStatus] = useState<VaultStatus | null>(null);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [passphrase, setPassphrase] = useState('');
  const [repeat, setRepeat] = useState('');
  // The two passphrases differ: said under the second one until either changes.
  const [differ, setDiffer] = useState(false);
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);
  // Closing the form, or removing the passphrase, takes away the button that had the focus: it goes back to the
  // passphrase button, not to the top of the page.
  const focusBack = useFocusBack<HTMLButtonElement>();

  useEffect(() => {
    let live = true;
    void call<VaultStatus>('vault_status')
      .then((value) => {
        if (!live) return;
        setStatus(value);
        // Seldom needed, so it is closed, except when the credentials do not open: the way out is in it.
        setOpen(value.state !== 'ready');
      })
      .catch((e) => live && notify(errorText(e), true));
    return () => {
      live = false;
    };
  }, []);

  function close() {
    focusBack.back();
    setEditing(false);
    setPassphrase('');
    setRepeat('');
    setDiffer(false);
    setProblem('');
  }
  async function run(work: () => Promise<VaultStatus>, message: string) {
    setBusy(true);
    try {
      setStatus(await work());
      close();
      notify(message);
    } catch (e) {
      setProblem(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  if (!status) return null;
  const locked = status.state !== 'ready';
  return (
    <Disclosure label={tr('Credenziali', 'Credentials')} open={open} onOpenChange={setOpen}>
      <Column gap="md">
        {locked ? (
          <VaultUnlock
            status={status}
            error={(message) => notify(message, true)}
            done={(next, message) => {
              setStatus(next);
              if (message) notify(message);
              changed();
            }}
          />
        ) : (
          <>
            <Text as="p" variant="muted">
              {status.protected
                ? tr(
                    'Password e accessi degli account sono cifrati con una chiave che Windows protegge per questo utente: copiata su un altro utente o computer, la cartella dei dati non li apre.',
                    'Account passwords and sign-ins are encrypted with a key that Windows protects for this user: copied to another user or computer, the data folder does not open them.',
                  )
                : tr(
                    'La chiave delle credenziali è ancora in chiaro nella cartella dei dati: Qamille prova a farla proteggere da Windows a ogni avvio.',
                    'The credentials key is still in clear in the data folder: Qamille tries to have Windows protect it at every start.',
                  )}
            </Text>
            <SettingRow
              label={
                <>
                  {tr('Frase di trasferimento', 'Transfer passphrase')}
                  {status.transfer && (
                    <>
                      {' '}
                      <Badge variant="secondary">{tr('Impostata', 'Set')}</Badge>
                    </>
                  )}
                </>
              }
              description={tr(
                'Per portare la cartella dei dati su un altro computer o utente senza accedere di nuovo agli account, scegli una frase di trasferimento: Qamille la chiederà là. Non viene salvata: se la dimentichi, sull’altro computer accedi di nuovo agli account.',
                'To take the data folder to another computer or user without signing in to the accounts again, choose a transfer passphrase: Qamille asks for it there. It is not saved: if you forget it, sign in to the accounts again on the other computer.',
              )}
              control={
                editing ? undefined : (
                  <Cluster>
                    <Button
                      ref={focusBack.ref}
                      variant="secondary"
                      disabled={busy || !status.protected}
                      onClick={() => setEditing(true)}
                    >
                      {status.transfer
                        ? tr('Cambia la frase', 'Change the passphrase')
                        : tr('Imposta una frase di trasferimento', 'Set a transfer passphrase')}
                    </Button>
                    {status.transfer && (
                      <Button
                        variant="text"
                        disabled={busy}
                        onClick={() =>
                          void run(
                            () => call<VaultStatus>('vault_remove_transfer_passphrase'),
                            tr('Frase di trasferimento rimossa.', 'Transfer passphrase removed.'),
                          )
                        }
                      >
                        {tr('Rimuovi la frase', 'Remove the passphrase')}
                      </Button>
                    )}
                  </Cluster>
                )
              }
            />
            {problem && <Note tone="error" title={problem} />}
            {editing && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (passphrase !== repeat) return setDiffer(true);
                  void run(
                    () => call<VaultStatus>('vault_set_transfer_passphrase', { passphrase }),
                    tr('Frase di trasferimento salvata.', 'Transfer passphrase saved.'),
                  );
                }}
              >
                <Column gap="md">
                  <FormField
                    label={tr('Nuova frase di trasferimento', 'New transfer passphrase')}
                    required
                    help={tr(
                      `Almeno ${MIN_TRANSFER_PASSPHRASE} caratteri. Annotala in un posto sicuro, fuori da questo computer.`,
                      `At least ${MIN_TRANSFER_PASSPHRASE} characters. Write it down somewhere safe, away from this computer.`,
                    )}
                  >
                    {/* The form takes the place of the button that opened it: the focus goes on in it. */}
                    <Input
                      type="password"
                      autoFocus
                      value={passphrase}
                      autoComplete="new-password"
                      spellCheck={false}
                      onChange={(e) => {
                        setPassphrase(e.currentTarget.value);
                        setDiffer(false);
                      }}
                    />
                  </FormField>
                  <FormField
                    label={tr('Ripeti la frase', 'Repeat the passphrase')}
                    required
                    error={differ ? tr('Le due frasi non coincidono.', 'The two passphrases differ.') : undefined}
                  >
                    <Input
                      type="password"
                      value={repeat}
                      autoComplete="new-password"
                      spellCheck={false}
                      onChange={(e) => {
                        setRepeat(e.currentTarget.value);
                        setDiffer(false);
                      }}
                    />
                  </FormField>
                  <Cluster>
                    {/* Outline: «Save changes» is the page's one solid button (Sigrid R3). */}
                    <Button variant="secondary" type="submit" disabled={busy || !longEnough(passphrase) || !repeat}>
                      {busy ? tr('Attendi…', 'Working…') : tr('Salva la frase', 'Save the passphrase')}
                    </Button>
                    <Button variant="text" type="button" disabled={busy} onClick={close}>
                      {tr('Annulla', 'Cancel')}
                    </Button>
                  </Cluster>
                </Column>
              </form>
            )}
          </>
        )}
      </Column>
    </Disclosure>
  );
}
