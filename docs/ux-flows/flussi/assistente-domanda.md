<!-- Pagina generata da docs/ux-flows/agente: si cambia la definizione del flusso, non questo file. -->

# Chiedere all’assistente

| | |
|---|---|
| Categoria | Assistente |
| Pagina | Assistente |
| Id | `assistente-domanda` |
| Riproduzione | `node docs/ux-flows/agente/run.mjs assistente-domanda` |

L’assistente risponde a domande sulla posta, sugli eventi e sugli appunti delle riunioni. Ogni risposta porta le sue fonti: un clic apre l’email o l’allegato in una scheda accanto alla chat, oppure la riunione da cui viene.

## Punto di partenza

L’anteprima appena aperta: Posta in arrivo, con i dati di esempio.

## Mappa del flusso

```mermaid
flowchart TD
  A[«Assistente» nella barra del titolo] --> B[Chat vuota con tre suggerimenti]
  B -->|clic su un suggerimento: la domanda va nel campo| B2[Domanda pronta]
  B2 -->|«Invia» o Invio| C
  B -->|scrive e Invio| C[«Sto leggendo i messaggi pertinenti…»]
  C --> D[Risposta con «Fonti»]
  D -->|una fonte: email o allegato| E[Scheda accanto a «Chat» con il messaggio]
  E -->|da un allegato: «Email di origine»| E2[Il messaggio in un’altra scheda]
  D -->|una riunione tra le fonti| F[Riunioni, con quella riunione aperta]
  D -->|nuova domanda| C
  C -->|assistente non configurato o non raggiungibile| G[Errore nella conversazione, con «Riprova»]
```

## Passi

I passi usano questi aiuti, da definire una volta:

```js
const place = (page, name) => page.getByRole('navigation', { name: 'Navigazione principale' }).getByRole('button', { name });
```

### 1. Fa clic su «Assistente» nella barra del titolo

La chat è vuota: «Che cosa vuoi trovare?», tre domande suggerite e il campo per scrivere.

![Fa clic su «Assistente» nella barra del titolo](../screenshot/assistente-domanda/01-chat-vuota.png)

Per un agente:

```js
await place(page, 'Assistente').click();
await page.getByRole('textbox', { name: 'Messaggio' }).waitFor();
```

Comandi al backend: `search_suggestions`, `read_mail`, `mail_action`, `contacts_list`, `prefetch_mail`, `workspace_snapshot`, `list_mail`.

### 2. Fa clic sul suggerimento «Riassumi la proposta del Q4»

Il suggerimento scrive la domanda nel campo, senza inviarla: si può ancora cambiare. «Invia» si accende.

![Fa clic sul suggerimento «Riassumi la proposta del Q4»](../screenshot/assistente-domanda/02-domanda-pronta.png)

Per un agente:

```js
await page.getByRole('button', { name: 'Riassumi la proposta del Q4' }).click();
await page.getByRole('button', { name: 'Invia', exact: true }).waitFor();
```

### 3. Preme «Invia»

La domanda entra nella conversazione. Nell’app, sotto compare «Sto leggendo i messaggi pertinenti…» e poi la risposta con le sue fonti. L’anteprima non ha un assistente: qui si vede lo stato d’errore di una risposta, con «Riprova».

![Preme «Invia»](../screenshot/assistente-domanda/03-risposta-non-riuscita.png)

Per un agente:

```js
await page.getByRole('main', { name: 'Assistente' }).getByRole('button', { name: 'Invia', exact: true }).click();
await page.getByRole('button', { name: 'Riprova' }).waitFor();
```

Comandi al backend: `ask_assistant`.

## Varianti e casi limite

- Chi risponde dipende da Impostazioni → Assistente: un modello locale, un provider con la propria chiave, o il server.
- La conversazione resta mentre si visitano le altre pagine; riparte da capo se cambia il server o l’elenco degli account.
- «Rendi mobile» stacca la scheda della chat dal suo posto nella pagina.
- Una fonte aperta è una scheda con oggetto, mittente, data, testo e allegati del messaggio; un allegato aperto ha «Email di origine».

## Nell’app installata

L’anteprima nel browser non mostra tutto ciò che fa l’app su Windows:

- Il comando `ask_assistant` non esiste nell’anteprima: una risposta vera, con le fonti, si vede solo nell’app installata con un assistente configurato.

## Codice

- [`desktop/src/components/Assistant.tsx`](../../../desktop/src/components/Assistant.tsx)
- [`desktop/src/components/AssistantResult.tsx`](../../../desktop/src/components/AssistantResult.tsx)
- [`desktop/src/lib/assistant-server.ts`](../../../desktop/src/lib/assistant-server.ts)
