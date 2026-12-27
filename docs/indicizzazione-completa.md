# Indicizzazione completa e incrementale della posta

Qamille organizza la posta in conversazioni e crea due indici di ricerca
indipendenti. Il primo trova parole e frasi. Il secondo cerca per significato
con il servizio scelto sul server. L'app indica la copertura di ciascun indice
e conserva sul dispositivo le relazioni con i messaggi originali.

## Copertura

La prima scansione copre la posta accessibile senza limite di anzianità.
Per [Gmail OAuth](gmail.md) usa l'inventario dei messaggi della Gmail API.
Sul percorso IMAP attraversa le cartelle accessibili.
Per ogni email elabora oggetto, mittente,
destinatari, data, corpo, allegati e immagini incorporate. Ogni parte conserva
il collegamento alla mail e alla posizione remota. I contenuti ricevuti servono
temporaneamente a costruire l'indice. L'opzione offline resta separata.

La copertura distingue testo, allegati e immagini. Il nome di un allegato
ricercabile non implica che ne sia stato elaborato il contenuto. I formati
illeggibili, le parti troppo grandi, gli errori di rete e la quota esaurita
restano visibili nel dettaglio dell'account.

## Esecuzione

1. `MailIndexService` salva l'avanzamento per account e sorgente. Alterna gli
   account e dà precedenza ai nuovi messaggi.
2. Con la Gmail API l'inventario e le [variazioni successive](specs/2026-12-27-gmail-api-design.md#4-variazioni-notifiche-e-ripresa)
   alimentano una coda per ID e revisione. Il cursore `historyId` indica
   l'avanzamento della sincronizzazione. Ogni indice tiene separatamente il
   proprio progresso. Con IMAP, `after_uid` cerca gli arrivi più recenti e
   `before_uid` prosegue verso lo storico. Un cambio di `UIDVALIDITY` richiede
   una nuova verifica degli identificativi della cartella.
3. Identità remote verificate e impronte del contenuto evitano di indicizzare
   più volte lo stesso messaggio visibile sotto etichette diverse. Un errore
   di una parte lascia proseguire le altre.
4. Ogni messaggio pubblica insieme tutti i suoi vettori, poi le parole e infine
   l'avanzamento. Dopo una sospensione si riparte dall'ultimo avanzamento
   confermato e si riusano i vettori già salvati. Una pausa temporanea del
   servizio preserva i tentativi della fonte.

## Memoria e spazio

Il desktop legge una pagina alla volta. Il lavoro in background rispetta i
limiti di lotto e di memoria e rilascia i dati temporanei dopo ogni operazione.
Il server applica i limiti dell'adattatore attivo. Il costo dei modelli sul
server è separato dalla memoria del desktop.

In **Archivio locale** ogni account ha il suo limite o spazio illimitato e
la scelta **Tieni tutta la posta offline**. Gli indici rientrano nella quota.
Se manca spazio, Qamille mostra quali contenuti restano esclusi e protegge
bozze, operazioni pendenti e copie offline esplicitamente protette.

## Indici e fonti

| Dato | Dove si trova | Quando si aggiorna |
| --- | --- | --- |
| Appartenenze e righe delle conversazioni | `store.sqlite` | All'arrivo di posta e quando cambiano legami, stato o visibilità. |
| Parole e posizioni | `search-lexical/<account>.sqlite` | Quando cambia il testo indicizzabile o la fonte viene rimossa. |
| Vettori dei passaggi | `search-vectors/<account>.sqlite` | Per gli ingressi nuovi, modificati o incompatibili con lo spazio in uso. |
| Riferimenti a riunioni e sintesi facoltative | Dati locali con permessi, revisione e origine | Quando cambia una dipendenza o l'utente revoca l'accesso. |

