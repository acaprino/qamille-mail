// Settings: one flow per section of the settings' sidebar.
const category = 'Impostazioni';
const sidebar = (page) => page.getByRole('navigation', { name: 'Barra laterale' });
const settings = async (page, section) => {
  await sidebar(page).getByRole('button', { name: 'Impostazioni' }).click();
  await page.getByRole('heading', { name: 'Impostazioni', level: 1 }).waitFor();
  if (section) await sidebar(page).getByRole('button', { name: section, exact: true }).click();
};
const main = (page) => page.getByRole('main', { name: 'Impostazioni' });
const base = ['desktop/src/components/Settings.tsx'];

export default [
  {
    id: 'impostazioni-generali',
    title: 'Impostazioni generali: nome, lingua, posta e interfaccia',
    category,
    page: 'Impostazioni › Generali',
    summary: 'Cambia nome, fuso, lingua, tempo per annullare, aspetto e scorciatoie, e salva.',
    goal: 'Le Impostazioni hanno le loro sezioni nella barra laterale, al posto delle cartelle. «Generali» raccoglie identità e lingua, posta e interfaccia e, nell’app installata, le opzioni di Windows. Le modifiche di un modulo restano in sospeso finché non si preme «Salva modifiche»; uscire prima apre la domanda «Vuoi salvare le modifiche?».',
    diagram: `
flowchart TD
  A[Barra laterale → «Impostazioni»] --> B[Sezione «Generali»]
  B -->|cambia un campo| C[«Salva modifiche» acceso]
  C -->|«Salva modifiche»| D[«Impostazioni salvate»]
  C -->|«Annulla modifiche»| B
  C -->|va in un’altra pagina| E{«Vuoi salvare le modifiche?»}
  E -->|«Salva»| D
  E -->|«Annulla modifiche»| F[La pagina scelta, modifiche perse]
  E -->|«Continua a modificare»| C
  B -->|Lingua, Aspetto, Scorciatoie a un tasto| G[Si applicano subito]`,
    steps: [
      {
        user: 'Fa clic su «Impostazioni» in fondo alla barra laterale',
        see: 'La barra laterale mostra le sezioni in quattro gruppi (Generale, Posta, Intelligenza, Moduli). Si apre «Generali»: «Identità e lingua» e «Posta e interfaccia». «Salva modifiche» è spento.',
        shot: 'generali',
        settle: 600,
        run: async (page) => {
          await settings(page);
          await main(page).getByRole('group', { name: 'Identità e lingua' }).waitFor();
        },
      },
      {
        user: 'Cambia «Il tuo nome»',
        see: '«Salva modifiche» si accende e accanto compare «Annulla modifiche».',
        shot: 'modifica-in-sospeso',
        run: async (page) => {
          await main(page).getByRole('textbox', { name: 'Il tuo nome' }).fill('Alex Conti');
          await main(page).getByRole('button', { name: 'Salva modifiche' }).waitFor();
        },
      },
      {
        user: 'Fa clic su «Posta» nella barra del titolo senza salvare',
        see: 'La finestra «Vuoi salvare le modifiche?» offre tre scelte: «Annulla modifiche», «Continua a modificare» e «Salva».',
        shot: 'modifiche-non-salvate',
        run: async (page) => {
          await page.getByRole('navigation', { name: 'Navigazione principale' }).getByRole('button', { name: 'Posta' }).click();
          await page.getByRole('dialog', { name: 'Vuoi salvare le modifiche?' }).waitFor();
        },
      },
      {
        user: 'Preme «Salva»',
        see: 'Le impostazioni vengono salvate, un avviso lo conferma e si arriva alla pagina scelta.',
        shot: 'salvate',
        settle: 700,
        run: async (page) => {
          await page.getByRole('dialog', { name: 'Vuoi salvare le modifiche?' }).getByRole('button', { name: 'Salva', exact: true }).click();
          await page.getByRole('heading', { name: 'Posta in arrivo', level: 1 }).waitFor();
        },
      },
      {
        user: 'Torna in Impostazioni e apre «Tempo per annullare»',
        see: 'I tempi possibili per annullare un’azione o un invio: 5, 10, 15, 20 o 30 secondi.',
        shot: 'tempo-per-annullare',
        run: async (page) => {
          await page.clock.fastForward(8000);
          await settings(page);
          await main(page).getByRole('combobox', { name: 'Tempo per annullare' }).click();
          await page.getByRole('option').first().waitFor();
        },
      },
    ],
    variants: [
      'Menu utente in fondo alla barra laterale → «Impostazioni», o palette dei comandi → «Impostazioni».',
      '«Lingua», «Aspetto» e «Scorciatoie a un tasto» si applicano subito, senza «Salva modifiche».',
      '«Fuso orario» apre una ricerca per città o fuso; «Formato regionale» decide come si scrivono date e numeri.',
      '«Aspetto»: Automatico (come Windows), Chiaro, Scuro. Il pulsante «Attiva o disattiva l’aspetto scuro» nella barra del titolo passa da chiaro a scuro e viceversa.',
      'Chiudere la finestra con modifiche in sospeso apre la stessa domanda.',
    ],
    native: [
      'Nell’app installata «Generali» ha anche: «Chiudendo la finestra, Qamille resta nell’area di notifica», «Avvia Qamille all’accesso a Windows», le «Notifiche di Windows» (posta nuova, invii programmati non riusciti, accessi da rinnovare) e «Link mailto degli altri programmi».',
    ],
    sources: [...base, 'desktop/src/components/UnsavedDialog.tsx', 'desktop/src/components/DesktopSettings.tsx', 'desktop/src/components/NotificationSettings.tsx', 'desktop/src/components/MailtoSettings.tsx', 'desktop/src/lib/regional.ts'],
  },
  {
    id: 'impostazioni-colori',
    title: 'Impostazioni: colori e densità',
    category,
    page: 'Impostazioni › Colori e densità',
    summary: 'Sceglie il colore di accento, il tono e la densità dell’interfaccia.',
    goal: 'L’aspetto è di Sigrid; di Qamille si scelgono l’accento, il tono dei colori e la densità. Ogni scelta si applica subito a tutta l’app, senza salvare.',
    diagram: `
flowchart TD
  A[Impostazioni → «Colori e densità»] --> B[Colore di accento: 18 colori]
  A --> C[Tono: Tenue, Equilibrato, Vivace]
  A --> D[Densità: Compatta, Normale, Ampia]
  B --> E[Tutta l’interfaccia cambia subito]
  C --> E
  D --> E
  B -->|«Blu oceano di Qamille»| F[Torna all’accento predefinito]`,
    steps: [
      {
        user: 'Apre Impostazioni → «Colori e densità»',
        see: 'Tre gruppi di scelte: Colore di accento, Tono, Densità. Il pulsante «Blu oceano di Qamille» è spento finché l’accento è quello predefinito.',
        shot: 'colori',
        settle: 600,
        run: async (page) => {
          await settings(page, 'Colori e densità');
          await main(page).getByRole('radiogroup', { name: 'Colore di accento' }).waitFor();
        },
      },
      {
        user: 'Sceglie l’accento «Smeraldo»',
        see: 'Pulsanti, voce attiva della barra laterale e tinte delle superfici passano subito al nuovo colore.',
        shot: 'accento',
        settle: 600,
        run: async (page) => {
          // Sigrid's radio: the <input> is visually hidden, the click goes on its <label>.
          await main(page).getByRole('radiogroup', { name: 'Colore di accento' }).locator('label', { has: page.getByRole('radio', { name: 'Smeraldo' }) }).click();
        },
      },
      {
        user: 'Sceglie la densità «Ampia»',
        see: 'Righe e controlli diventano più alti in tutta l’app.',
        shot: 'densita',
        settle: 600,
        run: async (page) => {
          await main(page).getByRole('radiogroup', { name: 'Densità' }).getByText('Ampia', { exact: true }).click();
        },
      },
    ],
    variants: ['La scelta resta salvata su questo computer.', 'Chiaro e scuro si scelgono in Generali → «Aspetto» o dalla barra del titolo.'],
    sources: [...base, 'desktop/src/ui/LookSettings.tsx', 'desktop/src/theme/look.ts', 'desktop/src/theme/apply-look.ts'],
  },
  {
    id: 'impostazioni-account',
    title: 'Impostazioni: collegare un account di posta',
    category,
    page: 'Impostazioni › Account',
    summary: 'Vede le caselle collegate, ne aggiunge una con Google e protegge le credenziali.',
    goal: 'La sezione «Account» elenca le caselle collegate e collega quelle nuove. La via normale è «Accedi con Google», che passa dal browser; in alternativa una password per le app. In fondo, la frase di trasferimento che permette di portare le credenziali su un altro computer.',
    diagram: `
flowchart TD
  A[Impostazioni → «Account»] --> B[Elenco «Account collegati»]
  A -->|«Accedi con Google»| C[Browser: consenso di Google]
  C -->|consenso dato| D[«Account Google collegato», prima sincronizzazione]
  C -->|annullato o scaduto| A
  A -->|«Come attivare l’accesso Google»| E[Guida passo per passo]
  A -->|«Usa una password per le app di Google»| F[Indirizzo e password per le app → «Collega account»]
  A -->|«Opzioni sviluppatore»| G[ID client e client secret propri]
  A -->|«Imposta una frase di trasferimento»| H[Nuova frase, ripetuta → «Salva la frase»]`,
    steps: [
      {
        user: 'Apre Impostazioni → «Account»',
        see: 'Le caselle collegate (nell’anteprima sono due, di esempio), la sincronizzazione delle caselle tra computer, «Accedi con Google» e, in fondo, «Credenziali».',
        shot: 'account',
        settle: 600,
        run: async (page) => {
          await settings(page, 'Account');
          await main(page).getByRole('list', { name: 'Account collegati' }).waitFor();
        },
      },
      {
        user: 'Apre «Come attivare l’accesso Google»',
        see: 'Una finestra spiega i passi da fare una volta sola nella console di Google (circa 15 minuti), con i collegamenti alle pagine giuste; «Inserisci credenziali» porta alle opzioni sviluppatore.',
        shot: 'guida-google',
        settle: 600,
        run: async (page) => {
          await main(page).getByRole('button', { name: /Come attivare l.accesso Google/ }).click();
        },
      },
      {
        user: 'Apre «Usa una password per le app di Google»',
        see: 'Il modulo alternativo: indirizzo, password per le app e «Collega account».',
        shot: 'password-per-le-app',
        settle: 500,
        run: async (page) => {
          await page.keyboard.press('Escape');
          await main(page).getByRole('button', { name: 'Usa una password per le app di Google' }).click();
          await main(page).getByRole('button', { name: 'Collega account' }).scrollIntoViewIfNeeded();
        },
      },
      {
        user: 'Scorre fino a «Credenziali» e preme «Imposta una frase di trasferimento»',
        see: 'Due campi per la frase e la sua ripetizione, «Salva la frase» e «Annulla».',
        shot: 'frase-di-trasferimento',
        settle: 500,
        run: async (page) => {
          await main(page).getByRole('button', { name: 'Imposta una frase di trasferimento' }).click();
          await main(page).getByRole('button', { name: 'Salva la frase' }).scrollIntoViewIfNeeded();
        },
      },
    ],
    variants: [
      '«Accedi con Google» mostra l’avanzamento («Mostra avanzamento accesso») mentre aspetta il browser; al ritorno un avviso dice «Account Google collegato».',
      'Senza account la Posta mostra «Collega un account», che porta qui.',
      'Con un server Qamille collegato, «Sincronizza le caselle tra i miei computer» porta le stesse caselle sugli altri computer; una casella rimossa altrove chiede «Rimuovi anche qui» o «Tienila solo qui».',
      'Un accesso revocato da Google lo dice sulla casella: «Accesso revocato: ricollega la casella con Google».',
      'Rimuovere una casella con bozze aperte chiede prima di controllarle («Controlla le bozze»).',
    ],
    native: ['«Accedi con Google» apre il browser di sistema e aspetta il ritorno: nell’anteprima non si può completare.'],
    sources: [...base, 'desktop/src/components/GoogleSignInDialog.tsx', 'desktop/src/components/GoogleSetupGuide.tsx', 'desktop/src/components/MailboxSync.tsx', 'desktop/src/components/VaultSettings.tsx', 'docs/oauth-google.md'],
  },
  {
    id: 'impostazioni-firme',
    title: 'Impostazioni: firme e alias',
    category,
    page: 'Impostazioni › Firme e alias',
    summary: 'Crea una firma, la assegna a un indirizzo e aggiunge un alias mittente.',
    goal: 'Le firme sono un elenco a parte; ogni indirizzo mittente sceglie quale usare e se metterla prima o dopo il testo citato. Gli alias sono altri indirizzi «Da» della stessa casella.',
    diagram: `
flowchart TD
  A[Impostazioni → «Firme e alias»] -->|«Nuova firma»| B[«Nuova firma» o «Modifica firma»: nome e testo, Grafica / HTML / Affiancata]
  B -->|«Salva firma»| C[Firma nell’elenco]
  A -->|clic su una firma| B
  A -->|«Elimina firma …»| D[Firma eliminata]
  A -->|sceglie un indirizzo in «Mittenti»| E[«Modifica mittente»: firma predefinita e posizione]
  E -->|«Salva mittente»| A
  A -->|«Aggiungi alias»| F[Indirizzo e nome dell’alias]`,
    steps: [
      {
        user: 'Apre Impostazioni → «Firme e alias»',
        see: 'In alto l’elenco delle firme con «Nuova firma»; sotto «Firma per indirizzo», con l’account, i suoi mittenti e «Aggiungi alias».',
        shot: 'firme',
        settle: 700,
        run: async (page) => {
          await settings(page, 'Firme e alias');
          await main(page).getByRole('list', { name: 'Firme' }).waitFor();
        },
      },
      {
        user: 'Fa clic sulla firma «Work»',
        see: 'La finestra «Modifica firma»: nome e testo, in tre modi (Grafica, HTML, Affiancata), e «Salva firma».',
        shot: 'editor-firma',
        settle: 800,
        run: async (page) => {
          await main(page).getByRole('list', { name: 'Firme' }).getByRole('button', { name: 'Work', exact: true }).click();
        },
      },
      {
        user: 'Seleziona l’indirizzo nell’elenco «Mittenti»',
        see: 'La finestra «Modifica mittente»: la firma predefinita di quell’indirizzo e la posizione («Dopo il mio testo» o «In fondo alla conversazione»), con «Salva mittente».',
        shot: 'firma-per-indirizzo',
        settle: 600,
        run: async (page) => {
          await page.keyboard.press('Escape');
          await main(page).getByRole('list', { name: 'Mittenti' }).getByRole('button').first().click();
        },
      },
    ],
    variants: [
      'La firma predefinita può essere «Ultima usata» (solo per l’indirizzo principale), una firma precisa o «Nessuna firma».',
      'Gli alias di Gmail si possono importare dall’account.',
      'Nel compositore la firma si cambia messaggio per messaggio dal selettore «Firma».',
    ],
    sources: [...base, 'desktop/src/components/SignatureSettings.tsx', 'desktop/tests/signatures.mjs', 'desktop/tests/senders.mjs'],
  },
  {
    id: 'impostazioni-archivio',
    title: 'Impostazioni: archivio locale',
    category,
    page: 'Impostazioni › Archivio locale',
    summary: 'Decide quanta posta tenere sul computer per ogni account e vede lo spazio usato.',
    goal: 'Per ogni account si sceglie un limite all’archivio locale e se tenere tutta la posta offline. La sezione mostra lo spazio usato, quanto è protetto e quanto si può liberare.',
    diagram: `
flowchart TD
  A[Impostazioni → «Archivio locale»] --> B[Sceglie l’account]
  B --> C[«Archivio locale»: limite]
  B --> D[«Tieni tutta la posta offline»]
  C --> E[«Salva l’archivio dell’account»]
  D --> E
  B -->|«Aggiorna lo stato dell’archivio»| F[Spazio usato ricalcolato]`,
    steps: [
      {
        user: 'Apre Impostazioni → «Archivio locale»',
        see: 'L’account scelto, il limite, l’interruttore per la copia offline e lo spazio usato.',
        shot: 'archivio',
        settle: 700,
        run: async (page) => {
          await settings(page, 'Archivio locale');
          await main(page).getByRole('combobox', { name: 'Archivio locale' }).waitFor();
        },
      },
      {
        user: 'Apre «Archivio locale»',
        see: 'Due scelte: «Limitato», che chiede il tetto, e «Illimitato».',
        shot: 'limite',
        run: async (page) => {
          await main(page).getByRole('combobox', { name: 'Archivio locale' }).click();
          await page.getByRole('option').first().waitFor();
        },
      },
    ],
    variants: [
      'Abbassare il limite sotto lo spazio già usato chiede conferma prima di togliere posta dal computer: la posta resta sul server di posta.',
      'I componenti condivisi (il modello di ricerca) non contano nel limite.',
    ],
    sources: [...base, 'desktop/src/components/AccountStorage.tsx', 'desktop/tests/account-storage.mjs'],
  },
  {
    id: 'impostazioni-ricerca',
    title: 'Impostazioni: indice della ricerca',
    category,
    page: 'Impostazioni › Ricerca',
    summary: 'Segue l’indicizzazione della posta per account, la mette in pausa e la riprende.',
    goal: 'La ricerca per parole funziona sempre; quella per significato ha bisogno di un indice costruito da un server di calcolo. La sezione mostra, per ogni casella, a che punto sono il censimento delle email e l’indice, e permette di metterli in pausa.',
    diagram: `
flowchart TD
  A[Impostazioni → «Ricerca»] --> B[Una scheda per casella]
  B --> C{Server di calcolo?}
  C -->|no| D[«Ricerca per significato: serve un server»]
  C -->|sì| E[Avanzamento dell’indice]
  B -->|«Pausa» / «Riprendi»| F[Censimento fermo o ripartito]
  E -->|il server ha cambiato modello| G[«Reindicizza»]`,
    steps: [
      {
        user: 'Apre Impostazioni → «Ricerca»',
        see: 'Per ogni casella: lo stato della ricerca per significato, la barra del censimento delle email e «Pausa».',
        shot: 'ricerca',
        settle: 700,
        run: async (page) => {
          await settings(page, 'Ricerca');
          await main(page).getByRole('heading', { name: 'Indice completo della posta' }).waitFor();
        },
      },
    ],
    variants: [
      'Senza server ogni casella dice «Ricerca per significato: serve un server»; il server si collega in Impostazioni → «Calcolo».',
      'L’opzione per includere Spam e Cestino nell’indice sta qui, per casella.',
      'L’avanzamento dell’indicizzazione compare anche in Cronologia delle attività.',
    ],
    sources: [...base, 'desktop/src/components/IndexingSettings.tsx', 'docs/indicizzazione-completa.md'],
  },
  {
    id: 'impostazioni-assistente',
    title: 'Impostazioni: assistente',
    category,
    page: 'Impostazioni › Assistente',
    summary: 'Sceglie chi scrive riassunti e risposte: regole offline, un provider con chiave, il server.',
    goal: 'La sezione «Scrittura e risposte» decide quale modello serve i riassunti dei messaggi, le sintesi delle riunioni e l’Assistente. Di base lavora offline con regole integrate; un provider esterno chiede modello e chiave.',
    diagram: `
flowchart TD
  A[Impostazioni → «Assistente»] --> B[«Provider»]
  B -->|Regole integrate · offline| C[Nessun altro campo]
  B -->|provider con chiave| D[Modello, indirizzo, Chiave API]
  B -->|server Qamille| E[Consenso al provider del server]
  D --> F[«Salva modifiche»]
  E -->|il server cambia provider| G[«Conferma» il nuovo provider]`,
    steps: [
      {
        user: 'Apre Impostazioni → «Assistente»',
        see: 'La sezione «Scrittura e risposte» con il campo «Provider» e il provider attuale («Regole integrate · offline»).',
        shot: 'assistente',
        settle: 600,
        run: async (page) => {
          await settings(page, 'Assistente');
          await main(page).getByRole('combobox', { name: 'Provider' }).waitFor();
        },
      },
      {
        user: 'Apre «Provider»',
        see: 'L’elenco dei provider disponibili.',
        shot: 'provider',
        run: async (page) => {
          await main(page).getByRole('combobox', { name: 'Provider' }).click();
          await page.getByRole('option').first().waitFor();
        },
      },
      {
        user: 'Sceglie «Compatibile con OpenAI»',
        see: 'Compaiono i campi del provider: Modello, Endpoint e Chiave API. «Salva modifiche» si accende.',
        shot: 'provider-con-chiave',
        settle: 500,
        run: async (page) => {
          await page.getByRole('option', { name: /OpenAI/ }).first().click();
        },
      },
    ],
    variants: [
      'La chiave API è salvata in modo sicuro: lasciando vuoto il campo resta quella di prima. Cambiando destinazione la chiave precedente viene rimossa.',
      'Con un server collegato che offre un assistente compare il provider «Server Qamille», senza chiave.',
      'Se il server cambia il provider a cui inoltra, la sezione lo dice e chiede «Conferma» prima di continuare.',
    ],
    sources: [...base, 'desktop/src/lib/assistant-server.ts', 'desktop/tests/assistant-server-ui.mjs'],
  },
  {
    id: 'impostazioni-calcolo',
    title: 'Impostazioni: collegarsi a un server di calcolo',
    category,
    page: 'Impostazioni › Calcolo',
    summary: 'Collega Qamille a un server: indirizzo, verifica, consenso, accesso.',
    goal: 'Indicizzazione, ricerca per significato e trascrizione girano su un server Qamille. Una procedura guidata lo collega: si scrive l’indirizzo, Qamille lo verifica, si leggono le condizioni e si accede con il proprio account.',
    diagram: `
flowchart TD
  A[Impostazioni → «Calcolo»] -->|«Collegati a un server»| B[Indirizzo del server]
  B --> C{Verifica}
  C -->|non risponde / non è Qamille / versione incompatibile| B
  C -->|«Server Qamille trovato»| D[«Avanti»: «Prima di collegarti» → «Acconsento, continua»]
  D --> E[Accesso: utente e password]
  E -->|password sbagliata| E
  E -->|password temporanea| F[Nuova password]
  E -->|troppi dispositivi| G[Disattiva un dispositivo]
  E -->|ok| H[Collegato: calcolo sul server]`,
    steps: [
      {
        user: 'Apre Impostazioni → «Calcolo»',
        see: 'Lo stato attuale («Nessun server»), a che cosa serve il server e «Collegati a un server».',
        shot: 'calcolo',
        settle: 600,
        run: async (page) => {
          await settings(page, 'Calcolo');
          await main(page).getByRole('button', { name: 'Collegati a un server' }).waitFor();
        },
      },
      {
        user: 'Preme «Collegati a un server» e scrive l’indirizzo',
        see: 'Qamille prova il server mentre si scrive e dice l’esito sotto il campo: «Server Qamille trovato».',
        shot: 'indirizzo',
        settle: 900,
        run: async (page) => {
          await main(page).getByRole('button', { name: 'Collegati a un server' }).click();
          await page.getByLabel(/Indirizzo/).fill('https://calcolo.ufficio.it');
          await page.getByText(/Server Qamille trovato/).waitFor();
        },
      },
      {
        user: 'Preme «Avanti»',
        see: '«Prima di collegarti»: il testo dice che cosa verrà inviato al server (mail, allegati, audio delle riunioni) e che non viene conservato. Si prosegue con «Acconsento, continua».',
        shot: 'consenso',
        settle: 700,
        run: async (page) => {
          await page.getByRole('button', { name: 'Avanti', exact: true }).click();
        },
      },
    ],
    variants: [
      'Esiti della verifica: server non raggiungibile, non è un server Qamille, versione incompatibile.',
      'All’accesso: password sbagliata, password temporanea da cambiare, limite di dispositivi raggiunto (se ne disattiva uno).',
      'Per un server con un certificato della propria organizzazione si apre «Autorità di certificazione personalizzata», si incolla il «Certificato PEM della tua organizzazione» e si preme «Usa questo certificato».',
      'Da collegati la sezione mostra il server, i propri dispositivi («Disattiva»), «Cambia password», «Esci da questo dispositivo» ed «Elimina account».',
      'Nell’edizione Professional il server è già scelto e la sezione mostra l’abbonamento, il consumo del mese e i piani.',
    ],
    sources: [...base, 'desktop/src/components/ComputeSettings.tsx', 'desktop/src/components/server-connect/ServerConnect.tsx', 'desktop/src/components/SubscriptionPanel.tsx', 'desktop/src/lib/server-connect.ts', 'desktop/tests/server-connect.mjs', 'docs/server-sul-pc.md'],
  },
  {
    id: 'impostazioni-agenti',
    title: 'Impostazioni: accesso degli agenti (MCP)',
    category,
    page: 'Impostazioni › Accesso agenti',
    summary: 'Decide che cosa può fare un assistente esterno e lo installa in Codex o Claude.',
    goal: 'Qamille espone la posta, il calendario e le riunioni agli assistenti esterni tramite MCP. Qui si sceglie il livello di accesso, i permessi di ogni profilo e in quali assistenti installare il collegamento e la skill.',
    diagram: `
flowchart TD
  A[Impostazioni → «Accesso agenti»] --> B[«Livello di accesso»]
  B --> B1[Solo lettura]
  B --> B2[Lettura e organizzazione]
  B --> B3[Lettura, organizzazione e invio]
  A --> C[Permessi del profilo: account, calendari, elaborazione AI, eliminazione bozze]
  C --> D[«Salva permessi assistenti»]
  A --> E[«Installa negli assistenti»: collegamento MCP e skill]
  E --> F[«Installa» / «Controlla installazione» per ogni assistente]`,
    steps: [
      {
        user: 'Apre Impostazioni → «Accesso agenti»',
        see: 'In alto il livello di accesso; sotto i permessi del profilo e lo stato del processo in background; poi «Installa negli assistenti».',
        shot: 'accesso-agenti',
        settle: 700,
        run: async (page) => {
          await settings(page, 'Accesso agenti');
          await main(page).getByRole('combobox', { name: 'Livello di accesso' }).waitFor();
        },
      },
      {
        user: 'Apre «Livello di accesso»',
        see: 'Tre livelli: solo lettura, lettura e organizzazione, lettura, organizzazione e invio.',
        shot: 'livelli',
        run: async (page) => {
          await main(page).getByRole('combobox', { name: 'Livello di accesso' }).click();
          await page.getByRole('option', { name: 'Solo lettura' }).waitFor();
        },
      },
      {
        user: 'Scorre fino a «Installa negli assistenti»',
        see: 'Per ogni assistente (Codex, Claude Code…) che cosa si installa e il pulsante per farlo o per controllare l’installazione.',
        shot: 'installa',
        settle: 500,
        run: async (page) => {
          await page.keyboard.press('Escape');
          await main(page).getByRole('heading', { name: 'Installa negli assistenti' }).scrollIntoViewIfNeeded();
          await main(page).getByRole('list', { name: 'Assistenti' }).scrollIntoViewIfNeeded();
        },
      },
    ],
    variants: [
      'Il profilo «default» vale per ogni assistente che non ne dichiara uno.',
      '«Consenti elaborazione AI di messaggi e meeting» e «Consenti eliminazione definitiva delle bozze» sono spenti finché la persona non li accende.',
      'Le azioni fatte dagli assistenti portano l’etichetta «Assistente» in Cronologia delle attività.',
    ],
    native: ['L’installazione negli assistenti scrive nei loro file di configurazione sul computer: nell’anteprima i pulsanti sono spenti («Anteprima web»).', 'Il processo in background dell’MCP esiste solo nell’app installata.'],
    sources: [...base, 'desktop/src/components/McpSettings.tsx', 'desktop/src/components/AssistantInstallers.tsx', 'docs/mcp-specifica.md'],
  },
  {
    id: 'impostazioni-rubrica',
    title: 'Impostazioni: rubriche',
    category,
    page: 'Impostazioni › Rubrica',
    summary: 'Sceglie quali rubriche usare, in che ordine, e quali indirizzi non unire.',
    goal: 'Le rubriche collegate si accendono e si spengono una per una. L’ordine di priorità decide quale scheda vince quando la stessa persona è in più rubriche. Gli «indirizzi condivisi» (info@, vendite@…) non vengono trattati come la stessa persona.',
    diagram: `
flowchart TD
  A[Impostazioni → «Rubrica»] --> B[«Rubriche collegate»: una casella per rubrica]
  A -->|«Aggiorna ora»| C[Sincronizzazione delle rubriche]
  A --> D[«Ordine di priorità»: «Sposta su» / «Sposta giù»] --> F[«Salva»]
  A --> E[«Indirizzi condivisi»] --> F[«Salva»]`,
    steps: [
      {
        user: 'Apre Impostazioni → «Rubrica»',
        see: 'Le rubriche collegate con lo stato dell’ultima sincronizzazione, l’ordine di priorità e il campo degli indirizzi condivisi.',
        shot: 'rubriche',
        settle: 700,
        run: async (page) => {
          await settings(page, 'Rubrica');
          await main(page).getByRole('list', { name: 'Rubriche collegate' }).waitFor();
        },
      },
      {
        user: 'Preme «Sposta giù: Locale»',
        see: 'La rubrica locale scende di un posto; premuto «Salva» in fondo, vince quella di Google quando le schede coincidono.',
        shot: 'ordine',
        settle: 500,
        run: async (page) => {
          await main(page).getByRole('button', { name: 'Sposta giù: Locale' }).click();
        },
      },
    ],
    variants: ['Una rubrica senza spunta non si sincronizza più con Google («Aggiorna ora» la salta); le schede già scaricate restano.', 'Le rubriche «Google · altri» sono in sola lettura: non hanno «Scrittura consentita».'],
    sources: [...base, 'desktop/src/components/contacts/ContactsSettings.tsx', 'docs/rubriche-specifica.md'],
  },
  {
    id: 'impostazioni-riunioni',
    title: 'Impostazioni: riunioni',
    category,
    page: 'Impostazioni › Riunioni',
    summary: 'Sceglie lingua e motore di trascrizione, i dispositivi audio, i promemoria e se tenere l’audio.',
    goal: 'Tutto ciò che serve a registrare e trascrivere: la lingua, il motore (server di calcolo o servizio esterno compatibile con OpenAI) e il modello, microfono e audio del computer, il promemoria prima delle riunioni e la conservazione dell’audio.',
    diagram: `
flowchart TD
  A[Impostazioni → «Riunioni»] --> B[Trascrizione: lingua, motore, modello]
  A --> C[Dispositivi: microfono, audio del computer]
  A --> D[Promemoria: acceso/spento, anticipo]
  A --> E[Audio delle riunioni: «Conserva l’audio»]
  E -->|«Elimina l’audio…»| F[Conferma: elimina l’audio già salvato]
  B --> G[«Salva modifiche»]
  C --> G
  D --> G`,
    steps: [
      {
        user: 'Apre Impostazioni → «Riunioni»',
        see: 'Quattro gruppi: Trascrizione, Dispositivi, Promemoria, Audio delle riunioni.',
        shot: 'riunioni',
        settle: 700,
        run: async (page) => {
          await settings(page, 'Riunioni');
          await main(page).getByRole('combobox', { name: 'Motore di trascrizione' }).waitFor();
        },
      },
      {
        user: 'Apre «Motore di trascrizione»',
        see: 'I motori disponibili: «Server di calcolo» ed «Esterno compatibile OpenAI».',
        shot: 'motore',
        run: async (page) => {
          await main(page).getByRole('combobox', { name: 'Motore di trascrizione' }).click();
          await page.getByRole('option').first().waitFor();
        },
      },
    ],
    variants: [
      'L’elenco «Modello» dice per ogni modello lingua e dimensione, e «installato» se è già sul server.',
      'Il motore esterno chiede un modello audio e avvisa se manca il provider compatibile con OpenAI (sezione Assistente).',
      'Un dispositivo scelto e poi scollegato è segnalato come «Dispositivo non collegato».',
      'Dalla pagina Riunioni si arriva qui con «Apri Impostazioni › Riunioni».',
    ],
    sources: [...base, 'desktop/src/components/MeetingSettings.tsx', 'docs/meetings-specifica.md'],
  },
];

// What the steps call: the flow's page prints the ones it uses before its steps.
export const helpers = { sidebar, settings, main };
