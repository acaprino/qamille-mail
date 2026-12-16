<!-- Pagina generata da docs/ux-flows/agente: si cambia la definizione del flusso, non questo file. -->

# Leggere un messaggio

| | |
|---|---|
| Categoria | Posta: leggere e organizzare |
| Pagina | Posta in arrivo |
| Id | `posta-leggere` |
| Riproduzione | `node docs/ux-flows/agente/run.mjs posta-leggere` |

Un clic su una riga apre il messaggio nel pannello di lettura e lo segna come letto. Dal pannello si vedono i dettagli, si copiano oggetto e indirizzi e si passa al messaggio precedente o successivo senza tornare all’elenco.

## Punto di partenza

L’anteprima appena aperta: Posta in arrivo, con i dati di esempio.

## Mappa del flusso

```mermaid
flowchart TD
  A[Elenco] -->|clic su una riga, o freccia giù| B[Messaggio aperto e letto]
  B -->|«Altre azioni» → «Dettagli del messaggio»| C[Riga dei dettagli: casella, cartella, data, categoria]
  C -->|«Chiudi dettagli»| B
  B -->|«Copia» accanto a oggetto o indirizzo| D[Negli appunti, con conferma]
  B -->|«Messaggio successivo» / «precedente»| B
```

## Passi

I passi usano questi aiuti, da definire una volta:

```js
const row = (page, subject) => page.locator('.mail-row', { hasText: subject }).locator('[data-slot=item-row-button]');
const more = (page) => page.getByRole('button', { name: 'Altre azioni sul messaggio' });
```

### 1. Fa clic sulla riga «Design review moved to 3 pm»

Il messaggio si apre a destra; la riga perde il pallino del non letto e il conteggio di Posta in arrivo scende.

![Fa clic sulla riga «Design review moved to 3 pm»](../screenshot/posta-leggere/01-messaggio-aperto.png)

Per un agente:

```js
await row(page, 'Design review moved to 3 pm').click();
await page.getByRole('heading', { name: 'Design review moved to 3 pm', level: 2 }).waitFor();
```

Comandi al backend: `search_suggestions`, `read_mail`, `mail_action`, `contacts_list`, `prefetch_mail`, `workspace_snapshot`, `list_mail`.

### 2. Apre «Altre azioni sul messaggio»

Il menu raccoglie dettagli, posticipi, stampa, esportazione e cestino.

![Apre «Altre azioni sul messaggio»](../screenshot/posta-leggere/02-altre-azioni.png)

Per un agente:

```js
await more(page).click();
await page.getByRole('menu', { name: 'Altre azioni sul messaggio' }).waitFor();
```

Comandi al backend: `schedule_presets`.

### 3. Sceglie «Dettagli del messaggio»

Sotto gli indirizzi compare una riga con casella, cartella, data completa e categoria, e il pulsante «Aggiungi ai contatti».

![Sceglie «Dettagli del messaggio»](../screenshot/posta-leggere/03-dettagli.png)

Per un agente:

```js
await page.getByRole('menuitem', { name: 'Dettagli del messaggio' }).click();
await page.getByRole('button', { name: 'Chiudi dettagli' }).waitFor();
```

### 4. Preme «Messaggio successivo»

Il pannello passa al messaggio seguente dell’elenco; il contatore «n di m» avanza e la riga selezionata segue.

![Preme «Messaggio successivo»](../screenshot/posta-leggere/04-successivo.png)

Per un agente:

```js
await page.getByRole('button', { name: 'Messaggio successivo' }).click();
await page.getByRole('heading', { name: 'Dinner on Saturday?', level: 2 }).waitFor();
```

Comandi al backend: `read_mail`, `mail_action`, `contacts_list`, `workspace_snapshot`, `list_mail`.

## Varianti e casi limite

- Tastiera: freccia su e freccia giù passano da un messaggio all’altro quando il fuoco è nell’elenco o nel pannello.
- «Copia l’oggetto» e «Copia <indirizzo>» scrivono negli appunti e lo confermano accanto al pulsante.
- Un messaggio con HTML remoto si apre con le immagini bloccate finché la persona non le consente.
- A finestra stretta l’elenco e il pannello non stanno affiancati: il messaggio prende tutta la pagina e «Torna ai messaggi» riporta all’elenco.

## Codice

- [`desktop/src/components/Reader.tsx`](../../../desktop/src/components/Reader.tsx)
- [`desktop/src/components/MessageHtml.tsx`](../../../desktop/src/components/MessageHtml.tsx)
- [`desktop/src/App.tsx`](../../../desktop/src/App.tsx)
