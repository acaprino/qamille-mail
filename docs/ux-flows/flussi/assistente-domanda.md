<!-- Pagina generata da docs/ux-flows/agente: si cambia la definizione del flusso, non questo file. -->

# Chiedere all’assistente

| | |
|---|---|
| Categoria | Assistente |
| Pagina | Assistente |
| Id | `assistente-domanda` |
| Riproduzione su una macchina autorizzata | `node docs/ux-flows/agente/run.mjs assistente-domanda` |

L’assistente risponde a domande sulla posta, sugli eventi e sugli appunti delle riunioni. Quando una risposta ha fonti, un clic apre l’email o l’allegato in una scheda accanto alla chat, oppure la riunione da cui viene.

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
const meetings = async (page) => {
  await place(page, 'Riunioni').click();
  await page.getByRole('button', { name: 'Registra ora' }).waitFor();
};
```

## Mappa del flusso

```mermaid
flowchart TD
  A[«Assistente» nella barra del titolo] --> B[Chat vuota con tre suggerimenti]
  B -->|clic su un suggerimento: la domanda va nel campo| B2[Domanda pronta]
  B2 -->|«Invia» o Invio| C
  B -->|scrive e Invio| C[«Sto leggendo i messaggi pertinenti…»]
  C --> D[Risposta con «Fonti»]
  D -->|una fonte: email o allegato| E[Scheda accanto a «Chat» con il messaggio]
  E -->|da un allegato: «Email di origine»| E2[Il messaggio in un’altra scheda]
  D -->|una riunione tra le fonti| F[Riunioni, con quella riunione aperta]
  D -->|nuova domanda| C
  C -->|assistente non configurato o non raggiungibile| G[Errore nella conversazione, con «Riprova»]
```

## Passi

### 1. Fa clic su «Assistente» nella barra del titolo

La chat è vuota: «Che cosa vuoi trovare?», tre domande suggerite e il campo per scrivere.

![Fa clic su «Assistente» nella barra del titolo](../screenshot/assistente-domanda/01-chat-vuota.png)

Per un agente

```js
await (async (page) => {
          await place(page, 'Assistente').click();
          await page.getByRole('textbox', { name: 'Messaggio' }).waitFor();
        })(page);
await finish(page, false, 700);
```

### 2. Fa clic sul suggerimento «Quali fatture ho ricevuto?»

Il suggerimento scrive la domanda nel campo, senza inviarla: si può ancora cambiare. «Invia» si accende.

![Fa clic sul suggerimento «Quali fatture ho ricevuto?»](../screenshot/assistente-domanda/02-domanda-pronta.png)

Per un agente

```js
await (async (page) => {
          await page.getByRole('button', { name: 'Quali fatture ho ricevuto?' }).click();
          await page.getByRole('main', { name: 'Assistente' }).getByRole('button', { name: 'Invia', exact: true, disabled: false }).waitFor();
        })(page);
await finish(page, false, 300);
```

### 3. Preme «Invia»

La domanda entra nella conversazione. In questa anteprima la richiesta fallisce. Compare «Riprova».

![Preme «Invia»](../screenshot/assistente-domanda/03-risposta-non-riuscita.png)

Per un agente

```js
await (async (page) => {
          await page.getByRole('main', { name: 'Assistente' }).getByRole('button', { name: 'Invia', exact: true }).click();
          await page.getByRole('button', { name: 'Riprova' }).waitFor();
        })(page);
await finish(page, false, 1200);
```

Alla fine del flusso chiudi il contesto con `await context.close()`.

## Varianti e casi limite

- Per una risposta vera controlla la configurazione in Impostazioni → Assistente e la disponibilità del servizio di calcolo.
- La conversazione resta mentre si visitano le altre pagine; riparte da capo se cambia il server o l’elenco degli account.
- Una fonte aperta è una scheda con oggetto, mittente, data, testo e allegati del messaggio; un allegato aperto ha «Email di origine».
- «Fonti» separa i messaggi trovati da quelli della stessa conversazione e da quelli che l’assistente non ha letto, per limiti di spazio o perché non si sono potuti scaricare.

## Nell’app installata

L’anteprima nel browser non mostra tutto ciò che fa l’app su Windows:

- Il comando `ask_assistant` non esiste nell’anteprima: una risposta vera, con le fonti, si vede solo nell’app installata con un assistente configurato.

## Codice

- [`desktop/src/components/Assistant.tsx`](../../../desktop/src/components/Assistant.tsx)
- [`desktop/src/components/AssistantResult.tsx`](../../../desktop/src/components/AssistantResult.tsx)
- [`desktop/src/lib/assistant-server.ts`](../../../desktop/src/lib/assistant-server.ts)
