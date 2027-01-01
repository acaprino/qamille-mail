# language: it
@manual
Funzionalità: Qamille · Uso quotidiano della posta

  # docs/playbook/posta-uso-quotidiano.md · PU01
  Scenario: QQU-001 PU01 · Con quattro conversazioni locali A, B, C, D passa il mouse su A
    Dato un profilo di prova isolato con i dati e i servizi di «1. Precaricamento intelligente»
    Quando Con quattro conversazioni locali A, B, C, D passa il mouse su A. Apri B, attendi 120 ms e poi apri C. Ripeti dopo un filtro, in ordine inverso e nella vista messaggi.
    Allora Il passaggio del mouse non prepara nulla. Con B stabile si preparano A e C. L'apertura di C riusa il corpo valido. Si segue sempre l'ordine visibile, con un solo vicino al bordo. Nessun vicino cambia stato di lettura.

  # docs/playbook/posta-uso-quotidiano.md · PU02
  Scenario: QQU-002 PU02 · Affianca alla riga locale aperta una mail solo online e una oltre 4 MiB
    Dato un profilo di prova isolato con i dati e i servizi di «1. Precaricamento intelligente»
    Quando Affianca alla riga locale aperta una mail solo online e una oltre 4 MiB. Ripeti con due vicini di 4 MiB, con quota Gmail IMAP libera ed esaurita, poi offline.
    Allora Le prime due voci vengono saltate. Le seconde occupano al massimo 8 MiB complessivi nel budget del lettore. Zero richieste al gestore, al web o all'AI. Nessuna prenotazione o variazione dei byte nella finestra di 24 ore.

  # docs/playbook/posta-uso-quotidiano.md · PU03
  Scenario: QQU-003 PU03 · Cambia riga prima di 120 ms
    Dato un profilo di prova isolato con i dati e i servizi di «1. Precaricamento intelligente»
    Quando Cambia riga prima di 120 ms. Ritarda una lettura locale, cambia revisione, revoca l'accesso, cambia account, riduci nella tray o simula poca memoria. Apri un vicino mentre la sua lettura è ritardata. Confronta con l'apertura esplicita a cache fredda.
    Allora Solo la selezione stabile genera lavoro utile. Le risposte obsolete vengono scartate e la memoria liberata. Il vicino aperto riceve il testo che si stava già leggendo, senza una seconda lettura. Dalla tray si riprende al ritorno della finestra, dopo la scarsità di memoria alla selezione successiva. La lettura esplicita ha priorità. Registra tempo di apertura, riusi e massimo dei byte residenti.

  # docs/playbook/posta-uso-quotidiano.md · PU04
  Scenario: QQU-004 PU04 · Con oggetto compilato scrivi «In allegato il contratto»
    Dato un profilo di prova isolato con i dati e i servizi di «2. Avviso per l'allegato dimenticato»
    Quando Con oggetto compilato scrivi «In allegato il contratto». Premi Invia senza file, poi Allega file. Annulla la scelta e ripeti con un PDF.
    Allora L'avviso precede la coda. Annullare conserva testo e selezione. Il PDF appare nella bozza. Solo un altro Invia produce una consegna con quel file.

  # docs/playbook/posta-uso-quotidiano.md · PU05
  Scenario: QQU-005 PU05 · Prova «Please find attached», «Ti allego la fattura», «La fattura è allegata» e «Vedi…
    Dato un profilo di prova isolato con i dati e i servizi di «2. Avviso per l'allegato dimenticato»
    Quando Prova «Please find attached», «Ti allego la fattura», «La fattura è allegata» e «Vedi offerta.pdf». Poi «Nessun allegato», «Senza allegati», «Non l'ho allegato», «Se vuoi te lo allego», «Fammi sapere se lo preferisci in allegato», «Grazie per il file in allegato», «Domani ti allego la fattura» e «Ho ricevuto in allegato il contratto». Ripeti la frase positiva solo in firma, citazione, inoltro o URL. Scrivi «Nessun allegato ieri. Oggi ti allego la fattura», «Non vengo ma ti allego il verbale» e «Fammi sapere se la bozza in allegato va bene».
    Allora Solo i primi quattro testi scritti dall'autore producono l'avviso. Le altre varianti con oggetto e destinatario validi proseguono senza avviso. La negazione vale solo per la sua parte di frase e il «se» chiede del file, quindi gli ultimi tre testi producono l'avviso. Nessuna interrogazione AI.

  # docs/playbook/posta-uso-quotidiano.md · PU06
  Scenario: QQU-006 PU06 · Con la stessa promessa prova logo in firma, immagine nel corpo, immagine allegata come file,…
    Dato un profilo di prova isolato con i dati e i servizi di «2. Avviso per l'allegato dimenticato»
    Quando Con la stessa promessa prova logo in firma, immagine nel corpo, immagine allegata come file, file mantenuto nell'inoltro, file in importazione e file mancante. Ripeti il logo con una bozza iniziata in Gmail.
    Allora Logo e immagine nel corpo lasciano l'avviso, anche nella bozza di Gmail. I due file effettivi lo risolvono. Importazione pendente e file mancante bloccano l'invio anche dopo una precedente conferma.

  # docs/playbook/posta-uso-quotidiano.md · PU07
  Scenario: QQU-007 PU07 · Lascia l'oggetto vuoto, con spazi Unicode o con il solo prefisso automatico
    Dato un profilo di prova isolato con i dati e i servizi di «3. Conferma per l'oggetto mancante»
    Quando Lascia l'oggetto vuoto, con spazi Unicode o con il solo prefisso automatico. Invia da tastiera. Prova Aggiungi oggetto, Esc e il testo «OK». Rispondi a una mail senza oggetto e scrivi «Re:» in un messaggio nuovo.
    Allora Ogni variante vuota richiede conferma. Il comando porta il focus al campo. Esc lascia la bozza aperta. «OK» è valido. La risposta ha solo «Re:» e chiede conferma, il messaggio nuovo con «Re:» no. Il testo digitato resta invariato.

  # docs/playbook/posta-uso-quotidiano.md · PU08
  Scenario: QQU-008 PU08 · Prepara una PEC con un avviso del gestore, oggetto mancante e «in allegato» senza file
    Dato un profilo di prova isolato con i dati e i servizi di «3. Conferma per l'oggetto mancante»
    Quando Prepara una PEC con un avviso del gestore, oggetto mancante e «in allegato» senza file. Ripeti con un file vuoto allegato. Modifica mittente o testo da un'altra finestra prima della conferma. Ripeti con indirizzo non valido. Infine premi Invia e passa subito a un'altra bozza. Ripeti con due bozze senza oggetto: chiudi la prima domanda con Torna alla bozza, apri una terza bozza, poi esci da Qamille con una domanda non ancora vista.
    Allora Un unico dialogo presenta i tre avvisi, e il file vuoto dopo l'oggetto mancante. La conferma superata non accoda il messaggio. Il nuovo controllo usa la revisione corrente. L'indirizzo errato resta bloccante. La domanda si apre con la sua bozza davanti. La seconda aspetta, segnata sulla scheda della sua bozza: dopo Torna alla bozza non compare da sola, arriva con la terza bozza. L'uscita mostra quella non ancora vista e si ferma, l'uscita seguente chiude.

  # docs/playbook/posta-uso-quotidiano.md · PU09
  Scenario: QQU-009 PU09 · Con solo oggetto vuoto fai doppio clic su Invia comunque
    Dato un profilo di prova isolato con i dati e i servizi di «3. Conferma per l'oggetto mancante»
    Quando Con solo oggetto vuoto fai doppio clic su Invia comunque. Usa Annulla. Ripeti lasciando scadere il tempo e simula riavvio e riprova.
    Allora Un solo elemento in coda e una sola finestra di annullamento. Prima variante con bozza recuperata e zero consegne. Seconda con una consegna, senza nuovi dialoghi in background.

  # docs/playbook/posta-uso-quotidiano.md · PU10
  Scenario: QQU-010 PU10 · Salva «Fatture da pagare», «PEC da leggere» e «Preventivi clienti» come nella guida
    Dato un profilo di prova isolato con i dati e i servizi di «4. Ricerche salvate»
    Quando Salva «Fatture da pagare», «PEC da leggere» e «Preventivi clienti» come nella guida. Aggiungi un messaggio pertinente e uno analogo fuori ambito. Cancella i recenti e riavvia.
    Allora Le tre viste restano. Ognuna coincide con la ricerca manuale, include solo il nuovo messaggio pertinente e conserva l'ordine scelto.

  # docs/playbook/posta-uso-quotidiano.md · PU11
  Scenario: QQU-011 PU11 · Salva «Ieri», cambia giorno e fuso
    Dato un profilo di prova isolato con i dati e i servizi di «4. Ricerche salvate»
    Quando Salva «Ieri», cambia giorno e fuso. Rinomina, prova un nome duplicato con spazi e maiuscole, riordina, modifica e infine elimina la vista. Con la vista aperta cambia solo l'ordinamento. Salva una data scritta come la scrive il tuo formato regionale e cambia il formato. Scegli un periodo accanto a `before:2026-12-25`. Salva Ultimi 7 giorni insieme con `-on:2026-12-25`. Con la vista aperta scegli Più recenti, poi togli e rimetti un filtro rapido.
    Allora Il periodo si ricalcola e viene mostrato. Il nome duplicato è rifiutato. La modifica sopravvive al riavvio e il nuovo ordine appare subito. La data resta lo stesso giorno. Il periodo accanto a una data è rifiutato con il motivo e la data resta nel testo. Accanto a una data esclusa l'editor propone date fisse. La vista resta segnata nella barra laterale se l'ordine è lo stesso, anche con i filtri scritti in un'altra sequenza. La rimozione lascia intatti messaggi e altre viste.

  # docs/playbook/posta-uso-quotidiano.md · PU12
  Scenario: QQU-012 PU12 · Rimuovi e ricrea una casella selezionata
    Dato un profilo di prova isolato con i dati e i servizi di «4. Ricerche salvate»
    Quando Rimuovi e ricrea una casella selezionata. Confronta con Tutti gli account. Svuota la cartella di una vista. Prova anche un operatore ignoto, un indice incompleto, una parola che è solo in un file mai aperto e una vista semantica con servizio spento.
    Allora L'ambito esplicito e l'operatore ignoto richiedono correzione. La cartella vuota dà un elenco vuoto. Solo l'ambito globale include la casella nuova. Il contatore è parziale o assente secondo i dati disponibili. Aprire la barra laterale non contatta servizi e non scarica file.

  # docs/playbook/posta-uso-quotidiano.md · PU13
  Scenario: QQU-013 PU13 · Usa clic destro, Maiusc+F10 e lettore su una mail
    Dato un profilo di prova isolato con i dati e i servizi di «5. Regola dal messaggio»
    Quando Usa clic destro, Maiusc+F10 e lettore su una mail. Scegli mittente e oggetto, poi Applica etichetta. Prepara una corrispondenza, una già etichettata e un'altra casella. Con una regola attiva sui file prova un messaggio di cui manca l'elenco, riavvia e ripeti dopo la conferma che non ha allegati. Incolla un indirizzo con il nome, poi due indirizzi separati da una virgola o da un a capo, infine `@fornitore.example`.
    Allora L'editor mostra casella e indirizzo corretti. L'anteprima distingue modifiche effettive, già conformi, escluse e indeterminate. Il messaggio resta da verificare fino alla conferma. Nessuna scrittura sulla posta o lettura remota. Due indirizzi nello stesso campo, o uno che non è intero, sono rifiutati con il motivo. La selezione multipla non sceglie una riga arbitraria.

  # docs/playbook/posta-uso-quotidiano.md · PU14
  Scenario: QQU-014 PU14 · Salva la regola
    Dato un profilo di prova isolato con i dati e i servizi di «5. Regola dal messaggio»
    Quando Salva la regola. Richiedi l'applicazione alle mail in anteprima. Cambia una candidata prima di confermare. Rigenera l'elenco, conferma e simula un errore parziale. Applica una seconda volta dopo aver cambiato l'azione. Perdi una risposta del gestore e premi Interrompi. Premi Interrompi, poi Annulla, mentre il gestore sta cambiando un messaggio, e ripeti togliendo la rete in quel momento. Perdi la risposta anche per un messaggio vecchio di mesi, dopo che altri sono riusciti, e premi subito Annulla. Lascia aperta la pagina delle regole mentre si sincronizza.
    Allora Il salvataggio lascia invariato lo storico. Il cambiamento richiede una nuova conferma. Si agisce solo sugli ID confermati. Gli esiti sono separati. La riprova preserva i successi e non ripete l'azione di prima. Annulla ripristina le modifiche reversibili di tutte le applicazioni e dice quante vengono dall'azione di prima. Interrompi chiude anche il messaggio senza risposta, e la sincronizzazione seguente lo conta tra i riusciti se la copia locale mostra la modifica, altrimenti resta lasciato stare. Il messaggio che il gestore aveva in mano finisce da solo: con Annulla torna com'era, e se la rete manca non riparte quando ritorna. Dopo Interrompi non parte altro, nemmeno se era già in coda. Il messaggio vecchio torna com'era anche presso il gestore. La pagina aperta mostra l'esito senza ricaricarla.

  # docs/playbook/posta-uso-quotidiano.md · PU15
  Scenario: QQU-015 PU15 · Con due regole in conflitto simula un nuovo arrivo in due etichette, poi riavvia
    Dato un profilo di prova isolato con i dati e i servizi di «5. Regola dal messaggio»
    Quando Con due regole in conflitto simula un nuovo arrivo in due etichette, poi riavvia. Prova priorità indeterminata, errore di archiviazione, disattivazione, importazione iniziale, recupero storico e ricevuta PEC. Spegni la regola a metà di venti arrivi. Durante una lunga applicazione archivia un messaggio a mano e fai rifiutare quello della regola. Durante un lungo annullamento segna come fatto un messaggio che aspetta. Elimina un arrivo che aspetta ancora la regola. Mentre una regola aspetta l'elenco dei file apri quel messaggio. Fai arrivare posta mentre annulli cento modifiche.
    Allora Vince la prima corrispondenza valida una sola volta. Se mancano dati si rivaluta al loro arrivo. Incertezza ed errore preservano la notifica. Nessuna nuova azione della regola disattivata o sui tre casi esclusi: gli arrivi non ancora toccati restano come sono. L'azione fatta a mano passa davanti e riesce da sola, l'annullamento non la cambia e l'arrivo eliminato non fa comparire una notifica. Aprire il messaggio non toglie la parola alla regola seguente. I nuovi arrivi passano davanti agli annullamenti.

  # docs/playbook/posta-uso-quotidiano.md · PU16
  Scenario: QQU-016 PU16 · Con profilo nuovo apri un HTML con pixel 1×1, sfondo, `srcset`, CSS esterno, font, SVG e…
    Dato un profilo di prova isolato con i dati e i servizi di «6. Immagini remote»
    Quando Con profilo nuovo apri un HTML con pixel 1×1, sfondo, `srcset`, CSS esterno, font, SVG e immagine `cid:`. Intercetta fin dall'analisi HTML. Ripeti con una bozza in HTML e con una risposta dell'assistente che cita `vec![1]` e `![](https://…)`. Apri poi un messaggio con `min-height:100vh`, uno con mille `‹font color="…"›` diversi lasciati aperti, uno con un megabyte di `‹form›` vuoti, uno con una scheda al centro (`position:absolute; top:50%`) e uno con un'intestazione fissa (`position:fixed; top:0`). Apri anche un resoconto con mille cifre, ognuna di un colore suo.
    Allora Blocco attivo. Zero richieste esterne, nessuno script eseguito. Testo e immagine locale sicura sono visibili. Il comando Carica immagini indica il rischio. Nella bozza ogni immagine è un riquadro grigio e il messaggio inviato conserva gli indirizzi. L'assistente mostra il testo dell'immagine e lascia intatto `vec![1]`. Il riquadro del primo messaggio smette di crescere, il secondo e il terzo si leggono come Solo il testo, la scheda si vede per intero, l'intestazione resta in cima senza coprire il titolo e il resoconto conserva i colori. La finestra risponde sempre.

  # docs/playbook/posta-uso-quotidiano.md · PU17
  Scenario: QQU-017 PU17 · Autorizza la mail
    Dato un profilo di prova isolato con i dati e i servizi di «6. Immagini remote»
    Quando Autorizza la mail. Apri il suo EML allegato, cambia livello PEC, passa a un'altra email e poi torna. Prova anche revisione cambiata e chiusura del lettore.
    Allora Solo le immagini web autorizzate per quell'apertura possono generare richieste. Ogni altro messaggio, livello o nuova apertura rimane protetto.

  # docs/playbook/posta-uso-quotidiano.md · PU18
  Scenario: QQU-018 PU18 · Aggiorna un profilo con caricamento automatico
    Dato un profilo di prova isolato con i dati e i servizi di «6. Immagini remote»
    Quando Aggiorna un profilo con caricamento automatico. Apri la mail, genera anteprima e stampa con risorse diverse, riattiva il blocco e riavvia. Ripeti la migrazione.
    Allora Il primo avvio conserva il comportamento di P07. Stampa, anteprima e precaricamento non avviano richieste. La scelta esplicita sopravvive a riavvio e migrazione e soddisfa V09.

  # docs/playbook/posta-uso-quotidiano.md · PU19
  Scenario: QQU-019 PU19 · Apri e copia `https://negozio.example/a%2Fb?id=1&utm_source=x&id=2&gclid=y#r`
    Dato un profilo di prova isolato con i dati e i servizi di «7. Pulizia dei collegamenti»
    Quando Apri e copia `https://negozio.example/a%2Fb?id=1&utm_source=x&id=2&gclid=y#r`. Pulisci il risultato una seconda volta e prova una query tutta pubblicitaria. Raggiungi il link con Tab. Ripeti con un link in un SVG e con uno che contiene una formula, a cui il mittente ha dato un altro titolo, e con un link dentro un altro che si sposta mentre lo premi (`a:active`).
    Allora Anteprima, appunti e browser simulato riportano `https://negozio.example/a%2Fb?id=1&id=2#r`. La seconda applicazione lascia lo stesso risultato. Una query svuotata non lascia il punto interrogativo. Da tastiera il lettore di schermo dice la destinazione. Nel disegno e nella formula il titolo del mittente non compare. Il link che si sposta apre l'indirizzo mostrato oppure niente, mai quello dell'altro.

  # docs/playbook/posta-uso-quotidiano.md · PU20
  Scenario: QQU-020 PU20 · Prova `?sig=abc&utm_medium=mail`, `?id=1&checksum=ab12&utm_source=x`, accesso con token,…
    Dato un profilo di prova isolato con i dati e i servizi di «7. Pulizia dei collegamenti»
    Quando Prova `?sig=abc&utm_medium=mail`, `?id=1&checksum=ab12&utm_source=x`, accesso con token, disiscrizione, pagamento, reindirizzamento annidato, codifica ambigua e parametri `ref` e `source`.
    Allora Link sensibili o ambigui intatti. Parametri generici conservati. Nessun collegamento viene seguito durante la decisione.

  # docs/playbook/posta-uso-quotidiano.md · PU21
  Scenario: QQU-021 PU21 · Usa i due comandi per l'originale e disattiva la pulizia
    Dato un profilo di prova isolato con i dati e i servizi di «7. Pulizia dei collegamenti»
    Quando Usa i due comandi per l'originale e disattiva la pulizia. Prova un protocollo vietato, un'ancora e `mailto:`. Confronta il sorgente prima e dopo.
    Allora Gli originali validi restano identici. Il protocollo vietato è bloccato anche con Apri link originale. Ancora e composizione seguono V10. Il messaggio archiviato è immutato.

  # docs/playbook/posta-uso-quotidiano.md · PU22
  Scenario: QQU-022 PU22 · Dalla riga e dal lettore apri Mostra originale su un EML con `Received` ripetute, campi…
    Dato un profilo di prova isolato con i dati e i servizi di «8. Originale del messaggio»
    Quando Dalla riga e dal lettore apri Mostra originale su un EML con `Received` ripetute, campi ripiegati, CRLF, HTML e base64. Cerca, copia, scarica e chiudi. Con un sorgente in più parti passa alla successiva, cerca parole che stanno a cavallo di due e cambiale mentre la ricerca è in corso.
    Allora Ordine e ripiegature sono visibili. Ogni parte si apre dall'inizio. Le parole a cavallo sono trovate, e si evidenziano solo quelle chieste per ultime. Nessuna navigazione o richiesta web. Il file è identico byte per byte alla fonte. Il focus ritorna al comando di partenza.

  # docs/playbook/posta-uso-quotidiano.md · PU23
  Scenario: QQU-023 PU23 · Usa una PEC con busta, messaggio interno e due EML omonimi diversi
    Dato un profilo di prova isolato con i dati e i servizi di «8. Originale del messaggio»
    Quando Usa una PEC con busta, messaggio interno e due EML omonimi diversi. Seleziona e salva ciascuna fonte, anche un messaggio contenuto con un nome come `fattura.pdf`, poi apri una copia locale ricostruibile priva di originale.
    Allora Ogni file coincide con la parte scelta e il nome proposto finisce in `.eml`. Nessuna attestazione di firma. La copia priva di originale offre separatamente Esporta copia ricostruita.

  # docs/playbook/posta-uso-quotidiano.md · PU24
  Scenario: QQU-024 PU24 · Con originale lungo solo online apri il pannello offline, poi riprova in rete
    Dato un profilo di prova isolato con i dati e i servizi di «8. Originale del messaggio»
    Quando Con originale lungo solo online apri il pannello offline, poi riprova in rete. Durante il recupero cambia selezione, permessi o revisione. Ripeti completando la lettura.
    Allora Stato recuperabile e nessun file vuoto. Le risposte superate vengono scartate. Lettura a blocchi, flag invariati dal recupero, nessuna intestazione nei log.
