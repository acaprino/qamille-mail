// The frame every page shares: the title bar and its navigation, the sidebar, the command palette, the appearance, a narrow window.
const category = 'Finestra e navigazione';
const place = (page, name) => page.getByRole('navigation', { name: 'Navigazione principale' }).getByRole('button', { name });
const sidebar = (page) => page.locator('[data-slot="sidebar"]');
const palette = (page) => page.getByRole('dialog', { name: 'Palette comandi' });
const sources = ['desktop/src/App.tsx', 'desktop/src/ui/AppShell.tsx', 'desktop/src/components/Sidebar.tsx'];

export default [
  {
    id: 'finestra-navigazione',
    title: 'Passare da una pagina all’altra',
    category,
    page: 'Finestra',
    summary: 'Usa la navigazione nella barra del titolo per andare a Calendario, Rubrica, Riunioni, Assistente e tornare alla Posta.',
    goal: 'Da 1140 px in su le cinque pagine di Qamille stanno nella barra del titolo. Tra 620 e 1139 px occupano una riga a parte. Calendario e Rubrica hanno la loro barra laterale, Riunioni e Assistente tengono quella della posta; la barra del titolo, con la sincronizzazione e «Nuovo messaggio», resta la stessa, mentre la ricerca della posta c’è solo nella Posta.',
    diagram: `
flowchart LR
  P[Posta] <--> C[Calendario]
  P <--> R[Rubrica]
  P <--> M[Riunioni]
  P <--> A[Assistente]
  P -->|barra laterale| S[Impostazioni]
  P -->|barra laterale| T[Attività]`,
    steps: [
      {
        user: 'Guarda la finestra appena aperta',
        see: 'In alto la barra del titolo: il nome dell’app, le cinque pagine con «Posta» segnata, la ricerca, la palette dei comandi, la sincronizzazione, il pulsante per passare all’aspetto scuro e «Nuovo messaggio». A sinistra la barra laterale, poi l’elenco e il pannello di lettura.',
        shot: 'posta',
        run: async (page) => {
          await page.getByRole('heading', { name: 'Posta in arrivo', level: 1 }).waitFor();
        },
      },
      {
        user: 'Preme «Calendario»',
        see: 'La pagina cambia: la barra laterale mostra i calendari, il contenuto la settimana.',
        shot: 'calendario',
        run: async (page) => {
          await place(page, 'Calendario').click();
          await page.getByRole('main', { name: 'Calendario' }).waitFor();
        },
      },
      {
        user: 'Preme «Rubrica»',
        see: 'I contatti, con le rubriche nella barra laterale.',
        shot: 'rubrica',
        run: async (page) => {
          await place(page, 'Rubrica').click();
          await page.getByRole('main', { name: 'Rubrica' }).waitFor();
        },
      },
      {
        user: 'Preme «Riunioni»',
        see: 'L’elenco delle riunioni, prossime e passate; a destra «Seleziona una riunione» finché non se ne sceglie una.',
        shot: 'riunioni',
        run: async (page) => {
          await place(page, 'Riunioni').click();
          await page.getByRole('main', { name: 'Riunioni' }).waitFor();
        },
      },
      {
        user: 'Preme «Assistente»',
        see: 'La pagina delle domande sulla propria posta.',
        shot: 'assistente',
        run: async (page) => {
          await place(page, 'Assistente').click();
          await page.getByRole('main', { name: 'Assistente' }).waitFor();
        },
      },
      {
        user: 'Torna a «Posta»',
        see: 'Durante il caricamento il totale resta in attesa. Quando la cartella è pronta, si riapre «Q4 proposal» se è ancora presente.',
        shot: 'di-nuovo-posta',
        recapture: true,
        run: async (page) => {
          await place(page, 'Posta').click();
          await page.getByRole('heading', { name: 'Posta in arrivo', level: 1 }).waitFor();
          await page.getByRole('heading', { name: /Q4 proposal/, level: 2 }).waitFor();
        },
      },
    ],
    variants: [
      'Impostazioni e «Cronologia delle attività» non sono nella barra del titolo: stanno in fondo alla barra laterale e nel menu dell’utente ([La barra laterale](finestra-barra-laterale.md)).',
      'Dalla tastiera: la [palette dei comandi](finestra-palette-comandi.md) porta a ogni pagina.',
      'Sotto i 620 px, cioè solo nell’anteprima, le cinque pagine scendono in una barra in fondo ([Finestra piccola e disposizioni strette](finestra-stretta.md)).',
      'L’etichetta «Anteprima» nella barra del titolo c’è solo nel browser: dice che i dati sono di esempio.',
    ],
    native: ['Nell’app la barra del titolo è anche la maniglia per spostare la finestra e porta a destra i comandi riduci, ingrandisci e chiudi. Quando la X nasconde la finestra, si esce con «Esci» dal menu dell’icona nell’area di notifica.'],
    sources,
  },
  {
    id: 'finestra-barra-laterale',
    title: 'La barra laterale: account, cartelle, menu dell’utente',
    category,
    page: 'Finestra',
    summary: 'Sceglie un account, comprime ed espande la barra laterale, apre il menu dell’utente.',
    goal: 'La barra laterale della posta sceglie di quale account si vede la posta, porta alle cartelle e alle etichette e, in fondo, nella riga dell’utente, a cronologia e impostazioni. Compressa lascia solo le icone.',
    diagram: `
flowchart TD
  A[Barra laterale] -->|«Account»| B[Tutti gli account / un account]
  B -->|sceglie un account| C[Elenco solo di quell’account, «Seleziona un messaggio»]
  A -->|«Comprimi la barra laterale»| D[Solo icone]
  D -->|«Espandi la barra laterale»| A
  A -->|nome dell’utente in fondo| E[Menu: Account di posta, Cronologia delle attività, Impostazioni]`,
    steps: [
      {
        user: 'Apre il selettore degli account in cima alla barra laterale',
        see: 'L’elenco: «Tutti gli account» e ogni account con il suo indirizzo.',
        shot: 'account',
        run: async (page) => {
          await sidebar(page).getByRole('button', { name: /^Account · / }).click();
          await page.getByRole('menuitemradio', { name: /^Work/ }).waitFor();
        },
      },
      {
        user: 'Sceglie «Work»',
        see: 'L’elenco mostra solo la posta di Work («2 da leggere») e il pannello di lettura aspetta un messaggio. I numeri accanto alle cartelle, nell’anteprima, restano quelli di tutti gli account.',
        shot: 'un-account',
        run: async (page) => {
          await page.getByRole('menuitemradio', { name: /^Work/ }).click();
          await sidebar(page).getByRole('button', { name: 'Account · Work', exact: true }).waitFor();
        },
      },
      {
        user: 'Preme «Comprimi la barra laterale»',
        see: 'La barra si riduce a una colonna di icone; l’elenco e il pannello di lettura prendono lo spazio. Il nome di ogni icona appare passandoci sopra.',
        shot: 'compressa',
        run: async (page) => {
          await page.getByRole('button', { name: 'Comprimi la barra laterale' }).click();
          await page.getByRole('button', { name: 'Espandi la barra laterale' }).waitFor();
        },
      },
      {
        user: 'La espande di nuovo',
        see: 'Sotto le cartelle ci sono le etichette, ognuna con il suo colore: un clic mostra i messaggi che la portano. Il titolo «Etichette» chiude il gruppo, che parte già chiuso quando sono più di sei.',
        shot: 'etichette',
        run: async (page) => {
          await page.getByRole('button', { name: 'Espandi la barra laterale' }).click();
          await sidebar(page).getByRole('button', { name: 'Projects' }).waitFor();
        },
      },
      {
        user: 'Preme il proprio nome in fondo alla barra',
        see: 'Il menu dell’utente: «Account di posta», «Cronologia delle attività» e «Impostazioni».',
        shot: 'menu-utente',
        run: async (page) => {
          await page.getByRole('complementary').getByRole('button', { name: /^Alex/ }).click();
          await page.getByRole('menu', { name: 'Alex' }).waitFor();
        },
      },
    ],
    variants: [
      'Il numero accanto a una cartella conta ciò che aspetta lì: i non letti in Posta in arrivo, le cose da fare, le bozze.',
      'Il numero accanto a «Cronologia delle attività» conta gli errori da vedere ([Attività](attivita-cronologia.md)).',
      'Calendario, Rubrica e Impostazioni hanno ciascuna la propria barra laterale. Riunioni e Assistente mantengono quella della posta.',
      'La barra compressa resta al prossimo avvio; la scelta dell’account no: si riparte da «Tutti gli account».',
    ],
    sources: [...sources, 'desktop/src/ui/Sidebar.tsx'],
  },
  {
    id: 'finestra-palette-comandi',
    title: 'La palette dei comandi',
    category,
    page: 'Finestra',
    summary: 'Apre la palette, scrive qualche lettera e con Invio va alla pagina o lancia il comando.',
    goal: 'La palette dei comandi raggiunge dalla tastiera le pagine e i comandi principali della finestra.',
    diagram: `
flowchart TD
  A[Qualsiasi pagina] -->|pulsante «Palette comandi», o Ctrl+Maiusc+K| B[Palette: comandi e navigazione]
  B -->|scrive| C[Elenco filtrato]
  C -->|↑ ↓ e Invio, o clic| D[Comando eseguito, palette chiusa]
  B -->|Esc| A`,
    steps: [
      {
        user: 'Preme «Palette comandi» nella barra del titolo',
        see: 'Una finestra al centro: un campo, i comandi («Cerca nella posta», «Nuovo messaggio», «Sincronizza posta») e la navigazione. In fondo i tasti: ↑ ↓ per spostarsi, Invio per eseguire, Esc per chiudere.',
        shot: 'palette',
        run: async (page) => {
          await page.getByRole('button', { name: 'Palette comandi' }).click();
          await palette(page).getByRole('option', { name: 'Nuovo messaggio' }).waitFor();
        },
      },
      {
        user: 'Scrive «cal»',
        see: 'L’elenco si riduce a «Calendario», già scelto.',
        shot: 'filtrata',
        run: async (page) => {
          await palette(page).getByRole('combobox', { name: 'Palette comandi' }).fill('cal');
          await palette(page).getByRole('option', { name: 'Calendario' }).waitFor();
        },
      },
      {
        user: 'Preme Invio',
        see: 'La palette si chiude e si apre il Calendario.',
        shot: 'calendario',
        run: async (page) => {
          await page.keyboard.press('Enter');
          await page.getByRole('main', { name: 'Calendario' }).waitFor();
        },
      },
    ],
    variants: [
      'Ctrl+Maiusc+K apre la palette quando lo spazio di lavoro è pronto. Prima chiudi eventuali finestre di dialogo o l’anteprima di stampa.',
      'Le voci: «Cerca nella posta», «Nuovo messaggio», «Sincronizza posta» (quando non sta già sincronizzando) e, sotto «Navigazione», Posta in arrivo, Calendario, Rubrica, Riunioni, Assistente, Attività, Impostazioni.',
      'Un testo che non trova nulla lascia l’elenco vuoto: Esc chiude senza fare niente.',
    ],
    sources,
  },
  {
    id: 'finestra-aspetto-scuro',
    title: 'Passare all’aspetto scuro',
    category,
    page: 'Finestra',
    summary: 'Con il pulsante nella barra del titolo passa dall’aspetto chiaro a quello scuro e torna indietro.',
    goal: 'L’aspetto chiaro o scuro si cambia con un clic da qualsiasi pagina; i colori dell’accento e la densità si scelgono nelle impostazioni.',
    diagram: `
flowchart LR
  A[Aspetto chiaro] -->|«Attiva o disattiva l’aspetto scuro»| B[Aspetto scuro]
  B -->|lo stesso pulsante| A`,
    steps: [
      {
        user: 'Preme il pulsante con la luna nella barra del titolo',
        see: 'Tutta la finestra passa all’aspetto scuro: barra del titolo, barra laterale, elenco e messaggio.',
        shot: 'scuro',
        run: async (page) => {
          await page.getByRole('button', { name: 'Attiva o disattiva l’aspetto scuro' }).click();
        },
      },
      {
        user: 'Lo preme di nuovo',
        see: 'Torna l’aspetto chiaro.',
        shot: 'chiaro',
        run: async (page) => {
          await page.getByRole('button', { name: 'Attiva o disattiva l’aspetto scuro' }).click();
        },
      },
    ],
    variants: [
      'La scelta resta al prossimo avvio.',
      'Tema, accento e densità: [Impostazioni: colori e densità](impostazioni-colori.md).',
      'Il corpo di un messaggio HTML, scritto per un fondo bianco, nell’aspetto scuro si vede invertito in blocco; le immagini restano con i loro colori.',
    ],
    native: ['All’avvio l’app applica il tema prima di mostrare la finestra, così non si vede un lampo chiaro (`theme-boot.js`).'],
    sources: [...sources, 'desktop/src/theme/', 'desktop/public/theme-boot.js'],
  },
  {
    id: 'finestra-stretta',
    title: 'Finestra piccola e disposizioni strette',
    category,
    page: 'Finestra',
    summary: 'Riduce la finestra al minimo, poi (solo nell’anteprima) più stretta: una colonna alla volta, menu delle cartelle, pagine in fondo.',
    goal: 'La finestra dell’app su Windows non scende sotto 1000×640 px: lì le tre colonne restano e le cinque pagine passano in una riga sotto la barra del titolo. Le disposizioni più strette, a una colonna, esistono nell’interfaccia ma si raggiungono solo nell’anteprima nel browser.',
    viewport: { width: 1000, height: 640 },
    diagram: `
flowchart TD
  A[1000×640: tre colonne, pagine in una riga a parte] -->|più stretta, solo nell’anteprima| B[Messaggio a tutta finestra]
  B -->|«Torna ai messaggi»| C[Elenco a tutta finestra]
  C -->|clic su un messaggio| B
  C -->|«Apri il menu»| D[Menu: account, cartelle, etichette]
  D -->|sceglie una cartella| C
  C -->|barra in fondo| E[Calendario, Rubrica, Riunioni, Assistente]`,
    steps: [
      {
        user: 'Riduce la finestra al minimo (1000×640)',
        see: 'Restano le tre colonne. Le cinque pagine passano in una riga sotto la barra del titolo e, nel pannello di lettura, le azioni meno usate vanno sotto «Altre azioni sul messaggio».',
        shot: 'minimo',
        recapture: true,
        run: async (page) => {
          await page.getByRole('heading', { name: 'Posta in arrivo', level: 1 }).waitFor();
        },
      },
      {
        user: 'Nell’anteprima, stringe la finestra a 520 px',
        see: 'Si vede solo il messaggio aperto, con «Torna ai messaggi» in testa alla barra delle azioni. Le pagine sono scese in una barra in fondo.',
        shot: 'messaggio',
        run: async (page) => {
          await page.setViewportSize({ width: 520, height: 800 });
          await page.getByRole('button', { name: 'Torna ai messaggi' }).waitFor();
        },
      },
      {
        user: 'Preme «Torna ai messaggi»',
        see: 'L’elenco prende tutta la finestra.',
        shot: 'elenco',
        run: async (page) => {
          await page.getByRole('button', { name: 'Torna ai messaggi' }).click();
          await page.getByRole('heading', { name: 'Posta in arrivo', level: 1 }).waitFor();
        },
      },
      {
        user: 'Preme «Apri il menu» nella barra del titolo',
        see: 'La barra laterale entra da sinistra sopra l’elenco: account, cartelle, etichette, attività e impostazioni.',
        shot: 'menu',
        run: async (page) => {
          await page.getByRole('button', { name: 'Apri il menu' }).click();
          await sidebar(page).getByRole('button', { name: /^Da fare/ }).waitFor();
        },
      },
      {
        user: 'Sceglie «Da fare»',
        see: 'Il menu si chiude e l’elenco mostra la cartella scelta.',
        shot: 'cartella',
        run: async (page) => {
          await sidebar(page).getByRole('button', { name: /^Da fare/ }).click();
          await page.getByRole('heading', { name: 'Da fare', level: 1 }).waitFor();
        },
      },
      {
        user: 'Preme «Calendario» nella barra in fondo',
        see: 'Il calendario, anch’esso su una colonna.',
        shot: 'calendario',
        run: async (page) => {
          await place(page, 'Calendario').click();
          await page.getByRole('main', { name: 'Calendario' }).waitFor();
        },
      },
    ],
    variants: [
      'A larghezze di mezzo (per esempio 720 px) la barra laterale resta come colonna di icone e le pagine stanno su una riga separata in alto. l’elenco e il messaggio si alternano allo stesso modo.',
      'Allargando la finestra tornano le tre colonne, senza perdere la cartella né il messaggio aperto.',
    ],
    native: ['`minWidth: 1000` e `minHeight: 640` in `desktop/src-tauri/tauri.conf.json`: nell’app installata si vede solo il primo passo.'],
    sources: [...sources, 'desktop/src-tauri/tauri.conf.json'],
  },
];

// What the steps call: the flow's page prints the ones it uses before its steps.
export const helpers = { place, sidebar, palette };
