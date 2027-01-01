# language: it
@manual
Funzionalità: Qamille · Percorsi completi con verifica finale

  # docs/playbook/calendario.md · CAL-E1
  @sequenza
  Scenario: JRN-001 CAL-E1 · Salvataggio, lettura, modifica e cancellazione locale · R3
    Dato il profilo temporaneo isolato e i dati sintetici preparati per CAL-E1 in calendario.md
    Quando In Calendario apri «Nuovo evento» sul calendario locale. Scrivi «Revisione del budget», 10:00–11:00, «Sala piccola», invitati, note e un link di prova. Premi «Salva» due volte rapidamente. Verifica una sola creazione, un evento in griglia e «Evento salvato». Nessuna spedizione.
    E Riapri subito lo stesso evento. Confronta tutti i campi e premi al centro «Annulla» senza chiudere l’avviso. L’editor deve chiudersi entro 2 secondi. L’evento resta invariato. Ripeti premendo «Salva» e «Elimina» in esecuzioni separate, con la stessa soglia.
    E Riapri, cambia luogo in «Sala grande» e ora di inizio in 11:00. Salva e riapri subito. Controlla stesso ID, luogo aggiornato, fine alle 12:00 e una sola occorrenza. Passa in Posta e torna. Sul desktop riavvia sullo stesso profilo e rileggi.
    E Premi «Elimina», annulla la conferma, verifica la persistenza e ripeti confermando. Verifica il testo con il titolo corretto, la scomparsa anche dopo una rilettura e il ritorno del focus a «Nuovo evento».
    E Apri subito un altro evento. «Evento eliminato» lascia liberi i comandi. Ripeti con una risposta lenta del calendario e con una notifica di errore indipendente. L’editor non riceve una conferma tardiva e l’errore estraneo resta consultabile.
    Allora Un errore indipendente resta consultabile e nessuna conferma tardiva rientra nell’editor.

  # docs/playbook/calendario.md · CAL-E2
  @sequenza
  Scenario: JRN-002 CAL-E2 · Spedire e aggiornare un invito Google con Meet
    Dato il profilo temporaneo isolato e i dati sintetici preparati per CAL-E2 in calendario.md
    Quando Collega il calendario simulato di A. Sceglilo nel nuovo evento e inserisci titolo univoco, inizio e fine, fuso, luogo, note, `li@example.test, bob@external.test`. Imposta il primo come utente Google Calendar e il secondo come ospite esterno nel simulatore. Seleziona «Aggiungi videochiamata Google Meet» e «Avvisa → Tutti gli invitati».
    E Salva. Nel servizio simulato verifica una sola chiamata `create_event` per A, calendario scelto, orari equivalenti, indirizzi separati senza spazi superflui, `online=true`, `send_updates=all` e chiave di idempotenza non vuota. Nel simulatore di recapito verifica una sola notifica per ospite. B resta invariato.
    E Rileggi dalla griglia e dal servizio. Devono coincidere ID, revisione, link, ospiti e dati salvati. Fai rispondere un invitato nel simulatore. Sincronizza e modifica solo il titolo. Scegli «Solo invitati esterni» e salva. Verifica `update_event`, revisione attesa, `externalOnly`, nessuna riscrittura di orari o ospiti, risposta conservata e aggiornamento al solo ospite esterno.
    E Riapri, aggiungi un invitato e rimuovine un altro. Con «Nessuno» salva e verifica `send_updates=none`, elenco aggiornato, zero nuovi recapiti. Rimuovi l’ultimo ospite e verifica che «Avvisa» resti disponibile quando l’evento di partenza aveva invitati.
    E In una copia con ospiti scegli «Tutti gli invitati», premi «Elimina», annulla la conferma e verifica zero richieste. Ripeti confermando. Verifica `delete_event` una sola volta con revisione corrente e scelta di avviso, cancellazioni intercettate e assenza dell’evento alla sincronizzazione seguente. Ripeti «Solo invitati esterni» e «Nessuno».
    Allora Alla sincronizzazione successiva l’evento eliminato non ricompare. Le notifiche rispettano la scelta degli invitati.

  # docs/playbook/calendario.md · CAL-E3
  @sequenza
  Scenario: JRN-003 CAL-E3 · Entrare in Meet e ritrovare la registrazione
    Dato il profilo temporaneo isolato e i dati sintetici preparati per CAL-E3 in calendario.md
    Quando Da un evento locale con link, premi «Partecipa». Il gestore di prova riceve esattamente quell’URL, una volta, senza avviare audio. Ripeti con un evento Google, con link mancante e con apertura rifiutata. Il comando è assente senza link e l’errore visibile in caso di rifiuto.
    E Sul desktop scegli «Partecipa e registra». Per un evento locale controlla `eventId` numerico. Per Google verifica `accountId`, `googleEventId` e `eventId=null`. Il titolo e il link devono corrispondere. Una sola registrazione attiva, mai due a seguito del doppio clic.
    E Usa le due sorgenti audio sintetiche, termina la cattura e completa le prove di Riunioni. Ritrova la riunione dopo il riavvio e controlla che il riferimento sia all’evento corretto. Ripeti con autorizzazione negata, dispositivo indisponibile e registrazione già attiva. Con dispositivo indisponibile o registrazione già attiva la riunione si apre comunque. In caso di errore non deve apparire «Registrazione avviata».
    Allora La riunione si apre. Un errore non produce la conferma «Registrazione avviata».

  # docs/playbook/calendario.md · CAL-E4
  @sequenza
  Scenario: JRN-004 CAL-E4 · Bozza, concorrenza e ripresa
    Dato il profilo temporaneo isolato e i dati sintetici preparati per CAL-E4 in calendario.md
    Quando Apri una casella oraria, scrivi un titolo e un invitato. Premi Esc o ×. Cambia sezione e torna. «Riprendi la bozza» riapre tutti i valori e rimette il focus sul titolo. Ripeti con una modifica a un evento esistente.
    E Con la bozza aperta seleziona un’altra ora. Controlla lo spostamento del segnaposto senza perdita dei campi. Con un evento esistente modificato seleziona un altro evento, lo sfondo o nascondi il calendario. L’app deve richiedere prima di salvare o scartare, preservando la bozza.
    E Prova a uscire con modifiche pendenti. Torna all’editor e scegli «Scarta modifiche». Nessuna creazione né invito, originali invariati. Ripeti con «Salva» mentre il servizio risponde lentamente: il pannello si chiude subito e l’evento è già in griglia. Esc, doppio clic e cambio sezione non causano duplicati.
    E Simula quota esaurita e poi risposta persa dopo la creazione. Verifica errore nel pannello e dati intatti. Riprova la stessa creazione con la medesima chiave e verifica un solo evento. Un nuovo evento distinto usa un’altra chiave.
    E Da un secondo client simulato cambia la revisione prima di una modifica o eliminazione. Controlla l’avviso «L’evento è cambiato altrove nel frattempo», la bozza preservata e l’assenza di sovrascritture. Il pannello ha già riletto la revisione corrente: riprova e verifica il risultato. Se l’altro client ha eliminato l’evento, un avviso lo dice; il pannello si chiude solo se non ci sono modifiche da salvare.
    Allora Una cancellazione concorrente viene segnalata e le modifiche locali restano recuperabili.

  # docs/playbook/calendario.md · ACC-E1
  @sequenza
  Scenario: JRN-005 ACC-E1 · Registrazione Professional, primo accesso e recupero
    Dato il profilo temporaneo isolato e i dati sintetici preparati per ACC-E1 in calendario.md
    Quando Parti senza sessione. La scheda di accesso sta al centro della finestra a 1000×640, 1440×900 e 1600×900, e in una molto bassa si scorre fino all’ultimo pulsante. Fai fallire la verifica iniziale e ripristina il servizio. Premi «Riprova», «Crea account», leggi le condizioni, accetta e inserisci una mail di prova. Richiedi il codice, recuperalo dalla posta simulata, completa i campi e crea l’account. Una sola identità e una sola sessione.
    E Scegli «Accedi» dopo un’uscita, completa il consenso, specifica username o email, password e nome dispositivo. Al successivo avvio con sessione valida si apre la Posta. Ripeti con accesso Google simulato, saltando e poi concedendo separatamente l’accesso alla posta.
    E Esegui l’accesso su P2. Da P1 usa «Password dimenticata?» e imposta la nuova password con il codice simulato. Controlla la disconnessione degli altri dispositivi nel simulatore e il rifiuto della vecchia password. Rientra con la nuova.
    E Esegui l’uscita da Impostazioni → Calcolo (Account Qamille in Professional) e riavvia. Professional richiede nuovamente accesso. Ripeti senza rete controllando l’avviso di disconnessione locale. Nell’edizione autonoma verifica l’accesso allo spazio locale senza server.
    Allora La sessione e il recupero rispettano l’edizione scelta. Lo spazio autonomo è accessibile senza server.

  # docs/playbook/calendario.md · ACC-E2
  @sequenza
  Scenario: JRN-006 ACC-E2 · Ripristinare una sola casella · R4
    Dato il profilo temporaneo isolato e i dati sintetici preparati per ACC-E2 in calendario.md
    Quando Sincronizza. Il servizio indica `sign_in_required` per A, errore di rete per B e successo per la terza casella reale simulata. In Impostazioni → Account verifica «Account configurati», «Esempio» sul campione, «Ricollega» su A e «Sincronizzazione incompleta» su B. La riga della casella valida non dice nulla di sé. Non deve apparire «Collegato» in base al solo tipo di account.
    E Chiudi la notifica di errore, premi «Riprova» sulla sincronizzazione, ricarica la finestra e riapri la sezione. A resta da ricollegare. Verifica nel servizio `mail_sync_status` che `needs_reconnect` sia vero solo per A. Ripeti con `sign_in_expired`, un testo di errore diverso e un elenco restituito in ordine diverso.
    E In «Aggiungi account» → «Password per le app di Google» digita un indirizzo differente e chiudi la finestra. Premi «Ricollega» sulla riga A. L’accesso simulato propone A, anche dopo errore e «Riprova». Riaprendo il modulo l’indirizzo digitato è ancora lì e la password no. Annulla l’accesso e controlla che la diagnosi non cambi.
    E Completa l’accesso di A e sincronizza con esito positivo. «Ricollega» sparisce dalla riga e la casella mantiene ID, bozze e messaggi. B mantiene l’errore finché il suo servizio è indisponibile. Ripristina B e verifica che non serva un nuovo accesso.
    E Inverti A e B e ripeti con due credenziali scadute. Il nome accessibile di ogni «Ricollega» identifica la casella, una sola richiesta Google è attiva e ogni stato segue il proprio ID. Una nuova scadenza dopo il ripristino viene segnalata di nuovo.
    Allora Ogni stato segue il proprio ID e il ripristino non nasconde una scadenza successiva.

  # docs/playbook/calendario.md · ACC-E3
  @sequenza
  Scenario: JRN-007 ACC-E3 · Collegamento, replica e rimozione
    Dato il profilo temporaneo isolato e i dati sintetici preparati per ACC-E3 in calendario.md
    Quando Collega su P1 un nuovo indirizzo simulato e sincronizza la posta. Verifica che il solo consenso all’account del server non basti a trasferire la casella quando la sincronizzazione è disattivata.
    E Abilita la sincronizzazione generale e la singola casella. Sul secondo profilo verifica la stessa casella una sola volta. Interrompi la rete tra salvataggio e conferma, ripristinala e controlla l’allineamento.
    E Prepara sulla casella due bozze, di cui una programmata, una spedizione in attesa e un’azione annullabile. Dal menu della riga («Azioni per [indirizzo]») scegli «Rimuovi la casella…», controlla indirizzo e conteggi. Prova separatamente «Controlla le bozze» e «Annulla». Nessun dato cambia e annullando il focus torna al menu della riga.
    E Solo sulla copia simulata conferma «Rimuovi la casella». La riga dice «Rimozione in corso…» e il resto dell’app resta utilizzabile. Verifica rimozione locale di posta scaricata, bozze e azioni, annullamento della spedizione in attesa, nessuna cancellazione presso il fornitore e nessun effetto su B. Riapri e ricontrolla.
    E Dopo l’allineamento, su P2 prova «Tienila solo qui» e, ripartendo dalla stessa preparazione, «Rimuovi anche qui». Il primo percorso conserva una copia solo locale. Il secondo richiede conferma esplicita e rispetta la scelta. Verifica anche rifiuto del servizio e ripetizione.
    Allora La rimozione rispetta la conferma esplicita e gli altri profili conservano la scelta prevista.

  # docs/playbook/finestre.md · WIN-R7
  @sequenza
  Scenario: JRN-008 WIN-R7 · preferenza di chiusura non scrivibile
    Dato il profilo temporaneo isolato e i dati sintetici preparati per WIN-R7 in finestre.md
    Quando Aprire Impostazioni → Generali → Windows con `background.json` del solo profilo temporaneo contenente `{"close_to_tray":false,"tray_notice_shown":true}`. Leggere il valore con `close_to_tray_get` e verificare che l'interruttore sia spento.
    E Rendere quel file di prova di sola lettura. Premere Spazio su «Chiudendo la finestra, Qamille resta nell’area di notifica». Attendere il completamento del comando, senza chiudere l'avviso. Attendersi un errore di salvataggio, comando rifiutato con codice `storage`, interruttore nuovamente utilizzabile e spento, lettura in memoria falsa e file identico.
    E Chiudere con la X senza bozze aperte e riavviare sullo stesso profilo. La X deve aver terminato il processo. La preferenza è ancora spenta. Ripristinare sempre i permessi iniziali del file temporaneo, anche se la prova fallisce.
    E Attivare con Spazio e controllare che l'errore scompaia. Verificare valore vero nel comando e nel file, con le altre proprietà preservate. La X deve ora nascondere la finestra. Ripristinare, uscire con Esci e riaprire. La preferenza deve risultare attiva. Spegnerla, chiudere con X e riaprire ancora con lo stesso profilo. Verificare interruttore spento, comando e file su falso. La X termina il nuovo processo.
    E Ripetere in direzione inversa, con il mouse e con il salvataggio in ritardo. Durante la scrittura non deve partire una seconda modifica. Provare anche la prima chiusura con file bloccato e «Esci, e d'ora in poi chiudi Qamille». Segnalare il fallimento della preferenza e rispettare comunque l'uscita richiesta.
    Allora Il fallimento del salvataggio viene mostrato, la preferenza rimane invariata e la richiesta di uscita viene rispettata.

  # docs/playbook/posta.md · P-E1
  @sequenza
  Scenario: JRN-009 P-E1 · Dalla ricezione alla risposta letta dal destinatario
    Dato il profilo temporaneo isolato e i dati sintetici preparati per P-E1 in posta.md
    Quando Nel simulatore consegna a Work una mail di Anna, in copia Luca e un alias di Work, con il TXT e il PDF. Sincronizza due volte. Verifica un solo messaggio, il contatore aumentato di uno e nessuna copia in Personal.
    E Cercala per mittente, aprila e confronta intestazioni, corpo, data e allegati. Il contatore scende una sola volta. Apri un’altra riga mentre la prima è lenta, verifica che l’ultima risposta visibile sia quella scelta.
    E Riapri la mail, leggi la terza pagina del PDF, salva il TXT e confronta i byte. Premi Rispondi a tutti. Controlla Anna in A, Luca in copia, assenza dei propri alias e di destinatari duplicati. Verifica citazione, firma e assenza di allegati copiati automaticamente.
    E Scrivi «Ricevuto € 15», aggiungi l’immagine e premi Invia. Premi Annulla entro la scadenza, controlla il contenuto della bozza ripristinata e zero consegne. Invia di nuovo e attendi la conferma.
    E Confronta la copia in Inviati e quella ricevuta dal simulatore, inclusi riferimento alla conversazione, MIME e immagine. Aggiorna e riavvia. Devono esserci una sola consegna, un solo inviato e nessuna bozza residua. Su Sample verifica solo gli effetti locali.
    Allora Una sola consegna al simulatore, un solo inviato e nessuna bozza residua. Su Sample si valutano solo gli effetti locali.

  # docs/playbook/posta.md · P-E2
  @sequenza
  Scenario: JRN-010 P-E2 · Nuova mail con allegati e ripresa dopo interruzione
    Dato il profilo temporaneo isolato e i dati sintetici preparati per P-E2 in posta.md
    Quando Da Nuovo messaggio scegli Personal e un alias configurato. Compila A, Cc e Ccn con indirizzi distinti di prova. Usa oggetto con accenti, paragrafo, elenco, testo in grassetto e firma.
    E Seleziona TXT e PDF da Allega file. Trascina due mail spuntate come EML e ripeti il trascinamento. Conta quattro file. Verifica che il corpo resti intatto e che Firma e Rimuovi rispondano subito. Togli solo il TXT.
    E Riduci, apri una seconda bozza, torna alla prima e usa Salva e chiudi. Riapri da Bozze. Modifica il PDF originale su disco e chiudi l’app subito dopo un’ultima modifica al corpo. Al riavvio controlla una sola bozza con l’ultima modifica e tre allegati, incluso il PDF originale importato.
    E Invia in assenza di rete simulata e lascia scadere il tempo per annullare. L’invio aspetta in cima alla pagina, con il motivo, i secondi e «Rinuncia». Ripristina la rete senza premere nulla. Il messaggio parte da solo, una volta sola. In una seconda prova fai perdere la conferma dopo l’accettazione e controlla che non parta una seconda consegna automatica incerta. L’avviso si intitola «Invio da verificare», con qualunque casella: password per app, PEC o accesso Google. Un rifiuto del server dice invece «Impossibile confermare». Finché l’avviso è aperto la bozza non si modifica né si elimina. Chiudilo: la bozza si può di nuovo modificare, eliminare o inviare, e nulla parte da sé.
    E Apri l’inviato e il messaggio nel ricevitore simulato. Confronta alias, testo, HTML, firma, byte del PDF e intestazioni di entrambi gli EML. Il destinatario in Ccn riceve la mail senza comparire nelle intestazioni visibili ad A e Cc. La seconda bozza è invariata.
    Allora Il destinatario in Ccn riceve il messaggio senza apparire ad A o Cc. La seconda bozza è invariata.

  # docs/playbook/posta.md · P-E3
  @sequenza
  Scenario: JRN-011 P-E3 · Lettura, ricerca, gruppi e annullamento
    Dato il profilo temporaneo isolato e i dati sintetici preparati per P-E3 in posta.md
    Quando Apri una riga della seconda pagina. Alterna Rubrica, Calendario, Riunioni, Assistente e Posta cinque volte, una volta con lista sospesa. Verifica cartella, account, lettore e assenza di «0 messaggi» durante il caricamento. Ripeti dopo aver segnato non letto da un secondo client e dopo aver spostato la mail. Un rientro non cambia il flag e non mostra un messaggio uscito dalla vista.
    E Cerca «proposal», ordina e apri il risultato. Esci e rientra da Posta. Verifica query e scelta. Cambia account e cartella esplicitamente con un’altra lettura in corso. Controlla che la vecchia risposta non compaia mai nella nuova casella.
    E In Da fare prepara una riga con data e due senza data, chiudi Un giorno e seleziona tutte. Attendi tre selezionate di cui due nascoste. Apri il gruppo e rimuovi una spunta. Restano due selezionate e zero nascoste. Annulla la selezione.
    E In Posta in arrivo seleziona due oggetti univoci e archiviali. Attendi un solo avviso «Archiviato» che dice «2 messaggi». Premi il suo Annulla, senza spostare avvisi o forzare clic. Verifica l’identità delle due mail tornate.
    E Ripeti lasciando scadere il tempo solo per una. Al riavvio conta una mail ripristinata e una archiviata. Ripeti col simulatore che respinge la seconda operazione. L’errore identifica la mail interessata e non altera la prima.
    Allora Dopo il rifiuto della seconda operazione l’errore identifica la mail interessata e non altera la prima.

  # docs/playbook/posta.md · P-E4
  @sequenza
  Scenario: JRN-012 P-E4 · Apertura, salvataggio e inoltro di allegati
    Dato il profilo temporaneo isolato e i dati sintetici preparati per P-E4 in posta.md
    Quando Apri in sequenza il TXT, l’immagine, il PDF e il documento. Verifica che il titolo e il contenuto cambino insieme. Alterna Pagine e Testo. Su PDF vai alla fine, torna indietro, cambia zoom e ricarica.
    E Apri l’EML e, al suo interno, l’allegato. Torna indietro fino al messaggio originale. Verifica fonte, mittente, intestazioni e focus a ciascun livello.
    E Apri il file corrotto, prova Riprova e Mostra il testo estratto quando disponibile. Cambia messaggio durante il caricamento. Il vecchio file non deve riapparire.
    E Annulla il salvataggio, riprova in una directory temporanea, gestisci un nome già esistente e confronta impronta e dimensione. Verifica che un errore di scrittura non dia conferme di successo.
    E Inoltra a un destinatario simulato. Gli allegati dell’originale sono già nella bozza: togline uno, invia e riapri gli altri lato destinatario. Confronta le impronte finali con gli originali. Verifica che l’allegato tolto non sia partito.
    Allora Le impronte coincidono con gli originali e l’allegato rimosso non è stato inviato.

  # docs/playbook/posta.md · P-E5
  @consenso @once @apart
  Scenario: JRN-013 P-E5 · Casella PEC, dal collegamento alla ricevuta di consegna
    Dato il consenso esplicito per le due caselle PEC di prova dedicate a mittente e destinatario, senza credenziali nelle evidenze
    Quando In Impostazioni, Account, premi Aggiungi account, scegli Posta certificata (PEC) e poi il gestore. Prova prima una password sbagliata. L'errore dice che il gestore l'ha rifiutata e non compare nessuna casella. Con quella giusta la casella compare e scarica la posta.
    E Apri una PEC ricevuta. Mittente, oggetto e allegati sono quelli di chi ha scritto, non del gestore. Esportala come EML e apri il file con un altro programma. Dentro ci sono la busta, `daticert.xml` e `postacert.eml`.
    E Scrivi una PEC all'altra casella, con un PDF. Il pulsante dice Invia PEC e Ccn non c'è. Dopo l'invio lo stato passa da Nessuna ricevuta ad Accettata e poi a Consegnata. Nella webmail del gestore il messaggio è una sola volta in Inviata.
    E Scrivi a due destinatari, di cui uno con un indirizzo PEC inesistente. Lo stato è diverso per ciascuno. Apri una ricevuta. Rispondi è disattivato.
    E Dalla webmail elimina un messaggio già scaricato e aggiorna. In Qamille resta. Sposta un altro messaggio nel Cestino da Qamille e controlla nella webmail che sia nel Cestino, non eliminato.
    E Cambia la password dal sito del gestore. Qamille chiede di ricollegare la casella e non insiste con quella vecchia, neppure se lo riavvii o provi a inviare. Ricollega con la nuova. La posta di prima è ancora lì, senza doppioni.
    Allora Le ricevute riguardano il messaggio corretto e dopo il ricollegamento la posta precedente è integra e senza doppioni.

  # docs/playbook/rubrica.md · RUB-E1
  @sequenza
  Scenario: JRN-014 RUB-E1 · Dalla posta alla rubrica e ritorno
    Dato il profilo temporaneo isolato e i dati sintetici preparati per RUB-E1 in rubrica.md
    Quando Apri una mail del mittente di prova. Usa «Aggiungi ai contatti», verifica nome e indirizzo proposti, scegli la rubrica locale, aggiungi telefono, azienda e note. Premi «Salva» due volte rapidamente. Deve apparire una sola scheda.
    E Trovala per telefono, apri «Modifica», cambia nome e aggiungi una seconda email con etichetta. Salva, cambia sezione, riapri e verifica entrambe le email, il nome e gli altri dati invariati.
    E Premi «Scrivi». Controlla il destinatario nella bozza, rimuovilo, cerca di nuovo il contatto e scegli l’altro indirizzo. Ripeti in Cc e Ccn. Spedisci al solo simulatore e verifica che riceva una copia con i destinatari previsti.
    E Esporta la rubrica locale, importa il file in un secondo profilo vuoto e confronta i campi. Elimina la sola copia importata e controlla che la scheda iniziale sia intatta.
    Allora Dopo la rimozione della sola copia importata la scheda iniziale è intatta.

  # docs/playbook/rubrica.md · RUB-E2
  @sequenza
  Scenario: JRN-015 RUB-E2 · Duplicati, conflitto e ripristino
    Dato il profilo temporaneo isolato e i dati sintetici preparati per RUB-E2 in rubrica.md
    Quando Crea su A e B due schede della stessa persona con dati diversi. Concedi lettura e scrittura soltanto ad A. Aggiorna, apri «Duplicati» e confronta le origini.
    E Scegli «Unisci…», verifica le modifiche previste per ogni rubrica e nega la scrittura su B. Nessuna modifica deve raggiungere B senza permesso. Riapri, concedi e scegli una destinazione.
    E Conferma l’unione sulle copie di prova, ricarica e confronta le origini con l’anteprima. Premi «Annulla unione». Verifica valori originali, copie ripristinate e segnalazione del duplicato.
    E Modifica lo stesso campo su A e nel client mentre è offline. Ripristina la rete. Risolvi il conflitto prima con «Tieni la mia» e su una seconda copia con «Tieni quella di Google». Rileggi localmente e dal simulatore, controllando che B resti invariata.
    Allora Le letture locali e del simulatore rispettano la soluzione del conflitto e B rimane invariata.

  # docs/playbook/rubrica.md · AI-E1
  @sequenza
  Scenario: JRN-016 AI-E1 · Dalla domanda alla prova nella posta
    Dato il profilo temporaneo isolato e i dati sintetici preparati per AI-E1 in rubrica.md
    Quando Usa l’assistente simulato con una risposta nota che cita messaggio Q4, PDF e un punto della trascrizione. Scegli «Quali fatture ho ricevuto?», modifica la domanda e premi «Invia». Verifica una sola richiesta, stato d’attesa, risposta e fonti coerenti.
    E Apri «Fonti», seleziona il PDF, verifica nome, contenuto e messaggio associato. Scegli «Email di origine» e confronta mittente, destinatari, data e corpo con il campione. Riaprendo la stessa fonte deve tornare in primo piano la scheda esistente.
    E Torna a Chat, poni una domanda successiva e apri la fonte della riunione. Verifica riunione e istante indicato nella trascrizione. Ripeti con fonte mancante o accesso negato. Non deve apparire il contenuto della fonte precedente.
    Allora Le fonti corrispondono alla risposta e una fonte mancante o negata non espone il contenuto precedente.

  # docs/playbook/rubrica.md · ATT-E1
  @sequenza
  Scenario: JRN-017 ATT-E1 · Dall’azione all’esito in cronologia
    Dato il profilo temporaneo isolato e i dati sintetici preparati per ATT-E1 in rubrica.md
    Quando Avvia la sincronizzazione simulata di due caselle. Fai fallire A e completa B. Apri «Attività in corso» e controlla account, operazione e avanzamento. Ripristina A e premi «Riprova». Nessun indicatore bloccato dopo la conclusione.
    E Archivia una mail e annulla. Apri «Cronologia delle attività» e poi «Vedi tutta l’attività». Trova la riga dell’azione annullata e l’errore di A. Verifica ordine temporale e appartenenza alle caselle.
    E Cambia filtro, carica la seconda pagina, torna in Posta e riapri la cronologia. Sul desktop riavvia sullo stesso profilo. Le operazioni concluse non devono riapparire come attive.
    Allora Dopo il riavvio nessuna operazione conclusa ricompare come attiva.

  # docs/playbook/riunioni.md · RIU-01
  @sequenza @apart
  Schema dello scenario: RIU-01 Dall’invito al verbale tramite <ingresso>
    Dato un evento nuovo con invitati di prova, microfono e uscita virtuali, link intercettati e servizi simulati
    Quando In Calendario crea l’evento Google. Inserisci titolo, orari e invitati. Seleziona Aggiungi videochiamata Google Meet, Avvisa → Tutti gli invitati, salva. Riapri e sposta di cinque minuti.
    Allora Il simulatore riceve una creazione e un aggiornamento con lo stesso ID. Ogni invitato riceve nel simulatore un invito e la modifica, con link e orari corretti. Nessun doppione.
    Quando Attiva Conserva l’audio, imposta i due dispositivi, salva. Sincronizza la copia locale dell’evento e apri Riunioni.
    Allora In Prossime verifica orario aggiornato, Google Meet e due partecipanti. Identifica la riga usando l’orario e l’ID, anche col titolo duplicato.
    Quando avvio la registrazione da <ingresso> per lo stesso evento
    Allora Per ciascuna prova il simulatore riceve il solo link previsto. Parte una registrazione, collegata all’evento giusto. L’indicatore compare anche in Posta. La registrazione sostituisce la riga del suo evento.
    Quando In Posta usa Apri Meeting. Registra 15 s, premi Pausa, attendi 10 s, premi Riprendi, registra altri 15 s, premi Termina.
    Allora Contatore e livelli rispecchiano le due sorgenti. In pausa i livelli scendono a zero e il tempo si ferma. Alla fine scompare l’indicatore, resta una registrazione di circa 30 s. Nessun secondo avvio.
    Quando Senza altri comandi osserva In elaborazione. Apri Trascrizione mentre la sintesi è ancora in corso, torna in Sintesi.
    Allora Una trascrizione e una sintesi, nell’ordine, con ID collegati. Il testo è leggibile prima del termine della sintesi. La riga passa in Passate. Verifica testo, tempi, decisione e incarichi rispetto ai dati preparati.
    Quando Premi Ascolta la registrazione, avvia il lettore e salta al secondo passaggio dalla trascrizione.
    Allora Si sentono entrambe le sorgenti e la ripresa, mai «escludi». Tempo, cursore e passaggio evidenziato coincidono. Confronta anche i campioni nelle posizioni attese.
    Quando Spunta un’azione. Copia la sintesi. Apri Nuovo messaggio, incolla e allega il verbale esportato in RIU-08. Invia solo a due destinatari del simulatore e attendi la fine del periodo di annullamento.
    Allora Una sola mail in Inviati. Il simulatore riceve il testo atteso e un file identico all’esportazione. Nessun allegato audio automatico. Apri la mail ricevuta e confronta di nuovo nome, contenuto e dimensione del file.
    Quando Esci, riapri lo stesso archivio Windows, cerca «quarzo», seleziona il risultato e riapri Sintesi.
    Allora Stessi ID di riunione e testo, stesso segmento, azione ancora spuntata, audio ancora disponibile. Nessun altro invio, invito, lavoro o addebito simulato.
    Esempi:
      | ingresso |
      | Partecipa e registra nella riga di Riunioni |
      | dettaglio in Calendario |
      | Entra e registra nel promemoria |
