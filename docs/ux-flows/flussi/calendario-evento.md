<!-- Pagina generata da docs/ux-flows/agente: si cambia la definizione del flusso, non questo file. -->

# Creare, riaprire ed eliminare un evento

| | |
|---|---|
| Categoria | Calendario |
| Pagina | Calendario |
| Id | `calendario-evento` |
| Riproduzione su una macchina autorizzata | `node docs/ux-flows/agente/run.mjs calendario-evento` |

Un evento si crea da «Nuovo evento» o con un clic su una casella della griglia. Il modulo si apre in un pannello a destra, con il calendario ancora visibile dietro e l’evento già disegnato al suo posto.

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
const calendar = async (page) => {
  await place(page, 'Calendario').click();
  await page.getByRole('group', { name: 'Vista del calendario' }).waitFor();
};
```

## Mappa del flusso

```mermaid
flowchart TD
  A[Calendario] -->|«Nuovo evento», o clic su un’ora| B[Pannello «Nuovo evento»]
  B -->|scrive titolo, data, ora, luogo, invitati| C{«Salva»}
  C -->|titolo mancante o fine prima dell’inizio| B
  C -->|ok| D[Evento nella griglia, «Evento salvato»]
  D -->|clic sull’evento| E[Pannello «Modifica evento»]
  E -->|«Salva»| D
  E -->|«Elimina»| F[Conferma: non si può annullare]
  F -->|«Elimina»| G[«Evento eliminato»]
  B -->|con modifiche, «Scarta modifiche»| H[Pannello chiuso, modifiche perse]
```

## Passi

### 1. Apre il Calendario e preme «Nuovo evento»

A destra si apre il pannello «Nuovo evento»; nella griglia compare già un segnaposto alla prossima mezz’ora di oggi (qui le 10:00, accanto a «Partnership kickoff»).

![Apre il Calendario e preme «Nuovo evento»](../screenshot/calendario-evento/01-nuovo-evento.png)

Per un agente

```js
await (async (page) => {
          await calendar(page);
          await page.getByRole('button', { name: 'Nuovo evento', exact: true }).click();
          await page.getByRole('dialog', { name: 'Nuovo evento' }).waitFor();
        })(page);
await finish(page, false, 700);
```

### 2. Scrive il titolo e il luogo

Il segnaposto nella griglia prende il titolo mentre lo si scrive.

![Scrive il titolo e il luogo](../screenshot/calendario-evento/02-modulo-compilato.png)

Per un agente

```js
await (async (page) => {
          const form = page.getByRole('dialog', { name: 'Nuovo evento' });
          await form.getByPlaceholder('Aggiungi un titolo').fill('Revisione del budget');
          await form.getByPlaceholder('Aggiungi un luogo').fill('Sala piccola');
        })(page);
await finish(page, false, 300);
```

### 3. Preme «Salva»

Il pannello si chiude, l’evento resta nella griglia e un avviso conferma «Evento salvato».

![Preme «Salva»](../screenshot/calendario-evento/03-evento-salvato.png)

Per un agente

```js
await (async (page) => {
          await page.getByRole('dialog', { name: 'Nuovo evento' }).getByRole('button', { name: 'Salva' }).click();
          await page.getByRole('button', { name: /^Revisione del budget/ }).waitFor();
          await page.getByText('Evento salvato', { exact: true }).waitFor();
        })(page);
