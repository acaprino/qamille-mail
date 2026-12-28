# Piano di implementazione delle conversazioni e della ricerca

27 dicembre 2026 · Base di analisi `develop` a `b879f52`

[Guida](../../conversazioni-e-ricerca.md) · [Specifica delle conversazioni](../../specs/2026-12-27-conversazioni-e-ricerca-design.md) · [Specifica degli embedding](../../specs/2026-12-27-embedding-design.md)

**Stato del lavoro.** Le guide descrivono il prodotto a regime. Questo piano distingue
le parti presenti nella base di analisi dalle modifiche da realizzare. Le caselle
riguardano codice e prove. Si chiudono con il riferimento alla modifica e alla
verifica corrispondente. Le soglie in fondo sono criteri proposti, senza misure
attribuite al prodotto.

| Ambito | Base verificata nel sorgente | Risultato da consegnare |
| --- | --- | --- |
| Archivio | SQLite con WAL, indice per `thread_id` e copia della casella per processo | Gruppi transitivi e riepiloghi persistenti, letture e scritture circoscritte |
| Lista | `MailService::list` filtra, ordina e aggrega in memoria prima di paginare | Lettura per chiave, invalidazioni selettive e cache limitata |
| Embedding | Servizio configurabile, richieste e record vincolati a 256 componenti e preparazione specifica | Profilo negoziato, adattatori v1 e v2, alcune modalità facoltative |
| Ricerca | FTS5, RRF e scansione dei segmenti dei messaggi ammessi | Filtri senza caricamento globale, contesto verificato e acceleratore misurabile |
| Assistente | Fonti di posta e di riunioni già separate | Contesto per conversazione, sintesi opzionali e relazioni versionate |

Le fasi 1 e 3 possono avanzare indipendentemente dopo le prove di riferimento.
La fase 2 usa la 1. La 4 richiede 2 e 3. La 5 aggiunge capacità facoltative alla
4. La decisione della fase 6 usa la ricerca esatta della 4. L'uscita della lista
paginata non richiede un nuovo server o un nuovo modello.

