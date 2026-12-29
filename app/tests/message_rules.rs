//! The rules made from a message (specification of 27 December 2026, section 5; PU13, PU14, PU15): the preview
//! writes nothing, saving leaves earlier mail alone, an application touches the confirmed messages only, and
//! an arrival is decided once, by the first rule that matches it. Every action goes through the confirmation
//! queue, and the notification of a message a rule would take out of sight waits for the provider's answer.
use qamille::{
    application::{
        AppError, AppResult, ServiceContext,
        account_worker::WorkerRegistry,
        connectivity,
        drafts::DraftService,
        events::AppEvent,
        mail::MailService,
        message_rules::{RuleEntry, RulePreview, RuleService},
        ports::*,
        undo::UndoService,
    },
    domain::{
        activity::ActivityFilter,
        indexing::{MessageIndexState, VERSION},
        message_rule::{Condition, DecisionState, Effect, Rule, RuleAction, Tally},
        pec::{PecInfo, PecKind},
        undo::UndoStatus,
    },
    infrastructure::{repository::MemoryRepository, sqlite_store::SqliteStoreRepository},
    model::*,
};
use std::{
    collections::HashMap,
    sync::{
        Arc, Mutex, MutexGuard,
        atomic::{AtomicI64, Ordering},
    },
};

#[path = "support/saved_conversations.rs"]
mod saved_conversations;
use saved_conversations::{Scratch, save};

/// The connectivity wakes are process-wide: one test at a time.
static SERIAL: Mutex<()> = Mutex::new(());

#[derive(Default)]
struct Recorder(Mutex<Vec<AppEvent>>);
impl EventSink for Recorder {
    fn emit(&self, event: AppEvent) {
        self.0.lock().unwrap().push(event);
    }
}

/// Why an action does not end: the code and the text of the error.
type Refusal = (&'static str, &'static str);
const REFUSED: Refusal = ("external", "The provider refused the action");
/// Nothing was sent: tried again by itself.
const UNREACHABLE: Refusal = ("external", "IMAP connect: timed out");
/// Sent, and nobody answered.
const LOST: Refusal = ("external", "Connection Lost");
/// The worker of the mailbox has no room for one more: only its turn to wait for.
const FULL: Refusal = ("queue_full", "Too many actions are waiting");

/// The provider, which knows each message by its `remote_global_id`: the next download, what it refuses and what it did.
#[derive(Default)]
struct Gateway {
    batch: Mutex<Vec<Email>>,
    refusals: Mutex<HashMap<u64, Refusal>>,
    /// The one action, as `applied` writes it, that it refuses on every message.
    forbidden: Mutex<String>,
    /// Whoever holds it keeps the provider from answering.
    busy: Mutex<()>,
    /// What happens while it has the next action, before it answers.
    meanwhile: Mutex<Option<Box<dyn FnOnce() + Send>>>,
    applied: Mutex<Vec<(u64, String)>>,
}
impl MailGateway for Gateway {
    fn sync(&self, account: &Account) -> AppResult<SyncBatch> {
        let emails = self.batch.lock().unwrap().iter().filter(|email| email.account_id == account.id).cloned().collect();
        Ok(SyncBatch { emails, archive_folder: None, trash_folder: None })
    }
    fn apply(&self, _: &Account, _: u32, _: RemoteAction) -> AppResult<()> {
        unreachable!("every message is known by its number")
    }
    fn apply_message(&self, _: &Account, email: &Email, action: RemoteAction) -> AppResult<()> {
        let number = email.remote_global_id.unwrap();
        drop(self.busy.lock().unwrap());
        let happen = self.meanwhile.lock().unwrap().take();
        if let Some(happen) = happen {
            happen();
        }
        let action = format!("{action:?}");
        let forbidden = *self.forbidden.lock().unwrap() == action;
        if let Some(refusal) = self.refusals.lock().unwrap().get(&number).copied().or(forbidden.then_some(REFUSED)) {
            return Err(AppError::new(refusal.0, refusal.1));
        }
        self.applied.lock().unwrap().push((number, action));
        Ok(())
    }
    fn send(&self, _: &Account, _: &str, _: OutgoingMessage) -> AppResult<()> {
        Ok(())
    }
    fn check_login(&self, _: &Account) -> AppResult<()> {
        Ok(())
    }
}

/// The time, and what happens the next time somebody asks for it.
struct TestClock(AtomicI64, Mutex<Option<Box<dyn FnOnce() + Send>>>);
impl Clock for TestClock {
    fn now(&self) -> i64 {
        self.now_ms() / 1000
    }
    fn now_ms(&self) -> i64 {
        let next = self.1.lock().unwrap().take();
        if let Some(happen) = next {
            happen();
        }
        self.0.load(Ordering::SeqCst)
    }
}
struct Secrets;
impl SecretStore for Secrets {
    fn get(&self, _: &str) -> AppResult<String> {
        Ok("test-only".into())
    }
    fn set(&self, _: &str, _: &str) -> AppResult<()> {
        Ok(())
    }
}
struct Files;
impl AttachmentGateway for Files {
    fn total_size(&self, paths: &[String]) -> AppResult<u64> {
        Ok(paths.len() as u64)
    }
    fn read_text(&self, _: &Attachment) -> AppResult<String> {
        Ok(String::new())
    }
}

/// Now, in seconds, when a test starts.
const NOW: i64 = 2_000_000_000;
const SUPPLIER: &str = "ordini@fornitore.test";
const LABEL: &str = "Preventivi";

struct Harness {
    context: Arc<ServiceContext>,
    gateway: Arc<Gateway>,
    recorder: Arc<Recorder>,
    clock: Arc<TestClock>,
    mail: MailService,
    undo: UndoService,
    rules: RuleService,
    account_id: u32,
    other_id: u32,
    _guard: MutexGuard<'static, ()>,
}
/// Two empty Gmail mailboxes, the first of which last synced at `last_sync`, and one message of the second that
/// carries `LABEL`: a label exists when a message has it.
fn harness(last_sync: Option<i64>) -> Harness {
    harness_on(last_sync, |store| Arc::new(MemoryRepository::new(store)))
}
fn harness_on(last_sync: Option<i64>, repository: impl FnOnce(Store) -> Arc<dyn StoreRepository>) -> Harness {
    let guard = SERIAL.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
    connectivity::drain_wakes();
    let mut store = sample_store();
    for account in &mut store.accounts {
        account.kind = AccountKind::Gmail;
        account.last_sync = last_sync;
        account.archive_folder = "[Gmail]/All Mail".into();
        account.trash_folder = "[Gmail]/Trash".into();
    }
    let (account_id, other_id) = (store.accounts[0].id, store.accounts[1].id);
    store.emails.truncate(1);
    store.emails[0] = Email { id: store.emails[0].id, labels: vec![LABEL.into()], ..message(other_id, 1, "Inbox", "Altro") };
    store.drafts.clear();
    store.settings.push_labels = true;
    store.settings.auto_tag = false;
    store.settings.auto_classify = false;
    let gateway = Arc::new(Gateway::default());
    let recorder = Arc::new(Recorder::default());
    let clock = Arc::new(TestClock(AtomicI64::new(NOW * 1000), Mutex::default()));
    let context = Arc::new(ServiceContext {
        compute: Arc::new(qamille::infrastructure::fake_compute::FakeCompute::default()),
        events: recorder.clone(),
        repository: repository(store),
        mail: gateway.clone(),
        secrets: Arc::new(Secrets),
        clock: clock.clone(),
        attachments: Arc::new(Files),
    });
    let (mail, undo, rules) = services(&context);
    Harness { context, gateway, recorder, clock, mail, undo, rules, account_id, other_id, _guard: guard }
}
/// What the desktop process builds at its start.
fn services(context: &Arc<ServiceContext>) -> (MailService, UndoService, RuleService) {
    let mail = MailService::new(context.clone());
    let undo = UndoService::new(context.clone(), mail.clone(), DraftService::new(context.clone()));
    undo.run_rules();
    undo.recover_interrupted().unwrap();
    let rules = RuleService::new(context.clone(), undo.clone());
    (mail, undo, rules)
}

/// A message the provider received a moment ago from `SUPPLIER`.
fn message(account_id: u32, number: u32, folder: &str, subject: &str) -> Email {
    Email {
        account_id,
        uid: Some(number),
        remote_global_id: Some(number.into()),
        remote_uid_validity: Some(7),
        remote_folder: Some(if folder == "Inbox" { "INBOX".into() } else { folder.into() }),
        folder: folder.into(),
        message_id: format!("<{number}@fornitore.test>"),
        from_name: "Fornitore".into(),
        from_addr: SUPPLIER.into(),
        to: vec!["me@example.com".into()],
        subject: subject.into(),
        body: "Testo".into(),
        date: NOW - 5,
        received_at: Some(NOW - 5),
        ..Default::default()
    }
}
fn label() -> RuleAction {
    RuleAction::Label { label: LABEL.into() }
}
fn rule(account_id: u32, conditions: Vec<Condition>, action: RuleAction) -> Rule {
    Rule { id: 0, revision: 0, account_id, all: true, conditions, action, enabled: true, activated_at: 0, after_id: 0, seen_id: 0 }
}
fn from_supplier() -> Condition {
    Condition::From { value: SUPPLIER.into() }
}

