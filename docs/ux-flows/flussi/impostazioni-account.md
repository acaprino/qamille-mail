<!-- Pagina generata da docs/ux-flows/agente: si cambia la definizione del flusso, non questo file. -->

# Impostazioni: collegare un account di posta

| | |
|---|---|
| Categoria | Impostazioni |
| Pagina | Impostazioni › Account |
| Id | `impostazioni-account` |
| Riproduzione su una macchina autorizzata | `node docs/ux-flows/agente/run.mjs impostazioni-account` |

La sezione «Account» elenca le caselle collegate; sotto, «Aggiungi account» chiede il tipo di quella nuova: Google, che passa dal browser, una casella PEC o una password per le app. In fondo, in «Credenziali», la frase di trasferimento che permette di portare le credenziali su un altro computer.

## Punto di partenza

L’anteprima appena aperta: Posta in arrivo, con i dati di esempio.

Con Chromium già aperto come `browser` ([guida](../riprodurre.md)), esegui questi blocchi in ordine nello stesso modulo. Ogni passo usa lo stato lasciato dal precedente.

```js
const context = await browser.newContext({
  "viewport": {
    "width": 1280,
    "height": 800
  },
  "deviceScaleFactor": 1,
  "locale": "it-IT",
  "timezoneId": "Europe/Rome",
  "colorScheme": "light",
  "reducedMotion": "reduce"
});
const page = await context.newPage();
const prepare = async function prepare(page, url, start, init, initArg, ready) {
  page.setDefaultTimeout(8000);
  await page.clock.install({ time: new Date(start) });
  if (init) await page.addInitScript(init, initArg);
  const response = await page.goto(url);
  if (!response?.ok()) throw new Error('Preview HTTP ' + response?.status());
  if (ready) {
    await page.locator('.app-shell').waitFor({ timeout: 20000 });
    await page.locator('.message-title').filter({ hasText: 'Q4 proposal' }).waitFor({ timeout: 20000 });
  }
  await page.waitForFunction(() => Array.isArray(window.__previewCalls));
};
const finish = async function finish(page, keepPointer, settle) {
  if (!keepPointer) await page.mouse.move(0, 0);
  if (settle) await page.waitForTimeout(settle);
};
const init = undefined;
const initArg = undefined;
await prepare(page, process.env.QAMILLE_PREVIEW_URL || 'http://127.0.0.1:1420', '2026-11-03T09:30:00+01:00', init, initArg, true);
const sidebar = (page) => page.locator('[data-slot="sidebar"]');
const settings = async (page, section) => {
  await sidebar(page).getByRole('button', { name: 'Impostazioni' }).click();
  await page.getByRole('heading', { name: 'Impostazioni', level: 1 }).waitFor();
  if (section) await sidebar(page).getByRole('button', { name: section, exact: true }).click();
};
const main = (page) => page.getByRole('main', { name: 'Impostazioni' });
```

## Mappa del flusso

```mermaid
flowchart TD
  A[Impostazioni → «Account»] --> B[Elenco «Account configurati»]
  A -->|«Aggiungi account»| T[Che tipo di casella?]
  T -->|«Google»| C[Browser: consenso di Google]
  C -->|consenso dato| D[«Account Google collegato», prima sincronizzazione]
  C -->|annullato o scaduto| A
  T -->|«Posta certificata (PEC)»| P[Gestore, indirizzo e password → «Collega la casella PEC»]
  T -->|«Come attivare l’accesso Google»| E[Guida passo per passo]
  T -->|«Password per le app di Google»| F[Indirizzo e password per le app → «Collega account»]
  A -->|«Opzioni sviluppatore»| G[ID client e client secret propri]
  A -->|«Credenziali» → «Imposta una frase di trasferimento»| H[Nuova frase, ripetuta → «Salva la frase»]
```

## Passi

### 1. Apre Impostazioni → «Account»

«Account configurati» elenca due caselle di esempio, con «Aggiungi account» sotto. «Credenziali» e «Opzioni sviluppatore» sono in fondo, chiuse.

![Apre Impostazioni → «Account»](../screenshot/impostazioni-account/01-account.png)

Per un agente

```js
await (async (page) => {
          await settings(page, 'Account');
          const accounts = main(page).getByRole('list', { name: 'Account configurati' });
          await accounts.waitFor();
          if (await accounts.getByText('Esempio', { exact: true }).count() !== 2) throw new Error('Stato degli account di esempio errato');
        })(page);
await finish(page, false, 600);
```

### 2. Preme «Aggiungi account» e apre «Come attivare l’accesso Google»