La migrazione delle conversazioni riusa gli identificativi della posta. L'app
verifica provenienza e formato dei vettori storici (`search-index/`,
`rag_index.bin`) e li sposta nel nuovo database senza ricalcolarli.
Riunire due gruppi o segnare una mail come letta lascia intatti gli embedding
delle fonti invariate. Un nuovo messaggio entra in lista anche se la generazione
del suo vettore è ancora in coda.

### Scelta del servizio

Il [server di calcolo](server-sul-pc.md) descrive il profilo attivo. L'app gli
invia i contenuti da elaborare secondo i permessi concessi. I vettori restano
sul dispositivo. Il modello usato per scrivere le risposte può cambiare
indipendentemente da quello usato per la ricerca.

Ogni messaggio dichiara lo spazio dei suoi vettori, con dimensione e metrica.
Stessa lunghezza o stesso nome da soli non garantiscono che due vettori siano
confrontabili. Quando lo spazio cambia, Qamille avvisa, dice quante email sono
da rifare e aspetta la conferma. Fino ad allora restano disponibili la posta e la
ricerca lessicale. Se torna il servizio di prima, i vettori rimasti valgono ancora.
Il [contratto degli embedding](specs/2026-12-27-embedding-design.md) descrive
anche la compatibilità con i server precedenti.

### Documenti, immagini e citazioni

Il modulo del [formato dei messaggi](formato-email.md) identifica la parte
nella busta corretta. Il server estrae il testo dei formati supportati e
divide il contenuto in passaggi. Un'immagine entra nella ricerca visiva
quando il profilo dichiara uno spazio condiviso fra domanda e immagine.
Con un servizio di solo testo restano cercabili nome del file e testo
eventualmente estratto. Se in seguito lo stesso servizio accetta anche le
immagini, Qamille calcola soltanto quelle mancanti. Una scansione priva di testo
leggibile può avere copertura visiva e nessuna corrispondenza letterale.

Un passaggio conserva il riferimento alla fonte con intervallo e impronta.
Prima di mostrare una citazione l'app verifica il contenuto locale o recupera
la versione corretta con i permessi disponibili. Se il file manca o la versione
è cambiata, il risultato indica il limite. Le sintesi automatiche, quando
abilitate, servono a trovare gli originali e hanno un ciclo di vita separato.

## Percentuale per account e ricerca BM25

La schermata **Ricerca** mostra quante email sono complete sul totale e
quali contenuti mancano. Il censimento Gmail usa `message.id` tramite API e
`X-GM-MSGID` tramite IMAP. Le rappresentazioni esadecimale e decimale
identificano la stessa email di una casella. Le etichette non sommano copie.
Si leggono fino a 500 identificativi alla volta, senza corpi. La stima
`resultSizeEstimate` da sola non certifica la copertura. Il totale è
un conteggio aggiornabile con **Riprova**. Gli arrivi già conosciuti possono
aumentarlo. Un provider senza identificativi globali resta senza percentuale
finché la scansione completa non permette un conteggio locale deduplicato.
La UI mostra una barra indeterminata durante il calcolo. Errori/contenuti
incompleti non contribuiscono alle email complete. Una rimozione per quota
impedisce di mostrare 100%. Il censimento ha un budget di 2 milioni di ID.
Oltre questo limite si prosegue senza totale anticipato.
Senza un server collegato l'indice è quello delle parole, e la percentuale conta
le email che vi sono entrate. Con un servizio di embedding collegato, la
copertura semantica indica quante fonti hanno vettori compatibili.
Finito ciò che si può fare, anche sotto il 100 % (contenuti incompleti, nessun
server, errore, pausa), l'evento `index-idle` toglie l'attività dall'indicatore.

Ogni account ha un database SQLite FTS5 `search-lexical/<account>.sqlite`,
contentless-delete, con termini, posizioni e lunghezze per BM25. Si indicizzano
oggetto, mittente, destinatari, corpo e testo estraibile degli allegati.
Il database evita di duplicare la riga sorgente. Termini e posizioni restano
dati personali da proteggere perché possono consentire ricostruzioni.

