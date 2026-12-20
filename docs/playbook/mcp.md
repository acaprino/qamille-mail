# Prove degli strumenti MCP

Su una macchina autorizzata, dalla radice del progetto, esegui `node desktop/tests/mcp-playbook-native.mjs` con l’eseguibile di release corrispondente al codice in `release/Qamille.exe` oppure indicato da `QAMILLE_NATIVE_EXE`. [Lo script](../../desktop/tests/mcp-playbook-native.mjs) contiene gli argomenti e le verifiche di ogni chiamata. Il [catalogo](../mcp-tools.json) definisce gli input ammessi.

1. Per ogni gruppo usa un archivio temporaneo separato con due caselle Sample, assistente Offline, indirizzi di prova e proxy locale chiuso. L’unico gruppo con invio abilitato verifica prima il provider e il dominio `example.invalid`. Vietati account, file e destinazioni reali.
2. Il profilo `default` usa il limite Triage, tranne nella prova di consegna Sample dove usa Send. `audit` legge solo la prima casella, `none` nessuna. `all` richiede Send con limite Triage. `editor` abilita la rimozione definitiva delle bozze e `ai` l’assistente offline.
3. Per annullamenti e conflitti, rileggi lo stato. Conserva gli ID e le revisioni prodotti dalla prova. Il timestamp di posticipo, promemoria e scadenza è nel futuro e deve coincidere con quello richiesto. Per le bozze riapri lo stesso archivio da un secondo processo. Ogni gruppo riparte dai propri dati.
4. Registra il risultato per nome e profilo. L’ordine delle righe raggruppa le funzioni. Un rifiuto supera la prova solo col codice previsto e senza modifiche indesiderate. I casi di protocollo verificano direttamente JSON-RPC. Lo script segnala errori, strumenti saltati o differenze nel numero di controlli.

Per R8 confronta le righe 185 e 186 anche con una riunione assente. Solo un lavoro esistente gestito altrove può rinviare all’altro client. La prova in [mcp_protocol.rs](../../app/tests/mcp_protocol.rs) distingue i casi.

### Protocollo e catalogo

| N. | Profilo | Azione e verifica | Strumento | Risposta attesa |
|---:|---|---|---|---|
| 1 | default | Rifiuto della richiesta prima della negoziazione | JSON-RPC | Successo |
| 2 | default | Rifiuto di JSON incompleto | JSON-RPC | Successo |
| 3 | default | Connessione ancora attiva dopo errore | JSON-RPC | Successo |
| 4 | default | Negoziazione protocollo e versione eseguibile | JSON-RPC | Successo |
| 5 | default | Catalogo paginato, ID univoci e schema in tutti gli strumenti | JSON-RPC | Successo |
| 6 | default | Cursore non valido rifiutato | JSON-RPC | Successo |
| 7 | default | Protocollo moderno con metadati | JSON-RPC | Successo |
| 8 | default | Versione non supportata rifiutata | JSON-RPC | Successo |
| 9 | default | Metodo inesistente rifiutato | JSON-RPC | Successo |
| 10 | default | Strumento inesistente rifiutato | JSON-RPC | Successo |
| 11 | default | ID obbligatorio per leggere un messaggio | `read_email` | `-32602` |
| 12 | default | Limite 0 rifiutato | `list_emails` | `-32602` |
| 13 | default | Accesso Triage e due caselle isolate | `get_server_info` | Successo |

### Autorizzazioni

