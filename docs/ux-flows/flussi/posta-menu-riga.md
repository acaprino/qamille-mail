<!-- Pagina generata da docs/ux-flows/agente: si cambia la definizione del flusso, non questo file. -->

# Usare il menu del tasto destro su una riga

| | |
|---|---|
| Categoria | Posta: leggere e organizzare |
| Pagina | Posta in arrivo |
| Id | `posta-menu-riga` |
| Riproduzione su una macchina autorizzata | `node docs/ux-flows/agente/run.mjs posta-menu-riga` |

Il tasto destro su una riga apre un menu nativo di Windows con le azioni del messaggio. Il menu non è disegnato nella pagina: lo disegna Tauri, e l’anteprima nel browser non lo mostra.

## Punto di partenza

Posta in arrivo. L’anteprima non ha il menu nativo: l’agente dichiara in `window.__previewRowMenu.choice` la voce che il menu «risponde».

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
  A[Tasto destro su una riga] --> B{La riga è tra quelle spuntate?}
  B -->|no| C[Menu per quel messaggio]
  B -->|sì| D[Menu per tutti i selezionati, senza Rispondi/Inoltra]
  C --> E[Rispondi · Rispondi a tutti · Inoltra]
  C --> F[Archivia · Sposta nel cestino · Completa · Posticipa a domani]
  C --> G[Segna come letto / non letto · Fissa / Rimuovi fissaggio]
  F --> H[Avviso con «Annulla»]
```

## Passi

### 1. Fa clic con il tasto destro su «Photos from the trip» e sceglie «Archivia»

Nell’app il menu compare sotto il puntatore. Scelta «Archivia», la riga esce dall’elenco e compare l’avviso con «Annulla», come dal pannello di lettura.

![Fa clic con il tasto destro su «Photos from the trip» e sceglie «Archivia»](../screenshot/posta-menu-riga/01-archiviato-dal-menu.png)

Per un agente

```js
await (async (page) => {
          // The entry the native menu answers: reply, reply-all, forward, archive, moveToTrash, markAsDone, snooze,
          // markAsSeen, markAsUnseen, pin, unpin, moveToInbox (lib/row-menu.ts).
          await page.evaluate(() => { window.__previewRowMenu = { calls: [], choice: 'archive' }; });
          await row(page, 'Photos from the trip').click({ button: 'right' });
          await page.getByRole('region', { name: 'Azioni recenti sulle email' }).waitFor();
        })(page);
await finish(page, false, 300);
```

Alla fine del flusso chiudi il contesto con `await context.close()`.

## Varianti e casi limite

- Le voci, in ordine: Rispondi, Rispondi a tutti, Inoltra · Archivia, Sposta nel cestino, Completa, Posticipa a domani · Segna come letto e/o Segna come non letto · Fissa o Rimuovi fissaggio · Sposta in Posta in arrivo (solo fuori da Posta in arrivo) · Crea regola (solo per un messaggio ricevuto) e Mostra originale.
- «Crea regola» apre l’editor con la casella e il mittente del messaggio. «Anteprima» mostra che cosa cambierebbe, «Salva regola» vale per la posta che arriva e «Applica ai messaggi in anteprima» per quella precedente, dopo una conferma. Le regole si gestiscono in Impostazioni → Posta → Regole.
- Con più righe spuntate il menu di una di quelle righe agisce su tutte e omette le risposte. Su una riga non spuntata agisce soltanto su quella.
- Mentre un messaggio aspetta il backend le voci che lo cambiano sono spente.
- Le voci chieste al menu restano in `window.__previewRowMenu.calls`: un agente le legge da lì per controllarle.

## Nell’app installata

L’anteprima nel browser non mostra tutto ciò che fa l’app su Windows:

- Il menu è un menu di Windows (`desktop/src-tauri/src/row_menu.rs`), sotto il puntatore: nell’anteprima non c’è niente da fotografare.

## Codice

- [`desktop/src/lib/row-menu.ts`](../../../desktop/src/lib/row-menu.ts)
- [`desktop/src/App.tsx`](../../../desktop/src/App.tsx)
- [`desktop/tests/row-menu.mjs`](../../../desktop/tests/row-menu.mjs)
