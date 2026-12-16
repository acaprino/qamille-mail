<!-- Pagina generata da docs/ux-flows/agente: si cambia la definizione del flusso, non questo file. -->

# Reimpostare la password

| | |
|---|---|
| Categoria | Avvio e accesso |
| Pagina | Accesso |
| Id | `avvio-password-dimenticata` |
| Riproduzione su una macchina autorizzata | `node docs/ux-flows/agente/run.mjs avvio-password-dimenticata` |

La password si reimposta senza uscire dall’app, con un codice mandato all’email dell’account. Il modulo avverte che verranno scollegati tutti i dispositivi. L’anteprima simula la conferma, senza scollegare dispositivi.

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
  A[Modulo di accesso] -->|«Password dimenticata?»| B[Email]
  B -->|«Mandami il codice»| C[Codice e nuova password]
  C -->|«Imposta la nuova password»| D[Modulo di accesso, con l’email già scritta]
  B -->|«Indietro»| A
  C -->|«Indietro»| A
```

## Passi

### 1. Preme «Accedi», «Acconsento, continua» e poi «Password dimenticata?»

«Password dimenticata»: un campo per l’email dell’account.

![Preme «Accedi», «Acconsento, continua» e poi «Password dimenticata?»](../screenshot/avvio-password-dimenticata/01-email.png)

Per un agente

```js
await (async (page) => {
          await page.getByRole('button', { name: 'Accedi', exact: true }).click();
          await connection(page).getByRole('button', { name: 'Acconsento, continua', exact: true }).click();
          await connection(page).getByRole('button', { name: 'Password dimenticata?' }).click();
          await connection(page).getByRole('heading', { name: 'Password dimenticata' }).waitFor();
        })(page);
await finish(page, false, 300);
```

### 2. Scrive l’email e preme «Mandami il codice»

«Se l’email è di un account, ti ho scritto un codice.» Compaiono il codice e la nuova password, con l’avviso che tutti i dispositivi verranno scollegati.

![Scrive l’email e preme «Mandami il codice»](../screenshot/avvio-password-dimenticata/02-codice.png)

Per un agente

```js
await (async (page) => {
          await connection(page).getByLabel('Email', { exact: true }).fill('anna@example.com');
          await connection(page).getByRole('button', { name: 'Mandami il codice' }).click();
          await connection(page).getByLabel('Codice').waitFor();
        })(page);
await finish(page, false, 300);
```

### 3. Scrive il codice (nell’anteprima 12345678) e la nuova password di almeno 10 caratteri, poi preme «Imposta la nuova password»

Torna il modulo di accesso con l’email già scritta: manca solo la password nuova.

![Scrive il codice (nell’anteprima 12345678) e la nuova password di almeno 10 caratteri, poi preme «Imposta la nuova password»](../screenshot/avvio-password-dimenticata/03-modulo-di-accesso.png)

Per un agente

```js
await (async (page) => {
          await connection(page).getByLabel('Codice').fill('12345678');
          await connection(page).getByLabel('Nuova password').fill('una password nuova');
          await connection(page).getByRole('button', { name: 'Imposta la nuova password' }).click();
          const login = connection(page).getByLabel('Username o email');
          await login.waitFor();
          if (await login.inputValue() !== 'anna@example.com') throw new Error('Missing reset email');
        })(page);
await finish(page, false, 300);
```

Alla fine del flusso chiudi il contesto con `await context.close()`.

## Varianti e casi limite

- «Password dimenticata?» c’è solo se il server manda email (`password_reset: true` nel gancio).
- Il messaggio dopo «Mandami il codice» è lo stesso per un’email che non è di nessun account: non rivela chi è registrato.

## Codice

- [`desktop/src/components/Onboarding.tsx`](../../../desktop/src/components/Onboarding.tsx)
- [`desktop/src/components/server-connect/ServerConnect.tsx`](../../../desktop/src/components/server-connect/ServerConnect.tsx)
- [`desktop/src/lib/server-connect.ts`](../../../desktop/src/lib/server-connect.ts)
- [`desktop/src/lib/preview.ts`](../../../desktop/src/lib/preview.ts)
- [`desktop/tests/onboarding-professional.mjs`](../../../desktop/tests/onboarding-professional.mjs)
- [`desktop/src/components/server-connect/ResetPasswordStep.tsx`](../../../desktop/src/components/server-connect/ResetPasswordStep.tsx)
