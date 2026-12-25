<!-- Pagina generata da docs/ux-flows/agente: si cambia la definizione del flusso, non questo file. -->

# Impostazioni: riunioni

| | |
|---|---|
| Categoria | Impostazioni |
| Pagina | Impostazioni › Riunioni |
| Id | `impostazioni-riunioni` |
| Riproduzione su una macchina autorizzata | `node docs/ux-flows/agente/run.mjs impostazioni-riunioni` |

Tutto ciò che serve a registrare e trascrivere: la lingua, il motore (server di calcolo o servizio esterno compatibile con OpenAI), microfono e audio del computer, il promemoria prima delle riunioni e la conservazione dell’audio.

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
  A[Impostazioni → «Riunioni»] --> B[Trascrizione: lingua, motore]
  A --> C[Dispositivi: microfono, audio del computer]
  A --> D[Promemoria: acceso/spento, anticipo]
  A --> E[Audio delle riunioni: «Conserva l’audio»]
  E --> G[«Salva modifiche»]
  E -->|«Elimina l’audio…»| F[Conferma: elimina l’audio già salvato]
  B --> G
  C --> G
  D --> G
```

## Passi

### 1. Apre Impostazioni → «Riunioni»

Si vedono Trascrizione, Dispositivi e Promemoria. Il promemoria è attivo un minuto prima. Per «Audio delle riunioni» occorre scorrere.

![Apre Impostazioni → «Riunioni»](../screenshot/impostazioni-riunioni/01-riunioni.png)

Per un agente

```js
await (async (page) => {
          await settings(page, 'Riunioni');
          await main(page).getByRole('combobox', { name: 'Motore di trascrizione' }).waitFor();
        })(page);
await finish(page, false, 700);
```

### 2. Apre «Motore di trascrizione»

I motori disponibili: «Server di calcolo» ed «Esterno compatibile OpenAI».

![Apre «Motore di trascrizione»](../screenshot/impostazioni-riunioni/02-motore.png)

Per un agente

```js
await (async (page) => {
          await main(page).getByRole('combobox', { name: 'Motore di trascrizione' }).click();
          await page.getByRole('option', { name: 'Server di calcolo', exact: true }).waitFor();
        })(page);
await finish(page, false, 300);
```

Alla fine del flusso chiudi il contesto con `await context.close()`.

## Varianti e casi limite

- Con il server di calcolo non c’è un modello da scegliere: trascrive quello del server. In Professional manca anche «Motore di trascrizione», salvo che fosse già scelto il servizio esterno.
- Il motore esterno invia l’audio al provider compatibile con OpenAI impostato in Assistente. Richiede «Modello remoto». Con il server di calcolo l’audio va invece a quel server.
- Un dispositivo scelto e poi scollegato è segnalato come «Dispositivo non collegato».
- «Conserva l’audio» riguarda le nuove registrazioni. La pulizia dell’audio già salvato è separata e chiede conferma per le riunioni già trascritte. Le trascrizioni restano.

## Codice

- [`desktop/src/components/Settings.tsx`](../../../desktop/src/components/Settings.tsx)
- [`desktop/src/components/MeetingSettings.tsx`](../../../desktop/src/components/MeetingSettings.tsx)
- [`docs/meetings-specifica.md`](../../../docs/meetings-specifica.md)
