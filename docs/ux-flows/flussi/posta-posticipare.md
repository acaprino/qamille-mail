<!-- Pagina generata da docs/ux-flows/agente: si cambia la definizione del flusso, non questo file. -->

# Posticipare, dare una scadenza, aspettare una risposta

| | |
|---|---|
| Categoria | Posta: leggere e organizzare |
| Pagina | Posta in arrivo |
| Id | `posta-posticipare` |
| Riproduzione | `node docs/ux-flows/agente/run.mjs posta-posticipare` |

Tre modi di rimandare un messaggio, tutti da «Altre azioni sul messaggio»: «Posticipa a…» lo toglie da Posta in arrivo fino a una data, «Da fare entro…» gli dà una scadenza e lo mostra in Da fare, «Aspetto una risposta…» lo mette in In attesa. Ogni voce apre un sottomenu con i momenti proposti.

## Punto di partenza

L’anteprima appena aperta: Posta in arrivo, con i dati di esempio.

## Mappa del flusso

```mermaid
flowchart TD
  A[Messaggio aperto] --> B[«Altre azioni sul messaggio»]
  B -->|«Posticipa a domani»| P[Posticipati]
  B -->|«Posticipa a…» → un momento| P
  B -->|«Da fare entro…» → un momento| T[Da fare, con la scadenza]
  B -->|«Aspetto una risposta…» → un momento| W[In attesa]
  P -->|«Annulla posticipo»| A
  T -->|«Togli la scadenza»| A
  W -->|«Non aspetto più una risposta»| A
```

## Passi

I passi usano questi aiuti, da definire una volta:

```js
const row = (page, subject) => page.locator('.mail-row', { hasText: subject }).locator('[data-slot=item-row-button]');
const more = (page) => page.getByRole('button', { name: 'Altre azioni sul messaggio' });
```

### 1. Apre «Dinner on Saturday?», poi «Altre azioni» e porta il puntatore su «Posticipa a…»

Il sottomenu elenca i momenti proposti con giorno e ora: Più tardi oggi, Stasera, Domani, Nel fine settimana…

![Apre «Dinner on Saturday?», poi «Altre azioni» e porta il puntatore su «Posticipa a…»](../screenshot/posta-posticipare/01-sottomenu-posticipa.png)

Per un agente:

```js
await row(page, 'Dinner on Saturday?').click();
await page.getByRole('heading', { name: 'Dinner on Saturday?', level: 2 }).waitFor();
await more(page).click();
await page.getByRole('menuitem', { name: 'Posticipa a…' }).hover();
await page.getByRole('menu', { name: 'Posticipa a…' }).waitFor();
```

Comandi al backend: `read_mail`, `prefetch_mail`, `mail_action`, `contacts_list`, `workspace_snapshot`, `list_mail`, `schedule_presets`.

### 2. Sceglie «Domani»

Il messaggio lascia Posta in arrivo; l’avviso «Posticipato» in basso offre «Annulla».

![Sceglie «Domani»](../screenshot/posta-posticipare/02-posticipato.png)

Per un agente:

```js
await page.getByRole('menu', { name: 'Posticipa a…' }).getByRole('menuitem', { name: /^Domani / }).first().click();
await page.getByRole('region', { name: 'Azioni recenti sulle email' }).waitFor();
```

Comandi al backend: `queue_mail_action`, `workspace_snapshot`, `read_mail`, `list_mail`, `contacts_list`.

### 3. Apre la cartella «Posticipati»

Il messaggio è lì, e la cartella Posticipati ora conta 1.

![Apre la cartella «Posticipati»](../screenshot/posta-posticipare/03-in-posticipati.png)

Per un agente:

```js
await page.clock.fastForward(15000);
await page.getByRole('navigation', { name: 'Barra laterale' }).getByRole('button', { name: /^Posticipati/ }).click();
await row(page, 'Dinner on Saturday?').waitFor();
```

Comandi al backend: `workspace_snapshot`, `prefetch_mail`, `read_rows`, `list_mail`.

### 4. Torna in Posta in arrivo, apre «Photos from the trip» e sceglie «Altre azioni» → «Da fare entro…»

Lo stesso sottomenu, per la scadenza.

![Torna in Posta in arrivo, apre «Photos from the trip» e sceglie «Altre azioni» → «Da fare entro…»](../screenshot/posta-posticipare/04-sottomenu-da-fare.png)

Per un agente:

```js
await page.getByRole('navigation', { name: 'Barra laterale' }).getByRole('button', { name: /^Posta in arrivo/ }).click();
await row(page, 'Photos from the trip').click();
await page.getByRole('heading', { name: 'Photos from the trip', level: 2 }).waitFor();
await more(page).click();
await page.getByRole('menuitem', { name: 'Da fare entro…' }).hover();
await page.getByRole('menu', { name: 'Da fare entro…' }).waitFor();
```

Comandi al backend: `list_mail`, `read_mail`, `contacts_list`, `schedule_presets`, `prefetch_mail`.

### 5. Sceglie «La settimana prossima» e apre «Da fare»

Il messaggio compare in Da fare con la sua scadenza; il conteggio della cartella sale.

![Sceglie «La settimana prossima» e apre «Da fare»](../screenshot/posta-posticipare/05-in-da-fare.png)

Per un agente:

```js
await page.getByRole('menu', { name: 'Da fare entro…' }).getByRole('menuitem', { name: /^La settimana prossima/ }).click();
await page.getByRole('navigation', { name: 'Barra laterale' }).getByRole('button', { name: /^Da fare/ }).click();
await row(page, 'Photos from the trip').waitFor();
```

Comandi al backend: `queue_mail_action`, `workspace_snapshot`, `read_mail`, `list_mail`, `prefetch_mail`.

### 6. Apre «In attesa»

Qui stanno i messaggi per cui si aspetta una risposta: ci arrivano da «Aspetto una risposta» o «Aspetto una risposta…».

![Apre «In attesa»](../screenshot/posta-posticipare/06-in-attesa.png)

Per un agente:

```js
await page.getByRole('navigation', { name: 'Barra laterale' }).getByRole('button', { name: /^In attesa/ }).click();
await page.getByRole('heading', { name: 'In attesa', level: 1 }).waitFor();
await page.locator('.mail-row').first().locator('[data-slot=item-row-button]').click();
```

Comandi al backend: `list_mail`, `read_mail`, `contacts_list`, `prefetch_mail`.

## Varianti e casi limite

- «Posticipa a domani» e «Aspetto una risposta» in cima al menu sono le scelte a un clic, senza sottomenu.
- Su un messaggio già posticipato il menu offre «Annulla posticipo»; con una scadenza «Togli la scadenza»; in attesa «Non aspetto più una risposta».
- «Metti da parte» è una voce con la spunta: mette il messaggio in Da fare, nel gruppo «Un giorno», senza una data; in Posta in arrivo resta dov’era.
- Gli orari proposti seguono il fuso e il formato scelti in Impostazioni → Generali.

## Codice

- [`desktop/src/components/Reader.tsx`](../../../desktop/src/components/Reader.tsx)
- [`desktop/src/lib/schedule.ts`](../../../desktop/src/lib/schedule.ts)
