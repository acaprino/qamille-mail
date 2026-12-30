// The trouble behind a notice. When Google cannot be reached the mail, the reminders, the calendar and the contacts each
// say so in their own words: of one topic a single notice is on screen (ui/Toaster.tsx), and it goes by itself. Each service
// tries again on its own, the strip under the title bar keeps saying that the mail is not up to date, and the activity log
// keeps every failure.

export type NoticeTopic = 'google-offline' | 'mailbox-offline';

// How the sign-in, the Gmail API, the calendar and the contacts write that a request never reached Google.
// tests/notice-topic.mjs checks each one where Rust writes it: a sentence reworded there would lose its topic here.
const UNREACHABLE = ["Couldn't reach Google", 'connection error: ', 'Calendar request did not complete: ', 'Google Contacts request did not complete: '];
// A mailbox on another server, or a connection that broke while it was open: Google may well answer the others.
const BROKEN = /^(?:IMAP connect: |io: .+ \(os error 1[01]0\d\d\)$)/;
// What Rust puts before the error: the worker's job, the account, the watch on new mail.
const SOURCE = /^(?:Account \d+: (?:sync|history) failed: )?(?:[^\s:@]+@[^\s:@]+: )?(?:Live mail sync interrupted; reconnecting automatically\. )?/;

/** The topic of an error or of the backend's text for it, read before the translation. One line about something else
 *  leaves the whole notice without a topic. */
export function noticeTopic(error: unknown): NoticeTopic | undefined {
  const text = typeof error === 'string' ? error : String((error as { message?: unknown } | null | undefined)?.message ?? '');
  const lines = text.split('\n').filter((line) => line.trim()).map((line) => line.replace(SOURCE, ''));
  const unreachable = (line: string) => UNREACHABLE.some((words) => line.startsWith(words));
  if (!lines.length || !lines.every((line) => unreachable(line) || BROKEN.test(line))) return undefined;
  return lines.every(unreachable) ? 'google-offline' : 'mailbox-offline';
}

type Said = { text: string; kind?: 'error'; topic?: NoticeTopic };

/** What a new notice becomes beside those on screen: nothing when one has its words or its topic. An error with a topic goes
 *  by itself: nothing is asked of the person, and without the network one that stayed would cover the page for hours. */
export function newNotice(shown: Said[], text: string, error: boolean, topic?: NoticeTopic): Said | undefined {
  const kind = error && !topic ? 'error' : undefined;
  if (shown.some((one) => (one.text === text && one.kind === kind) || (topic && one.topic === topic))) return undefined;
  return { text, topic, ...(kind ? { kind } : {}) };
}
