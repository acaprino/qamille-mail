// Names for the people on a message. A message stores addresses; the name to show is the one
// already known for that address (people seen as a sender or a recipient in saved mail), and
// failing that the address itself. Pure functions: the reader and the list both use them.

/** Lowercase address -> the name known for it. */
export type PersonIndex = Map<string, string>;

export function recipientEntry({ email, name }: { email: string; name?: string }) {
  const clean = name?.replace(/[\r\n]/g, ' ').trim();
  if (!clean || clean === email) return email;
  const display = /[,;:@()[\]"\\<>]/.test(clean) ? JSON.stringify(clean) : clean;
  return display + ' <' + email + '>';
}

export function hasRecipients(fields: { to: string; cc: string; bcc: string }) {
  return [fields.to, fields.cc, fields.bcc].some((value) => splitRecipients(value).length > 0);
}

// "Ann <a@x.it>, b@y.it; c@z.it" to its entries: a comma or semicolon outside quotes and angle
// brackets ends one. The text of a draft is kept this way (the backend reads it as is).
export function splitRecipients(text: string): string[] {
  const entries: string[] = [];
  let current = '';
  let quoted = false;
  let escaped = false;
  let angle = false;
  for (const char of text) {
    if (escaped) escaped = false;
    else if (quoted && char === '\\') escaped = true;
    else if (char === '"') quoted = !quoted;
    else if (!quoted && char === '<') angle = true;
    else if (!quoted && char === '>') angle = false;
    if ((char === ',' || char === ';') && !quoted && !angle) {
      entries.push(current);
      current = '';
    } else current += char;
  }
  entries.push(current);
  return entries.map((entry) => entry.trim()).filter(Boolean);
}

/** A draft's public recipients, once per mailbox. Never expose Bcc on a list row. */
export function draftRecipients(index: PersonIndex, draft: { to: string; cc: string }) {
  const seen = new Set<string>();
  const people = [];
  for (const raw of [...splitRecipients(draft.to), ...splitRecipients(draft.cc)]) {
    const key = addressOf(raw);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    people.push({ name: displayName(index, raw) });
  }
  return people;
}

export interface RecipientView {
  /** The first few names, the reader first. */
  shown: string[];
  /** How many more there are beyond `shown`. */
  more: number;
  /** Everyone, in the same order, for the full list. */
  all: string[];
}

export function personIndex(people: { name: string; address: string }[]): PersonIndex {
  const index: PersonIndex = new Map();
  for (const { name, address } of people) {
    const key = addressOf(address);
    if (key && name.trim() && !index.has(key)) index.set(key, name.trim());
  }
  return index;
}

/** Preserve the original spelling when showing or copying a mailbox. */
export function mailboxAddress(value: string): string {
  const angle = /<([^<>]*)>/.exec(value);
  return (angle ? angle[1] : value).trim();
}

/** Lowercase only for comparisons and looking up the person. */
export function addressOf(value: string): string {
  return mailboxAddress(value).toLowerCase();
}

// Keep the first spelling in both committed chips and pending autosave text.
export function uniqueRecipients(entries: string[]) {
  const seen = new Set<string>();
  return entries.filter((entry) => {
    const email = addressOf(entry);
    if (seen.has(email)) return false;
    seen.add(email);
    return true;
  });
}

function nameWrittenIn(value: string): string {
  const angle = /^\s*"?([^"<]*?)"?\s*<[^<>]*>\s*$/.exec(value);
  return angle ? angle[1].trim() : '';
}

/** The name known for an address, else the name written beside it, else the address. */
export function displayName(index: PersonIndex, recipient: string): string {
  const address = addressOf(recipient);
  return index.get(address) || nameWrittenIn(recipient) || address;
}

/**
 * Who is on a message, shortened. The reader comes first and counts once however many of their
 * addresses are on it; the others keep the order they were written in, each once.
 * `shownCount` names are shown, the rest are counted in `more`.
 */
export function recipientView(
  recipients: string[],
  index: PersonIndex,
  self: Set<string>,
  youLabel: string,
  shownCount = 3,
): RecipientView {
  const seen = new Set<string>();
  const others: string[] = [];
  let reader = false;
  for (const recipient of recipients) {
    const address = addressOf(recipient);
    if (!address) continue;
    if (self.has(address)) {
      reader = true;
      continue;
    }
    if (seen.has(address)) continue;
    seen.add(address);
    others.push(displayName(index, recipient));
  }
  const all = reader ? [youLabel, ...others] : others;
  return { shown: all.slice(0, shownCount), more: Math.max(0, all.length - shownCount), all };
}
