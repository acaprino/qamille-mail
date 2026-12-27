// The sidebar, in three parts that keep their places: at the head the accounts to look at (the same chooser on the rail),
// in the middle the rows of the place one is in (the mail's folders and labels, the address books, the calendars, the
// sections of the settings), at the foot one row for the person, with the history and the settings at its end.
import { useAppShell } from '../ui/AppShell';
import Avatar from '../ui/Avatar';
import Button from '../ui/Button';
import { COLORS } from '../ui/colors';
import Count from '../ui/Count';
import Icon from '../ui/Icon';
import { Dot, Text } from '../ui/Layout';
import Menu from '../ui/Menu';
import { NavItem } from '../ui/NavList';
import { Sidebar as ShellSidebar, SidebarAccount, SidebarGroup, SidebarRow, WorkspaceSwitcher } from '../ui/Sidebar';
import { accountHex } from '../lib/account-color';
import { desktop } from '../lib/api';
import { activityCenter, toggleActivityPanel } from '../lib/activity-center';
import type { Activity } from '../lib/activity';
import { folderLabel, tr } from '../lib/i18n';
import { menuPoint, searchMenuEntries, showRowMenu } from '../lib/row-menu';
import { useSavedCounts } from '../lib/saved-counts';
import { useStore } from '../lib/store';
import { viewSidebar } from '../lib/view-sidebar';
import type { Folder, SavedSearch, UndoAction, Workspace } from '../lib/types';
import { chosenName } from '../lib/user-name';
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
  /** The mailboxes, in the settings. */
  openAccounts: () => void;
  /** The kept search the list shows now. */
  openSearch: SavedSearch | undefined;
  onSearch: (search: SavedSearch, action: string) => void;
};

// What asks for something comes first and needs no heading; the folders that keep the rest are under theirs.
const todo: [Folder, string][] = [
  ['Inbox', 'inbox'],
  ['Tasks', 'task'],
  ['Snoozed', 'clock'],
  ['Waiting', 'waiting'],
];
const kept: [Folder, string][] = [
  ['Drafts', 'edit'],
  ['Sent', 'send'],
  ['Archive', 'archive'],
  ['Trash', 'trash'],
];
// Blue, violet, emerald, amber and pink, in turn.
const labelColors = [10, 13, 7, 4, 16].map((index) => COLORS[index]);
/** With more labels than these the group starts closed: a window of 700px still shows every folder. */
const LABELS_OPEN = 6;

