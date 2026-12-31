<!-- Pagina generata da docs/ux-flows/agente: si cambia la definizione del flusso, non questo file. -->

# Impostazioni: colori e densità

| | |
|---|---|
| Categoria | Impostazioni |
| Pagina | Impostazioni › Colori e densità |
| Id | `impostazioni-colori` |
| Riproduzione su una macchina autorizzata | `node docs/ux-flows/agente/run.mjs impostazioni-colori` |

L’aspetto è di Sigrid; di Qamille si scelgono l’accento, il tono dei colori, la densità e il movimento. Ogni scelta si applica subito a tutta l’app, senza salvare.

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
const sidebar = (page) => page.locator('[data-slot="sidebar"]');
const settings = async (page, section) => {
  await sidebar(page).getByRole('button', { name: 'Impostazioni' }).click();
  await page.getByRole('heading', { name: 'Impostazioni', level: 1 }).waitFor();
  if (section) await sidebar(page).getByRole('button', { name: section, exact: true }).click();
};
const main = (page) => page.getByRole('main', { name: 'Impostazioni' });
```

## Mappa del flusso

```mermaid
flowchart TD
  A[Impostazioni → «Colori e densità»] --> B[Colore di accento: 18 colori]
  A --> C[Tono: Tenue, Equilibrato, Vivace]
  A --> D[Densità: Compatta, Normale, Ampia]
  A --> G[Movimento]
  B --> E[Tutta l’interfaccia cambia subito]
  C --> E
  D --> E
  G --> E
  B -->|«Blu oceano di Qamille»| F[Torna all’accento predefinito]
```

## Passi

### 1. Apre Impostazioni → «Colori e densità»

Quattro gruppi di scelte: Colore di accento, Tono, Densità e Movimento. Il pulsante «Blu oceano di Qamille» è spento finché l’accento è quello predefinito.

![Apre Impostazioni → «Colori e densità»](../screenshot/impostazioni-colori/01-colori.png)

Per un agente

```js
await (async (page) => {
          await settings(page, 'Colori e densità');
          await main(page).getByRole('radiogroup', { name: 'Colore di accento' }).waitFor();
        })(page);
await finish(page, false, 600);
```

### 2. Sceglie l’accento «Smeraldo»

Pulsanti, voce attiva della barra laterale e tinte delle superfici passano subito al nuovo colore.

![Sceglie l’accento «Smeraldo»](../screenshot/impostazioni-colori/02-accento.png)

Per un agente

```js
await (async (page) => {
          // Sigrid's radio: the <input> is visually hidden, the click goes on its <label>.
          await main(page).getByRole('radiogroup', { name: 'Colore di accento' }).locator('label', { has: page.getByRole('radio', { name: 'Smeraldo' }) }).click();
        })(page);
await finish(page, false, 600);
```

### 3. Sceglie la densità «Ampia»

Righe e controlli diventano più alti in tutta l’app.

![Sceglie la densità «Ampia»](../screenshot/impostazioni-colori/03-densita.png)

Per un agente

```js
await (async (page) => {
          await main(page).getByRole('radiogroup', { name: 'Densità' }).getByText('Ampia', { exact: true }).click();
        })(page);
await finish(page, false, 600);
```

Alla fine del flusso chiudi il contesto con `await context.close()`.

## Varianti e casi limite

- La scelta resta salvata su questo computer.
- Chiaro e scuro si scelgono in Generali → «Aspetto» o dalla barra del titolo.

## Codice

- [`desktop/src/components/Settings.tsx`](../../../desktop/src/components/Settings.tsx)
- [`desktop/src/ui/LookSettings.tsx`](../../../desktop/src/ui/LookSettings.tsx)
- [`desktop/src/theme/look.ts`](../../../desktop/src/theme/look.ts)
- [`desktop/src/theme/apply-look.ts`](../../../desktop/src/theme/apply-look.ts)
