//! The Gmail API as Qamille uses it: sign-in and permissions (G04), refused tokens and revocations (G05), quotas,
//! batches, pauses and bytes (G06). The other side is the Google of the tests, a program of its own that charges the same
//! units; its clock and Qamille's are moved together, so no test waits for a minute to pass.
#[path = "support/google.rs"]
mod google;

use google::Google;
use qamille::{
    application::{AppError, AppResult, ports::{MailGateway, OutgoingMessage, RemoteAction, SyncRequest}},
    domain::outbox::RemoteDraft,
    infrastructure::{
        gateways::GmailGateway,
        gmail_downloads::Budget,
        mail,
        provider_registry::ProviderRegistry,
        providers::gmail::api::{Call, Clock, GmailApi, Method},
    },
    model::{Account, Draft},
    oauth,
};
use serde_json::{Value, json};
use std::{
    path::PathBuf,
    process::Command,
    sync::{
        Arc, Mutex, MutexGuard, OnceLock, PoisonError,
        atomic::{AtomicBool, AtomicI64, AtomicU32, Ordering},
    },
    time::Duration,
};

const LABELS: &str = "/labels";
/// In a process of its own, whose log another test reads.
const ALONE: &str = "QAMILLE_GMAIL_API_ALONE";

/// How far the clocks have been moved.
static AHEAD: AtomicI64 = AtomicI64::new(0);

fn google() -> &'static Google {
    static GOOGLE: OnceLock<Google> = OnceLock::new();
    GOOGLE.get_or_init(|| {
        let google = Google::start(&[]);
        oauth::use_test_google(&format!("http://127.0.0.1:{}", google.port("https")));
        google
    })
}

/// Waiting moves both clocks, and is remembered.
struct Hands {
    waited: AtomicI64,
}
impl Clock for Hands {
    fn now(&self) -> i64 {
        chrono::Utc::now().timestamp_millis() + AHEAD.load(Ordering::SeqCst)
    }
    fn wait(&self, until: i64, cancelled: &dyn Fn() -> bool) {
        let wait = until - self.now();
        if wait > 0 && !cancelled() {
            google().order(json!({"do": "advance", "ms": wait}));
            AHEAD.fetch_add(wait, Ordering::SeqCst);
            self.waited.fetch_add(wait, Ordering::SeqCst);
        }
    }
}

