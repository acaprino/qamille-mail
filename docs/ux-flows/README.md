<!-- Pagina generata da docs/ux-flows/agente: si cambia la definizione del flusso, non questo file. -->

# Flussi UX di Qamille

Percorsi in Qamille con i passi, le immagini disponibili e le istruzioni per ripeterli. Le varianti descrivono anche casi che le immagini non mostrano.

- [Playbook dei test](../playbook/README.md) con controlli per pulsante, casi di errore e prove complete fino alla persistenza.
- [Come riprodurre i flussi](riprodurre.md): avviare l’anteprima, lanciare un flusso, scriverne uno nuovo.
- [Mappa delle schermate](mappa-schermate.md): le pagine dell’app e come si passa dall’una all’altra.
- 60 flussi, 172 screenshot pubblicati dall’anteprima con i dati di esempio (`desktop/src/lib/sample.json`).
- Restano da acquisire 35 immagini. I passi interessati lo indicano. Le richieste al backend verranno rilevate alla prossima acquisizione.

## Per categoria

### Avvio e accesso

Che cosa si vede prima della posta: l’apertura, l’accesso dell’edizione Professional, le credenziali.

| Flusso | Pagina | Che cosa fa la persona | Passi |
|---|---|---|---|
| [Accedere a Qamille Professional](flussi/avvio-accedere.md) | Accesso | Sceglie «Accedi», acconsente all’invio dei dati al server, scrive username e password ed entra nella posta. | 5 |
| [Il server non risponde](flussi/avvio-server-non-risponde.md) | Accesso | Vede che il server non risponde, aspetta e preme «Riprova». | 2 |
| [Creare un account](flussi/avvio-creare-account.md) | Accesso | Sceglie «Crea account», inserisce il codice e la password ed entra. | 4 |
| [Reimpostare la password](flussi/avvio-password-dimenticata.md) | Accesso | Chiede un codice con «Password dimenticata?», sceglie la nuova password e torna al modulo di accesso. | 3 |
| [L’avvio non riesce](flussi/avvio-spazio-di-lavoro.md) | Avvio | Legge perché Qamille non ha aperto lo spazio di lavoro e preme «Riprova». | 2 |
| [Aprire le credenziali di un altro computer](flussi/avvio-credenziali-altro-computer.md) | Avvio | Scrive la frase di trasferimento per aprire le credenziali di una cartella portata da un altro computer. | 3 |
| [Superare un errore di accesso e cambiare la password provvisoria](flussi/avvio-password-provvisoria.md) | Accesso | Aspetta il controllo iniziale, corregge una password rifiutata e ne sceglie una personale. | 4 |

### Finestra e navigazione

La cornice comune a tutte le pagine: barra del titolo, barra laterale, palette dei comandi, aspetto.

| Flusso | Pagina | Che cosa fa la persona | Passi |
|---|---|---|---|
| [Passare da una pagina all’altra](flussi/finestra-navigazione.md) | Finestra | Usa la navigazione nella barra del titolo per andare a Calendario, Rubrica, Riunioni, Assistente e tornare alla Posta. | 6 |
| [La barra laterale: account, cartelle, menu dell’utente](flussi/finestra-barra-laterale.md) | Finestra | Sceglie un account, comprime ed espande la barra laterale, apre il menu dell’utente. | 5 |
| [La palette dei comandi](flussi/finestra-palette-comandi.md) | Finestra | Apre la palette, scrive qualche lettera e con Invio va alla pagina o lancia il comando. | 3 |
| [Passare all’aspetto scuro](flussi/finestra-aspetto-scuro.md) | Finestra | Con il pulsante nella barra del titolo passa dall’aspetto chiaro a quello scuro e torna indietro. | 2 |
| [Finestra piccola e disposizioni strette](flussi/finestra-stretta.md) | Finestra | Riduce la finestra al minimo, poi (solo nell’anteprima) più stretta: una colonna alla volta, menu delle cartelle, pagine in fondo. | 6 |

### Posta: leggere e organizzare

L’elenco, il pannello di lettura e le azioni sui messaggi.

