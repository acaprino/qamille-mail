import assert from 'node:assert/strict';
import test from 'node:test';
import { backendTextEnglish, backendTextItalian } from '../src/lib/backend-text.ts';

test('exact messages are translated, including final punctuation variants', () => {
  assert.equal(backendTextItalian('Add at least one recipient'), 'Aggiungi almeno un destinatario.');
  assert.equal(backendTextItalian('Draft not found'), 'Bozza non trovata.');
  assert.equal(backendTextItalian('Choose a positive account storage limit or Unlimited.').startsWith('Scegli'), true);
  assert.equal(backendTextItalian('Add at least one recipient.'), 'Add at least one recipient.');
});

test('templates keep their captures', () => {
  assert.equal(backendTextItalian('SMTP: permanent error (535): 5.7.8 no'), 'Il server di posta in uscita ha rifiutato il nome utente o la password.');
  assert.equal(backendTextItalian('Gmail limits the requests for this mailbox. Qamille can ask again in 3 min.'), 'Gmail limita le richieste di questa casella. Qamille potrà riprovare tra 3 min.');
  assert.equal(backendTextItalian('Attachment unavailable: report.pdf'), 'Allegato non disponibile: report.pdf');
  assert.equal(backendTextItalian('Attachment: Q4 $1.pdf'), 'Allegato: Q4 $1.pdf');
  assert.equal(
    backendTextItalian('The time 02:30 does not exist in Europe/Rome. Choose another time.'),
    "L'orario 02:30 non esiste in Europe/Rome. Scegli un altro orario.",
  );
  assert.equal(
    backendTextItalian('The Sent folder is unavailable over IMAP. Enable it in Gmail to complete this search.'),
    'La cartella Posta inviata non è disponibile via IMAP. Attivala in Gmail per completare questa ricerca.',
  );
});

test('a send the mail server refused says why', () => {
  assert.equal(
    backendTextItalian('permanent error (550): 5.1.1 No such user'),
    'Il server di posta ha rifiutato il messaggio (codice 550): 5.1.1 No such user',
  );
  assert.equal(backendTextItalian('connection error: host not found'), 'Nessuna connessione con il server di posta: host not found');
});

test('a connection that never opened says what to check, without the words of Windows', () => {
  const check = "Controlla la connessione a Internet e l'eventuale firewall o antivirus.";
  const blocked = 'io: An attempt was made to access a socket in a way forbidden by its access permissions. (os error 10013)';
  for (const [told, read] of [
    [`connection error: ${blocked}`, 'Nessuna connessione con il server di posta (errore 10013)'],
    [`SMTP: connection error: ${blocked}`, 'Nessuna connessione con il server di posta (errore 10013)'],
    ['IMAP connect: os error 10060', 'Nessuna connessione con il server di posta (errore 10060)'],
    ['io: An established connection was aborted by the software in your host machine. (os error 10053)', 'La connessione si è interrotta (errore 10053)'],
    ["Couldn't reach Google: timeout: global", 'Impossibile raggiungere Google'],
    ["Couldn't reach Google: io: failed to lookup address information (os error 11001)", 'Impossibile raggiungere Google (errore 11001)'],
    [`Calendar request did not complete: ${blocked}`, 'La richiesta al calendario non è stata completata (errore 10013)'],
    [`Google Contacts request did not complete: ${blocked}`, 'La richiesta ai contatti Google non è stata completata (errore 10013)'],
  ])
    assert.equal(backendTextItalian(told), `${read}. ${check}`);
  // One line per mailbox, each after its address.
  assert.equal(backendTextItalian(`a@example.com: connection error: ${blocked}`), `a@example.com: Nessuna connessione con il server di posta (errore 10013). ${check}`);
});

test('a send that Gmail did not confirm says what happens now, and why', () => {
  const told = 'Delivery result is uncertain; do not resend automatically. Gmail did not confirm this message. Qamille looks for it among the sent ones. http status: 503';
  const read = "L'esito dell'invio è incerto; non inviarlo di nuovo automaticamente. Gmail non ha confermato questo messaggio. Qamille lo cerca tra gli inviati. Gmail non risponde ora (errore 503).";
  assert.equal(backendTextItalian(told), read);
});

