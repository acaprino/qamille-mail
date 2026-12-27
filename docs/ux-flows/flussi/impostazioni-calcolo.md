<!-- Pagina generata da docs/ux-flows/agente: si cambia la definizione del flusso, non questo file. -->

# Impostazioni: collegarsi a un server di calcolo

| | |
|---|---|
| Categoria | Impostazioni |
| Pagina | Impostazioni › Calcolo |
| Id | `impostazioni-calcolo` |
| Riproduzione su una macchina autorizzata | `node docs/ux-flows/agente/run.mjs impostazioni-calcolo` |

Indicizzazione, ricerca per significato e trascrizione girano su un server Qamille. Una procedura guidata lo collega: si scrive l’indirizzo, Qamille lo verifica, si leggono le condizioni e si accede con il proprio account.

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
  A[Impostazioni → «Calcolo»] -->|«Collegati a un server»| B[Indirizzo del server]
  B --> C{Verifica}
  C -->|non risponde / non è Qamille / versione incompatibile| B
  C -->|«Server Qamille trovato»| D[«Avanti»: «Prima di collegarti» → «Acconsento, continua»]
  D --> E[Accesso: utente e password]
  E -->|password sbagliata| E
  E -->|password temporanea| F[Nuova password]
  E -->|troppi dispositivi| G[Disattiva un dispositivo]
  E -->|ok| H[Collegato: calcolo sul server]
```

## Passi

### 1. Apre Impostazioni → «Calcolo»

Lo stato attuale («Nessun server»), a che cosa serve il server e «Collegati a un server».

![Apre Impostazioni → «Calcolo»](../screenshot/impostazioni-calcolo/01-calcolo.png)

Per un agente

```js
await (async (page) => {
          await settings(page, 'Calcolo');
          await main(page).getByRole('button', { name: 'Collegati a un server' }).waitFor();
        })(page);
await finish(page, false, 600);
```

### 2. Preme «Collegati a un server» e scrive l’indirizzo

Qamille prova il server mentre si scrive e dice l’esito sotto il campo: «Server Qamille trovato».

![Preme «Collegati a un server» e scrive l’indirizzo](../screenshot/impostazioni-calcolo/02-indirizzo.png)

Per un agente

```js
await (async (page) => {
          await main(page).getByRole('button', { name: 'Collegati a un server' }).click();
          await page.getByLabel(/Indirizzo/).fill('https://calcolo.ufficio.it');
          await page.getByText(/Server Qamille trovato/).waitFor();
        })(page);
await finish(page, false, 900);
```

### 3. Preme «Avanti»

«Prima di collegarti» descrive i dati usati per il calcolo. Controlla anche le condizioni per la sincronizzazione delle caselle e l’eventuale inoltro a un provider esterno. La prova si ferma prima di «Acconsento, continua».

![Preme «Avanti»](../screenshot/impostazioni-calcolo/03-consenso.png)

Per un agente

```js
await (async (page) => {
          await page.getByRole('button', { name: 'Avanti', exact: true }).click();
        })(page);
await finish(page, false, 700);
```

Alla fine del flusso chiudi il contesto con `await context.close()`.

## Varianti e casi limite

- Esiti della verifica: server non raggiungibile, non è un server Qamille, versione incompatibile.
- All’accesso: password sbagliata, password temporanea da cambiare, limite di dispositivi raggiunto (se ne disattiva uno).
- Per un server con un certificato della propria organizzazione si apre «Autorità di certificazione personalizzata», si incolla il «Certificato PEM della tua organizzazione» e si preme «Usa questo certificato».
- Da collegati la sezione mostra il server, che cosa fa («Ricerca per significato», «Trascrizione delle riunioni», «Assistente»: attiva, in preparazione o non configurata, senza nomi né misure di modelli), i propri dispositivi («Disattiva»), «Cambia password», «Esci da questo dispositivo» ed «Elimina account». Come si ottiene ogni funzione lo decide chi gestisce il server, nella sua pagina `/admin`.
- Nell’edizione Professional il server è già pronto: la sezione si chiama «Account Qamille», non ha la scelta del calcolo né le funzioni del server e mostra l’abbonamento, il consumo del mese, i piani e l’account.

## Codice

- [`desktop/src/components/Settings.tsx`](../../../desktop/src/components/Settings.tsx)
- [`desktop/src/components/ComputeSettings.tsx`](../../../desktop/src/components/ComputeSettings.tsx)
- [`desktop/src/components/server-connect/ServerConnect.tsx`](../../../desktop/src/components/server-connect/ServerConnect.tsx)
- [`desktop/src/components/SubscriptionPanel.tsx`](../../../desktop/src/components/SubscriptionPanel.tsx)
- [`desktop/src/lib/server-connect.ts`](../../../desktop/src/lib/server-connect.ts)
- [`desktop/tests/server-connect.mjs`](../../../desktop/tests/server-connect.mjs)
- [`docs/server-sul-pc.md`](../../../docs/server-sul-pc.md)
