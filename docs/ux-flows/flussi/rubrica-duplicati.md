<!-- Pagina generata da docs/ux-flows/agente: si cambia la definizione del flusso, non questo file. -->

# Unire i contatti duplicati

| | |
|---|---|
| Categoria | Rubrica |
| Pagina | Rubrica |
| Id | `rubrica-duplicati` |
| Riproduzione | `node docs/ux-flows/agente/run.mjs rubrica-duplicati` |

Qamille riconosce le schede che sembrano la stessa persona e le conta in «Duplicati» nella barra laterale. Per ogni coppia la persona decide: unirle, scegliendo in quali rubriche tenere il contatto unito e correggendo il contatto risultante, oppure lasciarle separate.

## Punto di partenza

L’anteprima appena aperta: Posta in arrivo, con i dati di esempio.

## Mappa del flusso

```mermaid
flowchart TD
  A[Barra laterale → «Duplicati»] --> B[Elenco delle coppie proposte]
  B -->|«Stessa persona»| S[Le due schede restano, collegate]
  B -->|«Persone diverse»| N[La coppia non viene più proposta]
  B -->|«Unisci…»| C[Confronto delle due schede]
  C -->|sceglie le rubriche e corregge il contatto risultante| D{«Unisci»}
  D --> E[«Contatti uniti», con «Annulla unione»]
  E -->|«Annulla unione»| B
  B -->|nessuna coppia| F[Niente da unire]
```

## Passi

I passi usano questi aiuti, da definire una volta:

```js
const contacts = async (page) => {
  await page.getByRole('navigation', { name: 'Navigazione principale' }).getByRole('button', { name: 'Rubrica' }).click();
  await page.getByRole('list', { name: 'Contatti' }).waitFor();
};
const sidebar = (page) => page.getByRole('navigation', { name: 'Barra laterale' });
```

### 1. Apre la Rubrica e fa clic su «Duplicati» nella barra laterale

In testa all’elenco si apre «Potenziali duplicati»: per ogni coppia le due schede con la loro rubrica e tre scelte, «Stessa persona», «Persone diverse» e «Unisci…».

![Apre la Rubrica e fa clic su «Duplicati» nella barra laterale](../screenshot/rubrica-duplicati/01-duplicati.png)

Per un agente:

```js
await contacts(page);
await sidebar(page).getByRole('button', { name: /^Duplicati/ }).click();
await page.getByText('Potenziali duplicati').waitFor();
```

Comandi al backend: `search_suggestions`, `read_mail`, `mail_action`, `contacts_list`, `prefetch_mail`, `workspace_snapshot`, `contacts_sync`, `contacts_books`, `contacts_duplicates`, `contacts_settings`.

### 2. Preme «Unisci…» sulla prima coppia

La finestra «Unisci contatti» elenca le due schede, chiede «Dove tenerlo?» (le rubriche, con «Solo in una» e «In tutte») e mostra il «Contatto risultante», già unito, da correggere prima di «Unisci».

![Preme «Unisci…» sulla prima coppia](../screenshot/rubrica-duplicati/02-confronto.png)

Per un agente:

```js
await page.getByRole('button', { name: 'Unisci…' }).first().click();
await page.getByRole('dialog').waitFor();
```

Comandi al backend: `contacts_merge_preview`.

## Varianti e casi limite

- Dopo un’unione un avviso offre «Annulla unione», che rimette le due schede com’erano.
- Il conteggio accanto a «Duplicati» scende a ogni coppia risolta.

## Codice

- [`desktop/src/components/Contacts.tsx`](../../../desktop/src/components/Contacts.tsx)
- [`desktop/src/components/contacts/ContactForm.tsx`](../../../desktop/src/components/contacts/ContactForm.tsx)
- [`desktop/src/lib/preview-contacts.ts`](../../../desktop/src/lib/preview-contacts.ts)
- [`desktop/tests/contacts.mjs`](../../../desktop/tests/contacts.mjs)
- [`docs/rubriche-specifica.md`](../../../docs/rubriche-specifica.md)
- [`desktop/src/components/contacts/DuplicatesPanel.tsx`](../../../desktop/src/components/contacts/DuplicatesPanel.tsx)
- [`desktop/src/components/contacts/MergeDialog.tsx`](../../../desktop/src/components/contacts/MergeDialog.tsx)
