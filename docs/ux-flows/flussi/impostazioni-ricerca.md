<!-- Pagina generata da docs/ux-flows/agente: si cambia la definizione del flusso, non questo file. -->

# Impostazioni: indice della ricerca

| | |
|---|---|
| Categoria | Impostazioni |
| Pagina | Impostazioni › Ricerca |
| Id | `impostazioni-ricerca` |
| Riproduzione | `node docs/ux-flows/agente/run.mjs impostazioni-ricerca` |

La ricerca per parole funziona sempre; quella per significato ha bisogno di un indice costruito da un server di calcolo. La sezione mostra, per ogni casella, a che punto sono il censimento delle email e l’indice, e permette di metterli in pausa.

## Punto di partenza

L’anteprima appena aperta: Posta in arrivo, con i dati di esempio.

## Mappa del flusso

```mermaid
flowchart TD
  A[Impostazioni → «Ricerca»] --> B[Una scheda per casella]
  B --> C{Server di calcolo?}
  C -->|no| D[«Ricerca per significato: serve un server»]
  C -->|sì| E[Avanzamento dell’indice]
  B -->|«Pausa» / «Riprendi»| F[Censimento fermo o ripartito]
  E -->|il server ha cambiato modello| G[«Reindicizza»]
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

### 1. Apre Impostazioni → «Ricerca»

Per ogni casella: lo stato della ricerca per significato, la barra del censimento delle email e «Pausa».

![Apre Impostazioni → «Ricerca»](../screenshot/impostazioni-ricerca/01-ricerca.png)

Per un agente:

```js
await settings(page, 'Ricerca');
await main(page).getByRole('heading', { name: 'Indice completo della posta' }).waitFor();
```

Comandi al backend: `search_suggestions`, `read_mail`, `mail_action`, `contacts_list`, `prefetch_mail`, `workspace_snapshot`, `app_edition`, `server_llm_status`, `indexing_status`, `search_model_status`.

## Varianti e casi limite

- Senza server ogni casella dice «Ricerca per significato: serve un server»; il server si collega in Impostazioni → «Calcolo».
- L’opzione per includere Spam e Cestino nell’indice sta qui, per casella.
- L’avanzamento dell’indicizzazione compare anche in Cronologia delle attività.

## Codice

- [`desktop/src/components/Settings.tsx`](../../../desktop/src/components/Settings.tsx)
- [`desktop/src/components/IndexingSettings.tsx`](../../../desktop/src/components/IndexingSettings.tsx)
- [`docs/indicizzazione-completa.md`](../../../docs/indicizzazione-completa.md)
