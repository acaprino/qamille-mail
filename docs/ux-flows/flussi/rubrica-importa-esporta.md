<!-- Pagina generata da docs/ux-flows/agente: si cambia la definizione del flusso, non questo file. -->

# Aggiornare, importare ed esportare la rubrica

| | |
|---|---|
| Categoria | Rubrica |
| Pagina | Rubrica |
| Id | `rubrica-importa-esporta` |
| Riproduzione su una macchina autorizzata | `node docs/ux-flows/agente/run.mjs rubrica-importa-esporta` |

«Altre azioni sulla rubrica» raccoglie ciò che riguarda tutta la rubrica e non un contatto: la sincronizzazione con Google, i contatti nascosti, l’importazione e l’esportazione in vCard.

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
const contacts = async (page) => {
  await page.getByRole('navigation', { name: 'Navigazione principale' }).getByRole('button', { name: 'Rubrica' }).click();
  await page.getByRole('list', { name: 'Contatti' }).waitFor();
};
const sidebar = (page) => page.getByRole('navigation', { name: 'Barra laterale' });
```

## Mappa del flusso

```mermaid
flowchart TD
  A[«Altre azioni sulla rubrica»] -->|«Aggiorna ora»| B{Esito}
  B -->|manca il consenso| P[«Rubriche non aggiornate.»]
  P -->|«Consenti la lettura»| B
  B -->|riuscito| S[«Rubriche aggiornate»]
  B -->|errore o risultato parziale| R[Controlla le rubriche interessate]
  A -->|«Mostra nascosti»| C[Elenco con i contatti nascosti]
  A -->|«Importa .vcf»| D[Scelta del file per la rubrica locale]
  A -->|«Esporta .vcf»| E[Esportazione se la rubrica locale contiene contatti]
```

## Passi

### 1. Apre la Rubrica e preme «Altre azioni sulla rubrica»

Il menu ha quattro voci: Aggiorna ora, Mostra nascosti (una voce da spuntare, spenta), Importa .vcf, Esporta .vcf.

![Apre la Rubrica e preme «Altre azioni sulla rubrica»](../screenshot/rubrica-importa-esporta/01-menu-rubrica.png)

Per un agente

```js
await (async (page) => {
          await contacts(page);
          await page.getByRole('button', { name: 'Altre azioni sulla rubrica' }).click();
          await page.getByRole('menuitem', { name: 'Aggiorna ora' }).waitFor();
        })(page);
await finish(page, false, 300);
```

### 2. Sceglie «Aggiorna ora»

La rubrica Google non viene aggiornata. L’avviso chiede il permesso. «Consenti la lettura» è ancora disponibile.

_Immagine da aggiornare alla prossima acquisizione._

Per un agente

```js
await (async (page) => {
          await page.getByRole('menuitem', { name: 'Aggiorna ora' }).click();
          await page.getByText('Rubriche non aggiornate.', { exact: true }).waitFor();
          await page.getByRole('button', { name: 'Consenti la lettura' }).waitFor();
        })(page);
await finish(page, false, 800);
```

### 3. Nell’anteprima preme «Consenti la lettura»

Scompare la richiesta di permesso. Dopo l’aggiornamento simulato compare «Rubriche aggiornate».

_Immagine da aggiornare alla prossima acquisizione._

Per un agente

```js
await (async (page) => {
          const allow = page.getByRole('button', { name: 'Consenti la lettura' });
          await allow.click();
          await allow.waitFor({ state: 'hidden' });
          await page.getByText('Rubriche aggiornate', { exact: true }).waitFor();
        })(page);
await finish(page, false, 300);
```

Alla fine del flusso chiudi il contesto con `await context.close()`.

## Varianti e casi limite

- L’esportazione riguarda la rubrica locale, qualunque sia la selezione. Nell’anteprima il contenuto esportato è sempre vuoto, anche con contatti presenti. L’importazione di prova conta le vCard come saltate e non aggiunge schede.
- Con la rubrica locale vuota «Esporta .vcf» non salva nulla e lo dice con un avviso: «La rubrica locale è vuota».

## Nell’app installata

L’anteprima nel browser non mostra tutto ciò che fa l’app su Windows:

- «Importa .vcf» permette di scegliere un file. «Esporta .vcf» propone dove salvare i contatti locali se ce ne sono.

## Codice

- [`desktop/src/components/Contacts.tsx`](../../../desktop/src/components/Contacts.tsx)
- [`desktop/src/components/contacts/ContactForm.tsx`](../../../desktop/src/components/contacts/ContactForm.tsx)
- [`desktop/src/lib/preview-contacts.ts`](../../../desktop/src/lib/preview-contacts.ts)
- [`desktop/tests/contacts.mjs`](../../../desktop/tests/contacts.mjs)
- [`docs/rubriche-specifica.md`](../../../docs/rubriche-specifica.md)
