# language: it
@manual
Funzionalità: Qamille · Riunioni e audio virtuale

  # docs/playbook/riunioni.md · 01.1
  Scenario: QRI-001 01.1 · In Calendario crea l’evento Google
    Dato il simulatore di riunioni con sorgenti virtuali isolate e link intercettati per RIU-01 · Dall’invito Meet al verbale inviato sullo stesso evento di RIU-01, rispettando la sequenza
    Quando In Calendario crea l’evento Google. Inserisci titolo, orari e invitati. Seleziona Aggiungi videochiamata Google Meet, Avvisa → Tutti gli invitati, salva. Riapri e sposta di cinque minuti.
    Allora Il simulatore riceve una creazione e un aggiornamento con lo stesso ID. Ogni invitato riceve nel simulatore un invito e la modifica, con link e orari corretti. Nessun doppione.

  # docs/playbook/riunioni.md · 01.2
  Scenario: QRI-002 01.2 · Attiva Conserva l’audio, imposta i due dispositivi, salva
    Dato il simulatore di riunioni con sorgenti virtuali isolate e link intercettati per RIU-01 · Dall’invito Meet al verbale inviato sullo stesso evento di RIU-01, rispettando la sequenza
    Quando Attiva Conserva l’audio, imposta i due dispositivi, salva. Sincronizza la copia locale dell’evento e apri Riunioni.
    Allora In Prossime verifica orario aggiornato, Google Meet e due partecipanti. Identifica la riga usando l’orario e l’ID, anche col titolo duplicato.

  # docs/playbook/riunioni.md · 01.3
  Scenario: QRI-003 01.3 · In Windows premi Partecipa e registra sulla riga
    Dato il simulatore di riunioni con sorgenti virtuali isolate e link intercettati per RIU-01 · Dall’invito Meet al verbale inviato sullo stesso evento di RIU-01, rispettando la sequenza
    Quando In Windows premi Partecipa e registra sulla riga. Ripeti l’intero caso su un evento nuovo dal dettaglio in Calendario e da Entra e registra nel promemoria.
    Allora Per ciascuna prova il simulatore riceve il solo link previsto. Parte una registrazione, collegata all’evento giusto. L’indicatore compare anche in Posta. La registrazione sostituisce la riga del suo evento.

  # docs/playbook/riunioni.md · 01.4
  Scenario: QRI-004 01.4 · In Posta usa Apri Meeting
    Dato il simulatore di riunioni con sorgenti virtuali isolate e link intercettati per RIU-01 · Dall’invito Meet al verbale inviato sullo stesso evento di RIU-01, rispettando la sequenza
    Quando In Posta usa Apri Meeting. Registra 15 s, premi Pausa, attendi 10 s, premi Riprendi, registra altri 15 s, premi Termina.
    Allora Contatore e livelli rispecchiano le due sorgenti. In pausa i livelli scendono a zero e il tempo si ferma. Alla fine scompare l’indicatore, resta una registrazione di circa 30 s. Nessun secondo avvio.

  # docs/playbook/riunioni.md · 01.5
  Scenario: QRI-005 01.5 · Senza altri comandi osserva In elaborazione
    Dato il simulatore di riunioni con sorgenti virtuali isolate e link intercettati per RIU-01 · Dall’invito Meet al verbale inviato sullo stesso evento di RIU-01, rispettando la sequenza
    Quando Senza altri comandi osserva In elaborazione. Apri Trascrizione mentre la sintesi è ancora in corso, torna in Sintesi.
    Allora Una trascrizione e una sintesi, nell’ordine, con ID collegati. Il testo è leggibile prima del termine della sintesi. La riga passa in Passate. Verifica testo, tempi, decisione e incarichi rispetto ai dati preparati.

  # docs/playbook/riunioni.md · 01.6
  Scenario: QRI-006 01.6 · Premi Ascolta la registrazione, avvia il lettore e salta al secondo passaggio dalla trascrizione
    Dato il simulatore di riunioni con sorgenti virtuali isolate e link intercettati per RIU-01 · Dall’invito Meet al verbale inviato sullo stesso evento di RIU-01, rispettando la sequenza
    Quando Premi Ascolta la registrazione, avvia il lettore e salta al secondo passaggio dalla trascrizione.
    Allora Si sentono entrambe le sorgenti e la ripresa, mai «escludi». Tempo, cursore e passaggio evidenziato coincidono. Confronta anche i campioni nelle posizioni attese.

  # docs/playbook/riunioni.md · 01.7
  Scenario: QRI-007 01.7 · Spunta un’azione
    Dato il simulatore di riunioni con sorgenti virtuali isolate e link intercettati per RIU-01 · Dall’invito Meet al verbale inviato sullo stesso evento di RIU-01, rispettando la sequenza
    Quando Spunta un’azione. Copia la sintesi. Apri Nuovo messaggio, incolla e allega il verbale esportato in RIU-08. Invia solo a due destinatari del simulatore e attendi la fine del periodo di annullamento.
    Allora Una sola mail in Inviati. Il simulatore riceve il testo atteso e un file identico all’esportazione. Nessun allegato audio automatico. Apri la mail ricevuta e confronta di nuovo nome, contenuto e dimensione del file.

  # docs/playbook/riunioni.md · 01.8
  Scenario: QRI-008 01.8 · Esci, riapri lo stesso archivio Windows, cerca «quarzo», seleziona il risultato e riapri Sintesi
    Dato il simulatore di riunioni con sorgenti virtuali isolate e link intercettati per RIU-01 · Dall’invito Meet al verbale inviato sullo stesso evento di RIU-01, rispettando la sequenza
    Quando Esci, riapri lo stesso archivio Windows, cerca «quarzo», seleziona il risultato e riapri Sintesi.
    Allora Stessi ID di riunione e testo, stesso segmento, azione ancora spuntata, audio ancora disponibile. Nessun altro invio, invito, lavoro o addebito simulato.

  # docs/playbook/riunioni.md · 02.1
  Scenario: QRI-009 02.1 · Lingua della trascrizione
    Dato il simulatore di riunioni con sorgenti virtuali isolate e link intercettati per RIU-02 · Impostazioni e dispositivi
    Quando Lingua della trascrizione. Prova Italiano, English, Deutsch, Español e Français.
    Allora Trascrizione e sintesi usano la lingua salvata. Un codice preesistente sconosciuto resta leggibile fino a una scelta.

  # docs/playbook/riunioni.md · 02.2
  Scenario: QRI-010 02.2 · Motore di trascrizione → Server di calcolo
    Dato il simulatore di riunioni con sorgenti virtuali isolate e link intercettati per RIU-02 · Impostazioni e dispositivi
    Quando Motore di trascrizione → Server di calcolo. Varia server assente, collegato, con e senza un modello di trascrizione, e vecchio codice salvato.
    Allora La pagina indica la destinazione dell’audio e non chiede un modello: trascrive quello del server. In Professional il motore non si sceglie. Senza motore disponibile si può registrare. La coda conserva la registrazione senza avviare un’elaborazione impossibile.

  # docs/playbook/riunioni.md · 02.3
  Scenario: QRI-011 02.3 · Esterno compatibile OpenAI, Modello remoto
    Dato il simulatore di riunioni con sorgenti virtuali isolate e link intercettati per RIU-02 · Impostazioni e dispositivi
    Quando Esterno compatibile OpenAI, Modello remoto. Prova senza provider, poi configura Assistente simulato e inserisci il relativo modello.
    Allora Compare l’avviso quando il provider manca. Con la configurazione valida l’audio arriva solo al simulatore scelto, con il modello salvato. Nessuna chiave nei messaggi o nel verbale.

  # docs/playbook/riunioni.md · 02.4
  Scenario: QRI-012 02.4 · Microfono e Audio del computer
    Dato il simulatore di riunioni con sorgenti virtuali isolate e link intercettati per RIU-02 · Impostazioni e dispositivi
    Quando Microfono e Audio del computer. Prova Predefinito di sistema, poi il secondo dispositivo di ciascun tipo. Togli uno dei dispositivi salvati.
    Allora Ogni elenco contiene solo il tipo corretto. La voce salvata assente indica Dispositivo non collegato. Registrazione diretta e da evento usano la scelta disponibile, altrimenti il predefinito del tipo.

  # docs/playbook/riunioni.md · 02.5
  Scenario: QRI-013 02.5 · Simula solo microfono, solo uscita predefinita, nessun dispositivo, permesso negato e guasto…
    Dato il simulatore di riunioni con sorgenti virtuali isolate e link intercettati per RIU-02 · Impostazioni e dispositivi
    Quando Simula solo microfono, solo uscita predefinita, nessun dispositivo, permesso negato e guasto della lettura dispositivi.
    Allora Con una sola sorgente disponibile, o quando l’altra non si apre, verifica il segnale di quella sorgente e l’avviso che dice quale manca. In assenza totale o se l’avvio fallisce appare l’errore. Nessuna registrazione indicata come attiva e nessuna riunione interrotta nell’elenco. Ripristina la sorgente e riprova.

  # docs/playbook/riunioni.md · 02.6
  Scenario: QRI-014 02.6 · Fai fallire l’elenco dispositivi
    Dato il simulatore di riunioni con sorgenti virtuali isolate e link intercettati per RIU-02 · Impostazioni e dispositivi
    Quando Fai fallire l’elenco dispositivi. Esci durante una risposta lenta.
    Allora La parte riuscita rimane disponibile. Il guasto è visibile e una risposta tardiva non cambia la nuova schermata.

  # docs/playbook/riunioni.md · 02.7
  Scenario: QRI-015 02.7 · Promemoria riunioni spento e acceso
    Dato il simulatore di riunioni con sorgenti virtuali isolate e link intercettati per RIU-02 · Impostazioni e dispositivi
    Quando Promemoria riunioni spento e acceso. Prova Anticipo del promemoria 1, 2, 5 e 10 minuti.
    Allora Se spento il selettore è disabilitato e non ci sono avvisi. Se acceso compare un avviso al primo controllo nell’intervallo scelto.

  # docs/playbook/riunioni.md · 02.8
  Scenario: QRI-016 02.8 · Conserva l’audio spento e acceso
    Dato il simulatore di riunioni con sorgenti virtuali isolate e link intercettati per RIU-02 · Impostazioni e dispositivi
    Quando Conserva l’audio spento e acceso. Esegui lo stesso ciclo completo in entrambi i modi.
    Allora Con registrazione integra e testo completo l’audio resta solo se richiesto. Una vecchia registrazione conservata non sparisce cambiando la preferenza. Verifica anche RIU-07.

  # docs/playbook/riunioni.md · 03.1
  Scenario: QRI-017 03.1 · Apri l’evento e scegli Partecipa
    Dato il simulatore di riunioni con sorgenti virtuali isolate e link intercettati per RIU-03 · Ingressi, promemoria e registrazione senza evento
    Quando Apri l’evento e scegli Partecipa. Ripeti con Entra dall’avviso.
    Allora Una sola richiesta del link al simulatore per gesto. Nessun accesso audio e nessuna nuova registrazione.

  # docs/playbook/riunioni.md · 03.2
  Scenario: QRI-018 03.2 · Prova il campo Meeting di un evento locale
    Dato il simulatore di riunioni con sorgenti virtuali isolate e link intercettati per RIU-03 · Ingressi, promemoria e registrazione senza evento
    Quando Prova il campo Meeting di un evento locale. Apri Partecipa e registra con un link HTTPS di prova e poi con link mancante o non valido. Simula l’errore di apertura, poi l’assenza di dispositivi audio e una registrazione già attiva.
    Allora Link valido e ID coincidono. Con link assente il comando manca, con link rifiutato o apertura fallita il registratore non parte. Se non si può registrare la riunione si apre lo stesso e l’avviso dice che non viene registrata. Un errore non lascia il comando occupato.

  # docs/playbook/riunioni.md · 03.3
  Scenario: QRI-019 03.3 · Da Calendario apri un evento Google senza copia locale, poi due copie provenienti da account…
    Dato il simulatore di riunioni con sorgenti virtuali isolate e link intercettati per RIU-03 · Ingressi, promemoria e registrazione senza evento
    Quando Da Calendario apri un evento Google senza copia locale, poi due copie provenienti da account distinti.
    Allora Nel primo caso la registrazione resta scollegata. Negli altri il collegamento usa account e ID Google corretti. Nessuna associazione basata sul solo titolo.

  # docs/playbook/riunioni.md · 03.4
  Scenario: QRI-020 03.4 · Inserisci nei dati simulati il link diretto, poi solo nel luogo o nelle note
    Dato il simulatore di riunioni con sorgenti virtuali isolate e link intercettati per RIU-03 · Ingressi, promemoria e registrazione senza evento
    Quando Inserisci nei dati simulati il link diretto, poi solo nel luogo o nelle note. Prova Meet, Zoom, Teams, Jitsi, Webex, Whereby e GoTo.
    Allora Il promemoria usa prima il link diretto, poi un servizio riconosciuto nel luogo, poi nelle note. Un testo ordinario e un evento senza link non generano avvisi.

  # docs/playbook/riunioni.md · 03.5
  Scenario: QRI-021 03.5 · Riduci a icona
    Dato il simulatore di riunioni con sorgenti virtuali isolate e link intercettati per RIU-03 · Ingressi, promemoria e registrazione senza evento
    Quando Riduci a icona. Fai comparire quattro promemoria sovrapposti, una copia locale e Google dello stesso incontro e un evento senza titolo.
    Allora Al massimo tre avvisi, ordinati per inizio e titolo, senza duplicare link e inizio. L’avviso usa il titolo sostitutivo. Il focus resta sull’applicazione precedente.

  # docs/playbook/riunioni.md · 03.6
  Scenario: QRI-022 03.6 · Premi Chiudi sulla seconda voce, poi Esc su un’altra
    Dato il simulatore di riunioni con sorgenti virtuali isolate e link intercettati per RIU-03 · Ingressi, promemoria e registrazione senza evento
    Quando Premi Chiudi sulla seconda voce, poi Esc su un’altra. Ripeti un clic nei primi 600 ms e un doppio clic dopo l’attivazione.
    Allora Solo la voce scelta viene chiusa per la sessione, la successiva prende posto. Clic prematuro ignorato. Un ingresso valido avvia al massimo una cattura.

  # docs/playbook/riunioni.md · 03.7
  Scenario: QRI-023 03.7 · Avanza l’orologio prima dell’inizio, all’inizio e dopo
    Dato il simulatore di riunioni con sorgenti virtuali isolate e link intercettati per RIU-03 · Ingressi, promemoria e registrazione senza evento
    Quando Avanza l’orologio prima dell’inizio, all’inizio e dopo. Prova giorno intero, rifiuto, annullamento, scadenza, avviso già gestito e prossima ricorrenza.
    Allora L’ora segue il fuso impostato. Il tempo relativo cambia. L’avviso scade alla fine o dieci minuti dopo l’inizio, se prima. Gli eventi esclusi non compaiono. La nuova occorrenza può comparire.

  # docs/playbook/riunioni.md · 03.8
  Scenario: QRI-024 03.8 · Rallenta Google mantenendo un evento locale
    Dato il simulatore di riunioni con sorgenti virtuali isolate e link intercettati per RIU-03 · Ingressi, promemoria e registrazione senza evento
    Quando Rallenta Google mantenendo un evento locale. Fai fallire due letture remote con lo stesso errore e ripristina.
    Allora Il locale arriva puntuale, resta l’ultima risposta valida remota, l’errore identico non si accumula e le letture periodiche Google ordinarie sono al massimo una al minuto per account.

  # docs/playbook/riunioni.md · 03.9
  Scenario: QRI-025 03.9 · Con l’avviso visibile cambia lingua e aspetto
    Dato il simulatore di riunioni con sorgenti virtuali isolate e link intercettati per RIU-03 · Ingressi, promemoria e registrazione senza evento
    Quando Con l’avviso visibile cambia lingua e aspetto. Simula un errore in Entra e registra.
    Allora Avviso leggibile, nome e orario corretti. In caso di errore appare una spiegazione al posto dei comandi per circa 6 s. L’avviso si chiude senza mostrare una falsa cattura.

  # docs/playbook/riunioni.md · 03.10
  Scenario: QRI-026 03.10 · Registra ora → Nome (facoltativo)
    Dato il simulatore di riunioni con sorgenti virtuali isolate e link intercettati per RIU-03 · Ingressi, promemoria e registrazione senza evento
    Quando Registra ora → Nome (facoltativo). Scrivi e scegli Annulla. Riprova con Esc, poi con nome vuoto, 300 caratteri, oltre 300 e caratteri accentati.
    Allora Annullare o uscire non crea righe. Nomi validi conservati senza spazi esterni, limite rispettato, nome vuoto sostituito con giorno e ora nella lingua dell’interfaccia.

  # docs/playbook/riunioni.md · 03.11
  Scenario: QRI-027 03.11 · Avvia con Registra e in un secondo caso con Invio
    Dato il simulatore di riunioni con sorgenti virtuali isolate e link intercettati per RIU-03 · Ingressi, promemoria e registrazione senza evento
    Quando Avvia con Registra e in un secondo caso con Invio. Ripeti subito il gesto con risposta lenta. Passa a Posta, poi all’indicatore.
    Allora Una registrazione in In corso, selezionata. Registra ora segnala una cattura attiva e Entra e registra è disabilitato nell’avviso. Apri Meeting riapre la stessa registrazione.

  # docs/playbook/riunioni.md · 03.12
  Scenario: QRI-028 03.12 · In pausa tenta una seconda registrazione, poi fai doppio clic su Riprendi o Termina durante…
    Dato il simulatore di riunioni con sorgenti virtuali isolate e link intercettati per RIU-03 · Ingressi, promemoria e registrazione senza evento
    Quando In pausa tenta una seconda registrazione, poi fai doppio clic su Riprendi o Termina durante la risposta.
    Allora Una cattura alla volta, un solo cambio di stato per operazione e una sola catena di elaborazione per registrazione. I comandi conservano il focus o lo riportano nel dettaglio.

  # docs/playbook/riunioni.md · 03.13
  Scenario: QRI-029 03.13 · Nascondi la finestra nell’area di notifica durante la cattura
    Dato il simulatore di riunioni con sorgenti virtuali isolate e link intercettati per RIU-03 · Ingressi, promemoria e registrazione senza evento
    Quando Nascondi la finestra nell’area di notifica durante la cattura. Riapri e scegli Esci. Prova Continua a registrare, Esc, × della conferma e infine Termina e chiudi.
    Allora Nascondere conserva la cattura. Le prime tre risposte la lasciano attiva. L’ultima salva e chiude. Alla successiva apertura verifica audio e ripresa dei soli lavori in sospeso.

  # docs/playbook/riunioni.md · 03.14
  Scenario: QRI-030 03.14 · Registra 20 s, premi Pausa, passa a Posta, avanza di 5 minuti e apri Calendario
    Dato il simulatore di riunioni con sorgenti virtuali isolate e link intercettati per RIU-03 · Ingressi, promemoria e registrazione senza evento
    Quando Registra 20 s, premi Pausa, passa a Posta, avanza di 5 minuti e apri Calendario. Usa Invio su Apri Meeting e Riprendi. Termina dopo altri 10 s.
    Allora L’indicatore resta in pausa anche fuori da Riunioni. Il dettaglio riapre lo stesso ID a 00:20 e blocca una seconda cattura. Solo 30 s su disco. Una pausa, una ripresa e una fine. Prova automatica `pause_survives_navigation_and_does_not_count_time_away`.

  # docs/playbook/riunioni.md · 04.1
  Scenario: QRI-031 04.1 · Apri un archivio vuoto, poi inserisci registrazioni e appuntamenti prima, durante e dopo…
    Dato il simulatore di riunioni con sorgenti virtuali isolate e link intercettati per RIU-04 · Elenco, ricerca e dettaglio
    Quando Apri un archivio vuoto, poi inserisci registrazioni e appuntamenti prima, durante e dopo l’ora corrente.
    Allora Stato vuoto distinto da caricamento. Gruppi pertinenti nell’ordine In corso, In elaborazione, Prossime, Passate. Prossime in ordine crescente, altri gruppi dal più recente. Nessun gruppo vuoto.

  # docs/playbook/riunioni.md · 04.2
  Scenario: QRI-032 04.2 · Prova eventi a cavallo dei limiti di 7 giorni futuri e 14 passati, eventi di 23 ore,…
    Dato il simulatore di riunioni con sorgenti virtuali isolate e link intercettati per RIU-04 · Elenco, ricerca e dettaglio
    Quando Prova eventi a cavallo dei limiti di 7 giorni futuri e 14 passati, eventi di 23 ore, rifiutati, trascorsi senza registrazione e collegati a una registrazione.
    Allora Le prossime rifiutate e le giornate intere restano fuori. Una registrazione sostituisce il suo evento. Non registrata resta chiusa premendo sul titolo. All’ora di fine un evento lascia Prossime senza ricarica.

  # docs/playbook/riunioni.md · 04.3
  Scenario: QRI-033 04.3 · Carica 121 registrazioni
    Dato il simulatore di riunioni con sorgenti virtuali isolate e link intercettati per RIU-04 · Elenco, ricerca e dettaglio
    Quando Carica 121 registrazioni. Premi due volte rapidamente Mostra altre riunioni, attendi e premi ancora. Fai completare un’elaborazione durante il caricamento.
    Allora 50, poi 100, infine 121 ID distinti. Il comando scompare alla fine. Una risposta tardiva non cancella pagine, aggiornamenti o selezione.

  # docs/playbook/riunioni.md · 04.4
  Scenario: QRI-034 04.4 · Rallenta o fai fallire, uno per volta, elenco, calendario e dettaglio
    Dato il simulatore di riunioni con sorgenti virtuali isolate e link intercettati per RIU-04 · Elenco, ricerca e dettaglio
    Quando Rallenta o fai fallire, uno per volta, elenco, calendario e dettaglio. Usa il rispettivo Riprova. Scegli B mentre A sta ancora rispondendo.
    Allora Errore specifico, registrazioni accessibili col calendario guasto, ripristino senza duplicati. La risposta di A non sostituisce B.

  # docs/playbook/riunioni.md · 04.5
  Scenario: QRI-035 04.5 · Seleziona registrazione con 0, 1, 4 e 5 invitati, titolo mancante e data dell’anno precedente
    Dato il simulatore di riunioni con sorgenti virtuali isolate e link intercettati per RIU-04 · Elenco, ricerca e dettaglio
    Quando Seleziona registrazione con 0, 1, 4 e 5 invitati, titolo mancante e data dell’anno precedente. Riduci la finestra e usa Torna alle riunioni.
    Allora Titolo, data con anno se necessario, durata e nominativi coerenti. Per cinque invitati si vedono tre nomi e «e altri 2». Il ritorno all’elenco in colonna singola non modifica i dati.

  # docs/playbook/riunioni.md · 04.6
  Scenario: QRI-036 04.6 · In Cerca nelle trascrizioni inserisci una parola nel titolo, un’altra nella sintesi, due…
    Dato il simulatore di riunioni con sorgenti virtuali isolate e link intercettati per RIU-04 · Elenco, ricerca e dettaglio
    Quando In Cerca nelle trascrizioni inserisci una parola nel titolo, un’altra nella sintesi, due nello stesso segmento, accenti e maiuscole. Apri ogni risultato.
    Allora Conteggio e parti evidenziate corretti. Titolo e sintesi aprono Sintesi. Il risultato nel testo apre Trascrizione sul solo passaggio giusto con la sua ora.

  # docs/playbook/riunioni.md · 04.7
  Scenario: QRI-037 04.7 · Cerca una frase assente, una presente solo nelle note, una presente in una versione passata…
    Dato il simulatore di riunioni con sorgenti virtuali isolate e link intercettati per RIU-04 · Elenco, ricerca e dettaglio
    Quando Cerca una frase assente, una presente solo nelle note, una presente in una versione passata e una nella riunione esclusa dalla ricerca. Prova caratteri speciali come «[v2]».
    Allora Zero risultati pertinenti, testo letterale e messaggio esplicito. Un errore di servizio produce un errore distinto da zero risultati.

  # docs/playbook/riunioni.md · 04.8
  Scenario: QRI-038 04.8 · Digita una nuova ricerca con la vecchia ancora in corso
    Dato il simulatore di riunioni con sorgenti virtuali isolate e link intercettati per RIU-04 · Elenco, ricerca e dettaglio
    Quando Digita una nuova ricerca con la vecchia ancora in corso. Svuota mediante il comando del campo e poi con la tastiera. Apri una fonte riunione dall’Assistente.
    Allora Conta solo l’ultima risposta. Svuotando il campo ritorna l’elenco, con la scelta corrente. La fonte apre la riunione e il passaggio richiesti anche oltre la prima pagina.

  # docs/playbook/riunioni.md · 04.9
  Scenario: QRI-039 04.9 · Usa Tab, Maiusc+Tab, frecce nelle schede, Invio, Spazio ed Esc
    Dato il simulatore di riunioni con sorgenti virtuali isolate e link intercettati per RIU-04 · Elenco, ricerca e dettaglio
    Quando Usa Tab, Maiusc+Tab, frecce nelle schede, Invio, Spazio ed Esc. Ripeti in chiaro e scuro, finestra minima, scala 150% e 200%, movimento ridotto e lettore di schermo.
    Allora Ogni azione ha nome, stato e focus distinguibili. I pulsanti restano raggiungibili, compresi quelli del lettore e dei dialoghi. Un annuncio per esito, senza rilettura continua del cronometro.

  # docs/playbook/riunioni.md · 05.1
  Scenario: QRI-040 05.1 · Ferma una registrazione senza server
    Dato il simulatore di riunioni con sorgenti virtuali isolate e link intercettati per RIU-05 · Trascrizione, sintesi e azioni
    Quando Ferma una registrazione senza server. Usa Impostazioni dalla riga e Apri Impostazioni › Riunioni dal dettaglio. Prova Trascrivi prima e dopo il ripristino.
    Allora Entrambi aprono la sezione Riunioni. Il blocco è spiegato. Solo una registrazione in attesa esplicita riparte al collegamento. Una vecchia registrazione senza testo parte su richiesta.

  # docs/playbook/riunioni.md · 05.2
  Scenario: QRI-041 05.2 · Ritarda trascrizione e sintesi separatamente
    Dato il simulatore di riunioni con sorgenti virtuali isolate e link intercettati per RIU-05 · Trascrizione, sintesi e azioni
    Quando Ritarda trascrizione e sintesi separatamente. Cambia pagina, riduci a icona e torna. Osserva le letture di elenco e dettaglio al termine.
    Allora Lavoro attivo in background. Percentuale e fase coerenti. Finita la catena, le letture periodiche dei dettagli si fermano. Il controllo dello stato del registratore è separato.

  # docs/playbook/riunioni.md · 05.3
  Scenario: QRI-042 05.3 · Premi Annulla durante la prima trascrizione
    Dato il simulatore di riunioni con sorgenti virtuali isolate e link intercettati per RIU-05 · Trascrizione, sintesi e azioni
    Quando Premi Annulla durante la prima trascrizione. Cambia lingua. Usa Riprova dalla riga, poi su un altro caso dal dettaglio.
    Allora La cancellazione è esplicita, l’audio resta. Ogni riprova crea un solo nuovo lavoro con le opzioni correnti. Una risposta del lavoro annullato non sostituisce il nuovo testo.

  # docs/playbook/riunioni.md · 05.4
  Scenario: QRI-043 05.4 · Fai fallire il servizio dopo il 50%, poi ripristinalo
    Dato il simulatore di riunioni con sorgenti virtuali isolate e link intercettati per RIU-05 · Trascrizione, sintesi e azioni
    Quando Fai fallire il servizio dopo il 50%, poi ripristinalo. Riprova con un testo già valido presente nel profilo.
    Allora Errore utile e possibilità di ripresa. Versione valida e audio disponibile restano intatti dopo il fallimento. Nessun tentativo infinito.

  # docs/playbook/riunioni.md · 05.5
  Scenario: QRI-044 05.5 · Fai trascrivere silenzio
    Dato il simulatore di riunioni con sorgenti virtuali isolate e link intercettati per RIU-05 · Trascrizione, sintesi e azioni
    Quando Fai trascrivere silenzio. Prova Ascolta la registrazione, Trascrivi di nuovo. Su una copia prova Elimina audio.
    Allora Testo vuoto segnalato, audio conservato, nessuna sintesi automatica. Il secondo tentativo con testo valido prosegue normalmente. Se eliminato, l’audio non appare più trascrivibile.

  # docs/playbook/riunioni.md · 05.6
  Scenario: QRI-045 05.6 · Disattiva Assistente, salva la trascrizione e premi Apri Impostazioni in Sintesi
    Dato il simulatore di riunioni con sorgenti virtuali isolate e link intercettati per RIU-05 · Trascrizione, sintesi e azioni
    Quando Disattiva Assistente, salva la trascrizione e premi Apri Impostazioni in Sintesi. Configura il simulatore, rientra e premi Genera sintesi.
    Allora Si apre Assistente. Il testo resta leggibile. Una sola sintesi parte e cita la trascrizione corretta.

  # docs/playbook/riunioni.md · 05.7
  Scenario: QRI-046 05.7 · Premi Annulla durante la sintesi
    Dato il simulatore di riunioni con sorgenti virtuali isolate e link intercettati per RIU-05 · Trascrizione, sintesi e azioni
    Quando Premi Annulla durante la sintesi. Ripeti simulando una risposta interrotta. Usa Riprova.
    Allora Errore e cancellazione distinguibili, la trascrizione rimane integra. Il tentativo successivo aggiorna la sintesi senza ritrascrivere.

  # docs/playbook/riunioni.md · 05.8
  Scenario: QRI-047 05.8 · Verifica In breve, Punti chiave, Decisioni e Azioni
    Dato il simulatore di riunioni con sorgenti virtuali isolate e link intercettati per RIU-05 · Trascrizione, sintesi e azioni
    Quando Verifica In breve, Punti chiave, Decisioni e Azioni. Attiva e disattiva Fatta dalla casella, dalla riga e con Spazio. Premi rapidamente due azioni durante un salvataggio lento.
    Allora I dati corrispondono alla risposta preparata. Ogni riga conserva l’ultima scelta alla riapertura, con responsabile e scadenza corretti. Una revisione concorrente produce una rilettura esplicita.

  # docs/playbook/riunioni.md · 05.9
  Scenario: QRI-048 05.9 · Premi Copia in Sintesi, poi in Trascrizione
    Dato il simulatore di riunioni con sorgenti virtuali isolate e link intercettati per RIU-05 · Trascrizione, sintesi e azioni
    Quando Premi Copia in Sintesi, poi in Trascrizione. Incolla in un documento temporaneo vuoto. Ripeti negando l’accesso agli appunti.
    Allora Prima testo e punti, decisioni e azioni. Poi una riga per passaggio con orario. La riunione storica senza segmenti mantiene il solo testo. Il rifiuto segnala il problema senza falso «Copiato».

  # docs/playbook/riunioni.md · 06.1
  Scenario: QRI-049 06.1 · Premi Ascolta la registrazione due volte durante il caricamento
    Dato il simulatore di riunioni con sorgenti virtuali isolate e link intercettati per RIU-06 · Lettore e modifica
    Quando Premi Ascolta la registrazione due volte durante il caricamento. Usa riproduzione, pausa e ripresa. Raggiungi la fine.
    Allora Un lettore, titolo accessibile e durata corretti. Il cursore si ferma e riparte dal punto scelto. A fine traccia è di nuovo disponibile la riproduzione.

  # docs/playbook/riunioni.md · 06.2
  Scenario: QRI-050 06.2 · Su una traccia di almeno 90 s, clicca e trascina sulla forma d’onda
    Dato il simulatore di riunioni con sorgenti virtuali isolate e link intercettati per RIU-06 · Lettore e modifica
    Quando Su una traccia di almeno 90 s, clicca e trascina sulla forma d’onda. Prova frecce, PagSu, PagGiù, Home e Fine. Premi quattro volte il controllo velocità.
    Allora Posizione limitata agli estremi. Frecce di 5 s, passi pagina di 30 s. Velocità da 1× a 1,25×, 1,5×, 2× e 1×, senza cambio di traccia.

  # docs/playbook/riunioni.md · 06.3
  Scenario: QRI-051 06.3 · In Trascrizione scegli un orario prima, al centro e alla fine
    Dato il simulatore di riunioni con sorgenti virtuali isolate e link intercettati per RIU-06 · Lettore e modifica
    Quando In Trascrizione scegli un orario prima, al centro e alla fine. Scorri manualmente mentre il lettore avanza, poi lascia il pannello.
    Allora Il lettore salta al passaggio e lo riproduce. Un solo segmento corrente. Lo scorrimento automatico rispetta puntatore e focus. Senza lettore gli orari sono testo.

  # docs/playbook/riunioni.md · 06.4
  Scenario: QRI-052 06.4 · Cambia riunione mentre si carica l’audio
    Dato il simulatore di riunioni con sorgenti virtuali isolate e link intercettati per RIU-06 · Lettore e modifica
    Quando Cambia riunione mentre si carica l’audio. Fai fallire la lettura di un intervallo e riprova. Simula una durata oltre il limite WAV del lettore (38 ore).
    Allora La sessione precedente si chiude. Nessun suono associato al titolo sbagliato. Errore comprensibile, pulsante nuovamente disponibile. La durata fuori limite è rifiutata.

  # docs/playbook/riunioni.md · 06.5
  Scenario: QRI-053 06.5 · Altre azioni → Rinomina
    Dato il simulatore di riunioni con sorgenti virtuali isolate e link intercettati per RIU-06 · Lettore e modifica
    Quando Altre azioni → Rinomina. Prova Annulla, Esc, solo spazi, poi Salva e su un secondo titolo Invio.
    Allora Il dialogo precompila il nome. Vuoto rifiutato, annullamento senza modifiche, conferma aggiorna riga e intestazione. Restano ID, evento e visibilità nella ricerca. Focus di nuovo sul menu.

  # docs/playbook/riunioni.md · 06.6
  Scenario: QRI-054 06.6 · Rinomina dopo la rimozione dell’evento collegato
    Dato il simulatore di riunioni con sorgenti virtuali isolate e link intercettati per RIU-06 · Lettore e modifica
    Quando Rinomina dopo la rimozione dell’evento collegato. In un altro caso cambia la revisione da MCP mentre il dialogo è aperto.
    Allora Il primo salvataggio resta possibile. La revisione obsoleta non sovrascrive i dati, il conflitto viene segnalato e il dettaglio riletto.

  # docs/playbook/riunioni.md · 06.7
  Scenario: QRI-055 06.7 · Su una copia usa Altre azioni → Elimina
    Dato il simulatore di riunioni con sorgenti virtuali isolate e link intercettati per RIU-06 · Lettore e modifica
    Quando Su una copia usa Altre azioni → Elimina. Prima Annulla, poi conferma Elimina. Ripeti da un risultato di ricerca e riapri due volte l’archivio.
    Allora Annullare conserva tutto. Confermare rimuove la registrazione e il testo da lista, ricerca e dettaglio. Nessuna ricomparsa da vecchie copie. Evento e originale esterno restano intatti.

  # docs/playbook/riunioni.md · 07.1
  Scenario: QRI-056 07.1 · Elimina audio sulla registrazione conservata, durante l’ascolto e sui casi di testo vuoto o…
    Dato il simulatore di riunioni con sorgenti virtuali isolate e link intercettati per RIU-07 · Conservazione, interruzioni e ripristino
    Quando Elimina audio sulla registrazione conservata, durante l’ascolto e sui casi di testo vuoto o acquisizione parziale. Prova Esc, Annulla e conferma.
    Allora Focus iniziale sicuro. Solo dopo conferma il lettore scompare. Restano titolo, durata, note, testo e sintesi esistenti. Nessuna rimozione di originali esterni.

  # docs/playbook/riunioni.md · 07.2
  Scenario: QRI-057 07.2 · In Impostazioni usa Elimina l’audio… con zero, una e più registrazioni complete
    Dato il simulatore di riunioni con sorgenti virtuali isolate e link intercettati per RIU-07 · Conservazione, interruzioni e ripristino
    Quando In Impostazioni usa Elimina l’audio… con zero, una e più registrazioni complete. Annulla, richiedi di nuovo, modifica una candidata, avvia un lavoro su un’altra, poi conferma Elimina l’audio.
    Allora Anteprima con conteggio e spazio corretti. Casi incompleti, silenziosi, modificati o occupati preservati. Esito distingue spazio liberato e record saltati.

  # docs/playbook/riunioni.md · 07.3
  Scenario: QRI-058 07.3 · Simula distacco di una sorgente, coda troppo lenta, spazio sotto 256 MiB e fallimento del…
    Dato il simulatore di riunioni con sorgenti virtuali isolate e link intercettati per RIU-07 · Conservazione, interruzioni e ripristino
    Quando Simula distacco di una sorgente, coda troppo lenta, spazio sotto 256 MiB e fallimento del salvataggio dell’indice.
    Allora Errore visibile. Se la cattura è ancora attiva, Termina resta utilizzabile. Se interrotta, l’audio confermato è recuperabile. Verifica contatori e file, senza dedurre continuità dalla sola durata.

  # docs/playbook/riunioni.md · 07.4
  Scenario: QRI-059 07.4 · Prepara una cattura interrotta con blocchi sani
    Dato il simulatore di riunioni con sorgenti virtuali isolate e link intercettati per RIU-07 · Conservazione, interruzioni e ripristino
    Quando Prepara una cattura interrotta con blocchi sani. Riapri, scegli Apri Recupera dall’indicatore e Recupera audio nel dettaglio. Riapri ancora.
    Allora Una riunione salvata, nessuna riattivazione automatica del microfono. Una sola trascrizione quando il motore è pronto. Ripetere il recupero non crea duplicati.

  # docs/playbook/riunioni.md · 07.5
  Scenario: QRI-060 07.5 · Prepara indici non leggibili, copia precedente valida e WAV privo di ricevuta
    Dato il simulatore di riunioni con sorgenti virtuali isolate e link intercettati per RIU-07 · Conservazione, interruzioni e ripristino
    Quando Prepara indici non leggibili, copia precedente valida e WAV privo di ricevuta. Ripeti con blocco mancante, frammento finale e nessun campione recuperabile.
    Allora La copia valida ripristina i metadati. I byte sani restano uguali. I frammenti non verificati e le lacune risultano nel resoconto di recupero ed esportazione. Nessun falso successo senza audio.

  # docs/playbook/riunioni.md · 07.6
  Scenario: QRI-061 07.6 · Riparti con un risultato completo già scritto e lavoro ancora al 99%
    Dato il simulatore di riunioni con sorgenti virtuali isolate e link intercettati per RIU-07 · Conservazione, interruzioni e ripristino
    Quando Riparti con un risultato completo già scritto e lavoro ancora al 99%. Apri elenco e dettaglio due volte, poi riavvia. Ripeti con esito annullato, superato o danneggiato.
    Allora Un solo risultato valido, senza nuova chiamata al provider. Risultati annullati o superati non diventano attivi. Un risultato danneggiato non impedisce il recupero degli altri.

  # docs/playbook/riunioni.md · 07.7
  Scenario: QRI-062 07.7 · Esci durante una trascrizione e durante una sintesi
    Dato il simulatore di riunioni con sorgenti virtuali isolate e link intercettati per RIU-07 · Conservazione, interruzioni e ripristino
    Quando Esci durante una trascrizione e durante una sintesi. Ripeti dopo Annulla esplicito e con motore indisponibile.
    Allora Alla riapertura ripartono i soli lavori interrotti e autorizzati con motore disponibile. Le cancellazioni esplicite restano definitive. Una seconda riapertura non duplica il lavoro.

  # docs/playbook/riunioni.md · 07.8
  Scenario: QRI-063 07.8 · Esegui una prova lunga su due tracce sintetiche da due ore e una riapertura da copia portabile
    Dato il simulatore di riunioni con sorgenti virtuali isolate e link intercettati per RIU-07 · Conservazione, interruzioni e ripristino
    Quando Esegui una prova lunga su due tracce sintetiche da due ore e una riapertura da copia portabile. Campiona inizio, centro e fine.
    Allora Confronta frame per sorgente, orari e lacune. Percorsi relativi validi nella copia. Annotare memoria, spazio e tempi di recupero. Distinguere simulazione accelerata e acquisizione in tempo reale.

  # docs/playbook/riunioni.md · 07.9
  Scenario: QRI-064 07.9 · Simula il riavvio del registratore con 50 s salvati su 60 s
    Dato il simulatore di riunioni con sorgenti virtuali isolate e link intercettati per RIU-07 · Conservazione, interruzioni e ripristino
    Quando Simula il riavvio del registratore con 50 s salvati su 60 s. Resta in Posta e usa Apri Recupera. Con la risposta ritardata di 600 ms premi due volte Recupera audio. Torna in Posta durante la trascrizione e riapri la riunione a elaborazione conclusa.
    Allora L’avviso indica 00:50 su disco e apre il giusto ID. Una sola richiesta di recupero, una trascrizione e una sintesi. L’avviso di recupero scompare dopo l’aggiornamento. Restano una sola riga, l’indicazione delle interruzioni e l’audio ascoltabile. Prova automatica `recovery_from_mail_keeps_the_audio_and_starts_one_job_chain`.

  # docs/playbook/riunioni.md · 08.1
  Scenario: QRI-065 08.1 · Dal dialogo nativo `meeting_import` annulla, poi importa un campione per ciascun formato…
    Dato il simulatore di riunioni con sorgenti virtuali isolate e link intercettati per RIU-08 · Importazione, operazioni MCP ed esportazione
    Quando Dal dialogo nativo `meeting_import` annulla, poi importa un campione per ciascun formato WAV, MP3, M4A, AAC e FLAC. Prova anche file vuoto, formato non valido e copia interrotta.
    Allora Annullare la scelta non crea dati. Un file valido produce una registrazione con durata e campioni attesi. Un errore non pubblica un audio completo. Il file originale resta identico.

  # docs/playbook/riunioni.md · 08.2
  Scenario: QRI-066 08.2 · Da MCP esegui `register_file` sul WAV autorizzato, `import_meeting` e `get_meeting_job` fino…
    Dato il simulatore di riunioni con sorgenti virtuali isolate e link intercettati per RIU-08 · Importazione, operazioni MCP ed esportazione
    Quando Da MCP esegui `register_file` sul WAV autorizzato, `import_meeting` e `get_meeting_job` fino a esito finale. Ripeti con stessa chiave, poi stessa chiave e file diverso.
    Allora Un ID di riunione e un solo lavoro di importazione. Stesso esito per la ripetizione, `idempotency_conflict` per dati incompatibili. `read_meeting` conferma durata e audio.

  # docs/playbook/riunioni.md · 08.3
  Scenario: QRI-067 08.3 · Con profilo abilitato usa `transcribe_meeting` con revisione corrente
    Dato il simulatore di riunioni con sorgenti virtuali isolate e link intercettati per RIU-08 · Importazione, operazioni MCP ed esportazione
    Quando Con profilo abilitato usa `transcribe_meeting` con revisione corrente. Verifica `get_meeting_job`, `read_meeting_segments`, poi richiedi esplicitamente `summarize_meeting`. Ripeti con consenso IA disattivato.
    Allora Segmenti in ordine, versione attiva e sorgenti coerenti. La trascrizione MCP non avvia da sola la sintesi. Il profilo senza consenso riceve `permission_denied`, senza chiamate IA.

  # docs/playbook/riunioni.md · 08.4
  Scenario: QRI-068 08.4 · R8
    Dato il simulatore di riunioni con sorgenti virtuali isolate e link intercettati per RIU-08 · Importazione, operazioni MCP ed esportazione
    Quando R8. Usa `get_meeting_job` e `cancel_meeting_job` sulla stessa coppia riunione/lavoro. Prova lavoro assente, riunione assente, lavoro attivo di un altro client, lavoro dello stesso client e profilo di sola lettura.
    Allora Le prime due coppie danno `not_found` per entrambi i comandi. L’annullamento del lavoro altrui dà `operation_pending` lasciandolo in corso. Il proprio lavoro si può annullare. In sola lettura l’annullamento dà `permission_denied` anche per ID assente.

  # docs/playbook/riunioni.md · 08.5
  Scenario: QRI-069 08.5 · Usa `read_meeting` prima con opzioni predefinite, poi richiedendo note e trascrizione
    Dato il simulatore di riunioni con sorgenti virtuali isolate e link intercettati per RIU-08 · Importazione, operazioni MCP ed esportazione
    Quando Usa `read_meeting` prima con opzioni predefinite, poi richiedendo note e trascrizione. Aggiorna le note con `update_meeting_notes`, riprova sulla vecchia revisione.
    Allora Campi estesi solo se richiesti. Nuova nota e storico corretti. `revision_conflict` sulla vecchia revisione senza sovrascrittura.

  # docs/playbook/riunioni.md · 08.6
  Scenario: QRI-070 08.6 · Confronta `list_meetings` e `search_meetings` per riunione esclusa, eliminata e contenuto…
    Dato il simulatore di riunioni con sorgenti virtuali isolate e link intercettati per RIU-08 · Importazione, operazioni MCP ed esportazione
    Quando Confronta `list_meetings` e `search_meetings` per riunione esclusa, eliminata e contenuto storico. Su 205 segmenti prova pagine di 100, versione precedente e versione inesistente.
    Allora Contenuti esclusi assenti dalla ricerca, eliminati assenti anche dall’elenco. Pagine 100, 100, 5 senza duplicati. La versione esplicita non cambia quella attiva. Versione assente rifiutata.

  # docs/playbook/riunioni.md · 08.7
  Scenario: QRI-071 08.7 · Esegui `export_meeting` in Markdown, TXT e JSON su RIU-01
    Dato il simulatore di riunioni con sorgenti virtuali isolate e link intercettati per RIU-08 · Importazione, operazioni MCP ed esportazione
    Quando Esegui `export_meeting` in Markdown, TXT e JSON su RIU-01. Leggi ogni file con `read_file`. Ripeti su versione storica e registrazione incompleta.
    Allora Confronta titolo, versione selezionata, testo, note, decisioni, azioni, fonti e indicazione di eventuali lacune. Il contenuto selezionato non altera la riunione. Nessun allegato audio, credenziale o percorso privato superfluo.

  # docs/playbook/riunioni.md · 08.8
  Scenario: QRI-072 08.8 · Salva il verbale letto nel profilo temporaneo e allegalo in RIU-01
    Dato il simulatore di riunioni con sorgenti virtuali isolate e link intercettati per RIU-08 · Importazione, operazioni MCP ed esportazione
    Quando Salva il verbale letto nel profilo temporaneo e allegalo in RIU-01. Ripeti con una bozza MCP autorizzata. Da un profilo diverso prova a rileggere il file.
    Allora Stessi byte dopo download dal messaggio di prova. Il profilo non autorizzato riceve `permission_denied`. Nessun invio al di fuori della posta Sample.

  # docs/playbook/riunioni.md · 08.9
  Scenario: QRI-073 08.9 · Usa `create_task_from_source` con origine `meeting`
    Dato il simulatore di riunioni con sorgenti virtuali isolate e link intercettati per RIU-08 · Importazione, operazioni MCP ed esportazione
    Quando Usa `create_task_from_source` con origine `meeting`. Ripeti la richiesta, poi rileggi le attività e completa quella creata.
    Allora Un solo ID attività e riferimento alla riunione corretta. Lo stato dell’attività locale è distinguibile dalle caselle del verbale.
