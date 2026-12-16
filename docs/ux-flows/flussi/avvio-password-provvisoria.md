<!-- Pagina generata da docs/ux-flows/agente: si cambia la definizione del flusso, non questo file. -->

# Superare un errore di accesso e cambiare la password provvisoria

| | |
|---|---|
| Categoria | Avvio e accesso |
| Pagina | Accesso |
| Id | `avvio-password-provvisoria` |
| Riproduzione su una macchina autorizzata | `node docs/ux-flows/agente/run.mjs avvio-password-provvisoria` |

Quando il server riconosce una password provvisoria, bisogna sceglierne una nuova prima di entrare.

## Punto di partenza

Edizione Professional senza sessione. L’anteprima trattiene la risposta iniziale, rifiuta il primo accesso e al secondo simula una password provvisoria. Le password di prova non appartengono ad alcun account.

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
      window.__previewCommandBarrier = {
        server_status: new Promise((resolve) => { window.releaseStartup = resolve; }),
      };
    };
const initArg = {"edition":"professional","login":"wrong"};
await prepare(page, process.env.QAMILLE_PREVIEW_URL || 'http://127.0.0.1:1420', '2026-11-03T09:30:00+01:00', init, initArg, false);
const connection = (page) => page.getByRole('region', { name: 'Collegamento al server' });
```

## Mappa del flusso

```mermaid
flowchart TD
  A[Apertura] -->|senza sessione| B[Accesso e consenso]
  B --> C[Modulo di accesso]
  C -->|password errata| C
  C -->|password provvisoria| D[Nuova password]
  D -->|le password non coincidono| D
  D -->|«Cambia ed entra»| E[Posta in arrivo]
```

## Passi

### 1. Aspetta che Qamille controlli la sessione

Compare «Apertura del tuo spazio di lavoro». Non si può ancora scrivere un messaggio.

_Immagine da aggiornare alla prossima acquisizione._

Per un agente

```js
await (async (page) => {
          await page.waitForFunction(() => window.__previewCalls.includes('server_status'));
          await page.getByRole('heading', { name: 'Apertura del tuo spazio di lavoro' }).waitFor();
          await page.getByRole('button', { name: /^Nuovo messaggio/ }).waitFor({ state: 'hidden' });
        })(page);
await finish(page, false, 300);
```

### 2. Preme «Accedi», dà il consenso e prova una password errata

Il modulo resta aperto con «Username, email o password non corretti.»

_Immagine da aggiornare alla prossima acquisizione._

Per un agente

```js
await (async (page) => {
          await page.evaluate(() => window.releaseStartup());
          await page.getByRole('button', { name: 'Accedi', exact: true }).click();
          const form = connection(page);
          await form.getByRole('button', { name: 'Acconsento, continua' }).click();
          await form.getByLabel('Username o email').fill('mario');
          await form.getByLabel('Password', { exact: true }).fill('errata');
          await form.getByRole('button', { name: 'Accedi', exact: true }).click();
          await form.getByText('Username, email o password non corretti.').waitFor();
        })(page);
await finish(page, false, 300);
```

### 3. Riprova con la password provvisoria

«Nuova password» chiede una password personale di almeno 10 caratteri, da scrivere due volte.

_Immagine da aggiornare alla prossima acquisizione._

Per un agente

```js
await (async (page) => {
          await page.evaluate(() => { window.__previewServer.login = 'temporary'; });
          await connection(page).getByLabel('Password', { exact: true }).fill('provvisoria di esempio');
          await connection(page).getByRole('button', { name: 'Accedi', exact: true }).click();
          await connection(page).getByLabel('Ripeti la nuova password').waitFor();
        })(page);
await finish(page, false, 300);
```

### 4. Scrive due volte la nuova password e preme «Cambia ed entra»

Si apre Posta in arrivo.

_Immagine da aggiornare alla prossima acquisizione._

Per un agente

```js
await (async (page) => {
          const form = connection(page);
          await form.getByLabel('Nuova password', { exact: true }).fill('solo una prova');
          await form.getByLabel('Ripeti la nuova password').fill('solo una prova');
          await form.getByRole('button', { name: 'Cambia ed entra' }).click();
          await page.getByRole('heading', { name: 'Posta in arrivo', level: 1 }).waitFor();
        })(page);
await finish(page, false, 300);
```

Alla fine del flusso chiudi il contesto con `await context.close()`.

## Varianti e casi limite

- Se la conferma è diversa, «Le due password non coincidono.» lascia aperto il modulo.
- Con il valore `limit` al posto di `temporary` compare «Troppi dispositivi». «Annulla» evita di disattivare un altro dispositivo.

## Codice

- [`desktop/src/components/Onboarding.tsx`](../../../desktop/src/components/Onboarding.tsx)
- [`desktop/src/components/server-connect/ServerConnect.tsx`](../../../desktop/src/components/server-connect/ServerConnect.tsx)
- [`desktop/src/lib/server-connect.ts`](../../../desktop/src/lib/server-connect.ts)
- [`desktop/src/lib/preview.ts`](../../../desktop/src/lib/preview.ts)
- [`desktop/tests/onboarding-professional.mjs`](../../../desktop/tests/onboarding-professional.mjs)
- [`desktop/src/App.tsx`](../../../desktop/src/App.tsx)
