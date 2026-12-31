// Settings: section overviews and individual actions.
const category = 'Impostazioni';
const sidebar = (page) => page.locator('[data-slot="sidebar"]');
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
    summary: 'Cambia il nome, salva uscendo dalla pagina e consulta i tempi per annullare.',
    goal: 'Le Impostazioni hanno le loro sezioni nella barra laterale, al posto delle cartelle. «Generali» raccoglie identità e lingua, posta e interfaccia e, nell’app installata, le opzioni di Windows. Per il nome serve «Salva modifiche». Se cambi pagina prima di salvare, Qamille chiede «Vuoi salvare le modifiche?». Alcune preferenze hanno effetto immediato.',
    diagram: `
flowchart TD
  A[Barra laterale → «Impostazioni»] --> B[Sezione «Generali»]
  B -->|cambia «Il tuo nome»| C[«Salva modifiche» acceso]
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
        shot: 'generali', recapture: true,
        settle: 600,
        run: async (page) => {
          await settings(page);
          await main(page).getByRole('group', { name: 'Identità e lingua' }).waitFor();
          await main(page).getByRole('button', { name: 'Salva modifiche', disabled: true }).waitFor();
        },
      },
      {
        user: 'Cambia «Il tuo nome»',
        see: '«Salva modifiche» si accende. Accanto compaiono «Modifiche non salvate» e «Annulla modifiche».',
        shot: 'modifica-in-sospeso', recapture: true,
        run: async (page) => {
          await main(page).getByRole('textbox', { name: 'Il tuo nome' }).fill('Alex Conti');
          await main(page).getByRole('button', { name: 'Salva modifiche', disabled: false }).waitFor();
          await main(page).getByRole('button', { name: 'Annulla modifiche' }).waitFor();
        },
      },
      {
        user: 'Fa clic su «Posta» nella barra del titolo senza salvare',
        see: 'La finestra «Vuoi salvare le modifiche?» offre tre scelte: «Annulla modifiche», «Continua a modificare» e «Salva».',
        shot: 'modifiche-non-salvate', recapture: true,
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
        see: 'Puoi scegliere 5, 10, 15, 20 o 30 secondi. Il testo avverte che «Esci» interrompe il conto alla rovescia e tenta subito l’invio.',
        shot: 'tempo-per-annullare', recapture: true,
        run: async (page) => {
          await page.clock.fastForward(11000);
          await settings(page);
          await main(page).getByRole('combobox', { name: 'Tempo per annullare' }).click();
          await page.getByRole('option', { name: '10 secondi', exact: true }).waitFor();
        },
      },
    ],
    variants: [
      'Menu utente in fondo alla barra laterale → «Impostazioni», o palette dei comandi → «Impostazioni».',
      '«Lingua», «Aspetto» e «Scorciatoie a un tasto» si applicano subito, senza «Salva modifiche».',
      '«Fuso orario» apre una ricerca per città o fuso; «Formato regionale» decide come si scrivono date e numeri.',
      '«Aspetto»: Automatico (come Windows), Chiaro, Scuro. Il pulsante «Attiva o disattiva l’aspetto scuro» nella barra del titolo passa da chiaro a scuro e viceversa.',
      'Se la X nasconde la finestra, le modifiche restano in sospeso. Prima di uscire salva il modulo. «Esci» tenta subito anche gli invii in coda.',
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
    summary: 'Sceglie l’accento «Smeraldo» e la densità «Ampia».',
    goal: 'L’aspetto è di Sigrid; di Qamille si scelgono l’accento, il tono dei colori, la densità e il movimento. Ogni scelta si applica subito a tutta l’app, senza salvare.',
    diagram: `
