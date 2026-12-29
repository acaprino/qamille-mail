// What the core asks before a message leaves (`app/src/domain/send_review.rs` and the limits of a provider), in words.
import { tr } from './i18n';

export type SendWarning =
  | { kind: 'missing_attachment' | 'missing_subject' }
  | { kind: 'recipients' | 'field'; actual: number; limit: number }
  | { kind: 'size'; bytes: number; recipients: number; limit: number }
  | { kind: 'file' | 'empty_file'; name: string };

/** Every warning of one saved revision. An answer counts for these warnings on this revision, and for nothing else. */
export type SendQuestion = { revision: number; warnings: SendWarning[] };

/** The provider's advice alone is about certified mail. With anything else the question is about the message. */
export function questionTitle(warnings: SendWarning[]): string {
  return warnings.some(({ kind }) => kind === 'missing_attachment' || kind === 'missing_subject' || kind === 'empty_file')
    ? tr('Vuoi controllare il messaggio?', 'Check your message?')
    : tr('Il gestore potrebbe rifiutare la PEC', 'The provider may reject this certified message');
}

export function warningText(warning: SendWarning): string {
  switch (warning.kind) {
    case 'missing_attachment':
      return tr('Il testo parla di un allegato, ma la bozza non contiene file.',
        'The text mentions an attachment, but the draft has no files.');
    case 'missing_subject':
      return tr('Il messaggio non ha un oggetto.', 'The message has no subject.');
    case 'empty_file':
      return tr(`Il file «${warning.name}» è vuoto e potrebbe non arrivare a chi riceve il messaggio.`,
        `The file “${warning.name}” is empty and may not reach the recipient.`);
    case 'recipients':
      return tr(`Hai indicato ${warning.actual} destinatari. Il limite è ${warning.limit}.`,
        `You entered ${warning.actual} recipients. The limit is ${warning.limit}.`);
    case 'field':
      return tr(`Un campo contiene ${warning.actual} destinatari. Il limite è ${warning.limit}.`,
        `One field contains ${warning.actual} recipients. The limit is ${warning.limit}.`);
    case 'size':
      return tr(`Il messaggio occupa ${warning.bytes} byte per ciascuno dei ${warning.recipients} destinatari e supera il limite complessivo di ${warning.limit / 1_000_000} MB.`,
        `The message uses ${warning.bytes} bytes for each of ${warning.recipients} recipients and exceeds the combined limit of ${warning.limit / 1_000_000} MB.`);
    case 'file':
      return tr(`Il gestore rifiuta il tipo di file di «${warning.name}».`,
        `The provider blocks the file type of “${warning.name}”.`);
  }
}