La ricerca normale della posta usa BM25 e applica account/filtri prima della
paginazione. Gli ordinamenti espliciti per data o vicinanza restano disponibili.
Assistente e ricerca semantica combinano i risultati BM25 e quelli vettoriali
con Reciprocal Rank Fusion (RRF). Per le frasi esatte FTS5 confronta la sequenza
dei termini secondo le regole del suo tokenizer. Anteprime e citazioni richiedono comunque la fonte. Se il
modello non è disponibile, l'indice lessicale già costruito resta interrogabile.

SQLite usa 8 MiB di cache per connessione e ordina i dati temporanei su disco. Il file
effettivo del database è conteggiato nella quota dell'account. Prima delle
scritture si riserva margine per transazione/journal e si impone un limite alle
pagine del database. Un fallimento non pubblica il nuovo file. La pulizia
elimina i record delle mail espulse e compatta l'indice. L'aggiornamento allo
stato v3 rilegge temporaneamente i contenuti per BM25 e riusa i vettori già
validi, senza ricomputarli.

Fonti: [SQLite FTS5](https://www.sqlite.org/fts5.html),
[identificativi Gmail](https://developers.google.com/workspace/gmail/imap/imap-extensions).

## Quote, recupero e coerenza

- L'ammissione delle scritture usa il consumo effettivo dopo la pulizia di una
  sola email alla volta. La quota attribuita a una riga per i contatori non è
  considerata spazio SQLite fisicamente liberato. L'ordine resta il più vecchio
  dello stesso account; bozze e stato locale protetto restano preservati.
- La compattazione consuma tutte le righe restituite da `incremental_vacuum` e
  mantiene un promemoria durevole finché riesce, anche se un tentativo precedente
  ha già eliminato i record. Un errore non viene trasformato in pulizia completata.
- Il repository rileva database lessicali mancanti o danneggiati, rende durevole
  lo stato da ricostruire e rimette in coda le email interessate. Le copie
  temporanee del database danneggiato restano conteggiate e vengono rimosse solo
  dopo il salvataggio dello stato di recupero. Gli errori reali di accesso restano
  visibili. Le email già parziali per contenuti non indicizzabili restano
  riprovabili esplicitamente, senza ritentare automaticamente file troppo grandi.
- Il cambiamento delle cartelle invalida il vecchio totale: la percentuale torna
  indeterminata fino al nuovo censimento. Un errore di lettura dello stato rimuove
  dall'interfaccia i vecchi contatori, evitando un 100% non più verificabile.
- Le ricerche indicizzate valutano sempre i metadati noti, comprese le etichette
  modificate senza cambio del MIME. Le espressioni sui contenuti incompleti
  distinguono vero, falso e sconosciuto: un ramo OR noto può soddisfare la query,
  mentre l'assenza in una parte mancante non soddisfa un'esclusione.

Un tentativo esplicito riammette anche i metadati delle attività espulse per
quota; il contenuto non viene ripristinato senza verifica e la quota viene
nuovamente applicata prima di dichiarare completa l'indicizzazione.

Prima della pulizia fisica viene salvato un intento durevole con gli ID
interessati. Se l'app si interrompe fra la rimozione di un vettore e il salvataggio
del repository, il riavvio rimette quelle voci in ricostruzione. La conferma del
nuovo limite resta una stima; l'ammissione definitiva usa spazio misurato e
compattazione effettiva, anche quando una quota SQLite attribuita a un messaggio
protetto avrebbe fatto rifiutare erroneamente una riduzione valida.

## Riferimenti

- [Uso della ricerca e dell'assistente](conversazioni-e-ricerca.md)
- [Appartenenza alle conversazioni e regole del contesto](specs/2026-12-27-conversazioni-e-ricerca-design.md)
- [Piano e criteri di verifica](superpowers/plans/2026-12-27-conversazioni-e-ricerca.md)
- [Misure storiche del prototipo di novembre 2026](storico/2026-11-indicizzazione.md)
