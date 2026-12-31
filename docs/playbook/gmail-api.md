# Collaudo della migrazione Gmail

[Piano](../superpowers/plans/2026-12-27-gmail-api.md) · [Specifica](../specs/2026-12-27-gmail-api-design.md) · [Quote e fonti](../provider/gmail.md)

G01–G24 girano da soli a ogni push, con i limiti scritti in [Prove automatiche](#prove-automatiche).
Per provarli a mano, o per le parti che restano fuori, seguire il [profilo di collaudo](README.md#profilo-di-collaudo)
e usare il [simulatore Google](../../desktop/tests/support/fake-google/). Bloccare la rete esterna. Ripristinare gli stessi dati sintetici tra
varianti indipendenti. Registrare versione, configurazione, azione, risultato
osservato, scostamenti, numero di richieste per metodo, byte, tempi e chiamate
di scrittura. In assenza della funzione o del simulatore segnare la prova bloccata.

## Passaggio automatico

1. Collegare un utente sintetico con il solo `gmail.modify` e le porte IMAP e SMTP chiuse.
   Verificare che il primo elenco arrivi via API e che l'invio sia registrato una sola volta.
2. Riaprire un archivio IMAP con un consenso Google completo valido. Verificare il passaggio senza browser,
   con gli stessi ID locali, e la permanenza su IMAP se il progetto ha disabilitato la Gmail API.
3. Eseguire `imap --confirm` anche su una casella rimasta su IMAP. Riavviare e verificare che la scelta
   resti valida. Con `api --confirm` si passa di nuovo alla Gmail API. Verificare separatamente la sospensione.

Le prove di regressione sono in `app/tests/gmail_mailbox/transfer.rs`, `app/tests/services.rs` e
`desktop/tests/live/`. Il comando qui sotto serve per diagnosi e interventi espliciti.

## Pilota autorizzato

Usare la build Windows verificata, con il consenso del proprietario. Chiudere Qamille
con **Esci** e fermare i processi MCP che usano lo stesso archivio. Per una prova
temporanea usare una copia privata e coerente del profilo SQLite e impostare
`QAMILLE_DATA` sulla copia. L'accesso a Gmail resta reale anche su una copia.
Su un archivio vecchio un cambio confermato può aggiornare lo schema SQLite.
Usare un profilo già aggiornato con questa versione per `status` e `probe`.
Se la build non include il client OAuth che ha autorizzato la casella, fornire al solo processo
la coppia del [client desktop originale](../oauth-google.md). Con un client assente o diverso
il rinnovo può fallire già prima della prima richiesta Gmail.

Eseguire `Qamille.exe --gmail-transport <id> <operazione>` con l'ID numerico della
sola casella scelta. In PowerShell aggiungere `| Out-String` per attendere il
programma Windows e leggerne l'uscita. Controllare `$LASTEXITCODE` a ogni passaggio.

| Operazione | Controllo |
| --- | --- |
| `status` | Stato locale `imap`, `api` o `suspended`. Nessun accesso alla rete. |
| `probe` | In modalità IMAP verifica anche IMAP e SMTP. Con entrambe le modalità verifica account, permesso effettivo, etichette e al massimo un'intestazione in Inbox via API, senza scritture remote. |
| `api --confirm` | Verifica Google e passa ad API. Ripetere `status` e `probe`. |
| `probe --send-to-self` | **Solo con autorizzazione separata e API attiva.** Crea e controlla una bozza sintetica, la invia alla stessa casella con un oggetto diverso e verifica ID Gmail, oggetto finale ed etichetta `SENT`. Atteso `sent` se Gmail conserva il `Message-ID`, `sent_id_changed` se è diverso o manca. Ogni esecuzione crea un nuovo messaggio. |
| `imap --confirm` | Verifica IMAP e SMTP prima del ritorno. Ripetere `status` e `probe`. Se IMAP è indisponibile, usare `suspend --confirm` per tenere consultabile l'archivio senza rete. |

Il codice di uscita è 0 per il successo, 2 per sintassi errata, 1 per un errore
operativo. Dopo un errore di invio (in particolare `send_unconfirmed`) fermarsi e verificare Bozze e Inviati in Gmail
prima di qualsiasi altra prova. Non ripetere l'invio. Con `mailbox_busy` verificare
prima gli invii pendenti. Il controllo puntuale non sostituisce il confronto G03
o l'inventario completo. Registrare solo conteggi ed esiti privi di dati personali.

### Esito del 28 dicembre 2026

[`dev-1bd93b6`](https://github.com/acaprino/qamille-mail/releases/tag/dev-1bd93b6) ha superato
[Verify](https://github.com/acaprino/qamille-mail/actions/runs/52294711926) e le
[299 prove sull'app Windows](https://github.com/acaprino/qamille-mail/actions/runs/52296230672).
Il test G06 del primo backoff misura ora 1.000–1.999 ms con l'orologio manuale del simulatore.
Prima il tempo speso su disco riduceva l'attesa misurata sul runner Windows.

Il pilota autorizzato ha usato una copia privata del profilo e il client desktop originale
fornito a runtime. Senza quel client le due caselle erano rimaste su IMAP con errore `external`.

| Prova | Risultato osservato |
| --- | --- |
| Due caselle OAuth, una alla volta | Accesso IMAP e SMTP, profilo, etichette e lettura API riusciti. Passaggio ad API in 54,7 e 4,9 s. Ritorno a IMAP in 3,6 e 3,4 s. Generazione 0 → 1 → 2 per ciascuna. |
| Bozza e invio solo a se stessi sulla prima casella | Una creazione, un invio e una sola copia locale con l'oggetto finale. Etichetta `SENT` presente. Esito `sent_id_changed`. Nessun reinvio. |
| Archivio prima e dopo | Tutti gli ID locali iniziali hanno conservato lo stesso ID Gmail. Zero duplicati per casella. Coda e bozze locali vuote. Profilo installato invariato e copia temporanea rimossa. |
| Contatori del pilota | 50 richieste riuscite, 483 unità. 72.616 byte API e 248.140 byte IMAP nei rispettivi contatori. |

Il registro API riporta 13 `getProfile`, 11 `labels.list`, 9 `messages.list`, 11 `messages.get(metadata)`,
2 `history.list` e una richiesta per ciascuno di `drafts.create`, `drafts.get(raw)`,
`drafts.get(minimal)` e `drafts.send`. Nessuna prova reale di cestino, inventario completo
o accesso limitato al solo `gmail.modify`. Nessun confronto con la banda misurata da Google.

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

### Casi di ripresa di G04–G06

Queste varianti di [gmail_api.rs](../../app/tests/gmail_api.rs) usano il registro delle richieste del simulatore e il suo orologio.

| Caso | Condizione | Esito atteso |
| --- | --- | --- |
| G04 | Il comando `expire` conserva solo `gmail.metadata` al rinnovo. | Un rinnovo. Qamille rifiuta l'accesso alla casella prima di ripetere `getProfile`. |
| G04 | Il token non elenca permessi. | Nessun tentativo di passaggio alle API o di apertura di IMAP IDLE. |
| G05 | Due 401 consecutivi sulle etichette di una casella OAuth ancora su IMAP. | Bozze e alias rispettano la stessa sospensione, senza altri rinnovi. |
| G05 | Tre intestazioni rispondono con 401, 401 e 200. Al secondo tentativo arrivano 401 e 200. | Si conservano i due risultati riusciti. Il primo ID si ferma dopo un solo rinnovo. |
| G06 | Un lotto contiene un 429 per due ore sulla casella e un 403 giornaliero sul progetto. | Dopo un'ora ripartono le altre caselle del progetto. La prima aspetta la seconda ora, anche riaprendo il client. |
| G06 | Un 503 indica `Retry-After: 120`. | Un client riaperto dopo un minuto resta fermo. Dopo due minuti la lettura riesce. |
| G06 | Prenotare le unità di 200 caselle senza inviare messaggi. | Si può spendere l'ultima unità delle 6.000 della casella e delle 1.200.000 del progetto. La successiva aspetta. Gli altri progetti proseguono. |

## Prove automatiche

Sono nel job `linux` di Verify. Usano solo dati inventati e indirizzi `@example.invalid`. Il Google simulato è un
programma a parte: la stessa casella risponde via Gmail API, IMAP e SMTP, con unità, limiti e permessi per progetto.

| Caso | Prova | Che cosa resta fuori |
| --- | --- | --- |
| G01 | `fifty_thousand_messages_are_the_same_through_imap_and_the_api` in [gmail_shared.rs](../../app/tests/gmail_shared.rs). Prima pagina, arrivo e inventario con l'IMAP dell'app su TLS. Lo stesso inventario con il client API. | |
| G02 | `every_kind_of_account_keeps_to_its_own_mailbox`. OAuth, password per app, due PEC ed esempio nella stessa app. Sincronizza, apre, invia, legge le ricevute e revoca un solo accesso. | Le finestre dell'app. |
| G03 | `comparing_over_the_api_announces_and_changes_nothing`. Una mail e una stella arrivano mentre l'API confronta. In [list.rs](../../app/tests/gmail_mailbox/list.rs) `a_comparison_explains_every_difference_and_changes_none` conta le differenze per causa. | Un comando per confrontare una casella dall'app: oggi lo fanno solo i test. |
| G04 | `a_mailbox_with_gmail_modify_alone_works_with_imap_and_smtp_closed`, `a_sign_in_that_is_not_enough_says_what_is_missing` e `only_the_mailboxes_that_moved_change_their_way` in [gmail_api.rs](../../app/tests/gmail_api.rs). Accesso, bozze, alias ed etichette con le porte chiuse. Lettura, azioni e invio con le porte chiuse sono in G09, G13, G16 e G19. | |
| G05 | `a_token_that_ran_out_is_renewed_once_for_everybody_who_waits`, `a_new_token_refused_too_stops_that_mailbox_and_no_other`, `a_domain_that_says_no_is_not_asked_again`, `what_arrives_after_a_revocation_is_thrown_away`, `the_log_names_no_mailbox_and_no_token`. | |
| G06 | `twenty_five_headers_travel_together_for_five_hundred_units`, `a_limit_shrinks_the_batch_and_every_message_still_comes`, `a_batch_refused_whole_or_cut_short_is_taken_up_again`, `a_pause_outlives_a_restart_and_only_touches_who_it_is_for`, `two_processes_count_together_and_stay_within_the_quota`, `a_write_is_asked_once_whatever_the_answer`, `the_bytes_of_the_api_and_of_imap_have_an_allowance_each`, `work_that_is_cancelled_stops_before_the_next_request`. | I due processi sono due client indipendenti sullo stesso file, senza memoria in comune. |
| G07 | `an_identity_of_sixty_four_bits_finds_its_row_again_and_loses_nothing_of_it` in [list.rs](../../app/tests/gmail_mailbox/list.rs). | |
| G08 | `a_likeness_is_not_an_identity`. | Una finestra per risolvere le associazioni dubbie. Il loro numero è nella scheda della casella e nel confronto. |
| G09 | `the_first_list_opens_long_before_the_whole_mailbox_is_known`. | |
| G10 | `what_changes_during_the_inventory_has_the_last_word`. | |
| G11 | `an_interruption_starts_again_from_what_was_saved`, `a_history_that_gmail_has_forgotten_is_read_again_without_emptying_the_archive`. In [actions.rs](../../app/tests/gmail_mailbox/actions.rs) `what_came_while_the_history_was_forgotten_meets_the_rules_in_silence`. | |
| G12 | `a_burst_of_notices_is_one_reading_at_a_time_and_imap_only_rings` e `a_message_the_history_reads_first_is_announced_by_the_next_sync` in [gmail_shared.rs](../../app/tests/gmail_shared.rs). | Il risveglio vero di Windows. Nella prova è una richiesta di sincronizzazione. |
| G13 | `one_reading_serves_the_index_the_text_the_files_and_the_export`, `who_opens_a_message_does_not_wait_for_the_index`, `many_pictures_cost_as_much_as_the_message`, `a_whole_conversation_comes_with_one_request`, `an_empty_file_is_read_as_it_is`, `a_search_by_file_says_that_some_files_are_not_read_yet` in [content.rs](../../app/tests/gmail_mailbox/content.rs). | Il lettore nella finestra, coperto dalle prove dell'interfaccia. |
| G14 | `a_label_costs_no_download_and_no_vector`. | |
| G15 | `a_spent_quota_stops_one_mailbox_says_why_and_repeats_nothing`, `a_full_computer_stops_the_older_mail_and_not_the_new`, `a_search_that_stops_halfway_keeps_what_came_and_goes_on_from_there`, `the_offline_copy_goes_on_from_the_message_it_stopped_at`, `the_history_leaves_a_part_of_the_day_to_the_mail_that_comes_after`, `a_downloaded_message_opens_as_it_was_written_without_its_server`. | Il limite dei download IMAP, che è in G06. PU01–PU03 hanno le loro [prove](posta-uso-quotidiano.md#prove-automatiche-di-pu01pu09). |
| G16 | `an_archived_invoice_comes_back_with_what_happened_to_it_meanwhile`, `old_mail_is_marked_as_read_at_gmail_also_where_it_is_not_listed_here` in [actions.rs](../../app/tests/gmail_mailbox/actions.rs). | |
| G17 | `an_action_on_a_thousand_messages_goes_once_to_each_of_them_and_to_nothing_else`, `a_change_that_is_not_confirmed_is_looked_at_before_it_is_asked_again`. | |
| G18 | `spam_bin_and_back_with_a_rule_that_acts_once`, `a_rule_about_files_decides_at_the_look_that_brings_the_message`, `an_action_of_a_rule_whose_end_nobody_saw_is_settled_without_new_mail`, `a_rule_stopped_halfway_asks_for_nothing_more`, `what_nobody_saw_of_a_rule_that_is_stopped_is_told_by_the_next_look`. | |
| G19 | `a_reply_from_an_alias_leaves_once_in_its_conversation_and_the_blind_copy_stays_blind`, `what_google_did_not_take_leaves_later_by_itself_and_once`, `a_send_whose_connection_never_opened_leaves_by_itself_when_it_opens`, `an_empty_file_is_asked_about_because_the_other_person_does_not_get_it`, `an_attached_message_reaches_the_other_person_whole` in [sending.rs](../../app/tests/gmail_mailbox/sending.rs). | Gli avvisi di composizione, che sono dell'interfaccia (PU04–PU06). |
| G20 | `a_draft_changed_on_the_web_is_not_sent_over_and_a_confirmed_one_leaves_as_itself`. | |
| G21 | `a_send_whose_answer_was_lost_is_closed_by_the_message_itself_and_never_repeated`, `a_qamille_that_closed_while_it_was_sending_finds_its_message_among_the_sent`, `a_send_without_one_certain_answer_stays_in_sight_until_the_person_closes_it`, `a_message_to_oneself_is_one_row_in_the_inbox_and_in_sent`, `a_message_downloaded_while_it_was_being_sent_keeps_its_own_pictures`. | |
| G22 | `one_mailbox_moves_with_what_waits_and_the_others_stay_as_they_are`, `what_arrives_during_the_passage_is_announced_once` in [transfer.rs](../../app/tests/gmail_mailbox/transfer.rs). | |
| G23 | `back_over_imap_every_message_is_found_again_and_an_uncertain_send_is_not_repeated`, `a_mailbox_that_imap_does_not_open_can_only_be_suspended_and_stays_readable`. | |
| G24 | `a_passage_cut_while_the_contents_come_goes_on_and_loses_nothing`. Le misure di G01 si ripetono dopo il passaggio in `fifty_thousand_messages_are_the_same_through_imap_and_the_api`. | L'inventario intero di 50.000 messaggi via API, che alle quote di Google dura ore. La prova ne misura un minuto. La fine dell'inventario è provata su caselle piccole. |

In queste prove l'orologio del simulatore e quello di Qamille avanzano insieme, quindi nessuna aspetta davvero un minuto.
Le prove che usano anche IMAP e SMTP girano ognuna in un processo suo e solo su Linux, perché lì un processo può
fidarsi del certificato creato per la prova.
Il simulatore ha le sue in [gmail-simulator.mjs](../../desktop/tests/gmail-simulator.mjs). Si lanciano senza
compilare nulla, con `node --test tests/gmail-simulator.mjs` da `desktop`.

**Usare il simulatore a mano.** `node desktop/tests/support/fake-google/serve.mjs` scrive una riga con le porte
`https`, `imap`, `smtp`, `submission` e `control`. Gli ordini si inviano alla porta `control` come JSON, ad esempio
`{"do":"archive","email":"alba@example.invalid","count":50000}` o
`{"do":"fail","method":"messages.get","times":1,"error":"tooMany","retryAfter":20}`. `{"do":"holdMail","command":" FETCH "}`
trattiene il prossimo comando IMAP che corrisponde, fino a `{"do":"release"}`. L'elenco completo è in
[serve.mjs](../../desktop/tests/support/fake-google/serve.mjs). Con `--key` e `--cert` usa TLS.

### Misure di riferimento

Prese il 27 dicembre 2026 da G01 e G24 nel job `linux` di Verify, con la build di debug e il simulatore sulla stessa
macchina ([esecuzione 52156750550](https://github.com/acaprino/qamille-mail/actions/runs/52156750550)). Servono a
confrontare le due strade fra loro. Non dicono quanto impiega Gmail. Ogni Verify le ristampa nel suo log, nelle righe
che iniziano con `G01` e `G24`. La casella ha sempre 50.000 messaggi.

| Misura | IMAP di oggi | Gmail API, dopo il passaggio |
| --- | --- | --- |
| Prima pagina, 25 messaggi, computer vuoto | 380 ms, 36.628 byte, 8 comandi | 108 ms, 23.164 byte, 28 richieste, 507 unità |
| Mail in arrivo | Avviso dopo 54 ms, in elenco dopo 411 ms | In elenco 137 ms dopo l'avviso, 2 richieste, 22 unità |
| Controllo senza novità | | 17 ms, 182 byte, 1 richiesta, 2 unità |
| 50.001 identificativi distinti | 14,9 s, 4.520.248 byte, 170 comandi | 0,9 s, 2.823.852 byte, 101 richieste, 505 unità |
| Passaggio da IMAP alle API | | 407 ms, 8 comandi IMAP, 3 richieste, 3 unità |
| Posta meno recente, quota che restava nel minuto | | 2 s, 216 richieste, 1.830 unità: le etichette di ciò che c'è già e 50 intestazioni nuove |
| Memoria massima del processo | 32 MB dopo la prima pagina | 41 MB alla fine |

L'ultima parte dell'inventario è il vero costo del passaggio: a 20 unità per messaggio e metà della quota della casella,
50.000 intestazioni mai lette chiedono circa cinque ore e mezza. La posta già presente sul computer non le chiede.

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
| G11 | Interrompere prima e dopo il commit intermedio, poi prima dell'avanzamento finale. Simulare `history.list` con 404. | Ripresa sicura dal cursore confermato. Nuova scansione dei metadati senza svuotare l'archivio. Una sola applicazione di ciascun effetto, nessuna cancellazione desunta da un elenco parziale. Ciò che è arrivato dopo l'ultima lettura passa dalle regole senza avviso, anche se lo trova l'inventario. |
| G12 | Con accesso completo inviare dieci avvisi IDLE quasi simultanei e uno durante la sincronizzazione. Ripetere senza IDLE, con variazioni solo in Archivio e dopo il risveglio. | Al massimo una lettura History attiva per account e recupero dei cambiamenti sopraggiunti. Nessun `FETCH` su IDLE. Timer e risveglio recuperano i cambiamenti non segnalati. |

## 4. Lettura e indici

| ID | Preparazione e azione | Risultato atteso |
| --- | --- | --- |
| G13 | Aprire e indicizzare contemporaneamente la stessa fonte con due PDF omonimi, uno incluso e uno con `attachmentId`. Confrontare anche il file `raw` esportato. | Il recupero compatibile è condiviso. Ogni parte restituisce i propri byte. Il file esportato è identico al MIME fornito dal simulatore. Solo il gesto di lettura previsto può rimuovere `UNREAD`. |
| G14 | Cambiare etichetta e flag a una mail indicizzata. Riaprire con embedding disattivati e cercare per parole. Poi cambiare il contenuto di una fonte di prova. | Nessun nuovo vettore o download per la sola etichetta. FTS5 disponibile offline. La revisione cambiata invalida solo i riferimenti e i risultati derivati coinvolti. |
| G15 | Esaurire a turno budget IMAP, budget API, banda del gestore e spazio locale. Provare due account, PU01–PU03, ricerca remota interrotta e timer di ripresa. Con 1.800 MB del giorno già consumati via API far arrivare un messaggio mentre l'indice della posta vecchia non è finito. | La UI distingue le cause. Nessun passaggio automatico di protocollo. Le ricerche interrotte sono parziali. Il precaricamento non consuma quota. La ripresa non ripete le fonti già completate. L'indice dei messaggi più vecchi di un giorno si ferma a 1.800 MB, quello del messaggio appena arrivato prosegue fino a 2.000. |

## 5. Modifiche

| ID | Preparazione e azione | Risultato atteso |
| --- | --- | --- |
| G16 | Archiviare una fattura con due etichette. Rinominare una delle due dal web, segnare letto da un altro client e annullare l'archiviazione in Qamille. | `INBOX` torna presente, il nuovo nome e la lettura effettuata altrove sono conservati. Il messaggio mantiene lo stesso ID e non viene eliminato. |
| G17 | Confermare un'azione su 1.001 messaggi. Aggiungere una risposta al thread, simulare una parte non applicata e una risposta persa. | Ogni richiesta rispetta il limite di 1.000 ID. Si verificano gli effetti sui soli ID confermati. Nessuna azione sulla risposta nuova o ripetizione dei successi. |
| G18 | Provare spam, cestino e ripristino con una regola attiva. Riprodurre il medesimo arrivo tramite History, timer e riavvio. Ripetere con una regola sugli allegati, anche quando Gmail non risponde alla richiesta dei file, con un'azione dall'esito non visto e fermando la regola mentre Gmail risponde. | Stato riconciliato anche senza ritorno automatico in Inbox. Una sola applicazione della regola. I file si chiedono una volta per messaggio, senza aprirlo. Ciò che è rimasto in sospeso si chiude alla lettura successiva, anche senza posta nuova. Una regola fermata non chiede altro, e ciò che Gmail aveva già fatto risulta eseguito. Nessuna chiamata `messages.delete` o `batchDelete`. |

## 6. Bozze e invii

| ID | Preparazione e azione | Risultato atteso |
| --- | --- | --- |
| G19 | Inviare con alias accettato, Ccn, allegato e riferimenti di risposta. Ripetere con alias in attesa, avvisi della bozza, doppio clic e una connessione a Gmail che non si apre, poi riaprirla. | Il caso valido usa una sola `messages.send`. Destinatari corretti, Ccn non visibili a To e Cc, thread coerente e una copia in Inviati. Alias non autorizzato bloccato. Senza connessione l'invio aspetta e parte da solo una volta sola, senza **Invio da verificare**. |
| G20 | Aggiornare una bozza sul web dopo l'accodamento locale. Provare poi la revisione confermata con `drafts.send` e una consegna programmata. | Il conflitto conserva entrambe le versioni. Una bozza verificata produce una sola chiamata di invio, nessuna SMTP, nessuna `messages.send` aggiuntiva. Si riconcilia l'ID del messaggio inviato. |
| G21 | Accettare l'invio nel simulatore e perdere la risposta. Riavviare prima della comparsa in Inviati. Ripetere senza prova conclusiva, con due esiti plausibili e con un messaggio alla stessa casella. | Stato **Invio da verificare**. La corrispondenza certa chiude il tentativo. I casi dubbi restano visibili. Zero reinvii automatici e nessuna seconda consegna. Il messaggio a sé stessi è una sola riga, in Posta in arrivo e in Inviati. |

## 7. Attivazione e ritorno

| ID | Preparazione e azione | Risultato atteso |
| --- | --- | --- |
| G22 | Trasferire una sola delle due caselle OAuth con una modifica pendente. Consegnare un risultato tardivo della generazione precedente. | La seconda casella resta invariata. Un solo trasporto scrive per operazione. Il vecchio risultato non sovrascrive lo stato della nuova generazione. |
| G23 | Tornare a IMAP con accesso completo, poi con solo `gmail.modify`. Mantenere un invio incerto e un contatore IMAP parzialmente consumato. | Nel primo caso si verificano UID e cartella e si conserva il consumo precedente. Nel secondo la rete resta sospesa e l'archivio è consultabile. Nessun reinvio. |
| G24 | Rieseguire G01 con gli stessi dati dopo la migrazione. Interrompere durante il recupero dei contenuti. Controllare anche account PEC, password per app e dati protetti. | Rapporto prima/dopo con tempi, costi, copertura e differenze motivate. Nessun invio o record duplicato, nessun dato protetto perso. Le altre caselle mantengono il proprio comportamento. |
