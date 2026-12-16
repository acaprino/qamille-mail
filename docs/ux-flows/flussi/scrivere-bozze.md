<!-- Pagina generata da docs/ux-flows/agente: si cambia la definizione del flusso, non questo file. -->

# Tenere più bozze aperte e riprenderle

| | |
|---|---|
| Categoria | Posta: scrivere |
| Pagina | Bozze |
| Id | `scrivere-bozze` |
| Riproduzione | `node docs/ux-flows/agente/run.mjs scrivere-bozze` |

Più messaggi possono restare aperti insieme: ogni bozza è una scheda in fondo alla finestra. Una bozza ridotta lascia libera la pagina e resta a un clic; una chiusa si ritrova nella pagina «Bozze».

## Punto di partenza

L’anteprima appena aperta: Posta in arrivo, con i dati di esempio.

## Mappa del flusso

```mermaid
flowchart TD
  A[Compositore aperto] -->|«Riduci la bozza»| B[Solo la scheda in fondo]
  B -->|clic sulla scheda| A
  A -->|«Nuovo messaggio»| C[Seconda scheda]
  C -->|clic su un’altra scheda| A
  A -->|«Salva e chiudi la bozza»| D[Scheda chiusa, bozza in «Bozze»]
  D -->|«Bozze» → clic sulla riga| A
  A -->|«Elimina bozza»| E[Bozza eliminata, avviso con «Annulla»]
```

## Passi

I passi usano questi aiuti, da definire una volta:

```js
const composer = (page) => page.locator('.composer-panel');
```

### 1. Apre un nuovo messaggio e scrive l’oggetto

La scheda in fondo prende il nome dall’oggetto.

![Apre un nuovo messaggio e scrive l’oggetto](../screenshot/scrivere-bozze/01-bozza-aperta.png)

Per un agente:

```js
await page.getByRole('button', { name: 'Nuovo messaggio' }).click();
await composer(page).getByRole('textbox', { name: 'Oggetto' }).fill('Ordine del giorno di lunedì');
await composer(page).getByText('Salvato nelle bozze').waitFor();
```

Comandi al backend: `search_suggestions`, `read_mail`, `prefetch_mail`, `mail_action`, `contacts_list`, `workspace_snapshot`, `create_draft`, `list_mail`, `save_draft`.

### 2. Preme «Riduci la bozza»

Il compositore si chiude e resta la scheda in fondo alla finestra: la pagina sotto torna tutta visibile.

![Preme «Riduci la bozza»](../screenshot/scrivere-bozze/02-bozza-ridotta.png)

Per un agente:

```js
await composer(page).getByRole('button', { name: 'Riduci la bozza' }).click();
await composer(page).waitFor({ state: 'hidden' });
```

### 3. Apre un secondo «Nuovo messaggio»

Le schede sono due; quella attiva è il messaggio aperto.

![Apre un secondo «Nuovo messaggio»](../screenshot/scrivere-bozze/03-due-schede.png)

Per un agente:

```js
await page.getByRole('button', { name: 'Nuovo messaggio', exact: true }).click();
await composer(page).getByRole('textbox', { name: 'Oggetto' }).fill('Preventivo');
await page.getByRole('tablist', { name: 'Schede delle bozze' }).getByRole('tab').nth(1).waitFor();
```

Comandi al backend: `create_draft`, `workspace_snapshot`.

### 4. Fa clic sulla prima scheda

Il compositore passa all’altra bozza, com’era stata lasciata.

![Fa clic sulla prima scheda](../screenshot/scrivere-bozze/04-cambio-scheda.png)

Per un agente:

```js
await page.getByRole('tablist', { name: 'Schede delle bozze' }).getByRole('tab', { name: /Ordine del giorno/ }).click();
await composer(page).getByRole('textbox', { name: 'Oggetto' }).waitFor();
```

Comandi al backend: `save_draft`, `workspace_snapshot`.

### 5. Preme «Salva e chiudi la bozza» e apre «Bozze» nella barra laterale

La pagina Bozze elenca tutte le bozze salvate, con destinatari, oggetto e data; le programmate hanno l’etichetta «Programmata».

![Preme «Salva e chiudi la bozza» e apre «Bozze» nella barra laterale](../screenshot/scrivere-bozze/05-pagina-bozze.png)

Per un agente:

```js
await composer(page).getByRole('button', { name: 'Salva e chiudi la bozza' }).click();
await page.getByRole('navigation', { name: 'Barra laterale' }).getByRole('button', { name: /^Bozze/ }).click();
await page.getByRole('heading', { name: 'Bozze', level: 1 }).waitFor();
```

Comandi al backend: `prefetch_mail`.

### 6. Fa clic su una bozza dell’elenco

La bozza si riapre nel compositore, in una scheda.

![Fa clic su una bozza dell’elenco](../screenshot/scrivere-bozze/06-bozza-ripresa.png)

Per un agente:

```js
await page.getByRole('list', { name: 'Bozze' }).getByRole('button', { name: /Ordine del giorno/ }).click();
await composer(page).getByRole('textbox', { name: 'Oggetto' }).waitFor();
```

### 7. Preme «Elimina bozza»

La bozza sparisce dalle schede e dall’elenco; un avviso permette di annullare.

![Preme «Elimina bozza»](../screenshot/scrivere-bozze/07-bozza-eliminata.png)

Per un agente:

```js
await composer(page).getByRole('button', { name: 'Elimina bozza' }).click();
await composer(page).getByRole('textbox', { name: 'Oggetto', exact: true }).filter({ hasText: 'Ordine' }).waitFor({ state: 'hidden' });
```

Comandi al backend: `queue_draft_action`, `workspace_snapshot`.

## Varianti e casi limite

- Con molte schede la striscia scorre: «Scorri le schede indietro» e «in avanti».
- Ogni scheda ha la sua X: «Salva e chiudi <oggetto>».
- Se la stessa bozza è stata cambiata altrove (un altro computer), il compositore offre «Salva modifiche come nuova bozza» o «Scarta solo le modifiche locali e chiudi».
- Anche una bozza lasciata vuota resta in elenco dopo la chiusura: si toglie con «Elimina bozza».
- Senza bozze la pagina mostra «Ancora nessuna bozza» con «Nuovo messaggio».

## Codice

- [`desktop/src/components/Composer.tsx`](../../../desktop/src/components/Composer.tsx)
- [`desktop/src/components/ComposerDock.tsx`](../../../desktop/src/components/ComposerDock.tsx)
- [`desktop/src/ui/DraftTabs.tsx`](../../../desktop/src/ui/DraftTabs.tsx)
- [`desktop/src/lib/composer.ts`](../../../desktop/src/lib/composer.ts)
- [`desktop/src/App.tsx`](../../../desktop/src/App.tsx)
- [`desktop/tests/composer-tabs.mjs`](../../../desktop/tests/composer-tabs.mjs)
