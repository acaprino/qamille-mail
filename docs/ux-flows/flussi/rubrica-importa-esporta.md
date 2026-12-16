<!-- Pagina generata da docs/ux-flows/agente: si cambia la definizione del flusso, non questo file. -->

# Aggiornare, importare ed esportare la rubrica

| | |
|---|---|
| Categoria | Rubrica |
| Pagina | Rubrica |
| Id | `rubrica-importa-esporta` |
| Riproduzione | `node docs/ux-flows/agente/run.mjs rubrica-importa-esporta` |

«Altre azioni sulla rubrica» raccoglie ciò che riguarda tutta la rubrica e non un contatto: la sincronizzazione con Google, i contatti nascosti, l’importazione e l’esportazione in vCard.

## Punto di partenza

L’anteprima appena aperta: Posta in arrivo, con i dati di esempio.

## Mappa del flusso

```mermaid
flowchart TD
  A[«Altre azioni sulla rubrica»] -->|«Aggiorna ora»| B[Sincronizzazione: «Rubriche aggiornate»]
  A -->|«Mostra nascosti»| C[Elenco con i contatti nascosti]
  A -->|«Importa .vcf»| D[Scelta del file → contatti nella rubrica locale]
  A -->|«Esporta .vcf»| E[File salvato]
```

## Passi

I passi usano questi aiuti, da definire una volta:

```js
const contacts = async (page) => {
  await page.getByRole('navigation', { name: 'Navigazione principale' }).getByRole('button', { name: 'Rubrica' }).click();
  await page.getByRole('list', { name: 'Contatti' }).waitFor();
};
```

### 1. Apre la Rubrica e preme «Altre azioni sulla rubrica»

Il menu ha quattro voci: Aggiorna ora, Mostra nascosti (una voce da spuntare, spenta), Importa .vcf, Esporta .vcf.

![Apre la Rubrica e preme «Altre azioni sulla rubrica»](../screenshot/rubrica-importa-esporta/01-menu-rubrica.png)

Per un agente:

```js
await contacts(page);
await page.getByRole('button', { name: 'Altre azioni sulla rubrica' }).click();
await page.getByRole('menu', { name: 'Altre azioni sulla rubrica' }).waitFor();
```

Comandi al backend: `search_suggestions`, `read_mail`, `mail_action`, `contacts_list`, `prefetch_mail`, `workspace_snapshot`, `contacts_sync`, `contacts_books`, `contacts_duplicates`, `contacts_settings`.

### 2. Sceglie «Aggiorna ora»

Le rubriche si sincronizzano; un avviso conferma «Rubriche aggiornate».

![Sceglie «Aggiorna ora»](../screenshot/rubrica-importa-esporta/02-aggiornata.png)

Per un agente:

```js
await page.getByRole('menuitem', { name: 'Aggiorna ora' }).click();
```

Comandi al backend: `contacts_sync`, `contacts_books`, `contacts_list`, `contacts_duplicates`, `contacts_settings`.

## Varianti e casi limite

- L’esportazione prende sempre la rubrica locale, qualunque rubrica sia scelta nella barra laterale.
- Con la rubrica locale vuota «Esporta .vcf» non salva nulla e lo dice con un avviso: «La rubrica locale è vuota».

## Nell’app installata

L’anteprima nel browser non mostra tutto ciò che fa l’app su Windows:

- «Importa .vcf» ed «Esporta .vcf» aprono le finestre «Apri» e «Salva con nome» di Windows.

## Codice

- [`desktop/src/components/Contacts.tsx`](../../../desktop/src/components/Contacts.tsx)
- [`desktop/src/components/contacts/ContactForm.tsx`](../../../desktop/src/components/contacts/ContactForm.tsx)
- [`desktop/src/lib/preview-contacts.ts`](../../../desktop/src/lib/preview-contacts.ts)
- [`desktop/tests/contacts.mjs`](../../../desktop/tests/contacts.mjs)
- [`docs/rubriche-specifica.md`](../../../docs/rubriche-specifica.md)
