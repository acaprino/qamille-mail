# Gmail OAuth, sincronizzazione incrementale e archivio locale

Specifica funzionale e tecnica · 27 dicembre 2026

[Guida](../gmail.md) · [Piano e dipendenze](../superpowers/plans/2026-12-27-gmail-api.md) · [Casi di prova](../playbook/gmail-api.md) · [Documentazione Google consultata](../provider/gmail.md)

## 1. Connessione per casella

| Profilo | Lettura, ricerca remota e modifiche | Invio | Rilevamento dei cambiamenti |
| --- | --- | --- | --- |
| Google OAuth con `gmail.modify` | Gmail API | `messages.send` oppure `drafts.send` | History API su timer, avvio, ritorno della rete e richiesta manuale |
| Google OAuth già autorizzato per `https://mail.google.com/` e migrato | Gmail API | Stessa coda API | Come sopra, con segnale IMAP IDLE facoltativo quando disponibile |
| Google OAuth ancora sul percorso precedente | IMAP e servizi API già attivi per bozze, alias ed etichette | SMTP o invio della bozza remota | Sincronizzazione precedente fino al passaggio esplicito |
| Gmail con password per app | IMAP con estensioni Gmail | SMTP | IMAP IDLE e recupero periodico secondo capacità |
| PEC | Adapter PEC del gestore | SMTP secondo il gestore | Percorso PEC invariato |

L'adapter in `providers/gmail/` sceglie la modalità in base a credenziali,
consenso verificato, accessibilità del servizio e fase della migrazione.
`ProviderRegistry` conserva il medesimo `provider_id` per la casella e indirizza
anche `IndexSource`. UI, dominio e strumenti usano capacità e risultati generici
secondo [ADR-0016](../adr/ADR-0016-adapter-per-provider.md). Il profilo dimostrativo
rimane locale. Il controllo di accesso API non richiede un login IMAP o SMTP.

**Permessi.** Per le nuove connessioni API si richiedono `gmail.modify` e
l'identità già prevista dal login. Verificare che il profilo corrisponda
alla casella collegata. Un indirizzo alias non sostituisce l'identità di accesso.
`gmail.metadata` da solo non consente lettura del corpo, ricerca `q` o invio.
`gmail.modify` consente lettura, modifiche, bozze, invio e consultazione degli
alias. Esclude la cancellazione definitiva immediata. Un token già valido con
accesso completo può essere usato per le API. Una riconnessione con permessi
ridotti esclude IMAP e SMTP OAuth. I permessi per calendario e rubrica restano
separati. Il vault conserva le credenziali, SQLite conserva solo stato e capacità.

## 2. Un solo archivio per account

Gmail mantiene gli originali e le etichette remote. `store.sqlite` conserva
la vista locale. Le strutture seguenti sono logiche e si integrano con
`emails`, `email_labels`, `remote_locations`, `drafts`, `outbox` e `change_feed`.
Le migrazioni sono additive. Ogni relazione vincola l'account di entrambe le parti.

| Struttura | Chiave e dati | Invariante |
| --- | --- | --- |
| Identità remota | Unica su account e ID Gmail, collegata a un ID locale stabile. Include `threadId` remoto, revisione e generazione osservata. | Un messaggio mantiene lo stesso ID locale in tutte le etichette, anche in Archivio. |
| Catalogo e appartenenze | Account, `labelId`, tipo, nome visibile e relazione univoca con il messaggio. | Rinominare un'etichetta conserva l'appartenenza. Le etichette locali rimangono distinguibili. |
| Parti | ID locale, revisione, percorso MIME, `partId` e `attachmentId` se presente. | Un riferimento vale solo per la fonte e la versione verificate. |
| Sincronizzazione | Account, modalità attiva, generazione, ultimo `historyId` confermato, stato inventario, pagina e ora dell'ultimo successo. | Token di pagina, cursore delle modifiche e avanzamento degli indici restano separati. |
| Lavori durevoli | Account, ID, revisione, operazione, stato, tentativo e prossima esecuzione. | Un solo esecutore per operazione. Un riavvio riprende il lavoro già registrato. |

