<!-- Pagina generata da docs/ux-flows/agente: si cambia la definizione del flusso, non questo file. -->

# Filtrare la ricerca

| | |
|---|---|
| Categoria | Posta: cercare |
| Pagina | Posta |
| Id | `cerca-filtri` |
| Riproduzione | `node docs/ux-flows/agente/run.mjs cerca-filtri` |

Il pannello sotto il campo scrive la ricerca per la persona: un filtro rapido o una persona aggiungono il loro operatore al campo; «Filtri avanzati» apre un modulo con mittente, destinatario, periodo, allegato, cartella e stato.

## Punto di partenza

L’anteprima appena aperta: Posta in arrivo, con i dati di esempio.

## Mappa del flusso

```mermaid
flowchart TD
  A[Pannello della ricerca] -->|filtro rapido| B[Operatore nel campo, risultati subito]
  A -->|una persona| B
  A -->|«Filtri avanzati»| C[Modulo: Da, A, Quando, Allegato, Cartella, Stato, Ordina per]
  C -->|«Applica»| B
  C -->|«Azzera»: campi vuoti| C
  B -->|icona «Filtri di ricerca» sopra i risultati| A
```

## Passi

I passi usano questi aiuti, da definire una volta:

```js
const field = (page) => page.getByRole('searchbox', { name: 'Cerca email' });
const panel = (page) => page.locator('#search-filters-popover');
```

### 1. Apre il pannello e sceglie il filtro rapido «Con allegato»

Il campo riceve l’operatore del filtro (`has:attachment`), i risultati mostrano solo i messaggi con allegati e il pannello resta aperto con il filtro tra quelli applicati.

![Apre il pannello e sceglie il filtro rapido «Con allegato»](../screenshot/cerca-filtri/01-filtro-rapido.png)

Per un agente:

```js
await field(page).click();
await panel(page).getByRole('button', { name: 'Con allegato' }).click();
await page.getByRole('heading', { name: 'Risultati di ricerca', level: 1 }).waitFor();
```

Comandi al backend: `search_suggestions`, `read_mail`, `mail_action`, `contacts_list`, `prefetch_mail`, `workspace_snapshot`, `list_mail`.

### 2. Nel pannello, rimasto aperto, apre «Filtri avanzati»

In cima il pannello elenca i «Filtri applicati», ognuno con la sua X. Il modulo ha un campo per ogni criterio.

![Nel pannello, rimasto aperto, apre «Filtri avanzati»](../screenshot/cerca-filtri/02-filtri-avanzati.png)

Per un agente:

```js
await panel(page).getByRole('button', { name: 'Filtri avanzati' }).click();
await panel(page).getByRole('button', { name: 'Applica' }).waitFor();
```

### 3. Sceglie «Cartella»

L’elenco propone le cartelle in cui limitare la ricerca.

![Sceglie «Cartella»](../screenshot/cerca-filtri/03-filtro-cartella.png)

Per un agente:

```js
await panel(page).getByRole('combobox', { name: 'Cartella' }).click();
await page.getByRole('option').first().waitFor();
```

### 4. Sceglie «Posta in arrivo» e preme «Applica»

Il pannello si chiude e il campo riceve il nuovo criterio (`in:`); qui i risultati restano i due messaggi con allegato, che stanno entrambi in Posta in arrivo.

![Sceglie «Posta in arrivo» e preme «Applica»](../screenshot/cerca-filtri/04-applicato.png)

Per un agente:

```js
await page.getByRole('option', { name: 'Posta in arrivo' }).click();
await panel(page).getByRole('button', { name: 'Applica' }).click();
```

Comandi al backend: `list_mail`.

## Varianti e casi limite

- I filtri rapidi sono: Non letti, Con allegato, Oggi, Ultimi 7 giorni, Fissati, Da fare.
- «Altri filtri» nel modulo aggiunge i criteri meno usati.
- Dopo una proposta scelta in «Non la trovo», sopra i risultati compare «Annulla modifica», che rimette la ricerca di prima.
- Tastiera: freccia giù dal campo porta il fuoco nel pannello.

## Codice

- [`desktop/src/components/SearchBar.tsx`](../../../desktop/src/components/SearchBar.tsx)
- [`desktop/src/components/SearchFilters.tsx`](../../../desktop/src/components/SearchFilters.tsx)
- [`desktop/src/lib/search.ts`](../../../desktop/src/lib/search.ts)
- [`desktop/src/App.tsx`](../../../desktop/src/App.tsx)
- [`docs/ricerca-email-specifica.md`](../../../docs/ricerca-email-specifica.md)
