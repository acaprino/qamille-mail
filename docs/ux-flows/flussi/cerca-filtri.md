<!-- Pagina generata da docs/ux-flows/agente: si cambia la definizione del flusso, non questo file. -->

# Filtrare la ricerca

| | |
|---|---|
| Categoria | Posta: cercare |
| Pagina | Posta |
| Id | `cerca-filtri` |
| Riproduzione su una macchina autorizzata | `node docs/ux-flows/agente/run.mjs cerca-filtri` |

Il pannello sotto il campo scrive la ricerca per la persona: un filtro rapido o una persona aggiungono il loro operatore al campo; «Filtri avanzati» apre un modulo con mittente, destinatario, periodo, allegato, cartella e stato.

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
const field = (page) => page.getByRole('searchbox', { name: 'Cerca email' });
const panel = (page) => page.locator('#search-filters-popover');
```

## Mappa del flusso

```mermaid
flowchart TD
  A[Pannello della ricerca] -->|filtro rapido| B[Operatore nel campo, risultati subito]
  A -->|una persona| B
  A -->|«Filtri avanzati»| C[Modulo: Da, A, Quando, Allegato, Cartella, Stato, Ordina per]
  C -->|«Applica»| B
  C -->|«Azzera» svuota i criteri del modulo| C
  B -->|icona «Filtri di ricerca» sopra i risultati| A
```

## Passi

### 1. Apre il pannello e sceglie il filtro rapido «Con allegato»

Il campo riceve l’operatore del filtro (`has:attachment`), i risultati mostrano solo i messaggi con allegati e il pannello resta aperto con il filtro tra quelli applicati.

![Apre il pannello e sceglie il filtro rapido «Con allegato»](../screenshot/cerca-filtri/01-filtro-rapido.png)

Per un agente

```js
await (async (page) => {
          await field(page).click();
          await panel(page).getByRole('button', { name: 'Con allegato' }).click();
          await page.getByRole('heading', { name: 'Risultati di ricerca', level: 1 }).waitFor();
        })(page);
await finish(page, false, 900);
```

### 2. Nel pannello, rimasto aperto, apre «Filtri avanzati»

In cima resta «Con allegato» con una X per toglierlo. Il modulo mostra i criteri principali. «Altri filtri» ne apre altri.

![Nel pannello, rimasto aperto, apre «Filtri avanzati»](../screenshot/cerca-filtri/02-filtri-avanzati.png)

Per un agente

```js
await (async (page) => {
          await panel(page).getByRole('button', { name: 'Filtri avanzati' }).click();
          await panel(page).getByRole('button', { name: 'Applica' }).waitFor();
        })(page);
await finish(page, false, 300);
```

### 3. Sceglie «Cartella»

L’elenco propone le cartelle in cui limitare la ricerca.

![Sceglie «Cartella»](../screenshot/cerca-filtri/03-filtro-cartella.png)

Per un agente

```js
await (async (page) => {
          await panel(page).getByRole('combobox', { name: 'Cartella' }).click();
          await page.getByRole('option', { name: 'Posta in arrivo', exact: true }).waitFor();
        })(page);
await finish(page, false, 300);
```

### 4. Sceglie «Posta in arrivo» e preme «Applica»

Il pannello si chiude e il campo riceve il nuovo criterio (`in:`); qui i risultati restano i due messaggi con allegato, che stanno entrambi in Posta in arrivo.

![Sceglie «Posta in arrivo» e preme «Applica»](../screenshot/cerca-filtri/04-applicato.png)

Per un agente

```js
await (async (page) => {
          await page.getByRole('option', { name: 'Posta in arrivo' }).click();
          await panel(page).getByRole('button', { name: 'Applica' }).click();
          await panel(page).waitFor({ state: 'hidden' });
          await page.locator('[data-mail-open]', { hasText: 'Invoice #2291' }).waitFor();
        })(page);
await finish(page, false, 900);
```

Alla fine del flusso chiudi il contesto con `await context.close()`.

## Varianti e casi limite

- I filtri rapidi sono: Non letti, Con allegato, Oggi, Ultimi 7 giorni, Fissati, Da fare.
- «Altri filtri» aggiunge oggetto, testo, Cc, account, etichetta e categoria. «Azzera» svuota i criteri del modulo e lascia invariato l’ordinamento. Conferma con «Applica».
- Dopo una proposta scelta in «Non la trovo», sopra i risultati compare «Annulla modifica», che rimette la ricerca di prima.
- Tastiera: freccia giù dal campo porta il fuoco nel pannello.

## Codice

- [`desktop/src/components/SearchBar.tsx`](../../../desktop/src/components/SearchBar.tsx)
- [`desktop/src/components/SearchFilters.tsx`](../../../desktop/src/components/SearchFilters.tsx)
- [`desktop/src/lib/search.ts`](../../../desktop/src/lib/search.ts)
- [`desktop/src/App.tsx`](../../../desktop/src/App.tsx)
- [`docs/ricerca-email-specifica.md`](../../../docs/ricerca-email-specifica.md)
