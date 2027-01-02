# Qamille Mail · AUAT

## Scegli l’ambiente

**Ogni caso AUAT si esegue a mano, come farebbe una persona, sul desktop della Google VM.** Vale anche per i casi che hanno già passi automatici. Se un caso richiede un dispositivo o un servizio particolare, quel requisito resta valido. Verifica lo stato delle [macchine del progetto](#macchine-del-progetto) con la skill `windows-vm`. Se l’utente ha indicato un ambiente per questa esecuzione, verifica che sia utilizzabile e usa quello. Se è inadatto o non verificabile, segnala il blocco senza sostituirlo.

Se l’utente non ha indicato l’ambiente, usa il selettore a scelta singola dell’harness. Offri solo le macchine con desktop interattivo che risultano da `machines desktop --status`, con il loro stato, e **Annulla** anche quando c’è una sola opzione. AWS e GitHub Actions servono solo se l’utente li chiede espressamente.

- **Google VM** per tutti i casi AUAT, con mouse, tastiera e schermate.
- **AWS VM** su richiesta, per WSL2, Linux e PowerShell, senza mouse e tastiera.
- **GitHub Actions** su richiesta, per l’anteprima automatica con dati Sample, senza desktop interattivo.

Se manca il selettore, usa un elenco numerato. Se nessun ambiente è idoneo, segnala il blocco. Attendi la scelta prima di accedere alla VM, accenderla o avviare un workflow. Se l’utente annulla, fermati. Per un avvio a pagamento verifica anche l’autorizzazione alla spesa.

## Prova nell’app Windows

L’[agente AUAT](../../.claude/agents/auat.md) legge i Gherkin pertinenti e segue la [skill per il PC remoto](../../.claude/skills/windows-vm/SKILL.md). Scegli i casi dal [playbook](../../qa/auat/playbook/) e dalle [schede originali](../playbook/README.md) in base alla funzione da verificare. Includi i casi `@manual` e le varianti applicabili. Non servono funzioni JavaScript.

1. Verifica la [macchina abilitata](#macchine-del-progetto), la versione dell’eseguibile e il profilo isolato con sole caselle sintetiche. Apri **Qamille Mail** nella sessione Windows.
2. Per ogni caso, leggi il contesto e i passi `Dato`. Crea nell’app i dati di prova mancanti e verifica a schermo lo stato richiesto. Per esempio, se il caso richiede di modificare una bozza, prepara una bozza riconoscibile e ritrovala in «Bozze» prima di modificarla.
3. Esegui i passi `Quando` con mouse e tastiera e verifica ogni `Allora` a schermo. Per [QVI-002 e QVI-003](../../qa/auat/playbook/visualizzazione-posta.feature) usa il rapporto HTML e le varianti di [Elenco e lettore](../playbook/visualizzazione-posta.md#elenco-e-lettore). Ripristina lo stato fra i casi indipendenti.
4. Registra per ID i gesti, il risultato atteso, quello osservato e le schermate. Se manca un prerequisito, indica il blocco e il punto raggiunto. Conserva il verbale in `qa/auat/engine/runs/<data>-interactive/`. Tieni separati gli esiti delle prove su MCP, dei simulatori e dell’anteprima.

### Profilo Sample per P27

1. Con Qamille chiuso, prepara una cartella nuova scrivibile dall’utente di prova. Copia [sample.json](../../desktop/src/lib/sample.json) come `store.json` in UTF-8. Imposta `settings.locale` su `it-IT` nella copia e verifica che Work e Personal siano entrambe di tipo `Sample`. Crea `background.json` con `{"close_to_tray":false,"tray_notice_shown":true}`.
2. Avvia la build Windows verificata con `QAMILLE_DATA` sulla nuova cartella, `QAMILLE_DEMO=1` e `WEBVIEW2_USER_DATA_FOLDER` sulla sottocartella `webview` vuota. Limita queste variabili al processo e blocca gli accessi esterni. Verifica il titolo «Qamille — Sample workspace».
3. A 1280 × 800, scala 100%, ingrandisci la finestra. Controlla che la proposta Q4 sia aperta e letta e che «Design review moved to 3 pm» sia ancora da leggere. Esegui [QPO-065](../../qa/auat/playbook/posta.feature). Per ripetere, chiudi l’app e riparti da una copia pulita.

## Automazione facoltativa

Il [playbook Gherkin](../../qa/auat/playbook/) affianca le [schede operative](../playbook/README.md). Usa la [mappa UI](../../qa/auat/ui-map.md) per scegliere l'ambiente. Il motore 1.5.1, le definizioni e le prove sono nello stesso checkout.

### Anteprima Sample

In **Actions → AUAT → Run workflow** scegli il ramo `develop` e nel campo `cases` indica `connected`, `smoke` o un ID come `smp-04.02`. Il [workflow](../../.github/workflows/auat.yml) prepara una sola copia statica di `desktop/dist`. Il browser usa dati Sample, orologio fissato e rete isolata. Il filtro `connected` seleziona soltanto i casi automatizzati per questa anteprima. La scelta dell’agente sul desktop è indipendente. Le prove `GUI` usano le ricette di questo checkout. I casi `ADM` usano la pagina amministrativa originale con API simulate e i casi `REM` simulano i comandi della finestra dei promemoria. La pagina delle azioni e l'allegato `auat-report` riportano le prove. Le procedure fuori dalla selezione rimangono in `not run`.

A ogni push AUAT su `develop` la CI compila il catalogo e verifica i collegamenti ai passi senza eseguire il browser. Questi sono i comandi usati su Node 24 dalla radice del progetto.

```sh
npm ci --prefix qa/auat/engine --ignore-scripts
node qa/auat/engine/auat.mjs inventory
node qa/auat/engine/auat.mjs units connected
node qa/auat/coverage/check.mjs
```

## Leggere la copertura

Scarica `auat-report` dal workflow manuale. Apri `copertura.md` per i conteggi della selezione, poi usa i file CSV con separatore punto e virgola.

| File | Cosa puoi controllare |
| --- | --- |
| `scenari.csv` | ID, unità, riga, disponibilità dell’automazione e casi superati in questa esecuzione. Per distinguere fallimenti, blocchi e casi esclusi consulta `index.html`. |
| `controlli.csv` | Dichiarazioni di componenti, controlli, menu e condizioni di tastiera nel codice. Ogni riga rimanda al file, ai casi dell’area, a quelli del comando specifico e alle eventuali citazioni tra virgolette. |
| `senza-riferimenti.csv` | Controlli senza un caso puntuale, una citazione esplicita o un evento con etichetta univoca, anche quando il componente ha casi associati. |

Le colonne degli eventi indicano il primo passo di ogni caso riuscito in cui compare l’etichetta statica. Per `GUI` il passo 0 è la schermata iniziale e gli altri numeri seguono la ricetta. Le altre unità usano la numerazione Gherkin. L'osservazione usa l'albero accessibile. Gli eventi rilevati sono clic, input, cambio e menu contestuale. Le tracce salvano riferimenti numerici e conteggi, senza valori digitati. L’esito riguarda soltanto le asserzioni eseguite. Nei nuovi casi il passo «al termine» controlla la visibilità dell’elemento indicato. Lo stesso controllo deve respingere l’attesa opposta con il codice `FINAL_VISIBILITY_MISMATCH`. Questa controprova riguarda lo stato osservato a fine percorso.

**Limiti del censimento.** Un controllo generato può avere più istanze, un'etichetta può ricorrere in schermate diverse e una condizione può gestire più tasti. I nomi dinamici e i componenti interni alle dipendenze possono sfuggire all’abbinamento. Una citazione o un'etichetta uguale non dimostra l'effetto sul singolo comando. Per verificare una riga, apri il file alla posizione indicata e confronta l’azione con il risultato atteso del caso.

## Conservare le prove esistenti

- Gli ID compatibili sono invariati, salvo collisioni. Cerca file e codice d'origine accanto a ogni scenario. Ad esempio `AI-01` ha significati distinti in Finestre e Rubrica. Gli ID AUAT con prefisso Q disambiguano i codici originali, comprese le righe `01.1`–`01.8`.
- I [60 percorsi](../../qa/auat/playbook/flussi.feature) riportano i 211 passi delle [ricette](../ux-flows/riprodurre.md) e il controllo conclusivo di [flussi.md](../playbook/flussi.md). I casi automatici da `GUI-001` a `GUI-060` eseguono i gesti e le asserzioni Playwright delle ricette corrispondenti. L'esecuzione richiede `docs/ux-flows/agente` nel checkout. Un kit privo delle ricette li segnala come bloccati. Gli ulteriori controlli visivi e nativi indicati in `UX` restano separati. Ripristina lo stato per ciascuna delle 207 varianti UX e delle 18 native. Una chiamata all'anteprima da sola non prova l'esito.
- Per i [215 controlli MCP](../../qa/auat/playbook/mcp.feature) usa i parametri e le verifiche di [mcp-playbook-native.mjs](../../desktop/tests/mcp-playbook-native.mjs) negli archivi Sample previsti. Un rifiuto richiede il codice atteso e lo stato invariato. Mantieni i controlli nativi e di rilascio del progetto.
- Esegui `RIU-01` in [journeys](../../qa/auat/playbook/journeys.feature) tre volte. Usa un nuovo evento per ingresso, preserva lo stesso evento negli otto passi e intercetta i collegamenti. Solo sorgenti virtuali e consegne al simulatore. Per P-E5 e per il pilota Gmail reale serve un consenso esplicito separato. Non registrare segreti o dati personali.

L’agente esegue le procedure `@manual` direttamente sul desktop. Per `@runner_nativo` conserva le condizioni e le verifiche di protocollo richieste. Se non riesci a predisporre un prerequisito, registra il caso come bloccato e indica cosa manca. Se manca un caso pertinente, segnala la lacuna nel verbale e lascia invariato il playbook. Aggiungi nuovi Gherkin e aggiorna le schede solo su richiesta di estendere la copertura. Per gli errori del solo runner usa ID e codice in [judgments.json](../../qa/auat/judgments.json).

## Macchine del progetto

Se manca il file privato `qa/auat/machines.env`, copialo da [machines.env.example](../../qa/auat/machines.env.example). Imposta `VM_WINDOWS_ENABLED=GOOGLE,AWS,GITHUB` per abilitare i tre ambienti in questo progetto. Il file è escluso da Git. In sua assenza aggiungi `--env` per leggere solo le variabili `AUAT_VM_WINDOWS_*` del progetto.

Per Google indica progetto, zona e nome della VM. Solo nel file privato puoi indicare un account già autenticato in gcloud con `VM_WINDOWS_GOOGLE_ACCOUNT` e lasciare vuota `VM_WINDOWS_GOOGLE_CHIAVE`. In cloud usa la chiave del progetto. Per AWS imposta `VM_WINDOWS_AWS_URL` e `VM_WINDOWS_AWS_CHIAVE`. Il workflow GitHub non richiede le credenziali delle VM.

Esegui `node qa/auat/engine/auat.mjs machines --status` per controllare i tre ambienti senza avviarli. Per limitare il controllo usa `machines desktop --status` per Google, `machines wsl2 --status` per AWS o `machines actions --status` (alias `ci`) per GitHub. Lo stato attivo di `GITHUB` indica che il workflow AUAT è abilitato. L’esito delle prove si verifica separatamente.
