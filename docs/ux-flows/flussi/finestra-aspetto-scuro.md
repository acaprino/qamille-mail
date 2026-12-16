<!-- Pagina generata da docs/ux-flows/agente: si cambia la definizione del flusso, non questo file. -->

# Passare all’aspetto scuro

| | |
|---|---|
| Categoria | Finestra e navigazione |
| Pagina | Finestra |
| Id | `finestra-aspetto-scuro` |
| Riproduzione su una macchina autorizzata | `node docs/ux-flows/agente/run.mjs finestra-aspetto-scuro` |

L’aspetto chiaro o scuro si cambia con un clic da qualsiasi pagina; i colori dell’accento e la densità si scelgono nelle impostazioni.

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
flowchart LR
  A[Aspetto chiaro] -->|«Attiva o disattiva l’aspetto scuro»| B[Aspetto scuro]
  B -->|lo stesso pulsante| A
```

## Passi

### 1. Preme il pulsante con la luna nella barra del titolo

Tutta la finestra passa all’aspetto scuro: barra del titolo, barra laterale, elenco e messaggio.

![Preme il pulsante con la luna nella barra del titolo](../screenshot/finestra-aspetto-scuro/01-scuro.png)

Per un agente

```js
await (async (page) => {
          await page.getByRole('button', { name: 'Attiva o disattiva l’aspetto scuro' }).click();
        })(page);
await finish(page, false, 300);
```

### 2. Lo preme di nuovo

Torna l’aspetto chiaro.

![Lo preme di nuovo](../screenshot/finestra-aspetto-scuro/02-chiaro.png)

Per un agente

```js
await (async (page) => {
          await page.getByRole('button', { name: 'Attiva o disattiva l’aspetto scuro' }).click();
        })(page);
await finish(page, false, 300);
```

Alla fine del flusso chiudi il contesto con `await context.close()`.

## Varianti e casi limite

- La scelta resta al prossimo avvio.
- Tema, accento e densità: [Impostazioni: colori e densità](impostazioni-colori.md).
- Il corpo di un messaggio HTML, scritto per un fondo bianco, nell’aspetto scuro si vede invertito in blocco; le immagini restano con i loro colori.

## Nell’app installata

L’anteprima nel browser non mostra tutto ciò che fa l’app su Windows:

- All’avvio l’app applica il tema prima di mostrare la finestra, così non si vede un lampo chiaro (`theme-boot.js`).

## Codice

- [`desktop/src/App.tsx`](../../../desktop/src/App.tsx)
- [`desktop/src/ui/AppShell.tsx`](../../../desktop/src/ui/AppShell.tsx)
- [`desktop/src/components/Sidebar.tsx`](../../../desktop/src/components/Sidebar.tsx)
- [`desktop/src/theme/`](../../../desktop/src/theme/)
- [`desktop/public/theme-boot.js`](../../../desktop/public/theme-boot.js)