| Flusso | Pagina | Che cosa fa la persona | Passi |
|---|---|---|---|
| [Passare tra cartelle, etichette e account](flussi/posta-cartelle.md) | Posta | Sceglie una cartella o un’etichetta nella barra laterale e limita la posta a un account. | 6 |
| [Scegliere la vista di Posta in arrivo](flussi/posta-viste.md) | Posta in arrivo | Restringe l’elenco a Urgenti, Notifiche o Newsletter, torna a Tutte, raggruppa per conversazione. | 4 |
| [Leggere un messaggio](flussi/posta-leggere.md) | Posta in arrivo | Apre un messaggio, ne guarda i dettagli e passa al successivo. | 4 |
| [Completare, archiviare o cestinare un messaggio](flussi/posta-completare-archiviare.md) | Posta in arrivo | Toglie un messaggio da Posta in arrivo e, se ha sbagliato, lo riporta con «Annulla». | 5 |
| [Fissare un messaggio e segnarlo come non letto](flussi/posta-fissare-non-letto.md) | Posta in arrivo | Fissa un messaggio, che resta al suo posto con la puntina accesa, e rimette il pallino del non letto. | 3 |
| [Posticipare, dare una scadenza, aspettare una risposta](flussi/posta-posticipare.md) | Posta in arrivo | Manda un messaggio in Posticipati, in Da fare o in In attesa con una data. | 6 |
| [Selezionare anche i messaggi in un gruppo chiuso](flussi/posta-selezione-gruppi.md) | Da fare | Chiude «Un giorno», seleziona tutto e controlla quante righe non vede. | 3 |
| [Agire su più messaggi insieme](flussi/posta-selezione-multipla.md) | Posta in arrivo | Entra nella selezione, spunta più righe e le archivia, completa, stampa o esporta. | 4 |
| [Usare il menu del tasto destro su una riga](flussi/posta-menu-riga.md) | Posta in arrivo | Tasto destro su un messaggio: rispondi, archivia, completa, posticipa, fissa. | 1 |
| [Aprire e salvare un allegato](flussi/posta-allegati.md) | Posta in arrivo | Apre l’anteprima di un allegato e torna al messaggio. | 3 |
| [Riassumere un messaggio con l’IA](flussi/posta-riassunto.md) | Posta in arrivo | Chiede il riassunto del messaggio aperto e lo nasconde. | 2 |
| [Stampare ed esportare un messaggio](flussi/posta-stampa-esporta.md) | Posta in arrivo | Apre e chiude l’anteprima di stampa di una singola email. | 2 |
| [Sincronizzare la posta](flussi/posta-sincronizzare.md) | Posta | Chiede subito la posta nuova e vede l’esito. | 2 |
| [Aprire un messaggio di una conversazione](flussi/posta-conversazione.md) | Posta in arrivo | Raggruppa due messaggi di prova, espande la conversazione e ne legge uno. | 2 |

### Posta: cercare

La ricerca nella posta, i filtri e l’ordinamento.

| Flusso | Pagina | Che cosa fa la persona | Passi |
|---|---|---|---|
| [Cercare nella posta](flussi/cerca-posta.md) | Posta | Scrive nel campo di ricerca, legge il risultato, apre l’elenco degli ordinamenti e torna all’elenco. | 5 |
| [Filtrare la ricerca](flussi/cerca-filtri.md) | Posta | Combina «Con allegato» con il filtro di cartella. | 4 |
| [Allargare una ricerca che non trova](flussi/cerca-non-trovo.md) | Posta | Davanti a zero risultati apre «Non la trovo» e allarga la ricerca. | 2 |
| [Completare una ricerca sul server](flussi/cerca-risultati-parziali.md) | Posta | Controlla la copertura e carica due pagine di risultati dal server. | 3 |

### Posta: scrivere

Il compositore: nuovo messaggio, risposte, bozze, invio.

| Flusso | Pagina | Che cosa fa la persona | Passi |
|---|---|---|---|
| [Scrivere e inviare un nuovo messaggio](flussi/scrivere-nuovo.md) | Posta | Apre il compositore, compila il messaggio e vede che cosa succede se l’invio fallisce. | 5 |
| [Annullare un invio prima della consegna](flussi/scrivere-annullare-invio.md) | Posta | Ferma un invio in attesa e ritrova il testo nella bozza. | 2 |
| [Rispondere e inoltrare](flussi/scrivere-rispondere.md) | Posta in arrivo | Risponde al mittente, a tutti, oppure inoltra il messaggio aperto. | 3 |
| [Tenere più bozze aperte e riprenderle](flussi/scrivere-bozze.md) | Bozze | Riduce una bozza a scheda, ne apre un’altra, le chiude e le ritrova nella pagina Bozze. | 7 |
| [Formattare, allegare e scegliere la firma](flussi/scrivere-formato-allegati.md) | Posta | Usa la barra di formattazione, aggiunge Cc e Ccn, allega un’email e apre l’elenco delle firme. | 4 |

