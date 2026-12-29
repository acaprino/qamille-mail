# Rubrica, Assistente e Attività

Usa un profilo temporaneo con rubrica locale, due rubriche Google simulate A e B, un mittente presente solo nella posta, due contatti simili e almeno due pagine di risultati. Prepara la proposta Q4 con allegato PDF, una riunione trascritta, un calendario e una cronologia sintetici. Intercetta invio, clipboard, accessi e richieste AI. Registra per ogni riga esito, ID, numero di richieste e differenze fra dati attesi e riletti. Ripeti in finestra stretta, con puntatore e con Tab, Invio, Spazio ed Esc.

## Rubrica

### RUB-E1 · Dalla posta alla rubrica e ritorno

1. Apri una mail del mittente di prova. Usa «Aggiungi ai contatti», verifica nome e indirizzo proposti, scegli la rubrica locale, aggiungi telefono, azienda e note. Premi «Salva» due volte rapidamente. Deve apparire una sola scheda.
2. Trovala per telefono, apri «Modifica», cambia nome e aggiungi una seconda email con etichetta. Salva, cambia sezione, riapri e verifica entrambe le email, il nome e gli altri dati invariati.
3. Premi «Scrivi». Controlla il destinatario nella bozza, rimuovilo, cerca di nuovo il contatto e scegli l’altro indirizzo. Ripeti in Cc e Ccn. Spedisci al solo simulatore e verifica che riceva una copia con i destinatari previsti.
4. Esporta la rubrica locale, importa il file in un secondo profilo vuoto e confronta i campi. Elimina la sola copia importata e controlla che la scheda iniziale sia intatta.

### RUB-E2 · Duplicati, conflitto e ripristino

1. Crea su A e B due schede della stessa persona con dati diversi. Concedi lettura e scrittura soltanto ad A. Aggiorna, apri «Duplicati» e confronta le origini.
2. Scegli «Unisci…», verifica le modifiche previste per ogni rubrica e nega la scrittura su B. Nessuna modifica deve raggiungere B senza permesso. Riapri, concedi e scegli una destinazione.
3. Conferma l’unione sulle copie di prova, ricarica e confronta le origini con l’anteprima. Premi «Annulla unione». Verifica valori originali, copie ripristinate e segnalazione del duplicato.
4. Modifica lo stesso campo su A e nel client mentre è offline. Ripristina la rete. Risolvi il conflitto prima con «Tieni la mia» e su una seconda copia con «Tieni quella di Google». Rileggi localmente e dal simulatore, controllando che B resti invariata.

