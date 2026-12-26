# Aruba PEC

Fonti consultate il 26 dicembre 2026. Valgono anche le [prove comuni PEC](pec.md).

I [parametri Aruba](https://guide.aruba.it/pec/configurazione-programmi-di-posta/client-posta-e-dispositivi-mobili)
sono `imaps.pec.aruba.it:993` e `smtps.pec.aruba.it:465` su TLS. Aruba ammette anche
`imap.pec.it` e `smtp.pec.it`. Quando Qamille riconoscerà questi nomi, verificare che
«Ricollega» mantenga il server scelto. Con la verifica in due passaggi la
[password per i programmi](https://guide.aruba.it/pec/account-e-sicurezza/password/generare-password-programmi-posta)
vale sei mesi e si può prorogare o rigenerare.

## Avvisi prima dell'invio

[Aruba](https://guide.aruba.it/pec/webmail-pec/gestione-messaggi/invio-email) indica 500 destinatari
per invio e 100 MB per un destinatario, allegati inclusi. Per più destinatari il gestore divide lo
spazio disponibile e fa l'esempio di 50 MB per due destinatari. Per l'avviso di Qamille considerare
la misura del messaggio MIME già composto. Controllare anche le
[estensioni vietate](https://guide.aruba.it/pec/account-e-sicurezza/sicurezza/file-non-allegabili-pec)
prima di aggiornare l'elenco nel codice.

Nel simulatore provare 500 e 501 destinatari, 50 MB per due e per tre persone, un file con
estensione vietata anche in maiuscolo e una normale fattura `.xml.p7m`. L'avviso lascia
la decisione alla persona. Per la misura effettiva fa fede la risposta del gestore.
La prova manuale viene dopo la sostituzione della libreria IMAP.
