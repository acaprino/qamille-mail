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
import type { Account } from '../lib/types';

export type MailboxSyncProps = {
  accounts: Account[];
  changed: () => void;
  notify: (message: string, error?: boolean) => void;
};

function lastTime(seconds: number): string {
  return new Date(seconds * 1000).toLocaleString(regionalLocale(), { dateStyle: 'short', timeStyle: 'short' });
}

/** Settings → Accounts → «Sincronizzazione delle caselle» (sync spec S9): the state, the general
 *  switch, the mailboxes removed on another computer and the switch of each mailbox. */
export default function MailboxSync({ accounts, changed, notify }: MailboxSyncProps) {
  const [status, setStatus] = useState<SyncStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState<number | null>(null);
  // The «Remove the mailbox» button whose question is open: «Cancel» gives the focus back to it.
  const asker = useRef<HTMLButtonElement | null>(null);
  const props = useRef({ changed, notify });
  props.current = { changed, notify };

  async function load() {
    try {
      setStatus(await call<SyncStatus>('sync_status'));
    } catch {
      setStatus(null);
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
              'Le caselle, con le loro credenziali, stanno sul server per ritrovarle sugli altri tuoi computer.',
              'Your mailboxes, with their credentials, are kept on the server so you find them on your other computers.',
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
                    onClick={() =>
                      void run(async () => {
                        await call('sync_resolve_removal', { itemId: notice.item_id, removeHere: true });
                        props.current.changed();
                      })
                    }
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
        {active &&
          real.map((account) => {
            const box = switches.get(account.id);
            const said = [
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
                          setRemoving(account.id);
                        }}
                      >
                        {tr('Rimuovi la casella', 'Remove the mailbox')}
                      </Button>
                      <Switch
                        aria-label={tr(`Sincronizza ${account.email}`, `Sync ${account.email}`)}
                        checked={box?.enabled ?? true}
                        disabled={busy || !status?.enabled}
                        onChange={(on) => void run(() => call('sync_set_mailbox', { accountId: account.id, enabled: on }))}
                      />
                    </Cluster>
                  }
                />
                {removing === account.id && (
                  <Note
                    tone="warning"
                    title={tr('Rimuovere la casella e la posta scaricata da questo computer?', 'Remove the mailbox and its downloaded mail from this computer?')}
                    actions={
                      <>
                        <Button
                          variant="secondary"
                          disabled={busy}
                          onClick={() =>
                            void run(async () => {
                              await call('account_remove', { accountId: account.id });
                              setRemoving(null);
                              props.current.changed();
                            })
                          }
                        >
                          {tr('Rimuovi', 'Remove')}
                        </Button>
                        {/* The question starts on Cancel, so a stray Enter removes nothing. */}
                        <Button
                          variant="text"
                          autoFocus
                          onClick={() => {
                            asker.current?.focus();
                            setRemoving(null);
                          }}
                        >
                          {tr('Annulla', 'Cancel')}
                        </Button>
                      </>
                    }
                  >
                    {tr(
                      'Se la casella è sincronizzata, la configurazione viene rimossa anche dal server Qamille. Sugli altri computer potrai scegliere se tenerla. I messaggi presso il fornitore restano disponibili.',
                      'If this mailbox is synchronized, its configuration is also removed from the Qamille server. On your other computers you can choose to keep it. Messages at your mail provider remain available.',
                    )}
                  </Note>
                )}
              </Fragment>
            );
          })}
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
