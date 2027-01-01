# language: it
@manual @simulatore
Funzionalità: Qamille · Passaggio al trasporto Gmail e condizioni di recupero

  # docs/playbook/gmail-api.md · Passaggio automatico
  Scenario: GMT-001 collego un utente sintetico con il solo gmail.modify e le porte IMAP e SMTP chiuse
    Dato un account sintetico sui servizi simulati
    Quando collego un utente sintetico con il solo gmail.modify e le porte IMAP e SMTP chiuse
    Allora il primo elenco arriva via API e l’invio viene registrato una sola volta

  # docs/playbook/gmail-api.md · Passaggio automatico
  Scenario: GMT-002 riapro un archivio IMAP con un consenso Google completo valido
    Dato un account sintetico sui servizi simulati
    Quando riapro un archivio IMAP con un consenso Google completo valido
    Allora il passaggio avviene senza browser e mantiene gli ID locali. Se il progetto ha disabilitato la Gmail API, il trasporto resta IMAP.

  # docs/playbook/gmail-api.md · Passaggio automatico
  Scenario: GMT-003 eseguo imap --confirm anche su una casella rimasta su IMAP e riavvio
    Dato un account sintetico sui servizi simulati
    Quando eseguo imap --confirm anche su una casella rimasta su IMAP e riavvio
    Allora la scelta persiste. Con api --confirm si torna alla Gmail API. Verifico a parte la sospensione.

  # docs/playbook/gmail-api.md · G04
  Scenario: GMR-001 G04 · Il comando `expire` conserva solo `gmail.metadata` al rinnovo
    Dato il simulatore Gmail predisposto per G04
    Quando Il comando `expire` conserva solo `gmail.metadata` al rinnovo.
    Allora Un rinnovo. Qamille rifiuta l'accesso alla casella prima di ripetere `getProfile`.

  # docs/playbook/gmail-api.md · G04
  Scenario: GMR-002 G04 · Il token non elenca permessi
    Dato il simulatore Gmail predisposto per G04
    Quando Il token non elenca permessi.
    Allora Nessun tentativo di passaggio alle API o di apertura di IMAP IDLE.

  # docs/playbook/gmail-api.md · G05
  Scenario: GMR-003 G05 · Due 401 consecutivi sulle etichette di una casella OAuth ancora su IMAP
    Dato il simulatore Gmail predisposto per G05
    Quando Due 401 consecutivi sulle etichette di una casella OAuth ancora su IMAP.
    Allora Bozze e alias rispettano la stessa sospensione, senza altri rinnovi.

  # docs/playbook/gmail-api.md · G05
  Scenario: GMR-004 G05 · Tre intestazioni rispondono con 401, 401 e 200
    Dato il simulatore Gmail predisposto per G05
    Quando Tre intestazioni rispondono con 401, 401 e 200. Al secondo tentativo arrivano 401 e 200.
    Allora Si conservano i due risultati riusciti. Il primo ID si ferma dopo un solo rinnovo.

  # docs/playbook/gmail-api.md · G06
  Scenario: GMR-005 G06 · Un lotto contiene un 429 per due ore sulla casella e un 403 giornaliero sul progetto
    Dato il simulatore Gmail predisposto per G06
    Quando Un lotto contiene un 429 per due ore sulla casella e un 403 giornaliero sul progetto.
    Allora Dopo un'ora ripartono le altre caselle del progetto. La prima aspetta la seconda ora, anche riaprendo il client.

  # docs/playbook/gmail-api.md · G06
  Scenario: GMR-006 G06 · Un 503 indica `Retry-After: 120`
    Dato il simulatore Gmail predisposto per G06
    Quando Un 503 indica `Retry-After: 120`.
    Allora Un client riaperto dopo un minuto resta fermo. Dopo due minuti la lettura riesce.

  # docs/playbook/gmail-api.md · G06
  Scenario: GMR-007 G06 · Prenotare le unità di 200 caselle senza inviare messaggi
    Dato il simulatore Gmail predisposto per G06
    Quando Prenotare le unità di 200 caselle senza inviare messaggi.
    Allora Si può spendere l'ultima unità delle 6.000 della casella e delle 1.200.000 del progetto. La successiva aspetta. Gli altri progetti proseguono.
