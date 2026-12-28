# Registro dei flussi

Ogni riga è una prova separata. Apri la scheda, esegui tutti i passi e riparti dai dati iniziali per ogni variante e caso nativo. Il file di test indicato copre una parte del percorso. Completa la verifica finale anche quando il file passa. Le stesse funzioni sono provate anche sul programma vero, per area, dalla [prova automatica](README.md#prova-automatica-sul-programma-vero). Le prove aggiuntive per i singoli comandi sono nel [playbook](README.md).

## Avvio e accesso

| Prova | Verifica finale | Test correlato |
|---|---|---|
| [Accedere a Qamille Professional](../ux-flows/flussi/avvio-accedere.md) | La posta si apre una sola volta. Riavvia e verifica che la sessione autorizzata venga riconosciuta. | [onboarding-professional](../../desktop/tests/onboarding-professional.mjs) |
| [Il server non risponde](../ux-flows/flussi/avvio-server-non-risponde.md) | Riprova prima e dopo il ripristino del server. Niente richieste parallele o perdita dei dati inseriti. | [onboarding-professional](../../desktop/tests/onboarding-professional.mjs) |
| [Creare un account](../ux-flows/flussi/avvio-creare-account.md) | Rifiuta un codice scaduto, reinvia e conferma quello nuovo. Un solo account e una sessione. | [signup-professional](../../desktop/tests/signup-professional.mjs) |
| [Reimpostare la password](../ux-flows/flussi/avvio-password-dimenticata.md) | Usa il codice una volta, rientra con la nuova password e verifica la revoca delle sessioni precedenti. | [password-reset](../../desktop/tests/password-reset.mjs) |
| [L’avvio non riesce](../ux-flows/flussi/avvio-spazio-di-lavoro.md) | Con archivio illeggibile nessuna inizializzazione distruttiva. Ripristina la lettura e riapri i dati originari. | [workspace-startup-native](../../desktop/tests/workspace-startup-native.mjs) |
| [Aprire le credenziali di un altro computer](../ux-flows/flussi/avvio-credenziali-altro-computer.md) | Una chiave errata non cambia l’archivio. Con la chiave valida accedi dopo il riavvio. | [vault-key](../../desktop/tests/vault-key.mjs) |
| [Superare un errore di accesso e cambiare la password provvisoria](../ux-flows/flussi/avvio-password-provvisoria.md) | Dopo un errore, imponi il cambio password e verifica il rientro col nuovo dispositivo. | [server-connect](../../desktop/tests/server-connect.mjs) |

## Finestra e navigazione

| Prova | Verifica finale | Test correlato |
|---|---|---|
| [Passare da una pagina all’altra](../ux-flows/flussi/finestra-navigazione.md) | Posta, Rubrica, Calendario, Riunioni, Assistente, Posta. Verifica cartella, lettore e contatore, poi ripeti senza il messaggio. | [mail-opening](../../desktop/tests/mail-opening.mjs) |
| [La barra laterale: account, cartelle, menu dell’utente](../ux-flows/flussi/finestra-barra-laterale.md) | Passa tra due caselle e Tutti. Apri ogni cartella, le etichette e ogni destinazione del menu. | [smoke](../../desktop/tests/smoke.mjs) |
| [La palette dei comandi](../ux-flows/flussi/finestra-palette-comandi.md) | Cerca e attiva ciascun comando. Ripeti con Esc, il focus torna a chi ha aperto la palette. | [shortcut-guard](../../desktop/tests/shortcut-guard.mjs) |
| [Passare all’aspetto scuro](../ux-flows/flussi/finestra-aspetto-scuro.md) | Cambia aspetto due volte. Controlla contrasto, avvio e nuove finestre. | [look](../../desktop/tests/look.mjs) |
| [Finestra piccola e disposizioni strette](../ux-flows/flussi/finestra-stretta.md) | Riduci fino alla larghezza minima e ripristina. Naviga in un solo pannello e ritorna alla riga. | [window-native](../../desktop/tests/window-native.mjs) |

## Posta: leggere e organizzare

| Prova | Verifica finale | Test correlato |
|---|---|---|
| [Passare tra cartelle, etichette e account](../ux-flows/flussi/posta-cartelle.md) | Passa da Work a Personal e apri Projects. Nessun corpo della casella precedente nel lettore. | [mail-opening](../../desktop/tests/mail-opening.mjs) |
| [Scegliere la vista di Posta in arrivo](../ux-flows/flussi/posta-viste.md) | Prova ciascun filtro in entrambe le viste. Riapri e verifica la scelta Email o Conversazioni. | [thread-rows](../../desktop/tests/thread-rows.mjs) |
| [Leggere un messaggio](../ux-flows/flussi/posta-leggere.md) | Verifica corpo, dettagli, copia e letto. Durante due risposte invertite resta l’ultima mail richiesta. | [mail-opening](../../desktop/tests/mail-opening.mjs) |
| [Completare, archiviare o cestinare un messaggio](../ux-flows/flussi/posta-completare-archiviare.md) | Per ciascuna azione prova recupero e scadenza. Rileggi origine e destinazione. | [undo](../../desktop/tests/undo.mjs) |
| [Fissare un messaggio e segnarlo come non letto](../ux-flows/flussi/posta-fissare-non-letto.md) | Fissa, togli il fissaggio e segna non letto. Sincronizza e verifica riga e totale. | [undo](../../desktop/tests/undo.mjs) |
| [Posticipare, dare una scadenza, aspettare una risposta](../ux-flows/flussi/posta-posticipare.md) | Prova ogni data predefinita e personalizzata. Cambia e rimuovi, verifica la ricomparsa alla scadenza. | [schedule-menus](../../desktop/tests/schedule-menus.mjs) |
| [Agire su più messaggi insieme](../ux-flows/flussi/posta-selezione-multipla.md) | Seleziona due righe, archivia e annulla entrambe con clic distinti. Verifica le due identità ripristinate. | [mail-export](../../desktop/tests/mail-export.mjs) |
| [Controllare la selezione nei gruppi chiusi](../ux-flows/flussi/posta-selezione-gruppi.md) | Chiudi Un giorno in Da fare, seleziona tutto e riapri. Verifica totale, parte nascosta e spunte. | [Ricetta gruppi](../ux-flows/agente/flussi/30-posta.mjs) |
| [Usare il menu del tasto destro su una riga](../ux-flows/flussi/posta-menu-riga.md) | Confronta clic destro, Menu e Maiusc+F10. Verifica il bersaglio con e senza spunte. | [row-menu](../../desktop/tests/row-menu.mjs) |
| [Aprire e salvare un allegato](../ux-flows/flussi/posta-allegati.md) | Controlla contenuto, navigazione, download e byte, poi chiudi sullo stesso messaggio. | [attachment-preview](../../desktop/tests/attachment-preview.mjs) |
| [Riassumere un messaggio con l’IA](../ux-flows/flussi/posta-riassunto.md) | Chiedi il riassunto, nascondi e cambia messaggio durante la risposta. Nessuno scambio di risultati. | [assistant-server-ui](../../desktop/tests/assistant-server-ui.mjs) |
| [Stampare ed esportare un messaggio](../ux-flows/flussi/posta-stampa-esporta.md) | Annulla prima la stampa. Riapri PDF, EML e MBOX, conta messaggi e allegati. | [mail-export](../../desktop/tests/mail-export.mjs) |
| [Sincronizzare la posta](../ux-flows/flussi/posta-sincronizzare.md) | Sincronizza due account, interrompi il primo e riprova. Controlla stato e cronologia separati. | [mail-sync-feedback-native](../../desktop/tests/mail-sync-feedback-native.mjs) |
| [Aprire un messaggio di una conversazione](../ux-flows/flussi/posta-conversazione.md) | Espandi, carica altre risposte, apri un inviato, riduci. Una risposta fuori vista resta protetta. | [thread-rows](../../desktop/tests/thread-rows.mjs) |

## Posta: cercare

| Prova | Verifica finale | Test correlato |
|---|---|---|
| [Cercare nella posta](../ux-flows/flussi/cerca-posta.md) | Usa testo, suggerimento, operatore e cronologia. Cancella e verifica il ritorno alla cartella. | [search](../../desktop/tests/search.mjs) |
| [Filtrare la ricerca](../ux-flows/flussi/cerca-filtri.md) | Per ogni filtro verifica inclusioni ed esclusioni. Modifica un chip, rimuovilo e azzera. Con `subject:preventivo OR subject:fattura` applica solo lo stato **Da leggere**: le due alternative restano. | [search](../../desktop/tests/search.mjs) |
| [Allargare una ricerca che non trova](../ux-flows/flussi/cerca-non-trovo.md) | Parti da zero risultati, amplia e annulla. Tornano query, account, righe e posizione. | [search](../../desktop/tests/search.mjs) |
| [Completare una ricerca sul server](../ux-flows/flussi/cerca-risultati-parziali.md) | Carica due pagine senza duplicati. Annulla durante l’attesa e ignora la risposta tardiva. | [remote-search](../../desktop/tests/remote-search.mjs) |

## Posta: scrivere

| Prova | Verifica finale | Test correlato |
|---|---|---|
| [Scrivere e inviare un nuovo messaggio](../ux-flows/flussi/scrivere-nuovo.md) | Invia su Sample e riapri l’unica copia in Inviati. In anteprima verifica invece l’errore e la bozza. | [smoke](../../desktop/tests/smoke.mjs) |
| [Annullare un invio prima della consegna](../ux-flows/flussi/scrivere-annullare-invio.md) | Annulla entro la scadenza. Controlla testo, destinatari, allegati e assenza di consegna. | [undo](../../desktop/tests/undo.mjs) |
| [Rispondere e inoltrare](../ux-flows/flussi/scrivere-rispondere.md) | Verifica separatamente Rispondi, Rispondi a tutti e Inoltra. Confronta mittente, copie e citazione. | [reply-all](../../desktop/tests/reply-all.mjs) |
| [Tenere più bozze aperte e riprenderle](../ux-flows/flussi/scrivere-bozze.md) | Alterna tre bozze, riduci, chiudi, riprendi ed elimina una sola. Riapri dopo riavvio. | [composer-tabs](../../desktop/tests/composer-tabs.mjs) |
| [Formattare, allegare e scegliere la firma](../ux-flows/flussi/scrivere-formato-allegati.md) | Allega tre messaggi, modifica firma e formato, salva, riapri e annulla l’invio senza perdere file. | [mail-drag-attach](../../desktop/tests/mail-drag-attach.mjs) |

## Calendario

| Prova | Verifica finale | Test correlato |
|---|---|---|
| [Sfogliare il calendario](../ux-flows/flussi/calendario-viste.md) | Attraversa il cambio di mese e di ora legale in ogni vista, nascondi un calendario e torna a Oggi. | [calendar-flow](../../desktop/tests/calendar-flow.mjs) |
| [Creare, riaprire ed eliminare un evento](../ux-flows/flussi/calendario-evento.md) | Crea, riapri subito, modifica, annulla, invia aggiornamenti nel simulatore ed elimina. Verifica lato invitato. | [calendar-flow](../../desktop/tests/calendar-flow.mjs) |

## Rubrica

| Prova | Verifica finale | Test correlato |
|---|---|---|
| [Trovare un contatto e scrivergli](../ux-flows/flussi/rubrica-sfogliare.md) | Cerca il nome, scegli il recapito e prepara una mail. Conferma che A contenga solo il recapito scelto. | [contacts](../../desktop/tests/contacts.mjs) |
| [Aggiungere, modificare ed eliminare un contatto](../ux-flows/flussi/rubrica-contatto.md) | Crea, modifica un solo campo, riapri ed elimina. Conferma che i dati indipendenti restino. | [contacts](../../desktop/tests/contacts.mjs) |
| [Unire i contatti duplicati](../ux-flows/flussi/rubrica-duplicati.md) | Accetta e rifiuta coppie diverse. Verifica identità e recapiti conservati. | [contacts](../../desktop/tests/contacts.mjs) |
| [Aggiornare, importare ed esportare la rubrica](../ux-flows/flussi/rubrica-importa-esporta.md) | Esporta, reimporta in una rubrica vuota e confronta dati e caratteri accentati. | [contacts](../../desktop/tests/contacts.mjs) |
| [Unire due schede e annullare l’unione](../ux-flows/flussi/rubrica-unire-annullare.md) | Unisci due origini e annulla. Rileggi entrambe e confronta con le copie iniziali. | [contacts](../../desktop/tests/contacts.mjs) |
| [Nascondere e ritrovare un contatto](../ux-flows/flussi/rubrica-nascondere.md) | Nascondi, cerca, mostra nascosti e ripristina. La sorgente resta intatta. | [contacts](../../desktop/tests/contacts.mjs) |

## Riunioni

| Prova | Verifica finale | Test correlato |
|---|---|---|
| [Rileggere una riunione](../ux-flows/flussi/riunioni-leggere.md) | Avanza nella trascrizione, cerca, riproduci, modifica note e riapri dopo il salvataggio. | [meetings](../../desktop/tests/meetings.mjs) |
| [Registrare una riunione](../ux-flows/flussi/riunioni-registrare.md) | Entra nel Meet simulato, registra, interrompi, riprendi, termina e verifica audio e trascrizione. | [meetings](../../desktop/tests/meetings.mjs) |
| [Rinominare o eliminare una riunione](../ux-flows/flussi/riunioni-gestire.md) | Rinomina, riapri, annulla la rimozione e confermala. Controlla lista, ricerca e file. | [meetings](../../desktop/tests/meetings.mjs) |

## Assistente

| Prova | Verifica finale | Test correlato |
|---|---|---|
| [Chiedere all’assistente](../ux-flows/flussi/assistente-domanda.md) | Invia una domanda, cambia pagina, torna, apri le fonti e verifica che la risposta resti associata. | [smoke](../../desktop/tests/smoke.mjs) |

## Attività

| Prova | Verifica finale | Test correlato |
|---|---|---|
| [Vedere che cosa ha fatto Qamille](../ux-flows/flussi/attivita-cronologia.md) | Genera successi ed errori. Apri filtri, dettagli, altre pagine e conta le voci dopo riavvio. | [activity-log](../../desktop/tests/activity-log.mjs) |

## Impostazioni

| Prova | Verifica finale | Test correlato |
|---|---|---|
| [Impostazioni generali: nome, lingua, posta e interfaccia](../ux-flows/flussi/impostazioni-generali.md) | Prova salva, scarta e resta. Rendi il file di preferenze non scrivibile e verifica la seconda apertura. | [background-native](../../desktop/tests/background-native.mjs) |
| [Impostazioni: colori e densità](../ux-flows/flussi/impostazioni-colori.md) | Cambia singolarmente accento, tono e densità. Controlla persistenza e ripristino. | [look](../../desktop/tests/look.mjs) |
| [Impostazioni: collegare un account di posta](../ux-flows/flussi/impostazioni-account.md) | Annulla e riprendi il consenso. Forza credenziali assenti su una casella e ricollega solo quella. | [google-sign-in](../../desktop/tests/google-sign-in.mjs) |
| [Impostazioni: firme e alias](../ux-flows/flussi/impostazioni-firme.md) | Crea due firme e associa due mittenti. Riapri risposta e inoltro, controlla posizione e contenuto. | [signatures](../../desktop/tests/signatures.mjs) |
| [Impostazioni: archivio locale](../ux-flows/flussi/impostazioni-archivio.md) | Abbassa e rialza la quota. Conferma e annulla la pulizia confrontando dati locali e bozze. | [account-storage](../../desktop/tests/account-storage.mjs) |
| [Impostazioni: indice della ricerca](../ux-flows/flussi/impostazioni-ricerca.md) | Interrompi e riprendi l’indice. Controlla la copertura prima di accettare zero risultati. | [preview-search](../../desktop/tests/preview-search.mjs) |
| [Impostazioni: assistente](../ux-flows/flussi/impostazioni-assistente.md) | Passa da Offline al servizio simulato e indietro. Confronta destinazione, autorizzazioni e dati inviati. | [assistant-server-ui](../../desktop/tests/assistant-server-ui.mjs) |
| [Impostazioni: collegarsi a un server di calcolo](../ux-flows/flussi/impostazioni-calcolo.md) | Connetti, simula indisponibilità e disconnetti. Verifica il comportamento di una richiesta successiva. | [compute-settings](../../desktop/tests/compute-settings.mjs) |
| [Impostazioni: accesso degli agenti (MCP)](../ux-flows/flussi/impostazioni-agenti.md) | Cambia i permessi, riapri il client e confronta una lettura e una scrittura. | [mcp-settings](../../desktop/tests/mcp-settings.mjs) |
| [Impostazioni: rubriche](../ux-flows/flussi/impostazioni-rubrica.md) | Cambia priorità e indirizzi condivisi. Verifica una ricerca e un suggerimento nel compositore. | [contacts](../../desktop/tests/contacts.mjs) |
| [Impostazioni: riunioni](../ux-flows/flussi/impostazioni-riunioni.md) | Modifica dispositivo, conservazione e promemoria. Registra di nuovo e verifica gli effetti. | [meetings](../../desktop/tests/meetings.mjs) |
| [Controllare cosa si perde rimuovendo una casella](../ux-flows/flussi/impostazioni-rimuovere-account.md) | Controlla i dati indicati, annulla, ripeti e conferma. Nessuna perdita sull’altro account. | [account-storage](../../desktop/tests/account-storage.mjs) |
