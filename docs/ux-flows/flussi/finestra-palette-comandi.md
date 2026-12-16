<!-- Pagina generata da docs/ux-flows/agente: si cambia la definizione del flusso, non questo file. -->

# La palette dei comandi

| | |
|---|---|
| Categoria | Finestra e navigazione |
| Pagina | Finestra |
| Id | `finestra-palette-comandi` |
| Riproduzione | `node docs/ux-flows/agente/run.mjs finestra-palette-comandi` |

La palette dei comandi raggiunge dalla tastiera le pagine e i comandi principali, da qualsiasi punto dell’app.

## Punto di partenza

L’anteprima appena aperta: Posta in arrivo, con i dati di esempio.

## Mappa del flusso

```mermaid
flowchart TD
  A[Qualsiasi pagina] -->|pulsante «Palette comandi», o Ctrl+Maiusc+K| B[Palette: comandi e navigazione]
  B -->|scrive| C[Elenco filtrato]
  C -->|↑ ↓ e Invio, o clic| D[Comando eseguito, palette chiusa]
  B -->|Esc| A
```

## Passi

I passi usano questi aiuti, da definire una volta:

```js
const palette = (page) => page.getByRole('dialog', { name: 'Palette comandi' });
```

### 1. Preme «Palette comandi» nella barra del titolo

Una finestra al centro: un campo, i comandi («Cerca nella posta», «Nuovo messaggio», «Sincronizza posta») e la navigazione. In fondo i tasti: ↑ ↓ per spostarsi, Invio per eseguire, Esc per chiudere.

![Preme «Palette comandi» nella barra del titolo](../screenshot/finestra-palette-comandi/01-palette.png)

Per un agente:

```js
await page.getByRole('button', { name: 'Palette comandi' }).click();
await palette(page).getByRole('option', { name: 'Nuovo messaggio' }).waitFor();
```

Comandi al backend: `search_suggestions`, `read_mail`, `mail_action`, `contacts_list`, `prefetch_mail`, `workspace_snapshot`, `list_mail`.

### 2. Scrive «cal»

L’elenco si riduce a «Calendario», già scelto.

![Scrive «cal»](../screenshot/finestra-palette-comandi/02-filtrata.png)

Per un agente:

```js
await palette(page).getByRole('combobox', { name: 'Palette comandi' }).fill('cal');
await palette(page).getByRole('option', { name: 'Calendario' }).waitFor();
```

### 3. Preme Invio

La palette si chiude e si apre il Calendario.

![Preme Invio](../screenshot/finestra-palette-comandi/03-calendario.png)

Per un agente:

```js
await page.keyboard.press('Enter');
await page.getByRole('main', { name: 'Calendario' }).waitFor();
```

Comandi al backend: `list_events`, `prefetch_mail`.

## Varianti e casi limite

- Tastiera: Ctrl+Maiusc+K apre la palette da qualsiasi pagina.
- Le voci: «Cerca nella posta», «Nuovo messaggio», «Sincronizza posta» e, sotto «Navigazione», Posta in arrivo, Calendario, Rubrica, Riunioni, Assistente, Attività, Impostazioni.
- Un testo che non trova nulla lascia l’elenco vuoto: Esc chiude senza fare niente.

## Codice

- [`desktop/src/App.tsx`](../../../desktop/src/App.tsx)
- [`desktop/src/ui/AppShell.tsx`](../../../desktop/src/ui/AppShell.tsx)
- [`desktop/src/components/Sidebar.tsx`](../../../desktop/src/components/Sidebar.tsx)
