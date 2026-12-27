//! One mailbox seen through IMAP and through the Gmail API at once (G01), beside mailboxes of other kinds (G02) and
//! without a second notice (G03), and the measures of G01 again once the mailbox has moved (G24). IMAP and SMTP are the
//! app's own, with TLS, against the Google of the tests; every message is made up. For Linux only: see support/alone.rs.
#![cfg(target_os = "linux")]
#[path = "support/alone.rs"]
mod process;
#[path = "support/google.rs"]
mod google;

use google::Google;
use qamille::{
    application::{
        AppResult, ServiceContext,
        account_worker::{CommitOutcome, WorkerRegistry},
        drafts::DraftService, events::AppEvent, history, indexing_ports::IndexSource, mail::MailService, mail_sync::MailSyncService, ports::*,
    },
    domain::{pec::{PecKind, PecState}, remote_sync::Transport},
    infrastructure::{
        mail,
        provider_registry::ProviderRegistry,
        providers::gmail::api::{Call, GmailApi, Method},
        repository::MemoryRepository,
    },
    model::{Account, AccountKind, Attachment, Draft, Email, Store},
    oauth,
};
use serde_json::{Value, json};
use std::{
    collections::{BTreeSet, HashMap},
    path::PathBuf,
    sync::{Arc, Mutex, atomic::AtomicBool},
    time::{Duration, Instant},
};

const CLIENT: &str = "300-test.apps.googleusercontent.com";
const FULL: &str = "https://mail.google.com/";
const PASSWORD: &str = "abcdefghijklmnop";

/// `test` in a process of its own, with a mailbox that both protocols open.
fn alone(name: &str, test: fn(&Bench)) {
    process::alone(name, || test(&Bench::new()));
}

struct Bench {
    root: PathBuf,
    google: Google,
}
impl Bench {
    fn new() -> Self {
        let root = PathBuf::from(std::env::var_os("QAMILLE_DATA").unwrap());
        let [key, certificate] = process::certificate().unwrap().map(|file| file.to_str().unwrap().to_owned());
        let google = Google::start(&["--key", &key, "--cert", &certificate]);
        oauth::use_test_google(&format!("https://localhost:{}", google.port("https")));
        google.order(json!({"do": "client", "id": CLIENT, "secret": "", "project": "300"}));
        Self { root, google }
    }
    /// `account` with the servers of the tests in place of its own.
    fn here(&self, mut account: Account) -> Account {
        (account.imap_host, account.imap_port) = ("localhost".into(), self.google.port("imap"));
        (account.smtp_host, account.smtp_port) = ("localhost".into(), self.google.port("submission"));
        account
    }
    fn with_google(&self, id: u32, email: &str) -> Account {
        self.google.order(json!({"do": "person", "email": email, "name": "Alba"}));
        let grant = self.google.order(json!({"do": "grant", "email": email, "scopes": [FULL], "client": CLIENT}));
        self.here(mail::oauth_account(id, email, CLIENT, grant["refresh_token"].as_str().unwrap(), [0; 3]))
    }
    fn with_app_password(&self, id: u32, email: &str) -> Account {
        self.google.order(json!({"do": "person", "email": email, "name": "Dora", "password": PASSWORD}));
        self.here(mail::gmail_account(id, "", email, PASSWORD, [0; 3]))
    }
    fn certified(&self, id: u32, email: &str) -> Account {
        self.google.order(json!({"do": "person", "email": email, "name": "Studio", "password": PASSWORD, "certified": true}));
        let mut account = Account { provider_id: "pec".into(), kind: AccountKind::Gmail, id, name: email.into(), email: email.into(), username: email.into(), password: PASSWORD.into(), fetch_count: 200, ..Default::default() };
        account.storage_policy.keep_all_offline = true;
        self.here(account)
    }
    fn state(&self) -> Value {
        self.google.order(json!({"do": "state"}))
    }
    /// The bytes that `file` counts in the last day.
    fn counted(&self, file: &str) -> u64 {
        let file = self.root.join(file);
        if !file.exists() {
            return 0;
        }
        let ledger = rusqlite::Connection::open(file).unwrap();
        ledger.query_row("SELECT COALESCE(SUM(bytes), 0) FROM downloads", [], |row| row.get::<_, i64>(0)).unwrap() as u64
    }
    fn api_bytes(&self) -> u64 {
        self.counted("gmail-api.sqlite3")
    }
    fn imap_bytes(&self) -> u64 {
        self.counted("gmail-downloads.sqlite3")
    }
}

