# language: it
@manual
Funzionalità: Qamille · Trasporto Gmail simulato

  # docs/playbook/gmail-api.md · G01
  Scenario: QGM-001 G01 · Esporre la stessa casella con 50.000 ID via HTTP e IMAP
    Dato un profilo di prova isolato con i dati e i servizi di «0. Riferimento iniziale»
    Quando Esporre la stessa casella con 50.000 ID via HTTP e IMAP. Assegnare due etichette a 1.000 email e nasconderne una a IMAP.
    Allora Conteggio per ID distinto e differenze spiegate per etichetta. Tempi e byte della prima pagina misurati separatamente dallo storico.

  # docs/playbook/gmail-api.md · G02
  Scenario: QGM-002 G02 · Collegare Gmail OAuth, Gmail con password per app, PEC ed esempio
    Dato un profilo di prova isolato con i dati e i servizi di «0. Riferimento iniziale»
    Quando Collegare Gmail OAuth, Gmail con password per app, PEC ed esempio. Avviare lettura, sincronizzazione e invio simulato per ciascuna.
    Allora Ogni operazione resta nel proprio account. La password per app usa IMAP e SMTP, la PEC conserva busta e ricevute, l'esempio resta locale.

  # docs/playbook/gmail-api.md · G03
  Scenario: QGM-003 G03 · Attivare il confronto in lettura su una casella IMAP
    Dato un profilo di prova isolato con i dati e i servizi di «0. Riferimento iniziale»
    Quando Attivare il confronto in lettura su una casella IMAP. Far arrivare una mail e modificare una bandierina in Gmail.
    Allora Solo la sorgente attiva pubblica eventi e comandi. Zero modifiche dal confronto. Nessuna notifica o regola duplicata.

  # docs/playbook/gmail-api.md · G04
  Scenario: QGM-004 G04 · Negare IMAP e SMTP
    Dato un profilo di prova isolato con i dati e i servizi di «1. Accesso e quote»
    Quando Negare IMAP e SMTP. Provare `gmail.modify`, solo `gmail.metadata`, API disabilitata e profilo diverso da quello collegato.
    Allora La modalità API funziona con il primo consenso. Le altre varianti espongono il problema specifico senza ampliare i permessi o associare dati all'account errato.

  # docs/playbook/gmail-api.md · G05
  Scenario: QGM-005 G05 · Simulare 401 risolto dal rinnovo, 401 ripetuto e 403 per policy
    Dato un profilo di prova isolato con i dati e i servizi di «1. Accesso e quote»
    Quando Simulare 401 risolto dal rinnovo, 401 ripetuto e 403 per policy. Provare una revoca mentre è in corso una lettura.
    Allora Un rinnovo ammesso per la lettura. Alla revoca o al rifiuto persistente si sospende la casella interessata e si scartano risposte tardive. Nessun segreto nei log.

  # docs/playbook/gmail-api.md · G06
  Scenario: QGM-006 G06 · Inviare un batch da 25 letture `metadata`, produrre un 403 di quota e un 429 con `Retry-After`
    Dato un profilo di prova isolato con i dati e i servizi di «1. Accesso e quote»
    Quando Inviare un batch da 25 letture `metadata`, produrre un 403 di quota e un 429 con `Retry-After`. Simulare due processi, riavvio e limite di progetto.
    Allora Il lotto vale 500 unità secondo la tabella di riferimento. Le attese persistono, si riduce il lotto, il limite utente lascia proseguire le altre caselle compatibili e quello di progetto raggiunge tutte le caselle interessate.

  # docs/playbook/gmail-api.md · G07
  Scenario: QGM-007 G07 · Migrare due volte un archivio con `X-GM-MSGID=18446744073709551615` e ID API…
    Dato un profilo di prova isolato con i dati e i servizi di «2. Identità e inventario»
    Quando Migrare due volte un archivio con `X-GM-MSGID=18446744073709551615` e ID API `ffffffffffffffff`, thread distinto e due UID. Ripetere lo stesso ID in un secondo account.
    Allora Conversione esatta a 64 bit. Una riga per account, ID locali stabili, attività, file offline, bozze, promemoria e fonti preservati.

  # docs/playbook/gmail-api.md · G08
  Scenario: QGM-008 G08 · Provare righe senza ID verificato con uguali `Message-ID`, data e oggetto
    Dato un profilo di prova isolato con i dati e i servizi di «2. Identità e inventario»
    Quando Provare righe senza ID verificato con uguali `Message-ID`, data e oggetto. Cambiare `UIDVALIDITY` e riutilizzare il vecchio UID.
    Allora Nessuna fusione automatica o modifica remota per analogia. Le associazioni dubbie sono isolate e visibili fino a verifica.

  # docs/playbook/gmail-api.md · G09
  Scenario: QGM-009 G09 · Aprire Inbox a freddo
    Dato un profilo di prova isolato con i dati e i servizi di «2. Identità e inventario»
    Quando Aprire Inbox a freddo. Restituire in un batch HTTP 200 parti riuscite, un 404 e un 503. Interrompere dopo il commit di una pagina.
    Allora Elenco consultabile prima della scansione completa. Zero richieste `full`, `raw` o allegati per l'elenco. Solo la parte transitoria viene ritentata, il 404 viene verificato. Nessun duplicato alla ripresa o falso 100%.

  # docs/playbook/gmail-api.md · G10
  Scenario: QGM-010 G10 · Da H0 far arrivare N e archiviare M durante l'inventario
    Dato un profilo di prova isolato con i dati e i servizi di «3. Cronologia e segnali»
    Quando Da H0 far arrivare N e archiviare M durante l'inventario. Ritardare la vecchia pagina di M. Inviare variazioni in due pagine con ID non contigui, duplicati e campi generici ripetuti.
    Allora M resta archiviata e N compare una volta. Si applicano gli eventi specifici. Il cursore definitivo avanza solo alla fine. Le vecchie email recuperate non attivano regole.

  # docs/playbook/gmail-api.md · G11
  Scenario: QGM-011 G11 · Interrompere prima e dopo il commit intermedio, poi prima dell'avanzamento finale
    Dato un profilo di prova isolato con i dati e i servizi di «3. Cronologia e segnali»
    Quando Interrompere prima e dopo il commit intermedio, poi prima dell'avanzamento finale. Simulare `history.list` con 404.
    Allora Ripresa sicura dal cursore confermato. Nuova scansione dei metadati senza svuotare l'archivio. Una sola applicazione di ciascun effetto, nessuna cancellazione desunta da un elenco parziale. Ciò che è arrivato dopo l'ultima lettura passa dalle regole senza avviso, anche se lo trova l'inventario.

  # docs/playbook/gmail-api.md · G12
  Scenario: QGM-012 G12 · Con accesso completo inviare dieci avvisi IDLE quasi simultanei e uno durante la…
    Dato un profilo di prova isolato con i dati e i servizi di «3. Cronologia e segnali»
    Quando Con accesso completo inviare dieci avvisi IDLE quasi simultanei e uno durante la sincronizzazione. Ripetere senza IDLE, con variazioni solo in Archivio e dopo il risveglio.
    Allora Al massimo una lettura History attiva per account e recupero dei cambiamenti sopraggiunti. Nessun `FETCH` su IDLE. Timer e risveglio recuperano i cambiamenti non segnalati.

  # docs/playbook/gmail-api.md · G13
  Scenario: QGM-013 G13 · Aprire e indicizzare contemporaneamente la stessa fonte con due PDF omonimi, uno incluso e…
    Dato un profilo di prova isolato con i dati e i servizi di «4. Lettura e indici»
    Quando Aprire e indicizzare contemporaneamente la stessa fonte con due PDF omonimi, uno incluso e uno con `attachmentId`. Confrontare anche il file `raw` esportato.
    Allora Il recupero compatibile è condiviso. Ogni parte restituisce i propri byte. Il file esportato è identico al MIME fornito dal simulatore. Solo il gesto di lettura previsto può rimuovere `UNREAD`.

  # docs/playbook/gmail-api.md · G14
  Scenario: QGM-014 G14 · Cambiare etichetta e flag a una mail indicizzata
    Dato un profilo di prova isolato con i dati e i servizi di «4. Lettura e indici»
    Quando Cambiare etichetta e flag a una mail indicizzata. Riaprire con embedding disattivati e cercare per parole. Poi cambiare il contenuto di una fonte di prova.
    Allora Nessun nuovo vettore o download per la sola etichetta. FTS5 disponibile offline. La revisione cambiata invalida solo i riferimenti e i risultati derivati coinvolti.

  # docs/playbook/gmail-api.md · G15
  Scenario: QGM-015 G15 · Esaurire a turno budget IMAP, budget API, banda del gestore e spazio locale
    Dato un profilo di prova isolato con i dati e i servizi di «4. Lettura e indici»
    Quando Esaurire a turno budget IMAP, budget API, banda del gestore e spazio locale. Provare due account, PU01–PU03, ricerca remota interrotta e timer di ripresa. Con 1.800 MB del giorno già consumati via API far arrivare un messaggio mentre l'indice della posta vecchia non è finito.
    Allora La UI distingue le cause. Nessun passaggio automatico di protocollo. Le ricerche interrotte sono parziali. Il precaricamento non consuma quota. La ripresa non ripete le fonti già completate. L'indice dei messaggi più vecchi di un giorno si ferma a 1.800 MB, quello del messaggio appena arrivato prosegue fino a 2.000.

  # docs/playbook/gmail-api.md · G16
  Scenario: QGM-016 G16 · Archiviare una fattura con due etichette
    Dato un profilo di prova isolato con i dati e i servizi di «5. Modifiche»
    Quando Archiviare una fattura con due etichette. Rinominare una delle due dal web, segnare letto da un altro client e annullare l'archiviazione in Qamille.
    Allora `INBOX` torna presente, il nuovo nome e la lettura effettuata altrove sono conservati. Il messaggio mantiene lo stesso ID e non viene eliminato.

  # docs/playbook/gmail-api.md · G17
  Scenario: QGM-017 G17 · Confermare un'azione su 1.001 messaggi
    Dato un profilo di prova isolato con i dati e i servizi di «5. Modifiche»
    Quando Confermare un'azione su 1.001 messaggi. Aggiungere una risposta al thread, simulare una parte non applicata e una risposta persa.
    Allora Ogni richiesta rispetta il limite di 1.000 ID. Si verificano gli effetti sui soli ID confermati. Nessuna azione sulla risposta nuova o ripetizione dei successi.

  # docs/playbook/gmail-api.md · G18
  Scenario: QGM-018 G18 · Provare spam, cestino e ripristino con una regola attiva
    Dato un profilo di prova isolato con i dati e i servizi di «5. Modifiche»
    Quando Provare spam, cestino e ripristino con una regola attiva. Riprodurre il medesimo arrivo tramite History, timer e riavvio. Ripetere con una regola sugli allegati, anche quando Gmail non risponde alla richiesta dei file, con un'azione dall'esito non visto e fermando la regola mentre Gmail risponde.
    Allora Stato riconciliato anche senza ritorno automatico in Inbox. Una sola applicazione della regola. I file si chiedono una volta per messaggio, senza aprirlo. Ciò che è rimasto in sospeso si chiude alla lettura successiva, anche senza posta nuova. Una regola fermata non chiede altro, e ciò che Gmail aveva già fatto risulta eseguito. Nessuna chiamata `messages.delete` o `batchDelete`.

  # docs/playbook/gmail-api.md · G19
  Scenario: QGM-019 G19 · Inviare con alias accettato, Ccn, allegato e riferimenti di risposta
    Dato un profilo di prova isolato con i dati e i servizi di «6. Bozze e invii»
    Quando Inviare con alias accettato, Ccn, allegato e riferimenti di risposta. Ripetere con alias in attesa, avvisi della bozza, doppio clic e una connessione a Gmail che non si apre, poi riaprirla.
    Allora Il caso valido usa una sola `messages.send`. Destinatari corretti, Ccn non visibili a To e Cc, thread coerente e una copia in Inviati. Alias non autorizzato bloccato. Senza connessione l'invio aspetta e parte da solo una volta sola, senza Invio da verificare.

  # docs/playbook/gmail-api.md · G20
  Scenario: QGM-020 G20 · Aggiornare una bozza sul web dopo l'accodamento locale
    Dato un profilo di prova isolato con i dati e i servizi di «6. Bozze e invii»
    Quando Aggiornare una bozza sul web dopo l'accodamento locale. Provare poi la revisione confermata con `drafts.send` e una consegna programmata.
    Allora Il conflitto conserva entrambe le versioni. Una bozza verificata produce una sola chiamata di invio, nessuna SMTP, nessuna `messages.send` aggiuntiva. Si riconcilia l'ID del messaggio inviato.

  # docs/playbook/gmail-api.md · G21
  Scenario: QGM-021 G21 · Accettare l'invio nel simulatore e perdere la risposta
    Dato un profilo di prova isolato con i dati e i servizi di «6. Bozze e invii»
    Quando Accettare l'invio nel simulatore e perdere la risposta. Riavviare prima della comparsa in Inviati. Ripetere senza prova conclusiva, con due esiti plausibili e con un messaggio alla stessa casella.
    Allora Stato Invio da verificare. La corrispondenza certa chiude il tentativo. I casi dubbi restano visibili. Zero reinvii automatici e nessuna seconda consegna. Il messaggio a sé stessi è una sola riga, in Posta in arrivo e in Inviati.

  # docs/playbook/gmail-api.md · G22
  Scenario: QGM-022 G22 · Trasferire una sola delle due caselle OAuth con una modifica pendente
    Dato un profilo di prova isolato con i dati e i servizi di «7. Attivazione e ritorno»
    Quando Trasferire una sola delle due caselle OAuth con una modifica pendente. Consegnare un risultato tardivo della generazione precedente.
    Allora La seconda casella resta invariata. Un solo trasporto scrive per operazione. Il vecchio risultato non sovrascrive lo stato della nuova generazione.

  # docs/playbook/gmail-api.md · G23
  Scenario: QGM-023 G23 · Tornare a IMAP con accesso completo, poi con solo `gmail.modify`
    Dato un profilo di prova isolato con i dati e i servizi di «7. Attivazione e ritorno»
    Quando Tornare a IMAP con accesso completo, poi con solo `gmail.modify`. Mantenere un invio incerto e un contatore IMAP parzialmente consumato.
    Allora Nel primo caso si verificano UID e cartella e si conserva il consumo precedente. Nel secondo la rete resta sospesa e l'archivio è consultabile. Nessun reinvio.

  # docs/playbook/gmail-api.md · G24
  Scenario: QGM-024 G24 · Rieseguire G01 con gli stessi dati dopo la migrazione
    Dato un profilo di prova isolato con i dati e i servizi di «7. Attivazione e ritorno»
    Quando Rieseguire G01 con gli stessi dati dopo la migrazione. Interrompere durante il recupero dei contenuti. Controllare anche account PEC, password per app e dati protetti.
    Allora Rapporto prima/dopo con tempi, costi, copertura e differenze motivate. Nessun invio o record duplicato, nessun dato protetto perso. Le altre caselle mantengono il proprio comportamento.
