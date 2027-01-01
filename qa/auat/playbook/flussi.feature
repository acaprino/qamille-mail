# language: it
@ricetta @manual
Funzionalità: Qamille · Flussi UX con riscontro per passo e verifica finale

  # docs/ux-flows/flussi/avvio-accedere.md
  Scenario: UX-001 Accedere a Qamille Professional · avvio-accedere
    Dato un profilo di prova isolato nella condizione «L’anteprima aperta come edizione Professional senza una sessione: la schermata «Accedi a Qamille» al posto della posta.»
    Quando Apre Qamille Professional
    Allora La finestra mostra solo «Accedi a Qamille». Qamille prova il server da sé: «Il server è pronto.», con «Accedi» e «Crea account».
    Quando Preme «Accedi»
    Allora «Prima di collegarti» dice che cosa andrà al server per il calcolo. «Annulla» torna alla schermata, mai nell’app.
    Quando Preme «Acconsento, continua»
    Allora Il modulo: «Continua con Google» se il server lo offre, username o email, password, il nome di questo computer. «Accedi» resta spento finché uno dei due campi è vuoto.
    Quando Scrive username e password
    Allora «Accedi» si accende.
    Quando Preme «Accedi»
    Allora Si apre Posta in arrivo. A sinistra ci sono le cartelle, a destra il messaggio «Q4 proposal: can you review by Thursday?».
    E La posta si apre una sola volta. Riavvia e verifica che la sessione autorizzata venga riconosciuta.

  # docs/ux-flows/flussi/avvio-server-non-risponde.md
  Scenario: UX-002 Il server non risponde · avvio-server-non-risponde
    Dato un profilo di prova isolato nella condizione «L’anteprima aperta come edizione Professional, con un server che non risponde.»
    Quando Apre Qamille Professional mentre il server è giù
    Allora «Il server non risponde.» «Accedi» è spento, c’è «Riprova». Nessun modo di entrare senza account.
    Quando Quando il server è tornato, preme «Riprova»
    Allora «Il server è pronto.»: «Accedi» si accende e «Riprova» sparisce. «Crea account» c’è solo se il server accetta registrazioni, e questo non le accetta.
    E Riprova prima e dopo il ripristino del server. Niente richieste parallele o perdita dei dati inseriti.

  # docs/ux-flows/flussi/avvio-creare-account.md
  Scenario: UX-003 Creare un account · avvio-creare-account
    Dato un profilo di prova isolato nella condizione «L’anteprima aperta come edizione Professional senza una sessione: la schermata «Accedi a Qamille» al posto della posta.»
    Quando Preme «Crea account» e acconsente
    Allora Il titolo diventa «Crea il tuo account»; dopo il consenso resta un solo campo, l’email.
    Quando Scrive l’email e preme «Mandami il codice»
    Allora «Ti ho scritto un codice: controlla la posta.» L’email si blocca e compaiono codice, password, «Ripeti la password» e «Username (facoltativo)». Il codice si può richiedere di nuovo dopo 60 secondi.
    Quando Scrive il codice e la password due volte
    Allora «Crea account ed entra» si accende con un codice e una password di almeno 10 caratteri. Il modulo confronta le due password quando si preme il pulsante.
    Quando Preme «Crea account ed entra»
    Allora L’account è creato e l’app entra nella posta.
    E Rifiuta un codice scaduto, reinvia e conferma quello nuovo. Un solo account e una sessione.

  # docs/ux-flows/flussi/avvio-password-dimenticata.md
  Scenario: UX-004 Reimpostare la password · avvio-password-dimenticata
    Dato un profilo di prova isolato nella condizione «L’anteprima aperta come edizione Professional senza una sessione: la schermata «Accedi a Qamille» al posto della posta.»
    Quando Preme «Accedi», «Acconsento, continua» e poi «Password dimenticata?»
    Allora «Password dimenticata»: un campo per l’email dell’account.
    Quando Scrive l’email e preme «Mandami il codice»
    Allora «Se l’email è di un account, ti ho scritto un codice.» Compaiono il codice e la nuova password, con l’avviso che tutti i dispositivi verranno scollegati.
    Quando Scrive il codice (nell’anteprima 12345678) e la nuova password di almeno 10 caratteri, poi preme «Imposta la nuova password»
    Allora Torna il modulo di accesso con l’email già scritta: manca solo la password nuova.
    E Usa il codice una volta, rientra con la nuova password e verifica la revoca delle sessioni precedenti.

  # docs/ux-flows/flussi/avvio-spazio-di-lavoro.md
  Scenario: UX-005 L’avvio non riesce · avvio-spazio-di-lavoro
    Dato un profilo di prova isolato nella condizione «L’anteprima simula un errore di `workspace_snapshot`. Prima di riprovare, il passo 2 toglie l’errore.»
    Quando Apre Qamille e l’avvio fallisce
    Allora Al posto della posta: «Qamille non è riuscito ad aprire il tuo spazio di lavoro», il motivo e «Riprova».
    Quando Preme «Riprova»
    Allora L’avvio riparte da capo e, se la causa è passata, si apre la posta.
    E Con archivio illeggibile nessuna inizializzazione distruttiva. Ripristina la lettura e riapri i dati originari.

  # docs/ux-flows/flussi/avvio-credenziali-altro-computer.md
  Scenario: UX-006 Aprire le credenziali di un altro computer · avvio-credenziali-altro-computer
    Dato un profilo di prova isolato nella condizione «L’anteprima aperta su una cartella dati che viene da un altro computer, con una frase di trasferimento.»
    Quando Apre Qamille sulla cartella portata dall’altro computer
    Allora Sopra la posta, la finestra «Credenziali di un altro computer» chiede la frase di trasferimento. «Apri le credenziali» è spento finché il campo è vuoto.
    Quando Scrive la frase di trasferimento
    Allora «Apri le credenziali» si accende.
    Quando Preme «Apri le credenziali»
    Allora La finestra si chiude e un avviso conferma: «Credenziali aperte: ora le protegge Windows per questo utente.»
    E Una chiave errata non cambia l’archivio. Con la chiave valida accedi dopo il riavvio.

  # docs/ux-flows/flussi/avvio-password-provvisoria.md
  Scenario: UX-007 Superare un errore di accesso e cambiare la password provvisoria · avvio-password-provvisoria
    Dato un profilo di prova isolato nella condizione «Edizione Professional senza sessione. L’anteprima trattiene la risposta iniziale, rifiuta il primo accesso e al secondo simula una password provvisoria. Le password di prova non appartengono ad alcun account.»
    Quando Aspetta che Qamille controlli la sessione
    Allora Compare «Apertura del tuo spazio di lavoro». Non si può ancora scrivere un messaggio.
    Quando Preme «Accedi», dà il consenso e prova una password errata
    Allora Il modulo resta aperto con «Username, email o password non corretti.»
    Quando Riprova con la password provvisoria
    Allora «Nuova password» chiede una password personale di almeno 10 caratteri, da scrivere due volte.
    Quando Scrive due volte la nuova password e preme «Cambia ed entra»
    Allora Si apre Posta in arrivo.
    E Dopo un errore, imponi il cambio password e verifica il rientro col nuovo dispositivo.

  # docs/ux-flows/flussi/finestra-navigazione.md
  Scenario: UX-008 Passare da una pagina all’altra · finestra-navigazione
    Dato un profilo di prova isolato nella condizione «L’anteprima appena aperta: Posta in arrivo, con i dati di esempio.»
    Quando Guarda la finestra appena aperta
    Allora In alto la barra del titolo: il nome dell’app, le cinque pagine con «Posta» segnata, la ricerca, la palette dei comandi, la sincronizzazione, il pulsante per passare all’aspetto scuro e «Nuovo messaggio». A sinistra la barra laterale, poi l’elenco e il pannello di lettura.
    Quando Preme «Calendario»
    Allora La pagina cambia: la barra laterale mostra i calendari, il contenuto la settimana.
    Quando Preme «Rubrica»
    Allora I contatti, con le rubriche nella barra laterale.
    Quando Preme «Riunioni»
    Allora L’elenco delle riunioni, prossime e passate; a destra «Seleziona una riunione» finché non se ne sceglie una.
    Quando Preme «Assistente»
    Allora La pagina delle domande sulla propria posta.
    Quando Torna a «Posta»
    Allora Durante il caricamento il totale resta in attesa. Quando la cartella è pronta, si riapre «Q4 proposal» se è ancora presente.
    E Posta, Rubrica, Calendario, Riunioni, Assistente, Posta. Verifica cartella, lettore e contatore, poi ripeti senza il messaggio.

  # docs/ux-flows/flussi/finestra-barra-laterale.md
  Scenario: UX-009 La barra laterale: account, cartelle, menu dell’utente · finestra-barra-laterale
    Dato un profilo di prova isolato nella condizione «L’anteprima appena aperta: Posta in arrivo, con i dati di esempio.»
    Quando Apre il selettore degli account in cima alla barra laterale
    Allora L’elenco: «Tutti gli account» e ogni account con il suo indirizzo.
    Quando Sceglie «Work»
    Allora L’elenco mostra solo la posta di Work («2 da leggere») e il pannello di lettura aspetta un messaggio. I numeri accanto alle cartelle, nell’anteprima, restano quelli di tutti gli account.
    Quando Preme «Comprimi la barra laterale»
    Allora La barra si riduce a una colonna di icone; l’elenco e il pannello di lettura prendono lo spazio. Il nome di ogni icona appare passandoci sopra.
    Quando La espande di nuovo
    Allora Sotto le cartelle ci sono le etichette, ognuna con il suo colore: un clic mostra i messaggi che la portano. Il titolo «Etichette» chiude il gruppo, che parte già chiuso quando sono più di sei.
    Quando Preme il proprio nome in fondo alla barra
    Allora Il menu dell’utente: «Account di posta», «Cronologia delle attività» e «Impostazioni».
    E Passa tra due caselle e Tutti. Apri ogni cartella, le etichette e ogni destinazione del menu.

  # docs/ux-flows/flussi/finestra-palette-comandi.md
  Scenario: UX-010 La palette dei comandi · finestra-palette-comandi
    Dato un profilo di prova isolato nella condizione «L’anteprima appena aperta: Posta in arrivo, con i dati di esempio.»
    Quando Preme «Palette comandi» nella barra del titolo
    Allora Una finestra al centro: un campo, i comandi («Cerca nella posta», «Nuovo messaggio», «Sincronizza posta») e la navigazione. In fondo i tasti: ↑ ↓ per spostarsi, Invio per eseguire, Esc per chiudere.
    Quando Scrive «cal»
    Allora L’elenco si riduce a «Calendario», già scelto.
    Quando Preme Invio
    Allora La palette si chiude e si apre il Calendario.
    E Cerca e attiva ciascun comando. Ripeti con Esc, il focus torna a chi ha aperto la palette.

  # docs/ux-flows/flussi/finestra-aspetto-scuro.md
  Scenario: UX-011 Passare all’aspetto scuro · finestra-aspetto-scuro
    Dato un profilo di prova isolato nella condizione «L’anteprima appena aperta: Posta in arrivo, con i dati di esempio.»
    Quando Preme il pulsante con la luna nella barra del titolo
    Allora Tutta la finestra passa all’aspetto scuro: barra del titolo, barra laterale, elenco e messaggio.
    Quando Lo preme di nuovo
    Allora Torna l’aspetto chiaro.
    E Cambia aspetto due volte. Controlla contrasto, avvio e nuove finestre.

  # docs/ux-flows/flussi/finestra-stretta.md
  Scenario: UX-012 Finestra piccola e disposizioni strette · finestra-stretta
    Dato un profilo di prova isolato nella condizione «L’anteprima appena aperta: Posta in arrivo, con i dati di esempio.»
    Quando Riduce la finestra al minimo (1000×640)
    Allora Restano le tre colonne. Le cinque pagine passano in una riga sotto la barra del titolo e, nel pannello di lettura, le azioni meno usate vanno sotto «Altre azioni sul messaggio».
    Quando Nell’anteprima, stringe la finestra a 520 px
    Allora Si vede solo il messaggio aperto, con «Torna ai messaggi» in testa alla barra delle azioni. Le pagine sono scese in una barra in fondo.
    Quando Preme «Torna ai messaggi»
    Allora L’elenco prende tutta la finestra.
    Quando Preme «Apri il menu» nella barra del titolo
    Allora La barra laterale entra da sinistra sopra l’elenco: account, cartelle, etichette, attività e impostazioni.
    Quando Sceglie «Da fare»
    Allora Il menu si chiude e l’elenco mostra la cartella scelta.
    Quando Preme «Calendario» nella barra in fondo
    Allora Il calendario, anch’esso su una colonna.
    E Riduci fino alla larghezza minima e ripristina. Naviga in un solo pannello e ritorna alla riga.

  # docs/ux-flows/flussi/posta-cartelle.md
  Scenario: UX-013 Passare tra cartelle, etichette e account · posta-cartelle
    Dato un profilo di prova isolato nella condizione «L’anteprima appena aperta: Posta in arrivo, con i dati di esempio.»
    Quando Apre Qamille
    Allora Posta in arrivo è la cartella attiva: a sinistra le cartelle con i conteggi, al centro l’elenco, a destra il pannello di lettura.
    Quando Fa clic su «Da fare» nella barra laterale
    Allora La voce «Da fare» è attiva. Qui si trovano anche i messaggi messi da parte senza data.
    Quando Fa clic su «Posticipati», che è vuota
    Allora Una cartella senza messaggi mostra uno stato vuoto al posto dell’elenco.
    Quando Sceglie l’etichetta «Projects»
    Allora Fino a sei etichette il gruppo è aperto all’avvio, con più etichette lo apre il suo titolo. L’elenco mostra i messaggi che la portano, di qualsiasi cartella.
    Quando Torna a «Posta in arrivo» e apre il selettore «Account» in testa alla barra laterale
    Allora L’elenco offre «Tutti gli account» e ogni casella collegata, con nome e indirizzo.
    Quando Sceglie l’account «Personal»
    Allora «Personal» ha 2 messaggi da leggere. La barra laterale ne conta 4 in tutto. A destra compare «Seleziona un messaggio».
    E Passa da Work a Personal e apri Projects. Nessun corpo della casella precedente nel lettore.

  # docs/ux-flows/flussi/posta-viste.md
  Scenario: UX-014 Scegliere la vista di Posta in arrivo · posta-viste
    Dato un profilo di prova isolato nella condizione «L’anteprima appena aperta: Posta in arrivo, con i dati di esempio.»
    Quando Guarda Posta in arrivo
    Allora Un solo elenco, dal più recente. Il filtro è su «Tutte»; «Urgenti» dice accanto quanti sono da leggere. Una riga urgente porta il pallino ambra e la parola «Urgente».
    Quando Preme «Notifiche» nel filtro
    Allora Restano solo le notifiche, sempre per data. L’intestazione e il filtro non si spostano.
    Quando Preme «Urgenti» nel filtro
    Allora Restano solo i messaggi urgenti. Il contatore in alto continua a dire quanti sono da leggere in tutta la Posta in arrivo.
    Quando Torna a «Tutte» e preme «Conversazioni»
    Allora Ogni conversazione sta in una riga sola; una riga con risposte ha il pulsante «Conversazione» con il numero totale dei messaggi, che le mostra sotto la riga, nell’elenco. Nei dati d’esempio nessun messaggio ha risposte, quindi l’elenco resta com’era.
    E Prova ciascun filtro in entrambe le viste. Riapri e verifica la scelta Email o Conversazioni.

  # docs/ux-flows/flussi/posta-leggere.md
  Scenario: UX-015 Leggere un messaggio · posta-leggere
    Dato un profilo di prova isolato nella condizione «L’anteprima appena aperta: Posta in arrivo, con i dati di esempio.»
    Quando Fa clic sulla riga «Design review moved to 3 pm»
    Allora Il messaggio si apre a destra; la riga perde il pallino del non letto e il conteggio di Posta in arrivo scende.
    Quando Apre «Altre azioni sul messaggio»
    Allora Il menu raccoglie dettagli, posticipi, stampa, esportazione e cestino.
    Quando Sceglie «Dettagli del messaggio»
    Allora Sotto gli indirizzi compare una riga con casella, cartella, data completa e categoria, e il pulsante «Aggiungi ai contatti».
    Quando Preme «Messaggio successivo»
    Allora Il pannello passa al messaggio seguente dell’elenco; il contatore «n di m» avanza e la riga selezionata segue.
    E Verifica corpo, dettagli, copia e letto. Durante due risposte invertite resta l’ultima mail richiesta.

  # docs/ux-flows/flussi/posta-completare-archiviare.md
  Scenario: UX-016 Completare, archiviare o cestinare un messaggio · posta-completare-archiviare
    Dato un profilo di prova isolato nella condizione «L’anteprima appena aperta: Posta in arrivo, con i dati di esempio.»
    Quando Apre «Q4 proposal» e preme «Completa»
    Allora La riga lascia Posta in arrivo, il pannello passa al messaggio successivo e in basso compare l’avviso «Segnato come fatto: Q4 proposal» con «Annulla» e la barra del tempo.
    Quando Preme «Annulla» nell’avviso
    Allora Il messaggio torna in Posta in arrivo, al posto della sua data.
    Quando Apre «Photos from the trip» e preme «Archivia messaggio»
    Allora Il messaggio va in Archivio; l’avviso dice che cosa è stato archiviato.
    Quando Lascia scadere il tempo e apre «Archivio»
    Allora Passato il tempo per annullare l’avviso sparisce; il messaggio è nella cartella Archivio.
    Quando Apre il messaggio archiviato e sceglie «Altre azioni sul messaggio» → «Sposta il messaggio nel cestino»
    Allora Stesso schema: la riga esce dalla cartella e l’avviso offre «Annulla».
    E Per ciascuna azione prova recupero e scadenza. Rileggi origine e destinazione.

  # docs/ux-flows/flussi/posta-fissare-non-letto.md
  Scenario: UX-017 Fissare un messaggio e segnarlo come non letto · posta-fissare-non-letto
    Dato un profilo di prova isolato nella condizione «L’anteprima appena aperta: Posta in arrivo, con i dati di esempio.»
    Quando Passa il puntatore sulla riga «Dinner on Saturday?» e preme Fissa messaggio
    Allora La puntina segnala il fissaggio. Spostando il puntatore, la riga recupera lo spazio dei pulsanti.
    Quando Apre «Design review moved to 3 pm»
    Allora Aprendolo, il messaggio diventa letto.
    Quando Sceglie «Altre azioni sul messaggio» → «Segna il messaggio come non letto»
    Allora La riga riprende il pallino e il grassetto, e il conteggio di Posta in arrivo risale.
    E Fissa, togli il fissaggio e segna non letto. Sincronizza e verifica riga e totale.

  # docs/ux-flows/flussi/posta-posticipare.md
  Scenario: UX-018 Posticipare, dare una scadenza, aspettare una risposta · posta-posticipare
    Dato un profilo di prova isolato nella condizione «L’anteprima appena aperta: Posta in arrivo, con i dati di esempio.»
    Quando Apre «Dinner on Saturday?», poi «Altre azioni sul messaggio» e porta il puntatore su «Posticipa a…»
    Allora Il sottomenu elenca i momenti proposti con giorno e ora: Più tardi oggi, Stasera, Domani, Nel fine settimana…
    Quando Sceglie «Domani» alle 9, distinto da «Domani sera»
    Allora Il messaggio lascia Posta in arrivo; l’avviso «Posticipato» in basso offre «Annulla».
    Quando Apre la cartella «Posticipati»
    Allora Il messaggio è lì, e la cartella Posticipati ora conta 1.
    Quando Torna in Posta in arrivo, apre «Photos from the trip» e sceglie «Altre azioni sul messaggio» → «Da fare entro…»
    Allora Lo stesso sottomenu, per la scadenza.
    Quando Sceglie «La settimana prossima» e apre «Da fare»
    Allora Il messaggio compare in Da fare con la sua scadenza; il conteggio della cartella sale.
    Quando Apre «In attesa» e seleziona «Invoice #2291 for October»
    Allora C’è già una fattura in attesa di risposta nei dati di esempio. L’avviso «Scadenza aggiornata» riguarda ancora «Photos from the trip».
    E Prova ogni data predefinita e personalizzata. Cambia e rimuovi, verifica la ricomparsa alla scadenza.

  # docs/ux-flows/flussi/posta-selezione-multipla.md
  Scenario: UX-019 Agire su più messaggi insieme · posta-selezione-multipla
    Dato un profilo di prova isolato nella condizione «L’anteprima appena aperta: Posta in arrivo, con i dati di esempio.»
    Quando Preme «Seleziona messaggi»
    Allora Ogni riga ha una casella; sopra l’elenco la barra «0 selezionati» ha le azioni spente e la casella «Seleziona i messaggi caricati».
    Quando Spunta «Design review moved to 3 pm» e «Dinner on Saturday?»
    Allora La barra dice «2 selezionati» e le azioni si accendono.
    Quando Preme «Archivia» nella barra
    Allora La selezione torna a zero. In basso c’è un solo avviso, «Archiviato: 2 messaggi», con un «Annulla» per entrambi.
    Quando Preme «Annulla» nell’avviso.
    Allora Tornano entrambe le righe e l’avviso se ne va.
    E Seleziona due righe, archivia e annulla entrambe con clic distinti. Verifica le due identità ripristinate.

  # docs/ux-flows/flussi/posta-selezione-gruppi.md
  Scenario: UX-020 Controllare la selezione nei gruppi chiusi · posta-selezione-gruppi
    Dato un profilo di prova isolato nella condizione «L’anteprima appena aperta: Posta in arrivo, con i dati di esempio.»
    Quando Con «Q4 proposal» in scadenza e «Dinner» messo da parte senza data, apre «Da fare» e chiude «Un giorno».
    Allora Resta visibile solo la riga con la scadenza.
    Quando Attiva «Seleziona messaggi» e «Seleziona i messaggi caricati».
    Allora La barra indica due selezionati di cui uno in gruppi chiusi.
    Quando Riapre il gruppo e toglie la spunta generale.
    Allora Entrambe le righe sono spuntate e il conteggio nascosto sparisce. Tolta la spunta, la selezione è vuota.
    E Chiudi Un giorno in Da fare, seleziona tutto e riapri. Verifica totale, parte nascosta e spunte.

  # docs/ux-flows/flussi/posta-menu-riga.md
  Scenario: UX-021 Usare il menu del tasto destro su una riga · posta-menu-riga
    Dato un profilo di prova isolato nella condizione «Posta in arrivo. L’anteprima non ha il menu nativo: l’agente dichiara in `window.__previewRowMenu.choice` la voce che il menu «risponde».»
    Quando Fa clic con il tasto destro su «Photos from the trip» e sceglie «Archivia»
    Allora Nell’app il menu compare sotto il puntatore. Scelta «Archivia», la riga esce dall’elenco e compare l’avviso con «Annulla», come dal pannello di lettura.
    E Confronta clic destro, Menu e Maiusc+F10. Verifica il bersaglio con e senza spunte.

  # docs/ux-flows/flussi/posta-allegati.md
  Scenario: UX-022 Aprire e salvare un allegato · posta-allegati
    Dato un profilo di prova isolato nella condizione «L’anteprima appena aperta: Posta in arrivo, con i dati di esempio.»
    Quando Apre «Q4 proposal» e guarda in fondo al messaggio
    Allora La sezione «Allegati» elenca i file con nome, tipo di anteprima e dimensione.
    Quando Fa clic su «Q4-proposal.txt»
    Allora Il pannello dell’anteprima scorre da destra con il contenuto del file, il pulsante per salvarlo e la X per chiudere.
    Quando Chiude il pannello
    Allora Si torna al messaggio, con il fuoco sull’allegato.
    E Controlla contenuto, navigazione, download e byte, poi chiudi sullo stesso messaggio.

  # docs/ux-flows/flussi/posta-riassunto.md
  Scenario: UX-023 Riassumere un messaggio con l’IA · posta-riassunto
    Dato un profilo di prova isolato nella condizione «L’anteprima appena aperta: Posta in arrivo, con i dati di esempio.»
    Quando Apre «Q4 proposal» e preme «Riassumi con l’IA»
    Allora Sopra il testo compare il blocco «Riassunto del messaggio»; il pulsante diventa «Nascondi riassunto».
    Quando Preme «Nascondi riassunto»
    Allora Il blocco sparisce e il messaggio torna com’era.
    E Chiedi il riassunto, nascondi e cambia messaggio durante la risposta. Nessuno scambio di risultati.

  # docs/ux-flows/flussi/posta-stampa-esporta.md
  Scenario: UX-024 Stampare ed esportare un messaggio · posta-stampa-esporta
    Dato un profilo di prova isolato nella condizione «L’anteprima appena aperta: Posta in arrivo, con i dati di esempio.»
    Quando Apre «Design review moved to 3 pm» e sceglie «Altre azioni sul messaggio» → «Stampa email»
    Allora Una finestra grande mostra il messaggio come verrà stampato: intestazioni, data completa, testo e il contatore dei messaggi (1 / 1).
    Quando Preme «Chiudi»
    Allora Si torna al messaggio.
    E Annulla prima la stampa. Riapri PDF, EML e MBOX, conta messaggi e allegati.

  # docs/ux-flows/flussi/posta-sincronizzare.md
  Scenario: UX-025 Sincronizzare la posta · posta-sincronizzare
    Dato un profilo di prova isolato nella condizione «L’anteprima appena aperta: Posta in arrivo, con i dati di esempio.»
    Quando Preme «Sincronizza posta» nella barra del titolo
    Allora L’anteprima simula la richiesta e mostra «La posta in arrivo è aggiornata». Non interroga le caselle reali.
    Quando Apre «Cronologia delle attività» nella barra laterale
    Allora Il pannello «Attività» elenca ciò che è in corso e, sotto «Recenti», le attività appena finite, con «Vedi tutta l’attività»; nell’app vi compare anche la sincronizzazione, che nell’anteprima finisce subito e non compare: l’esito è l’avviso «La posta in arrivo è aggiornata».
    E Sincronizza due account, interrompi il primo e riprova. Controlla stato e cronologia separati.

  # docs/ux-flows/flussi/posta-conversazione.md
  Scenario: UX-026 Aprire un messaggio di una conversazione · posta-conversazione
    Dato un profilo di prova isolato nella condizione «I messaggi di esempio 3 e 4 appartengono alla stessa casella. Il primo passo li collega solo in memoria con il gancio di prova dell’anteprima.»
    Quando Passa da «Email» a «Conversazioni»
    Allora La riga «Q4 proposal» ha una freccia e indica due messaggi.
    Quando Espande la conversazione e sceglie l’altro messaggio
    Allora Il pannello di lettura mostra «Re: Q4 proposal». La riga scelta resta sotto la conversazione.
    E Espandi, carica altre risposte, apri un inviato, riduci. Una risposta fuori vista resta protetta.

  # docs/ux-flows/flussi/cerca-posta.md
  Scenario: UX-027 Cercare nella posta · cerca-posta
    Dato un profilo di prova isolato nella condizione «L’anteprima appena aperta: Posta in arrivo, con i dati di esempio.»
    Quando Fa clic nel campo «Cerca nella posta»
    Allora Sotto il campo si apre un pannello con i filtri rapidi, le persone a cui si scrive di più (con un solo account, quelle di quella casella) e «Filtri avanzati».
    Quando Scrive «proposal»
    Allora L’elenco diventa «Risultati di ricerca»: un messaggio, con «proposal» evidenziato nell’oggetto. «Più recenti» resta visibile a sinistra. Il pannello copre parte della riga e indica «Tutti gli account · Tutta la posta, esclusi Spam e Cestino · Europe/Rome».
    Quando Preme Invio e apre il risultato
    Allora Il pannello si chiude. A destra resta aperto «Q4 proposal», già selezionato all’avvio. Ora si vedono «Non la trovo» e il pulsante dei filtri.
    Quando Apre «Ordina per»
    Allora I risultati si ordinano per data («Più recenti») o per «Pertinenza». Qui resta selezionato «Più recenti». Con l’operatore `around:` compare anche «Più vicine».
    Quando Chiude l’elenco e svuota il campo
    Allora Tornano l’elenco e il messaggio che c’erano prima della ricerca.
    E Usa testo, suggerimento, operatore e cronologia. Cancella e verifica il ritorno alla cartella.

  # docs/ux-flows/flussi/cerca-filtri.md
  Scenario: UX-028 Filtrare la ricerca · cerca-filtri
    Dato un profilo di prova isolato nella condizione «L’anteprima appena aperta: Posta in arrivo, con i dati di esempio.»
    Quando Apre il pannello e sceglie il filtro rapido «Con allegato»
    Allora Il campo riceve l’operatore del filtro (`has:attachment`), i risultati mostrano solo i messaggi con allegati e il pannello resta aperto con il filtro tra quelli applicati.
    Quando Nel pannello, rimasto aperto, apre «Filtri avanzati»
    Allora In cima resta «Con allegato» con una X per toglierlo. Il modulo mostra i criteri principali. «Altri filtri» ne apre altri.
    Quando Sceglie «Cartella»
    Allora L’elenco propone le cartelle in cui limitare la ricerca.
    Quando Sceglie «Posta in arrivo» e preme «Applica»
    Allora Il pannello si chiude e il campo riceve il nuovo criterio (`in:`); qui i risultati restano i due messaggi con allegato, che stanno entrambi in Posta in arrivo.
    E Per ogni filtro verifica inclusioni ed esclusioni. Modifica un chip, rimuovilo e azzera. Con `subject:preventivo OR subject:fattura` applica solo lo stato Da leggere: le due alternative restano.

  # docs/ux-flows/flussi/cerca-non-trovo.md
  Scenario: UX-029 Allargare una ricerca che non trova · cerca-non-trovo
    Dato un profilo di prova isolato nella condizione «L’anteprima appena aperta: Posta in arrivo, con i dati di esempio.»
    Quando Scrive «fattura is:unread» nel campo di ricerca
    Allora Nessun messaggio: l’elenco mostra «Nessuna email corrisponde ai filtri» e invita ad aprire i filtri.
    Quando Preme «Non la trovo»
    Allora Nel riquadro «Amplia la ricerca» l’unica proposta è «Includi Spam e Cestino». La ricerca resta invariata finché non si sceglie la proposta.
    E Parti da zero risultati, amplia e annulla. Tornano query, account, righe e posizione.

  # docs/ux-flows/flussi/cerca-risultati-parziali.md
  Scenario: UX-030 Completare una ricerca sul server · cerca-risultati-parziali
    Dato un profilo di prova isolato nella condizione «L’anteprima simula 70 messaggi remoti. La prima richiesta ne restituisce 50.»
    Quando Cerca «fattura», preme Invio e apre «Parziali»
    Allora Il riquadro spiega la copertura e offre «Cerca sul server».
    Quando Preme «Cerca sul server»
    Allora Il riquadro indica 50 di 70. Il pulsante propone di caricare gli altri risultati.
    Quando Preme «Altri risultati dal server»
    Allora Il totale sale a 70 di 70 e il pulsante scompare.
    E Carica due pagine senza duplicati. Annulla durante l’attesa e ignora la risposta tardiva.

  # docs/ux-flows/flussi/scrivere-nuovo.md
  Scenario: UX-031 Scrivere e inviare un nuovo messaggio · scrivere-nuovo
    Dato un profilo di prova isolato nella condizione «L’anteprima appena aperta: Posta in arrivo, con i dati di esempio.»
    Quando Preme «Nuovo messaggio» nella barra del titolo
    Allora Il compositore si apre in basso: mittente già scelto, campi A e Oggetto, barra di formattazione, corpo, e in fondo Invia (spento), Allega file, Firma, Elimina bozza. In fondo alla finestra compare la scheda della bozza.
    Quando Scrive un indirizzo in «A» e lo conferma con Invio
    Allora L’indirizzo diventa un’etichetta nel campo. Mentre si scrive, la rubrica propone i contatti che corrispondono.
    Quando Scrive l’oggetto e il testo
    Allora Lo stato in testa passa da «Modifiche non salvate» a «Salvato nelle bozze»; «Invia» è acceso.
    Quando Preme «Invia»
    Allora Il compositore si chiude e in basso compare l’avviso dell’invio con «Annulla» e il tempo rimasto.
    Quando Lascia scadere il tempo per annullare
    Allora L’anteprima non invia. In cima alla pagina un avviso rosso, che non copre nulla, dice «Impossibile confermare: Invio del messaggio» e «Operazione non riuscita», con il motivo in inglese tra parentesi: serve l’app. «Ignora» ha il nome «Ignora l’azione non riuscita». La bozza resta disponibile.
    E Invia su Sample e riapri l’unica copia in Inviati. In anteprima verifica invece l’errore e la bozza.

  # docs/ux-flows/flussi/scrivere-annullare-invio.md
  Scenario: UX-032 Annullare un invio prima della consegna · scrivere-annullare-invio
    Dato un profilo di prova isolato nella condizione «L’anteprima appena aperta: Posta in arrivo, con i dati di esempio.»
    Quando Scrive un messaggio di prova
    Allora La bozza ha un destinatario, un oggetto e il testo da recuperare.
    Quando Preme «Invia» e subito «Annulla» nell’avviso con lo stesso oggetto
    Allora Il compositore si riapre e contiene ancora «Testo da recuperare».
    E Annulla entro la scadenza. Controlla testo, destinatari, allegati e assenza di consegna.

  # docs/ux-flows/flussi/scrivere-rispondere.md
  Scenario: UX-033 Rispondere e inoltrare · scrivere-rispondere
    Dato un profilo di prova isolato nella condizione «L’anteprima appena aperta: Posta in arrivo, con i dati di esempio.»
    Quando Apre «Q4 proposal» e preme «Rispondi»
    Allora Il compositore si apre con il mittente in «A» e l’oggetto «Re: …»; sotto il corpo c’è «Posizione della firma» e, più in basso, il riquadro «Messaggio citato».
    Quando Scrive la risposta
    Allora Il testo va sopra la citazione; la bozza si salva da sola.
    Quando Chiude la risposta con «Salva e chiudi la bozza» e preme «Inoltra»
    Allora Un nuovo compositore con oggetto «Fwd: …», «A» vuoto e il messaggio originale citato; gli allegati del messaggio sono già nella bozza.
    E Verifica separatamente Rispondi, Rispondi a tutti e Inoltra. Confronta mittente, copie e citazione.

  # docs/ux-flows/flussi/scrivere-bozze.md
  Scenario: UX-034 Tenere più bozze aperte e riprenderle · scrivere-bozze
    Dato un profilo di prova isolato nella condizione «L’anteprima appena aperta: Posta in arrivo, con i dati di esempio.»
    Quando Apre un nuovo messaggio e scrive l’oggetto
    Allora La scheda in fondo prende il nome dall’oggetto.
    Quando Preme «Riduci la bozza»
    Allora Il compositore si chiude e resta la scheda in fondo alla finestra: la pagina sotto torna tutta visibile.
    Quando Apre un secondo «Nuovo messaggio» e scrive «Preventivo» come oggetto
    Allora Le schede sono due; quella attiva è il messaggio aperto.
    Quando Fa clic sulla scheda «Ordine del giorno di lunedì»
    Allora Il compositore passa all’altra bozza, com’era stata lasciata.
    Quando Preme «Salva e chiudi la bozza» e apre «Bozze» nella barra laterale
    Allora La pagina Bozze elenca anche «Ordine del giorno di lunedì» e «Preventivo». In fondo resta la scheda «Preventivo».
    Quando Fa clic su «Ordine del giorno di lunedì» nell’elenco
    Allora La bozza si riapre nel compositore, in una scheda.
    Quando Preme «Elimina bozza»
    Allora «Ordine del giorno di lunedì» sparisce dall’elenco e dalle schede. Restano due bozze e la scheda «Preventivo». L’avviso «Bozza eliminata» offre «Annulla».
    E Alterna tre bozze, riduci, chiudi, riprendi ed elimina una sola. Riapri dopo riavvio.

  # docs/ux-flows/flussi/scrivere-formato-allegati.md
  Scenario: UX-035 Formattare, allegare e scegliere la firma · scrivere-formato-allegati
    Dato un profilo di prova isolato nella condizione «L’anteprima appena aperta: Posta in arrivo, con i dati di esempio.»
    Quando Apre un nuovo messaggio, scrive una riga e la mette in grassetto
    Allora La barra «Formattazione del testo» agisce sulla selezione; il pulsante attivo resta premuto.
    Quando Preme «Cc» e «Ccn»
    Allora Sotto «A» compaiono i due campi.
    Quando Trascina il messaggio «Design review moved to 3 pm» dall’elenco sul compositore
    Allora Sotto il corpo compare «1 allegato» con il nome del file .eml e «Rimuovi». La firma resta subito accessibile. I file scelti con «Allega file» compaiono nello stesso elenco.
    Quando Apre «Firma»
    Allora L’elenco offre le firme salvate e «Nessuna firma».
    E Allega tre messaggi, modifica firma e formato, salva, riapri e annulla l’invio senza perdere file.

  # docs/ux-flows/flussi/calendario-viste.md
  Scenario: UX-036 Sfogliare il calendario · calendario-viste
    Dato un profilo di prova isolato nella condizione «L’anteprima appena aperta: Posta in arrivo, con i dati di esempio.»
    Quando Fa clic su «Calendario» nella barra del titolo
    Allora La settimana in corso, con il giorno di oggi evidenziato e la linea dell’ora. La barra laterale passa dalle cartelle ai calendari.
    Quando Sceglie «Mese»
    Allora La griglia del mese, con gli eventi di ogni giorno.
    Quando Sceglie «Giorno»
    Allora Un solo giorno, ora per ora.
    Quando Torna a «Settimana» e preme «Settimana successiva»
    Allora Il titolo mostra la settimana dal 9 al 15 novembre 2026. Per tornare alla settimana in corso c’è «Oggi».
    E Attraversa il cambio di mese e di ora legale in ogni vista, nascondi un calendario e torna a Oggi.

  # docs/ux-flows/flussi/calendario-evento.md
  Scenario: UX-037 Creare, riaprire ed eliminare un evento · calendario-evento
    Dato un profilo di prova isolato nella condizione «L’anteprima appena aperta: Posta in arrivo, con i dati di esempio.»
    Quando Apre il Calendario e preme «Nuovo evento»
    Allora A destra si apre il pannello «Nuovo evento»; nella griglia compare già un segnaposto alla prossima mezz’ora di oggi (qui le 10:00, accanto a «Partnership kickoff»).
    Quando Scrive il titolo e il luogo
    Allora Il segnaposto nella griglia prende il titolo mentre lo si scrive.
    Quando Preme «Salva»
    Allora Il pannello si chiude, l’evento resta nella griglia e un avviso conferma «Evento salvato».
    Quando Riapre subito l’evento, preme «Annulla», riapre e cambia il luogo in «Sala grande». Salva e riapre ancora.
    Allora «Annulla», «Salva» ed «Elimina» rispondono senza attendere la scadenza dell’avviso. Il luogo aggiornato compare alla riapertura.
    Quando Preme subito «Elimina»
    Allora Una domanda di conferma avverte che l’eliminazione non si può annullare.
    Quando Conferma con «Elimina»
    Allora L’evento sparisce dalla griglia; un avviso conferma «Evento eliminato».
    E Crea, riapri subito, modifica, annulla, invia aggiornamenti nel simulatore ed elimina. Verifica lato invitato.

  # docs/ux-flows/flussi/rubrica-sfogliare.md
  Scenario: UX-038 Trovare un contatto e scrivergli · rubrica-sfogliare
    Dato un profilo di prova isolato nella condizione «L’anteprima appena aperta: Posta in arrivo, con i dati di esempio.»
    Quando Fa clic su «Rubrica» nella barra del titolo
    Allora A sinistra le rubriche, al centro l’elenco dei contatti con la rubrica di provenienza, a destra il posto della scheda. Un avviso chiede il permesso di leggere i contatti di Google.
    Quando Scrive «rossi» in «Cerca nei contatti»
    Allora Restano tre righe, una per Maria Rossi e due per Mario Rossi, in rubriche diverse.
    Quando Fa clic su «Maria Rossi»
    Allora Maria viene dalla posta ed è in sola lettura. La scheda mostra il recapito, l’origine e «Aggiungi ai contatti». Per inviarle un’email c’è «Scrivi».
    Quando Preme «Scrivi»
    Allora Si apre il compositore con l’indirizzo del contatto già in «A».
    Quando Elimina la bozza di prova con «Elimina bozza», svuota la ricerca e sceglie la rubrica «Locale» nella barra laterale
    Allora Restano i contatti della rubrica locale. «Bozza eliminata» offre «Annulla». Per conservare invece una bozza usa «Salva e chiudi la bozza».
    E Cerca il nome, scegli il recapito e prepara una mail. Conferma che A contenga solo il recapito scelto.

  # docs/ux-flows/flussi/rubrica-contatto.md
  Scenario: UX-039 Aggiungere, modificare ed eliminare un contatto · rubrica-contatto
    Dato un profilo di prova isolato nella condizione «L’anteprima appena aperta: Posta in arrivo, con i dati di esempio.»
    Quando Apre la Rubrica e preme «Nuovo contatto»
    Allora Il modulo chiede prima la rubrica, poi nome, azienda, ruolo, email, telefoni, indirizzi, compleanno e note. Email, telefoni e indirizzi si ripetono con «Aggiungi email», «Aggiungi telefono» e «Aggiungi indirizzo».
    Quando Sceglie la rubrica «Locale» e scrive nome, azienda ed email
    Allora Ogni email ha un’etichetta libera (lavoro, casa…) e il suo valore.
    Quando Preme «Salva»
    Allora Il modulo si chiude; l’elenco passa a 18 contatti e la scheda del nuovo contatto è aperta.
    Quando Seleziona «Giulia Neri» e apre «Altre azioni sul contatto»
    Allora Il menu offre «Nascondi» ed «Elimina…».
    Quando Sceglie «Elimina…»
    Allora La conferma «Elimina contatto» elenca le rubriche in cui il contatto esiste: si sceglie da quali toglierlo.
    Quando Spunta «Locale» e conferma con «Elimina»
    Allora «Elimina» si accende solo con almeno una rubrica spuntata. Il contatto esce dall’elenco e un avviso conferma «Contatto eliminato».
    E Crea, modifica un solo campo, riapri ed elimina. Conferma che i dati indipendenti restino.

  # docs/ux-flows/flussi/rubrica-duplicati.md
  Scenario: UX-040 Unire i contatti duplicati · rubrica-duplicati
    Dato un profilo di prova isolato nella condizione «L’anteprima appena aperta: Posta in arrivo, con i dati di esempio.»
    Quando Apre la Rubrica e fa clic su «Duplicati» nella barra laterale
    Allora In testa all’elenco si apre «Potenziali duplicati»: per ogni coppia le due schede con la loro rubrica e tre scelte, «Stessa persona», «Persone diverse» e «Unisci…».
    Quando Preme «Unisci…» per Ada Lovelace e Ada L.
    Allora In «Unisci contatti» sono spuntate Locale e la rubrica Google di lavoro. La casella della seconda rubrica Google non è spuntata. «Contatto risultante» è ancora una proposta. Scorri fino a «Cosa succederà» prima di confermare.
    E Accetta e rifiuta coppie diverse. Verifica identità e recapiti conservati.

  # docs/ux-flows/flussi/rubrica-importa-esporta.md
  Scenario: UX-041 Aggiornare, importare ed esportare la rubrica · rubrica-importa-esporta
    Dato un profilo di prova isolato nella condizione «L’anteprima appena aperta: Posta in arrivo, con i dati di esempio.»
    Quando Apre la Rubrica e preme «Altre azioni sulla rubrica»
    Allora Il menu ha quattro voci: Aggiorna ora, Mostra nascosti (una voce da spuntare, spenta), Importa .vcf, Esporta .vcf.
    Quando Sceglie «Aggiorna ora»
    Allora La rubrica Google non viene aggiornata. L’avviso chiede il permesso. «Consenti la lettura» è ancora disponibile.
    Quando Nell’anteprima preme «Consenti la lettura»
    Allora Scompare la richiesta di permesso. Dopo l’aggiornamento simulato compare «Rubriche aggiornate».
    E Esporta, reimporta in una rubrica vuota e confronta dati e caratteri accentati.

  # docs/ux-flows/flussi/rubrica-unire-annullare.md
  Scenario: UX-042 Unire due schede e annullare l’unione · rubrica-unire-annullare
    Dato un profilo di prova isolato nella condizione «L’anteprima appena aperta: Posta in arrivo, con i dati di esempio.»
    Quando Apre Duplicati, sceglie «Unisci…» per Mario Rossi e «Solo in una»
    Allora Resta spuntata Locale. Scorrendo fino a «Cosa succederà» si vede che una copia sarà rimossa.
    Quando Sui dati di prova conferma «Unisci ed elimina 1»
    Allora «Contatti uniti» offre «Annulla unione».
    Quando Preme «Annulla unione»
    Allora Nell’elenco tornano le due schede di Mario Rossi.
    E Unisci due origini e annulla. Rileggi entrambe e confronta con le copie iniziali.

  # docs/ux-flows/flussi/rubrica-nascondere.md
  Scenario: UX-043 Nascondere e ritrovare un contatto · rubrica-nascondere
    Dato un profilo di prova isolato nella condizione «L’anteprima appena aperta: Posta in arrivo, con i dati di esempio.»
    Quando Cerca «Sofia», apre il contatto e sceglie «Altre azioni sul contatto» → «Nascondi»
    Allora Con la ricerca ancora attiva compare «Nessun contatto». La scheda non è stata eliminata.
    Quando Apre «Altre azioni sulla rubrica» e spunta «Mostra nascosti»
    Allora Sofia riappare nell’elenco con la dicitura «nascosto».
    Quando Apre Sofia, sceglie «Mostra di nuovo» nel menu del contatto e toglie la spunta a «Mostra nascosti»
    Allora Sofia resta tra i risultati anche con i contatti nascosti esclusi.
    E Nascondi, cerca, mostra nascosti e ripristina. La sorgente resta intatta.

  # docs/ux-flows/flussi/riunioni-leggere.md
  Scenario: UX-044 Rileggere una riunione · riunioni-leggere
    Dato un profilo di prova isolato nella condizione «L’anteprima appena aperta: Posta in arrivo, con i dati di esempio.»
    Quando Fa clic su «Riunioni» nella barra del titolo
    Allora A sinistra l’elenco con «Registra ora» e la ricerca; a destra il posto del dettaglio.
    Quando Fa clic su «Weekly sync»
    Allora Il dettaglio si apre sulla sintesi: in breve, punti chiave e azioni (e le decisioni, quando ce ne sono). In testa il titolo, la data, la durata, «Ascolta la registrazione» e il menu delle azioni.
    Quando Sceglie la scheda «Trascrizione»
    Allora Il testo della riunione e «Copia». Questa riunione ha un testo semplice, in un blocco unico; una trascrizione divisa in passaggi mostra l’ora di ognuno.
    Quando Scrive «pricing» in «Cerca nelle trascrizioni»
    Allora Al posto dell’elenco compaiono i risultati («2 risultati per «pricing»»): ognuno dice dove è la parola, «Titolo», «Sintesi» o, nella trascrizione, l’ora del passaggio («Trascrizione» se il passaggio non ha ora).
    E Avanza nella trascrizione, cerca, riproduci, modifica note e riapri dopo il salvataggio.

  # docs/ux-flows/flussi/riunioni-registrare.md
  Scenario: UX-045 Registrare una riunione · riunioni-registrare
    Dato un profilo di prova isolato nella condizione «L’anteprima appena aperta: Posta in arrivo, con i dati di esempio.»
    Quando Apre Riunioni e preme «Registra ora»
    Allora Sotto il pulsante si apre un riquadro: un nome, facoltativo, e che cosa verrà registrato (microfono e audio del computer, con i dispositivi predefiniti).
    Quando Scrive un nome e preme «Registra»
    Allora La riunione compare tra quelle «In corso» e il dettaglio mostra la registrazione: tempo trascorso, livelli di microfono e audio del computer, «Pausa» e «Termina».
    Quando Passa alla Posta mentre registra
    Allora Sotto la barra del titolo una striscia di stato dice «Registrazione in corso», con il tempo trascorso e quanto audio è già salvato («Su disco»), e «Apri Meeting» riporta alla riunione. Il nome usato dal lettore di schermo è «Apri registrazione».
    Quando Torna alla riunione e preme «Termina»
    Allora La riunione passa sotto «In elaborazione». Il dettaglio mostra «Sto trascrivendo la riunione», qui al 25%, e «Annulla». Si può lasciare la pagina mentre il lavoro continua.
    E Entra nel Meet simulato, registra, interrompi, riprendi, termina e verifica audio e trascrizione.

  # docs/ux-flows/flussi/riunioni-gestire.md
  Scenario: UX-046 Rinominare o eliminare una riunione · riunioni-gestire
    Dato un profilo di prova isolato nella condizione «L’anteprima appena aperta: Posta in arrivo, con i dati di esempio.»
    Quando Apre «Pricing review» e poi «Altre azioni» in testa al dettaglio
    Allora Il menu offre «Rinomina» ed «Elimina».
    Quando Sceglie «Rinomina»
    Allora Una finestra con il nome attuale, «Annulla» e «Salva».
    Quando Scrive il nuovo nome e preme «Salva»
    Allora Il titolo cambia nel dettaglio e nell’elenco.
    Quando Torna in «Altre azioni» e sceglie «Elimina»
    Allora La conferma avverte che si perdono sia la registrazione sia il testo. Non si può annullare una volta confermato.
    Quando Preme «Annulla»
    Allora La finestra si chiude. La riunione conserva il nuovo nome.
    E Rinomina, riapri, annulla la rimozione e confermala. Controlla lista, ricerca e file.

  # docs/ux-flows/flussi/assistente-domanda.md
  Scenario: UX-047 Chiedere all’assistente · assistente-domanda
    Dato un profilo di prova isolato nella condizione «L’anteprima appena aperta: Posta in arrivo, con i dati di esempio.»
    Quando Fa clic su «Assistente» nella barra del titolo
    Allora La chat è vuota: «Che cosa vuoi trovare?», tre domande suggerite e il campo per scrivere.
    Quando Fa clic sul suggerimento «Quali fatture ho ricevuto?»
    Allora Il suggerimento scrive la domanda nel campo, senza inviarla: si può ancora cambiare. «Invia» si accende.
    Quando Preme «Invia»
    Allora La domanda entra nella conversazione. In questa anteprima la richiesta fallisce. Compare «Riprova».
    E Invia una domanda, cambia pagina, torna, apri le fonti e verifica che la risposta resti associata.

  # docs/ux-flows/flussi/attivita-cronologia.md
  Scenario: UX-048 Vedere che cosa ha fatto Qamille · attivita-cronologia
    Dato un profilo di prova isolato nella condizione «L’anteprima appena aperta: Posta in arrivo, con i dati di esempio.»
    Quando Fa clic su «Cronologia delle attività» nella barra laterale
    Allora In fondo alla barra laterale si apre il pannello «Attività»: ciò che è in corso, quando c’è, e sotto «Recenti» le ultime cose finite, con l’ora. Aprendolo, gli errori risultano visti e il numero accanto alla voce sparisce.
    Quando Preme «Vedi tutta l’attività»
    Allora La pagina «Attività» elenca tutta la cronologia per giorno, dal più recente, con il filtro per tipo (Tutto, Azioni, Eventi, Errori).
    Quando Sceglie il filtro «Errori»
    Allora Resta un errore delle 06:30 per Work. Sotto «Invio non riuscito» si legge «Operazione non riuscita (Server unreachable).».
    E Genera successi ed errori. Apri filtri, dettagli, altre pagine e conta le voci dopo riavvio.

  # docs/ux-flows/flussi/impostazioni-generali.md
  Scenario: UX-049 Impostazioni generali: nome, lingua, posta e interfaccia · impostazioni-generali
    Dato un profilo di prova isolato nella condizione «L’anteprima appena aperta: Posta in arrivo, con i dati di esempio.»
    Quando Fa clic su «Impostazioni» in fondo alla barra laterale
    Allora La barra laterale mostra le sezioni in quattro gruppi (Generale, Posta, Intelligenza, Moduli). Si apre «Generali»: «Identità e lingua» e «Posta e interfaccia». «Salva modifiche» è spento.
    Quando Cambia «Il tuo nome»
    Allora «Salva modifiche» si accende. Accanto compaiono «Modifiche non salvate» e «Annulla modifiche».
    Quando Fa clic su «Posta» nella barra del titolo senza salvare
    Allora La finestra «Vuoi salvare le modifiche?» offre tre scelte: «Annulla modifiche», «Continua a modificare» e «Salva».
    Quando Preme «Salva»
    Allora Le impostazioni vengono salvate, un avviso lo conferma e si arriva alla pagina scelta.
    Quando Torna in Impostazioni e apre «Tempo per annullare»
    Allora Puoi scegliere 5, 10, 15, 20 o 30 secondi. Il testo avverte che «Esci» interrompe il conto alla rovescia e tenta subito l’invio.
    E Prova salva, scarta e resta. Rendi il file di preferenze non scrivibile e verifica la seconda apertura.

  # docs/ux-flows/flussi/impostazioni-colori.md
  Scenario: UX-050 Impostazioni: colori e densità · impostazioni-colori
    Dato un profilo di prova isolato nella condizione «L’anteprima appena aperta: Posta in arrivo, con i dati di esempio.»
    Quando Apre Impostazioni → «Colori e densità»
    Allora Quattro gruppi di scelte: Colore di accento, Tono, Densità e Movimento. Il pulsante «Blu oceano di Qamille» è spento finché l’accento è quello predefinito.
    Quando Sceglie l’accento «Smeraldo»
    Allora Pulsanti, voce attiva della barra laterale e tinte delle superfici passano subito al nuovo colore.
    Quando Sceglie la densità «Ampia»
    Allora Righe e controlli diventano più alti in tutta l’app.
    E Cambia singolarmente accento, tono e densità. Controlla persistenza e ripristino.

  # docs/ux-flows/flussi/impostazioni-account.md
  Scenario: UX-051 Impostazioni: collegare un account di posta · impostazioni-account
    Dato un profilo di prova isolato nella condizione «L’anteprima appena aperta: Posta in arrivo, con i dati di esempio.»
    Quando Apre Impostazioni → «Account»
    Allora «Account configurati» elenca due caselle di esempio, con «Aggiungi account» sotto. «Credenziali» e «Opzioni sviluppatore» sono in fondo, chiuse.
    Quando Preme «Aggiungi account» e apre «Come attivare l’accesso Google»
    Allora Una finestra spiega i passi da fare una volta sola nella console di Google (circa 15 minuti), con i collegamenti alle pagine giuste; «Inserisci credenziali» porta alle opzioni sviluppatore.
    Quando Chiude la guida con Esc, preme di nuovo «Aggiungi account» e sceglie «Password per le app di Google»
    Allora La stessa finestra con ciò che serve a quel tipo: indirizzo, password per le app, «Indietro» e «Collega account».
    Quando Chiude la finestra, apre «Credenziali» e preme «Imposta una frase di trasferimento»
    Allora Due campi per la frase e la sua ripetizione, «Salva la frase» e «Annulla».
    E Annulla e riprendi il consenso. Forza credenziali assenti su una casella e ricollega solo quella.

  # docs/ux-flows/flussi/impostazioni-firme.md
  Scenario: UX-052 Impostazioni: firme e alias · impostazioni-firme
    Dato un profilo di prova isolato nella condizione «L’anteprima appena aperta: Posta in arrivo, con i dati di esempio.»
    Quando Apre Impostazioni → «Firme e alias»
    Allora In alto l’elenco delle firme con «Nuova firma»; sotto «Firma per indirizzo», con l’account, i suoi mittenti e «Aggiungi alias».
    Quando Fa clic sulla firma «Work»
    Allora La finestra «Modifica firma»: nome e testo, in tre modi (Grafica, HTML, Affiancata), e «Salva firma».
    Quando Chiude la firma con Esc e seleziona il mittente di lavoro
    Allora La finestra «Modifica mittente»: la firma predefinita di quell’indirizzo e la posizione («Dopo il mio testo» o «In fondo alla conversazione»), con «Salva mittente».
    E Crea due firme e associa due mittenti. Riapri risposta e inoltro, controlla posizione e contenuto.

  # docs/ux-flows/flussi/impostazioni-archivio.md
  Scenario: UX-053 Impostazioni: archivio locale · impostazioni-archivio
    Dato un profilo di prova isolato nella condizione «L’anteprima appena aperta: Posta in arrivo, con i dati di esempio.»
    Quando Apre Impostazioni → «Archivio locale»
    Allora L’account scelto, il limite, l’interruttore per la copia offline e lo spazio usato.
    Quando Apre «Archivio locale»
    Allora Due scelte: «Limitato», che chiede il tetto, e «Illimitato».
    E Abbassa e rialza la quota. Conferma e annulla la pulizia confrontando dati locali e bozze.

  # docs/ux-flows/flussi/impostazioni-ricerca.md
  Scenario: UX-054 Impostazioni: indice della ricerca · impostazioni-ricerca
    Dato un profilo di prova isolato nella condizione «L’anteprima appena aperta: Posta in arrivo, con i dati di esempio.»
    Quando Apre Impostazioni → «Ricerca»
    Allora Entrambe le caselle indicano che serve un server. Il conteggio del totale è in corso e le email indicizzate completamente sono zero. Si vede «Pausa».
    E Interrompi e riprendi l’indice. Controlla la copertura prima di accettare zero risultati.

  # docs/ux-flows/flussi/impostazioni-assistente.md
  Scenario: UX-055 Impostazioni: assistente · impostazioni-assistente
    Dato un profilo di prova isolato nella condizione «L’anteprima appena aperta: Posta in arrivo, con i dati di esempio.»
    Quando Apre Impostazioni → «Assistente»
    Allora La sezione «Scrittura e risposte» con il campo «Provider» e il provider attuale («Regole integrate · offline»).
    Quando Apre «Provider»
    Allora Le regole integrate sono selezionate. Sono disponibili anche Anthropic, «Compatibile con OpenAI» e Ollama.
    Quando Sceglie «Compatibile con OpenAI»
    Allora Compaiono i campi del provider: Modello, Endpoint e Chiave API. «Salva modifiche» si accende.
    E Passa da Offline al servizio simulato e indietro. Confronta destinazione, autorizzazioni e dati inviati.

  # docs/ux-flows/flussi/impostazioni-calcolo.md
  Scenario: UX-056 Impostazioni: collegarsi a un server di calcolo · impostazioni-calcolo
    Dato un profilo di prova isolato nella condizione «L’anteprima appena aperta: Posta in arrivo, con i dati di esempio.»
    Quando Apre Impostazioni → «Calcolo»
    Allora Lo stato attuale («Nessun server»), a che cosa serve il server e «Collegati a un server».
    Quando Preme «Collegati a un server» e scrive l’indirizzo
    Allora Qamille prova il server mentre si scrive e dice l’esito sotto il campo: «Server Qamille trovato».
    Quando Preme «Avanti»
    Allora «Prima di collegarti» descrive i dati usati per il calcolo. Controlla anche le condizioni per la sincronizzazione delle caselle e l’eventuale inoltro a un provider esterno. La prova si ferma prima di «Acconsento, continua».
    E Connetti, simula indisponibilità e disconnetti. Verifica il comportamento di una richiesta successiva.

  # docs/ux-flows/flussi/impostazioni-agenti.md
  Scenario: UX-057 Impostazioni: accesso degli agenti (MCP) · impostazioni-agenti
    Dato un profilo di prova isolato nella condizione «L’anteprima appena aperta: Posta in arrivo, con i dati di esempio.»
    Quando Apre Impostazioni → «Accesso agenti»
    Allora Il limite generale è «Lettura e organizzazione». Il profilo default include tutti gli account e i calendari. Elaborazione AI ed eliminazione definitiva delle bozze sono spente. Il processo è fermo.
    Quando Apre «Livello di accesso»
    Allora Tre livelli: solo lettura, lettura e organizzazione, lettura, organizzazione e invio.
    Quando Scorre fino a «Installa negli assistenti»
    Allora Per ogni assistente (Codex, Claude Code…) che cosa si installa e il pulsante per farlo o per controllare l’installazione.
    E Cambia i permessi, riapri il client e confronta una lettura e una scrittura.

  # docs/ux-flows/flussi/impostazioni-rubrica.md
  Scenario: UX-058 Impostazioni: rubriche · impostazioni-rubrica
    Dato un profilo di prova isolato nella condizione «L’anteprima appena aperta: Posta in arrivo, con i dati di esempio.»
    Quando Apre Impostazioni → «Rubrica»
    Allora Le rubriche collegate con lo stato dell’ultima sincronizzazione, l’ordine di priorità e il campo degli indirizzi condivisi.
    Quando Preme «Sposta giù: Locale»
    Allora Locale scende di un posto. Il passo non salva l’ordine. Per conservarlo usa «Salva» nella sezione Rubrica.
    E Cambia priorità e indirizzi condivisi. Verifica una ricerca e un suggerimento nel compositore.

  # docs/ux-flows/flussi/impostazioni-riunioni.md
  Scenario: UX-059 Impostazioni: riunioni · impostazioni-riunioni
    Dato un profilo di prova isolato nella condizione «L’anteprima appena aperta: Posta in arrivo, con i dati di esempio.»
    Quando Apre Impostazioni → «Riunioni»
    Allora Si vedono Trascrizione, Dispositivi e Promemoria. Il promemoria è attivo un minuto prima. Per «Audio delle riunioni» occorre scorrere.
    Quando Apre «Motore di trascrizione»
    Allora I motori disponibili: «Server di calcolo» ed «Esterno compatibile OpenAI».
    E Modifica dispositivo, conservazione e promemoria. Registra di nuovo e verifica gli effetti.

  # docs/ux-flows/flussi/impostazioni-rimuovere-account.md
  Scenario: UX-060 Controllare cosa si perde rimuovendo una casella · impostazioni-rimuovere-account
    Dato un profilo di prova isolato nella condizione «La prima casella di esempio è configurata come Gmail. La sincronizzazione tra computer non è disponibile.»
    Quando Apre Account e, dal menu «⋯» della casella di lavoro, sceglie «Rimuovi la casella…»
    Allora La domanda conta le bozze locali e quelle programmate. Gli invii in attesa saranno annullati. I messaggi presso il fornitore restano disponibili.
    Quando Sceglie «Annulla»
    Allora La domanda si chiude e la casella resta disponibile.
    E Controlla i dati indicati, annulla, ripeti e conferma. Nessuna perdita sull’altro account.
