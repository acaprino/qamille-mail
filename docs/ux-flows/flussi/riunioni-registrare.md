<!-- Pagina generata da docs/ux-flows/agente: si cambia la definizione del flusso, non questo file. -->

# Registrare una riunione

| | |
|---|---|
| Categoria | Riunioni |
| Pagina | Riunioni |
| Id | `riunioni-registrare` |
| Riproduzione | `node docs/ux-flows/agente/run.mjs riunioni-registrare` |

«Registra ora» registra il microfono e l’audio del computer. Mentre la registrazione è in corso un indicatore resta nella striscia di stato di ogni pagina; alla fine partono da sole la trascrizione e la sintesi.

## Punto di partenza

L’anteprima appena aperta: Posta in arrivo, con i dati di esempio.

## Mappa del flusso

```mermaid
flowchart TD
  A[Riunioni] -->|«Registra ora»| B[Nome facoltativo e dispositivi]
  B -->|«Registra»| C[In registrazione: tempo, livelli, Pausa, Termina]
  C -->|cambia pagina| D[Indicatore nella striscia di stato: clic per tornare]
  C -->|«Pausa» / «Riprendi»| C
  C -->|«Termina»| E[In elaborazione: trascrizione, poi sintesi]
  E --> F[Riunione tra le passate]
  A -->|evento del calendario → «Partecipa e registra»| C
```

## Passi

I passi usano questi aiuti, da definire una volta:

```js
const place = (page, name) => page.getByRole('navigation', { name: 'Navigazione principale' }).getByRole('button', { name });
const meetings = async (page) => {
  await place(page, 'Riunioni').click();
  await page.getByRole('button', { name: 'Registra ora' }).waitFor();
};
```

### 1. Apre Riunioni e preme «Registra ora»

Sotto il pulsante si apre un riquadro: un nome, facoltativo, e che cosa verrà registrato (microfono e audio del computer, con i dispositivi predefiniti).

![Apre Riunioni e preme «Registra ora»](../screenshot/riunioni-registrare/01-registra-ora.png)

Per un agente:

```js
await meetings(page);
await page.getByRole('button', { name: 'Registra ora' }).click();
await page.getByRole('dialog', { name: 'Registra ora' }).waitFor();
```

Comandi al backend: `search_suggestions`, `read_mail`, `mail_action`, `contacts_list`, `prefetch_mail`, `workspace_snapshot`, `list_events`.

### 2. Scrive un nome e preme «Registra»

La riunione compare tra quelle «In corso» e il dettaglio mostra la registrazione: tempo trascorso, livelli di microfono e audio del computer, «Pausa» e «Termina».

![Scrive un nome e preme «Registra»](../screenshot/riunioni-registrare/02-in-registrazione.png)

Per un agente:

```js
const dialog = page.getByRole('dialog', { name: 'Registra ora' });
await dialog.getByRole('textbox', { name: /Nome/ }).fill('Chiamata con il fornitore');
await dialog.getByRole('button', { name: 'Registra', exact: true }).click();
await page.getByRole('button', { name: 'Termina' }).waitFor();
```

Comandi al backend: `list_events`.

### 3. Passa alla Posta mentre registra

Sotto la barra del titolo una striscia di stato dice «Registrazione in corso», con il tempo trascorso e quanto audio è già salvato («Su disco»), e «Apri Meeting» riporta alla riunione.

![Passa alla Posta mentre registra](../screenshot/riunioni-registrare/03-indicatore.png)

Per un agente:

```js
await place(page, 'Posta').click();
await page.getByRole('heading', { name: 'Posta in arrivo', level: 1 }).waitFor();
```

Comandi al backend: `list_mail`, `prefetch_mail`.

### 4. Torna alla riunione e preme «Termina»

La registrazione si chiude e passa «In elaborazione»: prima la trascrizione, poi la sintesi.

![Torna alla riunione e preme «Termina»](../screenshot/riunioni-registrare/04-terminata.png)

Per un agente:

```js
await place(page, 'Riunioni').click();
await page.getByRole('list', { name: 'In corso' }).getByRole('button', { name: /^Chiamata con il fornitore/ }).click();
await page.getByRole('button', { name: 'Termina' }).click();
```

Comandi al backend: `list_events`, `prefetch_mail`.

## Varianti e casi limite

- Da un evento del Calendario con collegamento: «Partecipa e registra» apre la chiamata e avvia la registrazione con il nome dell’evento.
- Con una registrazione già in corso «Registra ora» è spento («Una registrazione è già in corso»).
- Chiudere Qamille mentre registra chiede conferma; se si conferma la registrazione viene terminata e salvata.
- Prima di una riunione in calendario compare un promemoria in una finestra a parte (Impostazioni → Riunioni → Promemoria).
- Microfono, audio del computer, lingua e motore di trascrizione si scelgono in Impostazioni → Riunioni.

## Nell’app installata

L’anteprima nel browser non mostra tutto ciò che fa l’app su Windows:

- La registrazione vera usa i dispositivi audio di Windows; l’anteprima la simula senza catturare audio.
- Il promemoria delle riunioni è una seconda finestra Tauri (`desktop/reminder.html`).

## Codice

- [`desktop/src/components/Meetings.tsx`](../../../desktop/src/components/Meetings.tsx)
- [`desktop/src/components/meetings/MeetingList.tsx`](../../../desktop/src/components/meetings/MeetingList.tsx)
- [`desktop/src/components/meetings/MeetingDetailView.tsx`](../../../desktop/src/components/meetings/MeetingDetailView.tsx)
- [`desktop/src/lib/meetings.ts`](../../../desktop/src/lib/meetings.ts)
- [`desktop/tests/meetings.mjs`](../../../desktop/tests/meetings.mjs)
- [`docs/meetings-specifica.md`](../../../docs/meetings-specifica.md)
- [`desktop/src/components/meetings/RecordNow.tsx`](../../../desktop/src/components/meetings/RecordNow.tsx)
- [`desktop/src/components/meetings/MeetingLive.tsx`](../../../desktop/src/components/meetings/MeetingLive.tsx)
- [`desktop/src/components/meetings/MeetingRecordingIndicator.tsx`](../../../desktop/src/components/meetings/MeetingRecordingIndicator.tsx)
