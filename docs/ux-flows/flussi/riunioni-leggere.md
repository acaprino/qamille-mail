<!-- Pagina generata da docs/ux-flows/agente: si cambia la definizione del flusso, non questo file. -->

# Rileggere una riunione

| | |
|---|---|
| Categoria | Riunioni |
| Pagina | Riunioni |
| Id | `riunioni-leggere` |
| Riproduzione | `node docs/ux-flows/agente/run.mjs riunioni-leggere` |

La pagina Riunioni elenca le riunioni in corso, in elaborazione, prossime e passate. Aprendone una si leggono la sintesi (in breve, punti chiave, decisioni, azioni) e la trascrizione con l’ora di ogni passaggio; la ricerca guarda nei titoli, nelle sintesi e nelle trascrizioni.

## Punto di partenza

L’anteprima appena aperta: Posta in arrivo, con i dati di esempio.

## Mappa del flusso

```mermaid
flowchart TD
  A[«Riunioni» nella barra del titolo] --> B[Elenco: In corso, In elaborazione, Prossime, Passate]
  B -->|clic su una riunione| C[Dettaglio: scheda «Sintesi»]
  C -->|scheda «Trascrizione»| D[Testo con l’ora di ogni passaggio]
  C -->|«Copia»| E[Sintesi o trascrizione negli appunti]
  C -->|«Ascolta la registrazione»| F[Riproduzione dell’audio]
  B -->|«Cerca nelle trascrizioni»| G[Risultati con il punto trovato]
  G -->|clic| D
  C -->|nessuna sintesi| H[«Genera sintesi»]
```

## Passi

I passi usano questi aiuti, da definire una volta:

```js
const place = (page, name) => page.getByRole('navigation', { name: 'Navigazione principale' }).getByRole('button', { name });
const meetings = async (page) => {
  await place(page, 'Riunioni').click();
  await page.getByRole('button', { name: 'Registra ora' }).waitFor();
};
```

### 1. Fa clic su «Riunioni» nella barra del titolo

A sinistra l’elenco con «Registra ora» e la ricerca; a destra il posto del dettaglio.

![Fa clic su «Riunioni» nella barra del titolo](../screenshot/riunioni-leggere/01-elenco.png)

Per un agente:

```js
await meetings(page);
```

Comandi al backend: `read_mail`, `prefetch_mail`, `mail_action`, `contacts_list`, `workspace_snapshot`, `list_events`.

### 2. Fa clic su «Weekly sync»

Il dettaglio si apre sulla sintesi: in breve, punti chiave e azioni (e le decisioni, quando ce ne sono). In testa il titolo, la data, la durata, «Ascolta la registrazione» e il menu delle azioni.

![Fa clic su «Weekly sync»](../screenshot/riunioni-leggere/02-sintesi.png)

Per un agente:

```js
await page.getByRole('list', { name: 'Passate' }).getByRole('button', { name: /^Weekly sync/ }).click();
await page.getByRole('region', { name: 'Dettaglio riunione' }).getByRole('tab', { name: 'Sintesi' }).waitFor();
```

### 3. Sceglie la scheda «Trascrizione»

Il testo della riunione e «Copia». Questa riunione ha un testo semplice, in un blocco unico; una trascrizione divisa in passaggi mostra l’ora di ognuno.

![Sceglie la scheda «Trascrizione»](../screenshot/riunioni-leggere/03-trascrizione.png)

Per un agente:

```js
await page.getByRole('region', { name: 'Dettaglio riunione' }).getByRole('tab', { name: 'Trascrizione' }).click();
```

### 4. Scrive «pricing» in «Cerca nelle trascrizioni»

Al posto dell’elenco compaiono i risultati («2 risultati per «pricing»»): ognuno dice dove è la parola, «Titolo», «Sintesi» o, nella trascrizione, l’ora del passaggio («Trascrizione» se il passaggio non ha ora).

![Scrive «pricing» in «Cerca nelle trascrizioni»](../screenshot/riunioni-leggere/04-ricerca.png)

Per un agente:

```js
await page.getByRole('searchbox', { name: 'Cerca nelle trascrizioni' }).fill('pricing');
```

## Varianti e casi limite

- Una riunione senza trascrizione mostra «Questa riunione non ha ancora una trascrizione» con «Trascrivi»; se il motore non è configurato, «Apri Impostazioni › Riunioni».
- Mentre lavora, il dettaglio mostra «Sto trascrivendo la riunione» o «Sto scrivendo la sintesi», con «Annulla»: si può lasciare la pagina, il lavoro continua.
- Senza un assistente configurato la sintesi rimanda a «Apri Impostazioni».
- Una registrazione interrotta è «Da recuperare»: «Recupera audio» la ripristina e la trascrizione riparte da sola.
- L’assistente può aprire una riunione da una sua risposta: si arriva qui con la riunione già aperta.

## Codice

- [`desktop/src/components/Meetings.tsx`](../../../desktop/src/components/Meetings.tsx)
- [`desktop/src/components/meetings/MeetingList.tsx`](../../../desktop/src/components/meetings/MeetingList.tsx)
- [`desktop/src/components/meetings/MeetingDetailView.tsx`](../../../desktop/src/components/meetings/MeetingDetailView.tsx)
- [`desktop/src/lib/meetings.ts`](../../../desktop/src/lib/meetings.ts)
- [`desktop/tests/meetings.mjs`](../../../desktop/tests/meetings.mjs)
- [`docs/meetings-specifica.md`](../../../docs/meetings-specifica.md)
