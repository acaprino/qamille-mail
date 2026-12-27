<!-- Pagina generata da docs/ux-flows/agente: si cambia la definizione del flusso, non questo file. -->

# Passare da una pagina all’altra

| | |
|---|---|
| Categoria | Finestra e navigazione |
| Pagina | Finestra |
| Id | `finestra-navigazione` |
| Riproduzione su una macchina autorizzata | `node docs/ux-flows/agente/run.mjs finestra-navigazione` |

Da 1140 px in su le cinque pagine di Qamille stanno nella barra del titolo. Tra 620 e 1139 px occupano una riga a parte. Calendario e Rubrica hanno la loro barra laterale, Riunioni e Assistente tengono quella della posta; la barra del titolo, con la sincronizzazione e «Nuovo messaggio», resta la stessa, mentre la ricerca della posta c’è solo nella Posta.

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
  P[Posta] <--> C[Calendario]
  P <--> R[Rubrica]
  P <--> M[Riunioni]
  P <--> A[Assistente]
  P -->|barra laterale| S[Impostazioni]
  P -->|barra laterale| T[Attività]
```

## Passi

### 1. Guarda la finestra appena aperta

In alto la barra del titolo: il nome dell’app, le cinque pagine con «Posta» segnata, la ricerca, la palette dei comandi, la sincronizzazione, il pulsante per passare all’aspetto scuro e «Nuovo messaggio». A sinistra la barra laterale, poi l’elenco e il pannello di lettura.

![Guarda la finestra appena aperta](../screenshot/finestra-navigazione/01-posta.png)

Per un agente

```js
await (async (page) => {
          await page.getByRole('heading', { name: 'Posta in arrivo', level: 1 }).waitFor();
        })(page);
await finish(page, false, 300);
```

### 2. Preme «Calendario»

La pagina cambia: la barra laterale mostra i calendari, il contenuto la settimana.

![Preme «Calendario»](../screenshot/finestra-navigazione/02-calendario.png)

Per un agente

```js
await (async (page) => {
          await place(page, 'Calendario').click();
          await page.getByRole('main', { name: 'Calendario' }).waitFor();
        })(page);
await finish(page, false, 300);
```

### 3. Preme «Rubrica»

I contatti, con le rubriche nella barra laterale.

![Preme «Rubrica»](../screenshot/finestra-navigazione/03-rubrica.png)

Per un agente

```js
await (async (page) => {
          await place(page, 'Rubrica').click();
          await page.getByRole('main', { name: 'Rubrica' }).waitFor();
        })(page);
await finish(page, false, 300);
```

### 4. Preme «Riunioni»

L’elenco delle riunioni, prossime e passate; a destra «Seleziona una riunione» finché non se ne sceglie una.

![Preme «Riunioni»](../screenshot/finestra-navigazione/04-riunioni.png)

Per un agente

```js
await (async (page) => {
          await place(page, 'Riunioni').click();
          await page.getByRole('main', { name: 'Riunioni' }).waitFor();
        })(page);
await finish(page, false, 300);
```

### 5. Preme «Assistente»

La pagina delle domande sulla propria posta.

![Preme «Assistente»](../screenshot/finestra-navigazione/05-assistente.png)

Per un agente

```js
await (async (page) => {
          await place(page, 'Assistente').click();
          await page.getByRole('main', { name: 'Assistente' }).waitFor();
        })(page);
await finish(page, false, 300);
```

### 6. Torna a «Posta»

Durante il caricamento il totale resta in attesa. Quando la cartella è pronta, si riapre «Q4 proposal» se è ancora presente.

_Immagine da aggiornare alla prossima acquisizione._

Per un agente

```js
await (async (page) => {
          await place(page, 'Posta').click();
          await page.getByRole('heading', { name: 'Posta in arrivo', level: 1 }).waitFor();
          await page.getByRole('heading', { name: /Q4 proposal/, level: 2 }).waitFor();
        })(page);
await finish(page, false, 300);
```

Alla fine del flusso chiudi il contesto con `await context.close()`.

## Varianti e casi limite

- Impostazioni e «Cronologia delle attività» non sono nella barra del titolo: stanno in fondo alla barra laterale e nel menu dell’utente ([La barra laterale](finestra-barra-laterale.md)).
- Dalla tastiera: la [palette dei comandi](finestra-palette-comandi.md) porta a ogni pagina.
- Sotto i 620 px, cioè solo nell’anteprima, le cinque pagine scendono in una barra in fondo ([Finestra piccola e disposizioni strette](finestra-stretta.md)).
- L’etichetta «Anteprima» nella barra del titolo c’è solo nel browser: dice che i dati sono di esempio.

## Nell’app installata

L’anteprima nel browser non mostra tutto ciò che fa l’app su Windows:

- Nell’app la barra del titolo è anche la maniglia per spostare la finestra e porta a destra i comandi riduci, ingrandisci e chiudi. Quando la X nasconde la finestra, si esce con «Esci» dal menu dell’icona nell’area di notifica.

## Codice

- [`desktop/src/App.tsx`](../../../desktop/src/App.tsx)
- [`desktop/src/ui/AppShell.tsx`](../../../desktop/src/ui/AppShell.tsx)
- [`desktop/src/components/Sidebar.tsx`](../../../desktop/src/components/Sidebar.tsx)
