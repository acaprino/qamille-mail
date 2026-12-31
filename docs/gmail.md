# Gmail in Qamille

[Connessione](#come-si-collega-la-casella) · [Archivio](#dove-si-trova-la-posta) · [Etichette](#archiviare-e-organizzare) · [Limiti](#quando-la-sincronizzazione-si-ferma) · [Invio](#bozze-e-invio)

## Come si collega la casella

Apri **Impostazioni → Account → Aggiungi account → Google**. Completa l'accesso
nel browser di sistema e torna a Qamille. La Gmail API gestisce la lettura,
le modifiche e l'invio per gli account OAuth migrati. Le caselle Gmail con
password per app continuano a usare IMAP e SMTP. Le PEC seguono le impostazioni
del loro gestore.

**Basta l'accesso con Google.** Per le caselle già collegate, all'avvio Qamille
verifica l'indirizzo e i permessi salvati e passa automaticamente alla Gmail API.
Se Google non ha abilitato l'API per il progetto, la connessione IMAP esistente
continua a funzionare. Un invio da verificare rinvia il passaggio per quella casella.
La sospensione e il [ritorno manuale a IMAP](playbook/gmail-api.md#pilota-autorizzato)
rimangono validi anche dopo il riavvio.

Se la tua casella è già collegata, durante il passaggio mantieni lo stesso
account. Qamille riusa la posta che hai sul computer. Se serve un nuovo consenso,
scegli **Ricollega** per quella casella. Rimuovere e ricreare l'account può
interrompere i riferimenti alle ricerche salvate e alle regole.

## Dove si trova la posta

All'apertura vedi prima la posta più recente. Qamille recupera le intestazioni
delle altre email in secondo piano. Nel frattempo puoi leggere, scrivere e cercare.
In **Impostazioni → Ricerca** trovi per ogni account l'ultimo aggiornamento, la
copertura dello storico e l'avanzamento della ricerca per parole e per significato.

| Contenuto | Cosa trovi sul computer |
| --- | --- |
| Elenco, etichette e conversazioni | I metadati già sincronizzati restano consultabili anche offline. |
| Corpi e allegati | Gli originali rimangono in Gmail. Puoi conservare copie sul dispositivo in **Impostazioni → Posta → Archivio locale**. |
| Indici di ricerca | Ritrovi le fonti già indicizzate. Per aprire una fonte disponibile solo sul server serve la rete. |
| Organizzazione personale | Attività, promemoria, ricerche salvate e regole mantengono il collegamento al messaggio. |

Per avere la posta disponibile senza rete attiva **Tieni tutta la posta offline**
per la casella e controlla che il recupero sia completo. Se la copia si ferma
per mancanza di spazio, verifica il limite dell'account e lo spazio libero.

Un messaggio scaricato si apre senza rete come con la rete: ha la sua grafica, le
immagini che contiene e i suoi allegati. Le immagini che il mittente tiene su un sito
hanno sempre bisogno della rete. I messaggi scaricati prima della 0.0.14 si aprono come
testo semplice finché Qamille non li scarica un'altra volta. Lo fa in secondo piano
all'arrivo di nuova posta.

Il [precaricamento intelligente](posta-uso-quotidiano.md#1-passare-da-un-messaggio-allaltro)
usa soltanto i vicini già presenti sul dispositivo. Scorrere la lista non avvia
il download di email o allegati vicini. Una notifica di Windows scarica invece il
testo delle email che annuncia, per aprirle subito al clic.

## Che cosa cambia dopo il primo recupero

Qamille chiede a Gmail le variazioni successive all'ultimo aggiornamento.
Se la connessione lo consente, un avviso IMAP IDLE anticipa il controllo.
Senza questo avviso l'app controlla periodicamente. Puoi usare **Sincronizza
posta** per chiedere un aggiornamento mentre l'app è aperta.

Se il computer resta spento a lungo, Gmail può perdere la cronologia necessaria
per il recupero rapido. Qamille ricontrolla le intestazioni e conserva la posta
già disponibile. Durante il controllo alcune ricerche possono mostrare risultati
parziali. L'arrivo dello storico non produce una nuova notifica per ogni vecchia mail.

## Archiviare e organizzare

Se una fattura ha le etichette «Fornitori» e «Da pagare», compare in entrambe
le viste. **Archivia** la toglie da Posta in arrivo e conserva le etichette.
Puoi ritrovarla in Archivio, sotto ciascuna etichetta o con una ricerca.
**Sposta in Posta in arrivo** la riporta tra i messaggi ricevuti.

Le modifiche alle etichette Gmail si vedono anche sul web dopo la sincronizzazione.
Una [ricerca salvata](posta-uso-quotidiano.md#4-salvare-una-ricerca) è una vista
di Qamille. Una [regola](posta-uso-quotidiano.md#5-creare-una-regola-da-un-messaggio)
si esegue su questo dispositivo e può applicare un'etichetta Gmail. Controlla
l'anteprima prima di estenderla ai messaggi precedenti.

## Quando la sincronizzazione si ferma

| Indicazione | Cosa puoi fare |
| --- | --- |
| Storico in aggiornamento | Continua a lavorare. Controlla la copertura se non trovi una vecchia email. |
| Limite temporaneo di Google | Verifica l'ora di ripresa, se disponibile. Qamille rallenta o sospende il lavoro interessato e riprova al momento consentito. |
| «Gmail limita le richieste di questa casella» | Per bozze, alias ed etichette, e per tutta la posta di una casella migrata. Riprova dopo i minuti indicati. Le altre caselle continuano. |
| «Gmail limita l'invio di questa casella» | Puoi ancora leggere. Un messaggio programmato di una casella migrata parte da solo quando il limite finisce. Negli altri casi riprova dopo i minuti indicati. |
| «Gmail limita le richieste di tutte le caselle di questo progetto Google» | La pausa vale per ogni account collegato con lo stesso progetto. Riprova dopo i minuti indicati. |
| Permesso mancante, Gmail API disattivata o divieto del dominio | Segui il rimedio nella [tabella degli accessi](oauth-google.md#scegliere-i-permessi-della-posta). Riprovare senza cambiare nulla dà lo stesso esito. |
| Spazio locale insufficiente | Controlla lo spazio libero e la quota della casella. Liberare spazio locale lascia gli originali in Gmail. |
| Accesso da rinnovare | Usa **Ricollega** per la casella indicata. Se il dominio blocca il servizio, consulta l'amministratore. |
| Senza connessione | Consulta i dati disponibili sul dispositivo. Un messaggio che non hai mai aperto mostra «Connettiti per leggere il messaggio»: quando la rete torna premi **Riprova**. Al ritorno della rete Qamille recupera le modifiche. |

Il limite di **2 GB in 24 ore** riguarda i download IMAP automatici di Gmail.
Le API hanno [quote e limiti di banda propri](provider/gmail.md#quote-e-banda-delle-api).
Qamille tiene anche un contatore separato per i download API automatici, con un
tetto di 2 GB per casella in 24 ore. L'indice dei messaggi più vecchi di un giorno
si ferma a 1,8 GB: gli altri 200 MB restano alla posta che arriva dopo, così la
trovi con la ricerca anche mentre Qamille indicizza lo storico. Con **Tieni tutta
la posta offline** la copia dei messaggi può usare l'intero tetto. Lo spazio
locale, inizialmente 2 GB per account, determina quanti dati puoi conservare
sul disco. Aumentare lo spazio locale lascia invariate le quote Google.

## Bozze e invio

Qamille controlla la [bozza prima dell'invio](posta-uso-quotidiano.md#2-controllare-gli-allegati).
Se la modifichi anche in Gmail e cambia la versione sul server, controlla le due
copie prima di procedere. Quando Gmail accetta l'invio, la copia compare in Inviati.

Se la connessione non si apre, perché manca la rete o perché un firewall o una VPN
la bloccano, il messaggio resta in coda e parte da solo quando torna. Se lo hai inviato tu,
intanto sta in cima alla pagina con il motivo e il prossimo tentativo: **Rinuncia**
ferma i tentativi. Un invio
chiesto da un assistente aspetta al massimo un quarto d'ora: poi un avviso ti
chiede di decidere.

In una casella migrata un messaggio che scrivi al tuo stesso indirizzo è uno solo e
compare sia in Posta in arrivo sia in Inviati. **Archivia** lo toglie da Posta in
arrivo e lo lascia in Inviati. Il cestino lo toglie da entrambe.

Se vedi **Invio da verificare**, la connessione potrebbe essersi interrotta dopo
che Gmail ha accettato il messaggio. Controlla Inviati e lascia che Qamille
verifichi l'esito prima di riprovare. Un nuovo invio può creare un duplicato.
In una casella migrata Qamille cerca il messaggio fra gli Inviati a ogni
sincronizzazione e chiude da solo l'avviso quando lo trova.

[Configurazione OAuth](oauth-google.md) · [Dettagli del gestore](provider/gmail.md) · [Specifica tecnica](specs/2026-12-27-gmail-api-design.md) · [Piano di migrazione](superpowers/plans/2026-12-27-gmail-api.md)
