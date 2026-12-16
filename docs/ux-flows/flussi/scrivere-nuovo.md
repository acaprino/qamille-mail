<!-- Pagina generata da docs/ux-flows/agente: si cambia la definizione del flusso, non questo file. -->

# Scrivere e inviare un nuovo messaggio

| | |
|---|---|
| Categoria | Posta: scrivere |
| Pagina | Posta |
| Id | `scrivere-nuovo` |
| Riproduzione | `node docs/ux-flows/agente/run.mjs scrivere-nuovo` |

Il compositore si apre in basso, sopra la pagina, da qualsiasi punto dell’app. Ogni modifica si salva da sola nelle bozze. «Invia» si accende quando c’è almeno un destinatario; dopo l’invio resta qualche secondo per annullare.

## Punto di partenza

L’anteprima appena aperta: Posta in arrivo, con i dati di esempio.

## Mappa del flusso

```mermaid
flowchart TD
  A[Qualsiasi pagina] -->|«Nuovo messaggio», o N| B[Compositore vuoto: «Salvato nelle bozze»]
  B -->|scrive destinatari, oggetto, testo| C[Bozza salvata a ogni modifica]
  C -->|«Invia»| D[Compositore chiuso, avviso con «Annulla»]
  D -->|«Annulla»| C
  D -->|il tempo scade| E[Messaggio in Inviati]
  D -->|l’invio fallisce| H[Avviso con l’errore e «Ignora l’azione non riuscita»]
  C -->|«Elimina bozza»| F[Bozza scartata]
  C -->|«Salva e chiudi la bozza»| G[Bozza in Bozze]
```

## Passi

I passi usano questi aiuti, da definire una volta:

```js
const composer = (page) => page.locator('.composer-panel');
```

### 1. Preme «Nuovo messaggio» nella barra del titolo

Il compositore si apre in basso: mittente già scelto, campi A e Oggetto, barra di formattazione, corpo, e in fondo Invia (spento), Allega file, Firma, Elimina bozza. In fondo alla finestra compare la scheda della bozza.

![Preme «Nuovo messaggio» nella barra del titolo](../screenshot/scrivere-nuovo/01-compositore-vuoto.png)

Per un agente:

```js
await page.getByRole('button', { name: 'Nuovo messaggio' }).click();
await composer(page).getByRole('textbox', { name: 'Corpo del messaggio' }).waitFor();
```

Comandi al backend: `list_mail`, `legacy_local_status`, `activity_available`, `activity_recent`, `activity_unseen_errors`, `search_suggestions`, `read_mail`, `mail_action`, `contacts_list`, `prefetch_mail`, `create_draft`, `workspace_snapshot`.

### 2. Scrive un indirizzo in «A» e lo conferma con Invio

L’indirizzo diventa un’etichetta nel campo. Mentre si scrive, la rubrica propone i contatti che corrispondono.

![Scrive un indirizzo in «A» e lo conferma con Invio](../screenshot/scrivere-nuovo/02-destinatario.png)

Per un agente:

```js
const to = composer(page).getByRole('combobox', { name: 'A', exact: true });
await to.fill('maria@client-example.com');
await to.press('Enter');
```

Comandi al backend: `contacts_suggest`.

### 3. Scrive l’oggetto e il testo

Lo stato in testa passa da «Modifiche non salvate» a «Salvato nelle bozze»; «Invia» è acceso.

![Scrive l’oggetto e il testo](../screenshot/scrivere-nuovo/03-messaggio-scritto.png)

Per un agente:

```js
await composer(page).getByRole('textbox', { name: 'Oggetto' }).fill('Budget Q4: i miei commenti');
const body = composer(page).getByRole('textbox', { name: 'Corpo del messaggio' });
await body.click();
await page.keyboard.type('Ciao Maria, ho letto la proposta: il budget va bene, sposterei il lancio di una settimana.');
await composer(page).getByText('Salvato nelle bozze').waitFor();
```

Comandi al backend: `save_draft`, `workspace_snapshot`.

### 4. Preme «Invia»

Il compositore si chiude e in basso compare l’avviso dell’invio con «Annulla» e il tempo rimasto.

![Preme «Invia»](../screenshot/scrivere-nuovo/04-inviato-annullabile.png)

Per un agente:

```js
await composer(page).getByRole('button', { name: 'Invia', exact: true }).click();
await page.getByRole('region', { name: 'Azioni recenti sulle email' }).waitFor();
```

Comandi al backend: `queue_draft_action`, `workspace_snapshot`, `prefetch_mail`.

### 5. Lascia scadere il tempo per annullare

Nell’app il messaggio parte e si ritrova in Inviati. L’anteprima non può inviare: l’avviso resta, con l’errore e «Ignora l’azione non riuscita». È lo stesso stato che l’app mostra quando un invio fallisce (rete assente, Gmail che rifiuta).

![Lascia scadere il tempo per annullare](../screenshot/scrivere-nuovo/05-invio-non-riuscito.png)

Per un agente:

```js
await page.clock.fastForward(15000);
await page.getByRole('button', { name: 'Ignora l’azione non riuscita' }).waitFor();
```

Comandi al backend: `workspace_snapshot`.

## Varianti e casi limite

- Tastiera, con «Scorciatoie a un tasto» attive: `N` apre un nuovo messaggio. Palette dei comandi: «Nuovo messaggio».
- «Cc» e «Ccn» aggiungono i loro campi. «Da» sceglie la casella o un alias configurato in Impostazioni → Firme e alias.
- «Annulla» nell’avviso riapre il compositore con il messaggio com’era.
- Un invio non riuscito resta nell’avviso e in Cronologia delle attività; la bozza non va persa.
- Un collegamento `mailto:` (dal sistema o da «Scrivi» nella Rubrica) apre il compositore già compilato.
- Chiudere la finestra con un invio in attesa chiede conferma.

## Codice

- [`desktop/src/components/Composer.tsx`](../../../desktop/src/components/Composer.tsx)
- [`desktop/src/components/ComposerDock.tsx`](../../../desktop/src/components/ComposerDock.tsx)
- [`desktop/src/ui/DraftTabs.tsx`](../../../desktop/src/ui/DraftTabs.tsx)
- [`desktop/src/lib/composer.ts`](../../../desktop/src/lib/composer.ts)
- [`desktop/src/App.tsx`](../../../desktop/src/App.tsx)