impl Harness {
    /// Mail that is already on this computer.
    fn seed(&self, emails: Vec<Email>) -> Vec<u64> {
        self.context
            .update(|store| {
                Ok(emails
                    .into_iter()
                    .map(|email| {
                        let id = store.new_id();
                        store.emails.push(Email { id, received_at: None, ..email });
                        id
                    })
                    .collect())
            })
            .unwrap()
    }
    /// The next pass of the synchronization finds these messages.
    fn sync(&self, emails: Vec<Email>) {
        *self.gateway.batch.lock().unwrap() = emails;
        self.mail.sync().unwrap();
    }
    /// The passes of the queue, until it has nothing due.
    fn work(&self) {
        for _ in 0..30 {
            self.undo.process_due().unwrap();
        }
    }
    /// As in the app: each mailbox has a worker of its own.
    fn workers(&self) -> WorkerRegistry {
        WorkerRegistry::new(self.mail.clone(), DraftService::new(self.context.clone()), self.context.clone(), self.recorder.clone(), Arc::new(self.undo.clone()))
    }
    /// The queue with its workers, until it is empty.
    fn finish(&self, workers: &WorkerRegistry) {
        let left = || self.context.read().unwrap().undo_actions.len();
        for _ in 0..500 {
            self.undo.commit_due(workers).unwrap();
            if left() == 0 {
                return;
            }
            std::thread::sleep(std::time::Duration::from_millis(10));
        }
        panic!("{} actions are still in the queue", left());
    }
    fn restart(&mut self) {
        (self.mail, self.undo, self.rules) = services(&self.context);
    }
    /// What the person does while the provider has the next action.
    fn meanwhile(&self, does: impl FnOnce(&RuleService) + Send + 'static) {
        let rules = self.rules.clone();
        *self.gateway.meanwhile.lock().unwrap() = Some(Box::new(move || does(&rules)));
    }
    fn refuse(&self, number: u64, refusal: Refusal) {
        self.gateway.refusals.lock().unwrap().insert(number, refusal);
    }
    /// The provider answers again, and the longest wait of the queue is over.
    fn recover(&self) {
        self.gateway.refusals.lock().unwrap().clear();
        self.clock.0.fetch_add(700_000, Ordering::SeqCst);
    }
    fn applied(&self) -> Vec<(u64, String)> {
        self.gateway.applied.lock().unwrap().clone()
    }
    /// The stored message the provider knows by `number`.
    fn stored(&self, number: u64) -> Email {
        self.context.read().unwrap().emails.iter().find(|email| email.remote_global_id == Some(number)).expect("stored").clone()
    }
    /// The numbers the notifications named so far, and forgets them.
    fn announced(&self) -> Vec<u64> {
        self.notifications().concat()
    }
    /// The same, one list for each notification.
    fn notifications(&self) -> Vec<Vec<u64>> {
        let events = std::mem::take(&mut *self.recorder.0.lock().unwrap());
        let store = self.context.read().unwrap();
        events
            .into_iter()
            .filter_map(|event| match event {
                AppEvent::MailArrived { ids, .. } => Some(ids),
                _ => None,
            })
            .map(|ids| ids.into_iter().map(|id| store.email(id).unwrap().remote_global_id.unwrap()).collect())
            .collect()
    }
    fn entry(&self, id: u64) -> RuleEntry {
        self.rules.list().unwrap().into_iter().find(|entry| entry.rule.id == id).unwrap()
    }
    fn state_of(&self, number: u64) -> Option<DecisionState> {
        let id = self.stored(number).id;
        self.context.read().unwrap().rule_decisions.iter().find(|decision| decision.email_id == id).map(|decision| decision.state)
    }
    fn stored_whole(&self) -> serde_json::Value {
        serde_json::to_value(self.context.read().unwrap()).unwrap()
    }
}
fn counts(preview: &RulePreview) -> [usize; 5] {
    [preview.change, preview.already, preview.excluded, preview.unknown, preview.preempted]
}

#[test]
fn pu13_the_preview_tells_the_effects_apart_and_touches_nothing() {
    let h = harness(Some(NOW - 600));
    let a = h.account_id;
    let receipt = |kind| Some(Box::new(PecInfo { kind, ..Default::default() }));
    let ids = h.seed(vec![
        message(a, 10, "Inbox", "Il PREVENTIVO del tetto"),
        Email { labels: vec![LABEL.into()], ..message(a, 11, "Archive", "Preventivo firmato") },
        message(a, 12, "Trash", "Preventivo scaduto"),
        Email { pec: receipt(PecKind::Delivered), ..message(a, 13, "Inbox", "Consegna: preventivo") },
        message(a, 14, "Inbox", "Fattura"),
        Email { from_addr: "altri@fornitore.test".into(), ..message(a, 15, "Inbox", "Preventivo") },
        message(h.other_id, 16, "Inbox", "Preventivo nell'altra casella"),
        // Listed without its structure: whether it has files is not known here.
        Email { remote_only: true, attachments_unknown: true, ..message(a, 17, "Inbox", "Fattura elettronica") },
    ]);
    h.recorder.0.lock().unwrap().clear();
    let before = h.stored_whole();

    let quotes = rule(a, vec![from_supplier(), Condition::Subject { value: "preventivo".into() }], label());
    let preview = h.rules.preview(quotes).unwrap();
    assert_eq!(counts(&preview), [1, 1, 2, 0, 0]);
    let page = |preview: &RulePreview, effect| -> Vec<u64> {
        h.rules.preview_rows(preview.token, effect, 0).unwrap().iter().map(|row| row.id).collect()
    };
    assert_eq!(page(&preview, Effect::Change), [ids[0]]);
    assert_eq!(page(&preview, Effect::Already), [ids[1]]);
    assert_eq!(page(&preview, Effect::Excluded), [ids[3], ids[2]]);
    let row = &h.rules.preview_rows(preview.token, Effect::Change, 0).unwrap()[0];
    assert_eq!((row.from.as_str(), row.subject.as_str(), row.folder.as_str(), row.by), ("Fornitore", "Il PREVENTIVO del tetto", "Inbox", None));
    assert!(h.rules.preview_rows(preview.token, Effect::Change, 1).unwrap().is_empty(), "the page after the last");

    // What is not known is not a match, and does not become one with «almost all».
    let with_files = |all| Rule { all, ..rule(a, vec![Condition::Attachment, Condition::Subject { value: "elettronica".into() }], RuleAction::Seen) };
    let unknown = h.rules.preview(with_files(true)).unwrap();
    assert_eq!(counts(&unknown), [0, 0, 0, 1, 0]);
    assert_eq!(page(&unknown, Effect::Unknown), [ids[7]]);
    assert_eq!(counts(&h.rules.preview(with_files(false)).unwrap()), [1, 0, 0, 0, 0], "the subject is enough");
    assert_eq!(h.rules.preview_rows(unknown.token, Effect::Unknown, 0).unwrap_err().code, "rule_preview_changed", "an older preview");

    assert_eq!(h.stored_whole(), before, "a preview writes nothing");
    assert!(h.applied().is_empty() && h.recorder.0.lock().unwrap().is_empty(), "and asks nothing of the provider");
}

/// Gmail lists a message without its files, and the index is what reads them.
#[test]
fn pu13_the_index_answers_for_the_files_and_leaves_the_other_previews_as_they_are() {
    let h = harness(Some(NOW - 600));
    let a = h.account_id;
    let ids = h.seed(vec![Email { remote_only: true, attachments_unknown: true, ..message(a, 18, "Inbox", "Preventivo") }]);
    let with_files = rule(a, vec![Condition::Attachment], label());
    assert_eq!(counts(&h.rules.preview(with_files.clone()).unwrap()), [0, 0, 0, 1, 0]);

    let kept = h.rules.save(rule(a, vec![from_supplier()], label())).unwrap();
    let seen = h.rules.preview(kept).unwrap();
    // As the versions that never cleared `attachments_unknown` left it.
    h.context.update(|store| {
        let email = store.email_mut(ids[0]).unwrap();
        email.remote_content_hash = "read".into();
        email.search_index = MessageIndexState { version: VERSION, content_hash: "read".into(), ..Default::default() };
        Ok(())
    }).unwrap();
    assert_eq!(h.rules.apply(seen.token).unwrap(), 1, "that rule does not ask for the files");
    assert_eq!(counts(&h.rules.preview(with_files).unwrap()), [0; 5], "read, and it has none");
}

#[test]
fn pu13_a_rule_is_checked_each_time_it_is_kept() {
    let h = harness(Some(NOW - 600));
    let a = h.account_id;
    let refusal = |rule: Rule| h.rules.save(rule).unwrap_err().message;
    assert_eq!(refusal(rule(a, vec![], label())), "Add at least one condition");
    assert_eq!(refusal(rule(a, vec![Condition::Subject { value: "  ".into() }], label())), "Complete every condition");
    assert_eq!(refusal(rule(a, vec![Condition::From { value: "fornitore.test".into() }], label())), "Write the whole address, such as name@example.com");
    assert_eq!(refusal(rule(a, vec![from_supplier()], RuleAction::Label { label: "Mai vista".into() })), "Choose a label that exists");
    assert_eq!(refusal(rule(99, vec![from_supplier()], label())), "The mailbox of this rule is no longer connected. Choose another one.");
    assert!(h.rules.list().unwrap().is_empty());

    // An address pasted with its name, or with what separates it from the next, is the same address. Two are not one.
    for written in [
        format!(" {SUPPLIER} "),
        format!("Fornitore <{SUPPLIER}>"),
        format!("\"Rossi, Ada\"<{SUPPLIER}> "),
        format!("Rossi, Ada <{SUPPLIER}>; "),
        format!("{SUPPLIER},"),
    ] {
        let kept = h.rules.save(rule(a, vec![Condition::From { value: written.clone() }], label())).unwrap();
        assert_eq!(kept.conditions, [from_supplier()], "{written}");
        h.rules.delete(kept.id, kept.revision).unwrap();
    }
    for written in [
        format!("Ada <ada@a.test>, Fornitore <{SUPPLIER}>"),
        format!("ada@a.test; Fornitore <{SUPPLIER}>"),
        format!("ada@a.test,{SUPPLIER}"),
        format!("Ada<ada@a.test>;<{SUPPLIER}>"),
        // Two lines, which the field of the page joins.
        format!("Ada <ada@a.test> Fornitore <{SUPPLIER}>"),
        // Everybody at a company: no message has such an address.
        "@fornitore.test".into(),
        "*@fornitore.test".into(),
        "ordini@".into(),
    ] {
        assert_eq!(refusal(rule(a, vec![Condition::To { value: written.clone() }], label())), "Write the whole address, such as name@example.com", "{written}");
    }

    // Two editors open on the same rule: the second one is told, and nothing is lost.
    let kept = h.rules.save(rule(a, vec![from_supplier()], label())).unwrap();
    h.rules.save(Rule { action: RuleAction::Seen, ..kept.clone() }).unwrap();
    assert_eq!(h.rules.save(Rule { action: RuleAction::Archive, ..kept.clone() }).unwrap_err().code, "revision_conflict");
    assert_eq!(h.rules.delete(kept.id, kept.revision).unwrap_err().code, "revision_conflict");
    assert_eq!(h.entry(kept.id).rule.action, RuleAction::Seen);
}

