<!-- Pagina generata da docs/ux-flows/agente: si cambia la definizione del flusso, non questo file. -->

# Scegliere la vista di Posta in arrivo

| | |
|---|---|
| Categoria | Posta: leggere e organizzare |
| Pagina | Posta in arrivo |
| Id | `posta-viste` |
| Riproduzione | `node docs/ux-flows/agente/run.mjs posta-viste` |

Posta in arrivo ha tre viste. «Intelligente» divide i messaggi in sezioni (Fissati, Priorità, Nuovi, Notifiche, Newsletter) che si aprono e si chiudono; «Tutti» e «Non letti» sono elenchi semplici. Il selettore Email/Conversazioni raggruppa le risposte sotto il primo messaggio.

## Punto di partenza

L’anteprima appena aperta: Posta in arrivo, con i dati di esempio.

## Mappa del flusso

```mermaid
flowchart TD
  A[Intelligente: sezioni] -->|clic sul titolo di una sezione| B[Sezione aperta o chiusa]
  A -->|scheda «Tutti»| C[Elenco per data]
  A -->|scheda «Non letti»| D[Solo i non letti]
  A -->|«Conversazioni»| E[Una riga per conversazione]
  E -->|«Email»| A
```

## Passi

### 1. Guarda la vista «Intelligente»

Le sezioni Fissati, Priorità e Nuovi sono aperte; Notifiche e Newsletter sono chiuse e mostrano solo il conteggio.

![Guarda la vista «Intelligente»](../screenshot/posta-viste/01-intelligente.png)

Per un agente:

```js
await page.getByRole('tab', { name: 'Intelligente' }).waitFor();
```

Comandi al backend: `search_suggestions`, `read_mail`, `mail_action`, `contacts_list`, `prefetch_mail`, `workspace_snapshot`, `list_mail`.

### 2. Fa clic sul titolo della sezione «Notifiche»

La sezione si apre e mostra i suoi messaggi.

![Fa clic sul titolo della sezione «Notifiche»](../screenshot/posta-viste/02-sezione-aperta.png)

Per un agente:

```js
await page.getByRole('button', { name: /^Notifiche/ }).click();
await page.getByRole('list', { name: 'Notifiche' }).waitFor();
```

Comandi al backend: `prefetch_mail`.

### 3. Sceglie la scheda «Tutti»

Un solo elenco, senza sezioni, dal più recente.

![Sceglie la scheda «Tutti»](../screenshot/posta-viste/03-tutti.png)

Per un agente:

```js
await page.getByRole('tab', { name: 'Tutti' }).click();
```

Comandi al backend: `prefetch_mail`.

### 4. Sceglie la scheda «Non letti»

Restano i messaggi ancora da leggere, più quello aperto, che resta al suo posto anche ora che è letto.

![Sceglie la scheda «Non letti»](../screenshot/posta-viste/04-non-letti.png)

Per un agente:

```js
await page.getByRole('tab', { name: 'Non letti' }).click();
```

Comandi al backend: `prefetch_mail`.

### 5. Torna a «Tutti» e preme «Conversazioni»

Ogni conversazione sta in una riga sola; una riga con risposte ha il pulsante «Conversazione» con il loro numero, che le mostra sotto la riga, nell’elenco. Nei dati d’esempio nessun messaggio ha risposte, quindi l’elenco resta come in «Tutti».

![Torna a «Tutti» e preme «Conversazioni»](../screenshot/posta-viste/05-conversazioni.png)

Per un agente:

```js
await page.getByRole('tab', { name: 'Tutti' }).click();
await page.getByRole('group', { name: 'Visualizzazione della posta' }).getByRole('button', { name: 'Conversazioni' }).click();
```

Comandi al backend: `list_mail`, `prefetch_mail`.

## Varianti e casi limite

- Le schede Intelligente/Tutti/Non letti ci sono solo in Posta in arrivo; le altre cartelle hanno l’elenco semplice.
- La scelta Email/Conversazioni resta salvata tra un avvio e l’altro.

## Codice

- [`desktop/src/components/MailList.tsx`](../../../desktop/src/components/MailList.tsx)
- [`desktop/src/lib/conversations.ts`](../../../desktop/src/lib/conversations.ts)