test('a copy the provider does not take for its Sent folder is tried again, and the person reads so', () => {
  const told = "studio@example.com: The copy of a sent certified message could not be put in the provider's Sent folder: the server did not take it. Qamille will try again by itself.";
  const read = 'studio@example.com: La copia di una PEC inviata non è entrata nella cartella Inviata del gestore: il server non l’ha presa. Qamille riprova da solo.';
  assert.equal(backendTextItalian(told), read);
  // The notice of a pass that started by itself (account_worker.rs).
  assert.equal(backendTextItalian(`Account 1: sync failed: ${told}`), `Sincronizzazione non completata: ${read}`);
});

test('attachment visual preview messages are translated', () => {
  assert.equal(
    backendTextItalian('Install WordCraft CLI and PdfCraft CLI to preview this attachment.'),
    'Installa WordCraft CLI and PdfCraft CLI per visualizzare questo allegato.',
  );
  assert.equal(backendTextItalian('Choose a page between 1 and 12.'), 'Scegli una pagina tra 1 e 12.');
  assert.equal(
    backendTextItalian('The rendered page exceeds the 16 MiB preview budget.'),
    'La pagina renderizzata supera il limite di anteprima di 16 MiB.',
  );
  assert.equal(
    backendTextItalian('The visual preview is no longer available. Open the attachment again.'),
    "L'anteprima visiva non è più disponibile. Apri di nuovo l'allegato.",
  );
});

test('what a document engine says is translated without its technical tail', () => {
  for (const [english, italian] of [
    ['the document is protected by a password', 'Il documento è protetto da una password. Scaricalo per aprirlo.'],
    ['encryption not supported: V=6 R=9', 'Il documento è protetto in un modo che l’anteprima non sa aprire: scaricalo per aprirlo.'],
    ['the file is not a readable PDF: the document has no pages', 'Il file è danneggiato o non è un PDF.'],
    ['The file is not a valid DOCX package.', 'Il file non è un documento di Word leggibile: può essere danneggiato o protetto da una password.'],
    ['The document exceeds the preview limit of 1000 pages.', 'L’anteprima mostra al massimo 1000 pagine: scarica il documento per aprirlo.'],
    ['Wordcraft uses bundled fonts. Unavailable original fonts can change the layout.', 'I caratteri che mancano sono sostituiti: l’impaginazione può essere diversa.'],
  ]) {
    assert.equal(backendTextItalian(english), italian);
    assert.equal(backendTextEnglish(english), english);
  }
  // The spreadsheet engine writes its own sentences in Italian.
  assert.equal(
    backendTextEnglish('I font non disponibili vengono sostituiti; alcune funzioni e oggetti possono differire da Excel.'),
    'Unavailable fonts are replaced; some functions and objects may look different from Excel.',
  );
  assert.equal(backendTextEnglish("Immagini non supportate omesse dall'anteprima: 3."), 'Pictures the preview cannot draw: 3.');
});

test('a saved attachment that Windows security removed is explained in both languages', () => {
  // The Rust literal is REMOVED_BY_WINDOWS_SECURITY in src-tauri/src/zone.rs.
  const removed = 'Windows security removed the saved file. Check Windows Security.';
  assert.equal(
    backendTextItalian(removed),
    'La sicurezza di Windows ha rimosso il file salvato. Controlla Sicurezza di Windows.',
  );
  assert.equal(backendTextEnglish(removed), removed);
});

test('storage messages use the Italian button name and decimal comma', () => {
  assert.equal(
    backendTextItalian('Protected mail and drafts need 1.25 GB before the safety reserve. Choose a larger limit or Unlimited. No data was removed.'),
    'La posta protetta e le bozze richiedono 1,25 GB prima della riserva di sicurezza. Scegli un limite più alto o Illimitato. Nessun dato è stato rimosso.',
  );
});

test('plurals follow the captured count', () => {
  assert.equal(backendTextItalian('1 messages indexed'), '1 messaggio indicizzato');
  assert.equal(backendTextItalian('12 messages indexed'), '12 messaggi indicizzati');
  assert.equal(backendTextItalian('0 messages indexed'), '0 messaggi indicizzati');
  assert.equal(
    backendTextItalian('3 messages indexed; 1 skipped because the account storage limit was reached'),
    "3 messaggi indicizzati; 1 saltato perché è stato raggiunto il limite dell'archivio locale dell'account",
  );
  assert.equal(
    backendTextItalian('1 messages indexed. 2 messages were not indexed because content was unavailable or exceeded the temporary download limit.'),
    '1 messaggio indicizzato. 2 messaggi non sono stati indicizzati perché il contenuto non era disponibile o superava il limite di download temporaneo.',
  );
});

