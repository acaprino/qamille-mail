<!-- Pagina generata da docs/ux-flows/agente: si cambia la definizione del flusso, non questo file. -->

# Unire due schede e annullare l’unione

| | |
|---|---|
| Categoria | Rubrica |
| Pagina | Rubrica |
| Id | `rubrica-unire-annullare` |
| Riproduzione su una macchina autorizzata | `node docs/ux-flows/agente/run.mjs rubrica-unire-annullare` |

Prima di confermare controlla tutte le rubriche in «Cosa succederà». Prova solo con le schede fittizie dell’anteprima.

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
const contacts = async (page) => {
  await page.getByRole('navigation', { name: 'Navigazione principale' }).getByRole('button', { name: 'Rubrica' }).click();
  await page.getByRole('list', { name: 'Contatti' }).waitFor();
};
const sidebar = (page) => page.getByRole('navigation', { name: 'Barra laterale' });
```

## Mappa del flusso

```mermaid
flowchart TD
  A[Duplicati] -->|«Unisci…»| B[Destinazioni]
  B -->|«Solo in una»| C[Una copia da eliminare]
  C -->|«Unisci ed elimina 1»| D[Contatti uniti]
  D -->|«Annulla unione»| E[Due schede ripristinate]
```

## Passi

### 1. Apre Duplicati, sceglie «Unisci…» per Mario Rossi e «Solo in una»

Resta spuntata Locale. Scorrendo fino a «Cosa succederà» si vede che una copia sarà rimossa.

_Immagine da aggiornare alla prossima acquisizione._

Per un agente

```js
await (async (page) => {
          await contacts(page);
          await sidebar(page).getByRole('button', { name: /^Duplicati/ }).click();
          await page.getByRole('article').filter({ hasText: 'Mario Rossi' }).getByRole('button', { name: 'Unisci…' }).click();
          const dialog = page.getByRole('dialog', { name: 'Unisci contatti' });
          await dialog.getByRole('list', { name: 'Cosa succederà' }).waitFor();
          await dialog.getByRole('button', { name: 'Solo in una' }).click();
          if (!await dialog.getByRole('checkbox', { name: 'Locale' }).isChecked()) throw new Error('Expected the local copy');
          await dialog.getByRole('button', { name: 'Unisci ed elimina 1', exact: true }).scrollIntoViewIfNeeded();
        })(page);
await finish(page, false, 300);
```

### 2. Sui dati di prova conferma «Unisci ed elimina 1»

«Contatti uniti» offre «Annulla unione».

_Immagine da aggiornare alla prossima acquisizione._

Per un agente

```js
await (async (page) => {
          await page.getByRole('button', { name: 'Unisci ed elimina 1', exact: true }).click();
          await page.getByRole('button', { name: 'Annulla unione' }).waitFor();
        })(page);
await finish(page, false, 300);
```

### 3. Preme «Annulla unione»

Nell’elenco tornano le due schede di Mario Rossi.

_Immagine da aggiornare alla prossima acquisizione._

Per un agente

```js
await (async (page) => {
          await page.getByRole('button', { name: 'Annulla unione' }).click();
          const rows = page.getByRole('list', { name: 'Contatti' }).getByRole('button', { name: /^Mario Rossi/ });
          await rows.filter({ hasText: 'Google' }).waitFor();
          await rows.filter({ hasText: 'Locale' }).waitFor();
        })(page);
await finish(page, false, 300);
```

Alla fine del flusso chiudi il contesto con `await context.close()`.

## Nell’app installata

L’anteprima nel browser non mostra tutto ciò che fa l’app su Windows:

- Su Google una copia eliminata può essere ricreata come nuovo contatto. In caso di errore controlla anche le operazioni rimaste in coda.

## Codice

- [`desktop/src/components/Contacts.tsx`](../../../desktop/src/components/Contacts.tsx)
- [`desktop/src/components/contacts/ContactForm.tsx`](../../../desktop/src/components/contacts/ContactForm.tsx)
- [`desktop/src/lib/preview-contacts.ts`](../../../desktop/src/lib/preview-contacts.ts)
- [`desktop/tests/contacts.mjs`](../../../desktop/tests/contacts.mjs)
- [`docs/rubriche-specifica.md`](../../../docs/rubriche-specifica.md)
- [`desktop/src/components/contacts/MergeDialog.tsx`](../../../desktop/src/components/contacts/MergeDialog.tsx)
