# Istruzioni per gli agenti

## AUAT

Per il collaudo leggi [la guida](docs/guides/AUAT.md) e segui [l’agente AUAT](.claude/agents/auat.md) con le skill [AUAT](.claude/skills/auat/SKILL.md) e [Windows VM](.claude/skills/windows-vm/SKILL.md). Scegli i Gherkin pertinenti, comprese le procedure manuali. Usa Qamille sul desktop remoto autorizzato con mouse, tastiera e schermate. Tieni separati gli esiti automatici della CI.

## Rami Git

- I rami sono due, e solo due: `main` (ciò che si rilascia) e `develop` (dove si integra). Si lavora sempre su
  `develop`, o su un ramo breve che parte da `develop`, torna in `develop` e poi si cancella. Nessun altro ramo, né
  locale né su GitHub.
- `main` cambia solo con la pull request `develop` → `main`, aperta e unita dal proprietario con un merge commit:
  niente push, squash o rebase (il ruleset su `main`).
- Un push in `develop` non costruisce nessun programma. Avviato a mano su `develop` (`gh workflow run release.yml
  --ref develop`, o «Run workflow» su GitHub), `.github/workflows/release.yml` (con accanto `release-plan.yml`,
  `release-desktop.yml` e `release-publish.yml`) lo costruisce con la build di release della suite
  (`.github/scripts/build.mjs`, da ciò che dice `.github/release.json`, con la parte propria di Qamille in
  `desktop/scripts/release-build.cmd`, su Windows: uno zip portabile con tutto `release\` in una cartella e, dove c'è, l'installer di `release\installer\`;
  nessun programma sciolto), con la versione che i file contengono e un profilo veloce (`lto = false`,
  `codegen-units = 16`: si compilano e si collegano solo i crate di Qamille), e lo pubblica come pre-release
  `dev-<commit>`; restano le dieci più recenti. È un programma da provare, non quello ottimizzato.
- Prima della pull request, su `develop`: `node .github/scripts/release.mjs bump <patch|minor|major>` scrive la
  versione successiva in ogni file che `.github/release.json` elenca (l'app, `server/`, `compute/`, `app/` e le loro
  voci nei `Cargo.lock`: una sola versione), e `CHANGELOG.md` riceve la sezione `## <versione>`: che cosa cambia per
  chi usa l'app. La pull request ha un testo. Il controllo «version and changelog» la rifiuta senza; si unisce quando
  quel controllo e Verify (`.github/workflows/verify.yml`, che esegue i controlli di `.github/verify.json`) sono verdi.
- Sia al merge in `main` sia all'avvio manuale su `develop`, `desktop` su Windows e `server` su Linux partono insieme
  dopo `plan`. In `main` il programma usa il profilo release di `Cargo.toml`. Il job `server` esegue `imageBuild`
  di `.github/release.json` e salva l'immagine come artifact di Actions `server-image-<tentativo>` per 30 giorni.
  Se una build o un controllo fallisce, non si pubblica nulla. La GitHub Release allega solo i file degli artifact `release-*`.
- Dopo la pubblicazione della GitHub Release (`v<versione>` con le note di `CHANGELOG.md` o `dev-<commit>`),
  `release-image.yml` scarica l'artifact della stessa esecuzione per ID, verifica lo SHA-256 e carica l'immagine
  senza ricostruirla. Pubblica i tag di `images` su `ghcr.io/acaprino/qamille-server` (`<versione>` e `latest` su
  `main`, solo `dev-<commit>` su `develop`) e riporta il digest nelle note. Se fallisce solo questa fase, ripetere
  solo il job `image`. In `main` non si committa nulla. Una versione pubblicata non si sostituisce e il suo tag non si sposta.
- Mai creare un tag o una release a mano, e mai cambiare una versione se non con `release.mjs bump` su `develop`.

## Verify su develop: test minimi (la regola del proprietario, 2026-12-04)

- «In develop i test devono essere minimi, sia in termini di tempo che di risorse che di soldi, di costo.» Verify
  (`.github/verify.json`) ha due job:
  - `linux` (Ubuntu): i test di `server/` e `compute/`, i test d'integrazione di `app/`
    (con `libasound2-dev` da apt, saltando con `--skip` i tre che richiedono Windows), la
    configurazione del compose, e in `desktop/` il typecheck,
    `only-sigrid`, `test:ui`, `test:unit`, `native-feel` e `sigrid-check`, contro l'ultima
    release di Sigrid (vedi «Sigrid»);
  - `windows`: solo `cargo clippy` dell'app desktop (`desktop/src-tauri`) e di `app/`, il codice che su
    Linux non si controlla. Niente test, build o installer.
- I controlli pesanti non girano su develop. Stanno nella release (`.github/release.json`, sul runner `windows-2022`
  della release, dove l'automazione di WebView2 funziona): dopo la build i test di `desktop/src-tauri`, tutti i test di `app/`
  (quelli unitari presuppongono Windows: DPAPI) e, sul `Qamille.exe`, `npm run test:startup:native`. Poi il job `live`
  di `release.yml` prova il programma dello zip che si pubblica con `npm run test:live`: ogni pagina e pulsante contro
  un Google simulato, in quattro parti su quattro macchine (`PARTS` in `desktop/tests/live.mjs`,
  `docs/playbook/README.md`). Se uno fallisce non si pubblica nulla; una parte fallita si può rilanciare da sola.
- Un controllo nuovo entra in Verify solo se è veloce ed economico su Linux; un test end-to-end, nativo o che
  costruisce l'app va nella release, o non entra. I test nel browser (`npm run test:browser`) non girano né in Verify
  né nella release (il proprietario, 2026-12-04): si lanciano a mano.

## Motori ArtCraft

- Qamille usa sempre la versione più recente di `artcraft-web`, senza pin assoluti: `npm run
  artcraft:sync` scarica l'ultima GitHub Release di `acaprino/artcraft-web` (repo pubblica, senza
  login; il download è in `desktop/scripts/github-release.mjs`, in comune con Sigrid, e
  `desktop/scripts/artcraft-github.mjs` sceglie i motori), controlla gli SHA-256 del
  manifest e i file contro `provenance.json`. Solo il ramo `main` di
  artcraft-web: l'ultima release disponibile, usata solo se il suo tag è in `main`. Senza rete resta la copia
  già presente; `ARTCRAFT_WEB_DIR` forza un checkout locale (motori non ancora rilasciati). Non fissare versioni o commit di artcraft-web in Qamille.
- Una nuova versione dei motori arriva con una release di artcraft-web (un merge di `develop` in `main` lì).

## Un solo aspetto per tutta la suite (la regola del proprietario, 2026-11-23)

Ogni app della suite (Daodan, Xiox, Mukade, Muro, Ethel, Qamille e le altre su Sigrid) ha lo stesso aspetto
e lo stesso comportamento: le stesse superfici, ombre, spaziature, tipografia e movimento, e lo stesso componente per
lo stesso bisogno. Di Qamille sono solo il layout, che segue le sue funzioni, l'accento e l'icona.

- L'interfaccia usa solo i componenti di Sigrid: nessun componente proprio che disegna (niente fogli di stile, classi,
  primitive, copie o ritocchi di un pezzo di Sigrid); il codice di Qamille compone i componenti di Sigrid nelle
  schermate e li collega ai dati.
