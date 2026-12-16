<!-- Pagina generata da docs/ux-flows/agente: si cambia la definizione del flusso, non questo file. -->

# Sincronizzare la posta

| | |
|---|---|
| Categoria | Posta: leggere e organizzare |
| Pagina | Posta |
| Id | `posta-sincronizzare` |
| Riproduzione | `node docs/ux-flows/agente/run.mjs posta-sincronizzare` |

Qamille sincronizza da sé; il pulsante nella barra del titolo lo chiede subito. L’avanzamento sta nel pannello delle attività della barra laterale, non in un avviso; un errore invece resta scritto nella striscia di stato sotto la barra del titolo, con «Riprova».

## Punto di partenza

L’anteprima appena aperta: Posta in arrivo, con i dati di esempio.

## Mappa del flusso

```mermaid
flowchart TD
  A[«Sincronizza posta»] --> B[Attività «in corso» nella barra laterale]
  B -->|riuscita| C[Elenco aggiornato, attività tra le recenti]
  B -->|fallita| D[Striscia «Sincronizzazione non riuscita» con «Riprova»]
  D -->|«Riprova»| B
```

## Passi

### 1. Preme «Sincronizza posta» nella barra del titolo

La sincronizzazione parte per tutti gli account; nell’anteprima finisce subito.

![Preme «Sincronizza posta» nella barra del titolo](../screenshot/posta-sincronizzare/01-sincronizzata.png)

Per un agente:

```js
await page.getByRole('button', { name: 'Sincronizza posta' }).click();
```

Comandi al backend: `list_mail`, `legacy_local_status`, `activity_available`, `activity_recent`, `activity_unseen_errors`, `search_suggestions`, `read_mail`, `prefetch_mail`, `mail_action`, `contacts_list`, `workspace_snapshot`, `sync_mail`.

### 2. Apre «Cronologia delle attività» nella barra laterale

Il pannello «Attività» elenca ciò che è in corso e, sotto «Recenti», le attività appena finite, con «Vedi tutta l’attività»; nell’app vi compare anche la sincronizzazione, che nell’anteprima finisce subito e non compare: l’esito è l’avviso «La posta in arrivo è aggiornata».

![Apre «Cronologia delle attività» nella barra laterale](../screenshot/posta-sincronizzare/02-pannello-attivita.png)

Per un agente:

```js
await page.locator('[data-activity=toggle]').click();
await page.locator('#activity-panel').waitFor();
```

Comandi al backend: `activity_mark_seen`, `activity_available`, `activity_recent`, `activity_unseen_errors`.

## Varianti e casi limite

- Palette dei comandi: «Sincronizza posta» (assente mentre una sincronizzazione è in corso).
- Se fallisce: un avviso per ogni errore diverso, la striscia di stato sotto la barra del titolo con «Riprova» e il conteggio rosso su «Cronologia delle attività».

## Codice

- [`desktop/src/App.tsx`](../../../desktop/src/App.tsx)
- [`desktop/src/lib/mail-sync.ts`](../../../desktop/src/lib/mail-sync.ts)
- [`desktop/src/components/ActivityCenter.tsx`](../../../desktop/src/components/ActivityCenter.tsx)
