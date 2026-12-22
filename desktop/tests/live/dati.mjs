// What the people of the test have in Google before Qamille opens. Invented people on example.invalid.
import { compose } from '../support/fake-google/index.mjs';
import { FRIEND, ME, OTHER } from '../support/live-app.mjs';

const day = 86_400_000;
export const BRUNO = `Bruno Verdi <${FRIEND}>`;
export const ALBA = `Alba Neri <${ME}>`;
/** YYYY-MM-DD in Rome, `days` from today. */
export const date = (days = 0) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Rome' }).format(Date.now() + days * day);

/** A PDF of one page that says `words`, small and valid. */
export function pdf(words) {
  const stream = `BT /F1 18 Tf 40 100 Td (${words}) Tj ET`;
  const objects = ['<</Type/Catalog/Pages 2 0 R>>', '<</Type/Pages/Kids[3 0 R]/Count 1>>', '<</Type/Page/Parent 2 0 R/MediaBox[0 0 400 200]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>', `<</Length ${stream.length}>>stream\n${stream}\nendstream`, '<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>'];
  let text = '%PDF-1.4\n';
  const offsets = objects.map((object, index) => { const at = text.length; text += `${index + 1} 0 obj${object}endobj\n`; return at; });
  const xref = text.length;
  return Buffer.from(`${text}xref\n0 6\n0000000000 65535 f \n${offsets.map((at) => `${String(at).padStart(10, '0')} 00000 n \n`).join('')}trailer<</Size 6/Root 1 0 R>>\nstartxref\n${xref}\n%%EOF`);
}
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

