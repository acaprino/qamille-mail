<!-- Pagina generata da docs/ux-flows/agente: si cambia la definizione del flusso, non questo file. -->

# Scrivere e inviare un nuovo messaggio

| | |
|---|---|
| Categoria | Posta: scrivere |
| Pagina | Posta |
| Id | `scrivere-nuovo` |
| Riproduzione su una macchina autorizzata | `node docs/ux-flows/agente/run.mjs scrivere-nuovo` |

Il compositore si apre in basso, sopra la pagina, da qualsiasi punto dell’app. Le modifiche si salvano automaticamente nelle bozze. Dopo «Invia» c’è tempo per annullare prima del tentativo di consegna.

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
const composer = (page) => page.locator('.composer-panel');
const checkSubject = async (page, expected) => {
  const field = composer(page).getByRole('textbox', { name: 'Oggetto' });
  await field.waitFor();
  if (await field.inputValue() !== expected) throw new Error('Unexpected draft subject');
};
```

## Mappa del flusso

```mermaid
flowchart TD
  A[Qualsiasi pagina] -->|«Nuovo messaggio», o N| B[Compositore vuoto: «Salvato nelle bozze»]
  B -->|scrive destinatari, oggetto, testo| C[Bozza salvata a ogni modifica]
  C -->|«Invia»| D[Compositore chiuso, avviso con «Annulla»]
  C -->|«Invia» senza oggetto, senza il file promesso o con un file vuoto| Q[Una domanda: «Allega file», «Aggiungi oggetto», «Torna alla bozza»]
  Q -->|corregge o torna alla bozza| C
  Q -->|«Invia comunque»| D
  D -->|«Annulla»| C
  D -->|scade il tempo| T[Tentativo di invio]
  T -->|invio riuscito| E[Messaggio in Inviati]
  T -->|l’invio fallisce| H[Avviso con l’errore e «Ignora l’azione non riuscita»]
  T -->|la connessione non si apre| W[In attesa in cima alla pagina]
  W -->|nuovo tentativo| T
  W -->|«Rinuncia»| G
  C -->|«Elimina bozza»| F[Bozza scartata]
  C -->|«Salva e chiudi la bozza»| G[Bozza in Bozze]
```

## Passi

### 1. Preme «Nuovo messaggio» nella barra del titolo

Il compositore si apre in basso: mittente già scelto, campi A e Oggetto, barra di formattazione, corpo, e in fondo Invia (spento), Allega file, Firma, Elimina bozza. In fondo alla finestra compare la scheda della bozza.

![Preme «Nuovo messaggio» nella barra del titolo](../screenshot/scrivere-nuovo/01-compositore-vuoto.png)

Per un agente

```js
await (async (page) => {
          await page.getByRole('button', { name: 'Nuovo messaggio' }).click();
          await composer(page).getByRole('textbox', { name: 'Corpo del messaggio' }).waitFor();
        })(page);
await finish(page, false, 900);
```

### 2. Scrive un indirizzo in «A» e lo conferma con Invio

L’indirizzo diventa un’etichetta nel campo. Mentre si scrive, la rubrica propone i contatti che corrispondono.

![Scrive un indirizzo in «A» e lo conferma con Invio](../screenshot/scrivere-nuovo/02-destinatario.png)

Per un agente

```js
await (async (page) => {
          const to = composer(page).getByRole('combobox', { name: 'A', exact: true });
          await to.fill('maria@client-example.com');
          await to.press('Enter');
        })(page);
await finish(page, false, 300);
```

### 3. Scrive l’oggetto e il testo

Lo stato in testa passa da «Modifiche non salvate» a «Salvato nelle bozze»; «Invia» è acceso.

![Scrive l’oggetto e il testo](../screenshot/scrivere-nuovo/03-messaggio-scritto.png)

Per un agente

```js
await (async (page) => {
          await composer(page).getByRole('textbox', { name: 'Oggetto' }).fill('Budget Q4: i miei commenti');
          const body = composer(page).getByRole('textbox', { name: 'Corpo del messaggio' });
          await body.click();
          await page.keyboard.type('Ciao Maria, ho letto la proposta: il budget va bene, sposterei il lancio di una settimana.');
          await composer(page).getByText('Salvato nelle bozze').waitFor();
        })(page);
await finish(page, false, 1200);
```

### 4. Preme «Invia»

Il compositore si chiude e in basso compare l’avviso dell’invio con «Annulla» e il tempo rimasto.

![Preme «Invia»](../screenshot/scrivere-nuovo/04-inviato-annullabile.png)

Per un agente

```js
await (async (page) => {
          await composer(page).getByRole('button', { name: 'Invia', exact: true }).click();
          await page.getByRole('region', { name: 'Azioni recenti sulle email' }).waitFor();
        })(page);
await finish(page, false, 300);
```

### 5. Lascia scadere il tempo per annullare

L’anteprima non invia. In cima alla pagina un avviso rosso, che non copre nulla, dice «Impossibile confermare: Invio del messaggio» e «Operazione non riuscita», con il motivo in inglese tra parentesi: serve l’app. «Ignora» ha il nome «Ignora l’azione non riuscita». La bozza resta disponibile.

![Lascia scadere il tempo per annullare](../screenshot/scrivere-nuovo/05-invio-non-riuscito.png)

Per un agente

```js
await (async (page) => {
          await page.clock.fastForward(15000);
          await page.getByRole('button', { name: 'Ignora l’azione non riuscita' }).waitFor();
        })(page);
await finish(page, false, 300);
```

Alla fine del flusso chiudi il contesto con `await context.close()`.

## Varianti e casi limite

- Tastiera, con «Scorciatoie a un tasto» attive: `N` apre un nuovo messaggio. Palette dei comandi: «Nuovo messaggio».
- «Cc» e «Ccn» aggiungono i loro campi. «Da» sceglie la casella o un alias configurato in Impostazioni → Firme e alias.
- «Annulla» nell’avviso riapre il compositore con il messaggio com’era.
- Un invio non riuscito resta in cima alla pagina, finché non lo chiudi, e in Cronologia delle attività; la bozza non va persa.
- Se la connessione non si apre, il messaggio aspetta in cima alla pagina, con i secondi al prossimo tentativo, e parte da solo quando torna. «Rinuncia» lo ferma e la bozza torna in Bozze.
- Un collegamento `mailto:` (dal sistema o da «Scrivi» nella Rubrica) apre il compositore già compilato.
- La X normalmente nasconde la finestra. «Esci» interrompe il conto alla rovescia e prova subito a inviare. Se non resta nulla in sospeso, Qamille esce senza chiedere conferma. Per fermare il messaggio premi [Annulla](scrivere-annullare-invio.md) prima di uscire.

## Codice

- [`desktop/src/components/Composer.tsx`](../../../desktop/src/components/Composer.tsx)
- [`desktop/src/components/ComposerDock.tsx`](../../../desktop/src/components/ComposerDock.tsx)
- [`desktop/src/ui/DraftTabs.tsx`](../../../desktop/src/ui/DraftTabs.tsx)
- [`desktop/src/lib/composer.ts`](../../../desktop/src/lib/composer.ts)
- [`desktop/src/App.tsx`](../../../desktop/src/App.tsx)
- [`desktop/src/lib/window-close.ts`](../../../desktop/src/lib/window-close.ts)
- [`desktop/src/lib/undo-close.ts`](../../../desktop/src/lib/undo-close.ts)
- [`desktop/src/lib/preview.ts`](../../../desktop/src/lib/preview.ts)
