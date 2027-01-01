<!-- Pagina generata da docs/ux-flows/agente: si cambia la definizione del flusso, non questo file. -->

# Annullare un invio prima della consegna

| | |
|---|---|
| Categoria | Posta: scrivere |
| Pagina | Posta |
| Id | `scrivere-annullare-invio` |
| Riproduzione su una macchina autorizzata | `node docs/ux-flows/agente/run.mjs scrivere-annullare-invio` |

Usa «Annulla» mentre il conto alla rovescia è ancora visibile. Nell’anteprima dura cinque secondi.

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
const composer = (page) => page.locator('.composer-panel');
const checkSubject = async (page, expected) => {
  const field = composer(page).getByRole('textbox', { name: 'Oggetto' });
  await field.waitFor();
  if (await field.inputValue() !== expected) throw new Error('Unexpected draft subject');
};
```

## Mappa del flusso

```mermaid
flowchart TD
  A[Bozza] -->|«Invia»| B[Invio in attesa]
  B -->|«Annulla»| A
  B -->|tempo scaduto| C[Tentativo di invio]
```

## Passi

### 1. Scrive un messaggio di prova

La bozza ha un destinatario, un oggetto e il testo da recuperare.

_Immagine da aggiornare alla prossima acquisizione._

Per un agente

```js
await (async (page) => {
          await page.getByRole('button', { name: 'Nuovo messaggio' }).click();
          const to = composer(page).getByRole('combobox', { name: 'A', exact: true });
          await to.fill('prova@example.test');
          await to.press('Enter');
          await composer(page).getByRole('textbox', { name: 'Oggetto' }).fill('Prova annullamento');
          await composer(page).getByRole('textbox', { name: 'Corpo del messaggio' }).click();
          await page.keyboard.type('Testo da recuperare');
          await composer(page).getByText('Salvato nelle bozze').waitFor();
        })(page);
await finish(page, false, 300);
```

### 2. Preme «Invia» e subito «Annulla» nell’avviso con lo stesso oggetto

Il compositore si riapre e contiene ancora «Testo da recuperare».

_Immagine da aggiornare alla prossima acquisizione._

Per un agente

```js
await (async (page) => {
          await composer(page).getByRole('button', { name: 'Invia', exact: true }).click();
          await page.locator('[data-toast-id^="undo:"]:not([inert])').filter({ hasText: 'Prova annullamento' }).getByRole('button', { name: 'Annulla', exact: true }).click({ timeout: 4000 });
          await composer(page).getByText('Testo da recuperare').waitFor();
        })(page);
await finish(page, false, 300);
```

Alla fine del flusso chiudi il contesto con `await context.close()`.

## Codice

- [`desktop/src/components/Composer.tsx`](../../../desktop/src/components/Composer.tsx)
- [`desktop/src/components/ComposerDock.tsx`](../../../desktop/src/components/ComposerDock.tsx)
- [`desktop/src/ui/DraftTabs.tsx`](../../../desktop/src/ui/DraftTabs.tsx)
- [`desktop/src/lib/composer.ts`](../../../desktop/src/lib/composer.ts)
- [`desktop/src/App.tsx`](../../../desktop/src/App.tsx)
