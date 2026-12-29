# Conversazioni persistenti e ricerca con fonti verificabili

Specifica funzionale e tecnica · 27 dicembre 2026

[Guida](../conversazioni-e-ricerca.md) · [Contratto degli embedding](2026-12-27-embedding-design.md) · [Piano e verifiche](../superpowers/plans/2026-12-27-conversazioni-e-ricerca.md)

## 1. Risultato atteso

Per aprire la prima pagina della posta, Qamille legge gli indici SQLite e le sole
righe richieste. La ricerca trova passaggi precisi. L'assistente può risalire al resto
dello scambio e agli interventi pertinenti nelle riunioni autorizzate. Un cambio
di organizzazione della posta conserva i vettori validi.

La specifica riguarda il desktop, il motore Rust condiviso, MCP e il contratto con
il server. Restano invariati i protocolli dei gestori, il formato dei messaggi e
le regole della suite per l'interfaccia. Si applicano [ADR-0007 v3](../adr/ADR-0007-v3-concorrenza-e-reattivita.md),
[ADR-0010 v2](../adr/ADR-0010-v2-conversazione-righe-nella-lista.md) e
[ADR-0017](../adr/ADR-0017-formato-dei-messaggi.md).

| Domanda | Fonte autorevole | Dato derivato ricostruibile |
| --- | --- | --- |
| Quali messaggi appartengono allo scambio? | Identità dei messaggi e relazioni dell'account | Appartenenze e riepiloghi SQLite |
| Quali parole compaiono? | Testo della fonte, se disponibile | Termini e posizioni FTS5, punteggio BM25 |
| Quali passaggi sono pertinenti? | Messaggio, parte o segmento con revisione | Vettori e indice di similarità |
| Che cosa è stato concordato? | Originali autorizzati e verificati | Sintesi facoltative e suggerimenti di contesto |

Il **riepilogo della riga** ha conteggi e riferimenti calcolati localmente.
La **sintesi AI** è un documento derivato facoltativo. La lista funziona anche a
servizi di calcolo disconnessi e con l'indice di ricerca assente.

```mermaid
flowchart TD
    Sync["Messaggio ricevuto o aggiornato"] --> SQL["SQLite · messaggi e conversazioni"]
    SQL --> List["Pagina della vista"]
    SQL -->|Contenuto cambiato| Jobs["Coda locale delle fonti"]
    Jobs --> FTS["FTS5 · BM25"]
    Jobs -->|Se abilitato| Compute["Servizio di embedding"]
    Compute -->|Documenti| Vectors["Indice vettoriale locale"]
    Query["Domanda e filtri autorizzati"] --> FTS
    Query -->|Testo libero| Compute
    Query -->|Ambito e filtri| Match["Similarità locale"]
    Compute -->|Vettore della domanda| Match
    Vectors --> Match
    FTS --> Rank["Ranking dei messaggi"]
    Match --> Rank
    Rank --> Results["Corrispondenze individuali"]
    Results --> Context["Contesto autorizzato"]
    SQL --> Context
    Meetings["Riunioni consentite"] --> Context
    Context --> Check["Verifica delle fonti e citazioni"]
```

## 2. Identità e schema logico

L'archivio è `store.sqlite`. L'indice esistente su `emails(account_id, thread_id)`
aiuta a cercare un identificativo singolo. Per una conversazione transitiva
servono anche i legami indiretti e i risultati aggregati. Il modello seguente
estende lo schema senza cambiare gli ID di posta, parti, bozze o operazioni.

| Relazione | Chiave e dati essenziali | Lettura da ottimizzare |
| --- | --- | --- |
| `conversation_keys` | `(account_id, link_key, email_id)` e indice inverso per email | Vicini che condividono una chiave normalizzata |
| `conversations` | `(account_id, conversation_id)`, messaggio di riferimento, revisioni di contenuto e vista, prossima scadenza | Una conversazione e la validità dei dati derivati |
| `conversation_members` | Unica su `(account_id, email_id)`, con `conversation_id`, data e genitore noto | Indice su account, conversazione, data e ID per aprire un intervallo |
| `conversation_rows` | `(account_id, view_key, conversation_id)`, capo visibile, ordine, sezione e conteggi | Pagina per vista con indice su vista, account, chiavi d'ordine e ID |
| `index_jobs` | Unico per tipo, chiave sorgente, revisione e profilo richiesto | Lavoro pendente, tentativi e ripresa dopo interruzione |
| `context_sources` | Oggetto derivato, tipo di fonte, identità completa, versione e intervallo | Invalidazione inversa da una fonte modificata o revocata |

