<!-- Pagina generata da docs/ux-flows/agente: si cambia la definizione del flusso, non questo file. -->

# Impostazioni: firme e alias

| | |
|---|---|
| Categoria | Impostazioni |
| Pagina | Impostazioni › Firme e alias |
| Id | `impostazioni-firme` |
| Riproduzione su una macchina autorizzata | `node docs/ux-flows/agente/run.mjs impostazioni-firme` |

Le firme sono un elenco a parte; ogni indirizzo mittente sceglie quale usare e se metterla prima o dopo il testo citato. Gli alias sono altri indirizzi «Da» della stessa casella.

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
const sidebar = (page) => page.getByRole('navigation', { name: 'Barra laterale' });
const settings = async (page, section) => {
  await sidebar(page).getByRole('button', { name: 'Impostazioni' }).click();
  await page.getByRole('heading', { name: 'Impostazioni', level: 1 }).waitFor();
  if (section) await sidebar(page).getByRole('button', { name: section, exact: true }).click();
};
const main = (page) => page.getByRole('main', { name: 'Impostazioni' });
```

## Mappa del flusso

```mermaid
flowchart TD
  A[Impostazioni → «Firme e alias»] -->|«Nuova firma»| B[«Nuova firma» o «Modifica firma»: nome e testo, Grafica / HTML / Affiancata]
  B -->|«Salva firma»| C[Firma nell’elenco]
  A -->|clic su una firma| B
  A -->|«Elimina firma …»| D[Firma eliminata]
  A -->|sceglie un indirizzo in «Mittenti»| E[«Modifica mittente»: firma predefinita e posizione]
  E -->|«Salva mittente»| A
  A -->|«Aggiungi alias»| F[Indirizzo e nome dell’alias]
```

## Passi

### 1. Apre Impostazioni → «Firme e alias»

In alto l’elenco delle firme con «Nuova firma»; sotto «Firma per indirizzo», con l’account, i suoi mittenti e «Aggiungi alias».

![Apre Impostazioni → «Firme e alias»](../screenshot/impostazioni-firme/01-firme.png)

Per un agente

```js
await (async (page) => {
          await settings(page, 'Firme e alias');
          await main(page).getByRole('list', { name: 'Firme' }).waitFor();
        })(page);
await finish(page, false, 700);
```

### 2. Fa clic sulla firma «Work»

La finestra «Modifica firma»: nome e testo, in tre modi (Grafica, HTML, Affiancata), e «Salva firma».

![Fa clic sulla firma «Work»](../screenshot/impostazioni-firme/02-editor-firma.png)

Per un agente

```js
await (async (page) => {
          await main(page).getByRole('list', { name: 'Firme' }).getByRole('button', { name: 'Work', exact: true }).click();
        })(page);
await finish(page, false, 800);
```

### 3. Chiude la firma con Esc e seleziona il mittente di lavoro

La finestra «Modifica mittente»: la firma predefinita di quell’indirizzo e la posizione («Dopo il mio testo» o «In fondo alla conversazione»), con «Salva mittente».

![Chiude la firma con Esc e seleziona il mittente di lavoro](../screenshot/impostazioni-firme/03-firma-per-indirizzo.png)

Per un agente

```js
await (async (page) => {
          await page.keyboard.press('Escape');
          await main(page).getByRole('list', { name: 'Mittenti' }).getByRole('button', { name: /alex@studio-example\.com/ }).click();
          await page.getByRole('dialog', { name: 'Modifica mittente' }).waitFor();
        })(page);
await finish(page, false, 600);
```

Alla fine del flusso chiudi il contesto con `await context.close()`.

## Varianti e casi limite

- La firma predefinita può essere «Ultima usata» (solo per l’indirizzo principale), una firma precisa o «Nessuna firma».
- Gli alias di Gmail si possono importare dall’account. Uno scritto a mano si salva solo se Gmail lo ha verificato; con una password per le app Qamille non può controllarlo, e lo dice sotto l’indirizzo.
- Nel compositore la firma si cambia messaggio per messaggio dal selettore «Firma».

## Codice

- [`desktop/src/components/Settings.tsx`](../../../desktop/src/components/Settings.tsx)
- [`desktop/src/components/SignatureSettings.tsx`](../../../desktop/src/components/SignatureSettings.tsx)
- [`desktop/tests/signatures.mjs`](../../../desktop/tests/signatures.mjs)
- [`desktop/tests/senders.mjs`](../../../desktop/tests/senders.mjs)
