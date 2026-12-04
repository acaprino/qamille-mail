// Sigrid's sidebar puts the account and its collapse toggle in the header.
// Its navigation groups hold Qamille's folders, labels and workspace shortcuts.
import type { CSSProperties } from 'react';
import { useAppShell } from '../ui/AppShell';
import Avatar from '../ui/Avatar';
import Button from '../ui/Button';
import Count from '../ui/Count';
import Icon from '../ui/Icon';
import Kbd from '../ui/Kbd';
import Menu from '../ui/Menu';
import { NavItem } from '../ui/NavList';
import Select from '../ui/Select';
import { Sidebar as ShellSidebar, SidebarGroup, SidebarRow } from '../ui/Sidebar';
import { desktop } from '../lib/api';
import { activityCenter, toggleActivityPanel } from '../lib/activity-center';
import type { Activity } from '../lib/activity';
import { folderLabel, tr } from '../lib/i18n';
import { useStore } from '../lib/store';
import type { Folder, UndoAction, Workspace } from '../lib/types';
import ActivityCenter from './ActivityCenter';

/** An account's colour, [r, g, b, …] in 0..255, as #rrggbb. */
const hexOf = (rgb: number[]) => `#${rgb.slice(0, 3).map((n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0')).join('')}`;

export type SidebarProps = {
  workspace: Workspace;
  view: Folder;
  accountId: number | null;
  navigate: (v: Folder) => void;
  selectAccount: (id: number | null) => void;
  compose: () => void;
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

/** A coloured dot: the colour of a label or of an account. */
const dot = (color: string) => <span className="label-dot" style={{ '--dot': color } as CSSProperties} />;

export default function Sidebar({
  workspace,
  view,
  accountId,
  navigate,
  selectAccount,
  compose,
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
  const historyInSidebar = useAppShell().sidebar === 'full' && !collapsed;
  const openHistory = historyInSidebar ? toggleActivityPanel : showAllActivity;
  const userName = workspace.settings.user_name || tr('Utente', 'User');
  const userMenu = [
    { value: 'settings', label: folderLabel('Settings'), icon: 'settings', onSelect: () => navigate('Settings') },
    { value: 'history', label: tr('Cronologia delle attività', 'Activity history'), icon: 'history', onSelect: openHistory },
  ];
  const icon = (name: string) => <Icon name={name} size={iconSize} stroke={iconStroke} />;
  // The account chooser is the head of the sidebar: the brand and the places are in the title bar.
  const header = (
    <Select
      aria-label={tr('Account', 'Account')}
      value={accountId === null ? 'all' : String(accountId)}
      onChange={(value) => selectAccount(value === 'all' ? null : Number(value))}
      items={[
        { value: 'all', label: tr('Tutti gli account', 'All accounts') },
        ...workspace.accounts.map((account) => ({ value: String(account.id), label: account.name, mark: dot(hexOf(account.color)) })),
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
      toggle="head"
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
          <SidebarRow
            leading={<Avatar name={userName} size="xs" decorative />}
            end={
              <Menu
                label={tr('Menu utente', 'User menu')}
                tip={tr('Menu utente', 'User menu')}
                trigger={
                  <Button variant="icon" aria-label={tr('Menu utente', 'User menu')}>
                    <Icon name="more" size={16} />
                  </Button>
                }
                items={userMenu}
              />
            }
          >
            {userName}
          </SidebarRow>
        </>
      }
    >
      <SidebarGroup>
        <NavItem className="compose-main" icon={icon('edit')} end={<Kbd>N</Kbd>} aria-keyshortcuts="N" onClick={compose}>
          {tr('Nuovo messaggio', 'New message')}
        </NavItem>
      </SidebarGroup>
      <SidebarGroup label={tr('Cartelle', 'Folders')}>
        {primary.map(([id, name]) => (
          <NavItem
            key={id}
            active={view === id}
            onClick={() => navigate(id)}
            icon={icon(name)}
            end={workspace.counts[id] ? <Count value={workspace.counts[id]} /> : undefined}
          >
            {folderLabel(id)}
          </NavItem>
        ))}
      </SidebarGroup>
      <SidebarGroup label={tr('Etichette', 'Labels')} collapsible defaultOpen={false}>
        {workspace.labels.map((label, i) => (
          <NavItem key={label} active={view === `label:${label}`} onClick={() => navigate(`label:${label}`)} icon={dot(`var(--label-${(i % 5) + 1})`)}>
            {label}
          </NavItem>
        ))}
      </SidebarGroup>
      {/* The app's own rows: what happened, and how Qamille is set up. The places (calendar, contacts…) are in the title bar. */}
      <SidebarGroup>
        {/* A count on the history means an error or a failed action the user has not seen yet. */}
        <NavItem
          className="activity-toggle"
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
      {collapsed && (
        <div className="mt-auto flex justify-center">
          <Menu
            label={tr('Menu utente', 'User menu')}
            tip={userName}
            trigger={
              <Button variant="icon" aria-label={tr('Menu utente', 'User menu')}>
                <Avatar name={userName} size="xs" decorative />
              </Button>
            }
            items={userMenu}
          />
        </div>
      )}
    </ShellSidebar>
  );
}