flowchart TD
  A[Impostazioni → «Colori e densità»] --> B[Colore di accento: 18 colori]
  A --> C[Tono: Tenue, Equilibrato, Vivace]
  A --> D[Densità: Compatta, Normale, Ampia]
  A --> G[Movimento]
  B --> E[Tutta l’interfaccia cambia subito]
  C --> E
  D --> E
  G --> E
  B -->|«Blu oceano di Qamille»| F[Torna all’accento predefinito]`,
    steps: [
      {
        user: 'Apre Impostazioni → «Colori e densità»',
        see: 'Quattro gruppi di scelte: Colore di accento, Tono, Densità e Movimento. Il pulsante «Blu oceano di Qamille» è spento finché l’accento è quello predefinito.',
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
    summary: 'Vede gli account collegati, sceglie il tipo di quello da aggiungere, consulta la guida Google e apre la frase di trasferimento.',
    goal: 'La sezione «Account» elenca le caselle collegate; sotto, «Aggiungi account» chiede il tipo di quella nuova: Google, che passa dal browser, una casella PEC o una password per le app. In fondo, in «Credenziali», la frase di trasferimento che permette di portare le credenziali su un altro computer.',
    diagram: `
flowchart TD
  A[Impostazioni → «Account»] --> B[Elenco «Account configurati»]
  A -->|«Aggiungi account»| T[Che tipo di casella?]
  T -->|«Google»| C[Browser: consenso di Google]
  C -->|consenso dato| D[«Account Google collegato», prima sincronizzazione]
  C -->|annullato o scaduto| A
  T -->|«Posta certificata (PEC)»| P[Gestore, indirizzo e password → «Collega la casella PEC»]
  T -->|«Come attivare l’accesso Google»| E[Guida passo per passo]
  T -->|«Password per le app di Google»| F[Indirizzo e password per le app → «Collega account»]
  A -->|«Opzioni sviluppatore»| G[ID client e client secret propri]
  A -->|«Credenziali» → «Imposta una frase di trasferimento»| H[Nuova frase, ripetuta → «Salva la frase»]`,
    steps: [
      {
        user: 'Apre Impostazioni → «Account»',
        see: '«Account configurati» elenca due caselle di esempio, con «Aggiungi account» sotto. «Credenziali» e «Opzioni sviluppatore» sono in fondo, chiuse.',
        shot: 'account',
        settle: 600,
        run: async (page) => {
          await settings(page, 'Account');
          const accounts = main(page).getByRole('list', { name: 'Account configurati' });
          await accounts.waitFor();
          if (await accounts.getByText('Esempio', { exact: true }).count() !== 2) throw new Error('Stato degli account di esempio errato');
        },
      },
      {
        user: 'Preme «Aggiungi account» e apre «Come attivare l’accesso Google»',
        see: 'Una finestra spiega i passi da fare una volta sola nella console di Google (circa 15 minuti), con i collegamenti alle pagine giuste; «Inserisci credenziali» porta alle opzioni sviluppatore.',
        shot: 'guida-google',
        settle: 600,
        run: async (page) => {
          await main(page).getByRole('button', { name: 'Aggiungi account' }).click();
          await page.getByRole('button', { name: /Come attivare l.accesso Google/ }).click();
        },
      },
      {
        user: 'Chiude la guida con Esc, preme di nuovo «Aggiungi account» e sceglie «Password per le app di Google»',
        see: 'La stessa finestra con ciò che serve a quel tipo: indirizzo, password per le app, «Indietro» e «Collega account».',
        shot: 'password-per-le-app',
        settle: 500,
        run: async (page) => {
          await page.keyboard.press('Escape');
          await main(page).getByRole('button', { name: 'Aggiungi account' }).click();
          await page.getByRole('dialog').getByRole('button', { name: /^Password per le app di Google/ }).click();
          await page.getByRole('button', { name: 'Collega account' }).waitFor();
        },
      },
      {
        user: 'Chiude la finestra, apre «Credenziali» e preme «Imposta una frase di trasferimento»',
        see: 'Due campi per la frase e la sua ripetizione, «Salva la frase» e «Annulla».',
        shot: 'frase-di-trasferimento',
        settle: 500,
        run: async (page) => {
          await page.keyboard.press('Escape');
          await main(page).getByRole('button', { name: 'Credenziali' }).click();
          await main(page).getByRole('button', { name: 'Imposta una frase di trasferimento' }).click();
          await main(page).getByRole('button', { name: 'Salva la frase' }).scrollIntoViewIfNeeded();
        },
      },
    ],
    variants: [
      'Mentre aspetta il browser, l’accesso con Google mostra l’avanzamento («Mostra avanzamento accesso»); al ritorno un avviso dice «Account Google collegato».',
      'Senza account la Posta mostra «Collega un account», che porta qui.',
      'Una casella senza credenziali o con accesso scaduto mostra «Ricollega». Premilo e verifica che la pagina Google proponga l’indirizzo della riga anche dopo «Riprova»; per una casella con una password per le app si apre invece la finestra che chiede quella nuova. Un errore di rete da solo indica «Sincronizzazione incompleta».',
      'Con un server Qamille collegato, «Sincronizza le caselle tra i miei computer» porta le stesse caselle sugli altri computer; una casella rimossa altrove chiede «Rimuovi anche qui» o «Tienila solo qui».',
      '[Rimuovere la casella](impostazioni-rimuovere-account.md) elimina la posta scaricata, le azioni annullabili e le bozze locali, comprese quelle programmate. Annulla gli invii in attesa. «Controlla le bozze» compare se ci sono bozze interessate ed è facoltativo. Salva altrove quelle da conservare.',
    ],
    native: ['Scegliere «Google» apre il browser di sistema e aspetta il ritorno: nell’anteprima non si può completare.'],
    sources: [...base, 'desktop/src/components/AccountsSettings.tsx', 'desktop/src/components/AddAccount.tsx', 'desktop/src/components/GoogleSignInDialog.tsx', 'desktop/src/components/GoogleSetupGuide.tsx', 'desktop/src/components/MailboxSync.tsx', 'desktop/src/components/VaultSettings.tsx', 'desktop/tests/google-sign-in.mjs', 'desktop/tests/mail-sync-feedback-native.mjs', 'docs/oauth-google.md'],
  },
  {
    id: 'impostazioni-firme',
    title: 'Impostazioni: firme e alias',
    category,
    page: 'Impostazioni › Firme e alias',
    summary: 'Apre la firma «Work» e consulta la firma e la posizione dell’indirizzo principale.',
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
        user: 'Chiude la firma con Esc e seleziona il mittente di lavoro',
        see: 'La finestra «Modifica mittente»: la firma predefinita di quell’indirizzo e la posizione («Dopo il mio testo» o «In fondo alla conversazione»), con «Salva mittente».',
        shot: 'firma-per-indirizzo',
        settle: 600,
        run: async (page) => {
          await page.keyboard.press('Escape');
          await main(page).getByRole('list', { name: 'Mittenti' }).getByRole('button', { name: /alex@studio-example\.com/ }).click();
          await page.getByRole('dialog', { name: 'Modifica mittente' }).waitFor();
        },
      },
    ],
    variants: [
      'La firma predefinita può essere «Ultima usata» (solo per l’indirizzo principale), una firma precisa o «Nessuna firma».',
      'Gli alias di Gmail si possono importare dall’account. Uno scritto a mano si salva solo se Gmail lo ha verificato; con una password per le app Qamille non può controllarlo, e lo dice sotto l’indirizzo.',
      'Nel compositore la firma si cambia messaggio per messaggio dal selettore «Firma».',
    ],
    sources: [...base, 'desktop/src/components/SignatureSettings.tsx', 'desktop/tests/signatures.mjs', 'desktop/tests/senders.mjs'],
  },
  {
    id: 'impostazioni-archivio',
    title: 'Impostazioni: archivio locale',
    category,
    page: 'Impostazioni › Archivio locale',
    summary: 'Consulta lo spazio usato e apre le opzioni del limite per account.',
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
          await page.getByRole('option', { name: 'Limitato', exact: true }).waitFor();
        },
      },
    ],
    variants: [
      'Abbassare il limite sotto lo spazio già usato chiede conferma prima di togliere posta dal computer: la posta resta sul server di posta.',
      'I componenti condivisi (il modello di ricerca) non contano nel limite.',
      'Con «Tieni tutta la posta offline» i messaggi scaricati si aprono anche senza rete, con la loro grafica, le immagini che contengono e gli allegati. Le immagini che il mittente tiene su un sito hanno sempre bisogno della rete.',
    ],
    sources: [...base, 'desktop/src/components/AccountStorage.tsx', 'desktop/tests/account-storage.mjs'],
  },
  {
    id: 'impostazioni-ricerca',
    title: 'Impostazioni: indice della ricerca',
    category,
    page: 'Impostazioni › Ricerca',
    summary: 'Legge lo stato dell’indice e individua «Pausa» per ciascuna casella.',
    goal: 'La ricerca per parole dipende dal contenuto già disponibile. La ricerca per significato richiede un server di calcolo. Qui si vede l’avanzamento per casella.',
    diagram: `