/// One test at a time, with an empty data folder: the folder and the Google are of the whole process.
struct Bench {
    root: PathBuf,
    clock: Arc<Hands>,
    /// Requests nobody waits for are never cancelled here.
    going: AtomicBool,
    _turn: MutexGuard<'static, ()>,
}
impl Bench {
    fn new() -> Self {
        static TURN: Mutex<()> = Mutex::new(());
        let turn = TURN.lock().unwrap_or_else(PoisonError::into_inner);
        let root = std::env::temp_dir().join(format!("qamille-gmail-api-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        std::fs::create_dir_all(&root).unwrap();
        unsafe { std::env::set_var("QAMILLE_DATA", &root) };
        let bench = Self { root, clock: Arc::new(Hands { waited: AtomicI64::new(0) }), going: AtomicBool::new(false), _turn: turn };
        google().order(json!({"do": "mail", "open": true}));
        bench.state();
        bench
    }
    /// A person who signed in with Google and gave `scopes`, in a Google project of their own.
    fn person(&self, name: &str, scopes: &[&str]) -> Account {
        static PROJECTS: AtomicU32 = AtomicU32::new(200);
        self.person_in(PROJECTS.fetch_add(1, Ordering::SeqCst), name, scopes)
    }
    fn person_in(&self, project: u32, name: &str, scopes: &[&str]) -> Account {
        static PEOPLE: AtomicU32 = AtomicU32::new(1);
        let id = PEOPLE.fetch_add(1, Ordering::SeqCst);
        let (email, client) = (format!("{name}{id}@example.invalid"), format!("{project}-test.apps.googleusercontent.com"));
        google().order(json!({"do": "person", "email": email, "name": name}));
        google().order(json!({"do": "client", "id": client, "secret": "", "project": project.to_string()}));
        let scopes: Vec<String> = scopes.iter().map(|scope| if *scope == "mail" { "https://mail.google.com/".into() } else { format!("https://www.googleapis.com/auth/gmail.{scope}") }).collect();
        let grant = google().order(json!({"do": "grant", "email": email, "scopes": scopes, "client": client}));
        let mut account = mail::oauth_account(id, &email, &client, grant["refresh_token"].as_str().unwrap(), [0; 3]);
        // Where IMAP and SMTP would answer, if something still went there.
        (account.imap_host, account.imap_port) = ("127.0.0.1".into(), google().port("imap"));
        (account.smtp_host, account.smtp_port) = ("127.0.0.1".into(), google().port("smtp"));
        account
    }
    /// A client as a process of Qamille has it. Two of them share only the data folder.
    fn api(&self) -> GmailApi {
        GmailApi::for_test(&self.root, self.clock.clone())
    }
    /// The adapters of Qamille, with `moved` on the Gmail API.
    fn mail(&self, moved: &[&Account]) -> ProviderRegistry {
        let addresses: Vec<&str> = moved.iter().map(|account| account.email.as_str()).collect();
        let mut mail = ProviderRegistry::new();
        mail.register("gmail", Arc::new(GmailGateway::over_api(self.root.join("attachments"), self.api(), &addresses))).unwrap();
        mail
    }
    fn background<'a>(&'a self, account: &'a Account) -> Call<'a> {
        Call::background(account, &self.going)
    }
    /// What the Google of the tests has seen since the last time.
    fn state(&self) -> Value {
        google().order(json!({"do": "state"}))
    }
    fn requests(&self) -> Vec<Value> {
        self.state()["requests"].as_array().unwrap().clone()
    }
    fn waited(&self) -> i64 {
        self.clock.waited.swap(0, Ordering::SeqCst)
    }
    fn fail(&self, account: &Account, method: &str, mut how: Value) {
        how["do"] = "fail".into();
        how["email"] = account.email.as_str().into();
        how["method"] = method.into();
        google().order(how);
    }
    /// The identifiers of `count` messages.
    fn archive(&self, account: &Account, count: usize) -> Vec<String> {
        google().order(json!({"do": "archive", "email": account.email, "count": count}));
        let mut ids = Vec::new();
        let mut page = String::new();
        loop {
            let list = self.api().read(&Call::long(account), Method::Messages, &format!("/messages?maxResults=500&includeSpamTrash=true{page}")).unwrap();
            ids.extend(list["messages"].as_array().unwrap().iter().map(|message| message["id"].as_str().unwrap().to_owned()));
            match list["nextPageToken"].as_str() {
                Some(next) => page = format!("&pageToken={next}"),
                None => break,
            }
        }
        assert_eq!(ids.len(), count);
        self.requests();
        ids
    }
}
impl Drop for Bench {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.root);
    }
}

fn read(api: &GmailApi, account: &Account) -> AppResult<Value> {
    api.read(&Call::interactive(account), Method::Labels, LABELS)
}
fn code<T>(result: AppResult<T>) -> &'static str {
    result.err().map_or("", |error| error.code)
}
fn named(requests: &[Value], method: &str) -> usize {
    requests.iter().filter(|request| request["method"] == method).count()
}
/// The sizes of the batches, in the order they came.
fn batches(requests: &[Value]) -> Vec<usize> {
    let mut sizes = Vec::new();
    let mut at = 0;
    while at < requests.len() {
        let size = requests[at]["batch"].as_u64().unwrap() as usize;
        sizes.push(size);
        at += size;
    }
    sizes
}
fn message(to: &str) -> OutgoingMessage {
    OutgoingMessage {
        from_alias: None,
        message_id: None,
        to: vec![to.into()],
        cc: vec![],
        bcc: vec![],
        subject: "Preventivo".into(),
        plain: "Buongiorno".into(),
        html: None,
        in_reply_to: None,
        references: vec![],
        attachments: vec![],
    }
}
fn draft(account: &Account) -> RemoteDraft {
    RemoteDraft {
        id: String::new(),
        revision: String::new(),
        raw: String::new(),
        thread_id: None,
        attachment_lease: None,
        draft: Draft { account_id: account.id, to: "bruno@example.invalid".into(), subject: "Preventivo".into(), body: "Buongiorno".into(), cloud_sync_key: "bozza-1".into(), ..Default::default() },
    }
}

