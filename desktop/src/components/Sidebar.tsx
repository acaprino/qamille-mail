// Sigrid keeps the toggle at the same spot in the header on the rail and beside the account chooser.
// Its navigation groups hold Qamille's folders, labels and workspace shortcuts.
import type { CSSProperties } from 'react';
import { useAppShell } from '../ui/AppShell';
import Avatar, { AvatarGroup } from '../ui/Avatar';
import Count from '../ui/Count';
import Icon from '../ui/Icon';
import { Cluster } from '../ui/Layout';
import Menu from '../ui/Menu';
import { NavItem } from '../ui/NavList';
import Select from '../ui/Select';
import { Sidebar as ShellSidebar, SidebarAccount, SidebarGroup } from '../ui/Sidebar';
import { accountHex } from '../lib/account-color';
import { desktop } from '../lib/api';
import { activityCenter, toggleActivityPanel } from '../lib/activity-center';
import type { Activity } from '../lib/activity';
import { folderLabel, tr } from '../lib/i18n';
import { useStore } from '../lib/store';
import { viewSidebar } from '../lib/view-sidebar';
import type { Folder, UndoAction, Workspace } from '../lib/types';
import ActivityCenter from './ActivityCenter';

export type SidebarProps = {
  workspace: Workspace;
  view: Folder;
  accountId: number | null;
  navigate: (v: Folder) => void;
  selectAccount: (id: number | null) => void;
  collapsed: boolean;
  onCollapsedChange: (collapsed: boolean) => void;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The live work of the activity center (sync, indexing, model, contacts). */
  activities: Activity[];
  undoActions: UndoAction[];
  openActivity: (activity: Activity) => void;
  showAllActivity: () => void;
};

const primary: [Folder, string][] = [
  ['Inbox', 'inbox'],
  ['Tasks', 'task'],
  ['Snoozed', 'clock'],
  ['Waiting', 'waiting'],
  ['Drafts', 'edit'],
  ['Sent', 'send'],
  ['Archive', 'archive'],
  ['Trash', 'trash'],
];
const iconSize = 16;
const iconStroke = 1.8;

/** A coloured dot for a label. */
const dot = (color: string) => <span className="label-dot" style={{ '--dot': color } as CSSProperties} />;

