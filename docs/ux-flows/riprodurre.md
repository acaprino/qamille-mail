# Come riprodurre i flussi

Questa guida è per chi ripete un flusso, umano o agente: avviare l’anteprima, lanciare i flussi, scriverne uno nuovo,
leggere ciò che l’anteprima non sa fare. L’indice dei flussi è nel [README](README.md).

I flussi girano sull’**anteprima nel browser**: l’interfaccia di Qamille servita da Vite, con un backend finto
(`desktop/src/lib/preview.ts`) che risponde con i dati di esempio di `desktop/src/lib/sample.json`. Non c’è Tauri, non c’è
Rust, non c’è posta vera.

## 1. Avviare l’anteprima

L’anteprima è `vite dev`. Dove vale la regola del proprietario «niente si compila su questa macchina» (CLAUDE.md), un
agente la avvia solo se il proprietario l’ha chiesto o permesso in quel lavoro: `vite dev` e la build di Sigrid sono
compilazioni.

In `desktop/`:

```sh
npm ci                     # una volta: le dipendenze di desktop/, Playwright compreso
npm run dev                # predev: artcraft:sync e sigrid:sync, poi Vite su http://127.0.0.1:1420
```

Il `develop` di Qamille segue il `develop` di Sigrid (AGENTS.md, «Sigrid»): per lavorare su `develop` serve un checkout
di Sigrid su `develop`, passato al sync con `SIGRID_DIR`:

```sh
git clone --depth 1 --branch develop https://github.com/acaprino/sigrid ../../sigrid
(cd ../../sigrid && npm ci)
SIGRID_DIR=../../sigrid npm run sigrid:sync
npx vite --host 127.0.0.1  # come npm run dev, senza rifare i sync
```

La porta è fissa (`strictPort`, 1420). Senza la copia di Sigrid, Vite si ferma con «Sigrid manca».

Se `artcraft:sync` non raggiunge GitHub, l’anteprima funziona lo stesso: i motori di ArtCraft servono solo all’anteprima
degli allegati. Se `sigrid:sync` non raggiunge le release di Sigrid, resta la strada di `SIGRID_DIR`.

## 2. Lanciare i flussi

Dalla radice del repository, con l’anteprima avviata:

```sh
node docs/ux-flows/agente/run.mjs                  # tutti i flussi
node docs/ux-flows/agente/run.mjs posta-leggere    # uno (l’id è nella tabella in testa alla sua pagina)
node docs/ux-flows/agente/run.mjs impostazioni-    # tutti quelli il cui id comincia così
node docs/ux-flows/agente/run.mjs --no-docs avvio- # solo gli screenshot, senza riscrivere le pagine
```

Per ogni flusso il runner apre un contesto nuovo del browser (dati di esempio intatti), esegue i passi, salva uno
screenshot per passo in `screenshot/<id>/`, annota i comandi che ogni passo ha chiesto al backend e riscrive
`flussi/<id>.md`. Alla fine riscrive `README.md`, tranne con `--no-docs`. Se un passo non trova ciò che aspetta, il flusso fallisce, la sua
pagina non si riscrive e il runner esce con 1.

| Variabile | A che cosa serve |
|---|---|
| `QAMILLE_PREVIEW_URL` | Un’anteprima su un altro indirizzo (predefinito `http://127.0.0.1:1420`). |
| `QAMILLE_BROWSER` | Il percorso di un Chromium da usare. Senza: Edge su Windows, il Chromium di Playwright altrove. Nei container cloud di Claude Code: `/opt/pw-browsers/chromium`. |
| `QAMILLE_FLOW_DEBUG` | Un selettore (per esempio `body`): quando un flusso fallisce salva `screenshot/<id>/FAILED.png` e stampa l’albero di accessibilità di quel selettore. |

Gli screenshot sono 1280×800 a densità 1, PNG pieni. Prima di un commit si riducono a 256 colori, circa un terzo del
peso: `python docs/ux-flows/agente/riduci-png.py` (serve Pillow). Il runner li riscrive pieni a ogni giro.

I flussi non sono test di Verify e non entrano in CI: sono documentazione che si rigenera quando l’interfaccia cambia.

## 3. Che cosa resta uguale a ogni giro

