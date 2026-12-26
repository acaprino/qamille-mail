# Gmail

Fonti consultate il 26 dicembre 2026. Per connessione e risposte parziali vale [IMAP](imap.md).

## Identità, cartelle e azioni

Le [estensioni IMAP di Gmail](https://developers.google.com/workspace/gmail/imap/imap-extensions)
distinguono `X-GM-MSGID` (messaggio), `X-GM-THRID` (conversazione) e `X-GM-LABELS`
(etichette). Due UID in cartelle diverse possono rappresentare lo stesso messaggio. Per riconoscere
le cartelle speciali leggere gli attributi di `LIST`. Mantenere interi a 64 bit gli identificativi.

La [PR 85](https://github.com/acaprino/qamille-mail/pull/85) descrive i casi osservati con
Posta in arrivo, Cestino e Spam. Il [simulatore](../../desktop/tests/support/fake-google/)
deve poter rispondere OK senza rimuovere un'etichetta. Rileggere lo stato dopo la sincronizzazione.
Se uno spostamento viene rifiutato, provare che il client lasci il messaggio sul server.
Copia, cancellazione e svuotamento possono eliminare anche la copia che si intendeva conservare.

## Scaricamento e ricerca

[Google Workspace](https://support.google.com/a/answer/1071518?hl=it) pubblica un limite
di download IMAP di 2.500 MB al giorno. Una sospensione dura di solito un'ora e può arrivare
a 24 ore. La soglia è documentata per Workspace. Anche altri client possono consumare banda.

Qamille riserva al massimo 2.000 MB per casella nelle ultime 24 ore per la sincronizzazione
automatica e la ricerca in secondo piano. Le due attività condividono un contatore locale
in SQLite. Contano anche le intestazioni e le risposte interrotte. La finestra include per
intero i primi cinque minuti a cavallo della scadenza. Se il contatore non è disponibile,
i download automatici si fermano. I 500 MB di margine possono servire per richieste manuali,
altri dispositivi e altri programmi. Il contatore non conosce il loro consumo.

Nel simulatore sommare i byte letti per cache e indice della stessa casella. Provare due sessioni,
un riavvio e un messaggio più grande del margine residuo. Verificare che a soglia raggiunta
il lavoro in background si fermi e che le altre caselle proseguano. Non saturare una casella reale.

## Mittente

La [risorsa sendAs](https://developers.google.com/workspace/gmail/api/reference/rest/v1/users.settings.sendAs)
distingue `accepted` da `pending`. Provare separatamente alias verificato, in attesa, assente e
accesso con sola password per app. In quest'ultimo caso manca il consenso all'API per verificare
l'alias. Per il consenso vedere [Accesso con Google](../oauth-google.md).

Il codice di Gmail è in `app/src/infrastructure/providers/gmail/`. Il registro sceglie anche la sorgente dell’indice.
