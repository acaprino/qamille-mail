<!-- Pagina generata da docs/ux-flows/agente: si cambia la definizione del flusso, non questo file. -->

# Vedere che cosa ha fatto Qamille

| | |
|---|---|
| Categoria | Attività |
| Pagina | Attività |
| Id | `attivita-cronologia` |
| Riproduzione | `node docs/ux-flows/agente/run.mjs attivita-cronologia` |

Tutto ciò che Qamille fa da sé o su richiesta (azioni sulla posta, sincronizzazioni, indicizzazione, errori) finisce nella cronologia. Il pannello nella barra laterale mostra ciò che è in corso e le ultime cose; la pagina le mostra tutte, con i filtri. Un numero accanto alla voce segnala errori non ancora visti.

## Punto di partenza

L’anteprima appena aperta: Posta in arrivo, con i dati di esempio.

## Mappa del flusso

```mermaid
flowchart TD
  A[Barra laterale → «Cronologia delle attività»] --> B[Pannello: In corso, Recenti]
  B -->|clic su un’attività| C[Il posto a cui si riferisce]
  B -->|«Vedi tutta l’attività»| D[Pagina «Attività»]
  D -->|Tutto / Azioni / Eventi / Errori| E[Elenco filtrato]
  D -->|«Carica altri»| F[Attività più vecchie]
  E -->|nessuna| G[«Niente in questa categoria.»]
```

## Passi

### 1. Fa clic su «Cronologia delle attività» nella barra laterale

In fondo alla barra laterale si apre il pannello «Attività»: ciò che è in corso, quando c’è, e sotto «Recenti» le ultime cose finite, con l’ora. Aprendolo, gli errori risultano visti e il numero accanto alla voce sparisce.

![Fa clic su «Cronologia delle attività» nella barra laterale](../screenshot/attivita-cronologia/01-pannello.png)

Per un agente:

```js
await page.locator('[data-activity=toggle]').click();
await page.locator('#activity-panel').waitFor();
```

Comandi al backend: `search_suggestions`, `read_mail`, `mail_action`, `contacts_list`, `prefetch_mail`, `workspace_snapshot`, `activity_mark_seen`, `list_mail`, `activity_available`, `activity_recent`, `activity_unseen_errors`.

### 2. Preme «Vedi tutta l’attività»

La pagina «Attività» elenca tutta la cronologia per giorno, dal più recente, con il filtro per tipo (Tutto, Azioni, Eventi, Errori).

![Preme «Vedi tutta l’attività»](../screenshot/attivita-cronologia/02-pagina.png)

Per un agente:

```js
await page.getByRole('button', { name: 'Vedi tutta l’attività' }).click();
await page.getByRole('group', { name: 'Filtra l’attività' }).waitFor();
```

Comandi al backend: `activity_page`, `activity_mark_seen`, `prefetch_mail`.

### 3. Sceglie il filtro «Errori»

Restano solo gli errori, ognuno con ciò che non è riuscito e perché.

![Sceglie il filtro «Errori»](../screenshot/attivita-cronologia/03-errori.png)

Per un agente:

```js
await page.getByRole('group', { name: 'Filtra l’attività' }).getByRole('button', { name: 'Errori' }).click();
```

Comandi al backend: `activity_page`, `activity_mark_seen`.

## Varianti e casi limite

- Menu utente in fondo alla barra laterale → «Cronologia delle attività» porta nello stesso posto. Palette dei comandi: «Attività».
- Con la barra laterale ridotta o a cassetto non c’è il pannello: la voce apre direttamente la pagina.
- Un’attività ferma da minuti lo dice: «Nessun aggiornamento da alcuni minuti».
- Le azioni ancora annullabili stanno nell’avviso in basso, non qui: vedi [Completare, archiviare o cestinare](posta-completare-archiviare.md).

## Codice

- [`desktop/src/components/ActivityCenter.tsx`](../../../desktop/src/components/ActivityCenter.tsx)
- [`desktop/src/components/ActivityPage.tsx`](../../../desktop/src/components/ActivityPage.tsx)
- [`desktop/src/lib/activity.ts`](../../../desktop/src/lib/activity.ts)
- [`desktop/src/lib/activity-center.ts`](../../../desktop/src/lib/activity-center.ts)
- [`desktop/src/lib/activity-log.ts`](../../../desktop/src/lib/activity-log.ts)