| N. | Profilo | Azione e verifica | Strumento | Risposta attesa |
|---:|---|---|---|---|
| 14 | audit | ReadOnly limitato alla sola casella 1 | `list_accounts` | Successo |
| 15 | audit | Solo i 7 messaggi della casella autorizzata | `list_emails` | Successo |
| 16 | audit | Visibile solo la rubrica derivata dalla casella 1 | `list_address_books` | Successo |
| 17 | audit | Messaggio della casella 2 non leggibile | `read_email` | `not_found` |
| 18 | audit | Stato della casella 2 non visibile | `get_account_status` | `not_found` |
| 19 | audit | Fissare messaggi negato in sola lettura | `email_action` | `permission_denied` |
| 20 | audit | Il messaggio resta senza contrassegno dopo il rifiuto | `read_email` | Successo |
| 21 | audit | Creare bozze negato in sola lettura | `create_draft` | `permission_denied` |
| 22 | audit | Creare contatti negato in sola lettura | `create_contact` | `permission_denied` |
| 23 | audit | Creare eventi negato in sola lettura | `create_event` | `permission_denied` |
| 24 | audit | Modificare preferenze negato in sola lettura | `update_preferences` | `permission_denied` |
| 25 | audit | Invio negato in sola lettura | `send_email` | `permission_denied` |
| 26 | audit | Coda vuota dopo il tentativo rifiutato | `list_operations` | Successo |

### Nessuna casella

| N. | Profilo | Azione e verifica | Strumento | Risposta attesa |
|---:|---|---|---|---|
| 27 | none | Nessuna casella visibile | `list_accounts` | Successo |
| 28 | none | Nessun messaggio visibile | `list_emails` | Successo |
| 29 | none | Nessun contatto visibile | `search_contacts` | Successo |
| 30 | none | Nessuna cartella visibile | `list_folders` | Successo |

### Profilo sconosciuto

| N. | Profilo | Azione e verifica | Strumento | Risposta attesa |
|---:|---|---|---|---|
| 31 | inexistant | Profilo non configurato rifiutato | `list_emails` | `permission_denied` |

### Permessi aggiuntivi

| N. | Profilo | Azione e verifica | Strumento | Risposta attesa |
|---:|---|---|---|---|
| 32 | all | Massimo Triage rispettato anche per profilo Send | `get_server_info` | Successo |
| 33 | all | Invio bozza negato dal massimo Triage | `send_draft` | `permission_denied` |
| 34 | all | Classificazione negata senza consenso IA | `classify_email` | `permission_denied` |
| 35 | all | Risposta automatica negata senza consenso IA | `generate_reply` | `permission_denied` |
| 36 | all | transcribe_meeting rifiutato senza consenso IA | `transcribe_meeting` | `permission_denied` |
| 37 | all | summarize_meeting rifiutato senza consenso IA | `summarize_meeting` | `permission_denied` |
| 38 | all | Eliminazione definitiva negata senza permesso aggiuntivo | `delete_draft` | `permission_denied` |
| 39 | all | Bozza iniziale ancora presente e nessuna aggiunta | `list_drafts` | Successo |

### Posta e ricerca

| N. | Profilo | Azione e verifica | Strumento | Risposta attesa |
|---:|---|---|---|---|
| 40 | default | Due provider Sample senza sincronizzazione remota | `list_accounts` | Successo |
| 41 | default | Stato della seconda casella | `get_account_status` | Successo |
| 42 | default | Posta in arrivo divisa in due cartelle con 7 e 4 messaggi | `list_folders` | Successo |
| 43 | default | Le sei etichette iniziali sono locali | `list_labels` | Successo |
| 44 | default | Prima pagina di tre messaggi con cursore | `list_emails` | Successo |
| 45 | default | Seconda pagina senza sovrapposizioni | `list_emails` | Successo |
| 46 | default | Ricerca testo Q4 trova la proposta | `search_emails` | Successo |
| 47 | default | Filtro mittente univoco | `search_emails` | Successo |
| 48 | default | Zero risultati in assenza di corrispondenze | `search_emails` | Successo |
| 49 | default | Data impossibile rifiutata | `search_emails` | `validation` |
| 50 | default | Senza server resta la ricerca testuale con avviso di modalità semantica assente | `semantic_search` | Successo |
| 51 | default | Lettura parziale del testo con prosecuzione | `read_email` | Successo |
| 52 | default | Le pagine ricompongono il corpo del messaggio | `read_email` | Successo |
| 53 | default | Conversazione con il messaggio richiesto | `read_thread` | Successo |
| 54 | default | Messaggio assente segnalato | `read_email` | `not_found` |
| 55 | default | Elenco allegati con nome e ID corretti | `list_attachments` | Successo |
| 56 | default | Lettura testo del preventivo | `read_attachment` | Successo |
| 57 | default | Download in archivio gestito, nome e dimensione | `download_attachment` | Successo |
| 58 | default | Contenuto scaricato uguale al testo originale | `read_file` | Successo |
| 59 | default | Allegato sconosciuto segnalato | `download_attachment` | `not_found` |
| 60 | default | Export eml con 1 messaggi | `export_emails` | Successo |
| 61 | default | Export eml contiene tutti i messaggi | `read_file` | Successo |
| 62 | default | Export mbox con 2 messaggi | `export_emails` | Successo |
| 63 | default | Export mbox contiene tutti i messaggi | `read_file` | Successo |

