<!-- Pagina generata da docs/ux-flows/agente: si cambia la definizione del flusso, non questo file. -->

# Agire su più messaggi insieme

| | |
|---|---|
| Categoria | Posta: leggere e organizzare |
| Pagina | Posta in arrivo |
| Id | `posta-selezione-multipla` |
| Riproduzione su una macchina autorizzata | `node docs/ux-flows/agente/run.mjs posta-selezione-multipla` |

Il pulsante «Seleziona messaggi» mette una casella su ogni riga e una barra di azioni sopra l’elenco: archivia, cestina, completa, segna come letto o non letto, stampa, scarica in .mbox.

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
  A[Elenco] -->|«Seleziona messaggi»| B[Caselle sulle righe, barra delle azioni spenta]
  B -->|spunta una o più righe| C[«n selezionati», azioni accese]
  B -->|«Seleziona i messaggi caricati»| C
  C -->|Archivia / Sposta nel cestino / Completa| D[Righe fuori dall’elenco, avviso con «Annulla»]
  C -->|Segna come letto / non letto| E[Righe lette o non lette]
  C -->|Stampa selezionati| F[Anteprima di stampa]
  C -->|Scarica .mbox| G[File salvato]
  C -->|«Annulla selezione»| A
```

## Passi

### 1. Preme «Seleziona messaggi»

Ogni riga ha una casella; sopra l’elenco la barra «0 selezionati» ha le azioni spente e la casella «Seleziona i messaggi caricati».

![Preme «Seleziona messaggi»](../screenshot/posta-selezione-multipla/01-selezione-vuota.png)

Per un agente

```js
await (async (page) => {
          await page.getByRole('button', { name: 'Seleziona messaggi' }).click();
          await page.getByRole('toolbar', { name: 'Azioni sui messaggi selezionati' }).waitFor();
        })(page);
await finish(page, false, 300);
```

### 2. Spunta «Design review moved to 3 pm» e «Dinner on Saturday?»

La barra dice «2 selezionati» e le azioni si accendono.

![Spunta «Design review moved to 3 pm» e «Dinner on Saturday?»](../screenshot/posta-selezione-multipla/02-due-selezionati.png)

Per un agente

```js
await (async (page) => {
          // Sigrid's checkbox: the <input> is visually hidden, the click goes on [data-slot=checkbox].
          await page.locator('.mail-row', { hasText: 'Design review moved to 3 pm' }).locator('[data-slot=checkbox]').click();
          await page.locator('.mail-row', { hasText: 'Dinner on Saturday?' }).locator('[data-slot=checkbox]').click();
          await page.getByRole('status').filter({ hasText: '2 selezionati' }).waitFor();
        })(page);
await finish(page, false, 300);
```

### 3. Preme «Archivia» nella barra

La selezione torna a zero. In basso ci sono due avvisi «Archiviato», ognuno con il suo «Annulla». Il riepilogo conferma solo la coda locale. Il server può ancora restituire un errore.

_Immagine da aggiornare alla prossima acquisizione._

Per un agente

```js
await (async (page) => {
          await page.getByRole('toolbar', { name: 'Azioni sui messaggi selezionati' }).getByRole('button', { name: 'Archivia' }).click();
          const stack = page.getByRole('region', { name: 'Azioni recenti sulle email' });
          for (const subject of [/Design review moved/, /Dinner on Saturday/]) {
            await stack.getByRole('button', { name: subject }).click({ trial: true, timeout: 1500 });
          }
        })(page);
await finish(page, false, 300);
```

### 4. Preme subito i due «Annulla», cominciando da quello più in basso.

Tornano entrambe le righe. Nessun avviso intercetta il clic e la pila si svuota.

Per un agente

```js
await (async (page) => {
          const stack = page.getByRole('region', { name: 'Azioni recenti sulle email' });
          const undo = stack.getByRole('button', { name: /^Annulla:/ });
          await undo.nth(1).click({ timeout: 1500 });
          await undo.first().click({ timeout: 1500 });
          await row(page, 'Design review moved').waitFor();
          await row(page, 'Dinner on Saturday').waitFor();
          await stack.waitFor({ state: 'hidden' });
        })(page);
await finish(page, false, 300);
```

Alla fine del flusso chiudi il contesto con `await context.close()`.

## Varianti e casi limite

- Ogni clic su una casella spunta o toglie solo quella riga; per prenderle tutte c’è «Seleziona i messaggi caricati».
- «Seleziona i messaggi caricati» prende tutte le righe caricate; in «Da fare» include anche quelle di un gruppo chiuso, e la barra dice quante sono. Controlla il totale prima di agire. In «Conversazioni» l’azione riguarda tutti i messaggi della riga presenti nella vista. La barra distingue righe ed email.
- Tasto destro su una riga spuntata: il menu agisce su tutte le righe selezionate (vedi [Menu del tasto destro](posta-menu-riga.md)).
- Cambiare cartella, account o ricerca svuota la selezione.

## Codice

- [`desktop/src/components/MailList.tsx`](../../../desktop/src/components/MailList.tsx)
- [`desktop/src/App.tsx`](../../../desktop/src/App.tsx)
