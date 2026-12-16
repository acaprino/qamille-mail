<!-- Pagina generata da docs/ux-flows/agente: si cambia la definizione del flusso, non questo file. -->

# Scegliere la vista di Posta in arrivo

| | |
|---|---|
| Categoria | Posta: leggere e organizzare |
| Pagina | Posta in arrivo |
| Id | `posta-viste` |
| Riproduzione su una macchina autorizzata | `node docs/ux-flows/agente/run.mjs posta-viste` |

Posta in arrivo ha tre viste. «Intelligente» divide i messaggi in sezioni (Fissati, Priorità, Nuovi, Notifiche, Newsletter) che si aprono e si chiudono; «Tutti» e «Non letti» sono elenchi semplici. Il selettore Email/Conversazioni raggruppa le risposte sotto il primo messaggio.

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
  A[Intelligente: sezioni] -->|clic sul titolo di una sezione| B[Sezione aperta o chiusa]
  A -->|scheda «Tutti»| C[Elenco per data]
  A -->|scheda «Non letti»| D[Solo i non letti]
  A -->|«Conversazioni»| E[Una riga per conversazione]
  E -->|«Email»| A
```

## Passi

### 1. Guarda la vista «Intelligente»

Le sezioni Fissati, Priorità e Nuovi sono aperte; Notifiche e Newsletter sono chiuse e mostrano solo il conteggio.

![Guarda la vista «Intelligente»](../screenshot/posta-viste/01-intelligente.png)

Per un agente

```js
await (async (page) => {
          await page.getByRole('tab', { name: 'Intelligente' }).waitFor();
        })(page);
await finish(page, false, 300);
```

### 2. Fa clic sul titolo della sezione «Notifiche»

La sezione si apre e mostra i suoi messaggi.

![Fa clic sul titolo della sezione «Notifiche»](../screenshot/posta-viste/02-sezione-aperta.png)

Per un agente

```js
await (async (page) => {
          await page.getByRole('button', { name: /^Notifiche/ }).click();
          await page.getByRole('list', { name: 'Notifiche' }).waitFor();
        })(page);
await finish(page, false, 300);
```

### 3. Sceglie la scheda «Tutti»

Un solo elenco, senza sezioni, dal più recente.

![Sceglie la scheda «Tutti»](../screenshot/posta-viste/03-tutti.png)

Per un agente

```js
await (async (page) => {
          await page.getByRole('tab', { name: 'Tutti' }).click();
        })(page);
await finish(page, false, 300);
```

### 4. Sceglie la scheda «Non letti»

Il contatore indica 4 da leggere. Le righe sono 5 perché «Q4 proposal» resta aperto anche dopo la lettura.

![Sceglie la scheda «Non letti»](../screenshot/posta-viste/04-non-letti.png)

Per un agente

```js
await (async (page) => {
          await page.getByRole('tab', { name: 'Non letti' }).click();
        })(page);
await finish(page, false, 300);
```

### 5. Torna a «Tutti» e preme «Conversazioni»

Ogni conversazione sta in una riga sola; una riga con risposte ha il pulsante «Conversazione» con il numero totale dei messaggi, che le mostra sotto la riga, nell’elenco. Nei dati d’esempio nessun messaggio ha risposte, quindi l’elenco resta come in «Tutti».

![Torna a «Tutti» e preme «Conversazioni»](../screenshot/posta-viste/05-conversazioni.png)

Per un agente

```js
await (async (page) => {
          await page.getByRole('tab', { name: 'Tutti' }).click();
          await page.getByRole('button', { name: 'Conversazioni', exact: true }).click();
        })(page);
await finish(page, false, 300);
```

Alla fine del flusso chiudi il contesto con `await context.close()`.

## Varianti e casi limite

- Le schede Intelligente/Tutti/Non letti ci sono solo in Posta in arrivo; «Da fare» raggruppa i messaggi per scadenza.
- La scelta Email/Conversazioni resta salvata tra un avvio e l’altro. Vedi [Aprire un messaggio di una conversazione](posta-conversazione.md) per provare una riga con risposte.

## Codice

- [`desktop/src/components/MailList.tsx`](../../../desktop/src/components/MailList.tsx)
- [`desktop/src/lib/conversations.ts`](../../../desktop/src/lib/conversations.ts)
