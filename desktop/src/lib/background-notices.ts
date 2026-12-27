// The notices of Rust's background work, such as a scheduled message that could not leave: `say` shows each one.
import type { Call, Listen } from './mailto';

export interface BackgroundNotices {
  say: (text: string) => void;
  failed: (error: unknown) => void;
  listen: Listen;
  call: Call;
}

/** Those said before are asked for once, and only after the listener of `background-notice` is in: Rust keeps them
 *  until the page has asked (`notices.rs`), then sends each one as an event. Returns the way to stop. */
export function installBackgroundNotices({ say, failed, listen, call }: BackgroundNotices): () => void {
  let stopped = false;
  let stop = () => {};
  void listen('background-notice', (event) => say(event.payload))
    .then(async (unlisten) => {
      // A page that went before the listener was in (a reload) leaves them to the next one.
      if (stopped) return unlisten();
      stop = unlisten;
      for (const text of await call<string[]>('take_background_notices')) say(text);
    })
    .catch(failed);
  return () => {
    stopped = true;
    stop();
  };
}
