<!-- Pagina generata da docs/ux-flows/agente: si cambia la definizione del flusso, non questo file. -->

# Formattare, allegare e scegliere la firma

| | |
|---|---|
| Categoria | Posta: scrivere |
| Pagina | Posta |
| Id | `scrivere-formato-allegati` |
| Riproduzione | `node docs/ux-flows/agente/run.mjs scrivere-formato-allegati` |

Il corpo del messaggio è un editor con grassetto, corsivo, elenchi, titoli e collegamenti. In fondo al compositore si allegano file e si sceglie quale firma mettere.

## Punto di partenza

L’anteprima appena aperta: Posta in arrivo, con i dati di esempio.

## Mappa del flusso

```mermaid
flowchart TD
  A[Compositore] -->|barra «Formattazione del testo»| B[Grassetto, corsivo, elenchi, blocco, collegamento]
  A -->|«Cc» / «Ccn»| C[Campi in più per i destinatari]
  A -->|«Allega file»| D[Finestra di scelta dei file]
  D --> E[Allegati sotto il corpo, ognuno con «Rimuovi»]
  A -->|trascina un’email dall’elenco| E
  A -->|«Firma»| G[Firma scelta, o «Nessuna firma»]
```

## Passi

I passi usano questi aiuti, da definire una volta:

```js
const row = (page, subject) => page.locator('.mail-row', { hasText: subject }).locator('[data-slot=item-row-button]');
const composer = (page) => page.locator('.composer-panel');
```

### 1. Apre un nuovo messaggio, scrive una riga e la mette in grassetto

La barra «Formattazione del testo» agisce sulla selezione; il pulsante attivo resta premuto.

![Apre un nuovo messaggio, scrive una riga e la mette in grassetto](../screenshot/scrivere-formato-allegati/01-formattazione.png)

Per un agente:

```js
await page.getByRole('button', { name: 'Nuovo messaggio' }).click();
await composer(page).getByRole('textbox', { name: 'Corpo del messaggio' }).click();
await page.keyboard.type('Tre punti per lunedì');
await page.keyboard.press('Control+A');
await composer(page).getByRole('button', { name: 'Grassetto' }).click();
```

Comandi al backend: `list_mail`, `legacy_local_status`, `activity_available`, `activity_recent`, `activity_unseen_errors`, `search_suggestions`, `read_mail`, `prefetch_mail`, `mail_action`, `contacts_list`, `workspace_snapshot`, `create_draft`.

### 2. Preme «Cc» e «Ccn»

Sotto «A» compaiono i due campi.

![Preme «Cc» e «Ccn»](../screenshot/scrivere-formato-allegati/02-cc-ccn.png)

Per un agente:

```js
await composer(page).getByRole('button', { name: 'Cc', exact: true }).click();
await composer(page).getByRole('button', { name: 'Ccn', exact: true }).click();
```

Comandi al backend: `save_draft`, `workspace_snapshot`.

### 3. Trascina il messaggio «Design review moved to 3 pm» dall’elenco sul compositore

L’email entra nell’elenco «Allegati» sotto il corpo, con «Rimuovi»: nell’immagine è sotto il bordo del compositore e si vede scorrendo. Un avviso, già sparito nell’immagine, conferma «1 email allegata come .eml». I file scelti con «Allega file» compaiono nello stesso posto.

![Trascina il messaggio «Design review moved to 3 pm» dall’elenco sul compositore](../screenshot/scrivere-formato-allegati/03-allegato.png)

Per un agente:

```js
await row(page, 'Design review moved to 3 pm').dragTo(composer(page).getByRole('textbox', { name: 'Corpo del messaggio' }));
await composer(page).getByRole('list', { name: 'Allegati' }).getByRole('listitem').waitFor();
// The notice «1 email allegata come .eml» covers the foot of the composer: let it go.
await page.clock.fastForward(10000);
```

Comandi al backend: `attach_mail_to_draft`, `prefetch_mail`, `save_draft`, `workspace_snapshot`.

### 4. Apre «Firma»

L’elenco offre le firme salvate e «Nessuna firma».

![Apre «Firma»](../screenshot/scrivere-formato-allegati/04-firma.png)

Per un agente:

```js
await composer(page).getByRole('combobox', { name: 'Firma' }).click();
await page.getByRole('option', { name: 'Nessuna firma' }).waitFor();
```

## Varianti e casi limite

- «Formato blocco» passa da Paragrafo a Titolo e Citazione; «Rimuovi formato» pulisce la selezione.
- Trascinando una riga spuntata si allegano tutte le email selezionate; durante il trascinamento il compositore mostra «Rilascia per allegare come .eml».
- Le firme e la loro posizione rispetto al testo citato si gestiscono in Impostazioni → Firme e alias.

## Nell’app installata

L’anteprima nel browser non mostra tutto ciò che fa l’app su Windows:

- «Allega file» apre la finestra «Apri» di Windows: nell’anteprima non allega niente, per questo il passo usa il trascinamento.

## Codice

- [`desktop/src/components/Composer.tsx`](../../../desktop/src/components/Composer.tsx)
- [`desktop/src/components/ComposerDock.tsx`](../../../desktop/src/components/ComposerDock.tsx)
- [`desktop/src/ui/DraftTabs.tsx`](../../../desktop/src/ui/DraftTabs.tsx)
- [`desktop/src/lib/composer.ts`](../../../desktop/src/lib/composer.ts)
- [`desktop/src/App.tsx`](../../../desktop/src/App.tsx)
- [`desktop/src/components/SignatureSettings.tsx`](../../../desktop/src/components/SignatureSettings.tsx)
- [`desktop/tests/mail-drag-attach.mjs`](../../../desktop/tests/mail-drag-attach.mjs)
