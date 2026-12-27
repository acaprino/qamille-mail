# Gmail

[Guida per chi usa Gmail](../gmail.md) · [Specifica API](../specs/2026-12-27-gmail-api-design.md) · [Piano e stato di partenza](../superpowers/plans/2026-12-27-gmail-api.md) · [Simulazioni](../playbook/gmail-api.md)

Fonti IMAP consultate il 26 dicembre 2026. Fonti API Google consultate il
27 dicembre 2026. La [guida IMAP](imap.md) descrive connessioni e risposte
parziali per la modalità precedente e per le password per app.

## Gmail API per gli account OAuth

| Operazione | Contratto documentato da Google |
| --- | --- |
| Accesso | [Scope Gmail](https://developers.google.com/workspace/gmail/api/auth/scopes) e [XOAUTH2](https://developers.google.com/workspace/gmail/imap/xoauth2-protocol). `gmail.modify` copre la posta via API. IMAP IDLE richiede `https://mail.google.com/` per un normale account OAuth. |
| Inventario | [Profilo e cronologia corrente](https://developers.google.com/workspace/gmail/api/reference/rest/v1/users/getProfile), [lista fino a 500 ID](https://developers.google.com/workspace/gmail/api/reference/rest/v1/users.messages/list), [formati di lettura](https://developers.google.com/workspace/gmail/api/reference/rest/v1/Format). `metadata` contiene le intestazioni. `full` può contenere dati delle parti. `raw` restituisce il MIME codificato. |
| Cambiamenti | [Sincronizzazione completa e parziale](https://developers.google.com/workspace/gmail/api/guides/sync) e [history.list](https://developers.google.com/workspace/gmail/api/reference/rest/v1/users.history/list). La cronologia può scadere anche dopo poche ore. Un 404 sul cursore richiede una nuova sincronizzazione completa. |
| Lotti HTTP | [Batch](https://developers.google.com/workspace/gmail/api/guides/batch). Massimo 100 chiamate, Google raccomanda al massimo 50. Ogni parte pesa sulla quota. Non affidarsi all'ordine di esecuzione. |
| Identità e parti | [Messaggio](https://developers.google.com/workspace/gmail/api/reference/rest/v1/users.messages), [allegati](https://developers.google.com/workspace/gmail/api/reference/rest/v1/users.messages.attachments) e [thread](https://developers.google.com/workspace/gmail/api/guides/threads). Conservare ID, fonte e revisione. |
| Ricerca | [Filtri Gmail](https://developers.google.com/workspace/gmail/api/guides/filtering). Le date testuali seguono il fuso indicato da Google. L'API ha differenze rispetto alla ricerca web su alias e thread. |
| Modifiche | [Etichette](https://developers.google.com/workspace/gmail/api/guides/labels), [modifica singola](https://developers.google.com/workspace/gmail/api/reference/rest/v1/users.messages/modify) e [batchModify](https://developers.google.com/workspace/gmail/api/reference/rest/v1/users.messages/batchModify). Il limite di 1.000 ID della singola operazione `batchModify` è distinto dal numero di chiamate in un lotto HTTP. |
| Invio | [Alias](https://developers.google.com/workspace/gmail/api/reference/rest/v1/users.settings.sendAs/list), [bozze](https://developers.google.com/workspace/gmail/api/guides/drafts) e [invio](https://developers.google.com/workspace/gmail/api/guides/sending). Il contenitore della bozza conserva il proprio ID, il messaggio viene sostituito. |

## Quote e banda delle API

Valori di riferimento dalla [tabella Google delle quote](https://developers.google.com/workspace/gmail/api/guides/quotas)
consultata il 27 dicembre 2026. Verificare in Cloud Console le quote effettive
del progetto prima di ogni estensione del servizio. I valori sono configurabili.

| Risorsa o metodo | Unità di quota |
| --- | ---: |
| Per utente nello stesso progetto, al minuto | 6.000 |
| Per progetto, al minuto | 1.200.000 |
| `getProfile` o `labels.list` | 1 |
| `history.list` per pagina | 2 |
| `messages.list` per pagina o `messages.modify` | 5 |
| `messages.get` in formato `metadata` o `minimal` | 20 |
| `messages.get` in formato `full` o `raw` | 60 |
| `messages.attachments.get` | 20 |
| `messages.batchModify` | 50 |
| `messages.send` o `drafts.send` | 100 |

**Esempio per dimensionare il recupero.** Una prima pagina con profilo, catalogo,
una lista e 25 letture `metadata` costa `1 + 1 + 5 + 25 × 20 = 507` unità.
Per 50.000 ID nuovi, 100 pagine piene e 50.000 intestazioni costano
`100 × 5 + 50.000 × 20 = 1.000.500` unità. Con 3.000 unità al minuto
per lo storico servono circa 334 minuti di sola capacità di quota. È un calcolo
teorico che esclude corpi, errori, nuove variazioni, concorrenza e latenza.
Riutilizzare i metadati validi riduce il lavoro. Il batch riduce i viaggi di rete.

**Impostazioni iniziali di Qamille da misurare.** Un solo lotto di metadati in
volo per account, fino a 25 richieste indipendenti. Per lo storico usare al massimo
metà del limite utente effettivo, rispettando anche il limite del progetto.
Dimezzare il lotto su limitazioni ripetute e risalire gradualmente dopo il recupero.
Verificare il costo di ogni parte prima dell'invio. Un limite del progetto può
coinvolgere più caselle. Il contatore di un singolo dispositivo non conosce il
consumo aggregato di tutti i client.

Google documenta [banda, concorrenza, invio ed errori](https://developers.google.com/workspace/gmail/api/guides/handle-errors).
I limiti di banda API sono equivalenti a quelli IMAP e indipendenti da essi.
Le applicazioni API dello stesso utente condividono la banda. I limiti di invio
possono essere condivisi con web e SMTP. Una risposta positiva non certifica il
recapito al destinatario.

Per i download API automatici il piano propone un **limite locale prudenziale
separato di 2.000 MB per casella nelle ultime 24 ore**, da validare sul pilota.
Contare anche intestazioni, risposte parziali e dati codificati sul canale HTTP
una sola volta, prima della decodifica MIME. Riservare il budget a blocchi,
registrare i byte già ricevuti anche in caso di interruzione e rendere la parte
inutilizzata. Sospendere i download automatici se la contabilità è indisponibile.
Rispettare sempre le pause imposte da Google, anche per operazioni manuali.
Non sommare i due limiti come capacità disponibile per una singola operazione.
Lo [spazio su disco](../posta-online-specifica.md#5-budget-di-spazio-e-memoria)
è un'altra impostazione.

**Verifica prima della distribuzione.** Controllare [fasce, decorrenze e condizioni Google Workspace](https://developers.google.com/workspace/guides/quota-usage-tiers).
La pagina annuncia regole specifiche per l'accesso di agenti AI esterni dal
1° febbraio 2027 e l'applicazione delle fasce di utilizzo dal 1° aprile 2027.
Valutare separatamente il client di posta, l'eventuale accesso degli agenti e
il trattamento dei dati su servizi di calcolo. Il piano non attiva servizi
a pagamento o autorizzazioni per nuovi agenti.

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

Sul percorso IMAP Qamille riserva al massimo 2.000 MB per casella nelle ultime 24 ore per la sincronizzazione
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
