<!-- Pagina generata da docs/ux-flows/agente: si cambia la definizione del flusso, non questo file. -->

# Nascondere e ritrovare un contatto

| | |
|---|---|
| Categoria | Rubrica |
| Pagina | Rubrica |
| Id | `rubrica-nascondere` |
| Riproduzione su una macchina autorizzata | `node docs/ux-flows/agente/run.mjs rubrica-nascondere` |

Un contatto in sola lettura può essere nascosto. Per ritrovarlo controlla anche il filtro dei contatti nascosti.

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
  A[Contatto] -->|«Nascondi»| B[Elenco filtrato vuoto]
  B -->|«Mostra nascosti»| C[Contatto nascosto]
  C -->|«Mostra di nuovo»| A
```

## Passi

### 1. Cerca «Sofia», apre il contatto e sceglie «Altre azioni sul contatto» → «Nascondi»

Con la ricerca ancora attiva compare «Nessun contatto». La scheda non è stata eliminata.

_Immagine da aggiornare alla prossima acquisizione._

Per un agente

```js
await (async (page) => {
          await contacts(page);
          await page.getByRole('searchbox', { name: 'Cerca nei contatti' }).fill('Sofia');
          await page.getByRole('list', { name: 'Contatti' }).getByRole('button', { name: /^Maria Rossi/ }).waitFor({ state: 'hidden' });
          await page.getByRole('list', { name: 'Contatti' }).getByRole('button', { name: /^Sofia/ }).click();
          await page.getByRole('button', { name: 'Altre azioni sul contatto' }).click();
          await page.getByRole('menuitem', { name: 'Nascondi', exact: true }).click();
          await page.getByText('Nessun contatto', { exact: true }).waitFor();
        })(page);
await finish(page, false, 300);
```

### 2. Apre «Altre azioni sulla rubrica» e spunta «Mostra nascosti»

Sofia riappare nell’elenco con la dicitura «nascosto».

_Immagine da aggiornare alla prossima acquisizione._

Per un agente

```js
await (async (page) => {
          await page.getByRole('button', { name: 'Altre azioni sulla rubrica' }).click();
          await page.getByRole('menuitemcheckbox', { name: 'Mostra nascosti' }).click();
          await page.getByRole('list', { name: 'Contatti' }).getByRole('button', { name: /^Sofia/ }).filter({ hasText: 'nascosto' }).waitFor();
        })(page);
await finish(page, false, 300);
```

### 3. Apre Sofia, sceglie «Mostra di nuovo» nel menu del contatto e toglie la spunta a «Mostra nascosti»

Sofia resta tra i risultati anche con i contatti nascosti esclusi.

_Immagine da aggiornare alla prossima acquisizione._

Per un agente

```js
await (async (page) => {
          const sofia = page.getByRole('list', { name: 'Contatti' }).getByRole('button', { name: /^Sofia/ });
          await sofia.click();
          await page.getByRole('button', { name: 'Altre azioni sul contatto' }).click();
          await page.getByRole('menuitem', { name: 'Mostra di nuovo' }).click();
          await sofia.filter({ hasNotText: 'nascosto' }).waitFor();
          await page.getByRole('button', { name: 'Altre azioni sulla rubrica' }).click();
          await page.getByRole('menuitemcheckbox', { name: 'Mostra nascosti', checked: true }).click();
          await sofia.waitFor();
        })(page);
await finish(page, false, 300);
```

Alla fine del flusso chiudi il contesto con `await context.close()`.

## Codice

- [`desktop/src/components/Contacts.tsx`](../../../desktop/src/components/Contacts.tsx)
- [`desktop/src/components/contacts/ContactForm.tsx`](../../../desktop/src/components/contacts/ContactForm.tsx)
- [`desktop/src/lib/preview-contacts.ts`](../../../desktop/src/lib/preview-contacts.ts)
- [`desktop/tests/contacts.mjs`](../../../desktop/tests/contacts.mjs)
- [`docs/rubriche-specifica.md`](../../../docs/rubriche-specifica.md)
