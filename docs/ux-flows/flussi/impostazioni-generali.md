<!-- Pagina generata da docs/ux-flows/agente: si cambia la definizione del flusso, non questo file. -->

# Impostazioni generali: nome, lingua, posta e interfaccia

| | |
|---|---|
| Categoria | Impostazioni |
| Pagina | Impostazioni › Generali |
| Id | `impostazioni-generali` |
| Riproduzione su una macchina autorizzata | `node docs/ux-flows/agente/run.mjs impostazioni-generali` |

Le Impostazioni hanno le loro sezioni nella barra laterale, al posto delle cartelle. «Generali» raccoglie identità e lingua, posta e interfaccia e, nell’app installata, le opzioni di Windows. Per il nome serve «Salva modifiche». Se cambi pagina prima di salvare, Qamille chiede «Vuoi salvare le modifiche?». Alcune preferenze hanno effetto immediato.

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
const sidebar = (page) => page.getByRole('navigation', { name: 'Barra laterale' });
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
  A[Barra laterale → «Impostazioni»] --> B[Sezione «Generali»]
  B -->|cambia «Il tuo nome»| C[«Salva modifiche» acceso]
  C -->|«Salva modifiche»| D[«Impostazioni salvate»]
  C -->|«Annulla modifiche»| B
  C -->|va in un’altra pagina| E{«Vuoi salvare le modifiche?»}
  E -->|«Salva»| D
  E -->|«Annulla modifiche»| F[La pagina scelta, modifiche perse]
  E -->|«Continua a modificare»| C
  B -->|Lingua, Aspetto, Scorciatoie a un tasto| G[Si applicano subito]
```

## Passi

### 1. Fa clic su «Impostazioni» in fondo alla barra laterale

La barra laterale mostra le sezioni in quattro gruppi (Generale, Posta, Intelligenza, Moduli). Si apre «Generali»: «Identità e lingua» e «Posta e interfaccia». «Salva modifiche» è spento.

_Immagine da aggiornare alla prossima acquisizione._

Per un agente

```js
await (async (page) => {
          await settings(page);
          await main(page).getByRole('group', { name: 'Identità e lingua' }).waitFor();
          await main(page).getByRole('button', { name: 'Salva modifiche', disabled: true }).waitFor();
        })(page);
await finish(page, false, 600);
```

### 2. Cambia «Il tuo nome»

«Salva modifiche» si accende. Accanto compaiono «Modifiche non salvate» e «Annulla modifiche».

_Immagine da aggiornare alla prossima acquisizione._

Per un agente

```js
await (async (page) => {
          await main(page).getByRole('textbox', { name: 'Il tuo nome' }).fill('Alex Conti');
          await main(page).getByRole('button', { name: 'Salva modifiche', disabled: false }).waitFor();
          await main(page).getByRole('button', { name: 'Annulla modifiche' }).waitFor();
        })(page);
await finish(page, false, 300);
```

### 3. Fa clic su «Posta» nella barra del titolo senza salvare

La finestra «Vuoi salvare le modifiche?» offre tre scelte: «Annulla modifiche», «Continua a modificare» e «Salva».

_Immagine da aggiornare alla prossima acquisizione._

Per un agente

```js
await (async (page) => {
          await page.getByRole('navigation', { name: 'Navigazione principale' }).getByRole('button', { name: 'Posta' }).click();
          await page.getByRole('dialog', { name: 'Vuoi salvare le modifiche?' }).waitFor();
        })(page);
await finish(page, false, 300);
```

### 4. Preme «Salva»

Le impostazioni vengono salvate, un avviso lo conferma e si arriva alla pagina scelta.

![Preme «Salva»](../screenshot/impostazioni-generali/04-salvate.png)

Per un agente

```js
await (async (page) => {
          await page.getByRole('dialog', { name: 'Vuoi salvare le modifiche?' }).getByRole('button', { name: 'Salva', exact: true }).click();
          await page.getByRole('heading', { name: 'Posta in arrivo', level: 1 }).waitFor();
        })(page);
await finish(page, false, 700);
```

### 5. Torna in Impostazioni e apre «Tempo per annullare»

Puoi scegliere 5, 10, 15, 20 o 30 secondi. Il testo avverte che «Esci» interrompe il conto alla rovescia e tenta subito l’invio.

_Immagine da aggiornare alla prossima acquisizione._

Per un agente

```js
await (async (page) => {
          await page.clock.fastForward(11000);
          await settings(page);
          await main(page).getByRole('combobox', { name: 'Tempo per annullare' }).click();
          await page.getByRole('option', { name: '10 secondi', exact: true }).waitFor();
        })(page);
await finish(page, false, 300);
```

Alla fine del flusso chiudi il contesto con `await context.close()`.

## Varianti e casi limite

- Menu utente in fondo alla barra laterale → «Impostazioni», o palette dei comandi → «Impostazioni».
- «Lingua», «Aspetto» e «Scorciatoie a un tasto» si applicano subito, senza «Salva modifiche».
- «Fuso orario» apre una ricerca per città o fuso; «Formato regionale» decide come si scrivono date e numeri.
- «Aspetto»: Automatico (come Windows), Chiaro, Scuro. Il pulsante «Attiva o disattiva l’aspetto scuro» nella barra del titolo passa da chiaro a scuro e viceversa.
- Se la X nasconde la finestra, le modifiche restano in sospeso. Prima di uscire salva il modulo. «Esci» tenta subito anche gli invii in coda.

## Nell’app installata

L’anteprima nel browser non mostra tutto ciò che fa l’app su Windows:

- Nell’app installata «Generali» ha anche: «Chiudendo la finestra, Qamille resta nell’area di notifica», «Avvia Qamille all’accesso a Windows», le «Notifiche di Windows» (posta nuova, invii programmati non riusciti, accessi da rinnovare) e «Link mailto degli altri programmi».

## Codice

- [`desktop/src/components/Settings.tsx`](../../../desktop/src/components/Settings.tsx)
- [`desktop/src/components/UnsavedDialog.tsx`](../../../desktop/src/components/UnsavedDialog.tsx)
- [`desktop/src/components/DesktopSettings.tsx`](../../../desktop/src/components/DesktopSettings.tsx)
- [`desktop/src/components/NotificationSettings.tsx`](../../../desktop/src/components/NotificationSettings.tsx)
- [`desktop/src/components/MailtoSettings.tsx`](../../../desktop/src/components/MailtoSettings.tsx)
- [`desktop/src/lib/regional.ts`](../../../desktop/src/lib/regional.ts)
