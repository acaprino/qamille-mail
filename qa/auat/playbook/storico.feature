# language: it
@sample
Funzionalità: Posta storica · protezione dai tasti involontari e cambio account

  Contesto:
    Dato il profilo Sample isolato di Qamille
    E un avviso per 101 messaggi vecchi della casella di lavoro

  Schema dello scenario: OLD-01 Un tasto premuto all'apertura lascia intatta la posta
    Quando premo subito <tasto> senza spostare il focus
    Allora la finestra si chiude senza segnare posta come letta
    E al termine non trovo la finestra "Molta posta vecchia da leggere"

    Esempi:
      | tasto  |
      | Enter  |
      | Space  |
      | Escape |

  Scenario: OLD-02 Completare la prima richiesta prima di mostrare la seconda
    Quando confermo sulla casella di lavoro e arriva un avviso per la casella personale
    Allora la prima richiesta rimane bloccata sui 101 messaggi
    Quando la prima operazione termina
    Allora posso lasciare invariati i 222 messaggi personali senza una seconda operazione
    E al termine non trovo la finestra "Molta posta vecchia da leggere"

  Scenario: OLD-03 Liberare la coda dopo un errore della prima casella
    Quando la prima operazione fallisce mentre la seconda è in coda
    Allora leggo il motivo e posso lasciare invariati i 222 messaggi personali
    E al termine non trovo la finestra "Molta posta vecchia da leggere"
