# Calendario, inviti e account

Per ogni collegamento verifica anche [colori, tempi di comparsa e uscita dalle Impostazioni A01–A08](visualizzazione-posta.md).

Usa un profilo temporaneo con orologio fissato a lunedì 2 novembre 2026 alle 09:30, fuso Europe/Rome. Prepara il calendario locale, due caselle Gmail simulate A e B, un calendario Google modificabile di A, uno condiviso in sola lettura e un evento in ciascuno. Intercetta browser, clipboard, inviti e registratore nei servizi di prova. Usa solo dati inventati. Non inviare posta, inviti o richieste di accesso a servizi reali.

Per ogni riga registra build, ambiente, esito ed evidenza. Ripeti i comandi da tastiera con Tab, Maiusc+Tab, Invio o Spazio. Prova il puntatore in una finestra ampia e alla dimensione minima, anche con scala Windows 150%. Un pulsante coperto, duplicato o irraggiungibile è un errore. Un controllo assente nell’anteprima richiede la prova desktop e resta da verificare.

## Flussi completi del calendario

### CAL-E1 · Salvataggio, lettura, modifica e cancellazione locale · R3

1. In Calendario apri «Nuovo evento» sul calendario locale. Scrivi «Revisione del budget», 10:00–11:00, «Sala piccola», invitati, note e un link di prova. Premi «Salva» due volte rapidamente. Verifica una sola creazione, un evento in griglia e «Evento salvato». Nessuna spedizione.
2. Riapri subito lo stesso evento. Confronta tutti i campi e premi al centro «Annulla» senza chiudere l’avviso. L’editor deve chiudersi entro 2 secondi. L’evento resta invariato. Ripeti premendo «Salva» e «Elimina» in esecuzioni separate, con la stessa soglia.
3. Riapri, cambia luogo in «Sala grande» e ora di inizio in 11:00. Salva e riapri subito. Controlla stesso ID, luogo aggiornato, fine alle 12:00 e una sola occorrenza. Passa in Posta e torna. Sul desktop riavvia sullo stesso profilo e rileggi.
4. Premi «Elimina», annulla la conferma, verifica la persistenza e ripeti confermando. Verifica il testo con il titolo corretto, la scomparsa anche dopo una rilettura e il ritorno del focus a «Nuovo evento».
5. Apri subito un altro evento. «Evento eliminato» lascia liberi i comandi. Ripeti con una risposta lenta del calendario e con una notifica di errore indipendente. L’editor non riceve una conferma tardiva e l’errore estraneo resta consultabile.

### CAL-E2 · Spedire e aggiornare un invito Google con Meet

1. Collega il calendario simulato di A. Sceglilo nel nuovo evento e inserisci titolo univoco, inizio e fine, fuso, luogo, note, `li@example.test, bob@external.test`. Imposta il primo come utente Google Calendar e il secondo come ospite esterno nel simulatore. Seleziona «Aggiungi videochiamata Google Meet» e «Avvisa → Tutti gli invitati».
2. Salva. Nel servizio simulato verifica una sola chiamata `create_event` per A, calendario scelto, orari equivalenti, indirizzi separati senza spazi superflui, `online=true`, `send_updates=all` e chiave di idempotenza non vuota. Nel simulatore di recapito verifica una sola notifica per ospite. B resta invariato.
3. Rileggi dalla griglia e dal servizio. Devono coincidere ID, revisione, link, ospiti e dati salvati. Fai rispondere un invitato nel simulatore. Sincronizza e modifica solo il titolo. Scegli «Solo invitati esterni» e salva. Verifica `update_event`, revisione attesa, `externalOnly`, nessuna riscrittura di orari o ospiti, risposta conservata e aggiornamento al solo ospite esterno.
4. Riapri, aggiungi un invitato e rimuovine un altro. Con «Nessuno» salva e verifica `send_updates=none`, elenco aggiornato, zero nuovi recapiti. Rimuovi l’ultimo ospite e verifica che «Avvisa» resti disponibile quando l’evento di partenza aveva invitati.
5. In una copia con ospiti scegli «Tutti gli invitati», premi «Elimina», annulla la conferma e verifica zero richieste. Ripeti confermando. Verifica `delete_event` una sola volta con revisione corrente e scelta di avviso, cancellazioni intercettate e assenza dell’evento alla sincronizzazione seguente. Ripeti «Solo invitati esterni» e «Nessuno».

