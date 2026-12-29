// Only transitions cross the desktop bridge. A visible, quiet reader must keep drawing and running.
const IDLE_MS = 60_000;
const INPUT = ['pointerdown', 'pointermove', 'wheel', 'keydown', 'input'];
const FRAME_INPUT = 'qamille-frame-input';

/** Reading keys and scrolling in the message document never reach the main window. */
export function forwardFrameActivity(frame: Window, main: Window): void {
  const notify = () => main.dispatchEvent(new Event(FRAME_INPUT));
  for (const type of INPUT) frame.addEventListener(type, notify, { capture: true, passive: true });
}

/** Serialize the hints so a slow Low cannot arrive after the first keystroke's Normal. */
function memoryTarget(change: (idle: boolean) => Promise<void>) {
  let target: boolean | undefined;
  let pending = false;
  let retry: ReturnType<typeof setTimeout> | undefined;
  async function send(idle: boolean, retryable: boolean) {
    pending = true;
    try {
      await change(idle);
    } catch (error) {
      console.warn('WebView2 memory target', error);
      if (target === idle) {
        if (retryable) retry = setTimeout(() => void send(idle, false), 1000);
        else target = undefined; // A later activation can retry, even for the same target.
      }
    } finally {
      pending = false;
      if (target !== undefined && target !== idle) void send(target, true);
    }
  }
  return (idle: boolean | undefined) => {
    if (idle === target) return;
    target = idle;
    clearTimeout(retry);
    if (idle !== undefined && !pending) void send(idle, true);
  };
}

export function watchWindowIdle(view: Window, change: (idle: boolean) => Promise<void>): () => void {
  const request = memoryTarget(change);
  const listeners = new AbortController();
  const { signal } = listeners;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let deadline = 0;
  function check() {
    const remaining = deadline - view.performance.now();
    timer = undefined;
    if (view.document.hidden) return;
    if (remaining > 0) timer = setTimeout(check, remaining);
    else request(true);
  }
  function active(event?: Event) {
    if (view.document.hidden) return;
    deadline = view.performance.now() + IDLE_MS;
    // Pointer movement updates the deadline without allocating a timer for every event.
    if (timer !== undefined && event?.type !== 'focus') return;
    timer ??= setTimeout(check, IDLE_MS);
    request(false);
  }
  function pause() {
    clearTimeout(timer);
    timer = undefined;
    request(undefined); // Native hide, minimize and restore own the target while hidden.
  }
  for (const type of [...INPUT, FRAME_INPUT]) {
    view.addEventListener(type, active, { capture: true, passive: true, signal });
  }
  view.addEventListener('focus', active, { signal });
  view.document.addEventListener('visibilitychange', () => view.document.hidden ? pause() : active(), { signal });
  active();
  return () => {
    listeners.abort();
    pause();
  };
}
