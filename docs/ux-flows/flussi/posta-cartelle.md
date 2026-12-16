<!-- Pagina generata da docs/ux-flows/agente: si cambia la definizione del flusso, non questo file. -->

# Passare tra cartelle, etichette e account

| | |
|---|---|
| Categoria | Posta: leggere e organizzare |
| Pagina | Posta |
| Id | `posta-cartelle` |
| Riproduzione | `node docs/ux-flows/agente/run.mjs posta-cartelle` |

La barra laterale porta alle otto cartelle della posta e alle etichette; il selettore in testa limita tutto a un solo account. L’elenco e i conteggi cambiano di conseguenza.

## Punto di partenza

L’anteprima appena aperta: Posta in arrivo, con i dati di esempio.

## Mappa del flusso

```mermaid
flowchart TD
  A[Posta in arrivo] -->|clic su una cartella| B[Elenco della cartella]
  A -->|apre «Etichette» e ne sceglie una| C[Messaggi con quell’etichetta]
  A -->|selettore «Account»| D{Quale account?}
  D -->|uno| E[Posta e conteggi di quell’account]
  D -->|Tutti gli account| A
  B -->|cartella vuota| F[Stato vuoto]
```

## Passi

### 1. Apre Qamille

Posta in arrivo è la cartella attiva: a sinistra le cartelle con i conteggi, al centro l’elenco, a destra il pannello di lettura.

![Apre Qamille](../screenshot/posta-cartelle/01-posta-in-arrivo.png)

Per un agente:

```js
await page.getByRole('heading', { name: 'Posta in arrivo', level: 1 }).waitFor();
```

Comandi al backend: `search_suggestions`, `read_mail`, `mail_action`, `contacts_list`, `prefetch_mail`, `workspace_snapshot`, `list_mail`.

### 2. Fa clic su «Da fare» nella barra laterale

L’elenco mostra i messaggi con una scadenza; il titolo e la voce attiva della barra cambiano.

![Fa clic su «Da fare» nella barra laterale](../screenshot/posta-cartelle/02-da-fare.png)

Per un agente:

```js
await page.getByRole('navigation', { name: 'Barra laterale' }).getByRole('button', { name: /^Da fare/ }).click();
await page.getByRole('heading', { name: 'Da fare', level: 1 }).waitFor();
```

Comandi al backend: `list_mail`, `prefetch_mail`.

### 3. Fa clic su «Posticipati», che è vuota

Una cartella senza messaggi mostra uno stato vuoto al posto dell’elenco.

![Fa clic su «Posticipati», che è vuota](../screenshot/posta-cartelle/03-cartella-vuota.png)

Per un agente:

```js
await page.getByRole('navigation', { name: 'Barra laterale' }).getByRole('button', { name: /^Posticipati/ }).click();
await page.getByRole('heading', { name: 'Posticipati', level: 1 }).waitFor();
```

Comandi al backend: `list_mail`, `prefetch_mail`.

### 4. Apre il gruppo «Etichette» e sceglie «Projects»

Il gruppo delle etichette è chiuso all’avvio. Scelta un’etichetta, l’elenco mostra i messaggi che la portano, di qualsiasi cartella.

![Apre il gruppo «Etichette» e sceglie «Projects»](../screenshot/posta-cartelle/04-etichetta.png)

Per un agente:

```js
const sidebar = page.getByRole('navigation', { name: 'Barra laterale' });
await sidebar.getByRole('button', { name: 'Etichette' }).click();
await sidebar.getByRole('button', { name: 'Projects' }).click();
await page.getByRole('heading', { name: 'Projects', level: 1 }).waitFor();
```

Comandi al backend: `list_mail`, `prefetch_mail`.

### 5. Apre il selettore «Account» in testa alla barra laterale

L’elenco offre «Tutti gli account» e ogni casella collegata, con nome e indirizzo.

![Apre il selettore «Account» in testa alla barra laterale](../screenshot/posta-cartelle/05-selettore-account.png)

Per un agente:

```js
await page.getByRole('navigation', { name: 'Barra laterale' }).getByRole('button', { name: /^Posta in arrivo/ }).click();
await page.getByRole('combobox', { name: 'Account' }).click();
await page.getByRole('option', { name: /Personal/ }).waitFor();
```

Comandi al backend: `list_mail`, `prefetch_mail`.

### 6. Sceglie l’account «Personal»

L’elenco e il conteggio in testa all’elenco si riferiscono solo a quella casella; i conteggi della barra laterale restano quelli di tutti gli account.

![Sceglie l’account «Personal»](../screenshot/posta-cartelle/06-un-solo-account.png)

Per un agente:

```js
await page.getByRole('option', { name: /Personal/ }).click();
await page.locator('.mail-row').first().waitFor();
```

Comandi al backend: `list_mail`, `prefetch_mail`.

## Varianti e casi limite

- Con una sola casella il selettore resta, con «Tutti gli account» e quella casella.
- Solo nell’anteprima, sotto la larghezza minima dell’app, la barra laterale diventa un menu: vedi [Finestra piccola e disposizioni strette](finestra-stretta.md).
- Cambiare cartella con una bozza delle impostazioni non salvata apre prima la domanda «Vuoi salvare le modifiche?» (vedi [Impostazioni generali](impostazioni-generali.md)).

## Codice

- [`desktop/src/components/Sidebar.tsx`](../../../desktop/src/components/Sidebar.tsx)
- [`desktop/src/App.tsx`](../../../desktop/src/App.tsx)
- [`desktop/src/components/MailList.tsx`](../../../desktop/src/components/MailList.tsx)
