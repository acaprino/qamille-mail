# Qamille · Mappa UI e ambienti

| Superficie | Riscontro in anteprima | Percorso completo |
| --- | --- | --- |
| Posta in arrivo e lettore | [smoke](playbook/smoke.feature) controlla oggetto, dettagli e messaggio successivo | [posta](playbook/posta.feature), [uso quotidiano](playbook/posta-uso-quotidiano.feature), [visualizzazione](playbook/visualizzazione-posta.feature) |
| Account, cartelle e tastiera | [controls-forms](playbook/controls-forms.feature) isola Personal. [navigation-ux](playbook/navigation-ux.feature) verifica il ritorno. [ui-quality](playbook/ui-quality.feature) misura il focus | [finestre](playbook/finestre.feature), [notifiche](playbook/notifiche.feature), [trasversali](playbook/trasversali.feature) |
| Calendario, Rubrica e Riunioni | [flussi](playbook/flussi.feature) e [varianti](playbook/varianti.feature) specificano cosa osservare | [calendario](playbook/calendario.feature), [rubrica](playbook/rubrica.feature), [riunioni](playbook/riunioni.feature) e [journeys](playbook/journeys.feature) |
| Trasporto e servizi | Gli effetti locali Sample non attestano la consegna | [Gmail simulato](playbook/gmail-api.feature), [recupero](playbook/gmail-recupero.feature), [MCP](playbook/mcp.feature) e [regressioni](playbook/regressioni.feature) |

Usa [setup.mjs](setup.mjs) e [steps.mjs](steps.mjs) per l'anteprima, le [schede originali](../../docs/playbook/README.md) per i prerequisiti nativi. A ogni variante assegna il proprio esito e indica la build verificata.
