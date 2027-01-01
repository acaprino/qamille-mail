# Come riprodurre i flussi

Per il [playbook dei test](../playbook/README.md), con l’anteprima di prova già aperta su una macchina autorizzata, usa `node docs/ux-flows/agente/run.mjs --controls`. Puoi aggiungere un ID o prefisso come `posta-`. Nella cartella temporanea stampata a video trovi `controlli/<id>.md` con una casella per ogni controllo esposto nell’albero di accessibilità all’apertura e dopo ciascun passo. Il comando non pubblica le catture. Le caselle partono vuote, anche per i comandi usati nella ricetta. Prova separatamente menu chiusi, stati di errore, scorciatoie e finestre native come indicato nel playbook.

Questa guida è per chi ripete un flusso, umano o agente: avviare l’anteprima, lanciare i flussi, scriverne uno nuovo,
leggere ciò che l’anteprima non sa fare. L’indice dei flussi è nel [README](README.md).

I flussi girano sull’**anteprima nel browser**: l’interfaccia di Qamille servita da Vite, con un backend finto
(`desktop/src/lib/preview.ts`) che risponde con i dati di esempio di `desktop/src/lib/sample.json`. Non c’è Tauri, non c’è
Rust, non c’è posta vera.

## 1. Avviare l’anteprima

**Usa una macchina autorizzata.** Sulla macchina del proprietario [AGENTS.md](../../AGENTS.md) vieta le compilazioni,
compresi Vite e la preparazione di Sigrid. L’unica eccezione richiede che il proprietario chieda esplicitamente
la compilazione o il test locale nella richiesta corrente. La richiesta di aggiornare la guida non basta.

Su una macchina di sviluppo autorizzata, usa Node 22.12 o successivo e una shell POSIX. Parti da `desktop/`.

```sh
npm ci
# Fuori da Windows, se manca Chromium e non si usa QAMILLE_BROWSER
npx playwright install chromium
npm run dev
```

`predev` esegue prima `artcraft:sync` e `sigrid:sync`, che prende l’ultima release di Sigrid. Senza rete verifica di avere già i motori e le dipendenze
necessarie. Se un passaggio fallisce, controlla il suo errore prima di proseguire. Senza Sigrid, Vite si ferma
con «Sigrid manca». Lascia l’anteprima aperta su `http://127.0.0.1:1420` (porta fissa).

## 2. Lanciare i flussi

Dalla radice del repository, con l’anteprima avviata:

```sh
node docs/ux-flows/agente/run.mjs                  # tutti i flussi
node docs/ux-flows/agente/run.mjs posta-leggere    # uno (l’id è nella tabella in testa alla sua pagina)
node docs/ux-flows/agente/run.mjs impostazioni-    # tutti quelli il cui id comincia così
node docs/ux-flows/agente/run.mjs --no-docs avvio- # solo immagini di prova nella cartella temporanea
```

Un id esatto sceglie un solo flusso. Un prefisso sceglie tutti quelli che iniziano così. Un argomento sconosciuto
ferma il comando. Ogni flusso ha un contesto nuovo. I passi con `shot` producono un PNG in `screenshot/<id>/`.

1. La prima acquisizione completa prepara immagini, pagine e indice in `.ux-staging/`. Solo se riescono tutti
   i flussi sostituisce i file, salvando in `agente/catture.json` le impronte delle definizioni usate.
2. Un giro parziale aggiorna il catalogo solo se i flussi esclusi hanno ancora le stesse impronte e i rispettivi
   file esistono. Altrimenti scrive una prova nella cartella temporanea indicata a video. Anche `--no-docs`
   scrive sempre lì. Dopo modifiche all’interfaccia ripeti tutti i flussi, anche se le definizioni sono identiche.
3. In caso di errore il comando fallisce. Se una sostituzione fallisce, tenta di ripristinare i file precedenti.
   Se l’esecuzione è stata interrotta e `.ux-staging/` esiste ancora, controlla prima le copie in `previous/`
   e gli originali. Non scartare la cartella prima di aver recuperato i file. Per un flusso rimosso controlla
   a mano la vecchia pagina e le sue immagini prima della prossima acquisizione completa.

Le pagine preparate dai soli testi possono indicare immagini da aggiornare. Le richieste osservate durante
i passi si pubblicano solo dopo una vera acquisizione.

| Variabile | A che cosa serve |
|---|---|
| `QAMILLE_PREVIEW_URL` | Un’anteprima su un altro indirizzo (predefinito `http://127.0.0.1:1420`). |
| `QAMILLE_BROWSER` | Percorso dell’eseguibile di Chromium. In sua assenza si usa Edge su Windows e il Chromium di Playwright altrove. |
| `QAMILLE_FLOW_DEBUG` | Con un selettore come `body`, se un passo fallisce a pagina aperta, tenta di salvare un PNG nella cartella temporanea e di stampare parte dell’albero di accessibilità. Usa solo dati di esempio. |

