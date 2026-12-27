# Visualizzazione della posta e collegamento di una casella

Usa il [profilo di collaudo](README.md) e riparti dai dati iniziali per ogni variante. Mantieni il profilo fino alla verifica di riapertura. Intercetta rete e accesso Google. Usa solo messaggi e account inventati.

## Suite ripetibile

Da `desktop/`, su una macchina autorizzata alle prove browser con Edge, esegui le righe pertinenti. Ogni comando avvia l’anteprima di prova. Le verifiche visive restano manuali rispetto a Verify su GitHub.

| Comando | Copertura automatica | Da completare a mano |
|---|---|---|
| `npm run test:mail-display` | [Larghezze, comandi e righe di testo](../../desktop/tests/mail-display.mjs) V01–V08 e [contenuti HTML](../../desktop/tests/mail-html.mjs) V09–V10 | Zoom, confronto visivo e contenuti con larghezza imposta dal mittente |
| `npm run test:browser -- done-latency thread-rows mail-opening` | [Azioni](../../desktop/tests/done-latency.mjs), [conversazioni](../../desktop/tests/thread-rows.mjs) e [richieste in ritardo](../../desktop/tests/mail-opening.mjs) | V11–V12 con tastiera, ricerca e cambio di casella |
| `npm run test:browser -- account-visibility google-sign-in` | [Risposta simulata, colori, uscita e dimensioni del dialogo](../../desktop/tests/account-visibility.mjs) e [accesso Google](../../desktop/tests/google-sign-in.mjs) | Tempi su WebView2, riavvio, salvataggio, errore e varianti di A01–A08 |

I [test del servizio account](../../app/tests/services.rs) confrontano la risposta con le caselle salvate, controllano la riconnessione e verificano l’assenza dei segreti nella risposta serializzata. Il [controllo del playbook](../../desktop/tests/playbook.mjs) verifica riferimenti e tabelle. Registra separatamente i risultati del browser e dell’app installata.

## Elenco e lettore

Apri **Posta in arrivo → Email** a 1440 × 900 con elenco di circa 360 px. Lascia aperta la prima mail. La seconda è da leggere, ha un oggetto lungo e contiene il rapporto HTML della suite. Ripeti a 1100 × 900 e alla larghezza minima nativa. Prova chiaro e scuro, scala 100%, 150% e 200%. Esegui le prove del mouse con puntatore preciso e le prove tattili in un contesto separato.