#[test]
fn pu13_the_preview_says_when_a_rule_above_decides() {
    let h = harness(Some(NOW - 600));
    let a = h.account_id;
    h.seed(vec![message(a, 20, "Inbox", "Preventivo"), Email { from_addr: "altri@x.test".into(), ..message(a, 21, "Inbox", "Preventivo") }]);
    let first = h.rules.save(rule(a, vec![from_supplier()], RuleAction::Seen)).unwrap();
    let quotes = rule(a, vec![Condition::Subject { value: "preventivo".into() }], RuleAction::Archive);
    let preview = h.rules.preview(quotes.clone()).unwrap();
    assert_eq!(counts(&preview), [1, 0, 0, 0, 1]);
    assert_eq!(h.rules.preview_rows(preview.token, Effect::Preempted, 0).unwrap()[0].by, Some(first.id));

    // The order is the priority, and a rule that is off decides nothing.
    let second = h.rules.save(quotes).unwrap();
    h.rules.order(&[second.id, first.id]).unwrap();
    assert_eq!(counts(&h.rules.preview(second.clone()).unwrap()), [2, 0, 0, 0, 0]);
    assert_eq!(counts(&h.rules.preview(first.clone()).unwrap()), [0, 0, 0, 0, 1]);
    h.rules.enable(second.id, second.revision, false).unwrap();
    assert_eq!(counts(&h.rules.preview(first).unwrap()), [1, 0, 0, 0, 0]);
    assert_eq!(h.rules.order(&[second.id]).unwrap_err().code, "revision_conflict", "an order that forgets a rule");
}

#[test]
fn pu14_saving_leaves_earlier_mail_alone_and_a_change_asks_to_confirm_again() {
    let h = harness(Some(NOW - 600));
    let a = h.account_id;
    let earlier: Vec<Email> = (30..33).map(|number| message(a, number, "Inbox", "Preventivo")).collect();
    let ids = h.seed(earlier.clone());
    let kept = h.rules.save(rule(a, vec![from_supplier()], label())).unwrap();
    h.sync(earlier);
    h.work();
    assert!(h.applied().is_empty(), "kept for the mail to come: what is here stays as it is, also when it is listed again");
    assert_eq!(h.entry(kept.id).arrivals, Tally::default());

    // A candidate changes between the preview and the confirmation: nothing happens, and that preview is spent.
    let old = h.rules.preview(kept.clone()).unwrap();
    assert_eq!(old.change, 3);
    h.context.update(|store| {
        store.email_mut(ids[1]).unwrap().subject = "Un altro oggetto".into();
        Ok(())
    }).unwrap();
    for _ in 0..2 {
        assert_eq!(h.rules.apply(old.token).unwrap_err().code, "rule_preview_changed");
    }
    // So does another rule that decides first, or one more message.
    let refused = old.token;
    let old = h.rules.preview(kept.clone()).unwrap();
    assert_ne!(old.token, refused, "the page would keep the messages of the one that was refused");
    let above = h.rules.save(rule(a, vec![Condition::Subject { value: "altro".into() }], RuleAction::Seen)).unwrap();
    h.rules.order(&[above.id, kept.id]).unwrap();
    assert_eq!(h.rules.apply(old.token).unwrap_err().code, "rule_preview_changed");
    let old = h.rules.preview(kept.clone()).unwrap();
    assert_eq!(counts(&old), [2, 0, 0, 0, 1]);
    h.seed(vec![message(a, 33, "Inbox", "Preventivo")]);
    assert_eq!(h.rules.apply(old.token).unwrap_err().code, "rule_preview_changed");
    h.work();
    assert!(h.applied().is_empty() && h.context.read().unwrap().undo_actions.is_empty());

    // Confirmed: the messages of that preview, and no other, whatever comes meanwhile.
    let preview = h.rules.preview(kept.clone()).unwrap();
    assert_eq!(h.rules.apply(preview.token).unwrap(), 3);
    h.seed(vec![message(a, 34, "Inbox", "Preventivo")]);
    h.work();
    let mut applied = h.applied();
    applied.sort();
    let labelled = format!("{:?}", RemoteAction::ExistingLabel(LABEL.into()));
    assert_eq!(applied, [30, 32, 33].map(|number| (number, labelled.clone())));
    assert_eq!(h.stored(30).labels, [LABEL]);
    assert!(h.stored(31).labels.is_empty() && h.stored(34).labels.is_empty());
    let run = h.entry(kept.id).run.unwrap();
    assert_eq!((run.total, run.done, run.pending), (3, 3, 0));
    let log = h.context.repository.activity_page(None, 100, ActivityFilter::All).unwrap();
    assert_eq!(log.iter().filter(|row| row.code == "ruleRun" && row.count == Some(3)).count(), 1, "one row, not one a message");
}

/// The mailbox is looked at before the write, so that nobody waits: what changes in between is seen all the same.
#[test]
fn pu14_a_message_that_changes_at_the_confirmation_asks_to_confirm_again() {
    let h = harness(Some(NOW - 600));
    let a = h.account_id;
    let ids = h.seed((35..38).map(|number| message(a, number, "Inbox", "Preventivo")).collect());
    let kept = h.rules.save(rule(a, vec![Condition::Subject { value: "preventivo".into() }], RuleAction::Seen)).unwrap();
    let preview = h.rules.preview(kept.clone()).unwrap();
    let context = h.context.clone();
    *h.clock.1.lock().unwrap() = Some(Box::new(move || {
        context.update(|store| {
            store.email_mut(ids[1]).unwrap().subject = "Un altro oggetto".into();
            Ok(())
        }).unwrap();
    }));
    assert_eq!(h.rules.apply(preview.token).unwrap_err().code, "rule_preview_changed");
    assert!(h.clock.1.lock().unwrap().is_none(), "it changed after the first look");
    assert_eq!((h.stored(36).subject.as_str(), h.entry(kept.id).run), ("Un altro oggetto", None));
    let preview = h.rules.preview(kept).unwrap();
    assert_eq!(h.rules.apply(preview.token).unwrap(), 2);
}

#[test]
fn pu14_a_failure_is_tried_again_without_repeating_what_worked_and_undone() {
    let mut h = harness(Some(NOW - 600));
    let a = h.account_id;
    h.seed((40..47).map(|number| message(a, number, "Inbox", "Preventivo")).collect());
    let kept = h.rules.save(rule(a, vec![from_supplier()], RuleAction::Archive)).unwrap();
    h.refuse(43, REFUSED);
    let preview = h.rules.preview(kept.clone()).unwrap();
    assert_eq!(h.rules.apply(preview.token).unwrap(), 7);
    let queued = h.context.read().unwrap().undo_actions.len();
    assert!(queued < 7, "a few at a time, so that the rest can be stopped and the person's own actions go first");
    assert_eq!(h.stored(40).folder, "Inbox", "shown as it is until the provider answers");
    // The rest goes on after a restart.
    h.restart();
    h.work();
    let run = h.entry(kept.id).run.unwrap();
    assert_eq!((run.total, run.done, run.failed), (7, 6, 1));
    assert_eq!(run.error.as_deref(), Some(REFUSED.1));
    assert_eq!(h.stored(43).folder, "Inbox");

    h.gateway.refusals.lock().unwrap().clear();
    h.rules.retry(kept.id, run.run).unwrap();
    h.work();
    let mut numbers: Vec<u64> = h.applied().into_iter().map(|(number, _)| number).collect();
    numbers.sort();
    assert_eq!(numbers, (40..47).collect::<Vec<u64>>(), "each once");
    assert_eq!(h.entry(kept.id).run.unwrap().done, 7);

    // «Annulla» gives back what is still as the rule left it.
    h.context.update(|store| {
        store.emails.iter_mut().find(|email| email.remote_global_id == Some(40)).unwrap().folder = "Trash".into();
        Ok(())
    }).unwrap();
    assert_eq!(h.rules.take_back(kept.id, run.run).unwrap(), 6);
    h.work();
    assert_eq!(h.stored(40).folder, "Trash", "the person moved it since");
    for number in 41..47 {
        assert_eq!(h.stored(number).folder, "Inbox", "{number}");
    }
    let run = h.entry(kept.id).run.unwrap();
    assert_eq!((run.done, run.undone, run.pending), (0, 7, 0));
}

