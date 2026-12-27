---
adr_id: ADR-0015
version: 1
title: Caselle PEC lette e inviate dal nucleo, con l'originale sempre conservato
status: Proposed
author: Alfio Caprino
scope:
  paths:
    - app/src/domain/pec.rs
    - app/src/infrastructure/providers/pec/mod.rs
    - desktop/src/lib/pec.ts
    - desktop/src/components/AddAccount.tsx
    - desktop/src/components/PecStatus.tsx
  modules:
  domains:
    - pec
    - mail-sync
    - accounts
governs_symbols:
depends_on:
created_from_task: integrare-account-pec-2026-12-19
proposed_on: 2026-12-21
proposed_at_sha: null
accepted_on: null
accepted_at_sha: null
last_verified_sha: null
retired_on: null
retired_reason: null
supersedes:
superseded_by: null
changes:
---

# ADR-0015: Caselle PEC lette e inviate dal nucleo, con l'originale sempre conservato

<!-- adr-header:start -->
Version 1 · Proposed 2026-12-21 by Alfio Caprino
<!-- adr-header:end -->

I numeri 0013 e 0014 sono di due decisioni del repository privato.

## Context and Problem Statement

Fino a qui Qamille leggeva solo caselle Gmail e una PEC arrivava inoltrata, come `postacert.eml` allegato
([ADR-0006](ADR-0006-pannello-allegati.md)). Ora la casella PEC (Aruba, Legalmail e gli altri gestori) si collega a
Qamille. Un messaggio PEC non è una mail comune: il gestore lo consegna dentro una busta firmata con `daticert.xml` e
`postacert.eml`, e a ogni invio risponde con ricevute che hanno valore di prova solo nel file originale.

## Decision Drivers

- Chi apre una PEC vuole il messaggio e il suo mittente, non la busta del gestore.
- Chi invia vuole sapere, per ogni destinatario, se è stata accettata e consegnata.
- Le caselle dei gestori hanno poco spazio e si svuotano: la copia sul computer può restare l'unica.
- Un gestore blocca l'accesso dopo pochi tentativi con una password sbagliata o scaduta.

## Decision

Una casella PEC è un account con `provider_id = "pec"`, letto con IMAP e inviato con SMTP, sempre su TLS, da
`app/src/infrastructure/providers/pec/mod.rs`. Il gestore si sceglie da un elenco (`app/src/infrastructure/providers/pec/catalog.rs`), o si scrivono i server.
Tutto ciò che capisce buste e ricevute sta in `app/src/domain/pec.rs`, senza rete.

- Il lettore mostra il messaggio dentro la busta, con il mittente vero e i suoi allegati. L'originale consegnato dal
  gestore si salva prima, byte per byte, con la sua impronta SHA-256 nel nome, ed è quello che si esporta.
- Una ricevuta si collega al messaggio inviato con il suo `Message-ID`, e aggiorna lo stato di ogni destinatario.
- Un invio copia il messaggio in Inviata sul server solo quando un segno certo dice che è partito.
- Niente Ccn, almeno un destinatario nel campo A, nessun alias, nessuna risposta a una ricevuta.
- La casella non passa dal server di Qamille, e un assistente non può inviare da lì.

## Rejected Alternatives

- **RA-001**: usare le API dei gestori. Quelle trovate non coprono la casella di una persona, e ogni gestore ha la sua;
  IMAP e SMTP li offrono tutti.
- **RA-002**: mostrare la busta com'è e lasciare `postacert.eml` da aprire. Va bene per una PEC inoltrata (ADR-0006,
  che resta com'è), non per una casella intera, dove mittente e oggetto sarebbero quelli del gestore.
- **RA-003**: riconoscere il gestore dal dominio dell'indirizzo. Molte PEC stanno su un dominio proprio: la scelta
  sarebbe sbagliata senza dirlo.

## Enforceable Invariants

- **INV-001**: il messaggio di una casella PEC non entra nell'archivio se il suo originale non è stato salvato.
- **INV-002**: dopo un accesso rifiutato non si riprova da soli con la stessa password per un'ora.
- **INV-003**: una casella PEC non ha limite di spazio, e nessuna pulizia automatica toglie i suoi messaggi.
- **INV-004**: un messaggio sparito dal server resta su questo computer.
- **INV-005**: Qamille non dice mai che una busta è autentica, perché non ne verifica la firma.

## Consequences

- La firma S/MIME del gestore non è verificata: l'interfaccia riporta ciò che il gestore ha scritto, e lo si può
  verificare con uno strumento esterno dal file `.eml` originale.
- La conservazione di Qamille non è una conservazione a norma.
- Rimuovere la casella elimina anche gli originali: l'interfaccia lo dice prima.

## Confirmation

- Test in `app/src/domain/pec.rs` (buste, ricevute, stato per destinatario).
- `app/tests/pec.rs` (casella su un server IMAP finto: lettura, originale, ricevute, copia in Inviata, spostamenti).
- `desktop/tests/pec.mjs` (parole ed etichette dell'interfaccia).
- `docs/playbook/posta.md`, P-E5, con una casella vera.
