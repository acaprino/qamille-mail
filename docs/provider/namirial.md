# Namirial

Fonti consultate il 26 dicembre 2026. Valgono anche le [prove comuni PEC](pec.md).

Il [catalogo di Qamille](../../app/src/infrastructure/providers/pec/namirial.rs) usa `imaps.sicurezzapostale.it:993` e
`smtps.sicurezzapostale.it:465`. Questi parametri compaiono anche nelle
[istruzioni Namirial per le caselle dei biologi](https://servicedesk.namirial.com/hc/it/articles/17147559197713).
Verificare sempre le istruzioni della convenzione della casella.

Con la [verifica in due passaggi](https://servicedesk.namirial.com/hc/it/articles/50667566342545)
la password applicativa per IMAP e SMTP vale 90 giorni. L'accesso alla webmail usa credenziali
distinte. Provare la scadenza con la casella già collegata e un messaggio in attesa. Dopo il
rifiuto sospendere i tentativi automatici e conservare la coda.

Prima di dedurre la funzione di una cartella dal nome `--ARCHIVIA--`, confermare il comportamento
sulla specifica offerta. Un eventuale trasferimento all'archivio della webmail potrebbe togliere
la PEC dalla casella. Non usare messaggi personali per questa verifica.

Dopo un rifiuto esplicito Qamille aspetta la riconnessione manuale anche oltre la prima ora. Una password nuova può essere provata subito.
