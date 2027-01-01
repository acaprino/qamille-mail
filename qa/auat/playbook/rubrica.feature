# language: it
@manual
Funzionalità: Qamille · Rubrica, assistente e cronologia

  # docs/playbook/rubrica.md · RUB-01
  Scenario: RUB-01 Apri «Tutte le rubriche», locale, A e B
    Dato un profilo di prova isolato con i dati e i servizi di «RUB-E2 · Duplicati, conflitto e ripristino»
    Quando Apri «Tutte le rubriche», locale, A e B. Cerca per nome, anche senza i suoi accenti, email, telefono e stringa assente. Cancella la ricerca.
    Allora Contatore, righe e dettaglio coerenti. «Niccolò» si trova anche con «niccolo». Stato vuoto esplicito, poi elenco ripristinato.

  # docs/playbook/rubrica.md · RUB-02
  Scenario: RUB-02 Premi «Carica altri contatti», seleziona una voce nuova e «Torna ai contatti»
    Dato un profilo di prova isolato con i dati e i servizi di «RUB-E2 · Duplicati, conflitto e ripristino»
    Quando Premi «Carica altri contatti», seleziona una voce nuova e «Torna ai contatti». Cambia filtro durante una lettura lenta.
    Allora Pagine senza doppioni, scheda corretta, nuova ricerca dalla prima pagina. Risposta vecchia ignorata.

  # docs/playbook/rubrica.md · RUB-03
  Scenario: RUB-03 Prova «Nuovo contatto» e «Aggiungi un contatto»
    Dato un profilo di prova isolato con i dati e i servizi di «RUB-E2 · Duplicati, conflitto e ripristino»
    Quando Prova «Nuovo contatto» e «Aggiungi un contatto». Cambia «Rubrica», prova «Annulla» ed Esc, poi «Salva» senza destinazione. Scrivi un nome e premi Esc.
    Allora Stesso modulo, annullamento senza modifiche, richiesta di una destinazione valida accanto a «Salva», sempre visibile. Con dati scritti Esc, la X e un clic fuori chiedono «Scartare le modifiche?».

  # docs/playbook/rubrica.md · RUB-04
  Scenario: RUB-04 Compila Nome, Azienda, Ruolo, Compleanno e Note
    Dato un profilo di prova isolato con i dati e i servizi di «RUB-E2 · Duplicati, conflitto e ripristino»
    Quando Compila Nome, Azienda, Ruolo, Compleanno e Note. Usa singolarmente «Aggiungi email», «Aggiungi telefono» e «Aggiungi indirizzo», modifica etichette e rimuovi una riga di ciascun tipo. Prova un compleanno GG/MM/AAAA e una data impossibile.
    Allora Nessun campo vicino perso. La data è salvata come AAAA-MM-GG, quella impossibile è rifiutata senza salvare. Alla riapertura restano solo i recapiti confermati. Contatto simile segnalato prima del salvataggio.

  # docs/playbook/rubrica.md · RUB-04a
  Scenario: QRU-005 RUB-04a · Su un account Google vero scegli un contatto che Google ha già, con almeno un campo che…
    Dato un profilo di prova isolato con i dati e i servizi di «RUB-E2 · Duplicati, conflitto e ripristino»
    Quando Su un account Google vero scegli un contatto che Google ha già, con almeno un campo che Qamille non mostra (secondo nome, reparto). Cambia il telefono e premi «Aggiorna ora». Rileggi il contatto su contacts.google.com. Ripeti dopo averne cambiato lì un altro campo.
    Allora La modifica arriva a Google al primo tentativo e la scheda dice «Sincronizzato». I campi che Qamille non mostra restano. Le due modifiche a campi diversi si uniscono da sole.

  # docs/playbook/rubrica.md · RUB-05
  Scenario: RUB-05 Usa «Copia» su ciascun recapito, «Scrivi» con e senza email e «Aggiungi ai contatti» su una…
    Dato un profilo di prova isolato con i dati e i servizi di «RUB-E2 · Duplicati, conflitto e ripristino»
    Quando Usa «Copia» su ciascun recapito, «Scrivi» con e senza email e «Aggiungi ai contatti» su una scheda derivata dalla posta.
    Allora Copia esatta del valore. Nessun destinatario inventato. La fonte in sola lettura resta intatta.

  # docs/playbook/rubrica.md · RUB-06
  Scenario: RUB-06 Dal menu della scheda scegli «Nascondi»
    Dato un profilo di prova isolato con i dati e i servizi di «RUB-E2 · Duplicati, conflitto e ripristino»
    Quando Dal menu della scheda scegli «Nascondi». Dal menu rubrica attiva «Mostra nascosti», seleziona la scheda e «Mostra di nuovo». Prima di mostrarla, ricevi un suo messaggio.
    Allora La voce sparisce dalla vista ordinaria anche dopo il messaggio, resta identificata come nascosta e ricompare stabilmente dopo il ripristino.

  # docs/playbook/rubrica.md · RUB-07
  Scenario: RUB-07 Scegli «Elimina…», deseleziona tutte le rubriche, annulla e ripeti con una sola origine…
    Dato un profilo di prova isolato con i dati e i servizi di «RUB-E2 · Duplicati, conflitto e ripristino»
    Quando Scegli «Elimina…», deseleziona tutte le rubriche, annulla e ripeti con una sola origine scrivibile. Conferma «Elimina».
    Allora Conferma bloccata senza selezione. Solo l’origine scelta viene eliminata, l’altra rimane leggibile.

  # docs/playbook/rubrica.md · RUB-08
  Scenario: RUB-08 In «Duplicati» prova «Chiudi duplicati», «Stessa persona» e «Persone diverse» su gruppi…
    Dato un profilo di prova isolato con i dati e i servizi di «RUB-E2 · Duplicati, conflitto e ripristino»
    Quando In «Duplicati» prova «Chiudi duplicati», «Stessa persona» e «Persone diverse» su gruppi separati, compreso uno con il solo nome uguale.
    Allora Il gruppo con il solo nome uguale è nel pannello ma non nel contatore. Chiudere non decide. Le due decisioni rimuovono la proposta senza cancellare schede. A elenco vuoto appare l’esito esplicito.

  # docs/playbook/rubrica.md · RUB-09
  Scenario: RUB-09 Nell’unione prova «Solo in una», «In tutte», selezione vuota, «Consenti», modifica del…
    Dato un profilo di prova isolato con i dati e i servizi di «RUB-E2 · Duplicati, conflitto e ripristino»
    Quando Nell’unione prova «Solo in una», «In tutte», selezione vuota, «Consenti», modifica del risultato, «Annulla», «Unisci» e «Unisci ed elimina N».
    Allora Anteprima per origine e numero di eliminazioni esatti. Nessuna operazione senza destinazione o dopo annullamento.

  # docs/playbook/rubrica.md · RUB-10
  Scenario: RUB-10 Dopo l’unione premi × sull’avviso anziché «Annulla unione»
    Dato un profilo di prova isolato con i dati e i servizi di «RUB-E2 · Duplicati, conflitto e ripristino»
    Quando Dopo l’unione premi × sull’avviso anziché «Annulla unione». Simula un errore parziale durante il ripristino e scegli «Chiudi».
    Allora Chiudere l’avviso conserva l’unione. Un ripristino parziale segnala quali dati richiedono verifica.

  # docs/playbook/rubrica.md · RUB-11
  Scenario: RUB-11 Apri «Altre azioni sulla rubrica» e prova «Importa .vcf» con annullamento, file valido,…
    Dato un profilo di prova isolato con i dati e i servizi di «RUB-E2 · Duplicati, conflitto e ripristino»
    Quando Apri «Altre azioni sulla rubrica» e prova «Importa .vcf» con annullamento, file valido, vCard 2.1 con accenti, righe incomplete e file senza contatti. Prova «Esporta .vcf» con rubrica vuota e destinazione non scrivibile.
    Allora Contatori verificabili, accenti corretti, «Questo file non contiene contatti.» per un file senza vCard, nessun falso salvataggio. L’esportazione riguarda solo la rubrica locale.

  # docs/playbook/rubrica.md · RUB-12
  Scenario: RUB-12 Seleziona «Consenti la lettura», chiudi la pagina di Google e premi «Interrompi l’attesa»,…
    Dato un profilo di prova isolato con i dati e i servizi di «RUB-E2 · Duplicati, conflitto e ripristino»
    Quando Seleziona «Consenti la lettura», chiudi la pagina di Google e premi «Interrompi l’attesa», poi nega e riprova. Premi «Aggiorna ora» da Rubrica e da Impostazioni → Rubrica. Rallenta o interrompi una risposta. Ripeti senza rete.
    Allora Un solo permesso vale per leggere e scrivere la rubrica scelta. Interrompere l’attesa non mostra errori. Senza rete non viene chiesto il permesso. Stato in attesa, errore o sincronizzato per origine. I dati già letti restano consultabili.

  # docs/playbook/rubrica.md · RUB-13
  Scenario: RUB-13 In Impostazioni → Rubrica disattiva e riattiva ciascuna rubrica Google
    Dato un profilo di prova isolato con i dati e i servizi di «RUB-E2 · Duplicati, conflitto e ripristino»
    Quando In Impostazioni → Rubrica disattiva e riattiva ciascuna rubrica Google. Prova «Consenti la scrittura» con rifiuto e successivo consenso. Fai rifiutare a Google una modifica.
    Allora Un avviso dice in italiano che la modifica non è arrivata a Google e perché. Esito e ultimo aggiornamento coerenti con il servizio. Nessuna scrittura prima del consenso. Un account collegato con una password per le app non ha rubriche Google. Senza Google resta disponibile la rubrica locale.

  # docs/playbook/rubrica.md · RUB-14
  Scenario: RUB-14 Usa «Sposta su» e «Sposta giù» fino ai limiti
    Dato un profilo di prova isolato con i dati e i servizi di «RUB-E2 · Duplicati, conflitto e ripristino»
    Quando Usa «Sposta su» e «Sposta giù» fino ai limiti. Inserisci «info, vendite» negli indirizzi condivisi. Ripeti scrivendo appena la pagina si apre, con il servizio rallentato. Cambia sezione senza salvare, poi premi «Salva», riapri e ripeti con errore di scrittura.
    Allora La domanda «Vuoi salvare le modifiche?» prima di perdere l’ordine. Ordine persistente, estremi protetti, indirizzi condivisi esclusi dalle proposte di unione. «Salvato» solo a conferma ricevuta. Il testo scritto resta quando arrivano le impostazioni.

  # docs/playbook/rubrica.md · AI-01
  Scenario: QRU-016 AI-01 · Prova separatamente «Che cosa ho oggi?», «Quali fatture ho ricevuto?» e «Quali meeting ho in…
    Dato un profilo di prova isolato con i dati e i servizi di «AI-E1 · Dalla domanda alla prova nella posta»
    Quando Prova separatamente «Che cosa ho oggi?», «Quali fatture ho ricevuto?» e «Quali meeting ho in programma?». Chiedi anche «Che riunioni ho domani?» e «Che cosa mi è arrivato ieri?».
    Allora Il testo scelto appare nella bozza e può essere modificato prima dell’invio. La richiesta contiene data e ora correnti, la data di ogni messaggio e, per le domande sugli impegni, titolo e data degli eventi delle due settimane successive, senza le note.

  # docs/playbook/rubrica.md · AI-02
  Scenario: QRU-017 AI-02 · Invia testo vuoto, soli spazi e testo multilinea
    Dato un profilo di prova isolato con i dati e i servizi di «AI-E1 · Dalla domanda alla prova nella posta»
    Quando Invia testo vuoto, soli spazi e testo multilinea. Ripeti con doppio clic e servizio lento, poi premi «Interrompi».
    Allora Nessuna richiesta vuota o doppia. Stato di lettura visibile, invio nuovamente possibile al termine. «Interrompi» mostra «Interrotto» e libera subito la pagina. La risposta tardiva è ignorata.

  # docs/playbook/rubrica.md · AI-03
  Scenario: QRU-018 AI-03 · Simula errore dell’ultima risposta e premi «Riprova»
    Dato un profilo di prova isolato con i dati e i servizi di «AI-E1 · Dalla domanda alla prova nella posta»
    Quando Simula errore dell’ultima risposta e premi «Riprova». Ripeti su un errore precedente e prosegui per sei domande.
    Allora L’ultimo turno viene sostituito, un errore più vecchio riproposto in coda. La richiesta contiene al massimo quattro coppie riuscite precedenti.

  # docs/playbook/rubrica.md · AI-04
  Scenario: QRU-019 AI-04 · Prova zero fonti, una, più gruppi e due file omonimi di messaggi diversi
    Dato un profilo di prova isolato con i dati e i servizi di «AI-E1 · Dalla domanda alla prova nella posta»
    Quando Prova zero fonti, una, più gruppi e due file omonimi di messaggi diversi. Apri fonti di domande differenti.
    Allora Menu assente senza fonti, gruppi e riferimenti corretti, nessuna confusione fra allegati omonimi.

  # docs/playbook/rubrica.md · AI-05
  Scenario: QRU-020 AI-05 · Seleziona schede, trascina, separa, massimizza, ripristina e chiudi il risultato
    Dato un profilo di prova isolato con i dati e i servizi di «AI-E1 · Dalla domanda alla prova nella posta»
    Quando Seleziona schede, trascina, separa, massimizza, ripristina e chiudi il risultato. Prova a chiudere Chat.
    Allora Schede e contenuti restano associati. Conversazione sempre raggiungibile, bozza conservata tra le schede.

  # docs/playbook/rubrica.md · AI-06
  Scenario: QRU-021 AI-06 · Simula lettura fallita, premi «Riprova» sulla fonte e fai sparire l’allegato dal servizio
    Dato un profilo di prova isolato con i dati e i servizi di «AI-E1 · Dalla domanda alla prova nella posta»
    Quando Simula lettura fallita, premi «Riprova» sulla fonte e fai sparire l’allegato dal servizio.
    Allora Recupero della fonte corretta o avviso di indisponibilità. Nessun contenuto di un altro messaggio.

  # docs/playbook/rubrica.md · AI-07
  Scenario: QRU-022 AI-07 · In Impostazioni → Assistente cambia fornitore, modello, endpoint e chiave di prova
    Dato un profilo di prova isolato con i dati e i servizi di «AI-E1 · Dalla domanda alla prova nella posta»
    Quando In Impostazioni → Assistente cambia fornitore, modello, endpoint e chiave di prova. Prova consenso negato, servizio offline e salvataggio riuscito.
    Allora Nessuna domanda inviata senza consenso al servizio scelto. Chiave mai esposta. Il cambio di destinazione non trasferisce la vecchia conversazione.

  # docs/playbook/rubrica.md · AI-08
  Scenario: QRU-023 AI-08 · Nella trattativa di prova chiedi «Quale cifra è stata accettata per il preventivo PRV-418?»,…
    Dato un profilo di prova isolato con i dati e i servizi di «AI-E1 · Dalla domanda alla prova nella posta»
    Quando Nella trattativa di prova chiedi «Quale cifra è stata accettata per il preventivo PRV-418?», poi aggiungi `on:` con la data dell’offerta.
    Allora Senza data la richiesta contiene offerta e conferma in ordine cronologico. Con la data contiene solo l’offerta e la risposta non cita la conferma.

  # docs/playbook/rubrica.md · AI-09
  Scenario: QRU-024 AI-09 · Fai una domanda su una conversazione con più di dieci messaggi e apri «Fonti»
    Dato un profilo di prova isolato con i dati e i servizi di «AI-E1 · Dalla domanda alla prova nella posta»
    Quando Fai una domanda su una conversazione con più di dieci messaggi e apri «Fonti». Ripeti con un servizio che accetta poco testo.
    Allora «Stessa conversazione» elenca i messaggi letti per contesto, «Non letta» quelli rimasti fuori. Le altre conversazioni pertinenti restano tra le fonti.

  # docs/playbook/rubrica.md · AI-10
  Scenario: QRU-025 AI-10 · Con il servizio simulato lento, sposta nel Cestino un messaggio pertinente e sostituisci un…
    Dato un profilo di prova isolato con i dati e i servizi di «AI-E1 · Dalla domanda alla prova nella posta»
    Quando Con il servizio simulato lento, sposta nel Cestino un messaggio pertinente e sostituisci un allegato durante la domanda.
    Allora La richiesta all’assistente non contiene il messaggio spostato né il testo del vecchio allegato.

  # docs/playbook/rubrica.md · AI-11
  Scenario: QRU-026 AI-11 · Collega un servizio simulato che conta le richieste e lascia passare un’ora con «Riassunti…
    Dato un profilo di prova isolato con i dati e i servizi di «AI-E1 · Dalla domanda alla prova nella posta»
    Quando Collega un servizio simulato che conta le richieste e lascia passare un’ora con «Riassunti delle conversazioni» spento. In Impostazioni → Assistente leggi servizio e limiti, accendi un solo account e attendi.
    Allora Prima del sì il contatore resta a zero. Dopo, arrivano solo conversazioni di quell’account ferme da dieci minuti, con al massimo 50 richieste al giorno. Le caselle PEC non sono in elenco.

  # docs/playbook/rubrica.md · AI-12
  Scenario: QRU-027 AI-12 · Apri un messaggio della trattativa, espandi «Riassunto della conversazione» e premi ogni…
    Dato un profilo di prova isolato con i dati e i servizi di «AI-E1 · Dalla domanda alla prova nella posta»
    Quando Apri un messaggio della trattativa, espandi «Riassunto della conversazione» e premi ogni email citata. Poi sposta nel Cestino un messaggio dello scambio.
    Allora Ogni riga apre le email da cui viene. Dopo lo spostamento il riassunto scompare.

  # docs/playbook/rubrica.md · AI-13
  Scenario: QRU-028 AI-13 · Con i riassunti pronti usa «In pausa», spegni e riaccendi
    Dato un profilo di prova isolato con i dati e i servizi di «AI-E1 · Dalla domanda alla prova nella posta»
    Quando Con i riassunti pronti usa «In pausa», spegni e riaccendi. Cambia provider e salva. Simula la quota esaurita.
    Allora In pausa i riassunti pronti restano. Spenti spariscono dal messaggio aperto e da `conversation-summaries/`. Il nuovo provider non riceve nulla prima di «Continua con questo provider». Con la quota esaurita posta, ricerca e domande funzionano.

  # docs/playbook/rubrica.md · AI-14
  Scenario: QRU-029 AI-14 · Chiedi «Quale sconto abbiamo proposto in riunione per il preventivo PRV-418?»
    Dato un profilo di prova isolato con i dati e i servizi di «AI-E1 · Dalla domanda alla prova nella posta»
    Quando Chiedi «Quale sconto abbiamo proposto in riunione per il preventivo PRV-418?». Ripeti correggendo la trascrizione mentre il servizio scrive, poi escludendo la riunione dalla ricerca. Chiedi anche «Quale email conferma il preventivo PRV-418?».
    Allora La risposta distingue proposta e conferma, e «Fonti» apre il punto della trascrizione. Dopo la correzione vale solo il testo nuovo. La riunione esclusa e la domanda di sola posta non portano passaggi della trascrizione.

  # docs/playbook/rubrica.md · AI-15
  Scenario: QRU-030 AI-15 · Con i riassunti accesi prepara una conversazione di 60 messaggi con i testi ancora sul…
    Dato un profilo di prova isolato con i dati e i servizi di «AI-E1 · Dalla domanda alla prova nella posta»
    Quando Con i riassunti accesi prepara una conversazione di 60 messaggi con i testi ancora sul server e una più vecchia con i testi sul dispositivo. Rendi irraggiungibile la casella durante il lavoro e attendi un quarto d’ora. Ripristinala e attendi un’ora.
    Allora Dopo l’errore la pagina dice che i riassunti sono fermi e riprovano da soli. Dopo la pausa la conversazione più vecchia ha il suo riassunto, anche senza casella. Della prima il servizio non riceve nulla finché la casella non risponde. Alla ripresa si scaricano al massimo gli ultimi 40 messaggi e il testo inviato resta entro 12.000 caratteri.

  # docs/playbook/rubrica.md · ATT-01
  Scenario: ATT-01 Apri e chiudi l’elenco dalla barra e dall’indicatore in corso
    Dato un profilo di prova isolato con i dati e i servizi di «ATT-E1 · Dall’azione all’esito in cronologia»
    Quando Apri e chiudi l’elenco dalla barra e dall’indicatore in corso. Ripeti con Esc e clic esterno.
    Allora Un solo pannello, sezioni «In corso» e «Recenti» coerenti, focus restituito al comando.

  # docs/playbook/rubrica.md · ATT-02
  Scenario: ATT-02 Simula un’attività senza aggiornamenti per alcuni minuti e poi invia un aggiornamento
    Dato un profilo di prova isolato con i dati e i servizi di «ATT-E1 · Dall’azione all’esito in cronologia»
    Quando Simula un’attività senza aggiornamenti per alcuni minuti e poi invia un aggiornamento.
    Allora Compare l’avviso di inattività e scompare alla ripresa. Nessun successo inventato.

  # docs/playbook/rubrica.md · ATT-03
  Scenario: ATT-03 Da «Vedi tutta l’attività» seleziona «Tutto», «Azioni», «Eventi» ed «Errori»
    Dato un profilo di prova isolato con i dati e i servizi di «ATT-E1 · Dall’azione all’esito in cronologia»
    Quando Da «Vedi tutta l’attività» seleziona «Tutto», «Azioni», «Eventi» ed «Errori». Ripeti con un evento dell’assistente e un’azione annullata.
    Allora Ogni categoria mostra le righe pertinenti, etichette e date corrette. Nessun elemento duplicato.

  # docs/playbook/rubrica.md · ATT-04
  Scenario: ATT-04 Premi «Carica altri», interrompi la richiesta, premi «Riprova»
    Dato un profilo di prova isolato con i dati e i servizi di «ATT-E1 · Dall’azione all’esito in cronologia»
    Quando Premi «Carica altri», interrompi la richiesta, premi «Riprova». Cambia filtro mentre arriva una risposta precedente.
    Allora La prima pagina resta leggibile. La pagina successiva compare una sola volta e la risposta vecchia non cambia il filtro.

  # docs/playbook/rubrica.md · ATT-05
  Scenario: ATT-05 Apri cronologia vuota, categoria vuota, modalità senza supporto ed errore di lettura
    Dato un profilo di prova isolato con i dati e i servizi di «ATT-E1 · Dall’azione all’esito in cronologia»
    Quando Apri cronologia vuota, categoria vuota, modalità senza supporto ed errore di lettura.
    Allora Quattro esiti distinguibili. Nessuna credenziale, codice di accesso o contenuto riservato nei dettagli.
