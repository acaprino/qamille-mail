# language: it
@sample @admin
Funzionalità: Pannello web di amministrazione · API simulate sulla stessa origine

  Contesto:
    Dato il pannello bloccato con un solo utente fittizio

  Schema dello scenario: ADM-01 Passare da un'altra sezione a <nome>
    Quando accedo e seleziono la sezione "<vista>"
    Allora soltanto "<vista>" è corrente con il titolo "<nome>"
    E l'uscita nasconde il pannello e svuota il campo chiave
    E al termine trovo il pulsante "Entra"

    Esempi:
      | vista         | nome          |
      | users         | Utenti        |
      | llm           | Assistente    |
      | embedding     | Modello di embedding |
      | transcription | Trascrizione  |
      | models        | Modelli       |

  Scenario: ADM-02 Riprovare dopo una chiave rifiutata
    Quando la prima autenticazione viene rifiutata
    Allora vedo il rifiuto senza accesso né chiave residua
    Quando ripeto l'accesso con la chiave di prova
    Allora vedo un solo utente nel pannello
    E al termine trovo il testo "campione"

  Scenario: ADM-03 Nascondere una sezione assente mantenendo operative le altre
    Quando accedo a un server che non offre la trascrizione
    Allora posso aprire Modelli ma la voce Trascrizione è assente
    E al termine non trovo il pulsante "Trascrizione"

  Scenario: ADM-04 Ricaricare una sezione dopo un guasto temporaneo
    Quando la prima lettura dei modelli fallisce
    Allora vedo il guasto e posso aggiornare Modelli senza uscire
    E i dati del server sostituiscono l'errore
    E al termine trovo il testo "Memoria libera"

  Scenario: ADM-05 Ignorare la risposta ricevuta dopo l'uscita
    Quando esco durante un aggiornamento degli utenti
    Allora la risposta in ritardo lascia la sessione chiusa
    E al termine trovo il pulsante "Entra"

  Scenario: ADM-06 Annullare la cancellazione prima della conferma
    Quando premo Cancella una volta e poi Esc
    Allora la conferma sparisce senza richieste di modifica
    E vedo un solo utente nel pannello
    E al termine trovo il pulsante "Cancella"

  Scenario: ADM-07 Abbandonare il nuovo utente
    Quando compilo il nuovo utente e annullo
    Allora il modulo chiuso e riaperto è vuoto senza richieste di modifica
    E vedo un solo utente nel pannello
    E al termine trovo il campo "Username"

  Scenario: ADM-08 Creare un utente dopo un rifiuto senza duplicarlo
    Quando la prima creazione di un utente viene rifiutata
    Allora il modulo conserva il nome e la lista rimane invariata
    Quando invio di nuovo il modulo e chiudo la credenziale provvisoria
    Allora la credenziale sparisce e il nuovo utente compare una sola volta dopo Aggiorna
    E al termine trovo il testo "prova"

  Schema dello scenario: ADM-09 Correggere il salvataggio del servizio <servizio>
    Quando il primo salvataggio di "<servizio>" viene rifiutato
    Allora il modulo di "<servizio>" conserva modello e chiave per riprovare
    Quando confermo di nuovo il modello di "<servizio>"
    Allora in "<servizio>" il modello resta dopo Aggiorna e il campo chiave si svuota
    E al termine trovo il pulsante "Salva e applica"

    Esempi:
      | servizio      |
      | llm           |
      | embedding     |
      | transcription |
