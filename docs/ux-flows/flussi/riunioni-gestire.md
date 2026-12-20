<!-- Pagina generata da docs/ux-flows/agente: si cambia la definizione del flusso, non questo file. -->

# Rinominare o eliminare una riunione

| | |
|---|---|
| Categoria | Riunioni |
| Pagina | Riunioni |
| Id | `riunioni-gestire` |
| Riproduzione su una macchina autorizzata | `node docs/ux-flows/agente/run.mjs riunioni-gestire` |

La riunione passata dell’esempio ha un menu «Altre azioni» in testa al dettaglio. L’audio si può eliminare da solo, tenendo trascrizione e sintesi.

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
const meetings = async (page) => {
  await place(page, 'Riunioni').click();
  await page.getByRole('button', { name: 'Registra ora' }).waitFor();
};
```

## Mappa del flusso

```mermaid
flowchart TD
  A[Dettaglio della riunione] -->|«Altre azioni»| B[Menu: Rinomina, Elimina]
  B -->|«Rinomina»| C[Finestra con il nome] -->|«Salva»| A
  B -->|«Elimina»| D[Conferma «Eliminare «…»?»] -->|«Elimina»| D2[La riunione esce dall’elenco]
  D -->|«Annulla»| A
  A -->|«Elimina audio»| E[Conferma] --> F[Restano trascrizione e sintesi]
```

## Passi

### 1. Apre «Pricing review» e poi «Altre azioni» in testa al dettaglio

Il menu offre «Rinomina» ed «Elimina».

![Apre «Pricing review» e poi «Altre azioni» in testa al dettaglio](../screenshot/riunioni-gestire/01-menu.png)

Per un agente

```js
await (async (page) => {
          await meetings(page);
          await page.getByRole('list', { name: 'Passate' }).getByRole('button', { name: /^Pricing review/ }).click();
          await page.getByRole('region', { name: 'Dettaglio riunione' }).getByRole('button', { name: 'Altre azioni' }).click();
          await page.getByRole('menuitem', { name: 'Rinomina' }).waitFor();
        })(page);
await finish(page, false, 300);
```

### 2. Sceglie «Rinomina»

Una finestra con il nome attuale, «Annulla» e «Salva».

![Sceglie «Rinomina»](../screenshot/riunioni-gestire/02-rinomina.png)

Per un agente

```js
await (async (page) => {
          await page.getByRole('menuitem', { name: 'Rinomina' }).click();
          await page.getByRole('dialog', { name: 'Rinomina riunione' }).waitFor();
        })(page);
await finish(page, false, 300);
```

### 3. Scrive il nuovo nome e preme «Salva»

Il titolo cambia nel dettaglio e nell’elenco.

![Scrive il nuovo nome e preme «Salva»](../screenshot/riunioni-gestire/03-rinominata.png)

Per un agente

```js
await (async (page) => {
          const dialog = page.getByRole('dialog', { name: 'Rinomina riunione' });
          await dialog.getByRole('textbox', { name: 'Nome' }).fill('Revisione dei prezzi');
          await dialog.getByRole('button', { name: 'Salva' }).click();
          await page.getByRole('list', { name: 'Passate' }).getByRole('button', { name: /^Revisione dei prezzi/ }).waitFor();
        })(page);
await finish(page, false, 600);
```

### 4. Torna in «Altre azioni» e sceglie «Elimina»

La conferma avverte che si perdono sia la registrazione sia il testo. Non si può annullare una volta confermato.

_Immagine da aggiornare alla prossima acquisizione._

Per un agente

```js
await (async (page) => {
          await page.getByRole('region', { name: 'Dettaglio riunione' }).getByRole('button', { name: 'Altre azioni' }).click();
          await page.getByRole('menuitem', { name: 'Elimina', exact: true }).click();
          await page.getByRole('dialog', { name: 'Eliminare «Revisione dei prezzi»?' }).getByText(/Non si può annullare/).waitFor();
        })(page);
await finish(page, false, 300);
```

### 5. Preme «Annulla»

La finestra si chiude. La riunione conserva il nuovo nome.

_Immagine da aggiornare alla prossima acquisizione._

Per un agente

```js
await (async (page) => {
          const dialog = page.getByRole('dialog', { name: 'Eliminare «Revisione dei prezzi»?' });
          await dialog.getByRole('button', { name: 'Annulla', exact: true }).click();
          await dialog.waitFor({ state: 'hidden' });
          await page.getByRole('heading', { name: 'Revisione dei prezzi', level: 2 }).waitFor();
        })(page);
await finish(page, false, 300);
```

Alla fine del flusso chiudi il contesto con `await context.close()`.

## Varianti e casi limite

- «Elimina» chiede conferma («Eliminare «…»?»: la registrazione e il testo vengono rimossi e non si può annullare); confermando, la riunione esce dall’elenco.
- «Elimina audio» chiede «Eliminare l’audio di questa riunione?»; l’audio si può anche non conservare affatto (Impostazioni → Riunioni → «Conserva l’audio»).
- Se la riunione è cambiata nel frattempo (un’altra finestra, il lavoro in corso) il menu la rilegge e lo dice: «La riunione è cambiata: l’ho riletta.»

## Codice

- [`desktop/src/components/Meetings.tsx`](../../../desktop/src/components/Meetings.tsx)
- [`desktop/src/components/meetings/MeetingList.tsx`](../../../desktop/src/components/meetings/MeetingList.tsx)
- [`desktop/src/components/meetings/MeetingDetailView.tsx`](../../../desktop/src/components/meetings/MeetingDetailView.tsx)
- [`desktop/src/lib/meetings.ts`](../../../desktop/src/lib/meetings.ts)
- [`desktop/tests/meetings.mjs`](../../../desktop/tests/meetings.mjs)
- [`docs/meetings-specifica.md`](../../../docs/meetings-specifica.md)
- [`desktop/src/components/meetings/MeetingMenu.tsx`](../../../desktop/src/components/meetings/MeetingMenu.tsx)
- [`desktop/src/components/meetings/MeetingAudio.tsx`](../../../desktop/src/components/meetings/MeetingAudio.tsx)
