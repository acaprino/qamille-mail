<!-- Pagina generata da docs/ux-flows/agente: si cambia la definizione del flusso, non questo file. -->

# L’avvio non riesce

| | |
|---|---|
| Categoria | Avvio e accesso |
| Pagina | Avvio |
| Id | `avvio-spazio-di-lavoro` |
| Riproduzione su una macchina autorizzata | `node docs/ux-flows/agente/run.mjs avvio-spazio-di-lavoro` |

Se all’avvio un comando al backend fallisce, Qamille non mostra una posta a metà: una schermata dice che cosa è andato storto e offre «Riprova».

## Punto di partenza

L’anteprima simula un errore di `workspace_snapshot`. Prima di riprovare, il passo 2 toglie l’errore.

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
const init = () => {
      window.__previewCommandFail = { workspace_snapshot: 'Il database della posta è occupato' };
    };
const initArg = undefined;
await prepare(page, process.env.QAMILLE_PREVIEW_URL || 'http://127.0.0.1:1420', '2026-11-03T09:30:00+01:00', init, initArg, false);
const connection = (page) => page.getByRole('region', { name: 'Collegamento al server' });
```

## Mappa del flusso

```mermaid
flowchart TD
  A[Avvio] --> B{Lo spazio di lavoro si apre}
  B -->|sì| C[Posta in arrivo]
  B -->|no| D[«Qamille non è riuscito ad aprire il tuo spazio di lavoro» con il motivo]
  D -->|«Riprova»| B
```

## Passi

### 1. Apre Qamille e l’avvio fallisce

Al posto della posta: «Qamille non è riuscito ad aprire il tuo spazio di lavoro», il motivo e «Riprova».

![Apre Qamille e l’avvio fallisce](../screenshot/avvio-spazio-di-lavoro/01-errore.png)

Per un agente

```js
await (async (page) => {
          await page.getByRole('heading', { name: 'Qamille non è riuscito ad aprire il tuo spazio di lavoro' }).waitFor();
        })(page);
await finish(page, false, 300);
```

### 2. Preme «Riprova»

L’avvio riparte da capo e, se la causa è passata, si apre la posta.

![Preme «Riprova»](../screenshot/avvio-spazio-di-lavoro/02-posta.png)

Per un agente

```js
await (async (page) => {
          // The cause goes away: the next try succeeds.
          await page.evaluate(() => { delete window.__previewCommandFail.workspace_snapshot; });
          await page.getByRole('button', { name: 'Riprova' }).click();
          await page.getByRole('heading', { name: 'Posta in arrivo', level: 1 }).waitFor();
        })(page);
await finish(page, false, 800);
```

Alla fine del flusso chiudi il contesto con `await context.close()`.

## Varianti e casi limite

- Se il nuovo tentativo riesce, l’edizione Professional senza sessione mostra la schermata di accesso. Con una sessione apre la posta.
- Mentre l’avvio è in corso la finestra mostra «Apertura del tuo spazio di lavoro» e nessun tasto raggiunge la posta.

## Codice

- [`desktop/src/App.tsx`](../../../desktop/src/App.tsx)
- [`desktop/tests/onboarding-professional.mjs`](../../../desktop/tests/onboarding-professional.mjs)
