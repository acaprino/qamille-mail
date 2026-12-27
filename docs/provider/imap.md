# IMAP in Qamille

Fonti consultate il 26 dicembre 2026. La [RFC 9051](https://www.rfc-editor.org/rfc/rfc9051.html)
descrive IMAP4rev2. Con un server rev1 verificare le estensioni annunciate prima di usarle.

| Situazione | Comportamento da preservare | Prova |
|---|---|---|
| Cambia `UIDVALIDITY` (§2.3.1.1) | La stessa cartella può riusare i vecchi UID per altri messaggi. Invalidare le vecchie associazioni. | Dare lo stesso UID a due messaggi di generazioni diverse. |
| Arriva un avviso `* NO` (§7.1) | Registrare l'avviso e attendere la risposta con l'etichetta del comando. Un `NO` con quella etichetta è un rifiuto. Un `BYE` chiude la sessione. | Intercalare l'avviso a `SELECT`, `FETCH` e `STORE`, poi provare sia `OK` sia `NO`. |
| Dentro un letterale ci sono ritorni a capo (§4.3) | Contare gli ottetti dichiarati. Un testo simile alla fine del comando può far parte del messaggio. | Interrompere un letterale a metà. Il comando successivo deve partire su un'altra connessione. |
| Si legge una sola parte (§6.4.5) | Usare `BODY.PEEK` per evitare di segnare come letto il messaggio. Recuperare intestazioni MIME e contenuto della stessa sezione. | Verificare che il flag di lettura non cambi e che la seconda parte omonima dia i suoi byte. |

La [base comune](../../app/src/infrastructure/providers/imap/) usa lo stesso percorso
per aprire una cartella in lettura o scrittura su tutti i server. Il [simulatore](../../app/tests/imap_protocol.rs)
riproduce il caso della RFC 9051 §7.1, consultata il 26 dicembre 2026. Un avviso seguito
da OK conserva UIDVALIDITY, UIDNEXT e il numero di messaggi. Se arriva un rifiuto
con l'etichetta del comando l'apertura fallisce.

Il [lettore dei comandi](../../app/src/infrastructure/providers/imap/protocol/)
usa `imap-proto` 0.17 per i dati delle risposte. Consuma i letterali per il numero
di byte dichiarato e aspetta l’etichetta del comando. Tratta un rifiuto esplicito
e una risposta interrotta in modo diverso. Nel secondo caso chiude la sessione
anche per i comandi estesi. Prima di ripetere una modifica incerta occorre
verificare lo stato della casella.

Nel [simulatore](../../app/tests/imap_protocol.rs), il 27 dicembre 2026, abbiamo verificato
un caso di [`imap-proto` 0.17.0](https://docs.rs/imap-proto/0.17.0/imap_proto/enum.AttributeValue.html#variant.Unknown).
Il parser può restituire `Unknown` per una `BODYSTRUCTURE` illeggibile. Gmail recupera il messaggio
intero solo dopo la risposta finale positiva e per l’UID richiesto. Se arriva anche una struttura valida,
usa quella. Un aggiornamento dei flag durante `SEARCH` lascia valido il risultato della ricerca.

## Scheda locale del gestore

Solo con il consenso del proprietario, eseguire `Qamille.exe --provider-report 7`
sostituendo `7` con l’identificativo locale della casella. La scheda è in
`data/provider-reports/account-7-<istante>.json`. Non pubblicare il file. I nomi
delle cartelle possono identificare clienti.

La scheda usa una sessione IMAP con `CAPABILITY` e `LIST`. Chiede `GETQUOTAROOT INBOX`
solo se il server annuncia `QUOTA`. Riporta lo spazio in KiB e distingue il limite
IMAP `APPENDLIMIT` dal limite di invio SMTP `SIZE` in byte. Per SMTP interroga
`EHLO` su TLS diretto alla porta 465, senza autenticazione. Per le altre porte o
se il server tace, il valore è `null`. Nessuna cartella viene selezionata e nessun
messaggio viene aperto o inviato. `sends_to_verify` conta gli invii rimasti senza
conferma. Per una casella Google la scheda riporta anche
l'[uso della Gmail API](gmail.md#scheda-della-casella).

## Casi comuni per ogni adapter

| Operazione | Gmail | PEC |
| --- | --- | --- |
| Aprire e segnare | Avviso prima del risultato di SELECT e STORE | Conservare UIDVALIDITY anche con un avviso |
| Spostare | Un rifiuto di MOVE non deve causare una cancellazione | Usare MOVE o UIDPLUS e fermarsi se entrambi mancano |
| Inviare | Confermare la bozza, poi ritrovare il messaggio spedito | Verificare To e Cc, inviare una sola volta e archiviare la copia |
| Interrompere | Nessun comando dopo una risposta incompleta | Interrompere APPEND e ritentare solo la copia |
| Cercare | Identificativi, etichette e ricerca remota | Ricerca locale negli originali acquisiti |
| Accedere | Un token rifiutato si rinnova una volta | Una password scaduta richiede l’intervento previsto dal gestore |

Le [prove del protocollo](../../app/tests/imap_protocol.rs) girano con i test
[Gmail](../../app/tests/gmail_safety.rs), [PEC](../../app/tests/pec.rs) e
[invii programmati](../../app/tests/scheduler.rs). Il collaudo del programma
usa il [server Google simulato](../../desktop/tests/support/fake-google/).
