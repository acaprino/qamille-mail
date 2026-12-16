<!-- Pagina generata da docs/ux-flows/agente: si cambia la definizione del flusso, non questo file. -->

# Passare all’aspetto scuro

| | |
|---|---|
| Categoria | Finestra e navigazione |
| Pagina | Finestra |
| Id | `finestra-aspetto-scuro` |
| Riproduzione | `node docs/ux-flows/agente/run.mjs finestra-aspetto-scuro` |

L’aspetto chiaro o scuro si cambia con un clic da qualsiasi pagina; i colori dell’accento e la densità si scelgono nelle impostazioni.

## Punto di partenza

L’anteprima appena aperta: Posta in arrivo, con i dati di esempio.

## Mappa del flusso

```mermaid
flowchart LR
  A[Aspetto chiaro] -->|«Attiva o disattiva l’aspetto scuro»| B[Aspetto scuro]
  B -->|lo stesso pulsante| A
```

## Passi

### 1. Preme il pulsante con la luna nella barra del titolo

Tutta la finestra passa all’aspetto scuro: barra del titolo, barra laterale, elenco e messaggio.

![Preme il pulsante con la luna nella barra del titolo](../screenshot/finestra-aspetto-scuro/01-scuro.png)

Per un agente:

```js
await page.getByRole('button', { name: 'Attiva o disattiva l’aspetto scuro' }).click();
```

Comandi al backend: `search_suggestions`, `read_mail`, `prefetch_mail`, `mail_action`, `contacts_list`, `workspace_snapshot`, `list_mail`.

### 2. Lo preme di nuovo

Torna l’aspetto chiaro.

![Lo preme di nuovo](../screenshot/finestra-aspetto-scuro/02-chiaro.png)

Per un agente:

```js
await page.getByRole('button', { name: 'Attiva o disattiva l’aspetto scuro' }).click();
```

## Varianti e casi limite

- La scelta resta al prossimo avvio.
- Tema, accento e densità: [Impostazioni: colori e densità](impostazioni-colori.md).
- Il corpo di un messaggio HTML, scritto per un fondo bianco, nell’aspetto scuro si vede invertito in blocco; le immagini restano con i loro colori.

## Nell’app installata

L’anteprima nel browser non mostra tutto ciò che fa l’app su Windows:

- All’avvio l’app applica il tema prima di mostrare la finestra, così non si vede un lampo chiaro (`theme-boot.js`).

## Codice

- [`desktop/src/App.tsx`](../../../desktop/src/App.tsx)
- [`desktop/src/ui/AppShell.tsx`](../../../desktop/src/ui/AppShell.tsx)
- [`desktop/src/components/Sidebar.tsx`](../../../desktop/src/components/Sidebar.tsx)
- [`desktop/src/theme/`](../../../desktop/src/theme/)
- [`desktop/public/theme-boot.js`](../../../desktop/public/theme-boot.js)
