<!-- Pagina generata da docs/ux-flows/agente: si cambia la definizione del flusso, non questo file. -->

# Riassumere un messaggio con l’IA

| | |
|---|---|
| Categoria | Posta: leggere e organizzare |
| Pagina | Posta in arrivo |
| Id | `posta-riassunto` |
| Riproduzione | `node docs/ux-flows/agente/run.mjs posta-riassunto` |

«Riassumi con l’IA» mette un riassunto sopra il testo del messaggio aperto. Lo scrive il provider scelto in Impostazioni → Assistente.

## Punto di partenza

L’anteprima appena aperta: Posta in arrivo, con i dati di esempio.

## Mappa del flusso

```mermaid
flowchart TD
  A[Messaggio aperto] -->|«Riassumi con l’IA»| B[«Preparazione del riassunto…»]
  B --> C[Riassunto sopra il testo]
  B -->|provider non raggiungibile| E[Avviso d’errore]
  C -->|«Nascondi riassunto»| A
```

## Passi

I passi usano questi aiuti, da definire una volta:

```js
const row = (page, subject) => page.locator('.mail-row', { hasText: subject }).locator('[data-slot=item-row-button]');
```

### 1. Apre «Q4 proposal» e preme «Riassumi con l’IA»

Sopra il testo compare il blocco «Riassunto del messaggio»; il pulsante diventa «Nascondi riassunto».

![Apre «Q4 proposal» e preme «Riassumi con l’IA»](../screenshot/posta-riassunto/01-riassunto.png)

Per un agente:

```js
await row(page, 'Q4 proposal').click();
await page.getByRole('button', { name: 'Riassumi con l’IA' }).click();
await page.getByRole('heading', { name: 'Riassunto del messaggio' }).waitFor();
```

Comandi al backend: `search_suggestions`, `read_mail`, `mail_action`, `contacts_list`, `prefetch_mail`, `workspace_snapshot`, `list_mail`, `summarize_mail`.

### 2. Preme «Nascondi riassunto»

Il blocco sparisce e il messaggio torna com’era.

![Preme «Nascondi riassunto»](../screenshot/posta-riassunto/02-nascosto.png)

Per un agente:

```js
await page.getByRole('button', { name: 'Nascondi riassunto' }).click();
await page.getByRole('button', { name: 'Riassumi con l’IA' }).waitFor();
```

## Varianti e casi limite

- Con il provider «Regole integrate · offline» il riassunto è locale e breve, come nell’anteprima.
- Se il provider chiede un consenso o una chiave che manca, l’errore rimanda alle impostazioni.

## Codice

- [`desktop/src/components/Reader.tsx`](../../../desktop/src/components/Reader.tsx)
- [`desktop/src/components/Settings.tsx`](../../../desktop/src/components/Settings.tsx)
