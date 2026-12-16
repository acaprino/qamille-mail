<!-- Pagina generata da docs/ux-flows/agente: si cambia la definizione del flusso, non questo file. -->

# Cercare nella posta

| | |
|---|---|
| Categoria | Posta: cercare |
| Pagina | Posta |
| Id | `cerca-posta` |
| Riproduzione | `node docs/ux-flows/agente/run.mjs cerca-posta` |

Il campo «Cerca nella posta» sta nella barra del titolo di ogni cartella della posta, tranne Bozze. I risultati prendono il posto dell’elenco mentre si scrive, con le parole trovate evidenziate, la cartella e la casella di ogni messaggio.

## Punto di partenza

L’anteprima appena aperta: Posta in arrivo, con i dati di esempio.

## Mappa del flusso

```mermaid
flowchart TD
  A[Elenco della cartella] -->|clic nel campo, o Ctrl+K| B[Pannello: filtri rapidi e persone]
  B -->|scrive| C[«Risultati di ricerca» al posto dell’elenco]
  C -->|Invio| D[Ricerca ricordata, pannello chiuso]
  C -->|«Ordina per»| E[Più recenti / Pertinenza]
  C -->|clic su un risultato| F[Messaggio nel pannello di lettura]
  C -->|Esc, o campo svuotato| A
  C -->|testo non valido| G[«Correggi la ricerca» con «Cerca come testo»]
```

## Passi

I passi usano questi aiuti, da definire una volta:

```js
const field = (page) => page.getByRole('searchbox', { name: 'Cerca email' });
const panel = (page) => page.locator('#search-filters-popover');
```

### 1. Fa clic nel campo «Cerca nella posta»

Sotto il campo si apre un pannello con i filtri rapidi, alcune persone della rubrica (con un solo account, quelle viste in quella casella) e «Filtri avanzati».

![Fa clic nel campo «Cerca nella posta»](../screenshot/cerca-posta/01-pannello.png)

Per un agente:

```js
await field(page).click();
await panel(page).getByRole('group', { name: 'Filtri rapidi' }).waitFor();
```

Comandi al backend: `search_suggestions`, `read_mail`, `mail_action`, `contacts_list`, `prefetch_mail`, `workspace_snapshot`, `list_mail`.

### 2. Scrive «proposal»

L’elenco diventa «Risultati di ricerca»: un messaggio, con la parola evidenziata nell’oggetto e nel testo, la cartella e la casella. Il pannello resta aperto e copre gli strumenti sopra i risultati («Ordina per», «Non la trovo», «Filtri di ricerca»), che si vedono al passo dopo.

![Scrive «proposal»](../screenshot/cerca-posta/02-risultati.png)

Per un agente:

```js
await field(page).fill('proposal');
await page.getByRole('heading', { name: 'Risultati di ricerca', level: 1 }).waitFor();
```

Comandi al backend: `list_mail`, `prefetch_mail`.

### 3. Preme Invio e apre il risultato

Il pannello sotto il campo si chiude; il messaggio si apre a destra come da qualsiasi cartella.

![Preme Invio e apre il risultato](../screenshot/cerca-posta/03-risultato-aperto.png)

Per un agente:

```js
await field(page).press('Enter');
await page.locator('.mail-row').first().locator('[data-slot=item-row-button]').click();
await page.getByRole('heading', { name: /Q4 proposal/, level: 2 }).waitFor();
```

Comandi al backend: `list_mail`, `read_mail`, `prefetch_mail`.

### 4. Apre «Ordina per»

I risultati si ordinano per data («Più recenti») o per «Pertinenza».

![Apre «Ordina per»](../screenshot/cerca-posta/04-ordina.png)

Per un agente:

```js
await page.getByRole('combobox', { name: 'Ordina per' }).click();
await page.getByRole('option', { name: 'Pertinenza' }).waitFor();
```

### 5. Chiude l’elenco e svuota il campo

Tornano l’elenco e il messaggio che c’erano prima della ricerca.

![Chiude l’elenco e svuota il campo](../screenshot/cerca-posta/05-elenco-di-prima.png)

Per un agente:

```js
await page.keyboard.press('Escape');
await field(page).fill('');
await page.getByRole('heading', { name: 'Posta in arrivo', level: 1 }).waitFor();
```

Comandi al backend: `list_mail`, `prefetch_mail`.

## Varianti e casi limite

- Tastiera: Ctrl+K porta il fuoco nel campo. Il primo Esc chiude il pannello, il secondo svuota il campo.
- Palette dei comandi: «Cerca nella posta».
- La ricerca vale per l’account scelto nella barra laterale; con «Tutti gli account» cerca in tutte le caselle.
- Il campo accetta operatori (`from:`, `has:attachment`, `before:`…): il pannello li mostra sotto «Mostra operatori». Una ricerca scritta male mostra «Correggi la ricerca» con «Cerca come testo».
- Il campo c’è solo nelle cartelle della posta: Calendario, Rubrica e le altre pagine hanno la loro ricerca.

## Codice

- [`desktop/src/components/SearchBar.tsx`](../../../desktop/src/components/SearchBar.tsx)
- [`desktop/src/components/SearchFilters.tsx`](../../../desktop/src/components/SearchFilters.tsx)
- [`desktop/src/lib/search.ts`](../../../desktop/src/lib/search.ts)
- [`desktop/src/App.tsx`](../../../desktop/src/App.tsx)
- [`docs/ricerca-email-specifica.md`](../../../docs/ricerca-email-specifica.md)
