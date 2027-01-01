<!-- Pagina generata da docs/ux-flows/agente: si cambia la definizione del flusso, non questo file. -->

# Completare, archiviare o cestinare un messaggio

| | |
|---|---|
| Categoria | Posta: leggere e organizzare |
| Pagina | Posta in arrivo |
| Id | `posta-completare-archiviare` |
| Riproduzione su una macchina autorizzata | `node docs/ux-flows/agente/run.mjs posta-completare-archiviare` |

Le azioni che tolgono un messaggio dalla vista (Completa, Archivia, Sposta nel cestino) si applicano subito all’elenco e restano annullabili per qualche secondo: un avviso in basso mostra l’azione, il tempo rimasto e «Annulla».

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
  A[Messaggio aperto] -->|«Completa»| B[La riga esce dall’elenco]
  A -->|«Archivia messaggio»| B
  A -->|«Altre azioni sul messaggio» → «Sposta il messaggio nel cestino»| B
  B --> C[Avviso con «Annulla» e tempo rimasto]
  C -->|«Annulla»| D[Il messaggio torna dov’era]
  C -->|il tempo scade| E[Azione confermata: è in Cronologia delle attività]
  B --> F[Il pannello passa al messaggio successivo]
```

## Passi

### 1. Apre «Q4 proposal» e preme «Completa»

La riga lascia Posta in arrivo, il pannello passa al messaggio successivo e in basso compare l’avviso «Segnato come fatto: Q4 proposal» con «Annulla» e la barra del tempo.

![Apre «Q4 proposal» e preme «Completa»](../screenshot/posta-completare-archiviare/01-completato.png)

Per un agente

```js
await (async (page) => {
          await row(page, 'Q4 proposal').click();
          await page.getByRole('toolbar', { name: 'Azioni sul messaggio' }).getByRole('button', { name: 'Completa', exact: true }).click();
          await page.locator('[data-toast-id^="undo:"]:not([inert])').getByRole('button', { name: 'Annulla', exact: true }).waitFor();
        })(page);
await finish(page, false, 300);
```

### 2. Preme «Annulla» nell’avviso

Il messaggio torna in Posta in arrivo, al posto della sua data.

![Preme «Annulla» nell’avviso](../screenshot/posta-completare-archiviare/02-annullato.png)

Per un agente

```js
await (async (page) => {
          await page.locator('[data-toast-id^="undo:"]:not([inert])').getByRole('button', { name: 'Annulla', exact: true }).click();
          await row(page, 'Q4 proposal').waitFor();
        })(page);
await finish(page, false, 300);
```

### 3. Apre «Photos from the trip» e preme «Archivia messaggio»

Il messaggio va in Archivio; l’avviso dice che cosa è stato archiviato.

![Apre «Photos from the trip» e preme «Archivia messaggio»](../screenshot/posta-completare-archiviare/03-archiviato.png)

Per un agente

```js
await (async (page) => {
          await row(page, 'Photos from the trip').click();
          await page.getByRole('heading', { name: 'Photos from the trip', level: 2 }).waitFor();
          await page.getByRole('button', { name: 'Archivia messaggio' }).click();
          await page.locator('[data-toast-id^="undo:"]:not([inert])').getByRole('button', { name: 'Annulla', exact: true }).waitFor();
        })(page);
await finish(page, false, 300);
```

### 4. Lascia scadere il tempo e apre «Archivio»

Passato il tempo per annullare l’avviso sparisce; il messaggio è nella cartella Archivio.

![Lascia scadere il tempo e apre «Archivio»](../screenshot/posta-completare-archiviare/04-in-archivio.png)

Per un agente

```js
await (async (page) => {
          await page.clock.fastForward(15000);
          await page.getByRole('navigation', { name: 'Barra laterale' }).getByRole('button', { name: /^Archivio/ }).click();
          await row(page, 'Photos from the trip').waitFor();
        })(page);
await finish(page, false, 300);
```

### 5. Apre il messaggio archiviato e sceglie «Altre azioni sul messaggio» → «Sposta il messaggio nel cestino»

Stesso schema: la riga esce dalla cartella e l’avviso offre «Annulla».

![Apre il messaggio archiviato e sceglie «Altre azioni sul messaggio» → «Sposta il messaggio nel cestino»](../screenshot/posta-completare-archiviare/05-cestinato.png)

Per un agente

```js
await (async (page) => {
          await row(page, 'Photos from the trip').click();
          await more(page).click();
          await page.getByRole('menuitem', { name: 'Sposta il messaggio nel cestino' }).click();
          await page.locator('[data-toast-id^="undo:"]:not([inert])').getByRole('button', { name: 'Annulla', exact: true }).waitFor();
        })(page);
await finish(page, false, 300);
```

Alla fine del flusso chiudi il contesto con `await context.close()`.

## Varianti e casi limite

- Tastiera, con «Scorciatoie a un tasto» attive: `E` archivia il messaggio aperto. In Inviati e in Archivio «Archivia» è spento, tranne per un messaggio scritto a sé stessi che è ancora in Posta in arrivo.
- In Posta in arrivo «Completa messaggio» e «Fissa messaggio» compaiono al passaggio del puntatore o con il focus da tastiera. La sola selezione lascia libero lo spazio. Su touch restano visibili. Durante la ricerca o la selezione multipla manca «Completa messaggio».
- Il tempo per annullare si sceglie in Impostazioni → Generali → «Tempo per annullare».
- Più azioni vicine stanno in una pila, un avviso per tipo di azione, la più recente davanti. La pila si apre verso l’alto al passaggio del puntatore, con Tab o premendo il numero degli avvisi dietro. La croce chiude l’avviso e lascia l’azione: fino alla scadenza la annulla ancora `Ctrl+Z`. Ciò che non è riuscito sta in cima alla pagina, in ogni sezione, finché non si chiude: due o più conferme non riuscite sono un solo avviso «n azioni non confermate», e «Ignora tutte» le toglie tutte.
- Ciò che aspetta la connessione sta anch’esso in cima alla pagina: un solo avviso dice il motivo e i secondi al prossimo tentativo, con «Rinuncia» accanto a ogni azione. Un errore definitivo offre «Ignora l’azione non riuscita». Ignorare l’avviso non ripete l’azione.
- Se il messaggio appartiene a una cartella diversa da Posta in arrivo ha in più, in «Altre azioni sul messaggio», la voce «Sposta in Posta in arrivo».

## Codice

- [`desktop/src/components/Reader.tsx`](../../../desktop/src/components/Reader.tsx)
- [`desktop/src/components/Notices.tsx`](../../../desktop/src/components/Notices.tsx)
- [`desktop/src/components/UnfinishedActions.tsx`](../../../desktop/src/components/UnfinishedActions.tsx)
- [`desktop/src/lib/undo-notices.ts`](../../../desktop/src/lib/undo-notices.ts)
- [`desktop/src/App.tsx`](../../../desktop/src/App.tsx)
