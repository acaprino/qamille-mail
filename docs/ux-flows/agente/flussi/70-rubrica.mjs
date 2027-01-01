// Contacts: the address books and the people in them.
const category = 'Rubrica';
const contacts = async (page) => {
  await page.getByRole('navigation', { name: 'Navigazione principale' }).getByRole('button', { name: 'Rubrica' }).click();
  await page.getByRole('list', { name: 'Contatti' }).waitFor();
};
const sidebar = (page) => page.getByRole('navigation', { name: 'Barra laterale' });
const sources = ['desktop/src/components/Contacts.tsx', 'desktop/src/components/contacts/ContactForm.tsx', 'desktop/src/lib/preview-contacts.ts', 'desktop/tests/contacts.mjs', 'docs/rubriche-specifica.md'];

export default [
  {
    id: 'rubrica-sfogliare',
    title: 'Trovare un contatto e scrivergli',
    category,
    page: 'Rubrica',
    summary: 'Sfoglia le rubriche, cerca una persona, ne apre la scheda e le scrive.',
    goal: 'La Rubrica mette insieme più rubriche: quella locale, quelle di Google di ogni account e le persone incontrate nella posta. Si filtra per rubrica dalla barra laterale, si cerca per nome, email o telefono, e dalla scheda si scrive al contatto.',
    diagram: `
flowchart TD
  A[«Rubrica» nella barra del titolo] --> B[Elenco di tutti i contatti]
  B -->|una rubrica nella barra laterale| C[Solo i contatti di quella rubrica]
  B -->|«Cerca nei contatti»| D[Contatti che corrispondono]
  D -->|nessuno| E[«Nessun contatto»]
  B -->|clic su un contatto| F[Scheda: recapiti, dettagli, origini]
  F -->|«Scrivi»| G[Compositore con l’indirizzo in «A»]
  F -->|«Copia» accanto a un recapito| H[Negli appunti]`,
    steps: [
      {
        user: 'Fa clic su «Rubrica» nella barra del titolo',
        see: 'A sinistra le rubriche, al centro l’elenco dei contatti con la rubrica di provenienza, a destra il posto della scheda. Un avviso chiede il permesso di leggere i contatti di Google.',
        shot: 'rubrica',
        settle: 700,
        run: async (page) => {
          await contacts(page);
        },
      },
      {
        user: 'Scrive «rossi» in «Cerca nei contatti»',
        see: 'Restano tre righe, una per Maria Rossi e due per Mario Rossi, in rubriche diverse.',
        shot: 'ricerca',
        settle: 700,
        run: async (page) => {
          await page.getByRole('searchbox', { name: 'Cerca nei contatti' }).fill('rossi');
          await page.getByRole('list', { name: 'Contatti' }).getByRole('button', { name: /^Maria Rossi/ }).waitFor();
        },
      },
      {
        user: 'Fa clic su «Maria Rossi»',
        see: 'Maria viene dalla posta ed è in sola lettura. La scheda mostra il recapito, l’origine e «Aggiungi ai contatti». Per inviarle un’email c’è «Scrivi».',
        shot: 'scheda',
        settle: 500,
        run: async (page) => {
          await page.getByRole('list', { name: 'Contatti' }).getByRole('button', { name: /^Maria Rossi/ }).click();
          await page.getByRole('button', { name: 'Scrivi' }).waitFor();
        },
      },
      {
        user: 'Preme «Scrivi»',
        see: 'Si apre il compositore con l’indirizzo del contatto già in «A».',
        shot: 'scrivi',
        settle: 900,
        run: async (page) => {
          await page.getByRole('button', { name: 'Scrivi' }).click();
          await page.locator('.composer-panel').getByRole('textbox', { name: 'Corpo del messaggio' }).waitFor();
        },
      },
      {
        user: 'Elimina la bozza di prova con «Elimina bozza», svuota la ricerca e sceglie la rubrica «Locale» nella barra laterale',
        see: 'Restano i contatti della rubrica locale. «Bozza eliminata» offre «Annulla». Per conservare invece una bozza usa «Salva e chiudi la bozza».',
        shot: 'una-rubrica',
        settle: 600,
        run: async (page) => {
          await page.locator('.composer-panel').getByRole('button', { name: 'Elimina bozza' }).click();
          await page.locator('.composer-panel').waitFor({ state: 'hidden' });
          await page.locator('[data-toast-id^="undo:"]:not([inert])').filter({ hasText: 'Bozza eliminata' }).getByRole('button', { name: 'Annulla', exact: true }).waitFor();
          await page.getByRole('searchbox', { name: 'Cerca nei contatti' }).fill('');
          await sidebar(page).getByRole('button', { name: 'Locale', exact: true }).click();
        },
      },
    ],
    variants: [
      'Le persone trovate nella posta («Posta · casella») non sono ancora contatti: la scheda offre «Aggiungi ai contatti». Lo stesso pulsante è nei dettagli di un messaggio aperto.',
      '«Consenti la lettura» apre il consenso di Google per i contatti di quell’account.',
      'Ogni contatto sincronizzato mostra il suo stato: Sincronizzato, In attesa, Conflitto, Errore. Un conflitto si risolve con «Tieni la mia» o «Tieni quella di Google».',
      'In fondo a un elenco lungo: «Carica altri contatti».',
      'A finestra stretta la scheda prende tutta la pagina e «Torna ai contatti» riporta all’elenco.',
    ],
    sources,
  },
  {
    id: 'rubrica-contatto',
    title: 'Aggiungere, modificare ed eliminare un contatto',
    category,
    page: 'Rubrica',
    summary: 'Crea un contatto locale, apre il menu e ne conferma l’eliminazione.',
    goal: 'Un contatto nuovo va in una rubrica che la persona sceglie. Lo stesso modulo serve per modificarlo. Eliminare chiede da quali rubriche toglierlo.',
    diagram: `
flowchart TD
  A[Rubrica] -->|«Nuovo contatto»| B[Modulo «Nuovo contatto»]
  B -->|sceglie la rubrica, scrive nome e recapiti| C{«Salva»}
  C -->|manca la rubrica, o mancano nome, email e telefono| B
  C -->|ok| D[Scheda del contatto]
  D -->|«Modifica»| E[Modulo con i dati]
  E -->|«Salva»| D
  D -->|«Altre azioni sul contatto» → «Nascondi»| F[Fuori dall’elenco, visibile con «Mostra nascosti»]
  D -->|«Altre azioni sul contatto» → «Elimina…»| G[Conferma: da quali rubriche]
  G -->|«Elimina»| H[«Contatto eliminato»]`,
    steps: [
      {
        user: 'Apre la Rubrica e preme «Nuovo contatto»',
        see: 'Il modulo chiede prima la rubrica, poi nome, azienda, ruolo, email, telefoni, indirizzi, compleanno e note. Email, telefoni e indirizzi si ripetono con «Aggiungi email», «Aggiungi telefono» e «Aggiungi indirizzo».',
        shot: 'nuovo-contatto',
        settle: 600,
        run: async (page) => {
          await contacts(page);
          await page.getByRole('button', { name: 'Nuovo contatto', exact: true }).click();
          await page.getByRole('dialog', { name: 'Nuovo contatto' }).waitFor();
        },
      },
      {
        user: 'Sceglie la rubrica «Locale» e scrive nome, azienda ed email',
        see: 'Ogni email ha un’etichetta libera (lavoro, casa…) e il suo valore.',
        shot: 'modulo-compilato',
        run: async (page) => {
          const form = page.getByRole('dialog', { name: 'Nuovo contatto' });
          await form.getByRole('combobox', { name: 'Rubrica' }).click();
          await page.getByRole('option', { name: 'Locale', exact: true }).click();
          await form.getByRole('textbox', { name: 'Nome' }).fill('Giulia Neri');
          await form.getByRole('textbox', { name: 'Azienda' }).fill('Studio Neri');
          await form.getByRole('textbox', { name: 'Email 1 etichetta' }).fill('lavoro');
          await form.getByRole('textbox', { name: 'Email 1', exact: true }).fill('giulia@studioneri.example');
        },
      },
      {
        user: 'Preme «Salva»',
        see: 'Il modulo si chiude; l’elenco passa a 18 contatti e la scheda del nuovo contatto è aperta.',
        shot: 'contatto-salvato',
        settle: 700,
        run: async (page) => {
          await page.getByRole('dialog', { name: 'Nuovo contatto' }).getByRole('button', { name: 'Salva' }).click();
          await page.getByRole('list', { name: 'Contatti' }).getByRole('button', { name: /^Giulia Neri/ }).waitFor();
        },
      },
      {
        user: 'Seleziona «Giulia Neri» e apre «Altre azioni sul contatto»',
        see: 'Il menu offre «Nascondi» ed «Elimina…».',
        shot: 'altre-azioni',
        run: async (page) => {
          await page.getByRole('list', { name: 'Contatti' }).getByRole('button', { name: /^Giulia Neri/ }).click();
          await page.getByRole('button', { name: 'Altre azioni sul contatto' }).click();
          await page.getByRole('menuitem', { name: 'Elimina…' }).waitFor();
        },
      },
      {
        user: 'Sceglie «Elimina…»',
        see: 'La conferma «Elimina contatto» elenca le rubriche in cui il contatto esiste: si sceglie da quali toglierlo.',
        shot: 'conferma-eliminazione',
        run: async (page) => {
          await page.getByRole('menuitem', { name: 'Elimina…' }).click();
          await page.getByRole('dialog', { name: 'Elimina contatto' }).waitFor();
        },
      },
      {
        user: 'Spunta «Locale» e conferma con «Elimina»',
        see: '«Elimina» si accende solo con almeno una rubrica spuntata. Il contatto esce dall’elenco e un avviso conferma «Contatto eliminato».',
        shot: 'contatto-eliminato',
        run: async (page) => {
          await page.getByRole('dialog', { name: 'Elimina contatto' }).getByText('Locale', { exact: true }).click();
          await page.getByRole('dialog', { name: 'Elimina contatto' }).getByRole('button', { name: 'Elimina', exact: true }).click();
          await page.getByRole('list', { name: 'Contatti' }).getByRole('button', { name: /^Giulia Neri/ }).waitFor({ state: 'hidden' });
        },
      },
    ],
    variants: [
      '«Modifica» nella scheda riapre lo stesso modulo con i dati del contatto.',
      'Un contatto di una rubrica in sola lettura (per esempio «Google · altri») non ha «Modifica»: si può solo aggiungere a una propria rubrica.',
      '«Nascondi» toglie il contatto dall’elenco senza eliminarlo; «Mostra nascosti» nel menu della rubrica lo fa rivedere e «Mostra di nuovo» lo ripristina.',
    ],
    sources,
  },
  {
    id: 'rubrica-duplicati',
    title: 'Unire i contatti duplicati',
    category,
    page: 'Rubrica',
    summary: 'Apre i duplicati proposti e confronta le schede prima della conferma.',
    goal: 'Qamille riconosce le schede che sembrano la stessa persona e le conta in «Duplicati» nella barra laterale. Per ogni coppia la persona decide: unirle, scegliendo in quali rubriche tenere il contatto unito e correggendo il contatto risultante, oppure lasciarle separate.',
    diagram: `
flowchart TD
  A[Barra laterale → «Duplicati»] --> B[Elenco delle coppie proposte]
  B -->|«Stessa persona»| S[Le due schede restano, collegate]
  B -->|«Persone diverse»| N[La coppia non viene più proposta]
  B -->|«Unisci…»| C[Confronto delle due schede]
  C -->|sceglie le rubriche e corregge il contatto risultante| D{Controlla «Cosa succederà»}
  D -->|«Unisci» o «Unisci ed elimina» con il numero di copie| E[«Contatti uniti», con «Annulla unione»]
  E -->|«Annulla unione»| R[Verifica le schede ripristinate]
  B -->|nessuna coppia| F[Niente da unire]`,
    steps: [
      {
        user: 'Apre la Rubrica e fa clic su «Duplicati» nella barra laterale',
        see: 'In testa all’elenco si apre «Potenziali duplicati»: per ogni coppia le due schede con la loro rubrica e tre scelte, «Stessa persona», «Persone diverse» e «Unisci…».',
        shot: 'duplicati',
        settle: 700,
        run: async (page) => {
          await contacts(page);
          await sidebar(page).getByRole('button', { name: /^Duplicati/ }).click();
          await page.getByText('Potenziali duplicati').waitFor();
        },
      },
      {
        user: 'Preme «Unisci…» per Ada Lovelace e Ada L.',
        see: 'In «Unisci contatti» sono spuntate Locale e la rubrica Google di lavoro. La casella della seconda rubrica Google non è spuntata. «Contatto risultante» è ancora una proposta. Scorri fino a «Cosa succederà» prima di confermare.',
        shot: 'confronto',
        settle: 600,
        run: async (page) => {
          await page.getByRole('article').filter({ hasText: 'Ada Lovelace' }).getByRole('button', { name: 'Unisci…' }).click();
          await page.getByRole('dialog', { name: 'Unisci contatti' }).getByText('Contatto risultante').waitFor();
        },
      },
    ],
    variants: [
      'Se togli una rubrica che contiene già una copia, puoi eliminarla. Leggi il numero in «Unisci ed elimina» prima di continuare. Con [Annulla unione](rubrica-unire-annullare.md) una scheda eliminata su Google può essere ricreata come nuovo contatto.',
      'Il conteggio accanto a «Duplicati» scende a ogni coppia risolta.',
    ],
    sources: [...sources, 'desktop/src/components/contacts/DuplicatesPanel.tsx', 'desktop/src/components/contacts/MergeDialog.tsx'],
  },
  {
    id: 'rubrica-importa-esporta',
    title: 'Aggiornare, importare ed esportare la rubrica',
    category,
    page: 'Rubrica',
    summary: 'Controlla il menu di importazione ed esportazione e aggiorna la rubrica prima e dopo il consenso.',
    goal: '«Altre azioni sulla rubrica» raccoglie ciò che riguarda tutta la rubrica e non un contatto: la sincronizzazione con Google, i contatti nascosti, l’importazione e l’esportazione in vCard.',
    diagram: `
flowchart TD
  A[«Altre azioni sulla rubrica»] -->|«Aggiorna ora»| B{Esito}
  B -->|manca il consenso| P[«Rubriche non aggiornate.»]
  P -->|«Consenti la lettura»| B
  B -->|riuscito| S[«Rubriche aggiornate»]
  B -->|errore o risultato parziale| R[Controlla le rubriche interessate]
  A -->|«Mostra nascosti»| C[Elenco con i contatti nascosti]
  A -->|«Importa .vcf»| D[Scelta del file per la rubrica locale]
  A -->|«Esporta .vcf»| E[Esportazione se la rubrica locale contiene contatti]`,
    steps: [
      {
        user: 'Apre la Rubrica e preme «Altre azioni sulla rubrica»',
        see: 'Il menu ha quattro voci: Aggiorna ora, Mostra nascosti (una voce da spuntare, spenta), Importa .vcf, Esporta .vcf.',
        shot: 'menu-rubrica',
        run: async (page) => {
          await contacts(page);
          await page.getByRole('button', { name: 'Altre azioni sulla rubrica' }).click();
          await page.getByRole('menuitem', { name: 'Aggiorna ora' }).waitFor();
        },
      },
      {
        user: 'Sceglie «Aggiorna ora»',
        see: 'La rubrica Google non viene aggiornata. L’avviso chiede il permesso. «Consenti la lettura» è ancora disponibile.',
        shot: 'aggiornata',
        recapture: true,
        settle: 800,
        run: async (page) => {
          await page.getByRole('menuitem', { name: 'Aggiorna ora' }).click();
          await page.locator('[data-slot="note"]').filter({ hasText: 'Rubriche non aggiornate.' }).getByRole('button', { name: 'Consenti la lettura' }).waitFor();
        },
      },
      {
        user: 'Nell’anteprima preme «Consenti la lettura»',
        see: 'Scompare la richiesta di permesso. Dopo l’aggiornamento simulato compare «Rubriche aggiornate».',
        shot: 'con-permesso', recapture: true,
        run: async (page) => {
          const allow = page.getByRole('button', { name: 'Consenti la lettura' });
          await allow.click();
          await allow.waitFor({ state: 'hidden' });
          await page.getByText('Rubriche aggiornate', { exact: true }).waitFor();
        },
      },
    ],
    variants: [
      'L’esportazione riguarda la rubrica locale, qualunque sia la selezione. Nell’anteprima il contenuto esportato è sempre vuoto, anche con contatti presenti. L’importazione di prova conta le vCard come saltate e non aggiunge schede.',
      'Con la rubrica locale vuota «Esporta .vcf» non salva nulla e lo dice con un avviso: «La rubrica locale è vuota».',
    ],
    native: ['«Importa .vcf» permette di scegliere un file. «Esporta .vcf» propone dove salvare i contatti locali se ce ne sono.'],
    sources,
  },
  {
    id: 'rubrica-unire-annullare',
    title: 'Unire due schede e annullare l’unione',
    category,
    page: 'Rubrica',
    summary: 'Legge quali copie verranno rimosse e annulla l’unione sui dati di esempio.',
    goal: 'Prima di confermare controlla tutte le rubriche in «Cosa succederà». Prova solo con le schede fittizie dell’anteprima.',
    diagram: `flowchart TD
  A[Duplicati] -->|«Unisci…»| B[Destinazioni]
  B -->|«Solo in una»| C[Una copia da eliminare]
  C -->|«Unisci ed elimina 1»| D[Contatti uniti]
  D -->|«Annulla unione»| E[Due schede ripristinate]`,
    steps: [
      {
        user: 'Apre Duplicati, sceglie «Unisci…» per Mario Rossi e «Solo in una»',
        see: 'Resta spuntata Locale. Scorrendo fino a «Cosa succederà» si vede che una copia sarà rimossa.',
        shot: 'destinazioni', recapture: true,
        run: async (page) => {
          await contacts(page);
          await sidebar(page).getByRole('button', { name: /^Duplicati/ }).click();
          await page.getByRole('article').filter({ hasText: 'Mario Rossi' }).getByRole('button', { name: 'Unisci…' }).click();
          const dialog = page.getByRole('dialog', { name: 'Unisci contatti' });
          await dialog.getByRole('list', { name: 'Cosa succederà' }).waitFor();
          await dialog.getByRole('button', { name: 'Solo in una' }).click();
          if (!await dialog.getByRole('checkbox', { name: 'Locale' }).isChecked()) throw new Error('Expected the local copy');
          await dialog.getByRole('button', { name: 'Unisci ed elimina 1', exact: true }).scrollIntoViewIfNeeded();
        },
      },
      {
        user: 'Sui dati di prova conferma «Unisci ed elimina 1»',
        see: '«Contatti uniti» offre «Annulla unione».',
        shot: 'uniti', recapture: true,
        run: async (page) => {
          await page.getByRole('button', { name: 'Unisci ed elimina 1', exact: true }).click();
          await page.getByRole('button', { name: 'Annulla unione' }).waitFor();
        },
      },
      {
        user: 'Preme «Annulla unione»',
        see: 'Nell’elenco tornano le due schede di Mario Rossi.',
        shot: 'ripristinate', recapture: true,
        run: async (page) => {
          await page.getByRole('button', { name: 'Annulla unione' }).click();
          const rows = page.getByRole('list', { name: 'Contatti' }).getByRole('button', { name: /^Mario Rossi/ });
          await rows.filter({ hasText: 'Google' }).waitFor();
          await rows.filter({ hasText: 'Locale' }).waitFor();
        },
      },
    ],
    native: ['Su Google una copia eliminata può essere ricreata come nuovo contatto. In caso di errore controlla anche le operazioni rimaste in coda.'],
    sources: [...sources, 'desktop/src/components/contacts/MergeDialog.tsx'],
  },
  {
    id: 'rubrica-nascondere',
    title: 'Nascondere e ritrovare un contatto',
    category,
    page: 'Rubrica',
    summary: 'Nasconde un contatto trovato nella posta, lo ritrova con «Mostra nascosti» e lo rende di nuovo visibile.',
    goal: 'Un contatto in sola lettura può essere nascosto. Per ritrovarlo controlla anche il filtro dei contatti nascosti.',
    diagram: `flowchart TD
  A[Contatto] -->|«Nascondi»| B[Elenco filtrato vuoto]
  B -->|«Mostra nascosti»| C[Contatto nascosto]
  C -->|«Mostra di nuovo»| A`,
    steps: [
      {
        user: 'Cerca «Sofia», apre il contatto e sceglie «Altre azioni sul contatto» → «Nascondi»',
        see: 'Con la ricerca ancora attiva compare «Nessun contatto». La scheda non è stata eliminata.',
        shot: 'vuota', recapture: true,
        run: async (page) => {
          await contacts(page);
          await page.getByRole('searchbox', { name: 'Cerca nei contatti' }).fill('Sofia');
          await page.getByRole('list', { name: 'Contatti' }).getByRole('button', { name: /^Maria Rossi/ }).waitFor({ state: 'hidden' });
          await page.getByRole('list', { name: 'Contatti' }).getByRole('button', { name: /^Sofia/ }).click();
          await page.getByRole('button', { name: 'Altre azioni sul contatto' }).click();
          await page.getByRole('menuitem', { name: 'Nascondi', exact: true }).click();
          await page.getByText('Nessun contatto', { exact: true }).waitFor();
        },
      },
      {
        user: 'Apre «Altre azioni sulla rubrica» e spunta «Mostra nascosti»',
        see: 'Sofia riappare nell’elenco con la dicitura «nascosto».',
        shot: 'nascosto', recapture: true,
        run: async (page) => {
          await page.getByRole('button', { name: 'Altre azioni sulla rubrica' }).click();
          await page.getByRole('menuitemcheckbox', { name: 'Mostra nascosti' }).click();
          await page.getByRole('list', { name: 'Contatti' }).getByRole('button', { name: /^Sofia/ }).filter({ hasText: 'nascosto' }).waitFor();
        },
      },
      {
        user: 'Apre Sofia, sceglie «Mostra di nuovo» nel menu del contatto e toglie la spunta a «Mostra nascosti»',
        see: 'Sofia resta tra i risultati anche con i contatti nascosti esclusi.',
        shot: 'visibile', recapture: true,
        run: async (page) => {
          const sofia = page.getByRole('list', { name: 'Contatti' }).getByRole('button', { name: /^Sofia/ });
          await sofia.click();
          await page.getByRole('button', { name: 'Altre azioni sul contatto' }).click();
          await page.getByRole('menuitem', { name: 'Mostra di nuovo' }).click();
          await sofia.filter({ hasNotText: 'nascosto' }).waitFor();
          await page.getByRole('button', { name: 'Altre azioni sulla rubrica' }).click();
          await page.getByRole('menuitemcheckbox', { name: 'Mostra nascosti', checked: true }).click();
          await sofia.waitFor();
        },
      },
    ],
    sources,
  },
];

// What the steps call: the flow's page prints the ones it uses before its steps.
export const helpers = { contacts, sidebar };