export function seed(google) {
  const box = google.mailbox(ME);
  const now = Date.now();
  let minutes = 0;
  /** One more message in Alba's mailbox, each older than the one before. */
  const mail = (subject, { days = 0, labels, flags, place, from = BRUNO, to = ALBA, ...rest } = {}) => {
    const when = new Date(now - days * day - ++minutes * 60_000);
    return box.add(compose({ from, to, subject, body: `Testo di «${subject}».`, date: when, ...rest }), { labels, flags, place, date: when });
  };

  mail('Benvenuta in studio', { body: 'Ciao Alba,\nla scrivania è pronta.\n\nBruno' });
  mail('Caffè perché no', { body: 'Però è già città: àèìòù €', labels: ['\\Inbox', 'Clienti/Perù è qui'] });
  mail('Contratto firmato', { files: [
    { name: 'Fattura n° 12 però.pdf', type: 'application/pdf', bytes: pdf('Totale 48000 euro') },
    { name: 'nota.txt', type: 'text/plain', bytes: Buffer.from('Saldo entro venerdì: 1.250,00 €') },
    { name: 'foto.png', type: 'image/png', bytes: PNG },
  ] });
  mail('Novità di dicembre', { from: 'Bottega <novita@example.invalid>', headers: { 'List-Unsubscribe': '<mailto:basta@example.invalid>' }, html: '<h1>Novità</h1><p>Il <b>catalogo</b> è <a href="https://example.invalid/catalogo">qui</a>.</p><img src="https://example.invalid/spia.png" width="10" height="10">' });
  // Real servers describe some messages in ways the parser refuses: the other messages must still arrive.
  mail('Struttura strana').structure = '("TEXT" "PLAIN" NIL NIL NIL "BASE64" 10 1 NIL NIL NIL ("X"';
  const first = mail('Riunione di progetto', { days: 1, id: 'progetto-1@example.invalid', flags: ['\\Seen'] });
  mail('Re: Riunione di progetto', { from: ALBA, to: BRUNO, inReplyTo: 'progetto-1@example.invalid', id: 'progetto-2@example.invalid', labels: ['\\Sent'], flags: ['\\Seen'], body: 'Va bene giovedì.' });
  mail('Re: Riunione di progetto', { inReplyTo: 'progetto-2@example.invalid', references: `${first.mime.get('message-id')} <progetto-2@example.invalid>`, body: 'Perfetto, a giovedì.' });
  for (const subject of ['Da archiviare', 'Da cestinare', 'Da completare', 'Da posticipare', 'Da mettere da parte', 'Da aspettare', 'Da fissare', 'Da annullare', 'Da rispondere', 'Da inoltrare', 'Insieme uno', 'Insieme due', 'Spostata sul web', 'Letta sul web', 'Cancellata sul web']) mail(subject, { files: subject === 'Da inoltrare' ? [{ name: 'preventivo.pdf', type: 'application/pdf', bytes: pdf('Preventivo') }] : [] });
  mail('A tutti quanti', { to: `${ALBA}, Carla Blu <carla.blu@example.invalid>`, cc: `Studio Neri <${OTHER}>` });
  mail('Già archiviato', { labels: [], flags: ['\\Seen'] });
  mail('Nel cestino', { labels: [], place: 'trash', flags: ['\\Seen'] });
  mail('Vincita sicura', { labels: [], place: 'spam' });
  for (let i = 1; i <= 70; i++) mail(`Vecchio messaggio ${i}`, { days: 3 + i, flags: ['\\Seen'] });
  mail('Preventivo del tetto', { days: 900, labels: [], flags: ['\\Seen'], body: 'Le tegole marsigliesi costano di più.' });
  google.mailbox(OTHER).add(compose({ from: BRUNO, to: OTHER, subject: 'Solo per lo studio', body: 'Seconda casella.' }));

  const { calendars } = google;
  calendars.addCalendar(ME, { id: 'squadra@group.calendar.example.invalid', summary: 'Squadra' });
  calendars.addCalendar(ME, { id: 'festivi@group.calendar.example.invalid', summary: 'Festivi', accessRole: 'reader' });
  const at = (days, hour, minute = 0) => ({ dateTime: `${date(days)}T${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:00`, timeZone: 'Europe/Rome' });
  const event = (summary, start, end, more = {}, calendar = ME) => calendars.put(calendar, { summary, start: wall(start), end: wall(end), ...more });
  event('Visita dal notaio', at(0, 9), at(0, 10), { location: 'Via Roma 1' });
  event('Trasferta', { date: date(0) }, { date: date(1) });
  event('Riunione settimanale', at(0, 11), at(0, 11, 30), { recurrence: ['RRULE:FREQ=DAILY;COUNT=20'] });
  event('Allineamento squadra', at(0, 14), at(0, 15), {}, 'squadra@group.calendar.example.invalid');
  event('Festa patronale', { date: date(0) }, { date: date(1) }, {}, 'festivi@group.calendar.example.invalid');
  event('Pranzo con Bruno', at(0, 12, 30), at(0, 13, 30), { attendees: [{ email: ME, self: true, responseStatus: 'accepted' }, { email: FRIEND, responseStatus: 'accepted' }] });

  const person = (givenName, familyName, email, more = {}) => google.people.save(ME, { names: [{ givenName, familyName }], emailAddresses: [{ value: email, type: 'work' }], ...more });
  person('Bruno', 'Verdi', FRIEND, { phoneNumbers: [{ value: '+39 02 1234567', type: 'work' }], organizations: [{ name: 'Verdi & Figli', title: 'Socio' }] });
  person('Carla', 'Blu', 'carla.blu@example.invalid');
  person('Niccolò', 'Però', 'niccolo@example.invalid');
  google.people.addOther(ME, { name: 'Dario Rosa', address: 'dario.rosa@example.invalid' });
}
/** Google stores an instant: the wall-clock time of Rome with its offset. */
function wall(side) {
  if (side.date) return side;
  const guess = new Date(`${side.dateTime}Z`);
  const shown = new Date(guess.toLocaleString('sv-SE', { timeZone: side.timeZone }).replace(' ', 'T') + 'Z');
  const hours = (shown - guess) / 3_600_000;
  return { ...side, dateTime: `${side.dateTime}+${String(hours).padStart(2, '0')}:00` };
}
