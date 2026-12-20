<!-- Pagina generata da docs/ux-flows/agente: si cambia la definizione del flusso, non questo file. -->

# Passare tra cartelle, etichette e account

| | |
|---|---|
| Categoria | Posta: leggere e organizzare |
| Pagina | Posta |
| Id | `posta-cartelle` |
| Riproduzione su una macchina autorizzata | `node docs/ux-flows/agente/run.mjs posta-cartelle` |

La barra laterale porta alle otto cartelle della posta e alle etichette; il selettore in testa filtra l’elenco e il suo conteggio. I numeri accanto alle cartelle restano complessivi.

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
  A[Posta in arrivo] -->|clic su una cartella| B[Elenco della cartella]
  A -->|apre «Etichette» e ne sceglie una| C[Messaggi con quell’etichetta]
  A -->|selettore «Account»| D{Quale account?}
  D -->|uno| E[Posta e conteggi di quell’account]
  D -->|Tutti gli account| A
  B -->|cartella vuota| F[Stato vuoto]
```

## Passi

### 1. Apre Qamille

Posta in arrivo è la cartella attiva: a sinistra le cartelle con i conteggi, al centro l’elenco, a destra il pannello di lettura.

![Apre Qamille](../screenshot/posta-cartelle/01-posta-in-arrivo.png)

Per un agente

```js
await (async (page) => {
          await page.getByRole('heading', { name: 'Posta in arrivo', level: 1 }).waitFor();
        })(page);
await finish(page, false, 300);
```

### 2. Fa clic su «Da fare» nella barra laterale

La voce «Da fare» è attiva. Qui si trovano anche i messaggi messi da parte senza data.

![Fa clic su «Da fare» nella barra laterale](../screenshot/posta-cartelle/02-da-fare.png)

Per un agente

```js
await (async (page) => {
          await page.getByRole('navigation', { name: 'Barra laterale' }).getByRole('button', { name: /^Da fare/ }).click();
          await page.getByRole('heading', { name: 'Da fare', level: 1 }).waitFor();
        })(page);
await finish(page, false, 300);
```

### 3. Fa clic su «Posticipati», che è vuota

Una cartella senza messaggi mostra uno stato vuoto al posto dell’elenco.

![Fa clic su «Posticipati», che è vuota](../screenshot/posta-cartelle/03-cartella-vuota.png)

Per un agente

```js
await (async (page) => {
          await page.getByRole('navigation', { name: 'Barra laterale' }).getByRole('button', { name: /^Posticipati/ }).click();
          await page.getByRole('heading', { name: 'Posticipati', level: 1 }).waitFor();
        })(page);
await finish(page, false, 300);
```

### 4. Apre il gruppo «Etichette» e sceglie «Projects»

Il gruppo delle etichette è chiuso all’avvio. Scelta un’etichetta, l’elenco mostra i messaggi che la portano, di qualsiasi cartella.

![Apre il gruppo «Etichette» e sceglie «Projects»](../screenshot/posta-cartelle/04-etichetta.png)

Per un agente

```js
await (async (page) => {
          const sidebar = page.getByRole('navigation', { name: 'Barra laterale' });
          await sidebar.getByRole('button', { name: 'Etichette' }).click();
          await sidebar.getByRole('button', { name: 'Projects' }).click();
          await page.getByRole('heading', { name: 'Projects', level: 1 }).waitFor();
        })(page);
await finish(page, false, 300);
```

### 5. Torna a «Posta in arrivo» e apre il selettore «Account» in testa alla barra laterale

L’elenco offre «Tutti gli account» e ogni casella collegata, con nome e indirizzo.

![Torna a «Posta in arrivo» e apre il selettore «Account» in testa alla barra laterale](../screenshot/posta-cartelle/05-selettore-account.png)

Per un agente

```js
await (async (page) => {
          await page.getByRole('navigation', { name: 'Barra laterale' }).getByRole('button', { name: /^Posta in arrivo/ }).click();
          await page.getByRole('combobox', { name: 'Account' }).click();
          await page.getByRole('option', { name: /Personal/ }).waitFor();
        })(page);
await finish(page, false, 300);
```

### 6. Sceglie l’account «Personal»

«Personal» ha 2 messaggi da leggere. La barra laterale ne conta 4 in tutto. A destra compare «Seleziona un messaggio».

![Sceglie l’account «Personal»](../screenshot/posta-cartelle/06-un-solo-account.png)

Per un agente

```js
await (async (page) => {
          await page.getByRole('option', { name: /Personal/ }).click();
          await row(page, 'Dinner on Saturday?').waitFor();
          await row(page, 'Q4 proposal').waitFor({ state: 'hidden' });
        })(page);
await finish(page, false, 300);
```

Alla fine del flusso chiudi il contesto con `await context.close()`.

## Varianti e casi limite

- Con una sola casella il selettore resta, con «Tutti gli account» e quella casella.
- Solo nell’anteprima, sotto la larghezza minima dell’app, la barra laterale diventa un menu: vedi [Finestra piccola e disposizioni strette](finestra-stretta.md).
- Cambiare cartella con una bozza delle impostazioni non salvata apre prima la domanda «Vuoi salvare le modifiche?» (vedi [Impostazioni generali](impostazioni-generali.md)).

## Codice

- [`desktop/src/components/Sidebar.tsx`](../../../desktop/src/components/Sidebar.tsx)
- [`desktop/src/App.tsx`](../../../desktop/src/App.tsx)
- [`desktop/src/components/MailList.tsx`](../../../desktop/src/components/MailList.tsx)