// G04

#[test]
fn a_mailbox_with_gmail_modify_alone_works_with_imap_and_smtp_closed() {
    let bench = Bench::new();
    let account = bench.person("alba", &["modify"]);
    google().order(json!({"do": "mail", "open": false}));
    let before = bench.state()["connections"].clone();
    let mail = bench.mail(&[&account]);

    mail.check_login(&account).unwrap();
    let can = mail.capabilities(&account);
    assert_eq!((can.provider_id.as_str(), can.remote_drafts, can.labels), ("gmail", true, true));
    assert!(!can.sync && !can.send && !can.remote_actions && !can.remote_search && !can.history, "what it cannot do yet it does not promise");

    mail.manage_label(&account, "create", "Fatture", None).unwrap();
    mail.manage_label(&account, "rename", "Fatture", Some("Ricevute")).unwrap();
    assert!(mail.list_labels(&account).unwrap().to_string().contains("Ricevute"));
    google().order(json!({"do": "alias", "email": account.email, "sendAsEmail": "studio@example.invalid", "displayName": "Studio", "verificationStatus": "accepted"}));
    assert_eq!(mail.list_sender_aliases(&account).unwrap()[0].email, "studio@example.invalid");

    let saved = mail.save_remote_draft(&account, &draft(&account)).unwrap();
    let again = mail.save_remote_draft(&account, &saved).unwrap();
    assert_eq!(code(mail.save_remote_draft(&account, &saved)), "cloud_save_not_started", "the draft has changed on Gmail");
    let listed = mail.list_remote_drafts(&account).unwrap();
    assert_eq!((listed.len(), listed[0].draft.subject.as_str()), (1, "Preventivo"));
    mail.send_remote_draft(&account, "Alba", message("bruno@example.invalid"), &again.id, &again.revision).unwrap();
    assert!(mail.list_remote_drafts(&account).unwrap().is_empty());

    // What is not there yet is refused, and does not go by IMAP or SMTP.
    let known = Default::default();
    assert_eq!(code(mail.sync_with_policy(&account, &SyncRequest { max_bytes: None, known: &known })), "unsupported_capability");
    assert_eq!(code(mail.apply(&account, 1, RemoteAction::Archive)), "unsupported_capability");
    assert_eq!(code(mail.send(&account, "Alba", message("bruno@example.invalid"))), "unsupported_capability");

    let state = bench.state();
    assert_eq!(state["connections"], before, "neither IMAP nor SMTP was tried");
    assert_eq!(state["problems"], json!([]));
    assert_eq!(state["outbox"].as_array().unwrap().iter().filter(|sent| sent["from"] == account.email.as_str()).map(|sent| sent["via"].clone()).collect::<Vec<_>>(), ["api"]);
}

#[test]
fn a_sign_in_that_is_not_enough_says_what_is_missing() {
    let bench = Bench::new();
    let headers_only = bench.person("alba", &["metadata"]);
    let reader = bench.person("bruno", &["readonly"]);
    let mail = bench.mail(&[&headers_only, &reader]);
    for account in [&headers_only, &reader] {
        assert_eq!(code(mail.check_login(account)), "gmail_permission_missing");
    }
    assert_eq!(code(mail.list_remote_drafts(&headers_only)), "gmail_permission_missing");
    assert_eq!(code(mail.save_remote_draft(&reader, &draft(&reader))), "cloud_save_not_started");
    assert!(bench.requests().is_empty(), "nothing is asked that the permission does not cover");

    let off = bench.person_in(900, "carla", &["modify"]);
    google().order(json!({"do": "disable", "project": "900"}));
    assert_eq!(code(bench.mail(&[&off]).check_login(&off)), "gmail_api_disabled");
    assert_eq!(bench.requests().len(), 1, "asking again would not help");

    let swapped = bench.person("dario", &["modify"]);
    google().order(json!({"do": "profile", "email": swapped.email, "shown": "altra@example.invalid"}));
    assert_eq!(code(bench.mail(&[&swapped]).check_login(&swapped)), "gmail_account_mismatch");
}

