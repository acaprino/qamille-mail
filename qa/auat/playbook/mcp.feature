# language: it
@runner_nativo @mcp
Funzionalità: Qamille · Strumenti MCP su archivi Sample

  # docs/playbook/mcp.md · 1
  Scenario: MCP-001 JSON-RPC · Rifiuto della richiesta prima della negoziazione
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 1 del runner MCP
    Quando eseguo JSON-RPC per la prova «Rifiuto della richiesta prima della negoziazione»
    Allora `-32000`
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 2
  Scenario: MCP-002 JSON-RPC · Rifiuto di JSON incompleto
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 2 del runner MCP
    Quando eseguo JSON-RPC per la prova «Rifiuto di JSON incompleto»
    Allora `-32700`
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 3
  Scenario: MCP-003 JSON-RPC · Connessione ancora attiva dopo errore
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 3 del runner MCP
    Quando eseguo JSON-RPC per la prova «Connessione ancora attiva dopo errore»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 4
  Scenario: MCP-004 JSON-RPC · Negoziazione protocollo e versione eseguibile
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 4 del runner MCP
    Quando eseguo JSON-RPC per la prova «Negoziazione protocollo e versione eseguibile»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 5
  Scenario: MCP-005 JSON-RPC · Catalogo paginato, ID univoci e schema in tutti gli strumenti
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 5 del runner MCP
    Quando eseguo JSON-RPC per la prova «Catalogo paginato, ID univoci e schema in tutti gli strumenti»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 6
  Scenario: MCP-006 JSON-RPC · Cursore non valido rifiutato
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 6 del runner MCP
    Quando eseguo JSON-RPC per la prova «Cursore non valido rifiutato»
    Allora `-32602`
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 7
  Scenario: MCP-007 JSON-RPC · Protocollo moderno con metadati
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 7 del runner MCP
    Quando eseguo JSON-RPC per la prova «Protocollo moderno con metadati»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 8
  Scenario: MCP-008 JSON-RPC · Versione non supportata rifiutata
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 8 del runner MCP
    Quando eseguo JSON-RPC per la prova «Versione non supportata rifiutata»
    Allora `-32022`
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 9
  Scenario: MCP-009 JSON-RPC · Metodo inesistente rifiutato
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 9 del runner MCP
    Quando eseguo JSON-RPC per la prova «Metodo inesistente rifiutato»
    Allora `-32601`
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 10
  Scenario: MCP-010 JSON-RPC · Strumento inesistente rifiutato
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 10 del runner MCP
    Quando eseguo JSON-RPC per la prova «Strumento inesistente rifiutato»
    Allora `-32602`
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 11
  Scenario: MCP-011 `read_email` · ID obbligatorio per leggere un messaggio
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 11 del runner MCP
    Quando eseguo `read_email` per la prova «ID obbligatorio per leggere un messaggio»
    Allora `-32602`
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 12
  Scenario: MCP-012 `list_emails` · Limite 0 rifiutato
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 12 del runner MCP
    Quando eseguo `list_emails` per la prova «Limite 0 rifiutato»
    Allora `-32602`
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 13
  Scenario: MCP-013 `get_server_info` · Accesso Triage e due caselle isolate
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 13 del runner MCP
    Quando eseguo `get_server_info` per la prova «Accesso Triage e due caselle isolate»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 14
  Scenario: MCP-014 `list_accounts` · ReadOnly limitato alla sola casella 1
    Dato un archivio temporaneo Sample con profilo audit, assistente offline e i parametri della prova 14 del runner MCP
    Quando eseguo `list_accounts` per la prova «ReadOnly limitato alla sola casella 1»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 15
  Scenario: MCP-015 `list_emails` · Solo i 7 messaggi della casella autorizzata
    Dato un archivio temporaneo Sample con profilo audit, assistente offline e i parametri della prova 15 del runner MCP
    Quando eseguo `list_emails` per la prova «Solo i 7 messaggi della casella autorizzata»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 16
  Scenario: MCP-016 `list_address_books` · Visibile solo la rubrica derivata dalla casella 1
    Dato un archivio temporaneo Sample con profilo audit, assistente offline e i parametri della prova 16 del runner MCP
    Quando eseguo `list_address_books` per la prova «Visibile solo la rubrica derivata dalla casella 1»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 17
  Scenario: MCP-017 `read_email` · Messaggio della casella 2 non leggibile
    Dato un archivio temporaneo Sample con profilo audit, assistente offline e i parametri della prova 17 del runner MCP
    Quando eseguo `read_email` per la prova «Messaggio della casella 2 non leggibile»
    Allora `not_found`
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 18
  Scenario: MCP-018 `get_account_status` · Stato della casella 2 non visibile
    Dato un archivio temporaneo Sample con profilo audit, assistente offline e i parametri della prova 18 del runner MCP
    Quando eseguo `get_account_status` per la prova «Stato della casella 2 non visibile»
    Allora `not_found`
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 19
  Scenario: MCP-019 `email_action` · Fissare messaggi negato in sola lettura
    Dato un archivio temporaneo Sample con profilo audit, assistente offline e i parametri della prova 19 del runner MCP
    Quando eseguo `email_action` per la prova «Fissare messaggi negato in sola lettura»
    Allora `permission_denied`
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 20
  Scenario: MCP-020 `read_email` · Il messaggio resta senza contrassegno dopo il rifiuto
    Dato un archivio temporaneo Sample con profilo audit, assistente offline e i parametri della prova 20 del runner MCP
    Quando eseguo `read_email` per la prova «Il messaggio resta senza contrassegno dopo il rifiuto»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 21
  Scenario: MCP-021 `create_draft` · Creare bozze negato in sola lettura
    Dato un archivio temporaneo Sample con profilo audit, assistente offline e i parametri della prova 21 del runner MCP
    Quando eseguo `create_draft` per la prova «Creare bozze negato in sola lettura»
    Allora `permission_denied`
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 22
  Scenario: MCP-022 `create_contact` · Creare contatti negato in sola lettura
    Dato un archivio temporaneo Sample con profilo audit, assistente offline e i parametri della prova 22 del runner MCP
    Quando eseguo `create_contact` per la prova «Creare contatti negato in sola lettura»
    Allora `permission_denied`
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 23
  Scenario: MCP-023 `create_event` · Creare eventi negato in sola lettura
    Dato un archivio temporaneo Sample con profilo audit, assistente offline e i parametri della prova 23 del runner MCP
    Quando eseguo `create_event` per la prova «Creare eventi negato in sola lettura»
    Allora `permission_denied`
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 24
  Scenario: MCP-024 `update_preferences` · Modificare preferenze negato in sola lettura
    Dato un archivio temporaneo Sample con profilo audit, assistente offline e i parametri della prova 24 del runner MCP
    Quando eseguo `update_preferences` per la prova «Modificare preferenze negato in sola lettura»
    Allora `permission_denied`
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 25
  Scenario: MCP-025 `send_email` · Invio negato in sola lettura
    Dato un archivio temporaneo Sample con profilo audit, assistente offline e i parametri della prova 25 del runner MCP
    Quando eseguo `send_email` per la prova «Invio negato in sola lettura»
    Allora `permission_denied`
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 26
  Scenario: MCP-026 `list_operations` · Coda vuota dopo il tentativo rifiutato
    Dato un archivio temporaneo Sample con profilo audit, assistente offline e i parametri della prova 26 del runner MCP
    Quando eseguo `list_operations` per la prova «Coda vuota dopo il tentativo rifiutato»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 27
  Scenario: MCP-027 `list_accounts` · Nessuna casella visibile
    Dato un archivio temporaneo Sample con profilo none, assistente offline e i parametri della prova 27 del runner MCP
    Quando eseguo `list_accounts` per la prova «Nessuna casella visibile»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 28
  Scenario: MCP-028 `list_emails` · Nessun messaggio visibile
    Dato un archivio temporaneo Sample con profilo none, assistente offline e i parametri della prova 28 del runner MCP
    Quando eseguo `list_emails` per la prova «Nessun messaggio visibile»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 29
  Scenario: MCP-029 `search_contacts` · Nessun contatto visibile
    Dato un archivio temporaneo Sample con profilo none, assistente offline e i parametri della prova 29 del runner MCP
    Quando eseguo `search_contacts` per la prova «Nessun contatto visibile»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 30
  Scenario: MCP-030 `list_folders` · Nessuna cartella visibile
    Dato un archivio temporaneo Sample con profilo none, assistente offline e i parametri della prova 30 del runner MCP
    Quando eseguo `list_folders` per la prova «Nessuna cartella visibile»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 31
  Scenario: MCP-031 `list_emails` · Profilo non configurato rifiutato
    Dato un archivio temporaneo Sample con profilo inexistant, assistente offline e i parametri della prova 31 del runner MCP
    Quando eseguo `list_emails` per la prova «Profilo non configurato rifiutato»
    Allora `permission_denied`
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 32
  Scenario: MCP-032 `get_server_info` · Massimo Triage rispettato anche per profilo Send
    Dato un archivio temporaneo Sample con profilo all, assistente offline e i parametri della prova 32 del runner MCP
    Quando eseguo `get_server_info` per la prova «Massimo Triage rispettato anche per profilo Send»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 33
  Scenario: MCP-033 `send_draft` · Invio bozza negato dal massimo Triage
    Dato un archivio temporaneo Sample con profilo all, assistente offline e i parametri della prova 33 del runner MCP
    Quando eseguo `send_draft` per la prova «Invio bozza negato dal massimo Triage»
    Allora `permission_denied`
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 34
  Scenario: MCP-034 `classify_email` · Classificazione negata senza consenso IA
    Dato un archivio temporaneo Sample con profilo all, assistente offline e i parametri della prova 34 del runner MCP
    Quando eseguo `classify_email` per la prova «Classificazione negata senza consenso IA»
    Allora `permission_denied`
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 35
  Scenario: MCP-035 `generate_reply` · Risposta automatica negata senza consenso IA
    Dato un archivio temporaneo Sample con profilo all, assistente offline e i parametri della prova 35 del runner MCP
    Quando eseguo `generate_reply` per la prova «Risposta automatica negata senza consenso IA»
    Allora `permission_denied`
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 36
  Scenario: MCP-036 `transcribe_meeting` · transcribe_meeting rifiutato senza consenso IA
    Dato un archivio temporaneo Sample con profilo all, assistente offline e i parametri della prova 36 del runner MCP
    Quando eseguo `transcribe_meeting` per la prova «transcribe_meeting rifiutato senza consenso IA»
    Allora `permission_denied`
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 37
  Scenario: MCP-037 `summarize_meeting` · summarize_meeting rifiutato senza consenso IA
    Dato un archivio temporaneo Sample con profilo all, assistente offline e i parametri della prova 37 del runner MCP
    Quando eseguo `summarize_meeting` per la prova «summarize_meeting rifiutato senza consenso IA»
    Allora `permission_denied`
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 38
  Scenario: MCP-038 `delete_draft` · Eliminazione definitiva negata senza permesso aggiuntivo
    Dato un archivio temporaneo Sample con profilo all, assistente offline e i parametri della prova 38 del runner MCP
    Quando eseguo `delete_draft` per la prova «Eliminazione definitiva negata senza permesso aggiuntivo»
    Allora `permission_denied`
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 39
  Scenario: MCP-039 `list_drafts` · Bozza iniziale ancora presente e nessuna aggiunta
    Dato un archivio temporaneo Sample con profilo all, assistente offline e i parametri della prova 39 del runner MCP
    Quando eseguo `list_drafts` per la prova «Bozza iniziale ancora presente e nessuna aggiunta»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 40
  Scenario: MCP-040 `list_accounts` · Due provider Sample senza sincronizzazione remota
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 40 del runner MCP
    Quando eseguo `list_accounts` per la prova «Due provider Sample senza sincronizzazione remota»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 41
  Scenario: MCP-041 `get_account_status` · Stato della seconda casella
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 41 del runner MCP
    Quando eseguo `get_account_status` per la prova «Stato della seconda casella»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 42
  Scenario: MCP-042 `list_folders` · Posta in arrivo divisa in due cartelle con 7 e 4 messaggi
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 42 del runner MCP
    Quando eseguo `list_folders` per la prova «Posta in arrivo divisa in due cartelle con 7 e 4 messaggi»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 43
  Scenario: MCP-043 `list_labels` · Le sei etichette iniziali sono locali
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 43 del runner MCP
    Quando eseguo `list_labels` per la prova «Le sei etichette iniziali sono locali»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 44
  Scenario: MCP-044 `list_emails` · Prima pagina di tre messaggi con cursore
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 44 del runner MCP
    Quando eseguo `list_emails` per la prova «Prima pagina di tre messaggi con cursore»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 45
  Scenario: MCP-045 `list_emails` · Seconda pagina senza sovrapposizioni
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 45 del runner MCP
    Quando eseguo `list_emails` per la prova «Seconda pagina senza sovrapposizioni»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 46
  Scenario: MCP-046 `search_emails` · Ricerca testo Q4 trova la proposta
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 46 del runner MCP
    Quando eseguo `search_emails` per la prova «Ricerca testo Q4 trova la proposta»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 47
  Scenario: MCP-047 `search_emails` · Filtro mittente univoco
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 47 del runner MCP
    Quando eseguo `search_emails` per la prova «Filtro mittente univoco»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 48
  Scenario: MCP-048 `search_emails` · Zero risultati in assenza di corrispondenze
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 48 del runner MCP
    Quando eseguo `search_emails` per la prova «Zero risultati in assenza di corrispondenze»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 49
  Scenario: MCP-049 `search_emails` · Data impossibile rifiutata
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 49 del runner MCP
    Quando eseguo `search_emails` per la prova «Data impossibile rifiutata»
    Allora `validation`
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 50
  Scenario: MCP-050 `semantic_search` · Senza server resta la ricerca testuale con avviso di modalità semantica assente
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 50 del runner MCP
    Quando eseguo `semantic_search` per la prova «Senza server resta la ricerca testuale con avviso di modalità semantica assente»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 51
  Scenario: MCP-051 `read_email` · Lettura parziale del testo con prosecuzione
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 51 del runner MCP
    Quando eseguo `read_email` per la prova «Lettura parziale del testo con prosecuzione»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 52
  Scenario: MCP-052 `read_email` · Le pagine ricompongono il corpo del messaggio
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 52 del runner MCP
    Quando eseguo `read_email` per la prova «Le pagine ricompongono il corpo del messaggio»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 53
  Scenario: MCP-053 `read_thread` · Conversazione con il messaggio richiesto
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 53 del runner MCP
    Quando eseguo `read_thread` per la prova «Conversazione con il messaggio richiesto»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 54
  Scenario: MCP-054 `read_email` · Messaggio assente segnalato
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 54 del runner MCP
    Quando eseguo `read_email` per la prova «Messaggio assente segnalato»
    Allora `not_found`
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 55
  Scenario: MCP-055 `list_attachments` · Elenco allegati con nome e ID corretti
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 55 del runner MCP
    Quando eseguo `list_attachments` per la prova «Elenco allegati con nome e ID corretti»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 56
  Scenario: MCP-056 `read_attachment` · Lettura testo del preventivo
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 56 del runner MCP
    Quando eseguo `read_attachment` per la prova «Lettura testo del preventivo»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 57
  Scenario: MCP-057 `download_attachment` · Download in archivio gestito, nome e dimensione
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 57 del runner MCP
    Quando eseguo `download_attachment` per la prova «Download in archivio gestito, nome e dimensione»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 58
  Scenario: MCP-058 `read_file` · Contenuto scaricato uguale al testo originale
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 58 del runner MCP
    Quando eseguo `read_file` per la prova «Contenuto scaricato uguale al testo originale»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 59
  Scenario: MCP-059 `download_attachment` · Allegato sconosciuto segnalato
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 59 del runner MCP
    Quando eseguo `download_attachment` per la prova «Allegato sconosciuto segnalato»
    Allora `not_found`
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 60
  Scenario: MCP-060 `export_emails` · Export eml con 1 messaggi
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 60 del runner MCP
    Quando eseguo `export_emails` per la prova «Export eml con 1 messaggi»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 61
  Scenario: MCP-061 `read_file` · Export eml contiene tutti i messaggi
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 61 del runner MCP
    Quando eseguo `read_file` per la prova «Export eml contiene tutti i messaggi»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 62
  Scenario: MCP-062 `export_emails` · Export mbox con 2 messaggi
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 62 del runner MCP
    Quando eseguo `export_emails` per la prova «Export mbox con 2 messaggi»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 63
  Scenario: MCP-063 `read_file` · Export mbox contiene tutti i messaggi
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 63 del runner MCP
    Quando eseguo `read_file` per la prova «Export mbox contiene tutti i messaggi»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 64
  Scenario: MCP-064 `email_action`, `read_email` · pin → pinned = true
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 64 del runner MCP
    Quando eseguo `email_action`, `read_email` per la prova «pin → pinned = true»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 65
  Scenario: MCP-065 `email_action`, `read_email` · unpin → pinned = false
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 65 del runner MCP
    Quando eseguo `email_action`, `read_email` per la prova «unpin → pinned = false»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 66
  Scenario: MCP-066 `email_action`, `read_email` · mute → muted = true
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 66 del runner MCP
    Quando eseguo `email_action`, `read_email` per la prova «mute → muted = true»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 67
  Scenario: MCP-067 `email_action`, `read_email` · unmute → muted = false
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 67 del runner MCP
    Quando eseguo `email_action`, `read_email` per la prova «unmute → muted = false»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 68
  Scenario: MCP-068 `email_action`, `read_email` · markAsSeen → read = true
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 68 del runner MCP
    Quando eseguo `email_action`, `read_email` per la prova «markAsSeen → read = true»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 69
  Scenario: MCP-069 `email_action`, `read_email` · snooze → snoozed_until = timestamp richiesto
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 69 del runner MCP
    Quando eseguo `email_action`, `read_email` per la prova «snooze → snoozed_until = timestamp richiesto»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 70
  Scenario: MCP-070 `email_action`, `read_email` · markAsUnseen → read = false
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 70 del runner MCP
    Quando eseguo `email_action`, `read_email` per la prova «markAsUnseen → read = false»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 71
  Scenario: MCP-071 `email_action`, `read_email` · unsnooze → snoozed_until = null
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 71 del runner MCP
    Quando eseguo `email_action`, `read_email` per la prova «unsnooze → snoozed_until = null»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 72
  Scenario: MCP-072 `email_action`, `read_email` · setAside → set_aside = true
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 72 del runner MCP
    Quando eseguo `email_action`, `read_email` per la prova «setAside → set_aside = true»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 73
  Scenario: MCP-073 `email_action`, `read_email` · archive → folder = Archive
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 73 del runner MCP
    Quando eseguo `email_action`, `read_email` per la prova «archive → folder = Archive»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 74
  Scenario: MCP-074 `email_action`, `read_email` · changeReminder → reminder_at = timestamp richiesto
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 74 del runner MCP
    Quando eseguo `email_action`, `read_email` per la prova «changeReminder → reminder_at = timestamp richiesto»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 75
  Scenario: MCP-075 `email_action`, `read_email` · markAsDone → done = true
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 75 del runner MCP
    Quando eseguo `email_action`, `read_email` per la prova «markAsDone → done = true»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 76
  Scenario: MCP-076 `email_action`, `read_email` · moveToTrash → folder = Trash
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 76 del runner MCP
    Quando eseguo `email_action`, `read_email` per la prova «moveToTrash → folder = Trash»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 77
  Scenario: MCP-077 `email_action`, `read_email` · markAsUndone → done = false
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 77 del runner MCP
    Quando eseguo `email_action`, `read_email` per la prova «markAsUndone → done = false»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 78
  Scenario: MCP-078 `email_action`, `read_email` · clearReminder → reminder_at = null
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 78 del runner MCP
    Quando eseguo `email_action`, `read_email` per la prova «clearReminder → reminder_at = null»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 79
  Scenario: MCP-079 `email_action`, `read_email` · moveToFolder → folder = Prove
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 79 del runner MCP
    Quando eseguo `email_action`, `read_email` per la prova «moveToFolder → folder = Prove»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 80
  Scenario: MCP-080 `email_action`, `read_email` · setDue → due = timestamp richiesto
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 80 del runner MCP
    Quando eseguo `email_action`, `read_email` per la prova «setDue → due = timestamp richiesto»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 81
  Scenario: MCP-081 `email_action`, `read_email` · markAsSpam → folder = Spam
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 81 del runner MCP
    Quando eseguo `email_action`, `read_email` per la prova «markAsSpam → folder = Spam»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 82
  Scenario: MCP-082 `email_action`, `read_email` · clearDue → due = null
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 82 del runner MCP
    Quando eseguo `email_action`, `read_email` per la prova «clearDue → due = null»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 83
  Scenario: MCP-083 `email_action`, `read_email` · moveToInbox → folder = Inbox
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 83 del runner MCP
    Quando eseguo `email_action`, `read_email` per la prova «moveToInbox → folder = Inbox»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 84
  Scenario: MCP-084 `email_action`, `read_email` · markThreadAsPriority → priority_thread = true
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 84 del runner MCP
    Quando eseguo `email_action`, `read_email` per la prova «markThreadAsPriority → priority_thread = true»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 85
  Scenario: MCP-085 `email_action`, `read_email` · attachLabel → labels = true
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 85 del runner MCP
    Quando eseguo `email_action`, `read_email` per la prova «attachLabel → labels = true»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 86
  Scenario: MCP-086 `email_action`, `read_email` · unmarkThreadAsPriority → priority_thread = false
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 86 del runner MCP
    Quando eseguo `email_action`, `read_email` per la prova «unmarkThreadAsPriority → priority_thread = false»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 87
  Scenario: MCP-087 `email_action`, `read_email` · detachLabel → labels = false
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 87 del runner MCP
    Quando eseguo `email_action`, `read_email` per la prova «detachLabel → labels = false»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 88
  Scenario: MCP-088 `email_action`, `read_email` · changeCategoryNotification → category = Notification
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 88 del runner MCP
    Quando eseguo `email_action`, `read_email` per la prova «changeCategoryNotification → category = Notification»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 89
  Scenario: MCP-089 `email_action`, `read_email` · changeCategoryNewsletters → category = Newsletter
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 89 del runner MCP
    Quando eseguo `email_action`, `read_email` per la prova «changeCategoryNewsletters → category = Newsletter»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 90
  Scenario: MCP-090 `email_action`, `read_email` · changeCategoryPersonal → category = Personal
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 90 del runner MCP
    Quando eseguo `email_action`, `read_email` per la prova «changeCategoryPersonal → category = Personal»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 91
  Scenario: MCP-091 `manage_label` · Creazione etichetta locale
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 91 del runner MCP
    Quando eseguo `manage_label` per la prova «Creazione etichetta locale»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 92
  Scenario: MCP-092 `manage_label` · Rinomina dell’etichetta locale
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 92 del runner MCP
    Quando eseguo `manage_label` per la prova «Rinomina dell’etichetta locale»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 93
  Scenario: MCP-093 `manage_label` · Eliminazione obsoleta dell’etichetta respinta
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 93 del runner MCP
    Quando eseguo `manage_label` per la prova «Eliminazione obsoleta dell’etichetta respinta»
    Allora `revision_conflict`
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 94
  Scenario: MCP-094 `manage_label` · Eliminazione etichetta con revisione corretta
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 94 del runner MCP
    Quando eseguo `manage_label` per la prova «Eliminazione etichetta con revisione corretta»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 95
  Scenario: MCP-095 `list_labels` · Restano le cinque etichette iniziali della casella 1
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 95 del runner MCP
    Quando eseguo `list_labels` per la prova «Restano le cinque etichette iniziali della casella 1»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 96
  Scenario: MCP-096 `sync_accounts` · Entrambe le caselle Sample segnalano sincronizzazione remota non supportata
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 96 del runner MCP
    Quando eseguo `sync_accounts` per la prova «Entrambe le caselle Sample segnalano sincronizzazione remota non supportata»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 97
  Scenario: MCP-097 `undo_operation` · Richiesta di annullare una voce sconosciuta respinta
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 97 del runner MCP
    Quando eseguo `undo_operation` per la prova «Richiesta di annullare una voce sconosciuta respinta»
    Allora `not_found`
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 98
  Scenario: MCP-098 `email_action` · Insieme con ID sconosciuto respinto
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 98 del runner MCP
    Quando eseguo `email_action` per la prova «Insieme con ID sconosciuto respinto»
    Allora `not_found`
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 99
  Scenario: MCP-099 `read_email` · Il rifiuto non modifica il messaggio valido
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 99 del runner MCP
    Quando eseguo `read_email` per la prova «Il rifiuto non modifica il messaggio valido»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 100
  Scenario: MCP-100 `email_action` · Selezione multipla, ID duplicato applicato una sola volta
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 100 del runner MCP
    Quando eseguo `email_action` per la prova «Selezione multipla, ID duplicato applicato una sola volta»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 101
  Scenario: MCP-101 `list_emails` · Entrambe le righe risultano fissate oltre alla n
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 101 del runner MCP
    Quando eseguo `list_emails` per la prova «Entrambe le righe risultano fissate oltre alla n. 10 già presente»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 102
  Scenario: MCP-102 `email_action` · Errore di data segnalato per il singolo messaggio
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 102 del runner MCP
    Quando eseguo `email_action` per la prova «Errore di data segnalato per il singolo messaggio»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 103
  Scenario: MCP-103 `create_draft` · Creazione con A, Cc, Ccn e Unicode
    Dato un archivio temporaneo Sample con profilo editor, assistente offline e i parametri della prova 103 del runner MCP
    Quando eseguo `create_draft` per la prova «Creazione con A, Cc, Ccn e Unicode»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 104
  Scenario: MCP-104 `create_draft` · Ripetizione della stessa richiesta senza duplicazione
    Dato un archivio temporaneo Sample con profilo editor, assistente offline e i parametri della prova 104 del runner MCP
    Quando eseguo `create_draft` per la prova «Ripetizione della stessa richiesta senza duplicazione»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 105
  Scenario: MCP-105 `create_draft` · Stessa chiave con testo diverso rifiutata
    Dato un archivio temporaneo Sample con profilo editor, assistente offline e i parametri della prova 105 del runner MCP
    Quando eseguo `create_draft` per la prova «Stessa chiave con testo diverso rifiutata»
    Allora `idempotency_conflict`
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 106
  Scenario: MCP-106 `list_drafts` · Una sola bozza aggiunta oltre a quella di partenza
    Dato un archivio temporaneo Sample con profilo editor, assistente offline e i parametri della prova 106 del runner MCP
    Quando eseguo `list_drafts` per la prova «Una sola bozza aggiunta oltre a quella di partenza»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 107
  Scenario: MCP-107 `update_draft` · Modifica oggetto preserva Ccn e cambia revisione
    Dato un archivio temporaneo Sample con profilo editor, assistente offline e i parametri della prova 107 del runner MCP
    Quando eseguo `update_draft` per la prova «Modifica oggetto preserva Ccn e cambia revisione»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 108
  Scenario: MCP-108 `update_draft` · Revisione precedente respinta
    Dato un archivio temporaneo Sample con profilo editor, assistente offline e i parametri della prova 108 del runner MCP
    Quando eseguo `update_draft` per la prova «Revisione precedente respinta»
    Allora `revision_conflict`
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 109
  Scenario: MCP-109 `register_file` · Rifiuto di file di prova fuori cartella condivisa
    Dato un archivio temporaneo Sample con profilo editor, assistente offline e i parametri della prova 109 del runner MCP
    Quando eseguo `register_file` per la prova «Rifiuto di file di prova fuori cartella condivisa»
    Allora `permission_denied`
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 110
  Scenario: MCP-110 `register_file` · Importazione di file autorizzato
    Dato un archivio temporaneo Sample con profilo editor, assistente offline e i parametri della prova 110 del runner MCP
    Quando eseguo `register_file` per la prova «Importazione di file autorizzato»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 111
  Scenario: MCP-111 `read_file` · La copia importata resta invariata se cambia l’originale
    Dato un archivio temporaneo Sample con profilo editor, assistente offline e i parametri della prova 111 del runner MCP
    Quando eseguo `read_file` per la prova «La copia importata resta invariata se cambia l’originale»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 112
  Scenario: MCP-112 `attach_to_draft` · Aggiunta allegato alla bozza
    Dato un archivio temporaneo Sample con profilo editor, assistente offline e i parametri della prova 112 del runner MCP
    Quando eseguo `attach_to_draft` per la prova «Aggiunta allegato alla bozza»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 113
  Scenario: MCP-113 `remove_draft_attachment` · Rimozione allegato preserva testo e file originale
    Dato un archivio temporaneo Sample con profilo editor, assistente offline e i parametri della prova 113 del runner MCP
    Quando eseguo `remove_draft_attachment` per la prova «Rimozione allegato preserva testo e file originale»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 114
  Scenario: MCP-114 `remove_draft_attachment` · Rimozione di un allegato assente rifiutata
    Dato un archivio temporaneo Sample con profilo editor, assistente offline e i parametri della prova 114 del runner MCP
    Quando eseguo `remove_draft_attachment` per la prova «Rimozione di un allegato assente rifiutata»
    Allora `not_found`
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 115
  Scenario: MCP-115 `create_draft` · Rispondi a tutti esclude l’indirizzo del mittente locale
    Dato un archivio temporaneo Sample con profilo editor, assistente offline e i parametri della prova 115 del runner MCP
    Quando eseguo `create_draft` per la prova «Rispondi a tutti esclude l’indirizzo del mittente locale»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 116
  Scenario: MCP-116 `create_draft` · Inoltro con oggetto originale e destinatario vuoto
    Dato un archivio temporaneo Sample con profilo editor, assistente offline e i parametri della prova 116 del runner MCP
    Quando eseguo `create_draft` per la prova «Inoltro con oggetto originale e destinatario vuoto»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 117
  Scenario: MCP-117 `read_file` · Altro profilo non può leggere la copia di un file
    Dato un archivio temporaneo Sample con profilo audit, assistente offline e i parametri della prova 117 del runner MCP
    Quando eseguo `read_file` per la prova «Altro profilo non può leggere la copia di un file»
    Allora `permission_denied`
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 118
  Scenario: MCP-118 `read_draft` · Dopo riavvio restano testo, Ccn, oggetto e revisione
    Dato un archivio temporaneo Sample con profilo editor, assistente offline e i parametri della prova 118 del runner MCP
    Quando eseguo `read_draft` per la prova «Dopo riavvio restano testo, Ccn, oggetto e revisione»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 119
  Scenario: MCP-119 `delete_draft` · Rimozione della bozza di test col permesso dedicato
    Dato un archivio temporaneo Sample con profilo editor, assistente offline e i parametri della prova 119 del runner MCP
    Quando eseguo `delete_draft` per la prova «Rimozione della bozza di test col permesso dedicato»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 120
  Scenario: MCP-120 `read_draft` · La bozza eliminata non è più leggibile
    Dato un archivio temporaneo Sample con profilo editor, assistente offline e i parametri della prova 120 del runner MCP
    Quando eseguo `read_draft` per la prova «La bozza eliminata non è più leggibile»
    Allora `not_found`
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 121
  Scenario: MCP-121 `list_accounts` · Conferma preventiva dei soli due provider Sample
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 121 del runner MCP
    Quando eseguo `list_accounts` per la prova «Conferma preventiva dei soli due provider Sample»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 122
  Scenario: MCP-122 `create_draft` · Preparazione della bozza locale
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 122 del runner MCP
    Quando eseguo `create_draft` per la prova «Preparazione della bozza locale»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 123
  Scenario: MCP-123 `schedule_draft` · Programmazione con data assente rifiutata
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 123 del runner MCP
    Quando eseguo `schedule_draft` per la prova «Programmazione con data assente rifiutata»
    Allora `validation`
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 124
  Scenario: MCP-124 `schedule_draft` · Programmazione nel passato rifiutata
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 124 del runner MCP
    Quando eseguo `schedule_draft` per la prova «Programmazione nel passato rifiutata»
    Allora `validation`
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 125
  Scenario: MCP-125 `schedule_draft` · Operazione futura programmata e annullabile
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 125 del runner MCP
    Quando eseguo `schedule_draft` per la prova «Operazione futura programmata e annullabile»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 126
  Scenario: MCP-126 `schedule_draft` · Programmazione ripetuta non crea due invii
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 126 del runner MCP
    Quando eseguo `schedule_draft` per la prova «Programmazione ripetuta non crea due invii»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 127
  Scenario: MCP-127 `list_outbox` · Una sola operazione in uscita
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 127 del runner MCP
    Quando eseguo `list_outbox` per la prova «Una sola operazione in uscita»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 128
  Scenario: MCP-128 `get_operation` · Stato programmato disponibile per ID
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 128 del runner MCP
    Quando eseguo `get_operation` per la prova «Stato programmato disponibile per ID»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 129
  Scenario: MCP-129 `cancel_scheduled_send` · Annullamento dell’operazione futura
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 129 del runner MCP
    Quando eseguo `cancel_scheduled_send` per la prova «Annullamento dell’operazione futura»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 130
  Scenario: MCP-130 `cancel_operation` · Secondo annullamento senza effetto
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 130 del runner MCP
    Quando eseguo `cancel_operation` per la prova «Secondo annullamento senza effetto»
    Allora `cannot_cancel`
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 131
  Scenario: MCP-131 `retry_operation` · Conferma necessaria per riprovare l’operazione annullata
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 131 del runner MCP
    Quando eseguo `retry_operation` per la prova «Conferma necessaria per riprovare l’operazione annullata»
    Allora `review_required`
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 132
  Scenario: MCP-132 `read_draft` · Il testo della bozza annullata è recuperabile
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 132 del runner MCP
    Quando eseguo `read_draft` per la prova «Il testo della bozza annullata è recuperabile»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 133
  Scenario: MCP-133 `sync_drafts` · Bozze remote indisponibili su Sample
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 133 del runner MCP
    Quando eseguo `sync_drafts` per la prova «Bozze remote indisponibili su Sample»
    Allora `unsupported_capability`
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 134
  Scenario: MCP-134 `authorize_calendar` · Account Sample non avvia il consenso Google
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 134 del runner MCP
    Quando eseguo `authorize_calendar` per la prova «Account Sample non avvia il consenso Google»
    Allora `sign_in_required`
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 135
  Scenario: MCP-135 `sync_calendar` · Sincronizzazione del calendario locale
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 135 del runner MCP
    Quando eseguo `sync_calendar` per la prova «Sincronizzazione del calendario locale»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 136
  Scenario: MCP-136 `create_event` · Preparazione evento locale per RSVP
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 136 del runner MCP
    Quando eseguo `create_event` per la prova «Preparazione evento locale per RSVP»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 137
  Scenario: MCP-137 `respond_to_event` · RSVP non disponibile in calendario locale
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 137 del runner MCP
    Quando eseguo `respond_to_event` per la prova «RSVP non disponibile in calendario locale»
    Allora `unsupported_capability`
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 138
  Scenario: MCP-138 `send_email` · Invio simulato con provider Sample
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 138 del runner MCP
    Quando eseguo `send_email` per la prova «Invio simulato con provider Sample»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 139
  Scenario: MCP-139 `send_email` · Ripetizione idempotente dell’invio su Sample
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 139 del runner MCP
    Quando eseguo `send_email` per la prova «Ripetizione idempotente dell’invio su Sample»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 140
  Scenario: MCP-140 `send_email` · Contenuto cambiato a parità di chiave respinto
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 140 del runner MCP
    Quando eseguo `send_email` per la prova «Contenuto cambiato a parità di chiave respinto»
    Allora `idempotency_conflict`
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 141
  Scenario: MCP-141 `list_operations` · Una consegna simulata distinta dall’operazione annullata
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 141 del runner MCP
    Quando eseguo `list_operations` per la prova «Una consegna simulata distinta dall’operazione annullata»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 142
  Scenario: MCP-142 `list_emails` · Una sola copia del messaggio inviato nella posta Sample
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 142 del runner MCP
    Quando eseguo `list_emails` per la prova «Una sola copia del messaggio inviato nella posta Sample»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 143
  Scenario: MCP-143 `list_calendars` · Calendario locale scrivibile, senza ricorrenze
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 143 del runner MCP
    Quando eseguo `list_calendars` per la prova «Calendario locale scrivibile, senza ricorrenze»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 144
  Scenario: MCP-144 `create_event` · Evento alle 09:00 italiane della durata di un’ora
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 144 del runner MCP
    Quando eseguo `create_event` per la prova «Evento alle 09:00 italiane della durata di un’ora»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 145
  Scenario: MCP-145 `create_event` · Creazione ripetuta restituisce lo stesso evento
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 145 del runner MCP
    Quando eseguo `create_event` per la prova «Creazione ripetuta restituisce lo stesso evento»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 146
  Scenario: MCP-146 `read_event` · Lettura titolo e revisione
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 146 del runner MCP
    Quando eseguo `read_event` per la prova «Lettura titolo e revisione»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 147
  Scenario: MCP-147 `list_events` · Un solo evento il 6 gennaio
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 147 del runner MCP
    Quando eseguo `list_events` per la prova «Un solo evento il 6 gennaio»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 148
  Scenario: MCP-148 `search_events` · Ricerca senza distinzione di maiuscole
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 148 del runner MCP
    Quando eseguo `search_events` per la prova «Ricerca senza distinzione di maiuscole»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 149
  Scenario: MCP-149 `find_free_slots` · La prima finestra libera inizia alla fine dell’evento
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 149 del runner MCP
    Quando eseguo `find_free_slots` per la prova «La prima finestra libera inizia alla fine dell’evento»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 150
  Scenario: MCP-150 `update_event` · Cambio titolo mantiene data e ora
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 150 del runner MCP
    Quando eseguo `update_event` per la prova «Cambio titolo mantiene data e ora»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 151
  Scenario: MCP-151 `delete_event` · Eliminazione con revisione precedente respinta
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 151 del runner MCP
    Quando eseguo `delete_event` per la prova «Eliminazione con revisione precedente respinta»
    Allora `revision_conflict`
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 152
  Scenario: MCP-152 `export_events` · Export ICS gestito con un evento
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 152 del runner MCP
    Quando eseguo `export_events` per la prova «Export ICS gestito con un evento»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 153
  Scenario: MCP-153 `read_file` · File ICS contiene il titolo aggiornato
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 153 del runner MCP
    Quando eseguo `read_file` per la prova «File ICS contiene il titolo aggiornato»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 154
  Scenario: MCP-154 `import_events` · Anteprima dell’importazione senza scrivere
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 154 del runner MCP
    Quando eseguo `import_events` per la prova «Anteprima dell’importazione senza scrivere»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 155
  Scenario: MCP-155 `delete_event` · Eliminazione evento di test
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 155 del runner MCP
    Quando eseguo `delete_event` per la prova «Eliminazione evento di test»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 156
  Scenario: MCP-156 `list_events` · Nessuna copia duplicata dopo la cancellazione
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 156 del runner MCP
    Quando eseguo `list_events` per la prova «Nessuna copia duplicata dopo la cancellazione»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 157
  Scenario: MCP-157 `import_events` · Importazione effettiva di un evento locale
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 157 del runner MCP
    Quando eseguo `import_events` per la prova «Importazione effettiva di un evento locale»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 158
  Scenario: MCP-158 `list_events` · Il giro ICS conserva titolo e orario originario
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 158 del runner MCP
    Quando eseguo `list_events` per la prova «Il giro ICS conserva titolo e orario originario»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 159
  Scenario: MCP-159 `create_event` · Ricorrenza locale non supportata segnalata
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 159 del runner MCP
    Quando eseguo `create_event` per la prova «Ricorrenza locale non supportata segnalata»
    Allora `unsupported_capability`
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 160
  Scenario: MCP-160 `create_event` · Data impossibile rifiutata
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 160 del runner MCP
    Quando eseguo `create_event` per la prova «Data impossibile rifiutata»
    Allora `validation`
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 161
  Scenario: MCP-161 `get_calendar_operation` · Operazione calendario inesistente segnalata
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 161 del runner MCP
    Quando eseguo `get_calendar_operation` per la prova «Operazione calendario inesistente segnalata»
    Allora `not_found`
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 162
  Scenario: MCP-162 `list_address_books` · Rubrica locale modificabile, due fonti della posta in sola lettura
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 162 del runner MCP
    Quando eseguo `list_address_books` per la prova «Rubrica locale modificabile, due fonti della posta in sola lettura»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 163
  Scenario: MCP-163 `create_contact` · Creazione di un contatto locale
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 163 del runner MCP
    Quando eseguo `create_contact` per la prova «Creazione di un contatto locale»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 164
  Scenario: MCP-164 `update_contact` · Modifica telefono senza perdere nome ed email
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 164 del runner MCP
    Quando eseguo `update_contact` per la prova «Modifica telefono senza perdere nome ed email»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 165
  Scenario: MCP-165 `get_contact` · Rilettura del contatto aggiornato
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 165 del runner MCP
    Quando eseguo `get_contact` per la prova «Rilettura del contatto aggiornato»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 166
  Scenario: MCP-166 `search_contacts` · Ricerca di nome accentato
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 166 del runner MCP
    Quando eseguo `search_contacts` per la prova «Ricerca di nome accentato»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 167
  Scenario: MCP-167 `find_duplicates` · Nessun duplicato iniziale
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 167 del runner MCP
    Quando eseguo `find_duplicates` per la prova «Nessun duplicato iniziale»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 168
  Scenario: MCP-168 `create_contact` · Creazione di una seconda scheda distinta
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 168 del runner MCP
    Quando eseguo `create_contact` per la prova «Creazione di una seconda scheda distinta»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 169
  Scenario: MCP-169 `link_contacts` · Collegamento delle due schede della stessa persona
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 169 del runner MCP
    Quando eseguo `link_contacts` per la prova «Collegamento delle due schede della stessa persona»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 170
  Scenario: MCP-170 `search_contacts` · La scheda collegata comprende entrambi gli indirizzi
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 170 del runner MCP
    Quando eseguo `search_contacts` per la prova «La scheda collegata comprende entrambi gli indirizzi»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 171
  Scenario: MCP-171 `list_meetings` · Una riunione disponibile, durata 29 minuti
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 171 del runner MCP
    Quando eseguo `list_meetings` per la prova «Una riunione disponibile, durata 29 minuti»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 172
  Scenario: MCP-172 `read_meeting` · Note e trascrizione escluse se non richieste
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 172 del runner MCP
    Quando eseguo `read_meeting` per la prova «Note e trascrizione escluse se non richieste»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 173
  Scenario: MCP-173 `read_meeting` · Note e trascrizione richieste sono presenti
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 173 del runner MCP
    Quando eseguo `read_meeting` per la prova «Note e trascrizione richieste sono presenti»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 174
  Scenario: MCP-174 `search_meetings` · Ricerca per titolo
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 174 del runner MCP
    Quando eseguo `search_meetings` per la prova «Ricerca per titolo»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 175
  Scenario: MCP-175 `read_meeting_segments` · Trascrizione storica senza segmenti segnalata
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 175 del runner MCP
    Quando eseguo `read_meeting_segments` per la prova «Trascrizione storica senza segmenti segnalata»
    Allora `not_found`
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 176
  Scenario: MCP-176 `update_meeting_notes` · Nuove note, cronologia delle precedenti e revisione
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 176 del runner MCP
    Quando eseguo `update_meeting_notes` per la prova «Nuove note, cronologia delle precedenti e revisione»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 177
  Scenario: MCP-177 `update_meeting_notes` · Scrittura su revisione obsoleta respinta
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 177 del runner MCP
    Quando eseguo `update_meeting_notes` per la prova «Scrittura su revisione obsoleta respinta»
    Allora `revision_conflict`
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 178
  Scenario: MCP-178 `read_meeting` · Le note più recenti restano salvate
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 178 del runner MCP
    Quando eseguo `read_meeting` per la prova «Le note più recenti restano salvate»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 179
  Scenario: MCP-179 `export_meeting` · Export markdown della riunione
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 179 del runner MCP
    Quando eseguo `export_meeting` per la prova «Export markdown della riunione»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 180
  Scenario: MCP-180 `read_file` · Export markdown contiene le note aggiornate
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 180 del runner MCP
    Quando eseguo `read_file` per la prova «Export markdown contiene le note aggiornate»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 181
  Scenario: MCP-181 `export_meeting` · Export json della riunione
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 181 del runner MCP
    Quando eseguo `export_meeting` per la prova «Export json della riunione»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 182
  Scenario: MCP-182 `read_file` · Export json contiene le note aggiornate
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 182 del runner MCP
    Quando eseguo `read_file` per la prova «Export json contiene le note aggiornate»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 183
  Scenario: MCP-183 `export_meeting` · Export txt della riunione
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 183 del runner MCP
    Quando eseguo `export_meeting` per la prova «Export txt della riunione»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 184
  Scenario: MCP-184 `read_file` · Export txt contiene le note aggiornate
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 184 del runner MCP
    Quando eseguo `read_file` per la prova «Export txt contiene le note aggiornate»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 185
  Scenario: MCP-185 `get_meeting_job` · Elaborazione inesistente segnalata
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 185 del runner MCP
    Quando eseguo `get_meeting_job` per la prova «Elaborazione inesistente segnalata»
    Allora `not_found`
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 186
  Scenario: MCP-186 `cancel_meeting_job` · Annullamento di un’elaborazione assente restituisce not_found
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 186 del runner MCP
    Quando eseguo `cancel_meeting_job` per la prova «Annullamento di un’elaborazione assente restituisce not_found»
    Allora `not_found`
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 187
  Scenario: MCP-187 `register_file` · Importazione di due secondi di tono WAV generato
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 187 del runner MCP
    Quando eseguo `register_file` per la prova «Importazione di due secondi di tono WAV generato»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 188
  Scenario: MCP-188 `import_meeting` · Creazione della riunione tramite WAV
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 188 del runner MCP
    Quando eseguo `import_meeting` per la prova «Creazione della riunione tramite WAV»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 189
  Scenario: MCP-189 `get_meeting_job` · Operazione di importazione completata
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 189 del runner MCP
    Quando eseguo `get_meeting_job` per la prova «Operazione di importazione completata»
    Allora `completed`
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 190
  Scenario: MCP-190 `read_meeting` · La riunione contiene due secondi di audio
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 190 del runner MCP
    Quando eseguo `read_meeting` per la prova «La riunione contiene due secondi di audio»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 191
  Scenario: MCP-191 `import_meeting` · Ripetere la richiesta dà la stessa registrazione
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 191 del runner MCP
    Quando eseguo `import_meeting` per la prova «Ripetere la richiesta dà la stessa registrazione»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 192
  Scenario: MCP-192 `list_meetings` · Una sola registrazione aggiunta
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 192 del runner MCP
    Quando eseguo `list_meetings` per la prova «Una sola registrazione aggiunta»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 193
  Scenario: MCP-193 `classify_email` · Proposta di classificazione senza modifica automatica
    Dato un archivio temporaneo Sample con profilo ai, assistente offline e i parametri della prova 193 del runner MCP
    Quando eseguo `classify_email` per la prova «Proposta di classificazione senza modifica automatica»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 194
  Scenario: MCP-194 `generate_reply` · Generazione di una bozza offline diretta al mittente Sample
    Dato un archivio temporaneo Sample con profilo ai, assistente offline e i parametri della prova 194 del runner MCP
    Quando eseguo `generate_reply` per la prova «Generazione di una bozza offline diretta al mittente Sample»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 195
  Scenario: MCP-195 `list_operations` · Nessuna consegna dopo la sola generazione
    Dato un archivio temporaneo Sample con profilo ai, assistente offline e i parametri della prova 195 del runner MCP
    Quando eseguo `list_operations` per la prova «Nessuna consegna dopo la sola generazione»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 196
  Scenario: MCP-196 `get_preferences` · Preferenze iniziali e revisione
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 196 del runner MCP
    Quando eseguo `get_preferences` per la prova «Preferenze iniziali e revisione»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 197
  Scenario: MCP-197 `update_preferences` · Orario di lavoro invertito respinto
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 197 del runner MCP
    Quando eseguo `update_preferences` per la prova «Orario di lavoro invertito respinto»
    Allora `validation`
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 198
  Scenario: MCP-198 `update_preferences` · Aggiornamento nome, fuso e orari
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 198 del runner MCP
    Quando eseguo `update_preferences` per la prova «Aggiornamento nome, fuso e orari»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 199
  Scenario: MCP-199 `update_preferences` · Preferenze obsolete rifiutate
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 199 del runner MCP
    Quando eseguo `update_preferences` per la prova «Preferenze obsolete rifiutate»
    Allora `revision_conflict`
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 200
  Scenario: MCP-200 `get_preferences` · Le preferenze restano quelle aggiornate
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 200 del runner MCP
    Quando eseguo `get_preferences` per la prova «Le preferenze restano quelle aggiornate»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 201
  Scenario: MCP-201 `save_signature` · Creazione firma
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 201 del runner MCP
    Quando eseguo `save_signature` per la prova «Creazione firma»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 202
  Scenario: MCP-202 `save_signature` · Stessa chiave, stessa firma
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 202 del runner MCP
    Quando eseguo `save_signature` per la prova «Stessa chiave, stessa firma»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 203
  Scenario: MCP-203 `save_signature` · Modifica firma incrementa revisione
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 203 del runner MCP
    Quando eseguo `save_signature` per la prova «Modifica firma incrementa revisione»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 204
  Scenario: MCP-204 `delete_signature` · Eliminazione con revisione non più attuale respinta
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 204 del runner MCP
    Quando eseguo `delete_signature` per la prova «Eliminazione con revisione non più attuale respinta»
    Allora `revision_conflict`
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 205
  Scenario: MCP-205 `delete_signature` · Eliminazione della firma temporanea
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 205 del runner MCP
    Quando eseguo `delete_signature` per la prova «Eliminazione della firma temporanea»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 206
  Scenario: MCP-206 `list_signatures` · Restano le due firme iniziali
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 206 del runner MCP
    Quando eseguo `list_signatures` per la prova «Restano le due firme iniziali»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 207
  Scenario: MCP-207 `create_task_from_source` · Creazione attività da una mail
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 207 del runner MCP
    Quando eseguo `create_task_from_source` per la prova «Creazione attività da una mail»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 208
  Scenario: MCP-208 `create_task_from_source` · Identità conservata col secondo tentativo
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 208 del runner MCP
    Quando eseguo `create_task_from_source` per la prova «Identità conservata col secondo tentativo»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 209
  Scenario: MCP-209 `update_task` · Scadenza impossibile respinta
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 209 del runner MCP
    Quando eseguo `update_task` per la prova «Scadenza impossibile respinta»
    Allora `validation`
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 210
  Scenario: MCP-210 `update_task` · Cambio scadenza con data valida
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 210 del runner MCP
    Quando eseguo `update_task` per la prova «Cambio scadenza con data valida»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 211
  Scenario: MCP-211 `complete_task` · Completamento obsoleto respinto
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 211 del runner MCP
    Quando eseguo `complete_task` per la prova «Completamento obsoleto respinto»
    Allora `revision_conflict`
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 212
  Scenario: MCP-212 `complete_task` · Completamento attività
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 212 del runner MCP
    Quando eseguo `complete_task` per la prova «Completamento attività»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 213
  Scenario: MCP-213 `list_tasks` · Filtro incompleti esclude il lavoro concluso
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 213 del runner MCP
    Quando eseguo `list_tasks` per la prova «Filtro incompleti esclude il lavoro concluso»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 214
  Scenario: MCP-214 `complete_task` · Riapertura attività
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 214 del runner MCP
    Quando eseguo `complete_task` per la prova «Riapertura attività»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.

  # docs/playbook/mcp.md · 215
  Scenario: MCP-215 `list_activity` · Cronologia delle quattro modifiche riuscite
    Dato un archivio temporaneo Sample con profilo default, assistente offline e i parametri della prova 215 del runner MCP
    Quando eseguo `list_activity` per la prova «Cronologia delle quattro modifiche riuscite»
    Allora Successo
    E In caso di rifiuto lo stato resta invariato.
