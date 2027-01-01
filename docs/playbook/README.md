# Playbook dei test di Qamille

Apri il [registro dei 60 flussi](flussi.md). Ogni riga rimanda a una ricetta, agli esiti attesi passo per passo e a una verifica finale. Esegui separatamente tutte le varianti, anche quando il percorso principale riesce. Questo è un piano di collaudo. Il risultato di una sessione va registrato a parte.

Il [catalogo Gherkin](../../qa/auat/playbook/) conserva le schede, le ricette e le varianti. La [guida AUAT](../guides/AUAT.md) separa l’anteprima Sample dalle prove native e dai percorsi con consenso esplicito.

| Parte dell’app | Prove complete e controlli singoli |
|---|---|
| [Visualizzazione posta e collegamento account](visualizzazione-posta.md) | V01–V12 elenco, lettore HTML e testo, tastiera e touch. A01–A08 colori, tempi, salvataggio e conferma di uscita. |
| [Posta, ricerca e allegati](posta.md) | P-E1 ricezione e risposta, P-E2 composizione con file, riavvio e invio, P-E3 ricerca e azioni multiple, P-E4 anteprima e inoltro, P-E5 casella PEC. Matrici P, Q e C. |
| [Uso quotidiano della posta](posta-uso-quotidiano.md) | PU01–PU24 precaricamento, avvisi prima dell'invio, ricerche salvate, regole, immagini remote, pulizia dei link e sorgente originale. |
| [Migrazione Gmail OAuth](gmail-api.md) | G01–G24 confronto IMAP e API, quote, storico, variazioni, contenuti, etichette, invio e ritorno al percorso precedente. |
| [Calendario e account](calendario.md) | CAL-E1–4 creazione, inviti, modifiche, cancellazione e conflitti. ACC-E1–3 registrazione, riconnessione e rimozione. |
| [Riunioni e Meet](riunioni.md) | RIU-01–08 dall’invito alla registrazione, ascolto, recupero, trascrizione, verbale ed esportazione. |
| [Rubrica, assistente e attività](rubrica.md) | Contatti, origini, duplicati, composizione, fonti della risposta e verifica della cronologia. |
| [Finestre, scorciatoie e impostazioni](finestre.md) | Avvio, comandi Windows, accessibilità, preferenze, archivio, protezione dei dati, servizi e ripristino. |
| [MCP](mcp.md) | 215 controlli di protocollo e delle operazioni esposte dagli 81 strumenti. Comprende i rifiuti previsti. |

## Profilo di collaudo

1. Annota commit, edizione, versione dell’eseguibile, Windows, WebView2, lingua, scala e dimensioni. Usa un utente di collaudo e cartelle temporanee dedicate per archivio, credenziali e WebView. Verifica prima di ogni scrittura che le sole caselle attive siano sintetiche. Non usare dati o installazioni di lavoro.
2. Parti da [sample.json](../../desktop/src/lib/sample.json) con due caselle. Usa indirizzi `@example.invalid`, password fittizie, un codice univoco nell’oggetto e un allegato noto. Per i casi di prima apertura prepara anche un archivio vuoto. Per gruppi e ricerche aggiungi le righe descritte nelle schede.
3. Per la consegna locale usa Sample. Per il recapito o la modifica di un invito usa il simulatore del provider con due destinatari osservabili e registro delle richieste. Per Meet usa collegamento intercettato, input audio sintetico e risposte simulate. Blocca le destinazioni esterne. Nessun pagamento, messaggio, invito o accesso reale.
4. Riparti dai dati iniziali a ogni variante. Mantieni lo stesso profilo fino alla fine di un flusso, inclusi i riavvii. Se manca un simulatore o una funzione di sistema segna **bloccato**. Un comando accettato dall’interfaccia non prova che il destinatario abbia ricevuto qualcosa.

## Prova di ogni pulsante e tasto

Su una macchina autorizzata, con l’[anteprima di prova](../ux-flows/riprodurre.md) attiva, esegui `node docs/ux-flows/agente/run.mjs --controls`. Nel percorso temporaneo indicato trovi `controlli/<flusso>.md` con una riga per controllo accessibile all’apertura e dopo ogni passo. Le righe ripetute restano separate. La raccolta non prova i clic e non pubblica le immagini.

Le righe **Verifica subito** indicano un avviso sopra il centro di un pulsante e riportano le coordinate da controllare. Ripeti il clic nello stesso stato per confermare il difetto. Se una ricetta si interrompe, la raccolta conserva i passi disponibili, prosegue con gli altri flussi e termina con errore. Registra i passi mancanti come bloccati.