#[test]
fn only_the_mailboxes_that_moved_change_their_way() {
    let bench = Bench::new();
    let moved = bench.person("alba", &["mail"]);
    let stays = bench.person("bruno", &["mail"]);
    let mail = bench.mail(&[&moved]);
    assert!(!mail.capabilities(&moved).sync);
    // The same address with an app password has IMAP and SMTP only.
    let password = Account { oauth_client_id: String::new(), ..moved.clone() };
    for account in [&stays, &password] {
        let can = mail.capabilities(account);
        assert!(can.sync && can.send && can.history && can.remote_actions, "{}", account.email);
    }
    assert!(ProviderRegistry::initial(bench.root.clone()).capabilities(&moved).sync, "in Qamille itself nobody has moved");
}

// G05

#[test]
fn a_token_that_ran_out_is_renewed_once_for_everybody_who_waits() {
    let bench = Bench::new();
    let account = bench.person("alba", &["modify"]);
    let api = bench.api();
    read(&api, &account).unwrap();
    let renewals = bench.state()["renewals"].as_u64().unwrap();
    google().order(json!({"do": "expire", "email": account.email}));
    std::thread::scope(|scope| {
        for _ in 0..8 {
            scope.spawn(|| read(&api, &account).unwrap());
        }
    });
    let state = bench.state();
    assert_eq!(state["renewals"].as_u64().unwrap(), renewals + 1);
    let refused = state["requests"].as_array().unwrap().len();
    assert_eq!(refused, 8, "every one was asked again with the new token");
}

#[test]
fn a_new_token_refused_too_stops_that_mailbox_and_no_other() {
    let bench = Bench::new();
    let (account, other) = (bench.person("alba", &["modify"]), bench.person("bruno", &["modify"]));
    let mail = bench.mail(&[&account, &other]);
    mail.list_labels(&account).unwrap();
    let renewals = bench.state()["renewals"].as_u64().unwrap();
    bench.fail(&account, "labels.list", json!({"error": "unauthorized", "times": 2}));
    assert_eq!(code(mail.list_labels(&account)), "sign_in_expired");
    let state = bench.state();
    assert_eq!((state["requests"].as_array().unwrap().len(), state["renewals"].as_u64().unwrap()), (2, renewals + 1));
    assert_eq!(code(mail.list_labels(&account)), "sign_in_expired");
    assert!(bench.requests().is_empty(), "it waits for the person");
    mail.list_labels(&other).unwrap();
    // By hand it is tried at once, and the mailbox goes on.
    mail.check_login(&account).unwrap();
    mail.list_labels(&account).unwrap();
}

#[test]
fn a_domain_that_says_no_is_not_asked_again() {
    let bench = Bench::new();
    let account = bench.person("alba", &["modify"]);
    bench.fail(&account, "labels.list", json!({"error": "policy"}));
    assert_eq!(code(read(&bench.api(), &account)), "gmail_domain_policy");
    assert_eq!(bench.requests().len(), 1);
}

#[test]
fn what_arrives_after_a_revocation_is_thrown_away() {
    let bench = Bench::new();
    let account = bench.person("alba", &["modify"]);
    let api = bench.api();
    read(&api, &account).unwrap();
    bench.fail(&account, "labels.list", json!({"hold": true}));
    std::thread::scope(|scope| {
        let late = scope.spawn(|| read(&api, &account));
        while bench.state()["held"] != 1 {
            std::thread::sleep(Duration::from_millis(5));
        }
        google().order(json!({"do": "revoke", "email": account.email}));
        assert_eq!(code(api.read(&Call::interactive(&account), Method::Profile, "/profile")), "sign_in_expired");
        // The answer was good when it left Google.
        google().order(json!({"do": "release"}));
        assert_eq!(code(late.join().unwrap()), "sign_in_expired");
    });
}

