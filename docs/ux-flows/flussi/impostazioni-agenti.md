<!-- Pagina generata da docs/ux-flows/agente: si cambia la definizione del flusso, non questo file. -->

# Impostazioni: accesso degli agenti (MCP)

| | |
|---|---|
| Categoria | Impostazioni |
| Pagina | Impostazioni › Accesso agenti |
| Id | `impostazioni-agenti` |
| Riproduzione | `node docs/ux-flows/agente/run.mjs impostazioni-agenti` |

Qamille espone la posta, il calendario e le riunioni agli assistenti esterni tramite MCP. Qui si sceglie il livello di accesso, i permessi di ogni profilo e in quali assistenti installare il collegamento e la skill.

## Punto di partenza

L’anteprima appena aperta: Posta in arrivo, con i dati di esempio.

## Mappa del flusso

```mermaid
flowchart TD
  A[Impostazioni → «Accesso agenti»] --> B[«Livello di accesso»]
  B --> B1[Solo lettura]
  B --> B2[Lettura e organizzazione]
  B --> B3[Lettura, organizzazione e invio]
  A --> C[Permessi del profilo: account, calendari, elaborazione AI, eliminazione bozze]
  C --> D[«Salva permessi assistenti»]
  A --> E[«Installa negli assistenti»: collegamento MCP e skill]
  E --> F[«Installa» / «Controlla installazione» per ogni assistente]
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

### 1. Apre Impostazioni → «Accesso agenti»

In alto il livello di accesso; sotto i permessi del profilo e lo stato del processo in background; poi «Installa negli assistenti».

![Apre Impostazioni → «Accesso agenti»](../screenshot/impostazioni-agenti/01-accesso-agenti.png)

Per un agente:

```js
await settings(page, 'Accesso agenti');
await main(page).getByRole('combobox', { name: 'Livello di accesso' }).waitFor();
```

Comandi al backend: `search_suggestions`, `read_mail`, `mail_action`, `contacts_list`, `prefetch_mail`, `workspace_snapshot`, `list_mail`, `app_edition`, `server_llm_status`.

### 2. Apre «Livello di accesso»

Tre livelli: solo lettura, lettura e organizzazione, lettura, organizzazione e invio.

![Apre «Livello di accesso»](../screenshot/impostazioni-agenti/02-livelli.png)

Per un agente:

```js
await main(page).getByRole('combobox', { name: 'Livello di accesso' }).click();
await page.getByRole('option', { name: 'Solo lettura' }).waitFor();
```

### 3. Scorre fino a «Installa negli assistenti»

Per ogni assistente (Codex, Claude Code…) che cosa si installa e il pulsante per farlo o per controllare l’installazione.

![Scorre fino a «Installa negli assistenti»](../screenshot/impostazioni-agenti/03-installa.png)

Per un agente:

```js
await page.keyboard.press('Escape');
await main(page).getByRole('heading', { name: 'Installa negli assistenti' }).scrollIntoViewIfNeeded();
await main(page).getByRole('list', { name: 'Assistenti' }).scrollIntoViewIfNeeded();
```

## Varianti e casi limite

- Il profilo «default» vale per ogni assistente che non ne dichiara uno.
- «Consenti elaborazione AI di messaggi e meeting» e «Consenti eliminazione definitiva delle bozze» sono spenti finché la persona non li accende.
- Le azioni fatte dagli assistenti portano l’etichetta «Assistente» in Cronologia delle attività.

## Nell’app installata

L’anteprima nel browser non mostra tutto ciò che fa l’app su Windows:

- L’installazione negli assistenti scrive nei loro file di configurazione sul computer: nell’anteprima i pulsanti sono spenti («Anteprima web»).
- Il processo in background dell’MCP esiste solo nell’app installata.

## Codice

- [`desktop/src/components/Settings.tsx`](../../../desktop/src/components/Settings.tsx)
- [`desktop/src/components/McpSettings.tsx`](../../../desktop/src/components/McpSettings.tsx)
- [`desktop/src/components/AssistantInstallers.tsx`](../../../desktop/src/components/AssistantInstallers.tsx)
- [`docs/mcp-specifica.md`](../../../docs/mcp-specifica.md)
