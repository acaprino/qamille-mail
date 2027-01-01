# language: it
@manual
Funzionalità: Qamille · Finestre, impostazioni e scorciatoie

  # docs/playbook/finestre.md · WIN-01
  Scenario: WIN-01 Avviare a freddo con archivio vuoto, Sample, archivio popolato e Professional con sessione…
    Dato un profilo di prova isolato con i dati e i servizi di «Avvio, navigazione e barra del titolo»
    Quando Avviare a freddo con archivio vuoto, Sample, archivio popolato e Professional con sessione simulata valida o scaduta. Riaprire senza rete.
    Allora La finestra disegna subito lo sfondo scelto, poi lo stato appropriato. Nessuna posta fittizia in un archivio normale, dati delle altre copie assenti. Professional richiede accesso quando serve.

  # docs/playbook/finestre.md · WIN-02
  Scenario: WIN-02 Aprire con tema di Windows chiaro, scuro e contrasto
    Dato un profilo di prova isolato con i dati e i servizi di «Avvio, navigazione e barra del titolo»
    Quando Aprire con tema di Windows chiaro, scuro e contrasto. Osservare il primo fotogramma, ridimensionare da ogni bordo e angolo.
    Allora Nessun lampo bianco o pagina di errore del browser. Su Windows 11 angoli e ombra nativi, contenuto interamente raggiungibile.

  # docs/playbook/finestre.md · WIN-03
  Scenario: WIN-03 Trascinare il titolo, fare doppio clic, premere Riduci a icona, Ingrandisci, Ripristina
    Dato un profilo di prova isolato con i dati e i servizi di «Avvio, navigazione e barra del titolo»
    Quando Trascinare il titolo, fare doppio clic, premere Riduci a icona, Ingrandisci, Ripristina. Su Windows 11 passare sul pulsante Ingrandisci, scegliere una zona, poi uscire dallo snap.
    Allora L'azione cambia la finestra una volta e aggiorna nome e icona. L'area dei pulsanti e delle schede non trascina il titolo. Ridotta a icona, la pagina sospende il disegno e riprende al ripristino.

  # docs/playbook/finestre.md · WIN-04
  Scenario: WIN-04 Con focus in un campo usare Alt+Spazio
    Dato un profilo di prova isolato con i dati e i servizi di «Avvio, navigazione e barra del titolo»
    Quando Con focus in un campo usare Alt+Spazio. Ripetere col tasto destro sul titolo. Provare Ripristina, Sposta, Ridimensiona, Riduci a icona, Ingrandisci, Chiudi, Ricarica la finestra ed Esci da Qamille.
    Allora Un menu di Windows con le voci pertinenti, localizzate. Chiudi usa la preferenza di chiusura. Ricarica e uscita rispettano gli editor aperti.

  # docs/playbook/finestre.md · WIN-05
  Scenario: WIN-05 Spostare e ridimensionare, uscire subito o dopo 500 ms, riaprire
    Dato un profilo di prova isolato con i dati e i servizi di «Avvio, navigazione e barra del titolo»
    Quando Spostare e ridimensionare, uscire subito o dopo 500 ms, riaprire. Ripetere ingrandita, minimizzata e nascosta, poi cambiare scala o scollegare il secondo monitor.
    Allora Rettangolo normale conservato, primo ripristino già disegnato. Ingrandita riparte ingrandita. Con monitor assente torna sullo schermo disponibile. Zoom e tema sopravvivono a una posizione non valida.

  # docs/playbook/finestre.md · WIN-06
  Scenario: WIN-06 Aprire Posta, Calendario, Rubrica, Riunioni, Assistente dalle schede
    Dato un profilo di prova isolato con i dati e i servizi di «Avvio, navigazione e barra del titolo»
    Quando Aprire Posta, Calendario, Rubrica, Riunioni, Assistente dalle schede. Ripetere in sequenza inversa mentre si ridimensiona passando per 1140, 860 e 620 px logici.
    Allora Una sola sezione selezionata. La scheda attiva conserva il focus al cambio di barra. Il lettore ritrova il messaggio valido al ritorno. Nessun falso totale zero durante l'attesa.

  # docs/playbook/finestre.md · WIN-07
  Scenario: WIN-07 Ridurre ed espandere la barra laterale, aprire il cassetto alla larghezza minima e chiuderlo…
    Dato un profilo di prova isolato con i dati e i servizi di «Avvio, navigazione e barra del titolo»
    Quando Ridurre ed espandere la barra laterale, aprire il cassetto alla larghezza minima e chiuderlo con Esc o scegliendo una voce. Provare tutte le icone in modalità ridotta, compresi il selettore degli account in testa e Cronologia, Impostazioni e avatar in fondo.
    Allora Gli stessi comandi rimangono riconoscibili e raggiungibili. Il cassetto non blocca la pagina dopo la chiusura. La preferenza della barra persiste.

  # docs/playbook/finestre.md · WIN-08
  Scenario: WIN-08 Dal selettore degli account in testa alla barra scegliere A, B, Tutti gli account
    Dato un profilo di prova isolato con i dati e i servizi di «Avvio, navigazione e barra del titolo»
    Quando Dal selettore degli account in testa alla barra scegliere A, B, Tutti gli account. Aprire ogni cartella dei due gruppi, richiudere e riaprire Etichette, scegliere ciascuna etichetta. Ripetere con più di sei etichette. Aprire il menu utente dalla riga in fondo.
    Allora Righe e selezione appartengono alla scelta. Etichette parte aperto fino a sei etichette, chiuso oltre, e chiuso dice quella scelta. Il menu apre Account di posta, Cronologia delle attività o Impostazioni, le ultime due come le icone nella stessa riga. Il cambio di sezione sostituisce le voci specifiche.

  # docs/playbook/finestre.md · WIN-09
  Scenario: WIN-09 Premere Cerca email, Palette comandi, Sincronizza posta, Attiva o disattiva l'aspetto scuro,…
    Dato un profilo di prova isolato con i dati e i servizi di «Avvio, navigazione e barra del titolo»
    Quando Premere Cerca email, Palette comandi, Sincronizza posta, Attiva o disattiva l'aspetto scuro, Nuovo messaggio. Causare un errore di sincronizzazione e usare Riprova.
    Allora Focus nel campo o pannello previsto. Una sola sincronizzazione attiva. Dopo ripristino sparisce l'errore. La bozza usa il mittente atteso.

  # docs/playbook/finestre.md · WIN-10
  Scenario: WIN-10 Far apparire insieme indicatore di registrazione, avviso di aggiornamento e sincronizzazione…
    Dato un profilo di prova isolato con i dati e i servizi di «Avvio, navigazione e barra del titolo»
    Quando Far apparire insieme indicatore di registrazione, avviso di aggiornamento e sincronizzazione fallita, anche con una notifica sopra l'area inferiore. Attivare ciascuna azione e Chiudi la notifica.
    Allora Registrazione apre Riunioni, Novità mostra le note, Riprova rilancia la sincronizzazione. Nessuna azione assorbe il clic destinato a un'altra, neppure a finestra stretta.

  # docs/playbook/finestre.md · KEY-01
  Scenario: KEY-01 Ctrl+K da Posta e da un'altra sezione
    Dato un profilo di prova isolato con i dati e i servizi di «Tastiera, input e accessibilità»
    Quando Ctrl+K da Posta e da un'altra sezione. Scrivere, premere Invio, aprire i filtri con freccia giù e tornare con Esc.
    Allora Ricerca nell'app, una sola esecuzione per conferma. Nessuna barra di ricerca del browser. Esc agisce sul livello aperto.

  # docs/playbook/finestre.md · KEY-02
  Scenario: KEY-02 Ctrl+Maiusc+K, digitare una parte del nome, usare frecce e Invio per ogni comando
    Dato un profilo di prova isolato con i dati e i servizi di «Tastiera, input e accessibilità»
    Quando Ctrl+Maiusc+K, digitare una parte del nome, usare frecce e Invio per ogni comando. Provare anche un termine assente ed Esc.
    Allora Cerca nella posta, Nuovo messaggio, Sincronizza posta, Posta in arrivo, Calendario, Rubrica, Riunioni, Assistente, Attività e Impostazioni aprono ciascuno la propria destinazione. Sincronizzazione già in corso non duplicata. Esc torna al controllo d'origine.

  # docs/playbook/finestre.md · KEY-03
  Scenario: KEY-03 Con scorciatoie a un tasto attive, premere N, R, E separatamente e tenerle premute
    Dato un profilo di prova isolato con i dati e i servizi di «Tastiera, input e accessibilità»
    Quando Con scorciatoie a un tasto attive, premere N, R, E separatamente e tenerle premute. Disattivarle, riavviare e ripetere.
    Allora Una nuova bozza, risposta al messaggio aperto, archiviazione di quel solo messaggio. Nessuna azione per la ripetizione del tasto o quando la preferenza è spenta.

  # docs/playbook/finestre.md · KEY-04
  Scenario: KEY-04 Usare R ed E su riga diversa dal lettore, durante apertura lenta di un altro messaggio,…
    Dato un profilo di prova isolato con i dati e i servizi di «Tastiera, input e accessibilità»
    Quando Usare R ed E su riga diversa dal lettore, durante apertura lenta di un altro messaggio, dentro un menu, una conferma, il compositore e con allegato aperto.
    Allora Nessuna risposta o archiviazione sul messaggio sbagliato o coperto. Nessuna azione del lettore nascosto.

  # docs/playbook/finestre.md · KEY-05
  Scenario: KEY-05 Usare ↑ e ↓ su elenco, lettore, barra laterale, menu e attività
    Dato un profilo di prova isolato con i dati e i servizi di «Tastiera, input e accessibilità»
    Quando Usare ↑ e ↓ su elenco, lettore, barra laterale, menu e attività. Ripetere con una sola colonna e gruppi chiusi, poi Invio.
    Allora Scorrimento delle sole righe visibili senza oltrepassare gli estremi. A una colonna la navigazione dell'elenco non segna come letto fino all'apertura. Negli altri controlli le frecce agiscono localmente.

  # docs/playbook/finestre.md · KEY-06
  Scenario: KEY-06 Creare due azioni annullabili, premere Ctrl+Z due volte
    Dato un profilo di prova isolato con i dati e i servizi di «Tastiera, input e accessibilità»
    Quando Creare due azioni annullabili, premere Ctrl+Z due volte. Ripetere con un'azione data a più messaggi insieme, con il fuoco nella barra dei selezionati e su una casella. Ripetere in editor con testo nuovo e dopo la scadenza.
    Allora L'ultima operazione ancora annullabile viene recuperata per prima, con tutti i messaggi a cui è stata data. Nell'editor cambia il solo testo. Dopo la scadenza l'azione conclusa rimane tale.

  # docs/playbook/finestre.md · KEY-07
  Scenario: KEY-07 Digitare N, R ed E in campi, selettori e aree modificabili
    Dato un profilo di prova isolato con i dati e i servizi di «Tastiera, input e accessibilità»
    Quando Digitare N, R ed E in campi, selettori e aree modificabili. Usare AltGr per @, parentesi e #. Con IME confermare un candidato con Invio, annullarlo con Esc.
    Allora Testo o selezione del controllo modificati. Nessun invio, cambio messaggio, annullamento esterno o ricerca anticipata.

  # docs/playbook/finestre.md · KEY-08
  Scenario: KEY-08 Usare Ctrl+=, Ctrl++, Ctrl+-, Ctrl+0, anche da tastierino e con focus nell'editor
    Dato un profilo di prova isolato con i dati e i servizi di «Tastiera, input e accessibilità»
    Quando Usare Ctrl+=, Ctrl++, Ctrl+-, Ctrl+0, anche da tastierino e con focus nell'editor. Provare Ctrl+Ins con Bloc Num spento.
    Allora Zoom dell'app, ripristino al valore iniziale e persistenza al riavvio. Ctrl+Ins copia. Nessun riavvio dell'editor e nessuna perdita di testo.

  # docs/playbook/finestre.md · KEY-09
  Scenario: KEY-09 Tentare F5, Ctrl+R, Ctrl+P, Ctrl+F, F12, pulsanti Indietro e Avanti del mouse e scorrimento…
    Dato un profilo di prova isolato con i dati e i servizi di «Tastiera, input e accessibilità»
    Quando Tentare F5, Ctrl+R, Ctrl+P, Ctrl+F, F12, pulsanti Indietro e Avanti del mouse e scorrimento oltre il bordo con due dita.
    Allora Nessuna ricarica, stampa o navigazione del browser. Si scorre il pannello previsto, senza trascinare la pagina intera.

  # docs/playbook/finestre.md · KEY-10
  Scenario: KEY-10 Usare clic destro, Maiusc+F10 e tasto Menu su spazio vuoto, etichetta, campo, selezione,…
    Dato un profilo di prova isolato con i dati e i servizi di «Tastiera, input e accessibilità»
    Quando Usare clic destro, Maiusc+F10 e tasto Menu su spazio vuoto, etichetta, campo, selezione, link, immagine e riga di posta. Provare ogni voce disponibile di modifica e copia, anche Incolla come testo semplice.
    Allora Menu adeguato al contesto, senza voci del browser. Il testo letto è selezionabile, etichette e icone restano ferme. Sulla riga compare solo il menu della posta, vicino al punto o alla riga.

  # docs/playbook/finestre.md · KEY-11
  Scenario: KEY-11 Passare con Tab e Maiusc+Tab, con lettore di schermo e in contrasto elevato su ogni riga,…
    Dato un profilo di prova isolato con i dati e i servizi di «Tastiera, input e accessibilità»
    Quando Passare con Tab e Maiusc+Tab, con lettore di schermo e in contrasto elevato su ogni riga, pulsante, scheda, casella, interruttore e selettore. Usare Spazio, Invio ed Esc.
    Allora Nome, azione, stato e focus distinguibili senza affidarsi al colore. Le finestre modali trattengono il focus. Nessun pulsante senza nome o irraggiungibile.

  # docs/playbook/finestre.md · KEY-12
  Scenario: KEY-12 Ripetere a 1440 × 900 e 1000 × 640, zoom 100%, 150% e 200%, densità diverse e movimento ridotto
    Dato un profilo di prova isolato con i dati e i servizi di «Tastiera, input e accessibilità»
    Quando Ripetere a 1440 × 900 e 1000 × 640, zoom 100%, 150% e 200%, densità diverse e movimento ridotto. Scrivere nei destinatari, oggetto e corpo mentre si cambia larghezza.
    Allora Il carattere va sempre al campo attivo. Scorrimento locale disponibile, comandi finali raggiungibili, niente sovrapposizioni bloccanti. Verificare anche la tastiera a schermo su dispositivo touch.

  # docs/playbook/finestre.md · TRAY-01
  Scenario: TRAY-01 In un profilo nuovo premere X, Alt+F4, Chiudi dal menu di sistema, Chiudi finestra dalla barra
    Dato un profilo di prova isolato con i dati e i servizi di «WIN-R7 — preferenza di chiusura non scrivibile»
    Quando In un profilo nuovo premere X, Alt+F4, Chiudi dal menu di sistema, Chiudi finestra dalla barra. Ripetere con l'interruttore disattivato.
    Allora Preferenza attiva di default. In tal caso la finestra si nasconde, il processo rimane, gli invii programmati e i promemoria simulati scattano. Da disattivata si avvia la chiusura con le relative protezioni.

  # docs/playbook/finestre.md · TRAY-02
  Scenario: TRAY-02 Alla prima chiusura provare OK, Esc, X dell'avviso e la scelta «Esci, e d'ora in poi chiudi…
    Dato un profilo di prova isolato con i dati e i servizi di «WIN-R7 — preferenza di chiusura non scrivibile»
    Quando Alla prima chiusura provare OK, Esc, X dell'avviso e la scelta «Esci, e d'ora in poi chiudi Qamille» su profili distinti.
    Allora Le prime tre lasciano Qamille nell'area di notifica, senza ripresentare il messaggio alla chiusura successiva. L'ultima esce e modifica la preferenza anche al riavvio.

  # docs/playbook/finestre.md · TRAY-03
  Scenario: TRAY-03 Ripristinare con clic sinistro sull'icona, clic destro → Mostra Qamille, secondo avvio dello…
    Dato un profilo di prova isolato con i dati e i servizi di «WIN-R7 — preferenza di chiusura non scrivibile»
    Quando Ripristinare con clic sinistro sull'icona, clic destro → Mostra Qamille, secondo avvio dello stesso profilo, notifica e link mailto. Ripetere da ridotta a icona.
    Allora Una sola finestra già disegnata, attiva e in primo piano. Seconda istanza terminata. La richiesta specifica apre la destinazione una volta sola.

  # docs/playbook/finestre.md · TRAY-04
  Scenario: TRAY-04 Scegliere Esci dall'icona e dal menu di sistema con bozza appena digitata, modifiche aperte…
    Dato un profilo di prova isolato con i dati e i servizi di «WIN-R7 — preferenza di chiusura non scrivibile»
    Quando Scegliere Esci dall'icona e dal menu di sistema con bozza appena digitata, modifiche aperte e registrazione simulata. Rifiutare ogni conferma a turno. Riprovare e confermare. Con un archivio di decine di migliaia di messaggi, scegliere Esci a finestra chiusa e guardare Gestione attività.
    Allora La finestra torna visibile prima delle domande. Senza domande, entro pochi secondi non resta nessun processo di Qamille né di WebView2, salvo quello di un assistente ancora aperto; se l'uscita non finisce entro 15 secondi la finestra torna e chiede se attendere. Rifiutare mantiene il lavoro e la X torna a seguire la preferenza. Confermare termina il processo senza duplicare bozze o risultati.

  # docs/playbook/finestre.md · TRAY-05
  Scenario: TRAY-05 Impostare 30 secondi per annullare, inviare al server finto ed uscire dopo 2 secondi
    Dato un profilo di prova isolato con i dati e i servizi di «WIN-R7 — preferenza di chiusura non scrivibile»
    Quando Impostare 30 secondi per annullare, inviare al server finto ed uscire dopo 2 secondi. Ripetere con invio rifiutato o ancora in corso, scegliendo Resta aperto ed Esci comunque su copie distinte.
    Allora Il server riceve una sola mail quando disponibile. Con errore compare un avviso e la bozza resta recuperabile. Esiti incerti segnalati senza reinvio automatico alla riapertura.

  # docs/playbook/finestre.md · TRAY-06
  Scenario: TRAY-06 Avviare con `--autostart`, attendere oltre 15 secondi e ripristinare
    Dato un profilo di prova isolato con i dati e i servizi di «WIN-R7 — preferenza di chiusura non scrivibile»
    Quando Avviare con `--autostart`, attendere oltre 15 secondi e ripristinare. Ripetere con un link mailto e dopo un riavvio richiesto dall'app da visibile e nascosta.
    Allora Da sola l'opzione prepara la pagina senza mostrare finestre. Con il link compare il compositore. Un riavvio mantiene la visibilità precedente e non riapre il link.

  # docs/playbook/finestre.md · TRAY-07
  Scenario: TRAY-07 Solo nella macchina virtuale, attivare «Avvia Qamille all’accesso a Windows» in una cartella…
    Dato un profilo di prova isolato con i dati e i servizi di «WIN-R7 — preferenza di chiusura non scrivibile»
    Quando Solo nella macchina virtuale, attivare «Avvia Qamille all’accesso a Windows» in una cartella con spazi. Uscire dalla sessione di prova e rientrare. Spegnere da Gestione attività, riaprire Generali e riattivare. Disattivare infine dall'app.
    Allora Una voce per utente, percorso fra virgolette, argomento `--autostart`. Lo stato segue Windows anche dopo l'aggiornamento. Alla disattivazione nessun avvio residuo. In demo la voce è assente.

  # docs/playbook/finestre.md · TRAY-08
  Scenario: TRAY-08 Avviare due copie portatili su profili distinti e simulare la migrazione da un vecchio avvio…
    Dato un profilo di prova isolato con i dati e i servizi di «WIN-R7 — preferenza di chiusura non scrivibile»
    Quando Avviare due copie portatili su profili distinti e simulare la migrazione da un vecchio avvio del worker per questa copia, per una copia assente e per una copia ancora esistente.
    Allora Identità, icone, dati e avvii indipendenti. Migra solo la voce propria, sparisce il riferimento obsoleto e rimane quello dell'altra copia esistente.

  # docs/playbook/finestre.md · TRAY-09
  Scenario: TRAY-09 Nel test con Windows simulato ritardare la prima lettura e poi il salvataggio
    Dato un profilo di prova isolato con i dati e i servizi di «WIN-R7 — preferenza di chiusura non scrivibile»
    Quando Nel test con Windows simulato ritardare la prima lettura e poi il salvataggio. Premere Spazio due volte e fare clic al centro di ciascun interruttore visibile mentre il comando è in corso. Rifiutare la scrittura e riprovare con Spazio.
    Allora Il comando resta disabilitato fino alla lettura. Una sola scrittura in corso, entrambe le opzioni bloccate. Al rifiuto si ripristina il valore, il messaggio sparisce al nuovo tentativo e il comando torna disponibile.

  # docs/playbook/finestre.md · TRAY-10
  Scenario: TRAY-10 Nel medesimo test simulare Windows che registra l'avvio automatico e restituisce un errore…
    Dato un profilo di prova isolato con i dati e i servizi di «WIN-R7 — preferenza di chiusura non scrivibile»
    Quando Nel medesimo test simulare Windows che registra l'avvio automatico e restituisce un errore subito dopo.
    Allora Errore leggibile, rilettura di Windows, avvio attivo e preferenza di chiusura invariata. Nessuna seconda registrazione.

  # docs/playbook/finestre.md · TRAY-11
  Scenario: TRAY-11 Con una lettura lenta di Generali, passare a Colori e densità e tornare
    Dato un profilo di prova isolato con i dati e i servizi di «WIN-R7 — preferenza di chiusura non scrivibile»
    Quando Con una lettura lenta di Generali, passare a Colori e densità e tornare. Fare arrivare la nuova risposta prima della precedente, con valori opposti. Ripetere chiudendo Impostazioni durante l'attesa.
    Allora Resta lo stato dell'ultima apertura. Nessun errore tardivo sopra l'altra schermata, nessuna scrittura spontanea.

  # docs/playbook/finestre.md · TRAY-12
  Scenario: TRAY-12 Modificare il tempo di annullamento senza salvare, attivare la permanenza nell'area di…
    Dato un profilo di prova isolato con i dati e i servizi di «WIN-R7 — preferenza di chiusura non scrivibile»
    Quando Modificare il tempo di annullamento senza salvare, attivare la permanenza nell'area di notifica, uscire scartando la modifica e rientrare. Ripetere con la sola opzione Windows.
    Allora Il tempo torna al valore iniziale, la preferenza Windows rimane attiva. Da sola non rende necessario «Salva modifiche» e non provoca una conferma di uscita.

  # docs/playbook/finestre.md · TRAY-13
  Scenario: TRAY-13 In Windows con contrasto elevato e Assistente vocale attraversare i comandi con Tab e Maiusc+Tab
    Dato un profilo di prova isolato con i dati e i servizi di «WIN-R7 — preferenza di chiusura non scrivibile»
    Quando In Windows con contrasto elevato e Assistente vocale attraversare i comandi con Tab e Maiusc+Tab. Provare Spazio, errore di scrittura e nuovo tentativo come in WIN-R7.
    Allora Ogni opzione ha nome e stato distinguibili anche senza colori. Il focus è visibile, la tastiera raggiunge di nuovo il controllo dopo il rifiuto e permette di correggerlo senza mouse.

  # docs/playbook/finestre.md · OS-01
  Scenario: OS-01 In Generali → Windows controllare Notifiche di Windows su Professional, libera, portatile e demo
    Dato un profilo di prova isolato con i dati e i servizi di «Notifiche, cronologia e integrazione con Windows»
    Quando In Generali → Windows controllare Notifiche di Windows su Professional, libera, portatile e demo. Attivare, disattivare e negare la scrittura nel profilo temporaneo.
    Allora Professional attiva di default, libera spenta, demo senza comando. La portatile spiega la registrazione per utente. Errore visibile e interruttori allo stato precedente se il salvataggio fallisce.

  # docs/playbook/finestre.md · OS-02
  Scenario: OS-02 Attivare uno alla volta Posta nuova in Posta in arrivo, Invii programmati non riusciti e…
    Dato un profilo di prova isolato con i dati e i servizi di «Notifiche, cronologia e integrazione con Windows»
    Quando Attivare uno alla volta Posta nuova in Posta in arrivo, Invii programmati non riusciti e Accessi da rinnovare. Generare tutti e tre gli eventi da finestra attiva, in secondo piano e nascosta, anche in Non disturbare.
    Allora Avviso solo per gli eventi abilitati e con Qamille fuori fuoco. In Non disturbare resta nel centro notifiche. Disattivando il generale nessun avviso nativo.

  # docs/playbook/finestre.md · OS-03
  Scenario: OS-03 Simulare prima sincronizzazione, storico e consegna nuova, poi l'arrivo simultaneo di tre…
    Dato un profilo di prova isolato con i dati e i servizi di «Notifiche, cronologia e integrazione con Windows»
    Quando Simulare prima sincronizzazione, storico e consegna nuova, poi l'arrivo simultaneo di tre messaggi ordinari. Aprire la notifica singola e quella cumulativa. Ripetere dopo avere spostato il messaggio, poi con un messaggio nuovo che lo storico legge prima della sincronizzazione.
    Allora Nessun avviso per lo storico o il primo allineamento. Il messaggio nuovo letto prima dallo storico si annuncia una volta sola. Singola con mittente e oggetto senza il corpo. Gruppo con conteggio per account. Clic apre la posta corretta anche se il messaggio è sparito.

  # docs/playbook/finestre.md · OS-04
  Scenario: OS-04 Seguire Copia codice con messaggi sintetici, anche solo HTML e con sole intestazioni locali
    Dato un profilo di prova isolato con i dati e i servizi di «Notifiche, cronologia e integrazione con Windows»
    Quando Seguire Copia codice con messaggi sintetici, anche solo HTML e con sole intestazioni locali.
    Allora La notifica dedicata nasconde oggetto e codice. La copia mantiene la mail da leggere. Con due codici diversi manca il pulsante.

  # docs/playbook/finestre.md · OS-05
  Scenario: OS-05 Simulare un invio programmato fallito, accesso casella scaduto, sessione server scaduta
    Dato un profilo di prova isolato con i dati e i servizi di «Notifiche, cronologia e integrazione con Windows»
    Quando Simulare un invio programmato fallito, accesso casella scaduto, sessione server scaduta. Cliccare ogni avviso con impostazioni in modifica. Ripetere l'errore prima e dopo il ripristino.
    Allora Dopo la domanda sulle modifiche si raggiungono rispettivamente Bozze, Account e Calcolo (Account Qamille in Professional). L'errore di accesso non genera avvisi ripetuti fino a ripristino.

  # docs/playbook/finestre.md · OS-06
  Scenario: OS-06 Impostare 0, 1, 9 e 10 non letti in arrivo
    Dato un profilo di prova isolato con i dati e i servizi di «Notifiche, cronologia e integrazione con Windows»
    Quando Impostare 0, 1, 9 e 10 non letti in arrivo. Cambiarne uno da un altro client finto. Cambiare lingua, nascondere e ripristinare.
    Allora Icona Windows senza pallino, poi 1, 9 e 9+. Il tooltip espone il totale reale nella lingua corrente. Il cambio esterno converge al controllo periodico, entro il ciclo di un minuto.

  # docs/playbook/finestre.md · OS-07
  Scenario: OS-07 Avviare indicizzazione completa di A e B a velocità diverse
    Dato un profilo di prova isolato con i dati e i servizi di «Notifiche, cronologia e integrazione con Windows»
    Quando Avviare indicizzazione completa di A e B a velocità diverse. Far attendere il server, terminare o interrompere un account e riportare in vista la finestra.
    Allora Barra sulla taskbar in base al più arretrato, gialla in attesa. Sparisce a completamento o interruzione di tutti. La sola posta nuova non riattiva la barra completata.

  # docs/playbook/finestre.md · OS-08
  Scenario: OS-08 Solo nella macchina virtuale, premere Usa Qamille per i link mailto e Apri le app…
    Dato un profilo di prova isolato con i dati e i servizi di «Notifiche, cronologia e integrazione con Windows»
    Quando Solo nella macchina virtuale, premere Usa Qamille per i link mailto e Apri le app predefinite di Windows. Annullare la scelta, poi assegnare MAILTO all'app di prova. Tornare in Generali. Premere Smetti sulla portatile.
    Allora La scelta è di Windows. La riga legge lo stato al ritorno. Smetti rimuove solo la registrazione della copia portatile. Nell'installata la rimozione compete al disinstallatore.

  # docs/playbook/finestre.md · OS-09
  Scenario: OS-09 Da app chiusa, nascosta, aperta o in ricarica, aprire un link mailto con indirizzo…
    Dato un profilo di prova isolato con i dati e i servizi di «Notifiche, cronologia e integrazione con Windows»
    Quando Da app chiusa, nascosta, aperta o in ricarica, aprire un link mailto con indirizzo contenente +, Cc, Ccn, oggetto e corpo multiriga. Provare anche un link non decodificabile.
    Allora Un solo compositore per link valido, dati espliciti compreso Ccn. Nessun allegato o invio automatico. Il link non valido non produce bozze vuote.

  # docs/playbook/finestre.md · OS-10
  Scenario: OS-10 Salvare un PDF sintetico e un messaggio esportato
    Dato un profilo di prova isolato con i dati e i servizi di «Notifiche, cronologia e integrazione con Windows»
    Quando Salvare un PDF sintetico e un messaggio esportato. Provare Annulla, Salva, Apri e Mostra nella cartella. Spostare la copia prima del clic e riprovare. Provare Stampa e annullare, poi scegliere la stampante PDF virtuale.
    Allora Dialoghi nativi con finestra proprietaria. Nessun file all'annullamento. File giusto selezionato o aperto, errore se assente. I download mantengono la protezione di Windows ove disponibile. Il PDF contiene solo i dati scelti.

  # docs/playbook/finestre.md · OS-11
  Scenario: OS-11 Aprire Attività in corso durante sincronizzazione, indicizzazione, storico, modello e…
    Dato un profilo di prova isolato con i dati e i servizi di «Notifiche, cronologia e integrazione con Windows»
    Quando Aprire Attività in corso durante sincronizzazione, indicizzazione, storico, modello e aggiornamento rubrica. Selezionare ogni riga. Simulare un'attività che non avanza.
    Allora Si raggiungono Posta in arrivo, Ricerca o Rubrica secondo l'operazione. Le conferme in corso restano informative. Il pannello segnala l'assenza di aggiornamenti senza simulare progressi.

  # docs/playbook/finestre.md · OS-12
  Scenario: OS-12 Generare un errore, un'azione annullata ed una da assistente fittizio
    Dato un profilo di prova isolato con i dati e i servizi di «Notifiche, cronologia e integrazione con Windows»
    Quando Generare un errore, un'azione annullata ed una da assistente fittizio. Aprire Cronologia delle attività dal menu utente e dalla barra estesa o ridotta. Usare Vedi tutta l'attività, Tutto, Azioni, Eventi, Errori.
    Allora Contatore degli errori da vedere, pannello o pagina coerenti con lo spazio. Righe per data, account, origine, stato e ora. Ogni filtro restituisce solo il sottoinsieme corretto.

  # docs/playbook/finestre.md · OS-13
  Scenario: OS-13 Caricare abbastanza eventi per più pagine
    Dato un profilo di prova isolato con i dati e i servizi di «Notifiche, cronologia e integrazione con Windows»
    Quando Caricare abbastanza eventi per più pagine. Premere Carica altri, interrompere la seconda risposta, premere Riprova. Ripetere con archivio vuoto, servizio assente o in errore.
    Allora Le righe precedenti restano, le nuove non si duplicano. Stati vuoto, errore e funzione indisponibile distinti.

  # docs/playbook/finestre.md · SET-01
  Scenario: SET-01 Aprire ogni sezione delle Impostazioni dalla barra, anche ridotta
    Dato un profilo di prova isolato con i dati e i servizi di «Generali, colori e densità»
    Quando Aprire ogni sezione delle Impostazioni dalla barra, anche ridotta. Modificare Il tuo nome, scegliere Salva modifiche e aprire una nuova bozza.
    Allora La sezione attiva corrisponde al titolo. Prima di modificare, Salva modifiche è disattivato. Dopo riavvio il mittente senza nome personalizzato usa il nuovo valore.

  # docs/playbook/finestre.md · SET-02
  Scenario: SET-02 Modificare più campi, premere Annulla modifiche
    Dato un profilo di prova isolato con i dati e i servizi di «Generali, colori e densità»
    Quando Modificare più campi, premere Annulla modifiche. Ripetere tentando di passare a Posta, aprire la palette ed uscire con Esci. Ripetere con le modifiche che hanno un salvataggio proprio (Archivio locale, permessi del profilo in Accesso agenti, Rubrica), passando anche a un'altra sezione. Provare Continua a modificare, Esc, Annulla modifiche e Salva.
    Allora Annullare ripristina gli originali. Continuare o Esc mantiene le modifiche in pagina. Salvare completa una volta l'azione richiesta. In caso di errore il lavoro rimane disponibile.

  # docs/playbook/finestre.md · SET-03
  Scenario: SET-03 Ritardare il salvataggio, modificare nuovamente un campo e simulare un aggiornamento…
    Dato un profilo di prova isolato con i dati e i servizi di «Generali, colori e densità»
    Quando Ritardare il salvataggio, modificare nuovamente un campo e simulare un aggiornamento arrivato da un altro client. Riprovare dopo rifiuto della scrittura.
    Allora La risposta precedente non cancella la modifica recente. I campi intatti si aggiornano. Nessuna uscita prematura o falsa conferma.

  # docs/playbook/finestre.md · SET-04
  Scenario: SET-04 Cercare una città senza rete in Fuso orario, scegliere Europe/Rome e America/New_York, poi…
    Dato un profilo di prova isolato con i dati e i servizi di «Generali, colori e densità»
    Quando Cercare una città senza rete in Fuso orario, scegliere Europe/Rome e America/New_York, poi Automatico. Salvare e confrontare messaggi, ricerca e calendario a cavallo di mezzanotte e dell'ora legale.
    Allora La ricerca della città è locale. L'istante resta lo stesso. Data visualizzata, filtri per giorno e orari degli eventi tengono conto del fuso scelto.

  # docs/playbook/finestre.md · SET-05
  Scenario: SET-05 Scegliere Italiano, English e Automatica
    Dato un profilo di prova isolato con i dati e i servizi di «Generali, colori e densità»
    Quando Scegliere Italiano, English e Automatica. Salvare a turno il formato automatico, it-IT, en-US, en-GB, fr-FR, de-DE, es-ES, pt-BR e ja-JP.
    Allora Lingua immediata, comprese le voci native e i menu dell'icona. Formato di data e ora corrispondente al valore salvato. Una scelta esplicita di lingua rimane indipendente dal formato.

  # docs/playbook/finestre.md · SET-06
  Scenario: SET-06 Salvare separatamente 5, 10, 15, 20 e 30 secondi per Tempo per annullare
    Dato un profilo di prova isolato con i dati e i servizi di «Generali, colori e densità»
    Quando Salvare separatamente 5, 10, 15, 20 e 30 secondi per Tempo per annullare. Archiviare e inviare al server finto, annullare appena prima e tentare dopo la scadenza.
    Allora Durata impostata rispettata. Operazione annullata senza effetto esterno. Alla scadenza una sola conferma. Esci anticipa la coda come in TRAY-05.

  # docs/playbook/finestre.md · SET-07
  Scenario: SET-07 Alternare Organizza la posta in arrivo e Suggerisci etichette nelle quattro combinazioni
    Dato un profilo di prova isolato con i dati e i servizi di «Generali, colori e densità»
    Quando Alternare Organizza la posta in arrivo e Suggerisci etichette nelle quattro combinazioni. Annullare e poi salvare. Sincronizzare messaggi sintetici distinti.
    Allora Persistono solo le scelte salvate. Classificazione e suggerimenti seguono le rispettive opzioni senza spostare o cancellare messaggi estranei.

  # docs/playbook/finestre.md · SET-08
  Scenario: SET-08 Cambiare Scorciatoie a un tasto e Aspetto, poi annullare una modifica separata del nome
    Dato un profilo di prova isolato con i dati e i servizi di «Generali, colori e densità»
    Quando Cambiare Scorciatoie a un tasto e Aspetto, poi annullare una modifica separata del nome. Provare Chiaro, Scuro e Automatico cambiando tema di Windows con email HTML aperta.
    Allora Le scelte immediate sopravvivono allo scarto del nome. Automatico segue Windows anche nell'email e nella cornice. Le modalità esplicite restano fisse.

  # docs/playbook/finestre.md · SET-09
  Scenario: SET-09 In Colori e densità provare ogni campione di Colore di accento, quindi Blu oceano di Qamille
    Dato un profilo di prova isolato con i dati e i servizi di «Generali, colori e densità»
    Quando In Colori e densità provare ogni campione di Colore di accento, quindi Blu oceano di Qamille. Provare Tenue, Equilibrato e Vivace in entrambi i temi.
    Allora Anteprima, controlli attivi e selezione aggiornati subito. Ripristino del blu disattivato quando è già il valore iniziale. Scelta mantenuta alla riapertura.

  # docs/playbook/finestre.md · SET-10
  Scenario: SET-10 Provare Compatta, Normale e Ampia
    Dato un profilo di prova isolato con i dati e i servizi di «Generali, colori e densità»
    Quando Provare Compatta, Normale e Ampia. Aprire la stessa mail, una composizione e una conferma con testi lunghi.
    Allora Le altezze cambiano senza perdere azioni, ordine di tabulazione, selezione o leggibilità. Nessun nuovo pannello richiede lo scorrimento orizzontale dell'intera pagina.

  # docs/playbook/finestre.md · SEC-01
  Scenario: SEC-01 In Account aprire Credenziali e usare Imposta una frase di trasferimento
    Dato un profilo di prova isolato con i dati e i servizi di «Credenziali e archivio locale»
    Quando In Account aprire Credenziali e usare Imposta una frase di trasferimento. Immettere 7 e 8 caratteri non bianchi, due valori diversi in Ripeti la frase, poi Annulla.
    Allora Salva la frase richiede lunghezza minima e ripetizione. Una mancata corrispondenza viene indicata. I campi rimangono mascherati e allo scarto si svuotano.

  # docs/playbook/finestre.md · SEC-02
  Scenario: SEC-02 Salvare una frase fittizia, riavviare, scegliere Cambia la frase e salvare un nuovo valore
    Dato un profilo di prova isolato con i dati e i servizi di «Credenziali e archivio locale»
    Quando Salvare una frase fittizia, riavviare, scegliere Cambia la frase e salvare un nuovo valore. Su copia separata premere Rimuovi la frase.
    Allora Stato Impostata coerente al riavvio. Sul trasferimento della copia aggiornata vale l'ultima frase. Dopo rimozione il profilo originale resta accessibile al suo utente.

  # docs/playbook/finestre.md · SEC-03
  Scenario: SEC-03 Aprire la sola copia di prova con un secondo utente Windows
    Dato un profilo di prova isolato con i dati e i servizi di «Credenziali e archivio locale»
    Quando Aprire la sola copia di prova con un secondo utente Windows. Premere Più tardi, riprovare l'accesso, scegliere Apri le credenziali con frase errata e poi corretta.
    Allora Nessuna perdita di posta. L'accesso protetto richiede di nuovo la frase. Con quella corretta l'utente di prova riapre le credenziali anche dopo riavvio.

  # docs/playbook/finestre.md · SEC-04
  Scenario: SEC-04 Da copia non apribile scegliere «Non la ricordo», controllare il focus su Annulla,…
    Dato un profilo di prova isolato con i dati e i servizi di «Credenziali e archivio locale»
    Quando Da copia non apribile scegliere «Non la ricordo», controllare il focus su Annulla, annullare, poi confermare Accedi di nuovo agli account. Simulare file indisponibili e usare Riprova.
    Allora Nessuna modifica prima della conferma. Il percorso dei dati precedenti viene indicato e le credenziali vengono messe da parte. Errori temporanei consentono un nuovo tentativo senza sostituire i file.

  # docs/playbook/finestre.md · STO-01
  Scenario: STO-01 Aprire Archivio locale senza account e con A e B
    Dato un profilo di prova isolato con i dati e i servizi di «Credenziali e archivio locale»
    Quando Aprire Archivio locale senza account e con A e B. Selezionare Account dell'archivio, alternare le risposte ritardando A. Premere Aggiorna lo stato dell'archivio, poi Riprova dopo un errore.
    Allora Lo stato vuoto invita a collegare un account. Spazio usato, protetto e rimovibile appartengono all'account visibile. Nessuna sostituzione con una risposta obsoleta.

  # docs/playbook/finestre.md · STO-02
  Scenario: STO-02 Scegliere Limitato
    Dato un profilo di prova isolato con i dati e i servizi di «Credenziali e archivio locale»
    Quando Scegliere Limitato. Provare Limite in GB vuoto, zero, negativo e positivo. Impostare un valore inferiore all'uso attuale e premere Salva l'archivio dell'account. Prima Annulla, poi Applica il limite e cancella le copie locali.
    Allora I valori non validi non si salvano. Prima della conferma i dati rimangono. Solo copie locali rimovibili di A possono sparire. Bozze, dati protetti, server e B rimangono invariati.

  # docs/playbook/finestre.md · STO-03
  Scenario: STO-03 Preparare anche un messaggio HTML con un'immagine incorporata e una su un sito
    Dato un profilo di prova isolato con i dati e i servizi di «Credenziali e archivio locale»
    Quando Preparare anche un messaggio HTML con un'immagine incorporata e una su un sito. Attivare Tieni tutta la posta offline, salvare, sincronizzare, scollegare il simulatore e riavviare. Leggere corpo e allegato, poi stampare il messaggio HTML. Ripetere con un archivio la cui posta era stata scaricata da una versione precedente. Tornare a Illimitato e riprovare con disco di prova pieno.
    Allora I contenuti già scaricati restano disponibili. Il messaggio HTML si apre e si stampa con la formattazione e l'immagine incorporata, quella sul sito chiede la rete. La posta scaricata da una versione precedente viene riscaricata in background una volta sola. Le lacune risultano esplicite. Nessuna cancellazione dei dati protetti per raggiungere il limite. Anche senza limite i download sospesi sono segnalati.

  # docs/playbook/finestre.md · STO-04
  Scenario: STO-04 Simulare pulizia incompleta e indice illeggibile
    Dato un profilo di prova isolato con i dati e i servizi di «Credenziali e archivio locale»
    Quando Simulare pulizia incompleta e indice illeggibile. Aggiornare lo stato, ripristinare lo spazio e riavviare l'indicizzazione.
    Allora Avviso specifico, possibilità di ripresa e indice danneggiato separato. Rileggere posta e bozze sintetiche dopo il recupero.

  # docs/playbook/finestre.md · SIG-01
  Scenario: SIG-01 Aprire Nuova firma
    Dato un profilo di prova isolato con i dati e i servizi di «Firme e alias»
    Quando Aprire Nuova firma. Lasciare prima Nome della firma vuoto, poi Testo della firma vuoto. Compilare entrambi e premere Salva firma. Riaprire dalla riga col nome.
    Allora Salvataggio solo con dati completi. Esiste una sola firma col nome e contenuto scelti. La riga riapre Modifica firma.

  # docs/playbook/finestre.md · SIG-02
  Scenario: SIG-02 Selezionare un frammento ed applicare grassetto, corsivo, sottolineato, carattere,…
    Dato un profilo di prova isolato con i dati e i servizi di «Firme e alias»
    Quando Selezionare un frammento ed applicare grassetto, corsivo, sottolineato, carattere, dimensione, colore e allineamento. Inserire collegamento, immagine di prova e tabella. Usare cancella formattazione, incolla formattazione, annulla e ripeti.
    Allora Ogni azione interessa solo la selezione o la posizione richiesta. Ripeti riapplica l'ultima modifica annullata. Dopo il salvataggio il contenuto resta leggibile.

  # docs/playbook/finestre.md · SIG-03
  Scenario: SIG-03 Passare tra Grafica, HTML e Affiancata
    Dato un profilo di prova isolato con i dati e i servizi di «Firme e alias»
    Quando Passare tra Grafica, HTML e Affiancata. Modificare da entrambe le viste, provare caratteri Unicode e una firma oltre 20.000 byte. Fare Annulla, Continua a modificare, poi Scarta su una seconda modifica.
    Allora Le viste concordano, il contenuto viene ripulito e il limite di sincronizzazione viene segnalato. Continuare conserva la modifica, scartare lascia l'ultima firma salvata.

  # docs/playbook/finestre.md · SIG-04
  Scenario: SIG-04 In Firma per indirizzo scegliere Account A e poi B
    Dato un profilo di prova isolato con i dati e i servizi di «Firme e alias»
    Quando In Firma per indirizzo scegliere Account A e poi B. Aprire il mittente principale. Selezionare Nessuna firma, Ultima usata e ciascuna firma nominata. Per ogni scelta provare Dopo il mio testo e In fondo alla conversazione. Salvare il mittente, comporre e rispondere.
    Allora Un solo blocco di firma dove previsto, nella posizione scelta rispetto alla citazione. Il mittente dell'altro account resta indipendente.

  # docs/playbook/finestre.md · SIG-05
  Scenario: SIG-05 Premere Aggiungi alias
    Dato un profilo di prova isolato con i dati e i servizi di «Firme e alias»
    Quando Premere Aggiungi alias. Inserire indirizzo vuoto, non valido e valido di prova, Nome mittente, firma e posizione. Con Gmail OAuth simulato inserire anche un indirizzo non verificato, poi verificarlo nel simulatore e salvare di nuovo. Con una password per le app leggere il testo sotto l'indirizzo. Salvare, modificare dalla riga alias, annullare una seconda modifica e aprire una bozza con l'alias.
    Allora Solo indirizzi ammessi salvati. Un indirizzo che Gmail non ha verificato è rifiutato, e l'errore dice come verificarlo. Con una password per le app il testo dice che Qamille non può controllarlo, e l'alias si salva. L'alias usa il nome e la firma assegnati. «Ultima usata» resta un'opzione del principale.

  # docs/playbook/finestre.md · SIG-06
  Scenario: SIG-06 Con Gmail OAuth simulato premere Importa alias da Gmail due volte
    Dato un profilo di prova isolato con i dati e i servizi di «Firme e alias»
    Quando Con Gmail OAuth simulato premere Importa alias da Gmail due volte. Includere un alias verificato, uno non verificato e uno già presente. Ripetere con errore.
    Allora Vengono aggiunti solo i nuovi verificati. Conteggio coerente per account. Alla seconda importazione nessun duplicato. Un errore non cancella le voci precedenti.

  # docs/playbook/finestre.md · SIG-07
  Scenario: SIG-07 Attivare il cestino di un alias e di una firma in uso
    Dato un profilo di prova isolato con i dati e i servizi di «Firme e alias»
    Quando Attivare il cestino di un alias e di una firma in uso. Annullare entrambe le domande, quindi scegliere Rimuovi alias ed Elimina firma su copie isolate. Riaprire elenco, mittenti e bozze.
    Allora Nessun cambiamento prima della conferma. L'alias rimane sul provider simulato. Spariscono i riferimenti alla firma eliminata senza perdere il testo delle bozze.

  # docs/playbook/finestre.md · IDX-01
  Scenario: IDX-01 In Ricerca avviare un censimento con messaggi duplicati tra cartelle e allegati incompleti
    Dato un profilo di prova isolato con i dati e i servizi di «Ricerca, assistente e calcolo»
    Quando In Ricerca avviare un censimento con messaggi duplicati tra cartelle e allegati incompleti. Alternare Includi Spam e Cestino per A e B.
    Allora Il totale conta messaggi unici. «Indice per parola» e «Indice per significato» mostrano conteggi distinti. Senza modello la barra per significato resta nascosta. Finché il totale è ignoto mancano percentuali e barre. La scelta delle cartelle vale per il singolo account.

  # docs/playbook/finestre.md · IDX-02
  Scenario: IDX-02 Premere Pausa, riavviare e scegliere Riprendi
    Dato un profilo di prova isolato con i dati e i servizi di «Ricerca, assistente e calcolo»
    Quando Premere Pausa, riavviare e scegliere Riprendi. Ripristinare gli allegati mancanti, premere Riprova contenuti incompleti e cercare una parola presente solo in uno di essi.
    Allora Durante la pausa non parte un altro lotto. Il recupero riprende dallo stato salvato. Il conteggio degli incompleti si riduce e il risultato diventa reperibile.

  # docs/playbook/finestre.md · IDX-03
  Scenario: IDX-03 Simulare server assente, modello mancante, quote esaurite, spazio insufficiente e indice di…
    Dato un profilo di prova isolato con i dati e i servizi di «Ricerca, assistente e calcolo»
    Quando Simulare server assente, modello mancante, quote esaurite, spazio insufficiente e indice di un modello diverso. Con il modello diverso leggere la pagina, uscire senza decidere e cercare. Premere Reindicizza dalla pagina Ricerca, poi da Calcolo (Account Qamille in Professional) su una seconda copia.
    Allora La ricerca per parole rimane. Il motivo del blocco è leggibile, con il numero di email da rifare. Senza una scelta non parte alcun calcolo. A disponibilità ripristinata il nuovo indice sostituisce quello precedente senza duplicare i risultati.

  # docs/playbook/finestre.md · IDX-04
  Scenario: IDX-04 Collegare un server che dichiara vettori di 768 valori e prompt propri, poi un altro server…
    Dato un profilo di prova isolato con i dati e i servizi di «Ricerca, assistente e calcolo»
    Quando Collegare un server che dichiara vettori di 768 valori e prompt propri, poi un altro server con lo stesso spazio a un altro indirizzo. Contare le richieste al servizio.
    Allora Indicizzazione e ricerca funzionano come con 256 valori. Al cambio di indirizzo nessun vettore viene ricalcolato.

  # docs/playbook/finestre.md · IDX-05
  Scenario: IDX-05 Indicizzare messaggi con immagini su un servizio di solo testo e cercare un testo
    Dato un profilo di prova isolato con i dati e i servizi di «Ricerca, assistente e calcolo»
    Quando Indicizzare messaggi con immagini su un servizio di solo testo e cercare un testo. Attivare poi le immagini nello stesso spazio.
    Allora Il testo è subito ricercabile. Dopo l'attivazione il servizio riceve soltanto le immagini.

  # docs/playbook/finestre.md · IDX-06
  Scenario: IDX-06 Cambiare modello sul server a metà di un messaggio lungo
    Dato un profilo di prova isolato con i dati e i servizi di «Ricerca, assistente e calcolo»
    Quando Cambiare modello sul server a metà di un messaggio lungo. Ripetere con risposte malformate dal simulatore e con un'attesa indicata dal server.
    Allora Nessun messaggio mescola vettori di due modelli. Una risposta non valida è segnalata e non consuma tentativi. Dopo l'attesa il lavoro riprende.

  # docs/playbook/finestre.md · IDX-07
  Scenario: IDX-07 A Qamille chiuso danneggiare una copia di `search-vectors/‹account›.sqlite`
    Dato un profilo di prova isolato con i dati e i servizi di «Ricerca, assistente e calcolo»
    Quando A Qamille chiuso danneggiare una copia di `search-vectors/‹account›.sqlite`. Riaprire, cercare, premere Reindicizza.
    Allora La ricerca per parole risponde. La pagina Ricerca segnala la parte illeggibile. Il file resta come `‹account›.unreadable` finché i vettori sono rifatti.

  # docs/playbook/finestre.md · IDX-08
  Scenario: IDX-08 A Qamille chiuso eliminare `search-lexical/‹account›.sqlite` da una copia con almeno 20.000…
    Dato un profilo di prova isolato con i dati e i servizi di «Ricerca, assistente e calcolo»
    Quando A Qamille chiuso eliminare `search-lexical/‹account›.sqlite` da una copia con almeno 20.000 messaggi, alcuni con allegati illeggibili. Riaprire. Mentre l'indice si ricostruisce leggere, archiviare, salvare una bozza e cercare. Uscire dopo pochi secondi e riaprire ancora. Alla fine cercare una parola di un messaggio con allegato illeggibile.
    Allora Ogni azione risponde subito. La pagina Ricerca mostra l'avanzamento, che riprende dopo il riavvio, e la ricerca trova le parole nei testi presenti sul dispositivo. Il messaggio con l'allegato illeggibile si trova. Il servizio di embedding non riceve richieste per i messaggi già elaborati.

  # docs/playbook/finestre.md · IDX-09
  Scenario: IDX-09 Collegare un server che dichiara lo spazio senza il nome del modello, poi uno che dichiara…
    Dato un profilo di prova isolato con i dati e i servizi di «Ricerca, assistente e calcolo»
    Quando Collegare un server che dichiara lo spazio senza il nome del modello, poi uno che dichiara una metrica sconosciuta. Con il secondo attendere cinque minuti e cercare.
    Allora Il primo indicizza come gli altri e mostra l'identificativo dello spazio al posto del nome. Per il secondo un solo avviso chiede di aggiornare il server o di avvisare chi lo gestisce. La ricerca per parole continua.

  # docs/playbook/finestre.md · AI-01
  Scenario: AI-01 In Assistente selezionare Regole integrate · offline e salvare
    Dato un profilo di prova isolato con i dati e i servizi di «Ricerca, assistente e calcolo»
    Quando In Assistente selezionare Regole integrate · offline e salvare. Chiedere un riassunto sintetico. Ripetere con Server Qamille quando disponibile sul simulatore.
    Allora Offline non invia richieste al modello remoto. L'uso del server mostra la destinazione, senza chiedere una chiave personale. Il server assente non viene offerto.

  # docs/playbook/finestre.md · AI-02
  Scenario: AI-02 Selezionare Anthropic, Compatibile con OpenAI e Ollama
    Dato un profilo di prova isolato con i dati e i servizi di «Ricerca, assistente e calcolo»
    Quando Selezionare Anthropic, Compatibile con OpenAI e Ollama. Inserire Modello, Endpoint locale di prova e Chiave API fittizia. Salvare, riaprire, lasciare vuota la chiave e salvare di nuovo. Cambiare endpoint o provider.
    Allora Destinazione aggiornata, campo mascherato, chiave conservata solo a destinazione invariata. Il nuovo destinatario non riceve la vecchia chiave. Nessun segreto nei messaggi o nella cronologia.

  # docs/playbook/finestre.md · AI-03
  Scenario: AI-03 Simulare cambio di provider del server
    Dato un profilo di prova isolato con i dati e i servizi di «Ricerca, assistente e calcolo»
    Quando Simulare cambio di provider del server. Richiedere un'azione, scegliere Conferma e ripetere. Cambiare nuovamente il provider mentre arriva la conferma o una risposta.
    Allora Fino al consenso valido nessun testo inviato alla nuova destinazione. Una conferma obsoleta richiede una nuova lettura. Una vecchia conversazione non appare nella nuova sessione.

  # docs/playbook/finestre.md · CPU-01
  Scenario: CPU-01 In Calcolo simulare errore di lettura e premere Riprova
    Dato un profilo di prova isolato con i dati e i servizi di «Ricerca, assistente e calcolo»
    Quando In Calcolo simulare errore di lettura e premere Riprova. Aprire la guida «Server sul tuo PC con Docker» con browser simulato. Scegliere Nessun server, poi Un server Qamille. Provare Collegati a un server e Annulla. In Professional aprire Account Qamille e provare Accedi a Qamille.
    Allora Stato ricaricato, collegamento richiesto al browser esterno. Il server è selezionato solo dopo la connessione. Il motore descritto in Riunioni segue subito la scelta. Senza server posta e ricerca per parole restano disponibili. In Professional non c’è la scelta del calcolo né la guida Docker.

  # docs/playbook/finestre.md · CPU-02
  Scenario: CPU-02 Nell’edizione libera simulare ricerca, trascrizione e assistente pronti, in download,…
    Dato un profilo di prova isolato con i dati e i servizi di «Ricerca, assistente e calcolo»
    Quando Nell’edizione libera simulare ricerca, trascrizione e assistente pronti, in download, assenti, e server irraggiungibile. Scollegare il dispositivo corrente sul simulatore e usare Accedi di nuovo. Provare Cambia server nell'edizione libera.
    Allora «Che cosa fa il server» dice per ogni funzione attiva, in preparazione o non configurata, senza nomi di modelli. In Professional la sezione manca. Un errore parziale non nasconde le sezioni caricate. La nuova sessione non riutilizza credenziali o risultati del server precedente.

  # docs/playbook/finestre.md · CPU-03
  Scenario: CPU-03 Aggiungere due dispositivi di prova
    Dato un profilo di prova isolato con i dati e i servizi di «Ricerca, assistente e calcolo»
    Quando Aggiungere due dispositivi di prova. Disattivare quello remoto con sincronizzazione attiva. Provare Annulla, poi confermare con e senza Revoca gli accessi alle caselle. Simulare errore, premere Riprova la revoca e ripetere solo i fallimenti parziali.
    Allora Nessuna disattivazione del dispositivo corrente. Gli esiti della disattivazione e delle revoche restano distinti. Si ritentano le revoche dovute senza annullare quelle riuscite.

  # docs/playbook/finestre.md · CPU-04
  Scenario: CPU-04 Scegliere Cambia password con password attuale errata, nuova di 9 e 10 caratteri, quindi…
    Dato un profilo di prova isolato con i dati e i servizi di «Ricerca, assistente e calcolo»
    Quando Scegliere Cambia password con password attuale errata, nuova di 9 e 10 caratteri, quindi credenziali di prova valide. Ripetere con Scollega gli altri dispositivi attivato e disattivato.
    Allora I dati mancanti o troppo brevi non partono. Il rifiuto non cambia la sessione. Dopo successo campi svuotati e sessioni remote coerenti con la scelta. Il comando è assente per account senza password.

  # docs/playbook/finestre.md · CPU-05
  Scenario: CPU-05 Con modifiche aperte usare Esci da questo dispositivo sia a server raggiungibile che…
    Dato un profilo di prova isolato con i dati e i servizi di «Ricerca, assistente e calcolo»
    Quando Con modifiche aperte usare Esci da questo dispositivo sia a server raggiungibile che irraggiungibile. Rientrare con un secondo utente di prova.
    Allora Un salvataggio necessario fallito impedisce l'uscita Professional. Un'uscita fuori rete segnala la voce residua sul server. L'utente successivo non eredita la sessione precedente.

  # docs/playbook/finestre.md · CPU-06
  Scenario: CPU-06 Solo con account fittizio sul simulatore, scegliere Elimina account
    Dato un profilo di prova isolato con i dati e i servizi di «Ricerca, assistente e calcolo»
    Quando Solo con account fittizio sul simulatore, scegliere Elimina account. Annullare, tentare con password errata, poi confermare. Su altro account senza password provare Interrompi accesso Google e Conferma con Google ed elimina.
    Allora Nessuna cancellazione in caso di annullamento o conferma fallita. Dopo esito positivo utente, chiavi e dispositivi rimossi dal simulatore una sola volta. Posta e indice locali restano.

  # docs/playbook/finestre.md · CPU-07
  Scenario: CPU-07 Con vecchi modelli di prova usare Apri la guida, Libera spazio, annullare e poi confermare…
    Dato un profilo di prova isolato con i dati e i servizi di «Ricerca, assistente e calcolo»
    Quando Con vecchi modelli di prova usare Apri la guida, Libera spazio, annullare e poi confermare Libera spazio. Scegliere Ho capito e riavviare.
    Allora Il simulatore registra la guida richiesta. Spariscono solo i vecchi modelli dopo conferma. Posta e indice restano. L'avviso chiuso non ritorna.

  # docs/playbook/finestre.md · SUB-01
  Scenario: SUB-01 Con fatturazione solo simulata far fallire il caricamento dei piani, premere Riprova,…
    Dato un profilo di prova isolato con i dati e i servizi di «Ricerca, assistente e calcolo»
    Quando Con fatturazione solo simulata far fallire il caricamento dei piani, premere Riprova, selezionare Abbonati per ogni piano ed usare Smetti di aspettare. Provare annullamento, pagamento rifiutato, in sospeso e accettato.
    Allora Prezzo, piano e ID coincidono. Nessun addebito reale. La sola apertura del checkout non abilita il servizio. Il successo confermato abilita il calcolo e chiude l'attesa.

  # docs/playbook/finestre.md · SUB-02
  Scenario: SUB-02 Aprire Gestisci abbonamento, variare il piano sul simulatore e premere Aggiorna
    Dato un profilo di prova isolato con i dati e i servizi di «Ricerca, assistente e calcolo»
    Quando Aprire Gestisci abbonamento, variare il piano sul simulatore e premere Aggiorna. Esaurire ogni quota, scegliere Passa a un piano più grande quando offerto. Simulare scadenza, Continua senza server e rinnovo.
    Allora Il portale richiesto appartiene al simulatore. Limite, consumo e rinnovo distinti per risorsa. Nessuna elaborazione non autorizzata. Posta e ricerca per parole sempre accessibili.

  # docs/playbook/finestre.md · MCP-UI-01
  Scenario: QFN-095 MCP-UI-01 · In Livello di accesso scegliere «Solo lettura», «Lettura e organizzazione» e «Lettura,…
    Dato un profilo di prova isolato con i dati e i servizi di «Accesso agenti e installazione negli assistenti»
    Quando In Livello di accesso scegliere «Solo lettura», «Lettura e organizzazione» e «Lettura, organizzazione e invio». Dopo Salva modifiche incrociare ciascuno con i tre valori di Permesso del profilo.
    Allora L'accesso effettivo è il più restrittivo. Con client fittizio provare lettura, bozza, organizzazione, invio e calendario remoto per ogni incrocio. Un rifiuto lascia invariati i dati.

  # docs/playbook/finestre.md · MCP-UI-02
  Scenario: QFN-096 MCP-UI-02 · Digitare in Profilo assistente un nome valido di 1 e di 80 caratteri, poi un nome vuoto, di…
    Dato un profilo di prova isolato con i dati e i servizi di «Accesso agenti e installazione negli assistenti»
    Quando Digitare in Profilo assistente un nome valido di 1 e di 80 caratteri, poi un nome vuoto, di 81 caratteri o con spazi. Passare da default ad altro profilo.
    Allora Valori non ammessi segnalati senza scrittura. Ogni profilo valido ritrova i propri permessi, nessuna eredità da quello precedente.

  # docs/playbook/finestre.md · MCP-UI-03
  Scenario: QFN-097 MCP-UI-03 · Disattivare Tutti gli account, scegliere separatamente A, B, entrambi o nessuno
    Dato un profilo di prova isolato con i dati e i servizi di «Accesso agenti e installazione negli assistenti»
    Quando Disattivare Tutti gli account, scegliere separatamente A, B, entrambi o nessuno. Disattivare Tutti i calendari, lasciare vuoto e poi indicare un calendario per riga. Salvare e riaprire.
    Allora Una lista vuota non concede accesso. Il client può operare solo sulle risorse esplicite. Riattivare Tutti per una categoria non modifica l'altra.

  # docs/playbook/finestre.md · MCP-UI-04
  Scenario: QFN-098 MCP-UI-04 · Alternare Consenti elaborazione AI di messaggi e meeting e Consenti eliminazione definitiva…
    Dato un profilo di prova isolato con i dati e i servizi di «Accesso agenti e installazione negli assistenti»
    Quando Alternare Consenti elaborazione AI di messaggi e meeting e Consenti eliminazione definitiva delle bozze. Tentare ciascuna azione su dati fittizi, con e senza permesso generale adeguato.
    Allora Nessun effetto se manca un'autorizzazione necessaria. Gli interruttori non ampliano il livello generale. L'eliminazione consentita riguarda solo la bozza scelta.

  # docs/playbook/finestre.md · MCP-UI-05
  Scenario: QFN-099 MCP-UI-05 · Modificare i permessi, provare a cambiare profilo, avviare il processo o installare
    Dato un profilo di prova isolato con i dati e i servizi di «Accesso agenti e installazione negli assistenti»
    Quando Modificare i permessi, provare a cambiare profilo, avviare il processo o installare. Premere Scarta modifiche ai permessi. Ripetere con Salva permessi assistenti, errore di caricamento e Ricarica permessi.
    Allora Le azioni incompatibili restano bloccate finché si decide. Salva modifiche generale non salva il profilo. Lasciando la sezione con i permessi in sospeso compare «Vuoi salvare le modifiche?». Il dato confermato si ritrova al riavvio.

  # docs/playbook/finestre.md · MCP-UI-06
  Scenario: QFN-100 MCP-UI-06 · Aprire e richiudere Configurazione da copiare nel client MCP
    Dato un profilo di prova isolato con i dati e i servizi di «Accesso agenti e installazione negli assistenti»
    Quando Aprire e richiudere Configurazione da copiare nel client MCP. Collegare un client di prova al profilo scelto. Premere Avvia background due volte e simulare un errore di avvio.
    Allora Configurazione selezionabile senza credenziali. Il client usa il profilo atteso. Processo attivo solo quando il programma lo rileva. Se si chiude subito dopo l'avvio compare un errore entro pochi secondi. Nessun successo dichiarato in anticipo e senza doppio invio di una bozza programmata.

  # docs/playbook/finestre.md · MCP-UI-07
  Scenario: QFN-101 MCP-UI-07 · Per Codex, Claude Code, Claude Desktop, ChatGPT Work e Claude Cowork alternare Collegamento…
    Dato un profilo di prova isolato con i dati e i servizi di «Accesso agenti e installazione negli assistenti»
    Quando Per Codex, Claude Code, Claude Desktop, ChatGPT Work e Claude Cowork alternare Collegamento MCP e Skill Qamille tra nessuna, singola ed entrambe le scelte supportate. Usare Controlla installazione e Annulla per ogni client.
    Allora Nessuna azione senza contenuto valido. Percorsi e interventi corrispondono al client, profilo e selezione. L'anteprima non scrive file. Cambiare selezione invalida la vecchia anteprima.

  # docs/playbook/finestre.md · MCP-UI-08
  Scenario: QFN-102 MCP-UI-08 · Ripetere il controllo e scegliere Installa oppure Prepara plugin, Prepara estensione e…
    Dato un profilo di prova isolato con i dati e i servizi di «Accesso agenti e installazione negli assistenti»
    Quando Ripetere il controllo e scegliere Installa oppure Prepara plugin, Prepara estensione e skill, Prepara estensione MCP, Prepara skill o Prepara integrazione quando disponibili. Aprire File salvati, Copie di sicurezza e Apri per completare.
    Allora Solo file previsti creati o aggiornati nel profilo isolato. Impostazioni preesistenti preservate. Il pacchetto da importare viene distinto dall'installazione conclusa. Riaprire la revisione non duplica la configurazione.

  # docs/playbook/finestre.md · MCP-UI-09
  Scenario: QFN-103 MCP-UI-09 · Simulare file occupato e configurazione cambiata durante l'anteprima, poi premere Riprova il…
    Dato un profilo di prova isolato con i dati e i servizi di «Accesso agenti e installazione negli assistenti»
    Quando Simulare file occupato e configurazione cambiata durante l'anteprima, poi premere Riprova il controllo.
    Allora Errore leggibile, nessuna sovrascrittura non confermata, nuova revisione obbligatoria. In anteprima web non vengono offerte modifiche al PC.

  # docs/playbook/finestre.md · MCP-UI-10
  Scenario: QFN-104 MCP-UI-10 · Con una regola del firewall che blocca il solo Qamille, chiedere al client di prova di…
    Dato un profilo di prova isolato con i dati e i servizi di «Accesso agenti e installazione negli assistenti»
    Quando Con una regola del firewall che blocca il solo Qamille, chiedere al client di prova di inviare una bozza. Togliere la regola entro un quarto d'ora. Ripetere lasciandola per oltre un quarto d'ora.
    Allora Nel primo caso il messaggio parte da solo, una volta, senza avvisi. Nel secondo un avviso chiede di decidere e nulla parte da sé, nemmeno tolta la regola.

  # docs/playbook/finestre.md · REC-01
  Scenario: REC-01 Simulare archivio non leggibile, WebView2 indisponibile e pagina che non completa l'avvio
    Dato un profilo di prova isolato con i dati e i servizi di «Recupero, aggiornamento e stabilità»
    Quando Simulare archivio non leggibile, WebView2 indisponibile e pagina che non completa l'avvio. Ripristinare la risorsa e usare Riprova o Ricarica la finestra. Su altra copia scegliere Chiudi Qamille.
    Allora Errore visibile in una finestra nativa, mai una pagina browser vuota permanente. Nuovo tentativo sullo stesso archivio. Nessun azzeramento dei dati esistenti.

  # docs/playbook/finestre.md · REC-02
  Scenario: REC-02 Digitare una bozza e attendere la conferma di salvataggio
    Dato un profilo di prova isolato con i dati e i servizi di «Recupero, aggiornamento e stabilità»
    Quando Digitare una bozza e attendere la conferma di salvataggio. Interrompere il solo renderer di prova, ripetere dopo il ripristino e osservare il limite di riavvii.
    Allora Al recupero una sola bozza, testo e allegati corretti. Dopo errori ravvicinati la scelta è esplicita, senza ciclo infinito. Nessun nuovo invio alla riapertura.

  # docs/playbook/finestre.md · REC-03
  Scenario: REC-03 Usare Ricarica la finestra durante un salvataggio fallito
    Dato un profilo di prova isolato con i dati e i servizi di «Recupero, aggiornamento e stabilità»
    Quando Usare Ricarica la finestra durante un salvataggio fallito. Provare Non ricaricare ed Esc, riparare l'archivio e riprovare. Su altra copia usare Ricarica comunque.
    Allora Il rifiuto conserva l'editor con il testo recente. Dopo il salvataggio si riapre la versione aggiornata. Forzare può perdere solo modifiche non salvate già segnalate.

  # docs/playbook/finestre.md · REC-04
  Scenario: REC-04 Simulare finestra bloccata in uso, in ricarica e alla chiusura
    Dato un profilo di prova isolato con i dati e i servizi di «Recupero, aggiornamento e stabilità»
    Quando Simulare finestra bloccata in uso, in ricarica e alla chiusura. Provare Attendi, Ricarica adesso e Chiudi Qamille nei rispettivi dialoghi.
    Allora Attendi lascia la sessione attiva e utilizzabile dopo il recupero. Nessuna doppia richiesta di uscita. Le altre scelte eseguono solo l'azione dichiarata.

  # docs/playbook/finestre.md · REC-05
  Scenario: REC-05 Simulare arresto del processo browser della sola copia in prova durante registrazione…
    Dato un profilo di prova isolato con i dati e i servizi di «Recupero, aggiornamento e stabilità»
    Quando Simulare arresto del processo browser della sola copia in prova durante registrazione sintetica, a finestra visibile e nascosta. Premere Riavvia Qamille oppure Chiudi Qamille.
    Allora Stato di visibilità mantenuto al riavvio. La registrazione interrotta è recuperabile secondo i frammenti validi disponibili e non produce due risultati.

  # docs/playbook/finestre.md · REC-06
  Scenario: REC-06 Preparare bozza, cambiamenti nelle impostazioni, registrazione e invio annullabile
    Dato un profilo di prova isolato con i dati e i servizi di «Recupero, aggiornamento e stabilità»
    Quando Preparare bozza, cambiamenti nelle impostazioni, registrazione e invio annullabile. Simulare prima annullamento della fine sessione, poi disconnessione Windows confermata.
    Allora L'annullamento non anticipa l'invio. Alla fine confermata salvataggi e arresto registrazione non aspettano un dialogo. Al rientro nessun invio duplicato, eventuale esito incompleto tracciato.

  # docs/playbook/finestre.md · REC-07
  Scenario: REC-07 Avviare la Professional di prova con aggiornamento assente, non valido e verificato dal…
    Dato un profilo di prova isolato con i dati e i servizi di «Recupero, aggiornamento e stabilità»
    Quando Avviare la Professional di prova con aggiornamento assente, non valido e verificato dal simulatore. Aprire Novità con note presenti o assenti. Premere Riavvia e aggiorna, rifiutare l'uscita nell'editor e poi riprovare.
    Allora Avviso solo per aggiornamento pronto. Novità solo con note disponibili. Un veto lascia l'avviso e la sessione. A conferma il simulatore riceve una sola installazione e la sessione riapre i dati.

  # docs/playbook/finestre.md · REC-08
  Scenario: REC-08 Nella macchina virtuale installare e aggiornare da pacchetti di collaudo già prodotti
    Dato un profilo di prova isolato con i dati e i servizi di «Recupero, aggiornamento e stabilità»
    Quando Nella macchina virtuale installare e aggiornare da pacchetti di collaudo già prodotti. Ripetere con avvio automatico spento e acceso, app attiva o nascosta. Provare disinstallazione annullata e confermata con conservazione dati.
    Allora Installazione utilizzabile dopo aggiornamento. La scelta di avvio è rispettata. Annullare conserva la copia. Alla rimozione non rimangono voce di avvio, identità delle notifiche o registrazione MAILTO della copia. L'archivio conservato è riapribile.

  # docs/playbook/finestre.md · REC-09
  Scenario: REC-09 Solo su immagine di prova ripristinabile con dati sintetici, confermare esplicitamente la…
    Dato un profilo di prova isolato con i dati e i servizi di «Recupero, aggiornamento e stabilità»
    Quando Solo su immagine di prova ripristinabile con dati sintetici, confermare esplicitamente la variante di disinstallazione con rimozione dati. Raffrontare con una seconda copia indipendente.
    Allora Vengono rimossi solo i dati della copia scelta. Nessuna modifica all'altra installazione, nessun accesso o processo residuo della prima al successivo ingresso.

  # docs/playbook/finestre.md · REC-10
  Scenario: REC-10 Misurare sei avvii
    Dato un profilo di prova isolato con i dati e i servizi di «Recupero, aggiornamento e stabilità»
    Quando Misurare sei avvii. Eseguire cinque cicli Posta → Calendario → Rubrica → Riunioni → Assistente → Posta a rete normale, lenta e assente. Ripetere su archivio grande durante sincronizzazione e registrazione sintetica.
    Allora Segnare tempo al primo contenuto, al pannello, alla prima riga valida e al lettore. Rilevare mediana, 95° percentile, memoria, CPU e blocchi. Confrontare con versione precedente a parità di dati e macchina. Fallire per crash, perdita di dati, contenuti errati o mancata ripresa.

  # docs/playbook/finestre.md · REC-11
  Scenario: REC-11 Lasciare per due ore una copia visibile e una nascosta alternando ogni 5 minuti…
    Dato un profilo di prova isolato con i dati e i servizi di «Recupero, aggiornamento e stabilità»
    Quando Lasciare per due ore una copia visibile e una nascosta alternando ogni 5 minuti sincronizzazione, apertura, composizione, salvataggio e ripristino della rete simulata. Uscire e riaprire.
    Allora Nessun accumulo di finestre, processi, attività o invii duplicati. Confrontare gli identificatori di ogni bozza e il registro delle consegne. Annotare l'andamento della memoria e i picchi di latenza.

  # docs/playbook/finestre.md · REC-12
  Scenario: REC-12 Aprire la copia con la versione nuova
    Dato un profilo di prova isolato con i dati e i servizi di «Archivio di una versione precedente»
    Quando Aprire la copia con la versione nuova. Durante i primi minuti leggere, archiviare, posticipare e annullare. Attendere due minuti e uscire con Esci.
    Allora La posta risponde subito. Messaggi, allegati, bozze, attività e promemoria coincidono con la versione precedente. I vettori sono passati in `search-vectors/` e `search-index/` contiene al più file `.unreadable`. Nessuna richiesta di rete o al server di calcolo. Ricollegando il server le cinque ricerche danno gli stessi risultati.

  # docs/playbook/finestre.md · REC-13
  Scenario: REC-13 Ripetere da capo e terminare il processo dopo pochi secondi
    Dato un profilo di prova isolato con i dati e i servizi di «Archivio di una versione precedente»
    Quando Ripetere da capo e terminare il processo dopo pochi secondi. Archiviare una mail tramite MCP, poi riaprire Qamille. Ripetere con il disco della copia quasi pieno e liberarlo.
    Allora L'archivio si riapre. Nessun messaggio perso o doppio. Le conversazioni comprendono la modifica fatta tramite MCP. Con il disco pieno la scrittura rifiutata non lascia modifiche a metà.

  # docs/playbook/finestre.md · REC-14
  Scenario: REC-14 Tenere aperto un client MCP della versione precedente e avviare la nuova
    Dato un profilo di prova isolato con i dati e i servizi di «Archivio di una versione precedente»
    Quando Tenere aperto un client MCP della versione precedente e avviare la nuova. Usare la posta, chiudere entrambi e riavviare la nuova. Aprire poi l'archivio con la versione precedente.
    Allora Con il client aperto la posta funziona e l'archivio mantiene il formato precedente. Al riavvio il formato cambia. La versione precedente segnala che serve un aggiornamento e non modifica nulla.
