<!-- Pagina generata da docs/ux-flows/agente: si cambia la definizione del flusso, non questo file. -->

# Aprire e salvare un allegato

| | |
|---|---|
| Categoria | Posta: leggere e organizzare |
| Pagina | Posta in arrivo |
| Id | `posta-allegati` |
| Riproduzione | `node docs/ux-flows/agente/run.mjs posta-allegati` |

Gli allegati stanno in fondo al messaggio. Un clic apre l’anteprima in un pannello laterale, senza lasciare la posta; dal pannello si salva il file.

## Punto di partenza

L’anteprima appena aperta: Posta in arrivo, con i dati di esempio.

## Mappa del flusso

```mermaid
flowchart TD
  A[Messaggio con allegati] -->|clic sull’allegato| B[Pannello dell’anteprima]
  B -->|«Scarica l’allegato»| C[File salvato: avviso con «Apri» e «Mostra nella cartella»]
  B -->|«Chiudi l’allegato» o Esc| A
  B -->|tipo non mostrabile| D[Solo nome, dimensione e «Scarica l’allegato»]
```

## Passi

I passi usano questi aiuti, da definire una volta:

```js
const row = (page, subject) => page.locator('.mail-row', { hasText: subject }).locator('[data-slot=item-row-button]');
```

### 1. Apre «Q4 proposal» e guarda in fondo al messaggio

La sezione «Allegati» elenca i file con nome, tipo di anteprima e dimensione.

![Apre «Q4 proposal» e guarda in fondo al messaggio](../screenshot/posta-allegati/01-messaggio-con-allegato.png)

Per un agente:

```js
await row(page, 'Q4 proposal').click();
await page.getByRole('list', { name: 'Allegati' }).waitFor();
```

Comandi al backend: `search_suggestions`, `read_mail`, `mail_action`, `contacts_list`, `prefetch_mail`, `workspace_snapshot`, `list_mail`.

### 2. Fa clic su «Q4-proposal.txt»

Il pannello dell’anteprima scorre da destra con il contenuto del file, il pulsante per salvarlo e la X per chiudere.

![Fa clic su «Q4-proposal.txt»](../screenshot/posta-allegati/02-anteprima.png)

Per un agente:

```js
await page.getByRole('list', { name: 'Allegati' }).getByRole('button', { name: /Q4-proposal\.txt/ }).click();
await page.getByRole('button', { name: 'Chiudi l’allegato' }).waitFor();
```

Comandi al backend: `attachment_preview_source`, `read_attachment`.

### 3. Chiude il pannello

Si torna al messaggio, con il fuoco sull’allegato.

![Chiude il pannello](../screenshot/posta-allegati/03-chiuso.png)

Per un agente:

```js
await page.getByRole('button', { name: 'Chiudi l’allegato' }).click();
await page.getByRole('button', { name: 'Chiudi l’allegato' }).waitFor({ state: 'hidden' });
```

## Varianti e casi limite

- Testo, immagini e PDF si vedono nel pannello; i documenti di Office passano dai motori ArtCraft; un’email allegata (.eml) si apre come messaggio.
- Un allegato troppo grande o di tipo sconosciuto mostra solo i suoi dati e il salvataggio.
- Dopo il salvataggio un avviso offre «Apri» e «Mostra nella cartella».

## Nell’app installata

L’anteprima nel browser non mostra tutto ciò che fa l’app su Windows:

- Il salvataggio apre la finestra «Salva con nome» di Windows; nell’anteprima il browser scarica il file.

## Codice

- [`desktop/src/components/AttachmentPanel.tsx`](../../../desktop/src/components/AttachmentPanel.tsx)
- [`desktop/src/components/AttachmentPreview.tsx`](../../../desktop/src/components/AttachmentPreview.tsx)
- [`desktop/src/components/AttachedMessageView.tsx`](../../../desktop/src/components/AttachedMessageView.tsx)
- [`desktop/src/lib/saved-file.ts`](../../../desktop/src/lib/saved-file.ts)
