//! A person's Gmail, the client that reads it and their two clocks: one test at a time, on made-up mail.
#![allow(dead_code)]
#[path = "alone.rs"]
pub mod process;
#[path = "google.rs"]
mod server;

use qamille::{
    domain::remote_sync::Transport,
    infrastructure::{
        gateways::GmailGateway,
        mail,
        pec::PecGateway,
        provider_registry::ProviderRegistry,
        providers::gmail::api::{Call, Clock, GmailApi, Method},
    },
    model::Account,
    oauth,
};
use serde_json::{Value, json};
use server::Google;
use std::{
    path::PathBuf,
    sync::{
        Arc, Mutex, MutexGuard, OnceLock, PoisonError,
        atomic::{AtomicBool, AtomicI64, AtomicU32, Ordering},
    },
};

const PASSWORD: &str = "abcdefghijklmnop";
static PEOPLE: AtomicU32 = AtomicU32::new(1);
/// How far the clocks have been moved.
static AHEAD: AtomicI64 = AtomicI64::new(0);

/// In clear, where IMAP and SMTP are only counted; with TLS in a test that runs alone, where they answer too.
pub fn google() -> &'static Google {
    static GOOGLE: OnceLock<Google> = OnceLock::new();
    GOOGLE.get_or_init(|| {
        let secure = process::certificate().map(|files| files.map(|file| file.to_str().unwrap().to_owned()));
        let google = match &secure {
            Some([key, certificate]) => Google::start(&["--key", key, "--cert", certificate]),
            None => Google::start(&[]),
        };
        let base = if secure.is_some() { "https://localhost" } else { "http://127.0.0.1" };
        oauth::use_test_google(&format!("{base}:{}", google.port("https")));
        google
    })
}

/// Waiting moves both clocks, and is remembered.
pub struct Hands {
    pub waited: AtomicI64,
    fixed: OnceLock<i64>,
}
impl Clock for Hands {
    fn now(&self) -> i64 {
        self.fixed.get().copied().unwrap_or_else(|| chrono::Utc::now().timestamp_millis()) + AHEAD.load(Ordering::SeqCst)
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
pub struct Bench {
    pub root: PathBuf,
    pub clock: Arc<Hands>,
    /// Requests nobody waits for are never cancelled here.
    pub going: AtomicBool,
    _turn: MutexGuard<'static, ()>,
}
impl Bench {
    pub fn new() -> Self {
        static TURN: Mutex<()> = Mutex::new(());
        let turn = TURN.lock().unwrap_or_else(PoisonError::into_inner);
        let root = std::env::temp_dir().join(format!("qamille-gmail-api-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        std::fs::create_dir_all(&root).unwrap();
        unsafe { std::env::set_var("QAMILLE_DATA", &root) };
        let bench = Self { root, clock: Arc::new(Hands { waited: AtomicI64::new(0), fixed: OnceLock::new() }), going: AtomicBool::new(false), _turn: turn };
        google().order(json!({"do": "mail", "open": true}));
        google().order(json!({"do": "limits", "history": 500, "repeated": 0, "included": 0, "ownIds": false, "late": false}));
        bench.state();
        bench
    }
    /// A person who signed in with Google and gave `scopes`, in a Google project of their own.
    pub fn person(&self, name: &str, scopes: &[&str]) -> Account {
        static PROJECTS: AtomicU32 = AtomicU32::new(200);
        self.person_in(PROJECTS.fetch_add(1, Ordering::SeqCst), name, scopes)
    }
    pub fn person_in(&self, project: u32, name: &str, scopes: &[&str]) -> Account {
        let id = PEOPLE.fetch_add(1, Ordering::SeqCst);
        let (email, client) = (format!("{name}{id}@example.invalid"), format!("{project}-test.apps.googleusercontent.com"));
        google().order(json!({"do": "person", "email": email, "name": name}));
        google().order(json!({"do": "client", "id": client, "secret": "", "project": project.to_string()}));
        let scopes: Vec<String> = scopes.iter().map(|scope| if *scope == "mail" { "https://mail.google.com/".into() } else { format!("https://www.googleapis.com/auth/gmail.{scope}") }).collect();
        let grant = google().order(json!({"do": "grant", "email": email, "scopes": scopes, "client": client}));
        let account = mail::oauth_account(id, &email, &client, grant["refresh_token"].as_str().unwrap(), [0; 3]);
        Self::here(account)
    }
    /// A person who signs in with a password: that of an app of Google's, or that of a certified mailbox.
    pub fn with_password(&self, name: &str, certified: bool) -> Account {
        let id = PEOPLE.fetch_add(1, Ordering::SeqCst);
        let email = format!("{name}{id}@example.invalid");
        google().order(json!({"do": "person", "email": email, "name": name, "password": PASSWORD, "certified": certified}));
        let mut account = mail::gmail_account(id, "", &email, PASSWORD, [0; 3]);
        if certified {
            account.provider_id = "pec".into();
            (account.archive_folder, account.trash_folder) = Default::default();
            account.storage_policy.keep_all_offline = true;
        }
        Self::here(account)
    }
    /// Where IMAP and SMTP answer in these tests, or would answer if something still went there.
    fn here(mut account: Account) -> Account {
        (account.imap_host, account.imap_port) = ("localhost".into(), google().port("imap"));
        (account.smtp_host, account.smtp_port) = ("localhost".into(), google().port("submission"));
        account
    }
    /// A client as a process of Qamille has it. Two of them share only the data folder.
    pub fn api(&self) -> GmailApi {
        GmailApi::for_test(&self.root, self.clock.clone())
    }
    /// The adapters of Qamille.
    pub fn mail(&self) -> ProviderRegistry {
        let mut mail = ProviderRegistry::new();
        let attachments = self.root.join("attachments");
        mail.register("gmail", Arc::new(GmailGateway::for_test(attachments.clone(), self.api()))).unwrap();
        mail.register("pec", Arc::new(PecGateway::new(attachments))).unwrap();
        mail
    }
    /// Time passes for Qamille and for Google.
    pub fn pass(&self, ms: i64) {
        google().order(json!({"do": "advance", "ms": ms}));
        AHEAD.fetch_add(ms, Ordering::SeqCst);
    }
    pub fn background<'a>(&'a self, account: &'a Account) -> Call<'a> {
        Call::background(account, &self.going)
    }
    /// What the Google of the tests has seen since the last time.
    pub fn state(&self) -> Value {
        google().order(json!({"do": "state"}))
    }
    pub fn requests(&self) -> Vec<Value> {
        self.state()["requests"].as_array().unwrap().clone()
    }
    /// Only explicit advances count: work between recording a deadline and waiting must not shorten a measured delay.
    pub fn manual_time(&self) {
        self.clock.fixed.get_or_init(|| chrono::Utc::now().timestamp_millis());
    }
    pub fn waited(&self) -> i64 {
        self.clock.waited.swap(0, Ordering::SeqCst)
    }
    pub fn fail(&self, account: &Account, method: &str, mut how: Value) {
        how["do"] = "fail".into();
        how["email"] = account.email.as_str().into();
        how["method"] = method.into();
        google().order(how);
    }
    /// The identifiers of `count` messages.
    pub fn archive(&self, account: &Account, count: usize) -> Vec<String> {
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

/// The same account, that reads and changes its mail over the Gmail API alone.
pub fn over_api(mut account: Account) -> Account {
    account.remote.transport = Transport::Identities;
    account
}