La [prova browser](../../desktop/tests/calendar-flow.mjs) controlla le richieste al servizio simulato, i destinatari registrati alla creazione, la rilettura, la richiesta di registrazione e le revisioni. Verifica separatamente le caselle di destinazione nel simulatore di consegna per inviti, variazioni e annullamenti. Se manca, segna il recapito come non eseguito.

### CAL-E3 · Entrare in Meet e ritrovare la registrazione

1. Da un evento locale con link, premi «Partecipa». Il gestore di prova riceve esattamente quell’URL, una volta, senza avviare audio. Ripeti con un evento Google, con link mancante e con apertura rifiutata. Il comando è assente senza link e l’errore visibile in caso di rifiuto.
2. Sul desktop scegli «Partecipa e registra». Per un evento locale controlla `eventId` numerico. Per Google verifica `accountId`, `googleEventId` e `eventId=null`. Il titolo e il link devono corrispondere. Una sola registrazione attiva, mai due a seguito del doppio clic.
3. Usa le due sorgenti audio sintetiche, termina la cattura e completa le [prove di Riunioni](riunioni.md). Ritrova la riunione dopo il riavvio e controlla che il riferimento sia all’evento corretto. Ripeti con autorizzazione negata, dispositivo indisponibile e registrazione già attiva. In caso di errore non deve apparire «Registrazione avviata».

### CAL-E4 · Bozza, concorrenza e ripresa

1. Apri una casella oraria, scrivi un titolo e un invitato. Premi Esc o ×. Cambia sezione e torna. «Riprendi la bozza» riapre tutti i valori e rimette il focus sul titolo. Ripeti con una modifica a un evento esistente.
2. Con la bozza aperta seleziona un’altra ora. Controlla lo spostamento del segnaposto senza perdita dei campi. Con un evento esistente modificato seleziona un altro evento, lo sfondo o nascondi il calendario. L’app deve richiedere prima di salvare o scartare, preservando la bozza.
3. Prova a uscire con modifiche pendenti. Torna all’editor e scegli «Scarta modifiche». Nessuna creazione né invito, originali invariati. Ripeti con «Salva» mentre il servizio risponde lentamente. Esc, doppio clic e cambio sezione non causano duplicati.
4. Simula quota esaurita e poi risposta persa dopo la creazione. Verifica errore nel pannello e dati intatti. Riprova la stessa creazione con la medesima chiave e verifica un solo evento. Un nuovo evento distinto usa un’altra chiave.
5. Da un secondo client simulato cambia la revisione prima di una modifica o eliminazione. Controlla il conflitto, la bozza preservata e l’assenza di sovrascritture. Ricarica la revisione corrente, riconferma e verifica il risultato.

#### CAL-E4 · Varianti automatiche con risposta persa

