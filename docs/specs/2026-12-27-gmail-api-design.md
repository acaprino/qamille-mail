# Gmail OAuth, sincronizzazione incrementale e archivio locale

Specifica funzionale e tecnica · 27 dicembre 2026

[Guida](../gmail.md) · [Piano e dipendenze](../superpowers/plans/2026-12-27-gmail-api.md) · [Casi di prova](../playbook/gmail-api.md) · [Documentazione Google consultata](../provider/gmail.md)

## 1. Connessione per casella

| Profilo | Lettura, ricerca remota e modifiche | Invio | Rilevamento dei cambiamenti |
| --- | --- | --- | --- |
| Google OAuth con `gmail.modify` | Gmail API | `messages.send` oppure `drafts.send` | History API su timer, avvio, ritorno della rete e richiesta manuale |
| Google OAuth già autorizzato per `https://mail.google.com/` e migrato | Gmail API | Stessa coda API | Come sopra, con segnale IMAP IDLE facoltativo quando disponibile |
| Google OAuth ancora sul percorso precedente | IMAP e servizi API già attivi per bozze, alias ed etichette | SMTP o invio della bozza remota | Sincronizzazione precedente finché il passaggio è rinviato o IMAP è scelto esplicitamente |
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
   `messages.get(format=metadata)` chiedendo solo le intestazioni che servono
   all'elenco e alla conversazione. Pubblicare la prima pagina appena disponibile. Nessun `full`, `raw` o allegato per costruirla.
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
| Leggere il corpo | `format=full` con cache limitata e richieste condivise. La risposta può già includere i byte di alcune parti. |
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
La vista Inviati legge l'appartenenza: elenca ogni messaggio con l'etichetta
`SENT` che non è nel Cestino o nello Spam. Un messaggio scritto a sé stessi ha
una sola riga, in Posta in arrivo, e compare in entrambe le viste.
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
  e caricarlo com'è (`message/rfc822`, `uploadType=multipart`), senza passare dal
  campo `raw` base64url, che lo farebbe pesare un terzo in più. In una risposta associare `threadId` solo quando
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

I log contengono metodo, formato, durata, classe di errore, conteggi e byte.
Escludere token, query, indirizzi, MIME e intestazioni personali. Nessun nuovo
permesso per MCP. L'uso di dati Gmail da parte di servizi esterni o agenti
richiede una verifica separata di consenso e condizioni Google applicabili.

## 9. Che cosa è attuato

