<!-- Pagina generata da docs/ux-flows/agente: si cambia la definizione del flusso, non questo file. -->

# Il server non risponde

| | |
|---|---|
| Categoria | Avvio e accesso |
| Pagina | Accesso |
| Id | `avvio-server-non-risponde` |
| Riproduzione su una macchina autorizzata | `node docs/ux-flows/agente/run.mjs avvio-server-non-risponde` |

Senza una sessione salvata bisogna aspettare che il server risponda per accedere. Finché non risponde, «Accedi» è spento.

## Punto di partenza

L’anteprima aperta come edizione Professional, con un server che non risponde.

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
const init = (server) => {
  window.__previewServer = server;
};
const initArg = {"edition":"professional","probe":"unreachable"};
await prepare(page, process.env.QAMILLE_PREVIEW_URL || 'http://127.0.0.1:1420', '2026-11-03T09:30:00+01:00', init, initArg, false);
const connection = (page) => page.getByRole('region', { name: 'Collegamento al server' });
```

## Mappa del flusso

```mermaid
flowchart TD
  A[Avvio senza sessione] --> B{Qamille prova il server}
  B -->|risponde| C[«Il server è pronto.» e «Accedi». «Crea account» se consentito]
  B -->|non risponde| D[«Il server non risponde.»: «Accedi» spento, «Riprova»]
  D -->|«Riprova»| B
```

## Passi

### 1. Apre Qamille Professional mentre il server è giù

«Il server non risponde.» «Accedi» è spento, c’è «Riprova». Nessun modo di entrare senza account.

![Apre Qamille Professional mentre il server è giù](../screenshot/avvio-server-non-risponde/01-non-risponde.png)

Per un agente

```js
await (async (page) => {
          await page.getByText('Il server non risponde.').waitFor();
          await page.getByRole('button', { name: 'Accedi', exact: true, disabled: true }).waitFor();
          await page.getByRole('button', { name: 'Riprova', exact: true }).waitFor();
        })(page);
await finish(page, false, 300);
```

### 2. Quando il server è tornato, preme «Riprova»

«Il server è pronto.»: «Accedi» si accende e «Riprova» sparisce. «Crea account» c’è solo se il server accetta registrazioni, e questo non le accetta.

![Quando il server è tornato, preme «Riprova»](../screenshot/avvio-server-non-risponde/02-pronto.png)

Per un agente

```js
await (async (page) => {
          // The server comes back: the hook is read at every probe.
          await page.evaluate(() => { window.__previewServer.probe = 'found'; });
          await page.getByRole('button', { name: 'Riprova', exact: true }).click();
          await page.getByText('Il server è pronto.').waitFor();
          await page.getByRole('button', { name: 'Accedi', exact: true, disabled: false }).waitFor();
          await page.getByRole('button', { name: 'Riprova', exact: true }).waitFor({ state: 'hidden' });
        })(page);
await finish(page, false, 300);
```

Alla fine del flusso chiudi il contesto con `await context.close()`.

## Varianti e casi limite

- Un server di versione incompatibile (`probe: 'incompatible'`) dice «Versione del server incompatibile: aggiorna l’app.»; ogni altro esito negativo dice «Il server non risponde.».
- Mentre Qamille prova il server la riga dice «Sto provando il server…».

## Codice

- [`desktop/src/components/Onboarding.tsx`](../../../desktop/src/components/Onboarding.tsx)
- [`desktop/src/components/server-connect/ServerConnect.tsx`](../../../desktop/src/components/server-connect/ServerConnect.tsx)
- [`desktop/src/lib/server-connect.ts`](../../../desktop/src/lib/server-connect.ts)
- [`desktop/src/lib/preview.ts`](../../../desktop/src/lib/preview.ts)
- [`desktop/tests/onboarding-professional.mjs`](../../../desktop/tests/onboarding-professional.mjs)
