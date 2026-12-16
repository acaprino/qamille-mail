<!-- Pagina generata da docs/ux-flows/agente: si cambia la definizione del flusso, non questo file. -->

# Impostazioni: colori e densità

| | |
|---|---|
| Categoria | Impostazioni |
| Pagina | Impostazioni › Colori e densità |
| Id | `impostazioni-colori` |
| Riproduzione | `node docs/ux-flows/agente/run.mjs impostazioni-colori` |

L’aspetto è di Sigrid; di Qamille si scelgono l’accento, il tono dei colori e la densità. Ogni scelta si applica subito a tutta l’app, senza salvare.

## Punto di partenza

L’anteprima appena aperta: Posta in arrivo, con i dati di esempio.

## Mappa del flusso

```mermaid
flowchart TD
  A[Impostazioni → «Colori e densità»] --> B[Colore di accento: 18 colori]
  A --> C[Tono: Tenue, Equilibrato, Vivace]
  A --> D[Densità: Compatta, Normale, Ampia]
  B --> E[Tutta l’interfaccia cambia subito]
  C --> E
  D --> E
  B -->|«Blu oceano di Qamille»| F[Torna all’accento predefinito]
```

## Passi

I passi usano questi aiuti, da definire una volta:

```js
const sidebar = (page) => page.getByRole('navigation', { name: 'Barra laterale' });
const settings = async (page, section) => {
  await sidebar(page).getByRole('button', { name: 'Impostazioni' }).click();
  await page.getByRole('heading', { name: 'Impostazioni', level: 1 }).waitFor();
  if (section) await sidebar(page).getByRole('button', { name: section, exact: true }).click();
};
const main = (page) => page.getByRole('main', { name: 'Impostazioni' });
```

### 1. Apre Impostazioni → «Colori e densità»

Tre gruppi di scelte: Colore di accento, Tono, Densità. Il pulsante «Blu oceano di Qamille» è spento finché l’accento è quello predefinito.

![Apre Impostazioni → «Colori e densità»](../screenshot/impostazioni-colori/01-colori.png)

Per un agente:

```js
await settings(page, 'Colori e densità');
await main(page).getByRole('radiogroup', { name: 'Colore di accento' }).waitFor();
```

Comandi al backend: `read_mail`, `mail_action`, `contacts_list`, `prefetch_mail`, `workspace_snapshot`, `app_edition`, `server_llm_status`.

### 2. Sceglie l’accento «Smeraldo»

Pulsanti, voce attiva della barra laterale e tinte delle superfici passano subito al nuovo colore.

![Sceglie l’accento «Smeraldo»](../screenshot/impostazioni-colori/02-accento.png)

Per un agente:

```js
// Sigrid's radio: the <input> is visually hidden, the click goes on its <label>.
await main(page).getByRole('radiogroup', { name: 'Colore di accento' }).locator('label', { has: page.getByRole('radio', { name: 'Smeraldo' }) }).click();
```

### 3. Sceglie la densità «Ampia»

Righe e controlli diventano più alti in tutta l’app.

![Sceglie la densità «Ampia»](../screenshot/impostazioni-colori/03-densita.png)

Per un agente:

```js
await main(page).getByRole('radiogroup', { name: 'Densità' }).getByText('Ampia', { exact: true }).click();
```

## Varianti e casi limite

- La scelta resta salvata su questo computer.
- Chiaro e scuro si scelgono in Generali → «Aspetto» o dalla barra del titolo.

## Codice

- [`desktop/src/components/Settings.tsx`](../../../desktop/src/components/Settings.tsx)
- [`desktop/src/ui/LookSettings.tsx`](../../../desktop/src/ui/LookSettings.tsx)
- [`desktop/src/theme/look.ts`](../../../desktop/src/theme/look.ts)
- [`desktop/src/theme/apply-look.ts`](../../../desktop/src/theme/apply-look.ts)
