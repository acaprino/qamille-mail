// What Sigrid's notices stand on at the foot of the window.
import type { RefCallback } from 'react';

/** The height of the strip of open drafts: the column of the notices lifts itself by it (`--bottom-bar-room`). */
export function reportDockRoom(pixels: number): void {
  document.documentElement.style.setProperty('--bottom-bar-room', `${Math.ceil(pixels)}px`);
}

/** The foot of a side panel, which covers the strip: the notices stand over it, in front of the panel, and nothing in
 *  it moves when one appears (`--toasts-foot` takes the place of the strip's room). */
export const keepUnderNotices: RefCallback<HTMLElement> = (foot) => {
  if (!foot) return;
  const { style } = document.documentElement;
  const watch = new ResizeObserver(() => style.setProperty('--toasts-foot', `${Math.ceil(foot.offsetHeight)}px`));
  watch.observe(foot);
  return () => {
    watch.disconnect();
    style.removeProperty('--toasts-foot');
  };
};