**Migrazione IMAP.** Per gli ID verificati, `X-GM-MSGID` e `X-GM-THRID` sono le
rappresentazioni decimali senza segno dei corrispondenti ID esadecimali Gmail.
Convertire in Rust con controllo di intervallo e ritorno al valore iniziale.
Conservare gli ID API come stringhe, anche attraverso Tauri. Nessun passaggio
per `Number` di JavaScript. Un UID IMAP resta valido solo con cartella e
`UIDVALIDITY`. In assenza di una chiave verificata si riconcilia la fonte con
altre prove indipendenti. Oggetto, data e intestazione `Message-ID` da soli
non autorizzano fusioni o modifiche. Un conflitto resta da risolvere.

`threadId` Gmail è un riferimento aggiuntivo per i thread del gestore. Non
sostituisce l'ID locale di conversazione né il genitore `In-Reply-To`. Il motore
applica le [regole di appartenenza](2026-12-27-conversazioni-e-ricerca-design.md#regole-di-appartenenza)
e mantiene distinta la selezione su cui agisce l'utente. L'identità delle
bozze, la cronologia locale, i promemoria e le operazioni in corso sopravvivono
al cambio di trasporto.

## 3. Prima sincronizzazione e recupero dello storico

1. Verificare `users.getProfile` e memorizzare il suo `historyId` come punto
   iniziale H0 **prima** di elencare i messaggi. Aprire una generazione di
   inventario per account. Caricare il catalogo con `labels.list`.
2. Dare priorità a `messages.list(labelIds=INBOX)`. La risposta contiene ID e
   thread. Recuperare una prima finestra di 25 intestazioni con
   `messages.get(format=metadata)` limitando i campi. Pubblicare la prima
   pagina appena disponibile. Nessun `full`, `raw` o allegato per costruirla.
3. Proseguire con `messages.list(includeSpamTrash=true)` senza filtro per
   etichetta, fino a 500 ID per pagina. Deduplicare le sovrapposizioni con
   Inbox. Conservare separatamente visibilità, regole di esclusione e permessi
   di ricerca. `resultSizeEstimate` è una stima. Le bozze afferiscono al loro
   catalogo e non generano avvisi di posta in arrivo.
4. Per gli ID nuovi o da verificare raggruppare richieste indipendenti in
   `multipart/mixed`. Associare ogni risposta alla richiesta. Applicare gli esiti
   riusciti, mantenere gli errori individuali in una coda durevole e riprovare
   solo le parti necessarie. Una risposta esterna HTTP 200 non prova che ogni
   parte sia riuscita. Pubblicare il progresso insieme agli ID acquisiti.
5. Durante scansioni lunghe recuperare le variazioni da H0 a intervalli regolari
   e registrare le modifiche concorrenti per ID, comprese le rimozioni. Nessuna
   risposta lenta dell'inventario sostituisce uno stato più recente. Ripassare
   gli ID cambiati e fare un ultimo recupero delle variazioni prima di chiudere.
6. Dichiarare completa la copertura dei metadati solo alla fine delle pagine,
   risolti i casi pendenti per quell'ambito. Se un token di pagina scade, ripartire
   con deduplicazione e conservare la vista valida. Verificare individualmente le
   assenze sospette. Una pagina mancante o filtrata non prova una cancellazione.

Esempio con cronologia concorrente. A H0 la mail M è in Inbox. Durante
l'inventario viene archiviata e arriva N. La pagina iniziale può mostrare M
in Inbox. Dopo il recupero delle variazioni M conserva il proprio ID in Archivio
e N compare una volta sola. L'elaborazione tardiva di una vecchia pagina non
riporta M in Inbox.

## 4. Variazioni, notifiche e ripresa

`users.history.list(startHistoryId=H)` legge tutte le pagine dell'account,
senza limitarsi a Inbox. Gli identificativi crescono con possibili salti.
Si conservano come stringhe opache. Per ogni sequenza si mantiene fisso H.

| Evento | Comportamento |
| --- | --- |
| `messagesAdded` | Recuperare i metadati mancanti e registrare una volta l'arrivo idoneo. Distinguere arrivi da bozze, invii, recuperi storici e cambi di etichetta. |
| `labelsAdded` o `labelsRemoved` | Applicare le variazioni in ordine. Per eventi sovrapposti, stato incompleto o modifiche locali pendenti riconciliare il singolo ID. |
| `messagesDeleted` | Verificare la rimozione definitiva. Invalidare riferimenti e indici attivi. Rispettare dati locali protetti, operazioni pendenti e politiche di conservazione. |
| Nome cambiato o etichetta sconosciuta | Aggiornare `labels.list` anche periodicamente e dopo i comandi sul catalogo. Non inferire il nome dal testo della cartella. |

Usare i campi specifici degli eventi per evitare il doppio conteggio di
`history.messages`. In ogni transazione SQLite salvare modifiche, deduplicazione,
invalidazioni, lavoro per gli indici ed eventi da emettere dopo il commit.
Il cursore confermato passa al `historyId` della risposta finale soltanto quando
tutte le pagine sono applicate e le operazioni necessarie sono registrate in modo
durevole. In caso di arresto si riparte dall'ultimo cursore confermato. Le pagine
ripetute non duplicano notifiche, regole, attività o lavori per le fonti.

**Cronologia scaduta.** Un 404 su `history.list` per il cursore richiede una
nuova sincronizzazione completa dei metadati. Riprendere dal passo 1 della
sezione precedente in una nuova generazione. Conservare la vista precedente,
impronte, file offline, bozze, coda e indici ancora verificabili. Un 404 su
`messages.get` riguarda quel singolo ID e va verificato nel suo contesto.
Un errore di accesso sospende il lavoro per la casella.

**Segnali.** Per account migrati IDLE ascolta solo gli avvisi di Inbox quando
autorizzato. Nessun `FETCH`, modifica o invio IMAP su questo percorso. Gli avvisi
ravvicinati attivano una sola lettura History con un ulteriore passaggio se arriva
un segnale durante il lavoro. Con l'app attiva il piano prevede un controllo ogni
60 secondi senza IDLE e ogni 5 minuti con IDLE. Gli intervalli vanno misurati. Avvio, risveglio, riconnessione
e comando manuale anticipano il recupero, rispettando le pause del gestore.
Non serve un endpoint pubblico né una sottoscrizione Pub/Sub.

## 5. Lettura, cache, indice e ricerca

| Operazione | Origine e limite |
| --- | --- |
| Aprire elenco e conversazione | Proiezioni SQLite a pagine. Il [precaricamento](2026-12-27-posta-uso-quotidiano-design.md#1-precaricamento-intelligente) prepara solo i due vicini locali. |
| Verificare flag | `format=minimal` quando bastano identità ed etichette. Usare `metadata` per le intestazioni. La struttura completa delle parti può essere sconosciuta. |
| Leggere il corpo | `format=full` con selezione dei campi, cache limitata e richieste condivise. La risposta può già includere i byte di alcune parti. |
| Aprire un allegato | Usare i dati presenti per la parte esatta oppure `messages.attachments.get` con ID messaggio e allegato. Nessuna richiesta separata per tutte le parti durante l'apertura. |
| Mostrare o esportare l'originale | `format=raw`, decodifica base64url a blocchi e conservazione dei byte MIME ricevuti. Evitare ricostruzioni implicite e file incompleti presentati come originali. |
| Conservare offline | Scaricare secondo la scelta dell'utente, il limite locale e la copertura richiesta. Il recupero di un originale che contiene già le parti soddisfa anche i lavori compatibili in attesa. |

Il lettore applica le protezioni per HTML, immagini e link. Le operazioni di
lettura API non rimuovono `UNREAD`. Il comando applicativo per segnare letto è
separato. L'assenza di informazioni sulle parti produce «da verificare» nelle
regole e nei filtri sugli allegati. L'anteprima di una regola non scarica corpi.

L'inventario alimenta `IndexSource` per ID distinto e revisione. Ogni sorgente
è elaborata una volta per contenuto e profilo compatibile. Le modifiche a
etichette o stato di lettura aggiornano filtri, conteggi e righe di conversazione.
Il testo delle fonti e gli embedding validi restano riutilizzabili. FTS5,
[embedding indipendenti dal modello](2026-12-27-embedding-design.md) e copie
offline hanno coperture distinte. Durante la migrazione è possibile cercare
localmente anche con la rete o il servizio di embedding disattivati.

La ricerca remota esplicita traduce solo i vincoli sicuri in `q` e `labelIds`.
Per intervalli nel fuso dell'utente usare estremi temporali in secondi, allargare
prudentemente l'intervallo e rifiltrarlo in locale. Non presumere espansione
degli alias o corrispondenza sull'intero thread. Se un vincolo non è traducibile
si amplia l'insieme dei candidati e si applica il filtro locale. In caso di pausa
la vista indica copertura parziale. Le ricerche salvate restano locali all'apertura
della barra laterale.

## 6. Etichette, archivio e operazioni sulla posta

| Gesto | Scrittura remota | Verifica |
| --- | --- | --- |
| Archivia | `messages.modify` rimuove `INBOX` | Messaggio ancora disponibile fra i messaggi archiviati con le altre etichette intatte. |
| Sposta in Posta in arrivo | Aggiungere `INBOX` per un messaggio idoneo. | Ripristinare esplicitamente dal cestino o dallo spam quando necessario. |
| Letto, da leggere o speciale | Rimuovere o aggiungere `UNREAD` oppure `STARRED`. | Confermare i flag preservando stati locali, attività e promemoria. |
| Applica o togli etichetta | Usare `labelId`. Per creare o rinominare aggiornare il catalogo tramite `users.labels`. | Distinguere rimozione dal messaggio e cancellazione dell'etichetta per l'intera casella. |
| Spam, cestino e ripristino | Gestire `SPAM` e `INBOX` esplicitamente. Usare `messages.trash` o `messages.untrash` per il cestino. | Rileggere lo stato effettivo. Il ripristino non presume la presenza di `INBOX`. |

La vista principale conserva la precedenza definita in `gmail_labels.rs`.
Dopo aver separato le bozze, l'ordine è Cestino, Spam, Posta in arrivo,
Inviati e infine Archivio. Tutte le appartenenze originali restano disponibili.
Una fattura ricevuta con due etichette personali rimane in entrambe anche
dopo l'archiviazione. Un comando su una conversazione usa
i soli ID confermati dall'utente. Per un gruppo omogeneo `messages.batchModify`
accetta fino a 1.000 ID. Qamille parte da gruppi più piccoli, verifica l'esito
per messaggio e non estende l'azione a risposte arrivate dopo la conferma.

Conservare la modifica locale pendente fino alla riconciliazione. Prima della
partenza **Annulla** ritira il comando. Dopo una modifica confermata può
ripristinare i soli campi ancora compatibili. Mai ripristinare in blocco tutte
le etichette di una vecchia copia. Una risposta incerta richiede verifica dello
stato effettivo prima di riprovare. Le [regole](2026-12-27-posta-uso-quotidiano-design.md#5-regola-dal-messaggio)
si attivano soltanto sugli arrivi idonei del trasporto autorevole.

## 7. Bozze, invio e casi incerti

- Conservare `draft.id` e la revisione `draft.message.id`. Un aggiornamento
  sostituisce il messaggio della bozza. In caso di modifica remota concorrente,
  preservare entrambe le versioni e richiedere revisione prima di inviare.
- Dopo gli avvisi di composizione, registrare istantanea, account, mittente,
  destinatari, impronta, `Message-ID`, trasporto e ID operazione nella coda.
  Verificare di nuovo permessi, revisione e alias accettato prima della partenza.
  L'invio programmato resta locale e richiede l'app attiva.
- Senza bozza remota usare `messages.send`. Per una bozza remota già verificata
  usare `drafts.send`. Preparare il MIME con il [modulo comune](../formato-email.md)
  e il campo `raw` base64url. In una risposta associare `threadId` solo quando
  oggetto, `References` e `In-Reply-To` sono coerenti. I Ccn arrivano a Gmail
  nell'intestazione richiesta e restano invisibili ai destinatari To e Cc.
- Registrare l'inizio del tentativo prima della chiamata. Se la risposta è
  positiva, salvare ID e thread restituiti e riconciliare la copia `SENT` creata
  da Gmail. Non aggiungere una seconda copia. L'accettazione del gestore non
  prova il recapito finale.
- Dopo interruzione, arresto durante il tentativo o risposta ambigua, mostrare
  **Invio da verificare**. Cercare riscontro in cronologia, Inviati e bozza.
  Verificare l'identità con più elementi, inclusi ID restituito se disponibile,
  mittente, destinatari e impronta del contenuto. L'assenza momentanea in Inviati
  o la sola scomparsa della bozza non dimostrano l'esito. In assenza di prova
  mantenere il caso visibile. Nessun reinvio automatico via API o SMTP.

## 8. Quote, errori e passaggio controllato

La [tabella delle quote](../provider/gmail.md#quote-e-banda-delle-api) distingue
le unità per utente e progetto, la banda API, i download IMAP e lo spazio locale.
Una coda per account privilegia richieste interattive e invio, poi variazioni,
storico e indicizzazione. Un coordinatore per progetto limita le richieste dei
processi dello stesso archivio. Il consumo di altri dispositivi resta ignoto.

| Evento | Recupero |
| --- | --- |
| 401 | Rinnovare una sola volta le credenziali per le richieste ripetibili. Se rifiutate, sospendere e chiedere la riconnessione. |
| 403 per scope, API disabilitata o policy del dominio | Mostrare causa e rimedio. Evitare cicli automatici. |
| 403 di quota, 429 o 5xx transitorio | Distinguere limite utente, progetto, concorrenza, banda o invio. Rispettare `Retry-After` e il tempo indicato da Google. Per operazioni ripetibili usare attese esponenziali con variazione casuale, limite di tentativi e ripresa persistita. |
| Perdita di rete o spazio locale esaurito | Conservare ultimo commit e operazioni in sospeso. Informare l'utente e riprendere dal punto verificato. |

Per le nuove caselle con solo `gmail.modify` attivare il percorso API quando
lettura, azioni e invio sono disponibili insieme. Fino a quel momento il pilota
graduale riguarda i profili esistenti che possono ancora usare il percorso
precedente. Le prove con permesso ridotto nelle prime fasi restano nel simulatore.

Il passaggio procede per account da modalità precedente a confronto in sola
lettura, lettura API attiva, azioni API e infine invio API. Per ciascuna classe
di operazione esiste un solo trasporto autorizzato a scrivere. La generazione
di esecuzione invalida i risultati del percorso precedente. Un tentativo già
partito resta legato al trasporto di origine fino alla riconciliazione.

Il ritorno a IMAP richiede credenziali compatibili e accesso consentito. Dopo
la sospensione dei lavori riconciliare gli esiti pendenti e verificare di nuovo
cartella, `UIDVALIDITY` e UID. Conservare il contatore IMAP delle ultime 24 ore.
Con accesso solo API si può sospendere il nuovo percorso e continuare a
consultare l'archivio locale. Nessun cambio automatico aggira quote o permessi.

**Che cosa è attuato (passi 0 e 1).** Il client comune applica la tabella qui sopra a bozze, alias ed etichette
di tutti gli account OAuth. Le scelte che la specifica lasciava aperte sono queste.

| Punto | Scelta |
| --- | --- |
| Dove si decide il trasporto | Dentro l'adapter Gmail, per casella, con `MailGateway::transport`. `provider_id`, chiavi del vault e servizi restano uguali. Nella versione distribuita nessuna casella è sul nuovo trasporto e nessuna impostazione lo attiva. |
| Condizioni per una casella API | `gmail.modify` o accesso completo fra i permessi che Google elenca con il token, e `getProfile` con lo stesso indirizzo dell'account. |
| Coordinatore | Un file SQLite nella cartella dei dati, comune a tutti i processi, con unità e pause per casella e per progetto. Il lavoro in secondo piano usa al massimo metà del limite della casella. |
| Pausa | Scritta prima della richiesta seguente. Vale dopo un riavvio e anche per le operazioni manuali. Non sposta il traffico su IMAP. |
| Limite di invio | Ferma solo gli invii. |
| Rinnovo del token | Uno per tutte le richieste rifiutate insieme. Un secondo 401 chiude l'accesso di quella casella. |
| Risposta dopo una revoca | Scartata, anche se è arrivata con esito positivo. |
| Scrittura con esito ignoto | Mai ripetuta. |
| Conteggio non disponibile | Si ferma il lavoro in secondo piano. Ciò che chiede una persona prosegue. |

Gli errori hanno un codice stabile: `sign_in_expired`, `gmail_permission_missing`, `gmail_api_disabled`,
`gmail_domain_policy`, `gmail_account_mismatch` e `gmail_api_paused`. Le risposte di Google che li producono
sono nella [guida del gestore](../provider/gmail.md#errori-e-che-cosa-fa-qamille).

Un invio programmato di una bozza su Gmail rifiutato da una pausa non riparte da solo: è lavoro del passo 6.

I log contengono metodo, formato, durata, classe di errore, conteggi e byte.
Escludere token, query, indirizzi, MIME e intestazioni personali. Nessun nuovo
permesso per MCP. L'uso di dati Gmail da parte di servizi esterni o agenti
richiede una verifica separata di consenso e condizioni Google applicabili.
