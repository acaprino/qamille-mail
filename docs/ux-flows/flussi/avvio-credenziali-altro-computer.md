<!-- Pagina generata da docs/ux-flows/agente: si cambia la definizione del flusso, non questo file. -->

# Aprire le credenziali di un altro computer

| | |
|---|---|
| Categoria | Avvio e accesso |
| Pagina | Avvio |
| Id | `avvio-credenziali-altro-computer` |
| Riproduzione | `node docs/ux-flows/agente/run.mjs avvio-credenziali-altro-computer` |

Le credenziali degli account sono protette da Windows per l’utente che le ha salvate. Una cartella di Qamille copiata da un altro utente o computer si apre con la frase di trasferimento scelta là; la posta e le impostazioni ci sono già.

## Punto di partenza

L’anteprima aperta su una cartella dati che viene da un altro computer, con una frase di trasferimento.

Prima che l’app parta, l’agente prepara l’anteprima (`page.addInitScript`):

```js
() => {
      window.__previewVault = { state: 'locked', transfer: true, passphrase: 'frase di prova lunga' };
    }
```

## Mappa del flusso

```mermaid
flowchart TD
  A[Avvio su una cartella di un altro computer] --> B[«Credenziali di un altro computer»]
  B -->|frase giusta, «Apri le credenziali»| C[Credenziali aperte: ora le protegge Windows per questo utente]
  B -->|frase sbagliata| B
  B -->|«Non la ricordo: accedi di nuovo»| D[Conferma: le credenziali vecchie vanno da parte, si rifà l’accesso agli account]
  B -->|«Più tardi»| E[Posta leggibile, sincronizzazione e invio fermi]
```

## Passi

### 1. Apre Qamille sulla cartella portata dall’altro computer

Sopra la posta, la finestra «Credenziali di un altro computer» chiede la frase di trasferimento. «Apri le credenziali» è spento finché il campo è vuoto.

![Apre Qamille sulla cartella portata dall’altro computer](../screenshot/avvio-credenziali-altro-computer/01-finestra.png)

Per un agente:

```js
await page.getByRole('dialog', { name: 'Credenziali di un altro computer' }).waitFor();
```

Comandi al backend: `search_suggestions`, `read_mail`, `prefetch_mail`, `mail_action`, `contacts_list`, `workspace_snapshot`, `list_mail`.

### 2. Scrive la frase di trasferimento

«Apri le credenziali» si accende.

![Scrive la frase di trasferimento](../screenshot/avvio-credenziali-altro-computer/02-frase.png)

Per un agente:

```js
await page.getByRole('dialog', { name: 'Credenziali di un altro computer' }).getByLabel('Frase di trasferimento').fill('frase di prova lunga');
```

### 3. Preme «Apri le credenziali»

La finestra si chiude e un avviso conferma: «Credenziali aperte: ora le protegge Windows per questo utente.»

![Preme «Apri le credenziali»](../screenshot/avvio-credenziali-altro-computer/03-aperte.png)

Per un agente:

```js
await page.getByRole('dialog', { name: 'Credenziali di un altro computer' }).getByRole('button', { name: 'Apri le credenziali' }).click();
await page.getByText('Credenziali aperte').first().waitFor();
```

Comandi al backend: `vault_unlock`, `workspace_snapshot`, `prefetch_mail`.

## Varianti e casi limite

- Senza frase di trasferimento (`transfer: false`) la finestra si chiama «Le credenziali non si aprono» e offre solo «Accedi di nuovo agli account».
- Chiave danneggiata (`state: 'damaged'`): la finestra «Le credenziali non si aprono» lo dice e offre «Accedi di nuovo agli account». Windows che non riesce ad aprirla o file che ora non si leggono (`'unavailable'`, `'storage'`): la finestra dice quale caso è e offre «Riprova»; con `'unavailable'`, se riprovare non basta, compare anche «Accedi di nuovo agli account».
- «Più tardi» chiude la finestra: le credenziali si aprono poi da Impostazioni → Account.
- La frase di trasferimento si sceglie in Impostazioni → Account, sul computer di partenza ([Account di posta](impostazioni-account.md)).

## Codice

- [`desktop/src/components/VaultNotice.tsx`](../../../desktop/src/components/VaultNotice.tsx)
- [`desktop/src/components/VaultUnlock.tsx`](../../../desktop/src/components/VaultUnlock.tsx)
- [`desktop/src/components/VaultSettings.tsx`](../../../desktop/src/components/VaultSettings.tsx)
- [`desktop/src/lib/vault.ts`](../../../desktop/src/lib/vault.ts)
- [`desktop/src/lib/preview-vault.ts`](../../../desktop/src/lib/preview-vault.ts)
