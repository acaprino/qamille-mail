<!-- Pagina generata da docs/ux-flows/agente: si cambia la definizione del flusso, non questo file. -->

# Completare, archiviare o cestinare un messaggio

| | |
|---|---|
| Categoria | Posta: leggere e organizzare |
| Pagina | Posta in arrivo |
| Id | `posta-completare-archiviare` |
| Riproduzione | `node docs/ux-flows/agente/run.mjs posta-completare-archiviare` |

Le azioni che tolgono un messaggio dalla vista (Completa, Archivia, Sposta nel cestino) si applicano subito all’elenco e restano annullabili per qualche secondo: un avviso in basso mostra l’azione, il tempo rimasto e «Annulla».

## Punto di partenza

L’anteprima appena aperta: Posta in arrivo, con i dati di esempio.

## Mappa del flusso

```mermaid
flowchart TD
  A[Messaggio aperto] -->|«Completa»| B[La riga esce dall’elenco]
  A -->|«Archivia messaggio»| B
  A -->|«Altre azioni» → «Sposta il messaggio nel cestino»| B
  B --> C[Avviso con «Annulla» e tempo rimasto]
  C -->|«Annulla»| D[Il messaggio torna dov’era]
  C -->|il tempo scade| E[Azione confermata: è in Cronologia delle attività]
  B --> F[Il pannello passa al messaggio successivo]
```

## Passi

I passi usano questi aiuti, da definire una volta:

```js
const row = (page, subject) => page.locator('.mail-row', { hasText: subject }).locator('[data-slot=item-row-button]');
const more = (page) => page.getByRole('button', { name: 'Altre azioni sul messaggio' });
```

### 1. Apre «Q4 proposal» e preme «Completa»

La riga lascia Posta in arrivo, il pannello passa al messaggio successivo e in basso compare l’avviso «Segnato come fatto» con «Annulla» e la barra del tempo.

![Apre «Q4 proposal» e preme «Completa»](../screenshot/posta-completare-archiviare/01-completato.png)

Per un agente:

```js
await row(page, 'Q4 proposal').click();
await page.getByRole('toolbar', { name: 'Azioni sul messaggio' }).getByRole('button', { name: 'Completa', exact: true }).click();
await page.getByRole('region', { name: 'Azioni recenti sulle email' }).getByRole('button', { name: /^Annulla/ }).waitFor();
```

Comandi al backend: `list_mail`, `legacy_local_status`, `activity_available`, `activity_recent`, `activity_unseen_errors`, `search_suggestions`, `read_mail`, `prefetch_mail`, `mail_action`, `contacts_list`, `workspace_snapshot`, `queue_mail_action`.

### 2. Preme «Annulla» nell’avviso

Il messaggio torna in Posta in arrivo, nella sua sezione.

![Preme «Annulla» nell’avviso](../screenshot/posta-completare-archiviare/02-annullato.png)

Per un agente:

```js
await page.getByRole('region', { name: 'Azioni recenti sulle email' }).getByRole('button', { name: /^Annulla/ }).click();
await row(page, 'Q4 proposal').waitFor();
```

Comandi al backend: `undo_action`, `workspace_snapshot`, `list_mail`, `read_mail`, `contacts_list`, `prefetch_mail`.

### 3. Apre «Photos from the trip» e preme «Archivia messaggio»

Il messaggio va in Archivio; l’avviso dice che cosa è stato archiviato.

![Apre «Photos from the trip» e preme «Archivia messaggio»](../screenshot/posta-completare-archiviare/03-archiviato.png)

Per un agente:

```js
await row(page, 'Photos from the trip').click();
await page.getByRole('heading', { name: 'Photos from the trip', level: 2 }).waitFor();
await page.getByRole('button', { name: 'Archivia messaggio' }).click();
await page.getByRole('region', { name: 'Azioni recenti sulle email' }).getByRole('button', { name: /^Annulla/ }).waitFor();
```

Comandi al backend: `read_mail`, `contacts_list`, `prefetch_mail`, `queue_mail_action`, `workspace_snapshot`, `list_mail`, `mail_action`.

### 4. Lascia scadere il tempo e apre «Archivio»

Passato il tempo per annullare l’avviso sparisce; il messaggio è nella cartella Archivio.

![Lascia scadere il tempo e apre «Archivio»](../screenshot/posta-completare-archiviare/04-in-archivio.png)

Per un agente:

```js
await page.clock.fastForward(15000);
await page.getByRole('navigation', { name: 'Barra laterale' }).getByRole('button', { name: /^Archivio/ }).click();
await row(page, 'Photos from the trip').waitFor();
```

Comandi al backend: `workspace_snapshot`, `prefetch_mail`, `read_rows`, `list_mail`.

### 5. Apre il messaggio archiviato e sceglie «Altre azioni» → «Sposta il messaggio nel cestino»

Stesso schema: la riga esce dalla cartella e l’avviso offre «Annulla».

![Apre il messaggio archiviato e sceglie «Altre azioni» → «Sposta il messaggio nel cestino»](../screenshot/posta-completare-archiviare/05-cestinato.png)

Per un agente:

```js
await row(page, 'Photos from the trip').click();
await more(page).click();
await page.getByRole('menuitem', { name: 'Sposta il messaggio nel cestino' }).click();
await page.getByRole('region', { name: 'Azioni recenti sulle email' }).getByRole('button', { name: /^Annulla/ }).waitFor();
```

Comandi al backend: `read_mail`, `contacts_list`, `prefetch_mail`, `schedule_presets`, `queue_mail_action`, `workspace_snapshot`, `list_mail`.

## Varianti e casi limite

- Tastiera, con «Scorciatoie a un tasto» attive: `E` archivia il messaggio aperto.
- Sulla riga, senza aprirla: il pulsante «Completa messaggio» compare su ogni riga di Posta in arrivo quando ci passa il puntatore, quando ha il fuoco o quando è la riga selezionata (non durante una ricerca o la selezione multipla).
- Il tempo per annullare si sceglie in Impostazioni → Generali → «Tempo per annullare».
- Più azioni vicine si impilano, un avviso ciascuna; due o più conferme non riuscite diventano un solo avviso «n azioni non confermate», e «Ignora tutte» le toglie tutte.
- Se la conferma fallisce (rete, Gmail), l’avviso resta con l’errore e «Ignora l’azione non riuscita»; l’errore va anche in Cronologia delle attività.
- Un messaggio fuori da Posta in arrivo ha in più, in «Altre azioni sul messaggio», la voce «Sposta in Posta in arrivo».

## Codice

- [`desktop/src/components/Reader.tsx`](../../../desktop/src/components/Reader.tsx)
- [`desktop/src/components/UndoStack.tsx`](../../../desktop/src/components/UndoStack.tsx)
- [`desktop/src/lib/undo-notices.ts`](../../../desktop/src/lib/undo-notices.ts)
- [`desktop/src/App.tsx`](../../../desktop/src/App.tsx)
