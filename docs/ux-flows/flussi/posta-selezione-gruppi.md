<!-- Pagina generata da docs/ux-flows/agente: si cambia la definizione del flusso, non questo file. -->

# Controllare la selezione nei gruppi chiusi

| | |
|---|---|
| Categoria | Posta: leggere e organizzare |
| Pagina | Posta in arrivo |
| Id | `posta-selezione-gruppi` |
| Riproduzione su una macchina autorizzata | `node docs/ux-flows/agente/run.mjs posta-selezione-gruppi` |

Una selezione può includere messaggi che non vedi. Prima di archiviarli o cestinarli controlla il totale.

## Punto di partenza

Posta in arrivo nella vista Intelligente dei dati di esempio, con Notifiche e Newsletter chiusi.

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
  A[Vista Intelligente] -->|«Seleziona messaggi»| B[Caselle di selezione]
  B -->|«Seleziona i messaggi caricati»| C[Totale e righe nei gruppi chiusi]
  C -->|«Annulla selezione»| A
```

## Passi

### 1. Preme «Seleziona messaggi» e spunta «Seleziona i messaggi caricati»

Il totale comprende anche le righe nei gruppi chiusi. La barra indica quante sono.

_Immagine da aggiornare alla prossima acquisizione._

Per un agente

```js
await (async (page) => {
          await page.getByRole('button', { name: 'Seleziona messaggi', exact: true }).click();
          await page.getByRole('checkbox', { name: 'Seleziona i messaggi caricati' }).press('Space');
          await page.getByRole('status').filter({ hasText: /[1-9]\d* in gruppi chiusi/ }).waitFor();
        })(page);
await finish(page, false, 300);
```

### 2. Preme «Annulla selezione»

La barra di selezione si chiude. I messaggi restano nella cartella.

_Immagine da aggiornare alla prossima acquisizione._

Per un agente

```js
await (async (page) => {
          await page.getByRole('button', { name: 'Annulla selezione' }).click();
          await page.getByRole('toolbar', { name: 'Azioni sui messaggi selezionati' }).waitFor({ state: 'hidden' });
          await row(page, 'Dinner on Saturday?').waitFor();
        })(page);
await finish(page, false, 300);
```

Alla fine del flusso chiudi il contesto con `await context.close()`.

## Codice

- [`desktop/src/components/MailList.tsx`](../../../desktop/src/components/MailList.tsx)
- [`desktop/tests/mail-export.mjs`](../../../desktop/tests/mail-export.mjs)
