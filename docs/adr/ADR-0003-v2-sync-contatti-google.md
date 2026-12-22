---
adr_id: ADR-0003
version: 2
title: Sincronizzazione contatti Google con People API, con un solo consenso per posta, calendario e contatti
status: Accepted
author: Claude Code (su richiesta del proprietario del repository)
scope:
  paths:
    - app/src/infrastructure/google_people.rs
    - app/src/infrastructure/oauth.rs
  modules:
  domains:
    - contacts
    - google-sync
governs_symbols:
depends_on:
created_from_task: un-solo-accesso-google
proposed_on: 2026-12-22
proposed_at_sha: deb8f31
accepted_on: 2026-12-22
accepted_at_sha: null
last_verified_sha: null
retired_on: null
retired_reason: null
supersedes: ADR-0003
superseded_by: null
changes:
  - RA-003
---

# ADR-0003 v2: Sincronizzazione contatti Google con People API, con un solo consenso per posta, calendario e contatti

<!-- adr-header:start -->
Version 2 · Accepted 2026-12-22 before its commit · proposed 2026-12-22 at deb8f31
<!-- adr-header:end -->

## Context and Problem Statement

Le rubriche Google degli account Gmail vanno lette e modificate. Il consenso OAuth è un flusso browser bloccante (`oauth::sign_in`). Nella versione 1 posta, calendario, lettura e scrittura dei contatti chiedevano quattro consensi separati: il proprietario (2026-12-22) vuole che un accesso Google li chieda tutti insieme. Domanda: come si sincronizza, si scrive e si gestiscono consenso e conflitti?

## Decision Drivers

- Il sync token scade dopo 7 giorni (`EXPIRED_SYNC_TOKEN`).
- `updateContact` richiede `etag`; le scritture per lo stesso utente vanno in sequenza.
- Le scritture si propagano ai sync con ritardo di minuti.
- Il consenso non può scattare da una coda in background.

## Decision

1. Ogni accesso Google, da dove parta (posta, calendario o rubrica), chiede tutti i permessi (`every_scope`) e il suo token si salva per ogni servizio che apre: `gmail:{indirizzo}`, `calendar:{account_id}`, `contacts:{account_id}`. Un accesso fallisce solo senza i permessi del servizio da cui parte; quelli lasciati non spuntati si chiedono di nuovo dal loro servizio. Prima di aprire il browser si prova il token già salvato della posta o del servizio: se Google dice che basta, non si chiede nulla. Lettura e scrittura dei contatti si danno insieme (`contacts`, `contacts.other.readonly`). Se il permesso è negato, la modifica non si salva.
2. Lettura incrementale con `requestSyncToken`, `pageSize` 1000. Token scaduto: risincronizzazione completa, caso normale.
3. Scrittura con `etag` e `updatePersonFields`, in sequenza per account. Dopo una scrittura si applica la risposta localmente, non si rilegge via sync.
4. Etag diverso: confronto a tre vie (base, locale, remoto). Conflitto sullo stesso campo: scheda "in conflitto", l'utente sceglie per scheda intera (Tieni la mia / Tieni quella di Google). Mai sovrascrittura cieca.
5. Coda persistente per le scritture senza rete; mai scritture "in attesa di consenso".
6. Sincronizzazione all'avvio in background, all'apertura della Rubrica e con "Aggiorna ora"; nessun job periodico.
7. "Altri contatti": sola lettura; la promozione usa `copyOtherContactToMyContactsGroup`.
8. Dati non gestiti (gruppi, foto, altri campi) conservati e riscritti invariati.

## Verified Interview Examples

- **EX-001** (nominal case): Input: modifica locale di un contatto Google con consenso già dato -> Expected: `updateContact` con etag, risposta applicata localmente.
- **EX-002** (boundary case): Input: app chiusa 8 giorni -> Expected: risincronizzazione completa senza errore.
- **EX-003** (rejection case): Input: etag obsoleto e stesso campo cambiato -> Expected: scheda in conflitto; nessuna sovrascrittura.

## Rejected Alternatives

- **RA-001**: scrittura in blocco concorrente; l'API richiede sequenza.
- **RA-002**: rileggere via sync dopo ogni scrittura; propagazione ritardata.
- **RA-003** (rivista): un consenso per ogni servizio, con la scrittura chiesta alla prima modifica. Chiede meno a chi usa solo la posta, ma obbliga a quattro accessi chi usa tutto. Chi vuole dare meno toglie la spunta sulla pagina di Google.

## Enforceable Invariants

- **INV-001**: una sola richiesta di scrittura alla volta per account.
- **INV-002**: nessun `updateContact` senza etag.
- **INV-003**: nessuna scrittura in coda senza consenso valido.

## Consequences

- Un account collegato prima di questa versione ha token separati: il primo accesso successivo, da Calendario, Rubrica o «Ricollega», li sostituisce tutti.
- Una revoca dalla pagina dell'account Google toglie insieme posta, calendario e contatti.
- Gli scope vanno tutti dichiarati e le tre API abilitate nel progetto Google (guida `docs/oauth-google.md`).

## Confirmation

- Gateway Google finto: token scaduto, etag obsoleto, scrittura in sequenza, coda offline, conflitto. Test di `oauth.rs`: la pagina chiede ogni scope una volta, il token si salva solo per ciò che apre, un permesso già dato non apre il browser. Prova sul programma vero in `desktop/tests/live/accesso.mjs`. L'accesso reale richiede la prova manuale dell'utente.
