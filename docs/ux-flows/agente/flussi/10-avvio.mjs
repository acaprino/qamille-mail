// What shows before the mail: the start, the sign-in of the Professional edition, the credentials of another computer.
// The edition and the server's answers are the preview's test hook `window.__previewServer` (desktop/src/lib/preview.ts).
const category = 'Avvio e accesso';
const connection = (page) => page.getByRole('region', { name: 'Collegamento al server' });
const server = (server) => {
  window.__previewServer = server;
};
const sources = [
  'desktop/src/components/Onboarding.tsx',
  'desktop/src/components/server-connect/ServerConnect.tsx',
  'desktop/src/lib/server-connect.ts',
  'desktop/src/lib/preview.ts',
  'desktop/tests/onboarding-professional.mjs',
];
const professional = 'L’anteprima aperta come edizione Professional senza una sessione: la schermata «Accedi a Qamille» al posto della posta.';

export default [
  {
    id: 'avvio-accedere',
    title: 'Accedere a Qamille Professional',
    category,
    page: 'Accesso',
    summary: 'Sceglie «Accedi», acconsente all’invio dei dati al server, scrive username e password ed entra nella posta.',
    goal: 'L’edizione Professional chiede un account a ogni avvio senza sessione e dopo l’uscita: senza accedere non si entra nella posta. L’edizione da ospitare in proprio non ha questa schermata.',
    before: professional,
    init: server,
    initArg: { edition: 'professional', signup: true, password_reset: true, google: true },
    ready: false,
    diagram: `
flowchart TD
  A[Avvio senza sessione] --> B[«Accedi a Qamille»: «Il server è pronto.»]
  B -->|«Accedi»| C[«Prima di collegarti»: il consenso]
  C -->|«Annulla»| B
  C -->|«Acconsento, continua»| D[Username o email, password]
  D -->|«Accedi»| E{Il server risponde}
  E -->|credenziali giuste| F[Posta in arrivo]
  E -->|credenziali sbagliate| G[«Username, email o password non corretti.»]
  G --> D
  D -->|«Continua con Google»| H[Accesso nel browser]
  D -->|«Password dimenticata?»| I[Password dimenticata]
  D -->|«Crea account»| L[Crea il tuo account]`,
    steps: [
      {
        user: 'Apre Qamille Professional',
        see: 'La finestra mostra solo «Accedi a Qamille». Qamille prova il server da sé: «Il server è pronto.», con «Accedi» e «Crea account».',
        shot: 'schermata',
        run: async (page) => {
          await page.getByRole('heading', { name: 'Accedi a Qamille', level: 1 }).waitFor();
          await page.getByText('Il server è pronto.').waitFor();
        },
      },
      {
        user: 'Preme «Accedi»',
        see: '«Prima di collegarti» dice che cosa andrà al server per il calcolo. «Annulla» torna alla schermata, mai nell’app.',
        shot: 'consenso',
        run: async (page) => {
          await page.getByRole('button', { name: 'Accedi', exact: true }).click();
          await connection(page).getByRole('heading', { name: 'Prima di collegarti' }).waitFor();
        },
      },
      {
        user: 'Preme «Acconsento, continua»',
        see: 'Il modulo: «Continua con Google» se il server lo offre, username o email, password, il nome di questo computer. «Accedi» resta spento finché uno dei due campi è vuoto.',
        shot: 'modulo',
        run: async (page) => {
          await connection(page).getByRole('button', { name: 'Acconsento, continua', exact: true }).click();
          await connection(page).getByLabel('Username o email').waitFor();
          await connection(page).getByRole('button', { name: 'Accedi', exact: true, disabled: true }).waitFor();
        },
      },
      {
        user: 'Scrive username e password',
        see: '«Accedi» si accende.',
        shot: 'modulo-compilato',
        run: async (page) => {
          await connection(page).getByLabel('Username o email').fill('mario');
          await connection(page).getByLabel('Password', { exact: true }).fill('una password lunga');
          await connection(page).getByRole('button', { name: 'Accedi', exact: true, disabled: false }).waitFor();
        },
      },
      {
        user: 'Preme «Accedi»',
        see: 'Si apre Posta in arrivo. A sinistra ci sono le cartelle, a destra il messaggio «Q4 proposal: can you review by Thursday?».',
        shot: 'posta',
        settle: 800,
        run: async (page) => {
          await connection(page).getByRole('button', { name: 'Accedi', exact: true }).click();
          await page.getByRole('heading', { name: 'Posta in arrivo', level: 1 }).waitFor();
          await page.getByRole('heading', { name: /^Q4 proposal:/, level: 2 }).waitFor();
        },
      },
    ],
    variants: [
      'Con credenziali sbagliate il modulo resta aperto. Vedi [Errore di accesso e password provvisoria](avvio-password-provvisoria.md).',
      'Con una sessione già salvata (`connected: true`) l’avvio va dritto alla posta.',
      '«Cambia» accanto a «Questo computer» rinomina il dispositivo che il server vedrà.',
      'Il pulsante di Google c’è solo se il server lo offre (`google: true`): si chiama «Continua con Google» se il server accetta anche registrazioni con Google (nel gancio `google` e `signup` insieme), altrimenti «Accedi con Google». Nell’app installata apre il browser del sistema.',
      'Per uscire: Impostazioni → Account Qamille → «Esci da questo dispositivo»; l’app torna a questa schermata ([Impostazioni: calcolo](impostazioni-calcolo.md)).',
      'Il server non risponde: vedi [Il server non risponde](avvio-server-non-risponde.md).',
    ],
    native: ['Nell’app la finestra non ha cornice: la schermata porta la barra del titolo con i comandi della finestra.'],
    sources,
  },
  {
    id: 'avvio-server-non-risponde',
    title: 'Il server non risponde',
    category,
    page: 'Accesso',
    summary: 'Vede che il server non risponde, aspetta e preme «Riprova».',
    goal: 'Senza una sessione salvata bisogna aspettare che il server risponda per accedere. Finché non risponde, «Accedi» è spento.',
    before: 'L’anteprima aperta come edizione Professional, con un server che non risponde.',
    init: server,
    initArg: { edition: 'professional', probe: 'unreachable' },
    ready: false,
    diagram: `
flowchart TD
  A[Avvio senza sessione] --> B{Qamille prova il server}
  B -->|risponde| C[«Il server è pronto.» e «Accedi». «Crea account» se consentito]
  B -->|non risponde| D[«Il server non risponde.»: «Accedi» spento, «Riprova»]
  D -->|«Riprova»| B`,
    steps: [
      {
        user: 'Apre Qamille Professional mentre il server è giù',
        see: '«Il server non risponde.» «Accedi» è spento, c’è «Riprova». Nessun modo di entrare senza account.',
        shot: 'non-risponde',
        run: async (page) => {
          await page.getByText('Il server non risponde.').waitFor();
          await page.getByRole('button', { name: 'Accedi', exact: true, disabled: true }).waitFor();
          await page.getByRole('button', { name: 'Riprova', exact: true }).waitFor();
        },
      },
      {
        user: 'Quando il server è tornato, preme «Riprova»',
        see: '«Il server è pronto.»: «Accedi» si accende e «Riprova» sparisce. «Crea account» c’è solo se il server accetta registrazioni, e questo non le accetta.',
        shot: 'pronto',
        run: async (page) => {
          // The server comes back: the hook is read at every probe.
          await page.evaluate(() => { window.__previewServer.probe = 'found'; });
          await page.getByRole('button', { name: 'Riprova', exact: true }).click();
          await page.getByText('Il server è pronto.').waitFor();
          await page.getByRole('button', { name: 'Accedi', exact: true, disabled: false }).waitFor();
          await page.getByRole('button', { name: 'Riprova', exact: true }).waitFor({ state: 'hidden' });
        },
      },
    ],
    variants: [
      'Un server di versione incompatibile (`probe: \'incompatible\'`) dice «Versione del server incompatibile: aggiorna l’app.»; ogni altro esito negativo dice «Il server non risponde.».',
      'Mentre Qamille prova il server la riga dice «Sto provando il server…».',
    ],
    sources,
  },
  {
    id: 'avvio-creare-account',
    title: 'Creare un account',
    category,
    page: 'Accesso',
    summary: 'Sceglie «Crea account», inserisce il codice e la password ed entra.',
    goal: 'Dove il server accetta registrazioni, l’account si crea dalla stessa schermata: l’email si conferma con un codice, poi l’app entra da sola.',
    before: professional,
    init: server,
    initArg: { edition: 'professional', signup: true, password_reset: true },
    ready: false,
    diagram: `
flowchart TD
  A[«Accedi a Qamille»] -->|«Crea account»| B[«Prima di collegarti»: il consenso]
  B -->|«Acconsento, continua»| C[Email]
  C -->|«Mandami il codice»| D[Codice, password, username facoltativo]
  D -->|«Invia di nuovo il codice», dopo 60 s| D
  D -->|«Crea account ed entra»| E{Codice}
  E -->|giusto| F[Posta in arrivo]
  E -->|sbagliato o scaduto| D
  C -->|«Indietro»| G[Modulo di accesso]`,
    steps: [
      {
        user: 'Preme «Crea account» e acconsente',
        see: 'Il titolo diventa «Crea il tuo account»; dopo il consenso resta un solo campo, l’email.',
        shot: 'email',
        run: async (page) => {
          await page.getByRole('button', { name: 'Crea account', exact: true }).click();
          await connection(page).getByRole('button', { name: 'Acconsento, continua', exact: true }).click();
          await connection(page).getByLabel('Email', { exact: true }).waitFor();
        },
      },
      {
        user: 'Scrive l’email e preme «Mandami il codice»',
        see: '«Ti ho scritto un codice: controlla la posta.» L’email si blocca e compaiono codice, password, «Ripeti la password» e «Username (facoltativo)». Il codice si può richiedere di nuovo dopo 60 secondi.',
        shot: 'codice',
        run: async (page) => {
          await connection(page).getByLabel('Email', { exact: true }).fill('anna@example.com');
          await connection(page).getByRole('button', { name: 'Mandami il codice' }).click();
          await connection(page).getByLabel('Codice').waitFor();
        },
      },
      {
        user: 'Scrive il codice e la password due volte',
        see: '«Crea account ed entra» si accende con un codice e una password di almeno 10 caratteri. Il modulo confronta le due password quando si preme il pulsante.',
        shot: 'compilato',
        run: async (page) => {
          // The preview's code is always 12345678.
          await connection(page).getByLabel('Codice').fill('12345678');
          await connection(page).getByLabel('Password', { exact: true }).fill('una password lunga');
          await connection(page).getByLabel('Ripeti la password').fill('una password lunga');
          await connection(page).getByRole('button', { name: 'Crea account ed entra', disabled: false }).waitFor();
        },
      },
      {
        user: 'Preme «Crea account ed entra»',
        see: 'L’account è creato e l’app entra nella posta.',
        shot: 'posta',
        settle: 800,
        run: async (page) => {
          await connection(page).getByRole('button', { name: 'Crea account ed entra' }).click();
          await page.getByRole('heading', { name: 'Posta in arrivo', level: 1 }).waitFor();
        },
      },
    ],
    variants: [
      '«Crea account» c’è solo se il server accetta registrazioni (`signup: true` nel gancio).',
      'Nell’anteprima non parte nessuna email. Il codice di prova è `12345678`. Se è sbagliato, il modulo resta aperto con l’errore.',
      'Se il server dichiara i suoi Termini (`legal`), prima di creare l’account vanno accettati.',
      'Nel modulo di accesso, accanto a «Non hai un account?», premi «Crea account».',
    ],
    sources: [...sources, 'desktop/src/components/server-connect/SignUpStep.tsx', 'desktop/src/components/server-connect/TermsBox.tsx'],
  },
  {
    id: 'avvio-password-dimenticata',
    title: 'Reimpostare la password',
    category,
    page: 'Accesso',
    summary: 'Chiede un codice con «Password dimenticata?», sceglie la nuova password e torna al modulo di accesso.',
    goal: 'La password si reimposta senza uscire dall’app, con un codice mandato all’email dell’account. Il modulo avverte che verranno scollegati tutti i dispositivi. L’anteprima simula la conferma, senza scollegare dispositivi.',
    before: professional,
    init: server,
    initArg: { edition: 'professional', signup: true, password_reset: true },
    ready: false,
    diagram: `
flowchart TD
  A[Modulo di accesso] -->|«Password dimenticata?»| B[Email]
  B -->|«Mandami il codice»| C[Codice e nuova password]
  C -->|«Imposta la nuova password»| D[Modulo di accesso, con l’email già scritta]
  B -->|«Indietro»| A
  C -->|«Indietro»| A`,
    steps: [
      {
        user: 'Preme «Accedi», «Acconsento, continua» e poi «Password dimenticata?»',
        see: '«Password dimenticata»: un campo per l’email dell’account.',
        shot: 'email',
        run: async (page) => {
          await page.getByRole('button', { name: 'Accedi', exact: true }).click();
          await connection(page).getByRole('button', { name: 'Acconsento, continua', exact: true }).click();
          await connection(page).getByRole('button', { name: 'Password dimenticata?' }).click();
          await connection(page).getByRole('heading', { name: 'Password dimenticata' }).waitFor();
        },
      },
      {
        user: 'Scrive l’email e preme «Mandami il codice»',
        see: '«Se l’email è di un account, ti ho scritto un codice.» Compaiono il codice e la nuova password, con l’avviso che tutti i dispositivi verranno scollegati.',
        shot: 'codice',
        run: async (page) => {
          await connection(page).getByLabel('Email', { exact: true }).fill('anna@example.com');
          await connection(page).getByRole('button', { name: 'Mandami il codice' }).click();
          await connection(page).getByLabel('Codice').waitFor();
        },
      },
      {
        user: 'Scrive il codice (nell’anteprima 12345678) e la nuova password di almeno 10 caratteri, poi preme «Imposta la nuova password»',
        see: 'Torna il modulo di accesso con l’email già scritta: manca solo la password nuova.',
        shot: 'modulo-di-accesso',
        run: async (page) => {
          await connection(page).getByLabel('Codice').fill('12345678');
          await connection(page).getByLabel('Nuova password').fill('una password nuova');
          await connection(page).getByRole('button', { name: 'Imposta la nuova password' }).click();
          const login = connection(page).getByLabel('Username o email');
          await login.waitFor();
          if (await login.inputValue() !== 'anna@example.com') throw new Error('Missing reset email');
        },
      },
    ],
    variants: [
      '«Password dimenticata?» c’è solo se il server manda email (`password_reset: true` nel gancio).',
      'Il messaggio dopo «Mandami il codice» è lo stesso per un’email che non è di nessun account: non rivela chi è registrato.',
    ],
    sources: [...sources, 'desktop/src/components/server-connect/ResetPasswordStep.tsx'],
  },
  {
    id: 'avvio-spazio-di-lavoro',
    title: 'L’avvio non riesce',
    category,
    page: 'Avvio',
    summary: 'Legge perché Qamille non ha aperto lo spazio di lavoro e preme «Riprova».',
    goal: 'Se all’avvio un comando al backend fallisce, Qamille non mostra una posta a metà: una schermata dice che cosa è andato storto e offre «Riprova».',
    before: 'L’anteprima simula un errore di `workspace_snapshot`. Prima di riprovare, il passo 2 toglie l’errore.',
    init: () => {
      window.__previewCommandFail = { workspace_snapshot: 'Il database della posta è occupato' };
    },
    ready: false,
    diagram: `
flowchart TD
  A[Avvio] --> B{Lo spazio di lavoro si apre}
  B -->|sì| C[Posta in arrivo]
  B -->|no| D[«Qamille non è riuscito ad aprire il tuo spazio di lavoro» con il motivo]
  D -->|«Riprova»| B`,
    steps: [
      {
        user: 'Apre Qamille e l’avvio fallisce',
        see: 'Al posto della posta: «Qamille non è riuscito ad aprire il tuo spazio di lavoro», il motivo e «Riprova».',
        shot: 'errore',
        run: async (page) => {
          await page.getByRole('heading', { name: 'Qamille non è riuscito ad aprire il tuo spazio di lavoro' }).waitFor();
        },
      },
      {
        user: 'Preme «Riprova»',
        see: 'L’avvio riparte da capo e, se la causa è passata, si apre la posta.',
        shot: 'posta',
        settle: 800,
        run: async (page) => {
          // The cause goes away: the next try succeeds.
          await page.evaluate(() => { delete window.__previewCommandFail.workspace_snapshot; });
          await page.getByRole('button', { name: 'Riprova' }).click();
          await page.getByRole('heading', { name: 'Posta in arrivo', level: 1 }).waitFor();
        },
      },
    ],
    variants: [
      'Se il nuovo tentativo riesce, l’edizione Professional senza sessione mostra la schermata di accesso. Con una sessione apre la posta.',
      'Mentre l’avvio è in corso la finestra mostra «Apertura del tuo spazio di lavoro» e nessun tasto raggiunge la posta.',
    ],
    sources: ['desktop/src/App.tsx', 'desktop/tests/onboarding-professional.mjs'],
  },
  {
    id: 'avvio-credenziali-altro-computer',
    title: 'Aprire le credenziali di un altro computer',
    category,
    page: 'Avvio',
    summary: 'Scrive la frase di trasferimento per aprire le credenziali di una cartella portata da un altro computer.',
    goal: 'Le credenziali degli account sono protette da Windows per l’utente che le ha salvate. Una cartella di Qamille copiata da un altro utente o computer si apre con la frase di trasferimento scelta là; la posta e le impostazioni ci sono già.',
    before: 'L’anteprima aperta su una cartella dati che viene da un altro computer, con una frase di trasferimento.',
    init: () => {
      window.__previewVault = { state: 'locked', transfer: true, passphrase: 'frase di prova lunga' };
    },
    diagram: `
flowchart TD
  A[Avvio su una cartella di un altro computer] --> B[«Credenziali di un altro computer»]
  B -->|frase giusta, «Apri le credenziali»| C[Credenziali aperte: ora le protegge Windows per questo utente]
  B -->|frase sbagliata| B
  B -->|«Non la ricordo: accedi di nuovo»| D[Conferma: le credenziali vecchie vanno da parte, si rifà l’accesso agli account]
  B -->|«Più tardi»| E[Posta leggibile, sincronizzazione e invio fermi]`,
    steps: [
      {
        user: 'Apre Qamille sulla cartella portata dall’altro computer',
        see: 'Sopra la posta, la finestra «Credenziali di un altro computer» chiede la frase di trasferimento. «Apri le credenziali» è spento finché il campo è vuoto.',
        shot: 'finestra',
        run: async (page) => {
          await page.getByRole('dialog', { name: 'Credenziali di un altro computer' }).waitFor();
          await page.getByRole('button', { name: 'Apri le credenziali', disabled: true }).waitFor();
        },
      },
      {
        user: 'Scrive la frase di trasferimento',
        see: '«Apri le credenziali» si accende.',
        shot: 'frase',
        run: async (page) => {
          await page.getByRole('dialog', { name: 'Credenziali di un altro computer' }).getByLabel('Frase di trasferimento').fill('frase di prova lunga');
          await page.getByRole('button', { name: 'Apri le credenziali', disabled: false }).waitFor();
        },
      },
      {
        user: 'Preme «Apri le credenziali»',
        see: 'La finestra si chiude e un avviso conferma: «Credenziali aperte: ora le protegge Windows per questo utente.»',
        shot: 'aperte',
        run: async (page) => {
          await page.getByRole('dialog', { name: 'Credenziali di un altro computer' }).getByRole('button', { name: 'Apri le credenziali' }).click();
          await page.getByText('Credenziali aperte: ora le protegge Windows per questo utente.', { exact: true }).waitFor();
        },
      },
    ],
    variants: [
      'Con le credenziali di un altro computer e `transfer: false` il titolo resta «Credenziali di un altro computer». Al posto della frase c’è «Accedi di nuovo agli account». Si può anche scegliere «Più tardi».',
      'Chiave danneggiata (`state: \'damaged\'`): la finestra «Le credenziali non si aprono» lo dice e offre «Accedi di nuovo agli account». Windows che non riesce ad aprirla o file che ora non si leggono (`\'unavailable\'`, `\'storage\'`): la finestra dice quale caso è e offre «Riprova»; con `\'unavailable\'`, se riprovare non basta, compare anche «Accedi di nuovo agli account».',
      '«Più tardi» chiude la finestra: le credenziali si aprono poi da Impostazioni → Account.',
      'La frase di trasferimento si sceglie in Impostazioni → Account, sul computer di partenza ([Account di posta](impostazioni-account.md)).',
    ],
    sources: ['desktop/src/components/VaultNotice.tsx', 'desktop/src/components/VaultUnlock.tsx', 'desktop/src/components/VaultSettings.tsx', 'desktop/src/lib/vault.ts', 'desktop/src/lib/preview-vault.ts'],
  },
  {
    id: 'avvio-password-provvisoria',
    title: 'Superare un errore di accesso e cambiare la password provvisoria',
    category,
    page: 'Accesso',
    summary: 'Aspetta il controllo iniziale, corregge una password rifiutata e ne sceglie una personale.',
    goal: 'Quando il server riconosce una password provvisoria, bisogna sceglierne una nuova prima di entrare.',
    before: 'Edizione Professional senza sessione. L’anteprima trattiene la risposta iniziale, rifiuta il primo accesso e al secondo simula una password provvisoria. Le password di prova non appartengono ad alcun account.',
    ready: false,
    init: (server) => {
      window.__previewServer = server;
      window.__previewCommandBarrier = {
        server_status: new Promise((resolve) => { window.releaseStartup = resolve; }),
      };
    },
    initArg: { edition: 'professional', login: 'wrong' },
    diagram: `flowchart TD
  A[Apertura] -->|senza sessione| B[Accesso e consenso]
  B --> C[Modulo di accesso]
  C -->|password errata| C
  C -->|password provvisoria| D[Nuova password]
  D -->|le password non coincidono| D
  D -->|«Cambia ed entra»| E[Posta in arrivo]`,
    steps: [
      {
        user: 'Aspetta che Qamille controlli la sessione',
        see: 'Compare «Apertura del tuo spazio di lavoro». Non si può ancora scrivere un messaggio.',
        shot: 'attesa', recapture: true,
        run: async (page) => {
          await page.waitForFunction(() => window.__previewCalls.includes('server_status'));
          await page.getByRole('heading', { name: 'Apertura del tuo spazio di lavoro' }).waitFor();
          await page.getByRole('button', { name: /^Nuovo messaggio/ }).waitFor({ state: 'hidden' });
        },
      },
      {
        user: 'Preme «Accedi», dà il consenso e prova una password errata',
        see: 'Il modulo resta aperto con «Username, email o password non corretti.»',
        shot: 'rifiutata', recapture: true,
        run: async (page) => {
          await page.evaluate(() => window.releaseStartup());
          await page.getByRole('button', { name: 'Accedi', exact: true }).click();
          const form = connection(page);
          await form.getByRole('button', { name: 'Acconsento, continua' }).click();
          await form.getByLabel('Username o email').fill('mario');
          await form.getByLabel('Password', { exact: true }).fill('errata');
          await form.getByRole('button', { name: 'Accedi', exact: true }).click();
          await form.getByText('Username, email o password non corretti.').waitFor();
        },
      },
      {
        user: 'Riprova con la password provvisoria',
        see: '«Nuova password» chiede una password personale di almeno 10 caratteri, da scrivere due volte.',
        shot: 'provvisoria', recapture: true,
        run: async (page) => {
          await page.evaluate(() => { window.__previewServer.login = 'temporary'; });
          await connection(page).getByLabel('Password', { exact: true }).fill('provvisoria di esempio');
          await connection(page).getByRole('button', { name: 'Accedi', exact: true }).click();
          await connection(page).getByLabel('Ripeti la nuova password').waitFor();
        },
      },
      {
        user: 'Scrive due volte la nuova password e preme «Cambia ed entra»',
        see: 'Si apre Posta in arrivo.',
        shot: 'posta', recapture: true,
        run: async (page) => {
          const form = connection(page);
          await form.getByLabel('Nuova password', { exact: true }).fill('solo una prova');
          await form.getByLabel('Ripeti la nuova password').fill('solo una prova');
          await form.getByRole('button', { name: 'Cambia ed entra' }).click();
          await page.getByRole('heading', { name: 'Posta in arrivo', level: 1 }).waitFor();
        },
      },
    ],
    variants: [
      'Se la conferma è diversa, «Le due password non coincidono.» lascia aperto il modulo.',
      'Con il valore `limit` al posto di `temporary` compare «Troppi dispositivi». «Annulla» evita di disattivare un altro dispositivo.',
    ],
    sources: [...sources, 'desktop/src/App.tsx'],
  },
];

// What the steps call: the flow's page prints the ones it uses before its steps.
export const helpers = { connection };
