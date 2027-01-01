# language: it
@sample
Funzionalità: Qamille · Focus e ingombro della finestra

  Scenario: SMP-05 Passare da una riga al controllo successivo
    Dato il profilo Sample isolato di Qamille
    Quando raggiungo la riga della proposta e premo Tab
    Allora il focus è su un controllo visibile e la pagina non scorre in orizzontale
