// Writing mail: the composer, replies, drafts.
const category = 'Posta: scrivere';
const row = (page, subject) => page.locator('.mail-row', { hasText: subject }).locator('[data-slot=item-row-button]');
const composer = (page) => page.locator('.composer-panel');
const checkSubject = async (page, expected) => {
  const field = composer(page).getByRole('textbox', { name: 'Oggetto' });
  await field.waitFor();
  if (await field.inputValue() !== expected) throw new Error('Unexpected draft subject');
};
const sources = ['desktop/src/components/Composer.tsx', 'desktop/src/components/ComposerDock.tsx', 'desktop/src/ui/DraftTabs.tsx', 'desktop/src/lib/composer.ts', 'desktop/src/App.tsx'];

export default [
  {
    id: 'scrivere-nuovo',
    title: 'Scrivere e inviare un nuovo messaggio',
    category,
    page: 'Posta',
    summary: 'Apre il compositore, compila il messaggio e vede che cosa succede se l’invio fallisce.',
    goal: 'Il compositore si apre in basso, sopra la pagina, da qualsiasi punto dell’app. Le modifiche si salvano automaticamente nelle bozze. Dopo «Invia» c’è tempo per annullare prima del tentativo di consegna.',
    diagram: `
flowchart TD
  A[Qualsiasi pagina] -->|«Nuovo messaggio», o N| B[Compositore vuoto: «Salvato nelle bozze»]
  B -->|scrive destinatari, oggetto, testo| C[Bozza salvata a ogni modifica]
  C -->|«Invia»| D[Compositore chiuso, avviso con «Annulla»]
  C -->|«Invia» senza oggetto, senza il file promesso o con un file vuoto| Q[Una domanda: «Allega file», «Aggiungi oggetto», «Torna alla bozza»]
  Q -->|corregge o torna alla bozza| C
  Q -->|«Invia comunque»| D
  D -->|«Annulla»| C
  D -->|scade il tempo| T[Tentativo di invio]
  T -->|invio riuscito| E[Messaggio in Inviati]
  T -->|l’invio fallisce| H[Avviso con l’errore e «Ignora l’azione non riuscita»]
  T -->|la connessione non si apre| W[In attesa in cima alla pagina]
  W -->|nuovo tentativo| T
  W -->|«Rinuncia»| G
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
          await page.locator('[data-toast-id^="undo:"]:not([inert])').waitFor();
        },
      },
      {
        user: 'Lascia scadere il tempo per annullare',
        see: 'L’anteprima non invia. In cima alla pagina un avviso rosso, che non copre nulla, dice «Impossibile confermare: Invio del messaggio» e «Operazione non riuscita», con il motivo in inglese tra parentesi: serve l’app. «Ignora» ha il nome «Ignora l’azione non riuscita». La bozza resta disponibile.',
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
      'Un invio non riuscito resta in cima alla pagina, finché non lo chiudi, e in Cronologia delle attività; la bozza non va persa.',
      'Se la connessione non si apre, il messaggio aspetta in cima alla pagina, con i secondi al prossimo tentativo, e parte da solo quando torna. «Rinuncia» lo ferma e la bozza torna in Bozze.',
      'Un collegamento `mailto:` (dal sistema o da «Scrivi» nella Rubrica) apre il compositore già compilato.',
      'La X normalmente nasconde la finestra. «Esci» interrompe il conto alla rovescia e prova subito a inviare. Se non resta nulla in sospeso, Qamille esce senza chiedere conferma. Per fermare il messaggio premi [Annulla](scrivere-annullare-invio.md) prima di uscire.',
    ],
    sources: [...sources, 'desktop/src/lib/window-close.ts', 'desktop/src/lib/undo-close.ts', 'desktop/src/lib/preview.ts'],
  },
  {
    id: 'scrivere-annullare-invio',
    title: 'Annullare un invio prima della consegna',
    category,
    page: 'Posta',
    summary: 'Ferma un invio in attesa e ritrova il testo nella bozza.',
    goal: 'Usa «Annulla» mentre il conto alla rovescia è ancora visibile. Nell’anteprima dura cinque secondi.',
    diagram: `flowchart TD
  A[Bozza] -->|«Invia»| B[Invio in attesa]
  B -->|«Annulla»| A
  B -->|tempo scaduto| C[Tentativo di invio]`,
    steps: [
      {
        user: 'Scrive un messaggio di prova',
        see: 'La bozza ha un destinatario, un oggetto e il testo da recuperare.',
        shot: 'bozza', recapture: true,
        run: async (page) => {
          await page.getByRole('button', { name: 'Nuovo messaggio' }).click();
          const to = composer(page).getByRole('combobox', { name: 'A', exact: true });
          await to.fill('prova@example.test');
          await to.press('Enter');
          await composer(page).getByRole('textbox', { name: 'Oggetto' }).fill('Prova annullamento');
          await composer(page).getByRole('textbox', { name: 'Corpo del messaggio' }).click();
          await page.keyboard.type('Testo da recuperare');
          await composer(page).getByText('Salvato nelle bozze').waitFor();
        },
      },
      {
        user: 'Preme «Invia» e subito «Annulla» nell’avviso con lo stesso oggetto',
        see: 'Il compositore si riapre e contiene ancora «Testo da recuperare».',
        shot: 'ripresa', recapture: true,
        run: async (page) => {
          await composer(page).getByRole('button', { name: 'Invia', exact: true }).click();
          await page.locator('[data-toast-id^="undo:"]:not([inert])').filter({ hasText: 'Prova annullamento' }).getByRole('button', { name: 'Annulla', exact: true }).click({ timeout: 4000 });
          await composer(page).getByText('Testo da recuperare').waitFor();
        },
      },
    ],
    sources,
  },
  {
    id: 'scrivere-rispondere',
    title: 'Rispondere e inoltrare',
    category,
    page: 'Posta in arrivo',
    summary: 'Risponde al mittente, a tutti, oppure inoltra il messaggio aperto.',
    goal: 'Le tre risposte stanno in testa al pannello di lettura. Aprono il compositore con destinatari, oggetto e messaggio citato già pronti; la firma sta sopra o sotto la citazione secondo le impostazioni.',
    diagram: `
flowchart TD
  A[Messaggio aperto] -->|«Rispondi», o R| B[Compositore: A = Reply-To o mittente, oggetto «Re:»]
  A -->|«Rispondi a tutti»| C[Compositore: A = indirizzi di risposta e destinatari, Cc = copie]
  A -->|«Inoltra»| D[Compositore: A vuoto, oggetto «Fwd:», messaggio citato e i suoi allegati]
  B --> E[Testo sopra il messaggio citato]
  C --> E
  D --> E
  E -->|«Invia»| F[Avviso con «Annulla», prima dell’invio]`,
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
        see: 'Un nuovo compositore con oggetto «Fwd: …», «A» vuoto e il messaggio originale citato; gli allegati del messaggio sono già nella bozza.',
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
      '«Rispondi» usa gli indirizzi Reply-To, se presenti, altrimenti il mittente. «Rispondi a tutti» aggiunge i destinatari e le copie eliminando doppioni e indirizzi propri. Se «A» resterebbe vuoto, ripristina gli indirizzi di risposta.',
      'Le stesse tre voci sono nel menu del tasto destro della riga.',
      'In una conversazione ogni risposta ha i suoi pulsanti: si risponde a quel messaggio, non all’ultimo.',
    ],
    sources: [...sources, 'desktop/src/lib/reply-all.ts', 'app/src/domain/model.rs', 'desktop/src/components/Reader.tsx'],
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
          await composer(page).locator('input:focus').waitFor();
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
        user: 'Apre un secondo «Nuovo messaggio» e scrive «Preventivo» come oggetto',
        see: 'Le schede sono due; quella attiva è il messaggio aperto.',
        shot: 'due-schede',
        settle: 900,
        run: async (page) => {
          await page.getByRole('button', { name: 'Nuovo messaggio', exact: true }).click();
          await composer(page).locator('input:focus').waitFor();
          await composer(page).getByRole('textbox', { name: 'Oggetto' }).fill('Preventivo');
          await page.getByRole('tablist', { name: 'Schede delle bozze' }).getByRole('tab', { name: /Preventivo/ }).waitFor();
        },
      },
      {
        user: 'Fa clic sulla scheda «Ordine del giorno di lunedì»',
        see: 'Il compositore passa all’altra bozza, com’era stata lasciata.',
        shot: 'cambio-scheda',
        settle: 700,
        run: async (page) => {
          await page.getByRole('tablist', { name: 'Schede delle bozze' }).getByRole('tab', { name: /Ordine del giorno/ }).click();
          await checkSubject(page, 'Ordine del giorno di lunedì');
        },
      },
      {
        user: 'Preme «Salva e chiudi la bozza» e apre «Bozze» nella barra laterale',
        see: 'La pagina Bozze elenca anche «Ordine del giorno di lunedì» e «Preventivo». In fondo resta la scheda «Preventivo».',
        shot: 'pagina-bozze',
        settle: 700,
        run: async (page) => {
          await composer(page).getByRole('button', { name: 'Salva e chiudi la bozza' }).click();
          await page.getByRole('navigation', { name: 'Barra laterale' }).getByRole('button', { name: /^Bozze/ }).click();
          await page.getByRole('heading', { name: 'Bozze', level: 1 }).waitFor();
          const list = page.getByRole('list', { name: 'Bozze' });
          await list.getByRole('button', { name: /Ordine del giorno/ }).waitFor();
          await list.getByRole('button', { name: /Preventivo/ }).waitFor();
        },
      },
      {
        user: 'Fa clic su «Ordine del giorno di lunedì» nell’elenco',
        see: 'La bozza si riapre nel compositore, in una scheda.',
        shot: 'bozza-ripresa',
        settle: 900,
        run: async (page) => {
          await page.getByRole('list', { name: 'Bozze' }).getByRole('button', { name: /Ordine del giorno/ }).click();
          await checkSubject(page, 'Ordine del giorno di lunedì');
        },
      },
      {
        user: 'Preme «Elimina bozza»',
        see: '«Ordine del giorno di lunedì» sparisce dall’elenco e dalle schede. Restano due bozze e la scheda «Preventivo». L’avviso «Bozza eliminata» offre «Annulla».',
        shot: 'bozza-eliminata',
        run: async (page) => {
          await composer(page).getByRole('button', { name: 'Elimina bozza' }).click();
          await page.locator('[data-toast-id^="undo:"]:not([inert])').filter({ hasText: 'Ordine del giorno' }).getByRole('button', { name: 'Annulla', exact: true }).waitFor();
          await page.getByRole('list', { name: 'Bozze' }).getByRole('button', { name: /Ordine del giorno/ }).waitFor({ state: 'hidden' });
          await page.getByRole('tab', { name: /Ordine del giorno/ }).waitFor({ state: 'hidden' });
          await page.getByRole('tab', { name: /Preventivo/ }).waitFor();
        },
      },
    ],
    variants: [
      'Con molte schede la striscia scorre: «Scorri le schede indietro» e «Scorri le schede in avanti».',
      'Ogni scheda ha la sua X: «Salva e chiudi» seguito dall’oggetto.',
      'Se la stessa bozza è stata cambiata altrove (un altro computer), il compositore offre «Salva modifiche come nuova bozza» o «Scarta solo le modifiche locali e chiudi».',
      'Un messaggio nuovo chiuso senza toccarlo non lascia una bozza.',
      'Con «Blocca immagini remote» acceso, le immagini esterne di una bozza iniziata altrove sono riquadri grigi finché premi «Carica immagini». Nel messaggio inviato restano.',
      'Senza bozze la pagina mostra «Ancora nessuna bozza» con «Nuovo messaggio».',
    ],
    sources: [...sources, 'desktop/tests/composer-tabs.mjs'],
  },
  {
    id: 'scrivere-formato-allegati',
    title: 'Formattare, allegare e scegliere la firma',
    category,
    page: 'Posta',
    summary: 'Usa la barra di formattazione, aggiunge Cc e Ccn, allega un’email e apre l’elenco delle firme.',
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
        see: 'Sotto il corpo compare «1 allegato» con il nome del file .eml e «Rimuovi». La firma resta subito accessibile. I file scelti con «Allega file» compaiono nello stesso elenco.',
        shot: 'allegato',
        recapture: true,
        run: async (page) => {
          await row(page, 'Design review moved to 3 pm').dragTo(composer(page).getByRole('textbox', { name: 'Corpo del messaggio' }));
          await composer(page).getByRole('list', { name: 'Allegati' }).getByRole('listitem').waitFor();
          await composer(page).getByRole('combobox', { name: 'Firma' }).click({ trial: true, timeout: 1500 });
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
      'Trascinando una riga spuntata si allegano tutte le email selezionate; durante il trascinamento il compositore mostra «Rilascia per allegare come .eml». Un file trascinato da Esplora file o una schermata incollata diventano allegati.',
      'Le firme e la loro posizione rispetto al testo citato si gestiscono in Impostazioni → Firme e alias.',
    ],
    native: ['«Allega file» apre la finestra «Apri» di Windows: nell’anteprima non allega niente, per questo il passo usa il trascinamento.'],
    sources: [...sources, 'desktop/src/components/SignatureSettings.tsx', 'desktop/tests/mail-drag-attach.mjs'],
  },
];

// What the steps call: the flow's page prints the ones it uses before its steps.
export const helpers = { row, composer, checkSubject };
