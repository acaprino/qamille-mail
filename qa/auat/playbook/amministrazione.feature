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
    Quando la prima creazione con email e limite di tre dispositivi viene rifiutata
    Allora il modulo conserva nome, email e limite e la lista rimane invariata
    Quando invio di nuovo il modulo e chiudo la credenziale provvisoria
    Allora la credenziale sparisce e il nuovo utente compare una sola volta con email e limite dopo Aggiorna
    E al termine trovo il testo "prova"

  Schema dello scenario: ADM-09 Correggere il salvataggio del servizio <servizio>
    Quando il primo salvataggio di "<servizio>" viene rifiutato
    Allora il modulo di "<servizio>" conserva modello e chiave per riprovare
    Quando confermo di nuovo il modello di "<servizio>"
    Allora in "<servizio>" il modello resta dopo Aggiorna e il campo chiave si svuota
    Quando tolgo la chiave salvata di "<servizio>"
    Allora in "<servizio>" la chiave risulta assente e i parametri restano salvati
    E al termine trovo il pulsante "Salva e applica"

    Esempi:
      | servizio      |
      | llm           |
      | embedding     |
      | transcription |

  Scenario: ADM-10 Tornare al contenuto senza scorrere tutte le voci di navigazione
    Quando attivo "Vai al contenuto" da tastiera dopo l'accesso
    Allora il focus raggiunge il contenuto principale
    E al termine trovo il titolo "Utenti"

  Schema dello scenario: ADM-11 Abbandonare il nuovo limite dei dispositivi con <azione>
    Quando modifico il limite e uso "<azione>"
    Allora rimane il limite iniziale senza inviare modifiche
    E al termine trovo il pulsante "Massimo di dispositivi"

    Esempi:
      | azione  |
      | Esc     |
      | Annulla |

  Schema dello scenario: ADM-12 Correggere il limite <errato> e tornare al predefinito
    Quando inserisco il limite non valido "<errato>" e provo a salvare
    Allora il campo resta invalido e nessuna modifica parte
    Quando scrivo "0" e premo Invio
    Allora l'utente non ha più un limite
    Quando ripristino il massimo predefinito
    Allora il limite torna a due dopo due sole modifiche
    E al termine trovo il testo "Massimo di dispositivi: 2 (predefinito)"

    Esempi:
      | errato |
      | -1     |
      | 1.5    |

  Scenario: ADM-13 Disattivare e riattivare l'utente
    Quando confermo la disattivazione dell'utente
    Allora la riga è disattivata e il dispositivo è disconnesso
    Quando riattivo l'utente
    Allora la riga torna attiva senza ripristinare il dispositivo
    E al termine trovo il pulsante "Disattiva"

  Scenario: ADM-14 Revocare un dispositivo dopo un errore temporaneo
    Quando il primo tentativo di revoca fallisce
    Allora il dispositivo resta visibile con l'errore
    Quando confermo di nuovo la revoca
    Allora la riga aggiornata ha zero dispositivi e nessun errore
    E al termine trovo il testo "Nessun dispositivo attivo"

  Scenario: ADM-15 Mostrare una sola volta la password provvisoria
    Quando confermo la reimpostazione della password
    Allora vedo la credenziale provvisoria e un altro reset è disabilitato
    Quando uso Copia con gli appunti non disponibili
    Allora il testo viene selezionato e il pulsante suggerisce Ctrl+C
    Quando chiudo la credenziale e aggiorno gli utenti
    Allora la credenziale resta vuota e i dispositivi sono disconnessi
    E al termine trovo il pulsante "Reimposta password"

  Scenario: ADM-16 Impedire che Invio tenuto premuto cancelli l'utente
    Quando tengo premuto Invio su Cancella oltre la soglia di conferma
    Allora la conferma è ancora aperta e nessuna modifica parte
    Quando rilascio e confermo la cancellazione
    Allora la tabella degli utenti è vuota dopo una sola richiesta
    E al termine trovo il testo "Nessun utente"

  Scenario: ADM-17 Bloccare l'installazione di un modello senza spazio
    Quando apro Modelli con spazio insufficiente
    Allora la riga spiega perché non posso installare
    E al termine trovo il pulsante disabilitato "Installa"

  Scenario: ADM-18 Riprovare un'installazione rifiutata e rimuovere il modello
    Quando fallisce l'installazione del modello locale
    Allora posso riprovare dalla riga del modello
    Quando riprovo l'installazione
    Allora il modello risulta pronto senza errori
    Quando confermo la rimozione del modello
    Allora il modello torna disponibile per l'installazione dopo tre richieste
    E al termine trovo il pulsante "Installa"

  Scenario: ADM-19 Ripristinare la configurazione dell'assistente
    Quando seleziono un modello locale e applico il limite giornaliero
    Allora il modello locale è attivo con il limite scelto
    Quando confermo il ripristino della configurazione del server
    Allora modello e limite tornano ai valori del server
    E al termine trovo il testo "Vale di nuovo la configurazione del server"

  Scenario: ADM-20 Riprendere automaticamente uno scaricamento interrotto
    Quando il trasferimento del modello locale si interrompe durante lo scaricamento
    Allora la riga segnala una pausa al 35% e il prossimo tentativo automatico
    Quando il server di prova completa il trasferimento
    Allora la pagina si aggiorna senza un secondo comando di installazione
    E al termine trovo il pulsante "Rimuovi"

  Schema dello scenario: ADM-21 Tornare al modello locale per <servizio>
    Quando apro "<servizio>" con il modello esterno già attivo
    E scelgo il modello locale per "<servizio>"
    Allora il modello di "<servizio>" è applicato sul server di prova
    Quando aggiorno la configurazione di "<servizio>"
    Allora in "<servizio>" resta selezionato il modello locale
    E al termine trovo il testo "sample"

    Esempi:
      | servizio      |
      | embedding     |
      | transcription |
