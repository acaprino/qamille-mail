<!-- Pagina generata da docs/ux-flows/agente: si cambia la definizione del flusso, non questo file. -->

# Impostazioni: rubriche

| | |
|---|---|
| Categoria | Impostazioni |
| Pagina | Impostazioni › Rubrica |
| Id | `impostazioni-rubrica` |
| Riproduzione su una macchina autorizzata | `node docs/ux-flows/agente/run.mjs impostazioni-rubrica` |

Le rubriche collegate si accendono e si spengono una per una. L’ordine di priorità decide quale scheda vince quando la stessa persona è in più rubriche. Gli «indirizzi condivisi» (info@, vendite@…) non vengono trattati come la stessa persona.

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
const sidebar = (page) => page.getByRole('navigation', { name: 'Barra laterale' });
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
  A[Impostazioni → «Rubrica»] --> B[«Rubriche collegate»: una casella per rubrica]
  A -->|«Aggiorna ora»| C[Sincronizzazione delle rubriche]
  A --> D[«Ordine di priorità»: «Sposta su» / «Sposta giù»] --> F[«Salva»]
  A --> E[«Indirizzi condivisi»] --> F
```

## Passi

### 1. Apre Impostazioni → «Rubrica»

Le rubriche collegate con lo stato dell’ultima sincronizzazione, l’ordine di priorità e il campo degli indirizzi condivisi.

![Apre Impostazioni → «Rubrica»](../screenshot/impostazioni-rubrica/01-rubriche.png)

Per un agente

```js
await (async (page) => {
          await settings(page, 'Rubrica');
          await main(page).getByRole('list', { name: 'Rubriche collegate' }).waitFor();
        })(page);
await finish(page, false, 700);
```

### 2. Preme «Sposta giù: Locale»

Locale scende di un posto. Il passo non salva l’ordine. Per conservarlo usa «Salva» nella sezione Rubrica.

![Preme «Sposta giù: Locale»](../screenshot/impostazioni-rubrica/02-ordine.png)

Per un agente

```js
await (async (page) => {
          await main(page).getByRole('button', { name: 'Sposta giù: Locale' }).click();
        })(page);
await finish(page, false, 500);
```

Alla fine del flusso chiudi il contesto con `await context.close()`.

## Varianti e casi limite

- Una rubrica senza spunta non si sincronizza più con Google («Aggiorna ora» la salta); le schede già scaricate restano.
- Le rubriche «Google · altri» sono in sola lettura: non hanno «Scrittura consentita».

## Codice

- [`desktop/src/components/Settings.tsx`](../../../desktop/src/components/Settings.tsx)
- [`desktop/src/components/contacts/ContactsSettings.tsx`](../../../desktop/src/components/contacts/ContactsSettings.tsx)
- [`docs/rubriche-specifica.md`](../../../docs/rubriche-specifica.md)
