//! A mailbox over the Gmail API, with IMAP and SMTP closed except for transfers and the IMAP label test: Qamille's own services
//! on a real archive, beside the Google of the tests. Every message is made up, and the clocks of the two sides move together. A second
//! `App` on the same bench is Qamille started again.
/// What the person and the rules change: G16–G18.
mod actions;
/// Opening, searching and indexing: G13–G15.
mod content;
#[path = "../support/gmail.rs"]
mod gmail;
/// What is in the list and how it follows the mailbox: G07–G11.
mod list;
/// What leaves, and what nobody confirmed: G19–G21.
mod sending;
/// A mailbox that changes its way to Gmail, goes back or is stopped: G22–G24.
#[cfg(target_os = "linux")]
mod transfer;

use gmail::{Bench, Hands, google};
use qamille::{
    application::{AppResult, ServiceContext, drafts::DraftService, events::AppEvent, indexing::{MailIndexService, STATE_PROVIDER_PAUSED}, mail::MailService, message_rules::RuleService, ports::*, undo::UndoService},
    domain::remote_sync::Transport,
    infrastructure::{compute_factory, fake_compute::FakeCompute, gateways::{LocalAttachments, LocalSearch}, providers::gmail::api, store_migration},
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
    /// This process uses the archive.
    _guard: std::fs::File,
    context: Arc<ServiceContext>,
    mail: MailService,
    rules: RuleService,
    undo: UndoService,
    indexer: MailIndexService,
    compute: Arc<FakeCompute>,
    events: Arc<Recorder>,
}
impl App {
    fn new(bench: &Bench, accounts: &[&Account]) -> Self {
        let events = Arc::new(Recorder::default());
        let compute = Arc::new(FakeCompute::default());
        compute_factory::set_override(Some(compute.clone()));
        let providers = Arc::new(bench.mail());
        let opened = store_migration::open_workspace(&bench.root, None).unwrap();
        assert!(opened.report.activated, "{:?}", opened.report);
        let context = Arc::new(ServiceContext {
            compute: compute.clone(),
            events: events.clone(),
            repository: opened.repository,
            mail: providers.clone(),
            secrets: Arc::new(Secrets(Mutex::new(accounts.iter().map(|account| (account.credential_key(), account.password.clone())).collect()))),
            clock: Arc::new(Seconds(bench.clock.clone())),
            attachments: Arc::new(Files),
        });
        let search = Arc::new(LocalSearch::with_notices(compute.clone(), Default::default()));
        let mail = MailService::new(context.clone()).with_search_index(search.clone());
        let indexer = MailIndexService::new(context.clone(), providers, search);
        let undo = UndoService::new(context.clone(), mail.clone(), DraftService::new(context.clone()));
        undo.run_rules();
        undo.recover_interrupted().unwrap();
        let app = Self { _guard: opened.guard, rules: RuleService::new(context.clone(), undo.clone()), undo, context, mail, indexer, compute, events };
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
    /// The queue carries out what is due.
    fn carry_out(&self) {
        while self.undo.process_due().unwrap() {}
    }
    /// The person acts on a message, and the time to take it back passes.
    fn act(&self, bench: &Bench, id: u64, action: &str, value: Option<&str>) {
        self.undo.queue_mail(id, action.into(), value.map(str::to_owned)).unwrap();
        bench.pass(31_000);
        self.carry_out();
    }
    /// The work behind the looks, to its end: when the quota of this minute is spent, the next one comes.
    fn finish(&self, bench: &Bench, account: &Account) {
        for _ in 0..60 {
            while self.mail.backfill(account.id).unwrap() {
                let history = self.account(account).history;
                assert!(history.complete || history.fetched < history.total.max(1), "whole before its time: {history:?}");
            }
            if self.account(account).remote.inventory.complete {
                return;
            }
            bench.pass(61_000);
            self.sync(account);
        }
        panic!("the inventory has no end: {:?}", self.account(account).remote.inventory);
    }
    /// The contents of every message in the index: when the quota of this minute is spent, the next one comes.
    fn index(&self, bench: &Bench) {
        for _ in 0..20 {
            while self.indexer.step().unwrap() {}
            let accounts = self.context.read().unwrap().accounts.clone();
            assert!(accounts.iter().all(|account| !["error", "blocked"].contains(&account.search_index.state.as_str())), "{:?}", accounts.iter().map(|account| &account.search_index.notice).collect::<Vec<_>>());
            if accounts.iter().all(|account| account.search_index.state != STATE_PROVIDER_PAUSED) {
                return;
            }
            bench.pass(61_000);
        }
        panic!("the index has no end");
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
/// The requests that changed something, by their method.
fn writes(requests: &[Value]) -> Vec<&str> {
    requests.iter().filter(|request| request["write"] == true).map(|request| request["method"].as_str().unwrap()).collect()
}
/// The one message of `subject`, as Gmail has it.
fn there(account: &Account, subject: &str) -> Value {
    let found = google().order(json!({"do": "messages", "email": account.email, "subject": subject}));
    assert_eq!(found["messages"].as_array().unwrap().len(), 1, "«{subject}»");
    found["messages"][0].clone()
}
/// Whether Gmail has given `label` to it.
fn has(message: &Value, label: &str) -> bool {
    message["labels"].as_array().unwrap().iter().any(|given| given == label)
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
struct Secrets(Mutex<HashMap<String, String>>);
impl SecretStore for Secrets {
    fn get(&self, key: &str) -> AppResult<String> {
        Ok(self.0.lock().unwrap().get(key).cloned().unwrap_or_default())
    }
    fn set(&self, key: &str, value: &str) -> AppResult<()> {
        self.0.lock().unwrap().insert(key.into(), value.into());
        Ok(())
    }
}
/// The files of this computer. The texts inside them are of other tests.
struct Files;
impl AttachmentGateway for Files {
    fn snapshot_outgoing(&self, paths: &[String], key: &str) -> AppResult<Vec<String>> {
        LocalAttachments.snapshot_outgoing(paths, key)
    }
    fn total_size(&self, paths: &[String]) -> AppResult<u64> {
        LocalAttachments.total_size(paths)
    }
    fn read_bytes(&self, attachment: &Attachment) -> AppResult<Vec<u8>> {
        LocalAttachments.read_bytes(attachment)
    }
    fn read_text(&self, _: &Attachment) -> AppResult<String> {
        Ok(String::new())
    }
}
