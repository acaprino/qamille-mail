import preview from './pec-preview.json' with { type: 'json' };
// Certified mail (PEC): the providers a mailbox can be connected to, and the words for what the core
// (`app/src/domain/pec.rs`) read in the provider's envelopes and receipts.
import { tr } from './i18n';
import type { Account, PecInfo, PecState } from './types';

export const isPec = (account: Pick<Account, 'provider_id'> | undefined): boolean => account?.provider_id === 'pec';

export type PecServers = { imapHost: string; imapPort: number; smtpHost: string; smtpPort: number };
export type PecProvider = { id: string; name: string; aliases?: string[]; servers: PecServers };
// The browser preview uses the same cases as the core's serialization test.
export let PEC_PROVIDERS: PecProvider[] = preview;
export function installPecCatalog(providers: PecProvider[]) {
  if (providers.length) PEC_PROVIDERS = providers;
}
export const OTHER_PROVIDER = 'other';

/** The provider of a mailbox already connected, by its server. */
export const providerOf = (account: Account): string => {
  const host = account.imap_host?.toLowerCase() ?? '';
  return PEC_PROVIDERS.find((item) => item.servers.imapHost === host || item.aliases?.includes(host))?.id ?? OTHER_PROVIDER;
};

/** The form of a PEC mailbox, as it is typed. */
export type PecForm = { savedProvider?: string } & Record<'provider' | 'name' | 'email' | 'username' | 'password' | 'imapHost' | 'imapPort' | 'smtpHost' | 'smtpPort', string>;

/** An empty form, or the one that gives a new password to a mailbox already here. */
export const pecForm = (account?: Account): PecForm => ({
  provider: account ? providerOf(account) : PEC_PROVIDERS[0].id,
  savedProvider: account && providerOf(account),
  name: account?.name ?? '',
  email: account?.email ?? '',
  username: account && account.username !== account.email ? account.username ?? '' : '',
  password: '',
  imapHost: account?.imap_host ?? '',
  imapPort: String(account?.imap_port ?? 993),
  smtpHost: account?.smtp_host ?? '',
  smtpPort: String(account?.smtp_port ?? 465),
});

/** The mailbox to connect, on the servers of its provider or on those typed; null while something it needs is missing. */
export function pecMailbox({ provider, savedProvider, name, email, username, password, ...typed }: PecForm) {
  const preset = PEC_PROVIDERS.find((item) => item.id === provider)?.servers;
  const keep = provider === savedProvider && typed.imapHost && typed.smtpHost;
  const chosen = preset && !keep ? preset : {
    imapHost: typed.imapHost.trim(), imapPort: Number(typed.imapPort), smtpHost: typed.smtpHost.trim(), smtpPort: Number(typed.smtpPort),
  };
  const port = (value: number) => Number.isInteger(value) && value > 0 && value < 65536;
  const ready = email.trim() && password && chosen.imapHost && chosen.smtpHost && port(chosen.imapPort) && port(chosen.smtpPort);
  return ready ? { name, email, username, password, ...chosen } : null;
}

/** The two services of Poste have similar names: the address says which one a mailbox belongs to. */
export function providerHelp(provider: string): string | undefined {
  if (provider === 'register') return tr(
    'Se Register.it indica mx.pec-email.com per la tua casella, scegli «Altro gestore» e inseriscilo per la posta in arrivo e in uscita.',
    'If Register.it specifies mx.pec-email.com for your mailbox, choose “Another provider” and enter it for both incoming and outgoing mail.',
  );
  return provider === 'postecertifica' || provider === 'postecert'
    ? tr(
        'Gli indirizzi @postecertifica.it sono di Postecertifica, gli altri di solito di Postecert.',
        'Addresses ending in @postecertifica.it belong to Postecertifica, the others usually to Postecert.',
      )
    : undefined;
}

export function usernameHelp(provider: string): string {
  switch (provider) {
    case 'legalmail':
      return tr('È lo User ID ricevuto da InfoCert, per esempio M7B123.', 'It is the User ID you received from InfoCert, for example M7B123.');
    case 'postecertifica':
      return tr('Lascialo vuoto: di solito è l’indirizzo PEC, non il nome utente di poste.it.', 'Leave it blank: it is usually the PEC address, not your poste.it user name.');
    default:
      return tr('Lascialo vuoto se accedi con l’indirizzo PEC.', 'Leave it blank if you sign in with the PEC address.');
  }
}

