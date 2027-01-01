# language: it
@sample
Funzionalità: Qamille · Selezione dell’account

  Scenario: SMP-03 Isolare la posta personale da quella di lavoro
    Dato il profilo Sample isolato di Qamille
    Quando seleziono la casella Personal
    Allora resta la cena di sabato e scompare la proposta di lavoro