| ID | Comando e prova | Risultato atteso |
|---|---|---|
| RUB-01 | Apri «Tutte le rubriche», locale, A e B. Cerca per nome, anche senza i suoi accenti, email, telefono e stringa assente. Cancella la ricerca. | Contatore, righe e dettaglio coerenti. «Niccolò» si trova anche con «niccolo». Stato vuoto esplicito, poi elenco ripristinato. |
| RUB-02 | Premi «Carica altri contatti», seleziona una voce nuova e «Torna ai contatti». Cambia filtro durante una lettura lenta. | Pagine senza doppioni, scheda corretta, nuova ricerca dalla prima pagina. Risposta vecchia ignorata. |
| RUB-03 | Prova «Nuovo contatto» e «Aggiungi un contatto». Cambia «Rubrica», prova «Annulla» ed Esc, poi «Salva» senza destinazione. Scrivi un nome e premi Esc. | Stesso modulo, annullamento senza modifiche, richiesta di una destinazione valida accanto a «Salva», sempre visibile. Con dati scritti Esc, la X e un clic fuori chiedono «Scartare le modifiche?». |
| RUB-04 | Compila Nome, Azienda, Ruolo, Compleanno e Note. Usa singolarmente «Aggiungi email», «Aggiungi telefono» e «Aggiungi indirizzo», modifica etichette e rimuovi una riga di ciascun tipo. Prova un compleanno GG/MM/AAAA e una data impossibile. | Nessun campo vicino perso. La data è salvata come AAAA-MM-GG, quella impossibile è rifiutata senza salvare. Alla riapertura restano solo i recapiti confermati. Contatto simile segnalato prima del salvataggio. |
| RUB-04a | Su un account Google vero scegli un contatto che Google ha già, con almeno un campo che Qamille non mostra (secondo nome, reparto). Cambia il telefono e premi «Aggiorna ora». Rileggi il contatto su contacts.google.com. Ripeti dopo averne cambiato lì un altro campo. | La modifica arriva a Google al primo tentativo e la scheda dice «Sincronizzato». I campi che Qamille non mostra restano. Le due modifiche a campi diversi si uniscono da sole. |
| RUB-05 | Usa «Copia» su ciascun recapito, «Scrivi» con e senza email e «Aggiungi ai contatti» su una scheda derivata dalla posta. | Copia esatta del valore. Nessun destinatario inventato. La fonte in sola lettura resta intatta. |
| RUB-06 | Dal menu della scheda scegli «Nascondi». Dal menu rubrica attiva «Mostra nascosti», seleziona la scheda e «Mostra di nuovo». Prima di mostrarla, ricevi un suo messaggio. | La voce sparisce dalla vista ordinaria anche dopo il messaggio, resta identificata come nascosta e ricompare stabilmente dopo il ripristino. |
| RUB-07 | Scegli «Elimina…», deseleziona tutte le rubriche, annulla e ripeti con una sola origine scrivibile. Conferma «Elimina». | Conferma bloccata senza selezione. Solo l’origine scelta viene eliminata, l’altra rimane leggibile. |
| RUB-08 | In «Duplicati» prova «Chiudi duplicati», «Stessa persona» e «Persone diverse» su gruppi separati, compreso uno con il solo nome uguale. | Il gruppo con il solo nome uguale è nel pannello ma non nel contatore. Chiudere non decide. Le due decisioni rimuovono la proposta senza cancellare schede. A elenco vuoto appare l’esito esplicito. |
| RUB-09 | Nell’unione prova «Solo in una», «In tutte», selezione vuota, «Consenti», modifica del risultato, «Annulla», «Unisci» e «Unisci ed elimina N». | Anteprima per origine e numero di eliminazioni esatti. Nessuna operazione senza destinazione o dopo annullamento. |
| RUB-10 | Dopo l’unione premi × sull’avviso anziché «Annulla unione». Simula un errore parziale durante il ripristino e scegli «Chiudi». | Chiudere l’avviso conserva l’unione. Un ripristino parziale segnala quali dati richiedono verifica. |
| RUB-11 | Apri «Altre azioni sulla rubrica» e prova «Importa .vcf» con annullamento, file valido, vCard 2.1 con accenti, righe incomplete e file senza contatti. Prova «Esporta .vcf» con rubrica vuota e destinazione non scrivibile. | Contatori verificabili, accenti corretti, «Questo file non contiene contatti.» per un file senza vCard, nessun falso salvataggio. L’esportazione riguarda solo la rubrica locale. |
| RUB-12 | Seleziona «Consenti la lettura», chiudi la pagina di Google e premi «Interrompi l’attesa», poi nega e riprova. Premi «Aggiorna ora» da Rubrica e da Impostazioni → Rubrica. Rallenta o interrompi una risposta. Ripeti senza rete. | Un solo permesso vale per leggere e scrivere la rubrica scelta. Interrompere l’attesa non mostra errori. Senza rete non viene chiesto il permesso. Stato in attesa, errore o sincronizzato per origine. I dati già letti restano consultabili. |
| RUB-13 | In Impostazioni → Rubrica disattiva e riattiva ciascuna rubrica Google. Prova «Consenti la scrittura» con rifiuto e successivo consenso. Fai rifiutare a Google una modifica. | Un avviso dice in italiano che la modifica non è arrivata a Google e perché. Esito e ultimo aggiornamento coerenti con il servizio. Nessuna scrittura prima del consenso. Un account collegato con una password per le app non ha rubriche Google. Senza Google resta disponibile la rubrica locale. |
| RUB-14 | Usa «Sposta su» e «Sposta giù» fino ai limiti. Inserisci «info, vendite» negli indirizzi condivisi. Ripeti scrivendo appena la pagina si apre, con il servizio rallentato. Cambia sezione senza salvare, poi premi «Salva», riapri e ripeti con errore di scrittura. | La domanda «Vuoi salvare le modifiche?» prima di perdere l’ordine. Ordine persistente, estremi protetti, indirizzi condivisi esclusi dalle proposte di unione. «Salvato» solo a conferma ricevuta. Il testo scritto resta quando arrivano le impostazioni. |