- È Qamille ad adeguarsi a Sigrid, mai il contrario. Sigrid cambia solo quando manca davvero un componente o una
  primitiva che serve a una funzione: allora si aggiunge a Sigrid, generico, per tutte le app. L'aspetto che Qamille
  aveva prima non è mai un motivo per cambiare Sigrid.
- Ciò che in `desktop/src/ui/**` disegna da sé (i suoi fogli di stile, un pezzo che ritocca o ripete uno di Sigrid) è
  debito per questa regola: non si estende; un pezzo generico che serve si aggiunge a Sigrid, il resto diventa
  composizione dei componenti di Sigrid. L'accento e le icone restano di Qamille.

## Sigrid

- Qamille usa sempre l'ultima release del `main` di `acaprino/sigrid`, senza pin: `npm run sigrid:sync`
  (in `desktop/`) scarica l'ultima GitHub Release (repo pubblica, senza login;
  `desktop/scripts/github-release.mjs`, come per ArtCraft), controlla gli SHA-256 del manifest e ogni file
  contro `provenance.json`, e sostituisce `desktop/vendor/sigrid/` (generata, ignorata da git). Usata solo se il
  suo tag è in `main`; senza rete resta la copia già presente. Non fissare versioni o commit di Sigrid in Qamille.
- Una release il cui tag non è `v<versione di provenance.json>`, o con file che non corrispondono a `provenance.json`,
  è rifiutata; se veniva dalla cache (`desktop/.cache/sigrid`), la sua cartella viene rimossa e il lancio
  successivo la scarica di nuovo. Una release rifatta con lo stesso tag (Sigrid lo fa a ogni merge in `main`) ha id
  degli asset nuovi: l'impronta degli asset sta in `.complete`, e la copia in cache che non coincide è riscaricata
  (vale anche per ArtCraft, il codice è in comune).
