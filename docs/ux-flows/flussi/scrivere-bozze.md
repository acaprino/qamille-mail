<!-- Pagina generata da docs/ux-flows/agente: si cambia la definizione del flusso, non questo file. -->

# Tenere più bozze aperte e riprenderle

| | |
|---|---|
| Categoria | Posta: scrivere |
| Pagina | Bozze |
| Id | `scrivere-bozze` |
| Riproduzione su una macchina autorizzata | `node docs/ux-flows/agente/run.mjs scrivere-bozze` |

Più messaggi possono restare aperti insieme: ogni bozza è una scheda in fondo alla finestra. Una bozza ridotta lascia libera la pagina e resta a un clic; una chiusa si ritrova nella pagina «Bozze».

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
  A[Compositore aperto] -->|«Riduci la bozza»| B[Solo la scheda in fondo]
  B -->|clic sulla scheda| A
  A -->|«Nuovo messaggio»| C[Seconda scheda]
  C -->|clic su un’altra scheda| A
  A -->|«Salva e chiudi la bozza»| D[Scheda chiusa, bozza in «Bozze»]
  D -->|«Bozze» → clic sulla riga| A
  A -->|«Elimina bozza»| E[Bozza eliminata, avviso con «Annulla»]
```

## Passi

### 1. Apre un nuovo messaggio e scrive l’oggetto

La scheda in fondo prende il nome dall’oggetto.

![Apre un nuovo messaggio e scrive l’oggetto](../screenshot/scrivere-bozze/01-bozza-aperta.png)

Per un agente

```js
await (async (page) => {
          await page.getByRole('button', { name: 'Nuovo messaggio' }).click();
          await composer(page).locator('input:focus').waitFor();
          await composer(page).getByRole('textbox', { name: 'Oggetto' }).fill('Ordine del giorno di lunedì');
          await composer(page).getByText('Salvato nelle bozze').waitFor();
        })(page);
await finish(page, false, 1200);
```

### 2. Preme «Riduci la bozza»

Il compositore si chiude e resta la scheda in fondo alla finestra: la pagina sotto torna tutta visibile.

![Preme «Riduci la bozza»](../screenshot/scrivere-bozze/02-bozza-ridotta.png)

Per un agente

```js
await (async (page) => {
          await composer(page).getByRole('button', { name: 'Riduci la bozza' }).click();
          await composer(page).waitFor({ state: 'hidden' });
        })(page);
await finish(page, false, 300);
```

### 3. Apre un secondo «Nuovo messaggio» e scrive «Preventivo» come oggetto

Le schede sono due; quella attiva è il messaggio aperto.

![Apre un secondo «Nuovo messaggio» e scrive «Preventivo» come oggetto](../screenshot/scrivere-bozze/03-due-schede.png)

Per un agente

```js
await (async (page) => {
          await page.getByRole('button', { name: 'Nuovo messaggio', exact: true }).click();
          await composer(page).locator('input:focus').waitFor();
          await composer(page).getByRole('textbox', { name: 'Oggetto' }).fill('Preventivo');
          await page.getByRole('tablist', { name: 'Schede delle bozze' }).getByRole('tab', { name: /Preventivo/ }).waitFor();
        })(page);
await finish(page, false, 900);
```

### 4. Fa clic sulla scheda «Ordine del giorno di lunedì»

Il compositore passa all’altra bozza, com’era stata lasciata.

![Fa clic sulla scheda «Ordine del giorno di lunedì»](../screenshot/scrivere-bozze/04-cambio-scheda.png)

Per un agente

```js
await (async (page) => {
          await page.getByRole('tablist', { name: 'Schede delle bozze' }).getByRole('tab', { name: /Ordine del giorno/ }).click();
          await checkSubject(page, 'Ordine del giorno di lunedì');
        })(page);