test('wrappers translate the inner backend message and keep third-party text', () => {
  assert.equal(
    backendTextItalian('me@example.com: Reconnect this mail account in Settings'),
    'me@example.com: Riconnetti questo account di posta nelle Impostazioni.',
  );
  assert.equal(
    backendTextItalian('me@example.com: connection reset by peer'),
    'me@example.com: connection reset by peer',
  );
  assert.equal(
    backendTextItalian('Scheduled message ‘Budget’: Add at least one recipient'),
    'Messaggio programmato ‘Budget’: Aggiungi almeno un destinatario.',
  );
  assert.equal(
    backendTextItalian('Sign-in failed. (Google said: AUTHENTICATE failed)'),
    'Accesso non riuscito. (Google ha risposto: AUTHENTICATE failed)',
  );
  const said = 'IMAP login: No Response: Please log in via your web browser: https://support.google.com/mail/accounts/answer/78754 (Failure)';
  assert.equal(
    backendTextItalian(`studio@example.com: Google wants you to confirm this sign-in in your browser. Open Gmail on the web once, then connect the account again. (Google said: ${said})`),
    `studio@example.com: Google chiede di confermare questo accesso nel browser. Apri Gmail sul web una volta, poi collega di nuovo l'account. (Google ha risposto: ${said})`,
  );
  assert.equal(
    backendTextItalian('Sync stopped before completion: connection reset. Confirmed downloads are retained; sync again to continue.'),
    'Sincronizzazione interrotta prima del completamento: connection reset. I download confermati sono conservati; sincronizza di nuovo per continuare.',
  );
  assert.equal(
    backendTextItalian('Sync stopped before completion: Gmail message could not be read. Confirmed downloads are retained; sync again to continue.'),
    'Sincronizzazione interrotta prima del completamento: Impossibile leggere il messaggio di Gmail. I download confermati sono conservati; sincronizza di nuovo per continuare.',
  );
  assert.equal(
    backendTextItalian('Gmail did not identify the messages of this folder; sync again'),
    'Gmail non ha dato gli identificativi dei messaggi di questa cartella; sincronizza di nuovo.',
  );
  assert.equal(
    backendTextItalian('The mail server did not finish its answer. Try again.'),
    'Il server di posta non ha completato la risposta. Riprova.',
  );
});

test('an archive Gmail cannot do says how to go on', () => {
  assert.equal(
    backendTextItalian('Gmail does not list this message yet. Try again in a moment.'),
    'Gmail non elenca ancora questo messaggio. Riprova tra un momento.',
  );
  assert.equal(
    backendTextItalian('Enable "All Mail" in Gmail (Settings, Labels, Show in IMAP) to archive messages and remove labels'),
    'Attiva «Tutti i messaggi» in Gmail (Impostazioni, Etichette, Mostra in IMAP) per archiviare i messaggi e togliere le etichette.',
  );
  assert.equal(
    backendTextItalian('Gmail did not find this message in All Mail'),
    'Gmail non trova questo messaggio in «Tutti i messaggi». Sincronizza e riprova.',
  );
});

test('desktop send path and MCP settings messages are translated', () => {
  assert.equal(backendTextItalian('Operation not found'), 'Operazione non trovata.');
  assert.equal(
    backendTextItalian('This draft already has an active or uncertain delivery. Check your Sent mail before sending it again.'),
    "Questa bozza ha già un invio attivo o dall'esito incerto. Controlla la posta inviata prima di inviarla di nuovo.",
  );
  assert.equal(
    backendTextItalian('Delivery has not completed. Check your Sent mail before sending again.'),
    'L’invio non è completato. Controlla la posta inviata prima di inviare di nuovo.',
  );
  assert.equal(
    backendTextItalian('The files did not arrive whole. Attach them again.'),
    'I file non sono arrivati interi. Allegali di nuovo.',
  );
  assert.equal(
    backendTextItalian('This item could not be read. Attach files, not folders.'),
    'Impossibile leggere questo elemento. Allega file, non cartelle.',
  );
  assert.equal(
    backendTextItalian('Delivery was attempted but its result could not be saved. Do not resend. Repository lock failed'),
    "L'invio è stato tentato, ma non è stato possibile salvarne il risultato. Non inviarlo di nuovo. Impossibile bloccare l'archivio.",
  );
  assert.equal(
    backendTextItalian('MCP permissions file is invalid; repair it in Settings'),
    'Il file dei permessi MCP non è valido; correggilo nelle Impostazioni.',
  );
});