/// A rule applied again when more earlier mail came in: what it changed the first time can still be taken back.
#[test]
fn pu14_undoing_covers_every_application_to_earlier_mail() {
    let h = harness(Some(NOW - 600));
    let a = h.account_id;
    let kept = h.rules.save(rule(a, vec![from_supplier()], RuleAction::Archive)).unwrap();
    let apply = |numbers: std::ops::Range<u32>| {
        h.seed(numbers.map(|number| message(a, number, "Inbox", "Preventivo")).collect());
        let preview = h.rules.preview(kept.clone()).unwrap();
        h.rules.apply(preview.token).unwrap();
        h.work();
        h.entry(kept.id).run.unwrap()
    };
    assert_eq!(apply(450..453).done, 3);
    // Back in the Inbox by hand, the second application archives it again: one message, counted once.
    h.context.update(|store| {
        store.emails.iter_mut().find(|email| email.remote_global_id == Some(450)).unwrap().folder = "Inbox".into();
        Ok(())
    }).unwrap();
    let run = apply(453..455);
    assert_eq!((run.total, run.done), (5, 5));
    assert_eq!(h.rules.take_back(kept.id, run.run).unwrap(), 5);
    h.work();
    assert!((450..455).all(|number| h.stored(number).folder == "Inbox"));
    let run = apply(455..456);
    assert_eq!((run.total, run.done), (6, 6), "what was taken back is over");
}

/// «Riprova» is about what the rule asks for now, and «Annulla» can tell the changes it made before.
#[test]
fn pu14_a_changed_rule_does_not_try_again_what_it_asked_before() {
    let h = harness(Some(NOW - 600));
    let a = h.account_id;
    h.seed((440..443).map(|number| message(a, number, "Inbox", "Preventivo")).collect());
    let kept = h.rules.save(rule(a, vec![from_supplier()], RuleAction::Archive)).unwrap();
    h.refuse(442, REFUSED);
    let preview = h.rules.preview(kept.clone()).unwrap();
    h.rules.apply(preview.token).unwrap();
    h.work();
    let run = h.entry(kept.id).run.unwrap();
    assert_eq!((run.done, run.former, run.failed), (2, 0, 1));
    h.recover();
    h.rules.save(Rule { action: RuleAction::Seen, ..kept.clone() }).unwrap();
    h.rules.retry(kept.id, run.run).unwrap();
    h.work();
    let run = h.entry(kept.id).run.unwrap();
    assert_eq!((run.done, run.former, run.failed, run.cancelled, run.error), (2, 2, 0, 1, None));
    assert_eq!((h.applied().len(), h.stored(442).folder.as_str()), (2, "Inbox"));
    assert_eq!(h.rules.take_back(kept.id, run.run).unwrap(), 2);
    h.work();
    assert_eq!(h.stored(440).folder, "Inbox", "what the rule did then is what is taken back");
}

#[test]
fn pu14_stopping_leaves_alone_what_was_not_started() {
    let h = harness(Some(NOW - 600));
    let a = h.account_id;
    h.seed((50..62).map(|number| message(a, number, "Inbox", "Preventivo")).collect());
    let kept = h.rules.save(rule(a, vec![from_supplier()], RuleAction::Seen)).unwrap();
    let preview = h.rules.preview(kept.clone()).unwrap();
    h.rules.apply(preview.token).unwrap();
    h.undo.process_due().unwrap();
    let run = h.entry(kept.id).run.unwrap();
    assert!(run.done > 0 && run.pending > 0, "{run:?}");
    let again = h.rules.preview(kept.clone()).unwrap();
    assert_eq!(h.rules.apply(again.token).unwrap_err().message, "This rule is still being applied. Wait for it to finish, or stop it.");
    // Deleting the rule stops it as «Interrompi» does, and keeps what was done.
    h.rules.delete(kept.id, kept.revision).unwrap();
    h.work();
    assert_eq!(h.applied().len(), run.done);
    assert!(h.context.read().unwrap().undo_actions.is_empty());
}

/// The list of the Inbox holds the newest messages only: an earlier one is told by the copy on this computer.
#[test]
fn pu14_a_lost_answer_about_an_earlier_message_ends_at_the_next_sync() {
    let h = harness(Some(NOW - 600));
    let a = h.account_id;
    h.seed((400..403).map(|number| message(a, number, "Inbox", "Preventivo")).collect());
    let kept = h.rules.save(rule(a, vec![from_supplier()], RuleAction::Archive)).unwrap();
    h.refuse(401, LOST);
    let preview = h.rules.preview(kept.clone()).unwrap();
    h.rules.apply(preview.token).unwrap();
    h.work();
    assert_eq!((h.state_of(401), h.entry(kept.id).run.unwrap().pending), (Some(DecisionState::Uncertain), 1));
    h.recover();
    h.sync(vec![Email { from_addr: "altri@x.test".into(), ..message(a, 409, "Inbox", "Altro") }]);
    h.work();
    let run = h.entry(kept.id).run.unwrap();
    assert_eq!((run.done, run.pending, h.stored(401).folder.as_str()), (3, 0, "Archive"));
}

#[test]
fn pu14_stopping_reaches_an_action_whose_end_nobody_saw() {
    let h = harness(Some(NOW - 600));
    let a = h.account_id;
    h.seed((410..413).map(|number| message(a, number, "Inbox", "Preventivo")).collect());
    let kept = h.rules.save(rule(a, vec![from_supplier()], RuleAction::Archive)).unwrap();
    (411..413).for_each(|number| h.refuse(number, LOST));
    let preview = h.rules.preview(kept.clone()).unwrap();
    h.rules.apply(preview.token).unwrap();
    h.work();
    let run = h.entry(kept.id).run.unwrap().run;
    h.rules.stop(kept.id, run).unwrap();
    h.recover();
    let shown = h.entry(kept.id).run.unwrap();
    assert_eq!((shown.done, shown.cancelled, shown.pending), (1, 2, 0));
    // The provider had archived one of the two. The other stays where it is.
    h.announced();
    h.sync(vec![message(a, 411, "Archive", "Preventivo"), message(a, 412, "Inbox", "Preventivo")]);
    assert!(h.recorder.0.lock().unwrap().contains(&AppEvent::RulesChanged), "the page of the rules reads them again");
    h.work();
    let shown = h.entry(kept.id).run.unwrap();
    assert_eq!((shown.done, shown.cancelled, shown.error), (2, 1, None));
    assert_eq!((h.applied().len(), h.stored(412).folder.as_str()), (1, "Inbox"));
    assert_eq!(h.rules.take_back(kept.id, run).unwrap(), 2, "what turned out done can be taken back");
    h.work();
    let again = h.rules.preview(kept).unwrap();
    assert_eq!(h.rules.apply(again.token).unwrap(), 3, "nothing is still being applied");
}

/// The provider had an action when the person stopped the rule, and then the connection failed.
#[test]
fn pu14_what_the_person_stopped_is_not_asked_again_when_the_connection_returns() {
    let ways: [fn(&RuleService, &Rule, u64); 4] = [
        |rules, kept, run| rules.stop(kept.id, run).unwrap(),
        |rules, kept, _| drop(rules.enable(kept.id, kept.revision, false).unwrap()),
        |rules, kept, _| drop(rules.save(Rule { action: RuleAction::Seen, ..kept.clone() }).unwrap()),
        |rules, kept, _| rules.delete(kept.id, kept.revision).unwrap(),
    ];
    for (index, way) in ways.into_iter().enumerate() {
        let h = harness(Some(NOW - 600));
        let a = h.account_id;
        h.seed((460..470).map(|number| message(a, number, "Inbox", "Preventivo")).collect());
        let kept = h.rules.save(rule(a, vec![from_supplier()], RuleAction::Archive)).unwrap();
        (460..470).for_each(|number| h.refuse(number, UNREACHABLE));
        let preview = h.rules.preview(kept.clone()).unwrap();
        h.rules.apply(preview.token).unwrap();
        let run = h.entry(kept.id).run.unwrap().run;
        h.meanwhile(move |rules| way(rules, &kept, run));
        h.work();
        h.recover();
        h.work();
        let store = h.context.read().unwrap();
        assert!(h.applied().is_empty() && store.undo_actions.is_empty(), "way {index}: {:?}", h.applied());
        assert!(store.rule_decisions.iter().all(|decision| decision.state == DecisionState::Cancelled), "way {index}");
    }
}

/// Refused after the person changed the rule: «Riprova» is about what it asks for now.
#[test]
fn pu14_a_refusal_that_comes_after_a_change_is_not_tried_again() {
    let h = harness(Some(NOW - 600));
    let a = h.account_id;
    h.seed(vec![message(a, 471, "Inbox", "Preventivo")]);
    let kept = h.rules.save(rule(a, vec![from_supplier()], RuleAction::Archive)).unwrap();
    h.refuse(471, REFUSED);
    let preview = h.rules.preview(kept.clone()).unwrap();
    h.rules.apply(preview.token).unwrap();
    let id = kept.id;
    h.meanwhile(move |rules| drop(rules.save(Rule { action: RuleAction::Seen, ..kept }).unwrap()));
    h.work();
    h.recover();
    let run = h.entry(id).run.unwrap();
    assert_eq!((run.failed, run.cancelled), (0, 1));
    h.rules.retry(id, run.run).unwrap();
    h.work();
    assert!(h.applied().is_empty());
}

