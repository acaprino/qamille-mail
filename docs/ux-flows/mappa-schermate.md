# Mappa delle schermate

Le schermate di Qamille e come si passa dall’una all’altra. Ogni riquadro rimanda ai flussi che la mostrano; l’elenco
completo dei flussi è nel [README](README.md), la guida per riprodurli in [riprodurre.md](riprodurre.md).

## Dall’avvio alla posta

```mermaid
flowchart TD
  start([Avvio]) --> opening[«Apertura del tuo spazio di lavoro»]
  opening -->|un comando fallisce| fatal[«Qamille non è riuscito ad aprire il tuo spazio di lavoro» + «Riprova»]
  fatal -->|«Riprova»| opening
  opening -->|Professional senza sessione| signin[«Accedi a Qamille»]
  opening -->|edizione da ospitare in proprio, o sessione salvata| shell[Finestra principale: Posta]
  signin -->|server giù| down[«Il server non risponde.» + «Riprova»]
  down -->|«Riprova»| signin
  signin -->|«Accedi»| consent[«Prima di collegarti»]
  signin -->|«Crea account»| consent
  consent -->|«Annulla»| signin
  consent -->|«Acconsento, continua»| form[Modulo di accesso]
  consent -->|«Acconsento, continua» dopo «Crea account»| signup[«Crea il tuo account»]
  form -->|«Password dimenticata?»| reset[«Password dimenticata»]
  reset -->|«Imposta la nuova password»| form
  form -->|«Crea account»| signup
  form -->|«Accedi»| shell
  signup -->|«Crea account ed entra»| shell
  shell -.->|cartella di un altro computer| vault[«Credenziali di un altro computer»]
  vault -->|«Apri le credenziali» o «Più tardi»| shell
```

| Schermata | Flussi |
|---|---|
| Apertura, errore d’avvio | [L’avvio non riesce](flussi/avvio-spazio-di-lavoro.md) |
| Accedi a Qamille, consenso, modulo | [Accedere a Qamille Professional](flussi/avvio-accedere.md), [Il server non risponde](flussi/avvio-server-non-risponde.md) |
| Crea il tuo account | [Creare un account](flussi/avvio-creare-account.md) |
| Password dimenticata | [Reimpostare la password](flussi/avvio-password-dimenticata.md) |
| Credenziali di un altro computer | [Aprire le credenziali di un altro computer](flussi/avvio-credenziali-altro-computer.md) |

## La finestra principale

Ogni pagina sta nella stessa cornice: la barra del titolo in alto, la barra laterale a sinistra, il contenuto.

```mermaid
flowchart LR
  subgraph title[Barra del titolo]
    nav[Posta · Calendario · Rubrica · Riunioni · Assistente]
    search[Cerca nella posta]
    palette[Palette comandi]
    sync[Sincronizza posta]
    theme[Aspetto scuro]
    compose[Nuovo messaggio]
  end
  subgraph side[Barra laterale della posta]
    account[Account]
    folders[Cartelle ed etichette]
    activity[Cronologia delle attività]
    settings[Impostazioni]
    user[Menu dell’utente]
  end
  nav --> mail[Posta] & cal[Calendario] & contacts[Rubrica] & meetings[Riunioni] & assistant[Assistente]
  search --> results[Risultati di ricerca]
  palette --> mail & cal & contacts & meetings & assistant & activitypage[Attività] & settingspage[Impostazioni]
  compose --> composer[Compositore]
  activity --> panel[Pannello Attività] --> activitypage
  settings --> settingspage
  user --> activitypage & settingspage
```

| Elemento | Flussi |
|---|---|
| Le cinque pagine | [Passare da una pagina all’altra](flussi/finestra-navigazione.md) |
| Barra laterale, account, menu dell’utente | [La barra laterale](flussi/finestra-barra-laterale.md), [Passare tra cartelle, etichette e account](flussi/posta-cartelle.md) |
| Palette dei comandi | [La palette dei comandi](flussi/finestra-palette-comandi.md) |
| Aspetto scuro | [Passare all’aspetto scuro](flussi/finestra-aspetto-scuro.md) |
| Sincronizza posta | [Sincronizzare la posta](flussi/posta-sincronizzare.md) |
| Finestra piccola | [Finestra piccola e disposizioni strette](flussi/finestra-stretta.md) |

## Posta