await finish(page, false, 300);
```

### 4. Riapre subito l’evento, preme «Annulla», riapre e cambia il luogo in «Sala grande». Salva e riapre ancora.

«Annulla», «Salva» ed «Elimina» rispondono senza attendere la scadenza dell’avviso. Il luogo aggiornato compare alla riapertura.

![Riapre subito l’evento, preme «Annulla», riapre e cambia il luogo in «Sala grande». Salva e riapre ancora.](../screenshot/calendario-evento/04-modifica-evento.png)

Per un agente

```js
await (async (page) => {
          const event = page.getByRole('button', { name: /^Revisione del budget/ });
          const edit = page.getByRole('dialog', { name: 'Modifica evento' });
          const saved = page.getByText('Evento salvato', { exact: true });
          await event.click();
          await saved.waitFor({ state: 'hidden', timeout: 2000 });
          await edit.getByRole('button', { name: 'Annulla', exact: true }).click({ timeout: 2000 });
          await edit.waitFor({ state: 'hidden' });
          await event.click();
          await edit.getByPlaceholder('Aggiungi un luogo').fill('Sala grande');
          await edit.getByRole('button', { name: 'Salva', exact: true }).click({ timeout: 2000 });
          await saved.waitFor();
          await event.click();
          await saved.waitFor({ state: 'hidden', timeout: 2000 });
          if (await edit.getByPlaceholder('Aggiungi un luogo').inputValue() !== 'Sala grande') throw new Error('Il luogo modificato è andato perso');
        })(page);
await finish(page, false, 700);
```

### 5. Preme subito «Elimina»

Una domanda di conferma avverte che l’eliminazione non si può annullare.

![Preme subito «Elimina»](../screenshot/calendario-evento/05-conferma-eliminazione.png)

Per un agente

```js
await (async (page) => {
          await page.getByRole('dialog', { name: 'Modifica evento' }).getByRole('button', { name: 'Elimina' }).click({ timeout: 2000 });
          await page.getByText('Non si può annullare').waitFor();
        })(page);
await finish(page, false, 300);
```

### 6. Conferma con «Elimina»

L’evento sparisce dalla griglia; un avviso conferma «Evento eliminato».

![Conferma con «Elimina»](../screenshot/calendario-evento/06-evento-eliminato.png)

Per un agente

```js
await (async (page) => {
          await page.getByRole('dialog', { name: /^Eliminare/ }).getByRole('button', { name: 'Elimina' }).click();
          await page.getByRole('button', { name: /^Revisione del budget/ }).waitFor({ state: 'hidden' });
          await page.getByText('Evento eliminato', { exact: true }).waitFor();
        })(page);
await finish(page, false, 300);
```

Alla fine del flusso chiudi il contesto con `await context.close()`.

## Varianti e casi limite

- Un clic su un’ora della griglia apre il pannello con data e ora già impostate. Per cambiare un evento, aprilo, modifica un campo e premi «Salva».
- Su un calendario Google, «Ripeti» crea una serie. Questo campo manca nel calendario locale. Modificando o eliminando un evento di una serie il pannello chiede a che cosa applicare: «Solo questo evento», «Questo e i successivi», «Tutta la serie».
- «Invitati» accetta indirizzi separati da virgole, punti e virgola o spazi. Il calendario locale li conserva senza spedire inviti, e il pannello lo dice. Su Google, con invitati presenti o già elencati nell’evento, «Avvisa» sceglie a chi mandare gli aggiornamenti.
- Su Google si può scegliere «Aggiungi videochiamata Google Meet» se manca il collegamento. In locale il link si scrive in «Meeting». Riaprendo un evento con collegamento si trova «Partecipa». Solo nell’app installata c’è anche «Partecipa e registra».
- Con modifiche non salvate «Annulla» diventa «Scarta modifiche», che chiude senza chiedere; la X (o Esc) nasconde il pannello e tiene la bozza, e «Nuovo evento» diventa «Riprendi la bozza».
- La fine prima dell’inizio blocca «Salva» con «La fine deve essere dopo l’inizio».

## Codice

- [`desktop/src/components/Calendar.tsx`](../../../desktop/src/components/Calendar.tsx)
- [`desktop/src/lib/calendar.ts`](../../../desktop/src/lib/calendar.ts)
- [`desktop/src/lib/calendar-edit.ts`](../../../desktop/src/lib/calendar-edit.ts)
- [`desktop/src/lib/calendar-schedule.ts`](../../../desktop/src/lib/calendar-schedule.ts)
- [`desktop/tests/calendar-flow.mjs`](../../../desktop/tests/calendar-flow.mjs)
