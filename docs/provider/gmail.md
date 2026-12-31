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
| Cambiamenti | [Sincronizzazione completa e parziale](https://developers.google.com/workspace/gmail/api/guides/sync) e [history.list](https://developers.google.com/workspace/gmail/api/reference/rest/v1/users.history/list). La cronologia può scadere anche dopo poche ore. Un 404 sul cursore richiede una nuova sincronizzazione completa. Una pagina ha 100 voci, al massimo 500. |
| Lotti HTTP | [Batch](https://developers.google.com/workspace/gmail/api/guides/batch). Massimo 100 chiamate, Google raccomanda al massimo 50. Ogni parte pesa sulla quota. Non affidarsi all'ordine di esecuzione. Indirizzo e forma sono in [Lotti](#lotti-http). |
| Identità e parti | [Messaggio](https://developers.google.com/workspace/gmail/api/reference/rest/v1/users.messages), [allegati](https://developers.google.com/workspace/gmail/api/reference/rest/v1/users.messages.attachments) e [thread](https://developers.google.com/workspace/gmail/api/guides/threads). Conservare ID, fonte e revisione. |
| Ricerca | [Filtri Gmail](https://developers.google.com/workspace/gmail/api/guides/filtering). Le date testuali seguono il fuso indicato da Google. L'API ha differenze rispetto alla ricerca web su alias e thread. |
| Modifiche | [Etichette](https://developers.google.com/workspace/gmail/api/guides/labels), [modifica singola](https://developers.google.com/workspace/gmail/api/reference/rest/v1/users.messages/modify) e [batchModify](https://developers.google.com/workspace/gmail/api/reference/rest/v1/users.messages/batchModify). Il limite di 1.000 ID della singola operazione `batchModify` è distinto dal numero di chiamate in un lotto HTTP. La risposta di `batchModify` è vuota: non dice quali messaggi ha cambiato. Si possono dare e togliere `INBOX`, `SPAM`, `TRASH`, `UNREAD`, `STARRED`, `IMPORTANT` e le categorie. `SENT` e `DRAFT` no. |
| Invio | [Alias](https://developers.google.com/workspace/gmail/api/reference/rest/v1/users.settings.sendAs/list), [bozze](https://developers.google.com/workspace/gmail/api/guides/drafts) e [invio](https://developers.google.com/workspace/gmail/api/guides/sending). Il contenitore della bozza conserva il proprio ID, il messaggio viene sostituito. Il MIME si carica come in [Invio e caricamento](#invio-e-caricamento). Al massimo 500 destinatari per messaggio. |

## Quote e banda delle API

Valori di riferimento dalla [tabella Google delle quote](https://developers.google.com/workspace/gmail/api/guides/quotas)
consultata il 27 dicembre 2026. Verificare in Cloud Console le quote effettive
del progetto prima di ogni estensione del servizio. I valori sono configurabili.

Il 28 dicembre 2026 la lettura del progetto del pilota con
`gcloud quotas info list --service=gmail.googleapis.com` ha confermato per
`total_query_cost` 6.000 unità al minuto per utente e 1.200.000 per progetto.
La metrica distinta `default` indica 15.000 per utente e 1.200.000 per progetto.
Il client mantiene il limite più basso. Gmail API risulta abilitata.

| Risorsa o metodo | Unità di quota |
| --- | ---: |
| Per utente nello stesso progetto, al minuto | 6.000 |
| Per progetto, al minuto | 1.200.000 |
| `getProfile`, `labels.list`, `labels.get` o `settings.sendAs.list` | 1 |
| `history.list` per pagina | 2 |
| `messages.list` per pagina, `messages.modify`, `messages.untrash`, `drafts.list`, `labels.create`, `labels.update` o `labels.delete` | 5 |
| `drafts.create` o `drafts.delete` | 10 |
| `drafts.update` | 15 |
| `messages.get` o `drafts.get` in formato `metadata` o `minimal` | 20 |
| `messages.get` o `drafts.get` in formato `full` o `raw` | 60 |
| `messages.attachments.get` o `messages.trash` | 20 |
| `threads.get` in formato `metadata` o `minimal` | 40 |
| `messages.batchModify` | 50 |
| `messages.send` o `drafts.send` | 100 |
| `threads.get` in formato `full` | 120 |

Anche una risposta 4xx o 5xx consuma le sue unità, e un lotto di *n* parti vale *n* richieste.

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

### Che cosa fa il client di Qamille

Il client comune è in `app/src/infrastructure/providers/gmail/api/`. Dal 28 dicembre 2026 il login Google
verifica la Gmail API. Alla prima sincronizzazione `MailService::sync_connected` controlla ogni vecchia
connessione OAuth, rispettando la sospensione e il [ritorno esplicito a IMAP](../playbook/gmail-api.md#pilota-autorizzato).
Permessi e fonti sono nella tabella [Gmail API per gli account OAuth](#gmail-api-per-gli-account-oauth) e nelle righe dei singoli metodi qui sotto.

| Regola | Valore e posto nel codice |
| --- | --- |
| Unità per casella | 6.000 al minuto, di cui al massimo 3.000 per il lavoro in secondo piano. `ledger.rs` |
| Unità per progetto | 1.200.000 al minuto, sommando le caselle di questo archivio. Il consumo di altri computer resta ignoto. |
| Finestra | 61 secondi, uno più di Google, perché i due orologi non coincidono. |
| Contatore | `gmail-api.sqlite3` nella cartella dei dati, comune a tutti i processi. Contiene impronte di casella e progetto, orari, unità, pause e byte. Nessun indirizzo. |
| Lotto | 25 intestazioni, uno solo in volo per casella. Si dimezza a ogni limite. Dopo quattro lotti pieni riusciti cresce di un quarto, fino a 25. |
| Attese senza un tempo di Google | Da 1 secondo, raddoppiano fino a 64 con una parte casuale di meno di un secondo. Un'ora per un limite giornaliero. |
| Pazienza | 10 secondi se una persona aspetta, 65 per il secondo piano, 5 per l'inventario, che riprende da solo più tardi. Oltre, la richiesta torna con l'errore e la pausa resta scritta. |
| Durata di una richiesta | 30 secondi. 180 per ciò che porta il contenuto di un messaggio, 270 per un invio. |
| Banda | 2.000 MB per casella nelle ultime 24 ore per i download automatici, in una tabella distinta da quella di IMAP. L’indice dei messaggi più vecchi di un giorno si ferma a 1.800: gli altri 200 restano alla posta che arriva dopo. `gmail_downloads.rs` |
| Scritture | Chieste una volta sola. Dopo una risposta persa Qamille guarda le variazioni o gli Inviati prima di decidere. |

I byte sono contati dopo la decompressione HTTP, quindi il contatore può solo eccedere il traffico reale. La
differenza va misurata sul pilota.

**Verifica prima della distribuzione.** Controllare [fasce, decorrenze e condizioni Google Workspace](https://developers.google.com/workspace/guides/quota-usage-tiers).
La pagina annuncia regole specifiche per l'accesso di agenti AI esterni dal
1° febbraio 2027 e l'applicazione delle fasce di utilizzo dal 1° aprile 2027.
Valutare separatamente il client di posta, l'eventuale accesso degli agenti e
il trattamento dei dati su servizi di calcolo. Il piano non attiva servizi
a pagamento o autorizzazioni per nuovi agenti.

## Permessi, lotti ed errori delle API

Pagine Google lette il 27 dicembre 2026. Le righe «osservato» vengono da richieste senza credenziali valide fatte lo stesso giorno.

### Permessi per metodo

| Metodo | Basta uno di questi permessi |
| --- | --- |
| [`getProfile`](https://developers.google.com/workspace/gmail/api/reference/rest/v1/users/getProfile) | `mail.google.com`, `gmail.modify`, `gmail.readonly`, `gmail.metadata`, `gmail.compose` |
| [`messages.list` e `messages.get`](https://developers.google.com/workspace/gmail/api/reference/rest/v1/users.messages/list) | `mail.google.com`, `gmail.modify`, `gmail.readonly`, `gmail.metadata` (solo intestazioni, senza `q`) |
| [`labels.list`](https://developers.google.com/workspace/gmail/api/reference/rest/v1/users.labels/list) | `mail.google.com`, `gmail.modify`, `gmail.readonly`, `gmail.metadata`, `gmail.labels` |
| [`settings.sendAs.list`](https://developers.google.com/workspace/gmail/api/reference/rest/v1/users.settings.sendAs/list) | `mail.google.com`, `gmail.modify`, `gmail.readonly`, `gmail.settings.basic` |
| [Scrivere e inviare bozze](https://developers.google.com/workspace/gmail/api/reference/rest/v1/users.drafts/create) | `mail.google.com`, `gmail.modify`, `gmail.compose`. Per leggerle basta anche `gmail.readonly`. |
| [`history.list`](https://developers.google.com/workspace/gmail/api/reference/rest/v1/users.history/list) | `mail.google.com`, `gmail.modify`, `gmail.readonly`, `gmail.metadata` |
| [`messages.attachments.get`](https://developers.google.com/workspace/gmail/api/reference/rest/v1/users.messages.attachments/get) e [`threads.get`](https://developers.google.com/workspace/gmail/api/reference/rest/v1/users.threads/get) con il contenuto | `mail.google.com`, `gmail.modify`, `gmail.readonly` |
| [`messages.modify`](https://developers.google.com/workspace/gmail/api/reference/rest/v1/users.messages/modify), `batchModify`, `trash`, `untrash` | `mail.google.com`, `gmail.modify` |
| [`messages.send`](https://developers.google.com/workspace/gmail/api/reference/rest/v1/users.messages/send) | `mail.google.com`, `gmail.modify`, `gmail.compose`, `gmail.send` |

Qamille guarda i permessi che Google elenca insieme al token (`scope`) prima di chiedere qualcosa. Una casella può
passare alle API solo con `gmail.modify` o con l'accesso completo, e solo se `getProfile` risponde con l'indirizzo
dell'account.

Il 28 dicembre 2026 abbiamo ricontrollato [i permessi di `getProfile`](https://developers.google.com/workspace/gmail/api/reference/rest/v1/users/getProfile).
Anche `gmail.metadata` permette di leggere il profilo. Qamille controlla quindi il permesso di gestire la posta
anche sul token rinnovato dopo un 401. Se manca l'elenco dei permessi, Qamille non avvia il passaggio né IMAP IDLE.
Se il progetto o il dominio rifiuta l'API e il token permette ancora IMAP, l'app mostra il motivo e continua
la sincronizzazione esistente. Riprova il passaggio dopo un riavvio o un aggiornamento delle credenziali.
Un rifiuto della sola IMAP con Gmail API funzionante comporta una nuova verifica del profilo e la lettura
della posta in arrivo via API.

### Lotti HTTP

Il [documento di discovery](https://gmail.googleapis.com/$discovery/rest?version=v1) (revisione 20261214) indica
`batchPath: "batch"`, cioè `POST https://gmail.googleapis.com/batch`. Osservato: risponde come `/batch/gmail/v1`.

- La richiesta è `multipart/mixed`. Ogni parte ha `Content-Type: application/http` e un `Content-ID` proprio.
- La risposta esterna è 200 anche quando ogni parte è un 401. Ogni parte porta la sua riga di stato, le sue
  intestazioni e il suo JSON, con `Content-ID: <response-…>` della richiesta corrispondente.
- L'ordine non è garantito. Qamille abbina le parti per `Content-ID` e chiede di nuovo solo quelle mancanti.

### Invio e caricamento

Fonti lette il 27 dicembre 2026: [documento di discovery](https://gmail.googleapis.com/$discovery/rest?version=v1),
[caricamento dei file](https://developers.google.com/workspace/gmail/api/guides/uploads) e
[conversazioni](https://developers.google.com/workspace/gmail/api/guides/threads).

- `messages.send` e `drafts.send` accettano un file `message/*` fino a 36.700.160 byte, all'indirizzo
  `/upload/gmail/v1/users/me/messages/send` e `/drafts/send`.
- Con `uploadType=multipart` il corpo è `multipart/related` in due parti: il JSON e poi il messaggio (`message/rfc822`).
  Qamille usa questa forma, così un allegato grande non cresce di un terzo come nel campo `raw`.
- `drafts.send` con ID e messaggio aggiorna la bozza e la invia insieme. Nel
  [pilota del 28 dicembre 2026](../playbook/gmail-api.md#esito-del-28-dicembre-2026) il messaggio in Inviati
  aveva l'oggetto del MIME caricato, diverso da quello della bozza.
- Una risposta entra nella conversazione se ha `threadId`, `References` e `In-Reply-To` corretti e lo stesso oggetto.
- Nel medesimo invio Gmail ha sostituito il `Message-ID` scritto da Qamille.
  Il simulatore copre sia la conservazione sia la sostituzione con `ownIds`.
- Un messaggio scritto al proprio indirizzo è uno solo, con `SENT` e `INBOX`. Osservato il 29 dicembre 2026 nel
  collaudo fra due caselle vere. Archiviarlo toglie `INBOX` e lascia `SENT`. In Qamille ha una sola riga, e Inviati
  la elenca per l'etichetta (`Email::is_sent`). La copia scritta all'invio si riconosce allo stesso modo quando la
  risposta di `messages.send` non si legge. Il simulatore fa lo stesso (`deliver` in `index.mjs`).
- Gmail riscrive ciò che consegna. Osservato il 29 dicembre 2026 fra due caselle vere: un `.eml` spedito come
  `application/octet-stream` arriva smontato, con i testi in `attachment.txt` e `attachment.html` e i suoi file sciolti.
  Spedito come `message/rfc822` in `7bit` arriva intero, sei file su sei. La copia in Inviati resta com'era.
  Un file di 0 byte non arriva, mentre la copia in Inviati lo conserva. Il simulatore fa lo stesso (`received` in
  `gmail-api.mjs`). Qamille lo [chiede prima dell'invio](../posta-uso-quotidiano.md#2-controllare-gli-allegati).

Un invio che non è mai partito si riconosce dalla fase, non dal codice dell'errore. Il messaggio si scrive solo a
connessione aperta, dopo TCP, eventuale proxy e TLS. Un errore prima di quel punto prova che Google non ha visto nulla:
l'invio torna in coda e riparte da solo. Dopo, lo stesso codice lascia l'esito incerto. Osservato il 29 dicembre 2026
nel collaudo fra due caselle vere: con una regola in uscita di Windows Firewall la connessione fallisce con 10013
(WSAEACCES), non con 10061 come quando è il server a rifiutarla. Il simulatore taglia ogni nuova connessione prima
della fine di TLS con l'ordine `opening` di `serve.mjs`.

### Scheda della casella

`Qamille.exe --provider-report <id>` scrive la [scheda locale](imap.md#scheda-locale-del-gestore) anche per una casella
Google. `gmail_api` contiene, per gli ultimi 30 giorni, le richieste di ogni giorno per metodo ed esito con unità e
durata, le pause, i byte delle ultime 24 ore, il trasporto e lo stato dell'inventario. `sends_to_verify` conta gli invii
rimasti senza conferma. Sono solo numeri: nessun indirizzo, oggetto o etichetta. Le cartelle IMAP della stessa scheda
possono invece nominare i clienti.

### Errori e che cosa fa Qamille

Fonti: [errori della Gmail API](https://developers.google.com/workspace/gmail/api/guides/handle-errors) e
[motivi comuni delle API Google](https://github.com/googleapis/googleapis/blob/master/google/api/error_reason.proto).

| Risposta | Significato | Qamille |
| --- | --- | --- |
| 401 `authError` | Token scaduto o rifiutato. | Un rinnovo, uno solo per tutte le richieste in attesa. Se anche il nuovo è rifiutato la casella si ferma con `sign_in_expired`. |
| 403 `insufficientPermissions` o `ACCESS_TOKEN_SCOPE_INSUFFICIENT` | Manca un permesso. | `gmail_permission_missing`. Nessuna ripetizione. |
| 403 `accessNotConfigured` o `SERVICE_DISABLED` | API spenta nel progetto Google. | `gmail_api_disabled`. Nessuna ripetizione. |
| 403 `domainPolicy` | L'amministratore vieta il servizio. | `gmail_domain_policy`. Nessuna ripetizione. |
| 403 `userRateLimitExceeded` o 429 | Limite della casella: unità, richieste insieme o banda. | Pausa della casella. Le altre proseguono. |
| 403 `rateLimitExceeded` | Limite del progetto. | Pausa di tutte le caselle con lo stesso progetto OAuth. |
| 403 `dailyLimitExceeded` | Limite giornaliero del progetto. | Pausa del progetto di almeno un'ora. |
| 429 «Mail sending» | Limite di invio. | Si fermano gli invii. La lettura prosegue. |
| 500, 502, 503, 504 o rete caduta | Guasto che può passare. | Le letture si ripetono poche volte con attese crescenti. Un invio riparte da solo soltanto se [la connessione non si è mai aperta](#invio-e-caricamento). |

`insufficientPermissions` e `accessNotConfigured` sono i nomi storici: le pagine attuali non li elencano. Google non
documenta la forma esatta del tempo di attesa. Qamille legge sia l'intestazione `Retry-After` sia l'orario scritto
nel messaggio, e con nessuno dei due usa le proprie attese. Una pausa è scritta su disco prima di qualunque altra
richiesta e vale anche dopo un riavvio.

Il 28 dicembre 2026 abbiamo ricontrollato [le risposte dei lotti](https://developers.google.com/workspace/gmail/api/guides/batch),
[gli errori di Gmail](https://developers.google.com/workspace/gmail/api/guides/handle-errors) e
[`Retry-After` in RFC 9110](https://www.rfc-editor.org/rfc/rfc9110.html#section-10.2.3).
In un lotto Qamille conserva le risposte valide e registra separatamente le pause della casella e del progetto.
Una parte riuscita non autorizza un altro rinnovo per la parte rifiutata. Un 503 con `Retry-After` lascia
in pausa la casella anche dopo un riavvio. Se riguarda una scrittura, l'esito resta incerto.

Il simulatore riproduce queste risposte, le unità per metodo e i limiti per casella e progetto. Le prove sono in
[G01–G24](../playbook/gmail-api.md#prove-automatiche).

### Rifiuti di Calendar e dei Contatti

Fonti: prova del 29 dicembre 2026 fra due caselle Gmail vere, [errori di Calendar](https://developers.google.com/workspace/calendar/api/guides/errors)
riletti lo stesso giorno.

La frase di un errore di Google è sempre in inglese, qualunque sia la lingua dell'account, parla di campi e di token e può
contenere un indirizzo. Qamille non la mostra e non la registra. Tiene stato e motivo e dice una frase propria, tradotta
nell'interfaccia:

| Risposta di Calendar | Che cosa legge la persona |
| --- | --- |
| 401 | L'accesso a Google è scaduto. |
| 403 `insufficientPermissions` | Il calendario di questo account va ricollegato. |
| 403 `rateLimitExceeded`, `userRateLimitExceeded` o 429 | Google limita le richieste: riprovare tra qualche minuto. |
| 403 `quotaExceeded` | L'account ha raggiunto un limite di Calendar: riprovare tra qualche ora. |
| 403 `forbiddenForNonOrganizer` | Solo l'organizzatore può modificare l'evento. |
| 403, altri motivi | L'account non ha il permesso su quel calendario. |
| 400 in una scrittura | Date, indirizzo di un invitato o altri dati non accettati. |
| 404 e 410 | L'elemento non c'è più. In un elenco, 410 fa rileggere il calendario dall'inizio. |
| 412 | L'evento è cambiato nel frattempo. |
| 5xx | Google Calendar non risponde ora. |

I Contatti fanno lo stesso in `map_error` (`google_people.rs`). Una risposta della Gmail API senza un significato
proprio resta `http status: N` nel nucleo, che la legge per decidere, e diventa una frase nel catalogo dell'interfaccia
(`backend-text.ts`). Il simulatore rifiuta a comando con le parole di Google (`fail` in `calendar.mjs` e `people.mjs`).

Quando Google non è raggiungibile, posta, calendario e contatti lo scoprono insieme. L'interfaccia mostra un solo
avviso su questo guasto, che va via da sé dopo dieci secondi. Quelli che arrivano mentre è visibile non si aggiungono
e non compaiono dopo (`notice-topic.ts`). Finché la posta non è aggiornata, sotto la barra del titolo restano
**Sincronizzazione non riuscita** e **Riprova**. La **Cronologia delle attività** conserva i guasti di posta e contatti, non quelli del calendario.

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

Con la sincronizzazione delle etichette attiva, una regola usa solo etichette già presenti nella casella.
Se l’etichetta manca, l’azione fallisce e il messaggio resta com’è. La persona può ricrearla a mano.
Le [prove con Gmail simulato](../../app/tests/gmail_mailbox/actions.rs) del 28 dicembre 2026
controllano entrambi i percorsi. In IMAP la regola chiede `UID COPY` senza `CREATE`, anche se il
server risponde `NO [TRYCREATE]`. Con le API la regola non chiede `labels.create`, anche quando
la copia locale dell’elenco delle etichette contiene ancora il vecchio identificativo.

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

Con le API un messaggio nuovo arriva da `messages.get` in formato `metadata`: tipo e intestazioni, nessun elenco dei
file. Lo dà la lettura dell'originale, che fa l'indice. Osservato il 29 dicembre 2026 in un collaudo fra due caselle
Gmail vere: gli allegati erano noti circa 38 secondi dopo il messaggio. Fino ad allora un filtro sui file non include
né esclude il messaggio e la ricerca si dichiara parziale. `has:attachment` e `filename:` di Gmail conoscono già i file,
quindi «Cerca sul server» completa la ricerca. Il simulatore risponde allo stesso modo; la prova è in
[`content.rs`](../../app/tests/gmail_mailbox/content.rs).

Nello stesso collaudo la prima indicizzazione di una casella di circa 23.700 messaggi ha consumato i 2.000 MB del giorno in
meno di dieci ore. Da quel momento la posta nuova arrivava, ma non si trovava per testo o allegati fino al giorno dopo. Per
questo l'indice della posta vecchia lascia 200 MB alla nuova.

Nello stesso collaudo del 29 dicembre 2026 ogni invito di Google Calendar aveva due volte lo stesso calendario, con la
stessa misura: una parte `text/calendar` senza nome e il file `invite.ics` di tipo `application/ics`. Qamille ne mostra
[uno solo](../formato-email.md#il-calendario-ripetuto-di-un-invito).

## Mittente

La [risorsa sendAs](https://developers.google.com/workspace/gmail/api/reference/rest/v1/users.settings.sendAs)
distingue `accepted` da `pending`. Provare separatamente alias verificato, in attesa, assente e
accesso con sola password per app. In quest'ultimo caso manca il consenso all'API per verificare
l'alias. Per il consenso vedere [Accesso con Google](../oauth-google.md).

Il codice di Gmail è in `app/src/infrastructure/providers/gmail/`. Il registro sceglie anche la sorgente dell’indice.
