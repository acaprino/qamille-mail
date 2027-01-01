# language: it
@sample @promemoria
Funzionalità: Finestra dei promemoria · comandi desktop simulati

  Scenario: REM-01 Non entrare in una riunione per un clic destinato a un'altra finestra
    Dato due promemoria con registrazione libera
    Quando premo Entra nel primo appena appare
    Allora nessun comando parte nei primi 599 millisecondi
    Quando premo di nuovo Entra a 600 millisecondi
    Allora parte un solo ingresso senza registrazione e rimane il secondo promemoria
    E al termine trovo la regione "Promemoria: Riunione senza titolo"

  Scenario: REM-02 Evitare la seconda registrazione
    Dato due promemoria con registrazione occupata
    Quando leggo la riunione senza titolo
    Allora posso entrare ma non registrare di nuovo
    E al termine trovo il pulsante disabilitato "Entra e registra"

  Scenario: REM-03 Chiudere solo la riunione corrente
    Dato due promemoria con registrazione libera
    Quando premo Esc sul secondo promemoria
    Allora resta soltanto il primo senza alcun ingresso
    E al termine trovo la regione "Promemoria: Riunione Alfa"

  Scenario: REM-04 Gestire l'errore di ingresso
    Dato due promemoria con registrazione libera
    Quando fallisce Entra e registra del secondo promemoria
    Allora il motivo sostituisce i pulsanti per sei secondi e il primo resta disponibile
    E al termine non trovo la regione "Promemoria: Riunione senza titolo"
