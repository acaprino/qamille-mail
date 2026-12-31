# Posta elettronica certificata

Fonti consultate il 26 dicembre 2026. [AgID](https://www.agid.gov.it/it/piattaforme/posta-elettronica-certificata)
descrive il servizio e il valore delle ricevute. La [RFC 6109](https://www.rfc-editor.org/rfc/rfc6109.html)
documenta buste, ricevute e dati di certificazione. Le regole di Qamille sono in
[ADR-0015](../adr/ADR-0015-caselle-pec.md) e [ADR-0016](../adr/ADR-0016-adapter-per-provider.md).

## Scelta del gestore

Il [catalogo di Qamille](../../app/src/infrastructure/providers/pec/catalog.rs) riconosce il server IMAP
salvato. Un dominio personalizzato può usare un gestore diverso da quello suggerito dall'indirizzo.
Con un server sconosciuto mantenere la configurazione manuale e la PEC generica. Tutti usano
`provider_id = "pec"`. Cambiarlo renderebbe inaccessibili le credenziali esistenti.

| Gestore | Prima verifica | Caso da simulare |
|---|---|---|
| [Aruba](aruba.md) | Password del programma e destinatari | Invio vicino al limite |
| [Legalmail](legalmail.md) | User ID e cartella Spedite | Rifiuto temporaneo oppure password scaduta |
| [Namirial](namirial.md) | Password applicativa con verifica in due passaggi | Scadenza durante la sincronizzazione |
| [Poste](poste.md) | Postecert oppure Postecertifica | Ricollegamento alla stessa casella |
| [Register.it](register.md) | Server già configurato | Host alternativo e conservazione delle impostazioni |

## Prova comune

Estendere il [server simulato](../../app/tests/pec.rs) e i [casi IMAP](imap.md).
Questa ricognizione documentale non comprende prove con PEC reali.

1. Consegnare una busta con due file omonimi e un messaggio inoltrato che contiene un altro
   `daticert.xml`. Conservare l'originale completo anche se la parte interna è illeggibile.
   Per la ricevuta usare i dati della busta esterna. Non presentare la firma come verificata.
2. Verificare che una PEC non accetti Ccn, alias o invio tramite assistente. Controllare separatamente
   accettazione e consegna per due destinatari con esiti diversi.
3. Interrompere la copia in Inviata dopo l'invio SMTP. Conservare la posta già letta, chiudere
   la sessione e ritentare solo la copia. Un nuovo invio SMTP produrrebbe un duplicato.
   Se la connessione cade prima della risposta SMTP, l'avviso è «Invio da verificare»: Inviata
   e la ricevuta di accettazione dicono se il gestore ha preso il messaggio.
4. Dopo un rifiuto di credenziali, verificare la pausa anche all'avvio successivo e durante l'invio.
   Il tentativo esplicito con una password aggiornata è un caso distinto.

Il catalogo dei gestori e le regole comuni sono in `app/src/infrastructure/providers/pec/catalog.rs`. La pagina li riceve con `pec_catalog`.