#[test]
fn the_log_names_no_mailbox_and_no_token() {
    let output = Command::new(std::env::current_exe().unwrap()).args(["--exact", "refused_in_every_way", "--nocapture"]).env(ALONE, "1").output().unwrap();
    let log = format!("{}\n{}", String::from_utf8_lossy(&output.stdout), String::from_utf8_lossy(&output.stderr));
    assert!(output.status.success() && log.contains("1 passed"), "{log}");
    for class in ["token", "domain_policy", "mailbox_limit", "project_limit", "passing"] {
        assert!(log.contains(&format!("Gmail API labels.list: {class} after ")), "{class} is not in the log: {log}");
    }
    for secret in ["ya29", "1//", "Bearer", "example.invalid", "googleusercontent", "http://"] {
        assert!(!log.contains(secret), "{secret} is in the log: {log}");
    }
}

/// Run by the test above, in a process of its own.
#[test]
fn refused_in_every_way() {
    if std::env::var_os(ALONE).is_none() {
        return;
    }
    let bench = Bench::new();
    for error in ["unauthorized", "policy", "userQuota", "projectQuota", "unavailable"] {
        let account = bench.person("alba", &["modify"]);
        bench.fail(&account, "labels.list", json!({"error": error, "times": 9}));
        let error = read(&bench.api(), &account).unwrap_err();
        assert!(!format!("{error:?}").contains(&account.email));
    }
}

// G06

const NAMES: [&str; 3] = ["From", "Subject", "Date"];

#[test]
fn twenty_five_headers_travel_together_for_five_hundred_units() {
    let bench = Bench::new();
    let account = bench.person("alba", &["modify"]);
    let mut ids = bench.archive(&account, 24);
    ids.insert(7, "abc".into());
    let found = bench.api().headers(&bench.background(&account), &ids, &NAMES).unwrap();
    let requests = bench.requests();
    assert_eq!(batches(&requests), [25]);
    assert_eq!(requests.iter().map(|request| request["units"].as_u64().unwrap()).sum::<u64>(), 500);
    assert!(requests.iter().all(|request| request["format"] == "metadata"));
    for (index, (id, message)) in ids.iter().zip(&found).enumerate() {
        match message {
            Some(message) => assert_eq!((message["id"].as_str(), message["payload"]["headers"].as_array().unwrap().len()), (Some(id.as_str()), 3)),
            None => assert_eq!(index, 7, "only the one that is not on Gmail is missing"),
        }
    }
    assert_eq!(found.iter().filter(|message| message.is_none()).count(), 1);
}

#[test]
fn a_limit_shrinks_the_batch_and_every_message_still_comes() {
    let bench = Bench::new();
    let account = bench.person("alba", &["modify"]);
    let ids = bench.archive(&account, 100);
    bench.fail(&account, "messages.get", json!({"error": "userQuota"}));
    let found = bench.api().headers(&bench.background(&account), &ids, &NAMES).unwrap();
    assert!(ids.iter().zip(&found).all(|(id, message)| message.as_ref().is_some_and(|message| message["id"] == id.as_str())));
    let requests = bench.requests();
    // One part came back: 24 are good and are not asked again.
    assert_eq!(requests.len(), 101);
    assert_eq!(batches(&requests), [25, 12, 12, 12, 12, 15, 13]);
    assert!((1000..3000).contains(&bench.waited()));
}

