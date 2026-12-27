<!-- Pagina generata da docs/ux-flows/agente: si cambia la definizione del flusso, non questo file. -->

# Cercare nella posta

| | |
|---|---|
| Categoria | Posta: cercare |
| Pagina | Posta |
| Id | `cerca-posta` |
| Riproduzione su una macchina autorizzata | `node docs/ux-flows/agente/run.mjs cerca-posta` |

Il campo «Cerca nella posta» sta nella barra del titolo di ogni cartella della posta, tranne Bozze. I risultati prendono il posto dell’elenco mentre si scrive, con le parole trovate evidenziate, la cartella e la casella di ogni messaggio.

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
const field = (page) => page.getByRole('searchbox', { name: 'Cerca email' });
const panel = (page) => page.locator('#search-filters-popover');
```

## Mappa del flusso

```mermaid
flowchart TD
  A[Elenco della cartella] -->|clic nel campo, o Ctrl+K| B[Pannello: filtri rapidi e persone]
  B -->|scrive| C[«Risultati di ricerca» al posto dell’elenco]
  C -->|Invio| D[Ricerca ricordata, pannello chiuso]
  C -->|«Ordina per»| E[Più recenti / Pertinenza]
  C -->|clic su un risultato| F[Messaggio nel pannello di lettura]
  C -->|Esc, o campo svuotato| A
  C -->|testo non valido| G[«Correggi la ricerca» con «Cerca come testo»]
```

## Passi

### 1. Fa clic nel campo «Cerca nella posta»

Sotto il campo si apre un pannello con i filtri rapidi, le persone a cui si scrive di più (con un solo account, quelle di quella casella) e «Filtri avanzati».

![Fa clic nel campo «Cerca nella posta»](../screenshot/cerca-posta/01-pannello.png)

Per un agente

```js
await (async (page) => {
          await field(page).click();
          await panel(page).getByRole('group', { name: 'Filtri rapidi' }).waitFor();
        })(page);
await finish(page, false, 300);
```

### 2. Scrive «proposal»

L’elenco diventa «Risultati di ricerca»: un messaggio, con «proposal» evidenziato nell’oggetto. «Più recenti» resta visibile a sinistra. Il pannello copre parte della riga e indica «Tutti gli account · Tutta la posta, esclusi Spam e Cestino · Europe/Rome».

![Scrive «proposal»](../screenshot/cerca-posta/02-risultati.png)

Per un agente

```js
await (async (page) => {
          await field(page).fill('proposal');
          await page.getByRole('heading', { name: 'Risultati di ricerca', level: 1 }).waitFor();
        })(page);
await finish(page, false, 900);
```

### 3. Preme Invio e apre il risultato

Il pannello si chiude. A destra resta aperto «Q4 proposal», già selezionato all’avvio. Ora si vedono «Non la trovo» e il pulsante dei filtri.

![Preme Invio e apre il risultato](../screenshot/cerca-posta/03-risultato-aperto.png)

Per un agente

```js
await (async (page) => {
          await field(page).press('Enter');
          await page.locator('[data-mail-open]', { hasText: 'Q4 proposal' }).click();
          await page.getByRole('heading', { name: /Q4 proposal/, level: 2 }).waitFor();
        })(page);
await finish(page, false, 300);
```

### 4. Apre «Ordina per»

I risultati si ordinano per data («Più recenti») o per «Pertinenza». Qui resta selezionato «Più recenti». Con l’operatore `around:` compare anche «Più vicine».

![Apre «Ordina per»](../screenshot/cerca-posta/04-ordina.png)

Per un agente

```js
await (async (page) => {
          await page.getByRole('combobox', { name: 'Ordina per' }).click();
          await page.getByRole('option', { name: 'Pertinenza' }).waitFor();
        })(page);
await finish(page, false, 300);
```

### 5. Chiude l’elenco e svuota il campo

Tornano l’elenco e il messaggio che c’erano prima della ricerca.

![Chiude l’elenco e svuota il campo](../screenshot/cerca-posta/05-elenco-di-prima.png)

Per un agente

```js
await (async (page) => {
          await page.keyboard.press('Escape');
          await field(page).fill('');
          await page.getByRole('heading', { name: 'Posta in arrivo', level: 1 }).waitFor();
        })(page);
await finish(page, false, 300);
```

Alla fine del flusso chiudi il contesto con `await context.close()`.

## Varianti e casi limite

- Tastiera: Ctrl+K porta il fuoco nel campo. Il primo Esc chiude il pannello, il secondo svuota il campo.
- Palette dei comandi: «Cerca nella posta».
- La ricerca vale per l’account scelto nella barra laterale; con «Tutti gli account» cerca in tutte le caselle.
- Il campo accetta operatori (`from:`, `has:attachment`, `before:`…): il pannello li mostra sotto «Mostra operatori». Una ricerca scritta male mostra «Correggi la ricerca» con «Cerca come testo».
- «Salva ricerca», in fondo al pannello, conserva la ricerca mostrata nella barra laterale con caselle, periodo e ordine. Il tasto destro sulla riga permette di modificarla, spostarla o eliminarla.
- Fuori dalla posta, Ctrl+K richiama la ricerca della posta. Il campo «Cerca nei contatti» della Rubrica serve invece a cercare persone.

## Codice

- [`desktop/src/components/SearchBar.tsx`](../../../desktop/src/components/SearchBar.tsx)
- [`desktop/src/components/SearchFilters.tsx`](../../../desktop/src/components/SearchFilters.tsx)
- [`desktop/src/lib/search.ts`](../../../desktop/src/lib/search.ts)
- [`desktop/src/App.tsx`](../../../desktop/src/App.tsx)
- [`docs/ricerca-email-specifica.md`](../../../docs/ricerca-email-specifica.md)
