<!-- Pagina generata da docs/ux-flows/agente: si cambia la definizione del flusso, non questo file. -->

# Unire i contatti duplicati

| | |
|---|---|
| Categoria | Rubrica |
| Pagina | Rubrica |
| Id | `rubrica-duplicati` |
| Riproduzione su una macchina autorizzata | `node docs/ux-flows/agente/run.mjs rubrica-duplicati` |

Qamille riconosce le schede che sembrano la stessa persona e le conta in «Duplicati» nella barra laterale. Per ogni coppia la persona decide: unirle, scegliendo in quali rubriche tenere il contatto unito e correggendo il contatto risultante, oppure lasciarle separate.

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
  A[Barra laterale → «Duplicati»] --> B[Elenco delle coppie proposte]
  B -->|«Stessa persona»| S[Le due schede restano, collegate]
  B -->|«Persone diverse»| N[La coppia non viene più proposta]
  B -->|«Unisci…»| C[Confronto delle due schede]
  C -->|sceglie le rubriche e corregge il contatto risultante| D{Controlla «Cosa succederà»}
  D -->|«Unisci» o «Unisci ed elimina» con il numero di copie| E[«Contatti uniti», con «Annulla unione»]
  E -->|«Annulla unione»| R[Verifica le schede ripristinate]
  B -->|nessuna coppia| F[Niente da unire]
```

## Passi

### 1. Apre la Rubrica e fa clic su «Duplicati» nella barra laterale

In testa all’elenco si apre «Potenziali duplicati»: per ogni coppia le due schede con la loro rubrica e tre scelte, «Stessa persona», «Persone diverse» e «Unisci…».

![Apre la Rubrica e fa clic su «Duplicati» nella barra laterale](../screenshot/rubrica-duplicati/01-duplicati.png)

Per un agente

```js
await (async (page) => {
          await contacts(page);
          await sidebar(page).getByRole('button', { name: /^Duplicati/ }).click();
          await page.getByText('Potenziali duplicati').waitFor();
        })(page);
await finish(page, false, 700);
```

### 2. Preme «Unisci…» per Ada Lovelace e Ada L.

In «Unisci contatti» sono spuntate Locale e la rubrica Google di lavoro. La casella della seconda rubrica Google non è spuntata. «Contatto risultante» è ancora una proposta. Scorri fino a «Cosa succederà» prima di confermare.

![Preme «Unisci…» per Ada Lovelace e Ada L.](../screenshot/rubrica-duplicati/02-confronto.png)

Per un agente

```js
await (async (page) => {
          await page.getByRole('article').filter({ hasText: 'Ada Lovelace' }).getByRole('button', { name: 'Unisci…' }).click();
          await page.getByRole('dialog', { name: 'Unisci contatti' }).getByText('Contatto risultante').waitFor();
        })(page);
await finish(page, false, 600);
```

Alla fine del flusso chiudi il contesto con `await context.close()`.

## Varianti e casi limite

- Se togli una rubrica che contiene già una copia, puoi eliminarla. Leggi il numero in «Unisci ed elimina» prima di continuare. Con [Annulla unione](rubrica-unire-annullare.md) una scheda eliminata su Google può essere ricreata come nuovo contatto.
- Il conteggio accanto a «Duplicati» scende a ogni coppia risolta.

## Codice

- [`desktop/src/components/Contacts.tsx`](../../../desktop/src/components/Contacts.tsx)
- [`desktop/src/components/contacts/ContactForm.tsx`](../../../desktop/src/components/contacts/ContactForm.tsx)
- [`desktop/src/lib/preview-contacts.ts`](../../../desktop/src/lib/preview-contacts.ts)
- [`desktop/tests/contacts.mjs`](../../../desktop/tests/contacts.mjs)
- [`docs/rubriche-specifica.md`](../../../docs/rubriche-specifica.md)
- [`desktop/src/components/contacts/DuplicatesPanel.tsx`](../../../desktop/src/components/contacts/DuplicatesPanel.tsx)
- [`desktop/src/components/contacts/MergeDialog.tsx`](../../../desktop/src/components/contacts/MergeDialog.tsx)
