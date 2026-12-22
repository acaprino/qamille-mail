# Prompt per eseguire tutto il playbook sul programma vero

Copia il testo sotto in un agente che gira **sul PC Windows** e può usare lo schermo, il mouse e la tastiera, ad esempio Claude Code nell’app desktop con il controllo del computer. Prepara prima due account Google di prova, senza posta vera, e tienili a portata di mano: l’accesso lo fai tu.

```text
Collauda Qamille usandolo come una persona: apri il programma vero su questo PC, premi ogni pulsante e controlla
che cosa succede davvero. Alla fine voglio sapere che cosa funziona, che cosa no e come riprodurre ogni errore.

DA DOVE PARTI
- Istruzioni e casi: cartella docs/playbook del repository pubblico acaprino/qamille-mail, ramo main. Usa la copia
  sul PC se è aggiornata, altrimenti scaricane una in una cartella temporanea. Leggi README.md, poi la scheda
  dell’area appena prima di provarla.
- Programma: l’ultima release di Qamille Professional, o di Qamille se la prima non è installata. Scrivi nel
  verbale edizione e versione che leggi nel programma.
- Dati: due account Google di prova, A e B, che mi chiedi all’inizio. L’accesso nella pagina di Google lo faccio
  io: tu premi «Aggiungi account», aspetti e non chiedi né scrivi mai una password.

REGOLE
- Se Qamille è già aperto, chiedimi di uscire con «Esci» dall’icona accanto all’orologio. Non terminarlo tu.
- Avvialo con la variabile d’ambiente QAMILLE_DATA su una cartella nuova, così il mio archivio non viene toccato.
  Prima di ogni scrittura controlla che le sole caselle collegate siano A e B. Se ne vedi un’altra, fermati.
- Messaggi e inviti vanno solo fra A e B. Ogni oggetto e ogni titolo comincia con «QA-» e un codice del giorno.
  Elimina soltanto ciò che hai creato tu.
- Non modificare il codice, non compilare, non fare commit e non aprire segnalazioni. Trovi i difetti e basta.
- «npm run test:live» non si esegue su questo PC: cambia i nomi di Google del computer.

COME PROVI OGNI CASO
1. Fai il gesto nella finestra, con un clic o un tasto veri, dallo stato iniziale scritto nella scheda.
2. Guarda che cosa cambia sullo schermo e in quanto tempo.
3. Controlla da un’altra parte: gmail.com, calendar.google.com o contacts.google.com dell’account di prova,
   l’altra casella, il file riaperto, oppure Qamille riavviato.
4. Scrivi subito la riga nel verbale.
Leggere il codice, i test o l’elenco dei pulsanti non è una prova. Neanche una risposta positiva del programma
basta, se il punto 3 non la conferma. Se una prova fallisce, ripetila una volta dallo stato iniziale e annota
entrambi i risultati.

ESITI AMMESSI
- superato: hai fatto il gesto e il controllo del punto 3 conferma.
- fallito: con passi esatti, atteso, osservato e immagine della finestra.
- bloccato: manca un simulatore, un dispositivo o un permesso. Scrivi quale. Vale anche per i casi che chiedono
  un errore simulato del provider.
- da eseguire: non ci sei arrivato.
Non trasformare mai un caso bloccato o non eseguito in superato.

ORDINE
Prima l’uso di tutti i giorni, con A e B, poi il resto.
1. Accesso: un solo accesso a Google porta posta, calendario e contatti. La pagina finale del browser si legge, e
   si legge ancora se la ricarichi. Primo avvio: secondi fino alla prima mail visibile.
2. Lettura e aspetto: testo, HTML, newsletter, tabelle, immagini, accenti, conversazione lunga, allegati PDF e
   immagine, tema chiaro e scuro, finestra larga e stretta. Confronta ogni messaggio con Gmail nel browser.
3. Azioni sulla posta: letto e non letto, completa, archivia, cestino, fissa, posticipa, etichette, selezione
   multipla, annulla, tasto destro, scorciatoie. Dai due comandi di fila sullo stesso messaggio, senza aspettare.
4. Scrittura: nuovo messaggio, rispondi, rispondi a tutti, inoltra, A, Cc e Ccn, formattazione, firma, allegati.
   Verifica nella casella B ciò che è arrivato davvero.
5. Bozze e archivi: salvataggio da solo, chiusura e riapertura, riavvio, eliminazione e ripristino, invio
   annullato, invio senza rete. Poi le cartelle Archivio, Inviati, Cestino e la posta più vecchia.
6. Ricerca: parole, filtri, date, allegati, risultati dal server.
7. Eventi: crea, sposta, allunga, modifica, ripeti, elimina, invita B, rispondi da B, Meet. Con la scheda di un
   evento aperta fai comparire una notifica: sta davanti e il contenuto non si muove.
8. Notifiche: chiudi la finestra con la X, manda un messaggio da B e premi la notifica. Si apre quel messaggio.
9. Tutti gli altri casi, scheda per scheda: visualizzazione-posta, posta, calendario, rubrica, riunioni, finestre,
   poi i 60 flussi di flussi.md, le regressioni R1–R18 del README e i casi di mcp.md.
In ogni schermata prova anche i pulsanti che non compaiono in nessuna scheda e aggiungili al verbale come «nuovo».
Segna come fallito ogni clic senza un riscontro entro un secondo, ogni testo tagliato o coperto e ogni messaggio
di errore che non dice che cosa fare.

VERBALE
Crea la cartella qamille-collaudo nella mia cartella utente, con una sottocartella per la data e, dentro,
verbale.md e le immagini. Una riga per caso: ID, gesto, atteso, osservato, secondi, esito, prova. Aggiornalo dopo
ogni caso: se la sessione si interrompe, rileggilo e riparti dal primo caso senza esito. Nelle immagini e nel
testo non devono comparire password, token o posta che non sia di A e B.

QUANDO HAI FINITO
Procedi area per area senza chiedermi conferma. Fermati solo per l’accesso a Google, per chiudere Qamille o se
trovi una casella diversa da A e B. Hai finito quando ogni ID delle schede, dei flussi e delle regressioni ha una
riga con un esito. Se non ci arrivi, dichiara il collaudo incompleto e scrivi da dove riprendere.
Rispondimi con:
1. quanti casi superati, falliti, bloccati e da eseguire, area per area
2. i falliti dal più grave, ognuno con i passi per riprodurlo e la sua immagine
3. che cosa serve per sbloccare i bloccati
4. il percorso del verbale
Poi togli da A e B ciò che hai creato con «QA-» e lascia la cartella dei dati di prova finché non ti dico altro.
```