flowchart TD
  A[Impostazioni → «Ricerca»] --> B[Una scheda per casella]
  B --> C{Server di calcolo?}
  C -->|no| D[«Ricerca per significato: serve un server»]
  C -->|sì| E[Avanzamento dell’indice]
  B -->|nell’app, «Pausa» o «Riprendi»| F[Indicizzazione sospesa o ripresa]
  E -->|il server ha cambiato modello| G[«Reindicizza»]`,
    steps: [
      {
        user: 'Apre Impostazioni → «Ricerca»',
        see: 'Entrambe le caselle indicano che serve un server. Il conteggio del totale è in corso e le email indicizzate completamente sono zero. Si vede «Pausa».',
        shot: 'ricerca',
        settle: 700,
        run: async (page) => {
          await settings(page, 'Ricerca');
          await main(page).getByRole('heading', { name: 'Indice completo della posta' }).waitFor();
        },
      },
    ],
    variants: [
      'Senza server ogni casella dice «Ricerca per significato: serve un server»; il server si collega in Impostazioni → «Calcolo». In Professional la riga dice «Ricerca per significato: serve un abbonamento attivo».',
      '«Includi Spam e Cestino» compare nella sezione di recupero dello storico di Gmail, quando disponibile. Per mostrarla nell’anteprima imposta `window.__previewHistory = { state: "running", total: 100 }` prima dell’avvio.',
      'L’avanzamento dell’indicizzazione compare anche in Cronologia delle attività.',
    ],
    native: ['«Pausa» e «Riprendi» configurano l’indicizzazione. L’anteprima rifiuta `configure_indexing` e non cambia lo stato.'],
    sources: [...base, 'desktop/src/lib/preview.ts', 'desktop/src/components/IndexingSettings.tsx', 'docs/indicizzazione-completa.md'],
  },
  {
    id: 'impostazioni-assistente',
    title: 'Impostazioni: assistente',
    category,
    page: 'Impostazioni › Assistente',
    summary: 'Passa dalle regole offline al modulo per un provider compatibile con OpenAI.',
    goal: 'In «Scrittura e risposte» scegli dove elaborare i testi. Le regole integrate non equivalgono a un assistente configurato. La trascrizione audio si imposta a parte, in Riunioni.',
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
        see: 'Le regole integrate sono selezionate. Sono disponibili anche Anthropic, «Compatibile con OpenAI» e Ollama.',
        shot: 'provider',
        run: async (page) => {
          await main(page).getByRole('combobox', { name: 'Provider' }).click();
          await page.getByRole('option', { name: 'Compatibile con OpenAI', exact: true }).waitFor();
        },
      },
      {
        user: 'Sceglie «Compatibile con OpenAI»',
        see: 'Compaiono i campi del provider: Modello, Endpoint e Chiave API. «Salva modifiche» si accende.',
        shot: 'provider-con-chiave',
        settle: 500,
        run: async (page) => {
          await page.getByRole('option', { name: 'Compatibile con OpenAI', exact: true }).click();
          await main(page).getByText('Chiave API', { exact: true }).waitFor();
        },
      },
    ],
    variants: [
      'Se la destinazione resta la stessa, lascia il campo vuoto per mantenere la chiave. Salvando una nuova destinazione rimuovi la precedente. Non inserire chiavi vere nell’anteprima.',
      'Con un server collegato che offre un assistente compare il provider «Server Qamille», senza chiave.',
      'Se il server cambia il provider a cui inoltra, la sezione lo dice e chiede «Conferma» prima di continuare.',
      'Sotto, «Riassunti delle conversazioni» si accende per ogni account dopo avere letto quale servizio riceve il testo e i limiti giornalieri. Nell’anteprima il servizio è di prova.',
    ],
    sources: [...base, 'desktop/src/components/SummarySettings.tsx', 'desktop/src/lib/assistant-server.ts', 'desktop/tests/assistant-server-ui.mjs'],
  },
  {
    id: 'impostazioni-calcolo',
    title: 'Impostazioni: collegarsi a un server di calcolo',
    category,
    page: 'Impostazioni › Calcolo',
    summary: 'Inserisce l’indirizzo di esempio e arriva alla richiesta di consenso.',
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
        see: '«Prima di collegarti» descrive i dati usati per il calcolo. Controlla anche le condizioni per la sincronizzazione delle caselle e l’eventuale inoltro a un provider esterno. La prova si ferma prima di «Acconsento, continua».',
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
      'Da collegati la sezione mostra il server, che cosa fa («Ricerca per significato», «Trascrizione delle riunioni», «Assistente»: attiva, in preparazione o non configurata, senza nomi né misure di modelli), i propri dispositivi («Disattiva»), «Cambia password», «Esci da questo dispositivo» ed «Elimina account». Come si ottiene ogni funzione lo decide chi gestisce il server, nella sua pagina `/admin`.',
      'Nell’edizione Professional il server è già pronto: la sezione si chiama «Account Qamille», non ha la scelta del calcolo né le funzioni del server e mostra l’abbonamento, il consumo del mese, i piani e l’account.',
    ],
    sources: [...base, 'desktop/src/components/ComputeSettings.tsx', 'desktop/src/components/server-connect/ServerConnect.tsx', 'desktop/src/components/SubscriptionPanel.tsx', 'desktop/src/lib/server-connect.ts', 'desktop/tests/server-connect.mjs', 'docs/server-sul-pc.md'],
  },
  {
    id: 'impostazioni-agenti',
    title: 'Impostazioni: accesso degli agenti (MCP)',
    category,
    page: 'Impostazioni › Accesso agenti',
    summary: 'Consulta il limite generale, i permessi del profilo e le opzioni di installazione.',
    goal: 'Qamille espone la posta, il calendario e le riunioni agli assistenti esterni tramite MCP. Qui si sceglie il livello di accesso, i permessi di ogni profilo e in quali assistenti installare il collegamento e la skill.',
    diagram: `