Il [piano Gmail](2026-12-27-gmail-api.md#ordine-rispetto-agli-altri-due-piani)
collega l'inventario e le variazioni Gmail a queste proiezioni. Concordare
l'identità locale prima della migrazione e riusare i vettori delle fonti valide.

## 0. Preparare il confronto

- [x] Creare dati sintetici ripetibili con seed registrato. Includere due account,
  il medesimo Message-ID in entrambi, etichette sovrapposte, un gruppo molto lungo,
  messaggi senza ID, PEC e ricevute, Inviati, Spam, Cestino, posticipi, bozze,
  un PDF sostituito e una riunione con due revisioni. Riprodurre la trattativa
  da 15.000 € a 12.500 € della guida. → `app/tests/support/conversation_sample.rs`
- [x] Salvare gruppi, ordine, conteggi, ID d'azione, filtri e citazioni ottenuti
  con il percorso di riferimento. Confrontare gli insiemi di email, indipendentemente
  dal valore interno dell'ID di gruppo. → `app/tests/support/conversation_reference.txt`
- [x] Estendere i doppi di prova di `app/src/infrastructure/fake_compute.rs` e
  `app/tests/support/indexing.rs` con contatori indipendenti di segmentazione,
  inferenza di documento, domanda, immagine e sintesi. Rilevare anche accessi di rete,
  letture di corpi e ricostruzioni dell'intero archivio. → `Inferences`,
  `Source::bodies_read`, `SqliteStoreRepository::whole_reads`. Le sintesi e la rete
  si contano nei doppi di `app/tests/conversations.rs`

**Uscita.** Lo stesso campione consente un confronto ripetibile prima e dopo ogni
fase, senza account reali, servizi a pagamento o modelli da scaricare.

## 1. Costruire e migrare le conversazioni

- [x] In `app/src/domain/` isolare le regole di appartenenza e ordinamento oggi
  in `mail_export.rs` e `application/mail.rs`. Usare lo stesso calcolo per
  esportazione, notifiche, promemoria e azioni. Coprire unioni e separazioni, ID
  mancanti, cicli e chiavi uguali tra account. → `app/src/domain/conversation.rs`
- [x] In `app/src/infrastructure/sqlite_schema.sql` e `sqlite_store.rs` aggiungere
  vincoli, indici, revisioni, stato della migrazione e registro dei lavori. Assegnare
  la prossima versione libera dello schema. Proteggere l'upgrade da vecchi scrittori
  desktop e MCP. Se un processo incompatibile usa l'archivio, attendere la chiusura
  prima del cambio di schema. → schema 10 in `sqlite_conversations.sql`,
  `store_migration::upgrade_if_alone`
- [x] Costruire la proiezione a lotti per account con checkpoint su `seq` e posizione
  iniziale del `change_feed`. Registrare le modifiche concorrenti dal primo lotto,
  rigiocarle fino al punto di scambio e ripartire dall'account se il registro ha una
  lacuna. Conservare gli ID originali e il marcatore di `store_migration.rs`.
  → `conversation_store::advance`
- [x] Aggiornare le proiezioni nelle transazioni dei messaggi. Confrontare in
  parallelo i risultati della proiezione e del calcolo di riferimento sui campioni.
  Promuovere la generazione solo dopo controllo di appartenenze, orfani, conteggi e
  ultima revisione. Simulare arresto a metà lotto, disco pieno e doppio avvio.
  → `conversation_store::follow`, `verify` e `settle`
- [x] Estendere `app/tests/sqlite_store.rs`, `mail_export.rs` e `services.rs`.
  Dimostrare che la migrazione delle conversazioni funziona senza server e lascia
  immutati i file dei vettori validi, inclusi quelli di messaggi non più in cache.
  → anche `app/tests/conversations.rs` e `conversation_migration.rs`, che prova la
  manutenzione al posto di `services.rs`

**Uscita.** C1, C2 e C9. Zero chiamate di inferenza durante la migrazione e
corrispondenza completa degli insiemi di membri e delle azioni nel campione.

### Evidenze delle fasi 0 e 1

Misurate il 27 dicembre 2026 su dati sintetici.

| Modifica | Commit |
| --- | --- |
| Campione, risultato di riferimento e contatori | `d28d9e6` |
| Regole nel dominio | `734be26` |
| Schema 10, proiezione e migrazione | `d4b0a39` |
| Prove C1, C2, C9 e misure | `ac3c690` |

Verify completa, compresi i test qui sotto e clippy su Windows, è verde
nell'[esecuzione 52104177575](https://github.com/acaprino/qamille-mail/actions/runs/52104177575).
Dopo quell'esecuzione sono cambiati solo un commento e una riga stampata dalle misure.

- **C1.** `c1_a_late_key_joins_two_conversations_and_its_removal_parts_them`.
- **C2.** `c2_archiving_from_the_inbox_moves_only_what_the_inbox_shows`.
- **C9.** `c9_an_archive_gets_its_conversations_and_keeps_everything_else` e
  `c9_an_interruption_and_a_write_of_the_assistant_lose_and_repeat_nothing`.
  Coprono anche file dei vettori invariati e zero inferenze. Le altre prove di
  `conversation_migration.rs` terminano il processo, riempiono il disco e aprono un
  secondo costruttore.
- **Confronto.** 150 modifiche casuali lasciano la proiezione uguale alle regole.

Le misure usano 100.000 messaggi in un database temporaneo, su un runner Ubuntu di
GitHub, con `app/tests/scale.rs`. La colonna «Prima» viene
dall'[esecuzione 52099404241](https://github.com/acaprino/qamille-mail/actions/runs/52099404241).
La colonna «Dopo» riporta minimo e massimo di quattro esecuzioni, l'ultima delle quali
è la [52105070254](https://github.com/acaprino/qamille-mail/actions/runs/52105070254).
Tra un'esecuzione e l'altra la velocità della macchina cambia anche del doppio, quindi
le differenze piccole non sono significative.

| Misura | Prima | Dopo | Obiettivo |
| --- | ---: | ---: | ---: |
| Lista della posta in arrivo, 60 righe | 69–74 ms | 35–83 ms | 150 ms |
| Lista per conversazioni | 126–164 ms | 57–136 ms | 150 ms |
| Segnare letto un messaggio | 1 ms | 1–2 ms | 50 ms |
| Inserire 25 messaggi | 3 ms | 6–10 ms | 250 ms |
| Inserire 500 messaggi | 24–26 ms | 64–139 ms | 250 ms |
| Prima costruzione delle conversazioni | – | 14–27 s | – |
| Database | 61–66 MB | 98–103 MB | – |

Con i lotti da 250 messaggi un passo della costruzione dura in genere 23–44 ms, al
massimo 190 ms. Fa eccezione il confronto finale di ogni account, da 1,5 a 6,3 s, che
legge soltanto e lascia scrivere gli altri. La costruzione non aumenta la memoria del
processo. Una conversazione di 5.000 messaggi si scrive in 332–654 ms. Segnarne letto
uno richiede 29–42 ms.

**Limiti.** Le liste si calcolano ancora in memoria: tempi di lettura e memoria
migliorano con la fase 2. Il database cresce di circa 37 MB ogni 100.000 messaggi.
Un inserimento costa da due a sei volte di più, entro l'obiettivo. Il disco del
runner e i dati sintetici non sostituiscono una prova su un PC Windows, prevista da
REC-12–14 del [playbook](../../playbook/finestre.md#archivio-di-una-versione-precedente)
e non ancora eseguita.

## 2. Leggere a pagine e limitare la memoria

- [x] Definire in `app/src/application/ports.rs` operazioni per pagina, membri,
  singola fonte, selezione e scrittura mirata. Implementare SQLite e adattatori
  di prova. Lasciare JSON per l'area dimostrativa e i percorsi compatibili.
  → le operazioni sono in `domain/emails.rs` (`MessageSource`) e la lettura stabile
  in `StoreRepository::read_pinned`, implementate da `infrastructure/sqlite_messages.rs`.
  Senza SQLite valgono le stesse operazioni sulla lista in memoria
- [x] Sostituire in `application/mail.rs` la scansione generale con la query per
  vista e cursore. Ispezionare `EXPLAIN QUERY PLAN` per Inbox, unificata, etichette
  e conversazione. Verificare anche la seconda pagina, date uguali e ID a 64 bit.
  → `domain/listing.rs`, `infrastructure/list_store.rs`, `application/mail_rows.rs`
- [x] Portare a proiezioni limitate anche avvio, sincronizzazione ordinaria,
  indicizzazione, modifiche locali e operazioni MCP. Contare le chiamate a
  `read_store` e le istanze di `Store` complete. Una query veloce con l'intera
  casella ancora residente non soddisfa il requisito di memoria.
  → schema 11 (`sqlite_glances.sql`), `domain/sync_merge.rs`,
  `SqliteStoreRepository::whole_reads`. Resta la ricerca, che è della fase 4
- [x] Adeguare comandi Tauri, `desktop/src/lib/types.ts`, `MailList.tsx` e
  `Reader.tsx`. Mantenere l'ancora di selezione, i comandi da tastiera e i
  componenti Sigrid. Integrare il [precaricamento locale annullabile](2026-12-27-posta-uso-quotidiano.md#1-precaricamento-intelligente)
  con le pagine SQLite. Provare la liberazione della cache in tray e il cambio
  rapido di account. → `desktop/src/App.tsx` usa il cursore. `MailList.tsx` e
  `Reader.tsx` non cambiano, perché selezione e tastiera lavorano sulle righe caricate

**Uscita.** C2–C4. Nessuna lettura globale per la prima pagina e la successiva,
nessuna espansione implicita dei destinatari di un'azione. Il numero di corpi
precaricati resta limitato anche passando da 5.000 a 100.000 messaggi.

### Evidenze della fase 2

Le prove sono nell'[esecuzione 52137693885](https://github.com/acaprino/qamille-mail/actions/runs/52137693885),
che comprende i test di Verify, i test interni dell'app su Windows e le misure.

- **C2.** `c2_archiving_from_the_inbox_moves_only_what_the_inbox_shows`, ora sulle righe SQLite.
- **C3.** `c3_pages_of_the_same_date_follow_each_other_whatever_happens_meanwhile` e le altre prove di
  `app/tests/mail_pages.rs`. Confrontano ogni vista con il calcolo sui messaggi, anche
  dopo modifiche casuali, con date uguali e ID di 64 bit.
- **C4.** `c4_five_messages_in_a_row_never_prepare_more_than_two_small_local_ones` in
  `app/tests/mail_preload.rs`, con un archivio SQLite.
- **Letture complete.** Il contatore resta a zero per liste, pagine successive, risposte
  di una conversazione, scritture, sincronizzazione ed elenchi di MCP.
- **Piani di lettura.** Ogni pagina usa un indice nell'ordine della lista, senza
  ordinamenti temporanei. Lo controlla la stessa prova delle pagine.

Le misure usano gli stessi 100.000 messaggi sintetici della fase 1 e lo stesso tipo di
runner. Prima e dopo vengono da esecuzioni diverse, quindi contano le differenze grandi.

| Misura | Fase 1 | Fase 2 |
| --- | ---: | ---: |
| Posta in arrivo, 60 righe | 35–83 ms | 6–7 ms |
| Posta in arrivo per conversazioni | 57–136 ms | 6 ms |
| Righe 601–660, per messaggi e per conversazioni | – | 5–8 ms |
| Segnare letto un messaggio | 1–2 ms | meno di 1 ms |
| Inserire 25 messaggi | 6–10 ms | 8–10 ms |
| Inserire 500 messaggi | 64–139 ms | 135–136 ms |
| Prima preparazione, comprese le righe brevi | 14–27 s | 26–39 s |
| Database | 98–103 MB | 111–115 MB |

**Limiti.** La ricerca carica ancora l'intera casella, 342 MB in questo campione, e
impiega circa 0,8 s. È il lavoro della fase 4. La prima preparazione di un archivio
esistente dura di più e il database cresce di altri 12 MB ogni 100.000 messaggi. Il
runner non sostituisce un PC Windows: P19 e REC-12–14 del playbook restano da eseguire.

## 3. Rendere intercambiabile il servizio di embedding

- [x] Esporre profilo e operazioni v2 in `server/src/embedding.rs`,
  `server/src/compute/` e negli adattatori di `compute/src/`. Separare gli
  adattatori che implementano segmentazione, prefissi, immagini e inferenza.
  Verificare profilo e permessi a ogni richiesta. Mantenere v1 isolata.
  → il profilo è in `server/src/compute/profile.rs` e si legge da `/health`
- [x] In `app/src/application/compute.rs` e `infrastructure/http_compute.rs`
  trasportare esplicitamente il profilo per ogni lavoro, anche passando tra
  thread. Togliere dal percorso v2 modello fisso, prefissi, tokenizer specifico
  e lunghezza globale. Gestire la matrice client/server v1 e v2.
  → `domain/embedding.rs` descrive profilo e spazio
- [x] In `rag.rs` e `rag_segments.rs` introdurre formato versionato, dimensioni
  verificate, lettori storici e manifesto locale. Inventariare ogni segmento.
  Controllare compatibilità prima del riuso e simulare un cambio a metà lotto.
  → al posto di segmenti e manifesto c'è un database SQLite per account,
  `infrastructure/vector_index.rs`. I formati precedenti si leggono in
  `infrastructure/legacy_vectors.rs`. Il motivo è nella
  [specifica](../../specs/2026-12-27-embedding-design.md)
- [x] In `application/indexing.rs` gestire pubblicazione atomica, stato parziale
  per modalità, quote, retry e pulizia. Esporre l'impatto previsto prima della
  ricostruzione e la possibilità di rinviarla. Non azzerare BM25.
  → `VectorCoverage` in `domain/indexing.rs`, mostrata in Impostazioni › Ricerca
- [x] Verificare con due identità della stessa dimensione, due dimensioni diverse,
  un servizio testuale e uno multimodale. Contare gli ingressi effettivamente
  inviati al cambio di capacità. Conservare le regole amministrative di rete.
  → `app/tests/embedding_contract.rs`, `server/tests/embedding_admin.rs`

**Uscita.** E1–E7. Un profilo sconosciuto o incompatibile lascia leggibili posta,
ricerca lessicale e fonti già disponibili. Nessun vettore viene confrontato per
la sola coincidenza del nome o della lunghezza.

### Evidenze della fase 3

Le prove dell'app sono nell'[esecuzione 52143504883](https://github.com/acaprino/qamille-mail/actions/runs/52143504883).
Quelle del server sono anche nell'[esecuzione 52140295339](https://github.com/acaprino/qamille-mail/actions/runs/52140295339).
Senza altra indicazione, i nomi sono in `app/tests/embedding_contract.rs`.

- **E1.** `e1_any_name_length_and_prompt_takes_the_same_path`. Sul server,
  `a_model_with_its_own_length_and_prompts_works_through_the_v2_profile_only`.
- **E2.** `e2_the_space_decides_not_the_length_nor_the_address`.
- **E3.** `e3_a_text_only_service_works_at_once_and_only_the_pictures_are_made_later`.
  Conta gli ingressi inviati quando arrivano le immagini.
- **E4.** `e4_a_change_between_two_requests_never_mixes_two_spaces`. Sul server,
  `a_change_during_the_work_answers_409_and_the_new_profile_works_at_once`.
- **E5.** `e5_an_answer_against_the_contract_writes_nothing_and_costs_the_message_nothing`
  e `e5_a_busy_service_is_a_wait_and_an_unreadable_picture_costs_only_itself`.
- **E6.** `e6_the_vectors_of_every_older_format_are_moved_and_the_others_are_explained`
  e `e6_older_vectors_of_another_model_stay_until_the_person_decides`. I vettori
  validi si spostano senza nuove inferenze.
- **E7.** `e7_an_interruption_at_any_point_repeats_no_work_and_loses_none`,
  `e7_a_full_account_publishes_nothing_and_goes_on_when_there_is_room` e
  `e7_damaged_vectors_leave_the_words_and_are_made_again_on_request`.
- **E9, prima parte.** `e9_one_question_serves_every_account_and_the_one_left_behind_answers_with_its_words`.
  La copertura per account è della fase 4.

**Limiti.** Le prove simulano la quota dell'account piena, non un disco fisico pieno.
Il servizio di embedding è simulato: nessun modello reale è stato confrontato.
IDX-03–IDX-07 e REC-12 del [playbook](../../playbook/finestre.md) si eseguono su un
PC Windows e restano da provare.

## 4. Collegare ricerca, conversazioni e fonti

- [x] Passare a `SearchGateway` il perimetro autorizzato e i filtri compilati
  da `domain/search.rs`. Adattare `lexical_index.rs` e `rag.rs` a insiemi di ID
  a lotti. Conservare RRF, risultati individuali e paginazione oltre la prima pagina.
  → la ricerca comune è in `domain/retrieval.rs`
- [x] Contare gli embedding della domanda nell'unificata. Separare le classifiche
  per spazio e verificare la copertura durante il cambio di servizio di un account.
- [x] In `application/assistant.rs` recuperare i messaggi circostanti soltanto dopo
  il ranking. Stabilire il budget dal servizio configurato. Rendere riconoscibili
  le fonti escluse per limite, senza mostrarne informazioni se prive di permesso.
  → `application/answer_mail.rs`
- [x] Verificare versione, impronta e intervallo prima di citare. Propagare
  copertura e riferimenti in Tauri e `adapters/mcp/tools.rs`. Verificare con
  `app/tests/search.rs` e `mcp_protocol.rs` i filtri impossibili, le revoche
  durante l'esecuzione e il ripiego su BM25.
  → le revoche durante la domanda sono in `app/tests/answers.rs`

**Uscita.** C5–C7 ed E9. Ripetendo la stessa domanda con data o profilo più restrittivi,
nessun risultato, passaggio inviato al modello o conteggio rivela dati esclusi.

### Evidenze della fase 4

Le prove sono nell'[esecuzione 52147659270](https://github.com/acaprino/qamille-mail/actions/runs/52147659270).
Senza altra indicazione, i nomi sono in `app/tests/answers.rs`.

- **C5.** `c5_an_answer_reads_the_offer_and_the_agreement_and_a_date_leaves_the_agreement_out`.
- **C6.** `c6_two_messages_never_answer_half_of_a_question_each`, per lista, assistente e MCP.
- **C7.** `c7_a_file_replaced_during_the_question_is_not_quoted_as_it_was`,
  `c7_what_is_gone_during_the_question_is_not_given` e
  `c7_a_permission_withdrawn_during_the_question_gives_nothing`. La riunione corretta
  è della fase 5.
- **E9.** `e9_one_question_serves_every_account_and_the_one_left_behind_answers_with_its_words`
  in `app/tests/embedding_contract.rs`. Verifica anche la copertura di ogni account.
- **Limiti del contesto.** `sources_that_do_not_fit_are_named_and_the_best_ones_stay` e
  `one_long_conversation_does_not_take_the_place_of_the_others`. La seconda controlla
  che ricerca, assistente e MCP non leggano mai l'intera casella.

Le misure usano gli stessi 100.000 messaggi sintetici, senza indice delle parole, dopo le
[misure della fase 2](#evidenze-della-fase-2). Sono nell'[esecuzione 52146997820](https://github.com/acaprino/qamille-mail/actions/runs/52146997820).

| Misura | Fase 2 | Fase 4 |
| --- | ---: | ---: |
| Cercare una parola | circa 800 ms | 757–824 ms |
| Memoria usata dalla ricerca | +342 MB | da 0 a +7 MB |

**Difetto corretto.** Quando nessun messaggio conteneva tutte le parole di una domanda,
l'assistente cercava le singole parole senza i filtri di data e mittente.

**Limiti.** Senza indice la ricerca legge ancora tutti i testi, quindi il tempo resta
quello di prima. La misura con l'indice e l'obiettivo dei 500 ms sono della fase 6.
AI-08–AI-10 del [playbook](../../playbook/rubrica.md#assistente) restano da eseguire
su un PC Windows.

## 5. Aggiungere sintesi e riunioni

- [x] Modellare consenso, coda deduplicata, costo, revoca e stato delle sintesi
  per account. Registrare dipendenze dalle revisioni dei membri e del generatore.
  Rifiutare lavori ormai superati anche se il servizio risponde con successo.
  → `application/summaries.rs`, `domain/summary.rs` e `infrastructure/summary_store.rs`
- [x] Collegare `application/meetings.rs`, `domain/meeting.rs` e l'assistente.
  Mantenere separati i permessi su email e registrazioni. Conservare versione,
  segmento e posizione audio, con riapertura sulla fonte corretta.
- [x] Verificare ricerca di sola posta, confronto con una riunione autorizzata,
  correzione della trascrizione, revoca e cancellazione. Aggiungere i casi a
  `app/tests/meetings.rs` e `meeting_mcp.rs`. Usare il simulatore del generatore.

**Uscita.** C5–C8. Con sintesi spente il contatore del generatore in background
resta a zero. La revoca rimuove i derivati senza cancellare note o indici originali.

### Evidenze della fase 5

Le prove sono nell'[esecuzione 52149360110](https://github.com/acaprino/qamille-mail/actions/runs/52149360110).
Le sintesi sono in `app/tests/summaries.rs`, le riunioni in `app/tests/meetings.rs`.

- **C5 e C6 con le sintesi.** `c6_a_summary_that_looks_like_the_answer_does_not_pass_the_filters` e
  `a_summary_suggests_the_messages_to_read_and_is_never_the_evidence`. Una sintesi propone messaggi da
  leggere, e la risposta cita soltanto i messaggi.
- **C7 con le riunioni.** `c7_a_transcript_corrected_during_the_answer_is_read_again`,
  `c7_a_meeting_left_out_or_deleted_during_the_answer_is_not_a_source` e
  `an_answer_from_sources_that_keep_changing_is_not_given`.
- **C8.** `c8_without_consent_nothing_is_asked_and_the_mail_is_found_as_before` e
  `c8_without_a_service_or_with_its_quota_used_up_the_search_goes_on`.
- **Revoca e lavori superati.** `turning_them_off_hides_and_deletes_them_also_during_a_request` e
  `a_summary_of_a_conversation_that_changed_meanwhile_is_refused`.
- **Sola posta e confronto.** `a_question_about_mail_reads_no_meeting_and_a_comparison_reads_both`.
- **MCP.** `meeting_tools_read_canonical_versions_exclude_tombstones_and_bound_pages`
  in `app/tests/meeting_mcp.rs` copre data, trascrizione corretta, esclusione e cancellazione.

**Su Windows.** Il passo sui riassunti di `desktop/tests/live/assistente.mjs` è riuscito sul
programma vero nell'[esecuzione 52168472941](https://github.com/acaprino/qamille-mail/actions/runs/52168472941).
Restano da eseguire a mano AI-11–AI-14 del [playbook](../../playbook/rubrica.md#assistente).

## 6. Misure e decisione sull'acceleratore

Eseguire le misure estese nella pipeline di release o in un flusso dedicato su
Windows, con lo stesso hardware, corpus, configurazione e profilo di build. Separare
avvio a freddo e cache calda. Registrare commit, parametri, almeno 30 ripetizioni,
mediana e p95. Confrontare 5.000, 50.000 e 100.000 messaggi, desktop da solo e con
MCP collegato. Il tempo del servizio di embedding si misura anche separatamente.

| Prova | Criterio di decisione |
| --- | --- |
| Avvio, prima pagina, pagina successiva e apertura | Nessuna scansione completa per la lista. Misurare tempo alla prima riga visibile e all'apertura completa rispetto alla base. |
| RAM a riposo e in tray dopo 60 secondi | Sommare separatamente memoria privata impegnata e working set privato di desktop, WebView2 e MCP. Confrontare a parità di stato e riportare la variazione per dimensione del corpus. |
| Ricerca locale a 50.000 messaggi | Obiettivo p95 entro 500 ms ai primi risultati locali secondo la [specifica di ricerca](../../ricerca-email-specifica.md#43-verifiche-duso-e-prestazioni). Riportare anche tempo totale e copertura. |
| Ricerca vettoriale su almeno 100 domande ripetibili | Confrontare con scansione esatta sul medesimo insieme filtrato. Proposta per adottare un acceleratore, recall@10 almeno 0,95 e p95 inferiore di almeno il 20%, senza superare quote o budget di memoria. |
| Aggiornamenti e recupero | Misurare spazio di picco, tempo di ricostruzione e costo delle modifiche. Zero fonti escluse o eliminate, inclusi casi di indice in ritardo. |

- [x] Provare un indice approssimato, per esempio HNSW, solo se la scansione esatta
  è un limite misurato. Calcolare recall@10 come frazione dei primi dieci risultati
  esatti ritrovati, usando il numero effettivo se inferiore a dieci. Provare a parte
  le query senza risultati, i filtri selettivi e gli account piccoli.
  → la scansione esatta non è un limite misurato, quindi l'indice non è stato provato
- [x] Eseguire E8. Registrare scelta, misure e costo su disco. Se le soglie non sono
  raggiunte, mantenere la scansione esatta e documentare il motivo.
  → resta la scansione esatta

### Evidenze della fase 6

**Decisione.** Nessun indice approssimato. Il confronto con ogni vettore è esatto, vede
subito le modifiche e non occupa altro disco. Con 50.000 messaggi una domanda che usa
parole e vettori richiede 0,9 s al 95° percentile, a cui segue comunque la risposta del
modello. Un grafo HNSW di solito tiene in memoria i vettori, che qui sono da 0,2 a
1,2 GB, e richiede una strada a parte per filtri e modifiche recenti. Conviene riconsiderarlo se le
domande superano 2 s. In queste misure succederebbe oltre i 100.000 messaggi.

**E8.** `e8_a_permitted_part_with_recent_changes_is_compared_whole_and_costs_no_inference`
in `app/tests/embedding_contract.rs`.

**Che cosa è cambiato nel codice.** Fino a quattro thread leggono i messaggi e confrontano
i vettori. Una ricerca di sole parole legge ogni messaggio una volta. Un testo accentato
si normalizza solo quando le sue lettere non bastano a decidere. Il test
`the_building_ends_while_the_mail_goes_on_changing` in `app/tests/conversation_migration.rs`
copre un difetto trovato durante le misure. Se un altro processo scriveva senza sosta, il
confronto finale delle conversazioni poteva ripartire ogni volta. Senza la correzione la
prova non finisce in un minuto, come mostra l'[esecuzione 52178121834](https://github.com/acaprino/qamille-mail/actions/runs/52178121834).

#### Ricerca e lista

Le misure sono di `app/tests/scale.rs`, su runner `windows-2022` di GitHub con 4 processori.
Metà dei messaggi ha un testo locale di circa 2.000 caratteri con accenti. L'altra metà ha
solo le intestazioni e l'indice. Ogni riga ha da 30 a 100 ripetizioni. Il servizio
di embedding è simulato, quindi il suo tempo è escluso. La colonna «Prima» è il codice
`d16b506`, nell'[esecuzione 52159653542](https://github.com/acaprino/qamille-mail/actions/runs/52159653542).
La colonna «Dopo» è l'[esecuzione 52169337512](https://github.com/acaprino/qamille-mail/actions/runs/52169337512).
Dove ci sono due valori vengono da due macchine dello stesso tipo.

| 50.000 messaggi, 95° percentile | Prima | Dopo |
| --- | ---: | ---: |
| Cercare una parola | 1.931 ms | 437–612 ms |
| Cercare due parole | 2.671 ms | 504–652 ms |
| Una parola di un mittente | 574 ms | 311–375 ms |
| Una parola che nessuno ha scritto | 1.909 ms | 366–462 ms |
| Domanda con le sole parole | 2.204 ms | 417–541 ms |
| Domanda con parole e vettori di 1.024 valori | 3.596 ms | 867 ms |
| Domanda con parole e vettori di 256 valori | – | 1.022 ms |
| Domanda limitata a un mittente | 567 ms | 303–373 ms |

| Vettori di 1.024 valori, 95° percentile | 5.000 | 50.000 | 100.000 |
| --- | ---: | ---: | ---: |
| Aprire l'archivio e leggere la prima pagina | 9 ms | 14 ms | 17 ms |
| Prima pagina, pagina successiva | 5 e 4 ms | 11 e 9 ms | 12 e 12 ms |
| Aprire un messaggio o una conversazione | meno di 1 ms | meno di 1 ms | meno di 1 ms |
| Cercare una parola | 46 ms | 437 ms | 865 ms |
| Domanda con parole e vettori | 97 ms | 867 ms | 1.738 ms |
| Salvare un messaggio cambiato | 2 ms | 2 ms | 2 ms |
| Aggiornarne parole e vettori | 4 ms | 47 ms | 93 ms |
| Costruire gli indici, per messaggio | 3,7 ms | 3,9 ms | 4,0 ms |
| Posta su disco | 14 MB | 141 MB | 283 MB |
| Indice delle parole | 8 MB | 69 MB | 129 MB |
| Vettori di 1.024 valori, di 256 valori | 58 e 19 MB | 582 e 196 MB | 1.164 e 393 MB |

- **Copertura.** Ogni ricerca guarda tutti i messaggi ammessi e risponde in una volta sola.
  Il tempo dei primi risultati è quindi anche il tempo totale.
- **Recupero.** Dopo un cambio di servizio ogni messaggio conserva i vettori precedenti fino
  ai nuovi, senza un secondo indice completo. Con 50.000 messaggi ricostruire gli indici
  richiede circa 3–4 minuti, più il tempo del servizio.
- **Servizio di embedding.** Il modello del server, su due thread di un runner uguale,
  impiega 89 ms per una domanda di dieci parole e 682 ms per un passaggio di 256 token, al
  95° percentile. Lo misura `real_model_times` in `compute/src/embedder.rs`,
  nell'[esecuzione 52155316944](https://github.com/acaprino/qamille-mail/actions/runs/52155316944).

#### Avvio e memoria

Le misure sono di `desktop/tests/memory-native.mjs` sull'app di release, con l'archivio
sintetico e senza servizio di embedding, nell'[esecuzione 52173750362](https://github.com/acaprino/qamille-mail/actions/runs/52173750362).
Gli avvii sono 30 per ogni dimensione, dal lancio alla prima riga della lista, guardata ogni
250 ms.

| Avvio | 5.000 | 50.000 | 100.000 |
| --- | ---: | ---: | ---: |
| Mediana | 2,1 s | 2,2 s | 2,3 s |
| 95° percentile | 2,2 s | 2,4 s | 2,5 s |
| Di cui la prima pagina della lista | 10 ms | 36 ms | 57 ms |
| Conversazioni pronte dopo la prima riga, solo la prima volta | 1 s | 16 s | 32 s |

| Memoria privata impegnata / in RAM dopo un minuto | 5.000 | 50.000 | 100.000 |
| --- | ---: | ---: | ---: |
| Finestra aperta | 236 / 199 MB | 274 / 236 MB | 236 / 198 MB |
| Finestra aperta, assistente collegato | 241 / 194 MB | 276 / 230 MB | 255 / 201 MB |
| Finestra chiusa | 236 / 105 MB | 275 / 125 MB | 235 / 120 MB |
| Finestra chiusa, assistente collegato | 242 / 108 MB | 276 / 122 MB | 250 / 126 MB |

La memoria non cresce con la posta. Di questi valori `Qamille.exe` impegna da 15 a 22 MB, ogni
processo MCP da 6 a 15 MB, il resto è WebView2. Nella prova della release con 60.000 messaggi e
la finestra chiusa `Qamille.exe` impegnava 127 e 115 MB prima della fase 2
([52117473707](https://github.com/acaprino/qamille-mail/actions/runs/52117473707) e
[52122233348](https://github.com/acaprino/qamille-mail/actions/runs/52122233348)), 46 MB
nell'[esecuzione 52168472941](https://github.com/acaprino/qamille-mail/actions/runs/52168472941).

**Limiti.** Nella ricerca di una parola l'obiettivo di 500 ms è raggiunto su una macchina e
mancato di 112 ms sull'altra. I runner hanno prestazioni variabili e manca una misura su un
PC di riferimento. Oltre i 50.000 messaggi il tempo cresce in proporzione.

## 7. Attivazione e recupero

- [x] Attivare separatamente proiezione SQLite, profilo v2, contesto, sintesi e
  acceleratore. Rilasciare prima il supporto sul server e poi usare la negoziazione
  dal client. Il desktop continua a funzionare con un server precedente.
  → le conversazioni salvate valgono per ogni account da quando sono verificate, il profilo
  da quando il server lo dichiara, le sintesi dal consenso. L'acceleratore non c'è
- [x] Provare il ripristino su una copia completa e coerente di `data/`, chiudendo
  prima desktop e processi MCP. Conservare il percorso di riferimento nella versione
  che conosce il nuovo schema. In caso di errore disattivare la proiezione derivata,
  ricostruirla dai messaggi correnti e ripetere il confronto. Evitare di riaprire
  un vecchio `store.json` o un backup al posto dei dati più recenti.
  → `app/tests/summaries.rs`, `conversation_migration.rs` e `store_migration.rs`
- [x] Per i vettori selezionare solo una generazione valida per il profilo attivo.
  Se manca, continuare con BM25. Per l'acceleratore tornare alla scansione esatta.
  Provare riavvio a ogni passaggio e cambio di profilo durante la ripresa.
  → `app/tests/embedding_contract.rs`. Senza acceleratore la scansione è già quella esatta
- [x] Eseguire le prove piccole e deterministiche in Verify su `develop`. Riservare
  eseguibile, WebView2, corpus grandi e prove estese alla release o al flusso dedicato.
  Collegare gli esiti ai casi C1–C9 ed E1–E9, aggiornare la guida se cambia
  l'esperienza e riportare gli eventuali limiti nelle note di rilascio.
  → la tabella dei casi è qui sotto. I limiti misurati sono nella
  [fase 6](#evidenze-della-fase-6) e vanno nella sezione di `CHANGELOG.md` della prossima
  versione, che si scrive con `release.mjs bump`

### Evidenze della fase 7

Le prove sono nell'[esecuzione 52169337512](https://github.com/acaprino/qamille-mail/actions/runs/52169337512).

- **Attivazione separata.** `every_part_comes_on_its_own_and_none_is_needed` in
  `app/tests/summaries.rs` prova le otto combinazioni di conversazioni salvate, indici e
  sintesi. Liste, messaggi trovati e fonti della risposta restano quelli. Le sintesi
  partono solo dopo il consenso.
- **Server precedente.** `indexing_search_model_identity_and_mcp_with_a_remote_server` in
  `app/tests/compute_remote.rs` indicizza e cerca con un server che ha soltanto la v1.
  `a_profile_that_cannot_be_used_is_not_a_reason_to_ask_with_the_older_contract` in
  `app/tests/embedding_contract.rs` esclude il passaggio alla v1 quando la v2 risponde male.
- **Copia di `data/`.** `a_copy_of_the_folder_has_everything_and_what_is_made_from_the_mail_can_be_made_again`
  copia la cartella ad app chiusa, cambia l'originale e apre la copia. Posta, bozze, attività,
  promemoria, vettori e sintesi tornano senza nuove richieste. Poi elimina conversazioni,
  indici e sintesi e li ricostruisce dai messaggi.
- **Proiezione danneggiata.** `conversations_that_do_not_match_are_never_used_and_are_built_again_later`
  in `app/tests/conversation_migration.rs`.
- **Nessun ritorno al vecchio JSON.** `an_invalid_marker_cannot_switch_the_workspace_to_the_old_json`
  in `app/tests/store_migration.rs`.
- **Riavvii e cambio di profilo.** `e7_new_starts_and_another_service_halfway_leave_every_message_an_answer`
  riapre l'app a ogni passaggio e cambia servizio a metà. Chi non ha ancora i vettori nuovi
  si trova con le parole.

La procedura per la persona è in [Ripristinare una copia](../../portable.md#ripristinare-una-copia).

| Caso | Fase con le prove | Caso | Fase con le prove |
| --- | --- | --- | --- |
| C1, C2, C9 | [0 e 1](#evidenze-delle-fasi-0-e-1) | E1–E6 | [3](#evidenze-della-fase-3) |
| C3, C4 | [2](#evidenze-della-fase-2) | E7 | [3](#evidenze-della-fase-3) e 7 |
| C5–C7 | [4](#evidenze-della-fase-4) e [5](#evidenze-della-fase-5) | E8 | [6](#evidenze-della-fase-6) |
| C8 | [5](#evidenze-della-fase-5) | E9 | [3](#evidenze-della-fase-3) e [4](#evidenze-della-fase-4) |

## Revisione finale

La revisione copre tutte le fasi per stabilità, sicurezza, correttezza, velocità, memoria,
guasti silenziosi e prove mancanti. Un secondo controllo ha riletto le correzioni da capo e
ha trovato altri quattro casi, corretti anch'essi. Le prove sono nelle esecuzioni
[52183893827](https://github.com/acaprino/qamille-mail/actions/runs/52183893827) e
[52186955604](https://github.com/acaprino/qamille-mail/actions/runs/52186955604), su Linux e
su Windows.

### Difetti corretti

**Conversazioni e archivio** (`app/tests/conversations.rs` e `sqlite_store.rs`)

- Un account nuovo restava senza conversazioni salvate fino alla manutenzione successiva, e
  la lista leggeva tutta la posta. Ora le crea la scrittura dei primi messaggi.
  `a_new_account_has_its_conversations_with_its_first_messages`
- Un errore della manutenzione andava perso e un panico la fermava fino al riavvio. Ora
  l'errore si mostra e il passaggio successivo prosegue.
  `a_pass_that_breaks_is_not_the_last_one_and_its_errors_are_told`
- Un archivio illeggibile sembrava una casella vuota. Ora risponde con l'errore.
  `a_list_that_could_not_read_a_message_or_holds_an_id_twice_is_not_written`
- Salvare una bozza misurava ogni messaggio e controllava tutti i file mentre le altre
  scritture aspettavano. `derived_quota_usage_matches_the_measured_one`

**Indice** (`sqlite_store.rs`, `support/indexing.rs` ed `embedding_contract.rs`)

- A lavoro finito, l'indice rileggeva tutta la posta ogni due secondi.
  `an_account_with_nothing_to_index_is_read_again_only_when_something_changes`
- Un indice delle parole perso metteva in coda tutta la casella in una sola scrittura, e i
  messaggi letti in parte perdevano per sempre le loro parole.
  `a_lost_word_index_queues_every_message_it_had_a_part_for_each_write` e
  `a_word_index_that_began_again_still_lacks_the_words_of_the_partial_messages`
- Un server che non dichiara il nome del modello non riceveva mai richieste di vettori.
  `e1_the_name_and_the_state_of_the_model_are_not_part_of_the_contract`
- Un profilo che l'app non può usare lasciava la ricerca con le sole parole, senza dirlo.
  `a_profile_that_cannot_be_used_is_not_a_reason_to_ask_with_the_older_contract`

**Assistente** (`answers.rs` e `ai_server.rs`)

- Ogni pagina di `search_emails` rifaceva la ricerca per tutte le pagine, e il cursore
  scadeva appena un messaggio veniva letto. `a_page_of_what_an_assistant_searched_costs_one_search`
- Gli strumenti MCP non trovavano le parole di un testo rimasto sul server, e un carattere
  nullo nella domanda dava un errore.
  `an_assistant_finds_the_words_of_a_text_that_is_only_on_the_server`
- Un messaggio impossibile da scaricare arrivava al modello come se fosse intero.
  `mail_question_sends_only_its_mail_context_to_the_configured_provider`

**Sintesi** (`summaries.rs`)

- Una richiesta poteva superare i 12.000 caratteri dichiarati nelle Impostazioni, e una
  conversazione lunga scaricava tutti i suoi messaggi.
  `of_a_long_conversation_the_service_reads_the_latest_messages_and_no_other_is_downloaded`
- Alcuni giorni senza rete esaurivano i tentativi, e le sintesi non arrivavano più.
  `a_mailbox_that_does_not_answer_costs_no_try`
- Un messaggio che non arriva mai fermava le altre conversazioni dell'account.
  `one_message_that_never_arrives_does_not_keep_the_other_conversations_waiting`
- Una data futura o un orologio spostato indietro fermava la coda.
  `neither_a_date_to_come_nor_a_clock_put_back_stops_the_summaries`
- Un messaggio nuovo durante l'attesa costava una richiesta in più.
  `a_conversation_that_talks_again_waits_until_it_is_quiet`

### Misure della revisione

Le misure sono su runner Linux di GitHub con 100.000 messaggi. «Prima» viene
dall'[esecuzione 52178121834](https://github.com/acaprino/qamille-mail/actions/runs/52178121834),
la bozza dalla 52183893827. «Dopo» viene dalla 52186955604.

| Operazione, mediana | Prima | Dopo |
| --- | ---: | ---: |
| Passaggio dell'indice a riposo, ogni due secondi | 105 ms | 0,3 ms |
| Pagina di `search_emails` con 5.000 risultati | 22 s | 0,4 s |
| Salvataggio di una bozza | 320 ms | 0,2 ms |
| Attesa più lunga di una scrittura mentre si recupera un indice delle parole perso | 14 s | 0,5 s |

### Costi e limiti che restano

- Segnare come letti 20.000 messaggi insieme richiede 2,7 s, contro 1,1 s senza conversazioni
  salvate. Con 500 messaggi richiede 59 ms. La memoria non supera 121 MB.
- La prima scrittura dopo quella di un altro processo richiede circa 60 ms invece di 1 ms.
- La manutenzione controlla i file una volta al minuto in 0,2 s. Una scrittura può aspettarla.
- Se si elimina a mano l'indice delle parole di un account con soli messaggi letti in parte,
  serve «Riprova contenuti incompleti» nelle Impostazioni.
- Una riga di vettori danneggiata senza che SQLite lo rilevi resta segnalata anche dopo
  «Reindicizza», ma il messaggio si trova con le parole. I vettori ricevuti si controllano
  prima di scriverli, quindi può nascere solo da un guasto del disco.
