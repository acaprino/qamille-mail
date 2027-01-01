# language: it
@manual @trasversale
Funzionalità: Qamille · Prove trasversali e controlli accessibili

  # docs/playbook/README.md · Prove trasversali per ogni flusso
  Scenario: TRS-001 Correttezza e isolamento
    Dato ognuno dei percorsi di flussi.feature con dati inventati e riferimenti indipendenti
    Quando Usa due profili e due oggetti con lo stesso titolo ma ID diversi.
    Allora Verifica account, ID, revisioni, byte e numero di richieste. Cambia account durante l’attesa. Nessuna risposta deve finire sulla nuova selezione.

  # docs/playbook/README.md · Prove trasversali per ogni flusso
  Scenario: TRS-002 Resilienza
    Dato ognuno dei percorsi di flussi.feature con dati inventati e riferimenti indipendenti
    Quando Ripeti offline, con 2 s di ritardo, timeout, risposta fuori ordine, permesso negato e ripristino.
    Allora Interrompi il solo processo di prova durante un salvataggio. Riapri e verifica ultima revisione confermata, eventuale bozza locale, coda e assenza di duplicati. In italiano nessun errore resta solo in inglese: se Qamille non conosce la frase dice «Operazione non riuscita» con l’originale tra parentesi.

  # docs/playbook/README.md · Prove trasversali per ogni flusso
  Scenario: TRS-003 Stabilità e reattività
    Dato ognuno dei percorsi di flussi.feature con dati inventati e riferimenti indipendenti
    Quando Fai sei avvii a freddo e due serie da 25 passaggi.
    Allora Misura separatamente clic → primo riscontro e clic → dati utilizzabili. Registra mediana, 95° percentile, massimo, memoria e processi residui. Confronta a parità di dati e macchina con la versione precedente. Segnala blocchi, arresti, crescita persistente e regressioni ripetibili. Niente orologio virtuale nelle misure.

  # docs/playbook/README.md · Prove trasversali per ogni flusso
  Scenario: TRS-004 Schermo e accessibilità
    Dato ognuno dei percorsi di flussi.feature con dati inventati e riferimenti indipendenti
    Quando Ripeti a 1440×900, 1024×768 e al minimo nativo, con scala 100%, 150% e 200%.
    Allora In anteprima includi 1139, 859 e 619 px, tema chiaro e scuro, italiano e inglese, movimento ridotto. Verifica testo lungo, contrasto, focus, scorrimento, comandi compattati e assenza di sovrapposizioni con avvisi.

  # docs/playbook/README.md · Prove trasversali per ogni flusso
  Scenario: TRS-005 Privacy
    Dato ognuno dei percorsi di flussi.feature con dati inventati e riferimenti indipendenti
    Quando Con consenso negato, credenziali scadute e permessi minimi verifica che non partano dati o registrazioni indesiderate.
    Allora Controlla che log e avvisi non contengano password, token o Ccn esposti. Per tutte le prove conserva solo evidenze sintetiche.

  # docs/playbook/README.md · Prova di ogni pulsante e tasto
  Scenario: TRS-006 Puntatore, tastiera e comandi coperti dagli avvisi
    Dato l’elenco dei controlli ottenuto con la ricetta --controls e gli stessi dati sintetici per ogni tentativo
    Quando ripeto il clic al centro e poi da tastiera con Tab, Maiusc+Tab, frecce e Invio o Spazio senza forzare l’azione
    E provo campi vuoti, valore errato, disabilitazione, doppio clic, annullamento e ripresa
    Allora Ruolo, nome, effetto e ritorno del focus corrispondono. Nessun comando disabilitato invia richieste. Registro separatamente menu e controlli nativi.
