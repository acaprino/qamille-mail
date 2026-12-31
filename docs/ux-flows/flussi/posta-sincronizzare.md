<!-- Pagina generata da docs/ux-flows/agente: si cambia la definizione del flusso, non questo file. -->

# Sincronizzare la posta

| | |
|---|---|
| Categoria | Posta: leggere e organizzare |
| Pagina | Posta |
| Id | `posta-sincronizzare` |
| Riproduzione su una macchina autorizzata | `node docs/ux-flows/agente/run.mjs posta-sincronizzare` |

Qamille sincronizza da sé; il pulsante nella barra del titolo lo chiede subito. L’avanzamento sta nel pannello delle attività della barra laterale, non in un avviso; un errore invece resta scritto nella striscia di stato sotto la barra del titolo, con «Riprova».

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
const row = (page, subject) => page.locator('.mail-row', { hasText: subject }).locator('[data-slot=item-row-button]');
const more = (page) => page.getByRole('button', { name: 'Altre azioni sul messaggio' });
```

## Mappa del flusso

```mermaid
flowchart TD
  A[«Sincronizza posta»] --> B[Attività «in corso» nella barra laterale]
  B -->|riuscita| C[Elenco aggiornato, attività tra le recenti]
  B -->|fallita| D[Striscia «Sincronizzazione non riuscita» con «Riprova»]
  D -->|«Riprova»| B
```

## Passi

### 1. Preme «Sincronizza posta» nella barra del titolo

L’anteprima simula la richiesta e mostra «La posta in arrivo è aggiornata». Non interroga le caselle reali.

![Preme «Sincronizza posta» nella barra del titolo](../screenshot/posta-sincronizzare/01-sincronizzata.png)

Per un agente

```js
await (async (page) => {
          await page.getByRole('button', { name: 'Sincronizza posta' }).click();
          await page.getByText('La posta in arrivo è aggiornata', { exact: true }).waitFor();
        })(page);
await finish(page, false, 300);
```

### 2. Apre «Cronologia delle attività» nella barra laterale

Il pannello «Attività» elenca ciò che è in corso e, sotto «Recenti», le attività appena finite, con «Vedi tutta l’attività»; nell’app vi compare anche la sincronizzazione, che nell’anteprima finisce subito e non compare: l’esito è l’avviso «La posta in arrivo è aggiornata».

![Apre «Cronologia delle attività» nella barra laterale](../screenshot/posta-sincronizzare/02-pannello-attivita.png)

Per un agente

```js
await (async (page) => {
          await page.locator('[data-activity=toggle]').click();
          await page.locator('#activity-panel').waitFor();
        })(page);
await finish(page, false, 600);
```

Alla fine del flusso chiudi il contesto con `await context.close()`.

## Varianti e casi limite

- Palette dei comandi: «Sincronizza posta» (assente mentre una sincronizzazione è in corso, come è spento il pulsante della barra del titolo).
- Se fallisce: un solo avviso, con ogni casella e il suo motivo (uno comune a più caselle si legge una volta, dopo i loro indirizzi), la striscia di stato sotto la barra del titolo con «Riprova» e la cronologia per consultare i dettagli disponibili. Quando manca la connessione l’avviso va via da solo dopo dieci secondi; la striscia resta.

## Codice

- [`desktop/src/App.tsx`](../../../desktop/src/App.tsx)
- [`desktop/src/lib/mail-sync.ts`](../../../desktop/src/lib/mail-sync.ts)
- [`desktop/src/components/ActivityCenter.tsx`](../../../desktop/src/components/ActivityCenter.tsx)
