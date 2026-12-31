<!-- Pagina generata da docs/ux-flows/agente: si cambia la definizione del flusso, non questo file. -->

# Impostazioni: archivio locale

| | |
|---|---|
| Categoria | Impostazioni |
| Pagina | Impostazioni › Archivio locale |
| Id | `impostazioni-archivio` |
| Riproduzione su una macchina autorizzata | `node docs/ux-flows/agente/run.mjs impostazioni-archivio` |

Per ogni account si sceglie un limite all’archivio locale e se tenere tutta la posta offline. La sezione mostra lo spazio usato, quanto è protetto e quanto si può liberare.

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
  A[Impostazioni → «Archivio locale»] --> B[Sceglie l’account]
  B --> C[«Archivio locale»: limite]
  B --> D[«Tieni tutta la posta offline»]
  C --> E[«Salva l’archivio dell’account»]
  D --> E
  B -->|«Aggiorna lo stato dell’archivio»| F[Spazio usato ricalcolato]
```

## Passi

### 1. Apre Impostazioni → «Archivio locale»

L’account scelto, il limite, l’interruttore per la copia offline e lo spazio usato.

![Apre Impostazioni → «Archivio locale»](../screenshot/impostazioni-archivio/01-archivio.png)

Per un agente

```js
await (async (page) => {
          await settings(page, 'Archivio locale');
          await main(page).getByRole('combobox', { name: 'Archivio locale' }).waitFor();
        })(page);
await finish(page, false, 700);
```

### 2. Apre «Archivio locale»

Due scelte: «Limitato», che chiede il tetto, e «Illimitato».

![Apre «Archivio locale»](../screenshot/impostazioni-archivio/02-limite.png)

Per un agente

```js
await (async (page) => {
          await main(page).getByRole('combobox', { name: 'Archivio locale' }).click();
          await page.getByRole('option', { name: 'Limitato', exact: true }).waitFor();
        })(page);
await finish(page, false, 300);
```

Alla fine del flusso chiudi il contesto con `await context.close()`.

## Varianti e casi limite

- Abbassare il limite sotto lo spazio già usato chiede conferma prima di togliere posta dal computer: la posta resta sul server di posta.
- I componenti condivisi (il modello di ricerca) non contano nel limite.
- Con «Tieni tutta la posta offline» i messaggi scaricati si aprono anche senza rete, con la loro grafica, le immagini che contengono e gli allegati. Le immagini che il mittente tiene su un sito hanno sempre bisogno della rete.

## Codice

- [`desktop/src/components/Settings.tsx`](../../../desktop/src/components/Settings.tsx)
- [`desktop/src/components/AccountStorage.tsx`](../../../desktop/src/components/AccountStorage.tsx)
- [`desktop/tests/account-storage.mjs`](../../../desktop/tests/account-storage.mjs)
