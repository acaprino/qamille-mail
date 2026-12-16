<!-- Pagina generata da docs/ux-flows/agente: si cambia la definizione del flusso, non questo file. -->

# La palette dei comandi

| | |
|---|---|
| Categoria | Finestra e navigazione |
| Pagina | Finestra |
| Id | `finestra-palette-comandi` |
| Riproduzione su una macchina autorizzata | `node docs/ux-flows/agente/run.mjs finestra-palette-comandi` |

La palette dei comandi raggiunge dalla tastiera le pagine e i comandi principali della finestra.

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
const sidebar = (page) => page.getByRole('navigation', { name: 'Barra laterale' });
const palette = (page) => page.getByRole('dialog', { name: 'Palette comandi' });
```

## Mappa del flusso

```mermaid
flowchart TD
  A[Qualsiasi pagina] -->|pulsante «Palette comandi», o Ctrl+Maiusc+K| B[Palette: comandi e navigazione]
  B -->|scrive| C[Elenco filtrato]
  C -->|↑ ↓ e Invio, o clic| D[Comando eseguito, palette chiusa]
  B -->|Esc| A
```

## Passi

### 1. Preme «Palette comandi» nella barra del titolo

Una finestra al centro: un campo, i comandi («Cerca nella posta», «Nuovo messaggio», «Sincronizza posta») e la navigazione. In fondo i tasti: ↑ ↓ per spostarsi, Invio per eseguire, Esc per chiudere.

![Preme «Palette comandi» nella barra del titolo](../screenshot/finestra-palette-comandi/01-palette.png)

Per un agente

```js
await (async (page) => {
          await page.getByRole('button', { name: 'Palette comandi' }).click();
          await palette(page).getByRole('option', { name: 'Nuovo messaggio' }).waitFor();
        })(page);
await finish(page, false, 300);
```

### 2. Scrive «cal»

L’elenco si riduce a «Calendario», già scelto.

![Scrive «cal»](../screenshot/finestra-palette-comandi/02-filtrata.png)

Per un agente

```js
await (async (page) => {
          await palette(page).getByRole('combobox', { name: 'Palette comandi' }).fill('cal');
          await palette(page).getByRole('option', { name: 'Calendario' }).waitFor();
        })(page);
await finish(page, false, 300);
```

### 3. Preme Invio

La palette si chiude e si apre il Calendario.

![Preme Invio](../screenshot/finestra-palette-comandi/03-calendario.png)

Per un agente

```js
await (async (page) => {
          await page.keyboard.press('Enter');
          await page.getByRole('main', { name: 'Calendario' }).waitFor();
        })(page);
await finish(page, false, 300);
```

Alla fine del flusso chiudi il contesto con `await context.close()`.

## Varianti e casi limite

- Ctrl+Maiusc+K apre la palette quando lo spazio di lavoro è pronto. Prima chiudi eventuali finestre di dialogo o l’anteprima di stampa.
- Le voci: «Cerca nella posta», «Nuovo messaggio», «Sincronizza posta» (quando non sta già sincronizzando) e, sotto «Navigazione», Posta in arrivo, Calendario, Rubrica, Riunioni, Assistente, Attività, Impostazioni.
- Un testo che non trova nulla lascia l’elenco vuoto: Esc chiude senza fare niente.

## Codice

- [`desktop/src/App.tsx`](../../../desktop/src/App.tsx)
- [`desktop/src/ui/AppShell.tsx`](../../../desktop/src/ui/AppShell.tsx)
- [`desktop/src/components/Sidebar.tsx`](../../../desktop/src/components/Sidebar.tsx)
