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
        see: 'L’elenco si restringe mentre si scrive.',
        shot: 'ricerca',
        settle: 700,
        run: async (page) => {
          await page.getByRole('searchbox', { name: 'Cerca nei contatti' }).fill('rossi');
          await page.getByRole('list', { name: 'Contatti' }).getByRole('button', { name: /^Maria Rossi/ }).waitFor();
        },
      },
      {
        user: 'Fa clic su «Maria Rossi»',
        see: 'La scheda mostra nome, recapiti con «Copia», i dettagli e le rubriche da cui il contatto viene. In testa: «Scrivi», «Modifica» o «Aggiungi ai contatti», e «Altre azioni sul contatto».',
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
        user: 'Chiude la bozza, svuota la ricerca e sceglie la rubrica «Locale» nella barra laterale',
        see: 'Restano solo i contatti salvati su questo computer.',
        shot: 'una-rubrica',
        settle: 600,
        run: async (page) => {
          await page.locator('.composer-panel').getByRole('button', { name: 'Elimina bozza' }).click();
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
    summary: 'Crea un contatto in una rubrica, lo modifica, lo nasconde o lo elimina.',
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
          await page.getByRole('button', { name: 'Nuovo contatto' }).first().click();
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
        user: 'Apre «Altre azioni sul contatto»',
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
    summary: 'Apre i duplicati proposti, confronta due schede e le unisce.',
    goal: 'Qamille riconosce le schede che sembrano la stessa persona e le conta in «Duplicati» nella barra laterale. Per ogni coppia la persona decide: unirle, scegliendo in quali rubriche tenere il contatto unito e correggendo il contatto risultante, oppure lasciarle separate.',
    diagram: `
flowchart TD
  A[Barra laterale → «Duplicati»] --> B[Elenco delle coppie proposte]
  B -->|«Stessa persona»| S[Le due schede restano, collegate]
  B -->|«Persone diverse»| N[La coppia non viene più proposta]
  B -->|«Unisci…»| C[Confronto delle due schede]
  C -->|sceglie le rubriche e corregge il contatto risultante| D{«Unisci»}
  D --> E[«Contatti uniti», con «Annulla unione»]
  E -->|«Annulla unione»| B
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
        user: 'Preme «Unisci…» sulla prima coppia',
        see: 'La finestra «Unisci contatti» elenca le due schede, chiede «Dove tenerlo?» (le rubriche, con «Solo in una» e «In tutte») e mostra il «Contatto risultante», già unito, da correggere prima di «Unisci».',
        shot: 'confronto',
        settle: 600,
        run: async (page) => {
          await page.getByRole('button', { name: 'Unisci…' }).first().click();
          await page.getByRole('dialog').waitFor();
        },
      },
    ],
    variants: [
      'Dopo un’unione un avviso offre «Annulla unione», che rimette le due schede com’erano.',
      'Il conteggio accanto a «Duplicati» scende a ogni coppia risolta.',
    ],
    sources: [...sources, 'desktop/src/components/contacts/DuplicatesPanel.tsx', 'desktop/src/components/contacts/MergeDialog.tsx'],
  },
  {
    id: 'rubrica-importa-esporta',
    title: 'Aggiornare, importare ed esportare la rubrica',
    category,
    page: 'Rubrica',
    summary: 'Dal menu della rubrica: aggiorna da Google, mostra i nascosti, importa ed esporta .vcf.',
    goal: '«Altre azioni sulla rubrica» raccoglie ciò che riguarda tutta la rubrica e non un contatto: la sincronizzazione con Google, i contatti nascosti, l’importazione e l’esportazione in vCard.',
    diagram: `
flowchart TD
  A[«Altre azioni sulla rubrica»] -->|«Aggiorna ora»| B[Sincronizzazione: «Rubriche aggiornate»]
  A -->|«Mostra nascosti»| C[Elenco con i contatti nascosti]
  A -->|«Importa .vcf»| D[Scelta del file → contatti nella rubrica locale]
  A -->|«Esporta .vcf»| E[File salvato]`,
    steps: [
      {
        user: 'Apre la Rubrica e preme «Altre azioni sulla rubrica»',
        see: 'Il menu ha quattro voci: Aggiorna ora, Mostra nascosti (una voce da spuntare, spenta), Importa .vcf, Esporta .vcf.',
        shot: 'menu-rubrica',
        run: async (page) => {
          await contacts(page);
          await page.getByRole('button', { name: 'Altre azioni sulla rubrica' }).click();
          await page.getByRole('menu', { name: 'Altre azioni sulla rubrica' }).waitFor();
        },
      },
      {
        user: 'Sceglie «Aggiorna ora»',
        see: 'Le rubriche si sincronizzano; un avviso conferma «Rubriche aggiornate».',
        shot: 'aggiornata',
        settle: 800,
        run: async (page) => {
          await page.getByRole('menuitem', { name: 'Aggiorna ora' }).click();
        },
      },
    ],
    variants: [
      'L’esportazione prende sempre la rubrica locale, qualunque rubrica sia scelta nella barra laterale.',
      'Con la rubrica locale vuota «Esporta .vcf» non salva nulla e lo dice con un avviso: «La rubrica locale è vuota».',
    ],
    native: ['«Importa .vcf» ed «Esporta .vcf» aprono le finestre «Apri» e «Salva con nome» di Windows.'],
    sources,
  },
];

// What the steps call: the flow's page prints the ones it uses before its steps.
export const helpers = { contacts, sidebar };
