<!-- Pagina generata da docs/ux-flows/agente: si cambia la definizione del flusso, non questo file. -->

# Impostazioni: accesso degli agenti (MCP)

| | |
|---|---|
| Categoria | Impostazioni |
| Pagina | Impostazioni › Accesso agenti |
| Id | `impostazioni-agenti` |
| Riproduzione su una macchina autorizzata | `node docs/ux-flows/agente/run.mjs impostazioni-agenti` |

Qamille espone la posta, il calendario e le riunioni agli assistenti esterni tramite MCP. Qui si sceglie il livello di accesso, i permessi di ogni profilo e in quali assistenti installare il collegamento e la skill.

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
  A[Impostazioni → «Accesso agenti»] --> B[«Livello di accesso»]
  B -->|«Salva modifiche»| L[Limite generale salvato]
  B --> B1[Solo lettura]
  B --> B2[Lettura e organizzazione]
  B --> B3[Lettura, organizzazione e invio]
  A --> C[Permessi del profilo: account, calendari, elaborazione AI, eliminazione bozze]
  C --> D[«Salva permessi assistenti»]
  A --> E[«Installa negli assistenti»: collegamento MCP e skill]
  E --> F[«Installa» / «Controlla installazione» per ogni assistente]
```

## Passi

### 1. Apre Impostazioni → «Accesso agenti»

Il limite generale è «Lettura e organizzazione». Il profilo default include tutti gli account e i calendari. Elaborazione AI ed eliminazione definitiva delle bozze sono spente. Il processo è fermo.

![Apre Impostazioni → «Accesso agenti»](../screenshot/impostazioni-agenti/01-accesso-agenti.png)

Per un agente

```js
await (async (page) => {
          await settings(page, 'Accesso agenti');
          await main(page).getByRole('combobox', { name: 'Livello di accesso' }).waitFor();
        })(page);
await finish(page, false, 700);
```

### 2. Apre «Livello di accesso»

Tre livelli: solo lettura, lettura e organizzazione, lettura, organizzazione e invio.

![Apre «Livello di accesso»](../screenshot/impostazioni-agenti/02-livelli.png)

Per un agente

```js
await (async (page) => {
          await main(page).getByRole('combobox', { name: 'Livello di accesso' }).click();
          await page.getByRole('option', { name: 'Solo lettura' }).waitFor();
        })(page);
await finish(page, false, 300);
```

### 3. Scorre fino a «Installa negli assistenti»

Per ogni assistente (Codex, Claude Code…) che cosa si installa e il pulsante per farlo o per controllare l’installazione.

![Scorre fino a «Installa negli assistenti»](../screenshot/impostazioni-agenti/03-installa.png)

Per un agente

```js
await (async (page) => {
          await page.keyboard.press('Escape');
          await main(page).getByRole('heading', { name: 'Installa negli assistenti' }).scrollIntoViewIfNeeded();
          await main(page).getByRole('list', { name: 'Assistenti' }).scrollIntoViewIfNeeded();
        })(page);
await finish(page, false, 500);
```

Alla fine del flusso chiudi il contesto con `await context.close()`.

## Varianti e casi limite

- Ci sono due salvataggi. «Salva modifiche» registra il livello generale, che è il limite massimo. Nell’app «Salva permessi assistenti» registra i permessi del profilo. Nell’anteprima questo secondo pulsante è disabilitato.
- Controlla «Consenti elaborazione AI di messaggi e meeting» e «Consenti eliminazione definitiva delle bozze» per ciascun profilo prima di usarlo.
- Le azioni fatte dagli assistenti portano l’etichetta «Assistente» in Cronologia delle attività.

## Nell’app installata

L’anteprima nel browser non mostra tutto ciò che fa l’app su Windows:

- L’installazione negli assistenti scrive nei loro file di configurazione sul computer: nell’anteprima i pulsanti sono spenti («Anteprima web»).
- Il processo in background dell’MCP esiste solo nell’app installata.

## Codice

- [`desktop/src/components/Settings.tsx`](../../../desktop/src/components/Settings.tsx)
- [`desktop/src/components/McpSettings.tsx`](../../../desktop/src/components/McpSettings.tsx)
- [`desktop/src/components/AssistantInstallers.tsx`](../../../desktop/src/components/AssistantInstallers.tsx)
- [`docs/mcp-specifica.md`](../../../docs/mcp-specifica.md)
