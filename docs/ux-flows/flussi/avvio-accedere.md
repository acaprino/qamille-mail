<!-- Pagina generata da docs/ux-flows/agente: si cambia la definizione del flusso, non questo file. -->

# Accedere a Qamille Professional

| | |
|---|---|
| Categoria | Avvio e accesso |
| Pagina | Accesso |
| Id | `avvio-accedere` |
| Riproduzione | `node docs/ux-flows/agente/run.mjs avvio-accedere` |

L’edizione Professional chiede un account a ogni avvio senza sessione e dopo l’uscita: senza accedere non si entra nella posta. L’edizione da ospitare in proprio non ha questa schermata.

## Punto di partenza

L’anteprima aperta come edizione Professional senza una sessione: la schermata «Accedi a Qamille» al posto della posta.

Prima che l’app parta, l’agente prepara l’anteprima (`page.addInitScript`):

```js
(server) => {
  window.__previewServer = server;
}
```

con argomento `{"edition":"professional","signup":true,"password_reset":true,"google":true}`.

## Mappa del flusso

```mermaid
flowchart TD
  A[Avvio senza sessione] --> B[«Accedi a Qamille»: «Il server è pronto.»]
  B -->|«Accedi»| C[«Prima di collegarti»: il consenso]
  C -->|«Annulla»| B
  C -->|«Acconsento, continua»| D[Username o email, password]
  D -->|«Accedi»| E{Il server risponde}
  E -->|credenziali giuste| F[Posta in arrivo]
  E -->|credenziali sbagliate| G[«Username, email o password non corretti.»]
  G --> D
  D -->|«Continua con Google»| H[Accesso nel browser]
  D -->|«Password dimenticata?»| I[Password dimenticata]
  D -->|«Crea account»| L[Crea il tuo account]
```

## Passi

I passi usano questi aiuti, da definire una volta:

```js
const connection = (page) => page.getByRole('region', { name: 'Collegamento al server' });
```

### 1. Apre Qamille Professional

La finestra mostra solo «Accedi a Qamille». Qamille prova il server da sé: «Il server è pronto.», con «Accedi» e «Crea account».

![Apre Qamille Professional](../screenshot/avvio-accedere/01-schermata.png)

Per un agente:

```js
await page.getByRole('heading', { name: 'Accedi a Qamille', level: 1 }).waitFor();
await page.getByText('Il server è pronto.').waitFor();
```

Comandi al backend: `vault_status`, `app_edition`, `server_startup_check`, `server_status`, `workspace_snapshot`, `server_probe`.

### 2. Preme «Accedi»

«Prima di collegarti» dice che cosa andrà al server per il calcolo. «Annulla» torna alla schermata, mai nell’app.

![Preme «Accedi»](../screenshot/avvio-accedere/02-consenso.png)

Per un agente:

```js
await page.getByRole('button', { name: 'Accedi', exact: true }).click();
await connection(page).getByRole('heading', { name: 'Prima di collegarti' }).waitFor();
```

Comandi al backend: `server_probe`.

### 3. Preme «Acconsento, continua»

Il modulo: «Continua con Google» se il server lo offre, username o email, password, il nome di questo computer. «Accedi» resta spento finché uno dei due campi è vuoto.

![Preme «Acconsento, continua»](../screenshot/avvio-accedere/03-modulo.png)

Per un agente:

```js
await connection(page).getByRole('button', { name: 'Acconsento, continua', exact: true }).click();
await connection(page).getByLabel('Username o email').waitFor();
```

Comandi al backend: `server_record_consent`.

### 4. Scrive username e password

«Accedi» si accende.

![Scrive username e password](../screenshot/avvio-accedere/04-modulo-compilato.png)

Per un agente:

```js
await connection(page).getByLabel('Username o email').fill('mario');
await connection(page).getByLabel('Password', { exact: true }).fill('una password lunga');
```

### 5. Preme «Accedi»

La schermata lascia il posto alla posta: La schermata lascia il posto alla posta: Posta in arrivo, con le cartelle e aperto il primo messaggio da leggere.

![Preme «Accedi»](../screenshot/avvio-accedere/05-posta.png)

Per un agente:

```js
await connection(page).getByRole('button', { name: 'Accedi', exact: true }).click();
await page.getByRole('heading', { name: 'Posta in arrivo', level: 1 }).waitFor();
```

Comandi al backend: `server_connect`, `server_finish_onboarding`, `app_edition`, `compute_forget_pending_ca`, `server_cancel_browser_sign_in`, `server_startup_check`, `server_status`, `workspace_snapshot`, `list_mail`, `legacy_local_status`, `activity_available`, `activity_recent`, `activity_unseen_errors`, `search_suggestions`, `read_mail`, `mail_action`, `contacts_list`, `prefetch_mail`.

## Varianti e casi limite

- Credenziali sbagliate (`login: 'wrong'` nel gancio): sotto il modulo «Errore: Username, email o password non corretti.», i campi restano compilati.
- Con una sessione già salvata (`connected: true`) l’avvio va dritto alla posta.
- «Cambia» accanto a «Questo computer» rinomina il dispositivo che il server vedrà.
- Il pulsante di Google c’è solo se il server lo offre (`google: true`): si chiama «Continua con Google» se il server accetta anche registrazioni con Google (nel gancio `google` e `signup` insieme), altrimenti «Accedi con Google»; apre l’accesso nel browser del sistema.
- Per uscire: Impostazioni → Calcolo → «Esci da questo dispositivo»; l’app torna a questa schermata ([Impostazioni: calcolo](impostazioni-calcolo.md)).
- Il server non risponde: vedi [Il server non risponde](avvio-server-non-risponde.md).

## Nell’app installata

L’anteprima nel browser non mostra tutto ciò che fa l’app su Windows:

- Nell’app la finestra non ha cornice: la schermata porta la barra del titolo con i comandi della finestra.

## Codice

- [`desktop/src/components/Onboarding.tsx`](../../../desktop/src/components/Onboarding.tsx)
- [`desktop/src/components/server-connect/ServerConnect.tsx`](../../../desktop/src/components/server-connect/ServerConnect.tsx)
- [`desktop/src/lib/server-connect.ts`](../../../desktop/src/lib/server-connect.ts)
- [`desktop/src/lib/preview.ts`](../../../desktop/src/lib/preview.ts)
- [`desktop/tests/onboarding-professional.mjs`](../../../desktop/tests/onboarding-professional.mjs)
