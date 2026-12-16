// Writing mail: the composer, replies, drafts.
const category = 'Posta: scrivere';
const row = (page, subject) => page.locator('.mail-row', { hasText: subject }).locator('[data-slot=item-row-button]');
const composer = (page) => page.locator('.composer-panel');
const sources = ['desktop/src/components/Composer.tsx', 'desktop/src/components/ComposerDock.tsx', 'desktop/src/ui/DraftTabs.tsx', 'desktop/src/lib/composer.ts', 'desktop/src/App.tsx'];

export default [
  {
    id: 'scrivere-nuovo',
    title: 'Scrivere e inviare un nuovo messaggio',
    category,
    page: 'Posta',
    summary: 'Apre il compositore, mette destinatario, oggetto e testo, invia e può ancora annullare.',
    goal: 'Il compositore si apre in basso, sopra la pagina, da qualsiasi punto dell’app. Ogni modifica si salva da sola nelle bozze. «Invia» si accende quando c’è almeno un destinatario; dopo l’invio resta qualche secondo per annullare.',
    diagram: `
flowchart TD
  A[Qualsiasi pagina] -->|«Nuovo messaggio», o N| B[Compositore vuoto: «Salvato nelle bozze»]
  B -->|scrive destinatari, oggetto, testo| C[Bozza salvata a ogni modifica]
  C -->|«Invia»| D[Compositore chiuso, avviso con «Annulla»]
  D -->|«Annulla»| C
  D -->|il tempo scade| E[Messaggio in Inviati]
  D -->|l’invio fallisce| H[Avviso con l’errore e «Ignora l’azione non riuscita»]
  C -->|«Elimina bozza»| F[Bozza scartata]
  C -->|«Salva e chiudi la bozza»| G[Bozza in Bozze]`,
    steps: [
      {
        user: 'Preme «Nuovo messaggio» nella barra del titolo',
        see: 'Il compositore si apre in basso: mittente già scelto, campi A e Oggetto, barra di formattazione, corpo, e in fondo Invia (spento), Allega file, Firma, Elimina bozza. In fondo alla finestra compare la scheda della bozza.',
        shot: 'compositore-vuoto',
        settle: 900,
        run: async (page) => {
          await page.getByRole('button', { name: 'Nuovo messaggio' }).click();
          await composer(page).getByRole('textbox', { name: 'Corpo del messaggio' }).waitFor();
        },
      },
      {
        user: 'Scrive un indirizzo in «A» e lo conferma con Invio',
        see: 'L’indirizzo diventa un’etichetta nel campo. Mentre si scrive, la rubrica propone i contatti che corrispondono.',
        shot: 'destinatario',
        run: async (page) => {
          const to = composer(page).getByRole('combobox', { name: 'A', exact: true });
          await to.fill('maria@client-example.com');
          await to.press('Enter');
        },
      },
      {
        user: 'Scrive l’oggetto e il testo',
        see: 'Lo stato in testa passa da «Modifiche non salvate» a «Salvato nelle bozze»; «Invia» è acceso.',
        shot: 'messaggio-scritto',
        settle: 1200,
        run: async (page) => {
          await composer(page).getByRole('textbox', { name: 'Oggetto' }).fill('Budget Q4: i miei commenti');
          const body = composer(page).getByRole('textbox', { name: 'Corpo del messaggio' });
          await body.click();
          await page.keyboard.type('Ciao Maria, ho letto la proposta: il budget va bene, sposterei il lancio di una settimana.');
          await composer(page).getByText('Salvato nelle bozze').waitFor();
        },
      },
      {
        user: 'Preme «Invia»',
        see: 'Il compositore si chiude e in basso compare l’avviso dell’invio con «Annulla» e il tempo rimasto.',
        shot: 'inviato-annullabile',
        run: async (page) => {
          await composer(page).getByRole('button', { name: 'Invia', exact: true }).click();
          await page.getByRole('region', { name: 'Azioni recenti sulle email' }).waitFor();
        },
      },
      {
        user: 'Lascia scadere il tempo per annullare',
        see: 'Nell’app il messaggio parte e si ritrova in Inviati. L’anteprima non può inviare: l’avviso resta, con l’errore e «Ignora l’azione non riuscita». È lo stesso stato che l’app mostra quando un invio fallisce (rete assente, Gmail che rifiuta).',
        shot: 'invio-non-riuscito',
        run: async (page) => {
          await page.clock.fastForward(15000);
          await page.getByRole('button', { name: 'Ignora l’azione non riuscita' }).waitFor();
        },
      },
    ],
    variants: [
      'Tastiera, con «Scorciatoie a un tasto» attive: `N` apre un nuovo messaggio. Palette dei comandi: «Nuovo messaggio».',
      '«Cc» e «Ccn» aggiungono i loro campi. «Da» sceglie la casella o un alias configurato in Impostazioni → Firme e alias.',
      '«Annulla» nell’avviso riapre il compositore con il messaggio com’era.',
      'Un invio non riuscito resta nell’avviso e in Cronologia delle attività; la bozza non va persa.',
      'Un collegamento `mailto:` (dal sistema o da «Scrivi» nella Rubrica) apre il compositore già compilato.',
      'Chiudere la finestra con un invio in attesa chiede conferma.',
      
    ],
    sources,
  },
  {
    id: 'scrivere-rispondere',
    title: 'Rispondere e inoltrare',
    category,
    page: 'Posta in arrivo',
    summary: 'Risponde al mittente, a tutti, oppure inoltra il messaggio aperto.',
    goal: 'Le tre risposte stanno in testa al pannello di lettura. Aprono il compositore con destinatari, oggetto («Re:», «Fwd:») e messaggio citato già pronti; la firma sta sopra o sotto la citazione secondo le impostazioni.',
    diagram: `
flowchart TD
  A[Messaggio aperto] -->|«Rispondi», o R| B[Compositore: A = mittente, oggetto «Re:»]
  A -->|«Rispondi a tutti»| C[Compositore: A = mittente e destinatari, Cc = chi era in copia]
  A -->|«Inoltra»| D[Compositore: A vuoto, oggetto «Fwd:», messaggio citato senza allegati]
  B --> E[Testo sopra il messaggio citato]
  C --> E
  D --> E
  E -->|«Invia»| F[Avviso con «Annulla»; il messaggio risulta risposto]`,
    steps: [
      {
        user: 'Apre «Q4 proposal» e preme «Rispondi»',
        see: 'Il compositore si apre con il mittente in «A» e l’oggetto «Re: …»; sotto il corpo c’è «Posizione della firma» e, più in basso, il riquadro «Messaggio citato».',
        shot: 'risposta',
        settle: 900,
        run: async (page) => {
          await row(page, 'Q4 proposal').click();
          await page.getByRole('toolbar', { name: 'Azioni sul messaggio' }).getByRole('button', { name: 'Rispondi', exact: true }).click();
          await composer(page).getByRole('textbox', { name: 'Corpo del messaggio' }).waitFor();
        },
      },
      {
        user: 'Scrive la risposta',
        see: 'Il testo va sopra la citazione; la bozza si salva da sola.',
        shot: 'risposta-scritta',
        settle: 1200,
        run: async (page) => {
          await composer(page).getByRole('textbox', { name: 'Corpo del messaggio' }).click();
          await page.keyboard.type('Grazie Maria, ti mando i commenti entro giovedì.');
        },
      },
      {
        user: 'Chiude la risposta con «Salva e chiudi la bozza» e preme «Inoltra»',
        see: 'Un nuovo compositore con oggetto «Fwd: …», «A» vuoto e il messaggio originale citato; gli allegati del messaggio non vengono copiati.',
        shot: 'inoltro',
        settle: 900,
        run: async (page) => {
          await composer(page).getByRole('button', { name: 'Salva e chiudi la bozza' }).click();
          await composer(page).waitFor({ state: 'hidden' });
          await page.getByRole('toolbar', { name: 'Azioni sul messaggio' }).getByRole('button', { name: 'Inoltra' }).click();
          await composer(page).getByRole('textbox', { name: 'Corpo del messaggio' }).waitFor();
        },
      },
    ],
    variants: [
      'Tastiera, con «Scorciatoie a un tasto» attive: `R` risponde al messaggio aperto.',
      '«Rispondi a tutti» mette in «A» il mittente e gli altri destinatari del messaggio, e in «Cc» chi era in copia, senza i propri indirizzi.',
      'Le stesse tre voci sono nel menu del tasto destro della riga.',
      'In una conversazione ogni risposta ha i suoi pulsanti: si risponde a quel messaggio, non all’ultimo.',
    ],
    sources: [...sources, 'desktop/src/lib/reply-all.ts', 'desktop/src/components/Reader.tsx'],
  },
  {
    id: 'scrivere-bozze',
    title: 'Tenere più bozze aperte e riprenderle',
    category,
    page: 'Bozze',
    summary: 'Riduce una bozza a scheda, ne apre un’altra, le chiude e le ritrova nella pagina Bozze.',
    goal: 'Più messaggi possono restare aperti insieme: ogni bozza è una scheda in fondo alla finestra. Una bozza ridotta lascia libera la pagina e resta a un clic; una chiusa si ritrova nella pagina «Bozze».',
    diagram: `
flowchart TD
  A[Compositore aperto] -->|«Riduci la bozza»| B[Solo la scheda in fondo]
  B -->|clic sulla scheda| A
  A -->|«Nuovo messaggio»| C[Seconda scheda]
  C -->|clic su un’altra scheda| A
  A -->|«Salva e chiudi la bozza»| D[Scheda chiusa, bozza in «Bozze»]
  D -->|«Bozze» → clic sulla riga| A
  A -->|«Elimina bozza»| E[Bozza eliminata, avviso con «Annulla»]`,
    steps: [
      {
        user: 'Apre un nuovo messaggio e scrive l’oggetto',
        see: 'La scheda in fondo prende il nome dall’oggetto.',
        shot: 'bozza-aperta',
        settle: 1200,
        run: async (page) => {
          await page.getByRole('button', { name: 'Nuovo messaggio' }).click();
          await composer(page).getByRole('textbox', { name: 'Oggetto' }).fill('Ordine del giorno di lunedì');
          await composer(page).getByText('Salvato nelle bozze').waitFor();
        },
      },
      {
        user: 'Preme «Riduci la bozza»',
        see: 'Il compositore si chiude e resta la scheda in fondo alla finestra: la pagina sotto torna tutta visibile.',
        shot: 'bozza-ridotta',
        run: async (page) => {
          await composer(page).getByRole('button', { name: 'Riduci la bozza' }).click();
          await composer(page).waitFor({ state: 'hidden' });
        },
      },
      {
        user: 'Apre un secondo «Nuovo messaggio»',
        see: 'Le schede sono due; quella attiva è il messaggio aperto.',
        shot: 'due-schede',
        settle: 900,
        run: async (page) => {
          await page.getByRole('button', { name: 'Nuovo messaggio', exact: true }).click();
          await composer(page).getByRole('textbox', { name: 'Oggetto' }).fill('Preventivo');
          await page.getByRole('tablist', { name: 'Schede delle bozze' }).getByRole('tab').nth(1).waitFor();
        },
      },
      {
        user: 'Fa clic sulla prima scheda',
        see: 'Il compositore passa all’altra bozza, com’era stata lasciata.',
        shot: 'cambio-scheda',
        settle: 700,
        run: async (page) => {
          await page.getByRole('tablist', { name: 'Schede delle bozze' }).getByRole('tab', { name: /Ordine del giorno/ }).click();
          await composer(page).getByRole('textbox', { name: 'Oggetto' }).waitFor();
        },
      },
      {
        user: 'Preme «Salva e chiudi la bozza» e apre «Bozze» nella barra laterale',
        see: 'La pagina Bozze elenca tutte le bozze salvate, con destinatari, oggetto e data; le programmate hanno l’etichetta «Programmata».',
        shot: 'pagina-bozze',
        settle: 700,
        run: async (page) => {
          await composer(page).getByRole('button', { name: 'Salva e chiudi la bozza' }).click();
          await page.getByRole('navigation', { name: 'Barra laterale' }).getByRole('button', { name: /^Bozze/ }).click();
          await page.getByRole('heading', { name: 'Bozze', level: 1 }).waitFor();
        },
      },
      {
        user: 'Fa clic su una bozza dell’elenco',
        see: 'La bozza si riapre nel compositore, in una scheda.',
        shot: 'bozza-ripresa',
        settle: 900,
        run: async (page) => {
          await page.getByRole('list', { name: 'Bozze' }).getByRole('button', { name: /Ordine del giorno/ }).click();
          await composer(page).getByRole('textbox', { name: 'Oggetto' }).waitFor();
        },
      },
      {
        user: 'Preme «Elimina bozza»',
        see: 'La bozza sparisce dalle schede e dall’elenco; un avviso permette di annullare.',
        shot: 'bozza-eliminata',
        run: async (page) => {
          await composer(page).getByRole('button', { name: 'Elimina bozza' }).click();
          await composer(page).getByRole('textbox', { name: 'Oggetto', exact: true }).filter({ hasText: 'Ordine' }).waitFor({ state: 'hidden' });
        },
      },
    ],
    variants: [
      'Con molte schede la striscia scorre: «Scorri le schede indietro» e «in avanti».',
      'Ogni scheda ha la sua X: «Salva e chiudi <oggetto>».',
      'Se la stessa bozza è stata cambiata altrove (un altro computer), il compositore offre «Salva modifiche come nuova bozza» o «Scarta solo le modifiche locali e chiudi».',
      'Anche una bozza lasciata vuota resta in elenco dopo la chiusura: si toglie con «Elimina bozza».',
      'Senza bozze la pagina mostra «Ancora nessuna bozza» con «Nuovo messaggio».',
    ],
    sources: [...sources, 'desktop/tests/composer-tabs.mjs'],
  },
  {
    id: 'scrivere-formato-allegati',
    title: 'Formattare, allegare e scegliere la firma',
    category,
    page: 'Posta',
    summary: 'Usa la barra di formattazione, aggiunge Cc e Ccn, allega un file e cambia la firma.',
    goal: 'Il corpo del messaggio è un editor con grassetto, corsivo, elenchi, titoli e collegamenti. In fondo al compositore si allegano file e si sceglie quale firma mettere.',
    diagram: `
flowchart TD
  A[Compositore] -->|barra «Formattazione del testo»| B[Grassetto, corsivo, elenchi, blocco, collegamento]
  A -->|«Cc» / «Ccn»| C[Campi in più per i destinatari]
  A -->|«Allega file»| D[Finestra di scelta dei file]
  D --> E[Allegati sotto il corpo, ognuno con «Rimuovi»]
  A -->|trascina un’email dall’elenco| E
  A -->|«Firma»| G[Firma scelta, o «Nessuna firma»]`,
    steps: [
      {
        user: 'Apre un nuovo messaggio, scrive una riga e la mette in grassetto',
        see: 'La barra «Formattazione del testo» agisce sulla selezione; il pulsante attivo resta premuto.',
        shot: 'formattazione',
        settle: 900,
        run: async (page) => {
          await page.getByRole('button', { name: 'Nuovo messaggio' }).click();
          await composer(page).getByRole('textbox', { name: 'Corpo del messaggio' }).click();
          await page.keyboard.type('Tre punti per lunedì');
          await page.keyboard.press('Control+A');
          await composer(page).getByRole('button', { name: 'Grassetto' }).click();
        },
      },
      {
        user: 'Preme «Cc» e «Ccn»',
        see: 'Sotto «A» compaiono i due campi.',
        shot: 'cc-ccn',
        run: async (page) => {
          await composer(page).getByRole('button', { name: 'Cc', exact: true }).click();
          await composer(page).getByRole('button', { name: 'Ccn', exact: true }).click();
        },
      },
      {
        user: 'Trascina il messaggio «Design review moved to 3 pm» dall’elenco sul compositore',
        see: 'L’email entra nell’elenco «Allegati» sotto il corpo, con «Rimuovi»: nell’immagine è sotto il bordo del compositore e si vede scorrendo. Un avviso, già sparito nell’immagine, conferma «1 email allegata come .eml». I file scelti con «Allega file» compaiono nello stesso posto.',
        shot: 'allegato',
        settle: 900,
        run: async (page) => {
          await row(page, 'Design review moved to 3 pm').dragTo(composer(page).getByRole('textbox', { name: 'Corpo del messaggio' }));
          await composer(page).getByRole('list', { name: 'Allegati' }).getByRole('listitem').waitFor();
          // The notice «1 email allegata come .eml» covers the foot of the composer: let it go.
          await page.clock.fastForward(10000);
        },
      },
      {
        user: 'Apre «Firma»',
        see: 'L’elenco offre le firme salvate e «Nessuna firma».',
        shot: 'firma',
        run: async (page) => {
          await composer(page).getByRole('combobox', { name: 'Firma' }).click();
          await page.getByRole('option', { name: 'Nessuna firma' }).waitFor();
        },
      },
    ],
    variants: [
      '«Formato blocco» passa da Paragrafo a Titolo e Citazione; «Rimuovi formato» pulisce la selezione.',
      'Trascinando una riga spuntata si allegano tutte le email selezionate; durante il trascinamento il compositore mostra «Rilascia per allegare come .eml».',
      'Le firme e la loro posizione rispetto al testo citato si gestiscono in Impostazioni → Firme e alias.',
    ],
    native: ['«Allega file» apre la finestra «Apri» di Windows: nell’anteprima non allega niente, per questo il passo usa il trascinamento.'],
    sources: [...sources, 'desktop/src/components/SignatureSettings.tsx', 'desktop/tests/mail-drag-attach.mjs'],
  },
];

// What the steps call: the flow's page prints the ones it uses before its steps.
export const helpers = { row, composer };