/// Qamille with `accounts`: its services and its adapters, with the store in memory.
struct App {
    context: Arc<ServiceContext>,
    mail: MailService,
    events: Arc<Recorder>,
}
impl App {
    fn new(bench: &Bench, mut accounts: Vec<Account>) -> Self {
        let events = Arc::new(Recorder::default());
        let secrets = Secrets(accounts.iter_mut().map(|account| (account.credential_key(), std::mem::take(&mut account.password))).collect());
        let mut store = Store::default();
        store.settings.user_name = "Alba Neri".into();
        store.accounts = accounts;
        let context = Arc::new(ServiceContext {
            compute: Arc::new(qamille::infrastructure::fake_compute::FakeCompute::default()),
            events: events.clone(),
            repository: Arc::new(MemoryRepository::new(store)),
            mail: Arc::new(ProviderRegistry::initial(bench.root.join("attachments"))),
            secrets: Arc::new(secrets),
            clock: Arc::new(Now),
            attachments: Arc::new(Files),
        });
        Self { mail: MailService::new(context.clone()), context, events }
    }
    fn sync(&self, account: &Account) -> usize {
        let report = self.mail.sync_account(account.id).unwrap();
        assert!(report.errors.is_empty(), "{:?}", report.errors);
        report.added
    }
    fn emails(&self, account: &Account) -> Vec<Email> {
        self.context.read_shared().unwrap().emails.iter().filter(|email| email.account_id == account.id).cloned().collect()
    }
    fn email(&self, account: &Account, subject: &str) -> Email {
        let mut found = self.emails(account).into_iter().filter(|email| email.subject == subject);
        let one = found.next().unwrap_or_else(|| panic!("no «{subject}»"));
        assert!(found.next().is_none(), "«{subject}» twice");
        one
    }
    fn send(&self, account: &Account, to: &str, subject: &str) -> AppResult<()> {
        let draft = Draft { id: 9000 + u64::from(account.id), account_id: account.id, to: to.into(), subject: subject.into(), body: "Buongiorno".into(), updated: Now.now(), ..Default::default() };
        let id = draft.id;
        self.context.update(|store| { store.drafts.push(draft); Ok(()) }).unwrap();
        DraftService::new(self.context.clone()).send(id)
    }
}

#[derive(Default)]
struct Recorder(Mutex<Vec<AppEvent>>);
impl EventSink for Recorder {
    fn emit(&self, event: AppEvent) {
        self.0.lock().unwrap().push(event);
    }
}
impl Recorder {
    fn take(&self) -> Vec<AppEvent> {
        std::mem::take(&mut self.0.lock().unwrap())
    }
}
struct Now;
impl Clock for Now {
    fn now(&self) -> i64 {
        chrono::Utc::now().timestamp()
    }
}
struct Secrets(HashMap<String, String>);
impl SecretStore for Secrets {
    fn get(&self, key: &str) -> AppResult<String> {
        Ok(self.0.get(key).cloned().unwrap_or_default())
    }
    fn set(&self, _: &str, _: &str) -> AppResult<()> {
        Ok(())
    }
}
struct Files;
impl AttachmentGateway for Files {
    fn total_size(&self, _: &[String]) -> AppResult<u64> {
        Ok(0)
    }
    fn read_text(&self, _: &Attachment) -> AppResult<String> {
        Ok(String::new())
    }
}

