<!-- Pagina generata da docs/ux-flows/agente: si cambia la definizione del flusso, non questo file. -->

# Rispondere e inoltrare

| | |
|---|---|
| Categoria | Posta: scrivere |
| Pagina | Posta in arrivo |
| Id | `scrivere-rispondere` |
| Riproduzione | `node docs/ux-flows/agente/run.mjs scrivere-rispondere` |

Le tre risposte stanno in testa al pannello di lettura. Aprono il compositore con destinatari, oggetto («Re:», «Fwd:») e messaggio citato già pronti; la firma sta sopra o sotto la citazione secondo le impostazioni.

## Punto di partenza

L’anteprima appena aperta: Posta in arrivo, con i dati di esempio.

## Mappa del flusso

```mermaid
flowchart TD
  A[Messaggio aperto] -->|«Rispondi», o R| B[Compositore: A = mittente, oggetto «Re:»]
  A -->|«Rispondi a tutti»| C[Compositore: A = mittente e destinatari, Cc = chi era in copia]
  A -->|«Inoltra»| D[Compositore: A vuoto, oggetto «Fwd:», messaggio citato senza allegati]
  B --> E[Testo sopra il messaggio citato]
  C --> E
  D --> E
  E -->|«Invia»| F[Avviso con «Annulla»; il messaggio risulta risposto]
```

## Passi

I passi usano questi aiuti, da definire una volta:

```js
const row = (page, subject) => page.locator('.mail-row', { hasText: subject }).locator('[data-slot=item-row-button]');
const composer = (page) => page.locator('.composer-panel');
```

### 1. Apre «Q4 proposal» e preme «Rispondi»

Il compositore si apre con il mittente in «A» e l’oggetto «Re: …»; sotto il corpo c’è «Posizione della firma» e, più in basso, il riquadro «Messaggio citato».

![Apre «Q4 proposal» e preme «Rispondi»](../screenshot/scrivere-rispondere/01-risposta.png)

Per un agente:

```js
await row(page, 'Q4 proposal').click();
await page.getByRole('toolbar', { name: 'Azioni sul messaggio' }).getByRole('button', { name: 'Rispondi', exact: true }).click();
await composer(page).getByRole('textbox', { name: 'Corpo del messaggio' }).waitFor();
```

Comandi al backend: `search_suggestions`, `read_mail`, `prefetch_mail`, `mail_action`, `contacts_list`, `workspace_snapshot`, `list_mail`, `create_draft`.

### 2. Scrive la risposta

Il testo va sopra la citazione; la bozza si salva da sola.

![Scrive la risposta](../screenshot/scrivere-rispondere/02-risposta-scritta.png)

Per un agente:

```js
await composer(page).getByRole('textbox', { name: 'Corpo del messaggio' }).click();
await page.keyboard.type('Grazie Maria, ti mando i commenti entro giovedì.');
```

### 3. Chiude la risposta con «Salva e chiudi la bozza» e preme «Inoltra»

Un nuovo compositore con oggetto «Fwd: …», «A» vuoto e il messaggio originale citato; gli allegati del messaggio non vengono copiati.

![Chiude la risposta con «Salva e chiudi la bozza» e preme «Inoltra»](../screenshot/scrivere-rispondere/03-inoltro.png)

Per un agente:

```js
await composer(page).getByRole('button', { name: 'Salva e chiudi la bozza' }).click();
await composer(page).waitFor({ state: 'hidden' });
await page.getByRole('toolbar', { name: 'Azioni sul messaggio' }).getByRole('button', { name: 'Inoltra' }).click();
await composer(page).getByRole('textbox', { name: 'Corpo del messaggio' }).waitFor();
```

Comandi al backend: `create_draft`, `workspace_snapshot`, `prefetch_mail`.

## Varianti e casi limite

- Tastiera, con «Scorciatoie a un tasto» attive: `R` risponde al messaggio aperto.
- «Rispondi a tutti» mette in «A» il mittente e gli altri destinatari del messaggio, e in «Cc» chi era in copia, senza i propri indirizzi.
- Le stesse tre voci sono nel menu del tasto destro della riga.
- In una conversazione ogni risposta ha i suoi pulsanti: si risponde a quel messaggio, non all’ultimo.

## Codice

- [`desktop/src/components/Composer.tsx`](../../../desktop/src/components/Composer.tsx)
- [`desktop/src/components/ComposerDock.tsx`](../../../desktop/src/components/ComposerDock.tsx)
- [`desktop/src/ui/DraftTabs.tsx`](../../../desktop/src/ui/DraftTabs.tsx)
- [`desktop/src/lib/composer.ts`](../../../desktop/src/lib/composer.ts)
- [`desktop/src/App.tsx`](../../../desktop/src/App.tsx)
- [`desktop/src/lib/reply-all.ts`](../../../desktop/src/lib/reply-all.ts)
- [`desktop/src/components/Reader.tsx`](../../../desktop/src/components/Reader.tsx)
