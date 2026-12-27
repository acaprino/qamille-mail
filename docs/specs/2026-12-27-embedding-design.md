# Contratto degli embedding indipendente dal modello

Specifica del protocollo, dell'indice e della migrazione · 27 dicembre 2026

[Conversazioni e fonti](2026-12-27-conversazioni-e-ricerca-design.md) ·
[Guida alla ricerca](../conversazioni-e-ricerca.md) ·
[Piano e verifiche](../superpowers/plans/2026-12-27-conversazioni-e-ricerca.md)

## 1. Responsabilità

Qamille può usare qualunque modello per cui un adattatore espone il contratto
concordato. L'amministratore del server sceglie l'implementazione. L'app conosce
gli ingressi supportati, i limiti e le regole per confrontare i vettori. Un nome
commerciale, una dimensione fissa o un particolare tokenizer non fanno parte
delle regole della posta. Il generatore delle risposte, il trascrittore e il
servizio di embedding si configurano indipendentemente.

| Componente | Responsabilità |
| --- | --- |
| App, porta `ComputeGateway` | Richiede capacità, passaggi e vettori, valida la risposta e mantiene fissa la configurazione per la durata del lavoro. |
| Server e adattatore | Scelgono modello, tokenizer, preparazione di domanda e documento, dimensione supportata, codifica e limiti. Traducono gli errori e applicano i permessi di elaborazione. |
| App, porta `SearchGateway` | Conserva riferimenti e vettori, applica filtri e autorizzazioni, calcola similarità e combinazione con BM25, verifica le fonti. |
| Archivio delle conversazioni | Gestisce appartenenze, revisioni e cronologia senza chiamate di inferenza. |

