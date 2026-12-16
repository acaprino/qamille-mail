<!-- Pagina generata da docs/ux-flows/agente: si cambia la definizione del flusso, non questo file. -->

# Impostazioni: collegare un account di posta

| | |
|---|---|
| Categoria | Impostazioni |
| Pagina | Impostazioni › Account |
| Id | `impostazioni-account` |
| Riproduzione | `node docs/ux-flows/agente/run.mjs impostazioni-account` |

La sezione «Account» elenca le caselle collegate e collega quelle nuove. La via normale è «Accedi con Google», che passa dal browser; in alternativa una password per le app. In fondo, la frase di trasferimento che permette di portare le credenziali su un altro computer.

## Punto di partenza

L’anteprima appena aperta: Posta in arrivo, con i dati di esempio.

## Mappa del flusso

```mermaid
flowchart TD
  A[Impostazioni → «Account»] --> B[Elenco «Account collegati»]
  A -->|«Accedi con Google»| C[Browser: consenso di Google]
  C -->|consenso dato| D[«Account Google collegato», prima sincronizzazione]
  C -->|annullato o scaduto| A
  A -->|«Come attivare l’accesso Google»| E[Guida passo per passo]
  A -->|«Usa una password per le app di Google»| F[Indirizzo e password per le app → «Collega account»]
  A -->|«Opzioni sviluppatore»| G[ID client e client secret propri]
  A -->|«Imposta una frase di trasferimento»| H[Nuova frase, ripetuta → «Salva la frase»]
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

### 1. Apre Impostazioni → «Account»

Le caselle collegate (nell’anteprima sono due, di esempio), la sincronizzazione delle caselle tra computer, «Accedi con Google» e, in fondo, «Credenziali».

![Apre Impostazioni → «Account»](../screenshot/impostazioni-account/01-account.png)

Per un agente:

```js
await settings(page, 'Account');
await main(page).getByRole('list', { name: 'Account collegati' }).waitFor();
```

Comandi al backend: `read_mail`, `prefetch_mail`, `mail_action`, `contacts_list`, `workspace_snapshot`, `app_edition`, `server_llm_status`, `sync_status`, `vault_status`.

### 2. Apre «Come attivare l’accesso Google»

Una finestra spiega i passi da fare una volta sola nella console di Google (circa 15 minuti), con i collegamenti alle pagine giuste; «Inserisci credenziali» porta alle opzioni sviluppatore.

![Apre «Come attivare l’accesso Google»](../screenshot/impostazioni-account/02-guida-google.png)

Per un agente:

```js
await main(page).getByRole('button', { name: /Come attivare l.accesso Google/ }).click();
```

### 3. Apre «Usa una password per le app di Google»

Il modulo alternativo: indirizzo, password per le app e «Collega account».

![Apre «Usa una password per le app di Google»](../screenshot/impostazioni-account/03-password-per-le-app.png)

Per un agente:

```js
await page.keyboard.press('Escape');
await main(page).getByRole('button', { name: 'Usa una password per le app di Google' }).click();
await main(page).getByRole('button', { name: 'Collega account' }).scrollIntoViewIfNeeded();
```

### 4. Scorre fino a «Credenziali» e preme «Imposta una frase di trasferimento»

Due campi per la frase e la sua ripetizione, «Salva la frase» e «Annulla».

![Scorre fino a «Credenziali» e preme «Imposta una frase di trasferimento»](../screenshot/impostazioni-account/04-frase-di-trasferimento.png)

Per un agente:

```js
await main(page).getByRole('button', { name: 'Imposta una frase di trasferimento' }).click();
await main(page).getByRole('button', { name: 'Salva la frase' }).scrollIntoViewIfNeeded();
```

## Varianti e casi limite

- «Accedi con Google» mostra l’avanzamento («Mostra avanzamento accesso») mentre aspetta il browser; al ritorno un avviso dice «Account Google collegato».
- Senza account la Posta mostra «Collega un account», che porta qui.
- Con un server Qamille collegato, «Sincronizza le caselle tra i miei computer» porta le stesse caselle sugli altri computer; una casella rimossa altrove chiede «Rimuovi anche qui» o «Tienila solo qui».
- Un accesso revocato da Google lo dice sulla casella: «Accesso revocato: ricollega la casella con Google».
- Rimuovere una casella con bozze aperte chiede prima di controllarle («Controlla le bozze»).

## Nell’app installata

L’anteprima nel browser non mostra tutto ciò che fa l’app su Windows:

- «Accedi con Google» apre il browser di sistema e aspetta il ritorno: nell’anteprima non si può completare.

## Codice

- [`desktop/src/components/Settings.tsx`](../../../desktop/src/components/Settings.tsx)
- [`desktop/src/components/GoogleSignInDialog.tsx`](../../../desktop/src/components/GoogleSignInDialog.tsx)
- [`desktop/src/components/GoogleSetupGuide.tsx`](../../../desktop/src/components/GoogleSetupGuide.tsx)
- [`desktop/src/components/MailboxSync.tsx`](../../../desktop/src/components/MailboxSync.tsx)
- [`desktop/src/components/VaultSettings.tsx`](../../../desktop/src/components/VaultSettings.tsx)
- [`docs/oauth-google.md`](../../../docs/oauth-google.md)
