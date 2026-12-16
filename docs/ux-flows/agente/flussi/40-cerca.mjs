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
    summary: 'Scrive nel campo di ricerca, legge i risultati, li ordina e torna all’elenco.',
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
        see: 'Sotto il campo si apre un pannello con i filtri rapidi, alcune persone della rubrica (con un solo account, quelle viste in quella casella) e «Filtri avanzati».',
        shot: 'pannello',
        run: async (page) => {
          await field(page).click();
          await panel(page).getByRole('group', { name: 'Filtri rapidi' }).waitFor();
        },
      },
      {
        user: 'Scrive «proposal»',
        see: 'L’elenco diventa «Risultati di ricerca»: un messaggio, con la parola evidenziata nell’oggetto e nel testo, la cartella e la casella. Il pannello resta aperto e copre gli strumenti sopra i risultati («Ordina per», «Non la trovo», «Filtri di ricerca»), che si vedono al passo dopo.',
        shot: 'risultati',
        settle: 900,
        run: async (page) => {
          await field(page).fill('proposal');
          await page.getByRole('heading', { name: 'Risultati di ricerca', level: 1 }).waitFor();
        },
      },
      {
        user: 'Preme Invio e apre il risultato',
        see: 'Il pannello sotto il campo si chiude; il messaggio si apre a destra come da qualsiasi cartella.',
        shot: 'risultato-aperto',
        run: async (page) => {
          await field(page).press('Enter');
          await page.locator('.mail-row').first().locator('[data-slot=item-row-button]').click();
          await page.getByRole('heading', { name: /Q4 proposal/, level: 2 }).waitFor();
        },
      },
      {
        user: 'Apre «Ordina per»',
        see: 'I risultati si ordinano per data («Più recenti») o per «Pertinenza».',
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
      'Il campo c’è solo nelle cartelle della posta: Calendario, Rubrica e le altre pagine hanno la loro ricerca.',
    ],
    sources,
  },
  {
    id: 'cerca-filtri',
    title: 'Filtrare la ricerca',
    category,
    page: 'Posta',
    summary: 'Usa i filtri rapidi, le persone e i filtri avanzati al posto degli operatori.',
    goal: 'Il pannello sotto il campo scrive la ricerca per la persona: un filtro rapido o una persona aggiungono il loro operatore al campo; «Filtri avanzati» apre un modulo con mittente, destinatario, periodo, allegato, cartella e stato.',
    diagram: `
flowchart TD
  A[Pannello della ricerca] -->|filtro rapido| B[Operatore nel campo, risultati subito]
  A -->|una persona| B
  A -->|«Filtri avanzati»| C[Modulo: Da, A, Quando, Allegato, Cartella, Stato, Ordina per]
  C -->|«Applica»| B
  C -->|«Azzera»: campi vuoti| C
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
        see: 'In cima il pannello elenca i «Filtri applicati», ognuno con la sua X. Il modulo ha un campo per ogni criterio.',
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
          await page.getByRole('option').first().waitFor();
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
        },
      },
    ],
    variants: [
      'I filtri rapidi sono: Non letti, Con allegato, Oggi, Ultimi 7 giorni, Fissati, Da fare.',
      '«Altri filtri» nel modulo aggiunge i criteri meno usati.',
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
  C -->|«Cerca sul server»| E[Ricerca nella casella remota]
  E -->|«Annulla ricerca sul server»| C
  E --> F[«Altri risultati dal server»]`,
    steps: [
      {
        user: 'Cerca «fattura» con il filtro «Non letti»',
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
        see: 'Un riquadro propone come allargare la ricerca.',
        shot: 'non-la-trovo',
        run: async (page) => {
          await page.getByRole('button', { name: 'Non la trovo' }).click();
          await page.getByText(/Amplia la ricerca|Modifica i gruppi/).waitFor();
        },
      },
    ],
    variants: [
      'Se l’indice della posta non è ancora completo il pulsante diventa «Parziali», con un’icona d’avviso: il riquadro spiega la copertura e offre «Cerca sul server».',
      'Durante la ricerca sul server il riquadro offre «Annulla ricerca sul server»; se ce ne sono altri, «Altri risultati dal server».',
    ],
    sources: [...sources, 'desktop/tests/remote-search.mjs'],
  },
];

// What the steps call: the flow's page prints the ones it uses before its steps.
export const helpers = { field, panel };
