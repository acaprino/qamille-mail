<!-- Pagina generata da docs/ux-flows/agente: si cambia la definizione del flusso, non questo file. -->

# Vedere che cosa ha fatto Qamille

| | |
|---|---|
| Categoria | Attività |
| Pagina | Attività |
| Id | `attivita-cronologia` |
| Riproduzione su una macchina autorizzata | `node docs/ux-flows/agente/run.mjs attivita-cronologia` |

La cronologia raccoglie azioni sulla posta, sincronizzazioni, indicizzazione ed errori. Il pannello mostra i lavori in corso e quelli recenti. Nella pagina puoi filtrarli e caricarne altri. Un numero accanto alla voce segnala errori non ancora visti.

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
const place = (page, name) => page.getByRole('navigation', { name: 'Navigazione principale' }).getByRole('button', { name });
const meetings = async (page) => {
  await place(page, 'Riunioni').click();
  await page.getByRole('button', { name: 'Registra ora' }).waitFor();
};
```

## Mappa del flusso

```mermaid
flowchart TD
  A[Barra laterale → «Cronologia delle attività»] --> B[Pannello: In corso, Recenti]
  B -->|clic su un’attività con destinazione| C[Il posto a cui si riferisce]
  B -->|«Vedi tutta l’attività»| D[Pagina «Attività»]
  D -->|Tutto / Azioni / Eventi / Errori| E[Elenco filtrato]
  D -->|«Carica altri»| F[Attività più vecchie]
  E -->|nessuna| G[«Niente in questa categoria.»]
```

## Passi

### 1. Fa clic su «Cronologia delle attività» nella barra laterale

In fondo alla barra laterale si apre il pannello «Attività»: ciò che è in corso, quando c’è, e sotto «Recenti» le ultime cose finite, con l’ora. Aprendolo, gli errori risultano visti e il numero accanto alla voce sparisce.

![Fa clic su «Cronologia delle attività» nella barra laterale](../screenshot/attivita-cronologia/01-pannello.png)

Per un agente

```js
await (async (page) => {
          await page.locator('[data-activity=toggle]').click();
          await page.locator('#activity-panel').waitFor();
        })(page);
await finish(page, false, 600);
```

### 2. Preme «Vedi tutta l’attività»

La pagina «Attività» elenca tutta la cronologia per giorno, dal più recente, con il filtro per tipo (Tutto, Azioni, Eventi, Errori).

![Preme «Vedi tutta l’attività»](../screenshot/attivita-cronologia/02-pagina.png)

Per un agente

```js
await (async (page) => {
          await page.getByRole('button', { name: 'Vedi tutta l’attività' }).click();
          await page.getByRole('group', { name: 'Filtra l’attività' }).waitFor();
        })(page);
await finish(page, false, 700);
```

### 3. Sceglie il filtro «Errori»

Resta un errore delle 06:30 per Work. Sotto «Invio non riuscito» si legge «Operazione non riuscita (Server unreachable).».

![Sceglie il filtro «Errori»](../screenshot/attivita-cronologia/03-errori.png)

Per un agente

```js
await (async (page) => {
          await page.getByRole('group', { name: 'Filtra l’attività' }).getByRole('button', { name: 'Errori' }).click();
          await page.locator('[data-activity-seq]').filter({ hasText: 'Invio non riuscito' }).filter({ hasText: 'Server unreachable' }).waitFor();
        })(page);
await finish(page, false, 600);
```

Alla fine del flusso chiudi il contesto con `await context.close()`.

## Varianti e casi limite

- Menu utente in fondo alla barra laterale → «Cronologia delle attività» porta nello stesso posto. Palette dei comandi: «Attività».
- Con la barra laterale ridotta o a cassetto non c’è il pannello: la voce apre direttamente la pagina.
- Un’attività ferma da minuti lo dice: «Nessun aggiornamento da alcuni minuti».
- Le azioni ancora annullabili stanno nell’avviso in basso, non qui: vedi [Completare, archiviare o cestinare](posta-completare-archiviare.md).

## Codice

- [`desktop/src/components/ActivityCenter.tsx`](../../../desktop/src/components/ActivityCenter.tsx)
- [`desktop/src/components/ActivityPage.tsx`](../../../desktop/src/components/ActivityPage.tsx)
- [`desktop/src/lib/activity.ts`](../../../desktop/src/lib/activity.ts)
- [`desktop/src/lib/activity-center.ts`](../../../desktop/src/lib/activity-center.ts)
- [`desktop/src/lib/activity-log.ts`](../../../desktop/src/lib/activity-log.ts)