| ID | Interruzione e interazione | Controllo nel pannello e nel servizio simulato |
|---|---|---|
| CAL-R1 | Crea «Invitation QA» con Meet e due ospiti. Trattieni la risposta dopo la creazione, fai doppio clic su «Salva» e premi Esc. | Una sola richiesta, «Salvataggio…» e campi disabilitati. Il pannello resta aperto. Nessuna conferma prematura. |
| CAL-R2 | Interrompi la risposta. Premi Esc e «Riprendi la bozza». Modifica gli ospiti e riprova. | Il pannello riapre titolo, calendario, ospiti e opzione Meet. La stessa chiave con dati diversi genera conflitto. I nuovi valori restano correggibili, senza altri inviti. |
| CAL-R3 | Ripristina gli ospiti originali e riprova. Confronta la richiesta con quella iniziale e con una creazione distinta. | Stessi dati e chiave per il tentativo originale, chiavi diverse fra bozze. Un solo evento in griglia, una sola conferma e una sola consegna simulata per ospite alla creazione. |
| CAL-R4 | Fai fallire una modifica del titolo con «Solo invitati esterni». Riprova e annulla la prima conferma di eliminazione con «Nessuno». | Titolo e scelta di avviso restano nel modulo. Il servizio mantiene l’originale fino al successo. Stessa revisione nei due tentativi, nessun invio della lista ospiti invariata. Zero cancellazioni fino alla conferma esplicita, poi una sola sulla nuova revisione. |
| CAL-R5 | Autorizza A e fai fallire a turno l’elenco, il consenso per A e la prima sincronizzazione. Completa poi tutti e tre i passaggi. | Messaggio coerente con il passaggio fallito. Nessuna falsa conferma. «Google Calendar collegato» compare una sola volta, dopo avere letto e sincronizzato i calendari di A. |
| CAL-R6 | Trattieni insieme la lettura delle caselle e dei calendari. Esci dalla vista, riaprila e fai terminare prima le nuove richieste, poi le vecchie con indirizzo e stato differenti. | Barra laterale, nome della casella e azione di accesso restano quelli della visita attuale. Le risposte precedenti non cambiano la selezione. |
| CAL-R7 | Prepara una bozza su Google con invitati e Meet. Premi Esc, rendi indisponibile la destinazione e riapri dal segnaposto nella griglia. Prova anche Invio sul titolo. | Titolo a fuoco e invitati intatti. «Salva» disabilitato, nessuna creazione e richiesta esplicita di scegliere il calendario anche se rimane solo quello locale. |
| CAL-R8 | Seleziona esplicitamente «questo computer» sulla bozza di CAL-R7 e salva. Ripeti passando da Google al locale senza revoca. | Meet non è più proposto. Una sola creazione in locale, senza richiesta di videochiamata, riferimento all’account Google o spedizione di inviti. |

## Comandi del calendario

