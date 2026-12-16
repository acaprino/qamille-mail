<!-- Pagina generata da docs/ux-flows/agente: si cambia la definizione del flusso, non questo file. -->

# Finestra piccola e disposizioni strette

| | |
|---|---|
| Categoria | Finestra e navigazione |
| Pagina | Finestra |
| Id | `finestra-stretta` |
| Riproduzione | `node docs/ux-flows/agente/run.mjs finestra-stretta` |

La finestra dell’app su Windows non scende sotto 1000×640 px: lì le tre colonne restano e si accorciano le barre. Le disposizioni più strette, a una colonna, esistono nell’interfaccia ma si raggiungono solo nell’anteprima nel browser.

## Punto di partenza

L’anteprima appena aperta: Posta in arrivo, con i dati di esempio.

Finestra di 1000×640 px.

## Mappa del flusso

```mermaid
flowchart TD
  A[1000×640: tre colonne, barre accorciate] -->|più stretta, solo nell’anteprima| B[Messaggio a tutta finestra]
  B -->|«Torna ai messaggi»| C[Elenco a tutta finestra]
  C -->|clic su un messaggio| B
  C -->|«Apri il menu»| D[Menu: account, cartelle, etichette]
  D -->|sceglie una cartella| C
  C -->|barra in fondo| E[Calendario, Rubrica, Riunioni, Assistente]
```

## Passi

I passi usano questi aiuti, da definire una volta:

```js
const place = (page, name) => page.getByRole('navigation', { name: 'Navigazione principale' }).getByRole('button', { name });
const sidebar = (page) => page.getByRole('navigation', { name: 'Barra laterale' });
```

### 1. Riduce la finestra al minimo (1000×640)

Restano le tre colonne. Il campo di ricerca si accorcia e, nel pannello di lettura, le azioni meno usate vanno sotto «Altre azioni sul messaggio».

![Riduce la finestra al minimo (1000×640)](../screenshot/finestra-stretta/01-minimo.png)

Per un agente:

```js
await page.getByRole('heading', { name: 'Posta in arrivo', level: 1 }).waitFor();
```

Comandi al backend: `read_mail`, `mail_action`, `contacts_list`, `prefetch_mail`, `workspace_snapshot`, `list_mail`.

### 2. Nell’anteprima, stringe la finestra a 520 px

Si vede solo il messaggio aperto, con «Torna ai messaggi» in testa alla barra delle azioni. Le pagine sono scese in una barra in fondo.

![Nell’anteprima, stringe la finestra a 520 px](../screenshot/finestra-stretta/02-messaggio.png)

Per un agente:

```js
await page.setViewportSize({ width: 520, height: 800 });
await page.getByRole('button', { name: 'Torna ai messaggi' }).waitFor();
```

### 3. Preme «Torna ai messaggi»

L’elenco prende tutta la finestra.

![Preme «Torna ai messaggi»](../screenshot/finestra-stretta/03-elenco.png)

Per un agente:

```js
await page.getByRole('button', { name: 'Torna ai messaggi' }).click();
await page.getByRole('heading', { name: 'Posta in arrivo', level: 1 }).waitFor();
```

Comandi al backend: `prefetch_mail`.

### 4. Preme «Apri il menu» nella barra del titolo

La barra laterale entra da sinistra sopra l’elenco: account, cartelle, etichette, attività e impostazioni.

![Preme «Apri il menu» nella barra del titolo](../screenshot/finestra-stretta/04-menu.png)

Per un agente:

```js
await page.getByRole('button', { name: 'Apri il menu' }).click();
await sidebar(page).getByRole('button', { name: /^Da fare/ }).waitFor();
```

### 5. Sceglie «Da fare»

Il menu si chiude e l’elenco mostra la cartella scelta.

![Sceglie «Da fare»](../screenshot/finestra-stretta/05-cartella.png)

Per un agente:

```js
await sidebar(page).getByRole('button', { name: /^Da fare/ }).click();
await page.getByRole('heading', { name: 'Da fare', level: 1 }).waitFor();
```

Comandi al backend: `list_mail`, `prefetch_mail`.

### 6. Preme «Calendario» nella barra in fondo

Il calendario, anch’esso su una colonna.

![Preme «Calendario» nella barra in fondo](../screenshot/finestra-stretta/06-calendario.png)

Per un agente:

```js
await place(page, 'Calendario').click();
await page.getByRole('main', { name: 'Calendario' }).waitFor();
```

Comandi al backend: `list_events`, `prefetch_mail`.

## Varianti e casi limite

- A larghezze di mezzo (per esempio 720 px) la barra laterale resta come colonna di icone e le pagine restano in alto; l’elenco e il messaggio si alternano allo stesso modo.
- Allargando la finestra tornano le tre colonne, senza perdere la cartella né il messaggio aperto.

## Nell’app installata

L’anteprima nel browser non mostra tutto ciò che fa l’app su Windows:

- `minWidth: 1000` e `minHeight: 640` in `desktop/src-tauri/tauri.conf.json`: nell’app installata si vede solo il primo passo.

## Codice

- [`desktop/src/App.tsx`](../../../desktop/src/App.tsx)
- [`desktop/src/ui/AppShell.tsx`](../../../desktop/src/ui/AppShell.tsx)
- [`desktop/src/components/Sidebar.tsx`](../../../desktop/src/components/Sidebar.tsx)
- [`desktop/src-tauri/tauri.conf.json`](../../../desktop/src-tauri/tauri.conf.json)