I passi da 0 a 7 del [piano](../superpowers/plans/2026-12-27-gmail-api.md) sono nel codice e provati sul simulatore.
**Passaggio automatico dopo l'accesso Google.** Un account nuovo usa subito le API. Il processo di
sincronizzazione della singola casella verifica gli account esistenti all'avvio e dopo la riconnessione.
Il [comando locale](../playbook/gmail-api.md#pilota-autorizzato) mantiene la precedenza per sospensione e ritorno
a IMAP. La scelta è salvata nello stato della casella. Le caselle con password per app e le PEC restano invariate.

### Client, quote e pause

| Punto | Scelta |
| --- | --- |
| Dove si decide il trasporto | Dentro l'adapter Gmail, per casella, con `MailGateway::transport`. `provider_id`, chiavi del vault e servizi restano uguali. |
| Condizioni per una casella API | `gmail.modify` o accesso completo fra i permessi che Google elenca con il token, e `getProfile` con lo stesso indirizzo dell'account. `gmail.com` e `googlemail.com` sono la stessa casella. |
| Coordinatore | Un file SQLite nella cartella dei dati, comune a tutti i processi, con unità e pause per casella e per progetto. Il lavoro in secondo piano usa al massimo metà del limite della casella. |
| Pausa | Scritta prima della richiesta seguente. Vale dopo un riavvio e anche per le operazioni manuali. Non sposta il traffico su IMAP. È un avviso con l'ora di ripresa, non un errore della casella. |
| Limite di invio | Ferma solo gli invii. |
| Rinnovo del token | Uno per tutte le richieste rifiutate insieme. Un secondo 401 chiude l'accesso di quella casella. |
| Risposta dopo una revoca | Scartata, anche se è arrivata con esito positivo. |
| Scrittura con esito ignoto | Mai ripetuta senza aver prima guardato che cosa è successo. |
| Conteggio non disponibile | Si ferma il lavoro in secondo piano. Ciò che chiede una persona prosegue. |
| Uso | Per giorno, metodo ed esito, conservato 30 giorni accanto alle unità. Lo mostra la [scheda del gestore](../provider/gmail.md#scheda-della-casella). |

### Elenco, inventario e variazioni

| Punto | Scelta |
| --- | --- |
| Porta | `MailboxSource` dà profilo, etichette, pagine, intestazioni, variazioni, ricerca e modifiche. I servizi non sanno quale gestore risponde. |
| Prima pagina | Il profilo con il suo `historyId`, poi le 25 email più recenti della Posta in arrivo. |
| Email già presenti da IMAP | Si ritrovano per `X-GM-MSGID`. Le loro etichette vengono dagli elenchi di ogni etichetta, 500 messaggi per 5 unità, senza richiedere le intestazioni. Una riga senza identità verificata resta com'è ed è contata a parte. |
| Ritmo dell'inventario | Procede finché c'è la metà delle unità riservata al secondo piano, poi aspetta. Sono circa 150 intestazioni nuove al minuto: 50.000 messaggi mai visti chiedono circa cinque ore e mezza. |
| Scritture | Ogni risposta è salvata in una transazione insieme al punto raggiunto, e solo se nessuno l'ha spostato nel frattempo. |
| Pagina scaduta | L'inventario riparte dalla prima pagina e salta ciò che ha già. |
| Eventi doppi o in ordine diverso | Vale l'ultimo stato di ogni etichetta. |
| Cronologia scaduta | Nuovo inventario con l'archivio in vista. Ciò che è arrivato nel frattempo entra in elenco **senza avviso**, perché può essere posta di giorni prima. Le regole della persona lo vedono come posta nuova, anche quando lo trova l'inventario: conta la data di ricezione, dall'ultima lettura riuscita e non oltre 60 giorni. |
| Quando si guarda | A ogni avviso IDLE dove il permesso include IMAP, ogni 60 secondi senza IDLE, ogni 5 minuti con IDLE, all'avvio, al ritorno della rete e a richiesta. Più richieste insieme diventano una lettura sola e, se serve, una seconda. |
| Confronto | Conta le differenze fra archivio ed elenchi del gestore e ne dice il motivo. Non scrive nulla e non nomina messaggi. Si avvia solo dai test. |

### Lettura, indice e ricerca

| Punto | Scelta |
| --- | --- |
| Una lettura per tutti | Testo, elenco dei file, indice ed esportazione usano la stessa risposta, tenuta in memoria per 10 minuti: fino a 8 messaggi e 16 MB per chi legge, 2 messaggi e 4 MB per l'indice. |
| File | Uno per volta con `attachments.get`. Se il testo mostra tre immagini o più, si chiede il messaggio intero, che costa come tre file. |
| Indice | Legge ogni messaggio una volta per identità, dal suo originale, con la quota del secondo piano: circa 50 al minuto, quindi 16 o 17 ore per 50.000. Spam e Cestino solo con «Includi Spam e Cestino». |
| Etichette | Cambiarle non scarica nulla e non rifà nessun vettore. |
| Copia offline | Salva dieci messaggi alla volta. Una casella che tiene tutto offline e lo indicizza può leggere due volte lo stesso originale. |
| Ricerca | I candidati li trova Gmail e il filtro locale li verifica. Il totale è quello mostrato fin lì. Una pausa a metà conserva i risultati e la ricerca riprende da quel punto. |

### Azioni

| Punto | Scelta |
| --- | --- |
| Che cos'è un'azione | Un insieme di etichette che il messaggio deve avere o non avere. Si chiede solo ciò che manca. |
| Gruppi | Fino a 9 messaggi uno per uno. Da 10 in su `batchModify`, 200 alla volta, perché una risposta persa mette in dubbio l'intero gruppo. |
| Conferma | `batchModify` non dice che cosa ha fatto. Qamille legge le variazioni dall'ultimo controllo, 2 unità per tutto il gruppo, e chiede di nuovo solo ciò che non risulta. |
| Coda | Ogni riga ha il suo esito. Le azioni di una regola si controllano ancora una per una prima di partire. |
| Regola fermata | «Interrompi» vale anche per i messaggi di un gruppo già partito che non sono stati ancora chiesti. Quello che Gmail può aver fatto senza dirlo non si chiede più: la lettura successiva dice se risulta eseguito, e con «Annulla» lo toglie. |
| Regole sugli allegati | Le intestazioni non dicono quali file ha un messaggio. Se una regola ne ha bisogno per decidere, la stessa lettura che lo porta ne chiede il contenuto senza i file grandi, 60 unità, fino a dieci messaggi per volta. L'elenco dei file resta nella riga e non si chiede più. |
| Regole in sospeso | A ogni lettura riuscita, anche senza posta nuova, Qamille riprende le decisioni rimaste aperte: quelle senza elenco dei file e le azioni di cui nessuno ha visto l'esito. |
| Cancellazione | Il nuovo percorso non cancella nessun messaggio. |

### Invio

| Punto | Scelta |
| --- | --- |
| Alias | Riletto subito prima dell'invio. Se Gmail non lo accetta più, il messaggio resta qui. |
| Bozza su Gmail | Si invia solo se la revisione è quella che la persona ha visto. Altrimenti restano le due versioni. |
| Tentativo | L'ora e il trasporto sono scritti in `outbox.attempt` (schema 13) prima della richiesta. |
| Rifiuto certo o pausa | Il messaggio torna in coda e parte più tardi da solo, una volta. Vale anche per le bozze programmate. |
| Connessione mai aperta | È un rifiuto certo, con qualunque errore: decide la fase, prima della fine di TCP, proxy e TLS. |
| Risposta persa | «Invio da verificare», per ogni casella e trasporto (scelta del proprietario, 27 dicembre 2026). Dove la posta passa dalle API, a ogni lettura riuscita Qamille cerca la copia fra gli Inviati. Basta il `Message-ID`, che deriva da mittente, destinatari, testo e file. Se Gmail lo avesse cambiato, serve un solo messaggio con mittente, destinatari, oggetto, testo e file uguali. |
| Nessuna prova, o due | L'avviso resta finché la persona non lo chiude. Nessun reinvio. |

### Passaggio, ritorno e sospensione

`MailService::sync_connected` e il comando locale `MailService::move_to` condividono la transazione di passaggio. Lettura,
azioni e invio passano insieme, invece che uno alla volta come prevede la sezione 8: due strade per la stessa casella
avrebbero chiesto di tenere allineate le posizioni nelle cartelle e le identità.

1. Verifica l'accesso sulla strada nuova. Se non si apre, la casella resta dov'è.
2. Se il consenso comprende IMAP, legge il punto iniziale della cronologia e sincronizza un'ultima volta
   via IMAP. Con il solo `gmail.modify` la prima sincronizzazione API legge subito la posta in arrivo.
3. In una sola transazione cambia trasporto e generazione. Una risposta della generazione precedente è scartata.
   Un'azione ancora in coda parte sulla strada nuova.

Il passaggio è rifiutato con `mailbox_busy` se un invio o un'azione è già presso il gestore. Un invio da verificare
resta tale in entrambi i versi e non viene mai ripetuto.

**Ritorno.** Le posizioni nelle cartelle sono dimenticate man mano che i messaggi vengono letti per identità. Al
ritorno il percorso IMAP ritrova ogni riga per `X-GM-MSGID`. Il consumo IMAP delle ultime 24 ore non riparte da zero.

**Sospensione.** Una casella con il solo `gmail.modify` non può tornare a IMAP. Si può sospendere: elenco, copie
offline e ricerca per parole restano, la rete non è usata e ogni azione risponde `mailbox_suspended`. Un testo mai
tenuto offline non si può aprire finché dura.

### Codici di errore

`sign_in_expired`, `gmail_permission_missing`, `gmail_api_disabled`, `gmail_domain_policy`, `gmail_account_mismatch`,
`gmail_api_paused`, `mailbox_suspended`, `mailbox_moved` e `mailbox_busy`. Le risposte di Google che producono i primi
sei sono nella [guida del gestore](../provider/gmail.md#errori-e-che-cosa-fa-qamille).

### Da verificare su una casella vera

Nel [pilota del 28 dicembre 2026](../playbook/gmail-api.md#esito-del-28-dicembre-2026) Gmail ha
sostituito il `Message-ID` e `drafts.send` ha usato il MIME caricato con il nuovo oggetto.
Restano aperte le prove seguenti.

- Se `batchModify` accetta `TRASH`. Il simulatore lo accetta e la guida non lo esclude.
- Se `messages.untrash` su un messaggio che non è nel Cestino risponde senza cambiare nulla. Qamille lo chiede quando non
  conosce ancora le etichette di quel messaggio.
- La differenza fra i byte contati qui e la banda contata da Google.
