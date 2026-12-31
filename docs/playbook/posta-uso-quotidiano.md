# Collaudo delle otto funzioni della posta

[Guida](../posta-uso-quotidiano.md) · [Specifica](../specs/2026-12-27-posta-uso-quotidiano-design.md) · [Piano](../superpowers/plans/2026-12-27-posta-uso-quotidiano.md)

Usa il [profilo di collaudo](README.md#profilo-di-collaudo) con due caselle
ordinarie e una PEC simulate. Blocca il traffico esterno e registra i tentativi
del lettore, del gestore, del browser e del servizio di embedding separatamente.
Per le prove di rete isola i lavori periodici. Prepara un profilo nuovo e una
copia da aggiornare. Ripristina la situazione iniziale tra varianti indipendenti.

La tabella indica gli esiti attesi. Registra a parte versione, variante, risultato
osservato ed eventuale impedimento. Esegui anche [posta e composizione](posta.md)
e [visualizzazione](visualizzazione-posta.md) per i percorsi comuni.

## 1. Precaricamento intelligente

| ID | Preparazione e azione | Risultato atteso |
| --- | --- | --- |
| PU01 | Con quattro conversazioni locali A, B, C, D passa il mouse su A. Apri B, attendi 120 ms e poi apri C. Ripeti dopo un filtro, in ordine inverso e nella vista messaggi. | Il passaggio del mouse non prepara nulla. Con B stabile si preparano A e C. L'apertura di C riusa il corpo valido. Si segue sempre l'ordine visibile, con un solo vicino al bordo. Nessun vicino cambia stato di lettura. |
| PU02 | Affianca alla riga locale aperta una mail solo online e una oltre 4 MiB. Ripeti con due vicini di 4 MiB, con quota Gmail IMAP libera ed esaurita, poi offline. | Le prime due voci vengono saltate. Le seconde occupano al massimo 8 MiB complessivi nel budget del lettore. Zero richieste al gestore, al web o all'AI. Nessuna prenotazione o variazione dei byte nella finestra di 24 ore. |
| PU03 | Cambia riga prima di 120 ms. Ritarda una lettura locale, cambia revisione, revoca l'accesso, cambia account, riduci nella tray o simula poca memoria. Apri un vicino mentre la sua lettura è ritardata. Confronta con l'apertura esplicita a cache fredda. | Solo la selezione stabile genera lavoro utile. Le risposte obsolete vengono scartate e la memoria liberata. Il vicino aperto riceve il testo che si stava già leggendo, senza una seconda lettura. Dalla tray si riprende al ritorno della finestra, dopo la scarsità di memoria alla selezione successiva. La lettura esplicita ha priorità. Registra tempo di apertura, riusi e massimo dei byte residenti. |

## 2. Avviso per l'allegato dimenticato

| ID | Preparazione e azione | Risultato atteso |
| --- | --- | --- |
| PU04 | Con oggetto compilato scrivi «In allegato il contratto». Premi **Invia** senza file, poi **Allega file**. Annulla la scelta e ripeti con un PDF. | L'avviso precede la coda. Annullare conserva testo e selezione. Il PDF appare nella bozza. Solo un altro **Invia** produce una consegna con quel file. |
| PU05 | Prova «Please find attached», «Ti allego la fattura», «La fattura è allegata» e «Vedi offerta.pdf». Poi «Nessun allegato», «Senza allegati», «Non l'ho allegato», «Se vuoi te lo allego», «Fammi sapere se lo preferisci in allegato», «Grazie per il file in allegato», «Domani ti allego la fattura» e «Ho ricevuto in allegato il contratto». Ripeti la frase positiva solo in firma, citazione, inoltro o URL. Scrivi «Nessun allegato ieri. Oggi ti allego la fattura», «Non vengo ma ti allego il verbale» e «Fammi sapere se la bozza in allegato va bene». | Solo i primi quattro testi scritti dall'autore producono l'avviso. Le altre varianti con oggetto e destinatario validi proseguono senza avviso. La negazione vale solo per la sua parte di frase e il «se» chiede del file, quindi gli ultimi tre testi producono l'avviso. Nessuna interrogazione AI. |
| PU06 | Con la stessa promessa prova logo in firma, immagine nel corpo, immagine allegata come file, file mantenuto nell'inoltro, file in importazione e file mancante. Ripeti il logo con una bozza iniziata in Gmail. | Logo e immagine nel corpo lasciano l'avviso, anche nella bozza di Gmail. I due file effettivi lo risolvono. Importazione pendente e file mancante bloccano l'invio anche dopo una precedente conferma. |

## 3. Conferma per l'oggetto mancante

| ID | Preparazione e azione | Risultato atteso |
| --- | --- | --- |
| PU07 | Lascia l'oggetto vuoto, con spazi Unicode o con il solo prefisso automatico. Invia da tastiera. Prova **Aggiungi oggetto**, Esc e il testo «OK». Rispondi a una mail senza oggetto e scrivi «Re:» in un messaggio nuovo. | Ogni variante vuota richiede conferma. Il comando porta il focus al campo. Esc lascia la bozza aperta. «OK» è valido. La risposta ha solo «Re:» e chiede conferma, il messaggio nuovo con «Re:» no. Il testo digitato resta invariato. |
| PU08 | Prepara una PEC con un avviso del gestore, oggetto mancante e «in allegato» senza file. Ripeti con un file vuoto allegato. Modifica mittente o testo da un'altra finestra prima della conferma. Ripeti con indirizzo non valido. Infine premi **Invia** e passa subito a un'altra bozza. Ripeti con due bozze senza oggetto: chiudi la prima domanda con **Torna alla bozza**, apri una terza bozza, poi esci da Qamille con una domanda non ancora vista. | Un unico dialogo presenta i tre avvisi, e il file vuoto dopo l'oggetto mancante. La conferma superata non accoda il messaggio. Il nuovo controllo usa la revisione corrente. L'indirizzo errato resta bloccante. La domanda si apre con la sua bozza davanti. La seconda aspetta, segnata sulla scheda della sua bozza: dopo **Torna alla bozza** non compare da sola, arriva con la terza bozza. L'uscita mostra quella non ancora vista e si ferma, l'uscita seguente chiude. |
| PU09 | Con solo oggetto vuoto fai doppio clic su **Invia comunque**. Usa **Annulla**. Ripeti lasciando scadere il tempo e simula riavvio e riprova. | Un solo elemento in coda e una sola finestra di annullamento. Prima variante con bozza recuperata e zero consegne. Seconda con una consegna, senza nuovi dialoghi in background. |

## Prove automatiche di PU01–PU09

| Casi | Prova | Che cosa resta da fare a mano |
| --- | --- | --- |
| PU01–PU03 e C4 | [mail_preload.rs](../../app/tests/mail_preload.rs) per limiti, revisioni, accessi, errori, zero rete e tempi. [preload.mjs](../../desktop/tests/preload.mjs) per l'ordine visibile e la generazione. | Passaggio del mouse, ritorno dalla tray e poca memoria nell'app vera. Contatore Gmail prima e dopo su una casella di prova. |
| PU04–PU07 | [send_review.rs](../../app/tests/send_review.rs) per frasi, file, oggetti e revisioni. [send-review.mjs](../../desktop/tests/send-review.mjs) per tastiera, focus, Esc, la bozza davanti alla domanda e due domande insieme, da lanciare a mano sull'anteprima. | Scelta di un file vero con **Allega file** e ritorno al testo. |
| PU08 | [pec.rs](../../app/tests/pec.rs) per i tre avvisi insieme e la modifica da un'altra finestra. [send-question.mjs](../../desktop/tests/send-question.mjs) per titolo e testi. | Dialogo con una casella PEC di prova. |
| PU09 | [send_review.rs](../../app/tests/send_review.rs) per doppia conferma, annullamento, riavvio e riprova. | Doppio clic su una macchina lenta. |

La prova sul programma vero in [scrittura.mjs](../../desktop/tests/live/scrittura.mjs) invia senza
oggetto e senza il file promesso, usa le due correzioni e conta una sola consegna.
Gira con la release.

## 4. Ricerche salvate

| ID | Preparazione e azione | Risultato atteso |
| --- | --- | --- |
| PU10 | Salva «Fatture da pagare», «PEC da leggere» e «Preventivi clienti» come nella guida. Aggiungi un messaggio pertinente e uno analogo fuori ambito. Cancella i recenti e riavvia. | Le tre viste restano. Ognuna coincide con la ricerca manuale, include solo il nuovo messaggio pertinente e conserva l'ordine scelto. |
| PU11 | Salva «Ieri», cambia giorno e fuso. Rinomina, prova un nome duplicato con spazi e maiuscole, riordina, modifica e infine elimina la vista. Con la vista aperta cambia solo l'ordinamento. Salva una data scritta come la scrive il tuo formato regionale e cambia il formato. Scegli un periodo accanto a `before:2026-12-25`. Salva **Ultimi 7 giorni** insieme con `-on:2026-12-25`. Con la vista aperta scegli **Più recenti**, poi togli e rimetti un filtro rapido. | Il periodo si ricalcola e viene mostrato. Il nome duplicato è rifiutato. La modifica sopravvive al riavvio e il nuovo ordine appare subito. La data resta lo stesso giorno. Il periodo accanto a una data è rifiutato con il motivo e la data resta nel testo. Accanto a una data esclusa l'editor propone date fisse. La vista resta segnata nella barra laterale se l'ordine è lo stesso, anche con i filtri scritti in un'altra sequenza. La rimozione lascia intatti messaggi e altre viste. |
| PU12 | Rimuovi e ricrea una casella selezionata. Confronta con **Tutti gli account**. Svuota la cartella di una vista. Prova anche un operatore ignoto, un indice incompleto, una parola che è solo in un file mai aperto e una vista semantica con servizio spento. | L'ambito esplicito e l'operatore ignoto richiedono correzione. La cartella vuota dà un elenco vuoto. Solo l'ambito globale include la casella nuova. Il contatore è parziale o assente secondo i dati disponibili. Aprire la barra laterale non contatta servizi e non scarica file. |

| Casi | Prova automatica | Che cosa resta da fare a mano |
| --- | --- | --- |
| PU10 | [saved_searches.rs](../../app/tests/saved_searches.rs) per riavvio, ordine e contatore, unico per tutte le viste. [saved-searches.mjs](../../desktop/tests/saved-searches.mjs) per l'uguaglianza con la ricerca manuale. | Le tre viste della guida su una casella di prova. |
| PU11 | Gli stessi file per periodo, nome doppio e modifica concorrente. [search-query.mjs](../../desktop/tests/search-query.mjs) per le date scritte. [ricerca.mjs](../../desktop/tests/live/ricerca.mjs) salva, riapre, rinomina, sposta, prova **Ricarica** dopo un conflitto mentre la barra laterale si aggiorna ed elimina la ricerca nell'app, con la release. | Cambio di giorno e di fuso con l'app aperta. Menu vero con mouse e Maiusc+F10. |
| PU12 | [saved_searches.rs](../../app/tests/saved_searches.rs) per casella ricreata, cartella svuotata, operatore ignoto, vista di una versione più nuova e copertura parziale. | Barra laterale aperta senza rete. La ricerca per significato non è ancora una scelta della lista. |

## 5. Regola dal messaggio

| ID | Preparazione e azione | Risultato atteso |
| --- | --- | --- |
| PU13 | Usa clic destro, Maiusc+F10 e lettore su una mail. Scegli mittente e oggetto, poi **Applica etichetta**. Prepara una corrispondenza, una già etichettata e un'altra casella. Con una regola attiva sui file prova un messaggio di cui manca l'elenco, riavvia e ripeti dopo la conferma che non ha allegati. Incolla un indirizzo con il nome, poi due indirizzi separati da una virgola o da un a capo, infine `@fornitore.example`. | L'editor mostra casella e indirizzo corretti. L'anteprima distingue modifiche effettive, già conformi, escluse e indeterminate. Il messaggio resta da verificare fino alla conferma. Nessuna scrittura sulla posta o lettura remota. Due indirizzi nello stesso campo, o uno che non è intero, sono rifiutati con il motivo. La selezione multipla non sceglie una riga arbitraria. |
| PU14 | Salva la regola. Richiedi l'applicazione alle mail in anteprima. Cambia una candidata prima di confermare. Rigenera l'elenco, conferma e simula un errore parziale. Applica una seconda volta dopo aver cambiato l'azione. Perdi una risposta del gestore e premi **Interrompi**. Premi **Interrompi**, poi **Annulla**, mentre il gestore sta cambiando un messaggio, e ripeti togliendo la rete in quel momento. Perdi la risposta anche per un messaggio vecchio di mesi, dopo che altri sono riusciti, e premi subito **Annulla**. Lascia aperta la pagina delle regole mentre si sincronizza. | Il salvataggio lascia invariato lo storico. Il cambiamento richiede una nuova conferma. Si agisce solo sugli ID confermati. Gli esiti sono separati. La riprova preserva i successi e non ripete l'azione di prima. **Annulla** ripristina le modifiche reversibili di tutte le applicazioni e dice quante vengono dall'azione di prima. **Interrompi** chiude anche il messaggio senza risposta, e la sincronizzazione seguente lo conta tra i riusciti se la copia locale mostra la modifica, altrimenti resta lasciato stare. Il messaggio che il gestore aveva in mano finisce da solo: con **Annulla** torna com'era, e se la rete manca non riparte quando ritorna. Dopo **Interrompi** non parte altro, nemmeno se era già in coda. Il messaggio vecchio torna com'era anche presso il gestore. La pagina aperta mostra l'esito senza ricaricarla. |
| PU15 | Con due regole in conflitto simula un nuovo arrivo in due etichette, poi riavvia. Prova priorità indeterminata, errore di archiviazione, disattivazione, importazione iniziale, recupero storico e ricevuta PEC. Spegni la regola a metà di venti arrivi. Durante una lunga applicazione archivia un messaggio a mano e fai rifiutare quello della regola. Durante un lungo annullamento segna come fatto un messaggio che aspetta. Elimina un arrivo che aspetta ancora la regola. Mentre una regola aspetta l'elenco dei file apri quel messaggio. Fai arrivare posta mentre annulli cento modifiche. | Vince la prima corrispondenza valida una sola volta. Se mancano dati si rivaluta al loro arrivo. Incertezza ed errore preservano la notifica. Nessuna nuova azione della regola disattivata o sui tre casi esclusi: gli arrivi non ancora toccati restano come sono. L'azione fatta a mano passa davanti e riesce da sola, l'annullamento non la cambia e l'arrivo eliminato non fa comparire una notifica. Aprire il messaggio non toglie la parola alla regola seguente. I nuovi arrivi passano davanti agli annullamenti. |

| Casi | Prova automatica | Che cosa resta da fare a mano |
| --- | --- | --- |
| PU13 | [message_rules.rs](../../app/tests/message_rules.rs) per gli effetti, i controlli, la priorità e l'assenza di scritture. [sqlite_store.rs](../../app/tests/sqlite_store.rs) per elenchi mancanti, ricerche e regole di una versione futura. [mail-rules.mjs](../../desktop/tests/mail-rules.mjs) per i campi dell'editor, [row-menu.mjs](../../desktop/tests/row-menu.mjs) per la voce del menu. [window-focus.mjs](../../desktop/tests/window-focus.mjs) per il fuoco che torna alla chiusura delle finestre (regola, originale, ricerca salvata, firma), da lanciare a mano sull'anteprima. | Menu vero con Maiusc+F10. Editor con la sola tastiera, in italiano e in inglese. |
| PU14 | [message_rules.rs](../../app/tests/message_rules.rs) per storico, conferma superata, errore parziale, riprova, interruzione, annullamento di più applicazioni, regola cambiata e casella che non risponde. [posta.mjs](../../desktop/tests/live/posta.mjs) per il percorso completo, con la release. | Un'anteprima di più di 50 messaggi, da una pagina all'altra. |
| PU15 | [message_rules.rs](../../app/tests/message_rules.rs) per conflitto, consegna ripetuta, riavvio, allegati ignoti, errore, azione della persona, regola spenta, precedenza nella coda, casella scollegata, prima importazione, storico, ricevuta PEC ed esito incerto. [actions.rs](../../app/tests/gmail_mailbox/actions.rs) per etichetta eliminata ed esito incerto con le API Gmail. [list.rs](../../app/tests/gmail_mailbox/list.rs) e la prova IMAP in `message_rules.rs` per il PC avanti di un'ora. [undo_retry.rs](../../app/tests/undo_retry.rs) per due spostamenti offline. | Notifica di Windows prima e dopo un errore. Una ricevuta PEC vera, con il consenso del proprietario. |

## 6. Immagini remote

| ID | Preparazione e azione | Risultato atteso |
| --- | --- | --- |
| PU16 | Con profilo nuovo apri un HTML con pixel 1×1, sfondo, `srcset`, CSS esterno, font, SVG e immagine `cid:`. Intercetta fin dall'analisi HTML. Ripeti con una bozza in HTML e con una risposta dell'assistente che cita `vec![1]` e `![](https://…)`. Apri poi un messaggio con `min-height:100vh`, uno con mille `<font color="…">` diversi lasciati aperti, uno con un megabyte di `<form>` vuoti, uno con una scheda al centro (`position:absolute; top:50%`) e uno con un'intestazione fissa (`position:fixed; top:0`). Apri anche un resoconto con mille cifre, ognuna di un colore suo. | Blocco attivo. Zero richieste esterne, nessuno script eseguito. Testo e immagine locale sicura sono visibili. Il comando **Carica immagini** indica il rischio. Nella bozza ogni immagine è un riquadro grigio e il messaggio inviato conserva gli indirizzi. L'assistente mostra il testo dell'immagine e lascia intatto `vec![1]`. Il riquadro del primo messaggio smette di crescere, il secondo e il terzo si leggono come **Solo il testo**, la scheda si vede per intero, l'intestazione resta in cima senza coprire il titolo e il resoconto conserva i colori. La finestra risponde sempre. |
| PU17 | Autorizza la mail. Apri il suo EML allegato, cambia livello PEC, passa a un'altra email e poi torna. Prova anche revisione cambiata e chiusura del lettore. | Solo le immagini web autorizzate per quell'apertura possono generare richieste. Ogni altro messaggio, livello o nuova apertura rimane protetto. |
| PU18 | Aggiorna un profilo con caricamento automatico. Apri la mail, genera anteprima e stampa con risorse diverse, riattiva il blocco e riavvia. Ripeti la migrazione. | Il primo avvio conserva il comportamento di P07. Stampa, anteprima e precaricamento non avviano richieste. La scelta esplicita sopravvive a riavvio e migrazione e soddisfa V09. |

| Casi | Prova automatica | Che cosa resta da fare a mano |
| --- | --- | --- |
| PU16 | [remote-images.mjs](../../desktop/tests/remote-images.mjs) per indirizzi, stili, bozze e risposte dell'assistente. [posta.mjs](../../desktop/tests/live/posta.mjs) per schede alte, testo in fondo e intestazione fissa nell'app. [message-height.mjs](../../desktop/tests/message-height.mjs) per le misure prese dalla finestra. [mail-html.mjs](../../desktop/tests/mail-html.mjs) conta le richieste prima e dopo il consenso e apre i messaggi che fermerebbero la finestra, la scheda al centro e il resoconto colorato. [composer-tabs.mjs](../../desktop/tests/composer-tabs.mjs) carica le immagini di una bozza. Gli ultimi due sono da lanciare a mano sull'anteprima. | Conteggio con un proxy sull'app vera. |
| PU17 | [posta.mjs](../../desktop/tests/live/posta.mjs) per la seconda apertura dello stesso messaggio, con la release. | EML allegato, livelli PEC e revisione cambiata. |
| PU18 | [sqlite_store.rs](../../app/tests/sqlite_store.rs) per profilo nuovo, archivio precedente, riaperture e scelta esplicita. | Stampa e anteprima con il conteggio delle richieste. |

## 7. Pulizia dei collegamenti

| ID | Preparazione e azione | Risultato atteso |
| --- | --- | --- |
| PU19 | Apri e copia `https://negozio.example/a%2Fb?id=1&utm_source=x&id=2&gclid=y#r`. Pulisci il risultato una seconda volta e prova una query tutta pubblicitaria. Raggiungi il link con Tab. Ripeti con un link in un SVG e con uno che contiene una formula, a cui il mittente ha dato un altro titolo, e con un link dentro un altro che si sposta mentre lo premi (`a:active`). | Anteprima, appunti e browser simulato riportano `https://negozio.example/a%2Fb?id=1&id=2#r`. La seconda applicazione lascia lo stesso risultato. Una query svuotata non lascia il punto interrogativo. Da tastiera il lettore di schermo dice la destinazione. Nel disegno e nella formula il titolo del mittente non compare. Il link che si sposta apre l'indirizzo mostrato oppure niente, mai quello dell'altro. |
| PU20 | Prova `?sig=abc&utm_medium=mail`, `?id=1&checksum=ab12&utm_source=x`, accesso con token, disiscrizione, pagamento, reindirizzamento annidato, codifica ambigua e parametri `ref` e `source`. | Link sensibili o ambigui intatti. Parametri generici conservati. Nessun collegamento viene seguito durante la decisione. |
| PU21 | Usa i due comandi per l'originale e disattiva la pulizia. Prova un protocollo vietato, un'ancora e `mailto:`. Confronta il sorgente prima e dopo. | Gli originali validi restano identici. Il protocollo vietato è bloccato anche con **Apri link originale**. Ancora e composizione seguono V10. Il messaggio archiviato è immutato. |

| Casi | Prova automatica | Che cosa resta da fare a mano |
| --- | --- | --- |
| PU19–PU20 | [clean-link.mjs](../../desktop/tests/clean-link.mjs) per i parametri tolti, i byte conservati, la seconda pulizia e gli indirizzi lasciati interi. | Tooltip e menu veri su un link, con mouse e Maiusc+F10. Lettore di schermo su un link raggiunto con Tab. |
| PU21 | [row-menu.mjs](../../desktop/tests/row-menu.mjs) per le voci, [native-feel.mjs](../../desktop/tests/native-feel.mjs) per i protocolli ammessi. [mail-html.mjs](../../desktop/tests/mail-html.mjs) confronta tooltip, clic e copie, anche in un SVG, in una formula e da tastiera, da lanciare a mano sull'anteprima. | Confronto del sorgente prima e dopo con **Mostra originale**. |

Sul programma vero [posta.mjs](../../desktop/tests/live/posta.mjs) apre un link con
parametri pubblicitari e controlla gli appunti di Windows. Gira con la release.

## 8. Originale del messaggio

| ID | Preparazione e azione | Risultato atteso |
| --- | --- | --- |
| PU22 | Dalla riga e dal lettore apri **Mostra originale** su un EML con `Received` ripetute, campi ripiegati, CRLF, HTML e base64. Cerca, copia, scarica e chiudi. Con un sorgente in più parti passa alla successiva, cerca parole che stanno a cavallo di due e cambiale mentre la ricerca è in corso. | Ordine e ripiegature sono visibili. Ogni parte si apre dall'inizio. Le parole a cavallo sono trovate, e si evidenziano solo quelle chieste per ultime. Nessuna navigazione o richiesta web. Il file è identico byte per byte alla fonte. Il focus ritorna al comando di partenza. |
| PU23 | Usa una PEC con busta, messaggio interno e due EML omonimi diversi. Seleziona e salva ciascuna fonte, anche un messaggio contenuto con un nome come `fattura.pdf`, poi apri una copia locale ricostruibile priva di originale. | Ogni file coincide con la parte scelta e il nome proposto finisce in `.eml`. Nessuna attestazione di firma. La copia priva di originale offre separatamente **Esporta copia ricostruita**. |
| PU24 | Con originale lungo solo online apri il pannello offline, poi riprova in rete. Durante il recupero cambia selezione, permessi o revisione. Ripeti completando la lettura. | Stato recuperabile e nessun file vuoto. Le risposte superate vengono scartate. Lettura a blocchi, flag invariati dal recupero, nessuna intestazione nei log. |

| Casi | Prova automatica | Che cosa resta da fare a mano |
| --- | --- | --- |
| PU22 | [original.rs](../../app/tests/original.rs) per testo, pagine, ricerca e byte del file. [original.mjs](../../desktop/tests/original.mjs) per l'inizio di ogni parte e la ricerca cambiata, da lanciare a mano sull'anteprima. [posta.mjs](../../desktop/tests/live/posta.mjs) per il pannello dalla riga e dal lettore e per il focus, con la release. | Finestra di salvataggio di Windows. Menu vero con Maiusc+F10. |
| PU23 | [original.rs](../../app/tests/original.rs) per busta, messaggio contenuto, due EML omonimi e copia senza originale. | Una PEC ricevuta davvero, con il consenso del proprietario. |
| PU24 | [original.rs](../../app/tests/original.rs) per rete assente, pannello chiuso durante il recupero, messaggio cambiato e permesso revocato. | Un originale di molti MB su rete lenta. Controllo dei file di log. |
