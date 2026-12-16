<!-- Pagina generata da docs/ux-flows/agente: si cambia la definizione del flusso, non questo file. -->

# Controllare cosa si perde rimuovendo una casella

| | |
|---|---|
| Categoria | Impostazioni |
| Pagina | Impostazioni › Account |
| Id | `impostazioni-rimuovere-account` |
| Riproduzione su una macchina autorizzata | `node docs/ux-flows/agente/run.mjs impostazioni-rimuovere-account` |

Controlla le bozze e gli invii in attesa prima di togliere la casella. La prova si ferma prima della cancellazione.

## Punto di partenza

La prima casella di esempio è configurata come Gmail. La sincronizzazione tra computer non è disponibile.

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
const init = (server) => { window.__previewServer = server; };
const initArg = {"sync":{"available":false,"gmail":true}};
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
  A[Account] -->|«Rimuovi la casella»| B[Avviso con il numero di bozze]
  B -->|«Annulla»| A
  B -->|se ci sono bozze, «Controlla le bozze»| C[Bozze]
  B -->|«Rimuovi»| D[Casella rimossa dal computer]
```

## Passi

### 1. Apre Account e preme «Rimuovi la casella» per la casella di lavoro

L’avviso conta le bozze locali e quelle programmate. Gli invii in attesa saranno annullati. I messaggi presso il fornitore restano disponibili.

_Immagine da aggiornare alla prossima acquisizione._

Per un agente

```js
await (async (page) => {
          await settings(page, 'Account');
          const section = page.getByRole('region', { name: 'Sincronizzazione delle caselle' });
          await section.getByRole('button', { name: 'Rimuovi la casella alex@studio-example.com' }).click();
          await section.getByText(/Gli invii in attesa saranno annullati/).scrollIntoViewIfNeeded();
        })(page);
await finish(page, false, 300);
```

### 2. Sceglie «Annulla»

L’avviso scompare e la casella resta disponibile.

_Immagine da aggiornare alla prossima acquisizione._

Per un agente

```js
await (async (page) => {
          const section = page.getByRole('region', { name: 'Sincronizzazione delle caselle' });
          await section.getByRole('button', { name: 'Annulla', exact: true }).click();
          await section.getByText(/Gli invii in attesa saranno annullati/).waitFor({ state: 'hidden' });
          await section.getByRole('button', { name: 'Rimuovi la casella alex@studio-example.com' }).waitFor();
        })(page);
await finish(page, false, 300);
```

Alla fine del flusso chiudi il contesto con `await context.close()`.

## Varianti e casi limite

- Se confermi, perdi anche le azioni annullabili e tutte le bozze locali della casella. Salva prima quelle da conservare.
- Per una casella sincronizzata l’allineamento successivo riuscito rimuove anche la configurazione dal server Qamille. Sugli altri computer puoi scegliere se tenerla.

## Codice

- [`desktop/src/components/Settings.tsx`](../../../desktop/src/components/Settings.tsx)
- [`desktop/src/components/MailboxSync.tsx`](../../../desktop/src/components/MailboxSync.tsx)
- [`desktop/tests/mailbox-sync-ui.mjs`](../../../desktop/tests/mailbox-sync-ui.mjs)
