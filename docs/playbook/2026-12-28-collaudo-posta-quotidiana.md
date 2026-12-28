# Collaudo della posta quotidiana su develop

[Scenari PU01–PU24](posta-uso-quotidiano.md) · [Piano](../superpowers/plans/2026-12-27-posta-uso-quotidiano.md) · [Verify](https://github.com/acaprino/qamille-mail/actions/runs/52273564862) · [Windows](https://github.com/acaprino/qamille-mail/actions/runs/52273606219)

Il 28 dicembre 2026 il collaudo di [dev-6169e10](https://github.com/acaprino/qamille-mail/releases/tag/dev-6169e10) ha usato il programma contenuto nello ZIP. I dati sono sintetici. Su Windows sono passate **299 prove su 299** con il servizio Google simulato. I quattro gruppi contano [66](https://github.com/acaprino/qamille-mail/actions/runs/52273606219/job/161670345680), [66](https://github.com/acaprino/qamille-mail/actions/runs/52273606219/job/161670345818), [80](https://github.com/acaprino/qamille-mail/actions/runs/52273606219/job/161670345756) e [87](https://github.com/acaprino/qamille-mail/actions/runs/52273606219/job/161670345640) prove. Ciascuno comprende il primo accesso. I tempi delle suite Rust indicano l'intera suite sul runner di Verify, senza compilazione.

Il [programma Windows](https://github.com/acaprino/qamille-mail/actions/runs/52273606219/job/161656463208) ha superato i controlli di avvio e portabilità. Nei test Rust sono risultate 2.122 prove superate e 26 ignorate. Per SQLite la prova ignorata è un processo figlio che le prove di ripristino avviano separatamente.

Lo ZIP `Qamille-0.0.13-windows-x64.zip` ha impronta SHA-256 `fd1e3e4242038759ade47a96bebf0a0479e0fad35e94b64b082cc0ea9cd3eef1`. L'eseguibile contiene `theme-boot.js`.

## Prima della correzione

Il [confronto della coda offline](https://github.com/acaprino/qamille-mail/actions/runs/52258921352) riproduce lo spostamento finale nel Cestino. Sul [codice precedente alle altre correzioni](https://github.com/acaprino/qamille-mail/actions/runs/52269205781) fallivano le prove di etichetta eliminata con IMAP e API, orologio avanti, anteprima dopo il riavvio, regole e ricerche future e codice citato dall'assistente.

## Varianti automatiche

| Scheda, ID e variante | Versione e ambiente | Dati e azione | Atteso | Osservato e tempi | Esito | Evidenza e difetto |
|---|---|---|---|---|---|---|
| PU01–PU03, precaricamento | 6169e10 Linux | Aprire il messaggio vicino mentre Qamille lo prepara, cambiare selezione, simulare memoria insufficiente | Una lettura, nessuna rete, rilascio delle risorse | 16 superate in 1,39 s | superato | [Precaricamento](../../app/tests/mail_preload.rs) |
| PU04–PU06, allegato | 6169e10 Linux | Provare la versione 4 delle espressioni italiane e inglesi con e senza un file | Distinguere il file allegato ora da quello ricevuto o promesso per domani | 10 superate in 0,17 s | superato | [Frasi e allegati](../../app/tests/send_review.rs) |
| PU07–PU09, conferma | 6169e10 Linux | Omettere oggetto e file, cambiare la bozza, ripetere la conferma | Una domanda per revisione e una consegna | 10 superate in 0,17 s e 20 superate in 7,45 s | superato | [Bozza](../../app/tests/send_review.rs) e [PEC simulata](../../app/tests/pec.rs) |
| PU10–PU12, vista salvata | 6169e10 Linux | Cambiare ordine e ambito, svuotare la cartella, contare senza scaricare file | Ambito rispettato e dati conservati | 7 superate in 0,18 s | superato | [Ricerche](../../app/tests/saved_searches.rs) |
| PU11, modifica concorrente | 6169e10 Windows | Rinominare altrove e premere **Ricarica** mentre parte un secondo aggiornamento | L'editor legge la nuova revisione e può salvarla | Scenario completo superato in 11,0 s | superato | [Conflitto nell'app](../../desktop/tests/live/ricerca.mjs) |
| PU12–PU13, archivio | 6169e10 Linux | Riaprire con file ignoti, poi con elenco vuoto. Introdurre tipi futuri e modificare altre righe | Distinguere i due elenchi, leggere la posta e preservare le voci future | 57 superate, 1 ignorata in 11,23 s | superato | [SQLite](../../app/tests/sqlite_store.rs) |
| PU13–PU15, regole | 6169e10 Linux | Interrompere e annullare, alternare ordini manuali e regole, spostare l'orologio del PC avanti di un'ora | Priorità alla persona e arrivo riconosciuto quando avanzano UID e data nella stessa casella | 46 superate in 3,43 s | superato | [Regole](../../app/tests/message_rules.rs) |
| PU15, rete assente | 6169e10 Linux | Spostare nel Cestino e riportare in Posta in arrivo prima della riconnessione | Alla fine il messaggio è in Posta in arrivo | 25 superate in 1,93 s e 42 superate in 52,40 s | superato | [Coda](../../app/tests/undo_retry.rs) e [Gmail simulato](../../app/tests/gmail_mailbox/actions.rs) |
| PU15, etichetta rimossa | 6169e10 Linux | Togliere l'etichetta dal gestore simulato e riprovare dopo averla ricreata a mano | La regola fallisce senza ricrearla. Il nuovo tentativo riesce | 42 superate in 52,40 s | superato | [IMAP e API](../../app/tests/gmail_mailbox/actions.rs) |
| PU16–PU17, lettura | 6169e10 Windows | Aprire schede alte, testo oltre il bordo, intestazione fissa e messaggi con immagini bloccate | Ultima riga visibile, titolo libero, consenso limitato al messaggio | Schede in 3,8 s, newsletter in 6,1 s | superato | [Lettore](../../desktop/tests/live/posta.mjs) |
| PU18, preferenza | 6169e10 Linux | Riaprire un archivio esistente e uno nuovo con preferenze diverse | Rispettare la scelta e bloccare le immagini nei profili nuovi | 57 superate, 1 ignorata in 11,23 s | superato | [Preferenze](../../app/tests/sqlite_store.rs) |
| PU16, risposta citata | 6169e10 Linux | Citare `vec![1]` e indirizzi di immagini Markdown | Codice invariato e immagini neutralizzate | remote-images superato in meno di 1 s | superato | [Immagini](../../desktop/tests/remote-images.mjs) |
| PU19–PU21, collegamenti | 6169e10 Linux | Pulire indirizzi ordinari, firmati e lunghi. Controllare i comandi e i protocolli | Conservare firma e indirizzo originale, impedire protocolli vietati | clean-link e row-menu superati in meno di 1 s ciascuno | superato | [Collegamenti](../../desktop/tests/clean-link.mjs) e [comandi](../../desktop/tests/row-menu.mjs) |
| PU22–PU24, originale | 6169e10 Linux | Cercare tra pagine, separare EML omonimi, chiudere durante il recupero | Byte conservati e risposte tardive ignorate | 7 superate in 0,12 s. Anche «Mostra originale» su Windows in 5,5 s | superato | [Originale](../../app/tests/original.rs) |

## Limiti del collaudo

- Restano **da eseguire** le varianti manuali del playbook, in particolare menu e tastiera nelle due lingue, lettore di schermo, notifiche e confronto di memoria e tempi con originali da 50 MB. Le prove manuali in Chromium non fanno parte di questi workflow.
- Le prove su **Gmail e PEC reali**, inclusi limiti e tempi IMAP, richiedono un accesso autorizzato. Le prove sul testo citato dall'assistente verificano come viene visualizzato. Non misurano il comportamento di un modello davanti a istruzioni contenute nella posta.
- Nelle citazioni con parentesi annidate o ambigue può ancora comparire una barra per impedire il caricamento di immagini Markdown.
- Su un vecchio archivio gli elenchi di allegati mancanti si riconoscono quando il gestore fornisce di nuovo i metadati. Senza riscontro del gestore, per esempio al riavvio IMAP, lo scarto tollerato sull'ora è di 15 minuti. Il lettore esamina al massimo 1024 elementi e segue fino a 16 schede.
