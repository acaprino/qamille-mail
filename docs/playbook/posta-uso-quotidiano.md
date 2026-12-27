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
| PU03 | Cambia riga prima di 120 ms. Ritarda una lettura locale, cambia revisione, revoca l'accesso, cambia account, riduci nella tray o simula poca memoria. Confronta con l'apertura esplicita a cache fredda. | Solo la selezione stabile genera lavoro utile. Le risposte obsolete vengono scartate e la memoria liberata. Dalla tray si riprende al ritorno della finestra, dopo la scarsità di memoria alla selezione successiva. La lettura esplicita ha priorità. Registra tempo di apertura, riusi e massimo dei byte residenti. |

## 2. Avviso per l'allegato dimenticato

| ID | Preparazione e azione | Risultato atteso |
| --- | --- | --- |
| PU04 | Con oggetto compilato scrivi «In allegato il contratto». Premi **Invia** senza file, poi **Allega file**. Annulla la scelta e ripeti con un PDF. | L'avviso precede la coda. Annullare conserva testo e selezione. Il PDF appare nella bozza. Solo un altro **Invia** produce una consegna con quel file. |
| PU05 | Prova «Please find attached», «Ti allego la fattura», «Vedi offerta.pdf», «Nessun allegato» e «Senza allegati». Ripeti la frase positiva solo in firma, citazione, inoltro o URL. Scrivi «Nessun allegato ieri. Oggi ti allego la fattura». | Solo i primi tre testi scritti dall'autore producono l'avviso. Le altre varianti con oggetto e destinatario validi proseguono senza avviso. La negazione vale solo per la sua frase, quindi l'ultimo testo produce l'avviso. Nessuna interrogazione AI. |
| PU06 | Con la stessa promessa prova logo in firma, immagine nel corpo, immagine allegata come file, file mantenuto nell'inoltro, file in importazione e file mancante. Ripeti il logo con una bozza iniziata in Gmail. | Logo e immagine nel corpo lasciano l'avviso, anche nella bozza di Gmail. I due file effettivi lo risolvono. Importazione pendente e file mancante bloccano l'invio anche dopo una precedente conferma. |

## 3. Conferma per l'oggetto mancante

| ID | Preparazione e azione | Risultato atteso |
| --- | --- | --- |
| PU07 | Lascia l'oggetto vuoto, con spazi Unicode o con il solo prefisso automatico. Invia da tastiera. Prova **Aggiungi oggetto**, Esc e il testo «OK». Rispondi a una mail senza oggetto e scrivi «Re:» in un messaggio nuovo. | Ogni variante vuota richiede conferma. Il comando porta il focus al campo. Esc lascia la bozza aperta. «OK» è valido. La risposta ha solo «Re:» e chiede conferma, il messaggio nuovo con «Re:» no. Il testo digitato resta invariato. |
| PU08 | Prepara una PEC con un avviso del gestore, oggetto mancante e «in allegato» senza file. Modifica mittente o testo da un'altra finestra prima della conferma. Ripeti con indirizzo non valido. | Un unico dialogo presenta i tre avvisi. La conferma superata non accoda il messaggio. Il nuovo controllo usa la revisione corrente. L'indirizzo errato resta bloccante. |
| PU09 | Con solo oggetto vuoto fai doppio clic su **Invia comunque**. Usa **Annulla**. Ripeti lasciando scadere il tempo e simula riavvio e riprova. | Un solo elemento in coda e una sola finestra di annullamento. Prima variante con bozza recuperata e zero consegne. Seconda con una consegna, senza nuovi dialoghi in background. |

## Prove automatiche di PU01–PU09

