<!-- Pagina generata da docs/ux-flows/agente: si cambia la definizione del flusso, non questo file. -->

# Stampare ed esportare un messaggio

| | |
|---|---|
| Categoria | Posta: leggere e organizzare |
| Pagina | Posta in arrivo |
| Id | `posta-stampa-esporta` |
| Riproduzione su una macchina autorizzata | `node docs/ux-flows/agente/run.mjs posta-stampa-esporta` |

Da «Altre azioni sul messaggio» si stampa l’email o tutta la conversazione, passando da un’anteprima, e si scarica il messaggio in .eml. Dalla selezione multipla si stampano più messaggi e si scarica un .mbox.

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
  A[«Altre azioni sul messaggio»] -->|«Stampa email»| B[Anteprima di stampa]
  A -->|«Stampa conversazione»| B
  B -->|«Stampa / Salva PDF»| C[Finestra di stampa del sistema]
  B -->|«Chiudi l’anteprima»| D[Messaggio]
  A -->|«Scarica .eml»| E[File salvato: avviso con «Apri» e «Mostra nella cartella»]
```

## Passi

### 1. Apre «Design review moved to 3 pm» e sceglie «Altre azioni sul messaggio» → «Stampa email»

Una finestra grande mostra il messaggio come verrà stampato: intestazioni, data completa, testo e il contatore dei messaggi (1 / 1).

![Apre «Design review moved to 3 pm» e sceglie «Altre azioni sul messaggio» → «Stampa email»](../screenshot/posta-stampa-esporta/01-anteprima-di-stampa.png)

Per un agente

```js
await (async (page) => {
          await row(page, 'Design review moved to 3 pm').click();
          await more(page).click();
          await page.getByRole('menuitem', { name: 'Stampa email' }).click();
          await page.getByRole('dialog', { name: 'Anteprima di stampa dell’email' }).waitFor();
        })(page);
await finish(page, false, 700);
```

### 2. Preme «Chiudi»

Si torna al messaggio.

![Preme «Chiudi»](../screenshot/posta-stampa-esporta/02-chiusa.png)

Per un agente

```js
await (async (page) => {
          await page.getByRole('button', { name: 'Chiudi l’anteprima di stampa' }).click();
          await page.getByRole('dialog', { name: 'Anteprima di stampa dell’email' }).waitFor({ state: 'hidden' });
        })(page);
await finish(page, false, 300);
```

Alla fine del flusso chiudi il contesto con `await context.close()`.

## Varianti e casi limite

- «Stampa / Salva PDF» apre la finestra di stampa del sistema: da lì si sceglie la stampante o «Salva come PDF».
- «Stampa conversazione», quando disponibile, apre l’anteprima con i messaggi della conversazione. La paginazione dipende anche dalla lunghezza del testo.
- «Mostra originale» apre intestazioni e sorgente come testo, con ricerca, scelta tra busta PEC e messaggi contenuti e «Scarica originale .eml».
- «Scarica .eml» salva il messaggio originale; dalla selezione multipla «Scarica .mbox» ne salva più d’uno in un file.
- Mentre un’esportazione è in corso le voci di stampa ed esportazione sono spente.

## Nell’app installata

L’anteprima nel browser non mostra tutto ciò che fa l’app su Windows:

- Il salvataggio di .eml e .mbox passa dalla finestra «Salva con nome» di Windows; nell’anteprima il browser scarica il file.

## Codice

- [`desktop/src/components/PrintPreview.tsx`](../../../desktop/src/components/PrintPreview.tsx)
- [`desktop/src/print.css`](../../../desktop/src/print.css)
- [`desktop/src/lib/preview-export.ts`](../../../desktop/src/lib/preview-export.ts)
- [`desktop/src/App.tsx`](../../../desktop/src/App.tsx)