### Azioni sulla posta

| N. | Profilo | Azione e verifica | Strumento | Risposta attesa |
|---:|---|---|---|---|
| 64 | default | pin → pinned = true | `email_action`, `read_email` | Successo |
| 65 | default | unpin → pinned = false | `email_action`, `read_email` | Successo |
| 66 | default | mute → muted = true | `email_action`, `read_email` | Successo |
| 67 | default | unmute → muted = false | `email_action`, `read_email` | Successo |
| 68 | default | markAsSeen → read = true | `email_action`, `read_email` | Successo |
| 69 | default | snooze → snoozed_until = timestamp richiesto | `email_action`, `read_email` | Successo |
| 70 | default | markAsUnseen → read = false | `email_action`, `read_email` | Successo |
| 71 | default | unsnooze → snoozed_until = null | `email_action`, `read_email` | Successo |
| 72 | default | setAside → set_aside = true | `email_action`, `read_email` | Successo |
| 73 | default | archive → folder = Archive | `email_action`, `read_email` | Successo |
| 74 | default | changeReminder → reminder_at = timestamp richiesto | `email_action`, `read_email` | Successo |
| 75 | default | markAsDone → done = true | `email_action`, `read_email` | Successo |
| 76 | default | moveToTrash → folder = Trash | `email_action`, `read_email` | Successo |
| 77 | default | markAsUndone → done = false | `email_action`, `read_email` | Successo |
| 78 | default | clearReminder → reminder_at = null | `email_action`, `read_email` | Successo |
| 79 | default | moveToFolder → folder = Prove | `email_action`, `read_email` | Successo |
| 80 | default | setDue → due = timestamp richiesto | `email_action`, `read_email` | Successo |
| 81 | default | markAsSpam → folder = Spam | `email_action`, `read_email` | Successo |
| 82 | default | clearDue → due = null | `email_action`, `read_email` | Successo |
| 83 | default | moveToInbox → folder = Inbox | `email_action`, `read_email` | Successo |
| 84 | default | markThreadAsPriority → priority_thread = true | `email_action`, `read_email` | Successo |
| 85 | default | attachLabel → labels = true | `email_action`, `read_email` | Successo |
| 86 | default | unmarkThreadAsPriority → priority_thread = false | `email_action`, `read_email` | Successo |
| 87 | default | detachLabel → labels = false | `email_action`, `read_email` | Successo |
| 88 | default | changeCategoryNotification → category = Notification | `email_action`, `read_email` | Successo |
| 89 | default | changeCategoryNewsletters → category = Newsletter | `email_action`, `read_email` | Successo |
| 90 | default | changeCategoryPersonal → category = Personal | `email_action`, `read_email` | Successo |

### Etichette e disponibilità

| N. | Profilo | Azione e verifica | Strumento | Risposta attesa |
|---:|---|---|---|---|
| 91 | default | Creazione etichetta locale | `manage_label` | Successo |
| 92 | default | Rinomina dell’etichetta locale | `manage_label` | Successo |
| 93 | default | Eliminazione obsoleta dell’etichetta respinta | `manage_label` | `revision_conflict` |
| 94 | default | Eliminazione etichetta con revisione corretta | `manage_label` | Successo |
| 95 | default | Restano le cinque etichette iniziali della casella 1 | `list_labels` | Successo |
| 96 | default | Entrambe le caselle Sample segnalano sincronizzazione remota non supportata | `sync_accounts` | Successo |
| 97 | default | Richiesta di annullare una voce sconosciuta respinta | `undo_operation` | `not_found` |
| 98 | default | Insieme con ID sconosciuto respinto | `email_action` | `not_found` |
| 99 | default | Il rifiuto non modifica il messaggio valido | `read_email` | Successo |
| 100 | default | Selezione multipla, ID duplicato applicato una sola volta | `email_action` | Successo |
| 101 | default | Entrambe le righe risultano fissate oltre alla n. 10 già presente | `list_emails` | Successo |
| 102 | default | Errore di data segnalato per il singolo messaggio | `email_action` | Successo |

