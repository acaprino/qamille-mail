// The activity center in the sidebar footer (ADR-0007 v3 decision 7, INV-009; centro attività).
// Two surfaces, both inside the sidebar and neither fixed over the mail:
//  - the card: one line for the live work (sync, indexing, model install, contacts sync, the
//    confirmations past their undo window), present only while something works, never flashing
//    (400 ms before it shows, 1 s before it leaves), a quiet activity dims instead of lying;
//  - the panel: the live work and the three newest rows of the history, opened by the card or by
//    the history button of the footer.
// The card says the percent in figures and nothing in it moves on its own: the sidebar is not
// the place to draw the eye. Both are Sigrid's parts: the card a NavItem, the panel a Card of ItemGroups. Errors are history rows, never card content (INV-009).
import { useEffect, useRef, useState } from 'react';
import Button from '../ui/Button';
import Count from '../ui/Count';
import Icon from '../ui/Icon';
import { ItemGroup, ItemList, ItemRow } from '../ui/ItemList';
import { Card, Column, ScrollArea, Text } from '../ui/Layout';
import { NavItem } from '../ui/NavList';
import { SidebarGroup } from '../ui/Sidebar';
import { backendText, tr } from '../lib/i18n';
import { regionalLocale, regionalTimeZone } from '../lib/regional';
import {
  activityHideDelayMs,
  activityMinVisibleMs,
  activitySeconds,
  displayableActivities,
  isStale,
  primaryActivity,
  withConfirming,
  type Activity,
} from '../lib/activity';
import { activityCenter, closeActivityPanel, toggleActivityPanel } from '../lib/activity-center';
import {
  entryIcon,
  entrySubtitle,
  entryTitle,
  entryTone,
  formatEntryTime,
  liveLabel,
} from '../lib/activity-log';
import { useStore } from '../lib/store';
import { tick } from '../lib/tick';
import type { Account, UndoAction } from '../lib/types';
import { imeComposing } from '../lib/ime';

export type ActivityCenterProps = {
  /** The event-fed registry (sync, index, model, contacts). */
  activities: Activity[];
  /** The workspace's undo actions: the confirming count is derived from them. */
  undoActions: UndoAction[];
  accounts: Account[];
  /** A row click opens the relevant list or settings page. */
  openActivity: (activity: Activity) => void;
  /** "Vedi tutta l'attività": the full page. */
  showAll: () => void;
};

const words = { tr, backendText };
const icons: Record<Activity['kind'], string> = {
  sync: 'refresh',
  index: 'search',
  history: 'archive',
  model: 'download',
  contacts: 'contacts',
  confirming: 'check',
};

