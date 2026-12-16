<!-- Pagina generata da docs/ux-flows/agente: si cambia la definizione del flusso, non questo file. -->

# L’avvio non riesce

| | |
|---|---|
| Categoria | Avvio e accesso |
| Pagina | Avvio |
| Id | `avvio-spazio-di-lavoro` |
| Riproduzione | `node docs/ux-flows/agente/run.mjs avvio-spazio-di-lavoro` |

Se all’avvio un comando al backend fallisce, Qamille non mostra una posta a metà: una schermata dice che cosa è andato storto e offre «Riprova».

## Punto di partenza

L’anteprima con il primo comando dell’avvio che fallisce.

Prima che l’app parta, l’agente prepara l’anteprima (`page.addInitScript`):

```js
() => {
      window.__previewCommandFail = { workspace_snapshot: 'Il database della posta è occupato' };
    }
```

## Mappa del flusso

```mermaid
flowchart TD
  A[Avvio] --> B{Lo spazio di lavoro si apre}
  B -->|sì| C[Posta in arrivo]
  B -->|no| D[«Qamille non è riuscito ad aprire il tuo spazio di lavoro» con il motivo]
  D -->|«Riprova»| B
```

## Passi

### 1. Apre Qamille e l’avvio fallisce

Al posto della posta: «Qamille non è riuscito ad aprire il tuo spazio di lavoro», il motivo e «Riprova».

![Apre Qamille e l’avvio fallisce](../screenshot/avvio-spazio-di-lavoro/01-errore.png)

Per un agente:

```js
await page.getByRole('heading', { name: 'Qamille non è riuscito ad aprire il tuo spazio di lavoro' }).waitFor();
```

Comandi al backend: `vault_status`, `app_edition`, `workspace_snapshot`.

### 2. Preme «Riprova»

L’avvio riparte da capo e, se la causa è passata, si apre la posta.

![Preme «Riprova»](../screenshot/avvio-spazio-di-lavoro/02-posta.png)

Per un agente:

```js
// The cause goes away: the next try succeeds.
await page.evaluate(() => { delete window.__previewCommandFail.workspace_snapshot; });
await page.getByRole('button', { name: 'Riprova' }).click();
await page.getByRole('heading', { name: 'Posta in arrivo', level: 1 }).waitFor();
```

Comandi al backend: `app_edition`, `workspace_snapshot`, `list_mail`, `legacy_local_status`, `activity_available`, `activity_recent`, `activity_unseen_errors`, `search_suggestions`, `read_mail`, `mail_action`, `contacts_list`, `prefetch_mail`.

## Varianti e casi limite

- Vale per ogni comando dell’avvio (`app_edition`, `server_startup_check`, `server_status`, `workspace_snapshot`): nell’edizione Professional senza una sessione «Riprova» porta alla schermata di accesso; con una sessione apre la posta.
- Mentre l’avvio è in corso la finestra mostra «Apertura del tuo spazio di lavoro» e nessun tasto raggiunge la posta.

## Codice

- [`desktop/src/App.tsx`](../../../desktop/src/App.tsx)
- [`desktop/tests/onboarding-professional.mjs`](../../../desktop/tests/onboarding-professional.mjs)