/// «Annulla» while the rule is still being applied: also what the provider had at that moment goes back, and switching
/// the rule off right after does not stop that.
#[test]
fn pu14_undoing_reaches_what_the_provider_was_doing() {
    let h = harness(Some(NOW - 600));
    let a = h.account_id;
    h.seed((480..492).map(|number| message(a, number, "Inbox", "Preventivo")).collect());
    let kept = h.rules.save(rule(a, vec![from_supplier()], RuleAction::Archive)).unwrap();
    let preview = h.rules.preview(kept.clone()).unwrap();
    h.rules.apply(preview.token).unwrap();
    h.undo.process_due().unwrap();
    let run = h.entry(kept.id).run.unwrap();
    assert!(run.done > 0 && run.pending > 1, "{run:?}");
    let id = kept.id;
    h.meanwhile(move |rules| {
        assert_eq!(rules.take_back(kept.id, run.run).unwrap(), run.done + 1);
        rules.enable(kept.id, kept.revision, false).unwrap();
    });
    h.work();
    let end = h.entry(id).run.unwrap();
    assert_eq!((end.done, end.undone, end.cancelled, end.pending), (0, run.done + 1, run.pending - 1, 0));
    assert!((480..492).all(|number| h.stored(number).folder == "Inbox"));
    assert_eq!(h.applied().len(), 2 * (run.done + 1), "there and back, and nothing else");
}

/// The same when the provider had one whose end nobody saw. What the person does by hand meanwhile stays.
#[test]
fn pu14_undoing_reaches_an_action_whose_end_nobody_saw() {
    let h = harness(Some(NOW - 600));
    let a = h.account_id;
    h.seed((493..496).map(|number| message(a, number, "Inbox", "Preventivo")).collect());
    let kept = h.rules.save(rule(a, vec![from_supplier()], RuleAction::Archive)).unwrap();
    (494..496).for_each(|number| h.refuse(number, LOST));
    let preview = h.rules.preview(kept.clone()).unwrap();
    h.rules.apply(preview.token).unwrap();
    h.work();
    h.recover();
    let run = h.entry(kept.id).run.unwrap().run;
    assert_eq!(h.rules.take_back(kept.id, run).unwrap(), 3);
    h.undo.queue_mail(h.stored(495).id, "archive".into(), None).unwrap();
    h.clock.0.fetch_add(60_000, Ordering::SeqCst);
    h.work();
    // The provider had archived it.
    h.sync(vec![message(a, 493, "Inbox", "Preventivo"), message(a, 494, "Archive", "Preventivo")]);
    h.work();
    assert_eq!([493, 494, 495].map(|number| h.stored(number).folder), ["Inbox", "Inbox", "Archive"]);
    let run = h.entry(kept.id).run.unwrap();
    assert_eq!((run.undone, run.cancelled, run.pending), (2, 1, 0));
}

/// A sync lists the newest messages: what is here of an older one can be behind the provider, and it is given back too.
#[test]
fn pu14_undoing_reaches_a_lost_answer_that_no_sync_tells() {
    for (action, back) in [(RuleAction::Seen, RemoteAction::Seen(false)), (RuleAction::Archive, RemoteAction::Move("INBOX".into()))] {
        let h = harness(Some(NOW - 600));
        let a = h.account_id;
        h.seed(vec![message(a, 497, "Inbox", "Preventivo")]);
        let kept = h.rules.save(rule(a, vec![from_supplier()], action)).unwrap();
        h.refuse(497, LOST);
        let preview = h.rules.preview(kept.clone()).unwrap();
        h.rules.apply(preview.token).unwrap();
        h.work();
        h.recover();
        assert_eq!(h.rules.take_back(kept.id, h.entry(kept.id).run.unwrap().run).unwrap(), 1);
        h.sync(vec![]);
        h.work();
        assert_eq!(h.applied(), [(497, format!("{back:?}"))]);
        assert_eq!(h.entry(kept.id).run.unwrap().undone, 1);
    }
}

/// What the person does to a message whose change waits to go back stays, also when the provider was at it and the
/// connection failed.
#[test]
fn pu14_undoing_gives_way_to_what_the_person_does() {
    for (action, gesture, going) in [(RuleAction::Archive, "archive", false), (RuleAction::Archive, "archive", true), (RuleAction::Seen, "markAsDone", false)] {
        let back = format!("{:?}", if action == RuleAction::Seen { RemoteAction::Seen(false) } else { RemoteAction::Move("INBOX".into()) });
        let h = harness(Some(NOW - 600));
        let a = h.account_id;
        h.seed((498..500).map(|number| message(a, number, "Inbox", "Preventivo")).collect());
        let kept = h.rules.save(rule(a, vec![from_supplier()], action.clone())).unwrap();
        (498..500).for_each(|number| h.refuse(number, LOST));
        let preview = h.rules.preview(kept.clone()).unwrap();
        h.rules.apply(preview.token).unwrap();
        h.work();
        h.recover();
        assert_eq!(h.rules.take_back(kept.id, h.entry(kept.id).run.unwrap().run).unwrap(), 2);
        h.sync(vec![]);
        let (undo, id) = (h.undo.clone(), h.stored(498).id);
        let by_hand = move || drop(undo.queue_mail(id, gesture.into(), None).unwrap());
        if going {
            h.refuse(498, UNREACHABLE);
            h.meanwhile(move |_| by_hand());
        } else {
            by_hand();
        }
        h.work();
        h.recover();
        h.work();
        let sent = h.applied();
        assert!(sent.contains(&(499, back.clone())) && !sent.contains(&(498, back)), "{action:?}, going {going}: {sent:?}");
        let left = h.stored(498);
        assert_eq!((left.folder.as_str(), left.read), ("Archive", gesture == "markAsDone"));
        assert_eq!(h.entry(kept.id).run.unwrap().pending, 0);
    }
}

/// A mailbox has few places in the queue: those of an application that is stopped go to the next one.
#[test]
fn pu14_stopping_an_application_leaves_its_places_to_the_next() {
    let h = harness(Some(NOW - 600));
    let a = h.account_id;
    h.seed((420..428).map(|number| message(a, number, "Inbox", "Preventivo")).collect());
    h.seed((430..433).map(|number| Email { from_addr: "altri@x.test".into(), ..message(a, number, "Inbox", "Fattura") }).collect());
    let [first, second] = [from_supplier(), Condition::Subject { value: "fattura".into() }].map(|condition| {
        let kept = h.rules.save(rule(a, vec![condition], RuleAction::Seen)).unwrap();
        (420..433).for_each(|number| h.refuse(number, UNREACHABLE));
        let preview = h.rules.preview(kept.clone()).unwrap();
        h.rules.apply(preview.token).unwrap();
        h.work();
        kept.id
    });
    h.rules.stop(first, h.entry(first).run.unwrap().run).unwrap();
    h.recover();
    h.work();
    assert_eq!((h.entry(first).run.unwrap().cancelled, h.entry(second).run.unwrap().done), (8, 3));
}

#[test]
fn pu15_the_first_rule_that_matches_decides_an_arrival_once() {
    let mut h = harness(Some(NOW - 600));
    let a = h.account_id;
    let first = h.rules.save(rule(a, vec![from_supplier()], label())).unwrap();
    let second = h.rules.save(rule(a, vec![from_supplier()], RuleAction::Archive)).unwrap();
    h.sync(vec![]);
    // The same delivery under two labels of the provider.
    let twice = |number| vec![
        message(a, number, "Inbox", "Preventivo"),
        Email { uid: Some(number + 9000), remote_folder: Some("Lavoro".into()), ..message(a, number, "Inbox", "Preventivo") },
    ];
    h.sync(twice(60));
    assert_eq!(h.announced(), [60], "a label takes nothing out of sight");
    h.sync(twice(60));
    h.restart();
    h.sync(twice(60));
    h.work();
    h.sync(twice(60));
    h.work();
    assert_eq!(h.applied(), [(60, format!("{:?}", RemoteAction::ExistingLabel(LABEL.into())))]);
    assert_eq!((h.stored(60).folder.as_str(), h.stored(60).labels), ("Inbox", vec![LABEL.to_owned()]));

    h.rules.order(&[second.id, first.id]).unwrap();
    h.sync(vec![message(a, 61, "Inbox", "Preventivo")]);
    h.work();
    assert_eq!(h.stored(61).folder, "Archive");
    assert!(h.stored(61).labels.is_empty());
    assert_eq!((h.entry(first.id).arrivals.done, h.entry(second.id).arrivals.done), (1, 1));
    // A change of the rule does not go back to what it decided.
    let entry = h.entry(second.id).rule;
    h.rules.save(Rule { action: RuleAction::Seen, ..entry }).unwrap();
    h.sync(vec![message(a, 60, "Inbox", "Preventivo")]);
    h.work();
    assert_eq!(h.applied().len(), 2);
}

#[test]
fn pu15_what_is_not_known_suspends_the_decision_until_it_is() {
    let h = harness(Some(NOW - 600));
    let a = h.account_id;
    h.rules.save(rule(a, vec![Condition::AttachmentName { value: "preventivo".into() }], RuleAction::Archive)).unwrap();
    h.rules.save(rule(a, vec![from_supplier()], RuleAction::Seen)).unwrap();
    h.sync(vec![]);
    let listed = |number, files: Option<Vec<&str>>| Email {
        remote_only: true,
        attachments_unknown: files.is_none(),
        attachments: files.unwrap_or_default().into_iter().map(|name| Attachment { name: name.into(), ..Default::default() }).collect(),
        ..message(a, number, "Inbox", "Documenti")
    };
    h.sync(vec![listed(70, None), listed(71, None)]);
    h.work();
    assert!(h.applied().is_empty(), "the second rule cannot act either: the first may still decide");
    assert_eq!(h.announced(), [70, 71], "and the mail is announced");
    assert_eq!(h.state_of(70), Some(DecisionState::Waiting));
    assert_eq!(h.entry(h.rules.list().unwrap()[0].rule.id).arrivals.total, 0, "not an outcome yet");

    // The next pass names the files of both.
    h.sync(vec![listed(70, Some(vec!["Preventivo tetto.pdf"])), listed(71, Some(vec![]))]);
    h.work();
    assert_eq!(h.stored(70).folder, "Archive");
    assert_eq!((h.stored(71).folder.as_str(), h.stored(71).read), ("Inbox", true));
    assert!(h.announced().is_empty(), "announced once");
}

