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