### Calendario

Le viste del calendario e gli eventi.

| Flusso | Pagina | Che cosa fa la persona | Passi |
|---|---|---|---|
| [Sfogliare il calendario](flussi/calendario-viste.md) | Calendario | Passa dalla settimana al mese e al giorno, poi apre la settimana successiva. | 4 |
| [Creare, riaprire ed eliminare un evento](flussi/calendario-evento.md) | Calendario | Crea un evento locale, lo riapre subito, annulla, modifica il luogo e lo elimina. | 6 |

### Rubrica

I contatti e le rubriche.

| Flusso | Pagina | Che cosa fa la persona | Passi |
|---|---|---|---|
| [Trovare un contatto e scrivergli](flussi/rubrica-sfogliare.md) | Rubrica | Sfoglia le rubriche, cerca una persona, ne apre la scheda e le scrive. | 5 |
| [Aggiungere, modificare ed eliminare un contatto](flussi/rubrica-contatto.md) | Rubrica | Crea un contatto locale, apre il menu e ne conferma l’eliminazione. | 6 |
| [Unire i contatti duplicati](flussi/rubrica-duplicati.md) | Rubrica | Apre i duplicati proposti e confronta le schede prima della conferma. | 2 |
| [Aggiornare, importare ed esportare la rubrica](flussi/rubrica-importa-esporta.md) | Rubrica | Controlla il menu di importazione ed esportazione e aggiorna la rubrica prima e dopo il consenso. | 3 |
| [Unire due schede e annullare l’unione](flussi/rubrica-unire-annullare.md) | Rubrica | Legge quali copie verranno rimosse e annulla l’unione sui dati di esempio. | 3 |
| [Nascondere e ritrovare un contatto](flussi/rubrica-nascondere.md) | Rubrica | Nasconde un contatto trovato nella posta, lo ritrova con «Mostra nascosti» e lo rende di nuovo visibile. | 3 |

### Riunioni

Registrazioni, trascrizioni e riassunti delle riunioni.

| Flusso | Pagina | Che cosa fa la persona | Passi |
|---|---|---|---|
| [Rileggere una riunione](flussi/riunioni-leggere.md) | Riunioni | Apre una riunione registrata, legge la sintesi e la trascrizione, cerca nelle trascrizioni. | 4 |
| [Registrare una riunione](flussi/riunioni-registrare.md) | Riunioni | Avvia una registrazione, la vede in corso da ogni pagina, la termina. | 4 |
| [Rinominare o eliminare una riunione](flussi/riunioni-gestire.md) | Riunioni | Rinomina una riunione passata, apre la conferma di eliminazione e annulla. | 5 |

### Assistente

Le domande sulla propria posta.

| Flusso | Pagina | Che cosa fa la persona | Passi |
|---|---|---|---|
| [Chiedere all’assistente](flussi/assistente-domanda.md) | Assistente | Sceglie una domanda suggerita e la invia. L’anteprima mostra l’errore con «Riprova». | 3 |

### Attività

Che cosa sta facendo e che cosa ha fatto Qamille, e come si annulla.

| Flusso | Pagina | Che cosa fa la persona | Passi |
|---|---|---|---|
| [Vedere che cosa ha fatto Qamille](flussi/attivita-cronologia.md) | Attività | Apre il pannello delle attività nella barra laterale e la cronologia completa, e la filtra. | 3 |

### Impostazioni

Preferenze dell’app, account, servizi e moduli.

