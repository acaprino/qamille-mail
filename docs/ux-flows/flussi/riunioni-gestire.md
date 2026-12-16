<!-- Pagina generata da docs/ux-flows/agente: si cambia la definizione del flusso, non questo file. -->

# Rinominare o eliminare una riunione

| | |
|---|---|
| Categoria | Riunioni |
| Pagina | Riunioni |
| Id | `riunioni-gestire` |
| Riproduzione | `node docs/ux-flows/agente/run.mjs riunioni-gestire` |

Ogni riunione ha un menu «Altre azioni» in testa al dettaglio. L’audio si può eliminare da solo, tenendo trascrizione e sintesi.

## Punto di partenza

L’anteprima appena aperta: Posta in arrivo, con i dati di esempio.

## Mappa del flusso

```mermaid
flowchart TD
  A[Dettaglio della riunione] -->|«Altre azioni»| B[Menu: Rinomina, Elimina]
  B -->|«Rinomina»| C[Finestra con il nome] -->|«Salva»| A
  B -->|«Elimina»| D[Conferma «Eliminare «…»?»] -->|«Elimina»| D2[La riunione esce dall’elenco]
  A -->|«Elimina audio»| E[Conferma] --> F[Restano trascrizione e sintesi]
```

## Passi

I passi usano questi aiuti, da definire una volta:

```js
const place = (page, name) => page.getByRole('navigation', { name: 'Navigazione principale' }).getByRole('button', { name });
const meetings = async (page) => {
  await place(page, 'Riunioni').click();
  await page.getByRole('button', { name: 'Registra ora' }).waitFor();
};
```

### 1. Apre «Pricing review» e poi «Altre azioni» in testa al dettaglio

Il menu offre «Rinomina» ed «Elimina».

![Apre «Pricing review» e poi «Altre azioni» in testa al dettaglio](../screenshot/riunioni-gestire/01-menu.png)

Per un agente:

```js
await meetings(page);
await page.getByRole('list', { name: 'Passate' }).getByRole('button', { name: /^Pricing review/ }).click();
await page.getByRole('region', { name: 'Dettaglio riunione' }).getByRole('button', { name: 'Altre azioni' }).click();
await page.getByRole('menuitem', { name: 'Rinomina' }).waitFor();
```

Comandi al backend: `search_suggestions`, `read_mail`, `prefetch_mail`, `mail_action`, `contacts_list`, `workspace_snapshot`, `list_events`.

### 2. Sceglie «Rinomina»

Una finestra con il nome attuale, «Annulla» e «Salva».

![Sceglie «Rinomina»](../screenshot/riunioni-gestire/02-rinomina.png)

Per un agente:

```js
await page.getByRole('menuitem', { name: 'Rinomina' }).click();
await page.getByRole('dialog', { name: 'Rinomina riunione' }).waitFor();
```

### 3. Scrive il nuovo nome e preme «Salva»

Il titolo cambia nel dettaglio e nell’elenco.

![Scrive il nuovo nome e preme «Salva»](../screenshot/riunioni-gestire/03-rinominata.png)

Per un agente:

```js
const dialog = page.getByRole('dialog', { name: 'Rinomina riunione' });
await dialog.getByRole('textbox', { name: 'Nome' }).fill('Revisione dei prezzi');
await dialog.getByRole('button', { name: 'Salva' }).click();
await page.getByRole('list', { name: 'Passate' }).getByRole('button', { name: /^Revisione dei prezzi/ }).waitFor();
```

## Varianti e casi limite

- «Elimina» chiede conferma («Eliminare «…»?»: la registrazione e il testo vengono rimossi e non si può annullare); confermando, la riunione esce dall’elenco.
- «Elimina audio» chiede «Eliminare l’audio di questa riunione?»; l’audio si può anche non conservare affatto (Impostazioni → Riunioni → «Conserva l’audio»).
- Se la riunione è cambiata nel frattempo (un’altra finestra, il lavoro in corso) il menu la rilegge e lo dice: «La riunione è cambiata: l’ho riletta.»

## Codice

- [`desktop/src/components/Meetings.tsx`](../../../desktop/src/components/Meetings.tsx)
- [`desktop/src/components/meetings/MeetingList.tsx`](../../../desktop/src/components/meetings/MeetingList.tsx)
- [`desktop/src/components/meetings/MeetingDetailView.tsx`](../../../desktop/src/components/meetings/MeetingDetailView.tsx)
- [`desktop/src/lib/meetings.ts`](../../../desktop/src/lib/meetings.ts)
- [`desktop/tests/meetings.mjs`](../../../desktop/tests/meetings.mjs)
- [`docs/meetings-specifica.md`](../../../docs/meetings-specifica.md)
- [`desktop/src/components/meetings/MeetingMenu.tsx`](../../../desktop/src/components/meetings/MeetingMenu.tsx)
- [`desktop/src/components/meetings/MeetingAudio.tsx`](../../../desktop/src/components/meetings/MeetingAudio.tsx)
