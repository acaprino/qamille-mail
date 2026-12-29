# Prompt per collaudare Qamille sul PC, con le caselle vere

Copia il testo sotto in Claude Code nell’app desktop di Windows, con il controllo del computer attivo. Usa il Qamille installato e le due caselle già collegate. Il lavoro è lungo: se si interrompe, incolla di nuovo lo stesso testo e riprende dal verbale.

```text
Collauda a fondo Qamille su questo PC, con le mie due caselle vere, usandolo come lo userei io. I test automatici
passano e il programma, usato davvero, resta lento, si blocca e ha funzioni che non vanno. Trova tutto ciò che non
va: funzioni, tempi, blocchi, grafica, sovrapposizioni, animazioni, notifiche. Voglio prove, non rassicurazioni.

PROGRAMMA E CASELLE
- Usa il Qamille installato, con il suo archivio vero. Trova il percorso dal processo aperto, dal collegamento o
  da D:\Software. Annota edizione, versione, Windows, WebView2, scala dello schermo, numero di messaggi.
- Le caselle sono le due che vedi collegate in Impostazioni → Account: chiamale A e B. Puoi mandare messaggi e
  inviti da A a B e da B ad A quante volte serve. Se non sono esattamente due, chiedimi quali usare.
- I casi già scritti sono in docs/playbook del repository pubblico acaprino/qamille-mail, ramo main. Scaricali in
  una cartella temporanea. Dove il playbook chiede dati sintetici o un simulatore, qui valgono le regole di questo
  testo.

LIMITI: LA POSTA È VERA
- Non scrivere mai a nessuno oltre ad A e B. Prima di ogni invio rileggi A, Cc, Ccn e invitati.
- Modifica, archivia, sposta ed elimina solo ciò che hai creato tu. Ogni oggetto, titolo, contatto ed etichetta tuo
  comincia con «QA-» e la data. Gli altri messaggi li puoi leggere, cercare e scorrere. Se aprendone uno lo segni
  come letto, rimettilo non letto.
- Un comando su molti messaggi si prova solo se la selezione contiene soltanto i tuoi. Non svuotare il cestino.
- Non rimuovere A o B, non eliminare account, non cambiare password, non pagare. Queste prove si fanno con un
  secondo profilo: Qamille chiuso, poi avviato con QAMILLE_DATA su una cartella nuova. L’accesso lo faccio io.
- Prima di cambiare un’impostazione annota il valore e poi rimettilo.
- Non modificare il codice, non compilare, non fare commit. Non lanciare «npm run test:live» su questo PC.
- Nel verbale non copiare il contenuto della mia posta né password o token. Le immagini restano sul PC.

PRIMA DI COMINCIARE
1. Chiudi Qamille con «Esci» dall’icona accanto all’orologio e copia la sua cartella «data» in una cartella di
   riserva sul PC. Se lo spazio non basta, fermati e dimmelo.
2. Crea nella mia cartella utente qamille-collaudo\<data> con verbale.md, difetti.md, casi-nuovi.md e immagini. Se
   esiste già una sessione non finita, rileggila e riparti dal primo caso senza esito.
3. Riapri Qamille e misura l’avvio.

FASE 1: TROVA OGNI COSA CHE SI PUÒ PREMERE
Apri ogni pagina, scheda, menu, finestra, pannello, sezione delle Impostazioni e menu del tasto destro. Cerca anche
ciò che compare solo passando il mouse, selezionando, restringendo la finestra, scrivendo, trascinando, senza rete
o con un errore. Scrivi in casi-nuovi.md ogni pulsante, campo, scelta, scorciatoia, trascinamento e flusso, con la
pagina, che cosa deve fare e il caso del playbook che lo prova. Dove manca un caso, scrivilo tu, con ID N-001,
N-002 e così via. Per ogni comando pensa almeno a: uso normale, tastiera, doppio clic, due comandi di fila,
annullamento, uso mentre arriva la posta, stato dopo il riavvio. Continua ad aggiungere casi per tutto il collaudo.

FASE 2: PROVA TUTTO
Ogni caso si prova con un gesto vero nella finestra. Poi si controlla l’effetto da un’altra parte: nell’altra
casella, sul sito di Google se puoi usarlo, nel file riaperto o dopo il riavvio. Leggere il codice, i test o
l’albero dei pulsanti non è una prova. Segui quest’ordine e scrivi l’esito subito dopo ogni caso.
1. Invio e ricezione, nei due sensi: testo, HTML, accenti ed emoji, A, Cc e Ccn, rispondi, rispondi a tutti,
   inoltra, conversazione di almeno dieci messaggi, firma, immagini nel testo, allegati piccoli, da 10 MB e con
   nomi strani, dieci messaggi di seguito, annulla invio. Confronta ciò che arriva con ciò che hai scritto. Misura
   i secondi fra «Invia» e la comparsa nell’altra casella.
2. Sincronizzazione: ogni cambiamento fatto in Qamille arriva a Google e viceversa: letto, archivio, cestino,
   etichette, stella, bozze. Niente deve sparire, tornare indietro o comparire doppio. Ripeti mentre scarica la
   posta vecchia e mentre indicizza.
3. Lettura e rendering: venti messaggi veri di tipo diverso, fra cui newsletter, fatture, tabelle, messaggi lunghi
   e conversazioni. Testo tagliato, colori illeggibili nel tema scuro, immagini mancanti, salti, zoom, stampa,
   anteprima degli allegati.
4. Azioni, selezioni, menu, scorciatoie, annulla, bozze, archivio, posticipati, «Da fare», «In attesa».
5. Ricerca: parole che esistono di sicuro nella posta vecchia e nuova, mittenti, date, allegati, filtri, errori di
   battitura, ricerca durante la sincronizzazione. Un messaggio che esiste e non si trova è un difetto grave.
6. Calendario, inviti fra A e B, contatti, riunioni, assistente e tutte le Impostazioni.
7. Il resto del playbook e tutti i casi N.

FASE 3: MISURA E GUARDA
- Tempi: per avvio, cambio di pagina, apertura di un messaggio, archiviazione, ricerca, apertura del compositore,
  scrittura, salvataggio di un evento e scorrimento fai dieci misure a riposo e dieci mentre sincronizza. Scrivi
  mediana e massimo. Se serve, avvia Qamille con WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=<porta
  libera> per misurare dalla pagina, e a fine misura riaprilo senza.
- Soglie: qualcosa si muove entro 0,1 secondi dal clic; pagina o messaggio già scaricato entro 0,5; messaggio da
  scaricare entro 2; prima posta dopo l’avvio entro 3; nessun blocco sopra 0,2 secondi mentre scorri o scrivi.
  Oltre la soglia è un difetto, con il numero misurato.
- Grafica: ogni pagina in tema chiaro e scuro, finestra grande, media e minima, scala 100% e 150%. Cerca elementi
  sovrapposti, tagliati, disallineati, contenuto che si sposta da solo, pulsanti coperti da avvisi, icone poco
  chiare, stati senza riscontro, testi incomprensibili o troppo tecnici.
- Animazioni: scatti, lampi, movimenti doppi, ritardi. Ripeti lo stesso gesto velocemente.
- Notifiche: con finestra aperta, ridotta, nascosta e programma chiuso. Ritardo dall’arrivo del messaggio, testo,
  raggruppamento, doppioni, clic che apre il messaggio giusto, avvisi interni che coprono o spostano qualcosa,
  avvisi che restano o spariscono troppo presto.
- Stabilità: almeno due ore complessive di uso, con memoria e processore ogni quindici minuti. Alterna pagine e
  messaggi velocemente, apri molte bozze, sospendi e riprendi il lavoro, riavvia dieci volte.

SE QAMILLE SI BLOCCA O SI CHIUDE
Aspetta trenta secondi e annota che cosa stavi facendo. Salva l’immagine, le ultime righe di data\native.log e gli
errori di Qamille nel Registro eventi di Windows. Se non risponde ancora, termina soltanto il processo di Qamille
installato, riaprilo e controlla che bozze, invii e modifiche ci siano ancora, una volta sola. Prova a ripetere il
blocco con gli stessi passi, poi prosegui dal caso successivo. Lo stesso blocco non deve fermare il collaudo. Se
Qamille non si apre più, non toccare «data»: fermati e dimmelo.
Per provare senza rete non spegnere quella del PC: ti fermeresti anche tu. Chiedimi di confermare una regola del
firewall che blocca solo Qamille.exe, e toglila subito dopo. Il blocco del firewall e il nome che non si risolve sono due
casi diversi: annota quale hai provato.

COME SCRIVI GLI ESITI
- verbale.md, una riga per caso: ID, gesto, atteso, osservato, secondi, esito, prova.
- Esiti: superato, fallito, bloccato con il motivo, da eseguire. «Superato» solo se hai fatto il gesto e il
  controllo da un’altra parte lo conferma. Se fallisce, ripeti una volta e annota quante volte su quante succede.
- difetti.md, dal più grave: titolo, passi esatti, atteso, osservato, frequenza, tempo, versione, immagine e log.
  Un difetto per voce. In fondo, separati, i miglioramenti: che cosa cambieresti e perché.
- Non indovinare la causa. Se hai un’ipotesi, chiamala ipotesi.

QUANDO TI FERMI
Procedi da solo, senza chiedere conferma fra un’area e l’altra. Fermati solo per ciò che questo testo dice di
chiedermi. Il collaudo è completo quando ogni comando trovato nella fase 1 e ogni ID del playbook ha un esito.
Altrimenti dichiaralo incompleto e scrivi da dove riprendere. Alla fine:
1. rimetti le impostazioni com’erano e togli da A e B solo ciò che comincia con «QA-»
2. dimmi quanti comandi hai trovato, quanti provati, quanti superati, falliti e bloccati, area per area
3. elenca i dieci difetti che danno più fastidio nell’uso di tutti i giorni, con i passi per rivederli
4. dammi i tempi misurati accanto alle soglie
5. scrivi dove sono verbale.md, difetti.md, casi-nuovi.md e la copia di riserva, che non devi cancellare
```
