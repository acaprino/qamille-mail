<!-- Pagina generata da docs/ux-flows/agente: si cambia la definizione del flusso, non questo file. -->

# Impostazioni: collegarsi a un server di calcolo

| | |
|---|---|
| Categoria | Impostazioni |
| Pagina | Impostazioni › Calcolo |
| Id | `impostazioni-calcolo` |
| Riproduzione | `node docs/ux-flows/agente/run.mjs impostazioni-calcolo` |

Indicizzazione, ricerca per significato e trascrizione girano su un server Qamille. Una procedura guidata lo collega: si scrive l’indirizzo, Qamille lo verifica, si leggono le condizioni e si accede con il proprio account.

## Punto di partenza

L’anteprima appena aperta: Posta in arrivo, con i dati di esempio.

## Mappa del flusso

```mermaid
flowchart TD
  A[Impostazioni → «Calcolo»] -->|«Collegati a un server»| B[Indirizzo del server]
  B --> C{Verifica}
  C -->|non risponde / non è Qamille / versione incompatibile| B
  C -->|«Server Qamille trovato»| D[«Avanti»: «Prima di collegarti» → «Acconsento, continua»]
  D --> E[Accesso: utente e password]
  E -->|password sbagliata| E
  E -->|password temporanea| F[Nuova password]
  E -->|troppi dispositivi| G[Disattiva un dispositivo]
  E -->|ok| H[Collegato: calcolo sul server]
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

### 1. Apre Impostazioni → «Calcolo»

Lo stato attuale («Nessun server»), a che cosa serve il server e «Collegati a un server».

![Apre Impostazioni → «Calcolo»](../screenshot/impostazioni-calcolo/01-calcolo.png)

Per un agente:

```js
await settings(page, 'Calcolo');
await main(page).getByRole('button', { name: 'Collegati a un server' }).waitFor();
```

Comandi al backend: `search_suggestions`, `read_mail`, `mail_action`, `contacts_list`, `prefetch_mail`, `workspace_snapshot`, `list_mail`, `app_edition`, `server_llm_status`, `server_status`.

### 2. Preme «Collegati a un server» e scrive l’indirizzo

Qamille prova il server mentre si scrive e dice l’esito sotto il campo: «Server Qamille trovato».

![Preme «Collegati a un server» e scrive l’indirizzo](../screenshot/impostazioni-calcolo/02-indirizzo.png)

Per un agente:

```js
await main(page).getByRole('button', { name: 'Collegati a un server' }).click();
await page.getByLabel(/Indirizzo/).fill('https://calcolo.ufficio.it');
await page.getByText(/Server Qamille trovato/).waitFor();
```

Comandi al backend: `server_probe`.

### 3. Preme «Avanti»

«Prima di collegarti»: il testo dice che cosa verrà inviato al server (mail, allegati, audio delle riunioni) e che non viene conservato. Si prosegue con «Acconsento, continua».

![Preme «Avanti»](../screenshot/impostazioni-calcolo/03-consenso.png)

Per un agente:

```js
await page.getByRole('button', { name: 'Avanti', exact: true }).click();
```

## Varianti e casi limite

- Esiti della verifica: server non raggiungibile, non è un server Qamille, versione incompatibile.
- All’accesso: password sbagliata, password temporanea da cambiare, limite di dispositivi raggiunto (se ne disattiva uno).
- Per un server con un certificato della propria organizzazione si apre «Autorità di certificazione personalizzata», si incolla il «Certificato PEM della tua organizzazione» e si preme «Usa questo certificato».
- Da collegati la sezione mostra il server, i propri dispositivi («Disattiva»), «Cambia password», «Esci da questo dispositivo» ed «Elimina account».
- Nell’edizione Professional il server è già scelto e la sezione mostra l’abbonamento, il consumo del mese e i piani.

## Codice

- [`desktop/src/components/Settings.tsx`](../../../desktop/src/components/Settings.tsx)
- [`desktop/src/components/ComputeSettings.tsx`](../../../desktop/src/components/ComputeSettings.tsx)
- [`desktop/src/components/server-connect/ServerConnect.tsx`](../../../desktop/src/components/server-connect/ServerConnect.tsx)
- [`desktop/src/components/SubscriptionPanel.tsx`](../../../desktop/src/components/SubscriptionPanel.tsx)
- [`desktop/src/lib/server-connect.ts`](../../../desktop/src/lib/server-connect.ts)
- [`desktop/tests/server-connect.mjs`](../../../desktop/tests/server-connect.mjs)
- [`docs/server-sul-pc.md`](../../../docs/server-sul-pc.md)
