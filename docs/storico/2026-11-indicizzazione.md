# Indicizzazione della posta nel prototipo di novembre 2026

Archivio delle misure, degli strumenti e delle prove di quel prototipo.
Le dipendenze del modello, le soglie di memoria e i comandi citati qui si
riferiscono a quella configurazione. Il funzionamento del prodotto è descritto
nella [guida aggiornata](../indicizzazione-completa.md).

## Fonti del modello

- [Model card Google](https://ai.google.dev/gemma/docs/embeddinggemma/model_card_2).
- [Conversione ONNX](https://huggingface.co/onnx-community/embeddinggemma-2-ONNX),
  revisione fissata `daa72c51243991dfcaf9f9137d2c573d8f7790c0`.
- Preprocessing di riferimento: Hugging Face Transformers.js,
  `models/gemma4/image_processing_gemma4.js` e
  `models/embedding_gemma2/processing_embedding_gemma2.js` (Apache 2.0).

## Implementazione e limiti attuali

Il servizio `MailIndexService` usa porte separate per scansione/lettura dei
messaggi e scrittura dell'indice. Tauri avvia il lavoro in background. I
checkpoint sono salvati per account/cartella; una coda di tentativi mantiene
i messaggi falliti senza bloccare i successivi. Nuovi arrivi e storico si
alternano, così come gli account. La schermata Ricerca mostra pausa, ripresa,
contenuti incompleti e spazio insufficiente.

Il modello di ricerca (circa 288 MB) si installa da solo in background al primo
avvio dell'app Tauri, senza richiedere un pulsante; non parte nell'area di
esempio. Ogni file viene scaricato in `<nome>.part`: dopo una chiusura o una
perdita di rete il tentativo successivo chiede solo i byte mancanti (`Range`) e
verifica l'hash dell'intero file. Se il server ignora la richiesta parziale, il
file riparte da zero. I tentativi falliti ripartono dopo 30 secondi, poi con
attesa doppia fino a 15 minuti. La schermata Ricerca mostra percentuale e MB
scaricati, e «Riprova ora» dopo un'interruzione.

| Risorsa | Limite attuale |
|---|---|
| Processo modello su Windows | 1 GiB di memoria impegnata, imposto dal sistema; priorità ridotta, CPU con metà dei core logici per inferenza (minimo 2, massimo 6, calcolati all'avvio del processo), nessun caricamento GPU |
| Pressione memoria | Prima dell'avvio servono almeno 1.408 MiB disponibili; fra le richieste almeno 384 MiB. Si considera il minimo fra RAM disponibile e capacità di impegno residua di Windows. Dopo un guasto: attesa di 60 secondi. |
| Inattività | Rilascio del processo dopo 60–70 secondi senza richieste; encoder immagini caricato alla prima immagine, nessun accumulo di sessioni per account |
| Contenuti temporanei | MIME massimo 32 MiB; allegato massimo 25 MiB; documento estratto massimo 4 MiB; testo degli allegati complessivo massimo 8 MiB per email; massimo 1.000 parti MIME |
| Immagini e vettori | Decodifica immagine massimo 96 MiB / lato 16.384 px; 2.520 patch di ingresso; passaggi di testo da 256 token; record separati per email e ricerca dei vettori in streaming |

L'estrazione di documenti durante l'indicizzazione avviene nello stesso processo
limitato. Gli archivi Office hanno un limite sull'espansione. I contenuti
temporanei non vengono salvati nel repository delle email: restano riferimenti,
hash e vettori, che rientrano nella quota del relativo account. La manutenzione
del vecchio indice monolitico usa una lettura in streaming.

Sono implementati testo, documenti con testo estraibile e immagini statiche.
PDF di sole scansioni, file cifrati, audio/video e formati non estraibili sono
segnalati come copertura parziale; il supporto multimodale del modello non
significa che ogni decoder sia già collegato. Un file sopra i limiti non viene
considerato completamente indicizzato. La ricerca letterale di contenuti non
disponibili localmente richiede ancora il recupero/verifica della fonte: i
vettori consentono la ricerca semantica, non dimostrano una corrispondenza esatta.

La cancellazione remota viene gestita dalla sincronizzazione ordinaria; questa
prima scansione non è ancora una riconciliazione completa delle cancellazioni
storiche in ogni cartella. I vecchi comandi dell'interfaccia nativa conservano il
percorso di indicizzazione precedente; il flusso completo descritto qui è quello
dell'app Tauri. UI, repository JSON e buffer di rete non rientrano nel limite del
processo modello: non si dichiara un tetto di 1 GiB per l'intera applicazione.

Verifica ripetibile, senza account personali: `checks/download-indexing-model.ps1`
scarica i file pubblici con hash verificati in `checks/indexing-model`.
L'esempio `app/examples/embedding_probe.rs` prova testo, immagini, picco di memoria
del processo e rilascio. I test del servizio usano caselle simulate per controllare
ripresa, contenuti temporanei, nuovi arrivi, errori e isolamento tra account.

Prova reale del 2 novembre 2026, Windows, modello ONNX quantizzato fissato sopra:
picco di memoria impegnata 461 MiB con testo e 592 MiB includendo la foto pubblica
`cats.jpg` del dataset `Xenova/transformers.js-docs`. Rimisurata il 6 novembre 2026 con la nuova regola dei thread (6 su un PC da 22 core logici): 461 MiB con testo e 602 MiB con la stessa foto, quindi la memoria non cambia in modo apprezzabile. La ricerca testo→immagine
ha superato il confronto con un documento non pertinente; vettori finiti di
256 dimensioni e rilascio del processo verificati. È una misura di questa prova,
non una promessa di consumo identico per qualsiasi allegato. Il tetto imposto
dal sistema resta 1.024 MiB e, se non basta, l'elaborazione non viene marcata
come completata. Log: `checks/indexing-model-smoke.log`.

Verifiche completate:
- 47 test dei servizi, inclusi i 5 nuovi casi dell'indicizzazione: superati.
- 212 test unitari superati nella suite generale; il restante test HTTP del
  calendario è stato corretto per decodificare i blocchi e confrontare il JSON,
  poi ripetuto con successo. 5 test manuali risultano ignorati dalla suite.
- Controllo Rust/Tauri con `custom-protocol` e dipendenze bloccate: superato.
- Controllo Svelte senza errori e build dell'interfaccia: superati.

Le prove hanno usato messaggi simulati e il modello pubblico, senza accedere
a caselle personali. Questa verifica non equivale a una prova completa del
download di una casella IMAP reale o a una build release dell'eseguibile.

## BM25 e percentuali

Verifica dell'aggiornamento BM25/percentuali: 49 test dei servizi superati,
222 test unitari superati e 5 manuali ignorati; controllo Rust/Tauri con
dipendenze bloccate superato; Svelte senza errori o avvisi e build UI riuscita.
I casi nuovi verificano deduplicazione del totale, 50%/100%, contenuti incompleti,
quota, frasi/esclusioni, aggiornamento dell'indice, pulizia e paginazione della
posta con corpi disponibili solo online. Durante la regressione è stata corretta
anche la notifica IDLE rimasta in coda dopo la rimozione dell'account.
Log in `checks/bm25-*.log`. Non è stata eseguita una prova su una casella personale
né una nuova build release completa.

## Correzioni successive

Verifiche finali delle correzioni: **240 test unitari e 52 test dei servizi
superati**, 5 test manuali ignorati. Controllo Rust/Tauri con dipendenze bloccate
superato; Svelte senza errori o avvisi e build dell'interfaccia riuscita. Log:
`checks/review-fixes-unit-final.log`, `checks/review-fixes-services-final.log`,
`checks/review-fixes-tauri.log` e `checks/review-fixes-ui-build.log`.