| ID | Azione | Risultato da verificare |
|---|---|---|
| V01 | Porta il mouse sul titolo della cartella. Confronta riga aperta e seconda riga. Misura la larghezza della riga e del pulsante di apertura. | Completa e Fissa sono nascosti su entrambe. In assenza di altri controlli restano meno di 16 px fuori dal pulsante di apertura. Oggetto e anteprima usano la larghezza disponibile fino al margine e agli indicatori. |
| V02 | Passa sulla seconda riga, spostati sul pulsante Fissa, poi torna al titolo della cartella. Ripeti dopo un clic sull’oggetto. | I due comandi compaiono solo sulla riga puntata. Restano raggiungibili durante lo spostamento. All’uscita la larghezza torna al valore iniziale anche sulla riga selezionata. Il solo passaggio lascia la mail da leggere. |
| V03 | Con il mouse fuori, raggiungi la riga corrente da tastiera. Premi Tab due volte, poi Maiusc+Tab. Sposta il focus fuori dall’elenco. | Il focus visibile passa da Apri a Completa e Fissa e torna indietro. Nessun salto su azioni di altre righe. Quando il focus esce, la riga recupera lo spazio. |
| V04 | Su schermo tattile, tocca Fissa sulla seconda mail senza aprirla. Togli il fissaggio e ripeti con Completa e Annulla. | Le azioni si raggiungono al primo tocco. La puntina cambia stato una sola volta. Il lettore resta sul messaggio iniziale. Annulla ripristina la seconda riga. |
| V05 | Apri il testo semplice con due righe, «città» e 240 caratteri consecutivi. Seleziona e copia il corpo. | Accenti e ritorni a capo coincidono con l’originale. La sequenza lunga va a capo senza allargare il pannello. |
| V06 | Apri il rapporto con tabella al 100%, prima intestazione «Status» all’1%, poi «Job» e «Annotations». Ridimensiona e cambia tema a messaggio aperto. | «Status» occupa **una riga**. Misura i rettangoli del testo con un Range nella cella. Sei righe con una lettera ciascuna sono una regressione. Le celle rimangono allineate. |
| V07 | Sotto la tabella controlla il link lungo 240 caratteri oltre al dominio. Ripeti con una tabella di larghezza fissa superiore al pannello. | Il link resta intero e va a capo. Il rapporto normale non scorre lateralmente. Se il mittente impone una larghezza eccessiva, tutto il contenuto resta raggiungibile nel lettore e la finestra mantiene le sue dimensioni. |
| V08 | Verifica il paragrafo arabo con direzione da destra a sinistra. Alterna tema chiaro e scuro e riapri la mail. | Direzione, ordine delle parole, accenti e leggibilità restano corretti. Il tema del documento segue quello del lettore. |
| V09 | Attiva **Blocca immagini remote**. Apri la newsletter con immagini e sfondi esterni. Conta le richieste intercettate prima e dopo **Carica immagini**. Cambia messaggio. | Prima del consenso nessuna richiesta remota. Dopo il consenso compaiono solo le immagini autorizzate. Nessuno script eseguito. La mail successiva resta protetta. Vedi [PU16–PU18](posta-uso-quotidiano.md#6-immagini-remote). |
| V10 | Attiva un’ancora, un link web, un collegamento di posta e un indirizzo relativo. Simula l’errore di creazione della bozza. | L’ancora scorre nel messaggio. Il link web arriva al gestore esterno simulato secondo la [preferenza di pulizia](posta-uso-quotidiano.md#7-pulizia-dei-collegamenti). Il collegamento di posta apre la composizione. Il relativo resta inerte. L’errore è visibile e non lascia una bozza vuota. |
| V11 | Passa a Conversazioni, espandi una risposta, fissa e sposta il puntatore. Ripeti in ricerca, selezione multipla e Archivio. | Il conteggio e l’apertura delle risposte restano disponibili. A riposo il fissaggio è riconoscibile. Completa resta escluso dalla ricerca, dalla selezione multipla e dalle altre cartelle. |
| V12 | Ritarda la lettura del rapporto. Apri un’altra mail, poi cambia account e libera la risposta precedente. | Oggetto, stato di lettura, corpo e comandi restano associati alla scelta corrente. Nessun contenuto della casella precedente ricompare. |

## Account, salvataggio e conferma di uscita

Prepara Anna e Alice con indirizzi distinti su `example.invalid`, iniziale A e stesso blu di partenza. Collega Alice da **Impostazioni → Account**. Nella prova automatica una terza casella ha già un altro colore. Ripeti con il solo indirizzo come nome visualizzato e con un profilo inizialmente vuoto.

| ID | Azione | Risultato da verificare |
|---|---|---|
| A01 | Confronta gli avatar prima e dopo il collegamento in Account, nel menu della barra laterale e in Tutti gli account. Cambia tema e riapri. | Le due A hanno colori distinti. Lo stesso indirizzo conserva lo stesso colore nelle diverse viste. Il primo account mantiene il colore. Un indirizzo usato anche come nome compare una sola volta nella sua riga. |
| A02 | Sospendi il primo `workspace_snapshot` dopo la risposta positiva di Google. Tieni sospesa la risposta anche oltre 30 s nella prova manuale. | Alla conferma «Account Google collegato» la casella è già disponibile nell’elenco e nel selettore. La suite esige la riga entro 3 s senza sbloccare la richiesta. L’indicizzazione può essere ancora in corso. |
| A03 | Sblocca il ricaricamento con i campi delle impostazioni in ordine diverso. Ripeti con una lettura iniziata prima del collegamento che termina in ritardo. | Alice resta presente una volta sola. Colori e selezione restano coerenti. La revisione delle credenziali si aggiorna senza creare modifiche da salvare. |
| A04 | Senza toccare altre preferenze passa a Calendario, torna ad Account e riavvia l’app di prova. Ripeti con password per le app e con Ricollega. | «Salva modifiche» non compare in Account e resta disabilitato in Calendario. Nessun avviso di modifiche pendenti, nessun dialogo e nessuna chiamata a `save_settings`. La casella è persistente e la riconnessione mantiene lo stesso identificativo. |
| A05 | Prima di collegare Alice modifica «Il tuo nome». Dopo il ricaricamento torna a Generali, poi scegli Calendario. Prova Esc e Continua a modificare. | Il nuovo nome resta in modifica. Il dialogo si apre con focus su Continua a modificare. Entrambe le vie di ritorno preservano testo e casella. |
| A06 | Ripeti A05 in italiano e inglese a 1440 e 480 px nell’anteprima, poi alla scala Windows 200%. Percorri i tre pulsanti con Tab e Maiusc+Tab. | Annulla modifiche, Continua a modificare e Salva sono interi, cliccabili e contenuti nel dialogo. Possono andare su più righe. Nessuna barra orizzontale. La differenza fra larghezza scorrevole e interna è al massimo 1 px. |
| A07 | Riparti da A05 per ogni scelta. Prova Annulla modifiche, Salva e Salva con errore di scrittura. Riapri Generali e Account dopo ogni esito. | Annulla ripristina solo il nome. Salva conserva quello nuovo. Se la scrittura fallisce, l’errore è visibile e il testo resta modificabile. **Alice rimane collegata in tutti e tre i casi.** |
| A08 | Annulla prima della conferma del provider. Ripeti con rifiuto, poi con conferma già avvenuta al momento dell’annullamento. | Prima della conferma nessun nuovo account o falso successo. Dopo la conferma la casella rimane visibile e l’avviso spiega come rimuoverla. Un nuovo tentativo non crea duplicati. |

## Evidenze

Per ogni ID registra esito (superato, fallito, bloccato o da eseguire), commit, edizione, versione di Edge o WebView2, lingua, tema, scala e dimensioni. Allega solo schermate sintetiche. Per V01–V02 annota le tre larghezze e per V06 il numero di righe. Per A02 misura il tempo fra la comparsa di «Account Google collegato» e la prima riga utilizzabile, separando il tempo di accesso Google e quello di sincronizzazione. Per A04–A07 annota numero di salvataggi, account presenti e valore del nome dopo la riapertura. Escludi credenziali e contenuti reali.