| Flusso | Pagina | Che cosa fa la persona | Passi |
|---|---|---|---|
| [Impostazioni generali: nome, lingua, posta e interfaccia](flussi/impostazioni-generali.md) | Impostazioni › Generali | Cambia il nome, salva uscendo dalla pagina e consulta i tempi per annullare. | 5 |
| [Impostazioni: colori e densità](flussi/impostazioni-colori.md) | Impostazioni › Colori e densità | Sceglie l’accento «Smeraldo» e la densità «Ampia». | 3 |
| [Impostazioni: collegare un account di posta](flussi/impostazioni-account.md) | Impostazioni › Account | Vede gli account collegati, sceglie il tipo di quello da aggiungere, consulta la guida Google e apre la frase di trasferimento. | 4 |
| [Impostazioni: firme e alias](flussi/impostazioni-firme.md) | Impostazioni › Firme e alias | Apre la firma «Work» e consulta la firma e la posizione dell’indirizzo principale. | 3 |
| [Impostazioni: archivio locale](flussi/impostazioni-archivio.md) | Impostazioni › Archivio locale | Consulta lo spazio usato e apre le opzioni del limite per account. | 2 |
| [Impostazioni: indice della ricerca](flussi/impostazioni-ricerca.md) | Impostazioni › Ricerca | Legge lo stato dell’indice e individua «Pausa» per ciascuna casella. | 1 |
| [Impostazioni: assistente](flussi/impostazioni-assistente.md) | Impostazioni › Assistente | Passa dalle regole offline al modulo per un provider compatibile con OpenAI. | 3 |
| [Impostazioni: collegarsi a un server di calcolo](flussi/impostazioni-calcolo.md) | Impostazioni › Calcolo | Inserisce l’indirizzo di esempio e arriva alla richiesta di consenso. | 3 |
| [Impostazioni: accesso degli agenti (MCP)](flussi/impostazioni-agenti.md) | Impostazioni › Accesso agenti | Consulta il limite generale, i permessi del profilo e le opzioni di installazione. | 3 |
| [Impostazioni: rubriche](flussi/impostazioni-rubrica.md) | Impostazioni › Rubrica | Consulta le rubriche e sposta Locale nell’ordine di priorità. | 2 |
| [Impostazioni: riunioni](flussi/impostazioni-riunioni.md) | Impostazioni › Riunioni | Consulta le preferenze per le riunioni e apre la scelta del motore di trascrizione. | 2 |
| [Controllare cosa si perde rimuovendo una casella](flussi/impostazioni-rimuovere-account.md) | Impostazioni › Account | Apre la conferma di rimozione, legge le conseguenze e annulla. | 2 |

## Per pagina

La pagina indica dove si svolge la funzione. Il punto di partenza e i passi per arrivarci sono nella scheda del flusso.

### Accesso

- [Accedere a Qamille Professional](flussi/avvio-accedere.md) · Avvio e accesso
- [Il server non risponde](flussi/avvio-server-non-risponde.md) · Avvio e accesso
- [Creare un account](flussi/avvio-creare-account.md) · Avvio e accesso
- [Reimpostare la password](flussi/avvio-password-dimenticata.md) · Avvio e accesso
- [Superare un errore di accesso e cambiare la password provvisoria](flussi/avvio-password-provvisoria.md) · Avvio e accesso

### Avvio

- [L’avvio non riesce](flussi/avvio-spazio-di-lavoro.md) · Avvio e accesso
- [Aprire le credenziali di un altro computer](flussi/avvio-credenziali-altro-computer.md) · Avvio e accesso

### Finestra

- [Passare da una pagina all’altra](flussi/finestra-navigazione.md) · Finestra e navigazione
- [La barra laterale: account, cartelle, menu dell’utente](flussi/finestra-barra-laterale.md) · Finestra e navigazione
- [La palette dei comandi](flussi/finestra-palette-comandi.md) · Finestra e navigazione
- [Passare all’aspetto scuro](flussi/finestra-aspetto-scuro.md) · Finestra e navigazione
- [Finestra piccola e disposizioni strette](flussi/finestra-stretta.md) · Finestra e navigazione

### Posta

- [Passare tra cartelle, etichette e account](flussi/posta-cartelle.md) · Posta: leggere e organizzare
- [Sincronizzare la posta](flussi/posta-sincronizzare.md) · Posta: leggere e organizzare
- [Cercare nella posta](flussi/cerca-posta.md) · Posta: cercare
- [Filtrare la ricerca](flussi/cerca-filtri.md) · Posta: cercare
- [Allargare una ricerca che non trova](flussi/cerca-non-trovo.md) · Posta: cercare
- [Completare una ricerca sul server](flussi/cerca-risultati-parziali.md) · Posta: cercare
- [Scrivere e inviare un nuovo messaggio](flussi/scrivere-nuovo.md) · Posta: scrivere
- [Annullare un invio prima della consegna](flussi/scrivere-annullare-invio.md) · Posta: scrivere
- [Formattare, allegare e scegliere la firma](flussi/scrivere-formato-allegati.md) · Posta: scrivere

### Posta in arrivo

