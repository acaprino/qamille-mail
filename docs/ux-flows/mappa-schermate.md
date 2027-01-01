# Mappa delle schermate

Segui le frecce per passare da una schermata all’altra. Apri i flussi dai collegamenti nelle tabelle.
L’elenco completo è nel [README](README.md) e la [guida](riprodurre.md) spiega come ripeterli.

## Dall’avvio alla posta

```mermaid
flowchart TD
  start([Avvio]) --> opening[«Apertura del tuo spazio di lavoro»]
  opening -->|un comando fallisce| fatal[«Qamille non è riuscito ad aprire il tuo spazio di lavoro» + «Riprova»]
  fatal -->|«Riprova»| opening
  opening -->|Professional senza sessione| signin[«Accedi a Qamille»]
  opening -->|edizione da ospitare in proprio, o sessione salvata| shell[Finestra principale: Posta]
  signin -->|server giù| down[«Il server non risponde.» + «Riprova»]
  down -->|«Riprova»| probe{Il server risponde?}
  probe -->|sì| signin
  probe -->|no| down
  signin -->|«Accedi»| consent[«Prima di collegarti»]
  signin -->|«Crea account» se ammesso| consent
  consent -->|«Annulla»| signin
  consent -->|«Acconsento, continua»| form[Modulo di accesso]
  consent -->|«Acconsento, continua» dopo «Crea account»| signup[«Crea il tuo account»]
  form -->|«Password dimenticata?»| reset[«Password dimenticata»]
  reset -->|«Imposta la nuova password»| form
  form -->|«Crea account»| signup
  form -->|«Accedi» con credenziali valide| shell
  form -->|accesso rifiutato| form
  form -->|password provvisoria| change[Nuova password] -->|«Cambia ed entra»| shell
  signup -->|«Crea account ed entra» con codice valido| shell
  shell -.->|cartella di un altro computer| vault[«Credenziali di un altro computer»]
  signin -.->|cartella di un altro computer| vault
  vault -->|«Apri le credenziali» o «Più tardi»| previous[Schermata sottostante]
```

| Schermata | Flussi |
|---|---|
| Apertura, errore d’avvio | [L’avvio non riesce](flussi/avvio-spazio-di-lavoro.md) |
| Accedi a Qamille, consenso, modulo | [Accedere a Qamille Professional](flussi/avvio-accedere.md), [Il server non risponde](flussi/avvio-server-non-risponde.md) |
| Crea il tuo account | [Creare un account](flussi/avvio-creare-account.md) |
| Password dimenticata | [Reimpostare la password](flussi/avvio-password-dimenticata.md) |
| Attesa, accesso rifiutato, nuova password | [Cambiare la password provvisoria](flussi/avvio-password-provvisoria.md) |
| Credenziali di un altro computer | [Aprire le credenziali di un altro computer](flussi/avvio-credenziali-altro-computer.md) |

## La finestra principale

Nella finestra larga la navigazione è nella barra del titolo. La ricerca della posta si vede nella Posta.
A larghezze inferiori a 1140 px la navigazione si sposta, sotto i 620 px va in fondo.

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
  palette -->|«Nuovo messaggio»| compose
  palette -->|«Cerca nella posta»| search
  palette -->|se non è già in corso| sync
  compose --> composer[Compositore]
  activity -->|barra estesa| panel[Pannello Attività] -->|«Vedi tutta l’attività»| activitypage
  activity -->|barra compressa o a cassetto| activitypage
  settings --> settingspage
  user -->|«Cronologia delle attività»| activity
  user -->|«Account di posta» o «Impostazioni»| settingspage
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
  list -->|casella «Seleziona i messaggi caricati»| selected[Tutte le righe caricate]
  selected -->|toglie spunte| multi[Selezione multipla] -->|«Annulla selezione»| list
  selected -->|«Annulla selezione»| list
  list -->|tasto destro| rowmenu[Menu della riga]
  list -->|filtro Tutte / Urgenti / Notifiche / Newsletter| list
  list -->|«Conversazioni»| threads[Conversazioni] -->|espandi e scegli un messaggio| reader
  reader -->|Rispondi, Inoltra| composer[Compositore]
  reader -->|«Completa», «Archivia messaggio» o «Fissa messaggio»| undo[Avviso con «Annulla»]
  reader -->|«Altre azioni sul messaggio»| more[Posticipa a…, Da fare entro…, Stampa email, Scarica .eml]
  more -->|posticipo o scadenza| undo
  reader -->|allegato| attachment[Anteprima dell’allegato]
  reader -->|«Riassumi con l’IA»| summary[Riassunto]
  search[Cerca nella posta] --> filters[Pannello dei filtri] --> results[Risultati di ricerca] --> reader
  results -->|«Non la trovo»| wider[Ricerca allargata]
  results -->|«Parziali»| coverage[Copertura]
  coverage -->|«Cerca sul server» se disponibile| results
  composer -->|«Riduci la bozza»| dock[Bozze aperte in basso]
  dock --> composer
  composer -->|«Invia»| pending[Invio in attesa]
  pending -->|«Annulla»| composer
  pending -->|tempo scaduto| sending{Invio riuscito?}
  sending -->|sì| sent[Inviati]
  sending -->|no, anche nell’anteprima| unsent[Errore e bozza disponibile]
  sending -->|la connessione non si apre| queued[In attesa, in cima alla pagina]
  queued -->|nuovo tentativo| sending
  queued -->|«Rinuncia»| drafts[Bozza di nuovo in Bozze]
