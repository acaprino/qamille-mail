# language: it
@sample @ricetta
Funzionalità: Qamille · Posta e ricerca · controlli in anteprima

  Scenario: GUI-013 Passare tra cartelle, etichette e account
    Dato il percorso Sample "posta-cartelle" di UX-013
    Quando completo 6 passaggi della ricetta
    Allora al termine trovo la riga "Dinner on Saturday?"

  Scenario: GUI-014 Scegliere la vista di Posta in arrivo
    Dato il percorso Sample "posta-viste" di UX-014
    Quando completo 4 passaggi della ricetta
    Allora al termine trovo il pulsante attivo "Conversazioni"

  Scenario: GUI-015 Leggere un messaggio
    Dato il percorso Sample "posta-leggere" di UX-015
    Quando completo 4 passaggi della ricetta
    Allora al termine trovo il titolo "Dinner on Saturday?"

  Scenario: GUI-016 Completare, archiviare o cestinare un messaggio
    Dato il percorso Sample "posta-completare-archiviare" di UX-016
    Quando completo 5 passaggi della ricetta
    Allora al termine trovo il titolo "Cestino"

  Scenario: GUI-017 Fissare un messaggio e segnarlo come non letto
    Dato il percorso Sample "posta-fissare-non-letto" di UX-017
    Quando completo 3 passaggi della ricetta
    Allora al termine trovo il pulsante "Non letto, Apri Design review"

  Scenario: GUI-018 Posticipare, dare una scadenza, aspettare una risposta
    Dato il percorso Sample "posta-posticipare" di UX-018
    Quando completo 6 passaggi della ricetta
    Allora al termine trovo il titolo "Invoice #2291 for October"

  Scenario: GUI-019 Agire su più messaggi insieme
    Dato il percorso Sample "posta-selezione-multipla" di UX-019
    Quando completo 4 passaggi della ricetta
    Allora al termine trovo la riga "Design review moved"

  Scenario: GUI-020 Controllare la selezione nei gruppi chiusi
    Dato il percorso Sample "posta-selezione-gruppi" di UX-020
    Quando completo 3 passaggi della ricetta
    Allora al termine trovo lo stato "0 selezionati"

  Scenario: GUI-021 Usare il menu del tasto destro su una riga
    Dato il percorso Sample "posta-menu-riga" di UX-021
    Quando completo 1 passaggio della ricetta
    Allora al termine trovo il titolo "Archivio"

  Scenario: GUI-022 Aprire e salvare un allegato
    Dato il percorso Sample "posta-allegati" di UX-022
    Quando completo 3 passaggi della ricetta
    Allora al termine trovo il pulsante "Q4-proposal.txt"

  Scenario: GUI-023 Riassumere un messaggio con l’IA
    Dato il percorso Sample "posta-riassunto" di UX-023
    Quando completo 2 passaggi della ricetta
    Allora al termine non trovo il titolo "Riassunto del messaggio"

  Scenario: GUI-024 Stampare ed esportare un messaggio
    Dato il percorso Sample "posta-stampa-esporta" di UX-024
    Quando completo 2 passaggi della ricetta
    Allora al termine non trovo la finestra "Anteprima di stampa dell’email"

  Scenario: GUI-025 Sincronizzare la posta
    Dato il percorso Sample "posta-sincronizzare" di UX-025
    Quando completo 2 passaggi della ricetta
    Allora al termine trovo il pannello delle attività

  Scenario: GUI-026 Aprire un messaggio di una conversazione
    Dato il percorso Sample "posta-conversazione" di UX-026
    Quando completo 2 passaggi della ricetta
    Allora al termine trovo il titolo "Re: Q4 proposal"

  Scenario: GUI-027 Cercare nella posta
    Dato il percorso Sample "cerca-posta" di UX-027
    Quando completo 5 passaggi della ricetta
    Allora al termine trovo il titolo "Posta in arrivo"

  Scenario: GUI-028 Filtrare la ricerca
    Dato il percorso Sample "cerca-filtri" di UX-028
    Quando completo 4 passaggi della ricetta
    Allora al termine trovo la riga "Invoice #2291"

  Scenario: GUI-029 Allargare una ricerca che non trova
    Dato il percorso Sample "cerca-non-trovo" di UX-029
    Quando completo 2 passaggi della ricetta
    Allora al termine trovo il pulsante "Includi Spam e Cestino"

  Scenario: GUI-030 Completare una ricerca sul server
    Dato il percorso Sample "cerca-risultati-parziali" di UX-030
    Quando completo 3 passaggi della ricetta
    Allora al termine trovo il testo "70 di 70"
