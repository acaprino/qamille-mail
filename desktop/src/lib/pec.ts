// Certified mail (PEC): the providers a mailbox can be connected to, and the words for what the core
// (`app/src/domain/pec.rs`) read in the provider's envelopes and receipts.
import { tr } from './i18n';
import type { Account, PecInfo, PecState } from './types';

export const isPec = (account: Pick<Account, 'provider_id'> | undefined): boolean => account?.provider_id === 'pec';

export type PecServers = { imapHost: string; imapPort: number; smtpHost: string; smtpPort: number };
export type PecProvider = { id: string; name: string; servers: PecServers };
const servers = (imapHost: string, smtpHost: string): PecServers => ({ imapHost, imapPort: 993, smtpHost, smtpPort: 465 });

/** The person chooses the provider: many addresses are on a domain of their own, which says nothing of it. */
export const PEC_PROVIDERS: PecProvider[] = [
  { id: 'aruba', name: 'Aruba', servers: servers('imaps.pec.aruba.it', 'smtps.pec.aruba.it') },
  { id: 'legalmail', name: 'Legalmail (InfoCert)', servers: servers('mbox.cert.legalmail.it', 'sendm.cert.legalmail.it') },
  { id: 'namirial', name: 'Namirial', servers: servers('imaps.sicurezzapostale.it', 'smtps.sicurezzapostale.it') },
  // Poste has two services, on different servers: a mailbox of one is refused by the other.
  { id: 'postecertifica', name: 'Postecertifica (Poste Italiane)', servers: servers('mail.postecertifica.it', 'mail.postecertifica.it') },
  { id: 'postecert', name: 'Postecert (Poste Italiane)', servers: servers('mail.postecert.it', 'mail.postecert.it') },
  { id: 'register', name: 'Register.it', servers: servers('imap.pec-email.com', 'smtp.pec-email.com') },
];
export const OTHER_PROVIDER = 'other';

/** The provider of a mailbox already connected, by its server. */
export const providerOf = (account: Account): string =>
  PEC_PROVIDERS.find((provider) => provider.servers.imapHost === account.imap_host)?.id ?? OTHER_PROVIDER;

/** The form of a PEC mailbox, as it is typed. */
export type PecForm = Record<'provider' | 'name' | 'email' | 'username' | 'password' | 'imapHost' | 'imapPort' | 'smtpHost' | 'smtpPort', string>;

/** An empty form, or the one that gives a new password to a mailbox already here. */
export const pecForm = (account?: Account): PecForm => ({
  provider: account ? providerOf(account) : PEC_PROVIDERS[0].id,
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
export function pecMailbox({ provider, name, email, username, password, ...typed }: PecForm) {
  const chosen = PEC_PROVIDERS.find((item) => item.id === provider)?.servers ?? {
    imapHost: typed.imapHost.trim(), imapPort: Number(typed.imapPort), smtpHost: typed.smtpHost.trim(), smtpPort: Number(typed.smtpPort),
  };
  const port = (value: number) => Number.isInteger(value) && value > 0 && value < 65536;
  const ready = email.trim() && password && chosen.imapHost && chosen.smtpHost && port(chosen.imapPort) && port(chosen.smtpPort);
  return ready ? { name, email, username, password, ...chosen } : null;
}

/** The two services of Poste have similar names: the address says which one a mailbox belongs to. */
export function providerHelp(provider: string): string | undefined {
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