#[test]
fn a_batch_refused_whole_or_cut_short_is_taken_up_again() {
    let bench = Bench::new();
    let account = bench.person("alba", &["modify"]);
    let ids = bench.archive(&account, 60);
    let api = bench.api();
    let whole = |how: Value| {
        bench.fail(&account, "batch", how);
        let found = api.headers(&bench.background(&account), &ids[..25], &NAMES).unwrap();
        assert!(found.iter().all(Option::is_some));
        (batches(&bench.requests()), bench.waited())
    };
    let (sizes, waited) = whole(json!({"error": "unavailable", "retryAfter": 20}));
    assert_eq!(sizes, [25], "nothing was read the first time");
    assert!((19_000..23_000).contains(&waited), "{waited}");
    let (sizes, waited) = whole(json!({"error": "tooMany", "retryAfter": 40}));
    assert_eq!(sizes, [12, 12, 1]);
    assert!((39_000..42_000).contains(&waited), "{waited}");

    bench.fail(&account, "messages.get", json!({"lost": true, "times": 3}));
    bench.fail(&account, "messages.get", json!({"error": "unavailable", "times": 2}));
    let found = api.headers(&bench.background(&account), &ids, &NAMES).unwrap();
    assert!(found.iter().all(Option::is_some));
    assert_eq!(bench.requests().len(), 65);
}

#[test]
fn a_pause_outlives_a_restart_and_only_touches_who_it_is_for() {
    let bench = Bench::new();
    let (account, colleague) = (bench.person_in(700, "alba", &["modify"]), bench.person_in(700, "bruno", &["modify"]));
    let stranger = bench.person("carla", &["modify"]);
    for account in [&account, &colleague, &stranger] {
        read(&bench.api(), account).unwrap();
    }
    bench.requests();

    bench.fail(&account, "labels.list", json!({"error": "tooMany", "retryAfter": 40}));
    let error = read(&bench.api(), &account).unwrap_err();
    assert_eq!((error.code, error.message.as_str()), ("gmail_api_paused", "Gmail limits the requests for this mailbox. Qamille can ask again in 1 min."));
    // Qamille started again.
    assert_eq!(code(read(&bench.api(), &account)), "gmail_api_paused");
    assert_eq!(bench.requests().len(), 1, "a pause of Google's is kept also for who asks by hand");
    read(&bench.api(), &colleague).unwrap();
    // Work that can wait does.
    bench.api().read(&bench.background(&account), Method::Labels, LABELS).unwrap();
    assert!((35_000..41_000).contains(&bench.waited()));

    let until = bench.clock.now() + 600_000;
    bench.fail(&account, "labels.list", json!({"error": "tooMany", "until": until}));
    assert!(read(&bench.api(), &account).unwrap_err().message.contains("in 10 min"), "the time is in Google's sentence");

    bench.fail(&colleague, "labels.list", json!({"error": "daily"}));
    bench.requests();
    for account in [&colleague, &account] {
        let error = read(&bench.api(), account).unwrap_err();
        assert!(error.message.contains("every mailbox of this Google project"), "{error}");
    }
    assert_eq!(bench.requests().len(), 1);
    read(&bench.api(), &stranger).unwrap();
}

#[test]
fn two_processes_count_together_and_stay_within_the_quota() {
    let bench = Bench::new();
    let account = bench.person("alba", &["modify"]);
    let ids = bench.archive(&account, 200);
    std::thread::scope(|scope| {
        for _ in 0..2 {
            scope.spawn(|| assert!(bench.api().headers(&bench.background(&account), &ids, &NAMES).unwrap().iter().all(Option::is_some)));
        }
    });
    let requests = bench.requests();
    assert_eq!(requests.len(), 400);
    assert!(requests.iter().all(|request| request["status"] == 200), "Google never had to refuse");
    for first in &requests {
        let from = first["at"].as_i64().unwrap();
        let minute: u64 = requests.iter().filter(|request| (from..from + 60_000).contains(&request["at"].as_i64().unwrap())).map(|request| request["units"].as_u64().unwrap()).sum();
        // One batch may have been on its way while the other process moved the clock.
        assert!(minute <= 3000 + 500, "{minute} units in a minute: half of the quota is for who opens a message");
    }
    assert!(bench.waited() >= 60_000);
    read(&bench.api(), &account).unwrap();
    assert_eq!(bench.waited(), 0, "a person does not wait for the background");
}