| ID | Azione da provare | Risultato da verificare |
|---|---|---|
| CAL-01 | Apri «Calendario» dalla barra e dalla palette, poi «Giorno», «Settimana» e «Mese» singolarmente. | Un giorno, sette giorni e griglia del mese. Oggi e ora locale sono evidenziati dove pertinenti. L’ultima vista riappare dopo riapertura. |
| CAL-02 | In ogni vista premi «Periodo precedente», «Periodo successivo» e «Oggi». Ripeti a fine mese, anno e a febbraio bisestile. | Titolo, date e intervallo letto avanzano nella stessa unità. «Oggi» torna alla data del profilo senza duplicati. |
| CAL-03 | In Mese apri il numero di un giorno, un evento e l’indicazione degli eventi in eccesso. Prova giorni con più eventi sovrapposti. | Il numero porta al giorno scelto. Ogni evento è raggiungibile, anche quelli oltre lo spazio disponibile. |
| CAL-04 | Scegli un’ora libera, un intervallo col trascinamento ove disponibile, una barra di giornata intera e un evento sovrapposto. | L’editor corrisponde alla data e all’elemento scelti. Le barre non impediscono clic su ore libere. |
| CAL-05 | Premi «Tutti i calendari» due volte e commuta singolarmente locale, principale, secondario e sola lettura. Riapri. | Selezioni, colori e contenuti restano coerenti. Nessuna cancellazione. L’interruttore globale riflette la selezione effettiva. |
| CAL-06 | Nascondi un calendario, sceglilo come destinazione di una creazione e salva. Prova anche con tutti i calendari nascosti. | Sono disponibili soltanto destinazioni scrivibili. L’evento salvato e il suo calendario diventano visibili. |
| CAL-07 | Senza account premi «Aggiungi account». Con accesso scaduto premi «Apri impostazioni account». | Entrambi portano alla sezione Account corretta. Dopo il collegamento la casella giusta compare nel calendario. |
| CAL-08 | Premi «Collega Google Calendar», «Copia il link di Google», poi «Collegamento…» per annullare. Ripeti con clipboard negata, permesso negato e consenso concesso. | Link temporaneo solo nella clipboard di prova, annullamento senza errore, problemi leggibili e calendari caricati solo con consenso. |
| CAL-09 | Simula errore dell’elenco per A e poi errore generale. Premi «Riprova» in ciascun caso. | I calendari validi restano consultabili. La nuova lettura ripristina la sorgente giusta, senza più avvisi obsoleti. |
| CAL-10 | Nascondi B, premi due volte «Sincronizza i calendari visibili», fai fallire una sola sorgente e riprova. | Solo sorgenti Google visibili nella richiesta manuale, niente sovrapposizioni. Cache preservata per quella guasta, altre aggiornate. Orario aggiornato dopo un successo. |
| CAL-11 | Passa rapidamente tra settimane mentre la richiesta più vecchia termina per ultima. Ripeti con più pagine di risultati. | Rimane la settimana selezionata. Tutte le pagine pertinenti sono visibili una sola volta. |
| CAL-12 | Apri un evento in sola lettura. Prova campo titolo, luogo, orari, «Chiudi» e ×. | Campi bloccati, nessun «Salva» o «Elimina», nessuna mutazione. Focus restituito alla voce d’origine. |
| CAL-13 | Apri «Nuovo evento», lascia vuoto «Titolo», poi inserisci testo accentato, emoji e un titolo lungo. | Senza titolo il salvataggio è bloccato. Titolo valido visibile nel segnaposto e conservato integralmente dopo la rilettura. |
| CAL-14 | Modifica data e ora d’inizio e fine da tastiera e calendario. Porta fine a inizio e poi prima. Ripristina la durata. | Spostare l’inizio conserva la durata. Durata nulla o negativa mostra «La fine deve essere dopo l’inizio» e blocca «Salva». |
| CAL-15 | Sul desktop attiva e disattiva «Tutto il giorno». Salva un giorno e poi tre giorni, anche a cavallo di mese. | Date inclusive nell’interfaccia, fine esclusiva nel servizio. Nessun giorno perso o aggiunto alla riapertura. |
| CAL-16 | Prova un appuntamento oltre mezzanotte, ora legale e ora solare. Cambia fuso e formato regionale. | L’istante resta coerente fra griglia e servizio, le giornate intere conservano la data. Un orario inesistente non produce un invito silenziosamente spostato. |
| CAL-17 | Riempi e svuota singolarmente «Luogo», «Invitati», «Meeting» locale, «Note». Prova URL non valido, indirizzi separati da virgola e rimozione dell’ultimo indirizzo. | Dati riletti identici a quelli accettati. Nessun invio per errore di validazione. Note multilinea integre. Un link rimosso non offre più «Partecipa». |
| CAL-18 | Prova «Ripeti» su Google con nessuna ripetizione, giornaliera, feriale, settimanale, mensile, annuale. Apri anche una regola personalizzata esistente. | Ricorrenze e giorni attesi. Gli eventi locali non mostrano «Ripeti». Modificare solo il titolo non cancella la regola esistente. |
| CAL-19 | Su tre copie di una serie scegli «Applica a» → «Solo questo evento», «Questo e i successivi», «Tutta la serie». Cambia titolo e orario, poi ripeti l’eliminazione per ciascun ambito. | Verifica tutte le occorrenze prima, durante e dopo la data scelta. Conferma coerente con l’ambito, versioni corrette, nessuna modifica alle altre serie. |
| CAL-20 | Rallenta o rifiuta la lettura del caposerie. Cambia ambito mentre la richiesta è in corso. Ripeti con versione obsoleta. | Salvataggio ed eliminazione bloccati quando manca la revisione della serie. Risposte tardive ignorate. Dopo nuova lettura le operazioni tornano possibili. |
| CAL-21 | Apri con Tab e Invio un evento e poi un altro. Premi Esc. Ripeti creando da «Nuovo evento», salvando e cancellando l’evento. | Il focus torna all’ultimo elemento aperto oppure a «Nuovo evento» dopo la cancellazione. Non si perde sul corpo della pagina. |