export default function ActivityCenter({
  activities,
  undoActions,
  accounts,
  openActivity,
  showAll,
}: ActivityCenterProps) {
  const center = useStore(activityCenter);
  const [now, setNow] = useState(() => Date.now());

  // The event-fed activities are the App's; the confirming entry is the component's own state,
  // fed back through `withConfirming` so its start never moves while the count stands (a value
  // derived in render would rebuild it every tick and it could never reach the 400 ms visibility).
  const [confirming, setConfirming] = useState<Activity[]>([]);
  useEffect(() => {
    setConfirming((current) => withConfirming(current, undoActions, now));
  }, [undoActions, now]);
  const all = [...activities, ...confirming];
  const displayable = displayableActivities(all, now);
  const showing = displayable.length > 0;

  // What is on screen: the displayable activities, kept for `activityHideDelayMs` after the last
  // one ends so consecutive work does not blink.
  const lastShown = useRef<Activity[] | null>(null);
  if (showing) lastShown.current = displayable;
  const [lingering, setLingering] = useState(false);
  const hideTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => {
    if (showing) {
      clearTimeout(hideTimer.current);
      hideTimer.current = undefined;
      setLingering(true);
      return;
    }
    // Nothing displayable: what is on screen leaves one second after the last activity.
    if (lingering && hideTimer.current === undefined)
      hideTimer.current = setTimeout(() => {
        hideTimer.current = undefined;
        setLingering(false);
      }, activityHideDelayMs);
  }, [showing, lingering]);
  useEffect(() => () => clearTimeout(hideTimer.current), []);
  const visibleList = showing ? displayable : lingering ? lastShown.current : null;
  const primary = visibleList ? primaryActivity(visibleList) : null;
  // The quiet cue is not motion alone: the icon also dims (visible under prefers-reduced-motion)
  // and a screen reader hears the same fact as text.
  const primaryQuiet = primary !== null && isStale(primary, now);

  // The clock runs only while something can change on screen (INV-005): fast while an
  // undo window is about to close or an activity is too young to show, slower while an
  // activity lives (duration, quiet cue), never while idle.
  const anyActivity = all.length > 0;
  const onScreen = visibleList !== null;
  const windowOpen = undoActions.some(
    (action) => action.status === 'pending' && action.expires_at_ms > now,
  );
  const young = all.some((activity) => now - activity.since < activityMinVisibleMs);
  useEffect(() => {
    if (!anyActivity && !onScreen && !windowOpen) return;
    const timer = setInterval(() => setNow(Date.now()), young || windowOpen ? 250 : 1000);
    return () => clearInterval(timer);
  }, [anyActivity, onScreen, windowOpen, young]);

  /** One short line per kind; the percent is part of the label when it is known. */
  const labelOf = (activity: Activity): string => liveLabel(activity, words);
  const accountName = (id: number): string | null =>
    accounts.find((account) => account.id === id)?.name ?? null;
  function accountOf(activity: Activity): string {
    if (activity.accountId !== null)
      return accountName(activity.accountId) ?? `#${activity.accountId}`;
    return activity.kind === 'contacts' ? tr('Tutti gli account', 'All accounts') : '—';
  }
  function durationOf(activity: Activity): string {
    const seconds = activitySeconds(activity, now);
    if (seconds < 60) return `${seconds}s`;
    const minutes = Math.floor(seconds / 60);
    if (minutes < 60) return `${minutes}m ${String(seconds % 60).padStart(2, '0')}s`;
    return `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
  }

  // Keyboard: the panel sits above the footer in the DOM, so opening it hands it the focus (the
  // next Tab lands on its own button), and closing it gives the focus back to the history button
  // when it was inside — not when the user clicked somewhere else.
  // The panel is Sigrid's Card, found by its id (it hands out no element).
  const panelEl = { get current() { return document.getElementById('activity-panel'); } };
  const restoreFocus = useRef(false);
  const wasOpen = useRef(false);
  /** Closes the panel from the keyboard or from one of its own buttons: the focus goes back to the toggle. */
  function closeFromInside() {
    restoreFocus.current = !!panelEl.current?.contains(document.activeElement);
    closeActivityPanel();
  }
  function openFor(activity: Activity) {
    closeFromInside();
    openActivity(activity);
  }
  function showEverything() {
    closeFromInside();
    showAll();
  }
  const open = center.open;
  useEffect(() => {
    if (open && !wasOpen.current) void tick().then(() => panelEl.current?.focus());
    if (!open && wasOpen.current && restoreFocus.current)
      document.querySelector<HTMLElement>('[data-activity="toggle"]')?.focus();
    if (!open) restoreFocus.current = false;
    wasOpen.current = open;
  }, [open]);

  useEffect(() => {
    function outside(event: PointerEvent) {
      if (
        activityCenter.open &&
        !(
          event.target instanceof Element &&
          event.target.closest('[data-activity]')
        )
      )
        closeActivityPanel();
    }
    function onKey(event: KeyboardEvent) {
      // Another handler already took this Esc (the search field clears itself): it is not also for the panel.
      if (event.defaultPrevented) return;
      if (event.key === 'Escape' && activityCenter.open && !imeComposing(event)) closeFromInside();
    }
    window.addEventListener('pointerdown', outside);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', outside);
      window.removeEventListener('keydown', onKey);
    };
  }, []);

  const zone = { locale: regionalLocale(), timeZone: regionalTimeZone() };

  /** One live activity as a row: it opens its page, except a confirmation, which only counts down. */
  const liveRow = (activity: Activity) => {
    const quiet = isStale(activity, now);
    const percent =
      activity.percent !== null && activity.kind !== 'index' && activity.kind !== 'model' ? activity.percent : null;
    return (
      <ItemRow
        key={activity.id}
        data-activity-id={activity.id}
        plain={activity.kind === 'confirming'}
        onClick={activity.kind === 'confirming' ? undefined : () => openFor(activity)}
        // A quiet activity is muted, with no word of its own (a word reads as an error).
        leading={quiet ? <Text variant="muted"><Icon name={icons[activity.kind]} size={14} /></Text> : <Icon name={icons[activity.kind]} size={14} />}
        title={labelOf(activity)}
        description={accountOf(activity)}
        meta={durationOf(activity)}
        end={percent !== null ? <Text variant="muted"><Count value={percent} />%</Text> : undefined}
      />
    );
  };

  return (
    <>
      {open && (
        // Inside the sidebar, above its foot: never over the mail. Its own lists scroll, the panel grows no taller than
        // about half the window.
        <Card
          as="section"
          id="activity-panel"
          aria-label={tr('Attività', 'Activity')}
          tabIndex={-1}
          data-activity="panel"
          pad="sm"
          gap="sm"
          title={tr('Attività', 'Activity')}
        >
          <ScrollArea bounded aria-label={tr('Elenco delle attività', 'Activity list')}>
            <Column gap="sm">
              {visibleList && visibleList.length > 0 && (
                <ItemGroup title={tr('In corso', 'In progress')} level={4}>
                  <ItemList aria-label={tr('In corso', 'In progress')}>{visibleList.map(liveRow)}</ItemList>
                </ItemGroup>
              )}
              <ItemGroup title={tr('Recenti', 'Recent')} level={4}>
                {center.failed ? (
                  <Text as="p" variant="muted">
                    {tr('La cronologia non è disponibile in questo momento.', 'History is unavailable right now.')}
                  </Text>
                ) : !center.available ? (
                  <Text as="p" variant="muted">
                    {tr('La cronologia non è disponibile in questa modalità.', 'History is not available in this mode.')}
                  </Text>
                ) : center.recent.length === 0 ? (
                  <Text as="p" variant="muted">
                    {tr('Niente da segnalare', 'Nothing to report')}
                  </Text>
                ) : (
                  // A row that arrives while the panel is open comes in; the rows it pushes out leave.
                  <ItemList aria-label={tr('Recenti', 'Recent')}>
                    {center.recent.map((entry) => {
                      const subtitle = entrySubtitle(entry, words, accountName);
                      const tone = entryTone(entry);
                      const glyph = <Icon name={entryIcon(entry)} size={14} />;
                      return (
                        <ItemRow
                          key={entry.seq}
                          data-activity-seq={entry.seq}
                          plain
                          // A failure says it in red after its icon; an action taken back is struck through.
                          leading={tone === 'error' ? <Text tone="danger">{glyph}</Text> : glyph}
                          title={entryTitle(entry, words)}
                          description={subtitle || undefined}
                          meta={formatEntryTime(entry.at_ms, Date.now(), zone)}
                          done={tone === 'undone'}
                        />
                      );
                    })}
                  </ItemList>
                )}
              </ItemGroup>
            </Column>
          </ScrollArea>
          <Button variant="text" onClick={showEverything}>
            {tr('Vedi tutta l’attività', 'See all activity')}
            <Icon name="arrow" size={14} />
          </Button>
        </Card>
      )}
      {visibleList && visibleList.length > 0 && primary && (
        // The card: one line for the live work, its account under it, how far it is (or how many more) at its end.
        <SidebarGroup>
        <NavItem
          data-activity="card"
          aria-expanded={open}
          aria-controls="activity-panel"
          aria-label={tr('Attività in corso: apri l’elenco', 'App activity: open the list')}
          onClick={toggleActivityPanel}
          icon={primaryQuiet ? <Text variant="muted"><Icon name={icons[primary.kind]} size={14} /></Text> : <Icon name={icons[primary.kind]} size={14} />}
          description={accountOf(primary)}
          end={
            visibleList.length > 1 ? (
              <Count value={visibleList.length - 1} />
            ) : primary.percent !== null ? (
              <Text variant="muted"><Count value={primary.percent} />%</Text>
            ) : undefined
          }
        >
          <span role="status">
            {labelOf(primary)}
            {primaryQuiet && (
              <Text srOnly>, {tr('nessun aggiornamento da alcuni minuti', 'no update for several minutes')}</Text>
            )}
          </span>
        </NavItem>
        </SidebarGroup>
      )}
    </>
  );
}
