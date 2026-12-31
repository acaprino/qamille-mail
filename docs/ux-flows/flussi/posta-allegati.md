<!-- Pagina generata da docs/ux-flows/agente: si cambia la definizione del flusso, non questo file. -->

# Aprire e salvare un allegato

| | |
|---|---|
| Categoria | Posta: leggere e organizzare |
| Pagina | Posta in arrivo |
| Id | `posta-allegati` |
| Riproduzione su una macchina autorizzata | `node docs/ux-flows/agente/run.mjs posta-allegati` |

Gli allegati stanno in fondo al messaggio. Un clic apre l’anteprima in un pannello laterale, senza lasciare la posta; dal pannello si salva il file.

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
  A[Messaggio con allegati] -->|clic sull’allegato| B[Pannello dell’anteprima]
  B -->|«Scarica l’allegato»| C[File salvato: avviso con «Apri» e «Mostra nella cartella»]
  B -->|«Chiudi l’allegato» o Esc| A
  B -->|tipo non mostrabile| D[Solo nome, dimensione e «Scarica l’allegato»]
```

## Passi

### 1. Apre «Q4 proposal» e guarda in fondo al messaggio

La sezione «Allegati» elenca i file con nome, tipo di anteprima e dimensione.

![Apre «Q4 proposal» e guarda in fondo al messaggio](../screenshot/posta-allegati/01-messaggio-con-allegato.png)

Per un agente

```js
await (async (page) => {
          await row(page, 'Q4 proposal').click();
          await page.getByRole('list', { name: 'Allegati' }).waitFor();
        })(page);
await finish(page, false, 300);
```

### 2. Fa clic su «Q4-proposal.txt»

Il pannello dell’anteprima scorre da destra con il contenuto del file, il pulsante per salvarlo e la X per chiudere.

![Fa clic su «Q4-proposal.txt»](../screenshot/posta-allegati/02-anteprima.png)

Per un agente

```js
await (async (page) => {
          await page.getByRole('list', { name: 'Allegati' }).getByRole('button', { name: /Q4-proposal\.txt/ }).click();
          await page.getByRole('button', { name: 'Chiudi l’allegato' }).waitFor();
        })(page);
await finish(page, false, 800);
```

### 3. Chiude il pannello

Si torna al messaggio, con il fuoco sull’allegato.

![Chiude il pannello](../screenshot/posta-allegati/03-chiuso.png)

Per un agente

```js
await (async (page) => {
          await page.getByRole('button', { name: 'Chiudi l’allegato' }).click();
          await page.getByRole('button', { name: 'Chiudi l’allegato' }).waitFor({ state: 'hidden' });
        })(page);
await finish(page, false, 300);
```

Alla fine del flusso chiudi il contesto con `await context.close()`.

## Varianti e casi limite

- Testo, immagini e PDF si vedono nel pannello; i documenti di Office passano dai motori ArtCraft; un’email allegata (.eml) si apre come messaggio.
- Un allegato troppo grande o di tipo sconosciuto mostra solo i suoi dati e il salvataggio.
- Un allegato vuoto, di 0 byte, dice «Il file è vuoto.» e si salva com’è.
- Nell’app, dopo il salvataggio, i comandi disponibili dipendono dal file e dai permessi di apertura.

## Nell’app installata

L’anteprima nel browser non mostra tutto ciò che fa l’app su Windows:

- Il salvataggio degli allegati richiede l’app installata. L’anteprima mostra il pulsante ma non gestisce `att_save`. Il download di .eml e .mbox è un’operazione diversa.

## Codice

- [`desktop/src/components/AttachmentPanel.tsx`](../../../desktop/src/components/AttachmentPanel.tsx)
- [`desktop/src/components/AttachmentPreview.tsx`](../../../desktop/src/components/AttachmentPreview.tsx)
- [`desktop/src/components/AttachedMessageView.tsx`](../../../desktop/src/components/AttachedMessageView.tsx)
- [`desktop/src/lib/saved-file.ts`](../../../desktop/src/lib/saved-file.ts)
