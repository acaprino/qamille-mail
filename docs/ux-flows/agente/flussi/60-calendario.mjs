// Calendar: the views and the events.
const category = 'Calendario';
const place = (page, name) => page.getByRole('navigation', { name: 'Navigazione principale' }).getByRole('button', { name });
const calendar = async (page) => {
  await place(page, 'Calendario').click();
  await page.getByRole('group', { name: 'Vista del calendario' }).waitFor();
};
const sources = ['desktop/src/components/Calendar.tsx', 'desktop/src/lib/calendar.ts', 'desktop/src/lib/calendar-edit.ts', 'desktop/src/lib/calendar-schedule.ts', 'desktop/tests/calendar-flow.mjs'];

export default [
  {
    id: 'calendario-viste',
    title: 'Sfogliare il calendario',
    category,
    page: 'Calendario',
    summary: 'Passa dalla settimana al mese e al giorno, poi apre la settimana successiva.',
    goal: 'Il calendario si apre sulla settimana in corso. Tre viste (Mese, Settimana, Giorno), le frecce per il periodo precedente e successivo, «Oggi» per tornare. La barra laterale elenca i calendari, uno per riga: un clic li mostra o li nasconde.',
    diagram: `
flowchart TD
  A[«Calendario» nella barra del titolo] --> B[Settimana in corso]
  B -->|«Mese»| C[Mese]
  B -->|«Giorno»| D[Giorno]
  C -->|clic sul numero di un giorno| D
  B -->|frecce| E[Giorno, settimana o mese vicino]
  E -->|«Oggi»| B
  B -->|clic su un calendario nella barra laterale| F[Calendario nascosto o mostrato]`,
    steps: [
      {
        user: 'Fa clic su «Calendario» nella barra del titolo',
        see: 'La settimana in corso, con il giorno di oggi evidenziato e la linea dell’ora. La barra laterale passa dalle cartelle ai calendari.',
        shot: 'settimana',
        settle: 700,
        run: async (page) => {
          await calendar(page);
        },
      },
      {
        user: 'Sceglie «Mese»',
        see: 'La griglia del mese, con gli eventi di ogni giorno.',
        shot: 'mese',
        settle: 500,
        run: async (page) => {
          await page.getByRole('group', { name: 'Vista del calendario' }).getByRole('button', { name: 'Mese' }).click();
        },
      },
      {
        user: 'Sceglie «Giorno»',
        see: 'Un solo giorno, ora per ora.',
        shot: 'giorno',
        settle: 500,
        run: async (page) => {
          await page.getByRole('group', { name: 'Vista del calendario' }).getByRole('button', { name: 'Giorno' }).click();
        },
      },
      {
        user: 'Torna a «Settimana» e preme «Settimana successiva»',
        see: 'Il titolo mostra la settimana dal 9 al 15 novembre 2026. Per tornare alla settimana in corso c’è «Oggi».',
        shot: 'settimana-dopo',
        settle: 500,
        run: async (page) => {
          await page.getByRole('group', { name: 'Vista del calendario' }).getByRole('button', { name: 'Settimana' }).click();
          await page.getByRole('button', { name: 'Settimana successiva' }).click();
          await page.getByText(/0?9[–-]15 nov 2026/).waitFor();
        },
      },
    ],
    variants: [
      'Palette dei comandi: «Calendario».',
      'Con un account Google collegato la barra laterale elenca anche i suoi calendari, raggruppati per account, e in testa al calendario c’è «Sincronizza i calendari visibili» con l’ora dell’ultimo aggiornamento.',
      'Un account Google senza il permesso per il calendario mostra «Collega Google Calendar»: il consenso si dà nella finestra del browser.',
      'Quando il permesso scade, la riga dell’account dice «Ricollega Google Calendar» e il calendario mostra gli appuntamenti dell’ultima sincronizzazione, in sola lettura, sotto l’avviso «Manca l’accesso a Google Calendar».',
      'I calendari in sola lettura portano l’etichetta «Sola lettura» e i loro eventi non si modificano.',
      'Un invito che non hai accettato porta un segno accanto al titolo: una clessidra se non hai risposto, un punto di domanda per «Forse», una croce e il titolo barrato se hai rifiutato. Le parole «Da confermare», «Forse» o «Rifiutato» si leggono dove c’è spazio e passando sul titolo.',
    ],
    sources,
  },
  {
    id: 'calendario-evento',
    title: 'Creare, riaprire ed eliminare un evento',
    category,
    page: 'Calendario',
    summary: 'Crea un evento locale, lo riapre subito, annulla, modifica il luogo e lo elimina.',
    goal: 'Un evento si crea da «Nuovo evento» o con un clic su una casella della griglia. Il modulo si apre in un pannello a destra, con il calendario ancora visibile dietro e l’evento già disegnato al suo posto.',
    diagram: `
flowchart TD
  A[Calendario] -->|«Nuovo evento», o clic su un’ora| B[Pannello «Nuovo evento»]
  B -->|scrive titolo, data, ora, luogo, invitati| C{«Salva»}
  C -->|titolo mancante o fine prima dell’inizio| B
  C -->|ok| D[Evento nella griglia, «Evento salvato»]
  D -->|clic sull’evento| E[Pannello «Modifica evento»]
  E -->|«Salva»| D
  E -->|«Elimina»| F[Conferma: non si può annullare]
  F -->|«Elimina»| G[«Evento eliminato»]
  B -->|con modifiche, «Scarta modifiche»| H[Pannello chiuso, modifiche perse]`,
    steps: [
      {
        user: 'Apre il Calendario e preme «Nuovo evento»',
        see: 'A destra si apre il pannello «Nuovo evento»; nella griglia compare già un segnaposto alla prossima mezz’ora di oggi (qui le 10:00, accanto a «Partnership kickoff»).',
        shot: 'nuovo-evento',
        settle: 700,
        run: async (page) => {
          await calendar(page);
          await page.getByRole('button', { name: 'Nuovo evento', exact: true }).click();
          await page.getByRole('dialog', { name: 'Nuovo evento' }).waitFor();
        },
      },
      {
        user: 'Scrive il titolo e il luogo',
        see: 'Il segnaposto nella griglia prende il titolo mentre lo si scrive.',
        shot: 'modulo-compilato',
        run: async (page) => {
          const form = page.getByRole('dialog', { name: 'Nuovo evento' });
          await form.getByPlaceholder('Aggiungi un titolo').fill('Revisione del budget');
          await form.getByPlaceholder('Aggiungi un luogo').fill('Sala piccola');
        },
      },
      {
        user: 'Preme «Salva»',
        see: 'Il pannello si chiude, l’evento resta nella griglia e un avviso conferma «Evento salvato».',
        shot: 'evento-salvato',
        run: async (page) => {
          await page.getByRole('dialog', { name: 'Nuovo evento' }).getByRole('button', { name: 'Salva' }).click();
          await page.getByRole('button', { name: /^Revisione del budget/ }).waitFor();
          await page.getByText('Evento salvato', { exact: true }).waitFor();
        },
      },
      {
        user: 'Riapre subito l’evento, preme «Annulla», riapre e cambia il luogo in «Sala grande». Salva e riapre ancora.',
        see: '«Annulla», «Salva» ed «Elimina» rispondono senza attendere la scadenza dell’avviso. Il luogo aggiornato compare alla riapertura.',
        shot: 'modifica-evento',
        settle: 700,
        run: async (page) => {
          const event = page.getByRole('button', { name: /^Revisione del budget/ });
          const edit = page.getByRole('dialog', { name: 'Modifica evento' });
          const saved = page.getByText('Evento salvato', { exact: true });
          await event.click();
          await saved.waitFor({ state: 'hidden', timeout: 2000 });
          await edit.getByRole('button', { name: 'Annulla', exact: true }).click({ timeout: 2000 });
          await edit.waitFor({ state: 'hidden' });
          await event.click();
          await edit.getByPlaceholder('Aggiungi un luogo').fill('Sala grande');
          await edit.getByRole('button', { name: 'Salva', exact: true }).click({ timeout: 2000 });
          await saved.waitFor();
          await event.click();
          await saved.waitFor({ state: 'hidden', timeout: 2000 });
          if (await edit.getByPlaceholder('Aggiungi un luogo').inputValue() !== 'Sala grande') throw new Error('Il luogo modificato è andato perso');
        },
      },
      {
        user: 'Preme subito «Elimina»',
        see: 'Una domanda di conferma avverte che l’eliminazione non si può annullare.',
        shot: 'conferma-eliminazione',
        run: async (page) => {
          await page.getByRole('dialog', { name: 'Modifica evento' }).getByRole('button', { name: 'Elimina' }).click({ timeout: 2000 });
          await page.getByText('Non si può annullare').waitFor();
        },
      },
      {
        user: 'Conferma con «Elimina»',
        see: 'L’evento sparisce dalla griglia; un avviso conferma «Evento eliminato».',
        shot: 'evento-eliminato',
        run: async (page) => {
          await page.getByRole('dialog', { name: /^Eliminare/ }).getByRole('button', { name: 'Elimina' }).click();
          await page.getByRole('button', { name: /^Revisione del budget/ }).waitFor({ state: 'hidden' });
          await page.getByText('Evento eliminato', { exact: true }).waitFor();
        },
      },
    ],
    variants: [
      'Un clic su un’ora della griglia apre il pannello con data e ora già impostate. Per cambiare un evento, aprilo, modifica un campo e premi «Salva».',
      'Su un calendario Google, «Ripeti» crea una serie. Questo campo manca nel calendario locale. Modificando o eliminando un evento di una serie il pannello chiede a che cosa applicare: «Solo questo evento», «Questo e i successivi», «Tutta la serie».',
      '«Invitati» accetta indirizzi separati da virgole, punti e virgola o spazi. Il calendario locale li conserva senza spedire inviti, e il pannello lo dice. Su Google, con invitati presenti o già elencati nell’evento, «Avvisa» sceglie a chi mandare gli aggiornamenti.',
      'Su Google si può scegliere «Aggiungi videochiamata Google Meet» se manca il collegamento. In locale il link si scrive in «Meeting». Riaprendo un evento con collegamento si trova «Partecipa». Solo nell’app installata c’è anche «Partecipa e registra».',
      'Con modifiche non salvate «Annulla» diventa «Scarta modifiche», che chiude senza chiedere; la X (o Esc) nasconde il pannello e tiene la bozza, e «Nuovo evento» diventa «Riprendi la bozza».',
      'La fine prima dell’inizio blocca «Salva» con «La fine deve essere dopo l’inizio».',
    ],
    sources,
  },
];

// What the steps call: the flow's page prints the ones it uses before its steps.
export const helpers = { place, calendar };
