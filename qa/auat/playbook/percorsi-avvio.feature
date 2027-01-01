# language: it
@sample @ricetta
Funzionalità: Qamille · Avvio e finestra · controlli in anteprima

  Scenario: GUI-001 Accedere a Qamille Professional
    Dato il percorso Sample "avvio-accedere" di UX-001
    Quando completo 5 passaggi della ricetta
    Allora supero i controlli Playwright del percorso senza errori della pagina

  Scenario: GUI-002 Il server non risponde
    Dato il percorso Sample "avvio-server-non-risponde" di UX-002
    Quando completo 2 passaggi della ricetta
    Allora supero i controlli Playwright del percorso senza errori della pagina

  Scenario: GUI-003 Creare un account
    Dato il percorso Sample "avvio-creare-account" di UX-003
    Quando completo 4 passaggi della ricetta
    Allora supero i controlli Playwright del percorso senza errori della pagina

  Scenario: GUI-004 Reimpostare la password
    Dato il percorso Sample "avvio-password-dimenticata" di UX-004
    Quando completo 3 passaggi della ricetta
    Allora supero i controlli Playwright del percorso senza errori della pagina

  Scenario: GUI-005 L’avvio non riesce
    Dato il percorso Sample "avvio-spazio-di-lavoro" di UX-005
    Quando completo 2 passaggi della ricetta
    Allora supero i controlli Playwright del percorso senza errori della pagina

  Scenario: GUI-006 Aprire le credenziali di un altro computer
    Dato il percorso Sample "avvio-credenziali-altro-computer" di UX-006
    Quando completo 3 passaggi della ricetta
    Allora supero i controlli Playwright del percorso senza errori della pagina

  Scenario: GUI-007 Superare un errore di accesso e cambiare la password provvisoria
    Dato il percorso Sample "avvio-password-provvisoria" di UX-007
    Quando completo 4 passaggi della ricetta
    Allora supero i controlli Playwright del percorso senza errori della pagina

  Scenario: GUI-008 Passare da una pagina all’altra
    Dato il percorso Sample "finestra-navigazione" di UX-008
    Quando completo 6 passaggi della ricetta
    Allora supero i controlli Playwright del percorso senza errori della pagina

  Scenario: GUI-009 La barra laterale: account, cartelle, menu dell’utente
    Dato il percorso Sample "finestra-barra-laterale" di UX-009
    Quando completo 5 passaggi della ricetta
    Allora supero i controlli Playwright del percorso senza errori della pagina

  Scenario: GUI-010 La palette dei comandi
    Dato il percorso Sample "finestra-palette-comandi" di UX-010
    Quando completo 3 passaggi della ricetta
    Allora supero i controlli Playwright del percorso senza errori della pagina

  Scenario: GUI-011 Passare all’aspetto scuro
    Dato il percorso Sample "finestra-aspetto-scuro" di UX-011
    Quando completo 2 passaggi della ricetta
    Allora supero i controlli Playwright del percorso senza errori della pagina

  Scenario: GUI-012 Finestra piccola e disposizioni strette
    Dato il percorso Sample "finestra-stretta" di UX-012
    Quando completo 6 passaggi della ricetta
    Allora supero i controlli Playwright del percorso senza errori della pagina