export default function Sidebar({
  workspace,
  view,
  accountId,
  navigate,
  selectAccount,
  collapsed,
  onCollapsedChange,
  open,
  onOpenChange,
  activities,
  undoActions,
  openActivity,
  showAllActivity,
}: SidebarProps) {
  const center = useStore(activityCenter);
  const extra = useStore(viewSidebar);
  // The folders and the labels are the mail's: a place that has rows of its own (the address books, the sections
  // of the settings) shows those in their place.
  const mail = extra.sections.length === 0;
  const historyInSidebar = useAppShell().sidebar === 'full' && !collapsed;
  const openHistory = historyInSidebar ? toggleActivityPanel : showAllActivity;
  // «You» is the name a new workspace starts with, not one the person chose.
  const typedName = workspace.settings.user_name;
  const userName = typedName && typedName !== 'You' ? typedName : tr('Utente', 'User');
  const userMenu = [
    { value: 'settings', label: folderLabel('Settings'), icon: 'settings', onSelect: () => navigate('Settings') },
    { value: 'history', label: tr('Cronologia delle attività', 'Activity history'), icon: 'history', onSelect: openHistory },
  ];
  const icon = (name: string) => <Icon name={name} size={iconSize} stroke={iconStroke} />;
  const allAccounts = tr('Tutti gli account', 'All accounts');
  // Under the person's name: the one mailbox, or how many there are.
  const mailboxes =
    workspace.accounts.length === 1
      ? workspace.accounts[0].email
      : workspace.accounts.length > 1
        ? tr(`${workspace.accounts.length} account di posta`, `${workspace.accounts.length} mail accounts`)
        : undefined;
  const avatars = workspace.accounts.map((account) => ({
    name: account.name || account.email, color: accountHex(account.color),
  }));
  // The account chooser is the head of the sidebar: the brand and the places are in the title bar.
  const header = (
    <Select
      aria-label={tr('Account', 'Account')}
      variant="soft"
      value={accountId === null ? 'all' : String(accountId)}
      onChange={(value) => selectAccount(value === 'all' ? null : Number(value))}
      items={[
        { value: 'all', label: allAccounts, mark: avatars.length > 1
          ? <Cluster aria-hidden="true"><AvatarGroup items={avatars} max={2} size="xs" surface="quiet" label={allAccounts} /></Cluster>
          : undefined },
        ...workspace.accounts.map((account, i) => ({
          value: String(account.id), label: account.name || account.email,
          description: account.name && account.name !== account.email ? account.email : undefined,
          mark: <Avatar {...avatars[i]} size="xs" decorative />,
        })),
      ]}
    />
  );
  return (
    <ShellSidebar
      aria-label={tr('Barra laterale', 'Sidebar')}
      collapsed={collapsed}
      open={open}
      onOpenChange={onOpenChange}
      onCollapsedChange={onCollapsedChange}
      toggle="head-start"
      storageKey="qamille:sidebar-width"
      animated
      header={header}
      footer={
        <>
          <ActivityCenter
            activities={activities}
            undoActions={undoActions}
            accounts={workspace.accounts}
            openActivity={openActivity}
            showAll={showAllActivity}
          />
          {/* The person's row is the whole button of their menu; on the rail Sigrid keeps it as the avatar alone. */}
          <Menu
            label={tr('Menu utente', 'User menu')}
            trigger={<SidebarAccount name={userName} description={mailboxes} />}
            items={userMenu}
          />
        </>
      }
    >
      {mail && (
        <>
        <SidebarGroup label={tr('Cartelle', 'Folders')}>
          {primary.map(([id, name]) => (
            <NavItem
              key={id}
              active={view === id}
              onClick={() => navigate(id)}
              icon={icon(name)}
              end={workspace.counts[id] ? <Count value={workspace.counts[id]} /> : undefined}
              railIndicator
            >
              {folderLabel(id)}
            </NavItem>
          ))}
        </SidebarGroup>
        {/* The labels all have the same mark: on the rail they are one button that opens them as a list to search,
            and the closed heading names the label one is in. */}
        <SidebarGroup
          label={tr('Etichette', 'Labels')}
          icon={icon('tag')}
          collapsible
          defaultOpen={false}
          rail="menu"
          currentLabel={view.startsWith('label:') ? view.slice('label:'.length) : false}
        >
          {workspace.labels.map((label, i) => (
            <NavItem key={label} active={view === `label:${label}`} onClick={() => navigate(`label:${label}`)} icon={dot(`var(--label-${(i % 5) + 1})`)}>
              {label}
            </NavItem>
          ))}
        </SidebarGroup>
        </>
      )}
      {!mail &&
        extra.sections.map((section) => (
          <SidebarGroup key={section.id} label={section.label} className={section.className}>
            {section.entries.map((entry) => (
              <NavItem
                key={entry.id}
                active={entry.active}
                aria-pressed={entry.pressed}
                icon={entry.dot ? dot(entry.dot) : entry.icon ? icon(entry.icon) : undefined}
                description={entry.description}
                end={
                  entry.count ? (
                    <Count value={entry.count} />
                  ) : entry.pressed ? (
                    <Icon name="check" size={14} />
                  ) : undefined
                }
                onClick={entry.onSelect}
              >
                {entry.label}
              </NavItem>
            ))}
          </SidebarGroup>
        ))}
      <div className="mt-auto">
        {/* The app's own rows: what happened, and how Qamille is set up. They are the last of the sidebar in every
            place, so they stay where they are when the rows above change with the view (R14). */}
        <SidebarGroup>
          {/* A count on the history means an error or a failed action the user has not seen yet. */}
          <NavItem
            data-activity="toggle"
            active={!historyInSidebar && view === 'Activity'}
            icon={icon('history')}
            onClick={openHistory}
            aria-expanded={historyInSidebar ? center.open : undefined}
            aria-controls={historyInSidebar ? 'activity-panel' : undefined}
            aria-label={
              center.unseen > 0
                ? tr('Cronologia delle attività: ci sono errori da vedere', 'Activity history: there are errors to see')
                : tr('Cronologia delle attività', 'Activity history')
            }
            end={center.unseen > 0 ? <Count value={center.unseen} /> : undefined}
          >
            {tr('Cronologia delle attività', 'Activity history')}
          </NavItem>
          <NavItem active={view === 'Settings'} icon={icon('settings')} onClick={() => navigate('Settings')}>
            {folderLabel('Settings')}
          </NavItem>
        </SidebarGroup>
      </div>
    </ShellSidebar>
  );
}
