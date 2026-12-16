<!-- Pagina generata da docs/ux-flows/agente: si cambia la definizione del flusso, non questo file. -->

# Passare da una pagina all’altra

| | |
|---|---|
| Categoria | Finestra e navigazione |
| Pagina | Finestra |
| Id | `finestra-navigazione` |
| Riproduzione | `node docs/ux-flows/agente/run.mjs finestra-navigazione` |

Le cinque pagine di Qamille stanno nella barra del titolo, sempre visibili. Calendario e Rubrica hanno la loro barra laterale, Riunioni e Assistente tengono quella della posta; la barra del titolo, con la sincronizzazione e «Nuovo messaggio», resta la stessa, mentre la ricerca della posta c’è solo nella Posta.

## Punto di partenza

L’anteprima appena aperta: Posta in arrivo, con i dati di esempio.

## Mappa del flusso

```mermaid
flowchart LR
  P[Posta] <--> C[Calendario]
  P <--> R[Rubrica]
  P <--> M[Riunioni]
  P <--> A[Assistente]
  P -->|barra laterale| S[Impostazioni]
  P -->|barra laterale| T[Attività]
```

## Passi

I passi usano questi aiuti, da definire una volta:

```js
const place = (page, name) => page.getByRole('navigation', { name: 'Navigazione principale' }).getByRole('button', { name });
```

### 1. Guarda la finestra appena aperta

In alto la barra del titolo: il nome dell’app, le cinque pagine con «Posta» segnata, la ricerca, la palette dei comandi, la sincronizzazione, l’aspetto scuro e «Nuovo messaggio». A sinistra la barra laterale, poi l’elenco e il pannello di lettura.

![Guarda la finestra appena aperta](../screenshot/finestra-navigazione/01-posta.png)

Per un agente:

```js
await page.getByRole('heading', { name: 'Posta in arrivo', level: 1 }).waitFor();
```

Comandi al backend: `search_suggestions`, `read_mail`, `prefetch_mail`, `mail_action`, `contacts_list`, `workspace_snapshot`, `list_mail`.

### 2. Preme «Calendario»

La pagina cambia: la barra laterale mostra i calendari, il contenuto la settimana.

![Preme «Calendario»](../screenshot/finestra-navigazione/02-calendario.png)

Per un agente:

```js
await place(page, 'Calendario').click();
await page.getByRole('main', { name: 'Calendario' }).waitFor();
```

Comandi al backend: `list_events`, `prefetch_mail`.

### 3. Preme «Rubrica»

I contatti, con le rubriche nella barra laterale.

![Preme «Rubrica»](../screenshot/finestra-navigazione/03-rubrica.png)

Per un agente:

```js
await place(page, 'Rubrica').click();
await page.getByRole('main', { name: 'Rubrica' }).waitFor();
```

Comandi al backend: `contacts_sync`, `contacts_books`, `contacts_list`, `contacts_duplicates`, `contacts_settings`.

### 4. Preme «Riunioni»

L’elenco delle riunioni, prossime e passate; a destra «Seleziona una riunione» finché non se ne sceglie una.

![Preme «Riunioni»](../screenshot/finestra-navigazione/04-riunioni.png)

Per un agente:

```js
await place(page, 'Riunioni').click();
await page.getByRole('main', { name: 'Riunioni' }).waitFor();
```

Comandi al backend: `list_events`.

### 5. Preme «Assistente»

La pagina delle domande sulla propria posta.

![Preme «Assistente»](../screenshot/finestra-navigazione/05-assistente.png)

Per un agente:

```js
await place(page, 'Assistente').click();
await page.getByRole('main', { name: 'Assistente' }).waitFor();
```

### 6. Torna a «Posta»

La posta torna sulla stessa cartella, Posta in arrivo; il messaggio di prima non è più aperto e il pannello di lettura dice «Seleziona un messaggio».

![Torna a «Posta»](../screenshot/finestra-navigazione/06-di-nuovo-posta.png)

Per un agente:

```js
await place(page, 'Posta').click();
await page.getByRole('heading', { name: 'Posta in arrivo', level: 1 }).waitFor();
```

Comandi al backend: `list_mail`, `prefetch_mail`.

## Varianti e casi limite

- Impostazioni e «Cronologia delle attività» non sono nella barra del titolo: stanno in fondo alla barra laterale e nel menu dell’utente ([La barra laterale](finestra-barra-laterale.md)).
- Dalla tastiera: la [palette dei comandi](finestra-palette-comandi.md) porta a ogni pagina.
- Sotto i 620 px, cioè solo nell’anteprima, le cinque pagine scendono in una barra in fondo ([Finestra piccola e disposizioni strette](finestra-stretta.md)).
- L’etichetta «Anteprima» nella barra del titolo c’è solo nel browser: dice che i dati sono di esempio.

## Nell’app installata

L’anteprima nel browser non mostra tutto ciò che fa l’app su Windows:

- Nell’app la barra del titolo è anche la maniglia per spostare la finestra e porta a destra i comandi riduci, ingrandisci e chiudi. La X nasconde la finestra nell’area di notifica: si esce con «Esci» dal menu dell’icona.

## Codice

- [`desktop/src/App.tsx`](../../../desktop/src/App.tsx)
- [`desktop/src/ui/AppShell.tsx`](../../../desktop/src/ui/AppShell.tsx)
- [`desktop/src/components/Sidebar.tsx`](../../../desktop/src/components/Sidebar.tsx)
