<!-- Pagina generata da docs/ux-flows/agente: si cambia la definizione del flusso, non questo file. -->

# Impostazioni: assistente

| | |
|---|---|
| Categoria | Impostazioni |
| Pagina | Impostazioni › Assistente |
| Id | `impostazioni-assistente` |
| Riproduzione su una macchina autorizzata | `node docs/ux-flows/agente/run.mjs impostazioni-assistente` |

In «Scrittura e risposte» scegli dove elaborare i testi. Le regole integrate non equivalgono a un assistente configurato. La trascrizione audio si imposta a parte, in Riunioni.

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
  A[Impostazioni → «Assistente»] --> B[«Provider»]
  B -->|Regole integrate · offline| C[Nessun altro campo]
  B -->|provider con chiave| D[Modello, indirizzo, Chiave API]
  B -->|server Qamille| E[Consenso al provider del server]
  D --> F[«Salva modifiche»]
  E -->|il server cambia provider| G[«Conferma» il nuovo provider]
```

## Passi

### 1. Apre Impostazioni → «Assistente»

La sezione «Scrittura e risposte» con il campo «Provider» e il provider attuale («Regole integrate · offline»).

![Apre Impostazioni → «Assistente»](../screenshot/impostazioni-assistente/01-assistente.png)

Per un agente

```js
await (async (page) => {
          await settings(page, 'Assistente');
          await main(page).getByRole('combobox', { name: 'Provider' }).waitFor();
        })(page);
await finish(page, false, 600);
```

### 2. Apre «Provider»

Le regole integrate sono selezionate. Sono disponibili anche Anthropic, «Compatibile con OpenAI» e Ollama.

![Apre «Provider»](../screenshot/impostazioni-assistente/02-provider.png)

Per un agente

```js
await (async (page) => {
          await main(page).getByRole('combobox', { name: 'Provider' }).click();
          await page.getByRole('option', { name: 'Compatibile con OpenAI', exact: true }).waitFor();
        })(page);
await finish(page, false, 300);
```

### 3. Sceglie «Compatibile con OpenAI»

Compaiono i campi del provider: Modello, Endpoint e Chiave API. «Salva modifiche» si accende.

![Sceglie «Compatibile con OpenAI»](../screenshot/impostazioni-assistente/03-provider-con-chiave.png)

Per un agente

```js
await (async (page) => {
          await page.getByRole('option', { name: 'Compatibile con OpenAI', exact: true }).click();
          await main(page).getByText('Chiave API', { exact: true }).waitFor();
        })(page);
await finish(page, false, 500);
```

Alla fine del flusso chiudi il contesto con `await context.close()`.

## Varianti e casi limite

- Se la destinazione resta la stessa, lascia il campo vuoto per mantenere la chiave. Salvando una nuova destinazione rimuovi la precedente. Non inserire chiavi vere nell’anteprima.
- Con un server collegato che offre un assistente compare il provider «Server Qamille», senza chiave.
- Se il server cambia il provider a cui inoltra, la sezione lo dice e chiede «Conferma» prima di continuare.
- Sotto, «Riassunti delle conversazioni» si accende per ogni account dopo avere letto quale servizio riceve il testo e i limiti giornalieri. Nell’anteprima il servizio è di prova.

## Codice

- [`desktop/src/components/Settings.tsx`](../../../desktop/src/components/Settings.tsx)
- [`desktop/src/components/SummarySettings.tsx`](../../../desktop/src/components/SummarySettings.tsx)
- [`desktop/src/lib/assistant-server.ts`](../../../desktop/src/lib/assistant-server.ts)
- [`desktop/tests/assistant-server-ui.mjs`](../../../desktop/tests/assistant-server-ui.mjs)
