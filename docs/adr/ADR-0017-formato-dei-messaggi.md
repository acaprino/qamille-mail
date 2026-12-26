---
adr_id: ADR-0017
version: 1
title: Un solo modulo conosce il formato dei messaggi, e legge i messaggi con mail-parser
status: Accepted
author: Claude Code (su richiesta del proprietario del repository)
scope:
  paths:
    - app/src/domain/message/**
    - app/src/domain/attached_message.rs
    - app/src/domain/mail_identity.rs
    - app/src/infrastructure/attach.rs
    - app/src/domain/mail_export.rs
    - app/src/domain/pec.rs
    - app/src/domain/text.rs
    - app/src/infrastructure/providers/gmail/mail.rs
    - app/src/infrastructure/providers/gmail/mail_reader.rs
    - app/src/infrastructure/providers/gmail/mail_cache_download.rs
    - app/src/infrastructure/providers/gmail/mail_index_source.rs
    - app/src/infrastructure/providers/gmail/gmail_drafts.rs
    - app/src/adapters/mcp/tools.rs
    - app/Cargo.toml
    - app/tests/layers.rs
    - app/tests/messages.rs
    - app/tests/messages/**
    - .gitattributes
    - docs/formato-email.md
    - .claude/skills/formato-email/**
  modules:
  domains:
    - message-format
    - attachments
governs_symbols:
depends_on:
  - ADR-0006
  - ADR-0015
created_from_task: esperto-del-formato-dei-messaggi-2026-12-26
proposed_on: 2026-12-26
proposed_at_sha: null
accepted_on: 2026-12-26
accepted_at_sha: 21cff8e4f95e6920338012f13b41344ef76ca19b
last_verified_sha: null
retired_on: null
retired_reason: null
supersedes:
superseded_by: null
changes:
---

# ADR-0017: Un solo modulo conosce il formato dei messaggi, e legge i messaggi con mail-parser

<!-- adr-header:start -->
Version 1 · Accepted 2026-12-26 at 21cff8e · proposed 2026-12-26 by Claude Code (su richiesta del proprietario del repository)
<!-- adr-header:end -->

## Context and Problem Statement

Un messaggio di posta è un albero di parti: testi, pagine HTML, immagini dentro il testo, file, altri messaggi. Ogni
parte ha un nome scritto in modi diversi, una codifica per viaggiare e una per i caratteri. Oggi otto file lo leggono
ognuno per conto suo: `infrastructure/providers/gmail/mail.rs`, `providers/gmail/mail_reader.rs`, `providers/gmail/mail_cache_download.rs`, `providers/gmail/mail_index_source.rs`,
`providers/gmail/gmail_drafts.rs`, `domain/pec.rs`, `domain/attached_message.rs` e `adapters/mcp/tools.rs`. Quasi tutti decidono da sé
che cosa è un allegato, come si chiama e quanto pesa. Un PDF senza nome si chiama `attachment` nella posta,
`attachment.pdf` dentro un messaggio allegato e `inline-3.pdf` nell'indice della ricerca.

Tre difetti del collaudo di dicembre 2026 vengono da qui: la misura del file che era quella del viaggio (D-20), uno
spazio in più nel nome (D-27) e le immagini nel testo che non si vedono (D-19). La [PR 86](https://github.com/acaprino/qamille-mail/pull/86)
ha ripristinato le immagini in Gmail, nelle PEC e nei messaggi allegati, insieme ai byte originali dei file di testo
(D-32). Il modulo deve mantenere questi comportamenti anche quando si inoltra il messaggio.

## Decision Drivers

- Lo stesso file ha lo stesso nome in elenco, da aperto, salvato, inoltrato e per un assistente. Ha anche la stessa
  misura, da quando è scaricato.
- Un file ricevuto si salva con i byte con cui è partito.
- Un caso strano si impara una volta: diventa un messaggio di prova e vale per tutta l'app.
- Si riusa una libreria mantenuta invece di scrivere un lettore nostro.

## Decision

Il formato vive in `app/src/domain/message/`, senza rete e senza disco. È l'unico posto che importa `mail_parser`.

1. **Modello.** Un messaggio è un `Message` con le sue intestazioni e un elenco di `Part`. Una `Part` ha: il percorso
   nell'albero (`2.1`, lo stesso che si chiede a un server IMAP), il nome da mostrare, il tipo, la misura del file
   decodificato, il `Content-ID`, la codifica dei caratteri e **un solo ruolo**: testo, pagina, immagine nel testo,
   allegato, messaggio allegato. L'elenco non contiene le parti di un messaggio allegato: così il `daticert.xml` di una
   PEC inoltrata non si scambia per quello della busta. Il `Message` dice anche che cosa si legge, in che ordine, e
   quale testo ripete una pagina. Il ruolo lo decide il modulo, con una regola scritta una volta sola, che guarda solo
   ciò che anche il server descrive. Ogni parte che non si legge si può salvare, immagini nel testo comprese. Gli
   elenchi della libreria non bastano: fra la 0.11 e la 1.0 una foto messa fra i testi ha smesso di essere anche un
   allegato, e una pagina con un nome, messa accanto al testo, lo è diventata. Da Qamille sarebbe sparito un file che
   oggi si può salvare, e un messaggio si sarebbe visto senza la sua pagina.
2. **Due ingressi, un risultato.** Le stesse `Part` nascono dai byte del messaggio o dalla struttura che il server
   descrive (`BODYSTRUCTURE`). L'adapter traduce la risposta del server nei tipi del modulo e non decide altro. Il
   modulo legge anche una parte scaricata da sola. Se la struttura manca, i file non si conoscono ancora e il tipo lo
   dice: oggi in quel caso compare un file che non esiste. La misura ricavata dal server è una stima. Per un file in
   base64 sbaglia di solito di due o tre byte, con righe insolite fino al 3 per cento. Per un testo in
   `quoted-printable` può essere molto più grande di quella vera. Lo dice il tipo, e quando il file è scaricato vale la
   misura vera. Anche il nome che viene dal server può essere sbagliato: se nel messaggio è scritto in modo insolito, un
   server lo perde, un altro lo accorcia, un terzo lo dà intero (provato il 26 dicembre 2026 su tre server veri). Per
   questo, quando un file si scarica, l'adapter chiede nello stesso comando anche le intestazioni della parte
   (`BODY.PEEK[2.1.MIME]`): da lì in poi valgono il nome, il tipo e la codifica scritti nel messaggio. Un percorso vale
   solo sul server che l'ha dato, perché con un confine mancante due server numerano le parti in modo diverso.
3. **I byte non si toccano.** Il modulo dà sempre i byte della parte com'è, solo tolta la codifica del viaggio. Se
   quella dichiarata è falsa, per esempio un testo in chiaro che si dice base64, i byte restano come sono arrivati: la
   1.1 da sola non lo fa. Il testo convertito per l'anteprima, la ricerca o un assistente è un altro valore, con un
   altro nome.
4. **Lettura con `mail-parser` 1.1.** È la libreria che Qamille usa già (0.11). La 1.0, uscita a ottobre 2026, fa da sé
   una parte di quello che oggi correggiamo a mano: misura una parte senza decodificarla, dà i byte di un testo senza
   convertirli e dice se una parte è rovinata. Due cose restano al modulo: il percorso `2.1`, perché la libreria dà solo
   un numero progressivo, e lo spazio in più nei nomi (D-27), che la 1.1 lascia e che oggi togliamo solo dai nomi dati
   dal server. Si accende l'opzione `full_encoding`, oggi spenta: senza, un messaggio giapponese, cinese o coreano che
   non è in UTF-8 non si legge. Il passaggio cambia ogni punto che legge un messaggio: per questo si fa insieme al
   modulo, una volta sola, in due commit. Il primo fa il modulo e i messaggi di prova con la 0.11. Il secondo passa alla
   1.1 e spiega ogni differenza che quei messaggi mostrano.
5. **Scrittura con `lettre`,** come oggi, ma da un punto solo, nel modulo. Oggi i punti sono due, l'invio
   (`infrastructure/providers/gmail/mail.rs`) e l'esportazione (`domain/mail_export.rs`), e `providers/gmail/gmail_drafts.rs` aggiunge due intestazioni
   a mano. Il modulo riceve i byte dei file già letti, perché non tocca il disco. Leggere i file da inviare e scrivere
   quelli ricevuti sta in `infrastructure/attach.rs`, uno solo per Gmail e per la PEC: oggi sta nel codice di Gmail.
6. **Messaggi di prova.** `app/tests/messages/` raccoglie file `.eml` inventati, uno per ogni caso strano, con accanto
   ciò che ci si aspetta: parti, nomi, misure, ruoli. C'è anche la `BODYSTRUCTURE` che ne danno tre server veri (Dovecot
   2.3 e 2.4, Cyrus 3.8), in file che git non deve toccare (`binary` in `.gitattributes`): scritta a mano, proverebbe
   solo ciò che immaginiamo. I primi casi sono quelli dei test di oggi dentro `app/src`, che girano solo nella release:
   qui girano a ogni modifica. Poi un invito, un avviso di mancata consegna, un messaggio firmato e un `winmail.dat`: la
   firma separata e `winmail.dat` si elencano come file. Una fattura `.xml.p7m` è un caso distinto. La ricerca deve
   trovare le parole del documento racchiuso nella busta, come dalla [PR 87](https://github.com/acaprino/qamille-mail/pull/87).
   Il salvataggio e l'inoltro conservano la busta intera. Leggerne il testo non verifica la firma.
7. **Guida.** `docs/formato-email.md` dice che cosa abbiamo imparato, caso per caso, con il messaggio di prova che lo
   tiene fermo. La skill `.claude/skills/formato-email/` manda lì chi tocca il codice.

## Rejected Alternatives

- **RA-001**: scrivere un lettore nostro. Il formato ha trent'anni di eccezioni: `mail-parser` ha un corpus di prova che
  noi non avremo mai.
- **RA-002**: lasciare gli otto lettori e correggerli uno a uno. È quello che è successo finora: la stessa regola è
  stata corretta in un posto e non negli altri.
- **RA-003**: passare subito a `mail-parser` 1.1 senza il modulo. Si riscriverebbero gli stessi otto punti e
  resterebbero otto.
- **RA-004**: `mail-builder` per scrivere, dalla stessa casa del lettore. `lettre` serve comunque per l'invio e scrive
  già i messaggi: due librerie per scrivere sarebbero una di troppo.
- **RA-005**: conservare i messaggi già scomposti al posto dell'originale. L'originale è la prova (per una PEC lo è
  anche per legge) e permette di rileggere meglio domani ciò che oggi si legge male. Quello di Gmail resta sul server,
  come oggi.

## Enforceable Invariants

- **INV-001**: fuori da `app/src/domain/message/` nessun file dell'app usa `mail_parser`, tranne nei test. Vale anche
  per `domain/text.rs`, che oggi ne prende le tabelle dei caratteri.
  <!-- check: cargo test --manifest-path app/Cargo.toml --test layers -->
- **INV-002**: lo stesso file ha lo stesso nome se è letto dai byte o dalla struttura del server, tranne quando il
  server non riporta il nome com'è scritto. Allora vale quello dei byte, da quando il file è scaricato. I casi stanno
  fra i messaggi di prova.
- **INV-003**: un file salvato, esportato o inoltrato ha i byte della parte, senza conversioni.
- **INV-004**: un messaggio che non si riesce a leggere resta nell'elenco, si dice che non si legge, e non ferma gli
  altri. Con una PEC resta anche il suo originale; con Gmail, ciò che il server dice di lui (data e misura).
- **INV-005**: due allegati con lo stesso nome e tipo conservano identità distinte. Scaricare, salvare o inoltrare
  il secondo deve dare i byte del secondo, anche se il primo ha la stessa misura o se il server abbrevia i nomi.
  Se l'associazione è ambigua, Qamille chiede di riaprire l'elenco prima di usare un file.

## Consequences

- La 1.0 di `mail-parser` è una riscrittura di due mesi fa, già corretta sei volte, e la 1.1.2 è uscita il 26 dicembre
  2026. Porta una libreria nuova, `encodify`, e usa codice `unsafe`, che la 0.11 vietava, su messaggi che arrivano da
  sconosciuti: la versione si tiene aggiornata.
- `mail-parser` 1.1 chiede Rust 1.98 o più recente. Sulle macchine di GitHub c'è già la 1.100 (letta il 26 dicembre
  2026), quindi la CI e la release non cambiano. Chi compila in casa deve aggiornare.
- `domain/pec.rs` continua a capire buste e ricevute, ma riceve le parti già pronte dal modulo.
- La firma di una busta PEC resta non verificata (ADR-0015, INV-005). Se un giorno si vorrà verificarla, le librerie
  adatte esistono (`cms`, `x509-cert`): sarà una decisione a parte, perché serve anche l'elenco dei certificati fidati.
- Finché il modulo non c'è, gli otto lettori restano come sono e i difetti si correggono dove sono.
- La riga salvata di un allegato resta com'è: nome, misura, tipo e file. Per riassociare un file al suo
  identificativo contano l'ordine delle occorrenze e, sullo stesso server e per lo stesso messaggio, il percorso.
  Nome e tipo da soli possono coincidere. Percorso, ruolo e `Content-ID` si ricavano a ogni lettura.
- Ciò che è già salvato non si rilegge. Un file salvato prima si ritrova anche con il nome di allora. La versione
  dell'indice della ricerca non cambia, perché vorrebbe dire rileggere tutta la posta.

## Confirmation

- `app/tests/layers.rs`, per INV-001. Oggi legge solo i file in cima a `src/domain` e `src/application`: deve leggere
  tutto `app/src`, e saltare i moduli di test.
- `app/tests/messages.rs`: ogni messaggio di prova letto dai due ingressi, con lo stesso risultato tranne la misura, che
  dalla struttura è una stima, e i nomi che un server non riporta, scritti uno per uno.
- Fra i casi di regressione ci sono due allegati omonimi con contenuto diverso, immagini collegate da `cid:` e una
  fattura firmata. Una parola presente solo nel suo XML deve essere reperibile attraverso l'indice degli allegati.
- I test che oggi fissano nomi, misure e byte restano verdi, e in loro cambiano solo le righe che chiamano la libreria.
  Le differenze ammesse sono queste, e `CHANGELOG.md` le dice:
  - un file senza nome ne riceve uno solo, preso dal suo tipo, e ogni nome perde lo spazio in più (D-27);
  - un file con un nome che il server perde o accorcia riceve quello vero quando si scarica;
  - l'elenco dei file è lo stesso prima e dopo lo scaricamento;
  - si vede anche il secondo testo di un messaggio, e un messaggio di Gmail che non si legge resta nell'elenco;
  - si leggono i messaggi giapponesi, cinesi e coreani che non sono in UTF-8;
  - cambiano gli spazi nell'oggetto e nel testo ricavato da una pagina, e i byte di un testo con la codifica rovinata.

  Ogni altra attesa che cambia è un difetto del modulo. Un messaggio senza oggetto mostra ancora «(no subject)»: la 1.1
  dà un testo vuoto, dove la 0.11 non dava niente.