/// Every message that `query` finds through the Gmail API, spam and bin included.
fn listed(api: &GmailApi, account: &Account, query: &str) -> Vec<u64> {
    let mut found = Vec::new();
    let mut page = String::new();
    loop {
        let answer = api.read(&Call::long(account), Method::Messages, &format!("/messages?maxResults=500&includeSpamTrash=true{query}{page}")).unwrap();
        found.extend(answer["messages"].as_array().into_iter().flatten().map(|message| u64::from_str_radix(message["id"].as_str().unwrap(), 16).unwrap()));
        match answer["nextPageToken"].as_str() {
            Some(next) => page = format!("&pageToken={next}"),
            None => return found,
        }
    }
}
fn label(api: &GmailApi, account: &Account, name: &str) -> String {
    let labels = api.read(&Call::interactive(account), Method::Labels, "/labels").unwrap();
    labels["labels"].as_array().unwrap().iter().find(|label| label["name"] == name).unwrap_or_else(|| panic!("no label {name}"))["id"].as_str().unwrap().to_owned()
}
/// The most memory this process has had, in MB.
fn memory() -> u64 {
    let status = std::fs::read_to_string("/proc/self/status").unwrap();
    status.lines().find_map(|line| line.strip_prefix("VmHWM:")).unwrap().trim().trim_end_matches(" kB").parse::<u64>().unwrap() / 1024
}
fn commands(state: &Value) -> Vec<String> {
    state["imap"].as_array().unwrap().iter().map(|line| line.as_str().unwrap().to_uppercase()).collect()
}
/// The commands that change a mailbox.
fn changes(state: &Value) -> Vec<String> {
    let changing = [" STORE ", " COPY ", " MOVE ", " APPEND ", " EXPUNGE", " CREATE ", " DELETE ", " RENAME "];
    commands(state).into_iter().filter(|line| changing.iter().any(|command| line.contains(command))).collect()
}

// ---- G01 ----

