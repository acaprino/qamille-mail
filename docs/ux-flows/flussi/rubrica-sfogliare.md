<!-- Pagina generata da docs/ux-flows/agente: si cambia la definizione del flusso, non questo file. -->

# Trovare un contatto e scrivergli

| | |
|---|---|
| Categoria | Rubrica |
| Pagina | Rubrica |
| Id | `rubrica-sfogliare` |
| Riproduzione | `node docs/ux-flows/agente/run.mjs rubrica-sfogliare` |

La Rubrica mette insieme più rubriche: quella locale, quelle di Google di ogni account e le persone incontrate nella posta. Si filtra per rubrica dalla barra laterale, si cerca per nome, email o telefono, e dalla scheda si scrive al contatto.

## Punto di partenza

L’anteprima appena aperta: Posta in arrivo, con i dati di esempio.

## Mappa del flusso

```mermaid
flowchart TD
  A[«Rubrica» nella barra del titolo] --> B[Elenco di tutti i contatti]
  B -->|una rubrica nella barra laterale| C[Solo i contatti di quella rubrica]
  B -->|«Cerca nei contatti»| D[Contatti che corrispondono]
  D -->|nessuno| E[«Nessun contatto»]
  B -->|clic su un contatto| F[Scheda: recapiti, dettagli, origini]
  F -->|«Scrivi»| G[Compositore con l’indirizzo in «A»]
  F -->|«Copia» accanto a un recapito| H[Negli appunti]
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

### 1. Fa clic su «Rubrica» nella barra del titolo

A sinistra le rubriche, al centro l’elenco dei contatti con la rubrica di provenienza, a destra il posto della scheda. Un avviso chiede il permesso di leggere i contatti di Google.

![Fa clic su «Rubrica» nella barra del titolo](../screenshot/rubrica-sfogliare/01-rubrica.png)

Per un agente:

```js
await contacts(page);
```

Comandi al backend: `search_suggestions`, `read_mail`, `mail_action`, `contacts_list`, `prefetch_mail`, `workspace_snapshot`, `contacts_sync`, `contacts_books`, `contacts_duplicates`, `contacts_settings`.

### 2. Scrive «rossi» in «Cerca nei contatti»

L’elenco si restringe mentre si scrive.

![Scrive «rossi» in «Cerca nei contatti»](../screenshot/rubrica-sfogliare/02-ricerca.png)

Per un agente:

```js
await page.getByRole('searchbox', { name: 'Cerca nei contatti' }).fill('rossi');
await page.getByRole('list', { name: 'Contatti' }).getByRole('button', { name: /^Maria Rossi/ }).waitFor();
```

Comandi al backend: `contacts_books`, `contacts_list`, `contacts_duplicates`, `contacts_settings`.

### 3. Fa clic su «Maria Rossi»

La scheda mostra nome, recapiti con «Copia», i dettagli e le rubriche da cui il contatto viene. In testa: «Scrivi», «Modifica» o «Aggiungi ai contatti», e «Altre azioni sul contatto».

![Fa clic su «Maria Rossi»](../screenshot/rubrica-sfogliare/03-scheda.png)

Per un agente:

```js
await page.getByRole('list', { name: 'Contatti' }).getByRole('button', { name: /^Maria Rossi/ }).click();
await page.getByRole('button', { name: 'Scrivi' }).waitFor();
```

### 4. Preme «Scrivi»

Si apre il compositore con l’indirizzo del contatto già in «A».

![Preme «Scrivi»](../screenshot/rubrica-sfogliare/04-scrivi.png)

Per un agente:

```js
await page.getByRole('button', { name: 'Scrivi' }).click();
await page.locator('.composer-panel').getByRole('textbox', { name: 'Corpo del messaggio' }).waitFor();
```

Comandi al backend: `create_draft`, `save_draft`, `workspace_snapshot`.

### 5. Chiude la bozza, svuota la ricerca e sceglie la rubrica «Locale» nella barra laterale

Restano solo i contatti salvati su questo computer.

![Chiude la bozza, svuota la ricerca e sceglie la rubrica «Locale» nella barra laterale](../screenshot/rubrica-sfogliare/05-una-rubrica.png)

Per un agente:

```js
await page.locator('.composer-panel').getByRole('button', { name: 'Elimina bozza' }).click();
await page.getByRole('searchbox', { name: 'Cerca nei contatti' }).fill('');
await sidebar(page).getByRole('button', { name: 'Locale', exact: true }).click();
```

Comandi al backend: `queue_draft_action`, `workspace_snapshot`, `contacts_books`, `contacts_list`, `contacts_duplicates`, `contacts_settings`.

## Varianti e casi limite

- Le persone trovate nella posta («Posta · casella») non sono ancora contatti: la scheda offre «Aggiungi ai contatti». Lo stesso pulsante è nei dettagli di un messaggio aperto.
- «Consenti la lettura» apre il consenso di Google per i contatti di quell’account.
- Ogni contatto sincronizzato mostra il suo stato: Sincronizzato, In attesa, Conflitto, Errore. Un conflitto si risolve con «Tieni la mia» o «Tieni quella di Google».
- In fondo a un elenco lungo: «Carica altri contatti».
- A finestra stretta la scheda prende tutta la pagina e «Torna ai contatti» riporta all’elenco.

## Codice

- [`desktop/src/components/Contacts.tsx`](../../../desktop/src/components/Contacts.tsx)
- [`desktop/src/components/contacts/ContactForm.tsx`](../../../desktop/src/components/contacts/ContactForm.tsx)
- [`desktop/src/lib/preview-contacts.ts`](../../../desktop/src/lib/preview-contacts.ts)
- [`desktop/tests/contacts.mjs`](../../../desktop/tests/contacts.mjs)
- [`docs/rubriche-specifica.md`](../../../docs/rubriche-specifica.md)
