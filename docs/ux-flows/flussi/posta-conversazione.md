<!-- Pagina generata da docs/ux-flows/agente: si cambia la definizione del flusso, non questo file. -->

# Aprire un messaggio di una conversazione

| | |
|---|---|
| Categoria | Posta: leggere e organizzare |
| Pagina | Posta in arrivo |
| Id | `posta-conversazione` |
| Riproduzione su una macchina autorizzata | `node docs/ux-flows/agente/run.mjs posta-conversazione` |

La freccia della conversazione apre i singoli messaggi direttamente nell’elenco.

## Punto di partenza

I messaggi di esempio 3 e 4 appartengono alla stessa casella. Il primo passo li collega solo in memoria con il gancio di prova dell’anteprima.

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
  A[Email] -->|«Conversazioni»| B[Riga con il totale]
  B -->|«Conversazione»| C[Messaggi]
  C -->|clic su una riga| D[Messaggio scelto nel pannello]
```

## Passi

### 1. Passa da «Email» a «Conversazioni»

La riga «Q4 proposal» ha una freccia e indica due messaggi.

_Immagine da aggiornare alla prossima acquisizione._

Per un agente

```js
await (async (page) => {
          await page.evaluate(() => window.__previewEdit(4, { thread_id: '<sample-3@qamille.local>', subject: 'Re: Q4 proposal' }));
          await page.getByRole('group', { name: 'Visualizzazione della posta' }).getByRole('button', { name: 'Conversazioni' }).click();
          await page.getByRole('button', { name: 'Conversazione', exact: true }).filter({ hasText: '2' }).waitFor();
        })(page);
await finish(page, false, 300);
```

### 2. Espande la conversazione e sceglie l’altro messaggio

Il pannello di lettura mostra «Re: Q4 proposal». La riga scelta resta sotto la conversazione.

_Immagine da aggiornare alla prossima acquisizione._

Per un agente

```js
await (async (page) => {
          const toggle = page.getByRole('button', { name: 'Conversazione', exact: true });
          if (await toggle.getAttribute('aria-expanded') !== 'true') await toggle.click();
          await page.locator('[data-reply-id="4"]').click();
          await page.getByRole('heading', { name: 'Re: Q4 proposal', exact: true }).waitFor();
        })(page);
await finish(page, false, 300);
```

Alla fine del flusso chiudi il contesto con `await context.close()`.

## Varianti e casi limite

- Con il fuoco sulla conversazione, freccia destra e freccia sinistra aprono e chiudono le risposte. La ricerca presenta i risultati senza questo albero.

## Codice

- [`desktop/src/components/MailList.tsx`](../../../desktop/src/components/MailList.tsx)
- [`desktop/src/components/ThreadReplies.tsx`](../../../desktop/src/components/ThreadReplies.tsx)
- [`desktop/src/lib/conversations.ts`](../../../desktop/src/lib/conversations.ts)
- [`desktop/tests/thread-rows.mjs`](../../../desktop/tests/thread-rows.mjs)
