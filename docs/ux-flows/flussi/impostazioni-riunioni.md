<!-- Pagina generata da docs/ux-flows/agente: si cambia la definizione del flusso, non questo file. -->

# Impostazioni: riunioni

| | |
|---|---|
| Categoria | Impostazioni |
| Pagina | Impostazioni › Riunioni |
| Id | `impostazioni-riunioni` |
| Riproduzione | `node docs/ux-flows/agente/run.mjs impostazioni-riunioni` |

Tutto ciò che serve a registrare e trascrivere: la lingua, il motore (server di calcolo o servizio esterno compatibile con OpenAI) e il modello, microfono e audio del computer, il promemoria prima delle riunioni e la conservazione dell’audio.

## Punto di partenza

L’anteprima appena aperta: Posta in arrivo, con i dati di esempio.

## Mappa del flusso

```mermaid
flowchart TD
  A[Impostazioni → «Riunioni»] --> B[Trascrizione: lingua, motore, modello]
  A --> C[Dispositivi: microfono, audio del computer]
  A --> D[Promemoria: acceso/spento, anticipo]
  A --> E[Audio delle riunioni: «Conserva l’audio»]
  E -->|«Elimina l’audio…»| F[Conferma: elimina l’audio già salvato]
  B --> G[«Salva modifiche»]
  C --> G
  D --> G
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

### 1. Apre Impostazioni → «Riunioni»

Quattro gruppi: Trascrizione, Dispositivi, Promemoria, Audio delle riunioni.

![Apre Impostazioni → «Riunioni»](../screenshot/impostazioni-riunioni/01-riunioni.png)

Per un agente:

```js
await settings(page, 'Riunioni');
await main(page).getByRole('combobox', { name: 'Motore di trascrizione' }).waitFor();
```

Comandi al backend: `search_suggestions`, `read_mail`, `mail_action`, `contacts_list`, `prefetch_mail`, `workspace_snapshot`, `list_mail`, `app_edition`, `server_llm_status`.

### 2. Apre «Motore di trascrizione»

I motori disponibili: «Server di calcolo» ed «Esterno compatibile OpenAI».

![Apre «Motore di trascrizione»](../screenshot/impostazioni-riunioni/02-motore.png)

Per un agente:

```js
await main(page).getByRole('combobox', { name: 'Motore di trascrizione' }).click();
await page.getByRole('option').first().waitFor();
```

## Varianti e casi limite

- L’elenco «Modello» dice per ogni modello lingua e dimensione, e «installato» se è già sul server.
- Il motore esterno chiede un modello audio e avvisa se manca il provider compatibile con OpenAI (sezione Assistente).
- Un dispositivo scelto e poi scollegato è segnalato come «Dispositivo non collegato».
- Dalla pagina Riunioni si arriva qui con «Apri Impostazioni › Riunioni».

## Codice

- [`desktop/src/components/Settings.tsx`](../../../desktop/src/components/Settings.tsx)
- [`desktop/src/components/MeetingSettings.tsx`](../../../desktop/src/components/MeetingSettings.tsx)
- [`docs/meetings-specifica.md`](../../../docs/meetings-specifica.md)