#[test]
fn fifty_thousand_messages_are_the_same_through_imap_and_the_api() {
    alone("fifty_thousand_messages_are_the_same_through_imap_and_the_api", |bench| {
        let mut account = bench.with_google(1, "alba@example.invalid");
        account.fetch_count = 25;
        let held = bench.google.order(json!({"do": "archive", "email": account.email, "count": 50_000}));
        assert_eq!((held["total"].as_u64(), held["labelled"].as_u64()), (Some(50_000), Some(1000)));
        bench.state();

        // The first page, before anything else has been read.
        let app = App::new(bench, vec![account.clone()]);
        let started = Instant::now();
        assert_eq!(app.sync(&account), 25);
        let took = started.elapsed();
        let first = bench.state();
        let (first_bytes, idle_memory) = (bench.imap_bytes(), memory());
        assert!(first_bytes > 0 && bench.api_bytes() == 0, "IMAP alone was used, and counted");
        eprintln!("G01 first page over IMAP: 25 messages, {} ms, {first_bytes} bytes counted, {} commands, {idle_memory} MB at most", took.as_millis(), commands(&first).len());

        // How long a new message takes to be known: IDLE is open, and the sync that follows brings it.
        let signed_in = app.context.account(&app.context.read_shared().unwrap(), account.id).unwrap();
        let mut watch = app.context.mail.watch(&signed_in).unwrap();
        watch.wait(Duration::from_millis(50)).unwrap();
        bench.google.order(json!({"do": "arrive", "email": account.email, "subject": "Appena arrivato"}));
        let started = Instant::now();
        assert!(watch.wait(Duration::from_secs(10)).unwrap());
        let known = started.elapsed();
        app.sync(&account);
        app.email(&account, "Appena arrivato");
        eprintln!("G01 arrival over IMAP: announced after {} ms, in the list after {} ms", known.as_millis(), started.elapsed().as_millis());
        drop(watch);

        // The whole mailbox, by the identifier that both protocols give.
        let going = AtomicBool::new(false);
        let registry = ProviderRegistry::initial(bench.root.join("attachments"));
        let folders = registry.folders(&account).unwrap();
        bench.state();
        let imap_before = bench.imap_bytes();
        let started = Instant::now();
        let over_imap = registry.inventory_total(&account, &folders, &going).unwrap().unwrap();
        eprintln!("G01 every identifier over IMAP: {over_imap}, {} ms, {} bytes counted, {} commands", started.elapsed().as_millis(), bench.imap_bytes() - imap_before, commands(&bench.state()).len());

        let api = GmailApi::default();
        let (imap_before, started) = (bench.imap_bytes(), Instant::now());
        let ids: BTreeSet<u64> = listed(&api, &account, "").into_iter().collect();
        let asked = bench.state();
        let requests = asked["requests"].as_array().unwrap();
        let units: u64 = requests.iter().map(|request| request["units"].as_u64().unwrap()).sum();
        eprintln!("G01 every identifier over the API: {}, {} ms, {} bytes counted, {} requests, {units} units, {} MB at most", ids.len(), started.elapsed().as_millis(), bench.api_bytes(), requests.len(), memory());
        assert_eq!((ids.len(), over_imap), (50_001, 50_001));
        assert_eq!((requests.len(), units), (101, 505));
        assert_eq!(bench.imap_bytes(), imap_before, "the API does not spend the allowance of IMAP");
        assert!(bench.api_bytes() > 0 && commands(&asked).is_empty());

        // The same messages, not only as many.
        for email in app.emails(&account) {
            assert!(ids.contains(&email.remote_global_id.unwrap()), "«{}» has another identifier", email.subject);
        }

        // Two labels are on the same thousand messages, and IMAP shows only one of them.
        let named = |name: &str| folders.iter().any(|folder| folder.name == name);
        assert!(named("Fatture") && !named("Riservata"));
        let shown = listed(&api, &account, &format!("&labelIds={}", label(&api, &account, "Fatture")));
        let hidden = listed(&api, &account, &format!("&labelIds={}", label(&api, &account, "Riservata")));
        assert_eq!((shown.len(), &shown), (1000, &hidden));
        let fatture: Vec<_> = folders.iter().filter(|folder| folder.name == "Fatture").cloned().collect();
        assert_eq!(registry.inventory_total(&account, &fatture, &going).unwrap(), Some(1000));
        assert!(changes(&bench.state()).is_empty());

        // G24: the same mailbox moves to the API, and the same measures are taken again.
        let known = |app: &App| app.emails(&account).iter().map(|email| (email.id, email.remote_global_id, email.read, email.starred)).collect::<BTreeSet<_>>();
        let before = known(&app);
        let cost = |state: &Value| {
            let requests = state["requests"].as_array().unwrap();
            (requests.len(), requests.iter().map(|request| request["units"].as_u64().unwrap()).sum::<u64>())
        };
        // The first page of a computer that has nothing yet.
        let mut moved = account.clone();
        moved.remote.transport = Transport::Identities;
        let cold = App::new(bench, vec![moved.clone()]);
        let (bytes_before, started) = (bench.api_bytes(), Instant::now());
        assert_eq!(cold.sync(&moved), 25);
        let (took, state) = (started.elapsed(), bench.state());
        eprintln!("G24 first page over the API: 25 messages, {} ms, {:?} requests and units, {} bytes counted", took.as_millis(), cost(&state), bench.api_bytes() - bytes_before);
        assert!(commands(&state).is_empty());

        let started = Instant::now();
        app.mail.move_to(account.id, Transport::Identities).unwrap();
        let (took, state) = (started.elapsed(), bench.state());
        eprintln!("G24 the passage: {} ms, {:?} requests and units, {} IMAP commands", took.as_millis(), cost(&state), commands(&state).len());
        assert!(changes(&state).is_empty());
        let (imap_before, bytes_before, started) = (bench.imap_bytes(), bench.api_bytes(), Instant::now());
        assert_eq!(app.sync(&account), 0);
        let (took, state) = (started.elapsed(), bench.state());
        eprintln!("G24 first look over the API: {} ms, {:?} requests and units, {} bytes counted", took.as_millis(), cost(&state), bench.api_bytes() - bytes_before);
        assert_eq!(known(&app), before, "the same rows, with what they had");
        bench.google.order(json!({"do": "arrive", "email": account.email, "subject": "Arrivato dopo"}));
        let started = Instant::now();
        assert_eq!(app.sync(&account), 1);
        app.email(&account, "Arrivato dopo");
        eprintln!("G24 arrival over the API: in the list {} ms after the notice, {:?} requests and units", started.elapsed().as_millis(), cost(&bench.state()));
        // The labels of what is here first, then the headers of the others, until the share of a minute is spent.
        let started = Instant::now();
        while app.mail.backfill(account.id).unwrap() {}
        let own = app.context.read().unwrap().account(account.id).unwrap().clone();
        eprintln!("G24 older mail, the share of a minute: {} of {} messages, {} ms, {:?} requests and units, {} MB at most", own.history.fetched, own.history.total, started.elapsed().as_millis(), cost(&bench.state()), memory());
        assert!(own.history.fetched > 26 && !own.remote.inventory.complete && app.emails(&account).len() > 27);
        assert!(app.emails(&account).iter().all(|email| ids.contains(&email.remote_global_id.unwrap()) || email.subject == "Arrivato dopo"));
        assert_eq!(bench.imap_bytes(), imap_before, "IMAP is not asked any more");
    });
}