| Casi | Prova | Che cosa resta da fare a mano |
| --- | --- | --- |
| PU01–PU03 e C4 | [mail_preload.rs](../../app/tests/mail_preload.rs) per limiti, revisioni, accessi, zero rete e tempi. [preload.mjs](../../desktop/tests/preload.mjs) per l'ordine visibile e la generazione. | Passaggio del mouse, ritorno dalla tray e poca memoria nell'app vera. Contatore Gmail prima e dopo su una casella di prova. |
| PU04–PU07 | [send_review.rs](../../app/tests/send_review.rs) per frasi, file, oggetti e revisioni. [send-review.mjs](../../desktop/tests/send-review.mjs) per tastiera, focus ed Esc, da lanciare a mano sull'anteprima. | Scelta di un file vero con **Allega file** e ritorno al testo. |
| PU08 | [pec.rs](../../app/tests/pec.rs) per i tre avvisi insieme e la modifica da un'altra finestra. [send-question.mjs](../../desktop/tests/send-question.mjs) per titolo e testi. | Dialogo con una casella PEC di prova. |
| PU09 | [send_review.rs](../../app/tests/send_review.rs) per doppia conferma, annullamento, riavvio e riprova. | Doppio clic su una macchina lenta. |

La prova sul programma vero in [scrittura.mjs](../../desktop/tests/live/scrittura.mjs) invia senza
oggetto e senza il file promesso, usa le due correzioni e conta una sola consegna.
Gira con la release.

## 4. Ricerche salvate

| ID | Preparazione e azione | Risultato atteso |
| --- | --- | --- |
| PU10 | Salva «Fatture da pagare», «PEC da leggere» e «Preventivi clienti» come nella guida. Aggiungi un messaggio pertinente e uno analogo fuori ambito. Cancella i recenti e riavvia. | Le tre viste restano. Ognuna coincide con la ricerca manuale, include solo il nuovo messaggio pertinente e conserva l'ordine scelto. |
| PU11 | Salva «Ieri», cambia giorno e fuso. Rinomina, prova un nome duplicato con spazi e maiuscole, riordina, modifica e infine elimina la vista. | Il periodo si ricalcola e viene mostrato. Il nome duplicato è rifiutato. La modifica sopravvive al riavvio. La rimozione lascia intatti messaggi e altre viste. |
| PU12 | Rimuovi e ricrea una casella selezionata. Confronta con **Tutti gli account**. Prova anche un operatore ignoto, un indice incompleto e una vista semantica con servizio spento. | L'ambito esplicito e l'operatore ignoto richiedono correzione. Solo l'ambito globale include la casella nuova. Il contatore è parziale o assente secondo i dati disponibili. Aprire la barra laterale non contatta servizi. |

| Casi | Prova automatica | Che cosa resta da fare a mano |
| --- | --- | --- |
| PU10 | [saved_searches.rs](../../app/tests/saved_searches.rs) per riavvio, ordine e contatore. [saved-searches.mjs](../../desktop/tests/saved-searches.mjs) per l'uguaglianza con la ricerca manuale. | Le tre viste della guida su una casella di prova. |
| PU11 | Gli stessi file per periodo, nome doppio e modifica concorrente. [ricerca.mjs](../../desktop/tests/live/ricerca.mjs) salva, riapre, rinomina, sposta ed elimina nell'app, con la release. | Cambio di giorno e di fuso con l'app aperta. Menu vero con mouse e Maiusc+F10. |
| PU12 | [saved_searches.rs](../../app/tests/saved_searches.rs) per casella ricreata, operatore ignoto e copertura parziale. | Barra laterale aperta senza rete. La ricerca per significato non è ancora una scelta della lista. |

## 5. Regola dal messaggio

| ID | Preparazione e azione | Risultato atteso |
| --- | --- | --- |
| PU13 | Usa clic destro, Maiusc+F10 e lettore su una mail. Scegli mittente e oggetto, poi **Applica etichetta**. Prepara una corrispondenza, una già etichettata e un'altra casella. Prova anche una condizione con allegati ignoti. | L'editor mostra casella e indirizzo corretti. L'anteprima distingue modifiche effettive, già conformi, escluse e indeterminate. Nessuna scrittura sulla posta o lettura remota. La selezione multipla non sceglie una riga arbitraria. |
| PU14 | Salva la regola. Richiedi l'applicazione alle mail in anteprima. Cambia una candidata prima di confermare. Rigenera l'elenco, conferma e simula un errore parziale. | Il salvataggio lascia invariato lo storico. Il cambiamento richiede una nuova conferma. Si agisce solo sugli ID confermati. Gli esiti sono separati. La riprova preserva i successi e **Annulla** ripristina le modifiche reversibili. |
| PU15 | Con due regole in conflitto simula un nuovo arrivo in due etichette, poi riavvia. Prova priorità indeterminata, errore di archiviazione, disattivazione, importazione iniziale, recupero storico e ricevuta PEC. | Vince la prima corrispondenza valida una sola volta. Se mancano dati si rivaluta al loro arrivo. Incertezza ed errore preservano la notifica. Nessuna nuova azione della regola disattivata o sui tre casi esclusi. |

