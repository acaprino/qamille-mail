<!-- Pagina generata da docs/ux-flows/agente: si cambia la definizione del flusso, non questo file. -->

# Riassumere un messaggio con l’IA

| | |
|---|---|
| Categoria | Posta: leggere e organizzare |
| Pagina | Posta in arrivo |
| Id | `posta-riassunto` |
| Riproduzione su una macchina autorizzata | `node docs/ux-flows/agente/run.mjs posta-riassunto` |

«Riassumi con l’IA» mette un riassunto sopra il testo del messaggio aperto. Lo scrive il provider scelto in Impostazioni → Assistente.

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
  A[Messaggio aperto] -->|«Riassumi con l’IA»| B[«Preparazione del riassunto…»]
  B --> C[Riassunto sopra il testo]
  B -->|provider non raggiungibile| E[Avviso d’errore]
  C -->|«Nascondi riassunto»| A
```

## Passi

### 1. Apre «Q4 proposal» e preme «Riassumi con l’IA»

Sopra il testo compare il blocco «Riassunto del messaggio»; il pulsante diventa «Nascondi riassunto».

![Apre «Q4 proposal» e preme «Riassumi con l’IA»](../screenshot/posta-riassunto/01-riassunto.png)

Per un agente

```js
await (async (page) => {
          await row(page, 'Q4 proposal').click();
          await page.getByRole('button', { name: 'Riassumi con l’IA' }).click();
          await page.getByRole('heading', { name: 'Riassunto del messaggio' }).waitFor();
        })(page);
await finish(page, false, 1200);
```

### 2. Preme «Nascondi riassunto»

Il blocco sparisce e il messaggio torna com’era.

![Preme «Nascondi riassunto»](../screenshot/posta-riassunto/02-nascosto.png)

Per un agente

```js
await (async (page) => {
          await page.getByRole('button', { name: 'Nascondi riassunto' }).click();
          await page.getByRole('button', { name: 'Riassumi con l’IA' }).waitFor();
        })(page);
await finish(page, false, 300);
```

Alla fine del flusso chiudi il contesto con `await context.close()`.

## Varianti e casi limite

- Nell’anteprima `summarize_mail` estrae la seconda e la terza riga non vuota del testo. Non interroga il provider.
- Se il provider chiede un consenso o una chiave che manca, l’errore rimanda alle impostazioni.
- Se per l’account sono accesi i «Riassunti delle conversazioni», sopra il testo c’è anche «Riassunto della conversazione», chiuso. Ogni riga apre le email da cui viene.

## Codice

- [`desktop/src/components/Reader.tsx`](../../../desktop/src/components/Reader.tsx)
- [`desktop/src/components/ConversationSummary.tsx`](../../../desktop/src/components/ConversationSummary.tsx)
- [`desktop/src/components/Settings.tsx`](../../../desktop/src/components/Settings.tsx)
