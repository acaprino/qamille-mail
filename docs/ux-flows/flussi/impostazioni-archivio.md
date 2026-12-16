<!-- Pagina generata da docs/ux-flows/agente: si cambia la definizione del flusso, non questo file. -->

# Impostazioni: archivio locale

| | |
|---|---|
| Categoria | Impostazioni |
| Pagina | Impostazioni › Archivio locale |
| Id | `impostazioni-archivio` |
| Riproduzione | `node docs/ux-flows/agente/run.mjs impostazioni-archivio` |

Per ogni account si sceglie un limite all’archivio locale e se tenere tutta la posta offline. La sezione mostra lo spazio usato, quanto è protetto e quanto si può liberare.

## Punto di partenza

L’anteprima appena aperta: Posta in arrivo, con i dati di esempio.

## Mappa del flusso

```mermaid
flowchart TD
  A[Impostazioni → «Archivio locale»] --> B[Sceglie l’account]
  B --> C[«Archivio locale»: limite]
  B --> D[«Tieni tutta la posta offline»]
  C --> E[«Salva l’archivio dell’account»]
  D --> E
  B -->|«Aggiorna lo stato dell’archivio»| F[Spazio usato ricalcolato]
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

### 1. Apre Impostazioni → «Archivio locale»

L’account scelto, il limite, l’interruttore per la copia offline e lo spazio usato.

![Apre Impostazioni → «Archivio locale»](../screenshot/impostazioni-archivio/01-archivio.png)

Per un agente:

```js
await settings(page, 'Archivio locale');
await main(page).getByRole('combobox', { name: 'Archivio locale' }).waitFor();
```

Comandi al backend: `search_suggestions`, `read_mail`, `mail_action`, `contacts_list`, `prefetch_mail`, `workspace_snapshot`, `app_edition`, `server_llm_status`, `get_account_storage`.

### 2. Apre «Archivio locale»

Due scelte: «Limitato», che chiede il tetto, e «Illimitato».

![Apre «Archivio locale»](../screenshot/impostazioni-archivio/02-limite.png)

Per un agente:

```js
await main(page).getByRole('combobox', { name: 'Archivio locale' }).click();
await page.getByRole('option').first().waitFor();
```

## Varianti e casi limite

- Abbassare il limite sotto lo spazio già usato chiede conferma prima di togliere posta dal computer: la posta resta sul server di posta.
- I componenti condivisi (il modello di ricerca) non contano nel limite.

## Codice

- [`desktop/src/components/Settings.tsx`](../../../desktop/src/components/Settings.tsx)
- [`desktop/src/components/AccountStorage.tsx`](../../../desktop/src/components/AccountStorage.tsx)
- [`desktop/tests/account-storage.mjs`](../../../desktop/tests/account-storage.mjs)
