<!-- Pagina generata da docs/ux-flows/agente: si cambia la definizione del flusso, non questo file. -->

# Creare un account

| | |
|---|---|
| Categoria | Avvio e accesso |
| Pagina | Accesso |
| Id | `avvio-creare-account` |
| Riproduzione su una macchina autorizzata | `node docs/ux-flows/agente/run.mjs avvio-creare-account` |

Dove il server accetta registrazioni, l’account si crea dalla stessa schermata: l’email si conferma con un codice, poi l’app entra da sola.

## Punto di partenza

L’anteprima aperta come edizione Professional senza una sessione: la schermata «Accedi a Qamille» al posto della posta.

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
const initArg = {"edition":"professional","signup":true,"password_reset":true};
await prepare(page, process.env.QAMILLE_PREVIEW_URL || 'http://127.0.0.1:1420', '2026-11-03T09:30:00+01:00', init, initArg, false);
const connection = (page) => page.getByRole('region', { name: 'Collegamento al server' });
```

## Mappa del flusso

```mermaid
flowchart TD
  A[«Accedi a Qamille»] -->|«Crea account»| B[«Prima di collegarti»: il consenso]
  B -->|«Acconsento, continua»| C[Email]
  C -->|«Mandami il codice»| D[Codice, password, username facoltativo]
  D -->|«Invia di nuovo il codice», dopo 60 s| D
  D -->|«Crea account ed entra»| E{Codice}
  E -->|giusto| F[Posta in arrivo]
  E -->|sbagliato o scaduto| D
  C -->|«Indietro»| G[Modulo di accesso]
```

## Passi

### 1. Preme «Crea account» e acconsente

Il titolo diventa «Crea il tuo account»; dopo il consenso resta un solo campo, l’email.

![Preme «Crea account» e acconsente](../screenshot/avvio-creare-account/01-email.png)

Per un agente

```js
await (async (page) => {
          await page.getByRole('button', { name: 'Crea account', exact: true }).click();
          await connection(page).getByRole('button', { name: 'Acconsento, continua', exact: true }).click();
          await connection(page).getByLabel('Email', { exact: true }).waitFor();
        })(page);
await finish(page, false, 300);
```

### 2. Scrive l’email e preme «Mandami il codice»

«Ti ho scritto un codice: controlla la posta.» L’email si blocca e compaiono codice, password, «Ripeti la password» e «Username (facoltativo)». Il codice si può richiedere di nuovo dopo 60 secondi.

![Scrive l’email e preme «Mandami il codice»](../screenshot/avvio-creare-account/02-codice.png)

Per un agente

```js
await (async (page) => {
          await connection(page).getByLabel('Email', { exact: true }).fill('anna@example.com');
          await connection(page).getByRole('button', { name: 'Mandami il codice' }).click();
          await connection(page).getByLabel('Codice').waitFor();
        })(page);
await finish(page, false, 300);
```

### 3. Scrive il codice e la password due volte

«Crea account ed entra» si accende con un codice e una password di almeno 10 caratteri. Il modulo confronta le due password quando si preme il pulsante.

![Scrive il codice e la password due volte](../screenshot/avvio-creare-account/03-compilato.png)

Per un agente

```js
await (async (page) => {
          // The preview's code is always 12345678.
          await connection(page).getByLabel('Codice').fill('12345678');
          await connection(page).getByLabel('Password', { exact: true }).fill('una password lunga');
          await connection(page).getByLabel('Ripeti la password').fill('una password lunga');
          await connection(page).getByRole('button', { name: 'Crea account ed entra', disabled: false }).waitFor();
        })(page);
await finish(page, false, 300);
```

### 4. Preme «Crea account ed entra»

L’account è creato e l’app entra nella posta.

![Preme «Crea account ed entra»](../screenshot/avvio-creare-account/04-posta.png)

Per un agente

```js
await (async (page) => {
          await connection(page).getByRole('button', { name: 'Crea account ed entra' }).click();
          await page.getByRole('heading', { name: 'Posta in arrivo', level: 1 }).waitFor();
        })(page);
await finish(page, false, 800);
```

Alla fine del flusso chiudi il contesto con `await context.close()`.

## Varianti e casi limite

- «Crea account» c’è solo se il server accetta registrazioni (`signup: true` nel gancio).
- Nell’anteprima non parte nessuna email. Il codice di prova è `12345678`. Se è sbagliato, il modulo resta aperto con l’errore.
- Se il server dichiara i suoi Termini (`legal`), prima di creare l’account vanno accettati.
- Nel modulo di accesso, accanto a «Non hai un account?», premi «Crea account».

## Codice

- [`desktop/src/components/Onboarding.tsx`](../../../desktop/src/components/Onboarding.tsx)
- [`desktop/src/components/server-connect/ServerConnect.tsx`](../../../desktop/src/components/server-connect/ServerConnect.tsx)
- [`desktop/src/lib/server-connect.ts`](../../../desktop/src/lib/server-connect.ts)
- [`desktop/src/lib/preview.ts`](../../../desktop/src/lib/preview.ts)
- [`desktop/tests/onboarding-professional.mjs`](../../../desktop/tests/onboarding-professional.mjs)
- [`desktop/src/components/server-connect/SignUpStep.tsx`](../../../desktop/src/components/server-connect/SignUpStep.tsx)
- [`desktop/src/components/server-connect/TermsBox.tsx`](../../../desktop/src/components/server-connect/TermsBox.tsx)
