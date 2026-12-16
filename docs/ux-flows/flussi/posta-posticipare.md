<!-- Pagina generata da docs/ux-flows/agente: si cambia la definizione del flusso, non questo file. -->

# Posticipare, dare una scadenza, aspettare una risposta

| | |
|---|---|
| Categoria | Posta: leggere e organizzare |
| Pagina | Posta in arrivo |
| Id | `posta-posticipare` |
| Riproduzione su una macchina autorizzata | `node docs/ux-flows/agente/run.mjs posta-posticipare` |

Tre modi di rimandare un messaggio, tutti da «Altre azioni sul messaggio»: «Posticipa a…» lo toglie da Posta in arrivo fino a una data, «Da fare entro…» gli dà una scadenza e lo mostra in Da fare, «Aspetto una risposta…» lo mette in In attesa. Ogni voce apre un sottomenu con i momenti proposti.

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
  A[Messaggio aperto] --> B[«Altre azioni sul messaggio»]
  B -->|«Posticipa a domani»| P[Posticipati]
  B -->|«Posticipa a…» → un momento| P
  B -->|«Da fare entro…» → un momento| T[Da fare, con la scadenza]
  B -->|«Aspetto una risposta…» → un momento| W[In attesa]
  P -->|«Annulla posticipo»| A
  T -->|«Togli la scadenza»| A
  W -->|«Non aspetto più una risposta»| A
```

## Passi

### 1. Apre «Dinner on Saturday?», poi «Altre azioni sul messaggio» e porta il puntatore su «Posticipa a…»

Il sottomenu elenca i momenti proposti con giorno e ora: Più tardi oggi, Stasera, Domani, Nel fine settimana…

![Apre «Dinner on Saturday?», poi «Altre azioni sul messaggio» e porta il puntatore su «Posticipa a…»](../screenshot/posta-posticipare/01-sottomenu-posticipa.png)

Per un agente

```js
await (async (page) => {
          await row(page, 'Dinner on Saturday?').click();
          await page.getByRole('heading', { name: 'Dinner on Saturday?', level: 2 }).waitFor();
          await more(page).click();
          await page.getByRole('menuitem', { name: 'Posticipa a…' }).hover();
          await page.getByRole('menu', { name: 'Posticipa a…' }).waitFor();
        })(page);
await finish(page, true, 300);
```

### 2. Sceglie «Domani» alle 9, distinto da «Domani sera»

Il messaggio lascia Posta in arrivo; l’avviso «Posticipato» in basso offre «Annulla».

![Sceglie «Domani» alle 9, distinto da «Domani sera»](../screenshot/posta-posticipare/02-posticipato.png)

Per un agente

```js
await (async (page) => {
          await page.getByRole('menu', { name: 'Posticipa a…' }).getByRole('menuitem', { name: /^Domani (?!sera\b)/i }).click();
          await page.getByRole('region', { name: 'Azioni recenti sulle email' }).waitFor();
        })(page);
await finish(page, false, 300);
```

### 3. Apre la cartella «Posticipati»

Il messaggio è lì, e la cartella Posticipati ora conta 1.

![Apre la cartella «Posticipati»](../screenshot/posta-posticipare/03-in-posticipati.png)

Per un agente

```js
await (async (page) => {
          await page.clock.fastForward(15000);
          await page.getByRole('navigation', { name: 'Barra laterale' }).getByRole('button', { name: /^Posticipati/ }).click();
          await row(page, 'Dinner on Saturday?').waitFor();
        })(page);
await finish(page, false, 300);
```

### 4. Torna in Posta in arrivo, apre «Photos from the trip» e sceglie «Altre azioni sul messaggio» → «Da fare entro…»

Lo stesso sottomenu, per la scadenza.

![Torna in Posta in arrivo, apre «Photos from the trip» e sceglie «Altre azioni sul messaggio» → «Da fare entro…»](../screenshot/posta-posticipare/04-sottomenu-da-fare.png)

Per un agente

```js
await (async (page) => {
          await page.getByRole('navigation', { name: 'Barra laterale' }).getByRole('button', { name: /^Posta in arrivo/ }).click();
          await row(page, 'Photos from the trip').click();
          await page.getByRole('heading', { name: 'Photos from the trip', level: 2 }).waitFor();
          await more(page).click();
          await page.getByRole('menuitem', { name: 'Da fare entro…' }).hover();
          await page.getByRole('menu', { name: 'Da fare entro…' }).waitFor();
        })(page);
await finish(page, true, 300);
```

### 5. Sceglie «La settimana prossima» e apre «Da fare»

Il messaggio compare in Da fare con la sua scadenza; il conteggio della cartella sale.

![Sceglie «La settimana prossima» e apre «Da fare»](../screenshot/posta-posticipare/05-in-da-fare.png)

Per un agente

```js
await (async (page) => {
          await page.getByRole('menu', { name: 'Da fare entro…' }).getByRole('menuitem', { name: /^La settimana prossima/ }).click();
          await page.getByRole('navigation', { name: 'Barra laterale' }).getByRole('button', { name: /^Da fare/ }).click();
          await row(page, 'Photos from the trip').waitFor();
        })(page);
await finish(page, false, 300);
```

### 6. Apre «In attesa» e seleziona «Invoice #2291 for October»

C’è già una fattura in attesa di risposta nei dati di esempio. L’avviso «Scadenza aggiornata» riguarda ancora «Photos from the trip».

![Apre «In attesa» e seleziona «Invoice #2291 for October»](../screenshot/posta-posticipare/06-in-attesa.png)

Per un agente

```js
await (async (page) => {
          await page.getByRole('navigation', { name: 'Barra laterale' }).getByRole('button', { name: /^In attesa/ }).click();
          await page.getByRole('heading', { name: 'In attesa', level: 1 }).waitFor();
          await row(page, 'Invoice #2291 for October').click();
          await page.getByRole('heading', { name: 'Invoice #2291 for October', level: 2 }).waitFor();
        })(page);
await finish(page, false, 300);
```

Alla fine del flusso chiudi il contesto con `await context.close()`.

## Varianti e casi limite

- «Posticipa a domani» e «Aspetto una risposta» in cima al menu sono le scelte a un clic, senza sottomenu.
- Su un messaggio già posticipato il menu offre «Annulla posticipo»; con una scadenza «Togli la scadenza»; in attesa «Non aspetto più una risposta».
- «Metti da parte» è una voce con la spunta: mette il messaggio in Da fare, nel gruppo «Un giorno», senza una data; in Posta in arrivo resta dov’era.
- Gli orari proposti seguono il fuso e il formato scelti in Impostazioni → Generali.

## Codice

- [`desktop/src/components/Reader.tsx`](../../../desktop/src/components/Reader.tsx)
- [`desktop/src/lib/schedule.ts`](../../../desktop/src/lib/schedule.ts)
