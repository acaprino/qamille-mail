---
name: gmail
description: Guida alle modifiche alla posta Gmail di Qamille, incluse etichette, cache, indice, alias e invio.
---

Leggi `docs/provider/gmail.md`, `docs/provider/imap.md` e ADR-0016.
Per il contenuto MIME segui anche `docs/formato-email.md`.
Riproduci il caso in `desktop/tests/support/fake-google/` prima di correggere il client.
Controlla lo stato alla sincronizzazione seguente e annota nella guida la fonte e la data.
Segui `AGENTS.md` per le prove su GitHub. I casi reali richiedono il consenso del proprietario.

Per il trasporto comune usa `app/src/infrastructure/providers/imap/` e `app/tests/imap_protocol.rs`.

Modifica il codice di Gmail in `app/src/infrastructure/providers/gmail/` e prova anche il registro per l’indice.

Ogni richiesta alla Gmail API passa dal client comune in `api/` di quella cartella: permessi, unità, pause, banda e ripetizioni
stanno solo lì. Un metodo nuovo si aggiunge in `method.rs` con prezzo e permessi, e nella tabella di `docs/provider/gmail.md`.
Una casella letta per identità passa dalla porta `app/src/application/mailbox_ports.rs`; i servizi sono in `app/src/application/mail/`.
Le prove sono in `app/tests/gmail_api.rs` (client), `app/tests/gmail_mailbox/` (elenco, contenuti, azioni, invio, passaggio) e
`app/tests/gmail_shared.rs` (con IMAP). Lanciano `serve.mjs` del simulatore come programma a parte.
Nessuna casella reale va spostata sul nuovo trasporto senza l'autorizzazione del proprietario: `MailService::move_to` lo chiamano solo i test.
