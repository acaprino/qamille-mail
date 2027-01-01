// Mail: the list, the reader and the actions on messages.
const category = 'Posta: leggere e organizzare';
const row = (page, subject) => page.locator('.mail-row', { hasText: subject }).locator('[data-slot=item-row-button]');
const more = (page) => page.getByRole('button', { name: 'Altre azioni sul messaggio' });

export default [
  {
    id: 'posta-cartelle',
    title: 'Passare tra cartelle, etichette e account',
    category,
    page: 'Posta',
    summary: 'Sceglie una cartella o un’etichetta nella barra laterale e limita la posta a un account.',
    goal: 'La barra laterale porta alle otto cartelle della posta e alle etichette; il selettore in testa filtra l’elenco e il suo conteggio. I numeri accanto alle cartelle restano complessivi.',
    diagram: `
flowchart TD
  A[Posta in arrivo] -->|clic su una cartella| B[Elenco della cartella]
  A -->|apre «Etichette» e ne sceglie una| C[Messaggi con quell’etichetta]
  A -->|selettore «Account»| D{Quale account?}
  D -->|uno| E[Posta e conteggi di quell’account]
  D -->|Tutti gli account| A
  B -->|cartella vuota| F[Stato vuoto]`,
    steps: [
      {
        user: 'Apre Qamille',
        see: 'Posta in arrivo è la cartella attiva: a sinistra le cartelle con i conteggi, al centro l’elenco, a destra il pannello di lettura.',
        shot: 'posta-in-arrivo',
        run: async (page) => {
          await page.getByRole('heading', { name: 'Posta in arrivo', level: 1 }).waitFor();
        },
      },
      {
        user: 'Fa clic su «Da fare» nella barra laterale',
        see: 'La voce «Da fare» è attiva. Qui si trovano anche i messaggi messi da parte senza data.',
        shot: 'da-fare',
        run: async (page) => {
          await page.getByRole('navigation', { name: 'Barra laterale' }).getByRole('button', { name: /^Da fare/ }).click();
          await page.getByRole('heading', { name: 'Da fare', level: 1 }).waitFor();
        },
      },
      {
        user: 'Fa clic su «Posticipati», che è vuota',
        see: 'Una cartella senza messaggi mostra uno stato vuoto al posto dell’elenco.',
        shot: 'cartella-vuota',
        run: async (page) => {
          await page.getByRole('navigation', { name: 'Barra laterale' }).getByRole('button', { name: /^Posticipati/ }).click();
          await page.getByRole('heading', { name: 'Posticipati', level: 1 }).waitFor();
        },
      },
      {
        user: 'Sceglie l’etichetta «Projects»',
        see: 'Fino a sei etichette il gruppo è aperto all’avvio, con più etichette lo apre il suo titolo. L’elenco mostra i messaggi che la portano, di qualsiasi cartella.',
        shot: 'etichetta',
        run: async (page) => {
          const sidebar = page.getByRole('navigation', { name: 'Barra laterale' });
          await sidebar.getByRole('button', { name: 'Projects' }).click();
          await page.getByRole('heading', { name: 'Projects', level: 1 }).waitFor();
        },
      },
      {
        user: 'Torna a «Posta in arrivo» e apre il selettore «Account» in testa alla barra laterale',
        see: 'L’elenco offre «Tutti gli account» e ogni casella collegata, con nome e indirizzo.',
        shot: 'selettore-account',
        run: async (page) => {
          await page.getByRole('navigation', { name: 'Barra laterale' }).getByRole('button', { name: /^Posta in arrivo/ }).click();
          await page.getByRole('button', { name: /^Account · / }).click();
          await page.getByRole('menuitemradio', { name: /Personal/ }).waitFor();
        },
      },
      {
        user: 'Sceglie l’account «Personal»',
        see: '«Personal» ha 2 messaggi da leggere. La barra laterale ne conta 4 in tutto. A destra compare «Seleziona un messaggio».',
        shot: 'un-solo-account',
        run: async (page) => {
          await page.getByRole('menuitemradio', { name: /Personal/ }).click();
          await row(page, 'Dinner on Saturday?').waitFor();
          await row(page, 'Q4 proposal').waitFor({ state: 'hidden' });
        },
      },
    ],
    variants: [
      'Con una sola casella il selettore resta, con «Tutti gli account» e quella casella.',
      'Solo nell’anteprima, sotto la larghezza minima dell’app, la barra laterale diventa un menu: vedi [Finestra piccola e disposizioni strette](finestra-stretta.md).',
      'Cambiare cartella con una bozza delle impostazioni non salvata apre prima la domanda «Vuoi salvare le modifiche?» (vedi [Impostazioni generali](impostazioni-generali.md)).',
    ],
    sources: ['desktop/src/components/Sidebar.tsx', 'desktop/src/App.tsx', 'desktop/src/components/MailList.tsx'],
  },
  {
    id: 'posta-viste',
    title: 'Scegliere la vista di Posta in arrivo',
    category,
    page: 'Posta in arrivo',
    summary: 'Restringe l’elenco a Urgenti, Notifiche o Newsletter, torna a Tutte, raggruppa per conversazione.',
    goal: 'Posta in arrivo è un solo elenco per data, dal più recente: niente resta in un gruppo chiuso. Il filtro sopra l’elenco lo restringe a un tipo di posta (Urgenti, Notifiche, Newsletter); «Tutte» lo riporta intero. Il selettore Email/Conversazioni raggruppa le risposte sotto il primo messaggio.',
    diagram: `
flowchart TD
  A[Tutte: elenco per data] -->|«Urgenti», «Notifiche» o «Newsletter»| B[Solo quel tipo]
  B -->|«Tutte»| A
  A -->|«Conversazioni»| E[Una riga per conversazione]
  E -->|«Email»| A`,
    steps: [
      {
        user: 'Guarda Posta in arrivo',
        see: 'Un solo elenco, dal più recente. Il filtro è su «Tutte»; «Urgenti» dice accanto quanti sono da leggere. Una riga urgente porta il pallino ambra e la parola «Urgente».',
        shot: 'tutte', recapture: true,
        run: async (page) => {
          await page.getByRole('group', { name: 'Tipo di posta' }).getByRole('button', { name: 'Tutte', exact: true }).waitFor();
        },
      },
      {
        user: 'Preme «Notifiche» nel filtro',
        see: 'Restano solo le notifiche, sempre per data. L’intestazione e il filtro non si spostano.',
        shot: 'notifiche', recapture: true,
        run: async (page) => {
          await page.getByRole('group', { name: 'Tipo di posta' }).getByRole('button', { name: 'Notifiche', exact: true }).click();
        },
      },
      {
        user: 'Preme «Urgenti» nel filtro',
        see: 'Restano solo i messaggi urgenti. Il contatore in alto continua a dire quanti sono da leggere in tutta la Posta in arrivo.',
        shot: 'urgenti', recapture: true,
        run: async (page) => {
          await page.getByRole('group', { name: 'Tipo di posta' }).getByRole('button', { name: 'Urgenti', exact: true }).click();
        },
      },
      {
        user: 'Torna a «Tutte» e preme «Conversazioni»',
        see: 'Ogni conversazione sta in una riga sola; una riga con risposte ha il pulsante «Conversazione» con il numero totale dei messaggi, che le mostra sotto la riga, nell’elenco. Nei dati d’esempio nessun messaggio ha risposte, quindi l’elenco resta com’era.',
        shot: 'conversazioni', recapture: true,
        run: async (page) => {
          await page.getByRole('group', { name: 'Tipo di posta' }).getByRole('button', { name: 'Tutte', exact: true }).click();
          await page.getByRole('button', { name: 'Conversazioni', exact: true }).click();
        },
      },
    ],
    variants: [
      'Il filtro c’è solo in Posta in arrivo; «Da fare» raggruppa i messaggi per scadenza.',
      'Il filtro restringe i messaggi già caricati: con «Mostra altri messaggi» se ne caricano altri, e vale anche per quelli.',
      'Un messaggio fissato resta al posto della sua data, con la puntina accesa; il filtro rapido «Fissati» della ricerca li raccoglie.',
      'La scelta Email/Conversazioni resta salvata tra un avvio e l’altro. Vedi [Aprire un messaggio di una conversazione](posta-conversazione.md) per provare una riga con risposte.',
    ],
    sources: ['desktop/src/components/MailList.tsx', 'desktop/src/lib/conversations.ts'],
  },
  {
    id: 'posta-leggere',
    title: 'Leggere un messaggio',
    category,
    page: 'Posta in arrivo',
    summary: 'Apre un messaggio, ne guarda i dettagli e passa al successivo.',
    goal: 'Un clic su una riga apre il messaggio nel pannello di lettura e lo segna come letto. Dal pannello si vedono i dettagli, si copiano oggetto e indirizzi e si passa al messaggio precedente o successivo senza tornare all’elenco.',
    diagram: `
flowchart TD
  A[Elenco] -->|clic su una riga, o freccia giù| B[Messaggio aperto e letto]
  B -->|«Altre azioni sul messaggio» → «Dettagli del messaggio»| C[Riga dei dettagli: casella, cartella, data, categoria]
  C -->|«Chiudi dettagli»| B
  B -->|«Copia» accanto a oggetto o indirizzo| D[Negli appunti, con conferma]
  B -->|«Messaggio successivo» / «precedente»| B`,
    steps: [
      {
        user: 'Fa clic sulla riga «Design review moved to 3 pm»',
        see: 'Il messaggio si apre a destra; la riga perde il pallino del non letto e il conteggio di Posta in arrivo scende.',
        shot: 'messaggio-aperto',
        run: async (page) => {
          await row(page, 'Design review moved to 3 pm').click();
          await page.getByRole('heading', { name: 'Design review moved to 3 pm', level: 2 }).waitFor();
        },
      },
      {
        user: 'Apre «Altre azioni sul messaggio»',
        see: 'Il menu raccoglie dettagli, posticipi, stampa, esportazione e cestino.',
        shot: 'altre-azioni',
        run: async (page) => {
          await more(page).click();
          await page.getByRole('menu', { name: 'Altre azioni sul messaggio' }).waitFor();
        },
      },
      {
        user: 'Sceglie «Dettagli del messaggio»',
        see: 'Sotto gli indirizzi compare una riga con casella, cartella, data completa e categoria, e il pulsante «Aggiungi ai contatti».',
        shot: 'dettagli',
        run: async (page) => {
          await page.getByRole('menuitem', { name: 'Dettagli del messaggio' }).click();
          await page.getByRole('button', { name: 'Chiudi dettagli' }).waitFor();
        },
      },
      {
        user: 'Preme «Messaggio successivo»',
        see: 'Il pannello passa al messaggio seguente dell’elenco; il contatore «n di m» avanza e la riga selezionata segue.',
        shot: 'successivo',
        run: async (page) => {
          await page.getByRole('button', { name: 'Messaggio successivo' }).click();
          await page.getByRole('heading', { name: 'Dinner on Saturday?', level: 2 }).waitFor();
        },
      },
    ],
    variants: [
      'Tastiera: freccia su e freccia giù passano da un messaggio all’altro quando il fuoco è nell’elenco o nel pannello.',
      '«Copia l’oggetto» e «Copia <indirizzo>» scrivono negli appunti e lo confermano accanto al pulsante.',
      'Le immagini remote aspettano «Carica immagini», che vale per quel messaggio finché resta aperto. Con «Blocca immagini remote» spento si caricano all’apertura. Quelle contenute nel messaggio compaiono al loro posto un momento dopo il testo.',
      'Un messaggio la cui impaginazione bloccherebbe la finestra si legge come testo, sotto la nota «Solo il testo».',
      'Senza rete un messaggio che non è ancora su questo computer non si può leggere: al suo posto il pannello dice «Connettiti per leggere il messaggio», con «Riprova». La sua riga resta selezionata e non letta, e le frecce ripartono da lì. I messaggi già scaricati, per esempio con «Tieni tutta la posta offline», si aprono con la loro grafica e le immagini che contengono. Un altro errore di lettura si legge nello stesso posto.',
      'A finestra stretta l’elenco e il pannello non stanno affiancati: il messaggio prende tutta la pagina e «Torna ai messaggi» riporta all’elenco.',
    ],
    sources: ['desktop/src/components/Reader.tsx', 'desktop/src/components/MessageHtml.tsx', 'desktop/src/App.tsx'],
  },
  {
    id: 'posta-completare-archiviare',
    title: 'Completare, archiviare o cestinare un messaggio',
    category,
    page: 'Posta in arrivo',
    summary: 'Toglie un messaggio da Posta in arrivo e, se ha sbagliato, lo riporta con «Annulla».',
    goal: 'Le azioni che tolgono un messaggio dalla vista (Completa, Archivia, Sposta nel cestino) si applicano subito all’elenco e restano annullabili per qualche secondo: un avviso in basso mostra l’azione, il tempo rimasto e «Annulla».',
    diagram: `
flowchart TD
  A[Messaggio aperto] -->|«Completa»| B[La riga esce dall’elenco]
  A -->|«Archivia messaggio»| B
  A -->|«Altre azioni sul messaggio» → «Sposta il messaggio nel cestino»| B
  B --> C[Avviso con «Annulla» e tempo rimasto]
  C -->|«Annulla»| D[Il messaggio torna dov’era]
  C -->|il tempo scade| E[Azione confermata: è in Cronologia delle attività]
  B --> F[Il pannello passa al messaggio successivo]`,
    steps: [
      {
        user: 'Apre «Q4 proposal» e preme «Completa»',
        see: 'La riga lascia Posta in arrivo, il pannello passa al messaggio successivo e in basso compare l’avviso «Segnato come fatto: Q4 proposal» con «Annulla» e la barra del tempo.',
        shot: 'completato',
        run: async (page) => {
          await row(page, 'Q4 proposal').click();
          await page.getByRole('toolbar', { name: 'Azioni sul messaggio' }).getByRole('button', { name: 'Completa', exact: true }).click();
          await page.locator('[data-toast-id^="undo:"]:not([inert])').getByRole('button', { name: 'Annulla', exact: true }).waitFor();
        },
      },
      {
        user: 'Preme «Annulla» nell’avviso',
        see: 'Il messaggio torna in Posta in arrivo, al posto della sua data.',
        shot: 'annullato',
        run: async (page) => {
          await page.locator('[data-toast-id^="undo:"]:not([inert])').getByRole('button', { name: 'Annulla', exact: true }).click();
          await row(page, 'Q4 proposal').waitFor();
        },
      },
      {
        user: 'Apre «Photos from the trip» e preme «Archivia messaggio»',
        see: 'Il messaggio va in Archivio; l’avviso dice che cosa è stato archiviato.',
        shot: 'archiviato',
        run: async (page) => {
          await row(page, 'Photos from the trip').click();
          await page.getByRole('heading', { name: 'Photos from the trip', level: 2 }).waitFor();
          await page.getByRole('button', { name: 'Archivia messaggio' }).click();
          await page.locator('[data-toast-id^="undo:"]:not([inert])').getByRole('button', { name: 'Annulla', exact: true }).waitFor();
        },
      },
      {
        user: 'Lascia scadere il tempo e apre «Archivio»',
        see: 'Passato il tempo per annullare l’avviso sparisce; il messaggio è nella cartella Archivio.',
        shot: 'in-archivio',
        run: async (page) => {
          await page.clock.fastForward(15000);
          await page.getByRole('navigation', { name: 'Barra laterale' }).getByRole('button', { name: /^Archivio/ }).click();
          await row(page, 'Photos from the trip').waitFor();
        },
      },
      {
        user: 'Apre il messaggio archiviato e sceglie «Altre azioni sul messaggio» → «Sposta il messaggio nel cestino»',
        see: 'Stesso schema: la riga esce dalla cartella e l’avviso offre «Annulla».',
        shot: 'cestinato',
        run: async (page) => {
          await row(page, 'Photos from the trip').click();
          await more(page).click();
          await page.getByRole('menuitem', { name: 'Sposta il messaggio nel cestino' }).click();
          await page.locator('[data-toast-id^="undo:"]:not([inert])').getByRole('button', { name: 'Annulla', exact: true }).waitFor();
        },
      },
    ],
    variants: [
      'Tastiera, con «Scorciatoie a un tasto» attive: `E` archivia il messaggio aperto. In Inviati e in Archivio «Archivia» è spento, tranne per un messaggio scritto a sé stessi che è ancora in Posta in arrivo.',
      'In Posta in arrivo «Completa messaggio» e «Fissa messaggio» compaiono al passaggio del puntatore o con il focus da tastiera. La sola selezione lascia libero lo spazio. Su touch restano visibili. Durante la ricerca o la selezione multipla manca «Completa messaggio».',
      'Il tempo per annullare si sceglie in Impostazioni → Generali → «Tempo per annullare».',
      'Più azioni vicine stanno in una pila, un avviso per tipo di azione, la più recente davanti. La pila si apre verso l’alto al passaggio del puntatore, con Tab o premendo il numero degli avvisi dietro. La croce chiude l’avviso e lascia l’azione: fino alla scadenza la annulla ancora `Ctrl+Z`. Ciò che non è riuscito sta in cima alla pagina, in ogni sezione, finché non si chiude: due o più conferme non riuscite sono un solo avviso «n azioni non confermate», e «Ignora tutte» le toglie tutte.',
      'Ciò che aspetta la connessione sta anch’esso in cima alla pagina: un solo avviso dice il motivo e i secondi al prossimo tentativo, con «Rinuncia» accanto a ogni azione. Un errore definitivo offre «Ignora l’azione non riuscita». Ignorare l’avviso non ripete l’azione.',
      'Se il messaggio appartiene a una cartella diversa da Posta in arrivo ha in più, in «Altre azioni sul messaggio», la voce «Sposta in Posta in arrivo».',
    ],
    sources: ['desktop/src/components/Reader.tsx', 'desktop/src/components/Notices.tsx', 'desktop/src/components/UnfinishedActions.tsx', 'desktop/src/lib/undo-notices.ts', 'desktop/src/App.tsx'],
  },
  {
    id: 'posta-fissare-non-letto',
    title: 'Fissare un messaggio e segnarlo come non letto',
    category,
    page: 'Posta in arrivo',
    summary: 'Fissa un messaggio, che resta al suo posto con la puntina accesa, e rimette il pallino del non letto.',
    goal: 'Il messaggio fissato resta al posto della sua data e mostra la puntina anche a riposo; lo ritrovi con il filtro rapido «Fissati» della ricerca. «Segna il messaggio come non letto» rimette il pallino e il conteggio.',
    diagram: `
flowchart TD
  A[Riga o messaggio aperto] -->|«Fissa messaggio»| B[Puntina accesa, stesso posto nella lista]
  B -->|«Rimuovi fissaggio dal messaggio»| A
  A -->|«Altre azioni sul messaggio» → «Segna il messaggio come non letto»| C[Pallino e conteggio tornano]`,
    steps: [
      {
        user: 'Passa il puntatore sulla riga «Dinner on Saturday?» e preme Fissa messaggio',
        see: 'La puntina segnala il fissaggio. Spostando il puntatore, la riga recupera lo spazio dei pulsanti.',
        shot: 'fissato',
        run: async (page) => {
          const item = page.locator('.mail-row:not([inert] *)', { hasText: 'Dinner on Saturday?' });
          await item.hover();
          await item.getByRole('button', { name: 'Fissa messaggio' }).click();
          await item.locator('.row-pin[aria-pressed="true"]').waitFor({ state: 'attached' });
        },
      },
      {
        user: 'Apre «Design review moved to 3 pm»',
        see: 'Aprendolo, il messaggio diventa letto.',
        shot: 'letto',
        run: async (page) => {
          await row(page, 'Design review moved to 3 pm').click();
          await page.getByRole('heading', { name: 'Design review moved to 3 pm', level: 2 }).waitFor();
        },
      },
      {
        user: 'Sceglie «Altre azioni sul messaggio» → «Segna il messaggio come non letto»',
        see: 'La riga riprende il pallino e il grassetto, e il conteggio di Posta in arrivo risale.',
        shot: 'non-letto',
        run: async (page) => {
          await more(page).click();
          await page.getByRole('menuitem', { name: 'Segna il messaggio come non letto' }).click();
          await page.getByRole('button', { name: /^Non letto, Apri Design review/ }).waitFor();
        },
      },
    ],
    variants: ['«Fissa messaggio» è anche nella barra del pannello di lettura.', 'Usa «Annulla» nell’avviso. Per togliere la puntina c’è anche «Rimuovi fissaggio dal messaggio». Ripetere «Segna il messaggio come non letto» non lo segna come letto. Nel menu della riga scegli «Segna come letto».'],
    sources: ['desktop/src/components/MailList.tsx', 'desktop/src/components/Reader.tsx'],
  },
  {
    id: 'posta-posticipare',
    title: 'Posticipare, dare una scadenza, aspettare una risposta',
    category,
    page: 'Posta in arrivo',
    summary: 'Manda un messaggio in Posticipati, in Da fare o in In attesa con una data.',
    goal: 'Tre modi di rimandare un messaggio, tutti da «Altre azioni sul messaggio»: «Posticipa a…» lo toglie da Posta in arrivo fino a una data, «Da fare entro…» gli dà una scadenza e lo mostra in Da fare, «Aspetto una risposta…» lo mette in In attesa. Ogni voce apre un sottomenu con i momenti proposti.',
    diagram: `
flowchart TD
  A[Messaggio aperto] --> B[«Altre azioni sul messaggio»]
  B -->|«Posticipa a domani»| P[Posticipati]
  B -->|«Posticipa a…» → un momento| P
  B -->|«Da fare entro…» → un momento| T[Da fare, con la scadenza]
  B -->|«Aspetto una risposta…» → un momento| W[In attesa]
  P -->|«Annulla posticipo»| A
  T -->|«Togli la scadenza»| A
  W -->|«Non aspetto più una risposta»| A`,
    steps: [
      {
        user: 'Apre «Dinner on Saturday?», poi «Altre azioni sul messaggio» e porta il puntatore su «Posticipa a…»',
        see: 'Il sottomenu elenca i momenti proposti con giorno e ora: Più tardi oggi, Stasera, Domani, Nel fine settimana…',
        shot: 'sottomenu-posticipa',
        keepPointer: true,
        run: async (page) => {
          await row(page, 'Dinner on Saturday?').click();
          await page.getByRole('heading', { name: 'Dinner on Saturday?', level: 2 }).waitFor();
          await more(page).click();
          await page.getByRole('menuitem', { name: 'Posticipa a…' }).hover();
          await page.getByRole('menu', { name: 'Posticipa a…' }).waitFor();
        },
      },
      {
        user: 'Sceglie «Domani» alle 9, distinto da «Domani sera»',
        see: 'Il messaggio lascia Posta in arrivo; l’avviso «Posticipato» in basso offre «Annulla».',
        shot: 'posticipato',
        run: async (page) => {
          await page.getByRole('menu', { name: 'Posticipa a…' }).getByRole('menuitem', { name: /^Domani (?!sera\b)/i }).click();
          await page.locator('[data-toast-id^="undo:"]:not([inert])').waitFor();
        },
      },
      {
        user: 'Apre la cartella «Posticipati»',
        see: 'Il messaggio è lì, e la cartella Posticipati ora conta 1.',
        shot: 'in-posticipati',
        run: async (page) => {
          await page.clock.fastForward(15000);
          await page.getByRole('navigation', { name: 'Barra laterale' }).getByRole('button', { name: /^Posticipati/ }).click();
          await row(page, 'Dinner on Saturday?').waitFor();
        },
      },
      {
        user: 'Torna in Posta in arrivo, apre «Photos from the trip» e sceglie «Altre azioni sul messaggio» → «Da fare entro…»',
        see: 'Lo stesso sottomenu, per la scadenza.',
        shot: 'sottomenu-da-fare',
        keepPointer: true,
        run: async (page) => {
          await page.getByRole('navigation', { name: 'Barra laterale' }).getByRole('button', { name: /^Posta in arrivo/ }).click();
          await row(page, 'Photos from the trip').click();
          await page.getByRole('heading', { name: 'Photos from the trip', level: 2 }).waitFor();
          await more(page).click();
          await page.getByRole('menuitem', { name: 'Da fare entro…' }).hover();
          await page.getByRole('menu', { name: 'Da fare entro…' }).waitFor();
        },
      },
      {
        user: 'Sceglie «La settimana prossima» e apre «Da fare»',
        see: 'Il messaggio compare in Da fare con la sua scadenza; il conteggio della cartella sale.',
        shot: 'in-da-fare',
        run: async (page) => {
          await page.getByRole('menu', { name: 'Da fare entro…' }).getByRole('menuitem', { name: /^La settimana prossima/ }).click();
          await page.getByRole('navigation', { name: 'Barra laterale' }).getByRole('button', { name: /^Da fare/ }).click();
          await row(page, 'Photos from the trip').waitFor();
        },
      },
      {
        user: 'Apre «In attesa» e seleziona «Invoice #2291 for October»',
        see: 'C’è già una fattura in attesa di risposta nei dati di esempio. L’avviso «Scadenza aggiornata» riguarda ancora «Photos from the trip».',
        shot: 'in-attesa',
        run: async (page) => {
          await page.getByRole('navigation', { name: 'Barra laterale' }).getByRole('button', { name: /^In attesa/ }).click();
          await page.getByRole('heading', { name: 'In attesa', level: 1 }).waitFor();
          await row(page, 'Invoice #2291 for October').click();
          await page.getByRole('heading', { name: 'Invoice #2291 for October', level: 2 }).waitFor();
        },
      },
    ],
    variants: [
      '«Posticipa a domani» e «Aspetto una risposta» in cima al menu sono le scelte a un clic, senza sottomenu.',
      'Su un messaggio già posticipato il menu offre «Annulla posticipo»; con una scadenza «Togli la scadenza»; in attesa «Non aspetto più una risposta».',
      '«Metti da parte» è una voce con la spunta: mette il messaggio in Da fare, nel gruppo «Un giorno», senza una data; in Posta in arrivo resta dov’era.',
      'Gli orari proposti seguono il fuso e il formato scelti in Impostazioni → Generali.',
    ],
    sources: ['desktop/src/components/Reader.tsx', 'desktop/src/lib/schedule.ts'],
  },
  {
    id: 'posta-selezione-gruppi',
    title: 'Selezionare anche i messaggi in un gruppo chiuso',
    category,
    page: 'Da fare',
    summary: 'Chiude «Un giorno», seleziona tutto e controlla quante righe non vede.',
    goal: 'Il totale comprende anche le righe nascoste. Aprire il gruppo cambia la parte nascosta del conteggio e conserva le spunte.',
    diagram: `
flowchart LR
  A[Da fare] --> B[Chiudi Un giorno] --> C[Seleziona tutti] --> D[Apri Un giorno] --> E[Togli le spunte]`,
    steps: [
      {
        user: 'Con «Q4 proposal» in scadenza e «Dinner» messo da parte senza data, apre «Da fare» e chiude «Un giorno».',
        see: 'Resta visibile solo la riga con la scadenza.',
        run: async (page) => {
          await page.evaluate(() => window.__previewEdit(5, { set_aside: true }));
          await page.getByRole('navigation', { name: 'Barra laterale' }).getByRole('button', { name: /^Da fare/ }).click();
          await row(page, 'Dinner on Saturday?').waitFor();
          await page.getByRole('button', { name: /Un giorno/ }).click();
          await row(page, 'Dinner on Saturday?').waitFor({ state: 'hidden' });
          await row(page, 'Q4 proposal').waitFor();
        },
      },
      {
        user: 'Spunta la casella «Seleziona i messaggi caricati» sopra l’elenco.',
        see: 'La barra indica due selezionati di cui uno in gruppi chiusi.',
        run: async (page) => {
          await page.getByRole('checkbox', { name: 'Seleziona i messaggi caricati' }).press('Space');
          await page.getByRole('status').filter({ hasText: /2 selezionati.*1 in gruppi chiusi/ }).waitFor();
        },
      },
      {
        user: 'Riapre il gruppo e toglie la spunta generale.',
        see: 'Entrambe le righe sono spuntate e il conteggio nascosto sparisce. Tolta la spunta, la selezione è vuota.',
        run: async (page) => {
          await page.getByRole('button', { name: /Un giorno/ }).click();
          await page.locator('.mail-row input:checked').nth(1).waitFor({ state: 'attached' });
          await page.getByText(/in gruppi chiusi/).waitFor({ state: 'hidden' });
          await page.getByRole('checkbox', { name: 'Seleziona i messaggi caricati' }).press('Space');
          await page.getByRole('status').filter({ hasText: '0 selezionati' }).waitFor();
        },
      },
    ],
    variants: ['Ripetere chiudendo entrambi i gruppi, poi cambiare cartella. Nessuna spunta deve passare nella cartella di arrivo.'],
    sources: ['desktop/src/components/MailList.tsx', 'desktop/src/lib/groups.ts'],
  },
  {
    id: 'posta-selezione-multipla',
    title: 'Agire su più messaggi insieme',
    category,
    page: 'Posta in arrivo',
    summary: 'Spunta tutte le righe o solo alcune e le archivia, completa, stampa o esporta.',
    goal: 'La casella sopra l’elenco, sempre in vista, spunta tutti i messaggi caricati, mette una casella su ogni riga e apre una barra di azioni sopra l’elenco: archivia, cestina, completa, segna come letto o non letto, stampa, scarica in .mbox.',
    diagram: `
flowchart TD
  A[Elenco] -->|casella «Seleziona i messaggi caricati»| C[«n selezionati», caselle sulle righe, azioni accese]
  A -->|Ctrl+A nell’elenco| C
  A -->|Ctrl+clic su una riga| C
  C -->|toglie la spunta generale| B[«0 selezionati», azioni spente]
  B -->|spunta una o più righe, Shift+clic per un intervallo| C
  C -->|Archivia / Sposta nel cestino / Completa| D[Righe fuori dall’elenco, avviso con «Annulla»]
  C -->|Segna come letto / non letto| E[Righe lette o non lette]
  C -->|Stampa selezionati| F[Anteprima di stampa]
  C -->|Scarica .mbox| G[File salvato]
  C -->|«Annulla selezione»| A`,
    steps: [
      {
        user: 'Spunta la casella sopra l’elenco, poi la toglie',
        see: 'Alla spunta ogni riga ha la sua casella spuntata e la barra conta tutte le righe caricate. Tolta la spunta, le caselle restano sulle righe e la barra «0 selezionati» ha le azioni spente.',
        shot: 'selezione-vuota',
        run: async (page) => {
          // Sigrid's checkbox: the <input> is visually hidden, so the key goes to it.
          const all = page.getByRole('checkbox', { name: 'Seleziona i messaggi caricati' });
          await all.press('Space');
          await page.locator('.mail-row input:checked').first().waitFor({ state: 'attached' });
          await all.press('Space');
          await page.getByRole('status').filter({ hasText: '0 selezionati' }).waitFor();
        },
      },
      {
        user: 'Spunta «Design review moved to 3 pm» e «Dinner on Saturday?»',
        see: 'La barra dice «2 selezionati» e le azioni si accendono.',
        shot: 'due-selezionati',
        run: async (page) => {
          // Sigrid's checkbox: the <input> is visually hidden, the click goes on [data-slot=checkbox].
          await page.locator('.mail-row', { hasText: 'Design review moved to 3 pm' }).locator('[data-slot=checkbox]').click();
          await page.locator('.mail-row', { hasText: 'Dinner on Saturday?' }).locator('[data-slot=checkbox]').click();
          await page.getByRole('status').filter({ hasText: '2 selezionati' }).waitFor();
        },
      },
      {
        user: 'Preme «Archivia» nella barra',
        see: 'La selezione torna a zero. In basso c’è un solo avviso, «Archiviato: 2 messaggi», con un «Annulla» per entrambi.',
        shot: 'archiviati',
        recapture: true,
        run: async (page) => {
          await page.getByRole('toolbar', { name: 'Azioni sui messaggi selezionati' }).getByRole('button', { name: 'Archivia' }).click();
          const stack = page.locator('[data-toast-id^="undo:"]:not([inert])');
          await stack.filter({ hasText: 'Archiviato: 2 messaggi' }).getByRole('button', { name: 'Annulla', exact: true }).click({ trial: true, timeout: 1500 });
        },
      },
      {
        user: 'Preme «Annulla» nell’avviso.',
        see: 'Tornano entrambe le righe e l’avviso se ne va.',
        run: async (page) => {
          const stack = page.locator('[data-toast-id^="undo:"]:not([inert])');
          await stack.getByRole('button', { name: 'Annulla', exact: true }).click({ timeout: 1500 });
          await row(page, 'Design review moved').waitFor();
          await row(page, 'Dinner on Saturday').waitFor();
          await stack.waitFor({ state: 'hidden' });
        },
      },
    ],
    variants: [
      'Ogni clic su una casella spunta o toglie solo quella riga. Shift+clic prende le righe da quella spuntata per ultima a quella premuta. Ctrl+clic su una riga la spunta senza aprirla, Ctrl+A nell’elenco le prende tutte ed Esc chiude la selezione.',
      'La casella sopra l’elenco, «Seleziona i messaggi caricati», prende tutte le righe caricate, non l’intera cartella; in «Da fare» include anche quelle di un gruppo chiuso, e la barra dice quante sono. Controlla il totale prima di agire. In «Conversazioni» l’azione riguarda tutti i messaggi della riga presenti nella vista. La barra distingue righe ed email.',
      'Tasto destro su una riga spuntata: il menu agisce su tutte le righe selezionate (vedi [Menu del tasto destro](posta-menu-riga.md)).',
      'Il tempo per annullare è uno solo per tutti i messaggi a cui è stata data l’azione, quanti che siano. Anche `Ctrl+Z` li riporta insieme, con il fuoco ancora nella barra. Azioni date una dopo l’altra tornano una per pressione.',
      'Cambiare cartella, account o ricerca svuota la selezione.',
    ],
    sources: ['desktop/src/components/MailList.tsx', 'desktop/src/App.tsx', 'desktop/src/lib/undo-notices.ts'],
  },
  {
    id: 'posta-menu-riga',
    title: 'Usare il menu del tasto destro su una riga',
    category,
    page: 'Posta in arrivo',
    summary: 'Tasto destro su un messaggio: rispondi, archivia, completa, posticipa, fissa.',
    goal: 'Il tasto destro su una riga apre un menu nativo di Windows con le azioni del messaggio. Il menu non è disegnato nella pagina: lo disegna Tauri, e l’anteprima nel browser non lo mostra.',
    before: 'Posta in arrivo. L’anteprima non ha il menu nativo: l’agente dichiara in `window.__previewRowMenu.choice` la voce che il menu «risponde».',
    diagram: `
flowchart TD
  A[Tasto destro su una riga] --> B{La riga è tra quelle spuntate?}
  B -->|no| C[Menu per quel messaggio]
  B -->|sì| D[Menu per tutti i selezionati, senza Rispondi/Inoltra]
  C --> E[Rispondi · Rispondi a tutti · Inoltra]
  C --> F[Archivia · Sposta nel cestino · Completa · Posticipa a domani]
  C --> G[Segna come letto / non letto · Fissa / Rimuovi fissaggio]
  F --> H[Avviso con «Annulla»]`,
    steps: [
      {
        user: 'Fa clic con il tasto destro su «Photos from the trip» e sceglie «Archivia»',
        see: 'Nell’app il menu compare sotto il puntatore. Scelta «Archivia», la riga esce dall’elenco e compare l’avviso con «Annulla», come dal pannello di lettura.',
        shot: 'archiviato-dal-menu',
        run: async (page) => {
          // The entry the native menu answers: reply, reply-all, forward, archive, moveToTrash, markAsDone, snooze,
          // markAsSeen, markAsUnseen, pin, unpin, moveToInbox (lib/row-menu.ts).
          await page.evaluate(() => { window.__previewRowMenu = { calls: [], choice: 'archive' }; });
          await row(page, 'Photos from the trip').click({ button: 'right' });
          await page.locator('[data-toast-id^="undo:"]:not([inert])').waitFor();
        },
      },
    ],
    variants: [
      'Le voci, in ordine: Rispondi, Rispondi a tutti, Inoltra · Archivia, Sposta nel cestino, Completa, Posticipa a domani · Segna come letto e/o Segna come non letto · Fissa o Rimuovi fissaggio · Sposta in Posta in arrivo (solo fuori da Posta in arrivo) · Crea regola (solo per un messaggio ricevuto) e Mostra originale.',
      '«Crea regola» apre l’editor con la casella e il mittente del messaggio. «Anteprima» mostra che cosa cambierebbe, «Salva regola» vale per la posta che arriva e «Applica ai messaggi in anteprima» per quella precedente, dopo una conferma. Le regole si gestiscono in Impostazioni → Posta → Regole.',
      'Con più righe spuntate il menu di una di quelle righe agisce su tutte e omette le risposte. Su una riga non spuntata agisce soltanto su quella.',
      'Mentre un messaggio aspetta il backend le voci che lo cambiano sono spente.',
      'Le voci chieste al menu restano in `window.__previewRowMenu.calls`: un agente le legge da lì per controllarle.',
    ],
    native: ['Il menu è un menu di Windows (`desktop/src-tauri/src/row_menu.rs`), sotto il puntatore: nell’anteprima non c’è niente da fotografare.'],
    sources: ['desktop/src/lib/row-menu.ts', 'desktop/src/App.tsx', 'desktop/tests/row-menu.mjs'],
  },
  {
    id: 'posta-allegati',
    title: 'Aprire e salvare un allegato',
    category,
    page: 'Posta in arrivo',
    summary: 'Apre l’anteprima di un allegato e torna al messaggio.',
    goal: 'Gli allegati stanno in fondo al messaggio. Un clic apre l’anteprima in un pannello laterale, senza lasciare la posta; dal pannello si salva il file.',
    diagram: `
flowchart TD
  A[Messaggio con allegati] -->|clic sull’allegato| B[Pannello dell’anteprima]
  B -->|«Scarica l’allegato»| C[File salvato: avviso con «Apri» e «Mostra nella cartella»]
  B -->|«Chiudi l’allegato» o Esc| A
  B -->|tipo non mostrabile| D[Solo nome, dimensione e «Scarica l’allegato»]`,
    steps: [
      {
        user: 'Apre «Q4 proposal» e guarda in fondo al messaggio',
        see: 'La sezione «Allegati» elenca i file con nome, tipo di anteprima e dimensione.',
        shot: 'messaggio-con-allegato',
        run: async (page) => {
          await row(page, 'Q4 proposal').click();
          await page.getByRole('list', { name: 'Allegati' }).waitFor();
        },
      },
      {
        user: 'Fa clic su «Q4-proposal.txt»',
        see: 'Il pannello dell’anteprima scorre da destra con il contenuto del file, il pulsante per salvarlo e la X per chiudere.',
        shot: 'anteprima',
        settle: 800,
        run: async (page) => {
          await page.getByRole('list', { name: 'Allegati' }).getByRole('button', { name: /Q4-proposal\.txt/ }).click();
          await page.getByRole('button', { name: 'Chiudi l’allegato' }).waitFor();
        },
      },
      {
        user: 'Chiude il pannello',
        see: 'Si torna al messaggio, con il fuoco sull’allegato.',
        shot: 'chiuso',
        run: async (page) => {
          await page.getByRole('button', { name: 'Chiudi l’allegato' }).click();
          await page.getByRole('button', { name: 'Chiudi l’allegato' }).waitFor({ state: 'hidden' });
        },
      },
    ],
    variants: [
      'Testo, immagini e PDF si vedono nel pannello; i documenti di Office passano dai motori ArtCraft; un’email allegata (.eml) si apre come messaggio.',
      'Un allegato troppo grande o di tipo sconosciuto mostra solo i suoi dati e il salvataggio.',
      'Un allegato vuoto, di 0 byte, dice «Il file è vuoto.» e si salva com’è.',
      'Nell’app, dopo il salvataggio, i comandi disponibili dipendono dal file e dai permessi di apertura.',
    ],
    native: ['Il salvataggio degli allegati richiede l’app installata. L’anteprima mostra il pulsante ma non gestisce `att_save`. Il download di .eml e .mbox è un’operazione diversa.'],
    sources: ['desktop/src/components/AttachmentPanel.tsx', 'desktop/src/components/AttachmentPreview.tsx', 'desktop/src/components/AttachedMessageView.tsx', 'desktop/src/lib/saved-file.ts'],
  },
  {
    id: 'posta-riassunto',
    title: 'Riassumere un messaggio con l’IA',
    category,
    page: 'Posta in arrivo',
    summary: 'Chiede il riassunto del messaggio aperto e lo nasconde.',
    goal: '«Riassumi con l’IA» mette un riassunto sopra il testo del messaggio aperto. Lo scrive il provider scelto in Impostazioni → Assistente.',
    diagram: `
flowchart TD
  A[Messaggio aperto] -->|«Riassumi con l’IA»| B[«Preparazione del riassunto…»]
  B --> C[Riassunto sopra il testo]
  B -->|provider non raggiungibile| E[Avviso d’errore]
  C -->|«Nascondi riassunto»| A`,
    steps: [
      {
        user: 'Apre «Q4 proposal» e preme «Riassumi con l’IA»',
        see: 'Sopra il testo compare il blocco «Riassunto del messaggio»; il pulsante diventa «Nascondi riassunto».',
        shot: 'riassunto',
        settle: 1200,
        run: async (page) => {
          await row(page, 'Q4 proposal').click();
          await page.getByRole('button', { name: 'Riassumi con l’IA' }).click();
          await page.getByRole('heading', { name: 'Riassunto del messaggio' }).waitFor();
        },
      },
      {
        user: 'Preme «Nascondi riassunto»',
        see: 'Il blocco sparisce e il messaggio torna com’era.',
        shot: 'nascosto',
        run: async (page) => {
          await page.getByRole('button', { name: 'Nascondi riassunto' }).click();
          await page.getByRole('button', { name: 'Riassumi con l’IA' }).waitFor();
        },
      },
    ],
    variants: ['Nell’anteprima `summarize_mail` estrae la seconda e la terza riga non vuota del testo. Non interroga il provider.', 'Se il provider chiede un consenso o una chiave che manca, l’errore rimanda alle impostazioni.', 'Se per l’account sono accesi i «Riassunti delle conversazioni», sopra il testo c’è anche «Riassunto della conversazione», chiuso. Ogni riga apre le email da cui viene.'],
    sources: ['desktop/src/components/Reader.tsx', 'desktop/src/components/ConversationSummary.tsx', 'desktop/src/components/Settings.tsx'],
  },
  {
    id: 'posta-stampa-esporta',
    title: 'Stampare ed esportare un messaggio',
    category,
    page: 'Posta in arrivo',
    summary: 'Apre e chiude l’anteprima di stampa di una singola email.',
    goal: 'Da «Altre azioni sul messaggio» si stampa l’email o tutta la conversazione, passando da un’anteprima, e si scarica il messaggio in .eml. Dalla selezione multipla si stampano più messaggi e si scarica un .mbox.',
    diagram: `
flowchart TD
  A[«Altre azioni sul messaggio»] -->|«Stampa email»| B[Anteprima di stampa]
  A -->|«Stampa conversazione»| B
  B -->|«Stampa / Salva PDF»| C[Finestra di stampa del sistema]
  B -->|«Chiudi l’anteprima»| D[Messaggio]
  A -->|«Scarica .eml»| E[File salvato: avviso con «Apri» e «Mostra nella cartella»]`,
    steps: [
      {
        user: 'Apre «Design review moved to 3 pm» e sceglie «Altre azioni sul messaggio» → «Stampa email»',
        see: 'Una finestra grande mostra il messaggio come verrà stampato: intestazioni, data completa, testo e il contatore dei messaggi (1 / 1).',
        shot: 'anteprima-di-stampa',
        settle: 700,
        run: async (page) => {
          await row(page, 'Design review moved to 3 pm').click();
          await more(page).click();
          await page.getByRole('menuitem', { name: 'Stampa email' }).click();
          await page.getByRole('dialog', { name: 'Anteprima di stampa dell’email' }).waitFor();
        },
      },
      {
        user: 'Preme «Chiudi»',
        see: 'Si torna al messaggio.',
        shot: 'chiusa',
        run: async (page) => {
          await page.getByRole('button', { name: 'Chiudi l’anteprima di stampa' }).click();
          await page.getByRole('dialog', { name: 'Anteprima di stampa dell’email' }).waitFor({ state: 'hidden' });
        },
      },
    ],
    variants: [
      '«Stampa / Salva PDF» apre la finestra di stampa del sistema: da lì si sceglie la stampante o «Salva come PDF».',
      '«Stampa conversazione», quando disponibile, apre l’anteprima con i messaggi della conversazione. La paginazione dipende anche dalla lunghezza del testo.',
      '«Mostra originale» apre intestazioni e sorgente come testo, con ricerca, scelta tra busta PEC e messaggi contenuti e «Scarica originale .eml».',
      '«Scarica .eml» salva il messaggio originale; dalla selezione multipla «Scarica .mbox» ne salva più d’uno in un file.',
      'Mentre un’esportazione è in corso le voci di stampa ed esportazione sono spente.',
    ],
    native: ['Il salvataggio di .eml e .mbox passa dalla finestra «Salva con nome» di Windows; nell’anteprima il browser scarica il file.'],
    sources: ['desktop/src/components/PrintPreview.tsx', 'desktop/src/print.css', 'desktop/src/lib/preview-export.ts', 'desktop/src/App.tsx'],
  },
  {
    id: 'posta-sincronizzare',
    title: 'Sincronizzare la posta',
    category,
    page: 'Posta',
    summary: 'Chiede subito la posta nuova e vede l’esito.',
    goal: 'Qamille sincronizza da sé; il pulsante nella barra del titolo lo chiede subito. L’avanzamento sta nel pannello delle attività della barra laterale, non in un avviso; un errore invece resta scritto nella striscia di stato sotto la barra del titolo, con «Riprova».',
    diagram: `
flowchart TD
  A[«Sincronizza posta»] --> B[Attività «in corso» nella barra laterale]
  B -->|riuscita| C[Elenco aggiornato, attività tra le recenti]
  B -->|fallita| D[Striscia «Sincronizzazione non riuscita» con «Riprova»]
  D -->|«Riprova»| B`,
    steps: [
      {
        user: 'Preme «Sincronizza posta» nella barra del titolo',
        see: 'L’anteprima simula la richiesta e mostra «La posta in arrivo è aggiornata». Non interroga le caselle reali.',
        shot: 'sincronizzata',
        run: async (page) => {
          await page.getByRole('button', { name: 'Sincronizza posta' }).click();
          await page.getByText('La posta in arrivo è aggiornata', { exact: true }).waitFor();
        },
      },
      {
        user: 'Apre «Cronologia delle attività» nella barra laterale',
        see: 'Il pannello «Attività» elenca ciò che è in corso e, sotto «Recenti», le attività appena finite, con «Vedi tutta l’attività»; nell’app vi compare anche la sincronizzazione, che nell’anteprima finisce subito e non compare: l’esito è l’avviso «La posta in arrivo è aggiornata».',
        shot: 'pannello-attivita',
        settle: 600,
        run: async (page) => {
          await page.locator('[data-activity=toggle]').click();
          await page.locator('#activity-panel').waitFor();
        },
      },
    ],
    variants: [
      'Palette dei comandi: «Sincronizza posta» (assente mentre una sincronizzazione è in corso, come è spento il pulsante della barra del titolo).',
      'Se fallisce: un solo avviso, con ogni casella e il suo motivo (uno comune a più caselle si legge una volta, dopo i loro indirizzi), la striscia di stato sotto la barra del titolo con «Riprova» e la cronologia per consultare i dettagli disponibili. Quando manca la connessione l’avviso va via da solo dopo dieci secondi; la striscia resta.',
    ],
    sources: ['desktop/src/App.tsx', 'desktop/src/lib/mail-sync.ts', 'desktop/src/components/ActivityCenter.tsx'],
  },
  {
    id: 'posta-conversazione',
    title: 'Aprire un messaggio di una conversazione',
    category,
    page: 'Posta in arrivo',
    summary: 'Raggruppa due messaggi di prova, espande la conversazione e ne legge uno.',
    goal: 'La freccia della conversazione apre i singoli messaggi direttamente nell’elenco.',
    before: 'I messaggi di esempio 3 e 4 appartengono alla stessa casella. Il primo passo li collega solo in memoria con il gancio di prova dell’anteprima.',
    diagram: `flowchart TD
  A[Email] -->|«Conversazioni»| B[Riga con il totale]
  B -->|«Conversazione»| C[Messaggi]
  C -->|clic su una riga| D[Messaggio scelto nel pannello]`,
    steps: [
      {
        user: 'Passa da «Email» a «Conversazioni»',
        see: 'La riga «Q4 proposal» ha una freccia e indica due messaggi.',
        shot: 'gruppo', recapture: true,
        run: async (page) => {
          await page.evaluate(() => window.__previewEdit(4, { thread_id: '<sample-3@qamille.local>', subject: 'Re: Q4 proposal' }));
          await page.getByRole('group', { name: 'Visualizzazione della posta' }).getByRole('button', { name: 'Conversazioni' }).click();
          await page.getByRole('button', { name: 'Conversazione', exact: true }).filter({ hasText: '2' }).waitFor();
        },
      },
      {
        user: 'Espande la conversazione e sceglie l’altro messaggio',
        see: 'Il pannello di lettura mostra «Re: Q4 proposal». La riga scelta resta sotto la conversazione.',
        shot: 'risposta', recapture: true,
        run: async (page) => {
          const toggle = page.getByRole('button', { name: 'Conversazione', exact: true });
          if (await toggle.getAttribute('aria-expanded') !== 'true') await toggle.click();
          await page.locator('[data-reply-id="4"]').click();
          await page.getByRole('heading', { name: 'Re: Q4 proposal', exact: true }).waitFor();
        },
      },
    ],
    variants: ['Con il fuoco sulla conversazione, freccia destra e freccia sinistra aprono e chiudono le risposte. La ricerca presenta i risultati senza questo albero.'],
    sources: ['desktop/src/components/MailList.tsx', 'desktop/src/components/ThreadReplies.tsx', 'desktop/src/lib/conversations.ts', 'desktop/tests/thread-rows.mjs'],
  },
];

// What the steps call: the flow's page prints the ones it uses before its steps.
export const helpers = { row, more };
