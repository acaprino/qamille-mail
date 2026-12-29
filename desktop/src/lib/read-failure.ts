type Tr = (italian: string, english: string) => string;

/** A message that was asked for and could not be read, with the reason as the backend gives it. */
export interface ReadFailure {
  id: number;
  message: string;
  code?: string;
}

/** What the reader says in place of the message, and whether trying again can help. */
export function readFailureText({ message, code }: ReadFailure, tr: Tr, reason: (message: string, code?: string) => string) {
  // The backend begins with these whenever no connection opened (no network, a firewall or an antivirus that blocks it): Gmail, IMAP, and the renewal of the Google sign-in.
  if (/^(?:connection error|IMAP connect|Couldn't reach Google): /.test(message))
    return {
      title: tr('Connettiti per leggere il messaggio', 'Connect to read the message'),
      text: tr(
        'Il testo di questo messaggio non è ancora su questo computer. Controlla la connessione a Internet, il firewall e l’antivirus.',
        'The text of this message is not on this computer yet. Check the Internet connection, the firewall and the antivirus.',
      ),
      retry: true,
    };
  if (code === 'not_found')
    return { title: tr('Questo messaggio non c’è più', 'This message is no longer there'), text: reason(message, code), retry: false };
  return { title: tr('Impossibile aprire il messaggio', 'This message could not be opened'), text: reason(message, code), retry: true };
}
