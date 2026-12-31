<!-- Pagina generata da docs/ux-flows/agente: si cambia la definizione del flusso, non questo file. -->

# Scegliere la vista di Posta in arrivo

| | |
|---|---|
| Categoria | Posta: leggere e organizzare |
| Pagina | Posta in arrivo |
| Id | `posta-viste` |
| Riproduzione su una macchina autorizzata | `node docs/ux-flows/agente/run.mjs posta-viste` |

Posta in arrivo è un solo elenco per data, dal più recente: niente resta in un gruppo chiuso. Il filtro sopra l’elenco lo restringe a un tipo di posta (Urgenti, Notifiche, Newsletter); «Tutte» lo riporta intero. Il selettore Email/Conversazioni raggruppa le risposte sotto il primo messaggio.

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
  A[Tutte: elenco per data] -->|«Urgenti», «Notifiche» o «Newsletter»| B[Solo quel tipo]
  B -->|«Tutte»| A
  A -->|«Conversazioni»| E[Una riga per conversazione]
  E -->|«Email»| A
```

## Passi

### 1. Guarda Posta in arrivo

Un solo elenco, dal più recente. Il filtro è su «Tutte»; «Urgenti» dice accanto quanti sono da leggere. Una riga urgente porta il pallino ambra e la parola «Urgente».

_Immagine da aggiornare alla prossima acquisizione._

Per un agente

```js
await (async (page) => {
          await page.getByRole('group', { name: 'Tipo di posta' }).getByRole('button', { name: 'Tutte', exact: true }).waitFor();
        })(page);
await finish(page, false, 300);
```

### 2. Preme «Notifiche» nel filtro

Restano solo le notifiche, sempre per data. L’intestazione e il filtro non si spostano.

_Immagine da aggiornare alla prossima acquisizione._

Per un agente

```js
await (async (page) => {
          await page.getByRole('group', { name: 'Tipo di posta' }).getByRole('button', { name: 'Notifiche', exact: true }).click();
        })(page);
await finish(page, false, 300);
```

### 3. Preme «Urgenti» nel filtro

Restano solo i messaggi urgenti. Il contatore in alto continua a dire quanti sono da leggere in tutta la Posta in arrivo.

_Immagine da aggiornare alla prossima acquisizione._

Per un agente

```js
await (async (page) => {
          await page.getByRole('group', { name: 'Tipo di posta' }).getByRole('button', { name: 'Urgenti', exact: true }).click();
        })(page);
await finish(page, false, 300);
```

### 4. Torna a «Tutte» e preme «Conversazioni»

Ogni conversazione sta in una riga sola; una riga con risposte ha il pulsante «Conversazione» con il numero totale dei messaggi, che le mostra sotto la riga, nell’elenco. Nei dati d’esempio nessun messaggio ha risposte, quindi l’elenco resta com’era.

_Immagine da aggiornare alla prossima acquisizione._

Per un agente

```js
await (async (page) => {
          await page.getByRole('group', { name: 'Tipo di posta' }).getByRole('button', { name: 'Tutte', exact: true }).click();
          await page.getByRole('button', { name: 'Conversazioni', exact: true }).click();
        })(page);
await finish(page, false, 300);
```

Alla fine del flusso chiudi il contesto con `await context.close()`.

## Varianti e casi limite

- Il filtro c’è solo in Posta in arrivo; «Da fare» raggruppa i messaggi per scadenza.
- Il filtro restringe i messaggi già caricati: con «Mostra altri messaggi» se ne caricano altri, e vale anche per quelli.
- Un messaggio fissato resta al posto della sua data, con la puntina accesa; il filtro rapido «Fissati» della ricerca li raccoglie.
- La scelta Email/Conversazioni resta salvata tra un avvio e l’altro. Vedi [Aprire un messaggio di una conversazione](posta-conversazione.md) per provare una riga con risposte.

## Codice

- [`desktop/src/components/MailList.tsx`](../../../desktop/src/components/MailList.tsx)
- [`desktop/src/lib/conversations.ts`](../../../desktop/src/lib/conversations.ts)
