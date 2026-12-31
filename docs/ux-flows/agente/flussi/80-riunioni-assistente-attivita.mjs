// Meetings, the assistant and the activity history.
const place = (page, name) => page.getByRole('navigation', { name: 'Navigazione principale' }).getByRole('button', { name });
const meetings = async (page) => {
  await place(page, 'Riunioni').click();
  await page.getByRole('button', { name: 'Registra ora' }).waitFor();
};
const meetingSources = ['desktop/src/components/Meetings.tsx', 'desktop/src/components/meetings/MeetingList.tsx', 'desktop/src/components/meetings/MeetingDetailView.tsx', 'desktop/src/lib/meetings.ts', 'desktop/tests/meetings.mjs', 'docs/meetings-specifica.md'];

export default [
  {
    id: 'riunioni-leggere',
    title: 'Rileggere una riunione',
    category: 'Riunioni',
    page: 'Riunioni',
    summary: 'Apre una riunione registrata, legge la sintesi e la trascrizione, cerca nelle trascrizioni.',
    goal: 'La pagina Riunioni elenca le riunioni in corso, in elaborazione, prossime e passate. Aprendone una si leggono la sintesi (in breve, punti chiave, decisioni, azioni) e la trascrizione con l’ora di ogni passaggio; la ricerca guarda nei titoli, nelle sintesi e nelle trascrizioni.',
    diagram: `
flowchart TD
  A[«Riunioni» nella barra del titolo] --> B[Elenco: In corso, In elaborazione, Prossime, Passate]
  B -->|clic su una riunione| C[Dettaglio: scheda «Sintesi»]
  C -->|scheda «Trascrizione»| D[Testo con l’ora di ogni passaggio]
  C -->|«Copia»| E[Sintesi o trascrizione negli appunti]
  C -->|«Ascolta la registrazione»| F[Riproduzione dell’audio]
  B -->|«Cerca nelle trascrizioni»| G[Risultati con il punto trovato]
  G -->|clic| D
  C -->|nessuna sintesi| H[«Genera sintesi»]`,
    steps: [
      {
        user: 'Fa clic su «Riunioni» nella barra del titolo',
        see: 'A sinistra l’elenco con «Registra ora» e la ricerca; a destra il posto del dettaglio.',
        shot: 'elenco',
        settle: 700,
        run: async (page) => {
          await meetings(page);
        },
      },
      {
        user: 'Fa clic su «Weekly sync»',
        see: 'Il dettaglio si apre sulla sintesi: in breve, punti chiave e azioni (e le decisioni, quando ce ne sono). In testa il titolo, la data, la durata, «Ascolta la registrazione» e il menu delle azioni.',
        shot: 'sintesi',
        settle: 900,
        run: async (page) => {
          await page.getByRole('list', { name: 'Passate' }).getByRole('button', { name: /^Weekly sync/ }).click();
          await page.getByRole('region', { name: 'Dettaglio riunione' }).getByRole('tab', { name: 'Sintesi' }).waitFor();
        },
      },
      {
        user: 'Sceglie la scheda «Trascrizione»',
        see: 'Il testo della riunione e «Copia». Questa riunione ha un testo semplice, in un blocco unico; una trascrizione divisa in passaggi mostra l’ora di ognuno.',
        shot: 'trascrizione',
        settle: 600,
        run: async (page) => {
          await page.getByRole('region', { name: 'Dettaglio riunione' }).getByRole('tab', { name: 'Trascrizione' }).click();
        },
      },
      {
        user: 'Scrive «pricing» in «Cerca nelle trascrizioni»',
        see: 'Al posto dell’elenco compaiono i risultati («2 risultati per «pricing»»): ognuno dice dove è la parola, «Titolo», «Sintesi» o, nella trascrizione, l’ora del passaggio («Trascrizione» se il passaggio non ha ora).',
        shot: 'ricerca',
        settle: 900,
        run: async (page) => {
          await page.getByRole('searchbox', { name: 'Cerca nelle trascrizioni' }).fill('pricing');
        },
      },
    ],
    variants: [
      'Una riunione senza trascrizione mostra «Questa riunione non ha ancora una trascrizione» con «Trascrivi»; se il motore non è configurato, «Apri Impostazioni › Riunioni».',
      'Mentre lavora, il dettaglio mostra «Sto trascrivendo la riunione» o «Sto scrivendo la sintesi», con «Annulla»: si può lasciare la pagina, il lavoro continua.',
      'Senza un assistente configurato la sintesi rimanda a «Apri Impostazioni».',
      'Per una registrazione interrotta «Da recuperare», usa «Recupera audio». Se la trascrizione manca, controlla il motore e le azioni disponibili nel dettaglio.',
      'L’assistente può aprire una riunione da una sua risposta: si arriva qui con la riunione già aperta.',
    ],
    sources: meetingSources,
  },
  {
    id: 'riunioni-registrare',
    title: 'Registrare una riunione',
    category: 'Riunioni',
    page: 'Riunioni',
    summary: 'Avvia una registrazione, la vede in corso da ogni pagina, la termina.',
    goal: '«Registra ora» apre le opzioni. «Registra» avvia la registrazione. Passando alla Posta resta visibile un indicatore. Dopo «Termina», la trascrizione e la sintesi dipendono dai motori disponibili.',
    diagram: `
flowchart TD
  A[Riunioni] -->|«Registra ora»| B[Nome facoltativo e dispositivi]
  B -->|«Registra»| C[In registrazione: tempo, livelli, Pausa, Termina]
  C -->|cambia pagina| D[Indicatore nella striscia di stato: clic per tornare]
  C -->|«Pausa» / «Riprendi»| C
  C -->|«Termina»| E[Elaborazione con i motori disponibili]
  E --> F[Riunione tra le passate]
  H[Evento con collegamento nell’app installata] -->|«Partecipa e registra»| C`,
    steps: [
      {
        user: 'Apre Riunioni e preme «Registra ora»',
        see: 'Sotto il pulsante si apre un riquadro: un nome, facoltativo, e che cosa verrà registrato (microfono e audio del computer, con i dispositivi predefiniti).',
        shot: 'registra-ora',
        settle: 500,
        run: async (page) => {
          await meetings(page);
          await page.getByRole('button', { name: 'Registra ora' }).click();
          await page.getByRole('dialog', { name: 'Registra ora' }).waitFor();
        },
      },
      {
        user: 'Scrive un nome e preme «Registra»',
        see: 'La riunione compare tra quelle «In corso» e il dettaglio mostra la registrazione: tempo trascorso, livelli di microfono e audio del computer, «Pausa» e «Termina».',
        shot: 'in-registrazione',
        settle: 1200,
        run: async (page) => {
          const dialog = page.getByRole('dialog', { name: 'Registra ora' });
          await dialog.getByRole('textbox', { name: /Nome/ }).fill('Chiamata con il fornitore');
          await dialog.getByRole('button', { name: 'Registra', exact: true }).click();
          await page.getByRole('button', { name: 'Termina' }).waitFor();
        },
      },
      {
        user: 'Passa alla Posta mentre registra',
        see: 'Sotto la barra del titolo una striscia di stato dice «Registrazione in corso», con il tempo trascorso e quanto audio è già salvato («Su disco»), e «Apri Meeting» riporta alla riunione. Il nome usato dal lettore di schermo è «Apri registrazione».',
        shot: 'indicatore',
        settle: 700,
        run: async (page) => {
          await place(page, 'Posta').click();
          await page.getByRole('heading', { name: 'Posta in arrivo', level: 1 }).waitFor();
          await page.getByRole('button', { name: 'Apri registrazione', exact: true }).waitFor();
        },
      },
      {
        user: 'Torna alla riunione e preme «Termina»',
        see: 'La riunione passa sotto «In elaborazione». Il dettaglio mostra «Sto trascrivendo la riunione», qui al 25%, e «Annulla». Si può lasciare la pagina mentre il lavoro continua.',
        shot: 'terminata',
        settle: 1200,
        run: async (page) => {
          await place(page, 'Riunioni').click();
          await page.getByRole('list', { name: 'In corso' }).getByRole('button', { name: /^Chiamata con il fornitore/ }).click();
          await page.getByRole('button', { name: 'Termina' }).click();
          await page.getByText('Sto trascrivendo la riunione', { exact: true }).waitFor();
        },
      },
    ],
    variants: [
      'Nell’app installata, da un evento del Calendario con collegamento, «Partecipa e registra» apre la chiamata e avvia la registrazione con il nome dell’evento.',
      'Con una registrazione già in corso «Registra ora» è spento («Una registrazione è già in corso»).',
      'Per uscire mentre registri, scegli «Esci» dal menu dell’icona e rispondi alla richiesta di conferma. Nascondere la finestra con la X non termina la registrazione.',
      'Nell’app installata, con i promemoria attivi, una finestra avvisa prima delle riunioni con collegamento supportato. Vedi Impostazioni → Riunioni.',
      'Microfono, audio del computer, lingua e motore di trascrizione si scelgono in Impostazioni → Riunioni.',
    ],
    native: ['La registrazione vera usa i dispositivi audio di Windows; l’anteprima la simula senza catturare audio.', 'Il promemoria delle riunioni è una seconda finestra Tauri (`desktop/reminder.html`).'],
    sources: [...meetingSources, 'desktop/src/components/meetings/RecordNow.tsx', 'desktop/src/components/meetings/MeetingLive.tsx', 'desktop/src/components/meetings/MeetingRecordingIndicator.tsx'],
  },
  {
    id: 'riunioni-gestire',
    title: 'Rinominare o eliminare una riunione',
    category: 'Riunioni',
    page: 'Riunioni',
    summary: 'Rinomina una riunione passata, apre la conferma di eliminazione e annulla.',
    goal: 'La riunione passata dell’esempio ha un menu «Altre azioni» in testa al dettaglio. L’audio si può eliminare da solo, tenendo trascrizione e sintesi.',
    diagram: `
flowchart TD
  A[Dettaglio della riunione] -->|«Altre azioni»| B[Menu: Rinomina, Elimina]
  B -->|«Rinomina»| C[Finestra con il nome] -->|«Salva»| A
  B -->|«Elimina»| D[Conferma «Eliminare «…»?»] -->|«Elimina»| D2[La riunione esce dall’elenco]
  D -->|«Annulla»| A
  A -->|«Elimina audio»| E[Conferma] --> F[Restano trascrizione e sintesi]`,
    steps: [
      {
        user: 'Apre «Pricing review» e poi «Altre azioni» in testa al dettaglio',
        see: 'Il menu offre «Rinomina» ed «Elimina».',
        shot: 'menu',
        run: async (page) => {
          await meetings(page);
          await page.getByRole('list', { name: 'Passate' }).getByRole('button', { name: /^Pricing review/ }).click();
          await page.getByRole('region', { name: 'Dettaglio riunione' }).getByRole('button', { name: 'Altre azioni' }).click();
          await page.getByRole('menuitem', { name: 'Rinomina' }).waitFor();
        },
      },
      {
        user: 'Sceglie «Rinomina»',
        see: 'Una finestra con il nome attuale, «Annulla» e «Salva».',
        shot: 'rinomina',
        run: async (page) => {
          await page.getByRole('menuitem', { name: 'Rinomina' }).click();
          await page.getByRole('dialog', { name: 'Rinomina riunione' }).waitFor();
        },
      },
      {
        user: 'Scrive il nuovo nome e preme «Salva»',
        see: 'Il titolo cambia nel dettaglio e nell’elenco.',
        shot: 'rinominata',
        settle: 600,
        run: async (page) => {
          const dialog = page.getByRole('dialog', { name: 'Rinomina riunione' });
          await dialog.getByRole('textbox', { name: 'Nome' }).fill('Revisione dei prezzi');
          await dialog.getByRole('button', { name: 'Salva' }).click();
          await page.getByRole('list', { name: 'Passate' }).getByRole('button', { name: /^Revisione dei prezzi/ }).waitFor();
        },
      },
      {
        user: 'Torna in «Altre azioni» e sceglie «Elimina»',
        see: 'La conferma avverte che si perdono sia la registrazione sia il testo. Non si può annullare una volta confermato.',
        shot: 'conferma', recapture: true,
        run: async (page) => {
          await page.getByRole('region', { name: 'Dettaglio riunione' }).getByRole('button', { name: 'Altre azioni' }).click();
          await page.getByRole('menuitem', { name: 'Elimina', exact: true }).click();
          await page.getByRole('dialog', { name: 'Eliminare «Revisione dei prezzi»?' }).getByText(/Non si può annullare/).waitFor();
        },
      },
      {
        user: 'Preme «Annulla»',
        see: 'La finestra si chiude. La riunione conserva il nuovo nome.',
        shot: 'conservata', recapture: true,
        run: async (page) => {
          const dialog = page.getByRole('dialog', { name: 'Eliminare «Revisione dei prezzi»?' });
          await dialog.getByRole('button', { name: 'Annulla', exact: true }).click();
          await dialog.waitFor({ state: 'hidden' });
          await page.getByRole('heading', { name: 'Revisione dei prezzi', level: 2 }).waitFor();
        },
      },
    ],
    variants: [
      '«Elimina» chiede conferma («Eliminare «…»?»: la registrazione e il testo vengono rimossi e non si può annullare); confermando, la riunione esce dall’elenco.',
      '«Elimina audio» chiede «Eliminare l’audio di questa riunione?»; l’audio si può anche non conservare affatto (Impostazioni → Riunioni → «Conserva l’audio»).',
      'Se la riunione è cambiata nel frattempo (un’altra finestra, il lavoro in corso) il menu la rilegge e lo dice: «La riunione è cambiata: l’ho riletta.»',
    ],
    sources: [...meetingSources, 'desktop/src/components/meetings/MeetingMenu.tsx', 'desktop/src/components/meetings/MeetingAudio.tsx'],
  },
  {
    id: 'assistente-domanda',
    title: 'Chiedere all’assistente',
    category: 'Assistente',
    page: 'Assistente',
    summary: 'Sceglie una domanda suggerita e la invia. L’anteprima mostra l’errore con «Riprova».',
    goal: 'L’assistente risponde a domande sulla posta, sugli eventi e sugli appunti delle riunioni. Quando una risposta ha fonti, un clic apre l’email o l’allegato in una scheda accanto alla chat, oppure la riunione da cui viene.',
    diagram: `
flowchart TD
  A[«Assistente» nella barra del titolo] --> B[Chat vuota con tre suggerimenti]
  B -->|clic su un suggerimento: la domanda va nel campo| B2[Domanda pronta]
  B2 -->|«Invia» o Invio| C
  B -->|scrive e Invio| C[«Sto leggendo i messaggi pertinenti…»]
  C --> D[Risposta con «Fonti»]
  D -->|una fonte: email o allegato| E[Scheda accanto a «Chat» con il messaggio]
  E -->|da un allegato: «Email di origine»| E2[Il messaggio in un’altra scheda]
  D -->|una riunione tra le fonti| F[Riunioni, con quella riunione aperta]
  D -->|nuova domanda| C
  C -->|assistente non configurato o non raggiungibile| G[Errore nella conversazione, con «Riprova»]`,
    steps: [
      {
        user: 'Fa clic su «Assistente» nella barra del titolo',
        see: 'La chat è vuota: «Che cosa vuoi trovare?», tre domande suggerite e il campo per scrivere.',
        shot: 'chat-vuota',
        settle: 700,
        run: async (page) => {
          await place(page, 'Assistente').click();
          await page.getByRole('textbox', { name: 'Messaggio' }).waitFor();
        },
      },
      {
        user: 'Fa clic sul suggerimento «Quali fatture ho ricevuto?»',
        see: 'Il suggerimento scrive la domanda nel campo, senza inviarla: si può ancora cambiare. «Invia» si accende.',
        shot: 'domanda-pronta',
        run: async (page) => {
          await page.getByRole('button', { name: 'Quali fatture ho ricevuto?' }).click();
          await page.getByRole('main', { name: 'Assistente' }).getByRole('button', { name: 'Invia', exact: true, disabled: false }).waitFor();
        },
      },
      {
        user: 'Preme «Invia»',
        see: 'La domanda entra nella conversazione. In questa anteprima la richiesta fallisce. Compare «Riprova».',
        shot: 'risposta-non-riuscita',
        settle: 1200,
        run: async (page) => {
          await page.getByRole('main', { name: 'Assistente' }).getByRole('button', { name: 'Invia', exact: true }).click();
          await page.getByRole('button', { name: 'Riprova' }).waitFor();
        },
      },
    ],
    variants: [
      'Per una risposta vera controlla la configurazione in Impostazioni → Assistente e la disponibilità del servizio di calcolo.',
      'La conversazione resta mentre si visitano le altre pagine; riparte da capo se cambia il server o l’elenco degli account.',
      'Una fonte aperta è una scheda con oggetto, mittente, data, testo e allegati del messaggio; un allegato aperto ha «Email di origine».',
      '«Fonti» separa i messaggi trovati da quelli della stessa conversazione e da quelli che l’assistente non ha letto, per limiti di spazio o perché non si sono potuti scaricare.',
    ],
    native: ['Il comando `ask_assistant` non esiste nell’anteprima: una risposta vera, con le fonti, si vede solo nell’app installata con un assistente configurato.'],
    sources: ['desktop/src/components/Assistant.tsx', 'desktop/src/components/AssistantResult.tsx', 'desktop/src/lib/assistant-server.ts'],
  },
  {
    id: 'attivita-cronologia',
    title: 'Vedere che cosa ha fatto Qamille',
    category: 'Attività',
    page: 'Attività',
    summary: 'Apre il pannello delle attività nella barra laterale e la cronologia completa, e la filtra.',
    goal: 'La cronologia raccoglie azioni sulla posta, sincronizzazioni, indicizzazione ed errori. Il pannello mostra i lavori in corso e quelli recenti. Nella pagina puoi filtrarli e caricarne altri. Un numero accanto alla voce segnala errori non ancora visti.',
    diagram: `
flowchart TD
  A[Barra laterale → «Cronologia delle attività»] --> B[Pannello: In corso, Recenti]
  B -->|clic su un’attività con destinazione| C[Il posto a cui si riferisce]
  B -->|«Vedi tutta l’attività»| D[Pagina «Attività»]
  D -->|Tutto / Azioni / Eventi / Errori| E[Elenco filtrato]
  D -->|«Carica altri»| F[Attività più vecchie]
  E -->|nessuna| G[«Niente in questa categoria.»]`,
    steps: [
      {
        user: 'Fa clic su «Cronologia delle attività» nella barra laterale',
        see: 'In fondo alla barra laterale si apre il pannello «Attività»: ciò che è in corso, quando c’è, e sotto «Recenti» le ultime cose finite, con l’ora. Aprendolo, gli errori risultano visti e il numero accanto alla voce sparisce.',
        shot: 'pannello',
        settle: 600,
        run: async (page) => {
          await page.locator('[data-activity=toggle]').click();
          await page.locator('#activity-panel').waitFor();
        },
      },
      {
        user: 'Preme «Vedi tutta l’attività»',
        see: 'La pagina «Attività» elenca tutta la cronologia per giorno, dal più recente, con il filtro per tipo (Tutto, Azioni, Eventi, Errori).',
        shot: 'pagina',
        settle: 700,
        run: async (page) => {
          await page.getByRole('button', { name: 'Vedi tutta l’attività' }).click();
          await page.getByRole('group', { name: 'Filtra l’attività' }).waitFor();
        },
      },
      {
        user: 'Sceglie il filtro «Errori»',
        see: 'Resta un errore delle 06:30 per Work. Sotto «Invio non riuscito» si legge «Operazione non riuscita (Server unreachable).».',
        shot: 'errori',
        settle: 600,
        run: async (page) => {
          await page.getByRole('group', { name: 'Filtra l’attività' }).getByRole('button', { name: 'Errori' }).click();
          await page.locator('[data-activity-seq]').filter({ hasText: 'Invio non riuscito' }).filter({ hasText: 'Server unreachable' }).waitFor();
        },
      },
    ],
    variants: [
      'Menu utente in fondo alla barra laterale → «Cronologia delle attività» porta nello stesso posto. Palette dei comandi: «Attività».',
      'Con la barra laterale ridotta o a cassetto non c’è il pannello: la voce apre direttamente la pagina.',
      'Un’attività ferma da minuti lo dice: «Nessun aggiornamento da alcuni minuti».',
      'Le azioni ancora annullabili stanno nell’avviso in basso, non qui: vedi [Completare, archiviare o cestinare](posta-completare-archiviare.md).',
    ],
    sources: ['desktop/src/components/ActivityCenter.tsx', 'desktop/src/components/ActivityPage.tsx', 'desktop/src/lib/activity.ts', 'desktop/src/lib/activity-center.ts', 'desktop/src/lib/activity-log.ts'],
  },
];

// What the steps call: the flow's page prints the ones it uses before its steps.
export const helpers = { place, meetings };
