<!-- Pagina generata da docs/ux-flows/agente: si cambia la definizione del flusso, non questo file. -->

# Fissare un messaggio e segnarlo come non letto

| | |
|---|---|
| Categoria | Posta: leggere e organizzare |
| Pagina | Posta in arrivo |
| Id | `posta-fissare-non-letto` |
| Riproduzione su una macchina autorizzata | `node docs/ux-flows/agente/run.mjs posta-fissare-non-letto` |

Il messaggio fissato resta al posto della sua data e mostra la puntina anche a riposo; lo ritrovi con il filtro rapido «Fissati» della ricerca. «Segna il messaggio come non letto» rimette il pallino e il conteggio.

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
flowchart TD
  A[Riga o messaggio aperto] -->|«Fissa messaggio»| B[Puntina accesa, stesso posto nella lista]
  B -->|«Rimuovi fissaggio dal messaggio»| A
  A -->|«Altre azioni sul messaggio» → «Segna il messaggio come non letto»| C[Pallino e conteggio tornano]
```

## Passi

### 1. Passa il puntatore sulla riga «Dinner on Saturday?» e preme Fissa messaggio

La puntina segnala il fissaggio. Spostando il puntatore, la riga recupera lo spazio dei pulsanti.

![Passa il puntatore sulla riga «Dinner on Saturday?» e preme Fissa messaggio](../screenshot/posta-fissare-non-letto/01-fissato.png)

Per un agente

```js
await (async (page) => {
          const item = page.locator('.mail-row:not([inert] *)', { hasText: 'Dinner on Saturday?' });
          await item.hover();
          await item.getByRole('button', { name: 'Fissa messaggio' }).click();
          await item.locator('.row-pin[aria-pressed="true"]').waitFor({ state: 'attached' });
        })(page);
await finish(page, false, 300);
```

### 2. Apre «Design review moved to 3 pm»

Aprendolo, il messaggio diventa letto.

![Apre «Design review moved to 3 pm»](../screenshot/posta-fissare-non-letto/02-letto.png)

Per un agente

```js
await (async (page) => {
          await row(page, 'Design review moved to 3 pm').click();
          await page.getByRole('heading', { name: 'Design review moved to 3 pm', level: 2 }).waitFor();
        })(page);
await finish(page, false, 300);
```

### 3. Sceglie «Altre azioni sul messaggio» → «Segna il messaggio come non letto»

La riga riprende il pallino e il grassetto, e il conteggio di Posta in arrivo risale.

![Sceglie «Altre azioni sul messaggio» → «Segna il messaggio come non letto»](../screenshot/posta-fissare-non-letto/03-non-letto.png)

Per un agente

```js
await (async (page) => {
          await more(page).click();
          await page.getByRole('menuitem', { name: 'Segna il messaggio come non letto' }).click();
          await page.getByRole('button', { name: /^Non letto, Apri Design review/ }).waitFor();
        })(page);
await finish(page, false, 300);
```

Alla fine del flusso chiudi il contesto con `await context.close()`.

## Varianti e casi limite

- «Fissa messaggio» è anche nella barra del pannello di lettura.
- Usa «Annulla» nell’avviso. Per togliere la puntina c’è anche «Rimuovi fissaggio dal messaggio». Ripetere «Segna il messaggio come non letto» non lo segna come letto. Nel menu della riga scegli «Segna come letto».

## Codice

- [`desktop/src/components/MailList.tsx`](../../../desktop/src/components/MailList.tsx)
- [`desktop/src/components/Reader.tsx`](../../../desktop/src/components/Reader.tsx)