`view_key` identifica una vista persistente, per esempio Posta in arrivo o
un'etichetta. Le ricerche arbitrarie leggono le corrispondenze senza creare una
vista persistente per ogni query. Le righe conservano riferimenti alla fonte
dell'anteprima, senza una seconda copia durevole di corpo, HTML o allegati.
Vincoli di unicità e chiavi esterne composte impediscono riferimenti a un account
diverso. Per le riunioni vale l'identità della raccolta locale e della riunione.

### Regole di appartenenza

1. Si riusa la normalizzazione di [`conversation_ids`](../../app/src/domain/conversation.rs).
   Due email dello stesso account sono collegate se condividono una chiave
   non vuota fra `message_id` e `thread_id`. La chiusura transitiva determina
   il gruppo. Un messaggio senza chiavi è autonomo. L'oggetto, i partecipanti e
   la similarità semantica da soli non creano legami.
2. `in_reply_to` ordina le risposte secondo ADR-0010. Un genitore mancante,
   un ciclo o una data sconosciuta producono un ordine deterministico e finito.
   I percorsi MIME si interpretano nella loro busta con il modulo del formato.
3. Il gruppo riceve un ID locale persistente. All'importazione il riferimento è il
   primo membro per `seq`, come nell'archivio esistente. In un'unione sopravvive
   il gruppo con riferimento più antico per `seq`. In una separazione mantiene
   l'ID il gruppo con il riferimento superstite, oppure il primo per `seq` se
   quel messaggio è scomparso. Agli altri gruppi spettano ID nuovi, mai riciclati.
4. Un collegamento a una fonte conserva sempre l'account e l'ID dell'email.
   Dopo un'unione o una separazione si risolve il gruppo attuale partendo da
   quell'email. Un vecchio ID di gruppo da solo non autorizza né una scrittura
   né il reindirizzamento a un altro insieme di messaggi.

### Scrittura incrementale

La transazione che inserisce, corregge, elimina o sposta un messaggio aggiorna
le chiavi, le appartenenze, le righe interessate, il registro dei cambiamenti e
gli eventuali lavori. Si ricalcolano soltanto i gruppi raggiungibili dalle vecchie
e dalle nuove chiavi. Una rimozione può spezzare un gruppo. Una variazione di
lettura aggiorna conteggi e revisione della vista senza invalidare il contenuto.

Per un gruppo eccezionalmente grande si costruisce una nuova proiezione a lotti
con una revisione di partenza. Finché è incompleta, il lettore risolve il gruppo
interessato dai dati correnti e scarta riepiloghi superati. Il cambio di
generazione avviene in una transazione breve previa verifica della revisione.
Scritture concorrenti di desktop e MCP alimentano lo stesso `change_feed`.
Rete, estrazione, embedding e generazione di testo avvengono fuori transazione.

### Scelte della realizzazione

