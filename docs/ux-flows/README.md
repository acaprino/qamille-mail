<!-- Pagina generata da docs/ux-flows/agente: si cambia la definizione del flusso, non questo file. -->

# Flussi UX di Qamille

Ogni funzione di Qamille come la vede chi la usa: i passi, uno screenshot vero per ogni passo e le istruzioni con cui un agente li ripete.

- [Come riprodurre i flussi](riprodurre.md): avviare l’anteprima, lanciare un flusso, scriverne uno nuovo.
- [Mappa delle schermate](mappa-schermate.md): le pagine dell’app e come si passa dall’una all’altra.
- 52 flussi, 186 screenshot, presi dall’anteprima con i dati di esempio (`desktop/src/lib/sample.json`).

## Per categoria

### Avvio e accesso

Che cosa si vede prima della posta: l’apertura, l’accesso dell’edizione Professional, le credenziali.

| Flusso | Pagina | Che cosa fa la persona | Passi |
|---|---|---|---|
| [Accedere a Qamille Professional](flussi/avvio-accedere.md) | Accesso | Sceglie «Accedi», acconsente all’invio dei dati al server, scrive username e password ed entra nella posta. | 5 |
| [Il server non risponde](flussi/avvio-server-non-risponde.md) | Accesso | Vede che il server non risponde, aspetta e preme «Riprova». | 2 |
| [Creare un account](flussi/avvio-creare-account.md) | Accesso | Sceglie «Crea account», riceve un codice per email, sceglie la password ed entra. | 4 |
| [Reimpostare la password](flussi/avvio-password-dimenticata.md) | Accesso | Da «Password dimenticata?» riceve un codice per email, sceglie una password nuova e torna al modulo di accesso. | 3 |
| [L’avvio non riesce](flussi/avvio-spazio-di-lavoro.md) | Avvio | Legge perché Qamille non ha aperto lo spazio di lavoro e preme «Riprova». | 2 |
| [Aprire le credenziali di un altro computer](flussi/avvio-credenziali-altro-computer.md) | Avvio | Scrive la frase di trasferimento per aprire le credenziali di una cartella portata da un altro computer. | 3 |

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
| [Scegliere la vista di Posta in arrivo](flussi/posta-viste.md) | Posta in arrivo | Passa tra Intelligente, Tutti e Non letti, chiude una sezione, raggruppa per conversazione. | 5 |
| [Leggere un messaggio](flussi/posta-leggere.md) | Posta in arrivo | Apre un messaggio, ne guarda i dettagli, copia un indirizzo, passa al successivo. | 4 |
| [Completare, archiviare o cestinare un messaggio](flussi/posta-completare-archiviare.md) | Posta in arrivo | Toglie un messaggio da Posta in arrivo e, se ha sbagliato, lo riporta con «Annulla». | 5 |
| [Fissare un messaggio e segnarlo come non letto](flussi/posta-fissare-non-letto.md) | Posta in arrivo | Fissa un messaggio in cima e rimette il pallino del non letto. | 3 |
| [Posticipare, dare una scadenza, aspettare una risposta](flussi/posta-posticipare.md) | Posta in arrivo | Manda un messaggio in Posticipati, in Da fare o in In attesa con una data. | 6 |
| [Agire su più messaggi insieme](flussi/posta-selezione-multipla.md) | Posta in arrivo | Entra nella selezione, spunta più righe e le archivia, completa, stampa o esporta. | 3 |
| [Usare il menu del tasto destro su una riga](flussi/posta-menu-riga.md) | Posta in arrivo | Tasto destro su un messaggio: rispondi, archivia, completa, posticipa, fissa. | 1 |
| [Aprire e salvare un allegato](flussi/posta-allegati.md) | Posta in arrivo | Apre l’anteprima di un allegato accanto al messaggio e lo salva. | 3 |
| [Riassumere un messaggio con l’IA](flussi/posta-riassunto.md) | Posta in arrivo | Chiede il riassunto del messaggio aperto e lo nasconde. | 2 |
| [Stampare ed esportare un messaggio](flussi/posta-stampa-esporta.md) | Posta in arrivo | Apre l’anteprima di stampa di un’email o di una conversazione e scarica il .eml. | 2 |
| [Sincronizzare la posta](flussi/posta-sincronizzare.md) | Posta | Chiede subito la posta nuova e vede l’esito. | 2 |