```mermaid
flowchart TD
  list[Elenco della cartella] -->|clic su una riga| reader[Pannello di lettura]
  list -->|«Seleziona messaggi»| multi[Selezione multipla]
  list -->|tasto destro| rowmenu[Menu della riga]
  list -->|Intelligente / Tutti / Non letti| list
  reader -->|Rispondi, Inoltra| composer[Compositore]
  reader -->|Completa, Archivia, Fissa| undo[Avviso con «Annulla»]
  reader -->|«Altre azioni sul messaggio»| more[Posticipa, scadenza, stampa, esporta…]
  reader -->|allegato| attachment[Anteprima dell’allegato]
  reader -->|«Riassumi con l’IA»| summary[Riassunto]
  search[Cerca nella posta] --> filters[Pannello dei filtri] --> results[Risultati di ricerca] --> reader
  results -->|«Non la trovo»| wider[Ricerca allargata]
  composer -->|«Riduci la bozza»| dock[Bozze aperte in basso]
  dock --> composer
  composer -->|«Invia»| sent[Inviati]
```

| Schermata | Flussi |
|---|---|
| Elenco, viste, cartelle | [Scegliere la vista](flussi/posta-viste.md), [Passare tra cartelle](flussi/posta-cartelle.md) |
| Pannello di lettura | [Leggere un messaggio](flussi/posta-leggere.md), [Allegati](flussi/posta-allegati.md), [Riassunto](flussi/posta-riassunto.md), [Stampare ed esportare](flussi/posta-stampa-esporta.md) |
| Azioni su un messaggio | [Completare, archiviare, cestinare](flussi/posta-completare-archiviare.md), [Fissare e non letto](flussi/posta-fissare-non-letto.md), [Posticipare](flussi/posta-posticipare.md), [Menu della riga](flussi/posta-menu-riga.md), [Più messaggi](flussi/posta-selezione-multipla.md) |
| Ricerca | [Cercare](flussi/cerca-posta.md), [Filtrare](flussi/cerca-filtri.md), [Non la trovo](flussi/cerca-non-trovo.md) |
| Compositore e bozze | [Nuovo messaggio](flussi/scrivere-nuovo.md), [Rispondere e inoltrare](flussi/scrivere-rispondere.md), [Più bozze](flussi/scrivere-bozze.md), [Formato, allegati, firma](flussi/scrivere-formato-allegati.md) |

## Le altre pagine

```mermaid
flowchart TD
  cal[Calendario: Mese · Settimana · Giorno] -->|«Nuovo evento», o clic su un’ora| event[Evento]
  event -->|«Elimina»| confirmEvent[«Eliminare…?»]
  contacts[Rubrica] --> contact[Contatto] -->|«Modifica»| contactForm[Modulo del contatto]
  contacts -->|«Duplicati»| dupes[Potenziali duplicati] -->|«Unisci…»| merge[Unione]
  contacts -->|menu della rubrica| io[Aggiorna, importa, esporta]
  meetings[Riunioni] --> meeting[Dettaglio: trascrizione, riassunto]
  meetings -->|«Registra»| recording[Registrazione in corso] -->|«Termina»| meeting
  assistant[Assistente] -->|domanda| answer[Risposta]
  activity[Attività] -->|Tutto / Azioni / Eventi / Errori| activity
```

| Pagina | Flussi |
|---|---|
| Calendario | [Sfogliare](flussi/calendario-viste.md), [Eventi](flussi/calendario-evento.md) |
| Rubrica | [Trovare e scrivere](flussi/rubrica-sfogliare.md), [Contatti](flussi/rubrica-contatto.md), [Duplicati](flussi/rubrica-duplicati.md), [Importare ed esportare](flussi/rubrica-importa-esporta.md) |
| Riunioni | [Rileggere](flussi/riunioni-leggere.md), [Registrare](flussi/riunioni-registrare.md), [Rinominare o eliminare](flussi/riunioni-gestire.md) |
| Assistente | [Chiedere all’assistente](flussi/assistente-domanda.md) |
| Attività | [Vedere che cosa ha fatto Qamille](flussi/attivita-cronologia.md) |

## Impostazioni

Le sezioni sono nella barra laterale della pagina. Lasciando le Impostazioni con modifiche non salvate compare «Vuoi salvare
le modifiche?» con «Annulla modifiche», «Continua a modificare» e «Salva».

| Sezione | Flusso |
|---|---|
| Generali | [Nome, lingua, posta e interfaccia](flussi/impostazioni-generali.md) |
| Colori e densità | [Colori e densità](flussi/impostazioni-colori.md) |
| Account | [Collegare un account di posta](flussi/impostazioni-account.md) |
| Firme e alias | [Firme e alias](flussi/impostazioni-firme.md) |
| Archivio locale | [Archivio locale](flussi/impostazioni-archivio.md) |
| Ricerca | [Indice della ricerca](flussi/impostazioni-ricerca.md) |
| Assistente | [Assistente](flussi/impostazioni-assistente.md) |
| Calcolo | [Collegarsi a un server di calcolo](flussi/impostazioni-calcolo.md) |
| Accesso agenti | [Accesso degli agenti (MCP)](flussi/impostazioni-agenti.md) |
| Rubrica | [Rubriche](flussi/impostazioni-rubrica.md) |
| Riunioni | [Riunioni](flussi/impostazioni-riunioni.md) |