test('multi-line input is translated per line and blank lines survive', () => {
  assert.equal(
    backendTextItalian('Server search cancelled\nsomething unknown\n\nme@example.com: Sign-in failed.'),
    'Ricerca sul server annullata.\nsomething unknown\n\nme@example.com: Accesso non riuscito.',
  );
});

test('offline assistant answer translates the template and keeps mail content', () => {
  const answer = backendTextItalian(
    '(Built-in rules: add an AI key in Settings for real answers.) These items match your question:\n\nMessage [7] Budget from maria@example.com: Please review\nkeep this body line\nEvent Standup on Mon 3 Nov: bring notes\n',
  );
  assert.equal(
    answer,
    '(Regole integrate: aggiungi una chiave AI nelle Impostazioni per ottenere vere risposte.) Questi elementi corrispondono alla tua domanda:\n\nMessaggio [7] Budget da maria@example.com: Please review\nkeep this body line\nEvento Standup il Mon 3 Nov: bring notes\n',
  );
});

test('joined index warnings are translated part by part', () => {
  assert.equal(
    backendTextItalian('a.pdf: exceeds the 25 MiB per-attachment memory budget; b.png: no extractable text; content coverage is partial'),
    'a.pdf: supera il limite di memoria di 25 MiB per allegato; b.png: nessun testo estraibile; copertura dei contenuti parziale',
  );
  assert.equal(
    backendTextItalian('Message has more than 1000 MIME parts; remaining parts were skipped; c.pdf: no extractable text; content coverage is partial; a server note'),
    'Il messaggio ha più di 1000 parti MIME; le parti restanti sono state saltate; c.pdf: nessun testo estraibile; copertura dei contenuti parziale; a server note',
  );
  assert.equal(backendTextItalian('plain text; with semicolons; in it'), 'plain text; with semicolons; in it');
});

test('unknown text, Italian text and odd input pass through unchanged', () => {
  for (const text of ['Something new from a server', 'Una registrazione è già in corso.', '', '\n']) {
    assert.equal(backendTextItalian(text), text);
  }
  const long = 'x'.repeat(5000);
  assert.equal(backendTextItalian(long), long);
  assert.equal(backendTextItalian(undefined), undefined);
  assert.equal(backendTextItalian(null), null);
});

// Exact pairs chosen by `if it` in app/src/application/mail.rs.
const LOCALE_PAIRS = [
  ['Risultati locali: parte della posta sul server potrebbe mancare. Cerca sul server per completare questa ricerca.', 'Local results: some mail on the server may be missing. Search the server to complete this search.'],
  ['Risultati parziali: alcuni messaggi o allegati non hanno testo ricercabile disponibile.', 'Partial results: some message or attachment text is unavailable.'],
  ['Server controllato per questa ricerca. I risultati descrivono la posta disponibile al momento del controllo.', 'Server checked for this search. Results reflect mail available at the time of the check.'],
  ['Nel testo', 'In message text'],
  ['Corrisponde ai filtri', 'Matches the filters'],
  ['Allegato: Q4 $1.pdf', 'Attachment: Q4 $1.pdf'],
  ['Allegati ancora da leggere in 1 messaggio.', 'Attachments not read yet in 1 message.'],
  ['Risultati locali: parte della posta sul server potrebbe mancare. Cerca sul server per completare questa ricerca. Allegati ancora da leggere in 1.234 messaggi.', 'Local results: some mail on the server may be missing. Search the server to complete this search. Attachments not read yet in 1,234 messages.'],
];

test('locale-chosen Rust pairs round-trip in both directions', () => {
  for (const [italian, english] of LOCALE_PAIRS) {
    assert.equal(backendTextEnglish(italian), english);
    assert.equal(backendTextItalian(english), italian);
    assert.equal(backendTextItalian(backendTextEnglish(italian)), italian);
    assert.equal(backendTextEnglish(backendTextItalian(english)), english);
  }
});

test('Italian exact messages become English and name the English buttons', () => {
  assert.equal(backendTextEnglish('Una registrazione è già in corso.'), 'A recording is already in progress.');
  assert.equal(backendTextEnglish('Formato non supportato.'), 'Unsupported format.');
  assert.equal(backendTextEnglish('Scegli nuovamente il file con Importa audio.'), 'Choose the file again with Import audio.');
  assert.equal(backendTextEnglish('Verbale not found'), 'Summary not found');
  assert.equal(backendTextEnglish('Fuso non riconosciuto: uso UTC / Unknown time zone: using UTC'), 'Unknown time zone: using UTC');
});

