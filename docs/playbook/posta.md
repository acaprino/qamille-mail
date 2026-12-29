# Posta, composizione e allegati

Per la resa di ogni messaggio esegui anche [elenco, testo e lettore HTML V01–V12](visualizzazione-posta.md).
Integra la prova con [PU01–PU24](posta-uso-quotidiano.md) per precaricamento,
avvisi, ricerche salvate, regole, privacy e sorgente.

Usa il [profilo di collaudo](README.md) con Work e Personal, una conversazione con due risposte, una risposta in Inviati, una mail HTML, un messaggio senza oggetto e almeno 61 righe. Prepara un TXT con «48,000 EUR», un PDF di tre pagine numerate, un’immagine, un documento con accenti, un EML con un allegato e una copia corrotta del PDF. Registra dimensioni e impronte degli originali. Per ogni elenco di opzioni esegui una prova per voce. Verifica le modifiche anche riaprendo la cartella.

## P-E1 · Dalla ricezione alla risposta letta dal destinatario

1. Nel simulatore consegna a Work una mail di Anna, in copia Luca e un alias di Work, con il TXT e il PDF. Sincronizza due volte. Verifica un solo messaggio, il contatore aumentato di uno e nessuna copia in Personal.
2. Cercala per mittente, aprila e confronta intestazioni, corpo, data e allegati. Il contatore scende una sola volta. Apri un’altra riga mentre la prima è lenta, verifica che l’ultima risposta visibile sia quella scelta.
3. Riapri la mail, leggi la terza pagina del PDF, salva il TXT e confronta i byte. Premi Rispondi a tutti. Controlla Anna in A, Luca in copia, assenza dei propri alias e di destinatari duplicati. Verifica citazione, firma e assenza di allegati copiati automaticamente.
4. Scrivi «Ricevuto € 15», aggiungi l’immagine e premi Invia. Premi Annulla entro la scadenza, controlla il contenuto della bozza ripristinata e zero consegne. Invia di nuovo e attendi la conferma.
5. Confronta la copia in Inviati e quella ricevuta dal simulatore, inclusi riferimento alla conversazione, MIME e immagine. Aggiorna e riavvia. Devono esserci una sola consegna, un solo inviato e nessuna bozza residua. Su Sample verifica solo gli effetti locali.

## P-E2 · Nuova mail con allegati e ripresa dopo interruzione

1. Da Nuovo messaggio scegli Personal e un alias configurato. Compila A, Cc e Ccn con indirizzi distinti di prova. Usa oggetto con accenti, paragrafo, elenco, testo in grassetto e firma.
2. Seleziona TXT e PDF da Allega file. Trascina due mail spuntate come EML e ripeti il trascinamento. Conta quattro file. Verifica che il corpo resti intatto e che Firma e Rimuovi rispondano subito. Togli solo il TXT.
3. Riduci, apri una seconda bozza, torna alla prima e usa Salva e chiudi. Riapri da Bozze. Modifica il PDF originale su disco e chiudi l’app subito dopo un’ultima modifica al corpo. Al riavvio controlla una sola bozza con l’ultima modifica e tre allegati, incluso il PDF originale importato.
4. Invia in assenza di rete simulata. Verifica errore e recuperabilità, ripristina la rete e riprova una sola volta. In una seconda prova fai perdere la conferma dopo l’accettazione e controlla che non parta una seconda consegna automatica incerta. L’avviso si intitola «Invio da verificare», con qualunque casella: password per app, PEC o accesso Google. Un rifiuto del server dice invece «Impossibile confermare». Finché l’avviso è aperto la bozza non si modifica né si elimina. Chiudilo: la bozza si può di nuovo modificare, eliminare o inviare, e nulla parte da sé.
5. Apri l’inviato e il messaggio nel ricevitore simulato. Confronta alias, testo, HTML, firma, byte del PDF e intestazioni di entrambi gli EML. Il destinatario in Ccn riceve la mail senza comparire nelle intestazioni visibili ad A e Cc. La seconda bozza è invariata.

## P-E3 · Lettura, ricerca, gruppi e annullamento