| Casi | Prova automatica | Che cosa resta da fare a mano |
| --- | --- | --- |
| PU13 | [message_rules.rs](../../app/tests/message_rules.rs) per gli effetti, i controlli, la priorità e l'assenza di scritture. [mail-rules.mjs](../../desktop/tests/mail-rules.mjs) per i campi dell'editor, [row-menu.mjs](../../desktop/tests/row-menu.mjs) per la voce del menu. [window-focus.mjs](../../desktop/tests/window-focus.mjs) per il fuoco che torna alla chiusura delle finestre (regola, originale, ricerca salvata, firma), da lanciare a mano sull'anteprima. | Menu vero con Maiusc+F10. Editor con la sola tastiera, in italiano e in inglese. |
| PU14 | [message_rules.rs](../../app/tests/message_rules.rs) per storico, conferma superata, errore parziale, riprova, interruzione, annullamento e casella che non risponde. [posta.mjs](../../desktop/tests/live/posta.mjs) per il percorso completo, con la release. | Un'anteprima di più di 50 messaggi, da una pagina all'altra. |
| PU15 | [message_rules.rs](../../app/tests/message_rules.rs) per conflitto, consegna ripetuta, riavvio, allegati ignoti, errore, azione della persona, regola spenta, casella scollegata, prima importazione, storico, ricevuta PEC ed esito incerto. | Notifica di Windows prima e dopo un errore. Una ricevuta PEC vera, con il consenso del proprietario. |

## 6. Immagini remote

| ID | Preparazione e azione | Risultato atteso |
| --- | --- | --- |
| PU16 | Con profilo nuovo apri un HTML con pixel 1×1, sfondo, `srcset`, CSS esterno, font, SVG e immagine `cid:`. Intercetta fin dall'analisi HTML. | Blocco attivo. Zero richieste esterne, nessuno script eseguito. Testo e immagine locale sicura sono visibili. Il comando **Carica immagini** indica il rischio. |
| PU17 | Autorizza la mail. Apri il suo EML allegato, cambia livello PEC, passa a un'altra email e poi torna. Prova anche revisione cambiata e chiusura del lettore. | Solo le immagini web autorizzate per quell'apertura possono generare richieste. Ogni altro messaggio, livello o nuova apertura rimane protetto. |
| PU18 | Aggiorna un profilo con caricamento automatico. Apri la mail, genera anteprima e stampa con risorse diverse, riattiva il blocco e riavvia. Ripeti la migrazione. | Il primo avvio conserva il comportamento di P07. Stampa, anteprima e precaricamento non avviano richieste. La scelta esplicita sopravvive a riavvio e migrazione e soddisfa V09. |

| Casi | Prova automatica | Che cosa resta da fare a mano |
| --- | --- | --- |
| PU16 | [remote-images.mjs](../../desktop/tests/remote-images.mjs) per indirizzi e stili. [mail-html.mjs](../../desktop/tests/mail-html.mjs) conta le richieste prima e dopo il consenso, da lanciare a mano sull'anteprima. | Conteggio con un proxy sull'app vera. |
| PU17 | [posta.mjs](../../desktop/tests/live/posta.mjs) per la seconda apertura dello stesso messaggio, con la release. | EML allegato, livelli PEC e revisione cambiata. |
| PU18 | [sqlite_store.rs](../../app/tests/sqlite_store.rs) per profilo nuovo, archivio precedente, riaperture e scelta esplicita. | Stampa e anteprima con il conteggio delle richieste. |

## 7. Pulizia dei collegamenti

