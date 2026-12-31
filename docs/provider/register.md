# Register.it

Fonti consultate il 26 dicembre 2026. Valgono anche le [prove comuni PEC](pec.md).

Il [catalogo di Qamille](../../app/src/infrastructure/providers/pec/register.rs) usa
`imap.pec-email.com` e `smtp.pec-email.com`. Le
[istruzioni di Register.it per Thunderbird](https://www.register.it/assistenza/configurazione-pec-thunderbird/)
indicano invece `mx.pec-email.com` per entrambi, con IMAP su 993 e SMTP su 465, SSL/TLS.
Per i domini migrati seguire anche le [indicazioni di Register.it](https://www.register.it/help/parametri-accesso-caselle-pec-speciali/).

Verificare su una casella autorizzata quali nomi sono equivalenti per quell'offerta prima
di aggiungere alias al catalogo. L'eventuale requisito del token Selfcare per la PEC europea
va confermato con le istruzioni del piano. Conservare nel gestore delle credenziali il segreto
scelto dalla persona.

Nel simulatore configurare prima host distinti, poi un host unico. Verificare che il rinnovo
delle credenziali mantenga entrambi gli indirizzi e le porte salvate. Non tentare l'accesso
automaticamente su un secondo host dopo il rifiuto del primo.

Il [gestore](../../app/src/infrastructure/providers/pec/register.rs) conserva la
configurazione a due server. La pagina spiega come impostare manualmente il server
unico. Il test di riconnessione copre entrambe le configurazioni e le porte personalizzate.
