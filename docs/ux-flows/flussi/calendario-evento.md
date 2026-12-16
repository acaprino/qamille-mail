<!-- Pagina generata da docs/ux-flows/agente: si cambia la definizione del flusso, non questo file. -->

# Creare, modificare ed eliminare un evento

| | |
|---|---|
| Categoria | Calendario |
| Pagina | Calendario |
| Id | `calendario-evento` |
| Riproduzione | `node docs/ux-flows/agente/run.mjs calendario-evento` |

Un evento si crea da «Nuovo evento» o con un clic su una casella della griglia. Il modulo si apre in un pannello a destra, con il calendario ancora visibile dietro e l’evento già disegnato al suo posto.

## Punto di partenza

L’anteprima appena aperta: Posta in arrivo, con i dati di esempio.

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

I passi usano questi aiuti, da definire una volta:

```js
const place = (page, name) => page.getByRole('navigation', { name: 'Navigazione principale' }).getByRole('button', { name });
const calendar = async (page) => {
  await place(page, 'Calendario').click();
  await page.getByRole('group', { name: 'Vista del calendario' }).waitFor();
};
```

### 1. Apre il Calendario e preme «Nuovo evento»

A destra si apre il pannello «Nuovo evento»; nella griglia compare già un segnaposto alla prossima mezz’ora di oggi (qui le 10:00, accanto a «Partnership kickoff»).

![Apre il Calendario e preme «Nuovo evento»](../screenshot/calendario-evento/01-nuovo-evento.png)

Per un agente:

```js
await calendar(page);
await page.getByRole('button', { name: 'Nuovo evento' }).first().click();
await page.getByRole('dialog', { name: 'Nuovo evento' }).waitFor();
```

Comandi al backend: `search_suggestions`, `read_mail`, `mail_action`, `contacts_list`, `prefetch_mail`, `workspace_snapshot`, `list_events`.

### 2. Scrive il titolo e il luogo

Il segnaposto nella griglia prende il titolo mentre lo si scrive.

![Scrive il titolo e il luogo](../screenshot/calendario-evento/02-modulo-compilato.png)

Per un agente:

```js
const form = page.getByRole('dialog', { name: 'Nuovo evento' });
await form.getByPlaceholder('Aggiungi un titolo').fill('Revisione del budget');
await form.getByPlaceholder('Aggiungi un luogo').fill('Sala piccola');
```

### 3. Preme «Salva»

Il pannello si chiude, l’evento resta nella griglia e un avviso conferma «Evento salvato».

![Preme «Salva»](../screenshot/calendario-evento/03-evento-salvato.png)

Per un agente:

```js
await page.getByRole('dialog', { name: 'Nuovo evento' }).getByRole('button', { name: 'Salva' }).click();
await page.getByRole('button', { name: /^Revisione del budget/ }).waitFor();
```

Comandi al backend: `save_event`, `list_events`.

### 4. Fa clic sull’evento nella griglia

Il pannello «Modifica evento» ha gli stessi campi, già compilati, e in fondo «Elimina», qui ancora coperto dall’avviso «Evento salvato».

![Fa clic sull’evento nella griglia](../screenshot/calendario-evento/04-modifica-evento.png)

Per un agente:

```js
await page.clock.fastForward(8000);
await page.getByRole('button', { name: /^Revisione del budget/ }).click();
await page.getByRole('dialog', { name: 'Modifica evento' }).waitFor();
```

Comandi al backend: `list_events`.

### 5. Preme «Elimina»

Una domanda di conferma avverte che l’eliminazione non si può annullare.

![Preme «Elimina»](../screenshot/calendario-evento/05-conferma-eliminazione.png)

Per un agente:

```js
await page.getByRole('dialog', { name: 'Modifica evento' }).getByRole('button', { name: 'Elimina' }).click();
await page.getByText('Non si può annullare').waitFor();
```

### 6. Conferma con «Elimina»

L’evento sparisce dalla griglia; un avviso conferma «Evento eliminato».

![Conferma con «Elimina»](../screenshot/calendario-evento/06-evento-eliminato.png)

Per un agente:

```js
await page.getByRole('dialog', { name: /^Eliminare/ }).getByRole('button', { name: 'Elimina' }).click();
await page.getByRole('button', { name: /^Revisione del budget/ }).waitFor({ state: 'hidden' });
```

Comandi al backend: `delete_event`, `list_events`.

## Varianti e casi limite

- Un clic su un’ora della griglia («Aggiungi un evento: 3 nov 14:00») apre lo stesso pannello con data e ora già messe; il «+» in «Tutto il giorno» apre un evento di quel giorno dalle 9:00 alle 10:00.
- «Ripeti» crea una serie. Modificando o eliminando un evento di una serie il pannello chiede a che cosa applicare: «Solo questo evento», «Questo e i successivi», «Tutta la serie».
- «Invitati» accetta più indirizzi separati da virgola; «Avvisa» sceglie chi riceve l’invito (tutti, solo esterni, nessuno).
- «Aggiungi videochiamata Google Meet» c’è solo sui calendari Google. Un evento con collegamento ha «Partecipa» e «Partecipa e registra» (apre Riunioni).
- Con modifiche non salvate «Annulla» diventa «Scarta modifiche», che chiude senza chiedere; la X (o Esc) nasconde il pannello e tiene la bozza, e «Nuovo evento» diventa «Riprendi la bozza».
- La fine prima dell’inizio blocca «Salva» con «La fine deve essere dopo l’inizio».

## Codice

- [`desktop/src/components/Calendar.tsx`](../../../desktop/src/components/Calendar.tsx)
- [`desktop/src/lib/calendar.ts`](../../../desktop/src/lib/calendar.ts)
- [`desktop/src/lib/calendar-edit.ts`](../../../desktop/src/lib/calendar-edit.ts)
- [`desktop/src/lib/calendar-schedule.ts`](../../../desktop/src/lib/calendar-schedule.ts)
- [`desktop/tests/calendar-flow.mjs`](../../../desktop/tests/calendar-flow.mjs)
