<!-- Pagina generata da docs/ux-flows/agente: si cambia la definizione del flusso, non questo file. -->

# Il server non risponde

| | |
|---|---|
| Categoria | Avvio e accesso |
| Pagina | Accesso |
| Id | `avvio-server-non-risponde` |
| Riproduzione | `node docs/ux-flows/agente/run.mjs avvio-server-non-risponde` |

Senza il server l’edizione Professional non lascia entrare: la schermata resta, «Accedi» è spento e l’unica azione è «Riprova».

## Punto di partenza

L’anteprima aperta come edizione Professional, con un server che non risponde.

Prima che l’app parta, l’agente prepara l’anteprima (`page.addInitScript`):

```js
(server) => {
  window.__previewServer = server;
}
```

con argomento `{"edition":"professional","probe":"unreachable"}`.

## Mappa del flusso

```mermaid
flowchart TD
  A[Avvio senza sessione] --> B{Qamille prova il server}
  B -->|risponde| C[«Il server è pronto.»: «Accedi», «Crea account»]
  B -->|non risponde| D[«Il server non risponde.»: «Accedi» spento, «Riprova»]
  D -->|«Riprova»| B
```

## Passi

### 1. Apre Qamille Professional mentre il server è giù

«Il server non risponde.» «Accedi» è spento, c’è «Riprova». Nessun modo di entrare senza account.

![Apre Qamille Professional mentre il server è giù](../screenshot/avvio-server-non-risponde/01-non-risponde.png)

Per un agente:

```js
await page.getByText('Il server non risponde.').waitFor();
await page.getByRole('button', { name: 'Riprova', exact: true }).waitFor();
```

Comandi al backend: `vault_status`, `app_edition`, `server_startup_check`, `server_status`, `workspace_snapshot`, `server_probe`.

### 2. Quando il server è tornato, preme «Riprova»

«Il server è pronto.»: «Accedi» si accende e «Riprova» sparisce. «Crea account» c’è solo se il server accetta registrazioni, e questo non le accetta.

![Quando il server è tornato, preme «Riprova»](../screenshot/avvio-server-non-risponde/02-pronto.png)

Per un agente:

```js
// The server comes back: the hook is read at every probe.
await page.evaluate(() => { window.__previewServer.probe = 'found'; });
await page.getByRole('button', { name: 'Riprova', exact: true }).click();
await page.getByText('Il server è pronto.').waitFor();
```

Comandi al backend: `server_probe`.

## Varianti e casi limite

- Un server di versione incompatibile (`probe: 'incompatible'`) dice «Versione del server incompatibile: aggiorna l’app.»; ogni altro esito negativo dice «Il server non risponde.».
- Mentre Qamille prova il server la riga dice «Sto provando il server…».

## Codice

- [`desktop/src/components/Onboarding.tsx`](../../../desktop/src/components/Onboarding.tsx)
- [`desktop/src/components/server-connect/ServerConnect.tsx`](../../../desktop/src/components/server-connect/ServerConnect.tsx)
- [`desktop/src/lib/server-connect.ts`](../../../desktop/src/lib/server-connect.ts)
- [`desktop/src/lib/preview.ts`](../../../desktop/src/lib/preview.ts)
- [`desktop/tests/onboarding-professional.mjs`](../../../desktop/tests/onboarding-professional.mjs)
