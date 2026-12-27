// Settings → Accounts: the mailboxes connected here, a row each with what is wrong with it and what can be done, and
// under them the button that adds one. What takes time (a connection, a removal) goes on in the background: its row or a
// notice says so, and the page stays in use.
import { useEffect, useRef, useState } from 'react';
import Avatar from '../ui/Avatar';
import Badge from '../ui/Badge';
import Button from '../ui/Button';
import ConfirmDialog from '../ui/ConfirmDialog';
import Empty from '../ui/Empty';
import Icon from '../ui/Icon';
import { ItemList, ItemRow } from '../ui/ItemList';
import { Cluster, Column, TextList } from '../ui/Layout';
import Menu, { type MenuItem } from '../ui/Menu';
import Note from '../ui/Note';
import { accountHex } from '../lib/account-color';
import { call, errorText } from '../lib/api';
import { backendText, tr } from '../lib/i18n';
import type { MailSyncStatus } from '../lib/mail-sync';
import { isPec } from '../lib/pec';
import type { Account, MailboxConnection, Workspace } from '../lib/types';
import AddAccount from './AddAccount';
import MailboxSync, { useMailboxSync } from './MailboxSync';

export type AccountsSettingsProps = {
  workspace: Workspace;
  syncStatus: MailSyncStatus;
  /** A Google sign-in waits in the browser: its window can be hidden and shown again. */
  googlePending: boolean;
  signInWithGoogle: (loginHint?: string) => void;
  /** Opens the guide to one's own Google client: absent where the edition carries one. */
  googleGuide?: () => void;
  openDrafts: () => void;
  openCompute: () => void;
  changed: (connection?: MailboxConnection) => void;
  notify: (message: string, error?: boolean) => void;
};

type Removal = { email: string; accountId?: number; itemId?: string };