Riferimenti eseguibili per il calendario — [ricette UI](../ux-flows/agente/flussi/60-calendario.mjs), [flussi browser](../../desktop/tests/calendar-flow.mjs), [serie](../../desktop/tests/calendar-series.mjs), [intervalli](../../desktop/tests/calendar-schedule.mjs), [risposte fuori ordine](../../desktop/tests/calendar-gate.mjs).

## Accesso e gestione delle caselle

Usa due profili isolati P1 e P2 e un server Qamille simulato. Prepara una casella Sample, A senza credenziali, B con timeout del servizio, una casella valida e nessun dato di produzione. Il simulatore registra indirizzi fittizi, conteggi, ID ed esiti. Oscura password, codici, token e link temporanei anche nelle prove.

### ACC-E1 · Registrazione Professional, primo accesso e recupero

1. Parti senza sessione. Fai fallire la verifica iniziale e ripristina il servizio. Premi «Riprova», «Crea account», leggi le condizioni, accetta e inserisci una mail di prova. Richiedi il codice, recuperalo dalla posta simulata, completa i campi e crea l’account. Una sola identità e una sola sessione.
2. Scegli «Accedi» dopo un’uscita, completa il consenso, specifica username o email, password e nome dispositivo. Al successivo avvio con sessione valida si apre la Posta. Ripeti con accesso Google simulato, saltando e poi concedendo separatamente l’accesso alla posta.
3. Esegui l’accesso su P2. Da P1 usa «Password dimenticata?» e imposta la nuova password con il codice simulato. Controlla la disconnessione degli altri dispositivi nel simulatore e il rifiuto della vecchia password. Rientra con la nuova.
4. Esegui l’uscita da Impostazioni → Calcolo e riavvia. Professional richiede nuovamente accesso. Ripeti senza rete controllando l’avviso di disconnessione locale. Nell’edizione autonoma verifica l’accesso allo spazio locale senza server.

### ACC-E2 · Ripristinare una sola casella · R4

1. Sincronizza. Il servizio indica `sign_in_required` per A, errore di rete per B e successo per la terza casella reale simulata. In Impostazioni → Account verifica «Account configurati», «Esempio» sul campione, «Ricollega» su A, «Sincronizzazione incompleta» su B e «Configurato» sulla casella valida. Non deve apparire «Collegato» in base al solo tipo di account.
2. Chiudi la notifica di errore, premi «Riprova» sulla sincronizzazione, ricarica la finestra e riapri la sezione. A resta da ricollegare. Verifica nel servizio `mail_sync_status` che `needs_reconnect` sia vero solo per A. Ripeti con `sign_in_expired`, un testo di errore diverso e un elenco restituito in ordine diverso.
3. Digita un indirizzo differente nel modulo password per app. Premi «Ricollega» sulla riga A. L’accesso simulato propone A, anche dopo errore e «Riprova». Il modulo password per app rimane intatto. Annulla l’accesso e controlla che la diagnosi non cambi.
4. Completa l’accesso di A e sincronizza con esito positivo. La riga torna «Configurato» e la casella mantiene ID, bozze e messaggi. B mantiene l’errore finché il suo servizio è indisponibile. Ripristina B e verifica che non serva un nuovo accesso.
5. Inverti A e B e ripeti con due credenziali scadute. Il nome accessibile di ogni «Ricollega» identifica la casella, una sola richiesta Google è attiva e ogni stato segue il proprio ID. Una nuova scadenza dopo il ripristino viene segnalata di nuovo.

### ACC-E3 · Collegamento, replica e rimozione