### Bozze e allegati

| N. | Profilo | Azione e verifica | Strumento | Risposta attesa |
|---:|---|---|---|---|
| 103 | editor | Creazione con A, Cc, Ccn e Unicode | `create_draft` | Successo |
| 104 | editor | Ripetizione della stessa richiesta senza duplicazione | `create_draft` | Successo |
| 105 | editor | Stessa chiave con testo diverso rifiutata | `create_draft` | `idempotency_conflict` |
| 106 | editor | Una sola bozza aggiunta oltre a quella di partenza | `list_drafts` | Successo |
| 107 | editor | Modifica oggetto preserva Ccn e cambia revisione | `update_draft` | Successo |
| 108 | editor | Revisione precedente respinta | `update_draft` | `revision_conflict` |
| 109 | editor | Rifiuto di file di prova fuori cartella condivisa | `register_file` | `permission_denied` |
| 110 | editor | Importazione di file autorizzato | `register_file` | Successo |
| 111 | editor | La copia importata resta invariata se cambia l’originale | `read_file` | Successo |
| 112 | editor | Aggiunta allegato alla bozza | `attach_to_draft` | Successo |
| 113 | editor | Rimozione allegato preserva testo e file originale | `remove_draft_attachment` | Successo |
| 114 | editor | Rimozione di un allegato assente rifiutata | `remove_draft_attachment` | `not_found` |
| 115 | editor | Rispondi a tutti esclude l’indirizzo del mittente locale | `create_draft` | Successo |
| 116 | editor | Inoltro con oggetto originale e destinatario vuoto | `create_draft` | Successo |
| 117 | audit | Altro profilo non può leggere la copia di un file | `read_file` | `permission_denied` |
| 118 | editor | Dopo riavvio restano testo, Ccn, oggetto e revisione | `read_draft` | Successo |
| 119 | editor | Rimozione della bozza di test col permesso dedicato | `delete_draft` | Successo |
| 120 | editor | La bozza eliminata non è più leggibile | `read_draft` | `not_found` |

### Programmazione e invio Sample

| N. | Profilo | Azione e verifica | Strumento | Risposta attesa |
|---:|---|---|---|---|
| 121 | default | Conferma preventiva dei soli due provider Sample | `list_accounts` | Successo |
| 122 | default | Preparazione della bozza locale | `create_draft` | Successo |
| 123 | default | Programmazione con data assente rifiutata | `schedule_draft` | `validation` |
| 124 | default | Programmazione nel passato rifiutata | `schedule_draft` | `validation` |
| 125 | default | Operazione futura programmata e annullabile | `schedule_draft` | Successo |
| 126 | default | Programmazione ripetuta non crea due invii | `schedule_draft` | Successo |
| 127 | default | Una sola operazione in uscita | `list_outbox` | Successo |
| 128 | default | Stato programmato disponibile per ID | `get_operation` | Successo |
| 129 | default | Annullamento dell’operazione futura | `cancel_scheduled_send` | Successo |
| 130 | default | Secondo annullamento senza effetto | `cancel_operation` | `cannot_cancel` |
| 131 | default | Conferma necessaria per riprovare l’operazione annullata | `retry_operation` | `review_required` |
| 132 | default | Il testo della bozza annullata è recuperabile | `read_draft` | Successo |
| 133 | default | Bozze remote indisponibili su Sample | `sync_drafts` | `unsupported_capability` |
| 134 | default | Account Sample non avvia il consenso Google | `authorize_calendar` | `sign_in_required` |
| 135 | default | Sincronizzazione del calendario locale | `sync_calendar` | Successo |
| 136 | default | Preparazione evento locale per RSVP | `create_event` | Successo |
| 137 | default | RSVP non disponibile in calendario locale | `respond_to_event` | `unsupported_capability` |
| 138 | default | Invio simulato con provider Sample | `send_email` | Successo |
| 139 | default | Ripetizione idempotente dell’invio su Sample | `send_email` | Successo |
| 140 | default | Contenuto cambiato a parità di chiave respinto | `send_email` | `idempotency_conflict` |
| 141 | default | Una consegna simulata distinta dall’operazione annullata | `list_operations` | Successo |
| 142 | default | Una sola copia del messaggio inviato nella posta Sample | `list_emails` | Successo |

