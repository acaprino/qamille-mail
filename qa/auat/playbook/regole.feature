# language: it
@sample
Funzionalità: Regole della posta · ordine, rifiuto e cancellazione

  Contesto:
    Dato il profilo Sample isolato di Qamille
    E due regole distinte Alfa e Beta in questo ordine

  Scenario: REG-01 Rispettare i limiti e conservare la nuova precedenza
    Quando sposto Alfa sotto Beta e riapro le regole
    Allora Beta è prima e Alfa seconda senza possibilità di superare i limiti
    Quando sposto Alfa sopra Beta
    Allora Alfa precede di nuovo Beta
    E al termine trovo la prima regola "Alfa"

  Scenario: REG-02 Recuperare un riordino rifiutato
    Quando il riordino di Alfa viene rifiutato
    Allora leggo il rifiuto e Alfa precede ancora Beta
    Quando riprovo lo stesso riordino
    Allora Beta precede Alfa e il rifiuto scompare
    E al termine trovo la prima regola "Beta"

  Scenario: REG-03 Annullare la cancellazione e confermarla soltanto al secondo tentativo
    Quando chiedo di eliminare Alfa e annullo
    Allora entrambe le regole restano senza richieste di cancellazione
    Quando confermo la cancellazione di Alfa e riapro le regole
    Allora resta solo Beta e la posta precedente non è stata rielaborata
    E al termine non trovo il pulsante "Azioni per la regola 2"

  Scenario: REG-04 Non perdere la regola dopo un errore
    Quando il servizio rifiuta la cancellazione confermata di Alfa
    Allora leggo il rifiuto e Alfa precede ancora Beta
    Quando confermo la cancellazione di Alfa e riapro le regole
    Allora resta solo Beta e la posta precedente non è stata rielaborata
    E al termine non trovo il pulsante "Azioni per la regola 2"
