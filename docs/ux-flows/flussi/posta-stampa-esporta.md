<!-- Pagina generata da docs/ux-flows/agente: si cambia la definizione del flusso, non questo file. -->

# Stampare ed esportare un messaggio

| | |
|---|---|
| Categoria | Posta: leggere e organizzare |
| Pagina | Posta in arrivo |
| Id | `posta-stampa-esporta` |
| Riproduzione | `node docs/ux-flows/agente/run.mjs posta-stampa-esporta` |

Da «Altre azioni sul messaggio» si stampa l’email o tutta la conversazione, passando da un’anteprima, e si scarica il messaggio in .eml. Dalla selezione multipla si stampano più messaggi e si scarica un .mbox.

## Punto di partenza

L’anteprima appena aperta: Posta in arrivo, con i dati di esempio.

## Mappa del flusso

```mermaid
flowchart TD
  A[«Altre azioni sul messaggio»] -->|«Stampa email»| B[Anteprima di stampa]
  A -->|«Stampa conversazione»| B
  B -->|«Stampa / Salva PDF»| C[Finestra di stampa del sistema]
  B -->|«Chiudi l’anteprima»| D[Messaggio]
  A -->|«Scarica .eml»| E[File salvato: avviso con «Apri» e «Mostra nella cartella»]
```

## Passi

I passi usano questi aiuti, da definire una volta:

```js
const row = (page, subject) => page.locator('.mail-row', { hasText: subject }).locator('[data-slot=item-row-button]');
const more = (page) => page.getByRole('button', { name: 'Altre azioni sul messaggio' });
```

### 1. Apre «Design review moved to 3 pm» e sceglie «Altre azioni» → «Stampa email»

Una finestra grande mostra il messaggio come verrà stampato: intestazioni, data completa, testo e il contatore dei messaggi (1 / 1).

![Apre «Design review moved to 3 pm» e sceglie «Altre azioni» → «Stampa email»](../screenshot/posta-stampa-esporta/01-anteprima-di-stampa.png)

Per un agente:

```js
await row(page, 'Design review moved to 3 pm').click();
await more(page).click();
await page.getByRole('menuitem', { name: 'Stampa email' }).click();
await page.getByRole('dialog', { name: 'Anteprima di stampa dell’email' }).waitFor();
```

Comandi al backend: `read_mail`, `mail_action`, `contacts_list`, `prefetch_mail`, `workspace_snapshot`, `list_mail`, `schedule_presets`, `prepare_print`.

### 2. Preme «Chiudi»

Si torna al messaggio.

![Preme «Chiudi»](../screenshot/posta-stampa-esporta/02-chiusa.png)

Per un agente:

```js
await page.getByRole('button', { name: 'Chiudi l’anteprima di stampa' }).click();
await page.getByRole('dialog', { name: 'Anteprima di stampa dell’email' }).waitFor({ state: 'hidden' });
```

## Varianti e casi limite

- «Stampa / Salva PDF» apre la finestra di stampa del sistema: da lì si sceglie la stampante o «Salva come PDF».
- «Stampa conversazione» mette nell’anteprima tutti i messaggi della conversazione, uno per pagina.
- «Scarica .eml» salva il messaggio originale; dalla selezione multipla «Scarica .mbox» ne salva più d’uno in un file.
- Mentre un’esportazione è in corso le voci di stampa ed esportazione sono spente.

## Nell’app installata

L’anteprima nel browser non mostra tutto ciò che fa l’app su Windows:

- Il salvataggio di .eml e .mbox passa dalla finestra «Salva con nome» di Windows; nell’anteprima il browser scarica il file.

## Codice

- [`desktop/src/components/PrintPreview.tsx`](../../../desktop/src/components/PrintPreview.tsx)
- [`desktop/src/print.css`](../../../desktop/src/print.css)
- [`desktop/src/lib/preview-export.ts`](../../../desktop/src/lib/preview-export.ts)
- [`desktop/src/App.tsx`](../../../desktop/src/App.tsx)
