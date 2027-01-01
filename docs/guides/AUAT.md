# Qamille Mail · AUAT

Il [playbook Gherkin](../../qa/auat/playbook/) affianca le [schede operative](../playbook/README.md). Usa la [mappa UI](../../qa/auat/ui-map.md) per scegliere l'ambiente. Il motore 1.1.1, le definizioni e le prove sono nello stesso checkout.

## Anteprima Sample

In **Actions → AUAT → Run workflow** scegli il ramo, poi indica `connected`, `smoke` o un ID come `smp-04.02`. Il [workflow](../../.github/workflows/auat.yml) prepara una sola copia statica di `desktop/dist`. Il browser usa dati Sample, orologio fissato e rete isolata. I sei esempi automatici verificano risultati a schermo. La pagina delle azioni e l'allegato `auat-report` riportano le prove. Le procedure fuori dalla selezione rimangono in `not run`.

Su `develop` la CI compila il catalogo e verifica i collegamenti ai passi senza eseguire il browser. Questi sono i comandi usati su Node 24 dalla radice del progetto.

```sh
npm ci --prefix qa/auat/engine --ignore-scripts
node qa/auat/engine/auat.mjs inventory
node qa/auat/engine/auat.mjs units smoke controls-forms navigation-ux ui-quality
```

## Conservare le prove esistenti

- Gli ID compatibili sono invariati, salvo collisioni. Cerca file e codice d'origine accanto a ogni scenario. Ad esempio `AI-01` ha significati distinti in Finestre e Rubrica. Gli ID AUAT con prefisso Q disambiguano i codici originali, comprese le righe `01.1`–`01.8`.
- I [60 percorsi](../../qa/auat/playbook/flussi.feature) riportano i 211 passi delle [ricette](../ux-flows/riprodurre.md) e il controllo conclusivo di [flussi.md](../playbook/flussi.md). Ripristina lo stato per ciascuna delle 207 varianti UX e delle 18 native. Una chiamata all'anteprima da sola non prova l'esito.
- Per i [215 controlli MCP](../../qa/auat/playbook/mcp.feature) usa i parametri e le verifiche di [mcp-playbook-native.mjs](../../desktop/tests/mcp-playbook-native.mjs) negli archivi Sample previsti. Un rifiuto richiede il codice atteso e lo stato invariato. Mantieni i controlli nativi e di rilascio del progetto.
- Esegui `RIU-01` in [journeys](../../qa/auat/playbook/journeys.feature) tre volte. Usa un nuovo evento per ingresso, preserva lo stesso evento negli otto passi e intercetta i collegamenti. Solo sorgenti virtuali e consegne al simulatore. Per P-E5 e per il pilota Gmail reale serve un consenso esplicito separato. Non registrare segreti o dati personali.

Le procedure `@manual` e `@runner_nativo` rimangono senza binding nel motore. Un caso bloccato non vale come superato. Per nuovi casi conserva l'ID e aggiorna insieme scheda, scenario e verifica del runner interessato. Le decisioni su errori AUAT si registrano per ID e codice in [judgments.json](../../qa/auat/judgments.json).

## Macchine del progetto

Per il laboratorio copia [machines.env.example](../../qa/auat/machines.env.example) in `qa/auat/machines.env`, escluso da Git. Usa `node qa/auat/engine/auat.mjs machines desktop --status`. Senza file locale, aggiungi `--env` per leggere solo le variabili `AUAT_VM_WINDOWS_*` del progetto. Il comando non accende la VM. L'anteprima su GitHub non richiede credenziali cloud.
