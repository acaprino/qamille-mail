<!-- Pagina generata da docs/ux-flows/agente: si cambia la definizione del flusso, non questo file. -->

# Allargare una ricerca che non trova

| | |
|---|---|
| Categoria | Posta: cercare |
| Pagina | Posta |
| Id | `cerca-non-trovo` |
| Riproduzione su una macchina autorizzata | `node docs/ux-flows/agente/run.mjs cerca-non-trovo` |

Quando la ricerca non trova, lo stato vuoto lo dice e «Non la trovo» propone come allargarla: allargare le date, cercare la persona anche fra i destinatari o le parole anche nel testo, includere Spam e Cestino, cercare in tutti gli account, e, dove la casella lo permette, cercare sul server la posta non ancora scaricata.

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
  A[Ricerca senza risultati] --> B[«Nessuna email corrisponde ai filtri»]
  B -->|«Non la trovo»| C[Proposte per allargare]
  C -->|una proposta| D[Nuova ricerca]
  P[«Parziali»] -->|se disponibile, «Cerca sul server»| E[Ricerca nella casella remota]
  E -->|«Annulla ricerca sul server»| P
  E --> F[«Altri risultati dal server»]
```

## Passi

### 1. Scrive «fattura is:unread» nel campo di ricerca

Nessun messaggio: l’elenco mostra «Nessuna email corrisponde ai filtri» e invita ad aprire i filtri.

![Scrive «fattura is:unread» nel campo di ricerca](../screenshot/cerca-non-trovo/01-nessun-risultato.png)

Per un agente

```js
await (async (page) => {
          await field(page).fill('fattura is:unread');
          await page.getByText('Nessuna email corrisponde ai filtri').waitFor();
        })(page);
await finish(page, false, 900);
```

### 2. Preme «Non la trovo»

Nel riquadro «Amplia la ricerca» l’unica proposta è «Includi Spam e Cestino». La ricerca resta invariata finché non si sceglie la proposta.

![Preme «Non la trovo»](../screenshot/cerca-non-trovo/02-non-la-trovo.png)

Per un agente

```js
await (async (page) => {
          await page.getByRole('button', { name: 'Non la trovo' }).click();
          await page.getByRole('button', { name: 'Includi Spam e Cestino' }).waitFor();
        })(page);
await finish(page, false, 300);
```

Alla fine del flusso chiudi il contesto con `await context.close()`.

## Varianti e casi limite

- Se la copertura è incompleta o non verificata compare «Parziali» (nome accessibile «Risultati parziali»). «Cerca sul server» appare solo se la ricerca remota è disponibile. Vedi [Risultati parziali](cerca-risultati-parziali.md).
- Se cerchi per allegato, nome o tipo di file, «Parziali» compare anche finché Qamille non ha letto gli allegati di tutti i messaggi, e dice in quanti mancano: «Allegati ancora da leggere in 12 messaggi.»
- Durante la ricerca sul server il riquadro offre «Annulla ricerca sul server»; se ce ne sono altri, «Altri risultati dal server».

## Codice

- [`desktop/src/components/SearchBar.tsx`](../../../desktop/src/components/SearchBar.tsx)
- [`desktop/src/components/SearchFilters.tsx`](../../../desktop/src/components/SearchFilters.tsx)
- [`desktop/src/lib/search.ts`](../../../desktop/src/lib/search.ts)
- [`desktop/src/App.tsx`](../../../desktop/src/App.tsx)
- [`docs/ricerca-email-specifica.md`](../../../docs/ricerca-email-specifica.md)
- [`desktop/tests/remote-search.mjs`](../../../desktop/tests/remote-search.mjs)
