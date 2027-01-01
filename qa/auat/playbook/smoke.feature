# language: it
@sample
Funzionalità: Qamille · Lettore con dati Sample

  Contesto:
    Dato il profilo Sample isolato di Qamille

  Scenario: SMP-01 Leggere un messaggio e passare al successivo
    Quando apro il messaggio di revisione
    Allora il lettore mostra il messaggio di revisione
    Quando passo al messaggio successivo
    Allora il lettore mostra la cena di sabato

  Scenario: SMP-02 Espandere i dettagli del messaggio aperto
    Quando apro il messaggio di revisione
    Allora il lettore mostra il messaggio di revisione
    Quando apro i dettagli dal menu del messaggio
    Allora posso richiudere i dettagli
