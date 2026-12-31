# Ritrovare una decisione tra email, allegati e riunioni

Una proposta e la sua accettazione possono trovarsi in due messaggi diversi. Qamille
trova il passaggio pertinente e ti permette di leggere come si è arrivati alla decisione.
Ogni citazione riporta al messaggio, al file o al punto della trascrizione.
Quando una fonte è assente o superata, Qamille lo segnala.

## Una trattativa, tre modi di cercare

Supponiamo che il fornitore invii un preventivo di **15.000 €** il 3 marzo.
Il 5 marzo propone uno sconto durante una riunione. Il 6 marzo ricevi la conferma
scritta di **12.500 €**. Il 7 marzo un altro messaggio fissa l'inizio dei lavori.

| Cosa vuoi sapere | Come cercare | Cosa trovi |
| --- | --- | --- |
| Dove compare il codice del preventivo? | Cerca `"PRV-418"` | Il messaggio o il documento indicizzato che contiene quella sequenza di termini. |
| Dove si parla dei lavori in ufficio? | Cerca per significato «ristrutturazione della sede» | Anche passaggi che parlano di «rifacimento dei locali». Apri il risultato per vedere il punto pertinente. |
| Quanto abbiamo concordato? | Chiedi all'assistente «Quale cifra è stata accettata per i lavori in ufficio? Confrontala con la prima offerta». | Con entrambe le fonti disponibili, la risposta distingue i 15.000 € proposti dai 12.500 € accettati e rimanda al PDF e alla conferma del 6 marzo. |

Se limiti la domanda al 3 marzo, la conferma del 6 resta fuori. Se hai solo il
preventivo, l'assistente può indicare il prezzo proposto e segnala che manca una
conferma. Per includere gli accordi verbali, estendi la domanda alle riunioni salvate
a cui hai accesso. Una citazione della trascrizione riapre il punto della registrazione
quando l'audio è disponibile.

## Leggere una conversazione

In **Posta in arrivo**, espandi la riga per vedere anche le tue risposte in Inviati.
L'anteprima principale e il conteggio dei messaggi da leggere seguono la vista aperta.
Se archivi la riga, le risposte visibili soltanto per contesto rimangono in Inviati.
Due account che ricevono la stessa email mantengono conversazioni separate.

