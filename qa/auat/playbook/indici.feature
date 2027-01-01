# language: it
@sample
Funzionalità: Ricerca · avanzamento per parola e per significato nelle due caselle

  Schema dello scenario: IND-01 Leggere separatamente i due indici con <stato>
    Dato le due caselle Sample con <stato>
    Quando apro Ricerca nelle impostazioni
    Allora vedo per parola "<lavoro>" e "<casa>" con <parola> barre
    E vedo per significato "<sem_lavoro>" e "<sem_casa>" con <semantica> barre
    E al termine trovo il testo "Indice per significato · <sem_lavoro>"

    Esempi:
      | stato             | lavoro             | casa               | parola | sem_lavoro         | sem_casa           | semantica |
      | modello assente   | 7 di 7 email (100%) | 4 di 4 email (100%) | 2      | 0 di 7 email (0%)   | 0 di 4 email (0%)   | 0         |
      | modello pronto    | 7 di 7 email (100%) | 4 di 4 email (100%) | 2      | 7 di 7 email (100%) | 4 di 4 email (100%) | 2         |
      | modello cambiato  | 7 di 7 email (100%) | 4 di 4 email (100%) | 2      | 7 di 7 email (100%) | 4 di 4 email (100%) | 0         |
      | totale sconosciuto | 7 email             | 4 email             | 0      | 0 email             | 0 email             | 0         |