[Ricette della Rubrica](../ux-flows/agente/flussi/70-rubrica.mjs) e [test dei contatti](../../desktop/tests/contacts.mjs).

## Assistente

### AI-E1 · Dalla domanda alla prova nella posta

1. Usa l’assistente simulato con una risposta nota che cita messaggio Q4, PDF e un punto della trascrizione. Scegli «Quali fatture ho ricevuto?», modifica la domanda e premi «Invia». Verifica una sola richiesta, stato d’attesa, risposta e fonti coerenti.
2. Apri «Fonti», seleziona il PDF, verifica nome, contenuto e messaggio associato. Scegli «Email di origine» e confronta mittente, destinatari, data e corpo con il campione. Riaprendo la stessa fonte deve tornare in primo piano la scheda esistente.
3. Torna a Chat, poni una domanda successiva e apri la fonte della riunione. Verifica riunione e istante indicato nella trascrizione. Ripeti con fonte mancante o accesso negato. Non deve apparire il contenuto della fonte precedente.

| ID | Comando e prova | Risultato atteso |
|---|---|---|
| AI-01 | Prova separatamente «Che cosa ho oggi?», «Quali fatture ho ricevuto?» e «Quali meeting ho in programma?». Chiedi anche «Che riunioni ho domani?» e «Che cosa mi è arrivato ieri?». | Il testo scelto appare nella bozza e può essere modificato prima dell’invio. La richiesta contiene data e ora correnti, la data di ogni messaggio e, per le domande sugli impegni, titolo e data degli eventi delle due settimane successive, senza le note. |
| AI-02 | Invia testo vuoto, soli spazi e testo multilinea. Ripeti con doppio clic e servizio lento, poi premi «Interrompi». | Nessuna richiesta vuota o doppia. Stato di lettura visibile, invio nuovamente possibile al termine. «Interrompi» mostra «Interrotto» e libera subito la pagina. La risposta tardiva è ignorata. |
| AI-03 | Simula errore dell’ultima risposta e premi «Riprova». Ripeti su un errore precedente e prosegui per sei domande. | L’ultimo turno viene sostituito, un errore più vecchio riproposto in coda. La richiesta contiene al massimo quattro coppie riuscite precedenti. |
| AI-04 | Prova zero fonti, una, più gruppi e due file omonimi di messaggi diversi. Apri fonti di domande differenti. | Menu assente senza fonti, gruppi e riferimenti corretti, nessuna confusione fra allegati omonimi. |
| AI-05 | Seleziona schede, trascina, separa, massimizza, ripristina e chiudi il risultato. Prova a chiudere Chat. | Schede e contenuti restano associati. Conversazione sempre raggiungibile, bozza conservata tra le schede. |
| AI-06 | Simula lettura fallita, premi «Riprova» sulla fonte e fai sparire l’allegato dal servizio. | Recupero della fonte corretta o avviso di indisponibilità. Nessun contenuto di un altro messaggio. |
| AI-07 | In Impostazioni → Assistente cambia fornitore, modello, endpoint e chiave di prova. Prova consenso negato, servizio offline e salvataggio riuscito. | Nessuna domanda inviata senza consenso al servizio scelto. Chiave mai esposta. Il cambio di destinazione non trasferisce la vecchia conversazione. |
| AI-08 | Nella trattativa di prova chiedi «Quale cifra è stata accettata per il preventivo PRV-418?», poi aggiungi `on:` con la data dell’offerta. | Senza data la richiesta contiene offerta e conferma in ordine cronologico. Con la data contiene solo l’offerta e la risposta non cita la conferma. |
| AI-09 | Fai una domanda su una conversazione con più di dieci messaggi e apri «Fonti». Ripeti con un servizio che accetta poco testo. | «Stessa conversazione» elenca i messaggi letti per contesto, «Non letta» quelli rimasti fuori. Le altre conversazioni pertinenti restano tra le fonti. |
| AI-10 | Con il servizio simulato lento, sposta nel Cestino un messaggio pertinente e sostituisci un allegato durante la domanda. | La richiesta all’assistente non contiene il messaggio spostato né il testo del vecchio allegato. |
| AI-11 | Collega un servizio simulato che conta le richieste e lascia passare un’ora con «Riassunti delle conversazioni» spento. In Impostazioni → Assistente leggi servizio e limiti, accendi un solo account e attendi. | Prima del sì il contatore resta a zero. Dopo, arrivano solo conversazioni di quell’account ferme da dieci minuti, con al massimo 50 richieste al giorno. Le caselle PEC non sono in elenco. |
| AI-12 | Apri un messaggio della trattativa, espandi «Riassunto della conversazione» e premi ogni email citata. Poi sposta nel Cestino un messaggio dello scambio. | Ogni riga apre le email da cui viene. Dopo lo spostamento il riassunto scompare. |
| AI-13 | Con i riassunti pronti usa «In pausa», spegni e riaccendi. Cambia provider e salva. Simula la quota esaurita. | In pausa i riassunti pronti restano. Spenti spariscono dal messaggio aperto e da `conversation-summaries/`. Il nuovo provider non riceve nulla prima di «Continua con questo provider». Con la quota esaurita posta, ricerca e domande funzionano. |
| AI-14 | Chiedi «Quale sconto abbiamo proposto in riunione per il preventivo PRV-418?». Ripeti correggendo la trascrizione mentre il servizio scrive, poi escludendo la riunione dalla ricerca. Chiedi anche «Quale email conferma il preventivo PRV-418?». | La risposta distingue proposta e conferma, e «Fonti» apre il punto della trascrizione. Dopo la correzione vale solo il testo nuovo. La riunione esclusa e la domanda di sola posta non portano passaggi della trascrizione. |
| AI-15 | Con i riassunti accesi prepara una conversazione di 60 messaggi con i testi ancora sul server e una più vecchia con i testi sul dispositivo. Rendi irraggiungibile la casella durante il lavoro e attendi un quarto d’ora. Ripristinala e attendi un’ora. | Dopo l’errore la pagina dice che i riassunti sono fermi e riprovano da soli. Dopo la pausa la conversazione più vecchia ha il suo riassunto, anche senza casella. Della prima il servizio non riceve nulla finché la casella non risponde. Alla ripresa si scaricano al massimo gli ultimi 40 messaggi e il testo inviato resta entro 12.000 caratteri. |

