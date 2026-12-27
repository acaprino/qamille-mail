//! A mailbox that lives on the Gmail API alone, with IMAP and SMTP closed: Qamille's own services on a real archive,
//! beside the Google of the tests. Every message is made up, and the clocks of the two sides move together. A second
//! `App` on the same bench is Qamille started again.
#[path = "../support/gmail.rs"]
mod gmail;
/// What is in the list and how it follows the mailbox: G07–G11.
mod list;

use gmail::{Bench, Hands, google};
use qamille::{
    application::{AppResult, ServiceContext, drafts::DraftService, events::AppEvent, mail::MailService, message_rules::RuleService, ports::*, undo::UndoService},
    domain::remote_sync::Transport,
    infrastructure::{fake_compute::FakeCompute, providers::gmail::api, sqlite_store::SqliteStoreRepository},
    model::{Account, Attachment, Email, Store},
};
use serde_json::{Value, json};
use std::{
    collections::HashMap,
    sync::{Arc, Mutex},
    time::{Duration, Instant},
};

/// What a process of Qamille builds at its start.
struct App {
    context: Arc<ServiceContext>,
    mail: MailService,
    rules: RuleService,
    events: Arc<Recorder>,
}
impl App {
    fn new(bench: &Bench, accounts: &[&Account]) -> Self {
        let events = Arc::new(Recorder::default());
        let context = Arc::new(ServiceContext {
            compute: Arc::new(FakeCompute::default()),
            events: events.clone(),
            repository: Arc::new(SqliteStoreRepository::open(bench.root.join("store.sqlite")).unwrap()),
            mail: Arc::new(bench.mail()),
            secrets: Arc::new(Secrets(accounts.iter().map(|account| (account.credential_key(), account.password.clone())).collect())),
            clock: Arc::new(Seconds(bench.clock.clone())),
            attachments: Arc::new(Files),
        });
        let mail = MailService::new(context.clone());
        let undo = UndoService::new(context.clone(), mail.clone(), DraftService::new(context.clone()));
        undo.run_rules();
        undo.recover_interrupted().unwrap();
        let app = Self { rules: RuleService::new(context.clone(), undo), context, mail, events };
        app.change(|store| {
            store.settings.auto_tag = false;
            store.settings.auto_classify = false;
            for account in accounts {
                if store.account(account.id).is_none() {
                    store.accounts.push(Account { password: String::new(), ..Account::clone(account) });
                }
            }
        });
        app
    }
    fn change<T>(&self, change: impl FnOnce(&mut Store) -> T) -> T {
        self.context.update(|store| Ok(change(store))).unwrap()
    }
    /// The same account from now on over the API, as the passage of a mailbox leaves it.
    fn over_api(&self, account: &Account) {
        self.change(|store| store.accounts.iter_mut().find(|own| own.id == account.id).unwrap().remote.transport = Transport::Identities);
    }
    /// How many messages came.
    fn sync(&self, account: &Account) -> usize {
        let report = self.mail.sync_account(account.id).unwrap();
        assert!(report.errors.is_empty(), "{:?}", report.errors);
        report.added
    }
    /// The work behind the looks, to its end: when the quota of this minute is spent, the next one comes.
    fn finish(&self, bench: &Bench, account: &Account) {
        for _ in 0..60 {
            while self.mail.backfill(account.id).unwrap() {
                let history = self.account(account).history;
                assert!(history.complete || history.fetched < history.total, "whole before its time: {history:?}");
            }
            if self.account(account).remote.inventory.complete {
                return;
            }
            bench.pass(61_000);
            self.sync(account);
        }
        panic!("the inventory has no end: {:?}", self.account(account).remote.inventory);
    }
    fn account(&self, account: &Account) -> Account {
        self.context.read().unwrap().account(account.id).unwrap().clone()
    }
    fn rows(&self, account: &Account) -> Vec<Email> {
        self.context.read().unwrap().emails.iter().filter(|email| email.account_id == account.id).cloned().collect()
    }
    fn named(&self, account: &Account, subject: &str) -> Vec<Email> {
        self.rows(account).into_iter().filter(|email| email.subject == subject).collect()
    }
    /// The one row of `subject`.
    fn row(&self, account: &Account, subject: &str) -> Email {
        let mut found = self.named(account, subject);
        assert_eq!(found.len(), 1, "«{subject}»");
        found.remove(0)
    }
    /// The subjects the notifications named since the last time.
    fn announced(&self) -> Vec<String> {
        let events = self.events.take();
        let store = self.context.read().unwrap();
        let ids = events.into_iter().filter_map(|event| if let AppEvent::MailArrived { ids, .. } = event { Some(ids) } else { None }).flatten();
        ids.map(|id| store.email(id).unwrap().subject.clone()).collect()
    }
}

/// A message from outside, as Gmail has it: the answer has its `id` and its `thread`.
fn arrive(account: &Account, subject: &str, mut how: Value) -> Value {
    how["do"] = "arrive".into();
    how["email"] = account.email.as_str().into();
    how["subject"] = subject.into();
    google().order(how)
}
/// What the person does in Gmail itself.
fn relabel(account: &Account, subject: &str, add: &[&str], remove: &[&str]) {
    google().order(json!({"do": "relabel", "email": account.email, "subject": subject, "add": add, "remove": remove}));
}
fn hex(text: &Value) -> u64 {
    u64::from_str_radix(text.as_str().unwrap(), 16).unwrap()
}
fn count(requests: &[Value], method: &str) -> usize {
    requests.iter().filter(|request| request["method"] == method).count()
}
/// Nothing but lists, headers and what changed.
fn only_lists(requests: &[Value]) {
    for request in requests {
        assert!(request["write"] == false && ["", "metadata"].contains(&request["format"].as_str().unwrap()), "{request}");
        assert_ne!(request["method"], "messages.attachments.get");
    }
}
fn until(what: &str, done: impl Fn() -> bool) {
    let started = Instant::now();
    while !done() {
        assert!(started.elapsed() < Duration::from_secs(20), "{what}");
        std::thread::sleep(Duration::from_millis(5));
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
/// The clock of the bench.
struct Seconds(Arc<Hands>);
impl Clock for Seconds {
    fn now(&self) -> i64 {
        self.now_ms() / 1000
    }
    fn now_ms(&self) -> i64 {
        api::Clock::now(&*self.0)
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
