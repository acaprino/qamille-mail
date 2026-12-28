# Piano di implementazione delle otto funzioni della posta

27 dicembre 2026 · Base di analisi `develop` a `c3235aa`

[Guida](../../posta-uso-quotidiano.md) · [Specifica](../../specs/2026-12-27-posta-uso-quotidiano-design.md) · [Prove PU01–PU24](../../playbook/posta-uso-quotidiano.md)

La guida descrive l'esperienza a regime. Questo piano separa il comportamento
osservato nel codice dal lavoro da consegnare. Le caselle si chiudono con il
riferimento alla modifica e alla prova corrispondente.

Si parte dal precaricamento, utilizzabile già con le righe attuali. La
[fase 2 delle conversazioni](2026-12-27-conversazioni-e-ricerca.md#2-leggere-a-pagine-e-limitare-la-memoria)
lo riusa con le pagine SQLite. I passi 2 e 3 condividono la validazione della
bozza. I passi 4 e 5 condividono il confronto dei metadati. I passi 6 e 7
condividono le preferenze di lettura. Il passo 8 usa gli originali del gestore.
Nessuno dei passi richiede un cambio di protocollo Gmail o un modello di embedding
particolare.

Per la [migrazione Gmail](2026-12-27-gmail-api.md#ordine-rispetto-agli-altri-due-piani),
verificare che il precaricamento lasci intatti entrambi i contatori di banda.
Solo il percorso attivo può eseguire le regole e inviare la bozza confermata.

## 1. Precaricamento intelligente

**Prima.** `MailList.tsx` e `App.tsx` potevano proporre fino a cinque ID anche
al passaggio del mouse. `MailService::prefetch` accettava fino a sei ID e chiamava
`read_inner`. Se mancava la copia locale, `load_body_preview` poteva leggere dal server.

- [x] In `desktop/src/components/MailList.tsx` e `desktop/src/App.tsx` estrarre
  la scelta dei vicini dall'ordine visibile. Attendere 120 ms di selezione stabile.
  Passare a `prefetch_mail` identità, revisioni e generazione della vista.
  Annullare la generazione precedente anche se la nuova lista è vuota.
- [x] In `desktop/src-tauri/src/commands/mail.rs` e `app/src/application/mail.rs`
  separare la preparazione dalla lettura esplicita. Offrire al lavoro in coda
  solo copie locali già autorizzate. Ricontrollare accesso e versione al riuso.
  Se mancano dati, saltare la voce senza accedere al gestore.
- [x] Contabilizzare le due voci nella cache esistente di 16 MiB. Riservare al
  massimo 4 MiB per vicino, 8 MiB totali, compresi i dati in preparazione.
  Annullare il lavoro superato e liberare le risorse al cambio di contesto.
  Misurare su dati sintetici tempo di apertura, riusi, byte preparati e scarti.

**Uscita PU01–PU03 e C4.** Zero richieste di rete attribuibili al precaricamento,
anche con contatore Gmail pieno. Su un vicino valido già pronto si evita la seconda
lettura del corpo. Confrontare tempi a cache fredda e calda e picco di memoria
nelle stesse condizioni.

**Realizzato** in `02651b5`, `eba4345` e `231bd78`. La scelta dei vicini è in
[`preload.ts`](../../../desktop/src/lib/preload.ts), il budget in
[`reader_cache.rs`](../../../app/src/application/reader_cache.rs), la lettura locale
nella porta `load_local_body`. Prove in
[`mail_preload.rs`](../../../app/tests/mail_preload.rs) (PU01–PU03 e C4) e
[`preload.mjs`](../../../desktop/tests/preload.mjs).

| Misura del 27 dicembre 2026 su GitHub Actions (Linux, build di prova) | Valore |
| --- | --- |
| Apertura a freddo di una PEC simulata con 800 KB di HTML | 19,2 ms |
| Apertura della stessa mail già preparata | 0,18 ms |
| Vicini preparati, riusati, saltati e scartati | 1, 1, 1 (oltre il limite) e 0 |
| Picco di memoria della preparazione, su 8 MiB ammessi | 5,7 MB |

La misura si ripete a ogni Verify nella riga «open: cold» del registro.

- Il download per il clic su una notifica di Windows resta, separato, con il nome
  `download_announced`. Non è un precaricamento della lista e usa la rete come prima.
- Gli originali PEC si preparano fino a 1 MiB, per restare entro 4 MiB di lavoro.
- Da provare a mano nell'app: passaggio del mouse, ritorno dalla tray, poca memoria
  e contatore Gmail su una casella di prova.

## 2. Avviso per l'allegato dimenticato

**Prima.** `Composer.tsx` consultava gli avvisi solo al momento dell'invio PEC.
`DraftService::send_warnings` e `SendWarning` fornivano il percorso comune.

- [x] In `app/src/application/drafts.rs` e `app/src/domain/outbox.rs` introdurre
  `missing_attachment` per tutte le caselle. Valutare sulla revisione salvata
  testo dell'autore e file effettivi. Coprire esempi italiani e inglesi, negazioni,
  inoltri, citazioni, firme e immagini incorporate.
- [x] In `desktop/src/components/Composer.tsx` e `desktop/src/lib/pec.ts` mostrare
  insieme gli avvisi generali e PEC, anche da tastiera. Collegare **Allega file**
  al selettore esistente. Conservare il contenuto se l'utente annulla.
- [x] Verificare nuovamente la bozza prima dell'accodamento. Una scelta esplicita
  può accettare gli avvisi della sola revisione corrente. Un errore di validazione
  resta bloccante. Conservare il comportamento degli invii non interattivi.

**Uscita PU04–PU06.** Ogni caso della tabella nella specifica produce l'avviso
previsto. Aprire il selettore, chiuderlo o correggere la bozza produce zero invii.

**Realizzato** in `4349704` e `231bd78`. Le frasi sono in
[`send_review.rs`](../../../app/src/domain/send_review.rs), versione 4. Il controllo
prima della coda è `UndoService::queue_send`. I testi degli avvisi sono passati da
`pec.ts` a `send-review.ts` e il dialogo è `SendReviewDialog.tsx`. Prove PU04–PU06 in
[`send_review.rs`](../../../app/tests/send_review.rs).

## 3. Conferma per l'oggetto mancante

- [x] Integrare `missing_subject` nello stesso controllo. Conservare l'origine
  dei prefissi automatici di risposta e inoltro. Provare spazi Unicode e oggetto
  volutamente breve.
- [x] Aggiungere **Aggiungi oggetto** con ritorno del focus al campo. Legare la
  conferma alla bozza, alla sua revisione, al mittente e agli avvisi presentati.
  In caso di modifica rileggere gli avvisi prima dell'invio.
- [x] Proteggere l'accodamento da doppi clic e scorciatoie ripetute. Avviare il
  tempo di annullamento dopo l'accodamento. Provare ripristino, riavvio e riprova.

**Uscita PU07–PU09.** Un solo dialogo anche con tre avvisi, una sola consegna
confermata e nessun nuovo dialogo durante il lavoro in background.

**Realizzato** in `f48610d`. Prove PU07 e PU09 in
[`send_review.rs`](../../../app/tests/send_review.rs), PU08 in
[`pec.rs`](../../../app/tests/pec.rs), testi in
[`send-question.mjs`](../../../desktop/tests/send-question.mjs).

- L'origine dei prefissi automatici si ricava da `reply_to` e dalla citazione già
  salvati nella bozza. Non serve una colonna nuova né una migrazione SQLite.
- La risposta a una mail senza oggetto parte con «Re:» e non più con «Re: (no subject)».
  Vale anche per le bozze create dagli strumenti MCP. Una bozza importata da Gmail
  senza oggetto resta senza oggetto.
- Il dialogo nell'app vera è provato da
  [`scrittura.mjs`](../../../desktop/tests/live/scrittura.mjs), che gira con la release.
  La prova nel browser [`send-review.mjs`](../../../desktop/tests/send-review.mjs) si
  lancia a mano.

## 4. Ricerche salvate

**Oggi.** `desktop/src/lib/search.ts` conserva la cronologia recente. I filtri
usano la grammatica descritta nella [specifica della ricerca](../../ricerca-email-specifica.md).

- [x] In `app/src/infrastructure/sqlite_store.rs` aggiungere
  il salvataggio per profilo con ID stabile, nome univoco, posizione, ambito,
  query versionata, date e ordine. Provare riapertura e aggiornamento concorrente.
- [x] Riutilizzare `app/src/domain/search.rs` per leggere e validare i criteri.
  Rieseguire la ricerca all'apertura. Chiedere la correzione di operatori ignoti
  o caselle mancanti. Calcolare solo i contatori verificabili localmente.
- [x] Collegare `SearchBar.tsx` e barra
  laterale. Aggiungere modifica, riordino, rinomina e rimozione. Aggiornare
  anche i dati dimostrativi e le traduzioni senza importare le ricerche recenti.

**Uscita PU10–PU12.** Le tre viste della guida restituiscono i risultati di
una ricerca manuale equivalente. La barra laterale resta utilizzabile offline.

**Realizzato.** I criteri e il controllo sono in
[`saved_search.rs`](../../../app/src/domain/saved_search.rs), la proposta e la query
di oggi in [`saved-searches.ts`](../../../desktop/src/lib/saved-searches.ts), l'editor
in `SavedSearchDialog.tsx`. Prove PU10–PU12 in
[`saved_searches.rs`](../../../app/tests/saved_searches.rs) e
[`saved-searches.mjs`](../../../desktop/tests/saved-searches.mjs). Il percorso
nell'app vera è in [`ricerca.mjs`](../../../desktop/tests/live/ricerca.mjs), che gira
con la release.

- L'elenco sta in una riga della tabella `meta`. Un Qamille precedente la lascia
  com'è, quindi lo schema SQLite non cambia versione.
- «Oggi», «Ieri», «Ultimi 7 giorni» e «Mese scorso» si riconoscono dalle date della
  ricerca e si salvano come periodo. L'editor può tornare alle date fisse.
- Le caselle si salvano per numero. Un `account:` nel testo diventa una scelta
  dall'elenco. Se non si può separare dagli altri filtri il salvataggio lo rifiuta.
- Una ricerca che non può girare com'era apre l'editor e dice perché.
- Un solo comando, `count_unread`, conta i non letti di tutte le viste con i filtri della
  lista e con ciò che è su questo computer. Con copertura parziale mostra per esempio «3+».
- L'elenco dei messaggi cerca solo per parole. La scelta tra parole e significato
  si salverà quando la lista la offrirà.
- **Salva ricerca** è nel pannello sotto il campo di ricerca. Modifica, ordine e
  rimozione sono nel menu del tasto destro, regola 35 di
  [aspetto-nativo.md](../../aspetto-nativo.md).
- Da provare a mano nell'app: il menu vero, Maiusc+F10 e la barra laterale stretta.

## 5. Regola dal messaggio

- [x] Aggiungere **Crea regola** a `desktop/src/lib/row-menu.ts`,
  `desktop/src-tauri/src/row_menu.rs` e `Reader.tsx`. In `Settings.tsx` predisporre
  gestione e priorità. Validare la casella e le azioni supportate a ogni modifica.
- [x] Persistenza SQLite di regole, ordine, revisione, attivazione e decisioni
  per evento. Condividere tra anteprima ed esecuzione un valutatore puro
  con tre esiti. Mostrare conteggi distinti e paginare gli esempi locali.
- [x] Separare il salvataggio per i nuovi arrivi dall'applicazione allo storico.
  Conservare temporaneamente i candidati con ID e versioni. Ricontrollarli prima
  della conferma e di ogni operazione. Interrompere le azioni divenute invalide.
- [x] Collegare la sincronizzazione in `app/src/application/mail.rs` alla coda
  delle azioni prima di notificare i nuovi arrivi. Escludere importazioni,
  recuperi storici e ricevute PEC. Deduplicare le consegne. Collegare gli esiti
  ad `activity.rs` e `undo.rs`. Riprendere dopo arresto senza duplicare successi.

**Uscita PU13–PU15.** Anteprima senza scritture sulla posta, storico invariato
al salvataggio, nessuna operazione su ID estranei alla conferma. Un errore del
gestore lascia visibile il nuovo messaggio.

**Realizzato.** Le regole, il valutatore e le decisioni sono in
[`domain/message_rule.rs`](../../../app/src/domain/message_rule.rs), i comandi in
[`application/message_rules.rs`](../../../app/src/application/message_rules.rs),
l'editor in `RuleDialog.tsx` e la pagina delle impostazioni in `RuleSettings.tsx`.
Prove PU13–PU15 in [`message_rules.rs`](../../../app/tests/message_rules.rs) e
[`mail-rules.mjs`](../../../desktop/tests/mail-rules.mjs). Il percorso nell'app vera
è in [`posta.mjs`](../../../desktop/tests/live/posta.mjs), che gira con la release.

- `row_menu.rs` non è cambiato. Costruisce già il menu con le voci che riceve.
  **Crea regola** c'è per un solo messaggio ricevuto, non per Inviati e Bozze.
- Le regole stanno in una riga della tabella `meta`, le decisioni nella tabella
  `rule_decisions`. Un Qamille precedente le lascia com'erano, quindi lo schema
  SQLite non cambia versione.
- L'editor ha un campo per ogni tipo di condizione. Quindi un mittente, un
  destinatario, un testo dell'oggetto e una condizione sugli allegati. Le regole
  non hanno un nome. Si riconoscono dalle condizioni e dal numero d'ordine.
- Vale come nuovo arrivo la posta ricevuta dopo l'attivazione, anche mentre Qamille
  era chiuso, fino a 60 giorni prima. La posta della prima sincronizzazione di una
  casella non è nuova per nessuna regola. Una regola guarda una volta sola ogni
  messaggio nuovo su questo computer. Uno spostato dopo in Posta in arrivo non è un
  nuovo arrivo.
- Le azioni passano dalla coda di conferma, senza attesa per l'annullamento.
  **Annulla** è l'azione inversa, solo dove il messaggio è rimasto come lo ha lasciato
  la regola, e riguarda tutte le applicazioni alla posta precedente. Un'azione della
  persona viene sempre prima. Se riguarda la stessa cosa, per esempio la lettura, quella
  della regola ancora in attesa decade.
- L'elenco mostra il messaggio com'è finché il gestore non conferma. La notifica di
  un messaggio che la regola archivia o segna letto aspetta l'esito. Parte al primo
  errore, insieme con quelle che aspettano nella stessa casella.
- La coda riceve dalle regole al massimo cinque messaggi alla volta per casella, prima i
  nuovi arrivi e poi la posta precedente. **Interrompi** lascia stare gli altri e chiude
  quelli rimasti senza risposta.
- Se la risposta del gestore si perde, l'esito resta incerto. Lo stabilisce la
  sincronizzazione seguente guardando la copia del messaggio, anche se l'elenco del
  server non lo comprende.
- Il processo degli assistenti non esegue regole. Annota i messaggi per l'app.
- L'anteprima ricorda quali elenchi di allegati mancano anche dopo il riavvio.
  Su un archivio precedente serve una nuova lettura dei metadati per ricostruirli.
- Dopo un controllo con la regola attiva, un nuovo arrivo confermato dalla cronologia
  di Gmail o dall'avanzamento di UID e INTERNALDATE in IMAP vale anche con il PC avanti.
  Senza riscontro vale il margine di 15 minuti.
- L'etichetta eliminata in Gmail richiede l'intervento della persona. La regola
  segnala l'errore e si può riprovare.
- Una regola o decisione illeggibile sospende le regole e la loro parte della coda.
  Le ricerche più nuove restano intatte quando si modificano le altre viste.
- Da provare a mano nell'app: il menu vero, Maiusc+F10, la notifica di Windows e una
  PEC reale con il consenso del proprietario.

## 6. Immagini remote

**Prima.** `desktop/src/lib/message-html.ts` consentiva immagini esterne all'apertura.
La migrazione conserva tale scelta per i profili esistenti.

- [x] Memorizzare **Blocca immagini remote** per profilo. Distinguere prima
  creazione, aggiornamento e preferenza già esplicita nella migrazione. Utilizzare
  i controlli Sigrid in **Generali → Lettura**.
- [x] Impedire richieste anche durante l'analisi HTML, prima della creazione
  del documento. Applicare sanitizzazione e politica di sicurezza coerenti in
  `MessageHtml.tsx`, `AttachedMessageView.tsx` e `PrintPreview.tsx`. Risolvere
  `cid:` all'interno della parte corretta.
- [x] Legare **Carica immagini** alla singola apertura e alla revisione.
  Intercettare le richieste sin dal primo passaggio del parser. Provare
  separatamente il caricamento automatico e l'apertura protetta.

**Uscita PU16–PU18, P07 e V09.** In modalità protetta nessuna richiesta esterna
prima del consenso. L'eccezione non si propaga ad altri contenuti.

**Realizzato.** Il blocco ha due strati. La politica di sicurezza del documento
ferma ogni richiesta. [`remote-images.ts`](../../../desktop/src/lib/remote-images.ts)
toglie anche gli indirizzi e dice se c'è un'immagine da offrire.

- Il profilo nuovo si riconosce dal documento delle impostazioni. Se manca
  `block_remote_images` l'archivio è precedente e le immagini si caricano come prima.
  Nessuna migrazione dello schema.
- **Carica immagini** permette solo le immagini. I caratteri scaricati dal web e i
  fogli di stile esterni restano fermi anche dopo il consenso.
- L'autorizzazione vive nella vista del messaggio. Cambiare messaggio, livello, testo
  o preferenza la cancella.
- Il documento chiede al browser di non cercare in anticipo i nomi dei siti nei link.
- La stampa usa solo il testo e `PrintPreview.tsx` non è cambiato.
- Prova del 2026-12-27 in Chromium, su un documento con immagini, sfondi, `srcset`,
  CSS, caratteri, SVG, audio e video esterni. Zero richieste con il blocco, solo
  immagini dopo il consenso.

## 7. Pulizia dei collegamenti

- [x] Introdurre una funzione pura accanto a `desktop/src/lib/external-link.ts`.
  Usare l'elenco della specifica. Trattare i segmenti mantenuti come byte
  originali. Provare ripetizioni, frammenti, codifiche e seconda applicazione.
- [x] Collegare preferenza, anteprima, apertura e copia alla stessa decisione.
  Mantenere i controlli di `browser-guards.ts` e `open_link` anche sui comandi
  per il link originale. Tenere separati ancore e `mailto:`.
- [x] Verificare che gli indirizzi sensibili rimangano invariati e che la
  decisione non generi traffico di rete né scritture nel messaggio.

**Uscita PU19–PU21 e V10.** Il browser simulato riceve la destinazione mostrata.
Le copie originali conservano anche i parametri rimossi nella vista pulita.

**Realizzato.** La funzione è `cleanLink` in
[`clean-link.ts`](../../../desktop/src/lib/clean-link.ts), con le prove PU19–PU21 in
[`clean-link.mjs`](../../../desktop/tests/clean-link.mjs).

- L'anteprima è il tooltip del link. Sostituisce quello scritto dal mittente, che
  poteva indicare un altro sito.
- Il tasto destro su un link web apre un menu di Qamille. È lo stesso menu nativo
  delle righe, senza codice Rust nuovo. Vedi la regola 34 di
  [aspetto-nativo.md](../../aspetto-nativo.md).
- Un indirizzo resta intero anche quando contiene un valore lungo e senza parole,
  perché potrebbe essere una firma. Alcuni link innocui non vengono quindi puliti.
- Limite. Sull'immagine di un link web il menu non offre più «Copia immagine».
- Da provare a mano nell'app: il menu vero, il tooltip e Maiusc+F10 su un link.

## 8. Originale del messaggio

**Prima.** L'esportazione può usare `rebuilt_eml` quando manca l'originale.
Il pannello richiede una provenienza esplicita dei byte.

- [x] Seguire [ADR-0017](../../adr/ADR-0017-formato-dei-messaggi.md) e il
  [formato dei messaggi](../../formato-email.md). Esporre a partire da
  `MailService::originals` e `MailGateway::originals` una lettura circoscritta
  alla fonte scelta, con permessi, revisione e annullamento. Distinguere copia
  esatta, assenza della fonte e ricostruzione disponibile.
- [x] Aggiungere **Mostra originale** ai menu del passo 5. Comporre con Sigrid
  le viste Intestazioni e Sorgente. Leggere a blocchi, mantenere il testo inerte,
  consentire ricerca e copia, gestire errore, assenza di rete e ritorno del focus.
- [x] Identificare busta PEC, contenuto e messaggi allegati per percorso MIME.
  Scrivere il file scelto progressivamente. Confrontare byte per byte con le
  fonti di prova e controllare che le intestazioni non compaiano nei log.

**Uscita PU22–PU24.** Ogni originale coincide con la fonte corrispondente.
Ogni copia ricostruita richiede il comando dedicato.

**Realizzato.** Le fonti, le pagine e la ricerca sono in
[`domain/original.rs`](../../../app/src/domain/original.rs), la lettura in
[`application/original.rs`](../../../app/src/application/original.rs), il pannello in
`OriginalDialog.tsx`. Prove PU22–PU24 in [`original.rs`](../../../app/tests/original.rs).
Il percorso nell'app vera è in [`posta.mjs`](../../../desktop/tests/live/posta.mjs), che
gira con la release.

- Un solo originale alla volta sta in memoria, finché il pannello è aperto. Chiuderlo lo
  libera anche se sta ancora arrivando.
- La busta, il messaggio contenuto e ogni messaggio allegato si scelgono da un elenco con
  il numero della parte MIME. Due file con lo stesso nome restano distinti.
- Il testo arriva a pagine di circa 64 KB. La ricerca prosegue nelle pagine seguenti,
  trova anche le parole a cavallo di due e poi ricomincia dall'inizio. Non distingue le
  maiuscole dell'alfabeto latino.
- I byte che non sono testo, i caratteri di controllo e quelli che invertono la direzione
  della riga si vedono come segnaposto. Il file scaricato li conserva.
- Prima di ogni lettura si ricontrollano la riga, la casella e il permesso. Uno
  spostamento di cartella non chiude il pannello.
- Per una PEC vale la copia tenuta su questo computer, anche se il server non ha più il
  messaggio. La stessa scelta vale ora per **Scarica .eml**.
- La riga di una conversazione mostra l'originale del messaggio che la riga presenta.
- Limite. Uno scaricamento già partito si completa e il risultato si scarta. Gmail e IMAP
  consegnano il messaggio in una sola risposta.
- Da provare a mano nell'app: la finestra di salvataggio e un originale di molti MB.

## Correzioni dopo la revisione

Una revisione di stabilità, sicurezza, correttezza e velocità ha riletto gli otto passi.
Ogni correzione è una modifica a sé, con la sua prova.

- **Regole.** Le azioni della persona passano davanti e viaggiano da sole. Spegnere una
  regola ferma anche gli arrivi non ancora toccati. Un esito perso non blocca più la
  regola. **Annulla** riguarda tutte le applicazioni.
- **Ricerche salvate.** Un solo conteggio per tutte, che non chiede file al server. Le
  date restano lo stesso giorno in ogni formato regionale. Un periodo insieme con una
  data scritta è rifiutato.
- **Lettura.** Un messaggio non fa più crescere il suo riquadro senza fine. Quello che
  fermerebbe la finestra si legge come testo. Le risposte dell'assistente non chiedono
  immagini.
- **Scrittura.** Le frasi della versione 3, le immagini remote di una bozza ferme fino al
  consenso, la domanda con la sua bozza davanti. Il comando che inviava senza domanda
  non c'è più.
- **Originale e precaricamento.** Ogni parte si apre dall'inizio, il nome proposto finisce
  in `.eml`, il vicino aperto mentre si prepara si legge una volta sola.

| Misura su 100.000 messaggi in una casella (GitHub Actions, Linux, build ottimizzata) | Prima | Dopo |
| --- | --- | --- |
| Contatori di 20 ricerche salvate | circa 0,63 s ognuno | 0,14 s tutti insieme |
| Anteprima di una regola | 0,60 s | 0,34 s |
| Conferma di una regola su più di 13.000 messaggi | 0,65 s | 0,46 s |
| Sincronizzazione senza novità, con le decisioni di quella regola | 0,18 s | 0,13 s |

Le misure di prima avevano 17.222 messaggi da cambiare, quelle di dopo 13.573. Alla
conferma la lettura di tutta la casella avviene ora prima della scrittura, che ferma le
altre operazioni solo per rileggere e segnare i messaggi da cambiare.

Le correzioni sono state rilette a loro volta. Anche questi difetti sono corretti uno per uno:

- **Regole.** Ciò che la persona ferma mentre il gestore lo sta facendo non riparte più, e
  **Annulla** comprende anche quello. I nuovi arrivi passano davanti agli annullamenti.
  Aprire un messaggio non toglie più la parola alla regola seguente. Due indirizzi in un
  campo sono rifiutati.
- **Ricerche salvate.** Una data scritta accanto al periodo resta nel testo. L'editor non
  propone un periodo accanto a una data esclusa. Una data breve vale lo stesso giorno
  nella pagina e nel motore. La vista aperta si riconosce anche dal suo ordine automatico.
- **Lettura.** Una scheda al centro si vede per intero. Un resoconto con mille colori
  conserva la grafica. Due forme di messaggio che fermavano ancora la finestra si leggono
  come testo. Il mittente non può più scegliere il tooltip di un link in un disegno o
  attorno a una formula.
- **Scrittura.** Un «se» o un «non» che riguardano altro non fanno più tacere la domanda
  sul file. Le domande di due messaggi arrivano una alla volta. Una firma non salva più il
  riquadro grigio al posto della sua immagine.

Una seconda rilettura ha riguardato solo queste correzioni, e una terza, breve, solo le
ultime. I casi trovati, in gran parte minori, sono corretti anch'essi, tranne i due detti
sotto:

- **Regole.** Dopo **Interrompi** non parte più nulla di ciò che era già in coda.
  **Annulla** riporta com'era anche un messaggio vecchio di cui era mancata la risposta.
  `@fornitore.example` è rifiutato, perché nessun messaggio ha quell'indirizzo. La pagina
  delle regole si aggiorna quando la sincronizzazione chiarisce un esito. Un messaggio
  spostato a mano mentre si annulla resta dov'è.
- **Ricerche.** Il modulo dei filtri riscrive solo i campi cambiati, quindi un `OR` resta
  com'è. Legge anche i giorni scritti con una cifra. La vista aperta si riconosce con i
  filtri in un'altra sequenza.
- **Lettura.** Un messaggio di 21 KB con una virgoletta in un commento fermava ancora la
  finestra: era il caso più serio, e ora si legge come testo. Un clic apre solo il link che
  si è premuto. Un registro di due megabyte conserva la sua grafica.
- **Scrittura.** «Non l'ho allegato» tace e «Can we review the attached budget?» chiede. La
  domanda di un messaggio rimasto indietro arriva anche passando a una terza bozza, e prima
  di uscire.

La prova Windows ora misura anche le schede fisse e il testo che supera l'ultimo
riquadro. Verifica che il titolo resti libero, che l'ultima riga sia raggiungibile
e che una scheda fuori pagina non aggiunga spazio. L'assistente lascia intatto
`vec![1]` e continua a neutralizzare gli indirizzi delle immagini Markdown.
La coda offline rispetta l'ordine degli spostamenti dello stesso messaggio
([#102](https://github.com/acaprino/qamille-mail/pull/102)).

## Verifica e attivazione

- [ ] Integrare in Verify su GitHub Actions le prove veloci di dominio, archivio
  e funzioni pure. Lasciare alla release Windows le verifiche di WebView2,
  menu, focus, file e programma completo con gestore simulato, secondo
  [AGENTS.md](../../../AGENTS.md). Ripetere i percorsi da tastiera in entrambe
  le lingue e con profili nuovi e aggiornati.
- [ ] Per ogni passo registrare nel [playbook](../../playbook/README.md)
  versione, dati sintetici, esito ed eventuali limiti in un rapporto separato.
  Una prova senza simulatore disponibile resta bloccata. Correggere le discrepanze
  prima di estendere l'attivazione.
- [ ] In caso di regressione disattivare la singola funzione interessata.
  Interrompere il precaricamento, sospendere le regole in attesa e riconciliare
  quelle già inviate prima di riprenderle. Conservare filtri, preferenze, bozze
  e cronologia. In caso di errore nella lettura protetta mantenere il blocco.
  Conservare la possibilità di copiare gli indirizzi originali e di esportare
  separatamente le copie ricostruite.

**Stato al 28 dicembre 2026.** Gli otto passi, le correzioni della revisione e quelle
delle riletture sono su `develop`, e le loro prove veloci girano in Verify. Le prove nel
programma Windows con il gestore simulato, in `desktop/tests/live/`, sono passate tutte (298)
con la pre-release
[`dev-0cc56dc`](https://github.com/acaprino/qamille-mail/releases/tag/dev-0cc56dc), che
contiene le correzioni della revisione e non ancora quelle delle riletture. Restano aperti:

- le stesse prove con una pre-release che contiene anche queste;
- ciò che il [playbook](../../playbook/posta-uso-quotidiano.md) elenca nella colonna
  **Che cosa resta da fare a mano**, con i percorsi da tastiera nelle due lingue, le
  notifiche di Windows e una PEC reale con il consenso del proprietario;
- il rapporto di collaudo, da compilare con quelle prove.
