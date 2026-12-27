# Collaudo della migrazione Gmail

[Piano](../superpowers/plans/2026-12-27-gmail-api.md) · [Specifica](../specs/2026-12-27-gmail-api-design.md) · [Quote e fonti](../provider/gmail.md)

G01–G06 girano da soli a ogni push, con i limiti scritti in [Prove automatiche](#prove-automatiche).
Gli altri sono casi da eseguire. Seguire il [profilo di collaudo](README.md#profilo-di-collaudo)
e usare il [simulatore Google](../../desktop/tests/support/fake-google/). Bloccare la rete esterna. Ripristinare gli stessi dati sintetici tra
varianti indipendenti. Registrare versione, configurazione, azione, risultato
osservato, scostamenti, numero di richieste per metodo, byte, tempi e chiamate
di scrittura. In assenza della funzione o del simulatore segnare la prova bloccata.

## 0. Riferimento iniziale

| ID | Preparazione e azione | Risultato atteso |
| --- | --- | --- |
| G01 | Esporre la stessa casella con 50.000 ID via HTTP e IMAP. Assegnare due etichette a 1.000 email e nasconderne una a IMAP. | Conteggio per ID distinto e differenze spiegate per etichetta. Tempi e byte della prima pagina misurati separatamente dallo storico. |
| G02 | Collegare Gmail OAuth, Gmail con password per app, PEC ed esempio. Avviare lettura, sincronizzazione e invio simulato per ciascuna. | Ogni operazione resta nel proprio account. La password per app usa IMAP e SMTP, la PEC conserva busta e ricevute, l'esempio resta locale. |
| G03 | Attivare il confronto in lettura su una casella IMAP. Far arrivare una mail e modificare una bandierina in Gmail. | Solo la sorgente attiva pubblica eventi e comandi. Zero modifiche dal confronto. Nessuna notifica o regola duplicata. |

## 1. Accesso e quote

| ID | Preparazione e azione | Risultato atteso |
| --- | --- | --- |
| G04 | Negare IMAP e SMTP. Provare `gmail.modify`, solo `gmail.metadata`, API disabilitata e profilo diverso da quello collegato. | La modalità API funziona con il primo consenso. Le altre varianti espongono il problema specifico senza ampliare i permessi o associare dati all'account errato. |
| G05 | Simulare 401 risolto dal rinnovo, 401 ripetuto e 403 per policy. Provare una revoca mentre è in corso una lettura. | Un rinnovo ammesso per la lettura. Alla revoca o al rifiuto persistente si sospende la casella interessata e si scartano risposte tardive. Nessun segreto nei log. |
| G06 | Inviare un batch da 25 letture `metadata`, produrre un 403 di quota e un 429 con `Retry-After`. Simulare due processi, riavvio e limite di progetto. | Il lotto vale 500 unità secondo la tabella di riferimento. Le attese persistono, si riduce il lotto, il limite utente lascia proseguire le altre caselle compatibili e quello di progetto raggiunge tutte le caselle interessate. |

## Prove automatiche

Sono nel job `linux` di Verify. Usano solo dati inventati e indirizzi `@example.invalid`. Il Google simulato è un
programma a parte: la stessa casella risponde via Gmail API, IMAP e SMTP, con unità, limiti e permessi per progetto.

| Caso | Prova | Che cosa resta fuori |
| --- | --- | --- |
| G01 | `fifty_thousand_messages_are_the_same_through_imap_and_the_api` in [gmail_shared.rs](../../app/tests/gmail_shared.rs). Prima pagina, arrivo e inventario con l'IMAP dell'app su TLS. Lo stesso inventario con il client API. | La prima pagina via API, che arriva con il passo 2. |
| G02 | `every_kind_of_account_keeps_to_its_own_mailbox`. OAuth, password per app, due PEC ed esempio nella stessa app. Sincronizza, apre, invia, legge le ricevute e revoca un solo accesso. | Le finestre dell'app. |
| G03 | `comparing_over_the_api_announces_and_changes_nothing`. Una mail e una stella arrivano mentre l'API confronta. | Le regole automatiche, che non esistono ancora. Un confronto attivabile dall'app, che arriva con il passo 2. |
| G04 | `a_mailbox_with_gmail_modify_alone_works_with_imap_and_smtp_closed`, `a_sign_in_that_is_not_enough_says_what_is_missing` e `only_the_mailboxes_that_moved_change_their_way` in [gmail_api.rs](../../app/tests/gmail_api.rs). Accesso, bozze, alias ed etichette con le porte chiuse. | Lettura, modifiche e invio della posta via API, che arrivano con i passi 4–6. Fino ad allora il trasporto li rifiuta in modo esplicito. |
| G05 | `a_token_that_ran_out_is_renewed_once_for_everybody_who_waits`, `a_new_token_refused_too_stops_that_mailbox_and_no_other`, `a_domain_that_says_no_is_not_asked_again`, `what_arrives_after_a_revocation_is_thrown_away`, `the_log_names_no_mailbox_and_no_token`. | |
| G06 | `twenty_five_headers_travel_together_for_five_hundred_units`, `a_limit_shrinks_the_batch_and_every_message_still_comes`, `a_batch_refused_whole_or_cut_short_is_taken_up_again`, `a_pause_outlives_a_restart_and_only_touches_who_it_is_for`, `two_processes_count_together_and_stay_within_the_quota`, `a_write_is_asked_once_whatever_the_answer`, `the_bytes_of_the_api_and_of_imap_have_an_allowance_each`, `work_that_is_cancelled_stops_before_the_next_request`. | I due processi sono due client indipendenti sullo stesso file, senza memoria in comune. |

In queste prove l'orologio del simulatore e quello di Qamille avanzano insieme, quindi nessuna aspetta davvero un minuto.
Il simulatore ha le sue in [gmail-simulator.mjs](../../desktop/tests/gmail-simulator.mjs). Si lanciano senza
compilare nulla, con `node --test tests/gmail-simulator.mjs` da `desktop`.

**Usare il simulatore a mano.** `node desktop/tests/support/fake-google/serve.mjs` scrive una riga con le porte
`https`, `imap`, `smtp`, `submission` e `control`. Gli ordini si inviano alla porta `control` come JSON, ad esempio
`{"do":"archive","email":"alba@example.invalid","count":50000}` o
`{"do":"fail","method":"messages.get","times":1,"error":"tooMany","retryAfter":20}`. L'elenco completo è in
[serve.mjs](../../desktop/tests/support/fake-google/serve.mjs). Con `--key` e `--cert` usa TLS.

### Misure di riferimento

Prese il 27 dicembre 2026 da G01 nel job `linux` di Verify, con la build di debug e il simulatore sulla stessa
macchina. Servono a confrontare i passi seguenti fra loro. Non dicono quanto impiega Gmail. Ogni Verify le ristampa
nel suo log, nelle righe che iniziano con `G01`.

| Misura | IMAP di oggi | Client Gmail API |
| --- | --- | --- |
| Prima pagina, 25 messaggi | 890 ms, 36.628 byte, 8 comandi | Passo 2 |
| Mail in arrivo | Avviso dopo 50 ms, in elenco dopo 408 ms | Passo 3 |
| 50.001 identificativi distinti | 15,8 s, 4.520.248 byte, 170 comandi | 0,7 s, 2.823.852 byte, 101 richieste, 505 unità |
| Memoria massima del processo | 26 MB dopo la prima pagina | 27 MB dopo l'inventario |

I due inventari coincidono: 50.000 messaggi più quello arrivato durante la prova. `Fatture` e `Riservata` stanno
sugli stessi 1.000 messaggi. IMAP mostra solo la prima, perché la seconda è nascosta a IMAP nelle impostazioni di
Gmail. L'inventario IMAP è lento anche perché legge ogni cartella, quindi più volte lo stesso messaggio.

## 2. Identità e inventario

| ID | Preparazione e azione | Risultato atteso |
| --- | --- | --- |
| G07 | Migrare due volte un archivio con `X-GM-MSGID=18446744073709551615` e ID API `ffffffffffffffff`, thread distinto e due UID. Ripetere lo stesso ID in un secondo account. | Conversione esatta a 64 bit. Una riga per account, ID locali stabili, attività, file offline, bozze, promemoria e fonti preservati. |
| G08 | Provare righe senza ID verificato con uguali `Message-ID`, data e oggetto. Cambiare `UIDVALIDITY` e riutilizzare il vecchio UID. | Nessuna fusione automatica o modifica remota per analogia. Le associazioni dubbie sono isolate e visibili fino a verifica. |
| G09 | Aprire Inbox a freddo. Restituire in un batch HTTP 200 parti riuscite, un 404 e un 503. Interrompere dopo il commit di una pagina. | Elenco consultabile prima della scansione completa. Zero richieste `full`, `raw` o allegati per l'elenco. Solo la parte transitoria viene ritentata, il 404 viene verificato. Nessun duplicato alla ripresa o falso 100%. |

## 3. Cronologia e segnali

| ID | Preparazione e azione | Risultato atteso |
| --- | --- | --- |
| G10 | Da H0 far arrivare N e archiviare M durante l'inventario. Ritardare la vecchia pagina di M. Inviare variazioni in due pagine con ID non contigui, duplicati e campi generici ripetuti. | M resta archiviata e N compare una volta. Si applicano gli eventi specifici. Il cursore definitivo avanza solo alla fine. Le vecchie email recuperate non attivano regole. |
| G11 | Interrompere prima e dopo il commit intermedio, poi prima dell'avanzamento finale. Simulare `history.list` con 404. | Ripresa sicura dal cursore confermato. Nuova scansione dei metadati senza svuotare l'archivio. Una sola applicazione di ciascun effetto, nessuna cancellazione desunta da un elenco parziale. |
| G12 | Con accesso completo inviare dieci avvisi IDLE quasi simultanei e uno durante la sincronizzazione. Ripetere senza IDLE, con variazioni solo in Archivio e dopo il risveglio. | Al massimo una lettura History attiva per account e recupero dei cambiamenti sopraggiunti. Nessun `FETCH` su IDLE. Timer e risveglio recuperano i cambiamenti non segnalati. |

## 4. Lettura e indici

| ID | Preparazione e azione | Risultato atteso |
| --- | --- | --- |
| G13 | Aprire e indicizzare contemporaneamente la stessa fonte con due PDF omonimi, uno incluso e uno con `attachmentId`. Confrontare anche il file `raw` esportato. | Il recupero compatibile è condiviso. Ogni parte restituisce i propri byte. Il file esportato è identico al MIME fornito dal simulatore. Solo il gesto di lettura previsto può rimuovere `UNREAD`. |
| G14 | Cambiare etichetta e flag a una mail indicizzata. Riaprire con embedding disattivati e cercare per parole. Poi cambiare il contenuto di una fonte di prova. | Nessun nuovo vettore o download per la sola etichetta. FTS5 disponibile offline. La revisione cambiata invalida solo i riferimenti e i risultati derivati coinvolti. |
| G15 | Esaurire a turno budget IMAP, budget API, banda del gestore e spazio locale. Provare due account, PU01–PU03, ricerca remota interrotta e timer di ripresa. | La UI distingue le cause. Nessun passaggio automatico di protocollo. Le ricerche interrotte sono parziali. Il precaricamento non consuma quota. La ripresa non ripete le fonti già completate. |

## 5. Modifiche

| ID | Preparazione e azione | Risultato atteso |
| --- | --- | --- |
| G16 | Archiviare una fattura con due etichette. Rinominare una delle due dal web, segnare letto da un altro client e annullare l'archiviazione in Qamille. | `INBOX` torna presente, il nuovo nome e la lettura effettuata altrove sono conservati. Il messaggio mantiene lo stesso ID e non viene eliminato. |
| G17 | Confermare un'azione su 1.001 messaggi. Aggiungere una risposta al thread, simulare una parte non applicata e una risposta persa. | Ogni richiesta rispetta il limite di 1.000 ID. Si verificano gli effetti sui soli ID confermati. Nessuna azione sulla risposta nuova o ripetizione dei successi. |
| G18 | Provare spam, cestino e ripristino con una regola attiva. Riprodurre il medesimo arrivo tramite History, timer e riavvio. | Stato riconciliato anche senza ritorno automatico in Inbox. Una sola applicazione della regola. Nessuna chiamata `messages.delete` o `batchDelete`. |

## 6. Bozze e invii

| ID | Preparazione e azione | Risultato atteso |
| --- | --- | --- |
| G19 | Inviare con alias accettato, Ccn, allegato e riferimenti di risposta. Ripetere con alias in attesa, avvisi della bozza e doppio clic. | Il caso valido usa una sola `messages.send`. Destinatari corretti, Ccn non visibili a To e Cc, thread coerente e una copia in Inviati. Alias non autorizzato bloccato. |
| G20 | Aggiornare una bozza sul web dopo l'accodamento locale. Provare poi la revisione confermata con `drafts.send` e una consegna programmata. | Il conflitto conserva entrambe le versioni. Una bozza verificata produce una sola chiamata di invio, nessuna SMTP, nessuna `messages.send` aggiuntiva. Si riconcilia l'ID del messaggio inviato. |
| G21 | Accettare l'invio nel simulatore e perdere la risposta. Riavviare prima della comparsa in Inviati. Ripetere senza prova conclusiva e con due esiti plausibili. | Stato **Invio da verificare**. La corrispondenza certa chiude il tentativo. I casi dubbi restano visibili. Zero reinvii automatici e nessuna seconda consegna. |

## 7. Attivazione e ritorno

| ID | Preparazione e azione | Risultato atteso |
| --- | --- | --- |
| G22 | Trasferire una sola delle due caselle OAuth con una modifica pendente. Consegnare un risultato tardivo della generazione precedente. | La seconda casella resta invariata. Un solo trasporto scrive per operazione. Il vecchio risultato non sovrascrive lo stato della nuova generazione. |
| G23 | Tornare a IMAP con accesso completo, poi con solo `gmail.modify`. Mantenere un invio incerto e un contatore IMAP parzialmente consumato. | Nel primo caso si verificano UID e cartella e si conserva il consumo precedente. Nel secondo la rete resta sospesa e l'archivio è consultabile. Nessun reinvio. |
| G24 | Rieseguire G01 con gli stessi dati dopo la migrazione. Interrompere durante il recupero dei contenuti. Controllare anche account PEC, password per app e dati protetti. | Rapporto prima/dopo con tempi, costi, copertura e differenze motivate. Nessun invio o record duplicato, nessun dato protetto perso. Le altre caselle mantengono il proprio comportamento. |
