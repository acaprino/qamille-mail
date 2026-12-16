<!-- Pagina generata da docs/ux-flows/agente: si cambia la definizione del flusso, non questo file. -->

# Completare una ricerca sul server

| | |
|---|---|
| Categoria | Posta: cercare |
| Pagina | Posta |
| Id | `cerca-risultati-parziali` |
| Riproduzione su una macchina autorizzata | `node docs/ux-flows/agente/run.mjs cerca-risultati-parziali` |

Quando compare «Parziali», controlla quanta posta è stata esaminata prima di concludere che un messaggio manca.

## Punto di partenza

L’anteprima simula 70 messaggi remoti. La prima richiesta ne restituisce 50.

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
const init = (data) => { window.__previewRemote = data; };
const initArg = {"total":70};
await prepare(page, process.env.QAMILLE_PREVIEW_URL || 'http://127.0.0.1:1420', '2026-11-03T09:30:00+01:00', init, initArg, true);
const field = (page) => page.getByRole('searchbox', { name: 'Cerca email' });
const panel = (page) => page.locator('#search-filters-popover');
```

## Mappa del flusso

```mermaid
flowchart TD
  A[«Parziali»] -->|«Cerca sul server»| B[50 di 70]
  B -->|«Altri risultati dal server»| C[70 di 70]
```

## Passi

### 1. Cerca «fattura», preme Invio e apre «Parziali»

Il riquadro spiega la copertura e offre «Cerca sul server».

_Immagine da aggiornare alla prossima acquisizione._

Per un agente

```js
await (async (page) => {
          await field(page).fill('fattura');
          await field(page).press('Enter');
          await page.getByRole('button', { name: 'Risultati parziali', exact: true }).click();
          await page.getByRole('button', { name: 'Cerca sul server' }).waitFor();
        })(page);
await finish(page, false, 300);
```

### 2. Preme «Cerca sul server»

Il riquadro indica 50 di 70. Il pulsante propone di caricare gli altri risultati.

_Immagine da aggiornare alla prossima acquisizione._

Per un agente

```js
await (async (page) => {
          await page.getByRole('button', { name: 'Cerca sul server' }).click();
          await page.locator('[data-search-coverage]').filter({ hasText: '50 di 70' }).waitFor();
        })(page);
await finish(page, false, 300);
```

### 3. Preme «Altri risultati dal server»

Il totale sale a 70 di 70 e il pulsante scompare.

_Immagine da aggiornare alla prossima acquisizione._

Per un agente

```js
await (async (page) => {
          const more = page.getByRole('button', { name: 'Altri risultati dal server' });
          await more.click();
          await page.locator('[data-search-coverage]').filter({ hasText: '70 di 70' }).waitFor();
          await more.waitFor({ state: 'hidden' });
        })(page);
await finish(page, false, 300);
```

Alla fine del flusso chiudi il contesto con `await context.close()`.

## Codice

- [`desktop/src/components/SearchBar.tsx`](../../../desktop/src/components/SearchBar.tsx)
- [`desktop/src/components/SearchFilters.tsx`](../../../desktop/src/components/SearchFilters.tsx)
- [`desktop/src/lib/search.ts`](../../../desktop/src/lib/search.ts)
- [`desktop/src/App.tsx`](../../../desktop/src/App.tsx)
- [`docs/ricerca-email-specifica.md`](../../../docs/ricerca-email-specifica.md)
- [`desktop/tests/remote-search.mjs`](../../../desktop/tests/remote-search.mjs)
- [`desktop/src/lib/preview.ts`](../../../desktop/src/lib/preview.ts)