#[test]
fn pu15_a_failure_leaves_the_mail_and_its_notification() {
    let h = harness(Some(NOW - 600));
    let a = h.account_id;
    let kept = h.rules.save(rule(a, vec![from_supplier()], RuleAction::Archive)).unwrap();
    h.sync(vec![]);
    h.announced();
    h.refuse(81, REFUSED);
    h.refuse(82, UNREACHABLE);
    h.sync((80..83).map(|number| message(a, number, "Inbox", "Preventivo")).collect());
    assert!(h.announced().is_empty(), "the answer of the provider comes first");
    h.work();
    assert_eq!(h.notifications(), vec![vec![81, 82]], "at the first that does not work, with the others that wait");
    assert_eq!([80, 81, 82].map(|number| h.stored(number).folder), ["Archive", "Inbox", "Inbox"]);
    let arrivals = h.entry(kept.id).arrivals;
    assert_eq!((arrivals.done, arrivals.failed, arrivals.pending), (1, 1, 1));
    let log = h.context.repository.activity_page(None, 100, ActivityFilter::All).unwrap();
    assert!(log.iter().any(|row| row.code == "ruleArchive") && log.iter().any(|row| row.code == "ruleFailed" && row.detail.is_some()));

    // The connection is back: tried again by itself. A refusal waits for the person.
    h.recover();
    h.work();
    assert_eq!([81, 82].map(|number| h.stored(number).folder), ["Inbox", "Archive"]);
    h.rules.retry(kept.id, 0).unwrap();
    h.work();
    assert_eq!(h.stored(81).folder, "Archive");
    assert!(h.announced().is_empty());
}

#[test]
fn pu15_a_rule_switched_off_starts_nothing_more() {
    let h = harness(Some(NOW - 600));
    let a = h.account_id;
    let kept = h.rules.save(rule(a, vec![from_supplier()], RuleAction::Archive)).unwrap();
    h.sync(vec![]);
    h.announced();
    h.sync(vec![message(a, 90, "Inbox", "Preventivo")]);
    let off = h.rules.enable(kept.id, kept.revision, false).unwrap();
    assert_eq!(h.announced(), [90], "its notification no longer waits");
    h.sync(vec![message(a, 90, "Inbox", "Preventivo"), message(a, 91, "Inbox", "Preventivo")]);
    h.work();
    // On again, it does not go back to what came meanwhile.
    h.rules.enable(off.id, off.revision, true).unwrap();
    h.sync(vec![message(a, 91, "Inbox", "Preventivo"), message(a, 92, "Inbox", "Preventivo")]);
    h.work();
    assert_eq!(h.applied().iter().map(|(number, _)| *number).collect::<Vec<_>>(), [92]);
    assert_eq!(h.entry(kept.id).arrivals.cancelled, 1);
}

#[test]
fn pu15_a_first_import_the_history_and_a_receipt_are_no_arrival() {
    let h = harness(None);
    let a = h.account_id;
    h.rules.save(rule(a, vec![from_supplier()], RuleAction::Archive)).unwrap();
    let imported = message(a, 100, "Inbox", "Preventivo");
    h.sync(vec![imported.clone()]);
    let receipt = Email { pec: Some(Box::new(PecInfo { kind: PecKind::Undelivered, ..Default::default() })), ..message(a, 102, "Inbox", "Mancata consegna") };
    h.sync(vec![
        imported,
        // The history still coming in.
        Email { date: NOW - 40 * 86_400, received_at: Some(NOW - 40 * 86_400), ..message(a, 101, "Inbox", "Preventivo") },
        receipt,
        message(a, 103, "Inbox", "Preventivo"),
    ]);
    h.work();
    assert_eq!(h.applied(), [(103, format!("{:?}", RemoteAction::Archive))]);
}

#[test]
fn pu15_a_new_inbox_uid_after_activation_counts_even_when_the_pc_is_an_hour_fast() {
    let h = harness(None);
    let a = h.account_id;
    let received = NOW - 3600;
    let inbox = |number, at| Email { received_at: Some(at), ..message(a, number, "Inbox", "Preventivo") };
    h.rules.save(rule(a, vec![from_supplier()], RuleAction::Archive)).unwrap();
    h.sync(vec![inbox(100, received)]);
    h.sync(vec![]); // An empty list does not erase the last known UID.

    h.clock.0.fetch_add(60_000, Ordering::SeqCst);
    h.sync(vec![
        inbox(99, received + 1), // A lower UID first listed here, even if its receipt is later.
        inbox(100, received),
        inbox(101, received + 60),
        inbox(102, received - 86_400), // An old message with a new UID.
    ]);
    h.sync(vec![Email { remote_uid_validity: Some(8), ..inbox(103, received + 120) }]);
    h.work();
    assert_eq!(h.applied(), [(101, format!("{:?}", RemoteAction::Archive))]);
}

#[test]
fn pu15_the_person_comes_before_a_rule() {
    let h = harness(Some(NOW - 600));
    let a = h.account_id;
    h.rules.save(rule(a, vec![from_supplier()], RuleAction::Archive)).unwrap();
    h.sync(vec![]);
    h.sync(vec![message(a, 110, "Inbox", "Preventivo")]);
    h.undo.queue_mail(h.stored(110).id, "moveToTrash".into(), None).unwrap();
    h.clock.0.fetch_add(60_000, Ordering::SeqCst);
    h.work();
    assert_eq!(h.stored(110).folder, "Trash");
    assert_eq!(h.applied(), [(110, format!("{:?}", RemoteAction::Move("[Gmail]/Trash".into())))]);
    assert_eq!(h.state_of(110), Some(DecisionState::Cancelled));
}

/// The two reach the provider apart: a refusal of what the rule wanted is no failure of the person's.
#[test]
fn pu15_an_action_of_the_person_does_not_fail_with_that_of_a_rule() {
    let h = harness(Some(NOW - 600));
    let a = h.account_id;
    h.rules.save(rule(a, vec![from_supplier()], RuleAction::Archive)).unwrap();
    *h.gateway.forbidden.lock().unwrap() = format!("{:?}", RemoteAction::Archive);
    h.sync(vec![message(a, 118, "Inbox", "Preventivo")]);
    h.undo.queue_mail(h.stored(118).id, "markAsSeen".into(), None).unwrap();
    h.clock.0.fetch_add(60_000, Ordering::SeqCst);
    h.work();
    assert_eq!(h.applied(), [(118, format!("{:?}", RemoteAction::Seen(true)))]);
    assert!(h.stored(118).read && h.context.read().unwrap().undo_actions.is_empty(), "nothing failed for the person");
    assert_eq!(h.state_of(118), Some(DecisionState::Failed));
}

/// While the provider is slow, as in the app: the person is not queued behind what the rules decided.
#[test]
fn pu15_an_action_of_the_person_goes_before_those_of_a_rule() {
    let h = harness(Some(NOW - 600));
    let a = h.account_id;
    let mine = h.seed(vec![Email { from_addr: "altri@x.test".into(), ..message(a, 219, "Inbox", "Personale") }])[0];
    let kept = h.rules.save(rule(a, vec![from_supplier()], RuleAction::Archive)).unwrap();
    h.sync(vec![]);
    h.sync((220..232).map(|number| message(a, number, "Inbox", "Novita")).collect());
    let workers = h.workers();
    let busy = h.gateway.busy.lock().unwrap();
    h.undo.commit_due(&workers).unwrap();
    h.undo.queue_mail(mine, "markAsSeen".into(), None).unwrap();
    h.clock.0.fetch_add(60_000, Ordering::SeqCst);
    h.undo.commit_due(&workers).unwrap();
    h.rules.enable(kept.id, kept.revision, false).unwrap();
    drop(busy);
    h.finish(&workers);
    let numbers: Vec<u64> = h.applied().into_iter().map(|(number, _)| number).collect();
    assert!(numbers.contains(&219) && numbers.len() <= 2, "besides the person's, at most the one that was already going: {numbers:?}");
}

/// As in the app, where the queue hands over at once all that is due: the provider gets nothing more for a rule that was
/// switched off, and the mail of another rule goes on without a word.
#[test]
fn pu15_a_rule_switched_off_leaves_alone_what_waits_behind_the_provider() {
    let h = harness(Some(NOW - 600));
    let a = h.account_id;
    let [kept, other] = [from_supplier(), Condition::Subject { value: "fattura".into() }]
        .map(|condition| h.rules.save(rule(a, vec![condition], RuleAction::Archive)).unwrap());
    h.sync(vec![]);
    let mut arrivals: Vec<Email> = (240..243).map(|number| message(a, number, "Inbox", "Novita")).collect();
    arrivals.extend((243..245).map(|number| Email { from_addr: "altri@x.test".into(), ..message(a, number, "Inbox", "Fattura") }));
    h.sync(arrivals);
    h.announced();
    let workers = h.workers();
    let busy = h.gateway.busy.lock().unwrap();
    h.undo.commit_due(&workers).unwrap();
    h.rules.enable(kept.id, kept.revision, false).unwrap();
    drop(busy);
    h.finish(&workers);
    let numbers: Vec<u64> = h.applied().into_iter().map(|(number, _)| number).collect();
    assert!(numbers.ends_with(&[243, 244]) && numbers.len() <= 3, "at most the one that was already going: {numbers:?}");
    let mut told = h.announced();
    told.sort();
    assert_eq!(told, (240..243).filter(|number| !numbers.contains(number)).collect::<Vec<u64>>(), "they stay in sight");
    let [off, on] = [kept.id, other.id].map(|id| h.entry(id).arrivals);
    assert_eq!((off.done, off.cancelled, on.done), (numbers.len() - 2, 5 - numbers.len(), 2));
}

