<!-- Pagina generata da docs/ux-flows/agente: si cambia la definizione del flusso, non questo file. -->

# Agire su più messaggi insieme

| | |
|---|---|
| Categoria | Posta: leggere e organizzare |
| Pagina | Posta in arrivo |
| Id | `posta-selezione-multipla` |
| Riproduzione | `node docs/ux-flows/agente/run.mjs posta-selezione-multipla` |

Il pulsante «Seleziona messaggi» mette una casella su ogni riga e una barra di azioni sopra l’elenco: archivia, cestina, completa, segna come letto o non letto, stampa, scarica in .mbox.

## Punto di partenza

L’anteprima appena aperta: Posta in arrivo, con i dati di esempio.

## Mappa del flusso

```mermaid
flowchart TD
  A[Elenco] -->|«Seleziona messaggi»| B[Caselle sulle righe, barra delle azioni spenta]
  B -->|spunta una o più righe| C[«n selezionati», azioni accese]
  B -->|«Seleziona i messaggi caricati»| C
  C -->|Archivia / Sposta nel cestino / Completa| D[Righe fuori dall’elenco, avviso con «Annulla»]
  C -->|Segna come letto / non letto| E[Righe lette o non lette]
  C -->|Stampa selezionati| F[Anteprima di stampa]
  C -->|Scarica .mbox| G[File salvato]
  C -->|«Annulla selezione»| A
```

## Passi

### 1. Preme «Seleziona messaggi»

Ogni riga ha una casella; sopra l’elenco la barra «0 selezionati» ha le azioni spente e la casella «Seleziona i messaggi caricati».

![Preme «Seleziona messaggi»](../screenshot/posta-selezione-multipla/01-selezione-vuota.png)

Per un agente:

```js
await page.getByRole('button', { name: 'Seleziona messaggi' }).click();
await page.getByRole('toolbar', { name: 'Azioni sui messaggi selezionati' }).waitFor();
```

Comandi al backend: `search_suggestions`, `read_mail`, `prefetch_mail`, `mail_action`, `contacts_list`, `workspace_snapshot`, `list_mail`.

### 2. Spunta «Design review moved to 3 pm» e «Dinner on Saturday?»

La barra dice «2 selezionati» e le azioni si accendono.

![Spunta «Design review moved to 3 pm» e «Dinner on Saturday?»](../screenshot/posta-selezione-multipla/02-due-selezionati.png)

Per un agente:

```js
// Sigrid's checkbox: the <input> is visually hidden, the click goes on [data-slot=checkbox].
await page.locator('.mail-row', { hasText: 'Design review moved to 3 pm' }).locator('[data-slot=checkbox]').click();
await page.locator('.mail-row', { hasText: 'Dinner on Saturday?' }).locator('[data-slot=checkbox]').click();
await page.getByRole('status').filter({ hasText: '2 selezionati' }).waitFor();
```

### 3. Preme «Archivia» nella barra

Le due righe escono dall’elenco; in basso compare un avviso «Archiviato» con «Annulla» per ciascun messaggio, e una notifica dice «2 messaggi accodati in locale. L’esito sul server è separato.»

![Preme «Archivia» nella barra](../screenshot/posta-selezione-multipla/03-archiviati.png)

Per un agente:

```js
await page.getByRole('toolbar', { name: 'Azioni sui messaggi selezionati' }).getByRole('button', { name: 'Archivia' }).click();
await page.getByRole('region', { name: 'Azioni recenti sulle email' }).waitFor();
```

Comandi al backend: `queue_mail_action`, `workspace_snapshot`, `list_mail`, `prefetch_mail`.

## Varianti e casi limite

- Ogni clic su una casella spunta o toglie solo quella riga; per prenderle tutte c’è «Seleziona i messaggi caricati».
- «Seleziona i messaggi caricati» prende solo le righe già in elenco, non quelle ancora da caricare.
- Tasto destro su una riga spuntata: il menu agisce su tutte le righe selezionate (vedi [Menu del tasto destro](posta-menu-riga.md)).
- Cambiare cartella, account o ricerca svuota la selezione.

## Codice

- [`desktop/src/components/MailList.tsx`](../../../desktop/src/components/MailList.tsx)
- [`desktop/src/App.tsx`](../../../desktop/src/App.tsx)