test('a meeting that is not fully recorded and a failing AI service say why in both languages', () => {
  const unrecorded = 'The meeting is open but is not being recorded: ';
  assert.equal(
    backendTextItalian(`${unrecorded}No audio device is available`),
    'La riunione è aperta ma non viene registrata: Nessun dispositivo audio disponibile.',
  );
  assert.equal(backendTextEnglish(`${unrecorded}Una registrazione è già in corso.`), `${unrecorded}A recording is already in progress.`);
  assert.equal(
    backendTextItalian('The microphone is not being recorded: Audio device unavailable: blocked'),
    'Il microfono non viene registrato: Dispositivo audio non disponibile: blocked',
  );
  assert.equal(
    backendTextItalian('The computer audio is not being recorded: The selected audio source is unavailable').startsWith('L’audio del computer non viene registrato: '),
    true,
  );
  assert.equal(backendTextItalian('The AI service answered 404'), 'Il servizio AI ha risposto con errore 404.');
  assert.equal(backendTextItalian('The AI service returned an empty answer.'), 'Il servizio AI ha restituito una risposta vuota.');
});

test('Italian templates keep captures and translate an inner Italian message', () => {
  assert.equal(
    backendTextEnglish("Il servizio di trascrizione ha risposto con errore 503. L'audio rimane salvato."),
    'The transcription service responded with error 503. The audio stays saved.',
  );
  assert.equal(
    backendTextEnglish("Metadati recuperati dalla copia meeting.bak. L'ultima modifica potrebbe essere incompleta; l'audio viene verificato separatamente."),
    'Metadata recovered from copy meeting.bak. The last change may be incomplete; the audio is checked separately.',
  );
  assert.equal(
    backendTextEnglish("Verifica dell'audio non completata: Indice meeting danneggiato.. I file sono conservati; riprova Recupera audio."),
    'Audio check not completed: Meeting index is damaged. The files are kept; try Recover audio again.',
  );
  assert.equal(
    backendTextEnglish("Registrazione attiva, ma l'indice non è stato aggiornato: disk full. Usa Termina per fermarla."),
    'Recording is active, but the index was not updated: disk full. Use Stop and save to end it.',
  );
});

test('Italian wrappers translate an English inner message in Italian mode', () => {
  assert.equal(
    backendTextItalian('Verifica audio non riuscita: Invalid audio block'),
    'Verifica audio non riuscita: Blocco audio non valido.',
  );
  assert.equal(
    backendTextItalian("Aggiornamento dell'indice non riuscito: Invalid audio block. I blocchi audio già scritti restano recuperabili."),
    "Aggiornamento dell'indice non riuscito: Blocco audio non valido. I blocchi audio già scritti restano recuperabili.",
  );
});

test('English direction handles multi-line answers and keeps meeting content', () => {
  assert.equal(
    backendTextEnglish('Operazione annullata.\nqualcosa di nuovo\n\nMeeting [3] Budget — fonte seg-1 / versione legacy / posizione audio non disponibile ms: rivediamo il budget'),
    'Operation cancelled.\nqualcosa di nuovo\n\nMeeting [3] Budget — source seg-1 / version legacy / audio position unavailable ms: rivediamo il budget',
  );
  assert.equal(
    backendTextEnglish('Meeting [3] Budget — fonte title / versione v2 / posizione audio 1500 ms: testo'),
    'Meeting [3] Budget — source title / version v2 / audio position 1500 ms: testo',
  );
});

test('stored titles, English text and odd input pass through the English direction', () => {
  for (const text of [
    'Riunione del 02/11/2026 10:30',
    'Audio importato',
    'Registrazione recuperata #4',
    'Meeting #4 da verificare',
    'A recording is already in progress.',
    '',
    '\n',
  ]) {
    assert.equal(backendTextEnglish(text), text);
  }
  assert.equal(backendTextEnglish(undefined), undefined);
  assert.equal(backendTextEnglish(null), null);
  const long = 'x'.repeat(5000);
  assert.equal(backendTextEnglish(long), long);
});

