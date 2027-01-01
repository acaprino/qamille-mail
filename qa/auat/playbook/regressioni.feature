# language: it
@manual
Funzionalità: Qamille · Regressioni mirate

  # docs/playbook/README.md · R1
  Scenario: QRG-001 R1 · Archivia due mail
    Dato il profilo di collaudo isolato previsto per «Selezione multipla»
    Quando Archivia due mail. Premi i due Annulla entro 5 s senza chiudere altri avvisi.
    Allora Ritornano entrambe, una per clic.

  # docs/playbook/README.md · R2
  Scenario: QRG-002 R2 · Chiudi Un giorno in Da fare, seleziona tutto
    Dato il profilo di collaudo isolato previsto per «Gruppi chiusi»
    Quando Chiudi Un giorno in Da fare, seleziona tutto.
    Allora Il totale include le righe nascoste e la barra ne indica il numero prima dell’azione.

  # docs/playbook/README.md · R3
  Scenario: QRG-003 R3 · Salva e riapri subito lo stesso evento
    Dato il profilo di collaudo isolato previsto per «Calendario»
    Quando Salva e riapri subito lo stesso evento.
    Allora Elimina, Annulla e Salva ricevono il clic. Ripeti dopo modifica.

  # docs/playbook/README.md · R4
  Scenario: QRG-004 R4 · Simula credenziali assenti su una casella e un errore di rete su un’altra
    Dato il profilo di collaudo isolato previsto per «Accesso e stato nativo»
    Quando Simula credenziali assenti su una casella e un errore di rete su un’altra.
    Allora Solo la prima propone Ricollega anche dopo Riprova.

  # docs/playbook/README.md · R5
  Scenario: QRG-005 R5 · Sospendi il caricamento, poi fallo fallire
    Dato il profilo di collaudo isolato previsto per «Caricamento»
    Quando Sospendi il caricamento, poi fallo fallire.
    Allora Niente zero o messaggio di successo. Riprova con cartella davvero vuota e verifica zero.

  # docs/playbook/README.md · R6
  Scenario: QRG-006 R6 · Alterna Rubrica, Calendario e Posta durante la lettura
    Dato il profilo di collaudo isolato previsto per «Lettore»
    Quando Alterna Rubrica, Calendario e Posta durante la lettura.
    Allora Riapri la stessa mail solo se è ancora nella vista. Nuova ricerca e spostamento prevalgono sulla risposta in ritardo.

  # docs/playbook/README.md · R7
  Scenario: QRG-007 R7 · Metti in sola lettura solo il file temporaneo delle preferenze
    Dato il profilo di collaudo isolato previsto per «Windows»
    Quando Metti in sola lettura solo il file temporaneo delle preferenze. Cambia la X con Spazio.
    Allora Errore visibile, memoria e disco invariati. Ripristina la scrittura, riprova e riavvia.

  # docs/playbook/README.md · R8
  Scenario: QRG-008 R8 · Leggi e annulla un lavoro assente
    Dato il profilo di collaudo isolato previsto per «Protocollo»
    Quando Leggi e annulla un lavoro assente.
    Allora Entrambe le risposte devono essere `not_found`. Un lavoro attivo altrove resta protetto.

  # docs/playbook/README.md · R9
  Scenario: QRG-009 R9 · Trascina una mail nella bozza e apri subito Firma
    Dato il profilo di collaudo isolato previsto per «Allegati»
    Quando Trascina una mail nella bozza e apri subito Firma.
    Allora Verifica conteggio, riapertura, invio annullato e rimozione del solo file scelto.

  # docs/playbook/README.md · R10
  Scenario: QRG-010 R10 · Cerca mentre sta arrivando un altro messaggio
    Dato il profilo di collaudo isolato previsto per «Posta Q11–Q12»
    Quando Cerca mentre sta arrivando un altro messaggio.
    Allora Con la mail precedente ancora tra i risultati, nessuna lettura tardiva può sostituirla o segnare l’altra come letta. Cambia account dopo aver ampliato la ricerca.

  # docs/playbook/README.md · R11
  Scenario: QRG-011 R11 · Sospendi un invito e revoca il calendario scelto
    Dato il profilo di collaudo isolato previsto per «Calendario CAL-R5–8»
    Quando Sospendi un invito e revoca il calendario scelto. Rientra con due risposte fuori ordine.
    Allora Nessun salvataggio implicito in locale, nessuna conferma di collegamento prima dell’esito.

  # docs/playbook/README.md · R12
  Scenario: QRG-012 R12 · Ripeti Nuovo, lascia un indirizzo duplicato in modifica e fai fallire la copia di recupero
    Dato il profilo di collaudo isolato previsto per «Bozze C17–C19»
    Quando Ripeti Nuovo, lascia un indirizzo duplicato in modifica e fai fallire la copia di recupero.
    Allora Nessuna bozza vuota aggiuntiva. Riprova e rileggi originale e copia.

  # docs/playbook/README.md · R13
  Scenario: QRG-013 R13 · Annulla la scelta dei file, ripeti lo stesso allegato, supera il limite di un byte
    Dato il profilo di collaudo isolato previsto per «Allegati C09a–c»
    Quando Annulla la scelta dei file, ripeti lo stesso allegato, supera il limite di un byte.
    Allora Verifica revisione, contenuto e file temporanei anche durante un salvataggio.

  # docs/playbook/README.md · R14
  Scenario: QRG-014 R14 · Confronta la larghezza dell’oggetto prima, durante e dopo il passaggio del mouse
    Dato il profilo di collaudo isolato previsto per «Elenco e lettore V01–V08»
    Quando Confronta la larghezza dell’oggetto prima, durante e dopo il passaggio del mouse.
    Allora Apri la tabella e conta le righe occupate da «Status».

  # docs/playbook/README.md · R15
  Scenario: QRG-015 R15 · Collega una seconda casella con la stessa iniziale
    Dato il profilo di collaudo isolato previsto per «Account A01–A04»
    Quando Collega una seconda casella con la stessa iniziale.
    Allora Tieni fermo il ricaricamento. Verifica subito colori e presenza, poi esci senza altre modifiche.

  # docs/playbook/README.md · R16
  Scenario: QRG-016 R16 · Ripeti con una preferenza in modifica
    Dato il profilo di collaudo isolato previsto per «Conferma A05–A08»
    Quando Ripeti con una preferenza in modifica.
    Allora Verifica i tre pulsanti anche a 480 px. Scarta la preferenza e riapri la casella.

  # docs/playbook/README.md · R17
  Scenario: QRG-017 R17 · Collega un account Google con tutte le caselle spuntate
    Dato il profilo di collaudo isolato previsto per «Accesso»
    Quando Collega un account Google con tutte le caselle spuntate. A fine accesso leggi la pagina del browser, ricaricala e premi Indietro. Ripeti dopo «Annulla».
    Allora La pagina dice sempre com’è andata, mai «127.0.0.1 ha rifiutato la connessione». Calendario e Rubrica non chiedono un altro accesso.

  # docs/playbook/README.md · R18
  Scenario: QRG-018 R18 · Apri un evento, segna dove sta «Salva» e fai comparire una notifica, ad esempio…
    Dato il profilo di collaudo isolato previsto per «Calendario»
    Quando Apri un evento, segna dove sta «Salva» e fai comparire una notifica, ad esempio sincronizzando senza rete.
    Allora La notifica sta davanti alla scheda, sopra i pulsanti. Titolo e pulsanti non si spostano, né quando arriva né quando va via. Ripeti con un’azione non riuscita, che resta finché non la chiudi: prende posto sopra la pagina, «Salva» scende ma resta visibile e si preme, anche nella finestra minima.

  # docs/playbook/README.md · R19
  Scenario: QRG-019 R19 · Con Qamille in secondo piano, fai arrivare la mail HTML con codice di sole lettere
    Dato il profilo di collaudo isolato previsto per «Windows OS-04 · Rilevatore · Anteprima»
    Quando Con Qamille in secondo piano, fai arrivare la mail HTML con codice di sole lettere.
    Allora La notifica offre «Copia codice» e nasconde oggetto e codice. Verifica gli appunti. Con due codici diversi il pulsante deve sparire.