### Posta: cercare

La ricerca nella posta, i filtri e l’ordinamento.

| Flusso | Pagina | Che cosa fa la persona | Passi |
|---|---|---|---|
| [Cercare nella posta](flussi/cerca-posta.md) | Posta | Scrive nel campo di ricerca, legge i risultati, li ordina e torna all’elenco. | 5 |
| [Filtrare la ricerca](flussi/cerca-filtri.md) | Posta | Usa i filtri rapidi, le persone e i filtri avanzati al posto degli operatori. | 4 |
| [Allargare una ricerca che non trova](flussi/cerca-non-trovo.md) | Posta | Davanti a zero risultati apre «Non la trovo» e allarga la ricerca. | 2 |

### Posta: scrivere

Il compositore: nuovo messaggio, risposte, bozze, invio.

| Flusso | Pagina | Che cosa fa la persona | Passi |
|---|---|---|---|
| [Scrivere e inviare un nuovo messaggio](flussi/scrivere-nuovo.md) | Posta | Apre il compositore, mette destinatario, oggetto e testo, invia e può ancora annullare. | 5 |
| [Rispondere e inoltrare](flussi/scrivere-rispondere.md) | Posta in arrivo | Risponde al mittente, a tutti, oppure inoltra il messaggio aperto. | 3 |
| [Tenere più bozze aperte e riprenderle](flussi/scrivere-bozze.md) | Bozze | Riduce una bozza a scheda, ne apre un’altra, le chiude e le ritrova nella pagina Bozze. | 7 |
| [Formattare, allegare e scegliere la firma](flussi/scrivere-formato-allegati.md) | Posta | Usa la barra di formattazione, aggiunge Cc e Ccn, allega un file e cambia la firma. | 4 |

### Calendario

Le viste del calendario e gli eventi.

| Flusso | Pagina | Che cosa fa la persona | Passi |
|---|---|---|---|
| [Sfogliare il calendario](flussi/calendario-viste.md) | Calendario | Passa tra settimana, mese e giorno, si sposta nel tempo e torna a oggi. | 4 |
| [Creare, modificare ed eliminare un evento](flussi/calendario-evento.md) | Calendario | Crea un evento, lo riapre per cambiarlo e lo elimina. | 6 |

### Rubrica

I contatti e le rubriche.

| Flusso | Pagina | Che cosa fa la persona | Passi |
|---|---|---|---|
| [Trovare un contatto e scrivergli](flussi/rubrica-sfogliare.md) | Rubrica | Sfoglia le rubriche, cerca una persona, ne apre la scheda e le scrive. | 5 |
| [Aggiungere, modificare ed eliminare un contatto](flussi/rubrica-contatto.md) | Rubrica | Crea un contatto in una rubrica, lo modifica, lo nasconde o lo elimina. | 6 |
| [Unire i contatti duplicati](flussi/rubrica-duplicati.md) | Rubrica | Apre i duplicati proposti, confronta due schede e le unisce. | 2 |
| [Aggiornare, importare ed esportare la rubrica](flussi/rubrica-importa-esporta.md) | Rubrica | Dal menu della rubrica: aggiorna da Google, mostra i nascosti, importa ed esporta .vcf. | 2 |

### Riunioni

Registrazioni, trascrizioni e riassunti delle riunioni.

| Flusso | Pagina | Che cosa fa la persona | Passi |
|---|---|---|---|
| [Rileggere una riunione](flussi/riunioni-leggere.md) | Riunioni | Apre una riunione registrata, legge la sintesi e la trascrizione, cerca nelle trascrizioni. | 4 |
| [Registrare una riunione](flussi/riunioni-registrare.md) | Riunioni | Avvia una registrazione, la vede in corso da ogni pagina, la termina. | 4 |
| [Rinominare o eliminare una riunione](flussi/riunioni-gestire.md) | Riunioni | Dal menu della riunione: cambia il nome, elimina l’audio o tutta la riunione. | 3 |

### Assistente

Le domande sulla propria posta.

| Flusso | Pagina | Che cosa fa la persona | Passi |
|---|---|---|---|
| [Chiedere all’assistente](flussi/assistente-domanda.md) | Assistente | Fa una domanda sulla propria posta, legge la risposta e apre le fonti. | 3 |

### Attività