Le immagini sono PNG a densità 1, normalmente 1280×800. Il flusso della finestra stretta cambia dimensioni.
Per ridurre i PNG appena acquisiti usa `python docs/ux-flows/agente/riduci-png.py <id>` con Python 3.9 o successivo
e Pillow recente. Senza id considera tutte le cartelle. La conversione a 256 colori perde sfumature. Salta le
immagini già a palette o trasparenti e sostituisce il file solo se la copia si riapre ed è più piccola.

Verify non esegue i flussi. La ripresa delle schermate è manuale.

### Ripetere una pagina senza il comando completo

Nell’ambiente autorizzato prepara un modulo `.mjs` in `desktop/`, con l’anteprima già disponibile.
Inserisci la preparazione e tutti i blocchi «Per un agente» della stessa pagina nel punto indicato.
Eseguili una volta, in ordine e nello stesso modulo. Se un passo fallisce, riparti con un contesto nuovo.

```js
import { chromium } from '@playwright/test';
const executablePath = process.env.QAMILLE_BROWSER || undefined;
const channel = !executablePath && process.platform === 'win32' ? 'msedge' : undefined;
const browser = await chromium.launch({ executablePath, channel, args: ['--force-prefers-reduced-motion'] });
try {
  // Inserisci qui la preparazione della pagina e i passi, inclusi gli await finish(...).
  // Per conservare una schermata, subito dopo il relativo finish:
  // await page.screenshot({ path: 'passo-01.png' });
  await context.close();
} finally {
  await browser.close();
}
```

## 3. Che cosa resta uguale a ogni giro

- **L’orologio parte** dal 3 novembre 2026, 9:30 ora di Roma (`NOW` e `page.clock.install` in `agente/recipe.mjs`),
  poi scorre. I messaggi di esempio hanno date diverse. Per far avanzare il tempo di
  colpo dentro un passo:
  `await page.clock.fastForward(15000)` (serve, per esempio, a chiudere la finestra di 5 secondi di «Annulla»).
- **Lingua e fuso**: `it-IT`, `Europe/Rome`. L’interfaccia è in italiano; i dati di esempio sono in inglese.
- **Movimento ridotto** (`reducedMotion: 'reduce'`) limita le animazioni. Aspetta comunque lo stato finale.
- **Il puntatore** si sposta nell’angolo in alto a sinistra prima dello screenshot. Un passo che apre un
  sottomenu passandoci sopra dichiara `keepPointer: true`.
- **Ogni flusso parte da zero**: Posta in arrivo con «Q4 proposal: can you review by Thursday?» aperto, a meno che `before` dica altro.

## 4. Com’è fatto un flusso

I flussi stanno in `agente/flussi/*.mjs`. Un file può contenere più categorie. Ogni file esporta un array e `helpers`, gli
aiuti che i suoi passi chiamano (la pagina del flusso li stampa prima dei passi). Le pagine `.md` si generano da lì: si
cambia la definizione, non la pagina.

