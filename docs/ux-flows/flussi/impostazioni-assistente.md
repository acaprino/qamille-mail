<!-- Pagina generata da docs/ux-flows/agente: si cambia la definizione del flusso, non questo file. -->

# Impostazioni: assistente

| | |
|---|---|
| Categoria | Impostazioni |
| Pagina | Impostazioni › Assistente |
| Id | `impostazioni-assistente` |
| Riproduzione | `node docs/ux-flows/agente/run.mjs impostazioni-assistente` |

La sezione «Scrittura e risposte» decide quale modello serve i riassunti dei messaggi, le sintesi delle riunioni e l’Assistente. Di base lavora offline con regole integrate; un provider esterno chiede modello e chiave.

## Punto di partenza

L’anteprima appena aperta: Posta in arrivo, con i dati di esempio.

## Mappa del flusso

```mermaid
flowchart TD
  A[Impostazioni → «Assistente»] --> B[«Provider»]
  B -->|Regole integrate · offline| C[Nessun altro campo]
  B -->|provider con chiave| D[Modello, indirizzo, Chiave API]
  B -->|server Qamille| E[Consenso al provider del server]
  D --> F[«Salva modifiche»]
  E -->|il server cambia provider| G[«Conferma» il nuovo provider]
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

### 1. Apre Impostazioni → «Assistente»

La sezione «Scrittura e risposte» con il campo «Provider» e il provider attuale («Regole integrate · offline»).

![Apre Impostazioni → «Assistente»](../screenshot/impostazioni-assistente/01-assistente.png)

Per un agente:

```js
await settings(page, 'Assistente');
await main(page).getByRole('combobox', { name: 'Provider' }).waitFor();
```

Comandi al backend: `search_suggestions`, `read_mail`, `mail_action`, `contacts_list`, `prefetch_mail`, `workspace_snapshot`, `list_mail`, `app_edition`, `server_llm_status`.

### 2. Apre «Provider»

L’elenco dei provider disponibili.

![Apre «Provider»](../screenshot/impostazioni-assistente/02-provider.png)

Per un agente:

```js
await main(page).getByRole('combobox', { name: 'Provider' }).click();
await page.getByRole('option').first().waitFor();
```

### 3. Sceglie «Compatibile con OpenAI»

Compaiono i campi del provider: Modello, Endpoint e Chiave API. «Salva modifiche» si accende.

![Sceglie «Compatibile con OpenAI»](../screenshot/impostazioni-assistente/03-provider-con-chiave.png)

Per un agente:

```js
await page.getByRole('option', { name: /OpenAI/ }).first().click();
```

## Varianti e casi limite

- La chiave API è salvata in modo sicuro: lasciando vuoto il campo resta quella di prima. Cambiando destinazione la chiave precedente viene rimossa.
- Con un server collegato che offre un assistente compare il provider «Server Qamille», senza chiave.
- Se il server cambia il provider a cui inoltra, la sezione lo dice e chiede «Conferma» prima di continuare.

## Codice

- [`desktop/src/components/Settings.tsx`](../../../desktop/src/components/Settings.tsx)
- [`desktop/src/lib/assistant-server.ts`](../../../desktop/src/lib/assistant-server.ts)
- [`desktop/tests/assistant-server-ui.mjs`](../../../desktop/tests/assistant-server-ui.mjs)
