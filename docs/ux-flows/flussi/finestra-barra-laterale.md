<!-- Pagina generata da docs/ux-flows/agente: si cambia la definizione del flusso, non questo file. -->

# La barra laterale: account, cartelle, menu dell’utente

| | |
|---|---|
| Categoria | Finestra e navigazione |
| Pagina | Finestra |
| Id | `finestra-barra-laterale` |
| Riproduzione su una macchina autorizzata | `node docs/ux-flows/agente/run.mjs finestra-barra-laterale` |

La barra laterale della posta sceglie di quale account si vede la posta, porta alle cartelle e alle etichette e, in fondo, nella riga dell’utente, a cronologia e impostazioni. Compressa lascia solo le icone.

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
const sidebar = (page) => page.locator('[data-slot="sidebar"]');
const palette = (page) => page.getByRole('dialog', { name: 'Palette comandi' });
```

## Mappa del flusso

```mermaid
flowchart TD
  A[Barra laterale] -->|«Account»| B[Tutti gli account / un account]
  B -->|sceglie un account| C[Elenco solo di quell’account, «Seleziona un messaggio»]
  A -->|«Comprimi la barra laterale»| D[Solo icone]
  D -->|«Espandi la barra laterale»| A
  A -->|nome dell’utente in fondo| E[Menu: Account di posta, Cronologia delle attività, Impostazioni]
```

## Passi

### 1. Apre il selettore degli account in cima alla barra laterale

L’elenco: «Tutti gli account» e ogni account con il suo indirizzo.

![Apre il selettore degli account in cima alla barra laterale](../screenshot/finestra-barra-laterale/01-account.png)

Per un agente

```js
await (async (page) => {
          await sidebar(page).getByRole('button', { name: /^Account · / }).click();
          await page.getByRole('menuitemradio', { name: /^Work/ }).waitFor();
        })(page);
await finish(page, false, 300);
```

### 2. Sceglie «Work»

L’elenco mostra solo la posta di Work («2 da leggere») e il pannello di lettura aspetta un messaggio. I numeri accanto alle cartelle, nell’anteprima, restano quelli di tutti gli account.

![Sceglie «Work»](../screenshot/finestra-barra-laterale/02-un-account.png)

Per un agente

```js
await (async (page) => {
          await page.getByRole('menuitemradio', { name: /^Work/ }).click();
          await sidebar(page).getByRole('button', { name: 'Account · Work', exact: true }).waitFor();
        })(page);
await finish(page, false, 300);
```

### 3. Preme «Comprimi la barra laterale»

La barra si riduce a una colonna di icone; l’elenco e il pannello di lettura prendono lo spazio. Il nome di ogni icona appare passandoci sopra.

![Preme «Comprimi la barra laterale»](../screenshot/finestra-barra-laterale/03-compressa.png)

Per un agente

```js
await (async (page) => {
          await page.getByRole('button', { name: 'Comprimi la barra laterale' }).click();
          await page.getByRole('button', { name: 'Espandi la barra laterale' }).waitFor();
        })(page);
await finish(page, false, 300);
```

### 4. La espande di nuovo

Sotto le cartelle ci sono le etichette, ognuna con il suo colore: un clic mostra i messaggi che la portano. Il titolo «Etichette» chiude il gruppo, che parte già chiuso quando sono più di sei.

![La espande di nuovo](../screenshot/finestra-barra-laterale/04-etichette.png)

Per un agente

```js
await (async (page) => {
          await page.getByRole('button', { name: 'Espandi la barra laterale' }).click();
          await sidebar(page).getByRole('button', { name: 'Projects' }).waitFor();
        })(page);
await finish(page, false, 300);
```

### 5. Preme il proprio nome in fondo alla barra

Il menu dell’utente: «Account di posta», «Cronologia delle attività» e «Impostazioni».

![Preme il proprio nome in fondo alla barra](../screenshot/finestra-barra-laterale/05-menu-utente.png)

Per un agente

```js
await (async (page) => {
          await page.getByRole('complementary').getByRole('button', { name: /^Alex/ }).click();
          await page.getByRole('menu', { name: 'Alex' }).waitFor();
        })(page);
await finish(page, false, 300);
```

Alla fine del flusso chiudi il contesto con `await context.close()`.

## Varianti e casi limite

- Il numero accanto a una cartella conta ciò che aspetta lì: i non letti in Posta in arrivo, le cose da fare, le bozze.
- Il numero accanto a «Cronologia delle attività» conta gli errori da vedere ([Attività](attivita-cronologia.md)).
- Calendario, Rubrica e Impostazioni hanno ciascuna la propria barra laterale. Riunioni e Assistente mantengono quella della posta.
- La barra compressa resta al prossimo avvio; la scelta dell’account no: si riparte da «Tutti gli account».

## Codice

- [`desktop/src/App.tsx`](../../../desktop/src/App.tsx)
- [`desktop/src/ui/AppShell.tsx`](../../../desktop/src/ui/AppShell.tsx)
- [`desktop/src/components/Sidebar.tsx`](../../../desktop/src/components/Sidebar.tsx)
- [`desktop/src/ui/Sidebar.tsx`](../../../desktop/src/ui/Sidebar.tsx)
