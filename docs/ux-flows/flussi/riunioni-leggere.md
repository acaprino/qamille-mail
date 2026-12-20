<!-- Pagina generata da docs/ux-flows/agente: si cambia la definizione del flusso, non questo file. -->

# Rileggere una riunione

| | |
|---|---|
| Categoria | Riunioni |
| Pagina | Riunioni |
| Id | `riunioni-leggere` |
| Riproduzione su una macchina autorizzata | `node docs/ux-flows/agente/run.mjs riunioni-leggere` |

La pagina Riunioni elenca le riunioni in corso, in elaborazione, prossime e passate. Aprendone una si leggono la sintesi (in breve, punti chiave, decisioni, azioni) e la trascrizione con l’ora di ogni passaggio; la ricerca guarda nei titoli, nelle sintesi e nelle trascrizioni.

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
  A[«Riunioni» nella barra del titolo] --> B[Elenco: In corso, In elaborazione, Prossime, Passate]
  B -->|clic su una riunione| C[Dettaglio: scheda «Sintesi»]
  C -->|scheda «Trascrizione»| D[Testo con l’ora di ogni passaggio]
  C -->|«Copia»| E[Sintesi o trascrizione negli appunti]
  C -->|«Ascolta la registrazione»| F[Riproduzione dell’audio]
  B -->|«Cerca nelle trascrizioni»| G[Risultati con il punto trovato]
  G -->|clic| D
  C -->|nessuna sintesi| H[«Genera sintesi»]
```

## Passi

### 1. Fa clic su «Riunioni» nella barra del titolo

A sinistra l’elenco con «Registra ora» e la ricerca; a destra il posto del dettaglio.

![Fa clic su «Riunioni» nella barra del titolo](../screenshot/riunioni-leggere/01-elenco.png)

Per un agente

```js
await (async (page) => {
          await meetings(page);
        })(page);
await finish(page, false, 700);
```

### 2. Fa clic su «Weekly sync»

Il dettaglio si apre sulla sintesi: in breve, punti chiave e azioni (e le decisioni, quando ce ne sono). In testa il titolo, la data, la durata, «Ascolta la registrazione» e il menu delle azioni.

![Fa clic su «Weekly sync»](../screenshot/riunioni-leggere/02-sintesi.png)

Per un agente

```js
await (async (page) => {
          await page.getByRole('list', { name: 'Passate' }).getByRole('button', { name: /^Weekly sync/ }).click();
          await page.getByRole('region', { name: 'Dettaglio riunione' }).getByRole('tab', { name: 'Sintesi' }).waitFor();
        })(page);
await finish(page, false, 900);
```

### 3. Sceglie la scheda «Trascrizione»

Il testo della riunione e «Copia». Questa riunione ha un testo semplice, in un blocco unico; una trascrizione divisa in passaggi mostra l’ora di ognuno.

![Sceglie la scheda «Trascrizione»](../screenshot/riunioni-leggere/03-trascrizione.png)

Per un agente

```js
await (async (page) => {
          await page.getByRole('region', { name: 'Dettaglio riunione' }).getByRole('tab', { name: 'Trascrizione' }).click();
        })(page);
await finish(page, false, 600);
```

### 4. Scrive «pricing» in «Cerca nelle trascrizioni»

Al posto dell’elenco compaiono i risultati («2 risultati per «pricing»»): ognuno dice dove è la parola, «Titolo», «Sintesi» o, nella trascrizione, l’ora del passaggio («Trascrizione» se il passaggio non ha ora).

![Scrive «pricing» in «Cerca nelle trascrizioni»](../screenshot/riunioni-leggere/04-ricerca.png)

Per un agente

```js
await (async (page) => {
          await page.getByRole('searchbox', { name: 'Cerca nelle trascrizioni' }).fill('pricing');
        })(page);
await finish(page, false, 900);
```

Alla fine del flusso chiudi il contesto con `await context.close()`.

## Varianti e casi limite

- Una riunione senza trascrizione mostra «Questa riunione non ha ancora una trascrizione» con «Trascrivi»; se il motore non è configurato, «Apri Impostazioni › Riunioni».
- Mentre lavora, il dettaglio mostra «Sto trascrivendo la riunione» o «Sto scrivendo la sintesi», con «Annulla»: si può lasciare la pagina, il lavoro continua.
- Senza un assistente configurato la sintesi rimanda a «Apri Impostazioni».
- Per una registrazione interrotta «Da recuperare», usa «Recupera audio». Se la trascrizione manca, controlla il motore e le azioni disponibili nel dettaglio.
- L’assistente può aprire una riunione da una sua risposta: si arriva qui con la riunione già aperta.

## Codice

- [`desktop/src/components/Meetings.tsx`](../../../desktop/src/components/Meetings.tsx)
- [`desktop/src/components/meetings/MeetingList.tsx`](../../../desktop/src/components/meetings/MeetingList.tsx)
- [`desktop/src/components/meetings/MeetingDetailView.tsx`](../../../desktop/src/components/meetings/MeetingDetailView.tsx)
- [`desktop/src/lib/meetings.ts`](../../../desktop/src/lib/meetings.ts)
- [`desktop/tests/meetings.mjs`](../../../desktop/tests/meetings.mjs)
- [`docs/meetings-specifica.md`](../../../docs/meetings-specifica.md)
