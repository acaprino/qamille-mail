# Precaricamento, composizione e strumenti della posta

Specifica funzionale e tecnica · 27 dicembre 2026

[Guida](../posta-uso-quotidiano.md) · [Piano](../superpowers/plans/2026-12-27-posta-uso-quotidiano.md) · [Casi di prova](../playbook/posta-uso-quotidiano.md)

## Perimetro e decisioni comuni

Le otto funzioni riguardano il desktop e i servizi condivisi di posta. L'ordine di
consegna segue le sezioni da 1 a 8. La prima precisa il requisito C4 della
[specifica delle conversazioni](2026-12-27-conversazioni-e-ricerca-design.md).
Tutte e otto le funzioni sono disponibili anche con un archivio privo di vettori.
Il precaricamento, gli avvisi, le regole e i controlli di lettura non richiedono
servizi AI. Una ricerca salvata per significato usa il
[profilo degli embedding](2026-12-27-embedding-design.md) quando l'utente la esegue.

- Desktop e anteprima usano gli stessi testi in italiano e inglese. I controlli
  usano Sigrid. Il menu nativo della riga rispetta la [regola 33](../aspetto-nativo.md).
  Un comando sul singolo messaggio è disponibile anche da tastiera e dal lettore.
  In selezione multipla non si sceglie implicitamente una mail.
- Il motore ricontrolla account, autorizzazioni, revisione e capacità del gestore
  prima di pubblicare dati o accodare un'azione. Gli ID sono locali all'archivio.
  Una risposta arrivata in ritardo non può cambiare una nuova selezione.
- SQLite conserva preferenze, ricerche e regole nel profilo locale. I dati
  persistenti seguono il trasferimento della cartella `data/`. Non si estendono
  i permessi MCP. Titoli privati, testo, indirizzi web completi e intestazioni
  grezze restano fuori dai log diagnostici.

## 1. Precaricamento intelligente

**Obiettivo.** Quando si apre la riga B in una lista A, B, C, D, Qamille prepara
A e C. Passando subito a C, riusa B se disponibile e dà priorità a D. La semplice
apertura di una cartella senza messaggio attivo non scarica i primi elementi.

1. Il desktop usa l'ordine visibile dopo ordinamento, filtri, gruppi nascosti
   ed espansioni. Per la vista conversazioni sceglie la precedente e la successiva
   distinte dal gruppo corrente. In vista messaggi e nei risultati prepara i due
   messaggi adiacenti. All'estremità si prepara un solo vicino. Si usano le righe
   già disponibili, senza provocare un cambio pagina.
2. Una breve attesa iniziale di 120 ms assorbe lo scorrimento. Ogni selezione o
   nuova vista sostituisce la generazione precedente. La tastiera e il clic hanno
   priorità. Il semplice passaggio del mouse lascia invariati selezione, coda e
   stato di lettura. Alla selezione esplicita di un vicino si riusa il lavoro
   valido già completato per quella revisione.