test('contacts messages have Italian text', () => {
  const expected = {
    'Choose an address book': 'Scegli una rubrica.',
    'Contact not found': 'Contatto non trovato.',
    'Select at least two cards': 'Seleziona almeno due schede.',
    'Choose at least one address book': 'Scegli almeno una rubrica.',
    'Write permission not granted for this address book': 'Permesso di scrittura non concesso per questa rubrica.',
    'Contacts data is damaged; original file preserved': 'I dati dei contatti sono danneggiati; il file originale è stato conservato.',
    'Conflict: choose which version to keep': 'Conflitto: scegli quale versione tenere.',
    'A contact change did not reach Google: Conflict: choose which version to keep': 'Una modifica ai contatti non è arrivata a Google: Conflitto: scegli quale versione tenere.',
    'Use Google OAuth sign-in in Settings first': 'Collega prima questo account in Impostazioni → Account: «Aggiungi account», poi Google.',
    'Write the birthday as YYYY-MM-DD, for example 1990-04-23': 'Scrivi il compleanno come AAAA-MM-GG, per esempio 1990-04-23.',
    'This file has no contacts': 'Questo file non contiene contatti.',
    'Cards seen in mail cannot be deleted; hide them instead': 'Le schede viste nella posta non si eliminano: nascondile.',
    'Allow access to Google Contacts for this account first': "Consenti prima l'accesso ai contatti Google per questo account.",
  };
  for (const [english, italian] of Object.entries(expected)) assert.equal(backendTextItalian(english), italian, english);
});

test('the messages of the simple Meetings page are translated to English', () => {
  const expected = {
    'Installa il modello di trascrizione in Impostazioni.': 'Install the transcription model in Settings.',
    'La trascrizione non è ancora pronta sul server.': 'Transcription is not ready on the server yet.',
    'Collega un server Qamille in Impostazioni per trascrivere con il motore del server.': 'Connect a Qamille server in Settings to transcribe with the engine of the server.',
    'Per trascrivere serve un abbonamento Qamille attivo: lo attivi dalle Impostazioni.': 'Transcribing needs an active Qamille subscription: start one in Settings.',
    // Written in a job that failed before the update.
    'Installa il modello locale prima della trascrizione.': 'Transcription is not ready on the server yet.',
    'Configura un endpoint compatibile OpenAI in Impostazioni per trascrivere in remoto.': 'Set up an OpenAI-compatible endpoint in Settings to transcribe remotely.',
    "L'audio di questa riunione è stato eliminato dopo la trascrizione.": 'The audio of this meeting was deleted after transcription.',
    "Non c'è audio da eliminare.": 'There is no audio to delete.',
    'Trascrizione non configurata.': 'Transcription is not set up.',
    'Scegli se trascrivere su questo computer o con il servizio remoto.': 'Choose whether to transcribe on this computer or with the remote service.',
    // Already translated for the transcription flow; the Settings validation reuses them.
    'Lingua di trascrizione non valida.': 'Invalid transcription language.',
    'Modello di trascrizione non supportato.': 'Unsupported transcription model.',
  };
  for (const [italian, english] of Object.entries(expected)) assert.equal(backendTextEnglish(italian), english, italian);
});

test('compute server messages are translated', () => {
  assert.equal(
    backendTextItalian('The compute server is not responding; the request will be retried.'),
    'Il server di calcolo non risponde; la richiesta verrà ripetuta.',
  );
  assert.equal(
    backendTextItalian("The server's answer for search by meaning is not valid: another vector space"),
    'Il server non risponde come dovrebbe alla ricerca per significato: aggiornalo o avvisa chi lo gestisce.',
  );
  assert.equal(backendTextItalian('The semantic search model is still downloading.'), 'Il modello di ricerca semantica è ancora in download.');
});

test('transcription messages of the compute server are translated', () => {
  assert.equal(
    backendTextItalian('The speech recognizer whisper-cli is not installed on the compute server.'),
    'Sul server di calcolo non è installato il riconoscitore vocale whisper-cli.',
  );
  assert.equal(
    backendTextItalian('This server does not offer the transcription model whisper-huge.'),
    'Questo server non offre il modello di trascrizione whisper-huge.',
  );
  assert.equal(
    backendTextEnglish('Scegli se trascrivere con il server di calcolo o con un servizio esterno compatibile OpenAI.'),
    'Choose whether to transcribe with the compute server or an external OpenAI-compatible service.',
  );
});

test('the unpaid subscription message offers to continue without a server (wave 2)', () => {
  assert.equal(
    backendTextItalian('Your Qamille subscription is not active: compute on the server is paused. Subscribe in Settings.'),
    'Il tuo abbonamento Qamille non è attivo: il calcolo sul server è in pausa. Abbonati dalle Impostazioni.',
  );
});

