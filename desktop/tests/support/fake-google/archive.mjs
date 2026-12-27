// A large mailbox, always the same: overlapping labels, archived mail, spam, bin, drafts, files and
// conversations. Two labels sit on the same thousand messages and one of them is hidden from IMAP, so
// that the two protocols show the same messages under different folders.
import { compose } from './mailbox.mjs';

export const SHARED_LABEL = 'Fatture';
export const HIDDEN_LABEL = 'Riservata';
const LABELLED = 1000;
const HOUR = 3_600_000;

/** Fills the mailbox of `email` with `count` messages that end at `until`, one an hour, and says what it holds. */
export function fillArchive(google, email, { count = 50_000, until = Date.now() - HOUR } = {}) {
  const box = google.mailbox(email);
  const drafts = google.drafts.get(email);
  const held = { total: count, inbox: 0, sent: 0, drafts: 0, spam: 0, trash: 0, archived: 0, files: 0, labelled: 0 };
  let last;
  for (let i = count; i > 0; i--) {
    const date = new Date(until - (i - 1) * HOUR);
    const kind = i % 100 === 7 ? 'spam' : i % 100 === 13 ? 'trash' : i % 500 === 21 ? 'drafts' : i % 10 === 3 ? 'sent' : i <= count / 10 ? 'inbox' : 'archived';
    held[kind]++;
    const mine = kind === 'sent' || kind === 'drafts';
    const labels = { inbox: ['\\Inbox'], sent: ['\\Sent'], drafts: ['\\Draft'] }[kind] ?? [];
    if (kind === 'archived' && held.labelled < LABELLED) { labels.push(SHARED_LABEL, HIDDEN_LABEL); held.labelled++; }
    if (i % 7 === 0) labels.push('Clienti/Nord');
    if (i % 11 === 0) labels.push('\\Important');
    const files = i % 20 === 0 ? [{ name: `documento-${i}.pdf`, type: 'application/pdf', bytes: `%PDF-1.4 documento ${i}` }] : [];
    if (files.length) held.files++;
    const id = `archivio-${i}@example.invalid`;
    const message = box.add(compose({
      from: mine ? `${box.name} <${email}>` : `Mittente ${i % 97} <mittente${i % 97}@example.invalid>`, to: mine ? `mittente${i % 97}@example.invalid` : email,
      subject: `Messaggio ${i}`, body: `Testo del messaggio ${i}.\n`.repeat(8), date, id, files, ...(i % 5 === 1 && last ? { inReplyTo: last } : {}),
    }), {
      labels, date, place: kind === 'spam' || kind === 'trash' ? kind : 'all',
      flags: [...(i % 3 || mine ? ['\\Seen'] : []), ...(i % 50 === 0 ? ['\\Flagged'] : []), ...(kind === 'drafts' ? ['\\Draft'] : [])],
    });
    if (kind === 'drafts') drafts?.set(`r${i}`, message);
    last = id;
  }
  box.hiddenLabels.add(HIDDEN_LABEL);
  box.changed();
  return held;
}
