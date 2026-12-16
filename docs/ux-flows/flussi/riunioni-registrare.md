<!-- Pagina generata da docs/ux-flows/agente: si cambia la definizione del flusso, non questo file. -->

# Registrare una riunione

| | |
|---|---|
| Categoria | Riunioni |
| Pagina | Riunioni |
| Id | `riunioni-registrare` |
| Riproduzione su una macchina autorizzata | `node docs/ux-flows/agente/run.mjs riunioni-registrare` |

«Registra ora» apre le opzioni. «Registra» avvia la registrazione. Passando alla Posta resta visibile un indicatore. Dopo «Termina», la trascrizione e la sintesi dipendono dai motori disponibili.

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
  A[Riunioni] -->|«Registra ora»| B[Nome facoltativo e dispositivi]
  B -->|«Registra»| C[In registrazione: tempo, livelli, Pausa, Termina]
  C -->|cambia pagina| D[Indicatore nella striscia di stato: clic per tornare]
  C -->|«Pausa» / «Riprendi»| C
  C -->|«Termina»| E[Elaborazione con i motori disponibili]
  E --> F[Riunione tra le passate]
  H[Evento con collegamento nell’app installata] -->|«Partecipa e registra»| C
```

## Passi

### 1. Apre Riunioni e preme «Registra ora»

Sotto il pulsante si apre un riquadro: un nome, facoltativo, e che cosa verrà registrato (microfono e audio del computer, con i dispositivi predefiniti).

![Apre Riunioni e preme «Registra ora»](../screenshot/riunioni-registrare/01-registra-ora.png)

Per un agente

```js
await (async (page) => {
          await meetings(page);
          await page.getByRole('button', { name: 'Registra ora' }).click();
          await page.getByRole('dialog', { name: 'Registra ora' }).waitFor();
        })(page);
await finish(page, false, 500);
```

### 2. Scrive un nome e preme «Registra»

La riunione compare tra quelle «In corso» e il dettaglio mostra la registrazione: tempo trascorso, livelli di microfono e audio del computer, «Pausa» e «Termina».

![Scrive un nome e preme «Registra»](../screenshot/riunioni-registrare/02-in-registrazione.png)

Per un agente

```js
await (async (page) => {
          const dialog = page.getByRole('dialog', { name: 'Registra ora' });
          await dialog.getByRole('textbox', { name: /Nome/ }).fill('Chiamata con il fornitore');
          await dialog.getByRole('button', { name: 'Registra', exact: true }).click();
          await page.getByRole('button', { name: 'Termina' }).waitFor();
        })(page);
await finish(page, false, 1200);
```

### 3. Passa alla Posta mentre registra

Sotto la barra del titolo una striscia di stato dice «Registrazione in corso», con il tempo trascorso e quanto audio è già salvato («Su disco»), e «Apri Meeting» riporta alla riunione. Il nome usato dal lettore di schermo è «Apri registrazione».

![Passa alla Posta mentre registra](../screenshot/riunioni-registrare/03-indicatore.png)

Per un agente

```js
await (async (page) => {
          await place(page, 'Posta').click();
          await page.getByRole('heading', { name: 'Posta in arrivo', level: 1 }).waitFor();
          await page.getByRole('button', { name: 'Apri registrazione', exact: true }).waitFor();
        })(page);
await finish(page, false, 700);
```

### 4. Torna alla riunione e preme «Termina»

La riunione passa sotto «In elaborazione». Il dettaglio mostra «Sto trascrivendo la riunione», qui al 25%, e «Annulla». Si può lasciare la pagina mentre il lavoro continua.

![Torna alla riunione e preme «Termina»](../screenshot/riunioni-registrare/04-terminata.png)

Per un agente

```js
await (async (page) => {
          await place(page, 'Riunioni').click();
          await page.getByRole('list', { name: 'In corso' }).getByRole('button', { name: /^Chiamata con il fornitore/ }).click();
          await page.getByRole('button', { name: 'Termina' }).click();
          await page.getByText('Sto trascrivendo la riunione', { exact: true }).waitFor();
        })(page);
await finish(page, false, 1200);
```

Alla fine del flusso chiudi il contesto con `await context.close()`.

## Varianti e casi limite

- Nell’app installata, da un evento del Calendario con collegamento, «Partecipa e registra» apre la chiamata e avvia la registrazione con il nome dell’evento.
- Con una registrazione già in corso «Registra ora» è spento («Una registrazione è già in corso»).
- Per uscire mentre registri, scegli «Esci» dal menu dell’icona e rispondi alla richiesta di conferma. Nascondere la finestra con la X non termina la registrazione.
- Nell’app installata, con i promemoria attivi, una finestra avvisa prima delle riunioni con collegamento supportato. Vedi Impostazioni → Riunioni.
- Microfono, audio del computer, lingua e motore di trascrizione si scelgono in Impostazioni → Riunioni.

## Nell’app installata

L’anteprima nel browser non mostra tutto ciò che fa l’app su Windows:

- La registrazione vera usa i dispositivi audio di Windows; l’anteprima la simula senza catturare audio.
- Il promemoria delle riunioni è una seconda finestra Tauri (`desktop/reminder.html`).

## Codice

- [`desktop/src/components/Meetings.tsx`](../../../desktop/src/components/Meetings.tsx)
- [`desktop/src/components/meetings/MeetingList.tsx`](../../../desktop/src/components/meetings/MeetingList.tsx)
- [`desktop/src/components/meetings/MeetingDetailView.tsx`](../../../desktop/src/components/meetings/MeetingDetailView.tsx)
- [`desktop/src/lib/meetings.ts`](../../../desktop/src/lib/meetings.ts)
- [`desktop/tests/meetings.mjs`](../../../desktop/tests/meetings.mjs)
- [`docs/meetings-specifica.md`](../../../docs/meetings-specifica.md)
- [`desktop/src/components/meetings/RecordNow.tsx`](../../../desktop/src/components/meetings/RecordNow.tsx)
- [`desktop/src/components/meetings/MeetingLive.tsx`](../../../desktop/src/components/meetings/MeetingLive.tsx)
- [`desktop/src/components/meetings/MeetingRecordingIndicator.tsx`](../../../desktop/src/components/meetings/MeetingRecordingIndicator.tsx)
