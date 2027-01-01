# Leggere, scrivere e organizzare la posta

[Limiti noti e verifiche ancora aperte](known-limits.md)

[Precaricamento](#1-passare-da-un-messaggio-allaltro) · [Allegati](#2-controllare-gli-allegati) · [Oggetto](#3-inviare-senza-oggetto) · [Ricerche](#4-salvare-una-ricerca) · [Regole](#5-creare-una-regola-da-un-messaggio) · [Immagini](#6-bloccare-le-immagini-remote) · [Link](#7-aprire-e-copiare-un-link) · [Originale](#8-leggere-le-intestazioni-e-il-sorgente) · [Codici 2FA](#9-copiare-un-codice-di-verifica)

## 1. Passare da un messaggio all'altro

Apri una conversazione e usa **Messaggio successivo** o **Messaggio precedente**.
Mentre leggi, Qamille prepara sul dispositivo la conversazione precedente e quella
successiva nell'ordine che vedi. Se mostri i singoli messaggi, prepara le due
email vicine. All'inizio e alla fine dell'elenco c'è un solo vicino.

Il precaricamento lascia invariato il numero di messaggi da leggere. Usa solo dati
già presenti, senza scaricare allegati, contattare il mittente o avviare l'AI.
Se un messaggio è disponibile solo sul server o è troppo grande, Qamille aspetta
che tu lo apra. Il precaricamento non consuma la [quota di Gmail](provider/gmail.md#scaricamento-e-ricerca)
di 2 GB per casella in 24 ore per i download IMAP automatici. Anche per gli
account [migrati alle API](gmail.md) non usa rete o unità di quota.

Il precaricamento parte quando ti fermi su un messaggio. Scorrere la lista con il
mouse non prepara nulla. Se riduci Qamille nell'area di notifica o Windows ha poca
memoria, i messaggi preparati vengono liberati. Aprirne uno funziona comunque,
con la normale attesa.

Il testo delle email annunciate da una notifica di Windows segue un'altra strada.
Qamille lo scarica quando la notifica compare, così al clic si aprono subito.

## 2. Controllare gli allegati

Se scrivi «Ti mando il preventivo in allegato» e premi **Invia** senza aggiungere
un file, Qamille ti avvisa. Scegli **Allega file** per aprire il selettore.
Dopo aver scelto il documento, controlla il nome e premi di nuovo **Invia**.
Se nel frattempo cambi idea, **Torna alla bozza** mantiene il messaggio aperto.

L'avviso considera quello che hai scritto tu. Ignora la firma, le citazioni delle
risposte e gli indirizzi web. Il logo della firma non conta come allegato.
Se il file è già stato consegnato in un altro modo, puoi scegliere **Invia comunque**.

| Lingua | Frasi che fanno comparire l'avviso |
| --- | --- |
| Italiano | «Ti allego la fattura», «Alleghiamo la fattura», «Ho allegato il contratto», «In allegato il contratto», «Trovi allegata la fattura», «La fattura è allegata», «Ti mando la fattura allegata», «Vedi allegato», «Ecco il file offerta.pdf» |
| Inglese | «I attach the invoice», «I have attached the contract», «I'm attaching the invoice», «Please find attached», «Please see the attached invoice», «The invoice is attached», «See attached», «Here's the file report.pdf» |

Qamille non chiede nulla se nella stessa frase dici che il file non c'è, o non ancora:
«Nessun allegato», «Non l'ho allegato», «Se vuoi te lo allego», «Fammi sapere se lo
preferisci in allegato». Non chiede nemmeno quando parli del file di un altro: «Grazie per
il file in allegato», «Manca il file in allegato», «Mi mandi la fattura in allegato?»,
«I have read the attached file».

Chiede invece quando il «se» o il «non» riguardano altro: «Fammi sapere se la bozza in
allegato va bene», «Senza impegno le allego il preventivo», «Non avendo ricevuto risposta
allego di nuovo la fattura».

I nomi di file riconosciuti finiscono in PDF, DOCX, XLSX, PPTX o ZIP. Maiuscole e
spazi non contano. Con altre parole, come «ti mando il file», l'avviso non compare.
«Domani ti allego la fattura» e «Ho ricevuto in allegato il contratto» non fanno
scattare l'avviso. «Per la riunione di domani ti allego l'ordine del giorno» lo fa.
Il controllo avviene sul tuo computer e non usa l'AI. Questa è la versione 4 dell'elenco.

Qamille ti avvisa anche, in ogni casella, se un file allegato è vuoto, cioè di 0 byte.
Gmail non lo consegna a chi riceve il messaggio, anche se nella tua copia in Inviati lo
vedi. Torna alla bozza e controlla il file, oppure scegli **Invia comunque**. Per i messaggi
programmati e per gli invii chiesti da un assistente Qamille non fa la domanda: il file
vuoto può mancare senza alcun avviso. Se ricevi un file vuoto, il pannello dice «Il file è
vuoto.» e puoi salvarlo com'è.

## 3. Inviare senza oggetto

Se l'oggetto è vuoto o contiene solo spazi, **Aggiungi oggetto** riporta il cursore
nel campo. Qamille ti avvisa anche se è rimasto solo il prefisso automatico di
una risposta o di un inoltro. **Invia comunque** lascia l'oggetto com'è.
Un oggetto breve, come «OK», va bene.

Se mancano sia l'oggetto sia il file, li vedi nello stesso avviso. Anche i file
vuoti e gli eventuali avvisi del gestore PEC compaiono lì. La conferma vale per quella
versione della bozza. Il tempo per **Annulla** inizia solo quando il messaggio
entra in coda. Un indirizzo errato o un file ancora in caricamento impediscono
comunque l'invio.

La domanda compare solo quando premi **Invia**, con la sua bozza davanti anche se nel
frattempo ne hai aperta un'altra. Se aspettano una risposta due messaggi, la seconda
domanda resta segnata sulla scheda della sua bozza e arriva quando lasci la bozza davanti.
Qamille non si chiude prima di avertela mostrata. I messaggi programmati, le riprove dopo
un errore di rete e gli invii chiesti da un [assistente](mcp-specifica.md) seguono le loro
regole e non aprono finestre.

## 4. Salvare una ricerca

1. Premi **Ctrl+K**, scegli le caselle e imposta i [filtri](ricerca-email-specifica.md#2-filtri-e-regole-di-ricerca).
2. Esegui la ricerca e verifica che trovi i messaggi desiderati.
3. Premi di nuovo il campo di ricerca e scegli **Salva ricerca** in fondo al pannello.
   Dai un nome alla vista, controlla caselle e periodo e conferma.
4. Riaprila dalla barra laterale, in **Ricerche salvate**. Qamille riesegue la
   ricerca con i filtri e l'ordinamento scelti.

| Nome della vista | Come impostarla |
| --- | --- |
| Fatture da pagare | Scegli la casella di lavoro e cerca `label:da-pagare has:attachment`. Usa l'etichetta che assegni alle fatture ancora da saldare. |
| PEC da leggere | Seleziona le tue caselle PEC e cerca `in:inbox is:unread`. |
| Preventivi clienti | Scegli la casella commerciale e cerca `subject:preventivo has:attachment`. |

Il nome della vista è libero. La prima ricerca si basa sull'etichetta assegnata
da te e non verifica i pagamenti. Un filtro come **Ultimi 7 giorni** si aggiorna
a ogni apertura. Non si può salvare insieme con una data scritta nella ricerca, come
`before:2026-12-25`: scegli l'uno o l'altra. Se una casella è stata rimossa, Qamille ti
chiede di rivedere l'ambito senza estenderlo alle altre. Una cartella rimasta vuota va
bene e dà un elenco vuoto.

Il numero accanto al nome conta i messaggi non letti già su questo computer, senza
chiedere nulla alla rete. Con «3+» la ricerca non copre ancora tutta la posta o ci sono
testi o allegati che Qamille non ha ancora letto.

Con il tasto destro sulla ricerca puoi modificarla, rinominarla, spostarla o eliminarla.
Eliminare una ricerca lascia intatte le email. Cancellare la cronologia delle
ricerche recenti conserva quelle salvate.

## 5. Creare una regola da un messaggio

Una ricerca salvata ritrova la posta. Una regola esegue un'azione sui messaggi
che soddisfano i criteri. Per esempio, puoi raccogliere i preventivi di un
fornitore sotto la stessa etichetta.

1. Fai clic destro sul singolo messaggio e scegli **Crea regola**. Da tastiera
   usa **Maiusc+F10** sulla riga. Trovi il comando anche in **Altre azioni sul messaggio**.
2. Verifica la casella e il mittente proposti. Un indirizzo incollato con il nome,
   come `Fornitore <ordini@fornitore.example>`, va bene. Ogni campo ne accetta uno solo,
   scritto per intero: `@fornitore.example` non vale per tutta l'azienda ed è rifiutato.
   Aggiungi, per esempio, il testo «preventivo» in **Oggetto contiene**. Un campo vuoto
   non conta. Con più campi scegli se devono valere tutti o almeno uno.
3. In **Azione** scegli **Applica etichetta** e poi «Preventivi». L'etichetta deve
   esistere già. Puoi anche scegliere **Segna come letto** o **Archivia**.
4. Premi **Anteprima**. Vedi quanti messaggi corrispondono e quanti cambierebbero.
   Le schede separano quelli già a posto, quelli di un'altra regola, quelli da
   verificare perché manca ancora l'elenco dei file e quelli esclusi. Qamille
   ricorda gli elenchi in attesa anche se chiudi e riapri il programma.
5. Con **Salva regola** la regola vale per la posta che arriva da quel momento.
   Se ci sono messaggi precedenti che cambierebbero, Qamille li mostra. Premi
   **Chiudi** per lasciarli stare o **Applica ai messaggi in anteprima** per
   cambiarli, dopo una conferma con il loro numero.

Le regole funzionano su questo dispositivo quando Qamille sincronizza la posta.
Valgono anche per la posta arrivata mentre Qamille era chiuso. Per ogni messaggio
decide la prima regola attiva che corrisponde. Le ricevute PEC restano fuori. Le regole
lavorano su pochi messaggi alla volta e le tue azioni passano sempre avanti.

In **Impostazioni → Posta → Regole** trovi l'elenco con gli esiti. Da lì puoi:

- spegnere una regola, così non inizia più nulla e i messaggi in attesa restano come sono.
  Finisce solo ciò che il gestore stava già facendo, senza altri tentativi;
- modificarla, spostarla su o giù, applicarla alla posta precedente o eliminarla;
- usare **Interrompi** mentre lavora sulla posta precedente e **Riprova** per i
  messaggi non riusciti. Se modifichi la regola, gli errori di prima si chiudono;
- annullare ciò che ha cambiato, in tutte le volte che l'hai applicata, dove il messaggio
  è ancora come lo ha lasciato la regola. Tornano indietro anche il messaggio che il
  gestore stava cambiando in quel momento e quello di cui non era arrivata la risposta.
  Quest'ultimo può invece restare cambiato se hai premuto **Interrompi**, o spento o
  cambiato la regola, e la posta si è già sincronizzata. Quelli che hai spostato o cambiato
  tu restano come li hai lasciati. Se nel frattempo hai cambiato l'azione, la domanda dice
  quante modifiche vengono da quella di prima.

Se la regola non riesce, il messaggio resta dov'è e la notifica arriva lo stesso.
Se elimini in Gmail l'etichetta di una regola, la regola segnala che manca.
Scegli un'altra etichetta o ricrea quella che vuoi usare e premi **Riprova**.

Se apri un archivio di una versione più recente, puoi continuare a leggere la posta.
Le ricerche che Qamille non riconosce restano salvate. Se una regola è illeggibile,
Qamille sospende tutte le regole per rispettarne l'ordine. Prima di cambiare
un messaggio con un'azione della regola ancora in attesa, aggiorna il programma.

Se l'orologio del PC è avanti, Qamille può riconoscere i nuovi arrivi anche dalla
sequenza delle consegne. Senza un confronto affidabile, per esempio al primo
controllo IMAP dopo il riavvio, vale un margine di 15 minuti. Controlla l'ora
del PC se le regole saltano i primi messaggi.

## 6. Bloccare le immagini remote

Nei profili nuovi il blocco è già attivo. Se aggiorni Qamille, le immagini
continuano a caricarsi come prima. Puoi cambiare questa scelta in
**Impostazioni → Generali → Lettura → Blocca immagini remote**.

Con il blocco attivo, Qamille mostra il testo e le immagini contenute nella
mail. Blocca le immagini esterne, anche quelle invisibili usate per rilevare
l'apertura, gli sfondi esterni e i caratteri scaricati dal web.

**Carica immagini** autorizza soltanto il messaggio aperto, finché rimane
sullo schermo. Il mittente potrebbe rilevare la richiesta. L'autorizzazione
non passa alla risposta successiva né a un'email allegata. Se lasci disattivato
il blocco, le immagini esterne si caricano all'apertura come di consueto.
Nessuna delle due impostazioni le carica durante il precaricamento.

Il blocco vale anche quando apri una bozza con immagini esterne, per esempio iniziata in
Gmail. Al loro posto vedi un riquadro grigio, e **Carica immagini** le mostra. Nel
messaggio inviato restano. Le immagini che incolli mentre scrivi si caricano invece
subito. Nelle risposte dell'assistente un'immagine citata da un messaggio resta testo.

## 7. Aprire e copiare un link

Quando apri o copi un indirizzo web da un messaggio, Qamille rimuove i parametri
pubblicitari che riconosce. Puoi disattivare questa funzione in
**Impostazioni → Generali → Lettura → Rimuovi parametri pubblicitari**.

| Indirizzo nel messaggio | Indirizzo aperto o copiato |
| --- | --- |
| `https://negozio.example/ordine?id=42&utm_source=mail#stato` | `https://negozio.example/ordine?id=42#stato` |
| `https://negozio.example/file?sig=abc&utm_source=mail` | Invariato perché sembra firmato. |

Fermati con il mouse su un link per leggere l'indirizzo che si aprirà. Il clic apre solo
quello, anche se il messaggio sposta i suoi link mentre premi. Se ci arrivi con
**Tab**, lo annuncia il lettore di schermo. Con il tasto destro trovi **Apri link** e
**Copia link**, poi **Apri link originale** e **Copia link originale**. Usa gli ultimi
due se la pagina si comporta diversamente dal previsto. I link di accesso,
disiscrizione o pagamento riconosciuti restano intatti. La pulizia non cambia la
mail salvata e non garantisce l'anonimato della visita.

## 8. Leggere le intestazioni e il sorgente

Apri **Altre azioni sul messaggio → Mostra originale**, oppure usa il menu
della singola riga. Scegli **Intestazioni** per controllare, ad esempio,
`Message-ID`, `Received` e `Reply-To`. **Sorgente** mostra il messaggio completo
come testo, con le parti MIME e le loro codifiche. Puoi cercare una parola con
**Trova successivo**, copiare una selezione o usare **Scarica originale .eml**.
Un messaggio lungo è diviso in parti, con le frecce per passare dall'una all'altra.
La ricerca le guarda tutte.

Se sopra un messaggio leggi **Solo il testo**, la sua impaginazione avrebbe bloccato la
finestra. Qui ne trovi il sorgente completo.

Se il messaggio ne contiene altri, l'elenco in alto permette di scegliere quale leggere.

Per una PEC, **Busta del gestore** e **Messaggio contenuto** identificano due
livelli distinti. Se devi conservare la busta con gli allegati del gestore,
scarica la busta. La consultazione del sorgente non verifica la firma.

Se l'originale è solo sul server, Qamille lo recupera quando lo richiedi. In
assenza di rete, scegli **Riprova** quando torni online. Per una mail locale
senza originale, l'eventuale **Esporta copia ricostruita** è indicato separatamente.
Controlla le intestazioni prima di condividerle perché possono includere dati personali.

## 9. Copiare un codice di verifica

1. In **Impostazioni → Generali → Windows** attiva **Notifiche di Windows** e
   **Posta nuova in Posta in arrivo**. Lascia Qamille aperto in secondo piano.
2. Quando arriva l’avviso **Codice di verifica ricevuto**, premi **Copia codice**.
   La finestra resta in secondo piano e la mail resta da leggere.
3. Incolla il codice nella schermata in cui hai richiesto l’accesso. Se invece
   vuoi leggere la mail, fai clic sul testo della notifica.

L’avviso con il pulsante nasconde l’oggetto e il codice. Qamille cerca il codice
nell’oggetto e nel testo, anche nelle mail solo HTML. Può riconoscere anche un
codice di sole lettere, come `QWXJTRNBZY`, o con simboli, come `qA+b&Z`.
Mantiene le maiuscole e le minuscole. Per i numeri divisi in gruppi regolari
toglie i separatori e conserva gli zeri iniziali, quindi `000 274` diventa `000274`.

Se trovi solo una notifica ordinaria, apri la mail. Il pulsante compare quando
Qamille riconosce un unico codice. Per esempio, se l’oggetto e il testo indicano
due codici diversi, Qamille lascia a te la scelta. Le risposte e gli inoltri
riconosciuti non propongono la copia.

[Conversazioni e ricerca](conversazioni-e-ricerca.md) · [Specifica](specs/2026-12-27-posta-uso-quotidiano-design.md) · [Piano](superpowers/plans/2026-12-27-posta-uso-quotidiano.md) · [Casi di prova](playbook/posta-uso-quotidiano.md)
