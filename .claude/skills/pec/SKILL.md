---
name: pec
description: Guida alle modifiche alle caselle PEC di Qamille, ai gestori, alle buste e alle ricevute.
---

Leggi ADR-0015, ADR-0016, `docs/provider/imap.md` e `docs/provider/pec.md`.
La tabella della PEC rimanda alla guida di ciascun gestore. Per le parti MIME leggi `docs/formato-email.md`.
Prima di cambiare una regola riproduci il caso in `app/tests/pec.rs` e documenta la fonte.
Verifica la conservazione byte per byte dell'originale e l'assenza di invii duplicati.
Segui `AGENTS.md` per le prove su GitHub. Usa solo dati inventati nei test del repository.

Per il trasporto comune usa `app/src/infrastructure/providers/imap/` e `app/tests/imap_protocol.rs`.

Il catalogo dei gestori e le regole comuni sono in `app/src/infrastructure/providers/pec/catalog.rs`. La pagina li riceve con `pec_catalog`.
