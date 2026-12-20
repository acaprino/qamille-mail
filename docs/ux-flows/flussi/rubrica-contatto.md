<!-- Pagina generata da docs/ux-flows/agente: si cambia la definizione del flusso, non questo file. -->

# Aggiungere, modificare ed eliminare un contatto

| | |
|---|---|
| Categoria | Rubrica |
| Pagina | Rubrica |
| Id | `rubrica-contatto` |
| Riproduzione su una macchina autorizzata | `node docs/ux-flows/agente/run.mjs rubrica-contatto` |

Un contatto nuovo va in una rubrica che la persona sceglie. Lo stesso modulo serve per modificarlo. Eliminare chiede da quali rubriche toglierlo.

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
  A[Rubrica] -->|«Nuovo contatto»| B[Modulo «Nuovo contatto»]
  B -->|sceglie la rubrica, scrive nome e recapiti| C{«Salva»}
  C -->|manca la rubrica, o mancano nome, email e telefono| B
  C -->|ok| D[Scheda del contatto]
  D -->|«Modifica»| E[Modulo con i dati]
  E -->|«Salva»| D
  D -->|«Altre azioni sul contatto» → «Nascondi»| F[Fuori dall’elenco, visibile con «Mostra nascosti»]
  D -->|«Altre azioni sul contatto» → «Elimina…»| G[Conferma: da quali rubriche]
  G -->|«Elimina»| H[«Contatto eliminato»]
```

## Passi

### 1. Apre la Rubrica e preme «Nuovo contatto»

Il modulo chiede prima la rubrica, poi nome, azienda, ruolo, email, telefoni, indirizzi, compleanno e note. Email, telefoni e indirizzi si ripetono con «Aggiungi email», «Aggiungi telefono» e «Aggiungi indirizzo».

![Apre la Rubrica e preme «Nuovo contatto»](../screenshot/rubrica-contatto/01-nuovo-contatto.png)

Per un agente

```js
await (async (page) => {
          await contacts(page);
          await page.getByRole('button', { name: 'Nuovo contatto', exact: true }).click();
          await page.getByRole('dialog', { name: 'Nuovo contatto' }).waitFor();
        })(page);
await finish(page, false, 600);
```

### 2. Sceglie la rubrica «Locale» e scrive nome, azienda ed email

Ogni email ha un’etichetta libera (lavoro, casa…) e il suo valore.

![Sceglie la rubrica «Locale» e scrive nome, azienda ed email](../screenshot/rubrica-contatto/02-modulo-compilato.png)

Per un agente

```js
await (async (page) => {
          const form = page.getByRole('dialog', { name: 'Nuovo contatto' });
          await form.getByRole('combobox', { name: 'Rubrica' }).click();
          await page.getByRole('option', { name: 'Locale', exact: true }).click();
          await form.getByRole('textbox', { name: 'Nome' }).fill('Giulia Neri');
          await form.getByRole('textbox', { name: 'Azienda' }).fill('Studio Neri');
          await form.getByRole('textbox', { name: 'Email 1 etichetta' }).fill('lavoro');
          await form.getByRole('textbox', { name: 'Email 1', exact: true }).fill('giulia@studioneri.example');
        })(page);
await finish(page, false, 300);
```

### 3. Preme «Salva»

Il modulo si chiude; l’elenco passa a 18 contatti e la scheda del nuovo contatto è aperta.

![Preme «Salva»](../screenshot/rubrica-contatto/03-contatto-salvato.png)

Per un agente

```js
await (async (page) => {
          await page.getByRole('dialog', { name: 'Nuovo contatto' }).getByRole('button', { name: 'Salva' }).click();
          await page.getByRole('list', { name: 'Contatti' }).getByRole('button', { name: /^Giulia Neri/ }).waitFor();
        })(page);
await finish(page, false, 700);
```

### 4. Seleziona «Giulia Neri» e apre «Altre azioni sul contatto»

Il menu offre «Nascondi» ed «Elimina…».

![Seleziona «Giulia Neri» e apre «Altre azioni sul contatto»](../screenshot/rubrica-contatto/04-altre-azioni.png)

Per un agente

```js
await (async (page) => {
          await page.getByRole('list', { name: 'Contatti' }).getByRole('button', { name: /^Giulia Neri/ }).click();
          await page.getByRole('button', { name: 'Altre azioni sul contatto' }).click();
          await page.getByRole('menuitem', { name: 'Elimina…' }).waitFor();
        })(page);
await finish(page, false, 300);
```

### 5. Sceglie «Elimina…»

La conferma «Elimina contatto» elenca le rubriche in cui il contatto esiste: si sceglie da quali toglierlo.

![Sceglie «Elimina…»](../screenshot/rubrica-contatto/05-conferma-eliminazione.png)

Per un agente

```js
await (async (page) => {
          await page.getByRole('menuitem', { name: 'Elimina…' }).click();
          await page.getByRole('dialog', { name: 'Elimina contatto' }).waitFor();
        })(page);
await finish(page, false, 300);
```

### 6. Spunta «Locale» e conferma con «Elimina»

«Elimina» si accende solo con almeno una rubrica spuntata. Il contatto esce dall’elenco e un avviso conferma «Contatto eliminato».

![Spunta «Locale» e conferma con «Elimina»](../screenshot/rubrica-contatto/06-contatto-eliminato.png)

Per un agente

```js
await (async (page) => {
          await page.getByRole('dialog', { name: 'Elimina contatto' }).getByText('Locale', { exact: true }).click();
          await page.getByRole('dialog', { name: 'Elimina contatto' }).getByRole('button', { name: 'Elimina', exact: true }).click();
          await page.getByRole('list', { name: 'Contatti' }).getByRole('button', { name: /^Giulia Neri/ }).waitFor({ state: 'hidden' });
        })(page);
await finish(page, false, 300);
```

Alla fine del flusso chiudi il contesto con `await context.close()`.

## Varianti e casi limite

- «Modifica» nella scheda riapre lo stesso modulo con i dati del contatto.
- Un contatto di una rubrica in sola lettura (per esempio «Google · altri») non ha «Modifica»: si può solo aggiungere a una propria rubrica.
- «Nascondi» toglie il contatto dall’elenco senza eliminarlo; «Mostra nascosti» nel menu della rubrica lo fa rivedere e «Mostra di nuovo» lo ripristina.

## Codice

- [`desktop/src/components/Contacts.tsx`](../../../desktop/src/components/Contacts.tsx)
- [`desktop/src/components/contacts/ContactForm.tsx`](../../../desktop/src/components/contacts/ContactForm.tsx)
- [`desktop/src/lib/preview-contacts.ts`](../../../desktop/src/lib/preview-contacts.ts)
- [`desktop/tests/contacts.mjs`](../../../desktop/tests/contacts.mjs)
- [`docs/rubriche-specifica.md`](../../../docs/rubriche-specifica.md)