La lista carica una pagina per volta. Aprendo una conversazione, Qamille legge i
messaggi necessari e può preparare le due righe vicine dai dati già sul dispositivo.
Il [precaricamento](posta-uso-quotidiano.md#1-passare-da-un-messaggio-allaltro)
lascia invariato lo stato di lettura e non consuma la quota di download IMAP.
Per mantenere la posta sul dispositivo attiva **Tieni tutta la posta offline** in
**Impostazioni → Posta → Archivio locale**.

## Cercare e controllare le fonti

- **Filtra prima di cercare.** Account, mittente, date, cartelle, esclusioni e frasi
  tra virgolette si applicano allo stesso messaggio. Due risposte diverse non possono
  soddisfare ciascuna metà dei criteri. Vedi la [guida ai filtri](ricerca-email-specifica.md#2-filtri-e-regole-di-ricerca).
- **Apri la corrispondenza.** La ricerca elenca i messaggi pertinenti, anche quando
  la posta è organizzata per conversazioni. Per un allegato mostra il nome del file.
  Puoi poi espandere lo scambio. Le risposte aggiunte per contesto restano distinte
  dai risultati della ricerca.
- **Guarda da dove viene una risposta.** Il menu **Fonti** dell'assistente elenca i
  messaggi trovati. Sotto «Stessa conversazione» ci sono quelli letti per capire lo
  scambio. Sotto «Non letta» quelli rimasti fuori per limiti di spazio del servizio.
  Se una parte della posta non era ricercabile, la risposta lo dice.
- **Salva i filtri.** Per ritrovare le PEC da leggere, scegli le caselle PEC e
  cerca `in:inbox is:unread`. Usa [Salva ricerca](posta-uso-quotidiano.md#4-salvare-una-ricerca)
  per riaprire la vista aggiornata dalla barra laterale.
- **Controlla la data.** L'assistente mostra le fonti in ordine cronologico e distingue
  proposta, modifica e conferma. Se due fonti si contraddicono, puoi aprirle entrambe.
  Una mail successiva sulla data dei lavori, da sola, non cambia l'importo.
- **Confronta posta e riunioni.** Nella domanda nomina la riunione, per esempio
  «Quale sconto abbiamo proposto in riunione per il preventivo PRV-418?». L'assistente
  legge anche appunti, trascrizioni e verbali delle riunioni incluse nella ricerca.
  Se una fonte viene corretta o esclusa mentre scrive, ricomincia da ciò che resta.
- **Decidi se usare i riassunti.** Si accendono per ogni account in **Impostazioni →
  Assistente → Riassunti delle conversazioni** e all'inizio sono spenti. La pagina
  dice quale servizio riceve il testo e quante richieste può fare al giorno, perché
  possono consumare credito. Di una conversazione lunga il servizio legge gli ultimi
  40 messaggi. I riassunti aiutano l'assistente a ritrovare un argomento e si leggono
  sopra il messaggio aperto. Le citazioni rimandano sempre agli originali. Puoi
  metterli in pausa. Se li spegni, Qamille li elimina con i loro vettori e conserva
  gli indici dei messaggi. Se cambi servizio, chiede di nuovo prima di inviare altro.

## Che cosa funziona senza server

| Situazione | Cosa resta disponibile |
| --- | --- |
| Nessun servizio di embedding collegato | Conversazioni, filtri, ricerca per parole e dati già salvati sul dispositivo. |
| Il servizio comprende solo testo | Ricerca per significato nel testo disponibile, compreso quello estratto dai documenti. La ricerca nel contenuto visivo richiede il supporto delle immagini. |
| L'assistente è spento | Ricerca per parole e, se configurata, per significato. Puoi aprire le fonti direttamente. |
| Scaricamento incompleto o quota raggiunta | Risultati sui contenuti disponibili. Verifica la copertura per account in **Impostazioni → Ricerca** prima di concludere che una mail manchi. |
| Un file è cambiato o manca l'originale | Qamille segnala la fonte da verificare. Puoi recuperarla quando torna disponibile. |

L'indicazione di copertura distingue parole, significato e contenuti saltati. Una ricerca
per parole completa può convivere con immagini ancora da elaborare. Puoi sospendere e
riprendere l'indicizzazione. La posta già disponibile continua ad aprirsi.

## Se cambia il modello

Chi amministra il server sceglie il servizio di embedding. Qamille ne legge le capacità.
Puoi usare modelli diversi nel tempo. Per confrontare una domanda con un documento,
i due vettori devono appartenere allo stesso spazio.

- Cambiare etichetta, leggere, archiviare o riunire due conversazioni conserva gli
  embedding validi. Una nuova risposta richiede di indicizzare solo i contenuti nuovi.
- Quando cambia la rappresentazione numerica, Qamille avvisa in **Impostazioni →
  Ricerca** e dice quante email sono da rifare. Decidi tu quando premere
  **Reindicizza**. Fino ad allora cerchi per parole. Cambiare soltanto il modello che
  scrive le risposte lascia intatti i vettori della posta.
- Se una parte dell'indice non è leggibile, la stessa pagina lo segnala.
  **Reindicizza** rifà solo le email interessate.
- Trasferendo Qamille, conserva [tutta la cartella dei dati](portable.md).
  Un cambio di computer con lo stesso servizio compatibile mantiene gli indici validi.

## Dopo un aggiornamento

La prima volta che apri l'archivio con una versione che salva le conversazioni,
Qamille le prepara in background. Funziona anche senza rete e senza server.
Intanto puoi leggere, scrivere e archiviare. Se chiudi l'app, il lavoro riprende
all'avvio successivo da dove era arrivato. Messaggi, allegati, bozze, attività,
promemoria e vettori restano come sono e nessun contenuto torna al servizio
di embedding.

Se un assistente collegato tramite MCP sta usando l'archivio, la preparazione
aspetta che si chiuda e riparte al primo avvio di Qamille successivo.

## Dove vanno i dati

Archivio, indici, collegamenti e riassunti salvati rimangono sul dispositivo. Trattali
come la posta stessa. Per calcolare i vettori, il server configurato riceve le parti
da elaborare e il testo delle ricerche per significato. Per rispondere, il servizio AI
riceve la domanda e i passaggi selezionati. Con i riassunti accesi riceve anche il
testo delle conversazioni degli ultimi 90 giorni, tranne la posta certificata. Un agente collegato tramite MCP può
consultare soltanto le fonti concesse al suo profilo.

[Indicizzazione e spazio](indicizzazione-completa.md) · [Server sul PC](server-sul-pc.md) ·
[Specifiche tecniche](specs/2026-12-27-conversazioni-e-ricerca-design.md) ·
[Piano e stato delle verifiche](superpowers/plans/2026-12-27-conversazioni-e-ricerca.md)
