import { Fragment, useEffect, useRef, useState } from 'react';
import Button from '../ui/Button';
import { SettingRow } from '../ui/Field';
import Icon from '../ui/Icon';
import { Cluster, Column, Section, Text } from '../ui/Layout';
import Note from '../ui/Note';
import Switch from '../ui/Switch';
import { call, errorText } from '../lib/api';
import { openExternal } from '../lib/external-link';
import { backendText, tr } from '../lib/i18n';
import { regionalLocale } from '../lib/regional';
import {
  GOOGLE_PERMISSIONS_URL,
  canTurnOn,
  removalText,
  retryable,
  revokeText,
  statusText,
  type MailboxRevoke,
  type SyncStatus,
} from '../lib/mailbox-sync';
import { isPec } from '../lib/pec';
import type { Account, Draft } from '../lib/types';

export type MailboxSyncProps = {
  accounts: Account[];
  drafts: Draft[];
  openDrafts: () => void;
  changed: () => void;
  notify: (message: string, error?: boolean) => void;
};

function lastTime(seconds: number): string {
  return new Date(seconds * 1000).toLocaleString(regionalLocale(), { dateStyle: 'short', timeStyle: 'short' });
}

/** Settings → Accounts → «Sincronizzazione delle caselle» (sync spec S9): the state, the general
 *  switch, the mailboxes removed on another computer and the switch of each mailbox. */
