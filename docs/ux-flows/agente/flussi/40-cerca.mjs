// Mail search: the field in the title bar, the panel under it and the results.
const category = 'Posta: cercare';
const field = (page) => page.getByRole('searchbox', { name: 'Cerca email' });
const panel = (page) => page.locator('#search-filters-popover');
const sources = ['desktop/src/components/SearchBar.tsx', 'desktop/src/components/SearchFilters.tsx', 'desktop/src/lib/search.ts', 'desktop/src/App.tsx', 'docs/ricerca-email-specifica.md'];

export default [
  {
    id: 'cerca-posta',
    title: 'Cercare nella posta',
    category,
    page: 'Posta',
    summary: 'Scrive nel campo di ricerca, legge il risultato, apre l’elenco degli ordinamenti e torna all’elenco.',
    goal: 'Il campo «Cerca nella posta» sta nella barra del titolo di ogni cartella della posta, tranne Bozze. I risultati prendono il posto dell’elenco mentre si scrive, con le parole trovate evidenziate, la cartella e la casella di ogni messaggio.',
    diagram: `
flowchart TD
  A[Elenco della cartella] -->|clic nel campo, o Ctrl+K| B[Pannello: filtri rapidi e persone]
  B -->|scrive| C[«Risultati di ricerca» al posto dell’elenco]
  C -->|Invio| D[Ricerca ricordata, pannello chiuso]
  C -->|«Ordina per»| E[Più recenti / Pertinenza]
  C -->|clic su un risultato| F[Messaggio nel pannello di lettura]
  C -->|Esc, o campo svuotato| A
  C -->|testo non valido| G[«Correggi la ricerca» con «Cerca come testo»]`,
    steps: [
      {
        user: 'Fa clic nel campo «Cerca nella posta»',
        see: 'Sotto il campo si apre un pannello con i filtri rapidi, le persone a cui si scrive di più (con un solo account, quelle di quella casella) e «Filtri avanzati».',
        shot: 'pannello',
        run: async (page) => {
          await field(page).click();
          await panel(page).getByRole('group', { name: 'Filtri rapidi' }).waitFor();
        },
      },
      {
        user: 'Scrive «proposal»',
        see: 'L’elenco diventa «Risultati di ricerca»: un messaggio, con «proposal» evidenziato nell’oggetto. «Più recenti» resta visibile a sinistra. Il pannello copre parte della riga e indica «Tutti gli account · Tutta la posta, esclusi Spam e Cestino · Europe/Rome».',
        shot: 'risultati',
        settle: 900,
        run: async (page) => {
          await field(page).fill('proposal');
          await page.getByRole('heading', { name: 'Risultati di ricerca', level: 1 }).waitFor();
        },
      },
      {
        user: 'Preme Invio e apre il risultato',
        see: 'Il pannello si chiude. A destra resta aperto «Q4 proposal», già selezionato all’avvio. Ora si vedono «Non la trovo» e il pulsante dei filtri.',
        shot: 'risultato-aperto',
        run: async (page) => {
          await field(page).press('Enter');
          await page.locator('[data-mail-open]', { hasText: 'Q4 proposal' }).click();
          await page.getByRole('heading', { name: /Q4 proposal/, level: 2 }).waitFor();
        },
      },
      {
        user: 'Apre «Ordina per»',
        see: 'I risultati si ordinano per data («Più recenti») o per «Pertinenza». Qui resta selezionato «Più recenti». Con l’operatore `around:` compare anche «Più vicine».',
        shot: 'ordina',
        run: async (page) => {
          await page.getByRole('combobox', { name: 'Ordina per' }).click();
          await page.getByRole('option', { name: 'Pertinenza' }).waitFor();
        },
      },
      {
        user: 'Chiude l’elenco e svuota il campo',
        see: 'Tornano l’elenco e il messaggio che c’erano prima della ricerca.',
        shot: 'elenco-di-prima',
        run: async (page) => {
          await page.keyboard.press('Escape');
          await field(page).fill('');
          await page.getByRole('heading', { name: 'Posta in arrivo', level: 1 }).waitFor();
        },
      },
    ],
    variants: [
      'Tastiera: Ctrl+K porta il fuoco nel campo. Il primo Esc chiude il pannello, il secondo svuota il campo.',
      'Palette dei comandi: «Cerca nella posta».',
      'La ricerca vale per l’account scelto nella barra laterale; con «Tutti gli account» cerca in tutte le caselle.',
      'Il campo accetta operatori (`from:`, `has:attachment`, `before:`…): il pannello li mostra sotto «Mostra operatori». Una ricerca scritta male mostra «Correggi la ricerca» con «Cerca come testo».',
      '«Salva ricerca», in fondo al pannello, conserva la ricerca mostrata nella barra laterale con caselle, periodo e ordine. Il tasto destro sulla riga permette di modificarla, spostarla o eliminarla.',
      'Fuori dalla posta, Ctrl+K richiama la ricerca della posta. Il campo «Cerca nei contatti» della Rubrica serve invece a cercare persone.',
    ],
    sources,
  },
  {
    id: 'cerca-filtri',
    title: 'Filtrare la ricerca',
    category,
    page: 'Posta',
    summary: 'Combina «Con allegato» con il filtro di cartella.',
    goal: 'Il pannello sotto il campo scrive la ricerca per la persona: un filtro rapido o una persona aggiungono il loro operatore al campo; «Filtri avanzati» apre un modulo con mittente, destinatario, periodo, allegato, cartella e stato.',
    diagram: `
flowchart TD
  A[Pannello della ricerca] -->|filtro rapido| B[Operatore nel campo, risultati subito]
  A -->|una persona| B
  A -->|«Filtri avanzati»| C[Modulo: Da, A, Quando, Allegato, Cartella, Stato, Ordina per]
  C -->|«Applica»| B
  C -->|«Azzera» svuota i criteri del modulo| C
  B -->|icona «Filtri di ricerca» sopra i risultati| A`,
    steps: [
      {
        user: 'Apre il pannello e sceglie il filtro rapido «Con allegato»',
        see: 'Il campo riceve l’operatore del filtro (`has:attachment`), i risultati mostrano solo i messaggi con allegati e il pannello resta aperto con il filtro tra quelli applicati.',
        shot: 'filtro-rapido',
        settle: 900,
        run: async (page) => {
          await field(page).click();
          await panel(page).getByRole('button', { name: 'Con allegato' }).click();
          await page.getByRole('heading', { name: 'Risultati di ricerca', level: 1 }).waitFor();
        },
      },
      {
        user: 'Nel pannello, rimasto aperto, apre «Filtri avanzati»',
        see: 'In cima resta «Con allegato» con una X per toglierlo. Il modulo mostra i criteri principali. «Altri filtri» ne apre altri.',
        shot: 'filtri-avanzati',
        run: async (page) => {
          await panel(page).getByRole('button', { name: 'Filtri avanzati' }).click();
          await panel(page).getByRole('button', { name: 'Applica' }).waitFor();
        },
      },
      {
        user: 'Sceglie «Cartella»',
        see: 'L’elenco propone le cartelle in cui limitare la ricerca.',
        shot: 'filtro-cartella',
        run: async (page) => {
          await panel(page).getByRole('combobox', { name: 'Cartella' }).click();
          await page.getByRole('option', { name: 'Posta in arrivo', exact: true }).waitFor();
        },
      },
      {
        user: 'Sceglie «Posta in arrivo» e preme «Applica»',
        see: 'Il pannello si chiude e il campo riceve il nuovo criterio (`in:`); qui i risultati restano i due messaggi con allegato, che stanno entrambi in Posta in arrivo.',
        shot: 'applicato',
        settle: 900,
        run: async (page) => {
          await page.getByRole('option', { name: 'Posta in arrivo' }).click();
          await panel(page).getByRole('button', { name: 'Applica' }).click();
          await panel(page).waitFor({ state: 'hidden' });
          await page.locator('[data-mail-open]', { hasText: 'Invoice #2291' }).waitFor();
        },
      },
    ],
    variants: [
      'I filtri rapidi sono: Non letti, Con allegato, Oggi, Ultimi 7 giorni, Fissati, Da fare.',
      '«Altri filtri» aggiunge oggetto, testo, Cc, account, etichetta e categoria. «Azzera» svuota i criteri del modulo e lascia invariato l’ordinamento. Conferma con «Applica».',
      'Dopo una proposta scelta in «Non la trovo», sopra i risultati compare «Annulla modifica», che rimette la ricerca di prima.',
      'Tastiera: freccia giù dal campo porta il fuoco nel pannello.',
    ],
    sources,
  },
  {
    id: 'cerca-non-trovo',
    title: 'Allargare una ricerca che non trova',
    category,
    page: 'Posta',
    summary: 'Davanti a zero risultati apre «Non la trovo» e allarga la ricerca.',
    goal: 'Quando la ricerca non trova, lo stato vuoto lo dice e «Non la trovo» propone come allargarla: allargare le date, cercare la persona anche fra i destinatari o le parole anche nel testo, includere Spam e Cestino, cercare in tutti gli account, e, dove la casella lo permette, cercare sul server la posta non ancora scaricata.',
    diagram: `
flowchart TD
  A[Ricerca senza risultati] --> B[«Nessuna email corrisponde ai filtri»]
  B -->|«Non la trovo»| C[Proposte per allargare]
  C -->|una proposta| D[Nuova ricerca]
  P[«Parziali»] -->|se disponibile, «Cerca sul server»| E[Ricerca nella casella remota]
  E -->|«Annulla ricerca sul server»| P
  E --> F[«Altri risultati dal server»]`,
    steps: [
      {
        user: 'Scrive «fattura is:unread» nel campo di ricerca',
        see: 'Nessun messaggio: l’elenco mostra «Nessuna email corrisponde ai filtri» e invita ad aprire i filtri.',
        shot: 'nessun-risultato',
        settle: 900,
        run: async (page) => {
          await field(page).fill('fattura is:unread');
          await page.getByText('Nessuna email corrisponde ai filtri').waitFor();
        },
      },
      {
        user: 'Preme «Non la trovo»',
        see: 'Nel riquadro «Amplia la ricerca» l’unica proposta è «Includi Spam e Cestino». La ricerca resta invariata finché non si sceglie la proposta.',
        shot: 'non-la-trovo',
        run: async (page) => {
          await page.getByRole('button', { name: 'Non la trovo' }).click();
          await page.getByRole('button', { name: 'Includi Spam e Cestino' }).waitFor();
        },
      },
    ],
    variants: [
      'Se la copertura è incompleta o non verificata compare «Parziali» (nome accessibile «Risultati parziali»). «Cerca sul server» appare solo se la ricerca remota è disponibile. Vedi [Risultati parziali](cerca-risultati-parziali.md).',
      'Se cerchi per allegato, nome o tipo di file, «Parziali» compare anche finché Qamille non ha letto gli allegati di tutti i messaggi, e dice in quanti mancano: «Allegati ancora da leggere in 12 messaggi.»',
      'Durante la ricerca sul server il riquadro offre «Annulla ricerca sul server»; se ce ne sono altri, «Altri risultati dal server».',
    ],
    sources: [...sources, 'desktop/tests/remote-search.mjs'],
  },
  {
    id: 'cerca-risultati-parziali',
    title: 'Completare una ricerca sul server',
    category,
    page: 'Posta',
    summary: 'Controlla la copertura e carica due pagine di risultati dal server.',
    goal: 'Quando compare «Parziali», controlla quanta posta è stata esaminata prima di concludere che un messaggio manca.',
    before: 'L’anteprima simula 70 messaggi remoti. La prima richiesta ne restituisce 50.',
    init: (data) => { window.__previewRemote = data; },
    initArg: { total: 70 },
    diagram: `flowchart TD
  A[«Parziali»] -->|«Cerca sul server»| B[50 di 70]
  B -->|«Altri risultati dal server»| C[70 di 70]`,
    steps: [
      {
        user: 'Cerca «fattura», preme Invio e apre «Parziali»',
        see: 'Il riquadro spiega la copertura e offre «Cerca sul server».',
        shot: 'copertura', recapture: true,
        run: async (page) => {
          await field(page).fill('fattura');
          await field(page).press('Enter');
          await page.getByRole('button', { name: 'Risultati parziali', exact: true }).click();
          await page.getByRole('button', { name: 'Cerca sul server' }).waitFor();
        },
      },
      {
        user: 'Preme «Cerca sul server»',
        see: 'Il riquadro indica 50 di 70. Il pulsante propone di caricare gli altri risultati.',
        shot: 'prima-pagina', recapture: true,
        run: async (page) => {
          await page.getByRole('button', { name: 'Cerca sul server' }).click();
          await page.locator('[data-search-coverage]').filter({ hasText: '50 di 70' }).waitFor();
        },
      },
      {
        user: 'Preme «Altri risultati dal server»',
        see: 'Il totale sale a 70 di 70 e il pulsante scompare.',
        shot: 'completa', recapture: true,
        run: async (page) => {
          const more = page.getByRole('button', { name: 'Altri risultati dal server' });
          await more.click();
          await page.locator('[data-search-coverage]').filter({ hasText: '70 di 70' }).waitFor();
          await more.waitFor({ state: 'hidden' });
        },
      },
    ],
    sources: [...sources, 'desktop/tests/remote-search.mjs', 'desktop/src/lib/preview.ts'],
  },
];

// What the steps call: the flow's page prints the ones it uses before its steps.
export const helpers = { field, panel };
