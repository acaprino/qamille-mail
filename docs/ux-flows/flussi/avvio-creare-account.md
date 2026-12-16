<!-- Pagina generata da docs/ux-flows/agente: si cambia la definizione del flusso, non questo file. -->

# Creare un account

| | |
|---|---|
| Categoria | Avvio e accesso |
| Pagina | Accesso |
| Id | `avvio-creare-account` |
| Riproduzione | `node docs/ux-flows/agente/run.mjs avvio-creare-account` |

Dove il server accetta registrazioni, l’account si crea dalla stessa schermata: l’email si conferma con un codice, poi l’app entra da sola.

## Punto di partenza

L’anteprima aperta come edizione Professional senza una sessione: la schermata «Accedi a Qamille» al posto della posta.

Prima che l’app parta, l’agente prepara l’anteprima (`page.addInitScript`):

```js
(server) => {
  window.__previewServer = server;
}
```

con argomento `{"edition":"professional","signup":true,"password_reset":true}`.

## Mappa del flusso

```mermaid
flowchart TD
  A[«Accedi a Qamille»] -->|«Crea account»| B[«Prima di collegarti»: il consenso]
  B -->|«Acconsento, continua»| C[Email]
  C -->|«Mandami il codice»| D[Codice, password, username facoltativo]
  D -->|«Invia di nuovo il codice», dopo 60 s| D
  D -->|«Crea account ed entra»| E{Codice}
  E -->|giusto| F[Posta in arrivo]
  E -->|sbagliato o scaduto| D
  C -->|«Indietro»| G[Modulo di accesso]
```

## Passi

I passi usano questi aiuti, da definire una volta:

```js
const connection = (page) => page.getByRole('region', { name: 'Collegamento al server' });
```

### 1. Preme «Crea account» e acconsente

Il titolo diventa «Crea il tuo account»; dopo il consenso resta un solo campo, l’email.

![Preme «Crea account» e acconsente](../screenshot/avvio-creare-account/01-email.png)

Per un agente:

```js
await page.getByRole('button', { name: 'Crea account', exact: true }).click();
await connection(page).getByRole('button', { name: 'Acconsento, continua', exact: true }).click();
await connection(page).getByLabel('Email', { exact: true }).waitFor();
```

Comandi al backend: `vault_status`, `app_edition`, `server_startup_check`, `server_status`, `workspace_snapshot`, `server_probe`, `server_record_consent`.

### 2. Scrive l’email e preme «Mandami il codice»

«Ti ho scritto un codice: controlla la posta.» L’email si blocca e compaiono codice, password, «Ripeti la password» e «Username (facoltativo)». Il codice si può richiedere di nuovo dopo 60 secondi.

![Scrive l’email e preme «Mandami il codice»](../screenshot/avvio-creare-account/02-codice.png)

Per un agente:

```js
await connection(page).getByLabel('Email', { exact: true }).fill('anna@example.com');
await connection(page).getByRole('button', { name: 'Mandami il codice' }).click();
await connection(page).getByLabel('Codice').waitFor();
```

Comandi al backend: `server_signup_start`.

### 3. Scrive il codice e la password due volte

«Crea account ed entra» si accende.

![Scrive il codice e la password due volte](../screenshot/avvio-creare-account/03-compilato.png)

Per un agente:

```js
// The preview's code is always 12345678.
await connection(page).getByLabel('Codice').fill('12345678');
await connection(page).getByLabel('Password', { exact: true }).fill('una password lunga');
await connection(page).getByLabel('Ripeti la password').fill('una password lunga');
```

### 4. Preme «Crea account ed entra»

L’account è creato e l’app entra nella posta.

![Preme «Crea account ed entra»](../screenshot/avvio-creare-account/04-posta.png)

Per un agente:

```js
await connection(page).getByRole('button', { name: 'Crea account ed entra' }).click();
await page.getByRole('heading', { name: 'Posta in arrivo', level: 1 }).waitFor();
```

Comandi al backend: `server_signup_confirm`, `server_finish_onboarding`, `app_edition`, `compute_forget_pending_ca`, `server_cancel_browser_sign_in`, `server_startup_check`, `server_status`, `workspace_snapshot`, `list_mail`, `legacy_local_status`, `activity_available`, `activity_recent`, `activity_unseen_errors`, `search_suggestions`, `read_mail`, `prefetch_mail`, `mail_action`, `contacts_list`.

## Varianti e casi limite

- «Crea account» c’è solo se il server accetta registrazioni (`signup: true` nel gancio).
- Un codice sbagliato o scaduto lascia il modulo com’è, con l’errore sotto.
- Se il server dichiara i suoi Termini (`legal`), prima di creare l’account vanno accettati.
- Dal modulo di accesso, «Non hai un account? Crea account» porta allo stesso punto.

## Codice

- [`desktop/src/components/Onboarding.tsx`](../../../desktop/src/components/Onboarding.tsx)
- [`desktop/src/components/server-connect/ServerConnect.tsx`](../../../desktop/src/components/server-connect/ServerConnect.tsx)
- [`desktop/src/lib/server-connect.ts`](../../../desktop/src/lib/server-connect.ts)
- [`desktop/src/lib/preview.ts`](../../../desktop/src/lib/preview.ts)
- [`desktop/tests/onboarding-professional.mjs`](../../../desktop/tests/onboarding-professional.mjs)
- [`desktop/src/components/server-connect/SignUpStep.tsx`](../../../desktop/src/components/server-connect/SignUpStep.tsx)
- [`desktop/src/components/server-connect/TermsBox.tsx`](../../../desktop/src/components/server-connect/TermsBox.tsx)