await finish(page, false, 700);
```

### 5. Preme «Salva e chiudi la bozza» e apre «Bozze» nella barra laterale

La pagina Bozze elenca anche «Ordine del giorno di lunedì» e «Preventivo». In fondo resta la scheda «Preventivo».

![Preme «Salva e chiudi la bozza» e apre «Bozze» nella barra laterale](../screenshot/scrivere-bozze/05-pagina-bozze.png)

Per un agente

```js
await (async (page) => {
          await composer(page).getByRole('button', { name: 'Salva e chiudi la bozza' }).click();
          await page.getByRole('navigation', { name: 'Barra laterale' }).getByRole('button', { name: /^Bozze/ }).click();
          await page.getByRole('heading', { name: 'Bozze', level: 1 }).waitFor();
          const list = page.getByRole('list', { name: 'Bozze' });
          await list.getByRole('button', { name: /Ordine del giorno/ }).waitFor();
          await list.getByRole('button', { name: /Preventivo/ }).waitFor();
        })(page);
await finish(page, false, 700);
```

### 6. Fa clic su «Ordine del giorno di lunedì» nell’elenco

La bozza si riapre nel compositore, in una scheda.

![Fa clic su «Ordine del giorno di lunedì» nell’elenco](../screenshot/scrivere-bozze/06-bozza-ripresa.png)

Per un agente

```js
await (async (page) => {
          await page.getByRole('list', { name: 'Bozze' }).getByRole('button', { name: /Ordine del giorno/ }).click();
          await checkSubject(page, 'Ordine del giorno di lunedì');
        })(page);
await finish(page, false, 900);
```

### 7. Preme «Elimina bozza»

«Ordine del giorno di lunedì» sparisce dall’elenco e dalle schede. Restano due bozze e la scheda «Preventivo». L’avviso «Bozza eliminata» offre «Annulla».

![Preme «Elimina bozza»](../screenshot/scrivere-bozze/07-bozza-eliminata.png)

Per un agente

```js
await (async (page) => {
          await composer(page).getByRole('button', { name: 'Elimina bozza' }).click();
          await page.locator('[data-toast-id^="undo:"]:not([inert])').filter({ hasText: 'Ordine del giorno' }).getByRole('button', { name: 'Annulla', exact: true }).waitFor();
          await page.getByRole('list', { name: 'Bozze' }).getByRole('button', { name: /Ordine del giorno/ }).waitFor({ state: 'hidden' });
          await page.getByRole('tab', { name: /Ordine del giorno/ }).waitFor({ state: 'hidden' });
          await page.getByRole('tab', { name: /Preventivo/ }).waitFor();
        })(page);
await finish(page, false, 300);
```

Alla fine del flusso chiudi il contesto con `await context.close()`.

## Varianti e casi limite

- Con molte schede la striscia scorre: «Scorri le schede indietro» e «Scorri le schede in avanti».
- Ogni scheda ha la sua X: «Salva e chiudi» seguito dall’oggetto.
- Se la stessa bozza è stata cambiata altrove (un altro computer), il compositore offre «Salva modifiche come nuova bozza» o «Scarta solo le modifiche locali e chiudi».
- Un messaggio nuovo chiuso senza toccarlo non lascia una bozza.
- Con «Blocca immagini remote» acceso, le immagini esterne di una bozza iniziata altrove sono riquadri grigi finché premi «Carica immagini». Nel messaggio inviato restano.
- Senza bozze la pagina mostra «Ancora nessuna bozza» con «Nuovo messaggio».

## Codice

- [`desktop/src/components/Composer.tsx`](../../../desktop/src/components/Composer.tsx)
- [`desktop/src/components/ComposerDock.tsx`](../../../desktop/src/components/ComposerDock.tsx)
- [`desktop/src/ui/DraftTabs.tsx`](../../../desktop/src/ui/DraftTabs.tsx)
- [`desktop/src/lib/composer.ts`](../../../desktop/src/lib/composer.ts)
- [`desktop/src/App.tsx`](../../../desktop/src/App.tsx)
- [`desktop/tests/composer-tabs.mjs`](../../../desktop/tests/composer-tabs.mjs)