- **L’orologio parte** dal 3 novembre 2026, 9:30 ora di Roma (`NOW` e `page.clock.install` in `agente/harness.mjs`),
  poi scorre: i messaggi di esempio sono del 2 novembre, così le date si leggono uguali. Per far avanzare il tempo di
  colpo dentro un passo:
  `await page.clock.fastForward(15000)` (serve, per esempio, a chiudere la finestra di 5 secondi di «Annulla»).
- **Lingua e fuso**: `it-IT`, `Europe/Rome`. L’interfaccia è in italiano; i dati di esempio sono in inglese.
- **Movimento ridotto** (`reducedMotion: 'reduce'`): niente transizioni a metà negli screenshot.
- **Il puntatore** esce dalla pagina prima di ogni screenshot, così non resta un suggerimento aperto. Un passo che apre un
  sottomenu passandoci sopra dichiara `keepPointer: true`.
- **Ogni flusso parte da zero**: Posta in arrivo con «Q4 proposal: can you review by Thursday?» aperto, a meno che `before` dica altro.

## 4. Com’è fatto un flusso

I flussi stanno in `agente/flussi/*.mjs`, un file per categoria; ogni file esporta un array di flussi e `helpers`, gli
aiuti che i suoi passi chiamano (la pagina del flusso li stampa prima dei passi). Le pagine `.md` si generano da lì: si
cambia la definizione, non la pagina.

```js
{
  id: 'posta-leggere',              // unico; nome della pagina e della cartella degli screenshot
  title: 'Leggere un messaggio',
  category: 'Posta: leggere e organizzare', // una di CATEGORIES in agente/pagine.mjs, che dà l’ordine dell’indice
  page: 'Posta in arrivo',          // dove comincia: il raggruppamento «Per pagina» dell’indice
  summary: '…',                     // una riga per l’indice
  goal: '…',                        // il paragrafo in testa alla pagina
  before: '…',                      // facoltativo: il punto di partenza, se non è la Posta in arrivo appena aperta
  init: (arg) => { … },             // facoltativo: eseguito nella pagina prima dell’app (page.addInitScript)
  initArg: { … },                   // facoltativo: l’argomento di init
  ready: false,                     // facoltativo: non aspettare la posta (le schermate di accesso)
  viewport: { width, height },      // facoltativo: un’altra finestra
  dark: true,                       // facoltativo: aspetto scuro del sistema
  diagram: `flowchart TD …`,        // la mappa del flusso, in Mermaid
  steps: [
    {
      user: 'Apre il messaggio',    // che cosa fa la persona: il titolo del passo
      see: 'Il messaggio si apre…', // che cosa vede dopo
      shot: 'aperto',               // nome dello screenshot (senza: nessuno screenshot)
      settle: 800,                  // facoltativo: millisecondi di attesa prima dello screenshot (predefinito 300)
      keepPointer: true,            // facoltativo: il puntatore resta dov’è
      run: async (page) => { … },   // il passo, con Playwright: ogni passo aspetta ciò che deve vedere
    },
  ],
  variants: ['…'],                  // varianti e casi limite, in parole
  native: ['…'],                    // ciò che l’app installata fa e l’anteprima no
  sources: ['desktop/src/…'],       // il codice da leggere
}
```

Per aggiungere un flusso: scegli il file della sua categoria, scrivi la definizione, lancia
`node docs/ux-flows/agente/run.mjs <id>`, guarda gli screenshot, riduci i PNG. Una categoria nuova si aggiunge a
`CATEGORIES` in `agente/pagine.mjs`.

Il corpo di `run` è ciò che la pagina mostra come «Per un agente»: scrivilo come lo scriverebbe chi lo ripete a mano,
con ruoli e nomi accessibili (`getByRole`, `getByLabel`), un’attesa esplicita alla fine e un commento in inglese solo per
il perché.

## 5. I ganci dell’anteprima

`init` imposta, prima che l’app parta, le variabili con cui `desktop/src/lib/preview.ts` e i file `preview-*.ts` accanto
cambiano le risposte. Le più usate:

