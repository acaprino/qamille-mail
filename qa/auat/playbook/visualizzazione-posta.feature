# language: it
@manual
Funzionalità: Qamille · Visualizzazione e collegamento account

  # docs/playbook/visualizzazione-posta.md · V01
  Scenario: QVI-001 V01 · Porta il mouse sul titolo della cartella
    Dato un profilo di prova isolato con i dati e i servizi di «Elenco e lettore»
    Quando Porta il mouse sul titolo della cartella. Confronta riga aperta e seconda riga. Misura la larghezza della riga e del pulsante di apertura.
    Allora Completa e Fissa sono nascosti su entrambe. In assenza di altri controlli restano meno di 16 px fuori dal pulsante di apertura. Oggetto e anteprima usano la larghezza disponibile fino al margine e agli indicatori.

  # docs/playbook/visualizzazione-posta.md · V02
  Scenario: QVI-002 V02 · Passa sulla seconda riga, spostati sul pulsante Fissa, poi torna al titolo della cartella
    Dato un profilo di prova isolato con i dati e i servizi di «Elenco e lettore»
    Quando Passa sulla seconda riga, spostati sul pulsante Fissa, poi torna al titolo della cartella. Ripeti dopo un clic sull’oggetto.
    Allora I due comandi compaiono solo sulla riga puntata. Restano raggiungibili durante lo spostamento. All’uscita la larghezza torna al valore iniziale anche sulla riga selezionata. Il solo passaggio lascia la mail da leggere.

  # docs/playbook/visualizzazione-posta.md · V03
  Scenario: QVI-003 V03 · Con il mouse fuori, raggiungi la riga corrente da tastiera
    Dato un profilo di prova isolato con i dati e i servizi di «Elenco e lettore»
    Quando Con il mouse fuori, raggiungi la riga corrente da tastiera. Premi Tab due volte, poi Maiusc+Tab. Sposta il focus fuori dall’elenco.
    Allora Il focus visibile passa da Apri a Completa e Fissa e torna indietro. Nessun salto su azioni di altre righe. Quando il focus esce, la riga recupera lo spazio.

  # docs/playbook/visualizzazione-posta.md · V04
  Scenario: QVI-004 V04 · Su schermo tattile, tocca Fissa sulla seconda mail senza aprirla
    Dato un profilo di prova isolato con i dati e i servizi di «Elenco e lettore»
    Quando Su schermo tattile, tocca Fissa sulla seconda mail senza aprirla. Togli il fissaggio e ripeti con Completa e Annulla.
    Allora Le azioni si raggiungono al primo tocco. La puntina cambia stato una sola volta. Il lettore resta sul messaggio iniziale. Annulla ripristina la seconda riga.

  # docs/playbook/visualizzazione-posta.md · V05
  Scenario: QVI-005 V05 · Apri il testo semplice con due righe, «città» e 240 caratteri consecutivi
    Dato un profilo di prova isolato con i dati e i servizi di «Elenco e lettore»
    Quando Apri il testo semplice con due righe, «città» e 240 caratteri consecutivi. Seleziona e copia il corpo.
    Allora Accenti e ritorni a capo coincidono con l’originale. La sequenza lunga va a capo senza allargare il pannello.

  # docs/playbook/visualizzazione-posta.md · V06
  Scenario: QVI-006 V06 · Apri il rapporto con tabella al 100%, prima intestazione «Status» all’1%, poi «Job» e…
    Dato un profilo di prova isolato con i dati e i servizi di «Elenco e lettore»
    Quando Apri il rapporto con tabella al 100%, prima intestazione «Status» all’1%, poi «Job» e «Annotations». Ridimensiona e cambia tema a messaggio aperto.
    Allora «Status» occupa una riga. Misura i rettangoli del testo con un Range nella cella. Sei righe con una lettera ciascuna sono una regressione. Le celle rimangono allineate.

  # docs/playbook/visualizzazione-posta.md · V07
  Scenario: QVI-007 V07 · Sotto la tabella controlla il link lungo 240 caratteri oltre al dominio
    Dato un profilo di prova isolato con i dati e i servizi di «Elenco e lettore»
    Quando Sotto la tabella controlla il link lungo 240 caratteri oltre al dominio. Ripeti con una tabella di larghezza fissa superiore al pannello.
    Allora Il link resta intero e va a capo. Il rapporto normale non scorre lateralmente. Se il mittente impone una larghezza eccessiva, tutto il contenuto resta raggiungibile nel lettore e la finestra mantiene le sue dimensioni.

  # docs/playbook/visualizzazione-posta.md · V08
  Scenario: QVI-008 V08 · Verifica il paragrafo arabo con direzione da destra a sinistra
    Dato un profilo di prova isolato con i dati e i servizi di «Elenco e lettore»
    Quando Verifica il paragrafo arabo con direzione da destra a sinistra. Alterna tema chiaro e scuro e riapri la mail.
    Allora Direzione, ordine delle parole, accenti e leggibilità restano corretti. Il tema del documento segue quello del lettore.

  # docs/playbook/visualizzazione-posta.md · V09
  Scenario: QVI-009 V09 · Attiva Blocca immagini remote
    Dato un profilo di prova isolato con i dati e i servizi di «Elenco e lettore»
    Quando Attiva Blocca immagini remote. Apri la newsletter con immagini e sfondi esterni. Conta le richieste intercettate prima e dopo Carica immagini. Cambia messaggio.
    Allora Prima del consenso nessuna richiesta remota. Dopo il consenso compaiono solo le immagini autorizzate. Nessuno script eseguito. La mail successiva resta protetta. Vedi PU16–PU18.

  # docs/playbook/visualizzazione-posta.md · V10
  Scenario: QVI-010 V10 · Attiva un’ancora, un link web, un collegamento di posta e un indirizzo relativo
    Dato un profilo di prova isolato con i dati e i servizi di «Elenco e lettore»
    Quando Attiva un’ancora, un link web, un collegamento di posta e un indirizzo relativo. Simula l’errore di creazione della bozza.
    Allora L’ancora scorre nel messaggio. Il link web arriva al gestore esterno simulato secondo la preferenza di pulizia. Il collegamento di posta apre la composizione. Il relativo resta inerte. L’errore è visibile e non lascia una bozza vuota.

  # docs/playbook/visualizzazione-posta.md · V11
  Scenario: QVI-011 V11 · Passa a Conversazioni, espandi una risposta, fissa e sposta il puntatore
    Dato un profilo di prova isolato con i dati e i servizi di «Elenco e lettore»
    Quando Passa a Conversazioni, espandi una risposta, fissa e sposta il puntatore. Ripeti in ricerca, selezione multipla e Archivio.
    Allora Il conteggio e l’apertura delle risposte restano disponibili. A riposo il fissaggio è riconoscibile. Completa resta escluso dalla ricerca, dalla selezione multipla e dalle altre cartelle.

  # docs/playbook/visualizzazione-posta.md · V12
  Scenario: QVI-012 V12 · Ritarda la lettura del rapporto
    Dato un profilo di prova isolato con i dati e i servizi di «Elenco e lettore»
    Quando Ritarda la lettura del rapporto. Apri un’altra mail, poi cambia account e libera la risposta precedente.
    Allora Oggetto, stato di lettura, corpo e comandi restano associati alla scelta corrente. Nessun contenuto della casella precedente ricompare.

  # docs/playbook/visualizzazione-posta.md · A01
  Scenario: QVI-013 A01 · Confronta gli avatar prima e dopo il collegamento in Account, nel menu della barra laterale…
    Dato un profilo di prova isolato con i dati e i servizi di «Account, salvataggio e conferma di uscita»
    Quando Confronta gli avatar prima e dopo il collegamento in Account, nel menu della barra laterale e in Tutti gli account. Cambia tema e riapri.
    Allora Le due A hanno colori distinti. Lo stesso indirizzo conserva lo stesso colore nelle diverse viste. Il primo account mantiene il colore. Un indirizzo usato anche come nome compare una sola volta nella sua riga.

  # docs/playbook/visualizzazione-posta.md · A02
  Scenario: QVI-014 A02 · Sospendi il primo `workspace_snapshot` dopo la risposta positiva di Google
    Dato un profilo di prova isolato con i dati e i servizi di «Account, salvataggio e conferma di uscita»
    Quando Sospendi il primo `workspace_snapshot` dopo la risposta positiva di Google. Tieni sospesa la risposta anche oltre 30 s nella prova manuale.
    Allora Alla conferma «Account Google collegato» la casella è già disponibile nell’elenco e nel selettore. La suite esige la riga entro 3 s senza sbloccare la richiesta. L’indicizzazione può essere ancora in corso.

  # docs/playbook/visualizzazione-posta.md · A03
  Scenario: QVI-015 A03 · Sblocca il ricaricamento con i campi delle impostazioni in ordine diverso
    Dato un profilo di prova isolato con i dati e i servizi di «Account, salvataggio e conferma di uscita»
    Quando Sblocca il ricaricamento con i campi delle impostazioni in ordine diverso. Ripeti con una lettura iniziata prima del collegamento che termina in ritardo.
    Allora Alice resta presente una volta sola. Colori e selezione restano coerenti. La revisione delle credenziali si aggiorna senza creare modifiche da salvare.

  # docs/playbook/visualizzazione-posta.md · A04
  Scenario: QVI-016 A04 · Senza toccare altre preferenze passa a Calendario, torna ad Account e riavvia l’app di prova
    Dato un profilo di prova isolato con i dati e i servizi di «Account, salvataggio e conferma di uscita»
    Quando Senza toccare altre preferenze passa a Calendario, torna ad Account e riavvia l’app di prova. Ripeti con password per le app e con Ricollega.
    Allora «Salva modifiche» non compare in Account e resta disabilitato in Calendario. Nessun avviso di modifiche pendenti, nessun dialogo e nessuna chiamata a `save_settings`. La casella è persistente e la riconnessione mantiene lo stesso identificativo.

  # docs/playbook/visualizzazione-posta.md · A05
  Scenario: QVI-017 A05 · Prima di collegare Alice modifica «Il tuo nome»
    Dato un profilo di prova isolato con i dati e i servizi di «Account, salvataggio e conferma di uscita»
    Quando Prima di collegare Alice modifica «Il tuo nome». Dopo il ricaricamento torna a Generali, poi scegli Calendario. Prova Esc e Continua a modificare.
    Allora Il nuovo nome resta in modifica. Il dialogo si apre con focus su Continua a modificare. Entrambe le vie di ritorno preservano testo e casella.

  # docs/playbook/visualizzazione-posta.md · A06
  Scenario: QVI-018 A06 · Ripeti A05 in italiano e inglese a 1440 e 480 px nell’anteprima, poi alla scala Windows 200%
    Dato un profilo di prova isolato con i dati e i servizi di «Account, salvataggio e conferma di uscita»
    Quando Ripeti A05 in italiano e inglese a 1440 e 480 px nell’anteprima, poi alla scala Windows 200%. Percorri i tre pulsanti con Tab e Maiusc+Tab.
    Allora Annulla modifiche, Continua a modificare e Salva sono interi, cliccabili e contenuti nel dialogo. Possono andare su più righe. Nessuna barra orizzontale. La differenza fra larghezza scorrevole e interna è al massimo 1 px.

  # docs/playbook/visualizzazione-posta.md · A07
  Scenario: QVI-019 A07 · Riparti da A05 per ogni scelta
    Dato un profilo di prova isolato con i dati e i servizi di «Account, salvataggio e conferma di uscita»
    Quando Riparti da A05 per ogni scelta. Prova Annulla modifiche, Salva e Salva con errore di scrittura. Riapri Generali e Account dopo ogni esito.
    Allora Annulla ripristina solo il nome. Salva conserva quello nuovo. Se la scrittura fallisce, l’errore è visibile e il testo resta modificabile. Alice rimane collegata in tutti e tre i casi.

  # docs/playbook/visualizzazione-posta.md · A08
  Scenario: QVI-020 A08 · Annulla prima della conferma del provider
    Dato un profilo di prova isolato con i dati e i servizi di «Account, salvataggio e conferma di uscita»
    Quando Annulla prima della conferma del provider. Ripeti con rifiuto, poi con conferma già avvenuta al momento dell’annullamento.
    Allora Prima della conferma nessun nuovo account o falso successo. Dopo la conferma la casella rimane visibile e l’avviso spiega come rimuoverla. Un nuovo tentativo non crea duplicati.