#[test]
fn a_write_is_asked_once_whatever_the_answer() {
    let bench = Bench::new();
    let account = bench.person("alba", &["modify"]);
    let mail = bench.mail(&[&account]);
    bench.fail(&account, "drafts.create", json!({"error": "unavailable"}));
    let error = mail.save_remote_draft(&account, &draft(&account)).unwrap_err();
    assert!(error.code == "external" && error.message.starts_with("Gmail draft create failed; synchronize before retrying"), "{error:?}");
    assert_eq!(named(&bench.requests(), "drafts.create"), 1);

    // Accepted, and the answer lost.
    let saved = mail.save_remote_draft(&account, &draft(&account)).unwrap();
    bench.fail(&account, "drafts.send", json!({"lost": true}));
    let error = mail.send_remote_draft(&account, "Alba", message("bruno@example.invalid"), &saved.id, &saved.revision).unwrap_err();
    assert!(error.code == "external" && error.message.starts_with("Cloud delivery result is uncertain"), "{error:?}");
    let state = bench.state();
    assert_eq!(named(state["requests"].as_array().unwrap(), "drafts.send"), 1);
    assert_eq!(state["outbox"].as_array().unwrap().iter().filter(|sent| sent["from"] == account.email.as_str()).count(), 1);

    // Who has sent too much still reads, and the next message does not leave.
    let saved = mail.save_remote_draft(&account, &draft(&account)).unwrap();
    bench.fail(&account, "drafts.send", json!({"error": "sending", "until": bench.clock.now() + 3_600_000}));
    assert_eq!(code(mail.send_remote_draft(&account, "Alba", message("bruno@example.invalid"), &saved.id, &saved.revision)), "external");
    let saved = mail.save_remote_draft(&account, &draft(&account)).unwrap();
    bench.requests();
    let AppError { code, message } = mail.send_remote_draft(&account, "Alba", message("bruno@example.invalid"), &saved.id, &saved.revision).unwrap_err();
    assert_eq!((code, message.as_str()), ("delivery_not_started", "Gmail limits what this mailbox can send. Qamille can ask again in 60 min."));
    let requests = bench.requests();
    assert_eq!((named(&requests, "drafts.update"), named(&requests, "drafts.send")), (0, 0), "the draft stays as it was");
}

#[test]
fn the_bytes_of_the_api_and_of_imap_have_an_allowance_each() {
    let bench = Bench::new();
    let account = bench.person("alba", &["modify"]);
    let api = bench.api();
    read(&api, &account).unwrap();
    api.read(&bench.background(&account), Method::Labels, LABELS).unwrap();
    let ledger = rusqlite::Connection::open(bench.root.join("gmail-api.sqlite3")).unwrap();
    let bytes: i64 = ledger.query_row("SELECT SUM(bytes) FROM downloads", [], |row| row.get(0)).unwrap();
    let shown: u64 = bench.requests().iter().map(|request| request["bytes"].as_u64().unwrap()).sum();
    assert!(bytes as u64 > shown, "{bytes} bytes counted: the answers alone are {shown}, and their headers count too");
    assert!(!bench.root.join("gmail-downloads.sqlite3").exists(), "IMAP has spent nothing");

    ledger.execute("UPDATE downloads SET bytes = 2000000000", []).unwrap();
    let error = api.read(&bench.background(&account), Method::Labels, LABELS).unwrap_err();
    assert_eq!((error.code, error.message.as_str()), ("gmail_api_paused", "Gmail background downloads are paused for the daily limit. They will resume automatically."));
    assert!(bench.requests().is_empty());
    read(&api, &account).unwrap();
    Budget::for_test(&bench.root, &account.email, 1000, chrono::Utc::now().timestamp()).reserve(1000).unwrap();

    // Without the count, what nobody asked for stops.
    let blind = GmailApi::for_test(&bench.root.join("missing"), bench.clock.clone());
    assert_eq!(code(blind.read(&bench.background(&account), Method::Labels, LABELS)), "gmail_api_paused");
    read(&blind, &account).unwrap();
}

#[test]
fn work_that_is_cancelled_stops_before_the_next_request() {
    let bench = Bench::new();
    let account = bench.person("alba", &["modify"]);
    bench.going.store(true, Ordering::SeqCst);
    assert_eq!(code(bench.api().read(&bench.background(&account), Method::Labels, LABELS)), "cancelled");
    assert!(bench.requests().is_empty());
}
