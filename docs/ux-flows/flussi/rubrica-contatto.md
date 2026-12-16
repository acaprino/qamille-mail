<!-- Pagina generata da docs/ux-flows/agente: si cambia la definizione del flusso, non questo file. -->

# Aggiungere, modificare ed eliminare un contatto

| | |
|---|---|
| Categoria | Rubrica |
| Pagina | Rubrica |
| Id | `rubrica-contatto` |
| Riproduzione | `node docs/ux-flows/agente/run.mjs rubrica-contatto` |

Un contatto nuovo va in una rubrica che la persona sceglie. Lo stesso modulo serve per modificarlo. Eliminare chiede da quali rubriche toglierlo.

## Punto di partenza

L’anteprima appena aperta: Posta in arrivo, con i dati di esempio.

## Mappa del flusso

```mermaid
flowchart TD
  A[Rubrica] -->|«Nuovo contatto»| B[Modulo «Nuovo contatto»]
  B -->|sceglie la rubrica, scrive nome e recapiti| C{«Salva»}
  C -->|manca la rubrica, o mancano nome, email e telefono| B
  C -->|ok| D[Scheda del contatto]
  D -->|«Modifica»| E[Modulo con i dati]
  E -->|«Salva»| D
  D -->|«Altre azioni sul contatto» → «Nascondi»| F[Fuori dall’elenco, visibile con «Mostra nascosti»]
  D -->|«Altre azioni sul contatto» → «Elimina…»| G[Conferma: da quali rubriche]
  G -->|«Elimina»| H[«Contatto eliminato»]
```

## Passi

I passi usano questi aiuti, da definire una volta:

```js
const contacts = async (page) => {
  await page.getByRole('navigation', { name: 'Navigazione principale' }).getByRole('button', { name: 'Rubrica' }).click();
  await page.getByRole('list', { name: 'Contatti' }).waitFor();
};
```

### 1. Apre la Rubrica e preme «Nuovo contatto»

Il modulo chiede prima la rubrica, poi nome, azienda, ruolo, email, telefoni, indirizzi, compleanno e note. Email, telefoni e indirizzi si ripetono con «Aggiungi email», «Aggiungi telefono» e «Aggiungi indirizzo».

![Apre la Rubrica e preme «Nuovo contatto»](../screenshot/rubrica-contatto/01-nuovo-contatto.png)

Per un agente:

```js
await contacts(page);
await page.getByRole('button', { name: 'Nuovo contatto' }).first().click();
await page.getByRole('dialog', { name: 'Nuovo contatto' }).waitFor();
```

Comandi al backend: `search_suggestions`, `read_mail`, `mail_action`, `contacts_list`, `prefetch_mail`, `workspace_snapshot`, `list_mail`, `contacts_sync`, `contacts_books`, `contacts_duplicates`, `contacts_settings`.

### 2. Sceglie la rubrica «Locale» e scrive nome, azienda ed email

Ogni email ha un’etichetta libera (lavoro, casa…) e il suo valore.

![Sceglie la rubrica «Locale» e scrive nome, azienda ed email](../screenshot/rubrica-contatto/02-modulo-compilato.png)

Per un agente:

```js
const form = page.getByRole('dialog', { name: 'Nuovo contatto' });
await form.getByRole('combobox', { name: 'Rubrica' }).click();
await page.getByRole('option', { name: 'Locale', exact: true }).click();
await form.getByRole('textbox', { name: 'Nome' }).fill('Giulia Neri');
await form.getByRole('textbox', { name: 'Azienda' }).fill('Studio Neri');
await form.getByRole('textbox', { name: 'Email 1 etichetta' }).fill('lavoro');
await form.getByRole('textbox', { name: 'Email 1', exact: true }).fill('giulia@studioneri.example');
```

Comandi al backend: `contacts_similar`.

### 3. Preme «Salva»

Il modulo si chiude; l’elenco passa a 18 contatti e la scheda del nuovo contatto è aperta.

![Preme «Salva»](../screenshot/rubrica-contatto/03-contatto-salvato.png)

Per un agente:

```js
await page.getByRole('dialog', { name: 'Nuovo contatto' }).getByRole('button', { name: 'Salva' }).click();
await page.getByRole('list', { name: 'Contatti' }).getByRole('button', { name: /^Giulia Neri/ }).waitFor();
```

Comandi al backend: `contacts_similar`, `contacts_create`, `contacts_books`, `contacts_list`, `contacts_duplicates`, `contacts_settings`.

### 4. Apre «Altre azioni sul contatto»

Il menu offre «Nascondi» ed «Elimina…».

![Apre «Altre azioni sul contatto»](../screenshot/rubrica-contatto/04-altre-azioni.png)

Per un agente:

```js
await page.getByRole('list', { name: 'Contatti' }).getByRole('button', { name: /^Giulia Neri/ }).click();
await page.getByRole('button', { name: 'Altre azioni sul contatto' }).click();
await page.getByRole('menuitem', { name: 'Elimina…' }).waitFor();
```

### 5. Sceglie «Elimina…»

La conferma «Elimina contatto» elenca le rubriche in cui il contatto esiste: si sceglie da quali toglierlo.

![Sceglie «Elimina…»](../screenshot/rubrica-contatto/05-conferma-eliminazione.png)

Per un agente:

```js
await page.getByRole('menuitem', { name: 'Elimina…' }).click();
await page.getByRole('dialog', { name: 'Elimina contatto' }).waitFor();
```

### 6. Spunta «Locale» e conferma con «Elimina»

«Elimina» si accende solo con almeno una rubrica spuntata. Il contatto esce dall’elenco e un avviso conferma «Contatto eliminato».

![Spunta «Locale» e conferma con «Elimina»](../screenshot/rubrica-contatto/06-contatto-eliminato.png)

Per un agente:

```js
await page.getByRole('dialog', { name: 'Elimina contatto' }).getByText('Locale', { exact: true }).click();
await page.getByRole('dialog', { name: 'Elimina contatto' }).getByRole('button', { name: 'Elimina', exact: true }).click();
await page.getByRole('list', { name: 'Contatti' }).getByRole('button', { name: /^Giulia Neri/ }).waitFor({ state: 'hidden' });
```

Comandi al backend: `contacts_delete`, `contacts_books`, `contacts_list`, `contacts_duplicates`, `contacts_settings`.

## Varianti e casi limite

- «Modifica» nella scheda riapre lo stesso modulo con i dati del contatto.
- Un contatto di una rubrica in sola lettura (per esempio «Google · altri») non ha «Modifica»: si può solo aggiungere a una propria rubrica.
- «Nascondi» toglie il contatto dall’elenco senza eliminarlo; «Mostra nascosti» nel menu della rubrica lo fa rivedere e «Mostra di nuovo» lo ripristina.

## Codice

- [`desktop/src/components/Contacts.tsx`](../../../desktop/src/components/Contacts.tsx)
- [`desktop/src/components/contacts/ContactForm.tsx`](../../../desktop/src/components/contacts/ContactForm.tsx)
- [`desktop/src/lib/preview-contacts.ts`](../../../desktop/src/lib/preview-contacts.ts)
- [`desktop/tests/contacts.mjs`](../../../desktop/tests/contacts.mjs)
- [`docs/rubriche-specifica.md`](../../../docs/rubriche-specifica.md)
