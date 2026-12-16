<!-- Pagina generata da docs/ux-flows/agente: si cambia la definizione del flusso, non questo file. -->

# Impostazioni generali: nome, lingua, posta e interfaccia

| | |
|---|---|
| Categoria | Impostazioni |
| Pagina | Impostazioni › Generali |
| Id | `impostazioni-generali` |
| Riproduzione | `node docs/ux-flows/agente/run.mjs impostazioni-generali` |

Le Impostazioni hanno le loro sezioni nella barra laterale, al posto delle cartelle. «Generali» raccoglie identità e lingua, posta e interfaccia e, nell’app installata, le opzioni di Windows. Le modifiche di un modulo restano in sospeso finché non si preme «Salva modifiche»; uscire prima apre la domanda «Vuoi salvare le modifiche?».

## Punto di partenza

L’anteprima appena aperta: Posta in arrivo, con i dati di esempio.

## Mappa del flusso

```mermaid
flowchart TD
  A[Barra laterale → «Impostazioni»] --> B[Sezione «Generali»]
  B -->|cambia un campo| C[«Salva modifiche» acceso]
  C -->|«Salva modifiche»| D[«Impostazioni salvate»]
  C -->|«Annulla modifiche»| B
  C -->|va in un’altra pagina| E{«Vuoi salvare le modifiche?»}
  E -->|«Salva»| D
  E -->|«Annulla modifiche»| F[La pagina scelta, modifiche perse]
  E -->|«Continua a modificare»| C
  B -->|Lingua, Aspetto, Scorciatoie a un tasto| G[Si applicano subito]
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

### 1. Fa clic su «Impostazioni» in fondo alla barra laterale

La barra laterale mostra le sezioni in quattro gruppi (Generale, Posta, Intelligenza, Moduli). Si apre «Generali»: «Identità e lingua» e «Posta e interfaccia». «Salva modifiche» è spento.

![Fa clic su «Impostazioni» in fondo alla barra laterale](../screenshot/impostazioni-generali/01-generali.png)

Per un agente:

```js
await settings(page);
await main(page).getByRole('group', { name: 'Identità e lingua' }).waitFor();
```

Comandi al backend: `search_suggestions`, `read_mail`, `mail_action`, `contacts_list`, `prefetch_mail`, `workspace_snapshot`, `app_edition`, `server_llm_status`.

### 2. Cambia «Il tuo nome»

«Salva modifiche» si accende e accanto compare «Annulla modifiche».

![Cambia «Il tuo nome»](../screenshot/impostazioni-generali/02-modifica-in-sospeso.png)

Per un agente:

```js
await main(page).getByRole('textbox', { name: 'Il tuo nome' }).fill('Alex Conti');
await main(page).getByRole('button', { name: 'Salva modifiche' }).waitFor();
```

### 3. Fa clic su «Posta» nella barra del titolo senza salvare

La finestra «Vuoi salvare le modifiche?» offre tre scelte: «Annulla modifiche», «Continua a modificare» e «Salva».

![Fa clic su «Posta» nella barra del titolo senza salvare](../screenshot/impostazioni-generali/03-modifiche-non-salvate.png)

Per un agente:

```js
await page.getByRole('navigation', { name: 'Navigazione principale' }).getByRole('button', { name: 'Posta' }).click();
await page.getByRole('dialog', { name: 'Vuoi salvare le modifiche?' }).waitFor();
```

### 4. Preme «Salva»

Le impostazioni vengono salvate, un avviso lo conferma e si arriva alla pagina scelta.

![Preme «Salva»](../screenshot/impostazioni-generali/04-salvate.png)

Per un agente:

```js
await page.getByRole('dialog', { name: 'Vuoi salvare le modifiche?' }).getByRole('button', { name: 'Salva', exact: true }).click();
await page.getByRole('heading', { name: 'Posta in arrivo', level: 1 }).waitFor();
```

Comandi al backend: `save_settings`, `workspace_snapshot`, `list_mail`, `prefetch_mail`.

### 5. Torna in Impostazioni e apre «Tempo per annullare»

I tempi possibili per annullare un’azione o un invio: 5, 10, 15, 20 o 30 secondi.

![Torna in Impostazioni e apre «Tempo per annullare»](../screenshot/impostazioni-generali/05-tempo-per-annullare.png)

Per un agente:

```js
await page.clock.fastForward(8000);
await settings(page);
await main(page).getByRole('combobox', { name: 'Tempo per annullare' }).click();
await page.getByRole('option').first().waitFor();
```

Comandi al backend: `app_edition`, `server_llm_status`, `prefetch_mail`.

## Varianti e casi limite

- Menu utente in fondo alla barra laterale → «Impostazioni», o palette dei comandi → «Impostazioni».
- «Lingua», «Aspetto» e «Scorciatoie a un tasto» si applicano subito, senza «Salva modifiche».
- «Fuso orario» apre una ricerca per città o fuso; «Formato regionale» decide come si scrivono date e numeri.
- «Aspetto»: Automatico (come Windows), Chiaro, Scuro. Il pulsante «Attiva o disattiva l’aspetto scuro» nella barra del titolo passa da chiaro a scuro e viceversa.
- Chiudere la finestra con modifiche in sospeso apre la stessa domanda.

## Nell’app installata

L’anteprima nel browser non mostra tutto ciò che fa l’app su Windows:

- Nell’app installata «Generali» ha anche: «Chiudendo la finestra, Qamille resta nell’area di notifica», «Avvia Qamille all’accesso a Windows», le «Notifiche di Windows» (posta nuova, invii programmati non riusciti, accessi da rinnovare) e «Link mailto degli altri programmi».

## Codice

- [`desktop/src/components/Settings.tsx`](../../../desktop/src/components/Settings.tsx)
- [`desktop/src/components/UnsavedDialog.tsx`](../../../desktop/src/components/UnsavedDialog.tsx)
- [`desktop/src/components/DesktopSettings.tsx`](../../../desktop/src/components/DesktopSettings.tsx)
- [`desktop/src/components/NotificationSettings.tsx`](../../../desktop/src/components/NotificationSettings.tsx)
- [`desktop/src/components/MailtoSettings.tsx`](../../../desktop/src/components/MailtoSettings.tsx)
- [`desktop/src/lib/regional.ts`](../../../desktop/src/lib/regional.ts)