| Gancio | Effetto |
|---|---|
| `window.__previewServer` | Edizione e server: `{ edition: 'professional' }` mostra la schermata di accesso; `probe` (`'unreachable'`, `'incompatible'`…), `login` (`'wrong'`, `'temporary'`, `'limit'`), `signup`, `password_reset`, `google`, `connected`, `llm`, `sync`, `billing`… Il codice di verifica dell’anteprima è sempre `12345678`. |
| `window.__previewVault` | Le credenziali: `{ state: 'locked', transfer: true, passphrase }` simula una cartella portata da un altro computer; anche `'damaged'`, `'unavailable'`, `'storage'`. |
| `window.__previewRowMenu` | Il menu nativo del tasto destro su una riga: `{ calls: [], choice: 'archive' }` registra le chiamate e sceglie la voce. |
| `window.__previewCommandFail` | `{ comando: 'messaggio' }`: quel comando fallisce con quel messaggio (si toglie con `delete`). |
| `window.__previewCommandDelay`, `__previewCommandBarrier` | Rallentano un comando o lo tengono fermo fino a una promessa: per fotografare uno stato di attesa. |
| `window.__previewCalls` | Solo lettura: i comandi a cui l’anteprima ha risposto, in ordine. Il runner ne ricava «Comandi al backend». |

L’elenco completo, con il significato di ogni campo, è nei commenti di `declare global` in `preview.ts`, `preview-vault.ts` e `row-menu.ts` (tutti in `desktop/src/lib/`).

## 6. Selettori: ciò che non è ovvio

L’interfaccia è fatta solo di componenti di Sigrid. Qualche cosa da sapere per trovarli:

- **Righe della posta**: `.mail-row` filtrata per testo, poi `[data-slot=item-row-button]` per aprirla. I pulsanti
  accanto (Completa, Fissa) sono fratelli del pulsante della riga.
- **Caselle di spunta e radio**: l’`<input>` di Sigrid è nascosto alla vista. Si fa clic su `[data-slot=checkbox]`, sul
  testo dell’etichetta o sul `<label>` che contiene il radio; `getByRole('checkbox')` serve per leggere lo stato.
- **Navigazione**: le cinque pagine sono in `navigation "Navigazione principale"`; cartelle, sezioni delle impostazioni,
  attività e impostazioni sono in `navigation "Barra laterale"`.
- **Compositore**: `.composer-panel`; le bozze aperte in basso sono `.composer-dock`.
- **Ricerca**: il campo è `searchbox "Cerca email"` (si legge «Cerca nella posta»), il pannello sotto è
  `#search-filters-popover`.
- **Attività**: la voce «Cronologia delle attività» in fondo alla barra laterale è `[data-activity=toggle]` e apre il
  pannello `#activity-panel`.
- **Annulla**: l’avviso dopo un’azione sulla posta è in `region "Azioni recenti sulle email"` e resta 5 secondi.
- **Finestre di dialogo**: le conferme di eliminazione sono `dialog` (non `alertdialog`) con il nome che comincia con la
  domanda, per esempio `/^Eliminare/`.
- **Testi**: si cerca per nome accessibile esatto quando un testo è anche parte di un altro (`{ exact: true }`: «Accedi»
  e «Accedi di nuovo agli account»).

## 7. Che cosa l’anteprima non sa fare

Lì dove l’anteprima si ferma, la pagina del flusso mostra ciò che si vede davvero e lo dice in «Nell’app installata».

- **Inviare posta**: `send_draft` fallisce («Browser preview cannot send mail»): il flusso mostra l’avviso di invio non
  riuscito.
- **L’assistente**: `ask_assistant` non c’è; la risposta che si vede è l’errore con «Riprova».
- **Scegliere file**: la finestra di Windows per gli allegati non c’è; un allegato si aggiunge trascinando un messaggio
  nel testo.
- **Menu nativi**: il menu del tasto destro su una riga è di Windows e non si fotografa; il gancio `__previewRowMenu`
  sceglie la voce.
- **La finestra**: cornice, comandi riduci/ingrandisci/chiudi, icona nell’area di notifica, larghezza minima (1000×640).
- **Registrare**: microfono e audio di sistema; la registrazione di una riunione nell’anteprima è simulata.
- **I comandi assenti** rispondono «This feature needs the desktop app. The browser shows sample mail only.»

## 8. Altre fonti

- [Mappa delle schermate](mappa-schermate.md): le pagine dell’app e come si passa dall’una all’altra.
- `desktop/tests/*.mjs`: i test dell’interfaccia, con altri usi dei ganci (`onboarding-professional.mjs`,
  `contacts.mjs`, `calendar-flow.mjs`…).
- `docs/aspetto-nativo.md`: ciò che fa sembrare Qamille un’app Windows e non una pagina web.
