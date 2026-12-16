<!-- Pagina generata da docs/ux-flows/agente: si cambia la definizione del flusso, non questo file. -->

# Impostazioni: firme e alias

| | |
|---|---|
| Categoria | Impostazioni |
| Pagina | Impostazioni › Firme e alias |
| Id | `impostazioni-firme` |
| Riproduzione | `node docs/ux-flows/agente/run.mjs impostazioni-firme` |

Le firme sono un elenco a parte; ogni indirizzo mittente sceglie quale usare e se metterla prima o dopo il testo citato. Gli alias sono altri indirizzi «Da» della stessa casella.

## Punto di partenza

L’anteprima appena aperta: Posta in arrivo, con i dati di esempio.

## Mappa del flusso

```mermaid
flowchart TD
  A[Impostazioni → «Firme e alias»] -->|«Nuova firma»| B[«Nuova firma» o «Modifica firma»: nome e testo, Grafica / HTML / Affiancata]
  B -->|«Salva firma»| C[Firma nell’elenco]
  A -->|clic su una firma| B
  A -->|«Elimina firma …»| D[Firma eliminata]
  A -->|sceglie un indirizzo in «Mittenti»| E[«Modifica mittente»: firma predefinita e posizione]
  E -->|«Salva mittente»| A
  A -->|«Aggiungi alias»| F[Indirizzo e nome dell’alias]
```

## Passi

I passi usano questi aiuti, da definire una volta:

```js
const sidebar = (page) => page.getByRole('navigation', { name: 'Barra laterale' });
const settings = async (page, section) => {
  await sidebar(page).getByRole('button', { name: 'Impostazioni' }).click();
  await page.getByRole('heading', { name: 'Impostazioni', level: 1 }).waitFor();
  if (section) await sidebar(page).getByRole('button', { name: section, exact: true }).click();
};
const main = (page) => page.getByRole('main', { name: 'Impostazioni' });
```

### 1. Apre Impostazioni → «Firme e alias»

In alto l’elenco delle firme con «Nuova firma»; sotto «Firma per indirizzo», con l’account, i suoi mittenti e «Aggiungi alias».

![Apre Impostazioni → «Firme e alias»](../screenshot/impostazioni-firme/01-firme.png)

Per un agente:

```js
await settings(page, 'Firme e alias');
await main(page).getByRole('list', { name: 'Firme' }).waitFor();
```

Comandi al backend: `search_suggestions`, `read_mail`, `mail_action`, `contacts_list`, `prefetch_mail`, `workspace_snapshot`, `app_edition`, `server_llm_status`.

### 2. Fa clic sulla firma «Work»

La finestra «Modifica firma»: nome e testo, in tre modi (Grafica, HTML, Affiancata), e «Salva firma».

![Fa clic sulla firma «Work»](../screenshot/impostazioni-firme/02-editor-firma.png)

Per un agente:

```js
await main(page).getByRole('list', { name: 'Firme' }).getByRole('button', { name: 'Work', exact: true }).click();
```

Comandi al backend: `render_body`.

### 3. Seleziona l’indirizzo nell’elenco «Mittenti»

La finestra «Modifica mittente»: la firma predefinita di quell’indirizzo e la posizione («Dopo il mio testo» o «In fondo alla conversazione»), con «Salva mittente».

![Seleziona l’indirizzo nell’elenco «Mittenti»](../screenshot/impostazioni-firme/03-firma-per-indirizzo.png)

Per un agente:

```js
await page.keyboard.press('Escape');
await main(page).getByRole('list', { name: 'Mittenti' }).getByRole('button').first().click();
```

## Varianti e casi limite

- La firma predefinita può essere «Ultima usata» (solo per l’indirizzo principale), una firma precisa o «Nessuna firma».
- Gli alias di Gmail si possono importare dall’account.
- Nel compositore la firma si cambia messaggio per messaggio dal selettore «Firma».

## Codice

- [`desktop/src/components/Settings.tsx`](../../../desktop/src/components/Settings.tsx)
- [`desktop/src/components/SignatureSettings.tsx`](../../../desktop/src/components/SignatureSettings.tsx)
- [`desktop/tests/signatures.mjs`](../../../desktop/tests/signatures.mjs)
- [`desktop/tests/senders.mjs`](../../../desktop/tests/senders.mjs)
