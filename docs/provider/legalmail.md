# Legalmail di InfoCert

Fonti consultate il 26 dicembre 2026. Valgono anche le [prove comuni PEC](pec.md).

La [configurazione di InfoCert](https://help.infocert.it/Home/Guida/guida-alla-configurazione-legalmail---microsoft-365?lang=it)
usa `mbox.cert.legalmail.it:993` in entrata e `sendm.cert.legalmail.it:465` in uscita.
Qamille consente di specificare lo User ID separatamente dall'indirizzo, come indica il
[modulo di configurazione](../../desktop/src/lib/pec.ts). Mantenere anche i server personali già salvati.

Il [manuale della webmail](https://help.infocert.it/Home/Guida/manuale-utente-nuova-webmail-legalmail?lang=it)
chiama **Spedite** la cartella degli invii. Simulare una cartella con questo nome senza
attributo speciale e verificare che la sincronizzazione successiva la riconosca. Non
riclassificare automaticamente la posta già archiviata.

Il [catalogo InfoCert](https://www.infocert.it/pec) pubblicizza fino a 240 messaggi al minuto
per Legalmail Maxi. Il valore di sei invii al minuto riportato nella proposta iniziale
richiede conferma per lo specifico piano. Evitare un tetto universale. Nel simulatore distinguere
una risposta temporanea per frequenza eccessiva da un rifiuto delle credenziali. Verificare anche
un invio programmato che deve conservare la propria scadenza durante l'attesa.

### Politica di Qamille

Il gestore in `providers/pec/legalmail.rs` segue ADR-0016. Un rifiuto della password
richiede un nuovo accesso esplicito. La [RFC 5321 §4.2.1](https://www.rfc-editor.org/rfc/rfc5321#section-4.2.1)
(consultata il 26 dicembre 2026) distingue i rifiuti temporanei 4xx da quelli
permanenti 5xx. Per l’invio programmato locale, solo un rifiuto SMTP temporaneo
che indica un invio troppo frequente consente un nuovo tentativo dopo due minuti.
L’intervallo è una scelta di Qamille. Le frasi di prova sono sintetiche. Restano
esclusi gli esiti incerti e i messaggi modificati. La data originale rimane sulla
bozza. Il secondo tentativo usa gli stessi allegati e identificativi.
