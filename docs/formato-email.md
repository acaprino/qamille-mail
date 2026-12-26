# Il formato dei messaggi

[ADR-0017](adr/ADR-0017-formato-dei-messaggi.md) definisce il risultato finale. La prima estrazione
mantiene `mail-parser` 0.11.9 per isolare i cambiamenti del lettore da quelli della libreria.
Il modulo `app/src/domain/message/` lavora in memoria. I client recuperano i dati e salvano i file.

## Tre operazioni da tenere distinte

1. **Salvare o inoltrare.** Togliere la codifica di trasporto, come base64 o quoted-printable.
   Un allegato di testo in Latin-1 mantiene i suoi byte. Non usare il testo dell'anteprima per scriverlo.
2. **Mostrare o cercare.** La codifica dei caratteri serve a leggere le parole. Il testo di una fattura
   firmata proviene dall'XML contenuto nella busta. L'originale resta integro e la firma non viene verificata.
3. **Ritrovare una parte.** Conservare l'ordine delle occorrenze. Due parti con lo stesso nome, tipo
   e numero di byte possono contenere dati diversi. I percorsi MIME si riferiscono alla singola
   struttura letta. L'indice di un allegato nel pannello parte da zero, la sezione IMAP parte da uno.
   I file di un messaggio allegato diventano visibili quando lo si apre.

## Messaggi inventati

Le attese sono in [messages.rs](../app/tests/messages.rs). I file `.eml` sono binari per Git
perché i fine riga fanno parte della prova.

| Messaggio | Cosa deve restare vero |
|---|---|
| [Omonimi](../app/tests/messages/omonimi.eml) | Il secondo file contiene parole diverse dal primo, anche dopo il salvataggio. |
| [Immagine](../app/tests/messages/immagine.eml) | Il riferimento `cid:` trova l'immagine in una parte annidata. Una richiesta per un ID assente non restituisce altro. |
| [Fattura](../app/tests/messages/fattura.eml) | La ricerca trova una parola presente solo nell'XML della busta CMS sintetica. |
| [Testo](../app/tests/messages/testo.eml) | I byte Latin-1 sono salvati senza conversioni e il testo per la ricerca contiene gli accenti. |
| [PEC inoltrata](../app/tests/messages/busta.eml) | Il file di certificazione interno non fornisce i dati della busta esterna. |

Per estendere la prova a `BODYSTRUCTURE` usare i medesimi file in caselle di laboratorio.
Registrare software, versione, risposta e divergenze nei nomi o nelle sezioni. Mancano ancora
le acquisizioni di Dovecot 2.3 e 2.4 e Cyrus 3.8. Una struttura costruita a mano può provare
la traduzione dei campi, ma non dimostra il comportamento del server.

Riferimenti consultati il 26 dicembre 2026:
[RFC 2045 §6](https://www.rfc-editor.org/rfc/rfc2045#section-6),
[RFC 2047 §6.2](https://www.rfc-editor.org/rfc/rfc2047#section-6.2),
[RFC 2392](https://www.rfc-editor.org/rfc/rfc2392) e [IMAP](provider/imap.md).