Il cambio del fornitore resta soggetto alle regole di rete, consenso, accesso e
quota del [server](../../server/README.md#modello-di-embedding). Registrare un
adattatore non autorizza l'inoltro della posta a un servizio esterno.

## 2. Negoziazione

La risposta autenticata di `GET /health` espone un blocco opzionale
`embedding_profile`. Le API di calcolo v2 si usano solo dopo averne riconosciuto
la versione. Questo esempio descrive un servizio di solo testo.

```json
{
  "embedding_profile": {
    "version": 2,
    "space_id": "test-space-r3",
    "profile_id": "test-profile-r7",
    "dimensions": 768,
    "encoding": "float32",
    "metric": "cosine",
    "normalization": "l2",
    "inputs": ["text"],
    "roles": ["query", "document"],
    "chunker_id": "sentences-r2",
    "limits": { "batch": 8, "input_bytes": 32768 }
  }
}
```

I valori dell'esempio sono dati sintetici. Il client ricava i valori operativi
dalla risposta e applica anche i propri limiti di memoria e trasporto.

- **`space_id`** è l'identità stabile dello spazio vettoriale interoperabile.
  Copre revisione effettiva dei pesi, proiezione, trasformazioni per domanda e
  documento e pretrattamento delle modalità confrontabili. Una variazione che
  cambia i vettori in modo incompatibile assegna una nuova identità anche se
  nome, URL e numero di componenti rimangono identici.
- **`profile_id`** identifica la configurazione di esecuzione. Cambia quando
  cambia uno dei campi negoziati. Un nuovo limite di lotto cambia il profilo e
  lascia valido lo spazio. Gli identificativi sono opachi, persistenti, senza
  segreti e senza troncamenti. Si accetta equivalenza tra fornitori solo con una
  dichiarazione verificabile dello stesso spazio e della stessa preparazione.
- **`dimensions`, `encoding`, `metric`, `normalization`** definiscono la
  rappresentazione. La prima versione del lettore v2 accetta vettori densi
  `float32`, coseno con norma unitaria oppure prodotto scalare senza
  normalizzazione. Il confronto usa la metrica dichiarata. Altre combinazioni
  richiedono un adattatore o una nuova capacità negoziata. È vietato tagliare
  o riempire un vettore per adattarlo al file esistente.
- **`inputs` e `roles`** dichiarano testo, eventuali immagini e i ruoli supportati.
  Il percorso testuale richiede sia `query` sia `document`. La ricerca da testo
  a immagine è attiva solo se l'adattatore garantisce lo stesso spazio per le
  due modalità. Un servizio di solo testo continua a elaborare i testi estraibili.
- **`chunker_id`** identifica la segmentazione. Cambiarla ricalcola i confini
  delle parti interessate. I passaggi con identico ingresso effettivo e spazio
  compatibile possono riusare i vettori. **`limits`** limita i singoli ingressi e
  il numero di elementi per lotto. Numeri nulli, negativi, incongruenti o fuori
  dai limiti locali fanno rifiutare il profilo prima di allocare memoria.

L'amministratore verifica l'adattatore con ingressi sintetici prima di attivarlo.
Il servizio conserva le revisioni dichiarate. Una prova numerica può rilevare
una variazione inattesa, ma da sola non certifica l'equivalenza di due modelli.
Se l'identità è incerta, si sospende il confronto e si propone la ricostruzione.

### Richieste v2

Ogni richiesta è autenticata e porta il `profile_id` osservato. Il server lo
confronta con quello attivo prima del lavoro e prima della risposta. Il client
verifica il profilo restituito e la revisione della sorgente prima della scrittura.

| Operazione | Dati inviati | Risposta |
| --- | --- | --- |
| `POST /qamille/v2/chunks` | `profile_id`, titolo e testo UTF-8 canonico di una fonte | `profile_id`, `chunker_id` e intervalli `[start,end)` in byte sul testo inviato |
| `POST /qamille/v2/embeddings` | `profile_id`, ruolo `query` o `document`, elementi con indice, testo e titolo facoltativo | `profile_id`, `space_id` e un vettore per indice |
| `POST /qamille/v2/embeddings/image` | Byte e tipo della parte supportata, profilo in `X-Qamille-Embedding-Profile` | Stesso formato, un elemento con indice 0 |

Il client passa testo e ruolo all'adattatore. Prefissi di ricerca, token speciali
e istruzioni dipendono dal modello e si applicano una sola volta sul server. Gli
intervalli possono sovrapporsi, restano nei limiti del testo e rispettano i confini
UTF-8. La risposta di un lotto ammette ordine diverso e richiede indici univoci,
contigui da zero, quantità e dimensione esatte, valori finiti e norma valida.
Un lotto malformato non produce una scrittura parziale.

| Condizione | Comportamento |
| --- | --- |
| Profilo cambiato durante il lavoro, anche dopo sospensione del PC | `409 embedding_profile_changed`. Si scarta il lavoro incompleto, si rinnova il profilo e si verifica la compatibilità prima di riprendere. |
| `429`, indisponibilità temporanea, pressione di memoria | Pausa riprendibile, rispetto dell'attesa indicata e nessun tentativo perso per quella fonte. |
| Servizio scollegato, accesso scaduto, consenso o quota assenti | Sospensione esplicita, senza invio alternativo. Rimangono disponibili l'archivio e le parole. |
| Modalità assente, formato illeggibile o parte oltre i limiti | Copertura parziale per la parte, prosecuzione sulle altre. Il nome di un'immagine resta cercabile come testo. |
| Dati del profilo o vettori invalidi | Interruzione del lotto, indice valido intatto, errore distinguibile dalla mancanza di risultati. |

## 3. Scrittura e lettura dei vettori

La chiave di una fonte di posta include account, email, parte, revisione e intervallo.
Per la trascrizione identifica riunione, versione e segmento. Per una sintesi identifica
conversazione, revisione del contenuto e versione della sintesi. La chiave di riuso
include inoltre l'impronta dell'ingresso effettivo, titolo e ruolo compresi, e la
compatibilità dello spazio. Gli ID di gruppo e le etichette della posta restano
fuori dall'ingresso dei passaggi originali. Nessun riuso fra autorizzazioni diverse
che renda osservabile un contenuto escluso.

- **Manifesto locale.** Per account o raccolta e tipo di fonte registra versione
  del formato, spazio, dimensione, codifica, metrica, normalizzazione, generazione,
  stato e percorso relativo dei segmenti. Ogni segmento conserva un'identità
  verificabile e i riferimenti alle fonti. Si controllano dimensioni e lunghezze
  con aritmetica verificata prima della lettura. I file dei vettori non contengono
  una copia dei testi. Eventuali sintesi salvate hanno una propria politica di accesso.
- **Pubblicazione.** Un lavoro scrive un segmento temporaneo nella stessa area dati,
  lo rende durevole e lo pubblica con un nome univoco. Una transazione SQLite verifica
  sorgente, profilo, quota e generazione e aggiorna insieme riferimento, copertura e
  avanzamento. Il lettore usa solo segmenti pubblicati. Un riavvio ripulisce gli
  orfani e riprende i lavori pendenti. Un errore conserva l'ultima versione valida.
- **Recupero.** Una domanda usa esclusivamente segmenti compatibili e autorizzati.
  Durante una ricostruzione i risultati compatibili sono dichiarati parziali.
  Il cambio di spazio conserva l'indice lessicale e mette in pausa i confronti
  incompatibili. Il nuovo profilo riparte dopo conferma dell'utente. La vecchia
  generazione viene ritirata quando i lettori l'hanno rilasciata. Se la quota
  impedisce la coesistenza si propone di liberare spazio o ricostruire a lotti
  con copertura parziale esplicita. Nessuna cancellazione silenziosa della posta.
- **Ricerca.** La scansione esatta a memoria limitata è il riferimento di correttezza.
  Per raccolte grandi l'indice di vicini approssimati è un acceleratore locale
  sostituibile, partizionato per autorizzazioni e spazio. Si applicano i filtri prima
  della selezione dei migliori, si ricalcolano i punteggi dei candidati sui vettori
  originali e si usa la scansione esatta per filtri non supportati, insieme troppo
  piccolo, indice assente, obsoleto o danneggiato. Si includono le modifiche successive
  all'ultima costruzione. Perdita o ricostruzione dell'acceleratore non richiede
  inferenza. La scelta della libreria dipende dalle [misure del piano](../superpowers/plans/2026-12-27-conversazioni-e-ricerca.md#6-misure-e-decisione-sullacceleratore).

### Ricerca su più account

Una sola richiesta di embedding della domanda serve tutti gli account autorizzati
che usano lo stesso spazio compatibile e lo stesso servizio approvato. Due spazi
diversi richiedono due confronti separati. Se il profilo di una raccolta non
è disponibile, la raccolta contribuisce con le corrispondenze lessicali e la
risposta dichiara la copertura parziale. Il client non inoltra la domanda a un
vecchio server per recuperare uno spazio dismesso. La fusione usa le posizioni
nelle classifiche, evitando di confrontare direttamente i punteggi prodotti da
spazi diversi.

## 4. Compatibilità e costi di aggiornamento

| Evento | Dati da aggiornare | Resta valido |
| --- | --- | --- |
| Nuova indicizzazione delle conversazioni, riordino, unione o separazione | Appartenenze, righe e sintesi dei gruppi coinvolti | Vettori delle fonti invariate e BM25 |
| Letto, etichetta, posticipo, archivio | Stato, visibilità, ordinamento e conteggi | Vettori e testo indicizzato invariati |
| Nuovo messaggio o allegato corretto | Ingressi nuovi o cambiati, inclusi i passaggi che incorporano il nome del file, e sintesi dipendenti | Altre parti con identica rappresentazione |
| Rettifica del verbale | Segmenti cambiati e relazioni di versione | Posta e riunioni indipendenti |
| Cambio del generatore di testo | Eventuali nuove sintesi richieste | Embedding dei documenti e delle sintesi rimaste identiche |
| Aggiunta delle immagini nello stesso spazio | Parti visive mancanti | Vettori testuali compatibili |
| Cambio di servizio con equivalenza verificata | Profilo di esecuzione ed eventuali limiti | Segmenti compatibili |
| Cambia spazio, anche a parità di dimensione | Indice semantico delle raccolte interessate, comprese le sintesi attive | Archivio, conversazioni, BM25 e fonti |
| Cancellazione o rimozione dell'account | Revoca immediata, invalidazione dei derivati e pulizia dei file | Raccolte indipendenti |

**Lettore precedente.** Il protocollo v1 usa vettori di 256 componenti e la sua
procedura di segmentazione. Sono dettagli dell'adattatore v1. Un client nuovo
con un server v1 usa quel contratto solo se riconosciuto. Un server v2 espone v1
a un vecchio client solo quando può produrre il profilo v1 in modo fedele.
Altrimenti disattiva quell'elaborazione con un errore riconoscibile e preserva
la ricerca lessicale. Un profilo v2 malformato non autorizza un ripiego su v1.

**File precedenti.** La migrazione censisce `rag_index.bin` e
`search-index/<account>/<email>.bin`. Verifica ogni segmento, inclusi formato,
identità, dimensioni e fonte. Il segmento valido per email precede il record
monolitico duplicato. Per `SLRAG05` si risolve l'identità registrata con il
profilo storico. Per `SLRAG03` e `SLRAG04` si richiede provenienza documentata.
L'assenza di identità non assegna implicitamente il modello corrente. Un riferimento
incompleto non può alimentare una citazione. Si isolano i soli segmenti incompatibili
o illeggibili con un motivo visibile. La sola migrazione SQL effettua zero richieste
di embedding.

## 5. Prove di contratto

| ID | Prova con adattatori simulati | Esito |
| --- | --- | --- |
| E1 | Profili da 256 e 768 componenti, nomi arbitrari, ruoli con prefissi differenti | Stesso percorso applicativo. Nessuna costante di modello o taglio dei vettori nel dominio. |
| E2 | Stessa dimensione e nome, nuovo spazio. Poi URL diverso con spazio verificato invariato. | Il primo cambio blocca il confronto. Il secondo permette il riuso. |
| E3 | Servizio solo testo, poi immagini compatibili | Testo disponibile subito. Si recuperano soltanto le parti visive mancanti. |
| E4 | Profilo mutato fra due lotti o prima della risposta alla domanda | Nessun segmento misto e nessun risultato ottenuto da spazi incompatibili. |
| E5 | Indici duplicati, dimensione errata, valori non finiti, sovraccarico, intervalli UTF-8 invalidi | Nessun avanzamento falso. La pausa temporanea è distinta dal contenuto illeggibile. |
| E6 | Tutti i formati precedenti, file troncato e identità ignota | Riuso verificato, copertura parziale motivata e BM25 operativo. |
| E7 | Interruzione a ogni confine file/SQLite e disco pieno | Nessun riferimento pubblicato a file incompleti. Ripresa idempotente e quota rispettata. |
| E8 | Ricerca su un sottoinsieme autorizzato con modifiche recenti e acceleratore indisponibile | Scansione esatta entro il perimetro autorizzato e zero inferenze per ricostruire l'acceleratore. |
| E9 | Due account condividono il profilo attivo, un terzo conserva vettori di un profilo dismesso | Un solo vettore di domanda, BM25 per il terzo account, copertura parziale e nessuna chiamata al servizio precedente. |
