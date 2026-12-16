<!-- Pagina generata da docs/ux-flows/agente: si cambia la definizione del flusso, non questo file. -->

# Aprire le credenziali di un altro computer

| | |
|---|---|
| Categoria | Avvio e accesso |
| Pagina | Avvio |
| Id | `avvio-credenziali-altro-computer` |
| Riproduzione su una macchina autorizzata | `node docs/ux-flows/agente/run.mjs avvio-credenziali-altro-computer` |

Le credenziali degli account sono protette da Windows per l’utente che le ha salvate. Una cartella di Qamille copiata da un altro utente o computer si apre con la frase di trasferimento scelta là; la posta e le impostazioni ci sono già.

## Punto di partenza

L’anteprima aperta su una cartella dati che viene da un altro computer, con una frase di trasferimento.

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
const init = () => {
      window.__previewVault = { state: 'locked', transfer: true, passphrase: 'frase di prova lunga' };
    };
const initArg = undefined;
await prepare(page, process.env.QAMILLE_PREVIEW_URL || 'http://127.0.0.1:1420', '2026-11-03T09:30:00+01:00', init, initArg, true);
const connection = (page) => page.getByRole('region', { name: 'Collegamento al server' });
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

Per un agente

```js
await (async (page) => {
          await page.getByRole('dialog', { name: 'Credenziali di un altro computer' }).waitFor();
          await page.getByRole('button', { name: 'Apri le credenziali', disabled: true }).waitFor();
        })(page);
await finish(page, false, 300);
```

### 2. Scrive la frase di trasferimento

«Apri le credenziali» si accende.

![Scrive la frase di trasferimento](../screenshot/avvio-credenziali-altro-computer/02-frase.png)

Per un agente

```js
await (async (page) => {
          await page.getByRole('dialog', { name: 'Credenziali di un altro computer' }).getByLabel('Frase di trasferimento').fill('frase di prova lunga');
          await page.getByRole('button', { name: 'Apri le credenziali', disabled: false }).waitFor();
        })(page);
await finish(page, false, 300);
```

### 3. Preme «Apri le credenziali»

La finestra si chiude e un avviso conferma: «Credenziali aperte: ora le protegge Windows per questo utente.»

![Preme «Apri le credenziali»](../screenshot/avvio-credenziali-altro-computer/03-aperte.png)

Per un agente

```js
await (async (page) => {
          await page.getByRole('dialog', { name: 'Credenziali di un altro computer' }).getByRole('button', { name: 'Apri le credenziali' }).click();
          await page.getByText('Credenziali aperte: ora le protegge Windows per questo utente.', { exact: true }).waitFor();
        })(page);
await finish(page, false, 300);
```

Alla fine del flusso chiudi il contesto con `await context.close()`.

## Varianti e casi limite

- Con le credenziali di un altro computer e `transfer: false` il titolo resta «Credenziali di un altro computer». Al posto della frase c’è «Accedi di nuovo agli account». Si può anche scegliere «Più tardi».
- Chiave danneggiata (`state: 'damaged'`): la finestra «Le credenziali non si aprono» lo dice e offre «Accedi di nuovo agli account». Windows che non riesce ad aprirla o file che ora non si leggono (`'unavailable'`, `'storage'`): la finestra dice quale caso è e offre «Riprova»; con `'unavailable'`, se riprovare non basta, compare anche «Accedi di nuovo agli account».
- «Più tardi» chiude la finestra: le credenziali si aprono poi da Impostazioni → Account.
- La frase di trasferimento si sceglie in Impostazioni → Account, sul computer di partenza ([Account di posta](impostazioni-account.md)).

## Codice

- [`desktop/src/components/VaultNotice.tsx`](../../../desktop/src/components/VaultNotice.tsx)
- [`desktop/src/components/VaultUnlock.tsx`](../../../desktop/src/components/VaultUnlock.tsx)
- [`desktop/src/components/VaultSettings.tsx`](../../../desktop/src/components/VaultSettings.tsx)
- [`desktop/src/lib/vault.ts`](../../../desktop/src/lib/vault.ts)
- [`desktop/src/lib/preview-vault.ts`](../../../desktop/src/lib/preview-vault.ts)
