<!-- Pagina generata da docs/ux-flows/agente: si cambia la definizione del flusso, non questo file. -->

# Rispondere e inoltrare

| | |
|---|---|
| Categoria | Posta: scrivere |
| Pagina | Posta in arrivo |
| Id | `scrivere-rispondere` |
| Riproduzione su una macchina autorizzata | `node docs/ux-flows/agente/run.mjs scrivere-rispondere` |

Le tre risposte stanno in testa al pannello di lettura. Aprono il compositore con destinatari, oggetto e messaggio citato già pronti; la firma sta sopra o sotto la citazione secondo le impostazioni.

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
  A[Messaggio aperto] -->|«Rispondi», o R| B[Compositore: A = Reply-To o mittente, oggetto «Re:»]
  A -->|«Rispondi a tutti»| C[Compositore: A = indirizzi di risposta e destinatari, Cc = copie]
  A -->|«Inoltra»| D[Compositore: A vuoto, oggetto «Fwd:», messaggio citato e i suoi allegati]
  B --> E[Testo sopra il messaggio citato]
  C --> E
  D --> E
  E -->|«Invia»| F[Avviso con «Annulla», prima dell’invio]
```

## Passi

### 1. Apre «Q4 proposal» e preme «Rispondi»

Il compositore si apre con il mittente in «A» e l’oggetto «Re: …»; sotto il corpo c’è «Posizione della firma» e, più in basso, il riquadro «Messaggio citato».

![Apre «Q4 proposal» e preme «Rispondi»](../screenshot/scrivere-rispondere/01-risposta.png)

Per un agente

```js
await (async (page) => {
          await row(page, 'Q4 proposal').click();
          await page.getByRole('toolbar', { name: 'Azioni sul messaggio' }).getByRole('button', { name: 'Rispondi', exact: true }).click();
          await composer(page).getByRole('textbox', { name: 'Corpo del messaggio' }).waitFor();
        })(page);
await finish(page, false, 900);
```

### 2. Scrive la risposta

Il testo va sopra la citazione; la bozza si salva da sola.

![Scrive la risposta](../screenshot/scrivere-rispondere/02-risposta-scritta.png)

Per un agente

```js
await (async (page) => {
          await composer(page).getByRole('textbox', { name: 'Corpo del messaggio' }).click();
          await page.keyboard.type('Grazie Maria, ti mando i commenti entro giovedì.');
        })(page);
await finish(page, false, 1200);
```

### 3. Chiude la risposta con «Salva e chiudi la bozza» e preme «Inoltra»

Un nuovo compositore con oggetto «Fwd: …», «A» vuoto e il messaggio originale citato; gli allegati del messaggio sono già nella bozza.

![Chiude la risposta con «Salva e chiudi la bozza» e preme «Inoltra»](../screenshot/scrivere-rispondere/03-inoltro.png)

Per un agente

```js
await (async (page) => {
          await composer(page).getByRole('button', { name: 'Salva e chiudi la bozza' }).click();
          await composer(page).waitFor({ state: 'hidden' });
          await page.getByRole('toolbar', { name: 'Azioni sul messaggio' }).getByRole('button', { name: 'Inoltra' }).click();
          await composer(page).getByRole('textbox', { name: 'Corpo del messaggio' }).waitFor();
        })(page);
await finish(page, false, 900);
```

Alla fine del flusso chiudi il contesto con `await context.close()`.

## Varianti e casi limite

- Tastiera, con «Scorciatoie a un tasto» attive: `R` risponde al messaggio aperto.
- «Rispondi» usa gli indirizzi Reply-To, se presenti, altrimenti il mittente. «Rispondi a tutti» aggiunge i destinatari e le copie eliminando doppioni e indirizzi propri. Se «A» resterebbe vuoto, ripristina gli indirizzi di risposta.
- Le stesse tre voci sono nel menu del tasto destro della riga.
- In una conversazione ogni risposta ha i suoi pulsanti: si risponde a quel messaggio, non all’ultimo.

## Codice

- [`desktop/src/components/Composer.tsx`](../../../desktop/src/components/Composer.tsx)
- [`desktop/src/components/ComposerDock.tsx`](../../../desktop/src/components/ComposerDock.tsx)
- [`desktop/src/ui/DraftTabs.tsx`](../../../desktop/src/ui/DraftTabs.tsx)
- [`desktop/src/lib/composer.ts`](../../../desktop/src/lib/composer.ts)
- [`desktop/src/App.tsx`](../../../desktop/src/App.tsx)
- [`desktop/src/lib/reply-all.ts`](../../../desktop/src/lib/reply-all.ts)
- [`app/src/domain/model.rs`](../../../app/src/domain/model.rs)
- [`desktop/src/components/Reader.tsx`](../../../desktop/src/components/Reader.tsx)
