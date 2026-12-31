# Accesso Google in Qamille

L'utente seleziona **Aggiungi account** e poi **Google**, completa l'accesso e il consenso sulla pagina ufficiale Google e torna a Qamille. Email e password vengono inserite soltanto su Google. La finestra di attesa nell'app mostra lo stato; la pagina Google si apre nel browser di sistema perché Google non consente il login OAuth nei browser incorporati controllati dall'app.

Il progetto OAuth appartiene allo sviluppatore di Qamille. Si configura una volta per la distribuzione dell'app: ciascun utente non deve creare il proprio progetto. In una build personale ancora priva della configurazione dell'app, è possibile configurare un proprio client nelle opzioni sviluppatore.

## Scegliere i permessi della posta

Per una nuova connessione [Gmail via API](gmail.md) Qamille usa
`https://www.googleapis.com/auth/gmail.modify` e l'identità dell'account.
Con questo permesso puoi leggere, gestire etichette e bozze, inviare messaggi
e verificare gli alias. Per eliminare la posta occorre passare dal
cestino. La sincronizzazione periodica utilizza la History API anche quando
IMAP è disabilitato.

Il percorso OAuth precedente richiede `https://mail.google.com/` per IMAP e
SMTP. Durante il passaggio, se quell'accesso è già disponibile e autorizzato,
Qamille può usare IMAP IDLE per anticipare il controllo delle variazioni.
Il client API evita di richiedere l'accesso completo per questa sola funzione.
Per conoscere lo stato del codice di partenza e la sequenza di attivazione
vedi il [piano Gmail](superpowers/plans/2026-12-27-gmail-api.md#punto-di-partenza).

**Da Qamille 0.0.14** l'accesso chiede `gmail.modify` per la posta. Un consenso completo già valido basta.
Qamille controlla i permessi del token e confronta l'indirizzo restituito da `getProfile` con quello della casella.
La prima sincronizzazione dopo l'aggiornamento riusa le credenziali locali per ogni casella idonea.
La sospensione e la scelta esplicita di IMAP impediscono il passaggio automatico.
Solo **Ricollega** su una casella mantenuta esplicitamente su IMAP richiede di nuovo
`https://mail.google.com/`. Un consenso del calendario o della rubrica non sostituisce quel token.

Una casella che arriva con l'account Qamille porta il solo token della posta. Calendario e rubrica usano il proprio
token e, se manca, se Google lo rifiuta o se apre meno del necessario, quello della posta, quando apre anche loro:
un accesso con tutti i permessi vale quindi anche sugli altri computer. Chi non aveva dato quei permessi trova
**Collega Google Calendar** e il consenso della rubrica come prima.

| Messaggio in Qamille | Causa | Rimedio |
| --- | --- | --- |
| «Google non ha dato a Qamille questo permesso su Gmail» | Nella pagina di Google la casella di Gmail non è stata spuntata. | Accedere di nuovo e lasciare spuntata la voce di Gmail. |
| «Gmail API è disattivata nel progetto Google di questo accesso» | Il servizio non è abilitato nel progetto OAuth. | Chi gestisce il progetto abilita **Gmail API** e attende qualche minuto. |
| «L'amministratore di questo dominio Google non consente altre app su Gmail» | Regola del dominio Google Workspace. | Chiedere all'amministratore di consentire Qamille. |
| «Google ha aperto una casella diversa da quella di questo account» (solo con la posta via API) | Nel browser era attivo un altro account. | Accedere con l'indirizzo della casella indicata. |

## Creare il progetto una volta

1. Aprire [Google Cloud Console](https://console.cloud.google.com/) con l'account che gestisce Qamille, creare un progetto e selezionarlo.
2. Aprire [Google Auth Platform](https://console.cloud.google.com/auth/overview). Configurare il nome dell'app e i contatti in **Branding**; scegliere il pubblico in **Audience**. Per una prova personale in modalità **Testing**, aggiungere l'indirizzo Google da collegare fra gli utenti di test. Non scegliere **Internal** per un'app destinata a utenti esterni alla propria organizzazione Workspace.
3. In **Data Access**, configurare i permessi per la versione distribuita e le funzioni abilitate.
   - Per la posta via API servono `https://www.googleapis.com/auth/gmail.modify` e `https://www.googleapis.com/auth/userinfo.email`. Le versioni che usano IMAP/SMTP OAuth richiedono `https://mail.google.com/` insieme all'identità.
   - Per il calendario servono `https://www.googleapis.com/auth/calendar.calendarlist.readonly`, `https://www.googleapis.com/auth/calendar.events` e `https://www.googleapis.com/auth/calendar.freebusy`.
   - Per la rubrica servono `https://www.googleapis.com/auth/contacts` e `https://www.googleapis.com/auth/contacts.other.readonly`.

   Nello stesso progetto, abilitare i servizi:
   - [Gmail API](https://console.cloud.google.com/apis/library/gmail.googleapis.com) per posta, variazioni, etichette, bozze, invio e alias. Le versioni precedenti la usano già per bozze, etichette e alias.
   - [Google Calendar API](https://console.cloud.google.com/apis/library/calendar-json.googleapis.com): calendario.
   - [People API](https://console.cloud.google.com/apis/library/people.googleapis.com): rubrica Google (contatti e altri contatti).

   Google consente di negare singoli permessi. Senza il permesso della posta l'accesso alla casella si ferma. Calendario e rubrica possono essere autorizzati separatamente. Sia `gmail.modify` sia l'accesso completo alla posta sono [scope con restrizioni](https://developers.google.com/workspace/gmail/api/auth/scopes). Prima di distribuire l'app verificare in Cloud Console i requisiti del progetto, inclusi il trattamento dei dati su server e le [quote applicabili](provider/gmail.md#quote-e-banda-delle-api).
4. In [Clients](https://console.cloud.google.com/auth/clients), scegliere **Create client**, tipo **Desktop app**, con un nome riconoscibile. Conservare l'ID e il secret assegnati a quel client. Il flusso usa un indirizzo di ritorno locale con porta casuale: non creare un client Web e non riutilizzare credenziali di altre applicazioni.
5. Per la prova personale, aprire **Impostazioni → Account → Opzioni sviluppatore**, inserire ID e secret del client Desktop e salvare. Usare quindi **Aggiungi account**, scegliere **Google** e accedere con uno degli utenti di test. La guida **Come attivare l'accesso Google** è nella stessa finestra finché non c'è un account Google.

I nomi delle sezioni della console possono cambiare. La [guida ufficiale OAuth per app desktop](https://developers.google.com/identity/protocols/oauth2/native-app) documenta la registrazione, PKCE e il ritorno locale; le [policy OAuth Google](https://developers.google.com/identity/protocols/oauth2/policies) spiegano i requisiti dell'app distribuita.

## Preparare una build per gli utenti

Prima di compilare, lo sviluppatore imposta **insieme** `QAMILLE_GOOGLE_CLIENT_ID` e `QAMILLE_GOOGLE_CLIENT_SECRET` per il client Desktop di Qamille nell'ambiente del processo di compilazione. Le variabili vengono acquisite nel backend Rust con `option_env!`; `build-release.bat` eredita quelle già impostate. L'eseguibile risultante offre l'accesso senza chiedere agli utenti di inserire ID o secret.

Per sviluppo locale, un ID `QAMILLE_GOOGLE_CLIENT_ID` non vuoto nell'ambiente dell'app sostituisce la coppia compilata, usando soltanto `QAMILLE_GOOGLE_CLIENT_SECRET` dello stesso ambiente. Un secret di runtime senza ID viene ignorato: non viene associato automaticamente a un ID diverso.

Le impostazioni personali di un client già esistente restano supportate. Un ID personalizzato esplicito prevale sul client predefinito. Il secret viene cercato per l'ID effettivo dell'account: prima nella coppia di runtime, poi nella coppia compilata, infine nelle impostazioni personali. Il client compilato rimane quindi disponibile per rinnovare gli account già collegati anche quando un altro client di runtime è selezionato per i nuovi accessi. Anche il consenso del calendario usa questa scelta per ID.

Se non esistono né configurazione dell'app né ID personale, l'accesso si ferma con il messaggio: “Google sign-in is not configured in this version of Qamille. Contact the app developer.” Non viene aperto un tentativo di login con credenziali inventate. Le credenziali di applicazioni terze non sono riutilizzate.

## Dalla prova personale alla distribuzione

Un progetto in **Testing** autorizza solo gli utenti di test configurati. Per gli scope usati dalla posta, i refresh token in modalità Testing possono scadere dopo sette giorni: il successivo accesso richiede nuovamente il consenso. Vedere [pubblico e utenti di test](https://support.google.com/cloud/answer/15549945) e [scadenza dei refresh token](https://developers.google.com/identity/protocols/oauth2/#expiration). La distribuzione pubblica richiede la configurazione del pubblico e l'eventuale verifica Google per gli scope sensibili o con restrizioni; il consenso completo di Gmail è uno scope con restrizioni. Pubblicare il progetto non completa automaticamente questa verifica. Consultare la [guida agli scope Gmail](https://developers.google.com/workspace/gmail/api/auth/scopes) e la [guida di verifica Google](https://support.google.com/cloud/answer/13464321).

Un client Desktop è un client pubblico: il secret distribuito con l'eseguibile non è una password privata dell'utente. La protezione del codice di autorizzazione usa PKCE e `state`. Qamille conserva i refresh token nel vault cifrato portable, separatamente dai dati della posta, dentro `data/` accanto all'eseguibile. Anche la chiave del vault risiede in questa cartella: chi ne possiede una copia completa può usare le credenziali salvate. L'alternativa manuale esistente usa una [password per app Google](https://support.google.com/accounts/answer/185833), non la normale password Google.

L'accesso reale non è verificabile senza creare il progetto e completare personalmente il consenso Google. I test automatici coprono configurazione, separazione delle credenziali, callback e protezione da tentativi simultanei usando dati sintetici.