test('compute server texts of the remote mode are translated (wave 3)', () => {
  assert.equal(backendTextItalian('This device is no longer connected to the server'), 'Questo dispositivo non è più collegato al server.');
  assert.equal(
    backendTextItalian('Search by meaning is not available: showing word matches only'),
    'Ricerca per significato non disponibile: risultati solo per parola.',
  );
  assert.equal(
    backendTextItalian('The server uses a different model from the index: reindex to search by meaning again'),
    "Il server usa un modello diverso dall'indice: reindicizza per tornare a cercare per significato.",
  );
  assert.equal(backendTextItalian('Not connected to the Qamille server'), 'Non collegato al server Qamille.');
});

test('the errors of the server assistant are translated, also inside «AI error»', () => {
  assert.equal(backendTextItalian('The assistant is temporarily unavailable.'), "L'assistente è temporaneamente non disponibile.");
  assert.equal(
    backendTextItalian('The assistant model needs more free memory than this server has right now.').startsWith('Il modello'),
    true,
  );
  assert.equal(
    backendTextItalian('The assistant model is being prepared on the server; try again in a few minutes.'),
    "Il modello dell'assistente è in preparazione sul server: riprova tra qualche minuto.",
  );
  assert.equal(
    backendTextItalian('The assistant provider has changed: the consent must be given again.'),
    "Il server ora usa un altro provider per l'assistente: conferma per continuare.",
  );
  assert.equal(backendTextItalian('The conversation is too long for the assistant.'), 'La conversazione è troppo lunga per l’assistente.');
  assert.equal(backendTextItalian('This device is no longer connected to the server.'), 'Questo dispositivo non è più collegato al server.');
  assert.equal(
    backendTextItalian('AI error: This device is no longer connected to the server.'),
    'Errore AI: Questo dispositivo non è più collegato al server.',
  );
});

test('an event Google already has is said in Italian', () => {
  assert.equal(
    backendTextItalian('This event was already created with the earlier details; open it in the calendar to correct it'),
    'L’evento era già stato creato con i dati di prima: aprilo nel calendario per correggerlo.',
  );
});

test('a refused server certificate is told apart from a server that does not answer', () => {
  assert.equal(backendTextItalian('The Qamille server does not answer'), 'Il server Qamille non risponde.');
  assert.equal(
    backendTextItalian("The server's certificate is not trusted").startsWith('Il certificato del server non è considerato attendibile'),
    true,
  );
});

test('a used-up quota and a missing acceptance of the Terms have a fixed Italian sentence', () => {
  assert.match(
    backendTextItalian('The search tokens of your plan are used up for this month: indexing and semantic search on the server are paused until they renew.'),
    /^I token di ricerca del tuo piano sono finiti per questo mese/,
  );
  assert.match(
    backendTextItalian('The transcription minutes of your plan are used up for this month: transcription on the server is paused until they renew.'),
    /^I minuti di trascrizione del tuo piano sono finiti/,
  );
  assert.match(
    backendTextItalian('The assistant tokens of your plan are used up for this month: the assistant on the server is paused until they renew.'),
    /^I token dell'assistente del tuo piano sono finiti/,
  );
  assert.equal(
    backendTextItalian('AI error: The assistant tokens of your plan are used up for this month: the assistant on the server is paused until they renew.').startsWith('Errore AI: I token'),
    true,
  );
  assert.equal(backendTextItalian('Mailbox synchronization is paused: the monthly limit of your plan is used up'), 'La sincronizzazione delle caselle è ferma: il limite mensile del tuo piano è finito.');
  assert.equal(backendTextItalian('The Terms and the privacy notice must be accepted to create the account'), "Per creare l'account vanno accettati i Termini e l'informativa.");
});

test('a refused recipient and a send to check say in Italian what to do', () => {
  assert.equal(backendTextItalian('Check the recipient address: ann@'), 'Controlla l’indirizzo del destinatario: ann@');
  assert.match(backendTextItalian('Check whether this message was sent, then close its notice to use the draft again.'), /^Controlla se questo messaggio è partito/);
});

test('an alias Gmail has not verified says in Italian how to verify it', () => {
  assert.equal(
    backendTextItalian('Gmail has not verified info@example.com: recipients would see your main address. Add it in Gmail on the web (Settings, Accounts and Import, Send mail as), confirm it from the message Gmail sends there, then save again.'),
    'Gmail non ha verificato info@example.com: chi riceve vedrebbe il tuo indirizzo principale. Aggiungilo in Gmail sul web (Impostazioni, Account e importazione, Invia messaggio come), confermalo dal messaggio che Gmail manda a quell’indirizzo, poi salva di nuovo.',
  );
  // Without Gmail's answer it cannot be added by hand either, and the question waits its turn behind the actions on the mail.
  assert.equal(backendTextItalian('Could not read Gmail aliases. Check the connection and try again. If you use your own Google project, check that Gmail API is enabled.'), 'Impossibile leggere gli alias di Gmail. Controlla la connessione e riprova. Se usi un tuo progetto Google, controlla che Gmail API sia abilitata.');
  assert.equal(backendTextItalian('The mail queue of this account is full; retry shortly'), 'Questa casella ha troppe azioni in attesa. Riprova tra poco.');
});

