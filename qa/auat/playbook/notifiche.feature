# language: it
@manual @apart @windows
Funzionalità: Qamille · Copia del codice dagli avvisi di Windows

  # docs/playbook/finestre.md · OS-04
  Scenario: OTP-001 OS-04 · Oggetto `OTP: 000274` e testo `Codice di verifica: 000 274`
    Dato Qamille nascosto dopo la prima sincronizzazione e gli appunti di prova impostati a “prima”
    Quando ricevo dal simulatore un messaggio nuovo con Oggetto `OTP: 000274` e testo `Codice di verifica: 000 274`
    E verifico che l’avviso nasconda oggetto e codice e non abbia cambiato gli appunti
    E premo «Copia codice» e incollo nell’editor isolato
    Allora leggo esattamente `000274`
    E La finestra resta nascosta e il messaggio è ancora da leggere sul simulatore.

  # docs/playbook/finestre.md · OS-04
  Scenario: OTP-002 OS-04 · Mail solo HTML, prima con sole intestazioni locali e poi con il testo scaricato
    Dato Qamille nascosto dopo la prima sincronizzazione e gli appunti di prova impostati a “prima”
    Quando ricevo dal simulatore un messaggio nuovo con Mail solo HTML, prima con sole intestazioni locali e poi con il testo scaricato
    E verifico che l’avviso nasconda oggetto e codice e non abbia cambiato gli appunti
    E premo «Copia codice» e incollo nell’editor isolato
    Allora leggo esattamente `QWXJTRNBZY`
    E La finestra resta nascosta e il messaggio è ancora da leggere sul simulatore.

  # docs/playbook/finestre.md · OS-04
  Scenario: OTP-003 OS-04 · Corpo `Your 2FA code is: qA+b&Z`
    Dato Qamille nascosto dopo la prima sincronizzazione e gli appunti di prova impostati a “prima”
    Quando ricevo dal simulatore un messaggio nuovo con Corpo `Your 2FA code is: qA+b&Z`
    E verifico che l’avviso nasconda oggetto e codice e non abbia cambiato gli appunti
    E premo «Copia codice» e incollo nell’editor isolato
    Allora leggo esattamente `qA+b&Z`
    E La finestra resta nascosta e il messaggio è ancora da leggere sul simulatore.

  # docs/playbook/finestre.md · OS-04
  Scenario: OTP-004 OS-04 · Corpo `Codice MFA: U8T 2NJ`
    Dato Qamille nascosto dopo la prima sincronizzazione e gli appunti di prova impostati a “prima”
    Quando ricevo dal simulatore un messaggio nuovo con Corpo `Codice MFA: U8T 2NJ`
    E verifico che l’avviso nasconda oggetto e codice e non abbia cambiato gli appunti
    E premo «Copia codice» e incollo nell’editor isolato
    Allora leggo esattamente `U8T 2NJ`
    E La finestra resta nascosta e il messaggio è ancora da leggere sul simulatore.

  # docs/playbook/finestre.md · OS-04
  Scenario: OTP-005 OS-04 · oggetto “OTP: mApLe” e corpo “OTP: maple”
    Dato Qamille nascosto e gli appunti impostati a “prima”
    Quando ricevo dal simulatore oggetto “OTP: mApLe” e corpo “OTP: maple”
    Allora manca il pulsante di copia e gli appunti restano invariati. Ripeto con la mail HTML valida e ricontrollo la copia.

  # docs/playbook/finestre.md · OS-04
  Scenario: OTP-006 OS-04 · un inoltro
    Dato Qamille nascosto e gli appunti impostati a “prima”
    Quando ricevo dal simulatore un inoltro
    Allora manca il pulsante di copia e gli appunti restano invariati. Ripeto con la mail HTML valida e ricontrollo la copia.

  # docs/playbook/finestre.md · OS-04
  Scenario: OTP-007 OS-04 · un avviso di codice scaduto
    Dato Qamille nascosto e gli appunti impostati a “prima”
    Quando ricevo dal simulatore un avviso di codice scaduto
    Allora manca il pulsante di copia e gli appunti restano invariati. Ripeto con la mail HTML valida e ricontrollo la copia.

  # docs/playbook/finestre.md · OS-04
  Scenario: OTP-008 OS-04 · Notifica separata e apertura dal testo
    Dato tre messaggi ordinari in arrivo insieme a un codice valido nel simulatore
    Quando controllo che il codice abbia un avviso dedicato separato dal gruppo
    E faccio clic sul testo dell’avviso in una nuova consegna
    Allora Il messaggio si apre riusando l’anteprima e gli appunti rimangono invariati.