3. Il servizio legge solo il materiale autorizzato nel dispositivo, comprese
   eventuali copie offline e la cache della sessione. Niente IMAP, API del
   gestore, aggiornamento credenziali, richieste web, caricamento di font o
   allegati separati. Se un corpo è solo sul server si passa all'altro vicino.
   Il precaricamento funziona anche a quota esaurita. Su Gmail non prenota
   né consuma byte dei [2 GB per casella in 24 ore](../provider/gmail.md#scaricamento-e-ricerca).
   Stato di lettura, sincronizzazione,
   attività, indicizzazione e promemoria restano invariati.
4. Si conservano al massimo due voci, 4 MiB per voce e 8 MiB complessivi
   all'interno del budget di lettura esistente. Contano testo, HTML, metadati
   associati e risorse incorporate preparate. Si controlla il limite durante
   la lettura, prima di espandere dati compressi. Una voce troppo grande viene
   saltata senza pubblicare frammenti incompleti.
5. La chiave comprende profilo, account, tipo di vista, ID, revisione di contenuto
   e dei membri. Si conserva il contenuto inerte e si applica al momento
   dell'apertura la politica di visualizzazione in vigore. Un cambio di permessi,
   una rimozione, il passaggio in tray o la pressione di memoria invalidano
   subito il lavoro interessato. Un errore nel precaricamento lascia disponibile
   la lettura esplicita e non genera notifiche.

**Precisazioni della realizzazione.** I messaggi già completi nell'archivio e i
testi già scaricati nella sessione contano come pronti e non si duplicano. Un
vicino usa solo lo spazio che questi lasciano. L'originale di una PEC si prepara
fino a 1 MiB, perché busta, parti decodificate, messaggio interno e testo ricavato
possono occupare insieme quattro volte tanto. Quando finisce la scarsità di
memoria il lavoro riprende alla selezione successiva. Un vicino chiesto di nuovo, o
aperto, mentre si legge viene tenuto, senza una seconda lettura. Un testo che manda in
errore il lettore libera lo spazio riservato. Il testo scaricato per il
clic su una notifica di Windows resta un download distinto, che usa la rete. Non fa
parte del precaricamento né dei suoi contatori.

## 2. Avviso per l'allegato dimenticato

Alla pressione di **Invia**, inclusi scorciatoia e invio PEC, il compositore
conclude gli inserimenti in corso e salva la revisione. Il dominio valuta il testo
visibile scritto dall'utente, con spazi normalizzati, confronto senza distinzione
di maiuscole e confini di parola. Esclude firme, testo citato, messaggi inoltrati,
markup, destinazioni dei link e URL. Il rilevamento è deterministico e locale.

L'elenco delle espressioni è versionato e coperto da esempi per lingua. La versione 4 è
in [`send_review.rs`](../../app/src/domain/send_review.rs), con gli esempi nella
[guida](../posta-uso-quotidiano.md#2-controllare-gli-allegati) e nelle
[prove](../../app/tests/send_review.rs). Ha due gruppi.

- **Lo dice solo chi manda il file.** «Allego», «alleghiamo», «si allega», «ho allegato»,
  «in allegato» seguito da «trovi» o da un articolo, «trovi … allegato», «allegata la
  fattura» a inizio frase, «I attach», «I have attached», «I'm attaching», «attached is», e
  «ti mando» seguito da «allegato» o da un nome di file. Tacciono solo con una negazione o
  una condizione.
- **Può parlare del file di un altro.** «In allegato», «mando … allegato», «vedi allegato»,
  «è allegata», «come da … allegato», «find … attached», «see attached», «is attached»,
  «review the attached», e «vedi», «ecco», «see» o «here's» con un nome di file PDF, DOCX,
  XLSX, PPTX o ZIP. Tacciono anche con le parole di chi il file lo riceve o lo aspetta, come
  «grazie», «ricevuto», «manca», «mandami», «thanks» e «received». «Review», «see»,
  «check», «open» e «read the attached» tacciono anche quando a farlo è solo chi scrive: «I
  have read the attached file» tace, «Can we review the attached budget?» chiede.

Sono negazioni parole come «non», «senza», «nessun», «not» e «without», condizioni «se» e
«if». Una parola fa tacere l'espressione solo se ne fa parte o sta nelle quattro prima,
senza punteggiatura, una congiunzione come «ma» o un «please» in mezzo. «Non vengo ma ti
allego il verbale» quindi chiede. Una promessa in un'altra frase resta valida.

Due regole tengono fuori le parole che riguardano altro:

- Prima di un verbo come «allego», «ti mando» o «trovi» la negazione conta solo se gli sta
  accanto, pronomi a parte. «Non te lo allego» e «Non l'ho allegato» tacciono, «Non avendo
  ricevuto risposta allego la fattura» chiede.
- «Se» seguito da un articolo e dal file «in allegato» è una domanda sul file, non una
  condizione: «Fammi sapere se la bozza in allegato va bene» chiede. Tace quando la frase
  domanda se il file c'è o se mandarlo così: «Dimmi se il contratto è in allegato», «Fammi
  sapere se lo preferisci in allegato».

«Domani ti allego la fattura» e «Ho ricevuto in allegato il contratto» tacciono.
Resta l'avviso se domani è il giorno della riunione o se si allega anche una copia adesso.

Firma e testo citato sono campi separati nelle bozze di Qamille. In una bozza
importata dal gestore stanno nel corpo: li distinguono la citazione, la riga «-- »
e l'intestazione nota di un inoltro. Un altro titolo fra trattini, o una citazione
lasciata aperta, non nasconde ciò che segue. Le sue immagini nel testo sono anche fra gli
allegati: contano come file solo quelle in più rispetto ai richiami `cid:` del corpo.
In un inoltro fatto da Qamille ogni file dell'originale parte come allegato, quindi conta.

| Caso | Avviso atteso senza file effettivo |
| --- | --- |
| «In allegato il contratto», «Ti allego la fattura», «Vedi offerta.pdf», «Please find attached» | Sì |
| «Ho allegato il contratto», «La fattura è allegata», «I have attached the contract» | Sì |
| «Fammi sapere se la bozza in allegato va bene», «Senza impegno le allego il preventivo» | Sì |
| «Nessun allegato», «Senza allegati», «Ti invierò il documento domani» | No |
| «Se vuoi te lo allego», «Grazie per il file in allegato», «Mi mandi la fattura in allegato?» | No |
| «In allegato» presente solo nella risposta citata, nella firma o in un URL | No |
| Testo «In allegato», logo della firma o immagine incollata soltanto nel corpo | Sì |
| Stesso testo con un file disponibile allegato alla bozza o mantenuto nell'inoltro | No |

Un'immagine inviata come file conta. Un riferimento a un file mancante o
un'importazione in corso seguono la normale validazione bloccante. **Allega file**
apre il selettore e torna alla bozza anche dopo l'importazione. Annullare la scelta
lascia intatti testo e selezione. L'invio richiede un nuovo gesto esplicito.

## 3. Conferma per l'oggetto mancante

Un oggetto vuoto, composto soltanto da spazi Unicode o da soli prefissi automatici
di risposta o inoltro produce un avviso. Il campo resta invariato. Si considerano
i prefissi realmente inseriti dall'app, senza interpretare una parola digitata
dall'utente come un prefisso. L'origine si ricava dai dati già salvati nella bozza:
il messaggio a cui risponde per «Re:», il testo inoltrato per «Fwd:». In una
bozza nata da zero le stesse lettere sono un oggetto. La dicitura mostrata per un
messaggio senza oggetto non diventa l'oggetto della risposta o di una bozza importata.

**Una sola conferma per revisione.** Il servizio unisce gli avvisi generali e
quelli specifici del gestore, compresi quelli Aruba PEC. Denominazioni stabili
distinguono `missing_attachment`, `missing_subject` ed `empty_file`. Il dialogo offre le correzioni
pertinenti, **Torna alla bozza** e **Invia comunque**. Esc e chiusura tornano alla
bozza. Il focus iniziale favorisce la correzione. La bozza di cui parla la domanda torna
davanti, anche se intanto ne è stata aperta un'altra. Con due domande la seconda aspetta,
segnata sulla scheda della sua bozza, finché quella davanti non lascia il posto: perché
parte, si chiude, si riduce o se ne apre un'altra. Dopo **Torna alla bozza** quindi aspetta
ancora. La chiusura dell'app porta davanti la domanda che nessuno ha visto e si ferma.
La conferma è vincolata a ID, revisione, mittente e insieme degli avvisi. Ogni cambiamento
invalida l'accettazione. Il compositore invia con la revisione e l'elenco degli avvisi
accettati. Il motore li ricalcola e, se non coincidono, rifiuta con
`send_confirmation_required` senza accodare nulla. Una revisione superata è rifiutata con
`revision_conflict`. Il cambio di mittente produce una nuova revisione.

L'accodamento verifica la revisione e preserva l'idempotenza. Un doppio clic
produce al massimo un invio e una finestra di annullamento. I controlli obbligatori
su destinatari, file e vincoli PEC restano bloccanti. Scarto bozza, autosalvataggio,
riprova, riavvio e scheduler non generano nuove domande. Il contratto degli
invii MCP rimane invariato. Nessuna finestra desktop si apre in risposta a un agente.

## 4. Ricerche salvate

**Salva ricerca** è disponibile per una ricerca valida e confermata. L'editor
richiede un nome visibile non vuoto e unico nel profilo, ignorando spazi ai
margini e differenze di maiuscole. Propone la query corrente e ne mostra l'ambito.
Si possono riaprire, riordinare, rinominare, modificare ed eliminare le viste
dalla sezione **Ricerche salvate** della barra laterale.

| Dato persistente | Regola |
| --- | --- |
| ID, versione e posizione | L'ID resta stabile se cambiano nome e ordine. Una modifica concorrente richiede di ricaricare. |
| Query e versione della grammatica | Forma canonica della [ricerca condivisa](../ricerca-email-specifica.md), filtri strutturati e termini liberi. Se un operatore non è riconosciuto si apre l'editor senza eseguire una ricerca più ampia. Una vista salvata da una versione più nuova non si esegue e non si sovrascrive. Una cartella nominata da una vista resta valida anche quando si svuota. |
| Account | Elenco esplicito di ID oppure scelta esplicita **Tutti gli account**. Solo quest'ultima comprende anche account aggiunti successivamente. |
| Date, ambito e ordinamento | Le date assolute mantengono il giorno: si salvano come AAAA-MM-GG, qualunque sia il formato regionale in cui sono scritte. Gli intervalli relativi si ricalcolano nel fuso corrente. Un intervallo relativo insieme con una data nel testo è rifiutato. Si conservano ordinamento e, quando la lista la offre, scelta tra parole e significato. |

Si salvano i criteri. Risultati, cursori e corpi si ricavano al momento dell'apertura.
La cronologia è indipendente. Se manca un account selezionato, l'utente corregge
l'ambito prima dell'esecuzione. Una nuova casella con lo stesso indirizzo non
eredita un ID ritirato. Cancellare una vista non modifica i messaggi. La vista aperta resta
segnata anche se i suoi filtri sono scritti in un altro ordine, tranne accanto a un `OR`.

Il contatore dei non letti riguarda le email distinte verificabili localmente. Un solo
comando conta tutte le viste e legge ogni messaggio non letto una volta. Non estrae il
testo dei file: ciò che non è già su questo computer rende parziale il numero.
Con copertura parziale l'indicatore dichiara il limite. Per criteri che richiedono
un servizio, il contatore resta assente finché non è calcolabile. Aprire la barra
laterale non invia query al server di posta o di embedding. La ricerca remota
richiede il consueto comando esplicito.

## 5. Regola dal messaggio

Il clic destro, Maiusc+F10 o **Altre azioni sul messaggio → Crea regola** apre
un editor riferito alla singola email. Nell'elenco raggruppato la riga principale
propone il suo messaggio visibile. L'editor mostra casella e indirizzo effettivo
del mittente, modificabili prima del salvataggio. Nessuna azione è preselezionata.

- **Condizioni.** Una casella e almeno una condizione esplicita. Mittente e
  destinatario usano un indirizzo esatto ciascuno (il nome accanto a un indirizzo
  incollato non conta, due indirizzi insieme e uno senza la parte prima di `@` sono
  rifiutati), l'oggetto usa termini, gli allegati usano presenza o nome. L'utente sceglie
  se richiedere tutte o almeno una delle condizioni.
  Si applica la logica a tre valori della ricerca. Un dato sconosciuto non diventa
  una corrispondenza. Non si scaricano corpi per valutare la regola.
- **Azioni.** Si sceglie una tra applicare un'etichetta esistente, segnare come
  letto e archiviare, limitatamente alle capacità dell'account e del messaggio.
  La prima versione esclude invio, inoltro, cancellazione e automazioni sulle
  ricevute PEC. L'app non crea filtri permanenti sul server di posta.
- **Anteprima.** La simulazione locale usa lo stesso valutatore dell'esecuzione.
  Mostra regola, azione, account, corrispondenze, modifiche effettive, già conformi,
  escluse e indeterminate. Offre esempi e l'elenco paginato. Indica se una regola
  con priorità maggiore decide già l'azione. Non modifica messaggi, flag,
  notifiche o dati remoti. L'archivio conserva gli ID dei messaggi che aspettano
  l'elenco dei file fino alla risposta, anche se vuota. Per gli archivi precedenti
  il dato si completa quando il gestore fornisce di nuovo i metadati.
- **Attivazione.** La regola salva ID, account, ordine, condizioni, azione, stato,
  revisione e punto di attivazione. La prima regola attiva che corrisponde decide
  l'azione. Una condizione ancora indeterminata che potrebbe cambiare la precedenza
  sospende l'azione e lascia arrivare la notifica. Si rivaluta all'aggiornamento
  dei metadati. L'importazione iniziale e il recupero dello storico sono esclusi.
  Un messaggio è nuovo se non era qui all'attivazione ed è stato ricevuto dopo, con 15
  minuti di margine sull'orologio del computer. Anche con uno scarto maggiore si
  riconosce un arrivo successivo a un controllo fatto con la regola attiva. In IMAP
  devono avanzare sia UID sia INTERNALDATE nella stessa INBOX e UIDVALIDITY. Il confronto
  vale fino al riavvio. Con l'API di Gmail vale un nuovo messaggio in `messagesAdded`.
  Senza questi riscontri resta il margine di 15 minuti. Sono esclusi messaggi di oltre 60 giorni.
- **Posta precedente.** **Salva regola** riguarda solo gli arrivi successivi.
  **Applica ai messaggi in anteprima** richiede una seconda conferma con conteggio.
  Un riferimento temporaneo lega account, revisioni delle regole, permessi, ID e
  versioni dei candidati. Se cambia l'insieme o l'effetto, si aggiorna l'anteprima
  e si richiede nuova conferma. Nessuna aggiunta silenziosa durante l'esecuzione.
- **Esecuzione locale.** Il motore valuta i nuovi arrivi prima delle notifiche.
  Solo un'azione effettivamente riuscita che archivia o segna letto può sopprimere
  l'avviso. Un errore o un'azione pendente lascia visibile la posta interessata.
  La coda registra la decisione per account, ID stabile del messaggio ed evento
  di arrivo. La stessa consegna vista in due etichette o ripetuta dopo riavvio
  non produce due azioni. Una nuova revisione della regola non rielabora lo storico.
- **Precedenza.** Ogni casella ha nella coda al massimo cinque messaggi delle regole,
  prima i nuovi arrivi, poi la posta precedente e ciò che si annulla. Le azioni
  dell'utente passano davanti e non viaggiano insieme con quelle di una regola, così il
  rifiuto dell'una non fa fallire l'altra. Un'azione dell'utente sulla stessa cosa, per
  esempio la lettura, fa decadere quella che la regola aveva ancora da fare, da decidere o
  da annullare.
  Se l'utente fa proprio ciò che farebbe una regola in attesa di un dato, la decisione
  resta aperta e può toccare alla regola seguente.
- **Controllo.** In **Impostazioni → Posta → Regole** si modifica ordine, stato e
  contenuto. Disattivare, cancellare o interrompere ferma le operazioni ancora da
  avviare, comprese quelle già in coda, e quelle rimaste senza risposta, e lascia il posto
  alle altre regole. Solo quella che il gestore sta già svolgendo finisce da sola. Se non
  riesce non si ripete, nemmeno quando torna la rete o dopo un riavvio, e non conta tra gli
  errori.
  Ogni azione usa la coda, i controlli di concorrenza e la cronologia della posta.
  L'utente vede quante operazioni sono riuscite o fallite e può annullare quelle
  ancora reversibili, di ogni applicazione alla posta precedente. L'annullamento
  comprende ciò che il gestore sta svolgendo, che torna indietro appena risulta fatto, e
  ciò di cui manca la risposta. Quest'ultimo si ripristina alla sincronizzazione seguente
  qualunque cosa mostri la copia locale, che per un messaggio meno recente può essere
  indietro. Vale anche se intanto la regola è spenta o interrotta, finché una
  sincronizzazione non ha chiuso quel messaggio come lasciato stare. Dopo una modifica
  gli errori della versione prima si chiudono e l'annullamento dice quante modifiche
  vengono da quella. Un esito remoto incerto richiede riconciliazione prima del
  nuovo tentativo: lo stabilisce la sincronizzazione seguente dalla copia del
  messaggio, anche se l'elenco del server non lo comprende. I successi già confermati
  non si ripetono.
- **Etichetta eliminata.** Solo una richiesta della persona può creare un'etichetta.
  Una regola che non la trova segnala l'errore e si può riprovare.
- **Compatibilità.** Se una regola o una decisione non è leggibile, si sospendono
  tutte le regole e le loro azioni in coda. La posta e le azioni manuali restano
  disponibili. Una ricerca di tipo sconosciuto resta intatta se si modifica un'altra vista.

## 6. Immagini remote

**Impostazioni → Generali → Lettura → Blocca immagini remote** è una preferenza
locale persistente. Le nuove installazioni partono con il blocco attivo. Gli
archivi aggiornati conservano l'apertura automatica precedente finché l'utente
cambia preferenza. La migrazione distingue un profilo preesistente da uno nuovo.

In modalità protetta il lettore neutralizza ogni origine remota prima di qualsiasi
passaggio che possa iniziare una richiesta, inclusa l'analisi HTML. La politica
di sicurezza del documento impedisce anche i caricamenti indiretti da `srcset`,
CSS, sfondi, font, SVG e immagini invisibili. Restano ammessi solo i contenuti
locali sicuri e le parti `cid:` della busta corretta. Sanitizzazione, isolamento
del documento e divieto di script valgono in entrambe le modalità.

Il riquadro del lettore è alto quanto il messaggio. Le misure prese dall'altezza della
finestra (`vh` e simili) valgono quindi su una finestra di 600 pixel. Ciò che il messaggio
appoggia alla finestra, come una scheda al centro, si muove con il riquadro finché tutti
e due sono fermi, e si vede per intero. Se non si ferma mai, perché sta sotto il bordo,
si appoggia alla pagina. Il lettore allunga il riquadro per le schede fisse più alte
già in vista. Conserva la posizione delle intestazioni e ignora le schede fuori pagina.
Per limitare il lavoro esamina al massimo 1024 elementi e segue al massimo 16 schede.
Un messaggio che fermerebbe la finestra, per esempio con migliaia di elementi lasciati
aperti o di moduli, si legge come testo, e il lettore lo dice.

**Carica immagini** si mostra in presenza di immagini bloccate e spiega che il
mittente può rilevare l'apertura. L'eccezione temporanea consente solo le immagini
web del messaggio corrente. Il cambio di messaggio, la chiusura, una nuova revisione
o la revoca la azzerano. Messaggi allegati e livelli PEC hanno autorizzazioni
indipendenti. Anteprime, stampa e precaricamento non avviano nuove richieste
esterne. Riattivare il blocco ferma le richieste successive e rimuove le eccezioni
temporanee. Una richiesta già trasmessa non può essere ritirata.

La stessa preferenza vale per una bozza in HTML. Il compositore mostra un riquadro
grigio al posto di ogni immagine remota, finché l'utente sceglie **Carica immagini**.
La bozza salvata e il messaggio inviato conservano l'indirizzo originale. Fanno
eccezione le immagini incollate, che l'editor carica subito. Una risposta
dell'assistente può citare un mittente: le immagini in Markdown vi restano testo.

## 7. Pulizia dei collegamenti

**Rimuovi parametri pubblicitari**, in **Impostazioni → Generali → Lettura**, è
attiva inizialmente. Si applica ai comandi di apertura e copia dei link HTTP(S)
ricevuti. Il testo selezionato, l'esportazione, il messaggio MIME, i dati indicizzati
e i contenuti in uscita rimangono invariati. Sono sempre disponibili **Copia link
originale** e **Apri link originale**, con gli stessi controlli di navigazione.

1. Validare l'URL con le protezioni esistenti. Rifiutare i protocolli non ammessi.
   Lasciare al percorso dedicato `mailto:` e ancore. Non seguire reindirizzamenti
   né interrogare servizi esterni per decidere cosa togliere.
2. Lasciare intatto l'indirizzo se contiene credenziali, codifica ambigua, token,
   firme, una destinazione annidata o indizi di accesso, recupero password,
   disiscrizione, pagamento o download protetto. Sono inclusi i collegamenti
   di sicurezza riscritti da terzi. In caso di dubbio conservare l'intero URL.
3. Rimuovere solo le chiavi riconosciute, con confronto ASCII senza distinzione
   tra maiuscole e minuscole. La lista iniziale comprende `utm_source`, `utm_medium`,
   `utm_campaign`, `utm_term`, `utm_content`, `utm_id`, `gclid`, `fbclid` e `msclkid`.
   Lasciare parametri generici come `id`, `ref` e `source`.
4. Preservare i byte delle parti mantenute, ripetizioni, ordine, percorso e
   frammento. Togliere il separatore della query se rimane vuota. Ricontrollare
   schema, host, porta e percorso prima dell'apertura. La destinazione indicata
   in anteprima, cioè nel tooltip del link, coincide con quella passata al browser.
   Vale anche per un link in un disegno SVG, da cui si tolgono i titoli del mittente, per
   uno che contiene una formula e per uno raggiunto da tastiera. Il clic e il menu
   riguardano solo il link su cui è sceso il pulsante, anche se uno stile del messaggio
   lo sposta e sotto il puntatore ne resta un altro. Una seconda pulizia restituisce lo
   stesso indirizzo.

## 8. Originale del messaggio

**Mostra originale** apre un pannello di sola lettura dalla riga o dal lettore.
**Intestazioni** mantiene ordine, campi ripetuti e righe ripiegate. **Sorgente**
mostra il MIME grezzo come testo inerte con ricerca e copia. HTML, script, link e
risorse non sono attivi. Per sorgenti estese si leggono intervalli limitati,
indicando dimensione e porzione visibile. Ognuno si apre dall'inizio, e la ricerca
trova anche le parole a cavallo di due. La vista testuale può rappresentare
byte non decodificabili con un segnaposto. Il download conserva i byte esatti e
propone sempre un nome che finisce in `.eml`.

Si usa la copia locale originale verificata oppure, su richiesta, il canale del
gestore con lettura che lascia intatti i flag. Una PEC distingue la busta esterna
dal messaggio contenuto e dalle ricevute. Una mail allegata è identificata dalla
sua parte MIME. Vedi [formato dei messaggi](../formato-email.md). Il sorgente
non attribuisce validità legale né certifica una firma.

| Stato della fonte | Comando e risultato |
| --- | --- |
| Originale disponibile | **Scarica originale .eml** conserva esattamente i byte della fonte selezionata. |
| Solo online, rete assente | **Riprova** dopo riconnessione. Nessun originale vuoto o ricostruito in automatico. |
| Copia locale senza originale | **Originale non disponibile**. Se ricostruibile, **Esporta copia ricostruita** è un'azione distinta. |
| Permesso revocato, messaggio rimosso o revisione cambiata | Interrompere il recupero e scartare il risultato superato. Nessun dato passa a un'altra riga. |

La chiusura rilascia il contenuto temporaneo e restituisce il focus al comando
di partenza. Il pannello segnala che le intestazioni possono rivelare indirizzi,
nomi di server e altri dati personali prima della condivisione.