1. Collega su P1 un nuovo indirizzo simulato e sincronizza la posta. Verifica che il solo consenso all’account del server non basti a trasferire la casella quando la sincronizzazione è disattivata.
2. Abilita la sincronizzazione generale e la singola casella. Sul secondo profilo verifica la stessa casella una sola volta. Interrompi la rete tra salvataggio e conferma, ripristinala e controlla l’allineamento.
3. Prepara sulla casella due bozze, di cui una programmata, una spedizione in attesa e un’azione annullabile. Premi «Rimuovi la casella», controlla indirizzo e conteggi. Prova separatamente «Controlla le bozze» e «Annulla». Nessun dato cambia e annullando il focus torna al pulsante iniziale.
4. Solo sulla copia simulata conferma «Rimuovi». Verifica rimozione locale di posta scaricata, bozze e azioni, annullamento della spedizione in attesa, nessuna cancellazione presso il fornitore e nessun effetto su B. Riapri e ricontrolla.
5. Dopo l’allineamento, su P2 prova «Tienila solo qui» e, ripartendo dalla stessa preparazione, «Rimuovi anche qui». Il primo percorso conserva una copia solo locale. Il secondo richiede conferma esplicita e rispetta la scelta. Verifica anche rifiuto del servizio e ripetizione.

## Comandi di accesso e configurazione

