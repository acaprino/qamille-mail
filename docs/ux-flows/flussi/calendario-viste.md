<!-- Pagina generata da docs/ux-flows/agente: si cambia la definizione del flusso, non questo file. -->

# Sfogliare il calendario

| | |
|---|---|
| Categoria | Calendario |
| Pagina | Calendario |
| Id | `calendario-viste` |
| Riproduzione | `node docs/ux-flows/agente/run.mjs calendario-viste` |

Il calendario si apre sulla settimana in corso. Tre viste (Mese, Settimana, Giorno), le frecce per il periodo precedente e successivo, «Oggi» per tornare. La barra laterale elenca i calendari, uno per riga: un clic li mostra o li nasconde.

## Punto di partenza

L’anteprima appena aperta: Posta in arrivo, con i dati di esempio.

## Mappa del flusso

```mermaid
flowchart TD
  A[«Calendario» nella barra del titolo] --> B[Settimana in corso]
  B -->|«Mese»| C[Mese]
  B -->|«Giorno»| D[Giorno]
  C -->|clic sul numero di un giorno| D
  B -->|frecce| E[Periodo precedente o successivo]
  E -->|«Oggi»| B
  B -->|clic su un calendario nella barra laterale| F[Calendario nascosto o mostrato]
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

### 1. Fa clic su «Calendario» nella barra del titolo

La settimana in corso, con il giorno di oggi evidenziato e la linea dell’ora. La barra laterale passa dalle cartelle ai calendari.

![Fa clic su «Calendario» nella barra del titolo](../screenshot/calendario-viste/01-settimana.png)

Per un agente:

```js
await calendar(page);
```

Comandi al backend: `read_mail`, `mail_action`, `contacts_list`, `prefetch_mail`, `workspace_snapshot`, `list_events`.

### 2. Sceglie «Mese»

La griglia del mese, con gli eventi di ogni giorno.

![Sceglie «Mese»](../screenshot/calendario-viste/02-mese.png)

Per un agente:

```js
await page.getByRole('group', { name: 'Vista del calendario' }).getByRole('button', { name: 'Mese' }).click();
```

Comandi al backend: `list_events`.

### 3. Sceglie «Giorno»

Un solo giorno, ora per ora.

![Sceglie «Giorno»](../screenshot/calendario-viste/03-giorno.png)

Per un agente:

```js
await page.getByRole('group', { name: 'Vista del calendario' }).getByRole('button', { name: 'Giorno' }).click();
```

Comandi al backend: `list_events`.

### 4. Torna a «Settimana» e preme «Periodo successivo»

Il titolo passa alla settimana dopo; «Oggi» riporta a quella in corso.

![Torna a «Settimana» e preme «Periodo successivo»](../screenshot/calendario-viste/04-settimana-dopo.png)

Per un agente:

```js
await page.getByRole('group', { name: 'Vista del calendario' }).getByRole('button', { name: 'Settimana' }).click();
await page.getByRole('button', { name: 'Periodo successivo' }).click();
```

Comandi al backend: `list_events`.

## Varianti e casi limite

- Palette dei comandi: «Calendario».
- Con un account Google collegato la barra laterale elenca anche i suoi calendari, raggruppati per account, e in testa al calendario c’è «Sincronizza i calendari visibili» con l’ora dell’ultimo aggiornamento.
- Un account Google senza il permesso per il calendario mostra «Collega Google Calendar»: il consenso si dà nella finestra del browser.
- I calendari in sola lettura portano l’etichetta «Sola lettura» e i loro eventi non si modificano.

## Codice

- [`desktop/src/components/Calendar.tsx`](../../../desktop/src/components/Calendar.tsx)
- [`desktop/src/lib/calendar.ts`](../../../desktop/src/lib/calendar.ts)
- [`desktop/src/lib/calendar-edit.ts`](../../../desktop/src/lib/calendar-edit.ts)
- [`desktop/src/lib/calendar-schedule.ts`](../../../desktop/src/lib/calendar-schedule.ts)
- [`desktop/tests/calendar-flow.mjs`](../../../desktop/tests/calendar-flow.mjs)
