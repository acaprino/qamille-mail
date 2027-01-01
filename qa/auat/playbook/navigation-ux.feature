# language: it
@sample
Funzionalità: Qamille · Navigazione tra cartelle

  Schema dello scenario: SMP-04 Tornare in Posta in arrivo da <cartella>
    Dato il profilo Sample isolato di Qamille
    Quando apro dalla barra laterale la cartella "<cartella>"
    Allora il titolo della cartella è "<cartella>"
    Quando apro dalla barra laterale la cartella "Posta in arrivo"
    Allora il titolo della cartella è "Posta in arrivo"
    E la proposta di lavoro è nuovamente in elenco

    Esempi:
      | cartella    |
      | Da fare     |
      | Posticipati |
