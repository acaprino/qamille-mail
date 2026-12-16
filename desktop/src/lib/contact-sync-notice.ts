import { backendText, tr } from './i18n';
import type { ContactSyncReport } from './types';

/** Reading a book and writing pending changes can fail independently. */
export function contactSyncNotice({ books, writes }: ContactSyncReport, label: (id: string) => string) {
  const issues: string[] = [];
  for (const book of books) {
    if (book.error && !book.consent_required) issues.push(`${label(book.book)}: ${backendText(book.error)}`);
  }
  for (const write of writes) {
    if (!write.ok) issues.push(`${label(write.book)}: ${write.error ? backendText(write.error) : tr('Scrittura non riuscita', 'Write failed')}`);
  }
  const needsConsent = books.some((book) => book.consent_required);
  const updated = books.some((book) => !book.skipped && !book.error && !book.consent_required) || writes.some((write) => write.ok);
  const error = issues.length > 0;
  if (needsConsent) issues.push(tr('Serve il tuo permesso per leggere i contatti Google.', 'Google Contacts needs your permission.'));
  if (issues.length) {
    const title = updated
      ? tr('Aggiornamento parziale.', 'Partial update.')
      : tr('Rubriche non aggiornate.', 'Address books not updated.');
    return { text: [title, ...issues].join(' '), error, consentTitle: needsConsent && !error ? title : '' };
  }
  return {
    text: updated
      ? tr('Rubriche aggiornate', 'Address books updated')
      : tr('Nessuna rubrica da aggiornare', 'No address books to update'),
    error: false,
    consentTitle: '',
  };
}