test('calendar errors say in Italian what to do', () => {
  assert.match(backendTextItalian('Invalid attendee address'), /^L’indirizzo di un invitato non è valido/);
  // Google's own words, for an address that Qamille let through.
  assert.match(backendTextItalian('Invalid attendee email.'), /^L’indirizzo di un invitato non è valido/);
  assert.equal(backendTextItalian('Event title is required'), 'Scrivi un titolo per l’evento.');
  assert.equal(backendTextItalian('Event changed; read it again. Current revision: "3451"'), 'L’evento è cambiato altrove. Riaprilo e riprova.');
  assert.match(backendTextItalian('This key was used for different event content'), /controlla il calendario/);
  assert.match(backendTextItalian('Local calendars do not expand recurring events; use Google Calendar'), /usa un calendario Google/);
  const split = (phase) => backendTextItalian(`Event end must be after start Calendar operation ab12, phase ${phase}. Inspect get_calendar_operation or repeat exactly this request to resume.`);
  assert.equal(split('prepared'), 'La fine deve essere dopo l’inizio.');
  assert.match(split('original_truncated'), /^La fine deve essere dopo l’inizio\. La modifica della serie è a metà/);
});

test('what Google refused is told in our words, with its own code at most', () => {
  for (const [english, italian] of [
    ['This account does not have permission to do this on this Google calendar.', 'Questo account non ha il permesso di farlo su questo calendario Google.'],
    ['Google Calendar is not answering now. Try again in a moment.', 'Google Calendar non risponde ora. Riprova tra un momento.'],
    ['Google Contacts limits the requests. Try again in a few minutes.', 'Google limita le richieste ai contatti. Riprova tra qualche minuto.'],
    ['A contact change did not reach Google: Google does not allow this operation on the contacts of this account.', 'Una modifica ai contatti non è arrivata a Google: Google non permette questa operazione sui contatti di questo account.'],
    ['http status: 400', 'Gmail ha rifiutato la richiesta (errore 400).'],
    ['http status: 404 (notFound)', 'Gmail ha rifiutato la richiesta (errore 404, notFound).'],
    ['Gmail draft create failed; synchronize before retrying: http status: 503 (backendError)', 'Creazione della bozza su Gmail non riuscita; sincronizza prima di riprovare: Gmail non risponde ora (errore 503, backendError).'],
  ]) assert.equal(backendTextItalian(english), italian);
});

test('what an account queue says is told without its technical names', () => {
  assert.equal(backendTextItalian('Account 2: import_aliases failed: Account not found'), 'Lettura degli alias non riuscita: Account non trovato.');
  assert.equal(backendTextItalian('Drafts: schedule failed: Draft not found'), 'Programmazione dell’invio non riuscita: Bozza non trovata.');
  assert.match(backendTextItalian('Account 2: history crashed and was skipped; the worker continues'), /^Un’operazione sulla posta si è interrotta/);
  assert.match(backendTextItalian('Account 2: stopped with 3 queued job(s) dropped'), /^3 operazioni sulla posta/);
  assert.match(backendTextItalian('The queued action stopped unexpectedly; its result is unknown. Check the provider before trying again.'), /esito non è noto/);
});

test('what Rust says in the language of Windows follows the language of the interface', () => {
  for (const [italian, english] of [
    ['Nessun aggiornamento è pronto da installare.', 'No update is ready to install.'],
    ['Windows non ha accettato la modifica: os error 5', 'Windows did not accept the change: os error 5'],
  ]) {
    assert.equal(backendTextEnglish(italian), english);
    assert.equal(backendTextItalian(english), italian);
  }
});

test('Gmail distinguishes a daily pause from an unavailable download counter', () => {
  assert.match(backendTextItalian('Gmail background downloads are paused for the daily limit. They will resume automatically.'), /limite giornaliero/);
  assert.match(backendTextItalian('Gmail background downloads are paused because the download counter is unavailable.'), /contatore/);
});