flowchart TD
  A[Impostazioni → «Accesso agenti»] --> B[«Livello di accesso»]
  B -->|«Salva modifiche»| L[Limite generale salvato]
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
        see: 'Il limite generale è «Lettura e organizzazione». Il profilo default include tutti gli account e i calendari. Elaborazione AI ed eliminazione definitiva delle bozze sono spente. Il processo è fermo.',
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
      'Ci sono due salvataggi. «Salva modifiche» registra il livello generale, che è il limite massimo. Nell’app «Salva permessi assistenti» registra i permessi del profilo. Nell’anteprima questo secondo pulsante è disabilitato.',
      'Controlla «Consenti elaborazione AI di messaggi e meeting» e «Consenti eliminazione definitiva delle bozze» per ciascun profilo prima di usarlo.',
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
    summary: 'Consulta le rubriche e sposta Locale nell’ordine di priorità.',
    goal: 'Le rubriche collegate si accendono e si spengono una per una. L’ordine di priorità decide quale scheda vince quando la stessa persona è in più rubriche. Gli «indirizzi condivisi» (info@, vendite@…) non vengono trattati come la stessa persona.',
    diagram: `
flowchart TD
  A[Impostazioni → «Rubrica»] --> B[«Rubriche collegate»: una casella per rubrica]
  A -->|«Aggiorna ora»| C[Sincronizzazione delle rubriche]
  A --> D[«Ordine di priorità»: «Sposta su» / «Sposta giù»] --> F[«Salva»]
  A --> E[«Indirizzi condivisi»] --> F`,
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
        see: 'Locale scende di un posto. Il passo non salva l’ordine. Per conservarlo usa «Salva» nella sezione Rubrica.',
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
    summary: 'Consulta le preferenze per le riunioni e apre la scelta del motore di trascrizione.',
    goal: 'Tutto ciò che serve a registrare e trascrivere: la lingua, il motore (server di calcolo o servizio esterno compatibile con OpenAI), microfono e audio del computer, il promemoria prima delle riunioni e la conservazione dell’audio.',
    diagram: `
flowchart TD
  A[Impostazioni → «Riunioni»] --> B[Trascrizione: lingua, motore]
  A --> C[Dispositivi: microfono, audio del computer]
  A --> D[Promemoria: acceso/spento, anticipo]
  A --> E[Audio delle riunioni: «Conserva l’audio»]
  E --> G[«Salva modifiche»]
  E -->|«Elimina l’audio…»| F[Conferma: elimina l’audio già salvato]
  B --> G
  C --> G
  D --> G`,
    steps: [
      {
        user: 'Apre Impostazioni → «Riunioni»',
        see: 'Si vedono Trascrizione, Dispositivi e Promemoria. Il promemoria è attivo un minuto prima. Per «Audio delle riunioni» occorre scorrere.',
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
          await page.getByRole('option', { name: 'Server di calcolo', exact: true }).waitFor();
        },
      },
    ],
    variants: [
      'Con il server di calcolo non c’è un modello da scegliere: trascrive quello del server. In Professional manca anche «Motore di trascrizione», salvo che fosse già scelto il servizio esterno.',
      'Il motore esterno invia l’audio al provider compatibile con OpenAI impostato in Assistente. Richiede «Modello remoto». Con il server di calcolo l’audio va invece a quel server.',
      'Un dispositivo scelto e poi scollegato è segnalato come «Dispositivo non collegato».',
      '«Conserva l’audio» riguarda le nuove registrazioni. La pulizia dell’audio già salvato è separata e chiede conferma per le riunioni già trascritte. Le trascrizioni restano.',
    ],
    sources: [...base, 'desktop/src/components/MeetingSettings.tsx', 'docs/meetings-specifica.md'],
  },
  {
    id: 'impostazioni-rimuovere-account',
    title: 'Controllare cosa si perde rimuovendo una casella',
    category,
    page: 'Impostazioni › Account',
    summary: 'Apre la conferma di rimozione, legge le conseguenze e annulla.',
    goal: 'Controlla le bozze e gli invii in attesa prima di togliere la casella. La prova si ferma prima della cancellazione.',
    before: 'La prima casella di esempio è configurata come Gmail. La sincronizzazione tra computer non è disponibile.',
    init: (server) => { window.__previewServer = server; },
    initArg: { sync: { available: false, gmail: true } },
    diagram: `flowchart TD
  A[Account] -->|menu della riga, «Rimuovi la casella…»| B[Domanda con il numero di bozze]
  B -->|«Annulla»| A
  B -->|se ci sono bozze, «Controlla le bozze»| C[Bozze]
  B -->|«Rimuovi la casella»| D[Casella rimossa dal computer]`,
    steps: [
      {
        user: 'Apre Account e, dal menu «⋯» della casella di lavoro, sceglie «Rimuovi la casella…»',
        see: 'La domanda conta le bozze locali e quelle programmate. Gli invii in attesa saranno annullati. I messaggi presso il fornitore restano disponibili.',
        shot: 'conseguenze', recapture: true,
        run: async (page) => {
          await settings(page, 'Account');
          await main(page).getByRole('button', { name: 'Azioni per alex@studio-example.com' }).click();
          await page.getByRole('menuitem', { name: 'Rimuovi la casella…' }).click();
          await page.getByRole('dialog').getByText(/Gli invii in attesa saranno annullati/).waitFor();
        },
      },
      {
        user: 'Sceglie «Annulla»',
        see: 'La domanda si chiude e la casella resta disponibile.',
        shot: 'annullata', recapture: true,
        run: async (page) => {
          await page.getByRole('dialog').getByRole('button', { name: 'Annulla', exact: true }).click();
          await page.getByText(/Gli invii in attesa saranno annullati/).waitFor({ state: 'hidden' });
          await main(page).getByRole('button', { name: 'Azioni per alex@studio-example.com' }).waitFor();
        },
      },
    ],
    variants: [
      'Se confermi, perdi anche le azioni annullabili e tutte le bozze locali della casella. Salva prima quelle da conservare.',
      'Per una casella sincronizzata l’allineamento successivo riuscito rimuove anche la configurazione dal server Qamille. Sugli altri computer puoi scegliere se tenerla.',
    ],
    sources: [...base, 'desktop/src/components/AccountsSettings.tsx', 'desktop/src/components/MailboxSync.tsx', 'desktop/tests/mailbox-sync-ui.mjs'],
  },
];

// What the steps call: the flow's page prints the ones it uses before its steps.
export const helpers = { sidebar, settings, main };
