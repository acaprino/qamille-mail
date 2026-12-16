<!-- Pagina generata da docs/ux-flows/agente: si cambia la definizione del flusso, non questo file. -->

# Usare il menu del tasto destro su una riga

| | |
|---|---|
| Categoria | Posta: leggere e organizzare |
| Pagina | Posta in arrivo |
| Id | `posta-menu-riga` |
| Riproduzione | `node docs/ux-flows/agente/run.mjs posta-menu-riga` |

Il tasto destro su una riga apre un menu nativo di Windows con le azioni del messaggio. Il menu non è disegnato nella pagina: lo disegna Tauri, e l’anteprima nel browser non lo mostra.

## Punto di partenza

Posta in arrivo. L’anteprima non ha il menu nativo: l’agente dichiara in `window.__previewRowMenu.choice` la voce che il menu «risponde».

## Mappa del flusso

```mermaid
flowchart TD
  A[Tasto destro su una riga] --> B{La riga è tra quelle spuntate?}
  B -->|no| C[Menu per quel messaggio]
  B -->|sì| D[Menu per tutti i selezionati, senza Rispondi/Inoltra]
  C --> E[Rispondi · Rispondi a tutti · Inoltra]
  C --> F[Archivia · Sposta nel cestino · Completa · Posticipa a domani]
  C --> G[Segna come letto / non letto · Fissa / Rimuovi fissaggio]
  F --> H[Avviso con «Annulla»]
```

## Passi

I passi usano questi aiuti, da definire una volta:

```js
const row = (page, subject) => page.locator('.mail-row', { hasText: subject }).locator('[data-slot=item-row-button]');
```

### 1. Fa clic con il tasto destro su «Photos from the trip» e sceglie «Archivia»

Nell’app il menu compare sotto il puntatore. Scelta «Archivia», la riga esce dall’elenco e compare l’avviso con «Annulla», come dal pannello di lettura.

![Fa clic con il tasto destro su «Photos from the trip» e sceglie «Archivia»](../screenshot/posta-menu-riga/01-archiviato-dal-menu.png)

Per un agente:

```js
// The entry the native menu answers: reply, reply-all, forward, archive, moveToTrash, markAsDone, snooze,
// markAsSeen, markAsUnseen, pin, unpin, moveToInbox (lib/row-menu.ts).
await page.evaluate(() => { window.__previewRowMenu = { calls: [], choice: 'archive' }; });
await row(page, 'Photos from the trip').click({ button: 'right' });
await page.getByRole('region', { name: 'Azioni recenti sulle email' }).waitFor();
```

Comandi al backend: `search_suggestions`, `read_mail`, `prefetch_mail`, `mail_action`, `contacts_list`, `workspace_snapshot`, `list_mail`, `show_row_menu`, `queue_mail_action`.

## Varianti e casi limite

- Le voci, in ordine: Rispondi, Rispondi a tutti, Inoltra · Archivia, Sposta nel cestino, Completa, Posticipa a domani · Segna come letto e/o Segna come non letto · Fissa o Rimuovi fissaggio · Sposta in Posta in arrivo (solo fuori da Posta in arrivo).
- Con più righe spuntate mancano le tre voci di risposta e le altre agiscono su tutte.
- Mentre un messaggio aspetta il backend le voci che lo cambiano sono spente.
- Le voci chieste al menu restano in `window.__previewRowMenu.calls`: un agente le legge da lì per controllarle.

## Nell’app installata

L’anteprima nel browser non mostra tutto ciò che fa l’app su Windows:

- Il menu è un menu di Windows (`desktop/src-tauri/src/row_menu.rs`), sotto il puntatore: nell’anteprima non c’è niente da fotografare.

## Codice

- [`desktop/src/lib/row-menu.ts`](../../../desktop/src/lib/row-menu.ts)
- [`desktop/src/App.tsx`](../../../desktop/src/App.tsx)
- [`desktop/tests/row-menu.mjs`](../../../desktop/tests/row-menu.mjs)