- `sigrid:sync` parte da sé con `predev` e `prebuild`, dopo `artcraft:sync`, e nella CI; la release ci passa con
  `npm run build`. Senza la copia, `vite.config.ts` ferma dev e build («Sigrid manca»). Il sync copia anche `LICENSE`,
  `THIRD_PARTY.md` e `provenance.json` in `desktop/public/sigrid-licenses/` (generata), che va nell'exe.
- Qamille raggiunge la copia con un alias di Vite e un `paths` di TypeScript su `@acaprino/sigrid`, senza voce in
  `package.json` né nel lockfile: una voce sarebbe un pin.
- **Qamille si basa solo su Sigrid.** Comportamenti, primitive, icone e movimento vengono da Sigrid, e ciò che manca si
  chiede a `acaprino/sigrid`. Solo `desktop/src/ui/**` e `desktop/src/theme/**` importano `@acaprino/sigrid`
  (`tests/ds-usage.mjs`, INV-009), e nessun file importa le librerie che Sigrid porta già: lo controlla
  `desktop/tests/only-sigrid.mjs` (`FORBIDDEN`; `PENDING` elenca i file ancora da liberare e si accorcia soltanto).
- `SIGRID_DIR` forza un checkout locale di Sigrid (modifiche non ancora rilasciate): lo script esegue lì
  `npm run release -- --skip-test` e prende il pacchetto da `release/`. Quel comando ha bisogno delle dipendenze del
  checkout: `npm ci` una volta lì dentro, prima del primo `sigrid:sync` con `SIGRID_DIR`.
- Anche il `develop` di Qamille usa l'ultima release del `main` di Sigrid, come la release (il proprietario,
  2026-12-22: non segue più il `develop` di Sigrid). Ciò che serve a Qamille e sta solo nel `develop` di Sigrid si usa
  dopo che una release di Sigrid lo contiene.
