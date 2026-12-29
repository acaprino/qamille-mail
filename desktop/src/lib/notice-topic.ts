// The trouble behind a notice. When Google cannot be reached the mail, the reminders, the calendar and the contacts each
// say so in their own words: of one topic a single notice is on screen, and the others wait for it to close.
// Each service remembers what it has already said, so a notice that is held is shown when the person closes the one on
// screen. It is dropped only when the service that spoke takes its own notice back: that trouble is over, or told again.

export type NoticeTopic = 'google-offline';

// How the sign-in, the Gmail API, the calendar and the contacts write that a request never reached Google.
// tests/notice-topic.mjs checks each one where Rust writes it: a sentence reworded there would lose its topic here.
const UNREACHABLE = ["Couldn't reach Google", 'connection error: ', 'Calendar request did not complete: ', 'Google Contacts request did not complete: '];
// What Rust puts before the error: the worker's job, the account, the watch on new mail.
const SOURCE = /^(?:Account \d+: (?:sync|history) failed: )?(?:[^\s:@]+@[^\s:@]+: )?(?:Live mail sync interrupted; reconnecting automatically\. )?/;

/** The topic of an error or of the backend's text for it, read before the translation. One line about something else
 *  leaves the whole notice without a topic. */
export function noticeTopic(error: unknown): NoticeTopic | undefined {
  const text = typeof error === 'string' ? error : String((error as { message?: unknown } | null | undefined)?.message ?? '');
  const lines = text.split('\n').filter((line) => line.trim());
  const offline = lines.length > 0 && lines.every((line) => {
    const said = line.replace(SOURCE, '');
    return UNREACHABLE.some((words) => said.startsWith(words));
  });
  return offline ? 'google-offline' : undefined;
}

/** The notices on screen and those still held, after each held one whose topic is free took its place, oldest first. */
export function settleNotices<T extends { topic?: NoticeTopic }>(shown: T[], held: T[]): { shown: T[]; held: T[] } {
  const screen = [...shown];
  const waiting = held.filter((notice) => {
    if (notice.topic && screen.some((other) => other.topic === notice.topic)) return true;
    screen.push(notice);
    return false;
  });
  return { shown: screen, held: waiting };
}

/** What stays when a service takes its notice back: with the one on screen go those that were waiting for it to close. */
export function retireNotice<T extends { id: string; topic?: NoticeTopic }>(shown: T[], held: T[], id: string): { shown: T[]; held: T[] } {
  const topic = shown.find((notice) => notice.id === id)?.topic;
  return {
    shown: shown.filter((notice) => notice.id !== id),
    held: held.filter((notice) => notice.id !== id && (!topic || notice.topic !== topic)),
  };
}
