# language: it
@sample @ricetta
Funzionalità: Qamille · Scrittura, calendario, rubrica, riunioni, assistente e attività · controlli in anteprima

  Scenario: GUI-031 Scrivere e inviare un nuovo messaggio
    Dato il percorso Sample "scrivere-nuovo" di UX-031
    Quando completo 5 passaggi della ricetta
    Allora al termine trovo il pulsante "Ignora l’azione non riuscita"

  Scenario: GUI-032 Annullare un invio prima della consegna
    Dato il percorso Sample "scrivere-annullare-invio" di UX-032
    Quando completo 2 passaggi della ricetta
    Allora al termine trovo il testo "Testo da recuperare"

  Scenario: GUI-033 Rispondere e inoltrare
    Dato il percorso Sample "scrivere-rispondere" di UX-033
    Quando completo 3 passaggi della ricetta
    Allora al termine trovo il campo "Corpo del messaggio"

  Scenario: GUI-034 Tenere più bozze aperte e riprenderle
    Dato il percorso Sample "scrivere-bozze" di UX-034
    Quando completo 7 passaggi della ricetta
    Allora al termine trovo la scheda "Preventivo"

  Scenario: GUI-035 Formattare, allegare e scegliere la firma
    Dato il percorso Sample "scrivere-formato-allegati" di UX-035
    Quando completo 4 passaggi della ricetta
    Allora al termine trovo la voce "Nessuna firma"

  Scenario: GUI-036 Sfogliare il calendario
    Dato il percorso Sample "calendario-viste" di UX-036
    Quando completo 4 passaggi della ricetta
    Allora al termine trovo il testo "15 nov 2026"

  Scenario: GUI-037 Creare, riaprire ed eliminare un evento
    Dato il percorso Sample "calendario-evento" di UX-037
    Quando completo 6 passaggi della ricetta
    Allora al termine non trovo il pulsante "Revisione del budget"

  Scenario: GUI-038 Trovare un contatto e scrivergli
    Dato il percorso Sample "rubrica-sfogliare" di UX-038
    Quando completo 5 passaggi della ricetta
    Allora al termine trovo la rubrica locale attiva

  Scenario: GUI-039 Aggiungere, modificare ed eliminare un contatto
    Dato il percorso Sample "rubrica-contatto" di UX-039
    Quando completo 6 passaggi della ricetta
    Allora al termine non trovo il pulsante "Giulia Neri"

  Scenario: GUI-040 Unire i contatti duplicati
    Dato il percorso Sample "rubrica-duplicati" di UX-040
    Quando completo 2 passaggi della ricetta
    Allora al termine trovo la finestra "Unisci contatti"

  Scenario: GUI-041 Aggiornare, importare ed esportare la rubrica
    Dato il percorso Sample "rubrica-importa-esporta" di UX-041
    Quando completo 3 passaggi della ricetta
    Allora al termine non trovo il pulsante "Consenti la lettura"

  Scenario: GUI-042 Unire due schede e annullare l’unione
    Dato il percorso Sample "rubrica-unire-annullare" di UX-042
    Quando completo 3 passaggi della ricetta
    Allora al termine trovo due contatti Mario Rossi

  Scenario: GUI-043 Nascondere e ritrovare un contatto
    Dato il percorso Sample "rubrica-nascondere" di UX-043
    Quando completo 3 passaggi della ricetta
    Allora al termine trovo il pulsante "Sofia"

  Scenario: GUI-044 Rileggere una riunione
    Dato il percorso Sample "riunioni-leggere" di UX-044
    Quando completo 4 passaggi della ricetta
    Allora al termine trovo il testo "2 risultati per «pricing»"

  Scenario: GUI-045 Registrare una riunione
    Dato il percorso Sample "riunioni-registrare" di UX-045
    Quando completo 4 passaggi della ricetta
    Allora al termine trovo il testo "Sto trascrivendo la riunione"

  Scenario: GUI-046 Rinominare o eliminare una riunione
    Dato il percorso Sample "riunioni-gestire" di UX-046
    Quando completo 5 passaggi della ricetta
    Allora al termine trovo il titolo "Revisione dei prezzi"

  Scenario: GUI-047 Chiedere all’assistente
    Dato il percorso Sample "assistente-domanda" di UX-047
    Quando completo 3 passaggi della ricetta
    Allora al termine trovo il pulsante "Riprova"

  Scenario: GUI-048 Vedere che cosa ha fatto Qamille
    Dato il percorso Sample "attivita-cronologia" di UX-048
    Quando completo 3 passaggi della ricetta
    Allora al termine trovo il testo "Server unreachable"
