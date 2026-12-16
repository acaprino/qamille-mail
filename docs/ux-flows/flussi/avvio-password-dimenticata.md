<!-- Pagina generata da docs/ux-flows/agente: si cambia la definizione del flusso, non questo file. -->

# Reimpostare la password

| | |
|---|---|
| Categoria | Avvio e accesso |
| Pagina | Accesso |
| Id | `avvio-password-dimenticata` |
| Riproduzione | `node docs/ux-flows/agente/run.mjs avvio-password-dimenticata` |

La password si reimposta senza uscire dall’app, con un codice mandato all’email dell’account. Tutti i dispositivi dell’account vengono scollegati.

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
  A[Modulo di accesso] -->|«Password dimenticata?»| B[Email]
  B -->|«Mandami il codice»| C[Codice e nuova password]
  C -->|«Imposta la nuova password»| D[Modulo di accesso, con l’email già scritta]
  B -->|«Indietro»| A
  C -->|«Indietro»| A
```

## Passi

I passi usano questi aiuti, da definire una volta:

```js
const connection = (page) => page.getByRole('region', { name: 'Collegamento al server' });
```

### 1. Dal modulo di accesso preme «Password dimenticata?»

«Password dimenticata»: un campo per l’email dell’account.

![Dal modulo di accesso preme «Password dimenticata?»](../screenshot/avvio-password-dimenticata/01-email.png)

Per un agente:

```js
await page.getByRole('button', { name: 'Accedi', exact: true }).click();
await connection(page).getByRole('button', { name: 'Acconsento, continua', exact: true }).click();
await connection(page).getByRole('button', { name: 'Password dimenticata?' }).click();
await connection(page).getByRole('heading', { name: 'Password dimenticata' }).waitFor();
```

Comandi al backend: `vault_status`, `app_edition`, `server_startup_check`, `server_status`, `workspace_snapshot`, `server_probe`, `server_record_consent`.

### 2. Scrive l’email e preme «Mandami il codice»

«Se l’email è di un account, ti ho scritto un codice.» Compaiono il codice e la nuova password, con l’avviso che tutti i dispositivi verranno scollegati.

![Scrive l’email e preme «Mandami il codice»](../screenshot/avvio-password-dimenticata/02-codice.png)

Per un agente:

```js
await connection(page).getByLabel('Email', { exact: true }).fill('anna@example.com');
await connection(page).getByRole('button', { name: 'Mandami il codice' }).click();
await connection(page).getByLabel('Codice').waitFor();
```

Comandi al backend: `server_reset_start`.

### 3. Scrive il codice e la nuova password, poi «Imposta la nuova password»

Torna il modulo di accesso con l’email già scritta: manca solo la password nuova.

![Scrive il codice e la nuova password, poi «Imposta la nuova password»](../screenshot/avvio-password-dimenticata/03-modulo-di-accesso.png)

Per un agente:

```js
await connection(page).getByLabel('Codice').fill('12345678');
await connection(page).getByLabel('Nuova password').fill('una password nuova');
await connection(page).getByRole('button', { name: 'Imposta la nuova password' }).click();
await connection(page).getByLabel('Username o email').waitFor();
```

Comandi al backend: `server_reset_confirm`.

## Varianti e casi limite

- «Password dimenticata?» c’è solo se il server manda email (`password_reset: true` nel gancio).
- Il messaggio dopo «Mandami il codice» è lo stesso per un’email che non è di nessun account: non rivela chi è registrato.

## Codice

- [`desktop/src/components/Onboarding.tsx`](../../../desktop/src/components/Onboarding.tsx)
- [`desktop/src/components/server-connect/ServerConnect.tsx`](../../../desktop/src/components/server-connect/ServerConnect.tsx)
- [`desktop/src/lib/server-connect.ts`](../../../desktop/src/lib/server-connect.ts)
- [`desktop/src/lib/preview.ts`](../../../desktop/src/lib/preview.ts)
- [`desktop/tests/onboarding-professional.mjs`](../../../desktop/tests/onboarding-professional.mjs)
- [`desktop/src/components/server-connect/ResetPasswordStep.tsx`](../../../desktop/src/components/server-connect/ResetPasswordStep.tsx)