### Calendario

| N. | Profilo | Azione e verifica | Strumento | Risposta attesa |
|---:|---|---|---|---|
| 143 | default | Calendario locale scrivibile, senza ricorrenze | `list_calendars` | Successo |
| 144 | default | Evento alle 09:00 italiane della durata di un’ora | `create_event` | Successo |
| 145 | default | Creazione ripetuta restituisce lo stesso evento | `create_event` | Successo |
| 146 | default | Lettura titolo e revisione | `read_event` | Successo |
| 147 | default | Un solo evento il 6 gennaio | `list_events` | Successo |
| 148 | default | Ricerca senza distinzione di maiuscole | `search_events` | Successo |
| 149 | default | La prima finestra libera inizia alla fine dell’evento | `find_free_slots` | Successo |
| 150 | default | Cambio titolo mantiene data e ora | `update_event` | Successo |
| 151 | default | Eliminazione con revisione precedente respinta | `delete_event` | `revision_conflict` |
| 152 | default | Export ICS gestito con un evento | `export_events` | Successo |
| 153 | default | File ICS contiene il titolo aggiornato | `read_file` | Successo |
| 154 | default | Anteprima dell’importazione senza scrivere | `import_events` | Successo |
| 155 | default | Eliminazione evento di test | `delete_event` | Successo |
| 156 | default | Nessuna copia duplicata dopo la cancellazione | `list_events` | Successo |
| 157 | default | Importazione effettiva di un evento locale | `import_events` | Successo |
| 158 | default | Il giro ICS conserva titolo e orario originario | `list_events` | Successo |
| 159 | default | Ricorrenza locale non supportata segnalata | `create_event` | `unsupported_capability` |
| 160 | default | Data impossibile rifiutata | `create_event` | `validation` |
| 161 | default | Operazione calendario inesistente segnalata | `get_calendar_operation` | `not_found` |

### Rubrica

| N. | Profilo | Azione e verifica | Strumento | Risposta attesa |
|---:|---|---|---|---|
| 162 | default | Rubrica locale modificabile, due fonti della posta in sola lettura | `list_address_books` | Successo |
| 163 | default | Creazione di un contatto locale | `create_contact` | Successo |
| 164 | default | Modifica telefono senza perdere nome ed email | `update_contact` | Successo |
| 165 | default | Rilettura del contatto aggiornato | `get_contact` | Successo |
| 166 | default | Ricerca di nome accentato | `search_contacts` | Successo |
| 167 | default | Nessun duplicato iniziale | `find_duplicates` | Successo |
| 168 | default | Creazione di una seconda scheda distinta | `create_contact` | Successo |
| 169 | default | Collegamento delle due schede della stessa persona | `link_contacts` | Successo |
| 170 | default | La scheda collegata comprende entrambi gli indirizzi | `search_contacts` | Successo |

### Riunioni