| ID | Azione da provare | Risultato da verificare |
|---|---|---|
| ACC-01 | Simula server lento, irraggiungibile, incompatibile e pronto. Premi «Riprova» dopo il ripristino. | Messaggio corretto per ogni stato. «Accedi» disponibile solo a server pronto. «Crea account» segue il permesso di registrazione. |
| ACC-02 | Nell’edizione autonoma prova «Server su questo PC (Docker)», indirizzo vuoto, protocollo non ammesso, URL valido e poi un cambio rapido di URL. Premi «Riprova», «Avanti» e «Annulla». | Il suggerimento locale dipende dalla risposta del server locale. Vale solo l’ultima verifica. Annullare un cambio mantiene la sessione precedente. Professional non propone di modificare l’indirizzo predefinito. |
| ACC-03 | Apri «Autorità di certificazione personalizzata». Usa PEM sintetico rifiutato, poi accettato, con «Usa questo certificato». | L’esito è leggibile, il secondo controllo usa il certificato del server scelto. Nessuna modifica alle autorità del sistema. |
| ACC-04 | In «Prima di collegarti» cambia le funzioni annunciate dal simulatore prima di «Acconsento, continua». Prova «Annulla» e poi consenti nuovamente. | Informazioni aggiornate su posta, credenziali e assistente se presenti. Nessuna autenticazione con consenso superato o annullato. |
| ACC-05 | Premi «Cambia», modifica «Nome di questo dispositivo», prova accesso con username, poi email. Simula password errata, ritardo e doppio clic su «Accedi». | Una sola richiesta per tentativo, errore correggibile, nome aggiornato sul dispositivo giusto. Nessun segreto in schermata, registro o clipboard. |
| ACC-06 | Apri «Leggi i Termini» e «Leggi l’informativa», seleziona e deseleziona «Ho letto i Termini e l’informativa». | Il gestore esterno simulato riceve gli URL del server. Se l’accettazione è obbligatoria blocca «Mandami il codice» e la registrazione Google finché manca. |
| ACC-07 | In «Crea account» prova email incompleta e completa, «Mandami il codice», «Invia di nuovo il codice» prima e dopo 60 secondi, «Indietro» nelle due fasi. | Email bloccata dopo l’invio, conto alla rovescia rispettato, nessuna registrazione al ritorno. Il codice nuovo arriva solo al destinatario di prova. |
| ACC-08 | Inserisci codice errato o scaduto, password diverse, username già occupato e poi valori validi con e senza username. Premi «Crea account ed entra». | Errori specifici senza sessione parziale. Un solo account e dispositivo dopo la conferma valida. |
| ACC-09 | Da «Password dimenticata?» prova email nota e ignota, «Mandami il codice», «Indietro», codice errato ed «Imposta la nuova password». | Risposta iniziale neutra per entrambe le email, nessuna modifica su errore o ritorno. Il simulatore accetta una sola conferma valida. |
| ACC-10 | Con password provvisoria prova «Nuova password», «Ripeti la nuova password», «Annulla» e «Cambia ed entra». | Accesso bloccato se i valori differiscono. Annullando non si entra. Solo la password aggiornata funziona al successivo accesso. |
| ACC-11 | Con numero massimo di dispositivi prova «Annulla» e «Disattiva» su un solo dispositivo sintetico. Ripeti con password e con Google. | Solo l’ID selezionato viene disattivato. Si completa l’accesso consentito. Se il server rifiuta, la limitazione resta esplicita. |
| ACC-12 | Premi «Continua con Google» o «Accedi con Google». Nella prima attesa premi «Annulla». Ripeti e nella seconda scegli «Salta». | Annullare prima del ritorno non crea una sessione. Saltare il consenso alla posta conserva la sessione Qamille senza dichiarare la casella collegata. |
| ACC-13 | In Posta vuota seleziona «Collega un account». In Account usa «Accedi con Google» e, dopo il primo inserimento, «Aggiungi un account Google». | Stessa sezione, indirizzo corretto e una sola casella per indirizzo. Ripetendo il collegamento restano bozze e dati locali. |
| ACC-14 | Durante l’accesso premi «Nascondi», «Mostra avanzamento accesso», Esc, cambia sezione e torna. Prova «Annulla accesso», risposta tardiva, timeout di 5 minuti, «Chiudi» e «Riprova». | Una sola finestra esterna simulata per richiesta. Focus recuperato, annullamento senza falso successo, conferma già arrivata segnalata, errore riprovabile. |
| ACC-15 | Nell’edizione autonoma apri «Come attivare l’accesso Google». Prova i link a progetto, API Gmail, Calendar e People, consenso, pubblico, accesso ai dati, client OAuth e guida ufficiale. Poi «Chiudi», Esc e «Inserisci credenziali». | Il gestore di prova intercetta singolarmente ogni destinazione. Nessuna navigazione nella finestra principale. «Inserisci credenziali» apre le opzioni e mette a fuoco l’ID. |
| ACC-16 | Apri «Opzioni sviluppatore», compila ID client e secret sintetici, «Salva configurazione Google». Riapri e lascia vuoto il secret. Prova anche salvataggio fallito. | Secret mascherato, mai riletto in chiaro e mantenuto se omesso. Un errore non mostra conferma. In Professional la configurazione manuale del client è nascosta. |
| ACC-17 | Apri «Usa una password per le app di Google». Prova nome facoltativo, email e password mancanti o non valide, «Collega account», poi risposta positiva. | Campi necessari evidenti, conferma solo dopo salvataggio, password svuotata al successo. Una risposta negativa non crea l’account. |
| ACC-18 | Con server assente, sospeso, senza consenso, offline e attivo prova «Sincronizza le caselle tra i miei computer» e ogni «Sincronizza [indirizzo]». | Disponibilità coerente con lo stato. La pausa generale conserva la copia server. Disattivare una singola casella segnala rimozione in attesa fino alla conferma del server. |
| ACC-19 | Revoca un’autorizzazione sul simulatore e provoca un fallimento parziale. Premi «Riprova» e «Permessi del tuo account Google». | Avviso sulla casella corretta. Si riprovano solo le revoche fallite. Il link è intercettato dal browser di prova. Le password per app richiedono l’intervento manuale segnalato. |

Riferimenti eseguibili — [accesso Professional](../../desktop/tests/onboarding-professional.mjs), [registrazione](../../desktop/tests/signup-professional.mjs), [recupero](../../desktop/tests/password-reset.mjs), [collegamento server](../../desktop/tests/server-connect.mjs), [Google simulato](../../desktop/tests/google-sign-in.mjs), [sincronizzazione fra dispositivi](../../desktop/tests/mailbox-sync-ui.mjs), [errore d’accesso nativo](../../desktop/tests/mail-sync-feedback-native.mjs) e [stato delle credenziali in Rust](../../app/tests/system_notices.rs).