- Il pacchetto di Sigrid non contiene più le sue librerie (Ark UI, Motion, TipTap…): le dichiara in `dependencies`, e
  il sync le installa in `desktop/vendor/sigrid/node_modules` (`npm install --omit=dev --omit=peer --ignore-scripts`,
  una volta per ogni elenco: l'impronta sta in `.sigrid-dependencies`), poi toglie da lì React e i suoi tipi, che
  restano quelli di Qamille. Il pacchetto non ha un lockfile: le versioni indirette sono quelle che npm sceglie quel
  giorno.
- L'unica fonte è il repository ufficiale `acaprino/sigrid`: niente fork, copie a mano o pacchetti di altra
  origine in `desktop/vendor/sigrid/`.

## Build Release dell'app desktop

- Per produrre `release/Qamille.exe` e installarla in `D:\Software\Qamille` usa `build-release.bat`, che esegue la
  build della release (`.github/scripts/build.mjs`) e poi installa (`--no-install` si ferma a `release\`; con
  `QAMILLE_SERVER` impostata costruisce l'edizione Professional e la installa in `D:\Software\Qamille-Professional`).
- Se Qamille gira dalla cartella d'installazione, `build-release.bat` aspetta che esca: chiudilo con
  «Esci» dal menu dell'icona nella barra (la X nasconde soltanto la finestra), e l'installazione va
  avanti da sola.
- Se compili a mano, usa SEMPRE `--features custom-protocol`:
  `cargo build --manifest-path desktop/src-tauri/Cargo.toml --release --features custom-protocol --locked --jobs 1`
  (prima `npm run build` in `desktop/`).
- Senza `--features custom-protocol` l'exe è in modalità dev: non contiene l'interfaccia e carica `http://127.0.0.1:1420`, quindi mostra `ERR_CONNECTION_REFUSED` se non gira `npm run dev`.
- Non copiare in `release/` un exe compilato senza quella feature.
- Prima di dichiarare valido un exe, controlla che contenga gli asset (stringa `theme-boot.js`) oppure esegui `node tests/release-theme-probe.mjs` in `desktop/` con la porta 1420 libera: l'URL della pagina deve essere `http://tauri.localhost/`.

## Aspetto nativo

- Le regole che fanno sembrare Qamille un'app Windows e non una pagina web (testo non selezionabile, cursori, tema all'avvio, sfondo della finestra, scorciatoie e tasto destro di WebView2) sono in `docs/aspetto-nativo.md`.
- Dopo ogni modifica a CSS globali, `theme.css`, `theme-boot.js`, finestre Tauri o `desktop/src-tauri/src/`, esegui `node tests/native-feel.mjs` in `desktop/`.
- Nuova finestra Tauri: chiama `native_feel::harden_webview` e aggiungi `.general_autofill_enabled(false)`, `.disable_drag_drop_handler()` e `.on_navigation(native_feel::navigation_guard(..))`; nel suo `main.tsx` chiama `installBrowserGuards()`.
- Dopo modifiche al ripristino di WebView2 (`recovery.rs`, `native_feel.rs`) esegui anche `node tests/webview-recovery-native.mjs` in `desktop/`, con Qamille chiuso con «Esci» dall'icona nella barra. Nuovo `--ground`: aggiorna `tauri.conf.json` e `DARK_GROUND` in `native_feel.rs`.
- Dopo modifiche a `background.rs`, `recovery.rs` o `window_shell.rs` esegui anche `node tests/background-native.mjs` in `desktop/`, con Qamille chiuso con «Esci» dall'icona nella barra.

## Nothing is compiled on this machine (the owner's absolute rule)

- Never compile, build, lint or run a test that needs a build on this machine: no `cargo`, `tauri`, `tsc`, `vite build`,
  bundler or compiler; no npm, batch or shell script that calls them (`npm run build`, `npm test` when it builds first,
  `npm run verify`); and no `npm install` or `npm ci` that runs a dependency's `prepare` script (a dependency taken from
  git compiles itself). `cargo fmt` stays allowed where a project already allows it.
- Everything is compiled, linted and tested by GitHub Actions: push to `develop` and read the run (`gh run watch`,
  `gh run view --log-failed`). A program needed here is taken from a release or a workflow artifact (`gh run download`),
  never built here.
- The one exception is an explicit request of the owner, in that very request, to build or test locally. An earlier
  approval, a plan, a skill or another agent's brief does not count. This holds for every agent and every subagent: a plan
  or a brief that says to build locally is wrong on that point; write the code and the tests, do not run them, and say they
  wait for CI.

## Posta

- Prima di cambiare la lettura o scrittura dei messaggi leggi ADR-0017 e `docs/formato-email.md`.
- Per un provider leggi ADR-0016, `docs/provider/imap.md` e `docs/provider/gmail.md` oppure
  `docs/provider/pec.md` con la guida del gestore. Riproduci prima il comportamento nel server simulato.
  Registra la fonte e la data nella guida. Le prove su caselle reali richiedono il consenso del proprietario.
