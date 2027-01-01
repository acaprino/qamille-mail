# Qamille Mail · AUAT

Il [playbook Gherkin](../../qa/auat/playbook/) affianca le [schede operative](../playbook/README.md). Usa la [mappa UI](../../qa/auat/ui-map.md) per scegliere l'ambiente. Il motore 1.1.1, le definizioni e le prove sono nello stesso checkout.

## Anteprima Sample

In **Actions → AUAT → Run workflow** scegli il ramo, poi indica `connected`, `smoke` o un ID come `smp-04.02`. Il [workflow](../../.github/workflows/auat.yml) prepara una sola copia statica di `desktop/dist`. Il browser usa dati Sample, orologio fissato e rete isolata. Con `connected` vengono eseguiti tutti i casi collegati. Le prove `GUI` usano le ricette di questo checkout. I casi `ADM` usano la pagina amministrativa originale con API simulate e i casi `REM` simulano i comandi della finestra dei promemoria. La pagina delle azioni e l'allegato `auat-report` riportano le prove. Le procedure fuori dalla selezione rimangono in `not run`.

Su `develop` la CI compila il catalogo e verifica i collegamenti ai passi senza eseguire il browser. Questi sono i comandi usati su Node 24 dalla radice del progetto.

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
| `scenari.csv` | ID, unità, riga, collegamento ad AUAT e casi superati in questa esecuzione. Per distinguere fallimenti, blocchi e casi esclusi consulta `index.html`. |
| `controlli.csv` | Dichiarazioni di componenti, controlli, menu e condizioni di tastiera nel codice. Ogni riga rimanda al file, ai casi dell’area, a quelli del comando specifico e alle eventuali citazioni tra virgolette. |
| `senza-riferimenti.csv` | Controlli senza un caso puntuale, una citazione esplicita o un evento con etichetta univoca, anche quando il componente ha casi associati. |

Le colonne degli eventi indicano il primo passo di ogni caso riuscito in cui compare l’etichetta statica. Per `GUI` il passo 0 è la schermata iniziale e gli altri numeri seguono la ricetta. Le altre unità usano la numerazione Gherkin. L'osservazione usa l'albero accessibile. Gli eventi rilevati sono clic, input, cambio e menu contestuale. Le tracce salvano riferimenti numerici e conteggi, senza valori digitati. L’esito riguarda soltanto le asserzioni eseguite. Nei nuovi casi il passo «al termine» controlla la visibilità dell’elemento indicato. Lo stesso controllo deve respingere l’attesa opposta con il codice `FINAL_VISIBILITY_MISMATCH`. Questa controprova riguarda lo stato osservato a fine percorso.

**Limiti del censimento.** Un controllo generato può avere più istanze, un'etichetta può ricorrere in schermate diverse e una condizione può gestire più tasti. I nomi dinamici e i componenti interni alle dipendenze possono sfuggire all’abbinamento. Una citazione o un'etichetta uguale non dimostra l'effetto sul singolo comando. Per verificare una riga, apri il file alla posizione indicata e confronta l’azione con il risultato atteso del caso.

## Conservare le prove esistenti

- Gli ID compatibili sono invariati, salvo collisioni. Cerca file e codice d'origine accanto a ogni scenario. Ad esempio `AI-01` ha significati distinti in Finestre e Rubrica. Gli ID AUAT con prefisso Q disambiguano i codici originali, comprese le righe `01.1`–`01.8`.
- I [60 percorsi](../../qa/auat/playbook/flussi.feature) riportano i 211 passi delle [ricette](../ux-flows/riprodurre.md) e il controllo conclusivo di [flussi.md](../playbook/flussi.md). I casi automatici da `GUI-001` a `GUI-060` eseguono i gesti e le asserzioni Playwright delle ricette corrispondenti. L'esecuzione richiede `docs/ux-flows/agente` nel checkout. Un kit privo delle ricette li segnala come bloccati. Gli ulteriori controlli visivi e nativi indicati in `UX` restano separati. Ripristina lo stato per ciascuna delle 207 varianti UX e delle 18 native. Una chiamata all'anteprima da sola non prova l'esito.
- Per i [215 controlli MCP](../../qa/auat/playbook/mcp.feature) usa i parametri e le verifiche di [mcp-playbook-native.mjs](../../desktop/tests/mcp-playbook-native.mjs) negli archivi Sample previsti. Un rifiuto richiede il codice atteso e lo stato invariato. Mantieni i controlli nativi e di rilascio del progetto.
- Esegui `RIU-01` in [journeys](../../qa/auat/playbook/journeys.feature) tre volte. Usa un nuovo evento per ingresso, preserva lo stesso evento negli otto passi e intercetta i collegamenti. Solo sorgenti virtuali e consegne al simulatore. Per P-E5 e per il pilota Gmail reale serve un consenso esplicito separato. Non registrare segreti o dati personali.

Le procedure `@manual` e `@runner_nativo` rimangono senza binding nel motore. Un caso bloccato non vale come superato. Per nuovi casi conserva l'ID e aggiorna insieme scheda, scenario e verifica del runner interessato. Le decisioni su errori AUAT si registrano per ID e codice in [judgments.json](../../qa/auat/judgments.json).

## Macchine del progetto

Per il laboratorio copia [machines.env.example](../../qa/auat/machines.env.example) in `qa/auat/machines.env`, escluso da Git. Usa `node qa/auat/engine/auat.mjs machines desktop --status`. Senza file locale, aggiungi `--env` per leggere solo le variabili `AUAT_VM_WINDOWS_*` del progetto. Il comando non accende la VM. L'anteprima su GitHub non richiede credenziali cloud.
