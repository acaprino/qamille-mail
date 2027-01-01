# language: it
@sample @ricetta
Funzionalità: Qamille · Impostazioni · controlli in anteprima

  Scenario: GUI-049 Impostazioni generali: nome, lingua, posta e interfaccia
    Dato il percorso Sample "impostazioni-generali" di UX-049
    Quando completo 5 passaggi della ricetta
    Allora al termine trovo la voce "10 secondi"

  Scenario: GUI-050 Impostazioni: colori e densità
    Dato il percorso Sample "impostazioni-colori" di UX-050
    Quando completo 3 passaggi della ricetta
    Allora al termine trovo la densità ampia

  Scenario: GUI-051 Impostazioni: collegare un account di posta
    Dato il percorso Sample "impostazioni-account" di UX-051
    Quando completo 4 passaggi della ricetta
    Allora al termine trovo il pulsante "Salva la frase"

  Scenario: GUI-052 Impostazioni: firme e alias
    Dato il percorso Sample "impostazioni-firme" di UX-052
    Quando completo 3 passaggi della ricetta
    Allora al termine trovo la finestra "Modifica mittente"

  Scenario: GUI-053 Impostazioni: archivio locale
    Dato il percorso Sample "impostazioni-archivio" di UX-053
    Quando completo 2 passaggi della ricetta
    Allora al termine trovo la voce "Limitato"

  Scenario: GUI-054 Impostazioni: indice della ricerca
    Dato il percorso Sample "impostazioni-ricerca" di UX-054
    Quando completo 1 passaggio della ricetta
    Allora al termine trovo il titolo "Indice completo della posta"

  Scenario: GUI-055 Impostazioni: assistente
    Dato il percorso Sample "impostazioni-assistente" di UX-055
    Quando completo 3 passaggi della ricetta
    Allora al termine trovo il testo "Chiave API"

  Scenario: GUI-056 Impostazioni: collegarsi a un server di calcolo
    Dato il percorso Sample "impostazioni-calcolo" di UX-056
    Quando completo 3 passaggi della ricetta
    Allora al termine trovo il titolo "Prima di collegarti"

  Scenario: GUI-057 Impostazioni: accesso degli agenti (MCP)
    Dato il percorso Sample "impostazioni-agenti" di UX-057
    Quando completo 3 passaggi della ricetta
    Allora al termine trovo la lista "Assistenti"

  Scenario: GUI-058 Impostazioni: rubriche
    Dato il percorso Sample "impostazioni-rubrica" di UX-058
    Quando completo 2 passaggi della ricetta
    Allora al termine trovo il pulsante "Sposta su: Locale"

  Scenario: GUI-059 Impostazioni: riunioni
    Dato il percorso Sample "impostazioni-riunioni" di UX-059
    Quando completo 2 passaggi della ricetta
    Allora al termine trovo la voce "Server di calcolo"

  Scenario: GUI-060 Controllare cosa si perde rimuovendo una casella
    Dato il percorso Sample "impostazioni-rimuovere-account" di UX-060
    Quando completo 2 passaggi della ricetta
    Allora al termine trovo il pulsante "Azioni per alex@studio-example.com"
