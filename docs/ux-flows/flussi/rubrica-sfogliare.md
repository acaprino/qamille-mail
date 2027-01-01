<!-- Pagina generata da docs/ux-flows/agente: si cambia la definizione del flusso, non questo file. -->

# Trovare un contatto e scrivergli

| | |
|---|---|
| Categoria | Rubrica |
| Pagina | Rubrica |
| Id | `rubrica-sfogliare` |
| Riproduzione su una macchina autorizzata | `node docs/ux-flows/agente/run.mjs rubrica-sfogliare` |

La Rubrica mette insieme più rubriche: quella locale, quelle di Google di ogni account e le persone incontrate nella posta. Si filtra per rubrica dalla barra laterale, si cerca per nome, email o telefono, e dalla scheda si scrive al contatto.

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
  A[«Rubrica» nella barra del titolo] --> B[Elenco di tutti i contatti]
  B -->|una rubrica nella barra laterale| C[Solo i contatti di quella rubrica]
  B -->|«Cerca nei contatti»| D[Contatti che corrispondono]
  D -->|nessuno| E[«Nessun contatto»]
  B -->|clic su un contatto| F[Scheda: recapiti, dettagli, origini]
  F -->|«Scrivi»| G[Compositore con l’indirizzo in «A»]
  F -->|«Copia» accanto a un recapito| H[Negli appunti]
```

## Passi

### 1. Fa clic su «Rubrica» nella barra del titolo

A sinistra le rubriche, al centro l’elenco dei contatti con la rubrica di provenienza, a destra il posto della scheda. Un avviso chiede il permesso di leggere i contatti di Google.

![Fa clic su «Rubrica» nella barra del titolo](../screenshot/rubrica-sfogliare/01-rubrica.png)

Per un agente

```js
await (async (page) => {
          await contacts(page);
        })(page);
await finish(page, false, 700);
```

### 2. Scrive «rossi» in «Cerca nei contatti»

Restano tre righe, una per Maria Rossi e due per Mario Rossi, in rubriche diverse.

![Scrive «rossi» in «Cerca nei contatti»](../screenshot/rubrica-sfogliare/02-ricerca.png)

Per un agente

```js
await (async (page) => {
          await page.getByRole('searchbox', { name: 'Cerca nei contatti' }).fill('rossi');
          await page.getByRole('list', { name: 'Contatti' }).getByRole('button', { name: /^Maria Rossi/ }).waitFor();
        })(page);
await finish(page, false, 700);
```

### 3. Fa clic su «Maria Rossi»

Maria viene dalla posta ed è in sola lettura. La scheda mostra il recapito, l’origine e «Aggiungi ai contatti». Per inviarle un’email c’è «Scrivi».

![Fa clic su «Maria Rossi»](../screenshot/rubrica-sfogliare/03-scheda.png)

Per un agente

```js
await (async (page) => {
          await page.getByRole('list', { name: 'Contatti' }).getByRole('button', { name: /^Maria Rossi/ }).click();
          await page.getByRole('button', { name: 'Scrivi' }).waitFor();
        })(page);
await finish(page, false, 500);
```

### 4. Preme «Scrivi»

Si apre il compositore con l’indirizzo del contatto già in «A».

![Preme «Scrivi»](../screenshot/rubrica-sfogliare/04-scrivi.png)

Per un agente

```js
await (async (page) => {
          await page.getByRole('button', { name: 'Scrivi' }).click();
          await page.locator('.composer-panel').getByRole('textbox', { name: 'Corpo del messaggio' }).waitFor();
        })(page);
await finish(page, false, 900);
```

### 5. Elimina la bozza di prova con «Elimina bozza», svuota la ricerca e sceglie la rubrica «Locale» nella barra laterale

Restano i contatti della rubrica locale. «Bozza eliminata» offre «Annulla». Per conservare invece una bozza usa «Salva e chiudi la bozza».

![Elimina la bozza di prova con «Elimina bozza», svuota la ricerca e sceglie la rubrica «Locale» nella barra laterale](../screenshot/rubrica-sfogliare/05-una-rubrica.png)

Per un agente

```js
await (async (page) => {
          await page.locator('.composer-panel').getByRole('button', { name: 'Elimina bozza' }).click();
          await page.locator('.composer-panel').waitFor({ state: 'hidden' });
          await page.locator('[data-toast-id^="undo:"]:not([inert])').filter({ hasText: 'Bozza eliminata' }).getByRole('button', { name: 'Annulla', exact: true }).waitFor();
          await page.getByRole('searchbox', { name: 'Cerca nei contatti' }).fill('');
          await sidebar(page).getByRole('button', { name: 'Locale', exact: true }).click();
        })(page);
await finish(page, false, 600);
```

Alla fine del flusso chiudi il contesto con `await context.close()`.

## Varianti e casi limite

- Le persone trovate nella posta («Posta · casella») non sono ancora contatti: la scheda offre «Aggiungi ai contatti». Lo stesso pulsante è nei dettagli di un messaggio aperto.
- «Consenti la lettura» apre il consenso di Google per i contatti di quell’account.
- Ogni contatto sincronizzato mostra il suo stato: Sincronizzato, In attesa, Conflitto, Errore. Un conflitto si risolve con «Tieni la mia» o «Tieni quella di Google».
- In fondo a un elenco lungo: «Carica altri contatti».
- A finestra stretta la scheda prende tutta la pagina e «Torna ai contatti» riporta all’elenco.

## Codice

- [`desktop/src/components/Contacts.tsx`](../../../desktop/src/components/Contacts.tsx)
- [`desktop/src/components/contacts/ContactForm.tsx`](../../../desktop/src/components/contacts/ContactForm.tsx)
- [`desktop/src/lib/preview-contacts.ts`](../../../desktop/src/lib/preview-contacts.ts)
- [`desktop/tests/contacts.mjs`](../../../desktop/tests/contacts.mjs)
- [`docs/rubriche-specifica.md`](../../../docs/rubriche-specifica.md)
