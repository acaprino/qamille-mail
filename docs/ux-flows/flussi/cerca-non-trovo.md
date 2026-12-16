<!-- Pagina generata da docs/ux-flows/agente: si cambia la definizione del flusso, non questo file. -->

# Allargare una ricerca che non trova

| | |
|---|---|
| Categoria | Posta: cercare |
| Pagina | Posta |
| Id | `cerca-non-trovo` |
| Riproduzione | `node docs/ux-flows/agente/run.mjs cerca-non-trovo` |

Quando la ricerca non trova, lo stato vuoto lo dice e «Non la trovo» propone come allargarla: allargare le date, cercare la persona anche fra i destinatari o le parole anche nel testo, includere Spam e Cestino, cercare in tutti gli account, e, dove la casella lo permette, cercare sul server la posta non ancora scaricata.

## Punto di partenza

L’anteprima appena aperta: Posta in arrivo, con i dati di esempio.

## Mappa del flusso

```mermaid
flowchart TD
  A[Ricerca senza risultati] --> B[«Nessuna email corrisponde ai filtri»]
  B -->|«Non la trovo»| C[Proposte per allargare]
  C -->|una proposta| D[Nuova ricerca]
  C -->|«Cerca sul server»| E[Ricerca nella casella remota]
  E -->|«Annulla ricerca sul server»| C
  E --> F[«Altri risultati dal server»]
```

## Passi

I passi usano questi aiuti, da definire una volta:

```js
const field = (page) => page.getByRole('searchbox', { name: 'Cerca email' });
```

### 1. Cerca «fattura» con il filtro «Non letti»

Nessun messaggio: l’elenco mostra «Nessuna email corrisponde ai filtri» e invita ad aprire i filtri.

![Cerca «fattura» con il filtro «Non letti»](../screenshot/cerca-non-trovo/01-nessun-risultato.png)

Per un agente:

```js
await field(page).fill('fattura is:unread');
await page.getByText('Nessuna email corrisponde ai filtri').waitFor();
```

Comandi al backend: `list_mail`, `legacy_local_status`, `activity_available`, `activity_recent`, `activity_unseen_errors`, `search_suggestions`, `read_mail`, `prefetch_mail`, `mail_action`, `contacts_list`, `workspace_snapshot`.

### 2. Preme «Non la trovo»

Un riquadro propone come allargare la ricerca.

![Preme «Non la trovo»](../screenshot/cerca-non-trovo/02-non-la-trovo.png)

Per un agente:

```js
await page.getByRole('button', { name: 'Non la trovo' }).click();
await page.getByText(/Amplia la ricerca|Modifica i gruppi/).waitFor();
```

## Varianti e casi limite

- Se l’indice della posta non è ancora completo il pulsante diventa «Parziali», con un’icona d’avviso: il riquadro spiega la copertura e offre «Cerca sul server».
- Durante la ricerca sul server il riquadro offre «Annulla ricerca sul server»; se ce ne sono altri, «Altri risultati dal server».

## Codice

- [`desktop/src/components/SearchBar.tsx`](../../../desktop/src/components/SearchBar.tsx)
- [`desktop/src/components/SearchFilters.tsx`](../../../desktop/src/components/SearchFilters.tsx)
- [`desktop/src/lib/search.ts`](../../../desktop/src/lib/search.ts)
- [`desktop/src/App.tsx`](../../../desktop/src/App.tsx)
- [`docs/ricerca-email-specifica.md`](../../../docs/ricerca-email-specifica.md)
- [`desktop/tests/remote-search.mjs`](../../../desktop/tests/remote-search.mjs)