Che cosa sta facendo e che cosa ha fatto Qamille, e come si annulla.

| Flusso | Pagina | Che cosa fa la persona | Passi |
|---|---|---|---|
| [Vedere che cosa ha fatto Qamille](flussi/attivita-cronologia.md) | Attività | Apre il pannello delle attività nella barra laterale e la cronologia completa, e la filtra. | 3 |

### Impostazioni

Una sezione per flusso.

| Flusso | Pagina | Che cosa fa la persona | Passi |
|---|---|---|---|
| [Impostazioni generali: nome, lingua, posta e interfaccia](flussi/impostazioni-generali.md) | Impostazioni › Generali | Cambia nome, fuso, lingua, tempo per annullare, aspetto e scorciatoie, e salva. | 5 |
| [Impostazioni: colori e densità](flussi/impostazioni-colori.md) | Impostazioni › Colori e densità | Sceglie il colore di accento, il tono e la densità dell’interfaccia. | 3 |
| [Impostazioni: collegare un account di posta](flussi/impostazioni-account.md) | Impostazioni › Account | Vede le caselle collegate, ne aggiunge una con Google e protegge le credenziali. | 4 |
| [Impostazioni: firme e alias](flussi/impostazioni-firme.md) | Impostazioni › Firme e alias | Crea una firma, la assegna a un indirizzo e aggiunge un alias mittente. | 3 |
| [Impostazioni: archivio locale](flussi/impostazioni-archivio.md) | Impostazioni › Archivio locale | Decide quanta posta tenere sul computer per ogni account e vede lo spazio usato. | 2 |
| [Impostazioni: indice della ricerca](flussi/impostazioni-ricerca.md) | Impostazioni › Ricerca | Segue l’indicizzazione della posta per account, la mette in pausa e la riprende. | 1 |
| [Impostazioni: assistente](flussi/impostazioni-assistente.md) | Impostazioni › Assistente | Sceglie chi scrive riassunti e risposte: regole offline, un provider con chiave, il server. | 3 |
| [Impostazioni: collegarsi a un server di calcolo](flussi/impostazioni-calcolo.md) | Impostazioni › Calcolo | Collega Qamille a un server: indirizzo, verifica, consenso, accesso. | 3 |
| [Impostazioni: accesso degli agenti (MCP)](flussi/impostazioni-agenti.md) | Impostazioni › Accesso agenti | Decide che cosa può fare un assistente esterno e lo installa in Codex o Claude. | 3 |
| [Impostazioni: rubriche](flussi/impostazioni-rubrica.md) | Impostazioni › Rubrica | Sceglie quali rubriche usare, in che ordine, e quali indirizzi non unire. | 2 |
| [Impostazioni: riunioni](flussi/impostazioni-riunioni.md) | Impostazioni › Riunioni | Sceglie lingua e motore di trascrizione, i dispositivi audio, i promemoria e se tenere l’audio. | 2 |

## Per pagina

La pagina è il posto dell’app in cui il flusso comincia.

### Accesso

- [Accedere a Qamille Professional](flussi/avvio-accedere.md) · Avvio e accesso
- [Il server non risponde](flussi/avvio-server-non-risponde.md) · Avvio e accesso
- [Creare un account](flussi/avvio-creare-account.md) · Avvio e accesso
- [Reimpostare la password](flussi/avvio-password-dimenticata.md) · Avvio e accesso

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
- [Scrivere e inviare un nuovo messaggio](flussi/scrivere-nuovo.md) · Posta: scrivere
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
- [Rispondere e inoltrare](flussi/scrivere-rispondere.md) · Posta: scrivere

### Bozze

- [Tenere più bozze aperte e riprenderle](flussi/scrivere-bozze.md) · Posta: scrivere

### Calendario

- [Sfogliare il calendario](flussi/calendario-viste.md) · Calendario
- [Creare, modificare ed eliminare un evento](flussi/calendario-evento.md) · Calendario

### Rubrica

- [Trovare un contatto e scrivergli](flussi/rubrica-sfogliare.md) · Rubrica
- [Aggiungere, modificare ed eliminare un contatto](flussi/rubrica-contatto.md) · Rubrica
- [Unire i contatti duplicati](flussi/rubrica-duplicati.md) · Rubrica
- [Aggiornare, importare ed esportare la rubrica](flussi/rubrica-importa-esporta.md) · Rubrica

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
