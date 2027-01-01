# Il formato dei messaggi

[ADR-0017](adr/ADR-0017-formato-dei-messaggi.md) descrive la separazione fra formato e trasporto.
La lettura usa `mail-parser` 1.1.2 con `full_encoding`. La prima estrazione con la 0.11.9
rimane il riferimento per il confronto sui messaggi di prova.
Il modulo `app/src/domain/message/` lavora in memoria. I client recuperano i dati e salvano i file.

## Differenze rispetto alla 0.11.9

- Il corpo include i testi successivi nello stesso messaggio. Una pagina con nome fra le
  alternative resta visibile e scaricabile. Un file HTML inviato come allegato resta separato.
- Si leggono anche Shift_JIS, GB18030 ed EUC-KR. I file salvati e inoltrati conservano i byte
  nella codifica di origine. Gli spazi dell'oggetto e del testo ricavato da HTML possono cambiare.
- Per il greco si applica [ISO 8859-7 del 2003](https://www.unicode.org/Public/MAPPINGS/ISO8859/8859-7.TXT).
  In anteprima e nella ricerca il byte `A4` diventa «€». Il byte `AE` resta senza assegnazione
  e dà il carattere sostitutivo. Il salvataggio conserva entrambi i byte.
- Se la codifica di trasporto è danneggiata si conservano i byte ricevuti. Nei casi di escape
  incompleto o base64 impossibile, il vecchio lettore poteva inserire caratteri sostitutivi.
- Una riga Gmail con intestazioni illeggibili mantiene l'identità sul server e un avviso.
  Una risposta con i soli flag non crea una riga. L'oggetto mancante resta «(no subject)».
  È una dicitura per la lettura: la risposta, l'inoltro e una bozza importata da Gmail non la copiano nell'oggetto.
- I numeri delle parti nell'indice restano locali alla busta. La lettura non attraversa un
  messaggio allegato finché non viene aperto. Le prove in [message_bytes.rs](../app/tests/message_bytes.rs)
  si aggiungono al confronto sugli undici messaggi e sulle trentatré risposte IMAP.

## Tre operazioni da tenere distinte

1. **Salvare o inoltrare.** Togliere la codifica di trasporto, come base64 o quoted-printable.
   Un allegato di testo in Latin-1 mantiene i suoi byte. Non usare il testo dell'anteprima per scriverlo.
   Un file di 0 byte si salva vuoto. Se l'elenco dà una dimensione e non arriva nessun byte, è un errore.
2. **Mostrare o cercare.** La codifica dei caratteri serve a leggere le parole. Il testo di una fattura
   firmata proviene dall'XML contenuto nella busta. L'originale resta integro e la firma non viene verificata.
   Un file di 0 byte risponde `empty_file`, qualunque sia il suo nome, e nessun lettore di documenti lo riceve.
3. **Ritrovare una parte.** Conservare l'ordine delle occorrenze. Due parti con lo stesso nome, tipo
   e numero di byte possono contenere dati diversi. I percorsi MIME si riferiscono alla singola
   struttura letta. L'indice di un allegato nel pannello parte da zero, la sezione IMAP parte da uno.
   I file di un messaggio allegato diventano visibili quando lo si apre.

### Il calendario ripetuto di un invito

Un invito di Google Calendar porta lo stesso calendario due volte: una parte `text/calendar` senza nome fra le forme
del testo, che Qamille chiama `attachment.ics`, e il file `invite.ics` ([osservazione](provider/gmail.md#scaricamento-e-ricerca)).
Qamille non mostra e non conta la parte senza nome quando il messaggio ha un altro calendario con un nome suo e la
stessa misura, diversa da zero. Vale per il messaggio aperto, la stampa, il numero degli allegati, la ricerca e le
regole. Si confrontano i tipi e le misure, non i byte: nel dubbio si vedono tutti e due, e un calendario solo si vede
sempre. L'inoltro, l'esportazione, `list_attachments` degli assistenti e un messaggio aperto dentro un altro
conservano entrambe le parti.

## Consultare il messaggio originale

Con [Mostra originale](posta-uso-quotidiano.md#8-leggere-le-intestazioni-e-il-sorgente)
si consultano intestazioni e sorgente senza interpretare l'HTML. Il download
conserva i byte della fonte selezionata. Per una PEC si sceglie tra busta del
gestore e messaggio contenuto. Se la fonte manca, l'eventuale esportazione di
una copia ricostruita è un comando distinto. La pulizia dei link, il blocco
delle immagini e la decodifica per il lettore lasciano il sorgente intatto.

## Conservare un messaggio scaricato

Di un messaggio scaricato restano sul computer i file e la pagina (`Email::page`):
il messaggio com'è stato scritto, senza i byte dei suoi file. Da lì il lettore e la
stampa riprendono l'HTML e le immagini `cid:` senza chiedere nulla al server
(`app/src/infrastructure/saved_page.rs`). Se senza i file il messaggio si leggesse in
un altro modo, la pagina lo conserva intero. Un messaggio senza HTML non ne ha bisogno.
In SQLite la pagina sta fra gli allegati, prima di loro (`position` -1).

## Scrivere un messaggio

Prima di accodare un invio dal desktop, Qamille controlla la revisione salvata
della bozza. Gli [avvisi per allegato, file vuoto e oggetto](posta-uso-quotidiano.md#2-controllare-gli-allegati)
compaiono insieme a quelli PEC. La conferma conserva il testo dell'autore.

[Il modulo di scrittura](../app/src/domain/message/write.rs) riceve i destinatari, il contenuto e
i file già letti. [Il codice di invio](../app/src/infrastructure/mail_sender.rs) controlla
l'alias e sceglie come preparare il messaggio. [La gestione dei file](../app/src/infrastructure/attach.rs)
passa al modulo solo il nome finale e i byte di ogni allegato, nell'ordine scelto.

| Destinazione | Ccn | Immagini nel testo | Identificativo della bozza |
|---|---|---|---|
| SMTP ordinario | Solo nella busta SMTP | Ogni immagine viaggia una volta sola, richiamata con `cid:` | Assente |
| PEC | Qamille esclude i Ccn prima dell'invio | Incorporate come nella copia certificata | Assente |
| Salvataggio della bozza Gmail | Nell'intestazione `Bcc` | Incorporate e modificabili | `X-Qamille-Draft-Id` se presente |
| Invio Gmail con `messages.send` o `drafts.send` | Nell'intestazione `Bcc` richiesta dal servizio | Riferimenti `cid:` come per SMTP | Assente |

Un messaggio allegato (`.eml`) parte come `message/rfc822`, con i suoi byte e la codifica che hanno già: `7bit`, oppure
`8bit` e `binary` quando passa dalla Gmail API, che smonta un `.eml` spedito come file generico
([osservazione](provider/gmail.md#invio-e-caricamento)). Con SMTP e PEC un messaggio che non è `7bit` parte come
`application/octet-stream`, perché il server può rifiutare gli altri byte.

La libreria [lettre 0.11.26](https://docs.rs/lettre/0.11.26/lettre/message/struct.MessageBuilder.html#method.keep_bcc)
costruisce le intestazioni anche quando l'API riceve i Ccn. Le bozze delle edizioni precedenti
si riconoscono ancora dai due vecchi nomi dell'intestazione. Il codice rifiuta una chiave di
bozza che contiene caratteri di controllo.

Per la [consegna Gmail](specs/2026-12-27-gmail-api-design.md#7-bozze-invio-e-casi-incerti)
il servizio usa i byte di `cloud_delivery` codificati in base64url. Il gestore
crea la copia in Inviati. Un esito incerto richiede riconciliazione prima di
qualsiasi nuovo tentativo.

Per esportare una mail ricevuta si conserva l'originale. Solo la posta locale o di esempio
si ricostruisce con la data e i tipi degli allegati registrati. Nelle [prove di scrittura](../app/tests/message_writer.rs)
i messaggi vengono riletti prima della consegna. Per la fattura si confronta l'intera busta
`.xml.p7m` byte per byte.

## Messaggi inventati

Le attese sono in [messages.rs](../app/tests/messages.rs). I file `.eml` sono binari per Git
perché i fine riga fanno parte della prova.

| Messaggio | Cosa deve restare vero |
|---|---|
| [Omonimi](../app/tests/messages/omonimi.eml) | Il secondo file contiene parole diverse dal primo, anche dopo il salvataggio. |
| [Immagine](../app/tests/messages/immagine.eml) | Il riferimento `cid:` trova l'immagine in una parte annidata. Una richiesta per un ID assente non restituisce altro. |
| [Fattura](../app/tests/messages/fattura.eml) | La ricerca trova una parola presente solo nell'XML della busta CMS sintetica. |
| [Testo](../app/tests/messages/testo.eml) | I byte Latin-1 sono salvati senza conversioni e il testo per la ricerca contiene gli accenti. |
| [PEC inoltrata](../app/tests/messages/busta.eml) | Il file di certificazione interno non fornisce i dati della busta esterna. |
| [Nomi](../app/tests/messages/nomi.eml) | Si uniscono le parole codificate e le parti del parametro RFC 2231. Rimangono i due spazi di `due  spazi.txt` e i byte `?= =?` nell'allegato. |
| [Pagina con nome](../app/tests/messages/pagina.eml) | La versione HTML si vede nel messaggio. Si può anche salvare e ritrovare come `pagina.html`. |
| [Invito](../app/tests/messages/invito.eml) | Il testo resta leggibile e il calendario senza nome si salva come `attachment.ics`. |
| [Mancata consegna](../app/tests/messages/consegna.eml) | La spiegazione e i dati tecnici rimangono separati. La parte `message/delivery-status` conserva il codice 5.1.1. |
| [Firma separata](../app/tests/messages/firma.eml) | `smime.p7s` si salva come file. La busta sintetica non contiene firmatari. |
| [TNEF](../app/tests/messages/winmail.eml) | Si salva `winmail.dat` con i suoi byte. Il campione contiene solo l'intestazione TNEF. |

### Codice di verifica in una mail solo HTML

In [two-factor.eml](../app/tests/messages/two-factor.eml) l’indicazione del codice,
le dieci lettere e gli orari sono in tre elementi HTML adiacenti. Il testo letto
da Qamille deve separarli anche se il sorgente è tutto sulla stessa riga.
È un messaggio sintetico aggiuntivo, fuori dal confronto IMAP degli undici casi.

Le [prove di copia](../app/tests/mail_otp.rs) confrontano anche un oggetto MIME
codificato con una pagina in quoted-printable che contiene un’entità HTML e
un’interruzione di riga nella codifica. Il confronto avviene dopo la decodifica.
Il codice di una mail allegata appartiene solo a quella mail.

## Dal server al messaggio intero

Il 26 dicembre 2026 abbiamo caricato gli stessi undici messaggi in tre caselle temporanee
isolate. I file seguenti contengono solo le risposte `FETCH` originali. Git li tratta come
binari per conservare i fine riga e le lunghezze dei valori letterali.

- [Dovecot 2.3.19.1](../app/tests/messages/dovecot-2.3.imap) su Debian 12
- [Dovecot 2.4.1](../app/tests/messages/dovecot-2.4.imap) su Debian 13
- [Cyrus 3.8.2](../app/tests/messages/cyrus-3.8.imap) su Ubuntu 24.04

Per ripetere l'acquisizione usare una INBOX vuota. Inserire in ordine `busta.eml`, `fattura.eml`,
`immagine.eml`, `omonimi.eml`, `testo.eml`, `nomi.eml`, `pagina.eml`, `invito.eml`, `consegna.eml`,
`firma.eml`, `winmail.eml` (Maildir su Dovecot, `APPEND` su Cyrus).
Eseguire `EXAMINE INBOX` e `FETCH 1:11 (RFC822.SIZE BODYSTRUCTURE)`. Conservare le undici risposte
senza tag, inclusi i valori che proseguono sulla riga successiva. La prova in GitHub legge
questi file senza aprire connessioni.

Dovecot 2.3 e Cyrus 3.8 riuniscono i due segmenti del nome `Città nuova.txt` in un solo
`filename*`, ancora codificato. Dovecot 2.4 restituisce direttamente i 16 byte UTF-8 del nome
in `filename`. La prova confronta ordine, sezione, nome, tipo, Content-ID e ruolo dei file
con quelli ricavati dal messaggio intero. Controlla la dimensione totale del messaggio.
Per il singolo allegato distingue la stima del server dalla lunghezza esatta dopo la decodifica.

Riferimenti consultati il 26 dicembre 2026:
[RFC 2045 §6](https://www.rfc-editor.org/rfc/rfc2045#section-6),
[RFC 2047 §6.2](https://www.rfc-editor.org/rfc/rfc2047#section-6.2),
[RFC 2392](https://www.rfc-editor.org/rfc/rfc2392) e [IMAP](provider/imap.md).