- [Scegliere la vista di Posta in arrivo](flussi/posta-viste.md) · Posta: leggere e organizzare
- [Leggere un messaggio](flussi/posta-leggere.md) · Posta: leggere e organizzare
- [Completare, archiviare o cestinare un messaggio](flussi/posta-completare-archiviare.md) · Posta: leggere e organizzare
- [Fissare un messaggio e segnarlo come non letto](flussi/posta-fissare-non-letto.md) · Posta: leggere e organizzare
- [Posticipare, dare una scadenza, aspettare una risposta](flussi/posta-posticipare.md) · Posta: leggere e organizzare
- [Agire su più messaggi insieme](flussi/posta-selezione-multipla.md) · Posta: leggere e organizzare
- [Usare il menu del tasto destro su una riga](flussi/posta-menu-riga.md) · Posta: leggere e organizzare
- [Aprire e salvare un allegato](flussi/posta-allegati.md) · Posta: leggere e organizzare
- [Riassumere un messaggio con l’IA](flussi/posta-riassunto.md) · Posta: leggere e organizzare
- [Stampare ed esportare un messaggio](flussi/posta-stampa-esporta.md) · Posta: leggere e organizzare
- [Aprire un messaggio di una conversazione](flussi/posta-conversazione.md) · Posta: leggere e organizzare
- [Rispondere e inoltrare](flussi/scrivere-rispondere.md) · Posta: scrivere

### Da fare

- [Selezionare anche i messaggi in un gruppo chiuso](flussi/posta-selezione-gruppi.md) · Posta: leggere e organizzare

### Bozze

- [Tenere più bozze aperte e riprenderle](flussi/scrivere-bozze.md) · Posta: scrivere

### Calendario

- [Sfogliare il calendario](flussi/calendario-viste.md) · Calendario
- [Creare, riaprire ed eliminare un evento](flussi/calendario-evento.md) · Calendario

### Rubrica

- [Trovare un contatto e scrivergli](flussi/rubrica-sfogliare.md) · Rubrica
- [Aggiungere, modificare ed eliminare un contatto](flussi/rubrica-contatto.md) · Rubrica
- [Unire i contatti duplicati](flussi/rubrica-duplicati.md) · Rubrica
- [Aggiornare, importare ed esportare la rubrica](flussi/rubrica-importa-esporta.md) · Rubrica
- [Unire due schede e annullare l’unione](flussi/rubrica-unire-annullare.md) · Rubrica
- [Nascondere e ritrovare un contatto](flussi/rubrica-nascondere.md) · Rubrica

### Riunioni

- [Rileggere una riunione](flussi/riunioni-leggere.md) · Riunioni
- [Registrare una riunione](flussi/riunioni-registrare.md) · Riunioni
- [Rinominare o eliminare una riunione](flussi/riunioni-gestire.md) · Riunioni

### Assistente

- [Chiedere all’assistente](flussi/assistente-domanda.md) · Assistente

### Attività

- [Vedere che cosa ha fatto Qamille](flussi/attivita-cronologia.md) · Attività

### Impostazioni › Generali

- [Impostazioni generali: nome, lingua, posta e interfaccia](flussi/impostazioni-generali.md) · Impostazioni

### Impostazioni › Colori e densità

- [Impostazioni: colori e densità](flussi/impostazioni-colori.md) · Impostazioni

### Impostazioni › Account

- [Impostazioni: collegare un account di posta](flussi/impostazioni-account.md) · Impostazioni
- [Controllare cosa si perde rimuovendo una casella](flussi/impostazioni-rimuovere-account.md) · Impostazioni

### Impostazioni › Firme e alias

- [Impostazioni: firme e alias](flussi/impostazioni-firme.md) · Impostazioni

### Impostazioni › Archivio locale

- [Impostazioni: archivio locale](flussi/impostazioni-archivio.md) · Impostazioni

### Impostazioni › Ricerca

- [Impostazioni: indice della ricerca](flussi/impostazioni-ricerca.md) · Impostazioni

### Impostazioni › Assistente

- [Impostazioni: assistente](flussi/impostazioni-assistente.md) · Impostazioni

### Impostazioni › Calcolo

- [Impostazioni: collegarsi a un server di calcolo](flussi/impostazioni-calcolo.md) · Impostazioni

### Impostazioni › Accesso agenti

- [Impostazioni: accesso degli agenti (MCP)](flussi/impostazioni-agenti.md) · Impostazioni

### Impostazioni › Rubrica

- [Impostazioni: rubriche](flussi/impostazioni-rubrica.md) · Impostazioni

### Impostazioni › Riunioni

- [Impostazioni: riunioni](flussi/impostazioni-riunioni.md) · Impostazioni