export default function AccountsSettings({
  workspace: { accounts, drafts },
  syncStatus,
  googlePending,
  signInWithGoogle,
  googleGuide,
  openDrafts,
  openCompute,
  changed,
  notify,
}: AccountsSettingsProps) {
  const sync = useMailboxSync(accounts.length, notify);
  const switches = new Map((sync.status?.mailboxes ?? []).map((box) => [box.account_id, box]));
  const [adding, setAdding] = useState(false);
  // The mailbox whose password that window renews; null when it adds one.
  const [renewing, setRenewing] = useState<number | null>(null);
  const [asking, setAsking] = useState<Removal | null>(null);
  // The mailboxes being removed: each row says so until the workspace comes back without it.
  const [leaving, setLeaving] = useState<number[]>([]);
  const addButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const still = leaving.filter((id) => accounts.some((account) => account.id === id));
    if (still.length === leaving.length) return;
    setLeaving(still);
    // The row went away with the focus in it.
    if (document.activeElement === document.body) addButton.current?.focus();
  }, [accounts, leaving]);

  function openWindow(id: number | null) {
    setRenewing(id);
    setAdding(true);
  }
  const sameAddress = (email: string) => accounts.find((account) => account.kind !== 'Sample' && account.email.toLowerCase() === email.toLowerCase())?.id;
  async function remove({ email, accountId = sameAddress(email), itemId }: Removal) {
    setAsking(null);
    if (accountId !== undefined) setLeaving((now) => [...now, accountId]);
    try {
      if (itemId) await call('sync_resolve_removal', { itemId, removeHere: true });
      else await call('account_remove', { accountId });
      changed();
      await sync.load();
    } catch (error) {
      setLeaving((now) => now.filter((id) => id !== accountId));
      notify(errorText(error), true);
    }
  }

  const asked = asking && accounts.find((account) => account.id === (asking.accountId ?? sameAddress(asking.email)));
  const lost = asked ? drafts.filter((draft) => draft.account_id === asked.id) : [];
  const scheduled = lost.filter((draft) => draft.send_at != null).length;

  // While the synchronization is off no mailbox has a switch of its own, and none is the exception.
  const shared = sync.active && !!sync.status?.enabled;
  function row(account: Account) {
    const sample = account.kind === 'Sample';
    const certified = isPec(account);
    const mail = account.kind === 'Gmail' ? syncStatus.accounts.find((state) => state.account_id === account.id) : undefined;
    const box = switches.get(account.id);
    const goingAway = leaving.includes(account.id);
    const reconnect = mail?.needs_reconnect || box?.needs_reconnect;
    const items: MenuItem[] = [
      { value: 'remove', label: tr('Rimuovi la casella…', 'Remove the mailbox…'), icon: 'trash', destructive: true, onSelect: () => setAsking({ email: account.email, accountId: account.id }) },
    ];
    if (shared && !certified) {
      const enabled = box?.enabled ?? true;
      items.unshift({
        value: 'sync',
        label: tr('Sincronizza tra i miei computer', 'Sync between my computers'),
        checked: enabled,
        disabled: sync.busy,
        onSelect: () => void sync.run(() => call('sync_set_mailbox', { accountId: account.id, enabled: !enabled })),
      });
    }
    // Only what is out of the ordinary: a mailbox that works says nothing.
    const facts = [
      goingAway && tr('Rimozione in corso…', 'Removing…'),
      box?.removal_pending && tr('Rimozione dal server in attesa di conferma', 'Server removal awaiting confirmation'),
      shared && !box?.removal_pending && (certified || box?.enabled === false) && tr('Solo su questo computer', 'Only on this computer'),
    ].filter((fact) => !!fact);
    return (
      <ItemRow
        key={account.id}
        plain
        title={account.name || account.email}
        description={account.name && account.name !== account.email ? account.email : undefined}
        facts={facts.map((text) => ({ text }))}
        leading={<Avatar name={account.name || account.email} color={accountHex(account.color)} size="sm" decorative />}
        end={
          sample ? (
            <Badge variant="secondary">{tr('Esempio', 'Sample')}</Badge>
          ) : (
            !reconnect && !!mail?.errors.length && <Badge variant="secondary" tone="warning">{tr('Sincronizzazione incompleta', 'Sync incomplete')}</Badge>
          )
        }
        contextualActions={false}
        actions={
          !sample && (
            <>
              {reconnect && (
                <Button
                  variant="secondary"
                  disabled={goingAway || (!!account.oauth_client_id && googlePending)}
                  aria-label={tr(`Ricollega ${account.email}`, `Reconnect ${account.email}`)}
                  onClick={() => (account.oauth_client_id ? signInWithGoogle(account.email) : openWindow(account.id))}
                >
                  {tr('Ricollega', 'Reconnect')}
                </Button>
              )}
              <Menu
                label={tr(`Azioni per ${account.email}`, `Actions for ${account.email}`)}
                tip={tr('Altre azioni', 'More actions')}
                trigger={
                  <Button variant="icon" disabled={goingAway} aria-label={tr(`Azioni per ${account.email}`, `Actions for ${account.email}`)}>
                    <Icon name="more" size={18} />
                  </Button>
                }
                items={items}
              />
            </>
          )
        }
      />
    );
  }

  const add = (
    <Cluster>
      <Button ref={addButton} variant="secondary" onClick={() => openWindow(null)}>
        <Icon name="plus" size={16} />
        {tr('Aggiungi account', 'Add account')}
      </Button>
      {googlePending && (
        <Button variant="text" onClick={() => signInWithGoogle()}>
          {tr('Mostra avanzamento accesso', 'Show sign-in progress')}
        </Button>
      )}
    </Cluster>
  );
  const problems = (sync.status?.mailboxes ?? []).flatMap((box) => {
    const email = accounts.find((account) => account.id === box.account_id)?.email;
    return box.problem && email ? [{ email, text: backendText(box.problem) }] : [];
  });
  return (
    <>
      {accounts.length > 0 ? (
        <Column gap="md">
          <ItemList flush divided aria-label={tr('Account configurati', 'Configured accounts')}>
            {accounts.map(row)}
          </ItemList>
          {problems.map(({ email, text }) => <Note key={email} tone="warning" title={email}>{text}</Note>)}
          {add}
        </Column>
      ) : (
        <Empty
          icon={<Icon name="mail" size={16} />}
          title={tr('Nessun account collegato', 'No account connected')}
          description={tr('Collega Gmail, Google Workspace o una casella PEC.', 'Connect Gmail, Google Workspace or a PEC mailbox.')}
          action={add}
        />
      )}
      <MailboxSync sync={sync} openCompute={openCompute} removeHere={(notice) => setAsking({ email: notice.email, itemId: notice.item_id })} />
      <AddAccount
        key={renewing ?? 'new'}
        open={adding}
        close={() => setAdding(false)}
        renewing={accounts.find((account) => account.id === renewing)}
        signInWithGoogle={signInWithGoogle}
        googleGuide={accounts.some((account) => account.kind === 'Gmail' && !isPec(account)) ? undefined : googleGuide}
        connected={(connection, message) => {
          changed(connection);
          notify(message);
        }}
        notify={notify}
      />
      <ConfirmDialog
        open={!!asking}
        onOpenChange={(open) => !open && setAsking(null)}
        title={asking ? tr(`Rimuovere ${asking.email} da questo computer?`, `Remove ${asking.email} from this computer?`) : ''}
        description={tr('I messaggi presso il fornitore restano disponibili.', 'Messages at your mail provider remain available.')}
        confirmLabel={tr('Rimuovi la casella', 'Remove the mailbox')}
        onConfirm={() => asking && void remove(asking)}
      >
        <TextList
          items={[
            isPec(asked ?? undefined) && tr(
              'Gli originali delle PEC e le ricevute conservati su questo computer verranno eliminati: quelli che non sono più presso il gestore andranno persi.',
              'The original certified messages and receipts kept on this computer will be deleted: those no longer at the provider will be lost.',
            ),
            tr('La posta scaricata e le azioni annullabili verranno eliminate da qui.', 'Downloaded mail and undoable actions will be removed from here.'),
            lost.length > 0 && tr(
              `Anche le bozze locali (${lost.length}${scheduled ? `, di cui ${scheduled} programmate` : ''}): salva altrove quelle che vuoi conservare.`,
              `So will the local drafts (${lost.length}${scheduled ? `, including ${scheduled} scheduled` : ''}): save those you want to keep elsewhere.`,
            ),
            tr('Gli invii in attesa saranno annullati.', 'Pending deliveries will be cancelled.'),
            !!asking && !asking.itemId && !isPec(asked ?? undefined) && tr(
              'Se la casella è sincronizzata, la configurazione viene rimossa anche dal server Qamille al prossimo allineamento riuscito. Sugli altri computer potrai scegliere se tenerla.',
              'If this mailbox is synchronized, its configuration is also removed from the Qamille server on the next successful sync. On your other computers you can choose to keep it.',
            ),
          ]}
        />
        {lost.length > 0 && (
          <Cluster>
            <Button
              variant="secondary"
              onClick={() => {
                setAsking(null);
                openDrafts();
              }}
            >
              {tr('Controlla le bozze', 'Review drafts')}
            </Button>
          </Cluster>
        )}
      </ConfirmDialog>
    </>
  );
}