| N. | Profilo | Azione e verifica | Strumento | Risposta attesa |
|---:|---|---|---|---|
| 171 | default | Una riunione disponibile, durata 29 minuti | `list_meetings` | Successo |
| 172 | default | Note e trascrizione escluse se non richieste | `read_meeting` | Successo |
| 173 | default | Note e trascrizione richieste sono presenti | `read_meeting` | Successo |
| 174 | default | Ricerca per titolo | `search_meetings` | Successo |
| 175 | default | Trascrizione storica senza segmenti segnalata | `read_meeting_segments` | `not_found` |
| 176 | default | Nuove note, cronologia delle precedenti e revisione | `update_meeting_notes` | Successo |
| 177 | default | Scrittura su revisione obsoleta respinta | `update_meeting_notes` | `revision_conflict` |
| 178 | default | Le note più recenti restano salvate | `read_meeting` | Successo |
| 179 | default | Export markdown della riunione | `export_meeting` | Successo |
| 180 | default | Export markdown contiene le note aggiornate | `read_file` | Successo |
| 181 | default | Export json della riunione | `export_meeting` | Successo |
| 182 | default | Export json contiene le note aggiornate | `read_file` | Successo |
| 183 | default | Export txt della riunione | `export_meeting` | Successo |
| 184 | default | Export txt contiene le note aggiornate | `read_file` | Successo |
| 185 | default | Elaborazione inesistente segnalata | `get_meeting_job` | `not_found` |
| 186 | default | Annullamento di un’elaborazione assente restituisce not_found | `cancel_meeting_job` | `not_found` |

### Importazione audio sintetico

| N. | Profilo | Azione e verifica | Strumento | Risposta attesa |
|---:|---|---|---|---|
| 187 | default | Importazione di due secondi di tono WAV generato | `register_file` | Successo |
| 188 | default | Creazione della riunione tramite WAV | `import_meeting` | Successo |
| 189 | default | Operazione di importazione completata | `get_meeting_job` | `completed` |
| 190 | default | La riunione contiene due secondi di audio | `read_meeting` | Successo |
| 191 | default | Ripetere la richiesta dà la stessa registrazione | `import_meeting` | Successo |
| 192 | default | Una sola registrazione aggiunta | `list_meetings` | Successo |

### Assistente offline

| N. | Profilo | Azione e verifica | Strumento | Risposta attesa |
|---:|---|---|---|---|
| 193 | ai | Proposta di classificazione senza modifica automatica | `classify_email` | Successo |
| 194 | ai | Generazione di una bozza offline diretta al mittente Sample | `generate_reply` | Successo |
| 195 | ai | Nessuna consegna dopo la sola generazione | `list_operations` | Successo |

### Preferenze, firme e attività

| N. | Profilo | Azione e verifica | Strumento | Risposta attesa |
|---:|---|---|---|---|
| 196 | default | Preferenze iniziali e revisione | `get_preferences` | Successo |
| 197 | default | Orario di lavoro invertito respinto | `update_preferences` | `validation` |
| 198 | default | Aggiornamento nome, fuso e orari | `update_preferences` | Successo |
| 199 | default | Preferenze obsolete rifiutate | `update_preferences` | `revision_conflict` |
| 200 | default | Le preferenze restano quelle aggiornate | `get_preferences` | Successo |
| 201 | default | Creazione firma | `save_signature` | Successo |
| 202 | default | Stessa chiave, stessa firma | `save_signature` | Successo |
| 203 | default | Modifica firma incrementa revisione | `save_signature` | Successo |
| 204 | default | Eliminazione con revisione non più attuale respinta | `delete_signature` | `revision_conflict` |
| 205 | default | Eliminazione della firma temporanea | `delete_signature` | Successo |
| 206 | default | Restano le due firme iniziali | `list_signatures` | Successo |
| 207 | default | Creazione attività da una mail | `create_task_from_source` | Successo |
| 208 | default | Identità conservata col secondo tentativo | `create_task_from_source` | Successo |
| 209 | default | Scadenza impossibile respinta | `update_task` | `validation` |
| 210 | default | Cambio scadenza con data valida | `update_task` | Successo |
| 211 | default | Completamento obsoleto respinto | `complete_task` | `revision_conflict` |
| 212 | default | Completamento attività | `complete_task` | Successo |
| 213 | default | Filtro incompleti esclude il lavoro concluso | `list_tasks` | Successo |
| 214 | default | Riapertura attività | `complete_task` | Successo |
| 215 | default | Cronologia delle quattro modifiche riuscite | `list_activity` | Successo |
