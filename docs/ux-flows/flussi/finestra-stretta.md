<!-- Pagina generata da docs/ux-flows/agente: si cambia la definizione del flusso, non questo file. -->

# Finestra piccola e disposizioni strette

| | |
|---|---|
| Categoria | Finestra e navigazione |
| Pagina | Finestra |
| Id | `finestra-stretta` |
| Riproduzione su una macchina autorizzata | `node docs/ux-flows/agente/run.mjs finestra-stretta` |

La finestra dell’app su Windows non scende sotto 1000×640 px: lì le tre colonne restano e le cinque pagine passano in una riga sotto la barra del titolo. Le disposizioni più strette, a una colonna, esistono nell’interfaccia ma si raggiungono solo nell’anteprima nel browser.

## Punto di partenza

L’anteprima appena aperta: Posta in arrivo, con i dati di esempio.

Con Chromium già aperto come `browser` ([guida](../riprodurre.md)), esegui questi blocchi in ordine nello stesso modulo. Ogni passo usa lo stato lasciato dal precedente.

```js
const context = await browser.newContext({
  "viewport": {
    "width": 1000,
    "height": 640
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
flowchart TD
  A[1000×640: tre colonne, pagine in una riga a parte] -->|più stretta, solo nell’anteprima| B[Messaggio a tutta finestra]
  B -->|«Torna ai messaggi»| C[Elenco a tutta finestra]
  C -->|clic su un messaggio| B
  C -->|«Apri il menu»| D[Menu: account, cartelle, etichette]
  D -->|sceglie una cartella| C
  C -->|barra in fondo| E[Calendario, Rubrica, Riunioni, Assistente]
```

## Passi

### 1. Riduce la finestra al minimo (1000×640)

Restano le tre colonne. Le cinque pagine passano in una riga sotto la barra del titolo e, nel pannello di lettura, le azioni meno usate vanno sotto «Altre azioni sul messaggio».

_Immagine da aggiornare alla prossima acquisizione._

Per un agente

```js
await (async (page) => {
          await page.getByRole('heading', { name: 'Posta in arrivo', level: 1 }).waitFor();
        })(page);
await finish(page, false, 300);
```

### 2. Nell’anteprima, stringe la finestra a 520 px

Si vede solo il messaggio aperto, con «Torna ai messaggi» in testa alla barra delle azioni. Le pagine sono scese in una barra in fondo.

![Nell’anteprima, stringe la finestra a 520 px](../screenshot/finestra-stretta/02-messaggio.png)

Per un agente

```js
await (async (page) => {
          await page.setViewportSize({ width: 520, height: 800 });
          await page.getByRole('button', { name: 'Torna ai messaggi' }).waitFor();
        })(page);
await finish(page, false, 300);
```

### 3. Preme «Torna ai messaggi»

L’elenco prende tutta la finestra.

![Preme «Torna ai messaggi»](../screenshot/finestra-stretta/03-elenco.png)

Per un agente

```js
await (async (page) => {
          await page.getByRole('button', { name: 'Torna ai messaggi' }).click();
          await page.getByRole('heading', { name: 'Posta in arrivo', level: 1 }).waitFor();
        })(page);
await finish(page, false, 300);
```

### 4. Preme «Apri il menu» nella barra del titolo

La barra laterale entra da sinistra sopra l’elenco: account, cartelle, etichette, attività e impostazioni.

![Preme «Apri il menu» nella barra del titolo](../screenshot/finestra-stretta/04-menu.png)

Per un agente

```js
await (async (page) => {
          await page.getByRole('button', { name: 'Apri il menu' }).click();
          await sidebar(page).getByRole('button', { name: /^Da fare/ }).waitFor();
        })(page);
await finish(page, false, 300);
```

### 5. Sceglie «Da fare»

Il menu si chiude e l’elenco mostra la cartella scelta.

![Sceglie «Da fare»](../screenshot/finestra-stretta/05-cartella.png)

Per un agente

```js
await (async (page) => {
          await sidebar(page).getByRole('button', { name: /^Da fare/ }).click();
          await page.getByRole('heading', { name: 'Da fare', level: 1 }).waitFor();
        })(page);
await finish(page, false, 300);
```

### 6. Preme «Calendario» nella barra in fondo

Il calendario, anch’esso su una colonna.

![Preme «Calendario» nella barra in fondo](../screenshot/finestra-stretta/06-calendario.png)

Per un agente

```js
await (async (page) => {
          await place(page, 'Calendario').click();
          await page.getByRole('main', { name: 'Calendario' }).waitFor();
        })(page);
await finish(page, false, 300);
```

Alla fine del flusso chiudi il contesto con `await context.close()`.

## Varianti e casi limite

- A larghezze di mezzo (per esempio 720 px) la barra laterale resta come colonna di icone e le pagine stanno su una riga separata in alto. l’elenco e il messaggio si alternano allo stesso modo.
- Allargando la finestra tornano le tre colonne, senza perdere la cartella né il messaggio aperto.

## Nell’app installata

L’anteprima nel browser non mostra tutto ciò che fa l’app su Windows:

- `minWidth: 1000` e `minHeight: 640` in `desktop/src-tauri/tauri.conf.json`: nell’app installata si vede solo il primo passo.

## Codice

- [`desktop/src/App.tsx`](../../../desktop/src/App.tsx)
- [`desktop/src/ui/AppShell.tsx`](../../../desktop/src/ui/AppShell.tsx)
- [`desktop/src/components/Sidebar.tsx`](../../../desktop/src/components/Sidebar.tsx)
- [`desktop/src-tauri/tauri.conf.json`](../../../desktop/src-tauri/tauri.conf.json)
