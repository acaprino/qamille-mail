<!-- Pagina generata da docs/ux-flows/agente: si cambia la definizione del flusso, non questo file. -->

# Impostazioni: rubriche

| | |
|---|---|
| Categoria | Impostazioni |
| Pagina | Impostazioni › Rubrica |
| Id | `impostazioni-rubrica` |
| Riproduzione | `node docs/ux-flows/agente/run.mjs impostazioni-rubrica` |

Le rubriche collegate si accendono e si spengono una per una. L’ordine di priorità decide quale scheda vince quando la stessa persona è in più rubriche. Gli «indirizzi condivisi» (info@, vendite@…) non vengono trattati come la stessa persona.

## Punto di partenza

L’anteprima appena aperta: Posta in arrivo, con i dati di esempio.

## Mappa del flusso

```mermaid
flowchart TD
  A[Impostazioni → «Rubrica»] --> B[«Rubriche collegate»: una casella per rubrica]
  A -->|«Aggiorna ora»| C[Sincronizzazione delle rubriche]
  A --> D[«Ordine di priorità»: «Sposta su» / «Sposta giù»] --> F[«Salva»]
  A --> E[«Indirizzi condivisi»] --> F[«Salva»]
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

### 1. Apre Impostazioni → «Rubrica»

Le rubriche collegate con lo stato dell’ultima sincronizzazione, l’ordine di priorità e il campo degli indirizzi condivisi.

![Apre Impostazioni → «Rubrica»](../screenshot/impostazioni-rubrica/01-rubriche.png)

Per un agente:

```js
await settings(page, 'Rubrica');
await main(page).getByRole('list', { name: 'Rubriche collegate' }).waitFor();
```

Comandi al backend: `activity_available`, `activity_recent`, `activity_unseen_errors`, `search_suggestions`, `read_mail`, `prefetch_mail`, `mail_action`, `contacts_list`, `workspace_snapshot`, `app_edition`, `server_llm_status`, `contacts_books`, `contacts_settings`.

### 2. Preme «Sposta giù: Locale»

La rubrica locale scende di un posto; premuto «Salva» in fondo, vince quella di Google quando le schede coincidono.

![Preme «Sposta giù: Locale»](../screenshot/impostazioni-rubrica/02-ordine.png)

Per un agente:

```js
await main(page).getByRole('button', { name: 'Sposta giù: Locale' }).click();
```

## Varianti e casi limite

- Una rubrica senza spunta non si sincronizza più con Google («Aggiorna ora» la salta); le schede già scaricate restano.
- Le rubriche «Google · altri» sono in sola lettura: non hanno «Scrittura consentita».

## Codice

- [`desktop/src/components/Settings.tsx`](../../../desktop/src/components/Settings.tsx)
- [`desktop/src/components/contacts/ContactsSettings.tsx`](../../../desktop/src/components/contacts/ContactsSettings.tsx)
- [`docs/rubriche-specifica.md`](../../../docs/rubriche-specifica.md)
