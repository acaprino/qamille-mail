// A certified mailbox (PEC) of an invented provider: plain folders over IMAP, no labels, and the
// envelopes and receipts of the rules (DM 2 November 2005). It lives beside the Gmail ones so that a
// test can prove that nothing of Gmail reaches it, and nothing of it reaches Gmail.
import crypto from 'node:crypto';
import { Mailbox } from './mailbox.mjs';
import { addresses, parseMime } from './mime.mjs';

const FOLDERS = ['INBOX', 'INBOX/Bozze', 'INBOX/Posta inviata', 'INBOX/Cestino'].map((name) => ({ name }));
const PROVIDER = 'gestore.example.invalid';

export class CertifiedMailbox extends Mailbox {
  certified = true;
  folders() { return FOLDERS; }
  holds(folder, message) { return message.place === folder.name; }
  add(raw, { place = 'INBOX', flags = [], date } = {}) { return super.add(raw, { labels: [], place, flags, date }); }
}

const xml = (value) => value.replace(/[<>&"]/g, (c) => `&#${c.charCodeAt(0)};`);
const two = (n) => String(n).padStart(2, '0');

/** `daticert.xml`: what the provider certifies. */
function certificate(kind, { sender, recipients, subject, id, reference, about }) {
  const at = new Date();
  return `<?xml version="1.0" encoding="UTF-8"?><postacert tipo="${kind}" errore="nessuno"><intestazione><mittente>${sender}</mittente>`
    + recipients.map(([address, certified]) => `<destinatari tipo="${certified ? 'certificato' : 'esterno'}">${address}</destinatari>`).join('')
    + `<risposte>${sender}</risposte><oggetto>${xml(subject)}</oggetto></intestazione><dati><gestore-emittente>Gestore di prova</gestore-emittente>`
    + `<data zona="+0000"><giorno>${two(at.getUTCDate())}/${two(at.getUTCMonth() + 1)}/${at.getUTCFullYear()}</giorno><ora>${at.toISOString().slice(11, 19)}</ora></data>`
    + `<identificativo>${id}</identificativo><msgid>${xml(reference)}</msgid>${about ? `<consegna>${about}</consegna>` : ''}</dati></postacert>`;
}

function envelope(headers, body, certificateXml, inner) {
  const boundary = `pec${crypto.randomBytes(8).toString('hex')}`;
  const parts = [`Content-Type: text/plain; charset=utf-8\r\n\r\n${body}`, `Content-Type: application/xml; name="daticert.xml"\r\nContent-Disposition: inline; filename="daticert.xml"\r\n\r\n${certificateXml}`];
  if (inner) parts.push(`Content-Type: message/rfc822; name="postacert.eml"\r\nContent-Disposition: attachment; filename="postacert.eml"\r\n\r\n${inner.toString('latin1')}`);
  return Buffer.from(`${headers.join('\r\n')}\r\nDate: ${new Date().toUTCString().replace('GMT', '+0000')}\r\nMIME-Version: 1.0\r\nContent-Type: multipart/mixed; boundary="${boundary}"\r\n\r\n${parts.map((part) => `--${boundary}\r\n${part}\r\n`).join('')}--${boundary}--\r\n`, 'latin1');
}

/**
 * Takes a message from a certified mailbox: the acceptance goes back at once, then an envelope to
 * every certified recipient and its delivery receipt. No copy in Sent: a mail program puts it there.
 */
export function certify(google, sender, raw, recipients) {
  const mime = parseMime(raw);
  const subject = mime.get('subject');
  const reference = mime.get('message-id');
  const id = `opec${crypto.randomBytes(6).toString('hex')}@${PROVIDER}`;
  const known = recipients.map((address) => [address, Boolean(google.mailbox(address)?.certified)]);
  const facts = { sender, recipients: known, subject, id, reference };
  const box = google.mailbox(sender);
  const receipt = (kind, title, about) => box.add(envelope([
    `From: posta-certificata@${PROVIDER}`, `To: ${sender}`, `Subject: ${title}: ${subject}`, `Message-ID: <${crypto.randomUUID()}@${PROVIDER}>`,
    `X-Ricevuta: ${kind}`, `X-Riferimento-Message-ID: ${reference}`,
  ], title, certificate(kind, { ...facts, about })));
  receipt('accettazione', 'ACCETTAZIONE');
  for (const [address, certified] of known) {
    if (!certified) { google.mailbox(address)?.add(raw); continue; }
    google.mailbox(address).add(envelope([
      `From: "Per conto di: ${sender}" <posta-certificata@${PROVIDER}>`, `Reply-To: ${sender}`, `To: ${address}`,
      `Subject: POSTA CERTIFICATA: ${subject}`, `Message-ID: <${id}>`, 'X-Trasporto: posta-certificata',
    ], 'Messaggio di posta certificata', certificate('posta-certificata', facts), raw));
    receipt('avvenuta-consegna', 'CONSEGNA', address);
  }
  return { id, mime, raw, to: addresses(mime.get('to')) };
}