export function passwordHelp(provider: string): string {
  switch (provider) {
    case 'namirial':
      return tr(
        'Con la verifica in due passaggi usa la password per i programmi di posta. Dura 90 giorni.',
        'With two-step verification, use the password for mail programs. It lasts 90 days.',
      );
    case 'aruba':
      return tr(
        'Con la verifica in due passaggi attiva serve la password per i programmi di posta, che si crea nel pannello di Aruba.',
        'With two-step verification on, use the password for mail programs, created in Aruba’s panel.',
      );
    case 'legalmail':
      return tr('Puoi usare una Application Password, che si crea nella webmail di Legalmail.', 'You can use an Application Password, created in Legalmail’s webmail.');
    case 'postecertifica':
      return tr(
        'Non è quella della webmail: creala su postel.poste.it/postecertifica/dashboard, con «Genera password». Ogni 90 giorni ne serve una nuova.',
        'It is not the webmail one: create it at postel.poste.it/postecertifica/dashboard, with “Genera password”. You need a new one every 90 days.',
      );
    case 'postecert':
      return tr(
        'È quella della webmail. Se è scaduta, cambiala su webmail.postecert.it. Se la nuova è rifiutata, riprova dopo qualche minuto.',
        'It is the webmail one. If it expired, change it at webmail.postecert.it. If the new one is refused, try again after a few minutes.',
      );
    default:
      return tr(
        'Alcuni gestori chiedono una password dedicata ai programmi di posta, che si crea nella webmail.',
        'Some providers require a password for mail programs, created in their webmail.',
      );
  }
}

export type PecTone = 'success' | 'warning' | 'danger' | 'info';
export type PecLabel = { text: string; tone?: PecTone };

export function recipientLabel(state: PecState): PecLabel {
  switch (state) {
    case 'submitted':
      return { text: tr('Nessuna ricevuta', 'No receipt') };
    case 'accepted':
      return { text: tr('Accettata', 'Accepted'), tone: 'info' };
    case 'ordinary':
      return { text: tr('Casella ordinaria', 'Ordinary mailbox') };
    case 'late':
      return { text: tr('In ritardo', 'Late'), tone: 'warning' };
    case 'delivered':
      return { text: tr('Consegnata', 'Delivered'), tone: 'success' };
    case 'undelivered':
      return { text: tr('Non consegnata', 'Not delivered'), tone: 'danger' };
    case 'refused':
      return { text: tr('Rifiutata', 'Refused'), tone: 'danger' };
  }
}

/** The provider's own explanation; without one, its receipt has only a code. */
export function pecProblem(error: string): string {
  switch (error) {
    case 'no-dest':
      return tr('L’indirizzo del destinatario non esiste.', 'The recipient’s address does not exist.');
    case 'no-dominio':
      return tr('Il dominio del destinatario non esiste.', 'The recipient’s domain does not exist.');
    case 'virus':
      return tr('Il gestore ha trovato un virus nel messaggio.', 'The provider found a virus in the message.');
    case 'altro':
      return tr('Il gestore non ha indicato il motivo.', 'The provider did not give a reason.');
    default:
      return error;
  }
}

/** The state of a sent message over all its recipients: the worst news first. */
function sentLabel(pec: PecInfo): PecLabel {
  const count = (state: PecState) => pec.recipients.filter((recipient) => recipient.state === state).length;
  if (count('refused')) return recipientLabel('refused');
  // An ordinary mailbox never gives a delivery receipt: it is not one of those to wait for.
  const certified = pec.recipients.length - count('ordinary');
  const some = (state: PecState): PecLabel => {
    const label = recipientLabel(state);
    return count(state) === certified ? label : { ...label, text: `${label.text} ${tr(`a ${count(state)} di ${certified}`, `to ${count(state)} of ${certified}`)}` };
  };
  if (count('undelivered')) return some('undelivered');
  if (count('late')) return recipientLabel('late');
  if (count('delivered')) return count('delivered') === certified ? recipientLabel('delivered') : { ...some('delivered'), tone: 'info' };
  return recipientLabel(count('accepted') || count('ordinary') ? 'accepted' : 'submitted');
}

/** What a message of a certified mailbox is, in a word or two; nothing for a notice of the provider. */
export function pecLabel(pec: PecInfo | undefined | null): PecLabel | null {
  switch (pec?.kind) {
    case 'certified':
      return { text: 'PEC', tone: 'info' };
    case 'anomaly':
      return { text: tr('Non certificata', 'Not certified'), tone: 'warning' };
    case 'sent':
      return sentLabel(pec);
    case 'accepted':
      return { text: tr('Ricevuta di accettazione', 'Acceptance receipt'), tone: 'info' };
    case 'refused':
      return { text: tr('Avviso di non accettazione', 'Refusal notice'), tone: 'danger' };
    case 'relayed':
      return { text: tr('Presa in carico', 'Taken in charge'), tone: 'info' };
    case 'delivered':
      return { text: tr('Ricevuta di consegna', 'Delivery receipt'), tone: 'success' };
    case 'undelivered':
      return { text: tr('Avviso di mancata consegna', 'Non-delivery notice'), tone: 'danger' };
    case 'late':
      return { text: tr('Avviso di ritardo nella consegna', 'Late delivery notice'), tone: 'warning' };
    case 'virus_found':
      return { text: tr('Avviso di virus', 'Virus notice'), tone: 'danger' };
    default:
      return null;
  }
}

/** A receipt comes from the provider's own address: there is nobody to answer. */
export const isReceipt = (pec: PecInfo | undefined | null): boolean =>
  !!pec && !['plain', 'certified', 'anomaly', 'sent'].includes(pec.kind);

export type SendWarning =
  | { kind: 'recipients' | 'field'; actual: number; limit: number }
  | { kind: 'size'; bytes: number; recipients: number; limit: number }
  | { kind: 'file'; name: string };

export function warningText(warning: SendWarning): string {
  switch (warning.kind) {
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
