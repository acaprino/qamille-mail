# language: it
@sample @ricerca
Funzionalità: Filtri avanzati nella posta Sample del 3 novembre 2026

  Contesto:
    Dato il profilo Sample isolato di Qamille

  Schema dello scenario: FLT-01 Applicare <campo> · <scelta>
    Quando scelgo "<scelta>" in "<campo>"
    E applico i filtri
    Allora la ricerca contiene esattamente "<ricerca>" e il pannello si chiude
    E al termine trovo <tipo> "<esito>"

    Esempi:
      | campo     | scelta                                 | ricerca                        | tipo     | esito                                   |
      | Stato     | Da leggere                             | is:unread                      | la riga  | Design review moved to 3 pm             |
      | Stato     | Letta                                  | is:read                        | la riga  | Invoice #2291                           |
      | Stato     | Speciale                               | is:starred                     | il testo | Apri i filtri per modificare la ricerca |
      | Stato     | Fissata                                | is:pinned                      | la riga  | Invitation:                             |
      | Stato     | Posticipata                            | is:snoozed                     | il testo | Apri i filtri per modificare la ricerca |
      | Stato     | Senza risposta                         | is:unreplied                   | la riga  | Q4 proposal                             |
      | Stato     | Completata                             | is:done                        | il testo | Apri i filtri per modificare la ricerca |
      | Stato     | Da fare                                | is:task                        | la riga  | Q4 proposal                             |
      | Cartella  | Posta in arrivo                        | in:inbox                       | la riga  | Q4 proposal                             |
      | Cartella  | Inviata                                | in:sent                        | il testo | Apri i filtri per modificare la ricerca |
      | Cartella  | Archivio                               | in:archive                     | il testo | Apri i filtri per modificare la ricerca |
      | Cartella  | Spam                                   | in:spam                        | il testo | Apri i filtri per modificare la ricerca |
      | Cartella  | Cestino                                | in:trash                       | il testo | Apri i filtri per modificare la ricerca |
      | Cartella  | Tutta la posta, inclusi Spam e Cestino | in:anywhere                    | la riga  | Q4 proposal                             |
      | Categoria | Personale                              | category:personal              | la riga  | Dinner on Saturday                      |
      | Categoria | Urgente                                | category:priority              | la riga  | Q4 proposal                             |
      | Categoria | Notifica                               | category:notification          | la riga  | Your monthly statement                  |
      | Categoria | Newsletter                             | category:newsletter            | la riga  | Typography trends                       |
      | Categoria | Invito                                 | category:invitation            | la riga  | Invitation:                             |
      | Categoria | Risposta a un invito                   | category:invitation_response   | il testo | Apri i filtri per modificare la ricerca |
      | Account   | Personal · alex.home@example.org       | account:alex.home@example.org  | la riga  | Dinner on Saturday                      |
      | Quando    | Oggi                                   | on:2026-11-03                  | il testo | Apri i filtri per modificare la ricerca |
      | Quando    | Ieri                                   | on:2026-11-02                  | la riga  | Q4 proposal                             |
      | Quando    | Ultimi 7 giorni                        | between:2026-10-28..2026-11-03 | la riga  | Q4 proposal                             |
      | Quando    | Mese scorso                            | between:2026-10-01..2026-10-31 | la riga  | Photos from                             |
      | Quando    | Giorno preciso                         | on:2026-11-03                  | il testo | Apri i filtri per modificare la ricerca |
      | Quando    | Intervallo                             | between:2026-11-03..2026-11-03 | il testo | Apri i filtri per modificare la ricerca |
      | Allegato  | Con un allegato                        | has:attachment                 | la riga  | Invoice #2291                           |

  Schema dello scenario: FLT-02 Confermare <campo> con Invio
    Quando scrivo "<valore>" in "<campo>" e premo Invio
    Allora la ricerca contiene esattamente "<ricerca>" e il pannello si chiude
    E al termine trovo <tipo> "<esito>"

    Esempi:
      | campo            | valore                  | ricerca                      | tipo     | esito                                   |
      | Da               | maria, assente          | (from:maria OR from:assente) | la riga  | Q4 proposal                             |
      | A                | alex@studio-example.com | to:alex@studio-example.com   | la riga  | Q4 proposal                             |
      | Oggetto contiene | Invoice                 | subject:Invoice              | la riga  | Invoice #2291                           |
      | Testo contiene   | budget                  | body:budget                  | la riga  | Q4 proposal                             |
      | Persona in copia | assente@example.invalid | cc:assente@example.invalid   | il testo | Apri i filtri per modificare la ricerca |
      | Etichetta        | Projects                | label:Projects               | la riga  | Q4 proposal                             |
      | Il nome contiene | invoice                 | filename:invoice             | la riga  | Invoice #2291                           |

  Scenario: FLT-03 Impedire di applicare un tipo di file mancante
    Quando scelgo "Tipo di file" in "Allegato" senza indicare il formato
    Allora Applica è disabilitato e la ricerca è ancora vuota
    Quando scelgo "TXT" in "Tipo"
    E applico i filtri
    Allora la ricerca contiene esattamente "type:txt" e il pannello si chiude
    E al termine trovo la riga "Invoice #2291"

  Schema dello scenario: FLT-04 Correggere un raggio non valido impostando il limite di <valido> giorni
    Quando scelgo "Intorno a una data" e imposto un raggio di <errato> giorni
    Allora Applica è disabilitato e la ricerca è ancora vuota
    Quando correggo il raggio a <valido> giorni
    Allora l'anteprima include <totale> giorni
    Quando applico i filtri
    Allora la ricerca contiene esattamente "around:2026-11-03/<valido>d" e il pannello si chiude
    E al termine trovo <tipo> "<esito>"

    Esempi:
      | errato | valido | totale | tipo     | esito                                   |
      | -1     | 0      | 1      | il testo | Apri i filtri per modificare la ricerca |
      | 366    | 365    | 731    | la riga  | Q4 proposal                             |

  Scenario: FLT-05 Annullare la modifica di un filtro con Esc
    Quando scelgo "Inviata" in "Cartella" e premo Esc senza applicare
    Allora il pannello si chiude e la ricerca rimane vuota
    E al termine trovo la riga "Q4 proposal"

  Scenario: FLT-06 Riaprire e azzerare una ricerca mantenendo le parole libere
    Quando applico a "proposal" data, allegato, cartella e stato incompatibili
    Allora la ricerca contiene esattamente "proposal on:2026-11-03 has:attachment in:sent is:read" e il pannello si chiude
    E la lista segnala che non ci sono risultati
    Quando riapro i filtri avanzati
    Allora il modulo mostra i quattro criteri applicati
    Quando azzero i filtri
    Allora i quattro criteri tornano ai valori iniziali
    Quando applico i filtri
    Allora la ricerca contiene esattamente "proposal" e il pannello si chiude
    E al termine trovo la riga "Q4 proposal"

  # Tre parole nell'oggetto di Design, due nella fattura, una nella proposta più recente.
  Schema dello scenario: FLT-07 Selezionare <ordine> per una ricerca intorno a una data
    Quando apro i filtri della ricerca "(subject:proposal OR subject:invoice OR subject:october OR subject:design OR subject:moved OR subject:pm) around:2026-11-01/2d"
    E scelgo "<ordine>" in "Ordina per"
    E applico i filtri
    Allora sopra i risultati l'ordinamento è "<atteso>"
    E le tre righe iniziano con "<primo>" e "<secondo>"
    E al termine trovo la riga "<terzo>"

    Esempi:
      | ordine               | atteso      | primo         | secondo       | terzo         |
      | Più pertinenti       | Pertinenza  | Design review | Invoice #2291 | Q4 proposal   |
      | Più recenti          | Più recenti | Q4 proposal   | Design review | Invoice #2291 |
      | Più vicine alla data | Più vicine  | Invoice #2291 | Q4 proposal   | Design review |

  Scenario: FLT-08 Conservare un intervallo scritto a mano modificando solo lo stato
    Quando apro i filtri della ricerca "after:2026-10-25 before:2026-11-04"
    Allora il periodo indica "Date della ricerca"
    Quando scelgo "Da leggere" in "Stato"
    E applico i filtri
    Allora la ricerca contiene esattamente "after:2026-10-25 before:2026-11-04 is:unread" e il pannello si chiude
    E restano quattro messaggi senza la proposta aperta all'avvio
    E al termine trovo la riga "Design review moved to 3 pm"

  Scenario: FLT-09 Selezionare un altro giorno nel calendario
    Quando scelgo "Giorno preciso" in "Quando"
    E seleziono il giorno "2026-11-01" nel calendario
    E applico i filtri
    Allora la ricerca contiene esattamente "on:2026-11-01" e il pannello si chiude
    E al termine trovo la riga "Invoice #2291"

  Scenario: FLT-10 Includere il primo e l'ultimo giorno di un intervallo
    Quando scelgo "Intervallo" in "Quando"
    E seleziono dal "2026-11-01" al "2026-11-02" nel calendario
    E applico i filtri
    Allora la ricerca contiene esattamente "between:2026-11-01..2026-11-02" e il pannello si chiude
    E la lista include i messaggi dei due estremi ed esclude il 31 ottobre
    E al termine trovo la riga "Invoice #2291"

  Schema dello scenario: FLT-11 Correggere una data non accettata · <motivo>
    Quando invio la ricerca "subject:Invoice"
    Allora la fattura è l'unico risultato
    Quando invio la ricerca "<query>"
    Allora il campo segnala "<errore>"
    E la fattura resta l'unico risultato dell'ultima ricerca valida
    Quando invio la ricerca "on:2026-11-02"
    Allora la ricerca contiene esattamente "on:2026-11-02" e il pannello si chiude
    E al termine trovo la riga "Design review"

    Esempi:
      | motivo               | query                          | errore                     |
      | giorno impossibile   | on:2026-02-30                  | La data non è valida       |
      | intervallo invertito | between:2026-11-03..2026-11-01 | L’intervallo è invertito   |