1. Per ogni riga identifica pannello, riga dati e comando. Aggiungi anche le voci che appaiono solo passando il puntatore, aprendo un menu, espandendo una riga, riducendo la finestra o provocando un errore. Confronta con lo schermo. Un pulsante visibile senza nome o assente nell’albero accessibile richiede una segnalazione.
2. Da stato iniziale premi il centro del controllo col puntatore. Riparti dallo stesso stato e raggiungilo con Tab, Maiusc+Tab o le frecce. Usa Invio o Spazio secondo il ruolo. Verifica nome, focus, stato premuto, selezione, effetto esatto e ritorno del focus. Prova separatamente ogni voce, opzione, scorciatoia e pulsante di chiusura. Niente clic forzati, eventi sintetici sul bersaglio o attese fino alla scomparsa di un avviso.
3. Ripeti sul primo e sull’ultimo elemento, con stato vuoto, disabilitato, occupato e in errore. In un campo prova incolla, cancella, valore errato, conferma e annulla. In un menu prova anche Esc e clic esterno. Durante l’attesa prova doppio clic e pressione ripetuta. Un comando disabilitato non deve modificare dati o inviare richieste.
4. Dopo ogni modifica verifica sia lo stato visibile sia la fonte autorevole, ad esempio archivio riletto, file riaperto o ricevuta del simulatore. Confronta con l’altro account. Per le azioni annullabili prova recupero immediato, scadenza, errore e riavvio.
5. Registra una riga anche per le varianti Windows, i controlli di sistema e le azioni senza pulsante. Le ricette browser fotografano solo gli stati raggiunti e non osservano i menu nativi o chiusi.

## Prova automatica sul programma vero

`npm run test:live` (da `desktop`) apre il `Qamille.exe` pubblico su Windows, preme i suoi pulsanti e controlla che cosa resta in un Google simulato sullo stesso computer: posta con Gmail API, IMAP e SMTP, Calendar, Contatti e accesso. Gira solo in GitHub Actions, perché dà a quel computer i nomi di Google, e fa parte della [release](../../.github/workflows/release.yml), in quattro parti su quattro macchine: se una prova fallisce non si pubblica nulla. Con il nome di una o più aree esegue solo quelle, ad esempio `npm run test:live calendario scrittura`. Per ogni prova fallita lascia l’immagine della finestra in `checks/live`, che la release conserva per sette giorni.

Ogni prova ha per titolo ciò che fa e i pulsanti che preme. L’elenco è nel file dell’area. Una nuova funzione riceve la sua prova lì. L’area `lento` ripete i gesti più comuni con un Google che risponde in ritardo, come quello vero, e una casella di 4.000 messaggi: ogni sua prova dice quanti secondi si può aspettare al massimo. Le sue ultime prove portano l’archivio a 60.000 messaggi, com’era prima del database, e misurano il primo avvio, la memoria a finestra chiusa e l’uscita di ogni processo.

| Scheda | Aree |
|---|---|
| [Visualizzazione posta e collegamento account](visualizzazione-posta.md) | [accesso](../../desktop/tests/live/accesso.mjs), [posta](../../desktop/tests/live/posta.mjs), [lento](../../desktop/tests/live/lento.mjs) |
| [Posta, ricerca e allegati](posta.md) | [posta](../../desktop/tests/live/posta.mjs), [scrittura](../../desktop/tests/live/scrittura.mjs), [ricerca](../../desktop/tests/live/ricerca.mjs) |
| [Calendario e account](calendario.md) | [calendario](../../desktop/tests/live/calendario.mjs), [impostazioni](../../desktop/tests/live/impostazioni.mjs) |
| [Riunioni e Meet](riunioni.md) | [riunioni](../../desktop/tests/live/riunioni.mjs) |
| [Rubrica, assistente e attività](rubrica.md) | [contatti](../../desktop/tests/live/contatti.mjs), [assistente](../../desktop/tests/live/assistente.mjs), [riunioni](../../desktop/tests/live/riunioni.mjs) per la cronologia |
| [Finestre, scorciatoie e impostazioni](finestre.md) | [impostazioni](../../desktop/tests/live/impostazioni.mjs), [riavvio](../../desktop/tests/live/riavvio.mjs) |

Questa prova dice che Qamille funziona con un Google simulato. Non dice nulla di una casella vera: per quella c’è la prova qui sotto.

Restano da provare sul programma installato, a mano o con il [prompt](prompt.md): il recapito con un vero account Google, le caselle PEC, le schermate dell’edizione Professional, le finestre di Windows per scegliere, salvare e stampare file, la registrazione da un microfono, l’icona accanto all’orologio e le notifiche, l’apertura del browser.

## Prova completa sul programma vero