```

| Schermata | Flussi |
|---|---|
| Elenco, viste, cartelle | [Scegliere la vista](flussi/posta-viste.md), [Passare tra cartelle](flussi/posta-cartelle.md), [Conversazioni](flussi/posta-conversazione.md) |
| Pannello di lettura | [Leggere un messaggio](flussi/posta-leggere.md), [Allegati](flussi/posta-allegati.md), [Riassunto](flussi/posta-riassunto.md), [Stampare ed esportare](flussi/posta-stampa-esporta.md) |
| Azioni su un messaggio | [Completare, archiviare, cestinare](flussi/posta-completare-archiviare.md), [Fissare e non letto](flussi/posta-fissare-non-letto.md), [Posticipare](flussi/posta-posticipare.md), [Menu della riga](flussi/posta-menu-riga.md), [Più messaggi](flussi/posta-selezione-multipla.md) |
| Ricerca | [Cercare](flussi/cerca-posta.md), [Filtrare](flussi/cerca-filtri.md), [Non la trovo](flussi/cerca-non-trovo.md), [Risultati parziali](flussi/cerca-risultati-parziali.md) |
| Compositore e bozze | [Nuovo messaggio](flussi/scrivere-nuovo.md), [Annullare l’invio](flussi/scrivere-annullare-invio.md), [Rispondere e inoltrare](flussi/scrivere-rispondere.md), [Più bozze](flussi/scrivere-bozze.md), [Formato, allegati, firma](flussi/scrivere-formato-allegati.md) |

## Le altre pagine

```mermaid
flowchart TD
  cal[Calendario: Mese · Settimana · Giorno] -->|«Nuovo evento», o clic su un’ora| event[Evento]
  event -->|«Salva»| cal
  cal -->|apri un evento modificabile| edit[Modifica evento]
  edit -->|«Elimina»| confirmEvent[«Eliminare…?»]
  contacts[Rubrica] --> contact[Contatto] -->|«Modifica»| contactForm[Modulo del contatto]
  contacts -->|«Duplicati»| dupes[Potenziali duplicati] -->|«Unisci…»| merge[Unione]
  merge -->|conferma| merged[Contatti uniti] -->|«Annulla unione»| contacts
  contacts -->|«Altre azioni sulla rubrica»| io[Aggiorna ora, Mostra nascosti, Importa .vcf, Esporta .vcf]
  contact -->|«Nascondi»| hidden[Contatto nascosto]
  hidden -->|«Mostra nascosti», poi «Mostra di nuovo»| contacts
  meetings[Riunioni] --> meeting[Dettaglio della riunione]
  meetings -->|«Registra ora»| devices[Nome e dispositivi] -->|«Registra»| recording[Registrazione in corso]
  recording -->|«Termina»| processing[Elaborazione secondo i motori disponibili] --> meeting
  assistant[Assistente] -->|«Invia»| waiting[Domanda inviata]
  waiting -->|servizio disponibile| answer[Risposta]
  waiting -->|errore, anche nell’anteprima| failed[Richiesta non riuscita]
  failed -->|«Riprova»| waiting
  activity[Attività] -->|Tutto / Azioni / Eventi / Errori| activity
```

| Pagina | Flussi |
|---|---|
| Calendario | [Sfogliare](flussi/calendario-viste.md), [Eventi](flussi/calendario-evento.md) |
| Contatti nascosti | [Nascondere e ritrovare un contatto](flussi/rubrica-nascondere.md) |
| Rubrica | [Trovare e scrivere](flussi/rubrica-sfogliare.md), [Contatti](flussi/rubrica-contatto.md), [Duplicati](flussi/rubrica-duplicati.md), [Unire e annullare](flussi/rubrica-unire-annullare.md), [Importare ed esportare](flussi/rubrica-importa-esporta.md) |
| Riunioni | [Rileggere](flussi/riunioni-leggere.md), [Registrare](flussi/riunioni-registrare.md), [Rinominare o eliminare](flussi/riunioni-gestire.md) |
| Assistente | [Chiedere all’assistente](flussi/assistente-domanda.md) |
| Attività | [Vedere che cosa ha fatto Qamille](flussi/attivita-cronologia.md) |

## Impostazioni

Le sezioni sono nella barra laterale. Se cambi il nome e lasci la pagina senza salvare, compare «Vuoi salvare
le modifiche?» con «Annulla modifiche», «Continua a modificare» e «Salva». Alcune preferenze si applicano subito.
In Accesso agenti i permessi hanno un pulsante separato, «Salva permessi assistenti».

| Sezione | Flusso |
|---|---|
| Generali | [Nome, lingua, posta e interfaccia](flussi/impostazioni-generali.md) |
| Colori e densità | [Colori e densità](flussi/impostazioni-colori.md) |
| Account | [Collegare un account di posta](flussi/impostazioni-account.md), [Controllare la rimozione](flussi/impostazioni-rimuovere-account.md) |
| Firme e alias | [Firme e alias](flussi/impostazioni-firme.md) |
| Regole | [Creare una regola dal menu del messaggio](flussi/posta-menu-riga.md) |
| Archivio locale | [Archivio locale](flussi/impostazioni-archivio.md) |
| Ricerca | [Indice della ricerca](flussi/impostazioni-ricerca.md) |
| Assistente | [Assistente](flussi/impostazioni-assistente.md) |
| Calcolo | [Collegarsi a un server di calcolo](flussi/impostazioni-calcolo.md) |
| Accesso agenti | [Accesso degli agenti (MCP)](flussi/impostazioni-agenti.md) |
| Rubrica | [Rubriche](flussi/impostazioni-rubrica.md) |
| Riunioni | [Riunioni](flussi/impostazioni-riunioni.md) |
