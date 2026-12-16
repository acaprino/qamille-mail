<!-- Pagina generata da docs/ux-flows/agente: si cambia la definizione del flusso, non questo file. -->

# La barra laterale: account, cartelle, menu dell’utente

| | |
|---|---|
| Categoria | Finestra e navigazione |
| Pagina | Finestra |
| Id | `finestra-barra-laterale` |
| Riproduzione | `node docs/ux-flows/agente/run.mjs finestra-barra-laterale` |

La barra laterale della posta sceglie di quale account si vede la posta, porta alle cartelle e alle etichette e, in fondo, ad attività, impostazioni e al menu dell’utente. Compressa lascia solo le icone.

## Punto di partenza

L’anteprima appena aperta: Posta in arrivo, con i dati di esempio.

## Mappa del flusso

```mermaid
flowchart TD
  A[Barra laterale] -->|«Account»| B[Tutti gli account / un account]
  B -->|sceglie un account| C[Elenco solo di quell’account, «Seleziona un messaggio»]
  A -->|«Comprimi la barra laterale»| D[Solo icone]
  D -->|«Espandi la barra laterale»| A
  A -->|nome dell’utente in fondo| E[Menu: Impostazioni, Cronologia delle attività]
```

## Passi

I passi usano questi aiuti, da definire una volta:

```js
const sidebar = (page) => page.getByRole('navigation', { name: 'Barra laterale' });
```

### 1. Apre «Account» in cima alla barra laterale

L’elenco: «Tutti gli account» e ogni account con il suo indirizzo.

![Apre «Account» in cima alla barra laterale](../screenshot/finestra-barra-laterale/01-account.png)

Per un agente:

```js
await page.getByRole('combobox', { name: 'Account' }).click();
await page.getByRole('option', { name: /^Work/ }).waitFor();
```

Comandi al backend: `search_suggestions`, `read_mail`, `mail_action`, `contacts_list`, `prefetch_mail`, `workspace_snapshot`, `list_mail`.

### 2. Sceglie «Work»

L’elenco mostra solo la posta di Work («2 da leggere») e il pannello di lettura aspetta un messaggio. I numeri accanto alle cartelle, nell’anteprima, restano quelli di tutti gli account.

![Sceglie «Work»](../screenshot/finestra-barra-laterale/02-un-account.png)

Per un agente:

```js
await page.getByRole('option', { name: /^Work/ }).click();
await page.getByRole('combobox', { name: 'Account' }).filter({ hasText: 'Work' }).waitFor();
```

Comandi al backend: `list_mail`, `prefetch_mail`.

### 3. Preme «Comprimi la barra laterale»

La barra si riduce a una colonna di icone; l’elenco e il pannello di lettura prendono lo spazio. Il nome di ogni icona appare passandoci sopra.

![Preme «Comprimi la barra laterale»](../screenshot/finestra-barra-laterale/03-compressa.png)

Per un agente:

```js
await page.getByRole('button', { name: 'Comprimi la barra laterale' }).click();
await page.getByRole('button', { name: 'Espandi la barra laterale' }).waitFor();
```

### 4. La espande di nuovo e apre «Etichette»

Sotto le cartelle si aprono le etichette, ognuna con il suo colore: un clic mostra i messaggi che la portano.

![La espande di nuovo e apre «Etichette»](../screenshot/finestra-barra-laterale/04-etichette.png)

Per un agente:

```js
await page.getByRole('button', { name: 'Espandi la barra laterale' }).click();
await sidebar(page).getByRole('button', { name: 'Etichette' }).click();
await sidebar(page).getByRole('button', { name: 'Projects' }).waitFor();
```

### 5. Preme il proprio nome in fondo alla barra

Il menu dell’utente: «Impostazioni» e «Cronologia delle attività».

![Preme il proprio nome in fondo alla barra](../screenshot/finestra-barra-laterale/05-menu-utente.png)

Per un agente:

```js
await page.getByRole('complementary').getByRole('button', { name: /^Alex/ }).click();
await page.getByRole('menu', { name: 'Alex' }).waitFor();
```

## Varianti e casi limite

- Il numero accanto a una cartella conta ciò che aspetta lì: i non letti in Posta in arrivo, le cose da fare, le bozze.
- Il numero accanto a «Cronologia delle attività» conta gli errori da vedere ([Attività](attivita-cronologia.md)).
- Le altre pagine hanno la loro barra laterale: i calendari, le rubriche, le sezioni delle impostazioni.
- La barra compressa resta al prossimo avvio; la scelta dell’account no: si riparte da «Tutti gli account».

## Codice

- [`desktop/src/App.tsx`](../../../desktop/src/App.tsx)
- [`desktop/src/ui/AppShell.tsx`](../../../desktop/src/ui/AppShell.tsx)
- [`desktop/src/components/Sidebar.tsx`](../../../desktop/src/components/Sidebar.tsx)
- [`desktop/src/ui/Sidebar.tsx`](../../../desktop/src/ui/Sidebar.tsx)