Il [prompt pronto da copiare](prompt.md) fa collaudare a un agente il Qamille installato sul PC Windows del proprietario, con clic veri e con le due caselle vere già collegate. È l’unica eccezione alle regole del profilo di collaudo: messaggi e inviti partono davvero, ma solo fra quelle due caselle, e si modifica solo ciò che il collaudo ha creato. Prima di cominciare l’agente copia l’archivio. Oltre a queste schede cerca da sé ogni comando della finestra e aggiunge i casi che mancano, poi misura tempi, fluidità e stabilità. I casi che chiedono un errore simulato e non si possono provocare lì restano **bloccati** e si provano in automatico.

## Regressioni da eseguire per prime

| ID | Riproduzione e condizione per superare la prova | Prova mirata |
|---|---|---|
| R1 | Archivia due mail. Premi i due Annulla entro 5 s senza chiudere altri avvisi. Ritornano entrambe, una per clic. | [Selezione multipla](../ux-flows/flussi/posta-selezione-multipla.md) |
| R2 | Chiudi Un giorno in Da fare, seleziona tutto. Il totale include le righe nascoste e la barra ne indica il numero prima dell’azione. | [Gruppi chiusi](../ux-flows/flussi/posta-selezione-gruppi.md) |
| R3 | Salva e riapri subito lo stesso evento. Elimina, Annulla e Salva ricevono il clic. Ripeti dopo modifica. | [Calendario](../../desktop/tests/calendar-flow.mjs) |
| R4 | Simula credenziali assenti su una casella e un errore di rete su un’altra. Solo la prima propone Ricollega anche dopo Riprova. | [Accesso](../../desktop/tests/google-sign-in.mjs) e [stato nativo](../../desktop/tests/mail-sync-feedback-native.mjs) |
| R5 | Sospendi il caricamento, poi fallo fallire. Niente zero o messaggio di successo. Riprova con cartella davvero vuota e verifica zero. | [Caricamento](../../desktop/tests/mail-opening.mjs) |
| R6 | Alterna Rubrica, Calendario e Posta durante la lettura. Riapri la stessa mail solo se è ancora nella vista. Nuova ricerca e spostamento prevalgono sulla risposta in ritardo. | [Lettore](../../desktop/tests/mail-opening.mjs) |
| R7 | Metti in sola lettura solo il file temporaneo delle preferenze. Cambia la X con Spazio. Errore visibile, memoria e disco invariati. Ripristina la scrittura, riprova e riavvia. | [Windows](../../desktop/tests/background-native.mjs) |
| R8 | Leggi e annulla un lavoro assente. Entrambe le risposte devono essere `not_found`. Un lavoro attivo altrove resta protetto. | [Protocollo](../../app/tests/mcp_protocol.rs) |
| R9 | Trascina una mail nella bozza e apri subito Firma. Verifica conteggio, riapertura, invio annullato e rimozione del solo file scelto. | [Allegati](../../desktop/tests/mail-drag-attach.mjs) |
| R10 | Cerca mentre sta arrivando un altro messaggio. Con la mail precedente ancora tra i risultati, nessuna lettura tardiva può sostituirla o segnare l’altra come letta. Cambia account dopo aver ampliato la ricerca. | [Posta Q11–Q12](posta.md) |
| R11 | Sospendi un invito e revoca il calendario scelto. Rientra con due risposte fuori ordine. Nessun salvataggio implicito in locale, nessuna conferma di collegamento prima dell’esito. | [Calendario CAL-R5–8](calendario.md) |
| R12 | Ripeti Nuovo, lascia un indirizzo duplicato in modifica e fai fallire la copia di recupero. Nessuna bozza vuota aggiuntiva. Riprova e rileggi originale e copia. | [Bozze C17–C19](posta.md) |
| R13 | Annulla la scelta dei file, ripeti lo stesso allegato, supera il limite di un byte. Verifica revisione, contenuto e file temporanei anche durante un salvataggio. | [Allegati C09a–c](posta.md) |
| R14 | Confronta la larghezza dell’oggetto prima, durante e dopo il passaggio del mouse. Apri la tabella e conta le righe occupate da «Status». | [Elenco e lettore V01–V08](visualizzazione-posta.md) |
| R15 | Collega una seconda casella con la stessa iniziale. Tieni fermo il ricaricamento. Verifica subito colori e presenza, poi esci senza altre modifiche. | [Account A01–A04](visualizzazione-posta.md) |
| R16 | Ripeti con una preferenza in modifica. Verifica i tre pulsanti anche a 480 px. Scarta la preferenza e riapri la casella. | [Conferma A05–A08](visualizzazione-posta.md) |
| R17 | Collega un account Google con tutte le caselle spuntate. A fine accesso leggi la pagina del browser, ricaricala e premi Indietro. Ripeti dopo «Annulla». La pagina dice sempre com’è andata, mai «127.0.0.1 ha rifiutato la connessione». Calendario e Rubrica non chiedono un altro accesso. | [Accesso](../../desktop/tests/live/accesso.mjs) |
| R18 | Apri un evento, segna dove sta «Salva» e fai comparire una notifica, ad esempio sincronizzando senza rete. La notifica sta davanti alla scheda, sopra i pulsanti. Titolo e pulsanti non si spostano, né quando arriva né quando va via. Ripeti con un’azione non riuscita, che resta finché non la chiudi: prende posto sopra la pagina, «Salva» scende ma resta visibile e si preme, anche nella finestra minima. | [Calendario](../../desktop/tests/live/calendario.mjs) |
| R19 | Con Qamille in secondo piano, fai arrivare la [mail HTML con codice di sole lettere](../../app/tests/messages/two-factor.eml). La notifica offre «Copia codice» e nasconde oggetto e codice. Verifica gli appunti. Con due codici diversi il pulsante deve sparire. | [Windows OS-04](finestre.md#os-04-copia-codice) · [Rilevatore](../../app/tests/mail_otp.rs) · [Anteprima](../../app/tests/gmail_mailbox/content.rs) |

## Prove trasversali per ogni flusso

| Condizione | Procedura e criterio |
|---|---|
| Correttezza e isolamento | Usa due profili e due oggetti con lo stesso titolo ma ID diversi. Verifica account, ID, revisioni, byte e numero di richieste. Cambia account durante l’attesa. Nessuna risposta deve finire sulla nuova selezione. |
| Resilienza | Ripeti offline, con 2 s di ritardo, timeout, risposta fuori ordine, permesso negato e ripristino. Interrompi il solo processo di prova durante un salvataggio. Riapri e verifica ultima revisione confermata, eventuale bozza locale, coda e assenza di duplicati. In italiano nessun errore resta solo in inglese: se Qamille non conosce la frase dice «Operazione non riuscita» con l’originale tra parentesi. |
| Stabilità e reattività | Fai sei avvii a freddo e due serie da 25 passaggi. Misura separatamente clic → primo riscontro e clic → dati utilizzabili. Registra mediana, 95° percentile, massimo, memoria e processi residui. Confronta a parità di dati e macchina con la versione precedente. Segnala blocchi, arresti, crescita persistente e regressioni ripetibili. Niente orologio virtuale nelle misure. |
| Schermo e accessibilità | Ripeti a 1440×900, 1024×768 e al minimo nativo, con scala 100%, 150% e 200%. In anteprima includi 1139, 859 e 619 px, tema chiaro e scuro, italiano e inglese, movimento ridotto. Verifica testo lungo, contrasto, focus, scorrimento, comandi compattati e assenza di sovrapposizioni con avvisi. |
| Privacy | Con consenso negato, credenziali scadute e permessi minimi verifica che non partano dati o registrazioni indesiderate. Controlla che log e avvisi non contengano password, token o Ccn esposti. Per tutte le prove conserva solo evidenze sintetiche. |

## Esecuzione e registrazione

- **Verify su develop** esegue i controlli economici definiti in [verify.json](../../.github/verify.json). [Il controllo del playbook](../../desktop/tests/playbook.mjs) confronta ricette, pagine, registro e catalogo MCP. Una nuova funzione richiede il caso positivo, il rifiuto o errore e la ripresa. Per un nuovo difetto aggiungi la riproduzione alla tabella e una prova ripetibile.
- **Browser manuale** su macchina autorizzata, da `desktop`, con `npm run test:browser` per tutti i gruppi o `npm run test:browser -- --group mail` per il singolo gruppo. Gli altri gruppi sono `compose` e `settings`. Le ricette UX sono una suite distinta.
- **Windows** usa il binario self-hosted prodotto dalla pipeline in `release/Qamille.exe` o in `QAMILLE_NATIVE_EXE`. L’edizione Professional richiede una sessione di prova per superare l’accesso. Da `desktop` esegui separatamente `node tests/mail-lifecycle-native.mjs`, `node tests/background-native.mjs`, `node tests/mail-sync-feedback-native.mjs`, `node tests/meetings-native.mjs` e `node tests/mcp-playbook-native.mjs`. Rispetta le precondizioni degli script, compresa l’uscita completa dall’app. I controlli nativi automatici sono quelli della [release](../../.github/release.json).

Copia questa intestazione nel verbale. Usa **superato**, **fallito**, **bloccato** o **da eseguire**. Indica sempre se la prova usa anteprima, Sample, servizio simulato o Windows. Una riga incompleta non vale come superata.

| Scheda, ID e variante | Versione e ambiente | Dati e azione | Atteso | Osservato e tempi | Esito | Evidenza e difetto |
|---|---|---|---|---|---|---|
| | | | | | | |
