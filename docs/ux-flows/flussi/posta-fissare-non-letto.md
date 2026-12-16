<!-- Pagina generata da docs/ux-flows/agente: si cambia la definizione del flusso, non questo file. -->

# Fissare un messaggio e segnarlo come non letto

| | |
|---|---|
| Categoria | Posta: leggere e organizzare |
| Pagina | Posta in arrivo |
| Id | `posta-fissare-non-letto` |
| Riproduzione | `node docs/ux-flows/agente/run.mjs posta-fissare-non-letto` |

Fissare tiene un messaggio nella sezione «Fissati» in testa a Posta in arrivo. «Segna il messaggio come non letto» rimette il pallino e il conteggio.

## Punto di partenza

L’anteprima appena aperta: Posta in arrivo, con i dati di esempio.

## Mappa del flusso

```mermaid
flowchart TD
  A[Riga o messaggio aperto] -->|«Fissa messaggio»| B[Il messaggio sale in «Fissati»]
  B -->|«Rimuovi fissaggio dal messaggio»| A
  A -->|«Altre azioni» → «Segna il messaggio come non letto»| C[Pallino e conteggio tornano]
```

## Passi

I passi usano questi aiuti, da definire una volta:

```js
const row = (page, subject) => page.locator('.mail-row', { hasText: subject }).locator('[data-slot=item-row-button]');
const more = (page) => page.getByRole('button', { name: 'Altre azioni sul messaggio' });
```

### 1. Preme la puntina sulla riga «Dinner on Saturday?»

Il messaggio passa nella sezione «Fissati», che ora ne conta due; la puntina resta premuta.

![Preme la puntina sulla riga «Dinner on Saturday?»](../screenshot/posta-fissare-non-letto/01-fissato.png)

Per un agente:

```js
await page.locator('.mail-row', { hasText: 'Dinner on Saturday?' }).getByRole('button', { name: 'Fissa messaggio' }).click();
await page.getByRole('list', { name: 'Fissati' }).getByText('Dinner on Saturday?').waitFor();
```

Comandi al backend: `search_suggestions`, `read_mail`, `mail_action`, `contacts_list`, `prefetch_mail`, `workspace_snapshot`, `queue_mail_action`, `list_mail`.

### 2. Apre «Design review moved to 3 pm»

Aprendolo, il messaggio diventa letto.

![Apre «Design review moved to 3 pm»](../screenshot/posta-fissare-non-letto/02-letto.png)

Per un agente:

```js
await row(page, 'Design review moved to 3 pm').click();
await page.getByRole('heading', { name: 'Design review moved to 3 pm', level: 2 }).waitFor();
```

Comandi al backend: `read_mail`, `mail_action`, `contacts_list`, `prefetch_mail`, `workspace_snapshot`, `list_mail`.

### 3. Sceglie «Altre azioni» → «Segna il messaggio come non letto»

La riga riprende il pallino e il grassetto, e il conteggio di Posta in arrivo risale.

![Sceglie «Altre azioni» → «Segna il messaggio come non letto»](../screenshot/posta-fissare-non-letto/03-non-letto.png)

Per un agente:

```js
await more(page).click();
await page.getByRole('menuitem', { name: 'Segna il messaggio come non letto' }).click();
await page.getByRole('button', { name: /^Non letto, Apri Design review/ }).waitFor();
```

Comandi al backend: `schedule_presets`, `queue_mail_action`, `workspace_snapshot`, `read_mail`, `list_mail`.

## Varianti e casi limite

- «Fissa messaggio» è anche nella barra del pannello di lettura.
- Anche fissare e segnare come non letto aprono l’avviso con «Annulla»; si annullano pure ripetendo il gesto.

## Codice

- [`desktop/src/components/MailList.tsx`](../../../desktop/src/components/MailList.tsx)
- [`desktop/src/components/Reader.tsx`](../../../desktop/src/components/Reader.tsx)
