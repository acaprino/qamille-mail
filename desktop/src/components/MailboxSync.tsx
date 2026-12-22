// The mailboxes that follow the person between computers (sync spec S9): the state of the synchronization, its general
// switch and the mailboxes removed on another computer. Each mailbox's own switch is in its row (AccountsSettings).
import { useEffect, useRef, useState } from 'react';
import Button from '../ui/Button';
import { SettingRow } from '../ui/Field';
import { Column, Section, Text } from '../ui/Layout';
import Note from '../ui/Note';
import Switch from '../ui/Switch';
import { call, errorText } from '../lib/api';
import { openExternal } from '../lib/external-link';
import { tr } from '../lib/i18n';
import { regionalLocale } from '../lib/regional';
import {
  GOOGLE_PERMISSIONS_URL,
  canTurnOn,
  removalText,
  retryable,
  revokeText,
  statusText,
  type MailboxRevoke,
  type RemovalNotice,
  type SyncStatus,
} from '../lib/mailbox-sync';

function lastTime(seconds: number): string {
  return new Date(seconds * 1000).toLocaleString(regionalLocale(), { dateStyle: 'short', timeStyle: 'short' });
}

/** The state of the synchronization, read again every 15 seconds and after each change made here. */
export function useMailboxSync(accounts: number, notify: (message: string, error?: boolean) => void) {
  const [status, setStatus] = useState<SyncStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const latest = useRef(0);
  const report = useRef(notify);
  report.current = notify;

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
  }, [accounts]);

  async function run(work: () => Promise<void>) {
    setBusy(true);
    try {
      await work();
      await load();
    } catch (error) {
      report.current(errorText(error), true);
    } finally {
      setBusy(false);
    }
  }
  return { status, busy, run, load, active: !!status && status.mode !== 'no_server' && status.mode !== 'unavailable' };
}

export type MailboxSyncProps = {
  sync: ReturnType<typeof useMailboxSync>;
  /** Asks before the mailbox that went away elsewhere is removed here too. */
  removeHere: (notice: RemovalNotice) => void;
  /** Opens the settings where a server is connected. */
  openCompute: () => void;
};

export default function MailboxSync({ sync: { status, busy, run, active }, removeHere, openCompute }: MailboxSyncProps) {
  const text = statusText(status, lastTime);
  const state = tr(text.it, text.en);
  const everywhere = tr('Sincronizza le caselle tra i miei computer', 'Sync my mailboxes between my computers');
  return (
    <Section level={3} title={tr('Sincronizzazione delle caselle', 'Mailbox synchronization')}>
      {active ? (
        <SettingRow
          label={everywhere}
          description={<span role="status">{state}</span>}
          control={
            <Switch
              aria-label={everywhere}
              checked={!!status?.enabled && status.consented}
              disabled={busy || (!status?.enabled && !canTurnOn(status))}
              onChange={(on) => void run(() => call('sync_set_enabled', { enabled: on }))}
            />
          }
          details={{
            label: tr('Come funziona', 'How it works'),
            children: (
              <Text as="p" variant="muted">
                {tr(
                  'Il comando generale mette in pausa gli scambi su questo computer. Per togliere dal server una casella e le sue credenziali, lascialo attivo e disattiva la sincronizzazione nel menu di quella casella. La rimozione richiede un successivo allineamento riuscito.',
                  'The main switch pauses sync on this computer. To remove a mailbox and its credentials from the server, keep it on and switch off sync in that mailbox’s menu. Removal requires a subsequent successful sync.',
                )}
              </Text>
            ),
          }}
        />
      ) : status?.mode === 'no_server' ? (
        <SettingRow label={everywhere} description={state} onClick={openCompute} />
      ) : (
        <Text as="p" variant="muted" role="status">{state}</Text>
      )}
      {!!status?.removals.length && (
        <Column gap="sm">
          {status.removals.map((notice) => {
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
                      onClick={() => removeHere(notice)}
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
        </Column>
      )}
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
