<!-- Pagina generata da docs/ux-flows/agente: si cambia la definizione del flusso, non questo file. -->

# Leggere un messaggio

| | |
|---|---|
| Categoria | Posta: leggere e organizzare |
| Pagina | Posta in arrivo |
| Id | `posta-leggere` |
| Riproduzione su una macchina autorizzata | `node docs/ux-flows/agente/run.mjs posta-leggere` |

Un clic su una riga apre il messaggio nel pannello di lettura e lo segna come letto. Dal pannello si vedono i dettagli, si copiano oggetto e indirizzi e si passa al messaggio precedente o successivo senza tornare all’elenco.

## Punto di partenza

L’anteprima appena aperta: Posta in arrivo, con i dati di esempio.

Con Chromium già aperto come `browser` ([guida](../riprodurre.md)), esegui questi blocchi in ordine nello stesso modulo. Ogni passo usa lo stato lasciato dal precedente.

```js
const context = await browser.newContext({
  "viewport": {
    "width": 1280,
    "height": 800
  },
  "deviceScaleFactor": 1,
  "locale": "it-IT",
  "timezoneId": "Europe/Rome",
  "colorScheme": "light",
  "reducedMotion": "reduce"
});
const page = await context.newPage();
const prepare = async function prepare(page, url, start, init, initArg, ready) {
  page.setDefaultTimeout(8000);
  await page.clock.install({ time: new Date(start) });
  if (init) await page.addInitScript(init, initArg);
  const response = await page.goto(url);
  if (!response?.ok()) throw new Error('Preview HTTP ' + response?.status());
  if (ready) {
    await page.locator('.app-shell').waitFor({ timeout: 20000 });
    await page.locator('.message-title').filter({ hasText: 'Q4 proposal' }).waitFor({ timeout: 20000 });
  }
  await page.waitForFunction(() => Array.isArray(window.__previewCalls));
};
const finish = async function finish(page, keepPointer, settle) {
  if (!keepPointer) await page.mouse.move(0, 0);
  if (settle) await page.waitForTimeout(settle);
};
const init = undefined;
const initArg = undefined;
await prepare(page, process.env.QAMILLE_PREVIEW_URL || 'http://127.0.0.1:1420', '2026-11-03T09:30:00+01:00', init, initArg, true);
const row = (page, subject) => page.locator('.mail-row', { hasText: subject }).locator('[data-slot=item-row-button]');
const more = (page) => page.getByRole('button', { name: 'Altre azioni sul messaggio' });
```

## Mappa del flusso

```mermaid
flowchart TD
  A[Elenco] -->|clic su una riga, o freccia giù| B[Messaggio aperto e letto]
  B -->|«Altre azioni sul messaggio» → «Dettagli del messaggio»| C[Riga dei dettagli: casella, cartella, data, categoria]
  C -->|«Chiudi dettagli»| B
  B -->|«Copia» accanto a oggetto o indirizzo| D[Negli appunti, con conferma]
  B -->|«Messaggio successivo» / «precedente»| B
```

## Passi

### 1. Fa clic sulla riga «Design review moved to 3 pm»

Il messaggio si apre a destra; la riga perde il pallino del non letto e il conteggio di Posta in arrivo scende.

![Fa clic sulla riga «Design review moved to 3 pm»](../screenshot/posta-leggere/01-messaggio-aperto.png)

Per un agente

```js
await (async (page) => {
          await row(page, 'Design review moved to 3 pm').click();
          await page.getByRole('heading', { name: 'Design review moved to 3 pm', level: 2 }).waitFor();
        })(page);
await finish(page, false, 300);
```

### 2. Apre «Altre azioni sul messaggio»

Il menu raccoglie dettagli, posticipi, stampa, esportazione e cestino.

![Apre «Altre azioni sul messaggio»](../screenshot/posta-leggere/02-altre-azioni.png)

Per un agente

```js
await (async (page) => {
          await more(page).click();
          await page.getByRole('menu', { name: 'Altre azioni sul messaggio' }).waitFor();
        })(page);
await finish(page, false, 300);
```

### 3. Sceglie «Dettagli del messaggio»

Sotto gli indirizzi compare una riga con casella, cartella, data completa e categoria, e il pulsante «Aggiungi ai contatti».

![Sceglie «Dettagli del messaggio»](../screenshot/posta-leggere/03-dettagli.png)

Per un agente

```js
await (async (page) => {
          await page.getByRole('menuitem', { name: 'Dettagli del messaggio' }).click();
          await page.getByRole('button', { name: 'Chiudi dettagli' }).waitFor();
        })(page);
await finish(page, false, 300);
```

### 4. Preme «Messaggio successivo»

Il pannello passa al messaggio seguente dell’elenco; il contatore «n di m» avanza e la riga selezionata segue.

![Preme «Messaggio successivo»](../screenshot/posta-leggere/04-successivo.png)

Per un agente

```js
await (async (page) => {
          await page.getByRole('button', { name: 'Messaggio successivo' }).click();
          await page.getByRole('heading', { name: 'Dinner on Saturday?', level: 2 }).waitFor();
        })(page);
await finish(page, false, 300);
```

Alla fine del flusso chiudi il contesto con `await context.close()`.

## Varianti e casi limite

- Tastiera: freccia su e freccia giù passano da un messaggio all’altro quando il fuoco è nell’elenco o nel pannello.
- «Copia l’oggetto» e «Copia <indirizzo>» scrivono negli appunti e lo confermano accanto al pulsante.
- Le immagini remote aspettano «Carica immagini», che vale per quel messaggio finché resta aperto. Con «Blocca immagini remote» spento si caricano all’apertura. Quelle contenute nel messaggio compaiono al loro posto un momento dopo il testo.
- Un messaggio la cui impaginazione bloccherebbe la finestra si legge come testo, sotto la nota «Solo il testo».
- Senza rete un messaggio che non è ancora su questo computer non si può leggere: al suo posto il pannello dice «Connettiti per leggere il messaggio», con «Riprova». La sua riga resta selezionata e non letta, e le frecce ripartono da lì. I messaggi già scaricati, per esempio con «Tieni tutta la posta offline», si aprono con la loro grafica e le immagini che contengono. Un altro errore di lettura si legge nello stesso posto.
- A finestra stretta l’elenco e il pannello non stanno affiancati: il messaggio prende tutta la pagina e «Torna ai messaggi» riporta all’elenco.

## Codice

- [`desktop/src/components/Reader.tsx`](../../../desktop/src/components/Reader.tsx)
- [`desktop/src/components/MessageHtml.tsx`](../../../desktop/src/components/MessageHtml.tsx)
- [`desktop/src/App.tsx`](../../../desktop/src/App.tsx)