```js
{
  id: 'posta-leggere',              // unico; nome della pagina e della cartella degli screenshot
  title: 'Leggere un messaggio',
  category: 'Posta: leggere e organizzare', // una di CATEGORIES in agente/pagine.mjs, che dà l’ordine dell’indice
  page: 'Posta in arrivo',          // dove si usa la funzione, per l’indice
  summary: '…',                     // una riga per l’indice
  goal: '…',                        // il paragrafo in testa alla pagina
  before: '…',                      // facoltativo: il punto di partenza, se non è la Posta in arrivo appena aperta
  init: (arg) => { … },             // facoltativo: eseguito nella pagina prima dell’app (page.addInitScript)
  initArg: { … },                   // facoltativo, dati JSON per init
  ready: false,                     // facoltativo: non aspettare la posta (le schermate di accesso)
  viewport: { width, height },      // facoltativo: un’altra finestra
  dark: true,                       // facoltativo: aspetto scuro del sistema
  diagram: `flowchart TD …`,        // la mappa del flusso, in Mermaid
  steps: [
    {
      user: 'Apre il messaggio',    // che cosa fa la persona: il titolo del passo
      see: 'Il messaggio si apre…', // che cosa vede dopo
      shot: 'aperto',               // nome dello screenshot (senza: nessuno screenshot)
      recapture: true,              // solo se il testo precede la nuova foto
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

La pagina mostra la funzione `run` intera e la chiama con `page`. Esporta in `helpers` anche gli aiuti indiretti.
Scrivi ogni passo come lo scriverebbe chi lo ripete a mano,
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
| `window.__previewCommandDelay`, `__previewCommandBarrier` | Il primo accetta millisecondi o una lista per comando. Il secondo aspetta una Promise per comando, da creare in `init` e risolvere nella pagina. |
| `window.__previewRemote` | `{ total: 70 }` aggiunge risultati remoti, 50 alla volta. |
| `window.__previewHistory` | `{ state: 'running', total: 100 }` imposta lo storico restituito da `indexing_status` per ogni account dell’anteprima. Altri stati sono `complete` e `space`. |
| `window.__previewEdit` | Funzione disponibile dopo l’avvio. Cambia in memoria i campi di un messaggio per id. Ricarica l’elenco nell’app per vedere l’effetto. |
| `window.__previewCalls` | Registra i tentativi prima delle attese e degli errori. Le richieste elencate nella pagina includono quelle in background, senza duplicati nel singolo passo. Non provano che un comando sia riuscito. |

L’elenco completo, con il significato di ogni campo, è nei commenti di `declare global` in `preview.ts`, `preview-vault.ts` e `row-menu.ts` (tutti in `desktop/src/lib/`).

## 6. Selettori: ciò che non è ovvio

L’interfaccia è fatta solo di componenti di Sigrid. Qualche cosa da sapere per trovarli:

- **Righe della posta**: `.mail-row` filtrata per testo, poi `[data-slot=item-row-button]` per aprirla. I pulsanti
  accanto (Completa, Fissa) sono fratelli del pulsante della riga.
- **Caselle di spunta e radio**: l’`<input>` di Sigrid è nascosto alla vista. Si fa clic su `[data-slot=checkbox]`, sul
  testo dell’etichetta o sul `<label>` che contiene il radio; `getByRole('checkbox')` serve per leggere lo stato.
- **Navigazione**: le cinque pagine sono in `[data-slot=toolbar-tabs]` a ogni larghezza, ma in
  `navigation "Navigazione principale"` solo da 1140 px in su o, nell’anteprima, sotto i 620 px; cartelle, etichette e
  sezioni delle impostazioni sono in `navigation "Barra laterale"`. Il selettore degli account in testa e, nella riga
  dell’utente, la cronologia e «Impostazioni» ne restano fuori: si cercano in `[data-slot="sidebar"]`.
- **Compositore**: `.composer-panel`; le bozze aperte in basso sono `.composer-dock`.
- **Ricerca**: il campo è `searchbox "Cerca email"` (si legge «Cerca nella posta»), il pannello sotto è
  `#search-filters-popover`.
- **Attività**: la voce «Cronologia delle attività» in fondo alla barra laterale è `[data-activity=toggle]` e apre il
  pannello `#activity-panel`.
- **Annulla** è negli avvisi di Sigrid, `[data-toast-id^="undo:"]`: una pila con il più recente davanti. Finché la pila è chiusa si preme solo il primo. Nei dati di esempio il tempo è 5 secondi. Dipende da Impostazioni → Generali → «Tempo per annullare». Ciò che non è riuscito, o aspetta un nuovo tentativo, sta nella regione «Azioni non completate», in cima alla pagina: un errore finché non si chiude, un’attesa finché l’azione parte o si preme «Rinuncia».
- **Finestre di dialogo**: le conferme di eliminazione sono `dialog` (non `alertdialog`) con il nome che comincia con la
  domanda, per esempio `/^Eliminare/`.
- **Testi**: si cerca per nome accessibile esatto quando un testo è anche parte di un altro (`{ exact: true }`: «Accedi»
  e «Accedi di nuovo agli account»).

## 7. Che cosa l’anteprima non sa fare

Lì dove l’anteprima si ferma, la pagina del flusso mostra ciò che si vede davvero e lo dice in «Nell’app installata».

- **Inviare posta**: la consegna fallisce («Browser preview cannot send mail»): il flusso mostra l’avviso di invio non
  riuscito.
- **L’assistente**: `ask_assistant` non c’è; la risposta che si vede è l’errore con «Riprova».
- **Scegliere file**: la finestra di Windows per gli allegati non c’è; un allegato si aggiunge trascinando un messaggio
  nel testo.
- **Menu nativi**: il menu del tasto destro su una riga è di Windows e non si fotografa; il gancio `__previewRowMenu`
  sceglie la voce.
- **La finestra**: cornice, comandi riduci/ingrandisci/chiudi, icona nell’area di notifica, larghezza minima (1000×640).
- **Registrare**: microfono e audio di sistema; la registrazione di una riunione nell’anteprima è simulata.
- **File e indice**. L’anteprima può scaricare .eml e .mbox nel browser. Il salvataggio degli allegati con `att_save` e la configurazione dell’indice con `configure_indexing` richiedono l’app. L’importazione .vcf di prova salta le schede e l’esportazione restituisce un contenuto vuoto.
- **I comandi assenti** rispondono «This feature needs the desktop app. The browser shows sample mail only.»

## 8. Altre fonti

- [Mappa delle schermate](mappa-schermate.md): le pagine dell’app e come si passa dall’una all’altra.
- `desktop/tests/*.mjs`: i test dell’interfaccia, con altri usi dei ganci (`onboarding-professional.mjs`,
  `contacts.mjs`, `calendar-flow.mjs`…).
- `docs/aspetto-nativo.md`: ciò che fa sembrare Qamille un’app Windows e non una pagina web.