/// Nor is there anything to announce of an arrival that the person deleted while it waited behind the provider.
#[test]
fn pu15_what_the_person_dealt_with_is_not_announced() {
    let h = harness(Some(NOW - 600));
    let a = h.account_id;
    h.rules.save(rule(a, vec![from_supplier()], RuleAction::Archive)).unwrap();
    h.sync(vec![]);
    h.sync((246..248).map(|number| message(a, number, "Inbox", "Novita")).collect());
    let workers = h.workers();
    let busy = h.gateway.busy.lock().unwrap();
    h.undo.commit_due(&workers).unwrap();
    h.undo.queue_mail(h.stored(247).id, "moveToTrash".into(), None).unwrap();
    h.clock.0.fetch_add(60_000, Ordering::SeqCst);
    drop(busy);
    h.finish(&workers);
    assert_eq!([246, 247].map(|number| h.stored(number).folder), ["Archive", "Trash"]);
    assert!(h.announced().is_empty());
}

/// What the person does to a message is never undone by a rule that comes late, nor taken for an arrival.
#[test]
fn pu15_a_rule_gives_way_to_what_the_person_did() {
    let h = harness(Some(NOW - 600));
    let a = h.account_id;
    h.rules.save(rule(a, vec![from_supplier()], RuleAction::Seen)).unwrap();
    h.sync(vec![message(a, 111, "Spam", "Preventivo"), message(a, 112, "Inbox", "Preventivo")]);
    h.refuse(112, UNREACHABLE);
    h.work();
    assert_eq!(h.state_of(112), Some(DecisionState::Queued), "it is tried again later");
    h.undo.queue_mail(h.stored(112).id, "markAsUnseen".into(), None).unwrap();
    assert_eq!(h.state_of(112), Some(DecisionState::Cancelled));
    // Taken out of the junk mail, by the person or by another program.
    h.sync(vec![message(a, 111, "Inbox", "Preventivo"), message(a, 112, "Inbox", "Preventivo")]);
    h.recover();
    h.work();
    assert_eq!(h.applied(), [(112, format!("{:?}", RemoteAction::Seen(false)))]);
    assert_eq!(([111, 112].map(|number| h.stored(number).read), h.state_of(111)), ([false; 2], None));
}

#[test]
fn pu15_a_rule_that_could_not_decide_gives_way_too() {
    let h = harness(Some(NOW - 600));
    let a = h.account_id;
    h.rules.save(rule(a, vec![Condition::Attachment], RuleAction::Seen)).unwrap();
    let listed = |attachments: Vec<Attachment>| Email { remote_only: true, attachments_unknown: attachments.is_empty(), attachments, ..message(a, 119, "Inbox", "Preventivo") };
    h.sync(vec![listed(Vec::new())]);
    assert_eq!(h.state_of(119), Some(DecisionState::Waiting));
    h.undo.queue_mail(h.stored(119).id, "markAsUnseen".into(), None).unwrap();
    h.clock.0.fetch_add(60_000, Ordering::SeqCst);
    h.work();
    h.sync(vec![listed(vec![Attachment { name: "Preventivo.pdf".into(), ..Default::default() }])]);
    h.work();
    assert!(!h.stored(119).read, "the person wanted it unread");
}

/// Opening a message is just what the first rule may ask for: the ones after it still have their turn.
#[test]
fn pu15_opening_a_message_that_waits_leaves_it_to_the_next_rule() {
    let h = harness(Some(NOW - 600));
    let a = h.account_id;
    h.rules.save(rule(a, vec![Condition::AttachmentName { value: "fattura".into() }], RuleAction::Seen)).unwrap();
    h.rules.save(rule(a, vec![from_supplier()], label())).unwrap();
    let listed = |attachments: Vec<Attachment>| Email { remote_only: true, attachments_unknown: attachments.is_empty(), attachments, ..message(a, 121, "Inbox", "Documenti") };
    h.sync(vec![listed(Vec::new())]);
    assert_eq!(h.state_of(121), Some(DecisionState::Waiting));
    h.undo.queue_mail(h.stored(121).id, "markAsSeen".into(), None).unwrap();
    h.clock.0.fetch_add(60_000, Ordering::SeqCst);
    h.work();
    h.sync(vec![listed(vec![Attachment { name: "Foto.jpg".into(), ..Default::default() }])]);
    h.work();
    assert_eq!(h.stored(121).labels, [LABEL]);
}

/// The person acts on a message while the provider has what a rule wanted: when the connection fails, it is not asked
/// again after what the person did.
#[test]
fn pu15_a_rule_gives_way_also_when_the_provider_has_its_action() {
    let h = harness(Some(NOW - 600));
    let a = h.account_id;
    h.rules.save(rule(a, vec![from_supplier()], RuleAction::Seen)).unwrap();
    h.refuse(122, UNREACHABLE);
    h.sync(vec![message(a, 122, "Inbox", "Preventivo")]);
    let (undo, id) = (h.undo.clone(), h.stored(122).id);
    h.meanwhile(move |_| drop(undo.queue_mail(id, "markAsUnseen".into(), None).unwrap()));
    h.work();
    h.recover();
    h.work();
    assert_eq!(h.applied(), [(122, format!("{:?}", RemoteAction::Seen(false)))]);
    assert_eq!((h.stored(122).read, h.state_of(122)), (false, Some(DecisionState::Cancelled)));
}

/// The history and the search index write messages too, and not every sync lists what they wrote.
#[test]
fn pu15_an_arrival_is_decided_whoever_wrote_it_first() {
    let mut h = harness(Some(NOW - 600));
    let a = h.account_id;
    h.rules.save(rule(a, vec![from_supplier()], RuleAction::Archive)).unwrap();
    h.sync(vec![]);
    h.seed(vec![message(a, 113, "Inbox", "Preventivo"), message(a, 114, "Inbox", "Preventivo"), Email { date: NOW - 40 * 86_400, ..message(a, 115, "Inbox", "Preventivo") }]);
    // Qamille closed before any sync saw them.
    h.restart();
    h.sync(vec![message(a, 113, "Inbox", "Preventivo")]);
    h.work();
    assert_eq!([113, 114, 115].map(|number| h.stored(number).folder), ["Archive", "Archive", "Inbox"]);
    assert_eq!(h.applied().len(), 2);
}

#[test]
fn pu15_a_turn_to_wait_for_is_no_failure() {
    let h = harness(Some(NOW - 600));
    let a = h.account_id;
    h.rules.save(rule(a, vec![from_supplier()], RuleAction::Archive)).unwrap();
    h.sync(vec![]);
    h.announced();
    h.refuse(116, FULL);
    h.sync(vec![message(a, 116, "Inbox", "Preventivo")]);
    h.work();
    assert!(h.announced().is_empty(), "nothing went wrong, and it is about to leave the Inbox");
    assert_eq!(h.state_of(116), Some(DecisionState::Queued));
    h.recover();
    h.work();
    assert_eq!(h.stored(116).folder, "Archive");
    assert!(h.announced().is_empty());
}

#[test]
fn pu15_a_mailbox_that_does_not_answer_does_not_hold_the_others() {
    let h = harness(Some(NOW - 600));
    let run = |account_id, numbers: std::ops::Range<u32>| {
        h.seed(numbers.map(|number| message(account_id, number, "Inbox", "Preventivo")).collect());
        let kept = h.rules.save(rule(account_id, vec![from_supplier()], RuleAction::Seen)).unwrap();
        let preview = h.rules.preview(kept.clone()).unwrap();
        h.rules.apply(preview.token).unwrap();
        h.work();
        h.entry(kept.id).run.unwrap()
    };
    (200..208).for_each(|number| h.refuse(number, UNREACHABLE));
    assert_eq!(run(h.account_id, 200..208).pending, 8);
    // Its own earlier message has the same sender (`harness`).
    assert_eq!(run(h.other_id, 210..218).done, 9);
}

#[test]
fn pu15_a_mailbox_that_goes_takes_what_its_rules_had_to_do() {
    let h = harness(Some(NOW - 600));
    let a = h.account_id;
    let kept = h.rules.save(rule(a, vec![from_supplier()], RuleAction::Archive)).unwrap();
    h.sync(vec![]);
    h.sync(vec![message(a, 117, "Inbox", "Preventivo")]);
    h.context.update(|store| {
        store.detach_mailbox(a, NOW);
        Ok(())
    }).unwrap();
    h.work();
    let store = h.context.read().unwrap();
    assert!(h.applied().is_empty() && store.undo_actions.is_empty() && store.rule_decisions.is_empty());
    // The rule stays, says why it cannot act, and can be given another mailbox.
    assert_eq!(h.entry(kept.id).problem, Some("The mailbox of this rule is no longer connected. Choose another one."));
    h.rules.save(Rule { account_id: h.other_id, ..kept }).unwrap();
}

