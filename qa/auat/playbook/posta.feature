# language: it
@manual
Funzionalità: Qamille · Posta, composizione e allegati

  # docs/playbook/posta.md · P01
  Scenario: QPO-001 P01 · Account, Tutti gli account, ciascuna casella, Etichette chiuse e aperte, ciascuna etichetta
    Dato un profilo di prova isolato con i dati e i servizi di «Pannelli, righe e azioni»
    Quando Account, Tutti gli account, ciascuna casella, Etichette chiuse e aperte, ciascuna etichetta. Rimuovi una casella sintetica durante il rientro con la lettura sospesa.
    Allora Origine, titolo e righe concordano. Nessun dettaglio della casella rimossa, neppure dopo la risposta tardiva o annullando una ricerca.

  # docs/playbook/posta.md · P02
  Scenario: QPO-002 P02 · Posta in arrivo, Da fare, Posticipati, In attesa, Bozze, Inviati, Archivio, Cestino
    Dato un profilo di prova isolato con i dati e i servizi di «Pannelli, righe e azioni»
    Quando Posta in arrivo, Da fare, Posticipati, In attesa, Bozze, Inviati, Archivio, Cestino
    Allora Verifica una riga nota presente e una esclusa, cartella vuota e ritorno. Bozze avvisa che restano su questo computer fino all’invio. Per Cestino simula anche recupero remoto.

  # docs/playbook/posta.md · P03
  Scenario: QPO-003 P03 · Tutte, Urgenti, Notifiche, Newsletter, Mostra altri messaggi
    Dato un profilo di prova isolato con i dati e i servizi di «Pannelli, righe e azioni»
    Quando Tutte, Urgenti, Notifiche, Newsletter, Mostra altri messaggi
    Allora Confronta i tipi, nessun duplicato alla pagina successiva. Il filtro rimane attivo e il totale non confonde caricati e visibili.

  # docs/playbook/posta.md · P04
  Scenario: QPO-004 P04 · Email, Conversazioni, espandi e richiudi riga, apri risposta, nascondi ramo, mostra un’altra…
    Dato un profilo di prova isolato con i dati e i servizi di «Pannelli, righe e azioni»
    Quando Email, Conversazioni, espandi e richiudi riga, apri risposta, nascondi ramo, mostra un’altra risposta
    Allora Ordine e indentazione corrispondono ai messaggi. Conteggi e stato letto si aggiornano anche oltre la prima pagina.

  # docs/playbook/posta.md · P05
  Scenario: QPO-005 P05 · Frecce su e giù, Apri, precedente, successivo, Torna ai messaggi
    Dato un profilo di prova isolato con i dati e i servizi di «Pannelli, righe e azioni»
    Quando Frecce su e giù, Apri, precedente, successivo, Torna ai messaggi
    Allora Estremi disabilitati. In vista stretta il solo spostamento del focus non marca letto. Indietro torna alla riga.

  # docs/playbook/posta.md · P06
  Scenario: QPO-006 P06 · Da, A, Tutti i destinatari, copia di ciascun indirizzo e oggetto, Dettagli, Nascondi e…
    Dato un profilo di prova isolato con i dati e i servizi di «Pannelli, righe e azioni»
    Quando Da, A, Tutti i destinatari, copia di ciascun indirizzo e oggetto, Dettagli, Nascondi e Chiudi dettagli
    Allora Controlla gli appunti di test e confronta casella, categoria, cartella e data con l’originale.

  # docs/playbook/posta.md · P07
  Scenario: QPO-007 P07 · Disattiva Blocca immagini remote
    Dato un profilo di prova isolato con i dati e i servizi di «Pannelli, righe e azioni»
    Quando Disattiva Blocca immagini remote. Prova immagini esterne e incorporate, link web simulato, mailto valido e non valido, copia nel corpo.
    Allora Le immagini remote si caricano all'apertura senza ulteriore conferma. Quelle contenute nel messaggio sono al loro posto dopo il testo, anche in una PEC e in un messaggio allegato. Nessuna navigazione della finestra principale o invio spontaneo. Per il blocco attivo vedi V09.

  # docs/playbook/posta.md · P08
  Scenario: QPO-008 P08 · Rispondi, Rispondi a tutti, Inoltra da barra, menu compatto e tasto destro
    Dato un profilo di prova isolato con i dati e i servizi di «Pannelli, righe e azioni»
    Quando Rispondi, Rispondi a tutti, Inoltra da barra, menu compatto e tasto destro
    Allora Identico bersaglio. Controlla destinatari, Re/Fwd e citazione, con l’intestazione nella lingua dell’app. Rispondi a un proprio messaggio va ai suoi destinatari, non a sé stessi. Per un messaggio senza oggetto resta solo «Re:» o «Fwd:». Inoltra porta gli allegati dell’originale. Da una risposta fuori vista resta possibile rispondere, non modificarla.

  # docs/playbook/posta.md · P09
  Scenario: QPO-009 P09 · Fissa, Rimuovi fissaggio, Segna come letto, Segna come non letto, Completa, Archivia,…
    Dato un profilo di prova isolato con i dati e i servizi di «Pannelli, righe e azioni»
    Quando Fissa, Rimuovi fissaggio, Segna come letto, Segna come non letto, Completa, Archivia, Cestino, Sposta in Posta in arrivo
    Allora Verifica singolarmente flag, contatori e cartella prima e dopo Annulla, scadenza e sincronizzazione. In Inviati e in Archivio Archivia è spento.

  # docs/playbook/posta.md · P10
  Scenario: QPO-010 P10 · Posticipa a domani, Posticipa a…, Annulla posticipo, Metti da parte
    Dato un profilo di prova isolato con i dati e i servizi di «Pannelli, righe e azioni»
    Quando Posticipa a domani, Posticipa a…, Annulla posticipo, Metti da parte
    Allora Verifica l’uscita dalla cartella, la data locale di rientro, il ritorno immediato e il gruppo senza data. Quando il messaggio esce dall’elenco si apre il successivo.

  # docs/playbook/posta.md · P11
  Scenario: QPO-011 P11 · Da fare entro…, Togli la scadenza, Aspetto una risposta, cambia data, Non aspetto più una…
    Dato un profilo di prova isolato con i dati e i servizi di «Pannelli, righe e azioni»
    Quando Da fare entro…, Togli la scadenza, Aspetto una risposta, cambia data, Non aspetto più una risposta
    Allora Ogni preset e data manuale produce il timestamp previsto, inclusi cambio d’ora, fine mese e annullamento.

  # docs/playbook/posta.md · P12
  Scenario: QPO-012 P12 · Casella sopra l’elenco (seleziona caricati), Ctrl+A, spunta singola, Ctrl+clic, Shift+clic…
    Dato un profilo di prova isolato con i dati e i servizi di «Pannelli, righe e azioni»
    Quando Casella sopra l’elenco (seleziona caricati), Ctrl+A, spunta singola, Ctrl+clic, Shift+clic per un intervallo, spunta parziale, annulla selezione
    Allora Conta righe ed email distinte anche in conversazioni e gruppi. Cambio cartella, filtro o ricerca azzera le spunte. Dopo «Annulla selezione» o Esc le frecce, N, R ed E rispondono subito.

  # docs/playbook/posta.md · P13
  Scenario: QPO-013 P13 · Ogni voce abilitata nella barra multipla e menu di riga, con selezione mista letti/non letti
    Dato un profilo di prova isolato con i dati e i servizi di «Pannelli, righe e azioni»
    Quando Ogni voce abilitata nella barra multipla e menu di riga, con selezione mista letti/non letti
    Allora Verifica il risultato su ciascun ID spuntato. Clic destro su una riga esterna agisce solo su quella. I comandi per singola risposta non agiscono in massa.

  # docs/playbook/posta.md · P14
  Scenario: QPO-014 P14 · Annulla, Ctrl+Z, Ignora un errore, ignora gruppo, Rinuncia, chiusura con operazioni in corso
    Dato un profilo di prova isolato con i dati e i servizi di «Pannelli, righe e azioni»
    Quando Annulla, Ctrl+Z, Ignora un errore, ignora gruppo, Rinuncia, chiusura con operazioni in corso
    Allora Ripristina l’azione richiesta. Ctrl+Z nella bozza riguarda il testo. Ignorare l’avviso non ripete l’operazione.

  # docs/playbook/posta.md · P15
  Scenario: QPO-015 P15 · Sincronizza, Riprova, apri attività e cronologia, conferma o rifiuta letture pregresse
    Dato un profilo di prova isolato con i dati e i servizi di «Pannelli, righe e azioni»
    Quando Sincronizza, Riprova, apri attività e cronologia, conferma o rifiuta letture pregresse
    Allora Una richiesta per azione. Durante una sincronizzazione il pulsante è spento. Verifica i due account separatamente, indicatore bloccato, errori recuperabili e contatori dopo riavvio.

  # docs/playbook/posta.md · P16
  Scenario: QPO-016 P16 · Riassumi con l’IA, Nascondi riassunto, cambia messaggio durante l’attesa
    Dato un profilo di prova isolato con i dati e i servizi di «Pannelli, righe e azioni»
    Quando Riassumi con l’IA, Nascondi riassunto, cambia messaggio durante l’attesa
    Allora Riassunto associato alla fonte. In caso di errore appare il motivo dato dal servizio, mai un riassunto, e il corpo resta leggibile. Nessun trasferimento senza consenso.

  # docs/playbook/posta.md · P17
  Scenario: QPO-017 P17 · Consegna due risposte a una mail non ancora ricevuta e un altro scambio nella stessa casella
    Dato un profilo di prova isolato con i dati e i servizi di «Pannelli, righe e azioni»
    Quando Consegna due risposte a una mail non ancora ricevuta e un altro scambio nella stessa casella. Consegna poi la mail mancante, che risponde all'altro scambio. Fai arrivare gli stessi messaggi anche nella seconda casella, tranne quella mail. Infine eliminala definitivamente.
    Allora Nella prima casella le righe diventano una conversazione e tornano due dopo l'eliminazione. Nella seconda restano separate. Nessun messaggio invariato torna in attesa di indicizzazione.

  # docs/playbook/posta.md · P18
  Scenario: QPO-018 P18 · Prepara una PEC con accettazione, consegna e risposta in Posta in arrivo, il messaggio…
    Dato un profilo di prova isolato con i dati e i servizi di «Pannelli, righe e azioni»
    Quando Prepara una PEC con accettazione, consegna e risposta in Posta in arrivo, il messaggio partito in Inviati e un altro della stessa conversazione in Spam. Espandi la riga e archiviala. Annulla e ripeti.
    Allora Il conteggio esclude Inviati e Spam. Vanno in Archivio soltanto i messaggi in Posta in arrivo. La copia in Inviati resta leggibile nella conversazione. Annulla riporta gli stessi messaggi.

  # docs/playbook/posta.md · P19
  Scenario: QPO-019 P19 · Apri una casella di prova con almeno 5.000 messaggi, molti con la stessa data
    Dato un profilo di prova isolato con i dati e i servizi di «Pannelli, righe e azioni»
    Quando Apri una casella di prova con almeno 5.000 messaggi, molti con la stessa data. Scorri la Posta in arrivo oltre la decima pagina, per conversazioni e per messaggi, in un account e in Tutti gli account. Mentre scorri consegna una mail nuova e archivia la terza riga. Ripeti cambiando account durante il caricamento.
    Allora Le pagine arrivano senza attese visibili. Nessuna riga manca o compare due volte. La riga selezionata resta selezionata e la lista non torna in cima. Il totale segue la mail nuova e quella archiviata. Nessuna riga dell'account precedente.

  # docs/playbook/posta.md · P20
  Scenario: QPO-020 P20 · Con Tieni tutta la posta offline spento prova senza rete in due modi: il nome del server non…
    Dato un profilo di prova isolato con i dati e i servizi di «Pannelli, righe e azioni»
    Quando Con Tieni tutta la posta offline spento prova senza rete in due modi: il nome del server non si risolve, poi una regola del firewall blocca il solo Qamille. In entrambi apri un messaggio già letto da quando Qamille è aperto, uno mai aperto (non l’ultimo arrivato: Qamille ha già il testo di quelli annunciati da una notifica e di quello che apre all’avvio), premi freccia giù e freccia su, archivialo dal menu della riga, poi invia un messaggio e lascia scadere il tempo per annullare. Ridai la rete e premi «Riprova» nel lettore. Ripeti l’invio con un alias.
    Allora Il messaggio già letto si apre. Per quello mai aperto il lettore dice «Connettiti per leggere il messaggio»: la riga resta selezionata e non letta, le frecce vanno avanti da quella riga, l’archiviazione passa al messaggio seguente. L’invio resta in coda in cima alla pagina, con il motivo, i secondi e «Rinuncia». Nessun «Invio da verificare» né «Impossibile confermare». Quando la rete torna parte una volta sola e il messaggio non aperto si apre.

  # docs/playbook/posta.md · P21
  Scenario: QPO-021 P21 · Fai fallire un’azione, poi due, e lasciane una in attesa della rete
    Dato un profilo di prova isolato con i dati e i servizi di «Pannelli, righe e azioni»
    Quando Fai fallire un’azione, poi due, e lasciane una in attesa della rete. Guarda Posta, Calendario, Rubrica, Impostazioni e una bozza aperta a 390, 1000 e 1440 px, in chiaro e in scuro.
    Allora Gli avvisi stanno in cima alla pagina, che scende per fare posto, e non coprono pulsanti, menu, celle o campi. Due o più errori sono un solo avviso «n azioni non confermate». «Ignora», «Ignora tutte» e «Rinuncia» li tolgono e il fuoco resta nella pagina.

  # docs/playbook/posta.md · P22
  Scenario: QPO-022 P22 · Collega due account Google, stacca la rete e aspetta la sincronizzazione di posta,…
    Dato un profilo di prova isolato con i dati e i servizi di «Pannelli, righe e azioni»
    Quando Collega due account Google, stacca la rete e aspetta la sincronizzazione di posta, calendario e contatti senza chiudere nulla. Poi, con la rete, togli a Qamille l’accesso di una casella dalla pagina dell’account Google e premi «Sincronizza posta».
    Allora Un solo avviso alla volta dice che Google non è raggiungibile e se ne va da solo dopo dieci secondi. Resta la striscia «Sincronizzazione non riuscita» con «Riprova» sotto la barra del titolo, e nessun avviso copre la pagina. Senza accesso un solo avviso «Sincronizzazione non completata» nomina la casella e invita a ricollegarla.

  # docs/playbook/posta.md · P23
  Scenario: QPO-023 P23 · Apri un invito ricevuto da Google Calendar
    Dato un profilo di prova isolato con i dati e i servizi di «Pannelli, righe e azioni»
    Quando Apri un invito ricevuto da Google Calendar. Guarda gli allegati, il numero nella lista e la stampa, cerca `filename:invite.ics`, poi inoltralo ed esportalo in `.eml`. Apri anche un messaggio con un solo calendario senza nome.
    Allora Compare solo `invite.ics` e gli allegati sono 1 anche in stampa. La ricerca lo trova. L’inoltro e il file esportato contengono ancora le due parti. Il calendario senza nome resta visibile e si apre.

  # docs/playbook/posta.md · P24
  Scenario: QPO-024 P24 · Senza rete sposta un messaggio nel Cestino, lascia scadere il tempo per annullare e…
    Dato un profilo di prova isolato con i dati e i servizi di «Pannelli, righe e azioni»
    Quando Senza rete sposta un messaggio nel Cestino, lascia scadere il tempo per annullare e riportalo in Posta in arrivo. Ridai la rete. Ripeti con Archivia e poi Fissa sullo stesso messaggio.
    Allora Le modifiche dello stesso messaggio partono insieme e vale l’ultimo spostamento. Il primo messaggio resta in Posta in arrivo e non torna nel Cestino. Il secondo è in Archivio e fissato. Nessuna azione resta in attesa.

  # docs/playbook/posta.md · P25
  Scenario: QPO-025 P25 · Con la rete attiva fai rispondere il simulatore con un errore mentre apri un messaggio mai…
    Dato un profilo di prova isolato con i dati e i servizi di «Pannelli, righe e azioni»
    Quando Con la rete attiva fai rispondere il simulatore con un errore mentre apri un messaggio mai aperto. Togli l’errore e premi «Riprova» nel lettore.
    Allora Il lettore dice «Impossibile aprire il messaggio», con il motivo e «Riprova». La riga resta selezionata e non letta e le frecce vanno avanti da quella riga. Dopo «Riprova» il messaggio si apre.

  # docs/playbook/posta.md · P26
  Scenario: QPO-026 P26 · Apri «Nuovo messaggio» e lascialo aperto
    Dato un profilo di prova isolato con i dati e i servizi di «Pannelli, righe e azioni»
    Quando Apri «Nuovo messaggio» e lascialo aperto. Completa quattro messaggi uno dopo l’altro entro il tempo di Annulla, poi archiviane un quinto. Ripeti selezionandone quattro e completandoli insieme. Guarda a 1000 e 1440 px, in chiaro e in scuro. Porta il puntatore sugli avvisi, poi apri la pila anche dal numero degli avvisi dietro. Premi Annulla sull’avviso dei quattro. Ripeti e chiudi un avviso con la croce, poi premi Ctrl+Z prima della scadenza. Completane di nuovo quattro insieme dalla barra e premi subito Ctrl+Z; poi completane tre uno dopo l’altro e premi Ctrl+Z tre volte. Infine selezionane almeno cinquanta, completali insieme e premi Annulla quando il tempo sta per finire.
    Allora Un solo avviso «Segnato come fatto: 4 messaggi», con il tempo dell’ultimo; il numero scende man mano che il tempo dei primi scade. L’archiviato ha un avviso suo, davanti agli altri nella pila. La pila si apre verso l’alto e si richiude quando il puntatore se ne va. Nessuna riga «accodati in locale». Con un solo avviso «Invia», allegati e firma della bozza restano visibili e si possono premere. Annulla riporta i quattro messaggi che l’avviso contava. La croce toglie solo l’avviso: l’azione resta, e Ctrl+Z la annulla ancora. Dalla barra un solo Ctrl+Z riporta i quattro messaggi; i tre completati uno alla volta tornano uno per pressione. I cinquanta completati insieme hanno un tempo solo: il numero non scende e tornano tutti.

  # docs/playbook/posta.md · P27
  Scenario: QPO-065 P27 · Due Esc separano la chiusura del menu dalla fine della selezione
    Dato il profilo Sample isolato di Windows in italiano con elenco e lettore affiancati
    E in «Tutti gli account» vedo «Posta in arrivo» con il filtro «Tutte»
    E «Q4 proposal: can you review by Thursday?» è aperta nel lettore e risulta letta
    E «Design review moved to 3 pm» ha il pallino di messaggio da leggere
    Quando faccio Ctrl+clic sull’oggetto della proposta Q4
    E faccio Ctrl+clic sull’oggetto di «Design review moved to 3 pm»
    Allora vedo «2 selezionati» e la proposta Q4 resta aperta
    Quando faccio clic destro sull’oggetto di «Design review moved to 3 pm»
    Allora il menu contiene «Segna come letto» e «Segna come non letto» ma non «Rispondi»
    Quando premo Esc una volta
    Allora il menu si chiude e restano le due spunte e «2 selezionati»
    E la proposta Q4 resta aperta e la revisione resta da leggere
    Quando premo Esc una seconda volta
    Allora spariscono la barra di selezione e le due spunte
    Quando premo Maiusc+F10 senza fare altri clic
    Allora sulla riga della revisione si apre il menu con «Rispondi» e «Segna come letto» ma senza «Segna come non letto»
    Quando premo Esc
    Allora il menu si chiude e la proposta Q4 resta aperta
    E solo la revisione tra le due righe ha ancora il pallino di messaggio da leggere

  # docs/playbook/posta.md · P28
  Scenario: QPO-066 P28 · L’avviso di più messaggi elenca gli oggetti e ogni riga ha il suo Annulla
    Dato il profilo Sample isolato di Windows in italiano con elenco e lettore affiancati
    E in «Tutti gli account» vedo «Posta in arrivo» con il filtro «Tutte»
    E vedo «Design review moved to 3 pm», «Dinner on Saturday?» e «Photos from the trip»
    Quando archivio «Design review moved to 3 pm», poi «Dinner on Saturday?», poi «Photos from the trip», entro il tempo di Annulla
    Allora vedo un solo avviso «Archiviato: 3 messaggi» con «Annulla» e una freccia
    Quando fermo il puntatore sull’avviso
    Allora l’avviso elenca i tre oggetti e il primo è «Photos from the trip»
    E ogni riga ha il suo «Annulla»
    E i pulsanti dell’avviso restano sotto il puntatore
    Quando allontano il puntatore dall’avviso
    Allora l’elenco si chiude e l’avviso resta
    Quando premo la freccia dell’avviso
    Allora l’elenco resta aperto anche con il puntatore lontano
    Quando premo «Annulla» sulla riga «Photos from the trip»
    Allora «Photos from the trip» torna in «Posta in arrivo»
    E l’avviso dice «Archiviato: 2 messaggi» e la prima riga è «Dinner on Saturday?»
    Quando premo «Annulla» sulla prima riga
    Allora «Dinner on Saturday?» torna in «Posta in arrivo»
    E l’avviso dice l’oggetto del messaggio rimasto, senza elenco e senza freccia
    Quando premo «Annulla» dell’avviso
    Allora «Design review moved to 3 pm» torna in «Posta in arrivo» e l’avviso se ne va

  # docs/playbook/posta.md · P28
  Scenario: QPO-067 P28 · L’elenco di un avviso mostra cinque righe, scorre, e Annulla dell’avviso riporta il resto
    Dato il profilo Sample isolato di Windows in italiano con elenco e lettore affiancati
    E in «Tutti gli account» vedo «Posta in arrivo» con il filtro «Tutte» e almeno sette messaggi
    Quando seleziono sette messaggi e premo «Archivia» nella barra
    Allora vedo un solo avviso «Archiviato: 7 messaggi»
    Quando porto il fuoco sulla freccia dell’avviso con Tab e premo Invio
    Allora l’elenco mostra cinque righe e scorrendo raggiungo la sesta e la settima
    Quando premo «Annulla» su una riga a metà dell’elenco
    Allora torna in «Posta in arrivo» solo quel messaggio e l’avviso dice «Archiviato: 6 messaggi»
    Quando premo «Annulla» dell’avviso
    Allora tornano gli altri sei messaggi e l’avviso se ne va

  # docs/playbook/posta.md · Q01
  Scenario: QPO-027 Q01 · Ctrl+K, scrivi, Invio, suggerimento persona, ricerca recente, Esc e cancella
    Dato un profilo di prova isolato con i dati e i servizi di «Ricerca»
    Quando Ctrl+K, scrivi, Invio, suggerimento persona, ricerca recente, Esc e cancella
    Allora Una sola ricerca attiva, corrispondenze evidenziate. Più parole si trovano in qualsiasi ordine, una frase esatta solo tra virgolette, un trattino isolato non esclude nulla. Le persone proposte sono quelle a cui si scrive di più. Ritarda la prima risposta e controlla che non sostituisca la seconda.

  # docs/playbook/posta.md · Q02
  Scenario: QPO-028 Q02 · Non letti, Con allegato, Oggi, Ultimi 7 giorni, Fissati, Da fare
    Dato un profilo di prova isolato con i dati e i servizi di «Ricerca»
    Quando Non letti, Con allegato, Oggi, Ultimi 7 giorni, Fissati, Da fare
    Allora Confronta ogni filtro rapido con la query equivalente. Ripeti in caselle distinte. Se l’indice non ha ancora letto qualche messaggio, «Con allegato» dice che i risultati sono parziali e in quanti mancano gli allegati.

  # docs/playbook/posta.md · Q03
  Scenario: QPO-029 Q03 · Filtri avanzati, Da, A, copia, oggetto, testo, etichetta, categoria
    Dato un profilo di prova isolato con i dati e i servizi di «Ricerca»
    Quando Filtri avanzati, Da, A, copia, oggetto, testo, etichetta, categoria
    Allora Prova uno e più valori, accenti e spazi. Includi una mail che differisce solo per quel campo.

  # docs/playbook/posta.md · Q04
  Scenario: QPO-030 Q04 · Qualsiasi data, oggi, ieri, ultimi 7 giorni, mese scorso, giorno preciso, intervallo,…
    Dato un profilo di prova isolato con i dati e i servizi di «Ricerca»
    Quando Qualsiasi data, oggi, ieri, ultimi 7 giorni, mese scorso, giorno preciso, intervallo, intorno a una data e ± giorni
    Allora Verifica estremi inclusi, fuso, mezzanotte, data impossibile e intervallo invertito.

  # docs/playbook/posta.md · Q05
  Scenario: QPO-031 Q05 · Allegato indifferente, presente, nome e tipo, cartella, stato, tutti gli account
    Dato un profilo di prova isolato con i dati e i servizi di «Ricerca»
    Quando Allegato indifferente, presente, nome e tipo, cartella, stato, tutti gli account
    Allora Prova ogni opzione del selettore. Spam e Cestino compaiono solo se richiesti.

  # docs/playbook/posta.md · Q06
  Scenario: QPO-032 Q06 · Applica, modifica e rimuovi singolo filtro, Azzera, Mostra operatori, Copia ricerca
    Dato un profilo di prova isolato con i dati e i servizi di «Ricerca»
    Quando Applica, modifica e rimuovi singolo filtro, Azzera, Mostra operatori, Copia ricerca
    Allora Ricostruisci la stessa ricerca dal testo. Azzera restituisce l’insieme originario. Verifica appunti non disponibili.

  # docs/playbook/posta.md · Q07
  Scenario: QPO-033 Q07 · Ordina per recenti, pertinenza e vicinanza alla data, carica altra pagina
    Dato un profilo di prova isolato con i dati e i servizi di «Ricerca»
    Quando Ordina per recenti, pertinenza e vicinanza alla data, carica altra pagina
    Allora Confronta chiavi e ID al confine tra pagine. Nessuna perdita o ripetizione.

  # docs/playbook/posta.md · Q08
  Scenario: QPO-034 Q08 · Query invalida, Correggi, Cerca come testo, ultima ricerca valida
    Dato un profilo di prova isolato con i dati e i servizi di «Ricerca»
    Quando Query invalida, Correggi, Cerca come testo, ultima ricerca valida
    Allora Distingui errore, zero risultati e copertura parziale. Mantieni i risultati precedenti identificabili.

  # docs/playbook/posta.md · Q09
  Scenario: QPO-035 Q09 · Non la trovo, Amplia, estendi a tutte le caselle, Annulla modifica
    Dato un profilo di prova isolato con i dati e i servizi di «Ricerca»
    Quando Non la trovo, Amplia, estendi a tutte le caselle, Annulla modifica
    Allora Verifica che solo il vincolo indicato cambi. Il ritorno ripristina query, selezione, ordinamento e posizione.

  # docs/playbook/posta.md · Q10
  Scenario: QPO-036 Q10 · Cerca sul server, Altri risultati, Annulla, Riprova dopo interruzione
    Dato un profilo di prova isolato con i dati e i servizi di «Ricerca»
    Quando Cerca sul server, Altri risultati, Annulla, Riprova dopo interruzione
    Allora Con 70 risultati verifica 50 poi 70 unici. Cambia query e account durante la richiesta. Nessun risultato tardivo mescolato.

  # docs/playbook/posta.md · Q11
  Scenario: QPO-037 Q11 · Tieni aperto Q4, rallenta la lettura di Design review, selezionalo e cerca Q4
    Dato un profilo di prova isolato con i dati e i servizi di «Ricerca»
    Quando Tieni aperto Q4, rallenta la lettura di Design review, selezionalo e cerca Q4. Rilascia la risposta quando arriva la lista. Ripeti senza alcuna mail aperta all’inizio.
    Allora Solo Q4 nei risultati. Il lettore conserva Q4 se già aperto. Design review resta non letto e il contatore torna al valore iniziale.

  # docs/playbook/posta.md · Q12
  Scenario: QPO-038 Q12 · Da Work cerca Dinner, amplia a tutti gli account e poi seleziona Personal
    Dato un profilo di prova isolato con i dati e i servizi di «Ricerca»
    Quando Da Work cerca Dinner, amplia a tutti gli account e poi seleziona Personal. Ripeti cambiando invece da conversazioni a messaggi.
    Allora Prima del cambio si può annullare l’ampliamento. Dopo il cambio scompare Annulla modifica. Nessuna pagina né selezione precedente può sostituire la nuova vista.

  # docs/playbook/posta.md · Q13
  Scenario: QPO-039 Q13 · Metti in pausa l’indicizzazione, fai arrivare un messaggio con un file `.csv` e uno senza file
    Dato un profilo di prova isolato con i dati e i servizi di «Ricerca»
    Quando Metti in pausa l’indicizzazione, fai arrivare un messaggio con un file `.csv` e uno senza file. Cerca `type:csv`, `filename:` con il suo nome, `has:attachment` e `-has:attachment`, poi «Cerca sul server». Riattiva l’indicizzazione, aspetta che finisca e ripeti.
    Allora In pausa nessuno dei due compare e si legge «Allegati ancora da leggere in 2 messaggi.» «Cerca sul server» porta la riga giusta. Dopo, il messaggio con il file compare con le prime tre ricerche, l’altro con la quarta, e l’avviso non c’è più.

  # docs/playbook/posta.md · C01
  Scenario: QPO-040 C01 · Nuovo messaggio da pulsante, tastiera, contatto, link mailto e palette
    Dato un profilo di prova isolato con i dati e i servizi di «Compositore, file e stampa»
    Quando Nuovo messaggio da pulsante, tastiera, contatto, link mailto e palette
    Allora Una sola scheda. Confronta campi precompilati e mittente. Nessuna consegna prima di Invia.

  # docs/playbook/posta.md · C02
  Scenario: QPO-041 C02 · Da, ogni account e alias, cambio mittente dopo la firma
    Dato un profilo di prova isolato con i dati e i servizi di «Compositore, file e stampa»
    Quando Da, ogni account e alias, cambio mittente dopo la firma
    Allora Indirizzo, firma e posizione coerenti. Con mittente rimosso l’invio si blocca e il testo rimane.

  # docs/playbook/posta.md · C03
  Scenario: QPO-042 C03 · A, Cc, Ccn, mostra suggerimenti, seleziona con mouse o tastiera, incolla, cancella, rimuovi…
    Dato un profilo di prova isolato con i dati e i servizi di «Compositore, file e stampa»
    Quando A, Cc, Ccn, mostra suggerimenti, seleziona con mouse o tastiera, incolla, cancella, rimuovi uno o tutti
    Allora Verifica nome, indirizzo e campo di ogni destinatario. Prova doppioni, indirizzo invalido, ultimo valore senza Invio e campo vuoto.

  # docs/playbook/posta.md · C04
  Scenario: QPO-043 C04 · Oggetto e corpo vuoti, lunghi, Unicode, incolla testo semplice e formattato
    Dato un profilo di prova isolato con i dati e i servizi di «Compositore, file e stampa»
    Quando Oggetto e corpo vuoti, lunghi, Unicode, incolla testo semplice e formattato
    Allora Riapri la bozza, controlla interruzioni, emoji e contenuto ammesso. Nessuna formattazione attiva estranea. Con l’oggetto vuoto Invia fa prima la domanda di PU07.

  # docs/playbook/posta.md · C05
  Scenario: QPO-044 C05 · Seleziona due parole
    Dato un profilo di prova isolato con i dati e i servizi di «Compositore, file e stampa»
    Quando Seleziona due parole. Aziona ogni pulsante visibile della barra editor e ogni opzione del menu di blocco, inclusi grassetto, corsivo, elenchi, titoli e citazione
    Allora Una prova distinta per formato. Verifica selezione, stato premuto, annulla, ripristina, salva e riapri. Rimuovi formato lascia solo il testo previsto.

  # docs/playbook/posta.md · C06
  Scenario: QPO-045 C06 · Firma, Nessuna firma, ogni firma salvata, prima e dopo il testo citato, apri e chiudi citazione
    Dato un profilo di prova isolato con i dati e i servizi di «Compositore, file e stampa»
    Quando Firma, Nessuna firma, ogni firma salvata, prima e dopo il testo citato, apri e chiudi citazione
    Allora Un’unica firma nella posizione corretta. Con «Ultima usata», dopo un invio senza firma il messaggio successivo parte senza firma. Un’immagine nella firma si vede anche in Gmail. Nessuna duplicazione alla riapertura o alla ricezione.

  # docs/playbook/posta.md · C07
  Scenario: QPO-046 C07 · Riduci, cambia scheda, riprendi, Salva e chiudi, chiudi da scheda, elimina e annulla
    Dato un profilo di prova isolato con i dati e i servizi di «Compositore, file e stampa»
    Quando Riduci, cambia scheda, riprendi, Salva e chiudi, chiudi da scheda, elimina e annulla
    Allora Preserva contenuto e focus della singola bozza. Un messaggio nuovo chiuso senza toccarlo non resta in Bozze. Simula salvataggi fuori ordine e chiusura immediata.

  # docs/playbook/posta.md · C08
  Scenario: QPO-047 C08 · Forza conflitto, salva modifiche come nuova bozza, scarta solo modifiche locali
    Dato un profilo di prova isolato con i dati e i servizi di «Compositore, file e stampa»
    Quando Forza conflitto, salva modifiche come nuova bozza, scarta solo modifiche locali
    Allora Prova i due rami da copie separate. La revisione esterna resta intatta. Nessuna copia senza richiesta.

  # docs/playbook/posta.md · C09
  Scenario: QPO-048 C09 · Allega file, annulla selettore, singolo e multiplo, stesso nome e contenuti diversi, file…
    Dato un profilo di prova isolato con i dati e i servizi di «Compositore, file e stampa»
    Quando Allega file, annulla selettore, singolo e multiplo, stesso nome e contenuti diversi, file sparito
    Allora Verifica elenco e dimensioni, nessun riferimento incompleto. Ripeti con disco pieno e bozza chiusa durante l’importazione.

  # docs/playbook/posta.md · C09a
  Scenario: QPO-049 C09a · Apri una bozza salvata, annota revisione e allegati
    Dato un profilo di prova isolato con i dati e i servizi di «Compositore, file e stampa»
    Quando Apri una bozza salvata, annota revisione e allegati. Annulla il selettore, attendi 2 secondi, riseleziona lo stesso file e attendi altri 2 secondi
    Allora La revisione resta identica. Nessun altro salvataggio, nessun doppione. Seleziona insieme il file esistente e uno nuovo. Solo il secondo si aggiunge.

  # docs/playbook/posta.md · C09b
  Scenario: QPO-050 C09b · Ritarda la conferma del salvataggio con il primo file
    Dato un profilo di prova isolato con i dati e i servizi di «Compositore, file e stampa»
    Quando Ritarda la conferma del salvataggio con il primo file. Riselezionalo prima della conferma. Ripeti dopo un salvataggio fallito e riprova
    Allora La prova di importazione simula anche una seconda prenotazione temporanea dello stesso file. Verifica che solo questa venga rilasciata. Il file resta leggibile fino al salvataggio riuscito. Riapri la bozza e confronta i byte.

  # docs/playbook/posta.md · C09c
  Scenario: QPO-051 C09c · Allega 15 MiB
    Dato un profilo di prova isolato con i dati e i servizi di «Compositore, file e stampa»
    Quando Allega 15 MiB. Seleziona insieme 4 MiB e 6 MiB più un byte. Ripeti con esattamente 4 e 6 MiB, poi riseleziona lo stesso file a limite raggiunto
    Allora Il primo gruppo viene rifiutato per intero senza lasciare file temporanei. Al limite di 26 214 400 byte restano tre allegati, anche dopo la riselezione. Trascina un EML aggiuntivo, verifica il rifiuto, togli il file da 6 MiB e riprova con un EML più piccolo. Controlla la prova del limite cumulativo.

  # docs/playbook/posta.md · C10
  Scenario: QPO-052 C10 · Trascina una mail e una selezione, ripeti, rimuovi il file centrale, cambia firma immediatamente
    Dato un profilo di prova isolato con i dati e i servizi di «Compositore, file e stampa»
    Quando Trascina una mail e una selezione, ripeti, rimuovi il file centrale, cambia firma immediatamente. Trascina un PDF e una cartella da Esplora file, incolla una schermata, poi celle copiate da Excel
    Allora Un EML per ID. PDF e schermata diventano allegati, la cartella è rifiutata con un avviso, le celle entrano come testo. Mail e file non inseriscono testo nell’editor. Conteggio corretto e pulsanti del fondo cliccabili senza attese.

  # docs/playbook/posta.md · C10a
  Scenario: QPO-053 C10a · Allega e invia fra due caselle vere un EML esportato da un’altra app, uno con righe di 200…
    Dato un profilo di prova isolato con i dati e i servizi di «Compositore, file e stampa»
    Quando Allega e invia fra due caselle vere un EML esportato da un’altra app, uno con righe di 200 caratteri, uno con accenti non codificati e uno con immagini e allegati propri. Apri ogni copia ricevuta in Qamille e in Gmail.
    Allora Arriva un solo allegato `.eml` per messaggio, con dentro testo, immagini e file suoi. Nessuna parte dell’EML compare sciolta fra gli allegati.

  # docs/playbook/posta.md · C10b
  Scenario: QPO-054 C10b · Allega un file di zero byte insieme a uno normale e premi Invia, da una casella Gmail e da…
    Dato un profilo di prova isolato con i dati e i servizi di «Compositore, file e stampa»
    Quando Allega un file di zero byte insieme a uno normale e premi Invia, da una casella Gmail e da una PEC. Scegli «Torna alla bozza», poi di nuovo Invia e «Invia comunque». Programma lo stesso messaggio.
    Allora La domanda «Vuoi controllare il messaggio?» nomina il file vuoto. «Torna alla bozza» non spedisce nulla, «Invia comunque» spedisce una volta: con Gmail il destinatario riceve solo l’altro file. Un invio programmato non chiede.

  # docs/playbook/posta.md · C11
  Scenario: QPO-055 C11 · Invia, doppio clic, annulla subito, lascia scadere, riprova solo dopo esito noto
    Dato un profilo di prova isolato con i dati e i servizi di «Compositore, file e stampa»
    Quando Invia, doppio clic, annulla subito, lascia scadere, riprova solo dopo esito noto. Ripeti con «In allegato» senza file e con l’oggetto vuoto.
    Allora Una consegna al massimo. La domanda prima dell’invio è una sola, anche per una PEC, e il tempo per annullare parte dopo la risposta. Vedi PU04–PU09. Senza destinatari, con un indirizzo sbagliato (l’errore lo nomina) o durante importazione niente invio. L’anteprima respinge la consegna e conserva la bozza.

  # docs/playbook/posta.md · C11a
  Scenario: QPO-056 C11a · Scrivi a te stesso dalla stessa casella Gmail, sincronizza e guarda Posta in arrivo e…
    Dato un profilo di prova isolato con i dati e i servizi di «Compositore, file e stampa»
    Quando Scrivi a te stesso dalla stessa casella Gmail, sincronizza e guarda Posta in arrivo e Inviati, per conversazioni e per messaggi. Cerca `in:sent`, rispondi a quel messaggio, poi in Inviati premi Archivia e infine Cestino.
    Allora Il messaggio compare una volta per cartella, il totale di Inviati cresce di uno e la conversazione resta una sola. Archivia lo toglie dalla Posta in arrivo e lo lascia in Inviati. Cestino lo toglie da entrambe.

  # docs/playbook/posta.md · C12
  Scenario: QPO-057 C12 · Anteprima, Pagine, Testo, precedente, successiva, zoom, ricarica, Riprova, testo estratto e…
    Dato un profilo di prova isolato con i dati e i servizi di «Compositore, file e stampa»
    Quando Anteprima, Pagine, Testo, precedente, successiva, zoom, ricarica, Riprova, testo estratto e Chiudi
    Allora Una prova per formato supportato ed errore. Verifica prima e ultima pagina, contenuto accessibile, nessun cambio di mail sottostante.

  # docs/playbook/posta.md · C13
  Scenario: QPO-058 C13 · Apri messaggio allegato, intestazione, allegato interno, Apri come file, Scarica, Apri e…
    Dato un profilo di prova isolato con i dati e i servizi di «Compositore, file e stampa»
    Quando Apri messaggio allegato, intestazione, allegato interno, Apri come file, Scarica, Apri e mostra cartella dove consentito. Ripeti con un file ricevuto di zero byte
    Allora Controlla il file esatto. Se il formato non può essere aperto, resta il salvataggio. Annulla non produce una nuova copia. Per un file vuoto si legge «Il file è vuoto.» e la copia salvata è di 0 byte.

  # docs/playbook/posta.md · C14
  Scenario: QPO-059 C14 · Stampa email, conversazione e selezionati, Chiudi anteprima, Stampa / Salva PDF, annulla…
    Dato un profilo di prova isolato con i dati e i servizi di «Compositore, file e stampa»
    Quando Stampa email, conversazione e selezionati, Chiudi anteprima, Stampa / Salva PDF, annulla dialogo di sistema
    Allora Controlla quantità, ordine, campi, allegati elencati e leggibilità delle pagine. Al rientro nessuna azione pendente.

  # docs/playbook/posta.md · C15
  Scenario: QPO-060 C15 · Scarica .eml e .mbox, annulla e conferma, esporta conversazioni miste
    Dato un profilo di prova isolato con i dati e i servizi di «Compositore, file e stampa»
    Quando Scarica .eml e .mbox, annulla e conferma, esporta conversazioni miste
    Allora Riapri con lettore indipendente. Verifica intestazioni, allegati e una copia per messaggio, inclusi i corpi con righe che iniziano per «From ».

  # docs/playbook/posta.md · C16
  Scenario: QPO-061 C16 · Seleziona un frammento e prova separatamente grassetto, corsivo, sottolineato, elenco…
    Dato un profilo di prova isolato con i dati e i servizi di «Compositore, file e stampa»
    Quando Seleziona un frammento e prova separatamente grassetto, corsivo, sottolineato, elenco numerato e puntato, formato blocco, collegamento, rimuovi formato, copia formato, annulla e ripeti
    Allora Controlla l’attributo solo sul testo scelto, il ritorno allo stato precedente e la rilettura dopo salvataggio. Per i link prova creazione, modifica, annullamento e rimozione.

  # docs/playbook/posta.md · C17
  Scenario: QPO-062 C17 · Ritarda la creazione, fai doppio clic su Nuovo messaggio e completa la richiesta
    Dato un profilo di prova isolato con i dati e i servizi di «Compositore, file e stampa»
    Quando Ritarda la creazione, fai doppio clic su Nuovo messaggio e completa la richiesta. Dopo l’apertura premi Nuovo un’altra volta. Ripeti con errore iniziale e nuovo tentativo.
    Allora Una sola prima bozza. La seconda apertura volontaria crea un ID distinto. Un errore consente di riprovare.

  # docs/playbook/posta.md · C18
  Scenario: QPO-063 C18 · Conferma un destinatario e ridigitalo con maiuscole diverse senza uscire dal campo
    Dato un profilo di prova isolato con i dati e i servizi di «Compositore, file e stampa»
    Quando Conferma un destinatario e ridigitalo con maiuscole diverse senza uscire dal campo. Attendi il salvataggio automatico. Ripeti in Cc e Ccn con nome tra virgolette contenente una virgola.
    Allora In ogni campo compare una sola copia con la prima grafia, anche nella bozza riletta prima di togliere il focus. Ccn resta privato.

  # docs/playbook/posta.md · C19
  Scenario: QPO-064 C19 · Modifica la bozza, simula un conflitto e fai fallire anche Salva modifiche come nuova bozza
    Dato un profilo di prova isolato con i dati e i servizi di «Compositore, file e stampa»
    Quando Modifica la bozza, simula un conflitto e fai fallire anche Salva modifiche come nuova bozza. Ripristina la scrittura e riprova. Ripeti scartando le modifiche locali.
    Allora Fino alla conferma resta solo l’originale intatto e il testo è recuperabile nell’editor. Il successo crea una sola copia con nuovo ID, allegati e citazione, senza pianificazione né legame cloud. Scartare non lascia una bozza vuota.