// ---- G02 ----

#[test]
fn every_kind_of_account_keeps_to_its_own_mailbox() {
    alone("every_kind_of_account_keeps_to_its_own_mailbox", |bench| {
        let google = bench.with_google(1, "alba@example.invalid");
        let password = bench.with_app_password(2, "dora@example.invalid");
        let certified = bench.certified(3, "studio@pec.example.invalid");
        let other = bench.certified(4, "ditta@pec.example.invalid");
        let sample = Account { provider_id: "sample".into(), id: 5, email: "esempio@example.invalid".into(), ..Default::default() };
        let real = [&google, &password, &certified];
        for account in real {
            bench.google.order(json!({"do": "arrive", "email": account.email, "subject": format!("Per {}", account.email), "body": format!("Testo per {}", account.email)}));
        }
        let app = App::new(bench, [&google, &password, &certified, &other, &sample].map(Clone::clone).to_vec());
        bench.state();

        // Reading.
        for account in real {
            assert_eq!(app.sync(account), 1);
            let email = app.email(account, &format!("Per {}", account.email));
            assert!(app.mail.read(email.id).unwrap().body.contains(&format!("Testo per {}", account.email)));
        }
        assert_eq!(app.context.mail.sync(&sample).unwrap().emails.len(), 0);
        assert!(app.emails(&sample).is_empty());
        let read = bench.state();
        assert!(read["requests"].as_array().unwrap().is_empty(), "the mail of today does not travel on the Gmail API");

        // Sending.
        app.send(&google, "bruno@example.invalid", "Da Google").unwrap();
        app.send(&password, "bruno@example.invalid", "Dalla password").unwrap();
        app.send(&certified, &other.email, "Dalla PEC").unwrap();
        app.send(&sample, "bruno@example.invalid", "Dall'esempio").unwrap();
        let sent = bench.state();
        let outbox: Vec<(&str, &str, &str)> = sent["outbox"].as_array().unwrap().iter().map(|one| (one["from"].as_str().unwrap(), one["via"].as_str().unwrap(), one["subject"].as_str().unwrap())).collect();
        assert_eq!(outbox, [
            (google.email.as_str(), "smtp", "Da Google"),
            (password.email.as_str(), "smtp", "Dalla password"),
            (certified.email.as_str(), "smtp", "Dalla PEC"),
        ], "what the example sends stays on this computer");
        assert!(sent["requests"].as_array().unwrap().is_empty());

        // The certified message has its envelope there and its receipts here.
        app.sync(&other);
        let kind = |email: &Email| email.pec.as_ref().map(|info| info.kind);
        assert_eq!(kind(&app.email(&other, "Dalla PEC")), Some(PecKind::Certified));
        app.sync(&certified);
        app.sync(&certified);
        let rows = app.emails(&certified);
        for receipt in [PecKind::Accepted, PecKind::Delivered] {
            assert_eq!(rows.iter().filter(|email| kind(email) == Some(receipt)).count(), 1, "{receipt:?}");
        }
        let states: Vec<PecState> = rows.iter().filter(|email| kind(email) == Some(PecKind::Sent)).flat_map(|email| &email.pec.as_ref().unwrap().recipients).map(|one| one.state).collect();
        assert_eq!(states, [PecState::Delivered]);

        // Neither sees what is Google's, and nothing leaves to find out.
        app.sync(&google);
        app.sync(&password);
        bench.state();
        let signed_in = |account: &Account| app.context.account(&app.context.read_shared().unwrap(), account.id).unwrap();
        for account in [&password, &certified, &sample] {
            let account = signed_in(account);
            assert!(!app.context.mail.capabilities(&account).remote_drafts);
            assert!(app.context.mail.list_remote_drafts(&account).is_err());
            assert!(app.context.mail.list_labels(&account).is_err());
        }
        let after = bench.state();
        assert!(after["requests"].as_array().unwrap().is_empty() && commands(&after).is_empty());
        for account in [&google, &password] {
            assert!(app.emails(account).iter().all(|email| email.pec.is_none()));
        }
        assert!(app.emails(&certified).iter().chain(&app.emails(&other)).all(|email| email.pec.is_some() && email.remote_global_id.is_none()));

        // What Google takes back from one mailbox is of that mailbox alone.
        bench.google.order(json!({"do": "revoke", "email": google.email}));
        oauth::forget_access_token(&google.email);
        assert_eq!(app.mail.sync_account(google.id).unwrap().errors.len(), 1);
        app.sync(&password);
        app.sync(&certified);
        assert!(bench.state()["problems"].as_array().unwrap().is_empty());
    });
}