/// In the archive of the app the messages stay in SQLite: a rule asks for those it needs.
#[test]
fn pu15_a_rule_never_reads_the_whole_archive() {
    let scratch = Scratch::new();
    let archive = Arc::new(SqliteStoreRepository::open(scratch.db()).unwrap());
    let h = harness_on(Some(NOW - 600), |store| {
        save(archive.as_ref(), &store);
        archive.clone()
    });
    let a = h.account_id;
    h.seed((300..320).map(|number| message(a, number, "Inbox", "Preventivo")).collect());
    let whole = archive.whole_reads();
    let kept = h.rules.save(rule(a, vec![from_supplier()], RuleAction::Archive)).unwrap();
    h.sync(vec![]);
    h.sync(vec![message(a, 320, "Inbox", "Preventivo")]);
    h.work();
    let preview = h.rules.preview(kept.clone()).unwrap();
    assert_eq!((h.entry(kept.id).arrivals.done, counts(&preview)), (1, [20, 1, 0, 0, 0]));
    h.rules.apply(preview.token).unwrap();
    h.work();
    let run = h.entry(kept.id).run.unwrap();
    assert_eq!(run.done, 20);
    assert_eq!(h.rules.take_back(kept.id, run.run).unwrap(), 20);
    h.work();
    assert_eq!(h.entry(kept.id).run.unwrap().undone, 20);
    assert_eq!(archive.whole_reads(), whole);
    assert_eq!([300, 319, 320].map(|number| h.stored(number).folder), ["Inbox", "Inbox", "Archive"]);
}

/// The process of the assistants syncs too, and has no queue: it notes the messages for the app.
#[test]
fn pu15_mail_another_process_brought_in_is_decided_by_the_app() {
    let h = harness(Some(NOW - 600));
    let a = h.account_id;
    h.rules.save(rule(a, vec![from_supplier()], RuleAction::Archive)).unwrap();
    let assistants = MailService::new(h.context.clone());
    *h.gateway.batch.lock().unwrap() = vec![message(a, 120, "Inbox", "Preventivo")];
    assistants.sync().unwrap();
    assert_eq!(h.state_of(120), Some(DecisionState::Waiting));
    assert!(h.context.read().unwrap().undo_actions.is_empty());
    h.sync(vec![message(a, 120, "Inbox", "Preventivo")]);
    h.work();
    assert_eq!(h.stored(120).folder, "Archive");
}

#[test]
fn pu15_a_lost_answer_is_told_by_the_next_sync() {
    let h = harness(Some(NOW - 600));
    let a = h.account_id;
    h.rules.save(rule(a, vec![from_supplier()], RuleAction::Archive)).unwrap();
    h.sync(vec![]);
    h.announced();
    h.refuse(132, LOST);
    h.sync(vec![message(a, 132, "Inbox", "Preventivo")]);
    h.work();
    assert_eq!((h.announced(), h.state_of(132)), (vec![132], Some(DecisionState::Uncertain)));
    h.recover();
    h.work();
    assert!(h.applied().is_empty(), "not repeated blindly");
    h.sync(vec![message(a, 132, "Inbox", "Preventivo")]);
    h.work();
    assert_eq!((h.applied().len(), h.state_of(132)), (1, Some(DecisionState::Done)));
}

/// The rule asks for something else since: what it asked for before is not done again.
#[test]
fn pu15_a_lost_answer_is_not_asked_again_for_a_rule_that_changed() {
    let h = harness(Some(NOW - 600));
    let a = h.account_id;
    let kept = h.rules.save(rule(a, vec![from_supplier()], RuleAction::Archive)).unwrap();
    h.refuse(133, LOST);
    h.sync(vec![message(a, 133, "Inbox", "Preventivo")]);
    h.work();
    assert_eq!(h.state_of(133), Some(DecisionState::Uncertain));
    h.recover();
    h.rules.save(Rule { action: RuleAction::Seen, ..kept }).unwrap();
    let next = || {
        h.sync(vec![message(a, 133, "Inbox", "Preventivo")]);
        h.work();
        (h.applied().len(), h.stored(133).folder, h.state_of(133))
    };
    assert_eq!(next(), (0, "Inbox".to_owned(), Some(DecisionState::Cancelled)));
    // The same when the answer is lost after the change.
    h.context.update(|store| {
        store.rule_decisions[0].state = DecisionState::Uncertain;
        Ok(())
    }).unwrap();
    assert_eq!(next(), (0, "Inbox".to_owned(), Some(DecisionState::Cancelled)));
    // The first build with the rules left the reason of a retry beside what was stopped: the message the person archived
    // since is no work of the rule.
    let id = h.stored(133).id;
    h.context.update(|store| {
        let decision = &mut store.rule_decisions[0];
        (decision.revision, decision.error) = (1, Some(UNREACHABLE.1.into()));
        store.email_mut(id).unwrap().folder = "Archive".into();
        Ok(())
    }).unwrap();
    h.sync(vec![message(a, 133, "Archive", "Preventivo")]);
    assert_eq!(h.state_of(133), Some(DecisionState::Cancelled));
}

/// Qamille stayed closed for days: what is about to happen to the mail that comes in can still be stopped.
#[test]
fn pu15_a_burst_of_new_mail_goes_a_few_at_a_time() {
    let h = harness(Some(NOW - 600));
    let a = h.account_id;
    let kept = h.rules.save(rule(a, vec![from_supplier()], RuleAction::Archive)).unwrap();
    h.sync(vec![]);
    h.sync((140..152).map(|number| message(a, number, "Inbox", "Novita")).collect());
    assert_eq!(h.entry(kept.id).arrivals.pending, 12);
    // The provider is answering for those that are in the queue.
    let going = h.context.update(|store| {
        store.undo_actions.iter_mut().for_each(|action| action.status = UndoStatus::Committing);
        Ok(store.undo_actions.len())
    }).unwrap();
    assert_eq!(going, 5);
    h.announced();
    h.rules.enable(kept.id, kept.revision, false).unwrap();
    let arrivals = h.entry(kept.id).arrivals;
    assert_eq!((arrivals.pending, arrivals.cancelled), (5, 7));
    assert_eq!(h.announced().len(), 7, "the others stay in sight, and are announced");
}

#[test]
fn pu15_new_mail_does_not_wait_for_an_application_to_earlier_mail() {
    let h = harness(Some(NOW - 600));
    let a = h.account_id;
    h.seed((160..172).map(|number| message(a, number, "Inbox", "Preventivo")).collect());
    let kept = h.rules.save(rule(a, vec![from_supplier()], RuleAction::Archive)).unwrap();
    let preview = h.rules.preview(kept.clone()).unwrap();
    h.rules.apply(preview.token).unwrap();
    h.sync(vec![message(a, 180, "Inbox", "Preventivo")]);
    h.work();
    let numbers: Vec<u64> = h.applied().into_iter().map(|(number, _)| number).collect();
    assert_eq!((numbers.len(), numbers[5]), (13, 180), "right after the five that were in the queue");
    assert_eq!(h.entry(kept.id).run.unwrap().done, 12);
}

#[test]
fn pu15_new_mail_does_not_wait_for_what_is_being_taken_back() {
    let h = harness(Some(NOW - 600));
    let a = h.account_id;
    let kept = h.rules.save(rule(a, vec![from_supplier()], RuleAction::Archive)).unwrap();
    h.sync(vec![]);
    h.sync((640..652).map(|number| message(a, number, "Inbox", "Novita")).collect());
    h.work();
    assert_eq!(h.rules.take_back(kept.id, 0).unwrap(), 12);
    h.sync(vec![message(a, 653, "Inbox", "Preventivo")]);
    h.work();
    let numbers: Vec<u64> = h.applied().into_iter().map(|(number, _)| number).collect();
    assert_eq!((numbers.len(), numbers[17]), (25, 653), "right after the five that were in the queue");
}

/// Someone else archives a message while it waits for its turn: a later failure does not announce it.
#[test]
fn pu15_a_message_that_needs_nothing_more_is_not_announced() {
    let h = harness(Some(NOW - 600));
    let a = h.account_id;
    h.rules.save(rule(a, vec![from_supplier()], RuleAction::Archive)).unwrap();
    h.sync(vec![]);
    h.sync((190..196).map(|number| message(a, number, "Inbox", "Novita")).collect());
    assert_eq!(h.state_of(195), Some(DecisionState::Planned));
    h.sync(vec![message(a, 195, "Archive", "Novita")]);
    h.announced();
    h.refuse(194, REFUSED);
    h.work();
    assert_eq!(h.state_of(195), Some(DecisionState::Already));
    assert_eq!(h.announced(), [194]);
}

/// Qamille closed while the provider was answering: the next sync says whether it happened.
#[test]
fn pu15_an_answer_nobody_saw_is_told_by_the_next_sync() {
    let mut h = harness(Some(NOW - 600));
    let a = h.account_id;
    h.rules.save(rule(a, vec![from_supplier()], RuleAction::Archive)).unwrap();
    h.sync(vec![]);
    h.sync(vec![message(a, 130, "Inbox", "Preventivo"), message(a, 131, "Inbox", "Preventivo")]);
    h.announced();
    h.context.update(|store| {
        store.undo_actions.iter_mut().for_each(|action| action.status = UndoStatus::Committing);
        Ok(())
    }).unwrap();
    h.restart();
    let mut told = h.announced();
    told.sort();
    assert_eq!(told, [130, 131]);
    h.work();
    assert!(h.applied().is_empty(), "not repeated blindly");
    assert_eq!(h.state_of(130), Some(DecisionState::Uncertain));
    // One had been archived, the other is still in the Inbox.
    h.sync(vec![message(a, 130, "Archive", "Preventivo"), message(a, 131, "Inbox", "Preventivo")]);
    h.work();
    assert_eq!(h.applied(), [(131, format!("{:?}", RemoteAction::Archive))]);
    assert_eq!([130, 131].map(|number| h.state_of(number)), [Some(DecisionState::Done); 2]);
}