1. Apri una riga della seconda pagina. Alterna Rubrica, Calendario, Riunioni, Assistente e Posta cinque volte, una volta con lista sospesa. Verifica cartella, account, lettore e assenza di «0 messaggi» durante il caricamento. Ripeti dopo aver segnato non letto da un secondo client e dopo aver spostato la mail. Un rientro non cambia il flag e non mostra un messaggio uscito dalla vista.
2. Cerca «proposal», ordina e apri il risultato. Esci e rientra da Posta. Verifica query e scelta. Cambia account e cartella esplicitamente con un’altra lettura in corso. Controlla che la vecchia risposta non compaia mai nella nuova casella.
3. In Da fare prepara una riga con data e due senza data, chiudi Un giorno e seleziona tutte. Attendi tre selezionate di cui due nascoste. Apri il gruppo e rimuovi una spunta. Restano due selezionate e zero nascoste. Annulla la selezione.
4. In Posta in arrivo seleziona due oggetti univoci e archiviali. Premi subito l’Annulla inferiore e poi il superiore, senza spostare avvisi o forzare clic. Verifica l’identità della prima mail tornata e poi della seconda.
5. Ripeti lasciando scadere il tempo solo per una. Al riavvio conta una mail ripristinata e una archiviata. Ripeti col simulatore che respinge la seconda operazione. L’errore identifica la mail interessata e non altera la prima.

## P-E4 · Apertura, salvataggio e inoltro di allegati

1. Apri in sequenza il TXT, l’immagine, il PDF e il documento. Verifica che il titolo e il contenuto cambino insieme. Alterna Pagine e Testo. Su PDF vai alla fine, torna indietro, cambia zoom e ricarica.
2. Apri l’EML e, al suo interno, l’allegato. Torna indietro fino al messaggio originale. Verifica fonte, mittente, intestazioni e focus a ciascun livello.
3. Apri il file corrotto, prova Riprova e Mostra il testo estratto quando disponibile. Cambia messaggio durante il caricamento. Il vecchio file non deve riapparire.
4. Annulla il salvataggio, riprova in una directory temporanea, gestisci un nome già esistente e confronta impronta e dimensione. Verifica che un errore di scrittura non dia conferme di successo.
5. Inoltra a un destinatario simulato. Gli allegati dell’originale sono già nella bozza: togline uno, invia e riapri gli altri lato destinatario. Confronta le impronte finali con gli originali. Verifica che l’allegato tolto non sia partito.

## P-E5 · Casella PEC, dal collegamento alla ricevuta di consegna

Serve una casella PEC vera, di prova, e un'altra casella PEC che faccia da destinatario. Il profilo simulato non ne ha una.

1. In Impostazioni, Account, premi Aggiungi account, scegli Posta certificata (PEC) e poi il gestore. Prova prima una password sbagliata. L'errore dice che il gestore l'ha rifiutata e non compare nessuna casella. Con quella giusta la casella compare e scarica la posta.
2. Apri una PEC ricevuta. Mittente, oggetto e allegati sono quelli di chi ha scritto, non del gestore. Esportala come EML e apri il file con un altro programma. Dentro ci sono la busta, `daticert.xml` e `postacert.eml`.
3. Scrivi una PEC all'altra casella, con un PDF. Il pulsante dice Invia PEC e Ccn non c'è. Dopo l'invio lo stato passa da Nessuna ricevuta ad Accettata e poi a Consegnata. Nella webmail del gestore il messaggio è una sola volta in Inviata.
4. Scrivi a due destinatari, di cui uno con un indirizzo PEC inesistente. Lo stato è diverso per ciascuno. Apri una ricevuta. Rispondi è disattivato.
5. Dalla webmail elimina un messaggio già scaricato e aggiorna. In Qamille resta. Sposta un altro messaggio nel Cestino da Qamille e controlla nella webmail che sia nel Cestino, non eliminato.
6. Cambia la password dal sito del gestore. Qamille chiede di ricollegare la casella e non insiste con quella vecchia, neppure se lo riavvii o provi a inviare. Ricollega con la nuova. La posta di prima è ancora lì, senza doppioni.

## Pannelli, righe e azioni

