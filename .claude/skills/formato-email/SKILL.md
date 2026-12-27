---
name: formato-email
description: Guida alla lettura e scrittura di messaggi MIME, immagini nel testo, allegati e messaggi inclusi in Qamille.
---

Leggi ADR-0017 e `docs/formato-email.md`. Aggiungi un messaggio inventato in `app/tests/messages/`
con i risultati attesi in `app/tests/messages.rs`. Confronta i byte salvati con quelli dell'allegato
e il testo indicizzato con quello leggibile. Per la prova IMAP conserva le risposte vere di server
di prova al messaggio inventato, specificando software e versione. Segui `AGENTS.md` per la CI.

Per la scrittura usa `app/src/domain/message/write.rs` e `app/tests/message_writer.rs`.
Controlla i Ccn nella busta SMTP e nei dati dell'API. Verifica che la chiave della bozza resti
fuori dall'invio e che un file inoltrato conservi i byte originali.