[Assistente sul server simulato](../../desktop/tests/assistant-server-ui.mjs) e [regole del fornitore](../../desktop/tests/assistant-server.mjs).

## Attività

### ATT-E1 · Dall’azione all’esito in cronologia

1. Avvia la sincronizzazione simulata di due caselle. Fai fallire A e completa B. Apri «Attività in corso» e controlla account, operazione e avanzamento. Ripristina A e premi «Riprova». Nessun indicatore bloccato dopo la conclusione.
2. Archivia una mail e annulla. Apri «Cronologia delle attività» e poi «Vedi tutta l’attività». Trova la riga dell’azione annullata e l’errore di A. Verifica ordine temporale e appartenenza alle caselle.
3. Cambia filtro, carica la seconda pagina, torna in Posta e riapri la cronologia. Sul desktop riavvia sullo stesso profilo. Le operazioni concluse non devono riapparire come attive.

| ID | Comando e prova | Risultato atteso |
|---|---|---|
| ATT-01 | Apri e chiudi l’elenco dalla barra e dall’indicatore in corso. Ripeti con Esc e clic esterno. | Un solo pannello, sezioni «In corso» e «Recenti» coerenti, focus restituito al comando. |
| ATT-02 | Simula un’attività senza aggiornamenti per alcuni minuti e poi invia un aggiornamento. | Compare l’avviso di inattività e scompare alla ripresa. Nessun successo inventato. |
| ATT-03 | Da «Vedi tutta l’attività» seleziona «Tutto», «Azioni», «Eventi» ed «Errori». Ripeti con un evento dell’assistente e un’azione annullata. | Ogni categoria mostra le righe pertinenti, etichette e date corrette. Nessun elemento duplicato. |
| ATT-04 | Premi «Carica altri», interrompi la richiesta, premi «Riprova». Cambia filtro mentre arriva una risposta precedente. | La prima pagina resta leggibile. La pagina successiva compare una sola volta e la risposta vecchia non cambia il filtro. |
| ATT-05 | Apri cronologia vuota, categoria vuota, modalità senza supporto ed errore di lettura. | Quattro esiti distinguibili. Nessuna credenziale, codice di accesso o contenuto riservato nei dettagli. |

[Ricette di Assistente e Attività](../ux-flows/agente/flussi/80-riunioni-assistente-attivita.mjs), [indicatori](../../desktop/tests/activity.mjs) e [cronologia](../../desktop/tests/activity-log.mjs).
