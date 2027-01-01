# language: it
@sample
Funzionalità: Posta · scelta del destinatario delle scorciatoie

  Contesto:
    Dato il profilo Sample isolato di Qamille

  Scenario: KBD-01 Scrivere nella ricerca senza aprire bozze o archiviare
    Quando premo Ctrl+K e digito nre
    Allora nre resta nella ricerca senza bozza né operazioni sulla posta
    E al termine non trovo il campo "Corpo del messaggio"

  Scenario: KBD-02 Chiudere la palette senza eseguire il comando selezionato
    Quando apro la palette con Ctrl+Maiusc+K e premo Esc
    Allora ritrovo la proposta di lavoro senza un nuovo messaggio
    E al termine non trovo la finestra "Palette comandi"

  Scenario: KBD-03 Seguire in entrambe le direzioni la selezione della lista
    Quando seleziono la revisione e premo Freccia giù
    Allora il lettore mostra la cena di sabato
    Quando premo Freccia su dalla riga della cena
    Allora il lettore mostra il messaggio di revisione
    E al termine trovo la riga "Design review moved"

  Scenario: KBD-04 Annullare da tastiera un'archiviazione singola
    Quando archivio la revisione con E
    Allora la revisione scompare e posso annullare
    Quando premo Ctrl+Z
    Allora la revisione è nuovamente in elenco
    E al termine trovo la riga "Design review moved"

  Schema dello scenario: KBD-05 Aprire una bozza con il tasto <tasto>
    Quando premo <tasto> sulla revisione aperta
    Allora l'oggetto della bozza è "<oggetto>"
    E al termine trovo il campo "Corpo del messaggio"

    Esempi:
      | tasto | oggetto                             |
      | N     | vuoto                               |
      | R     | Re: Design review moved to 3 pm     |