export default function MailboxSync({ accounts, drafts = [], openDrafts, changed, notify }: MailboxSyncProps) {
  const [status, setStatus] = useState<SyncStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState<{ email: string; accountId?: number; itemId?: string } | null>(null);
  const latest = useRef(0);
  // The «Remove the mailbox» button whose question is open: «Cancel» gives the focus back to it.
  const asker = useRef<HTMLButtonElement | null>(null);
  const props = useRef({ changed, notify });
  props.current = { changed, notify };

  async function load() {
    const request = ++latest.current;
    try {
      const next = await call<SyncStatus>('sync_status');
      if (request === latest.current) setStatus(next);
    } catch {
      if (request === latest.current) setStatus(null);
    }
  }
  useEffect(() => {
    void load();
    const timer = setInterval(() => void load(), 15000);
    return () => clearInterval(timer);
  }, [accounts.length]);

  async function run(work: () => Promise<void>) {
    setBusy(true);
    try {
      await work();
      await load();
    } catch (error) {
      props.current.notify(errorText(error), true);
    } finally {
      setBusy(false);
    }
  }

  const real = accounts.filter((account) => account.kind !== 'Sample');
  const affected = removing ? drafts.filter((draft) => removing.accountId !== undefined
    ? draft.account_id === removing.accountId
    : real.some((account) => account.id === draft.account_id && account.email.toLowerCase() === removing.email.toLowerCase())) : [];
  const certified = !!removing && isPec(real.find((account) => account.id === removing.accountId));
  const scheduled = affected.filter((draft) => draft.send_at != null).length;
  const text = statusText(status, lastTime);
  const switches = new Map((status?.mailboxes ?? []).map((box) => [box.account_id, box]));
  const active = !!status && status.mode !== 'no_server' && status.mode !== 'unavailable';

  const everywhere = tr('Sincronizza le caselle tra i miei computer', 'Sync my mailboxes between my computers');
  return (
    <Section level={3} icon={<Icon name="refresh" size={16} />} title={tr('Sincronizzazione delle caselle', 'Mailbox synchronization')}>
      <Text as="p" variant="muted" role="status">
        {tr(text.it, text.en)}
      </Text>
      <Column gap="xs">
        {active && (
          <SettingRow
            label={everywhere}
            description={tr(
              'Il comando generale mette in pausa gli scambi su questo computer. Per rimuovere una casella e le sue credenziali dal server, lascia attivo il comando generale e disattiva la singola casella. La rimozione richiede un successivo allineamento riuscito.',
              'The main switch pauses sync on this computer. To remove a mailbox and its credentials from the server, keep sync on and switch off that mailbox. Removal requires a subsequent successful sync.',
            )}
            control={
              <Switch
                aria-label={everywhere}
                checked={!!status?.enabled && status.consented}
                disabled={busy || (!status?.enabled && !canTurnOn(status))}
                onChange={(on) => void run(() => call('sync_set_enabled', { enabled: on }))}
              />
            }
          />
        )}
        {(status?.removals ?? []).map((notice) => {
          const line = removalText(notice);
          return (
            <Note
              key={notice.item_id}
              tone="warning"
              title={tr(line.it, line.en)}
              actions={
                <>
                  {/* With two notices the buttons would sound alike: each name says its mailbox, after the words it shows. */}
                  <Button
                    variant="secondary"
                    aria-label={tr(`Rimuovi anche qui: casella ${notice.email}`, `Remove here too: mailbox ${notice.email}`)}
                    disabled={busy}
                    onClick={(event) => {
                      asker.current = event.currentTarget;
                      setRemoving({ email: notice.email, itemId: notice.item_id });
                    }}
                  >
                    {tr('Rimuovi anche qui', 'Remove here too')}
                  </Button>
                  <Button
                    variant="text"
                    aria-label={tr(`Tienila solo qui: casella ${notice.email}`, `Keep it only here: mailbox ${notice.email}`)}
                    disabled={busy}
                    onClick={() => void run(() => call('sync_resolve_removal', { itemId: notice.item_id, removeHere: false }))}
                  >
                    {tr('Tienila solo qui', 'Keep it only here')}
                  </Button>
                </>
              }
            />
          );
        })}
        {real.map((account) => {
            const box = switches.get(account.id);
            const said = [
              active && isPec(account) && tr('Una casella PEC resta solo su questo computer.', 'A PEC mailbox stays only on this computer.'),
              box?.removal_pending && tr(
                'Rimozione dal server in attesa di conferma. Lascia attiva la sincronizzazione generale.',
                'Server removal is awaiting confirmation. Keep the main sync switch on.',
              ),
              box?.needs_reconnect &&
                tr('Accesso revocato: ricollega la casella con Google.', 'Access revoked: connect the mailbox again with Google.'),
              box?.problem && backendText(box.problem),
            ].filter(Boolean);
            return (
              <Fragment key={account.id}>
                {/* The mailbox is the row's name; its switch at the end, as the one above it. */}
                <SettingRow
                  label={account.email}
                  description={said.length ? said.join(' ') : undefined}
                  control={
                    <Cluster wrap={false}>
                      {/* Its name says which mailbox, after the words it shows. It stays enabled while its question is
                          open, so «Cancel» can give the focus back to it. */}
                      <Button
                        variant="text"
                        aria-label={tr(`Rimuovi la casella ${account.email}`, `Remove the mailbox ${account.email}`)}
                        disabled={busy}
                        onClick={(event) => {
                          asker.current = event.currentTarget;
                          setRemoving({ email: account.email, accountId: account.id });
                        }}
                      >
                        {tr('Rimuovi la casella', 'Remove the mailbox')}
                      </Button>
                      {active && !isPec(account) && <Switch
                        aria-label={tr(`Sincronizza ${account.email}`, `Sync ${account.email}`)}
                        checked={box?.enabled ?? true}
                        disabled={busy || !status?.enabled}
                        onChange={(on) => void run(() => call('sync_set_mailbox', { accountId: account.id, enabled: on }))}
                      />}
                    </Cluster>
                  }
                />
              </Fragment>
            );
          })}
        {removing && (
          <Note
            tone="warning"
            title={tr(`Rimuovere ${removing.email} da questo computer?`, `Remove ${removing.email} from this computer?`)}
            actions={
              <>
                <Button variant="secondary" disabled={busy} onClick={() =>
                  void run(async () => {
                    if (removing.itemId) await call('sync_resolve_removal', { itemId: removing.itemId, removeHere: true });
                    else await call('account_remove', { accountId: removing.accountId });
                    setRemoving(null);
                    props.current.changed();
                  })}>
                  {tr('Rimuovi', 'Remove')}
                </Button>
                {affected.length > 0 && (
                  <Button variant="secondary" disabled={busy} onClick={openDrafts}>
                    {tr('Controlla le bozze', 'Review drafts')}
                  </Button>
                )}
                <Button variant="text" autoFocus disabled={busy} onClick={() => {
                  asker.current?.focus();
                  setRemoving(null);
                }}>
                  {tr('Annulla', 'Cancel')}
                </Button>
              </>
            }
          >
            {certified && tr(
              'Gli originali delle PEC e le ricevute conservati su questo computer verranno eliminati: quelli che non sono più presso il gestore andranno persi. ',
              'The original certified messages and receipts kept on this computer will be deleted: those no longer at the provider will be lost. ',
            )}
            {tr(
              `Verranno eliminati la posta scaricata, le azioni annullabili e le bozze locali (${affected.length}, di cui ${scheduled} programmate). Gli invii in attesa saranno annullati. Salva altrove le bozze che vuoi conservare. I messaggi presso il fornitore restano disponibili.`,
              `Downloaded mail, undoable actions and local drafts (${affected.length}, including ${scheduled} scheduled) will be removed. Pending deliveries will be cancelled. Save drafts you want to keep elsewhere. Messages at your mail provider remain available.`,
            )}
            {!removing.itemId && !certified && tr(
              ' Se la casella è sincronizzata, la configurazione viene rimossa anche dal server Qamille al prossimo allineamento riuscito. Sugli altri computer potrai scegliere se tenerla.',
              ' If this mailbox is synchronized, its configuration is also removed from the Qamille server on the next successful sync. On your other computers you can choose to keep it.',
            )}
          </Note>
        )}
      </Column>
    </Section>
  );
}

/** What `sync_revoke_all` did, for the «Dispositivi» section. */
export function RevokeReport({
  results,
  onRetry,
  onError,
  busy,
}: {
  results: MailboxRevoke[];
  onRetry: () => void;
  /** The link to the Google account could not be opened. */
  onError: (message: string) => void;
  busy: boolean;
}) {
  if (results.length === 0) return null;
  const failed = retryable(results).length > 0;
  // What the revocation did, one line per mailbox: a Note that stays until the page changes, a warning while some
  // mailbox is still to revoke, with the two ways out.
  return (
    <Note
      tone={failed ? 'warning' : 'info'}
      title={tr('Accessi alle caselle', "The mailboxes' access")}
      items={results.map((result) => {
        const line = revokeText(result);
        return tr(line.it, line.en);
      })}
      actions={
        failed && (
          <>
            <Button variant="secondary" disabled={busy} onClick={onRetry}>
              {tr('Riprova', 'Try again')}
            </Button>
            <a href={GOOGLE_PERMISSIONS_URL} target="_blank" rel="noreferrer" onClick={(event) => void openExternal(event, onError)}>
              {tr('Permessi del tuo account Google', 'Permissions of your Google account')}
            </a>
          </>
        )
      }
    />
  );
}