| ID | Azione da provare separatamente | Verifica |
|---|---|---|
| P01 | Account, Tutti gli account, ciascuna casella, Etichette chiuse e aperte, ciascuna etichetta. Rimuovi una casella sintetica durante il rientro con la lettura sospesa. | Origine, titolo e righe concordano. Nessun dettaglio della casella rimossa, neppure dopo la risposta tardiva o annullando una ricerca. |
| P02 | Posta in arrivo, Da fare, Posticipati, In attesa, Bozze, Inviati, Archivio, Cestino | Verifica una riga nota presente e una esclusa, cartella vuota e ritorno. Bozze avvisa che restano su questo computer fino all’invio. Per Cestino simula anche recupero remoto. |
| P03 | Tutte, Urgenti, Notifiche, Newsletter, Mostra altri messaggi | Confronta i tipi, nessun duplicato alla pagina successiva. Il filtro rimane attivo e il totale non confonde caricati e visibili. |
| P04 | Email, Conversazioni, espandi e richiudi riga, apri risposta, nascondi ramo, mostra un’altra risposta | Ordine e indentazione corrispondono ai messaggi. Conteggi e stato letto si aggiornano anche oltre la prima pagina. |
| P05 | Frecce su e giù, Apri, precedente, successivo, Torna ai messaggi | Estremi disabilitati. In vista stretta il solo spostamento del focus non marca letto. Indietro torna alla riga. |
| P06 | Da, A, Tutti i destinatari, copia di ciascun indirizzo e oggetto, Dettagli, Nascondi e Chiudi dettagli | Controlla gli appunti di test e confronta casella, categoria, cartella e data con l’originale. |
| P07 | Disattiva **Blocca immagini remote**. Prova immagini esterne e incorporate, link web simulato, mailto valido e non valido, copia nel corpo. | Le immagini remote si caricano all'apertura senza ulteriore conferma. Quelle contenute nel messaggio sono al loro posto dopo il testo, anche in una PEC e in un messaggio allegato. Nessuna navigazione della finestra principale o invio spontaneo. Per il blocco attivo vedi V09. |
| P08 | Rispondi, Rispondi a tutti, Inoltra da barra, menu compatto e tasto destro | Identico bersaglio. Controlla destinatari, Re/Fwd e citazione, con l’intestazione nella lingua dell’app. Rispondi a un proprio messaggio va ai suoi destinatari, non a sé stessi. Per un messaggio senza oggetto resta solo «Re:» o «Fwd:». Inoltra porta gli allegati dell’originale. Da una risposta fuori vista resta possibile rispondere, non modificarla. |
| P09 | Fissa, Rimuovi fissaggio, Segna come letto, Segna come non letto, Completa, Archivia, Cestino, Sposta in Posta in arrivo | Verifica singolarmente flag, contatori e cartella prima e dopo Annulla, scadenza e sincronizzazione. In Inviati e in Archivio Archivia è spento. |
| P10 | Posticipa a domani, Posticipa a…, Annulla posticipo, Metti da parte | Verifica l’uscita dalla cartella, la data locale di rientro, il ritorno immediato e il gruppo senza data. Quando il messaggio esce dall’elenco si apre il successivo. |
| P11 | Da fare entro…, Togli la scadenza, Aspetto una risposta, cambia data, Non aspetto più una risposta | Ogni preset e data manuale produce il timestamp previsto, inclusi cambio d’ora, fine mese e annullamento. |
| P12 | Seleziona messaggi, spunta singola, seleziona caricati, spunta parziale, annulla selezione | Conta righe ed email distinte anche in conversazioni e gruppi. Cambio cartella, filtro o ricerca azzera le spunte. |
| P13 | Ogni voce abilitata nella barra multipla e menu di riga, con selezione mista letti/non letti | Verifica il risultato su ciascun ID spuntato. Clic destro su una riga esterna agisce solo su quella. I comandi per singola risposta non agiscono in massa. |
| P14 | Annulla, Ctrl+Z, Ignora un errore, ignora gruppo, Rinuncia, chiusura con operazioni in corso | Ripristina l’azione richiesta. Ctrl+Z nella bozza riguarda il testo. Ignorare l’avviso non ripete l’operazione. |
| P15 | Sincronizza, Riprova, apri attività e cronologia, conferma o rifiuta letture pregresse | Una richiesta per azione. Durante una sincronizzazione il pulsante è spento. Verifica i due account separatamente, indicatore bloccato, errori recuperabili e contatori dopo riavvio. |
| P16 | Riassumi con l’IA, Nascondi riassunto, cambia messaggio durante l’attesa | Riassunto associato alla fonte. In caso di errore appare il motivo dato dal servizio, mai un riassunto, e il corpo resta leggibile. Nessun trasferimento senza consenso. |
| P17 | Consegna due risposte a una mail non ancora ricevuta e un altro scambio nella stessa casella. Consegna poi la mail mancante, che risponde all'altro scambio. Fai arrivare gli stessi messaggi anche nella seconda casella, tranne quella mail. Infine eliminala definitivamente. | Nella prima casella le righe diventano una conversazione e tornano due dopo l'eliminazione. Nella seconda restano separate. Nessun messaggio invariato torna in attesa di indicizzazione. |
| P18 | Prepara una PEC con accettazione, consegna e risposta in Posta in arrivo, il messaggio partito in Inviati e un altro della stessa conversazione in Spam. Espandi la riga e archiviala. Annulla e ripeti. | Il conteggio esclude Inviati e Spam. Vanno in Archivio soltanto i messaggi in Posta in arrivo. La copia in Inviati resta leggibile nella conversazione. Annulla riporta gli stessi messaggi. |
| P19 | Apri una casella di prova con almeno 5.000 messaggi, molti con la stessa data. Scorri la Posta in arrivo oltre la decima pagina, per conversazioni e per messaggi, in un account e in Tutti gli account. Mentre scorri consegna una mail nuova e archivia la terza riga. Ripeti cambiando account durante il caricamento. | Le pagine arrivano senza attese visibili. Nessuna riga manca o compare due volte. La riga selezionata resta selezionata e la lista non torna in cima. Il totale segue la mail nuova e quella archiviata. Nessuna riga dell'account precedente. |
| P20 | Prova senza rete in due modi: il nome del server non si risolve, poi una regola del firewall blocca il solo Qamille. In entrambi apri un messaggio già letto, uno mai aperto e il successivo con le frecce, poi invia un messaggio. Ridai la rete. | Il messaggio già letto si apre. Per quello mai aperto il lettore dice che il testo non è su questo computer e la selezione non torna indietro. L’invio resta in coda, il motivo si legge e parte una volta sola quando la rete torna. |

