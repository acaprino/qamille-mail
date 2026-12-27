# Collaudo della migrazione Gmail

[Piano](../superpowers/plans/2026-12-27-gmail-api.md) · [Specifica](../specs/2026-12-27-gmail-api-design.md) · [Quote e fonti](../provider/gmail.md)

Questi sono casi da eseguire. Seguire il [profilo di collaudo](README.md#profilo-di-collaudo)
e usare il [simulatore Google](../../desktop/tests/support/fake-google/) esteso
dal passo 0. Bloccare la rete esterna. Ripristinare gli stessi dati sintetici tra
varianti indipendenti. Registrare versione, configurazione, azione, risultato
osservato, scostamenti, numero di richieste per metodo, byte, tempi e chiamate
di scrittura. In assenza della funzione o del simulatore segnare la prova bloccata.

## 0. Riferimento iniziale

| ID | Preparazione e azione | Risultato atteso |
| --- | --- | --- |
| G01 | Esporre la stessa casella con 50.000 ID via HTTP e IMAP. Assegnare due etichette a 1.000 email e nasconderne una a IMAP. | Conteggio per ID distinto e differenze spiegate per etichetta. Tempi e byte della prima pagina misurati separatamente dallo storico. |
| G02 | Collegare Gmail OAuth, Gmail con password per app, PEC ed esempio. Avviare lettura, sincronizzazione e invio simulato per ciascuna. | Ogni operazione resta nel proprio account. La password per app usa IMAP e SMTP, la PEC conserva busta e ricevute, l'esempio resta locale. |
| G03 | Attivare il confronto in lettura su una casella IMAP. Far arrivare una mail e modificare una bandierina in Gmail. | Solo la sorgente attiva pubblica eventi e comandi. Zero modifiche dal confronto. Nessuna notifica o regola duplicata. |

## 1. Accesso e quote

| ID | Preparazione e azione | Risultato atteso |
| --- | --- | --- |
| G04 | Negare IMAP e SMTP. Provare `gmail.modify`, solo `gmail.metadata`, API disabilitata e profilo diverso da quello collegato. | La modalità API funziona con il primo consenso. Le altre varianti espongono il problema specifico senza ampliare i permessi o associare dati all'account errato. |
| G05 | Simulare 401 risolto dal rinnovo, 401 ripetuto e 403 per policy. Provare una revoca mentre è in corso una lettura. | Un rinnovo ammesso per la lettura. Alla revoca o al rifiuto persistente si sospende la casella interessata e si scartano risposte tardive. Nessun segreto nei log. |
| G06 | Inviare un batch da 25 letture `metadata`, produrre un 403 di quota e un 429 con `Retry-After`. Simulare due processi, riavvio e limite di progetto. | Il lotto vale 500 unità secondo la tabella di riferimento. Le attese persistono, si riduce il lotto, il limite utente lascia proseguire le altre caselle compatibili e quello di progetto raggiunge tutte le caselle interessate. |

## 2. Identità e inventario

| ID | Preparazione e azione | Risultato atteso |
| --- | --- | --- |
| G07 | Migrare due volte un archivio con `X-GM-MSGID=18446744073709551615` e ID API `ffffffffffffffff`, thread distinto e due UID. Ripetere lo stesso ID in un secondo account. | Conversione esatta a 64 bit. Una riga per account, ID locali stabili, attività, file offline, bozze, promemoria e fonti preservati. |
| G08 | Provare righe senza ID verificato con uguali `Message-ID`, data e oggetto. Cambiare `UIDVALIDITY` e riutilizzare il vecchio UID. | Nessuna fusione automatica o modifica remota per analogia. Le associazioni dubbie sono isolate e visibili fino a verifica. |
| G09 | Aprire Inbox a freddo. Restituire in un batch HTTP 200 parti riuscite, un 404 e un 503. Interrompere dopo il commit di una pagina. | Elenco consultabile prima della scansione completa. Zero richieste `full`, `raw` o allegati per l'elenco. Solo la parte transitoria viene ritentata, il 404 viene verificato. Nessun duplicato alla ripresa o falso 100%. |

## 3. Cronologia e segnali

| ID | Preparazione e azione | Risultato atteso |
| --- | --- | --- |
| G10 | Da H0 far arrivare N e archiviare M durante l'inventario. Ritardare la vecchia pagina di M. Inviare variazioni in due pagine con ID non contigui, duplicati e campi generici ripetuti. | M resta archiviata e N compare una volta. Si applicano gli eventi specifici. Il cursore definitivo avanza solo alla fine. Le vecchie email recuperate non attivano regole. |
| G11 | Interrompere prima e dopo il commit intermedio, poi prima dell'avanzamento finale. Simulare `history.list` con 404. | Ripresa sicura dal cursore confermato. Nuova scansione dei metadati senza svuotare l'archivio. Una sola applicazione di ciascun effetto, nessuna cancellazione desunta da un elenco parziale. |
| G12 | Con accesso completo inviare dieci avvisi IDLE quasi simultanei e uno durante la sincronizzazione. Ripetere senza IDLE, con variazioni solo in Archivio e dopo il risveglio. | Al massimo una lettura History attiva per account e recupero dei cambiamenti sopraggiunti. Nessun `FETCH` su IDLE. Timer e risveglio recuperano i cambiamenti non segnalati. |

## 4. Lettura e indici

| ID | Preparazione e azione | Risultato atteso |
| --- | --- | --- |
| G13 | Aprire e indicizzare contemporaneamente la stessa fonte con due PDF omonimi, uno incluso e uno con `attachmentId`. Confrontare anche il file `raw` esportato. | Il recupero compatibile è condiviso. Ogni parte restituisce i propri byte. Il file esportato è identico al MIME fornito dal simulatore. Solo il gesto di lettura previsto può rimuovere `UNREAD`. |
| G14 | Cambiare etichetta e flag a una mail indicizzata. Riaprire con embedding disattivati e cercare per parole. Poi cambiare il contenuto di una fonte di prova. | Nessun nuovo vettore o download per la sola etichetta. FTS5 disponibile offline. La revisione cambiata invalida solo i riferimenti e i risultati derivati coinvolti. |
| G15 | Esaurire a turno budget IMAP, budget API, banda del gestore e spazio locale. Provare due account, PU01–PU03, ricerca remota interrotta e timer di ripresa. | La UI distingue le cause. Nessun passaggio automatico di protocollo. Le ricerche interrotte sono parziali. Il precaricamento non consuma quota. La ripresa non ripete le fonti già completate. |

## 5. Modifiche

| ID | Preparazione e azione | Risultato atteso |
| --- | --- | --- |
| G16 | Archiviare una fattura con due etichette. Rinominare una delle due dal web, segnare letto da un altro client e annullare l'archiviazione in Qamille. | `INBOX` torna presente, il nuovo nome e la lettura effettuata altrove sono conservati. Il messaggio mantiene lo stesso ID e non viene eliminato. |
| G17 | Confermare un'azione su 1.001 messaggi. Aggiungere una risposta al thread, simulare una parte non applicata e una risposta persa. | Ogni richiesta rispetta il limite di 1.000 ID. Si verificano gli effetti sui soli ID confermati. Nessuna azione sulla risposta nuova o ripetizione dei successi. |
| G18 | Provare spam, cestino e ripristino con una regola attiva. Riprodurre il medesimo arrivo tramite History, timer e riavvio. | Stato riconciliato anche senza ritorno automatico in Inbox. Una sola applicazione della regola. Nessuna chiamata `messages.delete` o `batchDelete`. |

## 6. Bozze e invii

| ID | Preparazione e azione | Risultato atteso |
| --- | --- | --- |
| G19 | Inviare con alias accettato, Ccn, allegato e riferimenti di risposta. Ripetere con alias in attesa, avvisi della bozza e doppio clic. | Il caso valido usa una sola `messages.send`. Destinatari corretti, Ccn non visibili a To e Cc, thread coerente e una copia in Inviati. Alias non autorizzato bloccato. |
| G20 | Aggiornare una bozza sul web dopo l'accodamento locale. Provare poi la revisione confermata con `drafts.send` e una consegna programmata. | Il conflitto conserva entrambe le versioni. Una bozza verificata produce una sola chiamata di invio, nessuna SMTP, nessuna `messages.send` aggiuntiva. Si riconcilia l'ID del messaggio inviato. |
| G21 | Accettare l'invio nel simulatore e perdere la risposta. Riavviare prima della comparsa in Inviati. Ripetere senza prova conclusiva e con due esiti plausibili. | Stato **Invio da verificare**. La corrispondenza certa chiude il tentativo. I casi dubbi restano visibili. Zero reinvii automatici e nessuna seconda consegna. |

## 7. Attivazione e ritorno

| ID | Preparazione e azione | Risultato atteso |
| --- | --- | --- |
| G22 | Trasferire una sola delle due caselle OAuth con una modifica pendente. Consegnare un risultato tardivo della generazione precedente. | La seconda casella resta invariata. Un solo trasporto scrive per operazione. Il vecchio risultato non sovrascrive lo stato della nuova generazione. |
| G23 | Tornare a IMAP con accesso completo, poi con solo `gmail.modify`. Mantenere un invio incerto e un contatore IMAP parzialmente consumato. | Nel primo caso si verificano UID e cartella e si conserva il consumo precedente. Nel secondo la rete resta sospesa e l'archivio è consultabile. Nessun reinvio. |
| G24 | Rieseguire G01 con gli stessi dati dopo la migrazione. Interrompere durante il recupero dei contenuti. Controllare anche account PEC, password per app e dati protetti. | Rapporto prima/dopo con tempi, costi, copertura e differenze motivate. Nessun invio o record duplicato, nessun dato protetto perso. Le altre caselle mantengono il proprio comportamento. |
