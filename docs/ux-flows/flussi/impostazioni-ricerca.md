<!-- Pagina generata da docs/ux-flows/agente: si cambia la definizione del flusso, non questo file. -->

# Impostazioni: indice della ricerca

| | |
|---|---|
| Categoria | Impostazioni |
| Pagina | Impostazioni › Ricerca |
| Id | `impostazioni-ricerca` |
| Riproduzione su una macchina autorizzata | `node docs/ux-flows/agente/run.mjs impostazioni-ricerca` |

La ricerca per parole dipende dal contenuto già disponibile. La ricerca per significato richiede un server di calcolo. Qui si vede l’avanzamento per casella.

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
  A[Impostazioni → «Ricerca»] --> B[Una scheda per casella]
  B --> C{Server di calcolo?}
  C -->|no| D[«Ricerca per significato: serve un server»]
  C -->|sì| E[Avanzamento dell’indice]
  B -->|nell’app, «Pausa» o «Riprendi»| F[Indicizzazione sospesa o ripresa]
  E -->|il server ha cambiato modello| G[«Reindicizza»]
```

## Passi

### 1. Apre Impostazioni → «Ricerca»

Entrambe le caselle indicano che serve un server. Il conteggio del totale è in corso e le email indicizzate completamente sono zero. Si vede «Pausa».

![Apre Impostazioni → «Ricerca»](../screenshot/impostazioni-ricerca/01-ricerca.png)

Per un agente

```js
await (async (page) => {
          await settings(page, 'Ricerca');
          await main(page).getByRole('heading', { name: 'Indice completo della posta' }).waitFor();
        })(page);
await finish(page, false, 700);
```

Alla fine del flusso chiudi il contesto con `await context.close()`.

## Varianti e casi limite

- Senza server ogni casella dice «Ricerca per significato: serve un server»; il server si collega in Impostazioni → «Calcolo». In Professional la riga dice «Ricerca per significato: serve un abbonamento attivo».
- «Includi Spam e Cestino» compare nella sezione di recupero dello storico di Gmail, quando disponibile. Per mostrarla nell’anteprima imposta `window.__previewHistory = { state: "running", total: 100 }` prima dell’avvio.
- L’avanzamento dell’indicizzazione compare anche in Cronologia delle attività.

## Nell’app installata

L’anteprima nel browser non mostra tutto ciò che fa l’app su Windows:

- «Pausa» e «Riprendi» configurano l’indicizzazione. L’anteprima rifiuta `configure_indexing` e non cambia lo stato.

## Codice

- [`desktop/src/components/Settings.tsx`](../../../desktop/src/components/Settings.tsx)
- [`desktop/src/lib/preview.ts`](../../../desktop/src/lib/preview.ts)
- [`desktop/src/components/IndexingSettings.tsx`](../../../desktop/src/components/IndexingSettings.tsx)
- [`docs/indicizzazione-completa.md`](../../../docs/indicizzazione-completa.md)