// ---- G03 ----

#[test]
fn comparing_over_the_api_announces_and_changes_nothing() {
    alone("comparing_over_the_api_announces_and_changes_nothing", |bench| {
        let account = bench.with_google(1, "alba@example.invalid");
        bench.google.order(json!({"do": "arrive", "email": account.email, "subject": "Di ieri"}));
        let app = App::new(bench, vec![account.clone()]);
        app.sync(&account);
        app.events.take();
        bench.state();
        let api = GmailApi::default();
        // What the comparison sees of every message: identifier, unread, starred.
        let compared = || -> BTreeSet<(u64, bool, bool)> {
            let ids: Vec<String> = listed(&api, &account, "").iter().map(|id| format!("{id:x}")).collect();
            let mut found = Vec::new();
            api.headers(&Call::long(&account), &ids, &["Subject"], &mut |at, message| found.push((&ids[at], message.unwrap()))).unwrap();
            found.into_iter().map(|(id, message)| {
                let has = |label: &str| message["labelIds"].as_array().into_iter().flatten().any(|one| one == label);
                (u64::from_str_radix(id, 16).unwrap(), has("UNREAD"), has("STARRED"))
            }).collect()
        };
        let shown = || -> BTreeSet<(u64, bool, bool)> { app.emails(&account).iter().map(|email| (email.remote_global_id.unwrap(), !email.read, email.starred)).collect() };
        let arrivals = |events: &[AppEvent]| events.iter().filter_map(|event| match event { AppEvent::MailArrived { ids, .. } => Some(ids.clone()), _ => None }).collect::<Vec<_>>();
        let changed = |events: &[AppEvent]| events.iter().filter_map(|event| match event { AppEvent::EmailChanged { ids, .. } => Some(ids.clone()), _ => None }).collect::<Vec<_>>();
        assert_eq!(compared(), shown());

        // A message arrives, and the comparison is the first to see it.
        bench.google.order(json!({"do": "arrive", "email": account.email, "subject": "Di oggi"}));
        assert_eq!(compared().len(), 2);
        assert!(app.events.take().is_empty(), "the comparison announces nothing");
        app.sync(&account);
        let email = app.email(&account, "Di oggi");
        assert_eq!(arrivals(&app.events.take()), [vec![email.id]]);
        assert_eq!(compared(), shown());
        app.sync(&account);
        assert!(arrivals(&app.events.take()).is_empty(), "announced once");

        // A star is put in Gmail.
        bench.google.order(json!({"do": "flag", "email": account.email, "subject": "Di oggi", "flag": "\\Flagged"}));
        assert_ne!(compared(), shown());
        assert!(app.events.take().is_empty());
        app.sync(&account);
        let events = app.events.take();
        assert_eq!((changed(&events), arrivals(&events).len()), (vec![vec![email.id]], 0));
        assert!(app.email(&account, "Di oggi").starred);
        assert_eq!(compared(), shown());
        assert!(app.events.take().is_empty());

        let state = bench.state();
        let requests = state["requests"].as_array().unwrap();
        assert!(!requests.is_empty() && requests.iter().all(|request| request["write"] == false), "{requests:?}");
        assert!(changes(&state).is_empty(), "{:?}", changes(&state));
        assert!(state["outbox"].as_array().unwrap().is_empty());

        // The same eyes see a command of the person: it leaves once, over the way that is active.
        app.mail.act(email.id, "markAsSeen", None).unwrap();
        let state = bench.state();
        assert_eq!(changes(&state).len(), 1, "{:?}", changes(&state));
        assert!(state["requests"].as_array().unwrap().is_empty());
        assert_eq!(compared(), shown());
    });
}

