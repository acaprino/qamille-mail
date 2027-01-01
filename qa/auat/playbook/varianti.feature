# language: it
@variante @manual
Funzionalità: Qamille · Varianti delle ricette UX

  # docs/ux-flows/flussi/avvio-accedere.md · Varianti e casi limite
  @ux
  Scenario: VAR-001 UX-001 · Con credenziali sbagliate il modulo resta aperto
    Dato lo stato iniziale ripristinato di UX-001 «Accedere a Qamille Professional» con i dati della ricetta
    Quando eseguo «Accedere a Qamille Professional» nella condizione indicata dalla variante VAR-001
    Allora Con credenziali sbagliate il modulo resta aperto. Vedi Errore di accesso e password provvisoria.

  # docs/ux-flows/flussi/avvio-accedere.md · Varianti e casi limite
  @ux
  Scenario: VAR-002 UX-001 · Con una sessione già salvata (`connected: true`) l’avvio va dritto alla posta
    Dato lo stato iniziale ripristinato di UX-001 «Accedere a Qamille Professional» con i dati della ricetta
    Quando eseguo «Accedere a Qamille Professional» nella condizione indicata dalla variante VAR-002
    Allora Con una sessione già salvata (`connected: true`) l’avvio va dritto alla posta.

  # docs/ux-flows/flussi/avvio-accedere.md · Varianti e casi limite
  @ux
  Scenario: VAR-003 UX-001 · «Cambia» accanto a «Questo computer» rinomina il dispositivo che il server vedrà
    Dato lo stato iniziale ripristinato di UX-001 «Accedere a Qamille Professional» con i dati della ricetta
    Quando eseguo «Accedere a Qamille Professional» nella condizione indicata dalla variante VAR-003
    Allora «Cambia» accanto a «Questo computer» rinomina il dispositivo che il server vedrà.

  # docs/ux-flows/flussi/avvio-accedere.md · Varianti e casi limite
  @ux
  Scenario: VAR-004 UX-001 · Il pulsante di Google c’è solo se il server lo offre (`google: true`): si chiama «Continua…
    Dato lo stato iniziale ripristinato di UX-001 «Accedere a Qamille Professional» con i dati della ricetta
    Quando eseguo «Accedere a Qamille Professional» nella condizione indicata dalla variante VAR-004
    Allora Il pulsante di Google c’è solo se il server lo offre (`google: true`): si chiama «Continua con Google» se il server accetta anche registrazioni con Google (nel gancio `google` e `signup` insieme), altrimenti «Accedi con Google». Nell’app installata apre il browser del sistema.

  # docs/ux-flows/flussi/avvio-accedere.md · Varianti e casi limite
  @ux
  Scenario: VAR-005 UX-001 · Per uscire: Impostazioni → Account Qamille → «Esci da questo dispositivo»; l’app torna a…
    Dato lo stato iniziale ripristinato di UX-001 «Accedere a Qamille Professional» con i dati della ricetta
    Quando eseguo «Accedere a Qamille Professional» nella condizione indicata dalla variante VAR-005
    Allora Per uscire: Impostazioni → Account Qamille → «Esci da questo dispositivo»; l’app torna a questa schermata (Impostazioni: calcolo).

  # docs/ux-flows/flussi/avvio-accedere.md · Varianti e casi limite
  @ux
  Scenario: VAR-006 UX-001 · Il server non risponde: vedi Il server non risponde
    Dato lo stato iniziale ripristinato di UX-001 «Accedere a Qamille Professional» con i dati della ricetta
    Quando eseguo «Accedere a Qamille Professional» nella condizione indicata dalla variante VAR-006
    Allora Il server non risponde: vedi Il server non risponde.

  # docs/ux-flows/flussi/avvio-accedere.md · Nell’app installata
  @windows @apart
  Scenario: NAT-001 UX-001 · Nell’app la finestra non ha cornice: la schermata porta la barra del titolo con i comandi…
    Dato lo stato iniziale ripristinato di UX-001 «Accedere a Qamille Professional» nel programma installato
    Quando eseguo «Accedere a Qamille Professional» nella condizione indicata dalla variante NAT-001
    Allora Nell’app la finestra non ha cornice: la schermata porta la barra del titolo con i comandi della finestra.

  # docs/ux-flows/flussi/avvio-server-non-risponde.md · Varianti e casi limite
  @ux
  Scenario: VAR-007 UX-002 · Un server di versione incompatibile (`probe: 'incompatible'`) dice «Versione del server…
    Dato lo stato iniziale ripristinato di UX-002 «Il server non risponde» con i dati della ricetta
    Quando eseguo «Il server non risponde» nella condizione indicata dalla variante VAR-007
    Allora Un server di versione incompatibile (`probe: 'incompatible'`) dice «Versione del server incompatibile: aggiorna l’app.»; ogni altro esito negativo dice «Il server non risponde.».

  # docs/ux-flows/flussi/avvio-server-non-risponde.md · Varianti e casi limite
  @ux
  Scenario: VAR-008 UX-002 · Mentre Qamille prova il server la riga dice «Sto provando il server…»
    Dato lo stato iniziale ripristinato di UX-002 «Il server non risponde» con i dati della ricetta
    Quando eseguo «Il server non risponde» nella condizione indicata dalla variante VAR-008
    Allora Mentre Qamille prova il server la riga dice «Sto provando il server…».

  # docs/ux-flows/flussi/avvio-creare-account.md · Varianti e casi limite
  @ux
  Scenario: VAR-009 UX-003 · «Crea account» c’è solo se il server accetta registrazioni (`signup: true` nel gancio)
    Dato lo stato iniziale ripristinato di UX-003 «Creare un account» con i dati della ricetta
    Quando eseguo «Creare un account» nella condizione indicata dalla variante VAR-009
    Allora «Crea account» c’è solo se il server accetta registrazioni (`signup: true` nel gancio).

  # docs/ux-flows/flussi/avvio-creare-account.md · Varianti e casi limite
  @ux
  Scenario: VAR-010 UX-003 · Nell’anteprima non parte nessuna email
    Dato lo stato iniziale ripristinato di UX-003 «Creare un account» con i dati della ricetta
    Quando eseguo «Creare un account» nella condizione indicata dalla variante VAR-010
    Allora Nell’anteprima non parte nessuna email. Il codice di prova è `12345678`. Se è sbagliato, il modulo resta aperto con l’errore.

  # docs/ux-flows/flussi/avvio-creare-account.md · Varianti e casi limite
  @ux
  Scenario: VAR-011 UX-003 · Se il server dichiara i suoi Termini (`legal`), prima di creare l’account vanno accettati
    Dato lo stato iniziale ripristinato di UX-003 «Creare un account» con i dati della ricetta
    Quando eseguo «Creare un account» nella condizione indicata dalla variante VAR-011
    Allora Se il server dichiara i suoi Termini (`legal`), prima di creare l’account vanno accettati.

  # docs/ux-flows/flussi/avvio-creare-account.md · Varianti e casi limite
  @ux
  Scenario: VAR-012 UX-003 · Nel modulo di accesso, accanto a «Non hai un account?», premi «Crea account»
    Dato lo stato iniziale ripristinato di UX-003 «Creare un account» con i dati della ricetta
    Quando eseguo «Creare un account» nella condizione indicata dalla variante VAR-012
    Allora Nel modulo di accesso, accanto a «Non hai un account?», premi «Crea account».

  # docs/ux-flows/flussi/avvio-password-dimenticata.md · Varianti e casi limite
  @ux
  Scenario: VAR-013 UX-004 · «Password dimenticata?» c’è solo se il server manda email (`password_reset: true` nel gancio)
    Dato lo stato iniziale ripristinato di UX-004 «Reimpostare la password» con i dati della ricetta
    Quando eseguo «Reimpostare la password» nella condizione indicata dalla variante VAR-013
    Allora «Password dimenticata?» c’è solo se il server manda email (`password_reset: true` nel gancio).

  # docs/ux-flows/flussi/avvio-password-dimenticata.md · Varianti e casi limite
  @ux
  Scenario: VAR-014 UX-004 · Il messaggio dopo «Mandami il codice» è lo stesso per un’email che non è di nessun account:…
    Dato lo stato iniziale ripristinato di UX-004 «Reimpostare la password» con i dati della ricetta
    Quando eseguo «Reimpostare la password» nella condizione indicata dalla variante VAR-014
    Allora Il messaggio dopo «Mandami il codice» è lo stesso per un’email che non è di nessun account: non rivela chi è registrato.

  # docs/ux-flows/flussi/avvio-spazio-di-lavoro.md · Varianti e casi limite
  @ux
  Scenario: VAR-015 UX-005 · Se il nuovo tentativo riesce, l’edizione Professional senza sessione mostra la schermata di…
    Dato lo stato iniziale ripristinato di UX-005 «L’avvio non riesce» con i dati della ricetta
    Quando eseguo «L’avvio non riesce» nella condizione indicata dalla variante VAR-015
    Allora Se il nuovo tentativo riesce, l’edizione Professional senza sessione mostra la schermata di accesso. Con una sessione apre la posta.

  # docs/ux-flows/flussi/avvio-spazio-di-lavoro.md · Varianti e casi limite
  @ux
  Scenario: VAR-016 UX-005 · Mentre l’avvio è in corso la finestra mostra «Apertura del tuo spazio di lavoro» e nessun…
    Dato lo stato iniziale ripristinato di UX-005 «L’avvio non riesce» con i dati della ricetta
    Quando eseguo «L’avvio non riesce» nella condizione indicata dalla variante VAR-016
    Allora Mentre l’avvio è in corso la finestra mostra «Apertura del tuo spazio di lavoro» e nessun tasto raggiunge la posta.

  # docs/ux-flows/flussi/avvio-credenziali-altro-computer.md · Varianti e casi limite
  @ux
  Scenario: VAR-017 UX-006 · Con le credenziali di un altro computer e `transfer: false` il titolo resta «Credenziali di…
    Dato lo stato iniziale ripristinato di UX-006 «Aprire le credenziali di un altro computer» con i dati della ricetta
    Quando eseguo «Aprire le credenziali di un altro computer» nella condizione indicata dalla variante VAR-017
    Allora Con le credenziali di un altro computer e `transfer: false` il titolo resta «Credenziali di un altro computer». Al posto della frase c’è «Accedi di nuovo agli account». Si può anche scegliere «Più tardi».

  # docs/ux-flows/flussi/avvio-credenziali-altro-computer.md · Varianti e casi limite
  @ux
  Scenario: VAR-018 UX-006 · Chiave danneggiata (`state: 'damaged'`): la finestra «Le credenziali non si aprono» lo dice…
    Dato lo stato iniziale ripristinato di UX-006 «Aprire le credenziali di un altro computer» con i dati della ricetta
    Quando eseguo «Aprire le credenziali di un altro computer» nella condizione indicata dalla variante VAR-018
    Allora Chiave danneggiata (`state: 'damaged'`): la finestra «Le credenziali non si aprono» lo dice e offre «Accedi di nuovo agli account». Windows che non riesce ad aprirla o file che ora non si leggono (`'unavailable'`, `'storage'`): la finestra dice quale caso è e offre «Riprova»; con `'unavailable'`, se riprovare non basta, compare anche «Accedi di nuovo agli account».

  # docs/ux-flows/flussi/avvio-credenziali-altro-computer.md · Varianti e casi limite
  @ux
  Scenario: VAR-019 UX-006 · «Più tardi» chiude la finestra: le credenziali si aprono poi da Impostazioni → Account
    Dato lo stato iniziale ripristinato di UX-006 «Aprire le credenziali di un altro computer» con i dati della ricetta
    Quando eseguo «Aprire le credenziali di un altro computer» nella condizione indicata dalla variante VAR-019
    Allora «Più tardi» chiude la finestra: le credenziali si aprono poi da Impostazioni → Account.

  # docs/ux-flows/flussi/avvio-credenziali-altro-computer.md · Varianti e casi limite
  @ux
  Scenario: VAR-020 UX-006 · La frase di trasferimento si sceglie in Impostazioni → Account, sul computer di partenza…
    Dato lo stato iniziale ripristinato di UX-006 «Aprire le credenziali di un altro computer» con i dati della ricetta
    Quando eseguo «Aprire le credenziali di un altro computer» nella condizione indicata dalla variante VAR-020
    Allora La frase di trasferimento si sceglie in Impostazioni → Account, sul computer di partenza (Account di posta).

  # docs/ux-flows/flussi/avvio-password-provvisoria.md · Varianti e casi limite
  @ux
  Scenario: VAR-021 UX-007 · Se la conferma è diversa, «Le due password non coincidono.» lascia aperto il modulo
    Dato lo stato iniziale ripristinato di UX-007 «Superare un errore di accesso e cambiare la password provvisoria» con i dati della ricetta
    Quando eseguo «Superare un errore di accesso e cambiare la password provvisoria» nella condizione indicata dalla variante VAR-021
    Allora Se la conferma è diversa, «Le due password non coincidono.» lascia aperto il modulo.

  # docs/ux-flows/flussi/avvio-password-provvisoria.md · Varianti e casi limite
  @ux
  Scenario: VAR-022 UX-007 · Con il valore `limit` al posto di `temporary` compare «Troppi dispositivi»
    Dato lo stato iniziale ripristinato di UX-007 «Superare un errore di accesso e cambiare la password provvisoria» con i dati della ricetta
    Quando eseguo «Superare un errore di accesso e cambiare la password provvisoria» nella condizione indicata dalla variante VAR-022
    Allora Con il valore `limit` al posto di `temporary` compare «Troppi dispositivi». «Annulla» evita di disattivare un altro dispositivo.

  # docs/ux-flows/flussi/finestra-navigazione.md · Varianti e casi limite
  @ux
  Scenario: VAR-023 UX-008 · Impostazioni e «Cronologia delle attività» non sono nella barra del titolo: stanno in fondo…
    Dato lo stato iniziale ripristinato di UX-008 «Passare da una pagina all’altra» con i dati della ricetta
    Quando eseguo «Passare da una pagina all’altra» nella condizione indicata dalla variante VAR-023
    Allora Impostazioni e «Cronologia delle attività» non sono nella barra del titolo: stanno in fondo alla barra laterale e nel menu dell’utente (La barra laterale).

  # docs/ux-flows/flussi/finestra-navigazione.md · Varianti e casi limite
  @ux
  Scenario: VAR-024 UX-008 · Dalla tastiera: la palette dei comandi porta a ogni pagina
    Dato lo stato iniziale ripristinato di UX-008 «Passare da una pagina all’altra» con i dati della ricetta
    Quando eseguo «Passare da una pagina all’altra» nella condizione indicata dalla variante VAR-024
    Allora Dalla tastiera: la palette dei comandi porta a ogni pagina.

  # docs/ux-flows/flussi/finestra-navigazione.md · Varianti e casi limite
  @ux
  Scenario: VAR-025 UX-008 · Sotto i 620 px, cioè solo nell’anteprima, le cinque pagine scendono in una barra in fondo…
    Dato lo stato iniziale ripristinato di UX-008 «Passare da una pagina all’altra» con i dati della ricetta
    Quando eseguo «Passare da una pagina all’altra» nella condizione indicata dalla variante VAR-025
    Allora Sotto i 620 px, cioè solo nell’anteprima, le cinque pagine scendono in una barra in fondo (Finestra piccola e disposizioni strette).

  # docs/ux-flows/flussi/finestra-navigazione.md · Varianti e casi limite
  @ux
  Scenario: VAR-026 UX-008 · L’etichetta «Anteprima» nella barra del titolo c’è solo nel browser: dice che i dati sono di…
    Dato lo stato iniziale ripristinato di UX-008 «Passare da una pagina all’altra» con i dati della ricetta
    Quando eseguo «Passare da una pagina all’altra» nella condizione indicata dalla variante VAR-026
    Allora L’etichetta «Anteprima» nella barra del titolo c’è solo nel browser: dice che i dati sono di esempio.

  # docs/ux-flows/flussi/finestra-navigazione.md · Nell’app installata
  @windows @apart
  Scenario: NAT-002 UX-008 · Nell’app la barra del titolo è anche la maniglia per spostare la finestra e porta a destra i…
    Dato lo stato iniziale ripristinato di UX-008 «Passare da una pagina all’altra» nel programma installato
    Quando eseguo «Passare da una pagina all’altra» nella condizione indicata dalla variante NAT-002
    Allora Nell’app la barra del titolo è anche la maniglia per spostare la finestra e porta a destra i comandi riduci, ingrandisci e chiudi. Quando la X nasconde la finestra, si esce con «Esci» dal menu dell’icona nell’area di notifica.

  # docs/ux-flows/flussi/finestra-barra-laterale.md · Varianti e casi limite
  @ux
  Scenario: VAR-027 UX-009 · Il numero accanto a una cartella conta ciò che aspetta lì: i non letti in Posta in arrivo,…
    Dato lo stato iniziale ripristinato di UX-009 «La barra laterale: account, cartelle, menu dell’utente» con i dati della ricetta
    Quando eseguo «La barra laterale: account, cartelle, menu dell’utente» nella condizione indicata dalla variante VAR-027
    Allora Il numero accanto a una cartella conta ciò che aspetta lì: i non letti in Posta in arrivo, le cose da fare, le bozze.

  # docs/ux-flows/flussi/finestra-barra-laterale.md · Varianti e casi limite
  @ux
  Scenario: VAR-028 UX-009 · Il numero accanto a «Cronologia delle attività» conta gli errori da vedere (Attività)
    Dato lo stato iniziale ripristinato di UX-009 «La barra laterale: account, cartelle, menu dell’utente» con i dati della ricetta
    Quando eseguo «La barra laterale: account, cartelle, menu dell’utente» nella condizione indicata dalla variante VAR-028
    Allora Il numero accanto a «Cronologia delle attività» conta gli errori da vedere (Attività).

  # docs/ux-flows/flussi/finestra-barra-laterale.md · Varianti e casi limite
  @ux
  Scenario: VAR-029 UX-009 · Calendario, Rubrica e Impostazioni hanno ciascuna la propria barra laterale
    Dato lo stato iniziale ripristinato di UX-009 «La barra laterale: account, cartelle, menu dell’utente» con i dati della ricetta
    Quando eseguo «La barra laterale: account, cartelle, menu dell’utente» nella condizione indicata dalla variante VAR-029
    Allora Calendario, Rubrica e Impostazioni hanno ciascuna la propria barra laterale. Riunioni e Assistente mantengono quella della posta.

  # docs/ux-flows/flussi/finestra-barra-laterale.md · Varianti e casi limite
  @ux
  Scenario: VAR-030 UX-009 · La barra compressa resta al prossimo avvio; la scelta dell’account no: si riparte da «Tutti…
    Dato lo stato iniziale ripristinato di UX-009 «La barra laterale: account, cartelle, menu dell’utente» con i dati della ricetta
    Quando eseguo «La barra laterale: account, cartelle, menu dell’utente» nella condizione indicata dalla variante VAR-030
    Allora La barra compressa resta al prossimo avvio; la scelta dell’account no: si riparte da «Tutti gli account».

  # docs/ux-flows/flussi/finestra-palette-comandi.md · Varianti e casi limite
  @ux
  Scenario: VAR-031 UX-010 · Ctrl+Maiusc+K apre la palette quando lo spazio di lavoro è pronto
    Dato lo stato iniziale ripristinato di UX-010 «La palette dei comandi» con i dati della ricetta
    Quando eseguo «La palette dei comandi» nella condizione indicata dalla variante VAR-031
    Allora Ctrl+Maiusc+K apre la palette quando lo spazio di lavoro è pronto. Prima chiudi eventuali finestre di dialogo o l’anteprima di stampa.

  # docs/ux-flows/flussi/finestra-palette-comandi.md · Varianti e casi limite
  @ux
  Scenario: VAR-032 UX-010 · Le voci: «Cerca nella posta», «Nuovo messaggio», «Sincronizza posta» (quando non sta già…
    Dato lo stato iniziale ripristinato di UX-010 «La palette dei comandi» con i dati della ricetta
    Quando eseguo «La palette dei comandi» nella condizione indicata dalla variante VAR-032
    Allora Le voci: «Cerca nella posta», «Nuovo messaggio», «Sincronizza posta» (quando non sta già sincronizzando) e, sotto «Navigazione», Posta in arrivo, Calendario, Rubrica, Riunioni, Assistente, Attività, Impostazioni.

  # docs/ux-flows/flussi/finestra-palette-comandi.md · Varianti e casi limite
  @ux
  Scenario: VAR-033 UX-010 · Un testo che non trova nulla lascia l’elenco vuoto: Esc chiude senza fare niente
    Dato lo stato iniziale ripristinato di UX-010 «La palette dei comandi» con i dati della ricetta
    Quando eseguo «La palette dei comandi» nella condizione indicata dalla variante VAR-033
    Allora Un testo che non trova nulla lascia l’elenco vuoto: Esc chiude senza fare niente.

  # docs/ux-flows/flussi/finestra-aspetto-scuro.md · Varianti e casi limite
  @ux
  Scenario: VAR-034 UX-011 · La scelta resta al prossimo avvio
    Dato lo stato iniziale ripristinato di UX-011 «Passare all’aspetto scuro» con i dati della ricetta
    Quando eseguo «Passare all’aspetto scuro» nella condizione indicata dalla variante VAR-034
    Allora La scelta resta al prossimo avvio.

  # docs/ux-flows/flussi/finestra-aspetto-scuro.md · Varianti e casi limite
  @ux
  Scenario: VAR-035 UX-011 · Tema, accento e densità: Impostazioni: colori e densità
    Dato lo stato iniziale ripristinato di UX-011 «Passare all’aspetto scuro» con i dati della ricetta
    Quando eseguo «Passare all’aspetto scuro» nella condizione indicata dalla variante VAR-035
    Allora Tema, accento e densità: Impostazioni: colori e densità.

  # docs/ux-flows/flussi/finestra-aspetto-scuro.md · Varianti e casi limite
  @ux
  Scenario: VAR-036 UX-011 · Il corpo di un messaggio HTML, scritto per un fondo bianco, nell’aspetto scuro si vede…
    Dato lo stato iniziale ripristinato di UX-011 «Passare all’aspetto scuro» con i dati della ricetta
    Quando eseguo «Passare all’aspetto scuro» nella condizione indicata dalla variante VAR-036
    Allora Il corpo di un messaggio HTML, scritto per un fondo bianco, nell’aspetto scuro si vede invertito in blocco; le immagini restano con i loro colori.

  # docs/ux-flows/flussi/finestra-aspetto-scuro.md · Nell’app installata
  @windows @apart
  Scenario: NAT-003 UX-011 · All’avvio l’app applica il tema prima di mostrare la finestra, così non si vede un lampo…
    Dato lo stato iniziale ripristinato di UX-011 «Passare all’aspetto scuro» nel programma installato
    Quando eseguo «Passare all’aspetto scuro» nella condizione indicata dalla variante NAT-003
    Allora All’avvio l’app applica il tema prima di mostrare la finestra, così non si vede un lampo chiaro (`theme-boot.js`).

  # docs/ux-flows/flussi/finestra-stretta.md · Varianti e casi limite
  @ux
  Scenario: VAR-037 UX-012 · A larghezze di mezzo (per esempio 720 px) la barra laterale resta come colonna di icone e le…
    Dato lo stato iniziale ripristinato di UX-012 «Finestra piccola e disposizioni strette» con i dati della ricetta
    Quando eseguo «Finestra piccola e disposizioni strette» nella condizione indicata dalla variante VAR-037
    Allora A larghezze di mezzo (per esempio 720 px) la barra laterale resta come colonna di icone e le pagine stanno su una riga separata in alto. l’elenco e il messaggio si alternano allo stesso modo.

  # docs/ux-flows/flussi/finestra-stretta.md · Varianti e casi limite
  @ux
  Scenario: VAR-038 UX-012 · Allargando la finestra tornano le tre colonne, senza perdere la cartella né il messaggio aperto
    Dato lo stato iniziale ripristinato di UX-012 «Finestra piccola e disposizioni strette» con i dati della ricetta
    Quando eseguo «Finestra piccola e disposizioni strette» nella condizione indicata dalla variante VAR-038
    Allora Allargando la finestra tornano le tre colonne, senza perdere la cartella né il messaggio aperto.

  # docs/ux-flows/flussi/finestra-stretta.md · Nell’app installata
  @windows @apart
  Scenario: NAT-004 UX-012 · `minWidth: 1000` e `minHeight: 640` in `desktop/src-tauri/tauri.conf.json`: nell’app…
    Dato lo stato iniziale ripristinato di UX-012 «Finestra piccola e disposizioni strette» nel programma installato
    Quando eseguo «Finestra piccola e disposizioni strette» nella condizione indicata dalla variante NAT-004
    Allora `minWidth: 1000` e `minHeight: 640` in `desktop/src-tauri/tauri.conf.json`: nell’app installata si vede solo il primo passo.

  # docs/ux-flows/flussi/posta-cartelle.md · Varianti e casi limite
  @ux
  Scenario: VAR-039 UX-013 · Con una sola casella il selettore resta, con «Tutti gli account» e quella casella
    Dato lo stato iniziale ripristinato di UX-013 «Passare tra cartelle, etichette e account» con i dati della ricetta
    Quando eseguo «Passare tra cartelle, etichette e account» nella condizione indicata dalla variante VAR-039
    Allora Con una sola casella il selettore resta, con «Tutti gli account» e quella casella.

  # docs/ux-flows/flussi/posta-cartelle.md · Varianti e casi limite
  @ux
  Scenario: VAR-040 UX-013 · Solo nell’anteprima, sotto la larghezza minima dell’app, la barra laterale diventa un menu:…
    Dato lo stato iniziale ripristinato di UX-013 «Passare tra cartelle, etichette e account» con i dati della ricetta
    Quando eseguo «Passare tra cartelle, etichette e account» nella condizione indicata dalla variante VAR-040
    Allora Solo nell’anteprima, sotto la larghezza minima dell’app, la barra laterale diventa un menu: vedi Finestra piccola e disposizioni strette.

  # docs/ux-flows/flussi/posta-cartelle.md · Varianti e casi limite
  @ux
  Scenario: VAR-041 UX-013 · Cambiare cartella con una bozza delle impostazioni non salvata apre prima la domanda «Vuoi…
    Dato lo stato iniziale ripristinato di UX-013 «Passare tra cartelle, etichette e account» con i dati della ricetta
    Quando eseguo «Passare tra cartelle, etichette e account» nella condizione indicata dalla variante VAR-041
    Allora Cambiare cartella con una bozza delle impostazioni non salvata apre prima la domanda «Vuoi salvare le modifiche?» (vedi Impostazioni generali).

  # docs/ux-flows/flussi/posta-viste.md · Varianti e casi limite
  @ux
  Scenario: VAR-042 UX-014 · Il filtro c’è solo in Posta in arrivo; «Da fare» raggruppa i messaggi per scadenza
    Dato lo stato iniziale ripristinato di UX-014 «Scegliere la vista di Posta in arrivo» con i dati della ricetta
    Quando eseguo «Scegliere la vista di Posta in arrivo» nella condizione indicata dalla variante VAR-042
    Allora Il filtro c’è solo in Posta in arrivo; «Da fare» raggruppa i messaggi per scadenza.

  # docs/ux-flows/flussi/posta-viste.md · Varianti e casi limite
  @ux
  Scenario: VAR-043 UX-014 · Il filtro restringe i messaggi già caricati: con «Mostra altri messaggi» se ne caricano…
    Dato lo stato iniziale ripristinato di UX-014 «Scegliere la vista di Posta in arrivo» con i dati della ricetta
    Quando eseguo «Scegliere la vista di Posta in arrivo» nella condizione indicata dalla variante VAR-043
    Allora Il filtro restringe i messaggi già caricati: con «Mostra altri messaggi» se ne caricano altri, e vale anche per quelli.

  # docs/ux-flows/flussi/posta-viste.md · Varianti e casi limite
  @ux
  Scenario: VAR-044 UX-014 · Un messaggio fissato resta al posto della sua data, con la puntina accesa; il filtro rapido…
    Dato lo stato iniziale ripristinato di UX-014 «Scegliere la vista di Posta in arrivo» con i dati della ricetta
    Quando eseguo «Scegliere la vista di Posta in arrivo» nella condizione indicata dalla variante VAR-044
    Allora Un messaggio fissato resta al posto della sua data, con la puntina accesa; il filtro rapido «Fissati» della ricerca li raccoglie.

  # docs/ux-flows/flussi/posta-viste.md · Varianti e casi limite
  @ux
  Scenario: VAR-045 UX-014 · La scelta Email/Conversazioni resta salvata tra un avvio e l’altro
    Dato lo stato iniziale ripristinato di UX-014 «Scegliere la vista di Posta in arrivo» con i dati della ricetta
    Quando eseguo «Scegliere la vista di Posta in arrivo» nella condizione indicata dalla variante VAR-045
    Allora La scelta Email/Conversazioni resta salvata tra un avvio e l’altro. Vedi Aprire un messaggio di una conversazione per provare una riga con risposte.

  # docs/ux-flows/flussi/posta-leggere.md · Varianti e casi limite
  @ux
  Scenario: VAR-046 UX-015 · Tastiera: freccia su e freccia giù passano da un messaggio all’altro quando il fuoco è…
    Dato lo stato iniziale ripristinato di UX-015 «Leggere un messaggio» con i dati della ricetta
    Quando eseguo «Leggere un messaggio» nella condizione indicata dalla variante VAR-046
    Allora Tastiera: freccia su e freccia giù passano da un messaggio all’altro quando il fuoco è nell’elenco o nel pannello.

  # docs/ux-flows/flussi/posta-leggere.md · Varianti e casi limite
  @ux
  Scenario: VAR-047 UX-015 · «Copia l’oggetto» e «Copia ‹indirizzo›» scrivono negli appunti e lo confermano accanto al…
    Dato lo stato iniziale ripristinato di UX-015 «Leggere un messaggio» con i dati della ricetta
    Quando eseguo «Leggere un messaggio» nella condizione indicata dalla variante VAR-047
    Allora «Copia l’oggetto» e «Copia ‹indirizzo›» scrivono negli appunti e lo confermano accanto al pulsante.

  # docs/ux-flows/flussi/posta-leggere.md · Varianti e casi limite
  @ux
  Scenario: VAR-048 UX-015 · Le immagini remote aspettano «Carica immagini», che vale per quel messaggio finché resta aperto
    Dato lo stato iniziale ripristinato di UX-015 «Leggere un messaggio» con i dati della ricetta
    Quando eseguo «Leggere un messaggio» nella condizione indicata dalla variante VAR-048
    Allora Le immagini remote aspettano «Carica immagini», che vale per quel messaggio finché resta aperto. Con «Blocca immagini remote» spento si caricano all’apertura. Quelle contenute nel messaggio compaiono al loro posto un momento dopo il testo.

  # docs/ux-flows/flussi/posta-leggere.md · Varianti e casi limite
  @ux
  Scenario: VAR-049 UX-015 · Un messaggio la cui impaginazione bloccherebbe la finestra si legge come testo, sotto la…
    Dato lo stato iniziale ripristinato di UX-015 «Leggere un messaggio» con i dati della ricetta
    Quando eseguo «Leggere un messaggio» nella condizione indicata dalla variante VAR-049
    Allora Un messaggio la cui impaginazione bloccherebbe la finestra si legge come testo, sotto la nota «Solo il testo».

  # docs/ux-flows/flussi/posta-leggere.md · Varianti e casi limite
  @ux
  Scenario: VAR-050 UX-015 · Senza rete un messaggio che non è ancora su questo computer non si può leggere: al suo posto…
    Dato lo stato iniziale ripristinato di UX-015 «Leggere un messaggio» con i dati della ricetta
    Quando eseguo «Leggere un messaggio» nella condizione indicata dalla variante VAR-050
    Allora Senza rete un messaggio che non è ancora su questo computer non si può leggere: al suo posto il pannello dice «Connettiti per leggere il messaggio», con «Riprova». La sua riga resta selezionata e non letta, e le frecce ripartono da lì. I messaggi già scaricati, per esempio con «Tieni tutta la posta offline», si aprono con la loro grafica e le immagini che contengono. Un altro errore di lettura si legge nello stesso posto.

  # docs/ux-flows/flussi/posta-leggere.md · Varianti e casi limite
  @ux
  Scenario: VAR-051 UX-015 · A finestra stretta l’elenco e il pannello non stanno affiancati: il messaggio prende tutta…
    Dato lo stato iniziale ripristinato di UX-015 «Leggere un messaggio» con i dati della ricetta
    Quando eseguo «Leggere un messaggio» nella condizione indicata dalla variante VAR-051
    Allora A finestra stretta l’elenco e il pannello non stanno affiancati: il messaggio prende tutta la pagina e «Torna ai messaggi» riporta all’elenco.

  # docs/ux-flows/flussi/posta-completare-archiviare.md · Varianti e casi limite
  @ux
  Scenario: VAR-052 UX-016 · Tastiera, con «Scorciatoie a un tasto» attive: `E` archivia il messaggio aperto
    Dato lo stato iniziale ripristinato di UX-016 «Completare, archiviare o cestinare un messaggio» con i dati della ricetta
    Quando eseguo «Completare, archiviare o cestinare un messaggio» nella condizione indicata dalla variante VAR-052
    Allora Tastiera, con «Scorciatoie a un tasto» attive: `E` archivia il messaggio aperto. In Inviati e in Archivio «Archivia» è spento, tranne per un messaggio scritto a sé stessi che è ancora in Posta in arrivo.

  # docs/ux-flows/flussi/posta-completare-archiviare.md · Varianti e casi limite
  @ux
  Scenario: VAR-053 UX-016 · In Posta in arrivo «Completa messaggio» e «Fissa messaggio» compaiono al passaggio del…
    Dato lo stato iniziale ripristinato di UX-016 «Completare, archiviare o cestinare un messaggio» con i dati della ricetta
    Quando eseguo «Completare, archiviare o cestinare un messaggio» nella condizione indicata dalla variante VAR-053
    Allora In Posta in arrivo «Completa messaggio» e «Fissa messaggio» compaiono al passaggio del puntatore o con il focus da tastiera. La sola selezione lascia libero lo spazio. Su touch restano visibili. Durante la ricerca o la selezione multipla manca «Completa messaggio».

  # docs/ux-flows/flussi/posta-completare-archiviare.md · Varianti e casi limite
  @ux
  Scenario: VAR-054 UX-016 · Il tempo per annullare si sceglie in Impostazioni → Generali → «Tempo per annullare»
    Dato lo stato iniziale ripristinato di UX-016 «Completare, archiviare o cestinare un messaggio» con i dati della ricetta
    Quando eseguo «Completare, archiviare o cestinare un messaggio» nella condizione indicata dalla variante VAR-054
    Allora Il tempo per annullare si sceglie in Impostazioni → Generali → «Tempo per annullare».

  # docs/ux-flows/flussi/posta-completare-archiviare.md · Varianti e casi limite
  @ux
  Scenario: VAR-055 UX-016 · Più azioni vicine stanno in una pila, un avviso per tipo di azione, la più recente davanti
    Dato lo stato iniziale ripristinato di UX-016 «Completare, archiviare o cestinare un messaggio» con i dati della ricetta
    Quando eseguo «Completare, archiviare o cestinare un messaggio» nella condizione indicata dalla variante VAR-055
    Allora Più azioni vicine stanno in una pila, un avviso per tipo di azione, la più recente davanti. La pila si apre verso l’alto al passaggio del puntatore, con Tab o premendo il numero degli avvisi dietro. La croce chiude l’avviso e lascia l’azione: fino alla scadenza la annulla ancora `Ctrl+Z`. Ciò che non è riuscito sta in cima alla pagina, in ogni sezione, finché non si chiude: due o più conferme non riuscite sono un solo avviso «n azioni non confermate», e «Ignora tutte» le toglie tutte.

  # docs/ux-flows/flussi/posta-completare-archiviare.md · Varianti e casi limite
  @ux
  Scenario: VAR-056 UX-016 · Ciò che aspetta la connessione sta anch’esso in cima alla pagina: un solo avviso dice il…
    Dato lo stato iniziale ripristinato di UX-016 «Completare, archiviare o cestinare un messaggio» con i dati della ricetta
    Quando eseguo «Completare, archiviare o cestinare un messaggio» nella condizione indicata dalla variante VAR-056
    Allora Ciò che aspetta la connessione sta anch’esso in cima alla pagina: un solo avviso dice il motivo e i secondi al prossimo tentativo, con «Rinuncia» accanto a ogni azione. Un errore definitivo offre «Ignora l’azione non riuscita». Ignorare l’avviso non ripete l’azione.

  # docs/ux-flows/flussi/posta-completare-archiviare.md · Varianti e casi limite
  @ux
  Scenario: VAR-057 UX-016 · Se il messaggio appartiene a una cartella diversa da Posta in arrivo ha in più, in «Altre…
    Dato lo stato iniziale ripristinato di UX-016 «Completare, archiviare o cestinare un messaggio» con i dati della ricetta
    Quando eseguo «Completare, archiviare o cestinare un messaggio» nella condizione indicata dalla variante VAR-057
    Allora Se il messaggio appartiene a una cartella diversa da Posta in arrivo ha in più, in «Altre azioni sul messaggio», la voce «Sposta in Posta in arrivo».

  # docs/ux-flows/flussi/posta-fissare-non-letto.md · Varianti e casi limite
  @ux
  Scenario: VAR-058 UX-017 · «Fissa messaggio» è anche nella barra del pannello di lettura
    Dato lo stato iniziale ripristinato di UX-017 «Fissare un messaggio e segnarlo come non letto» con i dati della ricetta
    Quando eseguo «Fissare un messaggio e segnarlo come non letto» nella condizione indicata dalla variante VAR-058
    Allora «Fissa messaggio» è anche nella barra del pannello di lettura.

  # docs/ux-flows/flussi/posta-fissare-non-letto.md · Varianti e casi limite
  @ux
  Scenario: VAR-059 UX-017 · Usa «Annulla» nell’avviso
    Dato lo stato iniziale ripristinato di UX-017 «Fissare un messaggio e segnarlo come non letto» con i dati della ricetta
    Quando eseguo «Fissare un messaggio e segnarlo come non letto» nella condizione indicata dalla variante VAR-059
    Allora Usa «Annulla» nell’avviso. Per togliere la puntina c’è anche «Rimuovi fissaggio dal messaggio». Ripetere «Segna il messaggio come non letto» non lo segna come letto. Nel menu della riga scegli «Segna come letto».

  # docs/ux-flows/flussi/posta-posticipare.md · Varianti e casi limite
  @ux
  Scenario: VAR-060 UX-018 · «Posticipa a domani» e «Aspetto una risposta» in cima al menu sono le scelte a un clic,…
    Dato lo stato iniziale ripristinato di UX-018 «Posticipare, dare una scadenza, aspettare una risposta» con i dati della ricetta
    Quando eseguo «Posticipare, dare una scadenza, aspettare una risposta» nella condizione indicata dalla variante VAR-060
    Allora «Posticipa a domani» e «Aspetto una risposta» in cima al menu sono le scelte a un clic, senza sottomenu.

  # docs/ux-flows/flussi/posta-posticipare.md · Varianti e casi limite
  @ux
  Scenario: VAR-061 UX-018 · Su un messaggio già posticipato il menu offre «Annulla posticipo»; con una scadenza «Togli…
    Dato lo stato iniziale ripristinato di UX-018 «Posticipare, dare una scadenza, aspettare una risposta» con i dati della ricetta
    Quando eseguo «Posticipare, dare una scadenza, aspettare una risposta» nella condizione indicata dalla variante VAR-061
    Allora Su un messaggio già posticipato il menu offre «Annulla posticipo»; con una scadenza «Togli la scadenza»; in attesa «Non aspetto più una risposta».

  # docs/ux-flows/flussi/posta-posticipare.md · Varianti e casi limite
  @ux
  Scenario: VAR-062 UX-018 · «Metti da parte» è una voce con la spunta: mette il messaggio in Da fare, nel gruppo «Un…
    Dato lo stato iniziale ripristinato di UX-018 «Posticipare, dare una scadenza, aspettare una risposta» con i dati della ricetta
    Quando eseguo «Posticipare, dare una scadenza, aspettare una risposta» nella condizione indicata dalla variante VAR-062
    Allora «Metti da parte» è una voce con la spunta: mette il messaggio in Da fare, nel gruppo «Un giorno», senza una data; in Posta in arrivo resta dov’era.

  # docs/ux-flows/flussi/posta-posticipare.md · Varianti e casi limite
  @ux
  Scenario: VAR-063 UX-018 · Gli orari proposti seguono il fuso e il formato scelti in Impostazioni → Generali
    Dato lo stato iniziale ripristinato di UX-018 «Posticipare, dare una scadenza, aspettare una risposta» con i dati della ricetta
    Quando eseguo «Posticipare, dare una scadenza, aspettare una risposta» nella condizione indicata dalla variante VAR-063
    Allora Gli orari proposti seguono il fuso e il formato scelti in Impostazioni → Generali.

  # docs/ux-flows/flussi/posta-selezione-multipla.md · Varianti e casi limite
  @ux
  Scenario: VAR-064 UX-019 · Ogni clic su una casella spunta o toglie solo quella riga; per prenderle tutte c’è…
    Dato lo stato iniziale ripristinato di UX-019 «Agire su più messaggi insieme» con i dati della ricetta
    Quando eseguo «Agire su più messaggi insieme» nella condizione indicata dalla variante VAR-064
    Allora Ogni clic su una casella spunta o toglie solo quella riga; per prenderle tutte c’è «Seleziona i messaggi caricati».

  # docs/ux-flows/flussi/posta-selezione-multipla.md · Varianti e casi limite
  @ux
  Scenario: VAR-065 UX-019 · «Seleziona i messaggi caricati» prende tutte le righe caricate; in «Da fare» include anche…
    Dato lo stato iniziale ripristinato di UX-019 «Agire su più messaggi insieme» con i dati della ricetta
    Quando eseguo «Agire su più messaggi insieme» nella condizione indicata dalla variante VAR-065
    Allora «Seleziona i messaggi caricati» prende tutte le righe caricate; in «Da fare» include anche quelle di un gruppo chiuso, e la barra dice quante sono. Controlla il totale prima di agire. In «Conversazioni» l’azione riguarda tutti i messaggi della riga presenti nella vista. La barra distingue righe ed email.

  # docs/ux-flows/flussi/posta-selezione-multipla.md · Varianti e casi limite
  @ux
  Scenario: VAR-066 UX-019 · Tasto destro su una riga spuntata: il menu agisce su tutte le righe selezionate (vedi Menu…
    Dato lo stato iniziale ripristinato di UX-019 «Agire su più messaggi insieme» con i dati della ricetta
    Quando eseguo «Agire su più messaggi insieme» nella condizione indicata dalla variante VAR-066
    Allora Tasto destro su una riga spuntata: il menu agisce su tutte le righe selezionate (vedi Menu del tasto destro).

  # docs/ux-flows/flussi/posta-selezione-multipla.md · Varianti e casi limite
  @ux
  Scenario: VAR-067 UX-019 · Cambiare cartella, account o ricerca svuota la selezione
    Dato lo stato iniziale ripristinato di UX-019 «Agire su più messaggi insieme» con i dati della ricetta
    Quando eseguo «Agire su più messaggi insieme» nella condizione indicata dalla variante VAR-067
    Allora Cambiare cartella, account o ricerca svuota la selezione.

  # docs/ux-flows/flussi/posta-selezione-gruppi.md · Varianti e casi limite
  @ux
  Scenario: VAR-068 UX-020 · Ripetere chiudendo entrambi i gruppi, poi cambiare cartella
    Dato lo stato iniziale ripristinato di UX-020 «Controllare la selezione nei gruppi chiusi» con i dati della ricetta
    Quando eseguo «Controllare la selezione nei gruppi chiusi» nella condizione indicata dalla variante VAR-068
    Allora Ripetere chiudendo entrambi i gruppi, poi cambiare cartella. Nessuna spunta deve passare nella cartella di arrivo.

  # docs/ux-flows/flussi/posta-menu-riga.md · Varianti e casi limite
  @ux
  Scenario: VAR-069 UX-021 · Le voci, in ordine: Rispondi, Rispondi a tutti, Inoltra · Archivia, Sposta nel cestino,…
    Dato lo stato iniziale ripristinato di UX-021 «Usare il menu del tasto destro su una riga» con i dati della ricetta
    Quando eseguo «Usare il menu del tasto destro su una riga» nella condizione indicata dalla variante VAR-069
    Allora Le voci, in ordine: Rispondi, Rispondi a tutti, Inoltra · Archivia, Sposta nel cestino, Completa, Posticipa a domani · Segna come letto e/o Segna come non letto · Fissa o Rimuovi fissaggio · Sposta in Posta in arrivo (solo fuori da Posta in arrivo) · Crea regola (solo per un messaggio ricevuto) e Mostra originale.

  # docs/ux-flows/flussi/posta-menu-riga.md · Varianti e casi limite
  @ux
  Scenario: VAR-070 UX-021 · «Crea regola» apre l’editor con la casella e il mittente del messaggio
    Dato lo stato iniziale ripristinato di UX-021 «Usare il menu del tasto destro su una riga» con i dati della ricetta
    Quando eseguo «Usare il menu del tasto destro su una riga» nella condizione indicata dalla variante VAR-070
    Allora «Crea regola» apre l’editor con la casella e il mittente del messaggio. «Anteprima» mostra che cosa cambierebbe, «Salva regola» vale per la posta che arriva e «Applica ai messaggi in anteprima» per quella precedente, dopo una conferma. Le regole si gestiscono in Impostazioni → Posta → Regole.

  # docs/ux-flows/flussi/posta-menu-riga.md · Varianti e casi limite
  @ux
  Scenario: VAR-071 UX-021 · Con più righe spuntate il menu di una di quelle righe agisce su tutte e omette le risposte
    Dato lo stato iniziale ripristinato di UX-021 «Usare il menu del tasto destro su una riga» con i dati della ricetta
    Quando eseguo «Usare il menu del tasto destro su una riga» nella condizione indicata dalla variante VAR-071
    Allora Con più righe spuntate il menu di una di quelle righe agisce su tutte e omette le risposte. Su una riga non spuntata agisce soltanto su quella.

  # docs/ux-flows/flussi/posta-menu-riga.md · Varianti e casi limite
  @ux
  Scenario: VAR-072 UX-021 · Mentre un messaggio aspetta il backend le voci che lo cambiano sono spente
    Dato lo stato iniziale ripristinato di UX-021 «Usare il menu del tasto destro su una riga» con i dati della ricetta
    Quando eseguo «Usare il menu del tasto destro su una riga» nella condizione indicata dalla variante VAR-072
    Allora Mentre un messaggio aspetta il backend le voci che lo cambiano sono spente.

  # docs/ux-flows/flussi/posta-menu-riga.md · Varianti e casi limite
  @ux
  Scenario: VAR-073 UX-021 · Le voci chieste al menu restano in `window.__previewRowMenu.calls`: un agente le legge da lì…
    Dato lo stato iniziale ripristinato di UX-021 «Usare il menu del tasto destro su una riga» con i dati della ricetta
    Quando eseguo «Usare il menu del tasto destro su una riga» nella condizione indicata dalla variante VAR-073
    Allora Le voci chieste al menu restano in `window.__previewRowMenu.calls`: un agente le legge da lì per controllarle.

  # docs/ux-flows/flussi/posta-menu-riga.md · Nell’app installata
  @windows @apart
  Scenario: NAT-005 UX-021 · Il menu è un menu di Windows (`desktop/src-tauri/src/row_menu.rs`), sotto il puntatore:…
    Dato lo stato iniziale ripristinato di UX-021 «Usare il menu del tasto destro su una riga» nel programma installato
    Quando eseguo «Usare il menu del tasto destro su una riga» nella condizione indicata dalla variante NAT-005
    Allora Il menu è un menu di Windows (`desktop/src-tauri/src/row_menu.rs`), sotto il puntatore: nell’anteprima non c’è niente da fotografare.

  # docs/ux-flows/flussi/posta-allegati.md · Varianti e casi limite
  @ux
  Scenario: VAR-074 UX-022 · Testo, immagini e PDF si vedono nel pannello; i documenti di Office passano dai motori…
    Dato lo stato iniziale ripristinato di UX-022 «Aprire e salvare un allegato» con i dati della ricetta
    Quando eseguo «Aprire e salvare un allegato» nella condizione indicata dalla variante VAR-074
    Allora Testo, immagini e PDF si vedono nel pannello; i documenti di Office passano dai motori ArtCraft; un’email allegata (.eml) si apre come messaggio.

  # docs/ux-flows/flussi/posta-allegati.md · Varianti e casi limite
  @ux
  Scenario: VAR-075 UX-022 · Un allegato troppo grande o di tipo sconosciuto mostra solo i suoi dati e il salvataggio
    Dato lo stato iniziale ripristinato di UX-022 «Aprire e salvare un allegato» con i dati della ricetta
    Quando eseguo «Aprire e salvare un allegato» nella condizione indicata dalla variante VAR-075
    Allora Un allegato troppo grande o di tipo sconosciuto mostra solo i suoi dati e il salvataggio.

  # docs/ux-flows/flussi/posta-allegati.md · Varianti e casi limite
  @ux
  Scenario: VAR-076 UX-022 · Un allegato vuoto, di 0 byte, dice «Il file è vuoto.» e si salva com’è
    Dato lo stato iniziale ripristinato di UX-022 «Aprire e salvare un allegato» con i dati della ricetta
    Quando eseguo «Aprire e salvare un allegato» nella condizione indicata dalla variante VAR-076
    Allora Un allegato vuoto, di 0 byte, dice «Il file è vuoto.» e si salva com’è.

  # docs/ux-flows/flussi/posta-allegati.md · Varianti e casi limite
  @ux
  Scenario: VAR-077 UX-022 · Nell’app, dopo il salvataggio, i comandi disponibili dipendono dal file e dai permessi di…
    Dato lo stato iniziale ripristinato di UX-022 «Aprire e salvare un allegato» con i dati della ricetta
    Quando eseguo «Aprire e salvare un allegato» nella condizione indicata dalla variante VAR-077
    Allora Nell’app, dopo il salvataggio, i comandi disponibili dipendono dal file e dai permessi di apertura.

  # docs/ux-flows/flussi/posta-allegati.md · Nell’app installata
  @windows @apart
  Scenario: NAT-006 UX-022 · Il salvataggio degli allegati richiede l’app installata
    Dato lo stato iniziale ripristinato di UX-022 «Aprire e salvare un allegato» nel programma installato
    Quando eseguo «Aprire e salvare un allegato» nella condizione indicata dalla variante NAT-006
    Allora Il salvataggio degli allegati richiede l’app installata. L’anteprima mostra il pulsante ma non gestisce `att_save`. Il download di .eml e .mbox è un’operazione diversa.

  # docs/ux-flows/flussi/posta-riassunto.md · Varianti e casi limite
  @ux
  Scenario: VAR-078 UX-023 · Nell’anteprima `summarize_mail` estrae la seconda e la terza riga non vuota del testo
    Dato lo stato iniziale ripristinato di UX-023 «Riassumere un messaggio con l’IA» con i dati della ricetta
    Quando eseguo «Riassumere un messaggio con l’IA» nella condizione indicata dalla variante VAR-078
    Allora Nell’anteprima `summarize_mail` estrae la seconda e la terza riga non vuota del testo. Non interroga il provider.

  # docs/ux-flows/flussi/posta-riassunto.md · Varianti e casi limite
  @ux
  Scenario: VAR-079 UX-023 · Se il provider chiede un consenso o una chiave che manca, l’errore rimanda alle impostazioni
    Dato lo stato iniziale ripristinato di UX-023 «Riassumere un messaggio con l’IA» con i dati della ricetta
    Quando eseguo «Riassumere un messaggio con l’IA» nella condizione indicata dalla variante VAR-079
    Allora Se il provider chiede un consenso o una chiave che manca, l’errore rimanda alle impostazioni.

  # docs/ux-flows/flussi/posta-riassunto.md · Varianti e casi limite
  @ux
  Scenario: VAR-080 UX-023 · Se per l’account sono accesi i «Riassunti delle conversazioni», sopra il testo c’è anche…
    Dato lo stato iniziale ripristinato di UX-023 «Riassumere un messaggio con l’IA» con i dati della ricetta
    Quando eseguo «Riassumere un messaggio con l’IA» nella condizione indicata dalla variante VAR-080
    Allora Se per l’account sono accesi i «Riassunti delle conversazioni», sopra il testo c’è anche «Riassunto della conversazione», chiuso. Ogni riga apre le email da cui viene.

  # docs/ux-flows/flussi/posta-stampa-esporta.md · Varianti e casi limite
  @ux
  Scenario: VAR-081 UX-024 · «Stampa / Salva PDF» apre la finestra di stampa del sistema: da lì si sceglie la stampante o…
    Dato lo stato iniziale ripristinato di UX-024 «Stampare ed esportare un messaggio» con i dati della ricetta
    Quando eseguo «Stampare ed esportare un messaggio» nella condizione indicata dalla variante VAR-081
    Allora «Stampa / Salva PDF» apre la finestra di stampa del sistema: da lì si sceglie la stampante o «Salva come PDF».

  # docs/ux-flows/flussi/posta-stampa-esporta.md · Varianti e casi limite
  @ux
  Scenario: VAR-082 UX-024 · «Stampa conversazione», quando disponibile, apre l’anteprima con i messaggi della conversazione
    Dato lo stato iniziale ripristinato di UX-024 «Stampare ed esportare un messaggio» con i dati della ricetta
    Quando eseguo «Stampare ed esportare un messaggio» nella condizione indicata dalla variante VAR-082
    Allora «Stampa conversazione», quando disponibile, apre l’anteprima con i messaggi della conversazione. La paginazione dipende anche dalla lunghezza del testo.

  # docs/ux-flows/flussi/posta-stampa-esporta.md · Varianti e casi limite
  @ux
  Scenario: VAR-083 UX-024 · «Mostra originale» apre intestazioni e sorgente come testo, con ricerca, scelta tra busta…
    Dato lo stato iniziale ripristinato di UX-024 «Stampare ed esportare un messaggio» con i dati della ricetta
    Quando eseguo «Stampare ed esportare un messaggio» nella condizione indicata dalla variante VAR-083
    Allora «Mostra originale» apre intestazioni e sorgente come testo, con ricerca, scelta tra busta PEC e messaggi contenuti e «Scarica originale .eml».

  # docs/ux-flows/flussi/posta-stampa-esporta.md · Varianti e casi limite
  @ux
  Scenario: VAR-084 UX-024 · «Scarica .eml» salva il messaggio originale; dalla selezione multipla «Scarica .mbox» ne…
    Dato lo stato iniziale ripristinato di UX-024 «Stampare ed esportare un messaggio» con i dati della ricetta
    Quando eseguo «Stampare ed esportare un messaggio» nella condizione indicata dalla variante VAR-084
    Allora «Scarica .eml» salva il messaggio originale; dalla selezione multipla «Scarica .mbox» ne salva più d’uno in un file.

  # docs/ux-flows/flussi/posta-stampa-esporta.md · Varianti e casi limite
  @ux
  Scenario: VAR-085 UX-024 · Mentre un’esportazione è in corso le voci di stampa ed esportazione sono spente
    Dato lo stato iniziale ripristinato di UX-024 «Stampare ed esportare un messaggio» con i dati della ricetta
    Quando eseguo «Stampare ed esportare un messaggio» nella condizione indicata dalla variante VAR-085
    Allora Mentre un’esportazione è in corso le voci di stampa ed esportazione sono spente.

  # docs/ux-flows/flussi/posta-stampa-esporta.md · Nell’app installata
  @windows @apart
  Scenario: NAT-007 UX-024 · Il salvataggio di .eml e .mbox passa dalla finestra «Salva con nome» di Windows;…
    Dato lo stato iniziale ripristinato di UX-024 «Stampare ed esportare un messaggio» nel programma installato
    Quando eseguo «Stampare ed esportare un messaggio» nella condizione indicata dalla variante NAT-007
    Allora Il salvataggio di .eml e .mbox passa dalla finestra «Salva con nome» di Windows; nell’anteprima il browser scarica il file.

  # docs/ux-flows/flussi/posta-sincronizzare.md · Varianti e casi limite
  @ux
  Scenario: VAR-086 UX-025 · Palette dei comandi: «Sincronizza posta» (assente mentre una sincronizzazione è in corso,…
    Dato lo stato iniziale ripristinato di UX-025 «Sincronizzare la posta» con i dati della ricetta
    Quando eseguo «Sincronizzare la posta» nella condizione indicata dalla variante VAR-086
    Allora Palette dei comandi: «Sincronizza posta» (assente mentre una sincronizzazione è in corso, come è spento il pulsante della barra del titolo).

  # docs/ux-flows/flussi/posta-sincronizzare.md · Varianti e casi limite
  @ux
  Scenario: VAR-087 UX-025 · Se fallisce: un solo avviso, con ogni casella e il suo motivo (uno comune a più caselle si…
    Dato lo stato iniziale ripristinato di UX-025 «Sincronizzare la posta» con i dati della ricetta
    Quando eseguo «Sincronizzare la posta» nella condizione indicata dalla variante VAR-087
    Allora Se fallisce: un solo avviso, con ogni casella e il suo motivo (uno comune a più caselle si legge una volta, dopo i loro indirizzi), la striscia di stato sotto la barra del titolo con «Riprova» e la cronologia per consultare i dettagli disponibili. Quando manca la connessione l’avviso va via da solo dopo dieci secondi; la striscia resta.

  # docs/ux-flows/flussi/posta-conversazione.md · Varianti e casi limite
  @ux
  Scenario: VAR-088 UX-026 · Con il fuoco sulla conversazione, freccia destra e freccia sinistra aprono e chiudono le…
    Dato lo stato iniziale ripristinato di UX-026 «Aprire un messaggio di una conversazione» con i dati della ricetta
    Quando eseguo «Aprire un messaggio di una conversazione» nella condizione indicata dalla variante VAR-088
    Allora Con il fuoco sulla conversazione, freccia destra e freccia sinistra aprono e chiudono le risposte. La ricerca presenta i risultati senza questo albero.

  # docs/ux-flows/flussi/cerca-posta.md · Varianti e casi limite
  @ux
  Scenario: VAR-089 UX-027 · Tastiera: Ctrl+K porta il fuoco nel campo
    Dato lo stato iniziale ripristinato di UX-027 «Cercare nella posta» con i dati della ricetta
    Quando eseguo «Cercare nella posta» nella condizione indicata dalla variante VAR-089
    Allora Tastiera: Ctrl+K porta il fuoco nel campo. Il primo Esc chiude il pannello, il secondo svuota il campo.

  # docs/ux-flows/flussi/cerca-posta.md · Varianti e casi limite
  @ux
  Scenario: VAR-090 UX-027 · Palette dei comandi: «Cerca nella posta»
    Dato lo stato iniziale ripristinato di UX-027 «Cercare nella posta» con i dati della ricetta
    Quando eseguo «Cercare nella posta» nella condizione indicata dalla variante VAR-090
    Allora Palette dei comandi: «Cerca nella posta».

  # docs/ux-flows/flussi/cerca-posta.md · Varianti e casi limite
  @ux
  Scenario: VAR-091 UX-027 · La ricerca vale per l’account scelto nella barra laterale; con «Tutti gli account» cerca in…
    Dato lo stato iniziale ripristinato di UX-027 «Cercare nella posta» con i dati della ricetta
    Quando eseguo «Cercare nella posta» nella condizione indicata dalla variante VAR-091
    Allora La ricerca vale per l’account scelto nella barra laterale; con «Tutti gli account» cerca in tutte le caselle.

  # docs/ux-flows/flussi/cerca-posta.md · Varianti e casi limite
  @ux
  Scenario: VAR-092 UX-027 · Il campo accetta operatori (`from:`, `has:attachment`, `before:`…): il pannello li mostra…
    Dato lo stato iniziale ripristinato di UX-027 «Cercare nella posta» con i dati della ricetta
    Quando eseguo «Cercare nella posta» nella condizione indicata dalla variante VAR-092
    Allora Il campo accetta operatori (`from:`, `has:attachment`, `before:`…): il pannello li mostra sotto «Mostra operatori». Una ricerca scritta male mostra «Correggi la ricerca» con «Cerca come testo».

  # docs/ux-flows/flussi/cerca-posta.md · Varianti e casi limite
  @ux
  Scenario: VAR-093 UX-027 · «Salva ricerca», in fondo al pannello, conserva la ricerca mostrata nella barra laterale con…
    Dato lo stato iniziale ripristinato di UX-027 «Cercare nella posta» con i dati della ricetta
    Quando eseguo «Cercare nella posta» nella condizione indicata dalla variante VAR-093
    Allora «Salva ricerca», in fondo al pannello, conserva la ricerca mostrata nella barra laterale con caselle, periodo e ordine. Il tasto destro sulla riga permette di modificarla, spostarla o eliminarla.

  # docs/ux-flows/flussi/cerca-posta.md · Varianti e casi limite
  @ux
  Scenario: VAR-094 UX-027 · Fuori dalla posta, Ctrl+K richiama la ricerca della posta
    Dato lo stato iniziale ripristinato di UX-027 «Cercare nella posta» con i dati della ricetta
    Quando eseguo «Cercare nella posta» nella condizione indicata dalla variante VAR-094
    Allora Fuori dalla posta, Ctrl+K richiama la ricerca della posta. Il campo «Cerca nei contatti» della Rubrica serve invece a cercare persone.

  # docs/ux-flows/flussi/cerca-filtri.md · Varianti e casi limite
  @ux
  Scenario: VAR-095 UX-028 · I filtri rapidi sono: Non letti, Con allegato, Oggi, Ultimi 7 giorni, Fissati, Da fare
    Dato lo stato iniziale ripristinato di UX-028 «Filtrare la ricerca» con i dati della ricetta
    Quando eseguo «Filtrare la ricerca» nella condizione indicata dalla variante VAR-095
    Allora I filtri rapidi sono: Non letti, Con allegato, Oggi, Ultimi 7 giorni, Fissati, Da fare.

  # docs/ux-flows/flussi/cerca-filtri.md · Varianti e casi limite
  @ux
  Scenario: VAR-096 UX-028 · «Altri filtri» aggiunge oggetto, testo, Cc, account, etichetta e categoria
    Dato lo stato iniziale ripristinato di UX-028 «Filtrare la ricerca» con i dati della ricetta
    Quando eseguo «Filtrare la ricerca» nella condizione indicata dalla variante VAR-096
    Allora «Altri filtri» aggiunge oggetto, testo, Cc, account, etichetta e categoria. «Azzera» svuota i criteri del modulo e lascia invariato l’ordinamento. Conferma con «Applica».

  # docs/ux-flows/flussi/cerca-filtri.md · Varianti e casi limite
  @ux
  Scenario: VAR-097 UX-028 · Dopo una proposta scelta in «Non la trovo», sopra i risultati compare «Annulla modifica»,…
    Dato lo stato iniziale ripristinato di UX-028 «Filtrare la ricerca» con i dati della ricetta
    Quando eseguo «Filtrare la ricerca» nella condizione indicata dalla variante VAR-097
    Allora Dopo una proposta scelta in «Non la trovo», sopra i risultati compare «Annulla modifica», che rimette la ricerca di prima.

  # docs/ux-flows/flussi/cerca-filtri.md · Varianti e casi limite
  @ux
  Scenario: VAR-098 UX-028 · Tastiera: freccia giù dal campo porta il fuoco nel pannello
    Dato lo stato iniziale ripristinato di UX-028 «Filtrare la ricerca» con i dati della ricetta
    Quando eseguo «Filtrare la ricerca» nella condizione indicata dalla variante VAR-098
    Allora Tastiera: freccia giù dal campo porta il fuoco nel pannello.

  # docs/ux-flows/flussi/cerca-non-trovo.md · Varianti e casi limite
  @ux
  Scenario: VAR-099 UX-029 · Se la copertura è incompleta o non verificata compare «Parziali» (nome accessibile…
    Dato lo stato iniziale ripristinato di UX-029 «Allargare una ricerca che non trova» con i dati della ricetta
    Quando eseguo «Allargare una ricerca che non trova» nella condizione indicata dalla variante VAR-099
    Allora Se la copertura è incompleta o non verificata compare «Parziali» (nome accessibile «Risultati parziali»). «Cerca sul server» appare solo se la ricerca remota è disponibile. Vedi Risultati parziali.

  # docs/ux-flows/flussi/cerca-non-trovo.md · Varianti e casi limite
  @ux
  Scenario: VAR-100 UX-029 · Se cerchi per allegato, nome o tipo di file, «Parziali» compare anche finché Qamille non ha…
    Dato lo stato iniziale ripristinato di UX-029 «Allargare una ricerca che non trova» con i dati della ricetta
    Quando eseguo «Allargare una ricerca che non trova» nella condizione indicata dalla variante VAR-100
    Allora Se cerchi per allegato, nome o tipo di file, «Parziali» compare anche finché Qamille non ha letto gli allegati di tutti i messaggi, e dice in quanti mancano: «Allegati ancora da leggere in 12 messaggi.»

  # docs/ux-flows/flussi/cerca-non-trovo.md · Varianti e casi limite
  @ux
  Scenario: VAR-101 UX-029 · Durante la ricerca sul server il riquadro offre «Annulla ricerca sul server»; se ce ne sono…
    Dato lo stato iniziale ripristinato di UX-029 «Allargare una ricerca che non trova» con i dati della ricetta
    Quando eseguo «Allargare una ricerca che non trova» nella condizione indicata dalla variante VAR-101
    Allora Durante la ricerca sul server il riquadro offre «Annulla ricerca sul server»; se ce ne sono altri, «Altri risultati dal server».

  # docs/ux-flows/flussi/scrivere-nuovo.md · Varianti e casi limite
  @ux
  Scenario: VAR-102 UX-031 · Tastiera, con «Scorciatoie a un tasto» attive: `N` apre un nuovo messaggio
    Dato lo stato iniziale ripristinato di UX-031 «Scrivere e inviare un nuovo messaggio» con i dati della ricetta
    Quando eseguo «Scrivere e inviare un nuovo messaggio» nella condizione indicata dalla variante VAR-102
    Allora Tastiera, con «Scorciatoie a un tasto» attive: `N` apre un nuovo messaggio. Palette dei comandi: «Nuovo messaggio».

  # docs/ux-flows/flussi/scrivere-nuovo.md · Varianti e casi limite
  @ux
  Scenario: VAR-103 UX-031 · «Cc» e «Ccn» aggiungono i loro campi
    Dato lo stato iniziale ripristinato di UX-031 «Scrivere e inviare un nuovo messaggio» con i dati della ricetta
    Quando eseguo «Scrivere e inviare un nuovo messaggio» nella condizione indicata dalla variante VAR-103
    Allora «Cc» e «Ccn» aggiungono i loro campi. «Da» sceglie la casella o un alias configurato in Impostazioni → Firme e alias.

  # docs/ux-flows/flussi/scrivere-nuovo.md · Varianti e casi limite
  @ux
  Scenario: VAR-104 UX-031 · «Annulla» nell’avviso riapre il compositore con il messaggio com’era
    Dato lo stato iniziale ripristinato di UX-031 «Scrivere e inviare un nuovo messaggio» con i dati della ricetta
    Quando eseguo «Scrivere e inviare un nuovo messaggio» nella condizione indicata dalla variante VAR-104
    Allora «Annulla» nell’avviso riapre il compositore con il messaggio com’era.

  # docs/ux-flows/flussi/scrivere-nuovo.md · Varianti e casi limite
  @ux
  Scenario: VAR-105 UX-031 · Un invio non riuscito resta in cima alla pagina, finché non lo chiudi, e in Cronologia delle…
    Dato lo stato iniziale ripristinato di UX-031 «Scrivere e inviare un nuovo messaggio» con i dati della ricetta
    Quando eseguo «Scrivere e inviare un nuovo messaggio» nella condizione indicata dalla variante VAR-105
    Allora Un invio non riuscito resta in cima alla pagina, finché non lo chiudi, e in Cronologia delle attività; la bozza non va persa.

  # docs/ux-flows/flussi/scrivere-nuovo.md · Varianti e casi limite
  @ux
  Scenario: VAR-106 UX-031 · Se la connessione non si apre, il messaggio aspetta in cima alla pagina, con i secondi al…
    Dato lo stato iniziale ripristinato di UX-031 «Scrivere e inviare un nuovo messaggio» con i dati della ricetta
    Quando eseguo «Scrivere e inviare un nuovo messaggio» nella condizione indicata dalla variante VAR-106
    Allora Se la connessione non si apre, il messaggio aspetta in cima alla pagina, con i secondi al prossimo tentativo, e parte da solo quando torna. «Rinuncia» lo ferma e la bozza torna in Bozze.

  # docs/ux-flows/flussi/scrivere-nuovo.md · Varianti e casi limite
  @ux
  Scenario: VAR-107 UX-031 · Un collegamento `mailto:` (dal sistema o da «Scrivi» nella Rubrica) apre il compositore già…
    Dato lo stato iniziale ripristinato di UX-031 «Scrivere e inviare un nuovo messaggio» con i dati della ricetta
    Quando eseguo «Scrivere e inviare un nuovo messaggio» nella condizione indicata dalla variante VAR-107
    Allora Un collegamento `mailto:` (dal sistema o da «Scrivi» nella Rubrica) apre il compositore già compilato.

  # docs/ux-flows/flussi/scrivere-nuovo.md · Varianti e casi limite
  @ux
  Scenario: VAR-108 UX-031 · La X normalmente nasconde la finestra
    Dato lo stato iniziale ripristinato di UX-031 «Scrivere e inviare un nuovo messaggio» con i dati della ricetta
    Quando eseguo «Scrivere e inviare un nuovo messaggio» nella condizione indicata dalla variante VAR-108
    Allora La X normalmente nasconde la finestra. «Esci» interrompe il conto alla rovescia e prova subito a inviare. Se non resta nulla in sospeso, Qamille esce senza chiedere conferma. Per fermare il messaggio premi Annulla prima di uscire.

  # docs/ux-flows/flussi/scrivere-rispondere.md · Varianti e casi limite
  @ux
  Scenario: VAR-109 UX-033 · Tastiera, con «Scorciatoie a un tasto» attive: `R` risponde al messaggio aperto
    Dato lo stato iniziale ripristinato di UX-033 «Rispondere e inoltrare» con i dati della ricetta
    Quando eseguo «Rispondere e inoltrare» nella condizione indicata dalla variante VAR-109
    Allora Tastiera, con «Scorciatoie a un tasto» attive: `R` risponde al messaggio aperto.

  # docs/ux-flows/flussi/scrivere-rispondere.md · Varianti e casi limite
  @ux
  Scenario: VAR-110 UX-033 · «Rispondi» usa gli indirizzi Reply-To, se presenti, altrimenti il mittente
    Dato lo stato iniziale ripristinato di UX-033 «Rispondere e inoltrare» con i dati della ricetta
    Quando eseguo «Rispondere e inoltrare» nella condizione indicata dalla variante VAR-110
    Allora «Rispondi» usa gli indirizzi Reply-To, se presenti, altrimenti il mittente. «Rispondi a tutti» aggiunge i destinatari e le copie eliminando doppioni e indirizzi propri. Se «A» resterebbe vuoto, ripristina gli indirizzi di risposta.

  # docs/ux-flows/flussi/scrivere-rispondere.md · Varianti e casi limite
  @ux
  Scenario: VAR-111 UX-033 · Le stesse tre voci sono nel menu del tasto destro della riga
    Dato lo stato iniziale ripristinato di UX-033 «Rispondere e inoltrare» con i dati della ricetta
    Quando eseguo «Rispondere e inoltrare» nella condizione indicata dalla variante VAR-111
    Allora Le stesse tre voci sono nel menu del tasto destro della riga.

  # docs/ux-flows/flussi/scrivere-rispondere.md · Varianti e casi limite
  @ux
  Scenario: VAR-112 UX-033 · In una conversazione ogni risposta ha i suoi pulsanti: si risponde a quel messaggio, non…
    Dato lo stato iniziale ripristinato di UX-033 «Rispondere e inoltrare» con i dati della ricetta
    Quando eseguo «Rispondere e inoltrare» nella condizione indicata dalla variante VAR-112
    Allora In una conversazione ogni risposta ha i suoi pulsanti: si risponde a quel messaggio, non all’ultimo.

  # docs/ux-flows/flussi/scrivere-bozze.md · Varianti e casi limite
  @ux
  Scenario: VAR-113 UX-034 · Con molte schede la striscia scorre: «Scorri le schede indietro» e «Scorri le schede in avanti»
    Dato lo stato iniziale ripristinato di UX-034 «Tenere più bozze aperte e riprenderle» con i dati della ricetta
    Quando eseguo «Tenere più bozze aperte e riprenderle» nella condizione indicata dalla variante VAR-113
    Allora Con molte schede la striscia scorre: «Scorri le schede indietro» e «Scorri le schede in avanti».

  # docs/ux-flows/flussi/scrivere-bozze.md · Varianti e casi limite
  @ux
  Scenario: VAR-114 UX-034 · Ogni scheda ha la sua X: «Salva e chiudi» seguito dall’oggetto
    Dato lo stato iniziale ripristinato di UX-034 «Tenere più bozze aperte e riprenderle» con i dati della ricetta
    Quando eseguo «Tenere più bozze aperte e riprenderle» nella condizione indicata dalla variante VAR-114
    Allora Ogni scheda ha la sua X: «Salva e chiudi» seguito dall’oggetto.

  # docs/ux-flows/flussi/scrivere-bozze.md · Varianti e casi limite
  @ux
  Scenario: VAR-115 UX-034 · Se la stessa bozza è stata cambiata altrove (un altro computer), il compositore offre «Salva…
    Dato lo stato iniziale ripristinato di UX-034 «Tenere più bozze aperte e riprenderle» con i dati della ricetta
    Quando eseguo «Tenere più bozze aperte e riprenderle» nella condizione indicata dalla variante VAR-115
    Allora Se la stessa bozza è stata cambiata altrove (un altro computer), il compositore offre «Salva modifiche come nuova bozza» o «Scarta solo le modifiche locali e chiudi».

  # docs/ux-flows/flussi/scrivere-bozze.md · Varianti e casi limite
  @ux
  Scenario: VAR-116 UX-034 · Un messaggio nuovo chiuso senza toccarlo non lascia una bozza
    Dato lo stato iniziale ripristinato di UX-034 «Tenere più bozze aperte e riprenderle» con i dati della ricetta
    Quando eseguo «Tenere più bozze aperte e riprenderle» nella condizione indicata dalla variante VAR-116
    Allora Un messaggio nuovo chiuso senza toccarlo non lascia una bozza.

  # docs/ux-flows/flussi/scrivere-bozze.md · Varianti e casi limite
  @ux
  Scenario: VAR-117 UX-034 · Con «Blocca immagini remote» acceso, le immagini esterne di una bozza iniziata altrove sono…
    Dato lo stato iniziale ripristinato di UX-034 «Tenere più bozze aperte e riprenderle» con i dati della ricetta
    Quando eseguo «Tenere più bozze aperte e riprenderle» nella condizione indicata dalla variante VAR-117
    Allora Con «Blocca immagini remote» acceso, le immagini esterne di una bozza iniziata altrove sono riquadri grigi finché premi «Carica immagini». Nel messaggio inviato restano.

  # docs/ux-flows/flussi/scrivere-bozze.md · Varianti e casi limite
  @ux
  Scenario: VAR-118 UX-034 · Senza bozze la pagina mostra «Ancora nessuna bozza» con «Nuovo messaggio»
    Dato lo stato iniziale ripristinato di UX-034 «Tenere più bozze aperte e riprenderle» con i dati della ricetta
    Quando eseguo «Tenere più bozze aperte e riprenderle» nella condizione indicata dalla variante VAR-118
    Allora Senza bozze la pagina mostra «Ancora nessuna bozza» con «Nuovo messaggio».

  # docs/ux-flows/flussi/scrivere-formato-allegati.md · Varianti e casi limite
  @ux
  Scenario: VAR-119 UX-035 · «Formato blocco» passa da Paragrafo a Titolo e Citazione; «Rimuovi formato» pulisce la selezione
    Dato lo stato iniziale ripristinato di UX-035 «Formattare, allegare e scegliere la firma» con i dati della ricetta
    Quando eseguo «Formattare, allegare e scegliere la firma» nella condizione indicata dalla variante VAR-119
    Allora «Formato blocco» passa da Paragrafo a Titolo e Citazione; «Rimuovi formato» pulisce la selezione.

  # docs/ux-flows/flussi/scrivere-formato-allegati.md · Varianti e casi limite
  @ux
  Scenario: VAR-120 UX-035 · Trascinando una riga spuntata si allegano tutte le email selezionate; durante il…
    Dato lo stato iniziale ripristinato di UX-035 «Formattare, allegare e scegliere la firma» con i dati della ricetta
    Quando eseguo «Formattare, allegare e scegliere la firma» nella condizione indicata dalla variante VAR-120
    Allora Trascinando una riga spuntata si allegano tutte le email selezionate; durante il trascinamento il compositore mostra «Rilascia per allegare come .eml». Un file trascinato da Esplora file o una schermata incollata diventano allegati.

  # docs/ux-flows/flussi/scrivere-formato-allegati.md · Varianti e casi limite
  @ux
  Scenario: VAR-121 UX-035 · Le firme e la loro posizione rispetto al testo citato si gestiscono in Impostazioni → Firme…
    Dato lo stato iniziale ripristinato di UX-035 «Formattare, allegare e scegliere la firma» con i dati della ricetta
    Quando eseguo «Formattare, allegare e scegliere la firma» nella condizione indicata dalla variante VAR-121
    Allora Le firme e la loro posizione rispetto al testo citato si gestiscono in Impostazioni → Firme e alias.

  # docs/ux-flows/flussi/scrivere-formato-allegati.md · Nell’app installata
  @windows @apart
  Scenario: NAT-008 UX-035 · «Allega file» apre la finestra «Apri» di Windows: nell’anteprima non allega niente, per…
    Dato lo stato iniziale ripristinato di UX-035 «Formattare, allegare e scegliere la firma» nel programma installato
    Quando eseguo «Formattare, allegare e scegliere la firma» nella condizione indicata dalla variante NAT-008
    Allora «Allega file» apre la finestra «Apri» di Windows: nell’anteprima non allega niente, per questo il passo usa il trascinamento.

  # docs/ux-flows/flussi/calendario-viste.md · Varianti e casi limite
  @ux
  Scenario: VAR-122 UX-036 · Palette dei comandi: «Calendario»
    Dato lo stato iniziale ripristinato di UX-036 «Sfogliare il calendario» con i dati della ricetta
    Quando eseguo «Sfogliare il calendario» nella condizione indicata dalla variante VAR-122
    Allora Palette dei comandi: «Calendario».

  # docs/ux-flows/flussi/calendario-viste.md · Varianti e casi limite
  @ux
  Scenario: VAR-123 UX-036 · Con un account Google collegato la barra laterale elenca anche i suoi calendari, raggruppati…
    Dato lo stato iniziale ripristinato di UX-036 «Sfogliare il calendario» con i dati della ricetta
    Quando eseguo «Sfogliare il calendario» nella condizione indicata dalla variante VAR-123
    Allora Con un account Google collegato la barra laterale elenca anche i suoi calendari, raggruppati per account, e in testa al calendario c’è «Sincronizza i calendari visibili» con l’ora dell’ultimo aggiornamento.

  # docs/ux-flows/flussi/calendario-viste.md · Varianti e casi limite
  @ux
  Scenario: VAR-124 UX-036 · Un account Google senza il permesso per il calendario mostra «Collega Google Calendar»: il…
    Dato lo stato iniziale ripristinato di UX-036 «Sfogliare il calendario» con i dati della ricetta
    Quando eseguo «Sfogliare il calendario» nella condizione indicata dalla variante VAR-124
    Allora Un account Google senza il permesso per il calendario mostra «Collega Google Calendar»: il consenso si dà nella finestra del browser.

  # docs/ux-flows/flussi/calendario-viste.md · Varianti e casi limite
  @ux
  Scenario: VAR-125 UX-036 · Quando il permesso scade, la riga dell’account dice «Ricollega Google Calendar» e il…
    Dato lo stato iniziale ripristinato di UX-036 «Sfogliare il calendario» con i dati della ricetta
    Quando eseguo «Sfogliare il calendario» nella condizione indicata dalla variante VAR-125
    Allora Quando il permesso scade, la riga dell’account dice «Ricollega Google Calendar» e il calendario mostra gli appuntamenti dell’ultima sincronizzazione, in sola lettura, sotto l’avviso «Manca l’accesso a Google Calendar».

  # docs/ux-flows/flussi/calendario-viste.md · Varianti e casi limite
  @ux
  Scenario: VAR-126 UX-036 · I calendari in sola lettura portano l’etichetta «Sola lettura» e i loro eventi non si modificano
    Dato lo stato iniziale ripristinato di UX-036 «Sfogliare il calendario» con i dati della ricetta
    Quando eseguo «Sfogliare il calendario» nella condizione indicata dalla variante VAR-126
    Allora I calendari in sola lettura portano l’etichetta «Sola lettura» e i loro eventi non si modificano.

  # docs/ux-flows/flussi/calendario-viste.md · Varianti e casi limite
  @ux
  Scenario: VAR-127 UX-036 · Un invito che non hai accettato porta un segno accanto al titolo: una clessidra se non hai…
    Dato lo stato iniziale ripristinato di UX-036 «Sfogliare il calendario» con i dati della ricetta
    Quando eseguo «Sfogliare il calendario» nella condizione indicata dalla variante VAR-127
    Allora Un invito che non hai accettato porta un segno accanto al titolo: una clessidra se non hai risposto, un punto di domanda per «Forse», una croce e il titolo barrato se hai rifiutato. Le parole «Da confermare», «Forse» o «Rifiutato» si leggono dove c’è spazio e passando sul titolo.

  # docs/ux-flows/flussi/calendario-evento.md · Varianti e casi limite
  @ux
  Scenario: VAR-128 UX-037 · Un clic su un’ora della griglia apre il pannello con data e ora già impostate
    Dato lo stato iniziale ripristinato di UX-037 «Creare, riaprire ed eliminare un evento» con i dati della ricetta
    Quando eseguo «Creare, riaprire ed eliminare un evento» nella condizione indicata dalla variante VAR-128
    Allora Un clic su un’ora della griglia apre il pannello con data e ora già impostate. Per cambiare un evento, aprilo, modifica un campo e premi «Salva».

  # docs/ux-flows/flussi/calendario-evento.md · Varianti e casi limite
  @ux
  Scenario: VAR-129 UX-037 · Su un calendario Google, «Ripeti» crea una serie
    Dato lo stato iniziale ripristinato di UX-037 «Creare, riaprire ed eliminare un evento» con i dati della ricetta
    Quando eseguo «Creare, riaprire ed eliminare un evento» nella condizione indicata dalla variante VAR-129
    Allora Su un calendario Google, «Ripeti» crea una serie. Questo campo manca nel calendario locale. Modificando o eliminando un evento di una serie il pannello chiede a che cosa applicare: «Solo questo evento», «Questo e i successivi», «Tutta la serie».

  # docs/ux-flows/flussi/calendario-evento.md · Varianti e casi limite
  @ux
  Scenario: VAR-130 UX-037 · «Invitati» accetta indirizzi separati da virgole, punti e virgola o spazi
    Dato lo stato iniziale ripristinato di UX-037 «Creare, riaprire ed eliminare un evento» con i dati della ricetta
    Quando eseguo «Creare, riaprire ed eliminare un evento» nella condizione indicata dalla variante VAR-130
    Allora «Invitati» accetta indirizzi separati da virgole, punti e virgola o spazi. Il calendario locale li conserva senza spedire inviti, e il pannello lo dice. Su Google, con invitati presenti o già elencati nell’evento, «Avvisa» sceglie a chi mandare gli aggiornamenti.

  # docs/ux-flows/flussi/calendario-evento.md · Varianti e casi limite
  @ux
  Scenario: VAR-131 UX-037 · Su Google si può scegliere «Aggiungi videochiamata Google Meet» se manca il collegamento
    Dato lo stato iniziale ripristinato di UX-037 «Creare, riaprire ed eliminare un evento» con i dati della ricetta
    Quando eseguo «Creare, riaprire ed eliminare un evento» nella condizione indicata dalla variante VAR-131
    Allora Su Google si può scegliere «Aggiungi videochiamata Google Meet» se manca il collegamento. In locale il link si scrive in «Meeting». Riaprendo un evento con collegamento si trova «Partecipa». Solo nell’app installata c’è anche «Partecipa e registra».

  # docs/ux-flows/flussi/calendario-evento.md · Varianti e casi limite
  @ux
  Scenario: VAR-132 UX-037 · Con modifiche non salvate «Annulla» diventa «Scarta modifiche», che chiude senza chiedere;…
    Dato lo stato iniziale ripristinato di UX-037 «Creare, riaprire ed eliminare un evento» con i dati della ricetta
    Quando eseguo «Creare, riaprire ed eliminare un evento» nella condizione indicata dalla variante VAR-132
    Allora Con modifiche non salvate «Annulla» diventa «Scarta modifiche», che chiude senza chiedere; la X (o Esc) nasconde il pannello e tiene la bozza, e «Nuovo evento» diventa «Riprendi la bozza».

  # docs/ux-flows/flussi/calendario-evento.md · Varianti e casi limite
  @ux
  Scenario: VAR-133 UX-037 · La fine prima dell’inizio blocca «Salva» con «La fine deve essere dopo l’inizio»
    Dato lo stato iniziale ripristinato di UX-037 «Creare, riaprire ed eliminare un evento» con i dati della ricetta
    Quando eseguo «Creare, riaprire ed eliminare un evento» nella condizione indicata dalla variante VAR-133
    Allora La fine prima dell’inizio blocca «Salva» con «La fine deve essere dopo l’inizio».

  # docs/ux-flows/flussi/rubrica-sfogliare.md · Varianti e casi limite
  @ux
  Scenario: VAR-134 UX-038 · Le persone trovate nella posta («Posta · casella») non sono ancora contatti: la scheda offre…
    Dato lo stato iniziale ripristinato di UX-038 «Trovare un contatto e scrivergli» con i dati della ricetta
    Quando eseguo «Trovare un contatto e scrivergli» nella condizione indicata dalla variante VAR-134
    Allora Le persone trovate nella posta («Posta · casella») non sono ancora contatti: la scheda offre «Aggiungi ai contatti». Lo stesso pulsante è nei dettagli di un messaggio aperto.

  # docs/ux-flows/flussi/rubrica-sfogliare.md · Varianti e casi limite
  @ux
  Scenario: VAR-135 UX-038 · «Consenti la lettura» apre il consenso di Google per i contatti di quell’account
    Dato lo stato iniziale ripristinato di UX-038 «Trovare un contatto e scrivergli» con i dati della ricetta
    Quando eseguo «Trovare un contatto e scrivergli» nella condizione indicata dalla variante VAR-135
    Allora «Consenti la lettura» apre il consenso di Google per i contatti di quell’account.

  # docs/ux-flows/flussi/rubrica-sfogliare.md · Varianti e casi limite
  @ux
  Scenario: VAR-136 UX-038 · Ogni contatto sincronizzato mostra il suo stato: Sincronizzato, In attesa, Conflitto, Errore
    Dato lo stato iniziale ripristinato di UX-038 «Trovare un contatto e scrivergli» con i dati della ricetta
    Quando eseguo «Trovare un contatto e scrivergli» nella condizione indicata dalla variante VAR-136
    Allora Ogni contatto sincronizzato mostra il suo stato: Sincronizzato, In attesa, Conflitto, Errore. Un conflitto si risolve con «Tieni la mia» o «Tieni quella di Google».

  # docs/ux-flows/flussi/rubrica-sfogliare.md · Varianti e casi limite
  @ux
  Scenario: VAR-137 UX-038 · In fondo a un elenco lungo: «Carica altri contatti»
    Dato lo stato iniziale ripristinato di UX-038 «Trovare un contatto e scrivergli» con i dati della ricetta
    Quando eseguo «Trovare un contatto e scrivergli» nella condizione indicata dalla variante VAR-137
    Allora In fondo a un elenco lungo: «Carica altri contatti».

  # docs/ux-flows/flussi/rubrica-sfogliare.md · Varianti e casi limite
  @ux
  Scenario: VAR-138 UX-038 · A finestra stretta la scheda prende tutta la pagina e «Torna ai contatti» riporta all’elenco
    Dato lo stato iniziale ripristinato di UX-038 «Trovare un contatto e scrivergli» con i dati della ricetta
    Quando eseguo «Trovare un contatto e scrivergli» nella condizione indicata dalla variante VAR-138
    Allora A finestra stretta la scheda prende tutta la pagina e «Torna ai contatti» riporta all’elenco.

  # docs/ux-flows/flussi/rubrica-contatto.md · Varianti e casi limite
  @ux
  Scenario: VAR-139 UX-039 · «Modifica» nella scheda riapre lo stesso modulo con i dati del contatto
    Dato lo stato iniziale ripristinato di UX-039 «Aggiungere, modificare ed eliminare un contatto» con i dati della ricetta
    Quando eseguo «Aggiungere, modificare ed eliminare un contatto» nella condizione indicata dalla variante VAR-139
    Allora «Modifica» nella scheda riapre lo stesso modulo con i dati del contatto.

  # docs/ux-flows/flussi/rubrica-contatto.md · Varianti e casi limite
  @ux
  Scenario: VAR-140 UX-039 · Un contatto di una rubrica in sola lettura (per esempio «Google · altri») non ha «Modifica»:…
    Dato lo stato iniziale ripristinato di UX-039 «Aggiungere, modificare ed eliminare un contatto» con i dati della ricetta
    Quando eseguo «Aggiungere, modificare ed eliminare un contatto» nella condizione indicata dalla variante VAR-140
    Allora Un contatto di una rubrica in sola lettura (per esempio «Google · altri») non ha «Modifica»: si può solo aggiungere a una propria rubrica.

  # docs/ux-flows/flussi/rubrica-contatto.md · Varianti e casi limite
  @ux
  Scenario: VAR-141 UX-039 · «Nascondi» toglie il contatto dall’elenco senza eliminarlo; «Mostra nascosti» nel menu della…
    Dato lo stato iniziale ripristinato di UX-039 «Aggiungere, modificare ed eliminare un contatto» con i dati della ricetta
    Quando eseguo «Aggiungere, modificare ed eliminare un contatto» nella condizione indicata dalla variante VAR-141
    Allora «Nascondi» toglie il contatto dall’elenco senza eliminarlo; «Mostra nascosti» nel menu della rubrica lo fa rivedere e «Mostra di nuovo» lo ripristina.

  # docs/ux-flows/flussi/rubrica-duplicati.md · Varianti e casi limite
  @ux
  Scenario: VAR-142 UX-040 · Se togli una rubrica che contiene già una copia, puoi eliminarla
    Dato lo stato iniziale ripristinato di UX-040 «Unire i contatti duplicati» con i dati della ricetta
    Quando eseguo «Unire i contatti duplicati» nella condizione indicata dalla variante VAR-142
    Allora Se togli una rubrica che contiene già una copia, puoi eliminarla. Leggi il numero in «Unisci ed elimina» prima di continuare. Con Annulla unione una scheda eliminata su Google può essere ricreata come nuovo contatto.

  # docs/ux-flows/flussi/rubrica-duplicati.md · Varianti e casi limite
  @ux
  Scenario: VAR-143 UX-040 · Il conteggio accanto a «Duplicati» scende a ogni coppia risolta
    Dato lo stato iniziale ripristinato di UX-040 «Unire i contatti duplicati» con i dati della ricetta
    Quando eseguo «Unire i contatti duplicati» nella condizione indicata dalla variante VAR-143
    Allora Il conteggio accanto a «Duplicati» scende a ogni coppia risolta.

  # docs/ux-flows/flussi/rubrica-importa-esporta.md · Varianti e casi limite
  @ux
  Scenario: VAR-144 UX-041 · L’esportazione riguarda la rubrica locale, qualunque sia la selezione
    Dato lo stato iniziale ripristinato di UX-041 «Aggiornare, importare ed esportare la rubrica» con i dati della ricetta
    Quando eseguo «Aggiornare, importare ed esportare la rubrica» nella condizione indicata dalla variante VAR-144
    Allora L’esportazione riguarda la rubrica locale, qualunque sia la selezione. Nell’anteprima il contenuto esportato è sempre vuoto, anche con contatti presenti. L’importazione di prova conta le vCard come saltate e non aggiunge schede.

  # docs/ux-flows/flussi/rubrica-importa-esporta.md · Varianti e casi limite
  @ux
  Scenario: VAR-145 UX-041 · Con la rubrica locale vuota «Esporta .vcf» non salva nulla e lo dice con un avviso: «La…
    Dato lo stato iniziale ripristinato di UX-041 «Aggiornare, importare ed esportare la rubrica» con i dati della ricetta
    Quando eseguo «Aggiornare, importare ed esportare la rubrica» nella condizione indicata dalla variante VAR-145
    Allora Con la rubrica locale vuota «Esporta .vcf» non salva nulla e lo dice con un avviso: «La rubrica locale è vuota».

  # docs/ux-flows/flussi/rubrica-importa-esporta.md · Nell’app installata
  @windows @apart
  Scenario: NAT-009 UX-041 · «Importa .vcf» permette di scegliere un file
    Dato lo stato iniziale ripristinato di UX-041 «Aggiornare, importare ed esportare la rubrica» nel programma installato
    Quando eseguo «Aggiornare, importare ed esportare la rubrica» nella condizione indicata dalla variante NAT-009
    Allora «Importa .vcf» permette di scegliere un file. «Esporta .vcf» propone dove salvare i contatti locali se ce ne sono.

  # docs/ux-flows/flussi/rubrica-unire-annullare.md · Nell’app installata
  @windows @apart
  Scenario: NAT-010 UX-042 · Su Google una copia eliminata può essere ricreata come nuovo contatto
    Dato lo stato iniziale ripristinato di UX-042 «Unire due schede e annullare l’unione» nel programma installato
    Quando eseguo «Unire due schede e annullare l’unione» nella condizione indicata dalla variante NAT-010
    Allora Su Google una copia eliminata può essere ricreata come nuovo contatto. In caso di errore controlla anche le operazioni rimaste in coda.

  # docs/ux-flows/flussi/riunioni-leggere.md · Varianti e casi limite
  @ux
  Scenario: VAR-146 UX-044 · Una riunione senza trascrizione mostra «Questa riunione non ha ancora una trascrizione» con…
    Dato lo stato iniziale ripristinato di UX-044 «Rileggere una riunione» con i dati della ricetta
    Quando eseguo «Rileggere una riunione» nella condizione indicata dalla variante VAR-146
    Allora Una riunione senza trascrizione mostra «Questa riunione non ha ancora una trascrizione» con «Trascrivi»; se il motore non è configurato, «Apri Impostazioni › Riunioni».

  # docs/ux-flows/flussi/riunioni-leggere.md · Varianti e casi limite
  @ux
  Scenario: VAR-147 UX-044 · Mentre lavora, il dettaglio mostra «Sto trascrivendo la riunione» o «Sto scrivendo la…
    Dato lo stato iniziale ripristinato di UX-044 «Rileggere una riunione» con i dati della ricetta
    Quando eseguo «Rileggere una riunione» nella condizione indicata dalla variante VAR-147
    Allora Mentre lavora, il dettaglio mostra «Sto trascrivendo la riunione» o «Sto scrivendo la sintesi», con «Annulla»: si può lasciare la pagina, il lavoro continua.

  # docs/ux-flows/flussi/riunioni-leggere.md · Varianti e casi limite
  @ux
  Scenario: VAR-148 UX-044 · Senza un assistente configurato la sintesi rimanda a «Apri Impostazioni»
    Dato lo stato iniziale ripristinato di UX-044 «Rileggere una riunione» con i dati della ricetta
    Quando eseguo «Rileggere una riunione» nella condizione indicata dalla variante VAR-148
    Allora Senza un assistente configurato la sintesi rimanda a «Apri Impostazioni».

  # docs/ux-flows/flussi/riunioni-leggere.md · Varianti e casi limite
  @ux
  Scenario: VAR-149 UX-044 · Per una registrazione interrotta «Da recuperare», usa «Recupera audio»
    Dato lo stato iniziale ripristinato di UX-044 «Rileggere una riunione» con i dati della ricetta
    Quando eseguo «Rileggere una riunione» nella condizione indicata dalla variante VAR-149
    Allora Per una registrazione interrotta «Da recuperare», usa «Recupera audio». Se la trascrizione manca, controlla il motore e le azioni disponibili nel dettaglio.

  # docs/ux-flows/flussi/riunioni-leggere.md · Varianti e casi limite
  @ux
  Scenario: VAR-150 UX-044 · L’assistente può aprire una riunione da una sua risposta: si arriva qui con la riunione già…
    Dato lo stato iniziale ripristinato di UX-044 «Rileggere una riunione» con i dati della ricetta
    Quando eseguo «Rileggere una riunione» nella condizione indicata dalla variante VAR-150
    Allora L’assistente può aprire una riunione da una sua risposta: si arriva qui con la riunione già aperta.

  # docs/ux-flows/flussi/riunioni-registrare.md · Varianti e casi limite
  @ux
  Scenario: VAR-151 UX-045 · Nell’app installata, da un evento del Calendario con collegamento, «Partecipa e registra»…
    Dato lo stato iniziale ripristinato di UX-045 «Registrare una riunione» con i dati della ricetta
    Quando eseguo «Registrare una riunione» nella condizione indicata dalla variante VAR-151
    Allora Nell’app installata, da un evento del Calendario con collegamento, «Partecipa e registra» apre la chiamata e avvia la registrazione con il nome dell’evento.

  # docs/ux-flows/flussi/riunioni-registrare.md · Varianti e casi limite
  @ux
  Scenario: VAR-152 UX-045 · Con una registrazione già in corso «Registra ora» è spento («Una registrazione è già in corso»)
    Dato lo stato iniziale ripristinato di UX-045 «Registrare una riunione» con i dati della ricetta
    Quando eseguo «Registrare una riunione» nella condizione indicata dalla variante VAR-152
    Allora Con una registrazione già in corso «Registra ora» è spento («Una registrazione è già in corso»).

  # docs/ux-flows/flussi/riunioni-registrare.md · Varianti e casi limite
  @ux
  Scenario: VAR-153 UX-045 · Per uscire mentre registri, scegli «Esci» dal menu dell’icona e rispondi alla richiesta di…
    Dato lo stato iniziale ripristinato di UX-045 «Registrare una riunione» con i dati della ricetta
    Quando eseguo «Registrare una riunione» nella condizione indicata dalla variante VAR-153
    Allora Per uscire mentre registri, scegli «Esci» dal menu dell’icona e rispondi alla richiesta di conferma. Nascondere la finestra con la X non termina la registrazione.

  # docs/ux-flows/flussi/riunioni-registrare.md · Varianti e casi limite
  @ux
  Scenario: VAR-154 UX-045 · Nell’app installata, con i promemoria attivi, una finestra avvisa prima delle riunioni con…
    Dato lo stato iniziale ripristinato di UX-045 «Registrare una riunione» con i dati della ricetta
    Quando eseguo «Registrare una riunione» nella condizione indicata dalla variante VAR-154
    Allora Nell’app installata, con i promemoria attivi, una finestra avvisa prima delle riunioni con collegamento supportato. Vedi Impostazioni → Riunioni.

  # docs/ux-flows/flussi/riunioni-registrare.md · Varianti e casi limite
  @ux
  Scenario: VAR-155 UX-045 · Microfono, audio del computer, lingua e motore di trascrizione si scelgono in Impostazioni →…
    Dato lo stato iniziale ripristinato di UX-045 «Registrare una riunione» con i dati della ricetta
    Quando eseguo «Registrare una riunione» nella condizione indicata dalla variante VAR-155
    Allora Microfono, audio del computer, lingua e motore di trascrizione si scelgono in Impostazioni → Riunioni.

  # docs/ux-flows/flussi/riunioni-registrare.md · Nell’app installata
  @windows @apart
  Scenario: NAT-011 UX-045 · La registrazione vera usa i dispositivi audio di Windows; l’anteprima la simula senza…
    Dato lo stato iniziale ripristinato di UX-045 «Registrare una riunione» nel programma installato
    Quando eseguo «Registrare una riunione» nella condizione indicata dalla variante NAT-011
    Allora La registrazione vera usa i dispositivi audio di Windows; l’anteprima la simula senza catturare audio.

  # docs/ux-flows/flussi/riunioni-registrare.md · Nell’app installata
  @windows @apart
  Scenario: NAT-012 UX-045 · Il promemoria delle riunioni è una seconda finestra Tauri (`desktop/reminder.html`)
    Dato lo stato iniziale ripristinato di UX-045 «Registrare una riunione» nel programma installato
    Quando eseguo «Registrare una riunione» nella condizione indicata dalla variante NAT-012
    Allora Il promemoria delle riunioni è una seconda finestra Tauri (`desktop/reminder.html`).

  # docs/ux-flows/flussi/riunioni-gestire.md · Varianti e casi limite
  @ux
  Scenario: VAR-156 UX-046 · «Elimina» chiede conferma («Eliminare «…»?»: la registrazione e il testo vengono rimossi e…
    Dato lo stato iniziale ripristinato di UX-046 «Rinominare o eliminare una riunione» con i dati della ricetta
    Quando eseguo «Rinominare o eliminare una riunione» nella condizione indicata dalla variante VAR-156
    Allora «Elimina» chiede conferma («Eliminare «…»?»: la registrazione e il testo vengono rimossi e non si può annullare); confermando, la riunione esce dall’elenco.

  # docs/ux-flows/flussi/riunioni-gestire.md · Varianti e casi limite
  @ux
  Scenario: VAR-157 UX-046 · «Elimina audio» chiede «Eliminare l’audio di questa riunione?»; l’audio si può anche non…
    Dato lo stato iniziale ripristinato di UX-046 «Rinominare o eliminare una riunione» con i dati della ricetta
    Quando eseguo «Rinominare o eliminare una riunione» nella condizione indicata dalla variante VAR-157
    Allora «Elimina audio» chiede «Eliminare l’audio di questa riunione?»; l’audio si può anche non conservare affatto (Impostazioni → Riunioni → «Conserva l’audio»).

  # docs/ux-flows/flussi/riunioni-gestire.md · Varianti e casi limite
  @ux
  Scenario: VAR-158 UX-046 · Se la riunione è cambiata nel frattempo (un’altra finestra, il lavoro in corso) il menu la…
    Dato lo stato iniziale ripristinato di UX-046 «Rinominare o eliminare una riunione» con i dati della ricetta
    Quando eseguo «Rinominare o eliminare una riunione» nella condizione indicata dalla variante VAR-158
    Allora Se la riunione è cambiata nel frattempo (un’altra finestra, il lavoro in corso) il menu la rilegge e lo dice: «La riunione è cambiata: l’ho riletta.»

  # docs/ux-flows/flussi/assistente-domanda.md · Varianti e casi limite
  @ux
  Scenario: VAR-159 UX-047 · Per una risposta vera controlla la configurazione in Impostazioni → Assistente e la…
    Dato lo stato iniziale ripristinato di UX-047 «Chiedere all’assistente» con i dati della ricetta
    Quando eseguo «Chiedere all’assistente» nella condizione indicata dalla variante VAR-159
    Allora Per una risposta vera controlla la configurazione in Impostazioni → Assistente e la disponibilità del servizio di calcolo.

  # docs/ux-flows/flussi/assistente-domanda.md · Varianti e casi limite
  @ux
  Scenario: VAR-160 UX-047 · La conversazione resta mentre si visitano le altre pagine; riparte da capo se cambia il…
    Dato lo stato iniziale ripristinato di UX-047 «Chiedere all’assistente» con i dati della ricetta
    Quando eseguo «Chiedere all’assistente» nella condizione indicata dalla variante VAR-160
    Allora La conversazione resta mentre si visitano le altre pagine; riparte da capo se cambia il server o l’elenco degli account.

  # docs/ux-flows/flussi/assistente-domanda.md · Varianti e casi limite
  @ux
  Scenario: VAR-161 UX-047 · Una fonte aperta è una scheda con oggetto, mittente, data, testo e allegati del messaggio;…
    Dato lo stato iniziale ripristinato di UX-047 «Chiedere all’assistente» con i dati della ricetta
    Quando eseguo «Chiedere all’assistente» nella condizione indicata dalla variante VAR-161
    Allora Una fonte aperta è una scheda con oggetto, mittente, data, testo e allegati del messaggio; un allegato aperto ha «Email di origine».

  # docs/ux-flows/flussi/assistente-domanda.md · Varianti e casi limite
  @ux
  Scenario: VAR-162 UX-047 · «Fonti» separa i messaggi trovati da quelli della stessa conversazione e da quelli che…
    Dato lo stato iniziale ripristinato di UX-047 «Chiedere all’assistente» con i dati della ricetta
    Quando eseguo «Chiedere all’assistente» nella condizione indicata dalla variante VAR-162
    Allora «Fonti» separa i messaggi trovati da quelli della stessa conversazione e da quelli che l’assistente non ha letto, per limiti di spazio o perché non si sono potuti scaricare.

  # docs/ux-flows/flussi/assistente-domanda.md · Nell’app installata
  @windows @apart
  Scenario: NAT-013 UX-047 · Il comando `ask_assistant` non esiste nell’anteprima: una risposta vera, con le fonti, si…
    Dato lo stato iniziale ripristinato di UX-047 «Chiedere all’assistente» nel programma installato
    Quando eseguo «Chiedere all’assistente» nella condizione indicata dalla variante NAT-013
    Allora Il comando `ask_assistant` non esiste nell’anteprima: una risposta vera, con le fonti, si vede solo nell’app installata con un assistente configurato.

  # docs/ux-flows/flussi/attivita-cronologia.md · Varianti e casi limite
  @ux
  Scenario: VAR-163 UX-048 · Menu utente in fondo alla barra laterale → «Cronologia delle attività» porta nello stesso posto
    Dato lo stato iniziale ripristinato di UX-048 «Vedere che cosa ha fatto Qamille» con i dati della ricetta
    Quando eseguo «Vedere che cosa ha fatto Qamille» nella condizione indicata dalla variante VAR-163
    Allora Menu utente in fondo alla barra laterale → «Cronologia delle attività» porta nello stesso posto. Palette dei comandi: «Attività».

  # docs/ux-flows/flussi/attivita-cronologia.md · Varianti e casi limite
  @ux
  Scenario: VAR-164 UX-048 · Con la barra laterale ridotta o a cassetto non c’è il pannello: la voce apre direttamente la…
    Dato lo stato iniziale ripristinato di UX-048 «Vedere che cosa ha fatto Qamille» con i dati della ricetta
    Quando eseguo «Vedere che cosa ha fatto Qamille» nella condizione indicata dalla variante VAR-164
    Allora Con la barra laterale ridotta o a cassetto non c’è il pannello: la voce apre direttamente la pagina.

  # docs/ux-flows/flussi/attivita-cronologia.md · Varianti e casi limite
  @ux
  Scenario: VAR-165 UX-048 · Un’attività ferma da minuti lo dice: «Nessun aggiornamento da alcuni minuti»
    Dato lo stato iniziale ripristinato di UX-048 «Vedere che cosa ha fatto Qamille» con i dati della ricetta
    Quando eseguo «Vedere che cosa ha fatto Qamille» nella condizione indicata dalla variante VAR-165
    Allora Un’attività ferma da minuti lo dice: «Nessun aggiornamento da alcuni minuti».

  # docs/ux-flows/flussi/attivita-cronologia.md · Varianti e casi limite
  @ux
  Scenario: VAR-166 UX-048 · Le azioni ancora annullabili stanno nell’avviso in basso, non qui: vedi Completare,…
    Dato lo stato iniziale ripristinato di UX-048 «Vedere che cosa ha fatto Qamille» con i dati della ricetta
    Quando eseguo «Vedere che cosa ha fatto Qamille» nella condizione indicata dalla variante VAR-166
    Allora Le azioni ancora annullabili stanno nell’avviso in basso, non qui: vedi Completare, archiviare o cestinare.

  # docs/ux-flows/flussi/impostazioni-generali.md · Varianti e casi limite
  @ux
  Scenario: VAR-167 UX-049 · Menu utente in fondo alla barra laterale → «Impostazioni», o palette dei comandi →…
    Dato lo stato iniziale ripristinato di UX-049 «Impostazioni generali: nome, lingua, posta e interfaccia» con i dati della ricetta
    Quando eseguo «Impostazioni generali: nome, lingua, posta e interfaccia» nella condizione indicata dalla variante VAR-167
    Allora Menu utente in fondo alla barra laterale → «Impostazioni», o palette dei comandi → «Impostazioni».

  # docs/ux-flows/flussi/impostazioni-generali.md · Varianti e casi limite
  @ux
  Scenario: VAR-168 UX-049 · «Lingua», «Aspetto» e «Scorciatoie a un tasto» si applicano subito, senza «Salva modifiche»
    Dato lo stato iniziale ripristinato di UX-049 «Impostazioni generali: nome, lingua, posta e interfaccia» con i dati della ricetta
    Quando eseguo «Impostazioni generali: nome, lingua, posta e interfaccia» nella condizione indicata dalla variante VAR-168
    Allora «Lingua», «Aspetto» e «Scorciatoie a un tasto» si applicano subito, senza «Salva modifiche».

  # docs/ux-flows/flussi/impostazioni-generali.md · Varianti e casi limite
  @ux
  Scenario: VAR-169 UX-049 · «Fuso orario» apre una ricerca per città o fuso; «Formato regionale» decide come si scrivono…
    Dato lo stato iniziale ripristinato di UX-049 «Impostazioni generali: nome, lingua, posta e interfaccia» con i dati della ricetta
    Quando eseguo «Impostazioni generali: nome, lingua, posta e interfaccia» nella condizione indicata dalla variante VAR-169
    Allora «Fuso orario» apre una ricerca per città o fuso; «Formato regionale» decide come si scrivono date e numeri.

  # docs/ux-flows/flussi/impostazioni-generali.md · Varianti e casi limite
  @ux
  Scenario: VAR-170 UX-049 · «Aspetto»: Automatico (come Windows), Chiaro, Scuro
    Dato lo stato iniziale ripristinato di UX-049 «Impostazioni generali: nome, lingua, posta e interfaccia» con i dati della ricetta
    Quando eseguo «Impostazioni generali: nome, lingua, posta e interfaccia» nella condizione indicata dalla variante VAR-170
    Allora «Aspetto»: Automatico (come Windows), Chiaro, Scuro. Il pulsante «Attiva o disattiva l’aspetto scuro» nella barra del titolo passa da chiaro a scuro e viceversa.

  # docs/ux-flows/flussi/impostazioni-generali.md · Varianti e casi limite
  @ux
  Scenario: VAR-171 UX-049 · Se la X nasconde la finestra, le modifiche restano in sospeso
    Dato lo stato iniziale ripristinato di UX-049 «Impostazioni generali: nome, lingua, posta e interfaccia» con i dati della ricetta
    Quando eseguo «Impostazioni generali: nome, lingua, posta e interfaccia» nella condizione indicata dalla variante VAR-171
    Allora Se la X nasconde la finestra, le modifiche restano in sospeso. Prima di uscire salva il modulo. «Esci» tenta subito anche gli invii in coda.

  # docs/ux-flows/flussi/impostazioni-generali.md · Nell’app installata
  @windows @apart
  Scenario: NAT-014 UX-049 · Nell’app installata «Generali» ha anche: «Chiudendo la finestra, Qamille resta nell’area di…
    Dato lo stato iniziale ripristinato di UX-049 «Impostazioni generali: nome, lingua, posta e interfaccia» nel programma installato
    Quando eseguo «Impostazioni generali: nome, lingua, posta e interfaccia» nella condizione indicata dalla variante NAT-014
    Allora Nell’app installata «Generali» ha anche: «Chiudendo la finestra, Qamille resta nell’area di notifica», «Avvia Qamille all’accesso a Windows», le «Notifiche di Windows» (posta nuova, invii programmati non riusciti, accessi da rinnovare) e «Link mailto degli altri programmi».

  # docs/ux-flows/flussi/impostazioni-colori.md · Varianti e casi limite
  @ux
  Scenario: VAR-172 UX-050 · La scelta resta salvata su questo computer
    Dato lo stato iniziale ripristinato di UX-050 «Impostazioni: colori e densità» con i dati della ricetta
    Quando eseguo «Impostazioni: colori e densità» nella condizione indicata dalla variante VAR-172
    Allora La scelta resta salvata su questo computer.

  # docs/ux-flows/flussi/impostazioni-colori.md · Varianti e casi limite
  @ux
  Scenario: VAR-173 UX-050 · Chiaro e scuro si scelgono in Generali → «Aspetto» o dalla barra del titolo
    Dato lo stato iniziale ripristinato di UX-050 «Impostazioni: colori e densità» con i dati della ricetta
    Quando eseguo «Impostazioni: colori e densità» nella condizione indicata dalla variante VAR-173
    Allora Chiaro e scuro si scelgono in Generali → «Aspetto» o dalla barra del titolo.

  # docs/ux-flows/flussi/impostazioni-account.md · Varianti e casi limite
  @ux
  Scenario: VAR-174 UX-051 · Mentre aspetta il browser, l’accesso con Google mostra l’avanzamento («Mostra avanzamento…
    Dato lo stato iniziale ripristinato di UX-051 «Impostazioni: collegare un account di posta» con i dati della ricetta
    Quando eseguo «Impostazioni: collegare un account di posta» nella condizione indicata dalla variante VAR-174
    Allora Mentre aspetta il browser, l’accesso con Google mostra l’avanzamento («Mostra avanzamento accesso»); al ritorno un avviso dice «Account Google collegato».

  # docs/ux-flows/flussi/impostazioni-account.md · Varianti e casi limite
  @ux
  Scenario: VAR-175 UX-051 · Senza account la Posta mostra «Collega un account», che porta qui
    Dato lo stato iniziale ripristinato di UX-051 «Impostazioni: collegare un account di posta» con i dati della ricetta
    Quando eseguo «Impostazioni: collegare un account di posta» nella condizione indicata dalla variante VAR-175
    Allora Senza account la Posta mostra «Collega un account», che porta qui.

  # docs/ux-flows/flussi/impostazioni-account.md · Varianti e casi limite
  @ux
  Scenario: VAR-176 UX-051 · Una casella senza credenziali o con accesso scaduto mostra «Ricollega»
    Dato lo stato iniziale ripristinato di UX-051 «Impostazioni: collegare un account di posta» con i dati della ricetta
    Quando eseguo «Impostazioni: collegare un account di posta» nella condizione indicata dalla variante VAR-176
    Allora Una casella senza credenziali o con accesso scaduto mostra «Ricollega». Premilo e verifica che la pagina Google proponga l’indirizzo della riga anche dopo «Riprova»; per una casella con una password per le app si apre invece la finestra che chiede quella nuova. Un errore di rete da solo indica «Sincronizzazione incompleta».

  # docs/ux-flows/flussi/impostazioni-account.md · Varianti e casi limite
  @ux
  Scenario: VAR-177 UX-051 · Con un server Qamille collegato, «Sincronizza le caselle tra i miei computer» porta le…
    Dato lo stato iniziale ripristinato di UX-051 «Impostazioni: collegare un account di posta» con i dati della ricetta
    Quando eseguo «Impostazioni: collegare un account di posta» nella condizione indicata dalla variante VAR-177
    Allora Con un server Qamille collegato, «Sincronizza le caselle tra i miei computer» porta le stesse caselle sugli altri computer; una casella rimossa altrove chiede «Rimuovi anche qui» o «Tienila solo qui».

  # docs/ux-flows/flussi/impostazioni-account.md · Varianti e casi limite
  @ux
  Scenario: VAR-178 UX-051 · Rimuovere la casella elimina la posta scaricata, le azioni annullabili e le bozze locali,…
    Dato lo stato iniziale ripristinato di UX-051 «Impostazioni: collegare un account di posta» con i dati della ricetta
    Quando eseguo «Impostazioni: collegare un account di posta» nella condizione indicata dalla variante VAR-178
    Allora Rimuovere la casella elimina la posta scaricata, le azioni annullabili e le bozze locali, comprese quelle programmate. Annulla gli invii in attesa. «Controlla le bozze» compare se ci sono bozze interessate ed è facoltativo. Salva altrove quelle da conservare.

  # docs/ux-flows/flussi/impostazioni-account.md · Nell’app installata
  @windows @apart
  Scenario: NAT-015 UX-051 · Scegliere «Google» apre il browser di sistema e aspetta il ritorno: nell’anteprima non si…
    Dato lo stato iniziale ripristinato di UX-051 «Impostazioni: collegare un account di posta» nel programma installato
    Quando eseguo «Impostazioni: collegare un account di posta» nella condizione indicata dalla variante NAT-015
    Allora Scegliere «Google» apre il browser di sistema e aspetta il ritorno: nell’anteprima non si può completare.

  # docs/ux-flows/flussi/impostazioni-firme.md · Varianti e casi limite
  @ux
  Scenario: VAR-179 UX-052 · La firma predefinita può essere «Ultima usata» (solo per l’indirizzo principale), una firma…
    Dato lo stato iniziale ripristinato di UX-052 «Impostazioni: firme e alias» con i dati della ricetta
    Quando eseguo «Impostazioni: firme e alias» nella condizione indicata dalla variante VAR-179
    Allora La firma predefinita può essere «Ultima usata» (solo per l’indirizzo principale), una firma precisa o «Nessuna firma».

  # docs/ux-flows/flussi/impostazioni-firme.md · Varianti e casi limite
  @ux
  Scenario: VAR-180 UX-052 · Gli alias di Gmail si possono importare dall’account
    Dato lo stato iniziale ripristinato di UX-052 «Impostazioni: firme e alias» con i dati della ricetta
    Quando eseguo «Impostazioni: firme e alias» nella condizione indicata dalla variante VAR-180
    Allora Gli alias di Gmail si possono importare dall’account. Uno scritto a mano si salva solo se Gmail lo ha verificato; con una password per le app Qamille non può controllarlo, e lo dice sotto l’indirizzo.

  # docs/ux-flows/flussi/impostazioni-firme.md · Varianti e casi limite
  @ux
  Scenario: VAR-181 UX-052 · Nel compositore la firma si cambia messaggio per messaggio dal selettore «Firma»
    Dato lo stato iniziale ripristinato di UX-052 «Impostazioni: firme e alias» con i dati della ricetta
    Quando eseguo «Impostazioni: firme e alias» nella condizione indicata dalla variante VAR-181
    Allora Nel compositore la firma si cambia messaggio per messaggio dal selettore «Firma».

  # docs/ux-flows/flussi/impostazioni-archivio.md · Varianti e casi limite
  @ux
  Scenario: VAR-182 UX-053 · Abbassare il limite sotto lo spazio già usato chiede conferma prima di togliere posta dal…
    Dato lo stato iniziale ripristinato di UX-053 «Impostazioni: archivio locale» con i dati della ricetta
    Quando eseguo «Impostazioni: archivio locale» nella condizione indicata dalla variante VAR-182
    Allora Abbassare il limite sotto lo spazio già usato chiede conferma prima di togliere posta dal computer: la posta resta sul server di posta.

  # docs/ux-flows/flussi/impostazioni-archivio.md · Varianti e casi limite
  @ux
  Scenario: VAR-183 UX-053 · I componenti condivisi (il modello di ricerca) non contano nel limite
    Dato lo stato iniziale ripristinato di UX-053 «Impostazioni: archivio locale» con i dati della ricetta
    Quando eseguo «Impostazioni: archivio locale» nella condizione indicata dalla variante VAR-183
    Allora I componenti condivisi (il modello di ricerca) non contano nel limite.

  # docs/ux-flows/flussi/impostazioni-archivio.md · Varianti e casi limite
  @ux
  Scenario: VAR-184 UX-053 · Con «Tieni tutta la posta offline» i messaggi scaricati si aprono anche senza rete, con la…
    Dato lo stato iniziale ripristinato di UX-053 «Impostazioni: archivio locale» con i dati della ricetta
    Quando eseguo «Impostazioni: archivio locale» nella condizione indicata dalla variante VAR-184
    Allora Con «Tieni tutta la posta offline» i messaggi scaricati si aprono anche senza rete, con la loro grafica, le immagini che contengono e gli allegati. Le immagini che il mittente tiene su un sito hanno sempre bisogno della rete.

  # docs/ux-flows/flussi/impostazioni-ricerca.md · Varianti e casi limite
  @ux
  Scenario: VAR-185 UX-054 · Senza server ogni casella dice «Ricerca per significato: serve un server»; il server si…
    Dato lo stato iniziale ripristinato di UX-054 «Impostazioni: indice della ricerca» con i dati della ricetta
    Quando eseguo «Impostazioni: indice della ricerca» nella condizione indicata dalla variante VAR-185
    Allora Senza server ogni casella dice «Ricerca per significato: serve un server»; il server si collega in Impostazioni → «Calcolo». In Professional la riga dice «Ricerca per significato: serve un abbonamento attivo».

  # docs/ux-flows/flussi/impostazioni-ricerca.md · Varianti e casi limite
  @ux
  Scenario: VAR-186 UX-054 · «Includi Spam e Cestino» compare nella sezione di recupero dello storico di Gmail, quando…
    Dato lo stato iniziale ripristinato di UX-054 «Impostazioni: indice della ricerca» con i dati della ricetta
    Quando eseguo «Impostazioni: indice della ricerca» nella condizione indicata dalla variante VAR-186
    Allora «Includi Spam e Cestino» compare nella sezione di recupero dello storico di Gmail, quando disponibile. Per mostrarla nell’anteprima imposta `window.__previewHistory = { state: "running", total: 100 }` prima dell’avvio.

  # docs/ux-flows/flussi/impostazioni-ricerca.md · Varianti e casi limite
  @ux
  Scenario: VAR-187 UX-054 · L’avanzamento dell’indicizzazione compare anche in Cronologia delle attività
    Dato lo stato iniziale ripristinato di UX-054 «Impostazioni: indice della ricerca» con i dati della ricetta
    Quando eseguo «Impostazioni: indice della ricerca» nella condizione indicata dalla variante VAR-187
    Allora L’avanzamento dell’indicizzazione compare anche in Cronologia delle attività.

  # docs/ux-flows/flussi/impostazioni-ricerca.md · Nell’app installata
  @windows @apart
  Scenario: NAT-016 UX-054 · «Pausa» e «Riprendi» configurano l’indicizzazione
    Dato lo stato iniziale ripristinato di UX-054 «Impostazioni: indice della ricerca» nel programma installato
    Quando eseguo «Impostazioni: indice della ricerca» nella condizione indicata dalla variante NAT-016
    Allora «Pausa» e «Riprendi» configurano l’indicizzazione. L’anteprima rifiuta `configure_indexing` e non cambia lo stato.

  # docs/ux-flows/flussi/impostazioni-assistente.md · Varianti e casi limite
  @ux
  Scenario: VAR-188 UX-055 · Se la destinazione resta la stessa, lascia il campo vuoto per mantenere la chiave
    Dato lo stato iniziale ripristinato di UX-055 «Impostazioni: assistente» con i dati della ricetta
    Quando eseguo «Impostazioni: assistente» nella condizione indicata dalla variante VAR-188
    Allora Se la destinazione resta la stessa, lascia il campo vuoto per mantenere la chiave. Salvando una nuova destinazione rimuovi la precedente. Non inserire chiavi vere nell’anteprima.

  # docs/ux-flows/flussi/impostazioni-assistente.md · Varianti e casi limite
  @ux
  Scenario: VAR-189 UX-055 · Con un server collegato che offre un assistente compare il provider «Server Qamille», senza…
    Dato lo stato iniziale ripristinato di UX-055 «Impostazioni: assistente» con i dati della ricetta
    Quando eseguo «Impostazioni: assistente» nella condizione indicata dalla variante VAR-189
    Allora Con un server collegato che offre un assistente compare il provider «Server Qamille», senza chiave.

  # docs/ux-flows/flussi/impostazioni-assistente.md · Varianti e casi limite
  @ux
  Scenario: VAR-190 UX-055 · Se il server cambia il provider a cui inoltra, la sezione lo dice e chiede «Conferma» prima…
    Dato lo stato iniziale ripristinato di UX-055 «Impostazioni: assistente» con i dati della ricetta
    Quando eseguo «Impostazioni: assistente» nella condizione indicata dalla variante VAR-190
    Allora Se il server cambia il provider a cui inoltra, la sezione lo dice e chiede «Conferma» prima di continuare.

  # docs/ux-flows/flussi/impostazioni-assistente.md · Varianti e casi limite
  @ux
  Scenario: VAR-191 UX-055 · Sotto, «Riassunti delle conversazioni» si accende per ogni account dopo avere letto quale…
    Dato lo stato iniziale ripristinato di UX-055 «Impostazioni: assistente» con i dati della ricetta
    Quando eseguo «Impostazioni: assistente» nella condizione indicata dalla variante VAR-191
    Allora Sotto, «Riassunti delle conversazioni» si accende per ogni account dopo avere letto quale servizio riceve il testo e i limiti giornalieri. Nell’anteprima il servizio è di prova.

  # docs/ux-flows/flussi/impostazioni-calcolo.md · Varianti e casi limite
  @ux
  Scenario: VAR-192 UX-056 · Esiti della verifica: server non raggiungibile, non è un server Qamille, versione incompatibile
    Dato lo stato iniziale ripristinato di UX-056 «Impostazioni: collegarsi a un server di calcolo» con i dati della ricetta
    Quando eseguo «Impostazioni: collegarsi a un server di calcolo» nella condizione indicata dalla variante VAR-192
    Allora Esiti della verifica: server non raggiungibile, non è un server Qamille, versione incompatibile.

  # docs/ux-flows/flussi/impostazioni-calcolo.md · Varianti e casi limite
  @ux
  Scenario: VAR-193 UX-056 · All’accesso: password sbagliata, password temporanea da cambiare, limite di dispositivi…
    Dato lo stato iniziale ripristinato di UX-056 «Impostazioni: collegarsi a un server di calcolo» con i dati della ricetta
    Quando eseguo «Impostazioni: collegarsi a un server di calcolo» nella condizione indicata dalla variante VAR-193
    Allora All’accesso: password sbagliata, password temporanea da cambiare, limite di dispositivi raggiunto (se ne disattiva uno).

  # docs/ux-flows/flussi/impostazioni-calcolo.md · Varianti e casi limite
  @ux
  Scenario: VAR-194 UX-056 · Per un server con un certificato della propria organizzazione si apre «Autorità di…
    Dato lo stato iniziale ripristinato di UX-056 «Impostazioni: collegarsi a un server di calcolo» con i dati della ricetta
    Quando eseguo «Impostazioni: collegarsi a un server di calcolo» nella condizione indicata dalla variante VAR-194
    Allora Per un server con un certificato della propria organizzazione si apre «Autorità di certificazione personalizzata», si incolla il «Certificato PEM della tua organizzazione» e si preme «Usa questo certificato».

  # docs/ux-flows/flussi/impostazioni-calcolo.md · Varianti e casi limite
  @ux
  Scenario: VAR-195 UX-056 · Da collegati la sezione mostra il server, che cosa fa («Ricerca per significato»,…
    Dato lo stato iniziale ripristinato di UX-056 «Impostazioni: collegarsi a un server di calcolo» con i dati della ricetta
    Quando eseguo «Impostazioni: collegarsi a un server di calcolo» nella condizione indicata dalla variante VAR-195
    Allora Da collegati la sezione mostra il server, che cosa fa («Ricerca per significato», «Trascrizione delle riunioni», «Assistente»: attiva, in preparazione o non configurata, senza nomi né misure di modelli), i propri dispositivi («Disattiva»), «Cambia password», «Esci da questo dispositivo» ed «Elimina account». Come si ottiene ogni funzione lo decide chi gestisce il server, nella sua pagina `/admin`.

  # docs/ux-flows/flussi/impostazioni-calcolo.md · Varianti e casi limite
  @ux
  Scenario: VAR-196 UX-056 · Nell’edizione Professional il server è già pronto: la sezione si chiama «Account Qamille»,…
    Dato lo stato iniziale ripristinato di UX-056 «Impostazioni: collegarsi a un server di calcolo» con i dati della ricetta
    Quando eseguo «Impostazioni: collegarsi a un server di calcolo» nella condizione indicata dalla variante VAR-196
    Allora Nell’edizione Professional il server è già pronto: la sezione si chiama «Account Qamille», non ha la scelta del calcolo né le funzioni del server e mostra l’abbonamento, il consumo del mese, i piani e l’account.

  # docs/ux-flows/flussi/impostazioni-agenti.md · Varianti e casi limite
  @ux
  Scenario: VAR-197 UX-057 · Ci sono due salvataggi
    Dato lo stato iniziale ripristinato di UX-057 «Impostazioni: accesso degli agenti (MCP)» con i dati della ricetta
    Quando eseguo «Impostazioni: accesso degli agenti (MCP)» nella condizione indicata dalla variante VAR-197
    Allora Ci sono due salvataggi. «Salva modifiche» registra il livello generale, che è il limite massimo. Nell’app «Salva permessi assistenti» registra i permessi del profilo. Nell’anteprima questo secondo pulsante è disabilitato.

  # docs/ux-flows/flussi/impostazioni-agenti.md · Varianti e casi limite
  @ux
  Scenario: VAR-198 UX-057 · Controlla «Consenti elaborazione AI di messaggi e meeting» e «Consenti eliminazione…
    Dato lo stato iniziale ripristinato di UX-057 «Impostazioni: accesso degli agenti (MCP)» con i dati della ricetta
    Quando eseguo «Impostazioni: accesso degli agenti (MCP)» nella condizione indicata dalla variante VAR-198
    Allora Controlla «Consenti elaborazione AI di messaggi e meeting» e «Consenti eliminazione definitiva delle bozze» per ciascun profilo prima di usarlo.

  # docs/ux-flows/flussi/impostazioni-agenti.md · Varianti e casi limite
  @ux
  Scenario: VAR-199 UX-057 · Le azioni fatte dagli assistenti portano l’etichetta «Assistente» in Cronologia delle attività
    Dato lo stato iniziale ripristinato di UX-057 «Impostazioni: accesso degli agenti (MCP)» con i dati della ricetta
    Quando eseguo «Impostazioni: accesso degli agenti (MCP)» nella condizione indicata dalla variante VAR-199
    Allora Le azioni fatte dagli assistenti portano l’etichetta «Assistente» in Cronologia delle attività.

  # docs/ux-flows/flussi/impostazioni-agenti.md · Nell’app installata
  @windows @apart
  Scenario: NAT-017 UX-057 · L’installazione negli assistenti scrive nei loro file di configurazione sul computer:…
    Dato lo stato iniziale ripristinato di UX-057 «Impostazioni: accesso degli agenti (MCP)» nel programma installato
    Quando eseguo «Impostazioni: accesso degli agenti (MCP)» nella condizione indicata dalla variante NAT-017
    Allora L’installazione negli assistenti scrive nei loro file di configurazione sul computer: nell’anteprima i pulsanti sono spenti («Anteprima web»).

  # docs/ux-flows/flussi/impostazioni-agenti.md · Nell’app installata
  @windows @apart
  Scenario: NAT-018 UX-057 · Il processo in background dell’MCP esiste solo nell’app installata
    Dato lo stato iniziale ripristinato di UX-057 «Impostazioni: accesso degli agenti (MCP)» nel programma installato
    Quando eseguo «Impostazioni: accesso degli agenti (MCP)» nella condizione indicata dalla variante NAT-018
    Allora Il processo in background dell’MCP esiste solo nell’app installata.

  # docs/ux-flows/flussi/impostazioni-rubrica.md · Varianti e casi limite
  @ux
  Scenario: VAR-200 UX-058 · Una rubrica senza spunta non si sincronizza più con Google («Aggiorna ora» la salta); le…
    Dato lo stato iniziale ripristinato di UX-058 «Impostazioni: rubriche» con i dati della ricetta
    Quando eseguo «Impostazioni: rubriche» nella condizione indicata dalla variante VAR-200
    Allora Una rubrica senza spunta non si sincronizza più con Google («Aggiorna ora» la salta); le schede già scaricate restano.

  # docs/ux-flows/flussi/impostazioni-rubrica.md · Varianti e casi limite
  @ux
  Scenario: VAR-201 UX-058 · Le rubriche «Google · altri» sono in sola lettura: non hanno «Scrittura consentita»
    Dato lo stato iniziale ripristinato di UX-058 «Impostazioni: rubriche» con i dati della ricetta
    Quando eseguo «Impostazioni: rubriche» nella condizione indicata dalla variante VAR-201
    Allora Le rubriche «Google · altri» sono in sola lettura: non hanno «Scrittura consentita».

  # docs/ux-flows/flussi/impostazioni-riunioni.md · Varianti e casi limite
  @ux
  Scenario: VAR-202 UX-059 · Con il server di calcolo non c’è un modello da scegliere: trascrive quello del server
    Dato lo stato iniziale ripristinato di UX-059 «Impostazioni: riunioni» con i dati della ricetta
    Quando eseguo «Impostazioni: riunioni» nella condizione indicata dalla variante VAR-202
    Allora Con il server di calcolo non c’è un modello da scegliere: trascrive quello del server. In Professional manca anche «Motore di trascrizione», salvo che fosse già scelto il servizio esterno.

  # docs/ux-flows/flussi/impostazioni-riunioni.md · Varianti e casi limite
  @ux
  Scenario: VAR-203 UX-059 · Il motore esterno invia l’audio al provider compatibile con OpenAI impostato in Assistente
    Dato lo stato iniziale ripristinato di UX-059 «Impostazioni: riunioni» con i dati della ricetta
    Quando eseguo «Impostazioni: riunioni» nella condizione indicata dalla variante VAR-203
    Allora Il motore esterno invia l’audio al provider compatibile con OpenAI impostato in Assistente. Richiede «Modello remoto». Con il server di calcolo l’audio va invece a quel server.

  # docs/ux-flows/flussi/impostazioni-riunioni.md · Varianti e casi limite
  @ux
  Scenario: VAR-204 UX-059 · Un dispositivo scelto e poi scollegato è segnalato come «Dispositivo non collegato»
    Dato lo stato iniziale ripristinato di UX-059 «Impostazioni: riunioni» con i dati della ricetta
    Quando eseguo «Impostazioni: riunioni» nella condizione indicata dalla variante VAR-204
    Allora Un dispositivo scelto e poi scollegato è segnalato come «Dispositivo non collegato».

  # docs/ux-flows/flussi/impostazioni-riunioni.md · Varianti e casi limite
  @ux
  Scenario: VAR-205 UX-059 · «Conserva l’audio» riguarda le nuove registrazioni
    Dato lo stato iniziale ripristinato di UX-059 «Impostazioni: riunioni» con i dati della ricetta
    Quando eseguo «Impostazioni: riunioni» nella condizione indicata dalla variante VAR-205
    Allora «Conserva l’audio» riguarda le nuove registrazioni. La pulizia dell’audio già salvato è separata e chiede conferma per le riunioni già trascritte. Le trascrizioni restano.

  # docs/ux-flows/flussi/impostazioni-rimuovere-account.md · Varianti e casi limite
  @ux
  Scenario: VAR-206 UX-060 · Se confermi, perdi anche le azioni annullabili e tutte le bozze locali della casella
    Dato lo stato iniziale ripristinato di UX-060 «Controllare cosa si perde rimuovendo una casella» con i dati della ricetta
    Quando eseguo «Controllare cosa si perde rimuovendo una casella» nella condizione indicata dalla variante VAR-206
    Allora Se confermi, perdi anche le azioni annullabili e tutte le bozze locali della casella. Salva prima quelle da conservare.

  # docs/ux-flows/flussi/impostazioni-rimuovere-account.md · Varianti e casi limite
  @ux
  Scenario: VAR-207 UX-060 · Per una casella sincronizzata l’allineamento successivo riuscito rimuove anche la…
    Dato lo stato iniziale ripristinato di UX-060 «Controllare cosa si perde rimuovendo una casella» con i dati della ricetta
    Quando eseguo «Controllare cosa si perde rimuovendo una casella» nella condizione indicata dalla variante VAR-207
    Allora Per una casella sincronizzata l’allineamento successivo riuscito rimuove anche la configurazione dal server Qamille. Sugli altri computer puoi scegliere se tenerla.