const icon = (name: string) => <Icon name={name} size={16} />;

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
  openAccounts,
  openSearch,
  onSearch,
}: SidebarProps) {
  const center = useStore(activityCenter);
  const extra = useStore(viewSidebar);
  // The folders and the labels are the mail's: a place that has rows of its own (the address books, the sections
  // of the settings) shows those in their place.
  const mail = extra.sections.length === 0;
  const form = useAppShell().sidebar;
  const rail = form === 'rail' || (form === 'full' && collapsed);
  const historyInSidebar = form === 'full' && !collapsed;
  const openHistory = historyInSidebar ? toggleActivityPanel : showAllActivity;
  const userName = chosenName(workspace.settings.user_name) || tr('Utente', 'User');
  const historyLabel = tr('Cronologia delle attività', 'Activity history');
  const userMenu = [
    { value: 'accounts', label: tr('Account di posta', 'Mail accounts'), icon: 'mail', group: 'accounts', onSelect: openAccounts },
    { value: 'history', label: historyLabel, icon: 'history', group: 'app', onSelect: openHistory },
    { value: 'settings', label: folderLabel('Settings'), icon: 'settings', group: 'app', onSelect: () => navigate('Settings') },
  ];
  const { accounts, labels, saved_searches: searches } = workspace;
  const unread = useSavedCounts(workspace);
  const chooser = (
    <WorkspaceSwitcher
      aria-label={tr('Account', 'Account')}
      value={accountId === null ? 'all' : String(accountId)}
      onValueChange={(value) => selectAccount(value === 'all' ? null : Number(value))}
      workspaces={[
        {
          id: 'all',
          label: tr('Tutti gli account', 'All accounts'),
          icon: icon('mail'),
          description: accounts.length === 1 ? accounts[0].email : accounts.length ? tr(`${accounts.length} account di posta`, `${accounts.length} mail accounts`) : undefined,
        },
        ...accounts.map((account) => ({
          id: String(account.id),
          label: account.name || account.email,
          icon: <Avatar name={account.name || account.email} color={accountHex(account.color)} size="xs" decorative />,
          description: account.name && account.name !== account.email ? account.email : undefined,
        })),
      ]}
    />
  );
  const folders = (rows: [Folder, string][]) =>
    rows.map(([id, name]) => (
      <NavItem
        key={id}
        active={view === id && !openSearch}
        onClick={() => navigate(id)}
        icon={icon(name)}
        end={workspace.counts[id] ? <Count value={workspace.counts[id]} /> : undefined}
        railIndicator
      >
        {folderLabel(id)}
      </NavItem>
    ));
  // How many unread messages a kept search has: «3+» when the mail on this computer is not all there is to look in, nothing
  // while it is not known.
  const searchEnd = (search: SavedSearch) => {
    if (search.problem) return <Icon name="alert" size={14} />;
    const found = unread(search);
    if (!found?.count) return undefined;
    return found.partial ? <Text variant="note" numeric>{found.count}+</Text> : <Count value={found.count} />;
  };
  const searchHint = (search: SavedSearch) =>
    search.problem ? tr('Da correggere: aprila per vedere che cosa non va', 'Needs a correction: open it to see what is wrong')
      : unread(search)?.partial ? tr('Conta i non letti già su questo computer: può mancare posta non ancora scaricata o il testo di un file', 'Counts the unread mail already on this computer: mail not downloaded yet, or the text of a file, can be missing')
        : undefined;
  // A count on the history means an error or a failed action the user has not seen yet. The rail has room for one mark
  // alone: the sign of a problem in place of the clock.
  const unseen = center.unseen > 0;
  const historyName = unseen ? tr('Cronologia delle attività: ci sono errori da vedere', 'Activity history: there are errors to see') : historyLabel;
  const history = (
    <Button
      data-activity="toggle"
      variant={unseen && !rail ? 'text' : 'icon'}
      tip={historyName}
      aria-label={historyName}
      aria-current={!historyInSidebar && view === 'Activity' ? 'page' : undefined}
      aria-expanded={historyInSidebar ? center.open : undefined}
      aria-controls={historyInSidebar ? 'activity-panel' : undefined}
      onClick={openHistory}
    >
      {icon(unseen && rail ? 'alert' : 'history')}
      {unseen && !rail && <Count value={center.unseen} />}
    </Button>
  );
  const settings = (
    <Button
      variant="icon"
      tip={folderLabel('Settings')}
      aria-label={folderLabel('Settings')}
      aria-current={view === 'Settings' ? 'page' : undefined}
      onClick={() => navigate('Settings')}
    >
      {icon('settings')}
    </Button>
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
      header={chooser}
      railHeader={chooser}
      footer={
        <>
          <ActivityCenter
            activities={activities}
            undoActions={undoActions}
            accounts={workspace.accounts}
            openActivity={openActivity}
            showAll={showAllActivity}
          />
          {/* The history and the settings are at the end of the person's row, whose button opens their menu; on the
              rail, where Sigrid keeps the avatar alone, they stand over it. */}
          {rail && <SidebarRow rail={history} />}
          {rail && <SidebarRow rail={settings} />}
          <Menu
            label={tr('Menu utente', 'User menu')}
            trigger={<SidebarAccount name={userName} end={<>{history}{settings}</>} />}
            items={userMenu}
          />
        </>
      }
    >
      {mail && (
        <>
          <SidebarGroup>{folders(todo)}</SidebarGroup>
          <SidebarGroup label={tr('Cartelle', 'Folders')}>{folders(kept)}</SidebarGroup>
          {searches.length > 0 && (
            <SidebarGroup
              label={tr('Ricerche salvate', 'Saved searches')}
              icon={rail ? icon('search') : undefined}
              collapsible
              defaultOpen
              rail="menu"
              currentLabel={openSearch?.name ?? false}
            >
              {searches.map((search, index) => (
                <NavItem
                  key={search.id}
                  active={openSearch?.id === search.id}
                  icon={icon('search')}
                  end={searchEnd(search)}
                  hint={searchHint(search)}
                  onClick={() => onSearch(search, 'open')}
                  onContextMenu={(event) => {
                    event.preventDefault();
                    void showRowMenu(searchMenuEntries(tr, index, searches.length), menuPoint(event, event.currentTarget))
                      .then((action) => action && onSearch(search, action));
                  }}
                >
                  {search.name}
                </NavItem>
              ))}
            </SidebarGroup>
          )}
          {/* The labels all have the same mark: on the rail they are one button that opens them as a list to search,
              and the closed heading names the label one is in. */}
          {labels.length > 0 && (
            <SidebarGroup
              label={tr('Etichette', 'Labels')}
              icon={rail ? icon('tag') : undefined}
              collapsible
              defaultOpen={labels.length <= LABELS_OPEN}
              rail="menu"
              currentLabel={view.startsWith('label:') ? view.slice('label:'.length) : false}
            >
              {labels.map((label, i) => (
                <NavItem key={label} active={view === `label:${label}` && !openSearch} onClick={() => navigate(`label:${label}`)} icon={<Dot color={labelColors[i % labelColors.length]} />}>
                  {label}
                </NavItem>
              ))}
            </SidebarGroup>
          )}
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
                aria-label={entry.name}
                icon={entry.dot ? <Dot color={entry.dot} /> : entry.icon ? icon(entry.icon) : undefined}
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
    </ShellSidebar>
  );
}