// ---- New mail ----

/// The history job reads All Mail after every sync: a message that arrives meanwhile is in the store before the Inbox
/// is listed again, and the Windows notification still has to come.
#[test]
fn a_message_the_history_reads_first_is_announced_by_the_next_sync() {
    alone("a_message_the_history_reads_first_is_announced_by_the_next_sync", |bench| {
        let account = bench.with_google(1, "alba@example.invalid");
        bench.google.order(json!({"do": "arrive", "email": account.email, "subject": "Di ieri"}));
        let app = App::new(bench, vec![account.clone()]);
        app.sync(&account);
        while history::run_batch(&app.context, account.id).unwrap() {}
        let arrivals = || app.events.take().into_iter().filter_map(|event| match event { AppEvent::MailArrived { ids, .. } => Some(ids), _ => None }).collect::<Vec<_>>();
        assert!(arrivals().is_empty());

        bench.google.order(json!({"do": "arrive", "email": account.email, "subject": "Di oggi"}));
        history::run_batch(&app.context, account.id).unwrap();
        let email = app.email(&account, "Di oggi");
        assert_eq!((email.folder.as_str(), email.read), ("Inbox", false));
        assert!(arrivals().is_empty());
        app.sync(&account);
        assert_eq!(arrivals(), [vec![email.id]]);
        app.sync(&account);
        assert!(arrivals().is_empty(), "announced once");
    });
}

// ---- G12 ----

struct NoOutcome;
impl CommitOutcome for NoOutcome {
    fn commit_finished(&self, _: &[u64], _: &AppResult<()>) {}
}

