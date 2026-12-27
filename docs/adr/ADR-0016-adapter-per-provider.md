---
adr_id: ADR-0016
version: 1
title: Un adapter esperto per ogni provider di posta, con la sua guida e il suo server finto
status: Accepted
author: Claude Code (su richiesta del proprietario del repository)
scope:
  paths:
    - app/src/infrastructure/providers/**
    - app/src/infrastructure/provider_registry.rs
    - app/src/infrastructure/gateways.rs
    - app/src/infrastructure/providers/gmail/mail.rs
    - app/src/infrastructure/providers/gmail/mail_extensions.rs
    - app/src/infrastructure/providers/gmail/mail_reader.rs
    - app/src/infrastructure/providers/gmail/mail_cache_download.rs
    - app/src/infrastructure/providers/gmail/mail_index_source.rs
    - app/src/infrastructure/providers/gmail/gmail_drafts.rs
    - app/src/infrastructure/providers/imap/idle.rs
    - app/src/infrastructure/providers/pec/mod.rs
    - app/src/application/ports.rs
    - app/src/domain/gmail_labels.rs
    - app/src/domain/outbox.rs
    - app/src/domain/search_remote.rs
    - app/src/infrastructure/mail_cache.rs
    - app/src/domain/model.rs
    - app/Cargo.toml
    - app/tests/layers.rs
    - app/tests/pec.rs
    - desktop/src-tauri/src/runtime.rs
    - app/ARCHITECTURE.md
    - desktop/src/lib/pec.ts
    - desktop/tests/support/fake-google/**
    - docs/provider/**
    - .claude/skills/**
  modules:
  domains:
    - mail-providers
    - gmail
    - pec
governs_symbols:
depends_on:
  - ADR-0007
  - ADR-0015
  - ADR-0017
created_from_task: adapter-per-provider-2026-12-26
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

# ADR-0016: Un adapter esperto per ogni provider di posta, con la sua guida e il suo server finto

<!-- adr-header:start -->
Version 1 · Accepted 2026-12-26 at 21cff8e · proposed 2026-12-26 by Claude Code (su richiesta del proprietario del repository)
<!-- adr-header:end -->

## Context and Problem Statement

Qamille legge Gmail e le caselle PEC. Un registro (`provider_registry.rs`) sceglie già l'adapter da `provider_id`. I
servizi parlano con due porte: `MailGateway` per la posta e `IndexSource` per l'indice della ricerca, che oggi legge
solo Gmail e non passa dal registro. Il sapere su ogni provider però è sparso:

- quello di Gmail sta in una dozzina di file di `infrastructure/`, mescolato a ciò che vale per ogni server IMAP;
- tredici punti dei servizi e degli strumenti MCP chiedono se il provider è `"gmail"`, e qualcuno anche la pagina;
- `AccountKind::Gmail` vuol dire «casella vera»: lo è anche una PEC. Chi legge il nome e si fida, sbaglia;
- l'elenco dei gestori PEC, con i loro server, sta solo nella pagina (`desktop/src/lib/pec.ts`).

Il collaudo di dicembre 2026, con due Gmail vere, ha trovato otto difetti della posta che nessun test vedeva. Tre
vengono dal formato dei messaggi (D-19, D-20 e D-27, ADR-0017), e uno (D-18) non dipende da come risponde Gmail. Gli
altri quattro (D-26, D-28, D-29 e D-30) hanno lo stesso motivo: i server finti rispondevano come si immaginava Gmail,
non come risponde Gmail. Un esempio: con la posta in arrivo aperta Gmail risponde OK alla rimozione dell'etichetta e la
lascia dov'era; il server finto la toglieva, e il test passava. Oggi il server finto imita Gmail solo in questo caso:
gli altri tre entrano con il passo 3.

Prima di decidere abbiamo raccolto che cosa ogni provider fa a modo suo, dalle pagine ufficiali di Google, di AgID e dei
gestori e, dove quelle tacciono, da prove e codice di altri programmi: per Gmail è quasi un fatto su tre. Le [guide](../provider/pec.md) distinguono i fatti documentati dai casi da confermare. Un fatto non ufficiale si prova su una casella vera prima di
cambiare il codice. In breve:

| Provider | Che cosa fa a modo suo |
|---|---|
| Gmail | Una cartella è un'etichetta; la copia di un messaggio inviato la mette da sé; «Tutti i messaggi» si può nascondere ai programmi |
| Aruba | 500 destinatari per invio; la misura del messaggio moltiplicata per i destinatari arriva al massimo a 100 MB; con la verifica in due passaggi una password a parte, che dura sei mesi |
| Legalmail | La cartella dei messaggi inviati si chiama «Spedite»; il limite di frequenza dipende dal piano sottoscritto |
| Namirial | I programmi di posta vanno prima abilitati dalla webmail; con la verifica in due passaggi, e per alcune utenze sempre, serve una password applicativa che dura 90 giorni; dalla cartella `--ARCHIVIA--` la webmail porta le PEC in archivio e le toglie |
| Register.it | Un token creato nell'area «Selfcare» di `www.pec.net` può sostituire la password; è obbligatorio per le caselle conformi allo standard europeo |
| Poste | Due servizi con server diversi, Postecertifica e Postecert; Postecertifica vuole una password solo per i programmi di posta, che scade ogni 90 giorni; 200 invii al giorno nell'offerta di base |

Il codice di oggi ne sa poco. Con una casella Legalmail, per esempio, non riconosce «Spedite»: ne mette i messaggi in
Archivio, e può dire che il gestore non ha una cartella per gli inviati.

## Decision Drivers

- Chi corregge o aggiunge qualcosa su un provider trova in un posto solo che cosa fa quel provider, con la prova.
- I servizi non sanno con quale provider parlano: chiedono che cosa può fare la casella.
- Una differenza vera di un gestore si scrive senza copiare l'adapter degli altri.
- Un server finto che risponde meglio di quello vero nasconde i difetti.
- Mentre il codice si sposta, chi usa Qamille non vede differenze e nessun dato si converte.

## Decision

### Le cartelle

`app/src/infrastructure/providers/` ha tre moduli.

- **`imap/`, la base comune.** Connessione TLS, accesso con nome e password, sessione che si chiude quando una risposta
  arriva a metà o in ritardo, saluto con un limite, apertura di una cartella, spostamenti con e senza `MOVE`, lettura
  che isola il messaggio descritto male dal server, attesa di posta nuova, connessione SMTP. Non nomina provider: un
  altro modo di entrare, come il token di Google, lo riceve da chi la usa. Che cosa vuol dire un invio rifiutato, e se
  si può ripetere, lo dice ogni esperto. Le cartelle le riconosce ogni esperto, perché oggi Gmail e la PEC lo fanno in
  due modi diversi. I testi degli errori restano quelli di oggi, tranne dove nominano Gmail: da quelli Qamille decide se
  riprovare, e la pagina li traduce.
- **`gmail/`, l'esperto di Gmail.** Tutto ciò che ha solo Gmail: identificativi, conversazioni ed etichette (`X-GM-*`),
  «Tutti i messaggi», ricerca, cronologia, lettura per l'indice, bozze e alias dalle API, e con loro la casella
  d'esempio, che oggi sta nello stesso adapter. Restano dove sono l'accesso con Google (`oauth.rs`), il calendario e i
  contatti, perché hanno un solo consenso (ADR-0003 v2), e le due regole senza rete di `domain/` (`gmail_labels.rs` e
  `search_remote.rs`), perché le usano anche i servizi.
- **`pec/`, l'esperto delle caselle certificate.** È l'adapter generico di oggi (ADR-0015).

**Con quale libreria.** Nei passi da 2 a 4 la base usa le librerie di oggi, `imap` 2.4.1 e `imap-proto` 0.10, con le
protezioni che abbiamo già: chi sposta il codice non cambia anche la libreria. Intanto gli altri moduli smettono di
nominarle e usano i tipi della base, che apre ogni cartella nel modo protetto che usa già la PEC. Poi, in un passo a
parte prima di Aruba, `imap` esce. La sua ultima versione stabile è di gennaio 2021, e non tollera gli avvisi che lo
standard permette in qualunque momento, come «* NO»: quando apre una cartella si ferma (`panic`), se non la proteggiamo
noi, e mentre cerca, legge o segna i messaggi dà per fallito anche un comando riuscito. Da quel passo i comandi li manda
tutti il nostro codice, come già fa oggi per la ricerca e le etichette di Gmail, l'attesa di posta nuova e il saluto. Le
risposte le legge `imap-proto`, dalla versione 0.17, una riga alla volta: un avviso isolato non cambia il risultato del
comando. Un errore che rende incerta la fine della risposta obbliga a chiudere la sessione.
Restano nostri i limiti di tempo e di misura, la chiusura della sessione dopo una risposta a metà o in ritardo e, in
`gmail/`, la lettura di ciò che ha solo Gmail (`X-GM-*`). La scelta si riguarda quando `io-imap`, la libreria più vicina
a ciò che serve ma nata a giugno 2026, passa sei mesi senza versioni incompatibili, o quando una casella vera si ferma
su una risposta che `imap-proto` non sa leggere.

### Come un gestore discende dalla PEC generica

Il tratto `PecProvider` elenca i punti in cui un gestore può essere diverso, e per ognuno ha già la risposta che vale
per tutti. Un punto entra nel tratto insieme al codice che lo chiede:

- con il passo 4 i due che l'adapter decide già oggi: se un invio rifiutato si può ripetere più tardi, e se una password
  rifiutata si riprova da sola. Sul secondo un gestore può solo essere più severo dell'ADR-0015;
- con il passo 6 quelli dell'avviso prima di un invio: destinatari in tutto e in un campo, byte moltiplicati per i
  destinatari, tipi di file rifiutati.

Restano nella PEC generica i nomi delle cartelle e la copia in «Inviata», perché servono anche a chi ha un server con un
nome proprio. Le parole con cui un server rifiuta un accesso valgono per ogni provider, perché nessun gestore pubblica
le sue. L'adapter generico fa il lavoro e in quei punti chiede al gestore. `Aruba` è un `PecProvider` che risponde da sé
solo dove è diverso, e per il resto eredita.

Un elenco (`pec/catalog.rs`) tiene i gestori, e la pagina lo chiede al nucleo. Il gestore si riconosce dal server IMAP
della casella. Con il passo 4 vale il nome che la pagina conosce oggi. Gli altri nomi che un gestore documenta, come
`imap.pec.it` per Aruba, entrano con il file di quel gestore: chi ha già una casella con quel nome vedrebbe un altro
aiuto, e «Ricollega» le darebbe un altro server. Da quel momento «Ricollega» tiene i server salvati, se il gestore è lo
stesso. Poste ha due voci, Postecertifica e Postecert. Una casella con un server fuori elenco usa la PEC generica:
succede ad alcuni clienti di Legalmail, che hanno un server con un nome proprio. `provider_id` resta `"pec"` per tutti:
entra nelle chiavi delle password, ed è da lì che Qamille riconosce una casella certificata.

Un gestore riceve un file suo (`pec/aruba.rs`) con la prima differenza scritta in una sua pagina ufficiale o vista su
una casella vera, anche se è solo un numero: con ciò che sappiamo oggi vale per tutti e cinque. Lì stanno il suo nome, i
suoi server, i suoi limiti e le risposte in cui è diverso. I testi d'aiuto restano nella pagina, nelle due lingue.

### Un provider nuovo

Un provider che non è una PEC riceve una cartella accanto a `gmail/`, sulla stessa base e con gli stessi compagni. Oggi
Qamille collega solo Gmail e PEC: aggiungerne uno è una funzione nuova, e la decide il proprietario.

### Che cosa chiedono i servizi

`ProviderCapabilities` risponde a domande, non a nomi: si può portare in elenco la posta di prima, si può ritrovare un
messaggio appena inviato, quanti byte accetta un invio (la domanda c'è già, e oggi nessun controllo la usa), quanti
destinatari, quanti byte moltiplicati per i destinatari, quali file rifiuta. Su questi limiti Qamille avvisa e non
vieta, con un comando suo. Il controllo di oggi non è il posto giusto: risponde solo sì o no, e vale anche quando un
messaggio programmato parte da solo. Lì un limite fermerebbe un messaggio che il gestore forse accetta. La chiave della
password, «ha l'accesso con Google» e «è una casella vera» diventano tre domande all'account, scritte una volta.

«È una casella certificata» (`is_pec`) resta una domanda dei servizi: non è il nome di un provider, è un tipo di posta
con le sue regole (niente Ccn, nessun assistente esterno, originale sempre conservato). «È una casella vera» prende il
posto del confronto con `AccountKind::Gmail`, tranne dove il servizio vuole sapere se c'è la posta di prima. Il valore
salvato resta quello, perché sta nei dati di chi usa Qamille.

### Che cosa accompagna ogni esperto

1. **Una guida** in `docs/provider/<nome>.md`: ogni fatto con la fonte, la data in cui è stato letto o visto e che cosa
   ne fa Qamille. Un fatto senza fonte non ci entra. La guida della PEC tiene anche il confronto fra i gestori.
2. **Una skill** in `.claude/skills/`: una per Gmail e una per la PEC con i suoi gestori. Poche righe che mandano alla
   guida giusta chi tocca quel provider, e dicono come provare una modifica. `AGENTS.md` lo dice agli altri agenti.
3. **Un server finto** che si comporta come quello vero, stranezze comprese. Quello di Gmail esiste
   (`desktop/tests/support/fake-google/`); per la PEC si parte da quello di `app/tests/pec.rs`.
4. **Un elenco di casi di conformità**, uno solo per tutti i provider: spostare, segnare, inviare, restare a metà,
   ricevere un avviso in mezzo a una risposta, e cercare dove il server sa cercare. Per la PEC gira a ogni modifica
   (`app/tests/pec.rs`, a cui oggi manca l'invio). Per Gmail gira solo nella release, perché il suo server finto lo usa
   il programma già costruito. A mano, con il sì del proprietario, si prova fra due caselle vere: se le due risposte
   sono diverse, sbaglia il server finto.
5. **Una scheda dal vivo**, un comando di sola lettura del programma installato, che entra una volta in una casella e
   scrive che cosa il server dichiara: capacità, cartelle con i loro segni, spazio, misura massima di un invio. Non apre
   e non invia nessun messaggio. La scheda resta sul computer, perché il nome di una cartella può essere quello di un
   cliente: nella guida, che è pubblica, si copiano solo i nomi delle cartelle del provider. Serve dove i documenti
   tacciono, come i nomi delle cartelle di quasi tutti i gestori.

Anche la base comune ha la sua guida, `docs/provider/imap.md`: che cosa chiede lo standard, che cosa fa davvero la
libreria e dove i server se ne allontanano. Le due skill mandano anche lì.

Quando una casella vera si comporta in modo inatteso, l'ordine è: prima il server finto impara quel comportamento e un
test fallisce, poi si corregge il codice, poi la guida riceve la riga.

### In quale ordine

Ogni passo è una pull request. I passi 2, 3 e 4 non cambiano niente per chi usa Qamille, tranne due cose: un avviso del
server non ferma più l'apertura di una cartella di Gmail, e gli errori della connessione che oggi nominano Gmail e si
leggono in inglese diventano neutri, con la riga in italiano. Il primo cambia ciò che elenca ADR-0017. Ognuno scrive i
posti nuovi dei file in `app/ARCHITECTURE.md`, nelle guide, nelle skill e negli ADR che li governano (0007 v3, 0010 v2 e
0015), e aggiorna l'indice di `docs/adr/README.md`.

1. Il [formato dei messaggi](ADR-0017-formato-dei-messaggi.md), da cui dipendono tutti e due gli esperti.
2. La base comune `imap/`.
3. Gmail, compresa la lettura per l'indice della ricerca, che da qui passa dal registro. I servizi fanno domande al
   posto dei nomi (INV-001), e i server di Gmail, che oggi stanno in `application/accounts.rs`, vanno con lui.
4. La PEC generica, con il tratto e l'elenco nel nucleo.
5. La libreria IMAP: i comandi li manda tutti il nostro codice, e `imap` esce. Un avviso del server non ferma più la
   posta. Lo dice `CHANGELOG.md`. Viene prima di Aruba perché così la prova a mano su una PEC vera si fa una volta sola,
   sul codice che resta.
6. Aruba: prima di un invio Qamille avvisa di troppi destinatari, di troppi byte e dei tipi di file che Aruba rifiuta.
   Lo dice `CHANGELOG.md`.
7. Gli altri gestori, uno per volta, a cominciare da Legalmail: un invio rifiutato perché troppo frequente si ripete da
   solo, una password rifiutata no. Vale anche per una PEC programmata, che parte qualche minuto dopo la sua ora: oggi
   torna fra le bozze senza data.

Sette correzioni non aspettano questi passi, e il passo 2 comincia dopo di loro, perché toccano gli stessi file:

- «Spedite» entra fra i nomi degli inviati, per ogni gestore. I messaggi già scaricati da quella cartella restano in
  Archivio;
- la pausa dopo una password rifiutata (ADR-0015, INV-002) vale anche per Gmail, dopo un riavvio di Qamille e per gli
  invii;
- Postecert diventa una scelta a sé nella pagina. Oggi chi ha quella casella sceglie «Poste Italiane», che è
  Postecertifica, e legge che la password è sbagliata;
- dopo una copia in «Inviata» che il server non prende, la connessione non si usa più: la posta appena scaricata si
  salva lo stesso, e il controllo dopo comincia dalle altre copie. Oggi, con due copie in attesa e un avviso del server,
  la prima può arrivare rovinata e le PEC appena scaricate non entrano in Qamille;
- uno spostamento che Gmail rifiuta resta rifiutato. Oggi Qamille allora copia il messaggio e cancella l'originale, che
  per Gmail sono la stessa cosa: dal Cestino o dallo Spam può sparire per sempre;
- lo scaricamento in secondo piano resta sotto il limite di ogni giorno di Gmail, che altrimenti chiude la casella anche
  sul web, da un'ora a un giorno;
- un alias scritto a mano si salva solo se Gmail lo ha verificato. Oggi Gmail lo cambia da sé con l'indirizzo
  principale, e nessuno lo dice.

## Rejected Alternatives

- **RA-001**: un solo adapter IMAP che si adatta da sé a ciò che il server dichiara. Le differenze che fanno danno non
  sono dichiarate: Gmail annuncia tutto e poi risponde OK senza fare.
- **RA-002**: un crate per ogni provider. Darebbe confini più duri, ma anche più versioni e build più lunghe. Lo stesso
  confine lo può tenere il test degli strati, che oggi non guarda `src/infrastructure` (INV-006).
- **RA-003**: l'adapter di Aruba come copia di quello PEC. Una correzione andrebbe ripetuta in ogni copia, e prima o poi
  una resta indietro.
- **RA-004**: un file vuoto per ogni gestore. Prometterebbe un sapere che non c'è.
- **RA-005**: le differenze in un file di dati. Un comportamento non ci sta, e nomi, server e numeri resterebbero
  lontani dal codice che li usa.
- **RA-006**: `provider_id = "pec-aruba"`. Cambierebbe l'identità delle caselle già collegate, per un'informazione che
  quasi sempre si ricava dal server.
- **RA-007**: scrivere nella guida ciò che «si sa» dei gestori. Un fatto sbagliato lì è peggio di uno mancante, perché
  chi legge si fida.
- **RA-008**: cambiare libreria IMAP prima del passo 2, o nello stesso passo. Prima si riscriverebbero sette file che
  poi si spostano; nello stesso passo, se qualcosa si rompe non si sa se è lo spostamento o la libreria.
- **RA-009**: tenere `imap` 2.4.1 per sempre. La versione 2 non ha più correzioni da gennaio 2021. Gli avvisi si
  potrebbero togliere prima che li legga, ma i comandi resterebbero su due strade, la sua e la nostra, e anche `[ALERT]`
  e lo spazio rimasto (`QUOTA`), che le guide chiedono di mostrare, andrebbero letti dal nostro codice.
- **RA-010**: passare a `imap` 3. È ancora una versione di prova, l'ultima di febbraio 2025: si ferma come la 2 su un
  avviso «* NO» quando si apre una cartella, e prende una riga che non sa leggere per la chiusura del server.
- **RA-011**: `async-imap` o `imap-client`. Vogliono un motore asincrono che il nucleo non ha. Con la prima, se il
  server rifiuta di segnare un messaggio, la modifica sembra riuscita.
- **RA-012**: `io-imap` subito. È nata a giugno 2026, fra il 3 e il 19 novembre ha avuto cinque versioni incompatibili,
  e le correzioni di sicurezza arrivano solo all'ultima. Legge le risposte con la versione di prova di `imap-codec`.
- **RA-013**: `imap-codec` con il nostro codice, da sola o con `imap-next`. Rifiuta una riga intera per una voce che non
  conosce, per una lettera accentata in un avviso o per più di sei parti una dentro l'altra, che una PEC con un
  messaggio allegato può avere. La versione 2 è ancora di prova.
- **RA-014**: scrivere da noi anche il lettore delle risposte. `imap-proto` conosce già molte stranezze dei server, come
  uno spazio di troppo in fondo a una riga o una lettera accentata fuori posto: le ritroveremmo una per una, sulla posta
  di chi usa Qamille.
- **RA-015**: una copia di `imap` 2.4.1 corretta da noi. Il `panic` sparirebbe con poche righe, ma dovremmo tenere noi
  una libreria intera, e per leggere lo spazio rimasto andrebbe cambiata anche `imap-proto`.

## Enforceable Invariants

- **INV-001**: nessun file di `app/src/application/` e `app/src/adapters/` confronta `provider_id` o `AccountKind` con
  il nome di un provider, tranne nei suoi test. Può scrivere quel nome quando aggiunge una casella, in un testo, nel
  calendario e nei contatti.
  <!-- check: cargo test --manifest-path app/Cargo.toml --test layers -->
- **INV-002**: un comando `X-GM-*` si scrive e si legge solo in `providers/gmail/`; altrove può comparire in un
  commento.
  <!-- check: cargo test --manifest-path app/Cargo.toml --test layers -->
- **INV-003**: un gestore PEC cambia una risposta del tratto solo se la sua guida riporta la fonte.
- **INV-004**: `provider_id` e le chiavi delle password delle caselle già collegate non cambiano. Non cambia nemmeno il
  prefisso `gmail-` dei file salvati, che usa anche la PEC: la pulizia cancella solo i file con quel prefisso. Dal passo
  1 è scritto in un posto solo, `mail_cache.rs`: oggi sono tre.
- **INV-005**: un comportamento visto su una casella vera entra nel server finto nella stessa pull request che lo
  corregge.
- **INV-006**: `providers/imap/` non nomina un provider, e `gmail/` e `pec/` non si usano fra loro, tranne nei commenti
  e nei test.
  <!-- check: cargo test --manifest-path app/Cargo.toml --test layers -->
- **INV-007**: dalla fine del passo 4 le librerie `imap` e `imap-proto` si usano solo in `providers/imap/`. Altrove
  usano i tipi della base anche i test, compresi quelli di `app/tests/`; un commento può nominarle.
  <!-- check: cargo test --manifest-path app/Cargo.toml --test layers -->

## Consequences

- Cambiano posto molti file: finché i passi 2 e 3 non sono finiti, un altro lavoro sulla sincronizzazione rischia
  conflitti. Si fanno uno alla volta, subito dopo le correzioni del collaudo.
- La storia di una riga si segue ancora (`git blame -C`), perché gli spostamenti sono commit a parte, senza altre
  modifiche.
- Le guide invecchiano: un provider cambia un limite senza avvisare. La data accanto a ogni fatto serve a questo.
- Senza una casella vera di un gestore le sue differenze vengono solo dai documenti, e la guida lo dice. Oggi vale per
  tutti e cinque: nel repository non risulta nessuna prova di Qamille con una PEC vera.

## Confirmation

- `app/tests/layers.rs`, per INV-001, INV-002, INV-006 e INV-007. Oggi legge solo i file in cima a `src/domain` e
  `src/application`, commenti e test compresi. Deve leggere anche `src/adapters` e `src/infrastructure`, con le cartelle
  dentro, e saltare i commenti e i moduli di test. Per INV-007 legge anche i moduli di test e `app/tests/`, e cerca
  `imap_proto`, `::imap::` e `use imap::`: la cartella e la libreria hanno lo stesso nome.
- I test di oggi restano verdi nei passi da 2 a 4; per il passo 1 vale l'elenco di ADR-0017. Un test cambia solo per
  dire dov'è finito ciò che prova, o perché un suo finto segue un tratto che ha un metodo in meno; mai in ciò che si
  aspetta, tranne l'etichetta dei comandi IMAP (`gmail1`), che nella base comune diventa neutra, e i tipi delle due
  librerie, che diventano quelli della base. Nel passo 5 un test cambia solo nell'etichetta dei comandi, e si aggiungono
  i casi con un avviso in mezzo a ogni risposta.
- Più di cento di quei test stanno dentro i file che si spostano, e su `develop` non girano: Verify esegue solo quelli
  di `app/tests/`. Dopo ogni passo si avvia a mano `release.yml` su `develop`, che li esegue tutti, e il passo seguente
  comincia solo se finisce bene. Dura da venti minuti a poco più di un'ora.
- `app/tests/pec.rs`, con un gestore generico e uno che cambia una risposta.
- I passi dal vivo della release, sul server finto di Gmail.
- Il collaudo con due Gmail vere e, quando ci sarà, con una PEC di Aruba.
