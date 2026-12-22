// The room a bar at the foot of the window takes, written once for Sigrid's notices (`--bottom-bar-room`, which its column
// lifts itself by). Each bar reports its height under its own name and the variable is the sum: the strip of open drafts
// (`dock`) and the undo stack over it (`undo`). A bar that goes away reports 0. The undo stack covers the foot of the
// composer, which lifts itself by its room alone (`--undo-room`).
import type { RefCallback } from 'react';

const room = new Map<string, number>();

export function reportBottomRoom(source: string, pixels: number): void {
  if (pixels > 0) room.set(source, Math.ceil(pixels));
  else room.delete(source);
  const total = [...room.values()].reduce((sum, height) => sum + height, 0);
  document.documentElement.style.setProperty('--bottom-bar-room', `${total}px`);
  document.documentElement.style.setProperty('--undo-room', `${room.get('undo') ?? 0}px`);
}

/** The foot of a side panel, which covers the bars above: the notices and the undo stack stand over it, in front of the
 *  panel, and nothing in it moves when one appears (`--toasts-foot` is what Sigrid's column stands on). */
export const keepUnderNotices: RefCallback<HTMLElement> = (foot) => {
  if (!foot) return;
  const { style } = document.documentElement;
  const watch = new ResizeObserver(() => {
    style.setProperty('--panel-foot', `${Math.ceil(foot.offsetHeight)}px`);
    style.setProperty('--toasts-foot', 'calc(var(--panel-foot) + var(--bottom-bar-room, 0px))');
  });
  watch.observe(foot);
  return () => {
    watch.disconnect();
    for (const name of ['--panel-foot', '--toasts-foot']) style.removeProperty(name);
  };
};