## Ricerca

| ID | Azione | Verifica |
|---|---|---|
| Q01 | Ctrl+K, scrivi, Invio, suggerimento persona, ricerca recente, Esc e cancella | Una sola ricerca attiva, corrispondenze evidenziate. Più parole si trovano in qualsiasi ordine, una frase esatta solo tra virgolette, un trattino isolato non esclude nulla. Le persone proposte sono quelle a cui si scrive di più. Ritarda la prima risposta e controlla che non sostituisca la seconda. |
| Q02 | Non letti, Con allegato, Oggi, Ultimi 7 giorni, Fissati, Da fare | Confronta ogni filtro rapido con la query equivalente. Ripeti in caselle distinte. |
| Q03 | Filtri avanzati, Da, A, copia, oggetto, testo, etichetta, categoria | Prova uno e più valori, accenti e spazi. Includi una mail che differisce solo per quel campo. |
| Q04 | Qualsiasi data, oggi, ieri, ultimi 7 giorni, mese scorso, giorno preciso, intervallo, intorno a una data e ± giorni | Verifica estremi inclusi, fuso, mezzanotte, data impossibile e intervallo invertito. |
| Q05 | Allegato indifferente, presente, nome e tipo, cartella, stato, tutti gli account | Prova ogni opzione del selettore. Spam e Cestino compaiono solo se richiesti. |
| Q06 | Applica, modifica e rimuovi singolo filtro, Azzera, Mostra operatori, Copia ricerca | Ricostruisci la stessa ricerca dal testo. Azzera restituisce l’insieme originario. Verifica appunti non disponibili. |
| Q07 | Ordina per recenti, pertinenza e vicinanza alla data, carica altra pagina | Confronta chiavi e ID al confine tra pagine. Nessuna perdita o ripetizione. |
| Q08 | Query invalida, Correggi, Cerca come testo, ultima ricerca valida | Distingui errore, zero risultati e copertura parziale. Mantieni i risultati precedenti identificabili. |
| Q09 | Non la trovo, Amplia, estendi a tutte le caselle, Annulla modifica | Verifica che solo il vincolo indicato cambi. Il ritorno ripristina query, selezione, ordinamento e posizione. |
| Q10 | Cerca sul server, Altri risultati, Annulla, Riprova dopo interruzione | Con 70 risultati verifica 50 poi 70 unici. Cambia query e account durante la richiesta. Nessun risultato tardivo mescolato. |
| Q11 | Tieni aperto Q4, rallenta la lettura di Design review, selezionalo e cerca Q4. Rilascia la risposta quando arriva la lista. Ripeti senza alcuna mail aperta all’inizio. | Solo Q4 nei risultati. Il lettore conserva Q4 se già aperto. Design review resta non letto e il contatore torna al valore iniziale. |
| Q12 | Da Work cerca Dinner, amplia a tutti gli account e poi seleziona Personal. Ripeti cambiando invece da conversazioni a messaggi. | Prima del cambio si può annullare l’ampliamento. Dopo il cambio scompare Annulla modifica. Nessuna pagina né selezione precedente può sostituire la nuova vista. |

