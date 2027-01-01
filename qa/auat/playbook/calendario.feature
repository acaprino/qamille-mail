# language: it
@manual
Funzionalità: Qamille · Calendario e account

  # docs/playbook/calendario.md · CAL-R1
  Scenario: QCA-001 CAL-R1 · Crea «Invitation QA» con Meet e due ospiti
    Dato un profilo di prova isolato con i dati e i servizi di «CAL-E4 · Varianti automatiche con risposta persa»
    Quando Crea «Invitation QA» con Meet e due ospiti. Trattieni la risposta dopo la creazione, fai doppio clic su «Salva» e premi Esc.
    Allora Una sola richiesta. Il pannello si chiude subito, l’evento è in griglia e si può aprirne un altro. «Evento salvato» solo dopo la risposta. Chiudere la finestra aspetta la risposta.

  # docs/playbook/calendario.md · CAL-R2
  Scenario: QCA-002 CAL-R2 · Interrompi la risposta
    Dato un profilo di prova isolato con i dati e i servizi di «CAL-E4 · Varianti automatiche con risposta persa»
    Quando Interrompi la risposta. Modifica gli ospiti e riprova. Ripeti mentre scrivi un altro evento, con «Riapri l’evento» nell’avviso. Prova un ospite dall’indirizzo incompleto e un calendario condiviso in sola lettura.
    Allora Il pannello torna da solo con l’errore, titolo, calendario, ospiti e opzione Meet. Se un altro evento è aperto resta quello, e l’avviso offre «Riapri l’evento». Se il servizio ha già creato l’evento, la stessa chiave con dati diversi genera conflitto: i nuovi valori restano correggibili, senza altri inviti. Se invece il servizio aveva rifiutato la creazione o non l’ha mai ricevuta, l’evento corretto viene salvato. Il motivo è in italiano e dice che cosa correggere, mai la frase inglese di Google.

  # docs/playbook/calendario.md · CAL-R3
  Scenario: QCA-003 CAL-R3 · Ripristina gli ospiti originali e riprova
    Dato un profilo di prova isolato con i dati e i servizi di «CAL-E4 · Varianti automatiche con risposta persa»
    Quando Ripristina gli ospiti originali e riprova. Confronta la richiesta con quella iniziale e con una creazione distinta.
    Allora Stessi dati e chiave per il tentativo originale, chiavi diverse fra bozze. Un solo evento in griglia, una sola conferma e una sola consegna simulata per ospite alla creazione.

  # docs/playbook/calendario.md · CAL-R4
  Scenario: QCA-004 CAL-R4 · Fai fallire una modifica del titolo con «Solo invitati esterni»
    Dato un profilo di prova isolato con i dati e i servizi di «CAL-E4 · Varianti automatiche con risposta persa»
    Quando Fai fallire una modifica del titolo con «Solo invitati esterni». Riprova e annulla la prima conferma di eliminazione con «Nessuno».
    Allora Titolo e scelta di avviso restano nel modulo. Il servizio mantiene l’originale fino al successo. Stessa revisione nei due tentativi, nessun invio della lista ospiti invariata. Zero cancellazioni fino alla conferma esplicita, poi una sola sulla nuova revisione.

  # docs/playbook/calendario.md · CAL-R5
  Scenario: QCA-005 CAL-R5 · Autorizza A e fai fallire a turno l’elenco, il consenso per A e la prima sincronizzazione
    Dato un profilo di prova isolato con i dati e i servizi di «CAL-E4 · Varianti automatiche con risposta persa»
    Quando Autorizza A e fai fallire a turno l’elenco, il consenso per A e la prima sincronizzazione. Completa poi tutti e tre i passaggi.
    Allora Messaggio coerente con il passaggio fallito. Nessuna falsa conferma. «Google Calendar collegato» compare una sola volta, dopo avere letto e sincronizzato i calendari di A.

  # docs/playbook/calendario.md · CAL-R6
  Scenario: QCA-006 CAL-R6 · Trattieni insieme la lettura delle caselle e dei calendari
    Dato un profilo di prova isolato con i dati e i servizi di «CAL-E4 · Varianti automatiche con risposta persa»
    Quando Trattieni insieme la lettura delle caselle e dei calendari. Esci dalla vista, riaprila e fai terminare prima le nuove richieste, poi le vecchie con indirizzo e stato differenti.
    Allora Barra laterale, nome della casella e azione di accesso restano quelli della visita attuale. Le risposte precedenti non cambiano la selezione.

  # docs/playbook/calendario.md · CAL-R7
  Scenario: QCA-007 CAL-R7 · Prepara una bozza su Google con invitati e Meet
    Dato un profilo di prova isolato con i dati e i servizi di «CAL-E4 · Varianti automatiche con risposta persa»
    Quando Prepara una bozza su Google con invitati e Meet. Premi Esc, rendi indisponibile la destinazione e riapri dal segnaposto nella griglia. Prova anche Invio sul titolo.
    Allora Titolo a fuoco e invitati intatti. «Salva» disabilitato, nessuna creazione e richiesta esplicita di scegliere il calendario anche se rimane solo quello locale.

  # docs/playbook/calendario.md · CAL-R8
  Scenario: QCA-008 CAL-R8 · Seleziona esplicitamente «questo computer» sulla bozza di CAL-R7 e salva
    Dato un profilo di prova isolato con i dati e i servizi di «CAL-E4 · Varianti automatiche con risposta persa»
    Quando Seleziona esplicitamente «questo computer» sulla bozza di CAL-R7 e salva. Ripeti passando da Google al locale senza revoca.
    Allora Meet non è più proposto. Una sola creazione in locale, senza richiesta di videochiamata, riferimento all’account Google o spedizione di inviti.

  # docs/playbook/calendario.md · CAL-01
  Scenario: CAL-01 Apri «Calendario» dalla barra e dalla palette, poi «Giorno», «Settimana» e «Mese» singolarmente
    Dato un profilo di prova isolato con i dati e i servizi di «Comandi del calendario»
    Quando Apri «Calendario» dalla barra e dalla palette, poi «Giorno», «Settimana» e «Mese» singolarmente.
    Allora Un giorno, sette giorni e griglia del mese. Oggi e ora locale sono evidenziati dove pertinenti. L’ultima vista riappare dopo riapertura.

  # docs/playbook/calendario.md · CAL-02
  Scenario: CAL-02 In ogni vista premi le due frecce, che si chiamano come la vista («Giorno successivo»,…
    Dato un profilo di prova isolato con i dati e i servizi di «Comandi del calendario»
    Quando In ogni vista premi le due frecce, che si chiamano come la vista («Giorno successivo», «Settimana successiva», «Mese successivo» e i contrari), e «Oggi». Ripeti a fine mese, anno e a febbraio bisestile.
    Allora Titolo, date e intervallo letto avanzano nella stessa unità. «Oggi» torna alla data del profilo senza duplicati ed è spento quando quella data è già sullo schermo.

  # docs/playbook/calendario.md · CAL-03
  Scenario: CAL-03 In Mese apri il numero di un giorno (il suo nome per chi legge lo schermo dice anche quanti…
    Dato un profilo di prova isolato con i dati e i servizi di «Comandi del calendario»
    Quando In Mese apri il numero di un giorno (il suo nome per chi legge lo schermo dice anche quanti eventi ha), un evento e l’indicazione degli eventi in eccesso. Prova giorni con più eventi sovrapposti.
    Allora Il numero porta al giorno scelto. Ogni evento è raggiungibile, anche quelli oltre lo spazio disponibile.

  # docs/playbook/calendario.md · CAL-04
  Scenario: CAL-04 Scegli un’ora libera, un intervallo col trascinamento ove disponibile, una barra di giornata…
    Dato un profilo di prova isolato con i dati e i servizi di «Comandi del calendario»
    Quando Scegli un’ora libera, un intervallo col trascinamento ove disponibile, una barra di giornata intera e un evento sovrapposto.
    Allora L’editor corrisponde alla data e all’elemento scelti. Il più della fascia «Tutto il giorno» apre un evento di tutto il giorno; in Mese un giorno propone le nove. Le barre non impediscono clic su ore libere.

  # docs/playbook/calendario.md · CAL-05
  Scenario: CAL-05 Premi «Tutti i calendari» due volte e commuta singolarmente locale, principale, secondario e…
    Dato un profilo di prova isolato con i dati e i servizi di «Comandi del calendario»
    Quando Premi «Tutti i calendari» due volte e commuta singolarmente locale, principale, secondario e sola lettura. Riapri.
    Allora Selezioni, colori e contenuti restano coerenti. Nessuna cancellazione. L’interruttore globale riflette la selezione effettiva.

  # docs/playbook/calendario.md · CAL-06
  Scenario: CAL-06 Nascondi un calendario, sceglilo come destinazione di una creazione e salva
    Dato un profilo di prova isolato con i dati e i servizi di «Comandi del calendario»
    Quando Nascondi un calendario, sceglilo come destinazione di una creazione e salva. Prova anche con tutti i calendari nascosti.
    Allora Sono disponibili soltanto destinazioni scrivibili. L’evento salvato e il suo calendario diventano visibili.

  # docs/playbook/calendario.md · CAL-07
  Scenario: CAL-07 Senza account premi «Aggiungi account»
    Dato un profilo di prova isolato con i dati e i servizi di «Comandi del calendario»
    Quando Senza account premi «Aggiungi account». Con accesso scaduto premi «Apri impostazioni account».
    Allora Entrambi portano alla sezione Account corretta. Dopo il collegamento la casella giusta compare nel calendario.

  # docs/playbook/calendario.md · CAL-08
  Scenario: CAL-08 Collega un account da «Aggiungi account» con tutte le caselle spuntate e apri Calendario e…
    Dato un profilo di prova isolato con i dati e i servizi di «Comandi del calendario»
    Quando Collega un account da «Aggiungi account» con tutte le caselle spuntate e apri Calendario e Rubrica. Poi, con un account a cui hai lasciato solo la posta, premi «Collega Google Calendar», «Copia il link di Google», poi «Collegamento…» per annullare. Ripeti con clipboard negata, permesso negato e consenso concesso.
    Allora Con tutte le caselle un solo accesso basta: calendari e contatti ci sono già. Per l’altro account link temporaneo solo nella clipboard di prova, annullamento senza errore, problemi leggibili e calendari caricati solo con consenso, anche se nel frattempo si è passati a un’altra sezione.

  # docs/playbook/calendario.md · CAL-08a
  Scenario: QCA-017 CAL-08a · Su un secondo computer entra con l’account Qamille e lascia arrivare una casella collegata…
    Dato un profilo di prova isolato con i dati e i servizi di «Comandi del calendario»
    Quando Su un secondo computer entra con l’account Qamille e lascia arrivare una casella collegata altrove con tutti i permessi. Apri Calendario e Rubrica senza premere altro. Ripeti con una casella che aveva dato solo la posta.
    Allora Calendari, promemoria e contatti della prima ci sono senza un altro accesso. La seconda mostra «Collega Google Calendar» e il consenso della rubrica.

  # docs/playbook/calendario.md · CAL-08b
  Scenario: QCA-018 CAL-08b · Con eventi di Google già sincronizzati togli a Qamille il permesso dalla pagina dell’account…
    Dato un profilo di prova isolato con i dati e i servizi di «Comandi del calendario»
    Quando Con eventi di Google già sincronizzati togli a Qamille il permesso dalla pagina dell’account Google. Cambia settimana, poi riavvia e riapri il calendario. Prova a creare un evento e infine premi «Ricollega Google Calendar».
    Allora Gli appuntamenti dell’ultima sincronizzazione restano, anche dopo il riavvio, sotto l’avviso «Manca l’accesso a Google Calendar». I calendari dell’account sono in sola lettura e non si propongono per un evento nuovo. La riga «Ricollega Google Calendar» sta sopra i calendari. Cambiare settimana non porta altri avvisi. Dopo l’accesso l’avviso sparisce e si torna a scrivere.

  # docs/playbook/calendario.md · CAL-09
  Scenario: CAL-09 Simula errore dell’elenco per A e poi errore generale
    Dato un profilo di prova isolato con i dati e i servizi di «Comandi del calendario»
    Quando Simula errore dell’elenco per A e poi errore generale. Premi «Riprova» in ciascun caso.
    Allora I calendari validi restano consultabili. La nuova lettura ripristina la sorgente giusta, senza più avvisi obsoleti.

  # docs/playbook/calendario.md · CAL-10
  Scenario: CAL-10 Nascondi B, premi due volte «Sincronizza i calendari visibili», fai fallire una sola…
    Dato un profilo di prova isolato con i dati e i servizi di «Comandi del calendario»
    Quando Nascondi B, premi due volte «Sincronizza i calendari visibili», fai fallire una sola sorgente e riprova.
    Allora Solo sorgenti Google visibili nella richiesta manuale, niente sovrapposizioni. Cache preservata per quella guasta, altre aggiornate. Orario aggiornato dopo un successo. Se Google non risponde restano gli appuntamenti dell’ultima sincronizzazione, con l’avviso «Google Calendar non risponde». Ciò che cambia su Google arriva da sé entro circa un minuto a calendario aperto.

  # docs/playbook/calendario.md · CAL-11
  Scenario: CAL-11 Passa rapidamente tra settimane mentre la richiesta più vecchia termina per ultima
    Dato un profilo di prova isolato con i dati e i servizi di «Comandi del calendario»
    Quando Passa rapidamente tra settimane mentre la richiesta più vecchia termina per ultima. Ripeti con più pagine di risultati.
    Allora Rimane la settimana selezionata. Tutte le pagine pertinenti sono visibili una sola volta.

  # docs/playbook/calendario.md · CAL-12
  Scenario: CAL-12 Apri un evento in sola lettura
    Dato un profilo di prova isolato con i dati e i servizi di «Comandi del calendario»
    Quando Apri un evento in sola lettura. Prova campo titolo, luogo, orari, «Chiudi» e ×.
    Allora Campi bloccati, nessun «Salva» o «Elimina», nessuna mutazione. «Partecipa» resta disponibile. Focus restituito alla voce d’origine.

  # docs/playbook/calendario.md · CAL-13
  Scenario: CAL-13 Apri «Nuovo evento», lascia vuoto «Titolo», poi inserisci testo accentato, emoji e un titolo…
    Dato un profilo di prova isolato con i dati e i servizi di «Comandi del calendario»
    Quando Apri «Nuovo evento», lascia vuoto «Titolo», poi inserisci testo accentato, emoji e un titolo lungo.
    Allora Senza titolo il salvataggio è bloccato. Titolo valido visibile nel segnaposto e conservato integralmente dopo la rilettura.

  # docs/playbook/calendario.md · CAL-14
  Scenario: CAL-14 Modifica data e ora d’inizio e fine da tastiera e calendario
    Dato un profilo di prova isolato con i dati e i servizi di «Comandi del calendario»
    Quando Modifica data e ora d’inizio e fine da tastiera e calendario. Porta fine a inizio e poi prima. Ripristina la durata.
    Allora Spostare l’inizio conserva la durata. Durata nulla o negativa mostra «La fine deve essere dopo l’inizio» e blocca «Salva».

  # docs/playbook/calendario.md · CAL-15
  Scenario: CAL-15 Sul desktop attiva e disattiva «Tutto il giorno»
    Dato un profilo di prova isolato con i dati e i servizi di «Comandi del calendario»
    Quando Sul desktop attiva e disattiva «Tutto il giorno». Salva un giorno e poi tre giorni, anche a cavallo di mese.
    Allora Date inclusive nell’interfaccia, fine esclusiva nel servizio. Nessun giorno perso o aggiunto alla riapertura. Spegnerlo prima di salvare riporta gli orari di prima.

  # docs/playbook/calendario.md · CAL-16
  Scenario: CAL-16 Prova un appuntamento oltre mezzanotte, ora legale e ora solare
    Dato un profilo di prova isolato con i dati e i servizi di «Comandi del calendario»
    Quando Prova un appuntamento oltre mezzanotte, ora legale e ora solare. Cambia fuso e formato regionale.
    Allora L’istante resta coerente fra griglia e servizio, le giornate intere conservano la data. Un orario inesistente non produce un invito silenziosamente spostato.

  # docs/playbook/calendario.md · CAL-17
  Scenario: CAL-17 Riempi e svuota singolarmente «Luogo», «Invitati», «Meeting» locale, «Note»
    Dato un profilo di prova isolato con i dati e i servizi di «Comandi del calendario»
    Quando Riempi e svuota singolarmente «Luogo», «Invitati», «Meeting» locale, «Note». Prova URL non valido, indirizzi separati da virgola, punto e virgola, spazio o a capo, e rimozione dell’ultimo indirizzo.
    Allora Dati riletti identici a quelli accettati. Nessun invio per errore di validazione. Note multilinea integre; quelle scritte in HTML su Google si leggono come testo. Un link rimosso non offre più «Partecipa». Nella griglia il luogo si legge anche sugli eventi brevi e di tutto il giorno, quando c’è posto. Sul calendario locale, con almeno un invitato, un avviso dice che nessuno riceverà un invito.

  # docs/playbook/calendario.md · CAL-18
  Scenario: CAL-18 Prova «Ripeti» su Google con nessuna ripetizione, giornaliera, feriale, settimanale,…
    Dato un profilo di prova isolato con i dati e i servizi di «Comandi del calendario»
    Quando Prova «Ripeti» su Google con nessuna ripetizione, giornaliera, feriale, settimanale, mensile, annuale. Apri anche una regola personalizzata esistente.
    Allora Ricorrenze e giorni attesi. Gli eventi locali non mostrano «Ripeti». Modificare solo il titolo non cancella la regola esistente. Su una serie esistente «Ripeti» compare con «Tutta la serie» e cambiandolo restano le date escluse.

  # docs/playbook/calendario.md · CAL-19
  Scenario: CAL-19 Su tre copie di una serie scegli «Applica a» → «Solo questo evento», «Questo e i…
    Dato un profilo di prova isolato con i dati e i servizi di «Comandi del calendario»
    Quando Su tre copie di una serie scegli «Applica a» → «Solo questo evento», «Questo e i successivi», «Tutta la serie». Cambia titolo e orario, poi ripeti l’eliminazione per ciascun ambito.
    Allora Verifica tutte le occorrenze prima, durante e dopo la data scelta. Conferma coerente con l’ambito, versioni corrette, nessuna modifica alle altre serie.

  # docs/playbook/calendario.md · CAL-20
  Scenario: CAL-20 Rallenta o rifiuta la lettura del caposerie
    Dato un profilo di prova isolato con i dati e i servizi di «Comandi del calendario»
    Quando Rallenta o rifiuta la lettura del caposerie. Cambia ambito mentre la richiesta è in corso. Ripeti con versione obsoleta.
    Allora Salvataggio ed eliminazione bloccati quando manca la revisione della serie. Risposte tardive ignorate. Dopo nuova lettura le operazioni tornano possibili.

  # docs/playbook/calendario.md · CAL-21
  Scenario: CAL-21 Apri con Tab e Invio un evento e poi un altro
    Dato un profilo di prova isolato con i dati e i servizi di «Comandi del calendario»
    Quando Apri con Tab e Invio un evento e poi un altro. Premi Esc. Ripeti creando da «Nuovo evento», salvando e cancellando l’evento.
    Allora Il focus torna all’ultimo elemento aperto oppure a «Nuovo evento» dopo la cancellazione. Non si perde sul corpo della pagina.

  # docs/playbook/calendario.md · CAL-22
  Scenario: CAL-22 Apri un invito di un altro organizzatore, singolo e in una serie, anche di mezz’ora e con un…
    Dato un profilo di prova isolato con i dati e i servizi di «Comandi del calendario»
    Quando Apri un invito di un altro organizzatore, singolo e in una serie, anche di mezz’ora e con un luogo. Guardalo in Giorno, Settimana e Mese. Rispondi «Sì», «Forse», «No», passa il puntatore sul titolo, poi eliminalo.
    Allora Il pannello dice chi organizza, i campi sono bloccati e «Salva» manca; «Elimina» e «Partecipa» restano. La risposta parte subito, con la revisione corrente e l’ambito scelto. Accanto al titolo c’è un segno diverso per ogni risposta: clessidra per «Da confermare», punto interrogativo per «Forse», croce e titolo barrato per «Rifiutato»; dopo «Sì» nessun segno. In Giorno e negli eventi lunghi la parola è scritta prima del luogo; dove non c’è posto si legge passando il puntatore sul titolo e con lo screen reader, una volta sola. I segni si distinguono anche con il contrasto elevato di Windows.

  # docs/playbook/calendario.md · CAL-23
  Scenario: CAL-23 Con la scheda di un evento aperta fai comparire una conferma, un errore e un annullamento…
    Dato un profilo di prova isolato con i dati e i servizi di «Comandi del calendario»
    Quando Con la scheda di un evento aperta fai comparire una conferma, un errore e un annullamento della posta, uno alla volta e insieme. Ripeti nella finestra minima e a scala 150%.
    Allora Gli avvisi stanno davanti alla scheda e sopra «Salva» ed «Elimina», che ricevono il clic. Titolo, campi e pulsanti restano allo stesso punto quando l’avviso arriva e quando va via. Solo un’azione della posta non riuscita o in attesa della rete prende posto in cima alla pagina: la pagina scende, la scheda resta ferma e «Salva» ed «Elimina» ricevono il clic.

  # docs/playbook/calendario.md · ACC-01
  Scenario: ACC-01 Simula server lento, irraggiungibile, incompatibile e pronto
    Dato un profilo di prova isolato con i dati e i servizi di «Comandi di accesso e configurazione»
    Quando Simula server lento, irraggiungibile, incompatibile e pronto. Premi «Riprova» dopo il ripristino.
    Allora Messaggio corretto per ogni stato. «Accedi» disponibile solo a server pronto. «Crea account» segue il permesso di registrazione.

  # docs/playbook/calendario.md · ACC-02
  Scenario: ACC-02 Nell’edizione autonoma prova «Server su questo PC (Docker)», indirizzo vuoto, protocollo non…
    Dato un profilo di prova isolato con i dati e i servizi di «Comandi di accesso e configurazione»
    Quando Nell’edizione autonoma prova «Server su questo PC (Docker)», indirizzo vuoto, protocollo non ammesso, URL valido e poi un cambio rapido di URL. Premi «Riprova», «Avanti» e «Annulla».
    Allora Il suggerimento locale dipende dalla risposta del server locale. Vale solo l’ultima verifica. Annullare un cambio mantiene la sessione precedente. Professional non propone di modificare l’indirizzo predefinito.

  # docs/playbook/calendario.md · ACC-03
  Scenario: ACC-03 Apri «Autorità di certificazione personalizzata»
    Dato un profilo di prova isolato con i dati e i servizi di «Comandi di accesso e configurazione»
    Quando Apri «Autorità di certificazione personalizzata». Usa PEM sintetico rifiutato, poi accettato, con «Usa questo certificato».
    Allora L’esito è leggibile, il secondo controllo usa il certificato del server scelto. Nessuna modifica alle autorità del sistema.

  # docs/playbook/calendario.md · ACC-04
  Scenario: ACC-04 In «Prima di collegarti» cambia le funzioni annunciate dal simulatore prima di «Acconsento,…
    Dato un profilo di prova isolato con i dati e i servizi di «Comandi di accesso e configurazione»
    Quando In «Prima di collegarti» cambia le funzioni annunciate dal simulatore prima di «Acconsento, continua». Prova «Annulla» e poi consenti nuovamente.
    Allora Informazioni aggiornate su posta, credenziali e assistente se presenti. Nessuna autenticazione con consenso superato o annullato.

  # docs/playbook/calendario.md · ACC-05
  Scenario: ACC-05 Premi «Cambia», modifica «Nome di questo dispositivo», prova accesso con username, poi email
    Dato un profilo di prova isolato con i dati e i servizi di «Comandi di accesso e configurazione»
    Quando Premi «Cambia», modifica «Nome di questo dispositivo», prova accesso con username, poi email. Simula password errata, ritardo e doppio clic su «Accedi».
    Allora Una sola richiesta per tentativo, errore correggibile, nome aggiornato sul dispositivo giusto. Nessun segreto in schermata, registro o clipboard.

  # docs/playbook/calendario.md · ACC-06
  Scenario: ACC-06 Apri «Leggi i Termini» e «Leggi l’informativa», seleziona e deseleziona «Ho letto i Termini…
    Dato un profilo di prova isolato con i dati e i servizi di «Comandi di accesso e configurazione»
    Quando Apri «Leggi i Termini» e «Leggi l’informativa», seleziona e deseleziona «Ho letto i Termini e l’informativa».
    Allora Il gestore esterno simulato riceve gli URL del server. Se l’accettazione è obbligatoria blocca «Mandami il codice» e la registrazione Google finché manca.

  # docs/playbook/calendario.md · ACC-07
  Scenario: ACC-07 In «Crea account» prova email incompleta e completa, «Mandami il codice», «Invia di nuovo il…
    Dato un profilo di prova isolato con i dati e i servizi di «Comandi di accesso e configurazione»
    Quando In «Crea account» prova email incompleta e completa, «Mandami il codice», «Invia di nuovo il codice» prima e dopo 60 secondi, «Indietro» nelle due fasi.
    Allora Email bloccata dopo l’invio, conto alla rovescia rispettato, nessuna registrazione al ritorno. Il codice nuovo arriva solo al destinatario di prova.

  # docs/playbook/calendario.md · ACC-08
  Scenario: ACC-08 Inserisci codice errato o scaduto, password diverse, username già occupato e poi valori…
    Dato un profilo di prova isolato con i dati e i servizi di «Comandi di accesso e configurazione»
    Quando Inserisci codice errato o scaduto, password diverse, username già occupato e poi valori validi con e senza username. Premi «Crea account ed entra».
    Allora Errori specifici senza sessione parziale. Un solo account e dispositivo dopo la conferma valida.

  # docs/playbook/calendario.md · ACC-09
  Scenario: ACC-09 Da «Password dimenticata?» prova email nota e ignota, «Mandami il codice», «Indietro»,…
    Dato un profilo di prova isolato con i dati e i servizi di «Comandi di accesso e configurazione»
    Quando Da «Password dimenticata?» prova email nota e ignota, «Mandami il codice», «Indietro», codice errato ed «Imposta la nuova password».
    Allora Risposta iniziale neutra per entrambe le email, nessuna modifica su errore o ritorno. Il simulatore accetta una sola conferma valida.

  # docs/playbook/calendario.md · ACC-10
  Scenario: ACC-10 Con password provvisoria prova «Nuova password», «Ripeti la nuova password», «Annulla» e…
    Dato un profilo di prova isolato con i dati e i servizi di «Comandi di accesso e configurazione»
    Quando Con password provvisoria prova «Nuova password», «Ripeti la nuova password», «Annulla» e «Cambia ed entra».
    Allora Accesso bloccato se i valori differiscono. Annullando non si entra. Solo la password aggiornata funziona al successivo accesso.

  # docs/playbook/calendario.md · ACC-11
  Scenario: ACC-11 Con numero massimo di dispositivi prova «Annulla» e «Disattiva» su un solo dispositivo sintetico
    Dato un profilo di prova isolato con i dati e i servizi di «Comandi di accesso e configurazione»
    Quando Con numero massimo di dispositivi prova «Annulla» e «Disattiva» su un solo dispositivo sintetico. Ripeti con password e con Google.
    Allora Solo l’ID selezionato viene disattivato. Si completa l’accesso consentito. Se il server rifiuta, la limitazione resta esplicita.

  # docs/playbook/calendario.md · ACC-12
  Scenario: ACC-12 Premi «Continua con Google» o «Accedi con Google»
    Dato un profilo di prova isolato con i dati e i servizi di «Comandi di accesso e configurazione»
    Quando Premi «Continua con Google» o «Accedi con Google». Nella prima attesa premi «Annulla». Ripeti e nella seconda scegli «Salta».
    Allora Annullare prima del ritorno non crea una sessione. Saltare il consenso alla posta conserva la sessione Qamille senza dichiarare la casella collegata.

  # docs/playbook/calendario.md · ACC-13
  Scenario: ACC-13 In Posta vuota premi «Collega un account Google», chiudi la pagina del browser, scegli…
    Dato un profilo di prova isolato con i dati e i servizi di «Comandi di accesso e configurazione»
    Quando In Posta vuota premi «Collega un account Google», chiudi la pagina del browser, scegli «Annulla accesso» e ricomincia. Poi seleziona «Collega un account». In Account usa «Aggiungi account» e scegli «Google», anche dopo il primo inserimento.
    Allora L’annullamento non mostra errori e l’accesso riparte. Stessa sezione, indirizzo corretto e una sola casella per indirizzo. Ripetendo il collegamento restano bozze e dati locali.

  # docs/playbook/calendario.md · ACC-14
  Scenario: ACC-14 Durante l’accesso premi «Nascondi», «Mostra avanzamento accesso», Esc, cambia sezione e torna
    Dato un profilo di prova isolato con i dati e i servizi di «Comandi di accesso e configurazione»
    Quando Durante l’accesso premi «Nascondi», «Mostra avanzamento accesso», Esc, cambia sezione e torna. Fai terminare l’accesso, riuscito o no, anche fuori da Impostazioni. Prova «Annulla accesso», risposta tardiva, timeout di 5 minuti, «Chiudi» e «Riprova».
    Allora Una sola finestra esterna simulata per richiesta. Focus recuperato, esito annunciato una volta in qualsiasi pagina, annullamento senza falso successo, conferma già arrivata segnalata, errore riprovabile.

  # docs/playbook/calendario.md · ACC-15
  Scenario: ACC-15 Nell’edizione autonoma, senza account Google, apri «Come attivare l’accesso Google» in fondo…
    Dato un profilo di prova isolato con i dati e i servizi di «Comandi di accesso e configurazione»
    Quando Nell’edizione autonoma, senza account Google, apri «Come attivare l’accesso Google» in fondo ad «Aggiungi un account». Prova i link a progetto, API Gmail, Calendar e People, consenso, pubblico, accesso ai dati, client OAuth e guida ufficiale. Poi «Chiudi», Esc e «Inserisci credenziali».
    Allora Il gestore di prova intercetta singolarmente ogni destinazione. Nessuna navigazione nella finestra principale. «Inserisci credenziali» apre le opzioni e mette a fuoco l’ID.

  # docs/playbook/calendario.md · ACC-16
  Scenario: ACC-16 Apri «Opzioni sviluppatore», compila ID client e secret sintetici, «Salva configurazione Google»
    Dato un profilo di prova isolato con i dati e i servizi di «Comandi di accesso e configurazione»
    Quando Apri «Opzioni sviluppatore», compila ID client e secret sintetici, «Salva configurazione Google». Riapri e lascia vuoto il secret. Prova anche salvataggio fallito.
    Allora Secret mascherato, mai riletto in chiaro e mantenuto se omesso. Un errore non mostra conferma. In Professional la configurazione manuale del client è nascosta, e un accesso fallito mostra solo l’errore e «Riprova», senza la guida.

  # docs/playbook/calendario.md · ACC-17
  Scenario: ACC-17 Apri «Aggiungi account» → «Password per le app di Google»
    Dato un profilo di prova isolato con i dati e i servizi di «Comandi di accesso e configurazione»
    Quando Apri «Aggiungi account» → «Password per le app di Google». Prova nome facoltativo, email e password mancanti o non valide, «Indietro», «Collega account», poi risposta positiva. Ripeti chiudendo la finestra durante il collegamento.
    Allora Campi necessari evidenti, conferma solo dopo salvataggio, password svuotata al successo. Una risposta negativa non crea l’account e si legge nella finestra o, se l’hai chiusa, in una notifica.

  # docs/playbook/calendario.md · ACC-18
  Scenario: ACC-18 Con server assente, sospeso, senza consenso, offline e attivo prova «Sincronizza le caselle…
    Dato un profilo di prova isolato con i dati e i servizi di «Comandi di accesso e configurazione»
    Quando Con server assente, sospeso, senza consenso, offline e attivo prova «Sincronizza le caselle tra i miei computer» e, nel menu di ogni casella, «Sincronizza tra i miei computer».
    Allora Disponibilità coerente con lo stato. La pausa generale conserva la copia server. Disattivare una singola casella segnala rimozione in attesa fino alla conferma del server.

  # docs/playbook/calendario.md · ACC-19
  Scenario: ACC-19 Revoca un’autorizzazione sul simulatore e provoca un fallimento parziale
    Dato un profilo di prova isolato con i dati e i servizi di «Comandi di accesso e configurazione»
    Quando Revoca un’autorizzazione sul simulatore e provoca un fallimento parziale. Premi «Riprova» e «Permessi del tuo account Google».
    Allora Avviso sulla casella corretta. Si riprovano solo le revoche fallite. Il link è intercettato dal browser di prova. Le password per app richiedono l’intervento manuale segnalato.

  # docs/playbook/calendario.md · ACC-20
  Scenario: ACC-20 A fine accesso ricarica la pagina del browser, aprila dalla cronologia e premi Indietro
    Dato un profilo di prova isolato con i dati e i servizi di «Comandi di accesso e configurazione»
    Quando A fine accesso ricarica la pagina del browser, aprila dalla cronologia e premi Indietro. Ripeti dopo «Annulla» e dopo un’attesa scaduta.
    Allora Si legge sempre com’è andato l’accesso. Mai «127.0.0.1 ha rifiutato la connessione» nei dieci minuti successivi. Nessun secondo accesso e nessun account doppio.
