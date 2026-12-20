<!-- Pagina generata da docs/ux-flows/agente: si cambia la definizione del flusso, non questo file. -->

# Selezionare anche i messaggi in un gruppo chiuso

| | |
|---|---|
| Categoria | Posta: leggere e organizzare |
| Pagina | Da fare |
| Id | `posta-selezione-gruppi` |
| Riproduzione su una macchina autorizzata | `node docs/ux-flows/agente/run.mjs posta-selezione-gruppi` |

Il totale comprende anche le righe nascoste. Aprire il gruppo cambia la parte nascosta del conteggio e conserva le spunte.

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
flowchart LR
  A[Da fare] --> B[Chiudi Un giorno] --> C[Seleziona tutti] --> D[Apri Un giorno] --> E[Togli le spunte]
```

## Passi

### 1. Con «Q4 proposal» in scadenza e «Dinner» messo da parte senza data, apre «Da fare» e chiude «Un giorno».

Resta visibile solo la riga con la scadenza.

Per un agente

```js
await (async (page) => {
          await page.evaluate(() => window.__previewEdit(5, { set_aside: true }));
          await page.getByRole('navigation', { name: 'Barra laterale' }).getByRole('button', { name: /^Da fare/ }).click();
          await row(page, 'Dinner on Saturday?').waitFor();
          await page.getByRole('button', { name: /Un giorno/ }).click();
          await row(page, 'Dinner on Saturday?').waitFor({ state: 'hidden' });
          await row(page, 'Q4 proposal').waitFor();
        })(page);
await finish(page, false, 300);
```

### 2. Attiva «Seleziona messaggi» e «Seleziona i messaggi caricati».

La barra indica due selezionati di cui uno in gruppi chiusi.

Per un agente

```js
await (async (page) => {
          await page.getByRole('button', { name: 'Seleziona messaggi' }).click();
          await page.getByText('Seleziona i messaggi caricati', { exact: true }).click();
          await page.getByRole('status').filter({ hasText: /2 selezionati.*1 in gruppi chiusi/ }).waitFor();
        })(page);
await finish(page, false, 300);
```

### 3. Riapre il gruppo e toglie la spunta generale.

Entrambe le righe sono spuntate e il conteggio nascosto sparisce. Tolta la spunta, la selezione è vuota.

Per un agente

```js
await (async (page) => {
          await page.getByRole('button', { name: /Un giorno/ }).click();
          await page.locator('.mail-row input:checked').nth(1).waitFor({ state: 'attached' });
          await page.getByText(/in gruppi chiusi/).waitFor({ state: 'hidden' });
          await page.getByText('Seleziona i messaggi caricati', { exact: true }).click();
          await page.getByRole('status').filter({ hasText: '0 selezionati' }).waitFor();
        })(page);
await finish(page, false, 300);
```

Alla fine del flusso chiudi il contesto con `await context.close()`.

## Varianti e casi limite

- Ripetere chiudendo entrambi i gruppi, poi cambiare cartella. Nessuna spunta deve passare nella cartella di arrivo.

## Codice

- [`desktop/src/components/MailList.tsx`](../../../desktop/src/components/MailList.tsx)
- [`desktop/src/lib/groups.ts`](../../../desktop/src/lib/groups.ts)
