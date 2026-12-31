# Limiti noti della posta quotidiana

Aggiornato il 31 dicembre 2026 per la versione 0.0.14.
Le [299 prove sul programma](playbook/2026-12-28-collaudo-posta-quotidiana.md) del
28 dicembre sono passate con un servizio Google simulato.

## Regole e archivio

### Nell'anteprima mancano messaggi «Da verificare»

Gli archivi precedenti non distinguevano un messaggio senza allegati da uno
per cui mancava ancora l'elenco dei file. Finché il gestore non fornisce di
nuovo questi dati, l'anteprima di una regola sugli allegati può escludere
un messaggio che dovrebbe comparire tra quelli **Da verificare**.

**Ripeti l'anteprima quando Qamille ha acquisito l'elenco degli allegati.** In una
casella collegata con Google lo legge l'indice di ricerca: controlla l'avanzamento
in **Impostazioni → Ricerca**. Con IMAP arriva con la sincronizzazione. La sola apertura del messaggio può lasciare la verifica in sospeso.
Da questa versione Qamille ricorda anche dopo il riavvio quali elenchi mancano.

### Una regola appena attivata salta i primi arrivi

Se l'orologio del PC è avanti di oltre **15 minuti**, una consegna può sembrare
precedente all'attivazione della regola. Qamille può riconoscerla dalla sequenza
delle consegne. Quando manca un confronto affidabile, per esempio al primo
controllo IMAP dopo il riavvio, resta la tolleranza di 15 minuti.

**Controlla l'ora di Windows** e sincronizza la casella. Per recuperare i messaggi
saltati, apri **Anteprima** e controlla l'elenco prima di confermare
**Applica ai messaggi in anteprima**. L'elenco può includere anche posta più vecchia.

### Una versione precedente di Qamille sospende le regole

Se il formato dell'archivio è compatibile, puoi leggere la posta anche quando
Qamille non riconosce una regola o una decisione salvata. In quel caso sospende
tutte le regole per rispettarne la priorità. Una modifica manuale può essere
bloccata se sullo stesso messaggio c'è ancora un'azione in attesa. Una ricerca
salvata di tipo sconosciuto resta nell'archivio, ma non si può eseguire o
sovrascrivere.

**Aggiorna Qamille** almeno alla versione che ha salvato la regola o la ricerca.

## Lettura e assistente

### Una scheda in un messaggio HTML resta tagliata

Per mantenere reattiva la finestra, il lettore cerca le schede fisse o
posizionate nei **primi 1.024 elementi HTML** e ne segue **al massimo 16**
per adattare l'altezza del messaggio. Oltre queste soglie una scheda può
restare tagliata. I limiti riguardano il calcolo dell'altezza della pagina.

**Apri Altre azioni sul messaggio → Mostra originale → Sorgente** per
consultare il contenuto completo quando l'originale è disponibile.

### Nel codice citato dall'assistente compare una barra in più

Una sequenza semplice come `vec![1]` resta intatta. Con parentesi annidate
o ambigue, come in `vec![vec![1]]`, può comparire una barra inversa
prima di una parentesi. È una precauzione per impedire che il testo citato
faccia scaricare un'immagine Markdown dal web.

**Confronta il codice con il messaggio originale** prima di copiarlo.

## Verifiche ancora aperte

| Ambito | Che cosa resta da verificare |
|---|---|
| Gmail e PEC reali | Tempi, limiti del gestore, numero di connessioni IMAP per archiviare un messaggio e gestione delle ricevute PEC. Servono caselle di prova autorizzate. |
| Accessibilità e Windows | Menu e finestre delle regole con la sola tastiera, in italiano e inglese, lettore di schermo e notifiche prima e dopo un errore. |
| Originali grandi | Tempi e memoria durante l'apertura e la ricerca in un originale da **50 MB**, anche su rete lenta. I 50 MB sono la dimensione della prova prevista. |
| Assistente AI | Comportamento del modello davanti a istruzioni nascoste in un messaggio. Le prove sulle immagini riguardano la visualizzazione della risposta. |
| Browser e interfaccia | Ripetere le prove manuali in Chromium su questa versione e completare le varianti indicate nel piano di collaudo. |

[Guida alla posta quotidiana](posta-uso-quotidiano.md) · [Casi di prova PU01–PU24](playbook/posta-uso-quotidiano.md) · [Verbale del 28 dicembre](playbook/2026-12-28-collaudo-posta-quotidiana.md)