| ID | Preparazione e azione | Risultato atteso |
| --- | --- | --- |
| PU19 | Apri e copia `https://negozio.example/a%2Fb?id=1&utm_source=x&id=2&gclid=y#r`. Pulisci il risultato una seconda volta e prova una query tutta pubblicitaria. | Anteprima, appunti e browser simulato riportano `https://negozio.example/a%2Fb?id=1&id=2#r`. La seconda applicazione lascia lo stesso risultato. Una query svuotata non lascia il punto interrogativo. |
| PU20 | Prova `?sig=abc&utm_medium=mail`, accesso con token, disiscrizione, pagamento, reindirizzamento annidato, codifica ambigua e parametri `ref` e `source`. | Link sensibili o ambigui intatti. Parametri generici conservati. Nessun collegamento viene seguito durante la decisione. |
| PU21 | Usa i due comandi per l'originale e disattiva la pulizia. Prova un protocollo vietato, un'ancora e `mailto:`. Confronta il sorgente prima e dopo. | Gli originali validi restano identici. Il protocollo vietato è bloccato anche con **Apri link originale**. Ancora e composizione seguono V10. Il messaggio archiviato è immutato. |

| Casi | Prova automatica | Che cosa resta da fare a mano |
| --- | --- | --- |
| PU19–PU20 | [clean-link.mjs](../../desktop/tests/clean-link.mjs) per i parametri tolti, i byte conservati, la seconda pulizia e gli indirizzi lasciati interi. | Tooltip e menu veri su un link, con mouse e Maiusc+F10. |
| PU21 | [row-menu.mjs](../../desktop/tests/row-menu.mjs) per le voci, [native-feel.mjs](../../desktop/tests/native-feel.mjs) per i protocolli ammessi. [mail-html.mjs](../../desktop/tests/mail-html.mjs) confronta tooltip, clic e copie, da lanciare a mano sull'anteprima. | Confronto del sorgente prima e dopo con **Mostra originale**. |

Sul programma vero [posta.mjs](../../desktop/tests/live/posta.mjs) apre un link con
parametri pubblicitari e controlla gli appunti di Windows. Gira con la release.

## 8. Originale del messaggio

| ID | Preparazione e azione | Risultato atteso |
| --- | --- | --- |
| PU22 | Dalla riga e dal lettore apri **Mostra originale** su un EML con `Received` ripetute, campi ripiegati, CRLF, HTML e base64. Cerca, copia, scarica e chiudi. | Ordine e ripiegature sono visibili. Nessuna navigazione o richiesta web. Il file è identico byte per byte alla fonte. Il focus ritorna al comando di partenza. |
| PU23 | Usa una PEC con busta, messaggio interno e due EML omonimi diversi. Seleziona e salva ciascuna fonte, poi apri una copia locale ricostruibile priva di originale. | Ogni file coincide con la parte scelta. Nessuna attestazione di firma. La copia priva di originale offre separatamente **Esporta copia ricostruita**. |
| PU24 | Con originale lungo solo online apri il pannello offline, poi riprova in rete. Durante il recupero cambia selezione, permessi o revisione. Ripeti completando la lettura. | Stato recuperabile e nessun file vuoto. Le risposte superate vengono scartate. Lettura a blocchi, flag invariati dal recupero, nessuna intestazione nei log. |

| Casi | Prova automatica | Che cosa resta da fare a mano |
| --- | --- | --- |
| PU22 | [original.rs](../../app/tests/original.rs) per testo, pagine, ricerca e byte del file. [posta.mjs](../../desktop/tests/live/posta.mjs) per il pannello dalla riga e dal lettore e per il focus, con la release. | Finestra di salvataggio di Windows. Menu vero con Maiusc+F10. |
| PU23 | [original.rs](../../app/tests/original.rs) per busta, messaggio contenuto, due EML omonimi e copia senza originale. | Una PEC ricevuta davvero, con il consenso del proprietario. |
| PU24 | [original.rs](../../app/tests/original.rs) per rete assente, pannello chiuso durante il recupero, messaggio cambiato e permesso revocato. | Un originale di molti MB su rete lenta. Controllo dei file di log. |