Lo schema 10 ([`sqlite_conversations.sql`](../../app/src/infrastructure/sqlite_conversations.sql))
contiene tutte le relazioni della tabella tranne `context_sources`, che sta
[con le sintesi](#scelte-della-realizzazione-delle-sintesi). [`conversation_store.rs`](../../app/src/infrastructure/conversation_store.rs)
le mantiene con queste scelte.

- **Scadenza.** Posticipi e promemoria spostano l'intera conversazione tra le viste.
  La prossima scadenza è quindi una sola per conversazione.
- **Costruzione.** Ogni account si costruisce a lotti di 250 messaggi. Diventa
  utilizzabile solo dopo il confronto con le regole del dominio. Le modifiche scritte
  durante il confronto si ripetono subito dopo, quindi la costruzione finisce anche
  mentre l'indice o un altro processo continua a scrivere. Un account nuovo che
  arriva con al massimo 1.000 messaggi ha le conversazioni già nella prima scrittura.
  In caso di errore si ricostruisce più tardi e la posta continua a essere scritta.
  Un errore che ferma la manutenzione, come un disco pieno, viene mostrato alla
  persona. Una ricostruzione assegna ID nuovi, quindi un riferimento durevole usa
  sempre l'ID dell'email.
- **Gruppi molto grandi.** Oggi un gruppo si legge e si confronta per intero nella
  stessa transazione. Il costo misurato è nel [piano](../superpowers/plans/2026-12-27-conversazioni-e-ricerca.md#evidenze-delle-fasi-0-e-1).
  La costruzione separata a lotti serve se una casella reale supera i 250 ms.
- **Aggiornamento.** Il cambio di schema attende che nessun altro processo usi
  l'archivio. Fino ad allora la posta funziona con lo schema precedente.
- **Messaggi in breve.** Lo schema 11 ([`sqlite_glances.sql`](../../app/src/infrastructure/sqlite_glances.sql))
  aggiunge una riga breve per ogni messaggio, con cartella, data, stato, scadenze e
  byte occupati. Da lì vengono le liste per singolo messaggio, i contatori, le quote e
  la coda dell'indice. A indice completo la coda si rilegge solo quando l'archivio
  cambia. Un archivio esistente la riempie a lotti, come le conversazioni.
- **Inviati.** Lo schema 14 aggiunge l'indice dei messaggi elencati in Inviati, che
  comprende un messaggio scritto a sé stessi mentre la sua riga è in Posta in arrivo.
  Al passaggio le righe brevi e le conversazioni si rileggono a lotti. Si riscrive
  solo ciò che cambia e le conversazioni conservano il loro ID.

## 3. Lista, lettore e memoria

- **Visibilità.** La riga principale è il messaggio più recente della vista.
  I conteggi della vista e i membri su cui agiscono i comandi rispettano il
  filtro. Le risposte mostrate per contesto possono includere Inviati. Spam e
  Cestino restano fuori dalle altre viste. Una puntina mantiene la precedenza
  della conversazione secondo le regole del dominio.
- **Tempo.** La posta in arrivo usa `inbox_date()`. Ricerca e cronologia usano
  la data originale. Una scadenza di posticipo o attesa aggiorna le viste anche
  in assenza di nuova posta. Al risveglio si elaborano le scadenze arretrate
  prima di servire la prima pagina.
- **Pagina.** Si cercano prima le chiavi di una pagina più una riga di controllo,
  poi i soli riepiloghi richiesti, nella stessa lettura SQLite. L'ordine comprende
  le sezioni della vista e, a parità, data e ID stabili. L'unificata fonde pagine
  ordinate per account autorizzato con un limite complessivo. L'ordinamento SQL
  degli ID preserva l'ordine Rust `u64` anche oltre il massimo degli interi con segno.
- **Cursore.** Un cursore opaco lega filtro, profilo di accesso e ultima chiave
  completa, con il numero di righe già date. Su dati invariati ogni riga compare una
  volta. Se è cambiato il filtro, l'ambito di accesso o il numero di righe che
  precedono la pagina, la risposta è `list_changed`. L'app rilegge allora le righe che
  mostrava più una pagina e conserva selezione e posizione. Una revoca invalida subito
  i dati esclusi. Le API a offset restano compatibili. Una ricerca usa ancora l'offset.
- **Azioni.** Un comando conserva il bersaglio scelto e la sua revisione.
  Per gruppi grandi una selezione immutabile a pagine rappresenta i membri d'azione.
  Il servizio rivalida permessi e appartenenza. In caso di conflitto aggiorna la
  vista e richiede una nuova selezione invece di includere una risposta appena arrivata.
- **Memoria.** Lista, lettore, indicizzazione, MCP e ricerca usano proiezioni e lotti
  limitati. Il repository evita di ricostruire l'intero `Store` anche nel percorso
  di scrittura ordinario. La cache mantiene al massimo le due conversazioni adiacenti
  già disponibili localmente, con budget iniziale di 4 MiB ciascuna inclusi i
  contenuti incorporati. Salta le più grandi. Nessuna richiesta remota, modifica
  del flag letto o esecuzione dell'AI. Cambio account, invalidazione, revoca,
  riduzione nella tray e pressione di memoria liberano le voci interessate.
  La [specifica del precaricamento](2026-12-27-posta-uso-quotidiano-design.md#1-precaricamento-intelligente)
  definisce ordine visibile, attesa, annullamento e riuso delle voci.

## 4. Dal risultato alla fonte

1. **Delimitare.** Il servizio traduce la [grammatica condivisa](../ricerca-email-specifica.md)
   in un ambito autorizzato. Applica account, calendario o raccolta consentita,
   cartelle, stati, date, frasi esatte ed esclusioni prima dei limiti. Un contenuto
   sconosciuto non dimostra l'assenza di una parola. Una domanda di sola posta
   esclude le riunioni. Nessuna sintesi può ampliare questi confini.
2. **Recuperare.** FTS5 ordina per BM25. Per il testo libero la ricerca semantica
   calcola il vettore della domanda con il profilo dei documenti. Le sole condizioni
   strutturate non richiedono embedding. Si conserva il passaggio migliore di ogni
   messaggio e la posizione delle altre evidenze pertinenti. Si prosegue a lotti
   se la deduplicazione lascia meno risultati del richiesto.
3. **Combinare.** Reciprocal Rank Fusion somma per ogni messaggio
   `1 / (60 + posizione)` per ciascuna lista in cui compare, con posizioni da 1.
   Le parità si risolvono per ID stabile. Le ricerche con ordinamento esplicito lo
   rispettano. I risultati restano messaggi singoli, con indicazione dell'allegato
   pertinente. Il contesto non aumenta il totale delle corrispondenze.
4. **Contestualizzare.** L'assistente seleziona per ciascun risultato il passaggio
   trovato, il genitore e le risposte utili, incluse rettifiche e conferme successive.
   Applica di nuovo permessi e vincoli espliciti a ogni fonte. Elimina citazioni
   ripetute, limita il peso di una singola conversazione e ordina cronologicamente
   il contesto entro il budget del servizio. Segnala tagli, fonti mancanti e
   date incerte. La sintesi non sostituisce un passaggio mancante.
5. **Verificare.** Per citare un testo si ritrova l'originale e si confrontano
   revisione, impronta e intervallo. Un'immagine conserva il riferimento alla
   parte e può essere indicata come fonte visiva. Un vettore non fornisce parole
   da virgolettare. Una fonte cambiata viene esclusa e rimessa in coda. Una fonte
   irraggiungibile rimane segnalata come tale. La riapertura verifica ancora l'accesso.

### Tre livelli di contesto

| Livello | Unità e aggiornamento | Uso |
| --- | --- | --- |
| Passaggio | Account, email, parte, revisione, intervallo e impronta. Il corpo usa la parte logica 0. | Risultato preciso, allegato o immagine, citazione verificata. |
| Conversazione | Sintesi facoltativa con revisione dei membri, versione delle istruzioni e del generatore, riferimenti alle evidenze e profilo vettoriale autonomo. | Suggerisce conversazioni da esaminare. Una corrispondenza viene mostrata solo dopo avere recuperato messaggi pertinenti. |
| Posta e riunioni | Collegamenti locali tra fonti autorizzate. Un intervento conserva `meeting_id`, tipo, versione, `segment_id` e `at_ms` quando presenti. | Confronta appunti, trascrizioni e posta con citazioni separate. Il collegamento non unisce account o conversazioni. |

Le sintesi automatiche sono disattivate all'inizio. L'utente sceglie gli account,
vede il servizio destinatario e il possibile consumo, può sospendere il lavoro e
revocare il consenso. Il servizio raggruppa modifiche ravvicinate, genera una
sintesi per revisione e verifica di nuovo i riferimenti prima di pubblicarla.
Se anche un solo membro è fuori ambito, la sintesi completa è esclusa sia dalla
selezione sia dalla risposta. Si usano i singoli passaggi consentiti. Disattivare
la funzione revoca subito la visibilità e accoda la rimozione delle sintesi e dei
loro vettori. Le sintesi manuali delle riunioni restano di proprietà dell'utente.

Un legame con una riunione nasce da un riferimento esplicito o da una corrispondenza
pertinente alla domanda. Solo i riferimenti confermati vengono conservati come
relazioni stabili. I suggerimenti restano distinti dai fatti. Una correzione della
trascrizione invalida i riferimenti alla versione precedente. L'assistente distingue
proposte, decisioni e smentite e riporta il disaccordo se le fonti non lo risolvono.

### Scelte della realizzazione del contesto

- **Una ricerca sola.** Lista, assistente e MCP usano
  [`retrieval.rs`](../../app/src/domain/retrieval.rs). Chi chiede restringe prima
  l'archivio a ciò che può vedere, quindi ciò che è escluso non viene letto,
  ordinato né contato. Con un filtro si leggono prima le sole intestazioni e poi i testi
  dei messaggi rimasti. Con le sole parole intestazioni e testi si leggono insieme.
  Anche gli strumenti MCP leggono l'indice delle parole, quindi trovano un testo che è
  rimasto sul server. Ogni pagina di `search_emails` costa una ricerca. Il suo cursore
  scade quando cambiano i risultati, non quando un messaggio viene letto o etichettato.
- **Parole di una domanda.** Se nessun messaggio contiene tutte le parole di una
  domanda, la ricerca riprova con una qualsiasi di esse. I filtri scritti nella
  domanda restano quelli.
- **Limiti del contesto.** L'assistente cerca 24 messaggi e ne legge al massimo 8,
  più altri 8 delle stesse conversazioni. Ogni conversazione ne porta al massimo 4.
  Il numero di caratteri dipende dal servizio configurato. Le corrispondenze entrano
  prima del contesto. I messaggi rimasti fuori sono elencati nella risposta. Di un
  messaggio che non si può scaricare il servizio riceve la parte presente sul
  dispositivo, con l'indicazione che non è intero.
- **PEC.** La posta certificata è esclusa dalle domande generiche prima della
  ricerca. Resta disponibile nelle azioni su un singolo messaggio aperto.
- **Cambi durante la domanda.** Dopo la ricerca i messaggi si rileggono. Se uno manca
  o dice altro, la ricerca riparte una volta sull'archivio aggiornato. Lo stesso
  controllo si ripete su email e riunioni quando arriva la risposta. Se cambiano anche
  la seconda volta, la domanda termina con `sources_changed` senza risposta.

### Scelte della realizzazione delle sintesi

Nell'interfaccia si chiamano «Riassunti delle conversazioni».
[`domain/summary.rs`](../../app/src/domain/summary.rs) contiene le regole,
[`application/summaries.rs`](../../app/src/application/summaries.rs) il lavoro in
background e [`summary_store.rs`](../../app/src/infrastructure/summary_store.rs) un
database per account in `conversation-summaries/`.

- **Consenso.** Vale per un account e per il servizio mostrato, con il suo indirizzo.
  Se il servizio cambia, il lavoro si ferma finché la persona non sceglie di nuovo.
  La posta certificata resta esclusa. Spegnere elimina il database dell'account.
- **Costo.** Si riassumono le conversazioni con almeno due messaggi degli ultimi 90
  giorni, dopo 10 minuti senza novità, le più recenti prima. Il limite è di 50 richieste
  al giorno per account, comprese quelle fallite, con 12.000 caratteri ciascuna. Il
  conto comprende oggetti e mittenti. Di una conversazione lunga si leggono al massimo
  gli ultimi 40 messaggi e solo quelli si scaricano.
- **Errori.** Dopo un errore del servizio l'account riposa 15 minuti e la conversazione
  attende da un'ora a tre giorni. Dopo cinque errori attende una modifica. Se invece è
  la casella a non rispondere, l'account riposa 15 minuti, la conversazione attende
  un'ora e nessun tentativo si consuma. Le conversazioni senza errori passano prima,
  quindi un messaggio che non arriva mai non ferma le altre. Con l'indicizzazione
  dell'account in pausa non si calcolano i vettori delle sue sintesi.
- **Revisione.** Riassume ciò che i messaggi dicono. Lettura, etichette e spostamenti
  non la cambiano. Bozze, Spam e Cestino ne sono fuori. `context_sources` conserva i
  messaggi di ogni sintesi con la loro revisione. Se uno manca o dice altro, la sintesi
  smette subito di comparire e viene poi cancellata.
- **Pubblicazione.** Prima di salvare si controllano di nuovo consenso, servizio e
  revisione. Una riga che non nomina messaggi letti viene scartata.
- **Uso.** Una domanda può ricevere i messaggi di due conversazioni suggerite, tre per
  ciascuna. Si leggono e si filtrano come gli altri. Il testo della sintesi non entra
  nel contesto. Quando cambia lo spazio vettoriale si rifanno solo i vettori delle sintesi.

### Scelte della realizzazione delle riunioni

- **Ambito.** Una domanda che nomina solo la posta non legge riunioni. Le altre
  ricevono al massimo otto passaggi delle riunioni incluse nella ricerca, scelti per
  numero di parole della domanda.
- **Riferimento.** Ogni passaggio porta riunione, data, versione, segmento e posizione
  audio. Si legge solo la versione in uso della trascrizione.
- **Collegamenti.** Nessuna relazione tra una riunione e una conversazione viene
  salvata, perché oggi nessuna schermata permette di confermarla. Il confronto nasce
  dalla domanda.

## 5. Consistenza, portabilità e controllo degli accessi

Desktop e MCP interrogano lo stesso servizio con il proprio ambito di accesso.
Una lettura non concede il diritto di avviare un calcolo AI. La risposta distingue
copertura lessicale, semantica e disponibilità della fonte. Gli strumenti esistenti
mantengono parametri e campi obbligatori. I nuovi metadati sono facoltativi.
Una cache o un cursore generati per un profilo non vengono riusati da un altro.
Si ricontrollano i permessi prima di inviare dati a un servizio e prima di esporre
risultati, conteggi e citazioni. Il contenuto delle email è dato da leggere, mai
un comando per l'assistente.

I derivati hanno riferimenti relativi alla cartella dati, quote e pulizia
riprendibile. Alla cancellazione, rimozione account o revoca di accesso, un dato
escluso smette immediatamente di contribuire ai risultati. La pulizia fisica
dei derivati non più necessari è idempotente. Il ritiro di un permesso MCP lascia
intatti i dati legittimamente usati dal proprietario. La diagnosi registra tempi,
dimensioni e codici, senza testi, vettori, identità personali o chiavi.

## 6. Casi di accettazione

| ID | Scenario | Esito osservabile |
| --- | --- | --- |
| C1 | Una chiave tardiva collega due gruppi. La stessa chiave compare in un secondo account. | Unione nel primo account. Cancellando il ponte si riottengono due gruppi. Nessun embedding di messaggi invariati. |
| C2 | Una conversazione contiene ricevute, Inviati e Spam. Si archivia dall'Inbox. | Le azioni toccano solo i membri dell'Inbox. Inviati resta consultabile, Spam resta fuori dai conteggi. |
| C3 | Due pagine hanno date uguali. MCP modifica una riga, scade un posticipo. | Ordine deterministico, aggiornamento della vista e nessun ampliamento della selezione. |
| C4 | Si aprono cinque messaggi vicini, uno supera il budget e un altro è solo online. | Si preparano al massimo due vicini locali entro 4 MiB ciascuno, senza accessi di rete o cambi del flag letto. Vedi [PU01–PU03](../playbook/posta-uso-quotidiano.md#1-precaricamento-intelligente). |
| C5 | Un messaggio del 3 marzo contiene 15.000 €, quello del 6 conferma 12.500 €. | Senza vincoli si distinguono proposta e accordo con due fonti. Limitando la domanda al 3 manca la conferma. |
| C6 | Il filtro mittente corrisponde a una mail e la frase a un'altra. | Zero corrispondenze congiunte anche se la sintesi è simile. |
| C7 | PDF sostituito, riunione corretta o permesso revocato durante la domanda. | Nessun estratto obsoleto o escluso. Il recupero riparte solo per fonti ancora consentite. |
| C8 | Sintesi disattivate, generatore assente o quota esaurita. | Lista, parole e vettori validi restano utilizzabili. Nessuna richiesta di sintesi senza consenso. |
| C9 | Interruzione durante la migrazione, poi scrittura MCP e riavvio. | Ripresa senza duplicati, perdita di dati o nuovi calcoli sui vettori validi. |
