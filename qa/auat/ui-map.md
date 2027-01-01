# Qamille · Mappa UI e ambienti

Per la [prova nell’app Windows](../../docs/guides/AUAT.md#prova-nellapp-windows) scegli gli scenari dell’area in base al comportamento da controllare. Esegui anche le procedure manuali con il profilo richiesto dalla scheda.

| Superficie | Riscontro in anteprima | Percorso completo |
| --- | --- | --- |
| Posta in arrivo e lettore | [smoke](playbook/smoke.feature) controlla oggetto, dettagli e messaggio successivo | [posta](playbook/posta.feature), [uso quotidiano](playbook/posta-uso-quotidiano.feature), [visualizzazione](playbook/visualizzazione-posta.feature) |
| Menu di riga e focus | La prova richiede il menu nativo di Windows | [QPO-065 · P27](playbook/posta.feature) usa [Sample isolato](../../docs/guides/AUAT.md#profilo-sample-per-p27) con la proposta Q4 letta e la revisione da leggere. Verifica i due Esc e Maiusc+F10. |
| Account, cartelle e tastiera | [controls-forms](playbook/controls-forms.feature) isola Personal. [navigation-ux](playbook/navigation-ux.feature) verifica il ritorno. [ui-quality](playbook/ui-quality.feature) misura il focus | [finestre](playbook/finestre.feature), [notifiche](playbook/notifiche.feature), [trasversali](playbook/trasversali.feature) |
| Calendario, Rubrica e Riunioni | [flussi](playbook/flussi.feature) e [varianti](playbook/varianti.feature) specificano cosa osservare | [calendario](playbook/calendario.feature), [rubrica](playbook/rubrica.feature), [riunioni](playbook/riunioni.feature) e [journeys](playbook/journeys.feature) |
| Trasporto e servizi | Gli effetti locali Sample non attestano la consegna | [Gmail simulato](playbook/gmail-api.feature), [recupero](playbook/gmail-recupero.feature), [MCP](playbook/mcp.feature) e [regressioni](playbook/regressioni.feature) |

## Copertura automatica della sola anteprima

| Dove | Selezione nel workflow | Risultato controllato |
| --- | --- | --- |
| Avvio e finestra | [percorsi-avvio](playbook/percorsi-avvio.feature) | Accesso, recupero, palette, tema, finestra stretta |
| Posta e ricerca | [percorsi-posta](playbook/percorsi-posta.feature), [tastiera](playbook/tastiera.feature), [filtri](playbook/filtri.feature) | Azioni su uno o più messaggi, ripristino, scorciatoie, testo, operatori di ricerca, intervalli, esiti vuoti e ripristino |
| Scrittura e moduli | [percorsi-lavoro](playbook/percorsi-lavoro.feature) | Bozze, calendario, rubrica, riunioni, assistente e attività |
| Impostazioni | [percorsi-impostazioni](playbook/percorsi-impostazioni.feature), [regole](playbook/regole.feature), [indici](playbook/indici.feature) | Sezioni delle impostazioni, priorità e cancellazione delle regole, quattro stati degli indici |
| Avvisi | [storico](playbook/storico.feature), [promemoria](playbook/promemoria.feature) | Invio e spazio accidentali, coda delle caselle, protezione del clic e gestione degli errori |
| Amministrazione | [amministrazione](playbook/amministrazione.feature) | Utenti, limiti dei dispositivi, revoca, credenziali provvisorie, assistente, embedding, trascrizione, installazione, spazio insufficiente e risposte tardive |

Il [confronto per file e comando](../../docs/guides/AUAT.md#leggere-la-copertura) usa i riferimenti dichiarati nelle ricette e [i collegamenti aggiuntivi](coverage/links.mjs). Mantieni distinto il riscontro in anteprima dalle prove sulla finestra di Windows, sulle periferiche e sul server.

Usa [setup.mjs](setup.mjs) e [steps.mjs](steps.mjs) per l'anteprima, le [schede originali](../../docs/playbook/README.md) per i prerequisiti nativi. A ogni variante assegna il proprio esito e indica la build verificata.

## Riferimenti e segnali di avvio

Revisione del prodotto `2cce3878`. [App](../../desktop/src/App.tsx) e [Impostazioni](../../desktop/src/components/Settings.tsx) definiscono la navigazione. [Reminder](../../desktop/src/reminder/Reminder.tsx) e [Admin](../../server/src/http/admin/index.html) hanno pagine indipendenti. [IndexingSettings](../../desktop/src/components/IndexingSettings.tsx) mostra «Indice per parola» e «Indice per significato». In `IDX-01` i precedenti «In elenco» e «Indicizzati per contenuto» sono stati sostituiti mantenendo deduplicazione e preferenze per casella.

| Pagina | Prima interazione possibile | Attenzioni |
| --- | --- | --- |
| `/` | Shell, anteprima attiva e riga Q4 visibile. Per i casi di accesso vale il primo riscontro della ricetta | Q4 si apre e diventa letto. `FLT-01.01` e `FLT-08` cercano gli altri quattro messaggi da leggere. Attendere il cambio della lista. Dopo l'avviso verificare la destinazione o l'annullamento. |
| `/reminder.html` | Secondo promemoria visibile | Il primo clic è protetto per 600 ms. L'errore resta per 6 s. Il tempo è simulato. |
| `/admin/index.html` | Campo chiave visibile e pannello nascosto | La sezione corrente cambia dopo il caricamento. Una risposta tardiva deve lasciare la sessione chiusa. |

Le [API simulate](parts/admin-api.mjs) rifiutano le operazioni impreviste. Il pannello verifica conferme, numero di richieste e stato dopo la risposta. La prova degli appunti disabilita l'accesso nel browser e controlla la selezione manuale. Le prove dei modelli riproducono le risposte del server senza installare nulla.

Il flusso è per desktop Windows. I gesti di una finestra stretta non simulano un telefono. La conferma di un effetto esterno richiede il relativo test nativo. Per i dettagli delle frasi vedi [ricette](parts/recipes.mjs), [posta](parts/mail.mjs), [tastiera](parts/keys.mjs), [filtri](parts/filters.mjs), [promemoria](parts/reminder.mjs), [amministrazione](parts/admin.mjs), [azioni amministrative](parts/admin-actions.mjs) e [riscontri finali](parts/outcomes.mjs).

## 8. Osservazioni sull'interfaccia

| Caso e prova | Osservazione | Miglioramento |
| --- | --- | --- |
| [GUI-047](playbook/percorsi-lavoro.feature) · [esecuzione Windows](https://github.com/acaprino/qamille-mail/actions/runs/53182271993) · `images/GUI-047.jpg` | L'interfaccia italiana mostra in inglese il messaggio che richiede l'app desktop. Il pulsante «Riprova» resta in italiano. Il caso verifica la gestione del rifiuto in anteprima. | Tradurre il messaggio dell'[anteprima](../../desktop/src/lib/preview.ts) e indicare che per continuare serve l'app desktop. La risposta di un assistente reale richiede una prova separata. |
