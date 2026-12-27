<!-- Pagina generata da docs/ux-flows/agente: si cambia la definizione del flusso, non questo file. -->

# Accedere a Qamille Professional

| | |
|---|---|
| Categoria | Avvio e accesso |
| Pagina | Accesso |
| Id | `avvio-accedere` |
| Riproduzione su una macchina autorizzata | `node docs/ux-flows/agente/run.mjs avvio-accedere` |

L’edizione Professional chiede un account a ogni avvio senza sessione e dopo l’uscita: senza accedere non si entra nella posta. L’edizione da ospitare in proprio non ha questa schermata.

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
const initArg = {"edition":"professional","signup":true,"password_reset":true,"google":true};
await prepare(page, process.env.QAMILLE_PREVIEW_URL || 'http://127.0.0.1:1420', '2026-11-03T09:30:00+01:00', init, initArg, false);
const connection = (page) => page.getByRole('region', { name: 'Collegamento al server' });
```

## Mappa del flusso

```mermaid
flowchart TD
  A[Avvio senza sessione] --> B[«Accedi a Qamille»: «Il server è pronto.»]
  B -->|«Accedi»| C[«Prima di collegarti»: il consenso]
  C -->|«Annulla»| B
  C -->|«Acconsento, continua»| D[Username o email, password]
  D -->|«Accedi»| E{Il server risponde}
  E -->|credenziali giuste| F[Posta in arrivo]
  E -->|credenziali sbagliate| G[«Username, email o password non corretti.»]
  G --> D
  D -->|«Continua con Google»| H[Accesso nel browser]
  D -->|«Password dimenticata?»| I[Password dimenticata]
  D -->|«Crea account»| L[Crea il tuo account]
```

## Passi

### 1. Apre Qamille Professional

La finestra mostra solo «Accedi a Qamille». Qamille prova il server da sé: «Il server è pronto.», con «Accedi» e «Crea account».

![Apre Qamille Professional](../screenshot/avvio-accedere/01-schermata.png)

Per un agente

```js
await (async (page) => {
          await page.getByRole('heading', { name: 'Accedi a Qamille', level: 1 }).waitFor();
          await page.getByText('Il server è pronto.').waitFor();
        })(page);
await finish(page, false, 300);
```

### 2. Preme «Accedi»

«Prima di collegarti» dice che cosa andrà al server per il calcolo. «Annulla» torna alla schermata, mai nell’app.

![Preme «Accedi»](../screenshot/avvio-accedere/02-consenso.png)

Per un agente

```js
await (async (page) => {
          await page.getByRole('button', { name: 'Accedi', exact: true }).click();
          await connection(page).getByRole('heading', { name: 'Prima di collegarti' }).waitFor();
        })(page);
await finish(page, false, 300);
```

### 3. Preme «Acconsento, continua»

Il modulo: «Continua con Google» se il server lo offre, username o email, password, il nome di questo computer. «Accedi» resta spento finché uno dei due campi è vuoto.

![Preme «Acconsento, continua»](../screenshot/avvio-accedere/03-modulo.png)

Per un agente

```js
await (async (page) => {
          await connection(page).getByRole('button', { name: 'Acconsento, continua', exact: true }).click();
          await connection(page).getByLabel('Username o email').waitFor();
          await connection(page).getByRole('button', { name: 'Accedi', exact: true, disabled: true }).waitFor();
        })(page);
await finish(page, false, 300);
```

### 4. Scrive username e password

«Accedi» si accende.

![Scrive username e password](../screenshot/avvio-accedere/04-modulo-compilato.png)

Per un agente

```js
await (async (page) => {
          await connection(page).getByLabel('Username o email').fill('mario');
          await connection(page).getByLabel('Password', { exact: true }).fill('una password lunga');
          await connection(page).getByRole('button', { name: 'Accedi', exact: true, disabled: false }).waitFor();
        })(page);
await finish(page, false, 300);
```

### 5. Preme «Accedi»

Si apre Posta in arrivo. A sinistra ci sono le cartelle, a destra il messaggio «Q4 proposal: can you review by Thursday?».

![Preme «Accedi»](../screenshot/avvio-accedere/05-posta.png)

Per un agente

```js
await (async (page) => {
          await connection(page).getByRole('button', { name: 'Accedi', exact: true }).click();
          await page.getByRole('heading', { name: 'Posta in arrivo', level: 1 }).waitFor();
          await page.getByRole('heading', { name: /^Q4 proposal:/, level: 2 }).waitFor();
        })(page);
await finish(page, false, 800);
```

Alla fine del flusso chiudi il contesto con `await context.close()`.

## Varianti e casi limite

- Con credenziali sbagliate il modulo resta aperto. Vedi [Errore di accesso e password provvisoria](avvio-password-provvisoria.md).
- Con una sessione già salvata (`connected: true`) l’avvio va dritto alla posta.
- «Cambia» accanto a «Questo computer» rinomina il dispositivo che il server vedrà.
- Il pulsante di Google c’è solo se il server lo offre (`google: true`): si chiama «Continua con Google» se il server accetta anche registrazioni con Google (nel gancio `google` e `signup` insieme), altrimenti «Accedi con Google». Nell’app installata apre il browser del sistema.
- Per uscire: Impostazioni → Account Qamille → «Esci da questo dispositivo»; l’app torna a questa schermata ([Impostazioni: calcolo](impostazioni-calcolo.md)).
- Il server non risponde: vedi [Il server non risponde](avvio-server-non-risponde.md).

## Nell’app installata

L’anteprima nel browser non mostra tutto ciò che fa l’app su Windows:

- Nell’app la finestra non ha cornice: la schermata porta la barra del titolo con i comandi della finestra.

## Codice

- [`desktop/src/components/Onboarding.tsx`](../../../desktop/src/components/Onboarding.tsx)
- [`desktop/src/components/server-connect/ServerConnect.tsx`](../../../desktop/src/components/server-connect/ServerConnect.tsx)
- [`desktop/src/lib/server-connect.ts`](../../../desktop/src/lib/server-connect.ts)
- [`desktop/src/lib/preview.ts`](../../../desktop/src/lib/preview.ts)
- [`desktop/tests/onboarding-professional.mjs`](../../../desktop/tests/onboarding-professional.mjs)