Una finestra spiega i passi da fare una volta sola nella console di Google (circa 15 minuti), con i collegamenti alle pagine giuste; «Inserisci credenziali» porta alle opzioni sviluppatore.

![Preme «Aggiungi account» e apre «Come attivare l’accesso Google»](../screenshot/impostazioni-account/02-guida-google.png)

Per un agente

```js
await (async (page) => {
          await main(page).getByRole('button', { name: 'Aggiungi account' }).click();
          await page.getByRole('button', { name: /Come attivare l.accesso Google/ }).click();
        })(page);
await finish(page, false, 600);
```

### 3. Chiude la guida con Esc, preme di nuovo «Aggiungi account» e sceglie «Password per le app di Google»

La stessa finestra con ciò che serve a quel tipo: indirizzo, password per le app, «Indietro» e «Collega account».

![Chiude la guida con Esc, preme di nuovo «Aggiungi account» e sceglie «Password per le app di Google»](../screenshot/impostazioni-account/03-password-per-le-app.png)

Per un agente

```js
await (async (page) => {
          await page.keyboard.press('Escape');
          await main(page).getByRole('button', { name: 'Aggiungi account' }).click();
          await page.getByRole('dialog').getByRole('button', { name: /^Password per le app di Google/ }).click();
          await page.getByRole('button', { name: 'Collega account' }).waitFor();
        })(page);
await finish(page, false, 500);
```

### 4. Chiude la finestra, apre «Credenziali» e preme «Imposta una frase di trasferimento»

Due campi per la frase e la sua ripetizione, «Salva la frase» e «Annulla».

![Chiude la finestra, apre «Credenziali» e preme «Imposta una frase di trasferimento»](../screenshot/impostazioni-account/04-frase-di-trasferimento.png)

Per un agente

```js
await (async (page) => {
          await page.keyboard.press('Escape');
          await main(page).getByRole('button', { name: 'Credenziali' }).click();
          await main(page).getByRole('button', { name: 'Imposta una frase di trasferimento' }).click();
          await main(page).getByRole('button', { name: 'Salva la frase' }).scrollIntoViewIfNeeded();
        })(page);
await finish(page, false, 500);
```

Alla fine del flusso chiudi il contesto con `await context.close()`.

## Varianti e casi limite

- Mentre aspetta il browser, l’accesso con Google mostra l’avanzamento («Mostra avanzamento accesso»); al ritorno un avviso dice «Account Google collegato».
- Senza account la Posta mostra «Collega un account», che porta qui.
- Una casella senza credenziali o con accesso scaduto mostra «Ricollega». Premilo e verifica che la pagina Google proponga l’indirizzo della riga anche dopo «Riprova»; per una casella con una password per le app si apre invece la finestra che chiede quella nuova. Un errore di rete da solo indica «Sincronizzazione incompleta».
- Con un server Qamille collegato, «Sincronizza le caselle tra i miei computer» porta le stesse caselle sugli altri computer; una casella rimossa altrove chiede «Rimuovi anche qui» o «Tienila solo qui».
- [Rimuovere la casella](impostazioni-rimuovere-account.md) elimina la posta scaricata, le azioni annullabili e le bozze locali, comprese quelle programmate. Annulla gli invii in attesa. «Controlla le bozze» compare se ci sono bozze interessate ed è facoltativo. Salva altrove quelle da conservare.

## Nell’app installata

L’anteprima nel browser non mostra tutto ciò che fa l’app su Windows:

- Scegliere «Google» apre il browser di sistema e aspetta il ritorno: nell’anteprima non si può completare.

## Codice

- [`desktop/src/components/Settings.tsx`](../../../desktop/src/components/Settings.tsx)
- [`desktop/src/components/AccountsSettings.tsx`](../../../desktop/src/components/AccountsSettings.tsx)
- [`desktop/src/components/AddAccount.tsx`](../../../desktop/src/components/AddAccount.tsx)
- [`desktop/src/components/GoogleSignInDialog.tsx`](../../../desktop/src/components/GoogleSignInDialog.tsx)
- [`desktop/src/components/GoogleSetupGuide.tsx`](../../../desktop/src/components/GoogleSetupGuide.tsx)
- [`desktop/src/components/MailboxSync.tsx`](../../../desktop/src/components/MailboxSync.tsx)
- [`desktop/src/components/VaultSettings.tsx`](../../../desktop/src/components/VaultSettings.tsx)
- [`desktop/tests/google-sign-in.mjs`](../../../desktop/tests/google-sign-in.mjs)
- [`desktop/tests/mail-sync-feedback-native.mjs`](../../../desktop/tests/mail-sync-feedback-native.mjs)
- [`docs/oauth-google.md`](../../../docs/oauth-google.md)
