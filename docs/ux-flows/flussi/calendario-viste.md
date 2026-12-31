<!-- Pagina generata da docs/ux-flows/agente: si cambia la definizione del flusso, non questo file. -->

# Sfogliare il calendario

| | |
|---|---|
| Categoria | Calendario |
| Pagina | Calendario |
| Id | `calendario-viste` |
| Riproduzione su una macchina autorizzata | `node docs/ux-flows/agente/run.mjs calendario-viste` |

Il calendario si apre sulla settimana in corso. Tre viste (Mese, Settimana, Giorno), le frecce per il periodo precedente e successivo, «Oggi» per tornare. La barra laterale elenca i calendari, uno per riga: un clic li mostra o li nasconde.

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
const place = (page, name) => page.getByRole('navigation', { name: 'Navigazione principale' }).getByRole('button', { name });
const calendar = async (page) => {
  await place(page, 'Calendario').click();
  await page.getByRole('group', { name: 'Vista del calendario' }).waitFor();
};
```

## Mappa del flusso

```mermaid
flowchart TD
  A[«Calendario» nella barra del titolo] --> B[Settimana in corso]
  B -->|«Mese»| C[Mese]
  B -->|«Giorno»| D[Giorno]
  C -->|clic sul numero di un giorno| D
  B -->|frecce| E[Giorno, settimana o mese vicino]
  E -->|«Oggi»| B
  B -->|clic su un calendario nella barra laterale| F[Calendario nascosto o mostrato]
```

## Passi

### 1. Fa clic su «Calendario» nella barra del titolo

La settimana in corso, con il giorno di oggi evidenziato e la linea dell’ora. La barra laterale passa dalle cartelle ai calendari.

![Fa clic su «Calendario» nella barra del titolo](../screenshot/calendario-viste/01-settimana.png)

Per un agente

```js
await (async (page) => {
          await calendar(page);
        })(page);
await finish(page, false, 700);
```

### 2. Sceglie «Mese»

La griglia del mese, con gli eventi di ogni giorno.

![Sceglie «Mese»](../screenshot/calendario-viste/02-mese.png)

Per un agente

```js
await (async (page) => {
          await page.getByRole('group', { name: 'Vista del calendario' }).getByRole('button', { name: 'Mese' }).click();
        })(page);
await finish(page, false, 500);
```

### 3. Sceglie «Giorno»

Un solo giorno, ora per ora.

![Sceglie «Giorno»](../screenshot/calendario-viste/03-giorno.png)

Per un agente

```js
await (async (page) => {
          await page.getByRole('group', { name: 'Vista del calendario' }).getByRole('button', { name: 'Giorno' }).click();
        })(page);
await finish(page, false, 500);
```

### 4. Torna a «Settimana» e preme «Settimana successiva»

Il titolo mostra la settimana dal 9 al 15 novembre 2026. Per tornare alla settimana in corso c’è «Oggi».

![Torna a «Settimana» e preme «Settimana successiva»](../screenshot/calendario-viste/04-settimana-dopo.png)

Per un agente

```js
await (async (page) => {
          await page.getByRole('group', { name: 'Vista del calendario' }).getByRole('button', { name: 'Settimana' }).click();
          await page.getByRole('button', { name: 'Settimana successiva' }).click();
          await page.getByText(/0?9[–-]15 nov 2026/).waitFor();
        })(page);
await finish(page, false, 500);
```

Alla fine del flusso chiudi il contesto con `await context.close()`.

## Varianti e casi limite

- Palette dei comandi: «Calendario».
- Con un account Google collegato la barra laterale elenca anche i suoi calendari, raggruppati per account, e in testa al calendario c’è «Sincronizza i calendari visibili» con l’ora dell’ultimo aggiornamento.
- Un account Google senza il permesso per il calendario mostra «Collega Google Calendar»: il consenso si dà nella finestra del browser.
- Quando il permesso scade, la riga dell’account dice «Ricollega Google Calendar» e il calendario mostra gli appuntamenti dell’ultima sincronizzazione, in sola lettura, sotto l’avviso «Manca l’accesso a Google Calendar».
- I calendari in sola lettura portano l’etichetta «Sola lettura» e i loro eventi non si modificano.
- Un invito che non hai accettato porta un segno accanto al titolo: una clessidra se non hai risposto, un punto di domanda per «Forse», una croce e il titolo barrato se hai rifiutato. Le parole «Da confermare», «Forse» o «Rifiutato» si leggono dove c’è spazio e passando sul titolo.

## Codice

- [`desktop/src/components/Calendar.tsx`](../../../desktop/src/components/Calendar.tsx)
- [`desktop/src/lib/calendar.ts`](../../../desktop/src/lib/calendar.ts)
- [`desktop/src/lib/calendar-edit.ts`](../../../desktop/src/lib/calendar-edit.ts)
- [`desktop/src/lib/calendar-schedule.ts`](../../../desktop/src/lib/calendar-schedule.ts)
- [`desktop/tests/calendar-flow.mjs`](../../../desktop/tests/calendar-flow.mjs)
