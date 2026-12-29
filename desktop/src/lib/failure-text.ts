// What a failure of the backend says in Italian. The catalogue (backend-text.ts) grows one sentence at a time: what it
// does not have yet, or what Windows or a server wrote, is never shown alone.
import { backendTextEnglish, backendTextItalian } from './backend-text.ts';
import { searchErrorMessage } from './search.ts';
import { vaultText } from './vault.ts';

// The codes of `AppError` that say enough by themselves. Any other keeps the original between brackets.
const BY_CODE: Record<string, string> = {
  action_pending: 'C’è già un’azione in corso. Riprova quando è finita.',
  already_exists: 'Questo elemento esiste già.',
  conflict: 'Questo elemento è cambiato nel frattempo. Riaprilo e riprova.',
  not_found: 'Questo elemento non c’è più.',
  permission_denied: 'Questo account non ha il permesso di farlo.',
  provider_unavailable: 'Il servizio non risponde. Controlla la connessione e riprova.',
  rate_limited: 'Troppe richieste in poco tempo. Riprova tra qualche minuto.',
  revision_conflict: 'Questo elemento è cambiato nel frattempo. Riaprilo e riprova.',
  sign_in_expired: 'L’accesso di questo account è scaduto. Ricollegalo nelle Impostazioni.',
  unreachable: 'Il servizio non risponde. Controlla la connessione e riprova.',
  validation: 'Questi dati non sono validi. Controllali e riprova.',
};

/** The Italian of a sentence of the backend, or null if nobody translated it. */
export function translated(message: string): string | null {
  const vault = message.split('\n').map((line) => vaultText(line, true)).join('\n');
  const italian = searchErrorMessage('it-IT', backendTextItalian(vault));
  // One that Rust wrote in Italian comes back unchanged, but it has an English text.
  return italian !== message || backendTextEnglish(message) !== message ? italian : null;
}

/** A failure, with its code when it has one. A text already translated must not come back here: nobody would know it. */
export function failureItalian(message: string, code?: string): string {
  // Those of more mailboxes come one per line, each after its address.
  return message.split(/\n(?=[^\s:@]+@[^\s:@]+: )/).map((one) => {
    const mailbox = /^[^\s:@]+@[^\s:@]+: /.exec(one)?.[0] ?? '';
    const said = one.slice(mailbox.length);
    if (!said.trim()) return one;
    const general = `Operazione non riuscita (${said.trim().replace(/\.$/, '')}).`;
    return mailbox + (translated(said) ?? ((code && BY_CODE[code]) || general));
  }).join('\n');
}