## Compositore, file e stampa

| ID | Azione | Verifica |
|---|---|---|
| C01 | Nuovo messaggio da pulsante, tastiera, contatto, link mailto e palette | Una sola scheda. Confronta campi precompilati e mittente. Nessuna consegna prima di Invia. |
| C02 | Da, ogni account e alias, cambio mittente dopo la firma | Indirizzo, firma e posizione coerenti. Con mittente rimosso l’invio si blocca e il testo rimane. |
| C03 | A, Cc, Ccn, mostra suggerimenti, seleziona con mouse o tastiera, incolla, cancella, rimuovi uno o tutti | Verifica nome, indirizzo e campo di ogni destinatario. Prova doppioni, indirizzo invalido, ultimo valore senza Invio e campo vuoto. |
| C04 | Oggetto e corpo vuoti, lunghi, Unicode, incolla testo semplice e formattato | Riapri la bozza, controlla interruzioni, emoji e contenuto ammesso. Nessuna formattazione attiva estranea. Con l’oggetto vuoto **Invia** fa prima la domanda di [PU07](posta-uso-quotidiano.md#3-conferma-per-loggetto-mancante). |
| C05 | Seleziona due parole. Aziona ogni pulsante visibile della barra editor e ogni opzione del menu di blocco, inclusi grassetto, corsivo, elenchi, titoli e citazione | Una prova distinta per formato. Verifica selezione, stato premuto, annulla, ripristina, salva e riapri. Rimuovi formato lascia solo il testo previsto. |
| C06 | Firma, Nessuna firma, ogni firma salvata, prima e dopo il testo citato, apri e chiudi citazione | Un’unica firma nella posizione corretta. Con «Ultima usata», dopo un invio senza firma il messaggio successivo parte senza firma. Un’immagine nella firma si vede anche in Gmail. Nessuna duplicazione alla riapertura o alla ricezione. |
| C07 | Riduci, cambia scheda, riprendi, Salva e chiudi, chiudi da scheda, elimina e annulla | Preserva contenuto e focus della singola bozza. Un messaggio nuovo chiuso senza toccarlo non resta in Bozze. Simula salvataggi fuori ordine e chiusura immediata. |
| C08 | Forza conflitto, salva modifiche come nuova bozza, scarta solo modifiche locali | Prova i due rami da copie separate. La revisione esterna resta intatta. Nessuna copia senza richiesta. |
| C09 | Allega file, annulla selettore, singolo e multiplo, stesso nome e contenuti diversi, file sparito | Verifica elenco e dimensioni, nessun riferimento incompleto. Ripeti con disco pieno e bozza chiusa durante l’importazione. |
| C09a | Apri una bozza salvata, annota revisione e allegati. Annulla il selettore, attendi 2 secondi, riseleziona lo stesso file e attendi altri 2 secondi | La revisione resta identica. Nessun altro salvataggio, nessun doppione. Seleziona insieme il file esistente e uno nuovo. Solo il secondo si aggiunge. |
| C09b | Ritarda la conferma del salvataggio con il primo file. Riselezionalo prima della conferma. Ripeti dopo un salvataggio fallito e riprova | La [prova di importazione](../../desktop/tests/attachment-import-leases.mjs) simula anche una seconda prenotazione temporanea dello stesso file. Verifica che solo questa venga rilasciata. Il file resta leggibile fino al salvataggio riuscito. Riapri la bozza e confronta i byte. |
| C09c | Allega 15 MiB. Seleziona insieme 4 MiB e 6 MiB più un byte. Ripeti con esattamente 4 e 6 MiB, poi riseleziona lo stesso file a limite raggiunto | Il primo gruppo viene rifiutato per intero senza lasciare file temporanei. Al limite di 26 214 400 byte restano tre allegati, anche dopo la riselezione. Trascina un EML aggiuntivo, verifica il rifiuto, togli il file da 6 MiB e riprova con un EML più piccolo. Controlla la [prova del limite cumulativo](../../app/tests/draft_attachment_cleanup.rs). |
| C10 | Trascina una mail e una selezione, ripeti, rimuovi il file centrale, cambia firma immediatamente. Trascina un PDF e una cartella da Esplora file, incolla una schermata, poi celle copiate da Excel | Un EML per ID. PDF e schermata diventano allegati, la cartella è rifiutata con un avviso, le celle entrano come testo. Mail e file non inseriscono testo nell’editor. Conteggio corretto e pulsanti del fondo cliccabili senza attese. |
| C10a | Allega e invia fra due caselle vere un EML esportato da un’altra app, uno con righe di 200 caratteri, uno con accenti non codificati e uno con immagini e allegati propri. Apri ogni copia ricevuta in Qamille e in Gmail. | Arriva un solo allegato `.eml` per messaggio, con dentro testo, immagini e file suoi. Nessuna parte dell’EML compare sciolta fra gli allegati. |
| C10b | Allega un file di zero byte e invia. | Il file arriva, oppure Qamille dice prima dell’invio che non può arrivare. Un allegato non sparisce in silenzio. |
| C11 | Invia, doppio clic, annulla subito, lascia scadere, riprova solo dopo esito noto. Ripeti con «In allegato» senza file e con l’oggetto vuoto. | Una consegna al massimo. La domanda prima dell’invio è una sola, anche per una PEC, e il tempo per annullare parte dopo la risposta. Vedi [PU04–PU09](posta-uso-quotidiano.md#2-avviso-per-lallegato-dimenticato). Senza destinatari, con un indirizzo sbagliato (l’errore lo nomina) o durante importazione niente invio. L’anteprima respinge la consegna e conserva la bozza. |
| C11a | Scrivi a te stesso dalla stessa casella, poi rispondi a quel messaggio. | Il messaggio compare in Posta in arrivo e in Inviati, una volta per cartella, e la conversazione resta una sola. |
| C12 | Anteprima, Pagine, Testo, precedente, successiva, zoom, ricarica, Riprova, testo estratto e Chiudi | Una prova per formato supportato ed errore. Verifica prima e ultima pagina, contenuto accessibile, nessun cambio di mail sottostante. |
| C13 | Apri messaggio allegato, intestazione, allegato interno, Apri come file, Scarica, Apri e mostra cartella dove consentito | Controlla il file esatto. Se il formato non può essere aperto, resta il salvataggio. Annulla non produce una nuova copia. |
| C14 | Stampa email, conversazione e selezionati, Chiudi anteprima, Stampa / Salva PDF, annulla dialogo di sistema | Controlla quantità, ordine, campi, allegati elencati e leggibilità delle pagine. Al rientro nessuna azione pendente. |
| C15 | Scarica .eml e .mbox, annulla e conferma, esporta conversazioni miste | Riapri con lettore indipendente. Verifica intestazioni, allegati e una copia per messaggio, inclusi i corpi con righe che iniziano per «From ». |
| C16 | Seleziona un frammento e prova separatamente grassetto, corsivo, sottolineato, elenco numerato e puntato, formato blocco, collegamento, rimuovi formato, copia formato, annulla e ripeti | Controlla l’attributo solo sul testo scelto, il ritorno allo stato precedente e la rilettura dopo salvataggio. Per i link prova creazione, modifica, annullamento e rimozione. |
| C17 | Ritarda la creazione, fai doppio clic su Nuovo messaggio e completa la richiesta. Dopo l’apertura premi Nuovo un’altra volta. Ripeti con errore iniziale e nuovo tentativo. | Una sola prima bozza. La seconda apertura volontaria crea un ID distinto. Un errore consente di riprovare. |
| C18 | Conferma un destinatario e ridigitalo con maiuscole diverse senza uscire dal campo. Attendi il salvataggio automatico. Ripeti in Cc e Ccn con nome tra virgolette contenente una virgola. | In ogni campo compare una sola copia con la prima grafia, anche nella bozza riletta prima di togliere il focus. Ccn resta privato. |
| C19 | Modifica la bozza, simula un conflitto e fai fallire anche Salva modifiche come nuova bozza. Ripristina la scrittura e riprova. Ripeti scartando le modifiche locali. | Fino alla conferma resta solo l’originale intatto e il testo è recuperabile nell’editor. Il successo crea una sola copia con nuovo ID, allegati e citazione, senza pianificazione né legame cloud. Scartare non lascia una bozza vuota. |

## Automazione collegata

Le [prove delle conversazioni](../../app/tests/conversations.rs) coprono P17 e P18 con una casella sintetica. Confrontano liste, filtri, citazioni e conversazioni salvate con un [risultato di riferimento](../../app/tests/support/conversation_reference.txt) e ripetono 150 modifiche casuali. Il passaggio di un archivio esistente è in REC-12–14 di [Finestre](finestre.md#archivio-di-una-versione-precedente).

Le [prove delle pagine](../../app/tests/mail_pages.rs) coprono P19 per ogni vista, con date uguali, pagine successive e modifiche nel mezzo. Controllano anche che nessuna pagina legga l'intera casella. Tempi e memoria con 100.000 messaggi vengono da [scale.rs](../../app/tests/scale.rs). Lo scorrimento e la selezione sullo schermo restano da provare a mano.

Per C17–C19 usa le [prove di composizione](../../desktop/tests/composer-tabs.mjs) e la [verifica del salvataggio della copia](../../app/tests/mcp_outbox.rs). Nel percorso nativo confronta ID, testo e allegati dopo un vero riavvio sullo stesso archivio Sample. La bozza annullata deve riapparire con lo stesso ID e scomparire dopo la consegna.

La [prova di navigazione](../../desktop/tests/mail-opening.mjs) cambia account mentre arriva il corpo di un messaggio e misura cinque rientri in Posta dopo 25 cambi di vista. Controlla contenuto, duplicati e conteggio dei non letti. Le [prove della posta in uscita](../../app/tests/mcp_outbox.rs) distinguono un errore prima dell’invio da una conferma persa e verificano che il riavvio non causi un secondo invio.

La [prova completa su Windows](../../desktop/tests/mail-lifecycle-native.mjs) apre il TXT di Q4, trascina la mail di convocazione nella bozza come EML, riapre la bozza, annulla un invio e conferma quello successivo. Rilegge la copia in Inviati, apre l’EML e controlla che dopo il riavvio ci sia una sola copia. Il recapito oltre Sample resta separato.

In [desktop/tests](../../desktop/tests) usare i gruppi mail e compose per il browser. Le prove più vicine ai flussi qui sopra sono [lettura](../../desktop/tests/mail-opening.mjs), [trascinamento fino ad Annulla invio](../../desktop/tests/mail-drag-attach.mjs), [annullamento e conferma Sample](../../desktop/tests/undo.mjs), [domanda prima dell’invio](../../desktop/tests/send-review.mjs), [anteprima](../../desktop/tests/attachment-preview.mjs), [pannello](../../desktop/tests/attachment-panel.mjs), [HTML](../../desktop/tests/mail-html.mjs) e [ricerca remota](../../desktop/tests/remote-search.mjs). Per invio confermato, selettore di file e salvataggio su disco usa la prova Windows o il simulatore di destinazione. L’anteprima web da sola non dimostra questi esiti.