/// Qamille while it is open, and what the Google of the tests has seen of it.
struct Live<'a> {
    bench: &'a Bench,
    sync: MailSyncService,
    requests: usize,
    history: usize,
    held: u64,
    imap: Vec<String>,
}
impl Live<'_> {
    fn step(&mut self) {
        self.sync.step(Duration::from_millis(20)).unwrap();
        let state = self.bench.state();
        let requests = state["requests"].as_array().unwrap();
        self.requests += requests.len();
        self.history += requests.iter().filter(|request| request["method"] == "history.list").count();
        self.imap.extend(commands(&state));
        self.held = state["held"].as_u64().unwrap();
    }
    fn until(&mut self, what: &str, done: impl Fn(&Self) -> bool) {
        let started = Instant::now();
        while !done(self) {
            assert!(started.elapsed() < Duration::from_secs(20), "{what}");
            self.step();
        }
    }
    /// Until nothing has been asked of the Gmail API for half a second.
    fn settle(&mut self) {
        let (mut last, mut since) = (self.requests, Instant::now());
        while since.elapsed() < Duration::from_millis(500) {
            self.step();
            if self.requests != last {
                (last, since) = (self.requests, Instant::now());
            }
        }
    }
}

#[test]
fn a_burst_of_notices_is_one_reading_at_a_time_and_imap_only_rings() {
    alone("a_burst_of_notices_is_one_reading_at_a_time_and_imap_only_rings", |bench| {
        let mut account = bench.with_google(1, "alba@example.invalid");
        account.remote.transport = Transport::Identities;
        let arrive = |subject: &str, labels: &[&str]| bench.google.order(json!({"do": "arrive", "email": account.email, "subject": subject, "labels": labels}));
        arrive("Primo", &["\\Inbox"]);
        arrive("Archiviato", &[]);
        let app = App::new(bench, vec![account.clone()]);
        let workers = WorkerRegistry::new(app.mail.clone(), DraftService::new(app.context.clone()), app.context.clone(), app.events.clone(), Arc::new(NoOutcome));
        let sync = MailSyncService::new(app.context.clone(), Arc::new(workers));
        let mut live = Live { bench, sync, requests: 0, history: 0, held: 0, imap: Vec::new() };
        let here = || app.emails(&account).len();
        live.until("IDLE is open", |live| live.imap.iter().any(|line| line.contains("IDLE")));
        live.until("the inventory ends", |_| app.context.read().unwrap().account(account.id).unwrap().remote.inventory.complete);
        live.settle();
        assert_eq!(here(), 2);
        app.events.take();

        // Ten messages at once, and one more while the first reading is on its way.
        live.history = 0;
        bench.google.order(json!({"do": "fail", "method": "history.list", "email": account.email, "hold": true}));
        (0..10).for_each(|number| drop(arrive(&format!("Insieme {number}"), &["\\Inbox"])));
        live.until("the first notice is heard", |live| live.held == 1);
        arrive("Durante", &["\\Inbox"]);
        let started = Instant::now();
        while started.elapsed() < Duration::from_millis(300) {
            live.step();
        }
        assert_eq!(live.history, 1, "one reading at a time");
        bench.google.order(json!({"do": "release"}));
        live.until("everything is here", |_| here() == 13);
        live.settle();
        assert!(live.history <= 3, "{} readings", live.history);
        let mut announced: Vec<u64> = app.events.take().into_iter().filter_map(|event| if let AppEvent::MailArrived { ids, .. } = event { Some(ids) } else { None }).flatten().collect();
        let count = announced.len();
        announced.sort_unstable();
        announced.dedup();
        assert_eq!((count, announced.len()), (11, 11), "each one is announced once");

        // IDLE listens to the Inbox alone: what happens elsewhere comes with the next look.
        live.history = 0;
        bench.google.order(json!({"do": "relabel", "email": account.email, "subject": "Archiviato", "add": ["STARRED"]}));
        live.settle();
        assert_eq!(live.history, 0);
        app.sync(&account);
        assert!(app.email(&account, "Archiviato").starred);

        assert!(!live.imap.iter().any(|line| [" FETCH", " SEARCH", " STORE ", " COPY ", " MOVE ", " APPEND "].iter().any(|command| line.contains(command))), "{:?}", live.imap);
        assert!(bench.state()["problems"].as_array().unwrap().is_empty());
    });
}
