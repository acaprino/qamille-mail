import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Separator } from '../ui/Layout';
import { reportBottomRoom } from '../lib/bottom-room';
import DraftTabs, { type DraftTab } from '../ui/DraftTabs';
import { desktop, errorText } from '../lib/api';
import type { ComposerHandle, ComposerState } from '../lib/composer';
import { tr } from '../lib/i18n';
import { useReactive } from '../lib/store';
import { tick } from '../lib/tick';
import type { Draft, UndoAction, Workspace } from '../lib/types';
import { registerCloseGuard } from '../lib/window-close';
import Composer, { saveStatusLabel } from './Composer';

export type ComposerDockProps = {
  drafts: Draft[];
  activeId: number | null;
  onActiveIdChange?: (value: number | null) => void;
  windowClosing?: boolean;
  onWindowClosingChange?: (value: boolean) => void;
  workspace: Workspace;
  close: (id: number) => void;
  changed: () => void;
  notify: (message: string, error?: boolean) => void;
  queued: (action: UndoAction) => void;
  copied: (id: number, draft: Draft) => void;
};

export default function ComposerDock(props: ComposerDockProps) {
  const {
    drafts,
    activeId,
    windowClosing: windowClosingProp,
    workspace,
    close,
    changed,
    notify,
    queued,
    copied,
  } = props;
  // Without a parent that controls it, the window-closing flag is the dock's own.
  const [ownClosing, setOwnClosing] = useState(false);
  const windowClosing = windowClosingProp ?? ownClosing;
  // The props and the two bound values as they are now, for the close guard (registered once) and
  // after awaits: a write shows here at once, before the parent renders again.
  const latest = useRef({ props, windowClosing, activeId });
  latest.current = { props, windowClosing, activeId };
  const setWindowClosing = (value: boolean) => {
    latest.current.windowClosing = value;
    if (latest.current.props.windowClosing === undefined) setOwnClosing(value);
    latest.current.props.onWindowClosingChange?.(value);
  };
  const setActiveId = (value: number | null) => {
    latest.current.activeId = value;
    latest.current.props.onActiveIdChange?.(value);
  };

  const handles = useRef(new Map<number, ComposerHandle>()).current;
  // Sigrid's notices lift themselves above the strip of drafts by the room it reports (lib/bottom-room.ts).
  const dock = useRef<HTMLElement>(null);
  // The composer starts where its tab does: the tab's side then drops straight from the composer's side.
  const [flush, setFlush] = useState(false);
  useEffect(() => {
    const element = dock.current;
    if (!element) return;
    const report = () => reportBottomRoom('dock', element.getBoundingClientRect().height);
    report();
    const watch = new ResizeObserver(report);
    watch.observe(element);
    return () => {
      watch.disconnect();
      reportBottomRoom('dock', 0);
    };
  }, []);
  useLayoutEffect(() => {
    if (activeId === null) return;
    const tab = document.getElementById(`compose-tab-${activeId}`);
    const tabItem = tab?.closest('[data-slot="document-tab"]');
    const list = tab?.closest('[role="tablist"]');
    const panel = document.getElementById(`compose-panel-${activeId}`);
    const container = panel?.offsetParent;
    const strip = dock.current;
    if (!tabItem || !list || !panel || !strip || !(container instanceof HTMLElement)) return;
    const gutter = Number.parseFloat(getComputedStyle(panel).getPropertyValue('--composer-gutter'));
    const rtl = getComputedStyle(list).direction === 'rtl';

    // The composer stands on the strip and follows its tab as the strip scrolls, inside the workspace. Where it can
    // start at the tab's own start it does, and the two share that side; pushed away by the workspace's edge, it keeps
    // the room of the tab's corner into its bottom line between the two.
    const position = () => {
      const bounds = container.getBoundingClientRect();
      const track = list.getBoundingClientRect();
      const anchor = tabItem.getBoundingClientRect();
      const width = panel.offsetWidth;
      const corner = Number.parseFloat(getComputedStyle(panel).borderStartEndRadius) || 0;
      const tabStart = Math.max(track.left, Math.min(track.right, rtl ? anchor.right : anchor.left));
      const preferred = tabStart - bounds.left - (rtl ? width : 0);
      const most = bounds.width - width - gutter;
      let left = Math.max(gutter, Math.min(most, preferred));
      // The distance from the composer's start to the tab's start, along the line.
      const apart = rtl ? left - preferred : preferred - left;
      const joined = Math.abs(apart) < 1;
      if (!joined && apart > 0 && apart < corner) {
        const moved = left + (rtl ? 1 : -1) * (corner - apart);
        if (moved >= gutter && moved <= most) left = moved;
      }
      panel.style.setProperty('--composer-left', `${left}px`);
      panel.style.setProperty('--composer-bottom', `${bounds.bottom - strip.getBoundingClientRect().top}px`);
      setFlush(joined);
    };
    position();
    const watch = new ResizeObserver(position);
    watch.observe(container);
    watch.observe(list);
    for (const item of list.children) watch.observe(item);
    list.addEventListener('scroll', position, { passive: true });
    return () => {
      watch.disconnect();
      list.removeEventListener('scroll', position);
      panel.style.removeProperty('--composer-left');
      panel.style.removeProperty('--composer-bottom');
    };
  }, [activeId]);
  const states = useReactive(() => ({}) as Record<number, ComposerState>);
  // The drafts whose question has been in front: Qamille closes once the person has seen them all.
  const seen = useRef(new Set<number>()).current;
  for (const { id } of drafts) {
    if (!states[id]?.asking) seen.delete(id);
    else if (id === activeId) seen.add(id);
  }
  // A closed composer fades out for a moment. A draft that comes back meanwhile (Undo) must get a new
  // composer, not that one: each time a draft id appears it gets a new generation, part of the key.
  const generations = useRef({ of: new Map<number, number>(), shown: new Set<number>() }).current;
  for (const draft of drafts)
    if (!generations.shown.has(draft.id))
      generations.of.set(draft.id, (generations.of.get(draft.id) ?? 0) + 1);
  generations.shown = new Set(drafts.map((draft) => draft.id));
  const generationOf = (id: number) => generations.of.get(id) ?? 0;
  const title = (draft: Draft) =>
    (states[draft.id]?.subject ?? draft.subject).trim() || tr('Nuovo messaggio', 'New message');
  // Drafts with the same title get a number so their tabs stay distinguishable.
  const tabTitle = (draft: Draft) => {
    const same = drafts.filter((item) => title(item) === title(draft));
    return same.length > 1 ? `${title(draft)} ${same.indexOf(draft) + 1}` : title(draft);
  };

  function register(id: number, handle: ComposerHandle) {
    handles.set(id, handle);
    return () => {
      // A newer composer for the same draft may have registered meanwhile (a closed one leaves last).
      if (handles.get(id) !== handle) return;
      handles.delete(id);
      delete states[id];
    };
  }
  // Only the composer of the draft's current generation speaks for its tab.
  function stateChanged(id: number, generation: number, state: ComposerState) {
    if (generationOf(id) === generation) states[id] = state;
  }
  async function minimize(id: number) {
    setActiveId(null);
    void handles.get(id)?.flush();
    await tick();
    document.getElementById(`compose-tab-${id}`)?.focus();
  }
  function select(id: number) {
    const current = latest.current.activeId;
    if (current !== null && current !== id) void handles.get(current)?.flush();
    setActiveId(id);
  }
  // One question at a time, over its own draft: that of another draft waits until this one leaves the front.
  function showAsking(id: number) {
    const current = latest.current.activeId;
    if (current === null || !states[current]?.asking) select(id);
  }
  useEffect(() => {
    if (activeId !== null && states[activeId]?.asking) return;
    const waiting = drafts.find((draft) => states[draft.id]?.asking);
    if (waiting) select(waiting.id);
  }, [activeId]);
  const tabItems: DraftTab[] = drafts.map((draft) => {
    const state = states[draft.id];
    return {
      value: String(draft.id),
      label: tabTitle(draft),
      tone: state?.status === 'failed' || state?.asking ? 'danger' : state?.dirty ? 'accent' : undefined,
      closeLabel: `${tr('Salva e chiudi', 'Save and close')} ${tabTitle(draft)}`,
      closeDisabled: !state || state.busy || windowClosing,
      onClose: () => void handles.get(draft.id)?.close(),
      props: {
        'aria-label': tabTitle(draft),
        'aria-expanded': activeId === draft.id,
        title: `${tabTitle(draft)}${state?.recipient ? ` — ${state.recipient}` : ''} · ${
          state?.asking
            ? tr('Una domanda prima dell’invio', 'A question before the send')
            : state?.status
              ? saveStatusLabel(state.status)
              : tr('Apertura dell’editor…', 'Opening editor…')
        }`,
      },
    };
  });

  useEffect(() => {
    if (!desktop) return;
    return registerCloseGuard('composers', async () => {
      const now = () => latest.current.props.drafts;
      if (latest.current.windowClosing) return false;
      if (now().some((draft) => !handles.has(draft.id) || handles.get(draft.id)!.isBusy())) {
        latest.current.props.notify(
          tr(
            'Attendi la fine dell’operazione sulla bozza prima di chiudere.',
            'Wait for the current draft operation to finish before closing.',
          ),
        );
        return false;
      }
      // A question that nobody has seen yet: that message has not left.
      const unseen = now().find(({ id }) => id !== latest.current.activeId && states[id]?.asking && !seen.has(id));
      if (unseen) {
        setActiveId(unseen.id);
        return false;
      }
      setWindowClosing(true);
      try {
        await tick();
        const ids = now().map((draft) => draft.id);
        const results = await Promise.all(ids.map((id) => handles.get(id)!.flush()));
        const failed = results.findIndex((saved) => !saved);
        if (failed !== -1) {
          setActiveId(ids[failed]);
          return false;
        }
        const after = now();
        if (after.length !== ids.length || after.some((draft) => !ids.includes(draft.id)))
          return false;
        return true;
      } catch (error) {
        latest.current.props.notify(errorText(error), true);
        return false;
      } finally {
        setWindowClosing(false);
      }
    }, {
      // Session end: every open draft is written now, not 1.2 s after the last key. A draft that
      // fails to save answers false; one with no editor open yet has nothing to save.
      sessionEnd: async () =>
        (await Promise.all(latest.current.props.drafts.map((draft) => handles.get(draft.id)?.flush()))).every(
          (ok) => ok !== false,
        ),
    });
  }, []);

  return (
    <>
      <Separator decorative />
      <>
        {drafts.map((draft) => {
          const generation = generationOf(draft.id);
          return (
            <Composer
              key={`${draft.id}:${generation}`}
              initial={draft}
              workspace={workspace}
              active={activeId === draft.id}
              windowClosing={windowClosing}
              close={() => close(draft.id)}
              minimize={() => void minimize(draft.id)}
              show={() => showAsking(draft.id)}
              register={(handle) => register(draft.id, handle)}
              stateChanged={(state) => stateChanged(draft.id, generation, state)}
              changed={changed}
              notify={notify}
              queued={queued}
              copied={(saved) => copied(draft.id, saved)}
            />
          );
        })}
      </>

      {/* The drafts open here, at the end of the window's foot: the composer rises over the reader, and the list
          beside it stays free for the messages dragged into it. A new one starts from the title bar's button. */}
      <footer ref={dock} className="composer-dock" aria-label={tr('Bozze aperte', 'Open drafts')}>
        <DraftTabs
          value={activeId === null ? null : String(activeId)}
          items={tabItems}
          aria-label={tr('Schede delle bozze', 'Draft tabs')}
          ids={{ trigger: (id) => `compose-tab-${id}`, content: (id) => `compose-panel-${id}` }}
          flush={flush}
          onPick={(value) => select(Number(value))}
          onReselect={(value) => void minimize(Number(value))}
        />
      </footer>
    </>
  );
}
