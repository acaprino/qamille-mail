# Poste, Postecertifica e Postecert

Fonti consultate il 26 dicembre 2026. Valgono anche le [prove comuni PEC](pec.md).

Le [FAQ di Poste](https://www.poste.it/assistenza/faq-posta-elettronica-certificata/) descrivono
due configurazioni. Per entrambe IMAP usa la porta 993 e SMTP la 465, con TLS.

| Servizio | Host in entrata e in uscita | Cosa verificare |
|---|---|---|
| Postecertifica | `mail.postecertifica.it` | La password del programma di posta scade dopo 90 giorni. |
| Postecert | `mail.postecert.it` | Verificare che la configurazione mantenga questo host anche dopo «Ricollega». |

Il [catalogo](../../app/src/infrastructure/providers/pec/poste.rs) distingue i due servizi. La vecchia voce
«Poste Italiane» corrisponde a Postecertifica. Prima di attribuire il rifiuto alla password controllare il servizio.
Nel simulatore usare due server distinti e assicurarsi che Qamille invii le credenziali solo
a quello scelto.

La [tabella delle offerte](https://www.poste.it/pec-postecertifica/) indica 200, 500 o 1.000
invii giornalieri secondo il piano. L'host da solo non identifica l'offerta.
