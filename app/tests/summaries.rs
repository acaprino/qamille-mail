//! The summaries of the conversations (phase 5 of the plan of 27 December 2026; C8, and C6 with a summary that
//! looks like the answer): nothing is asked without consent, a summary only suggests where to look, and it goes
//! with what it was written from. The service that writes them is a fake one that counts what it is given.
//!
//! The last ones are of phase 7: conversations, vectors and summaries come one at a time, a copy of the folder has
//! all of them, and what is made from the mail can be thrown away and made again.
//!
//! The indexes are written under `QAMILLE_DATA`, which is of the whole process: the tests take turns.
use qamille::{
    application::{
        AppError, AppResult, ServiceContext,
        assistant::{Answer, AssistantService},
        compute::codes,
        indexing_ports::IndexContent,
        mail::{MailQuery, MailService},
        ports::*,
        summaries::{Asked, SummaryService, SummaryStatus},
    },
    domain::{
        embedding::Metric,
        search::ParsedQuery,
        summary::{self, Generator},
    },
    infrastructure::{
        fake_compute::{FakeCompute, profile},
        gateways::LocalSearch,
        sqlite_store::SqliteStoreRepository,
        summary_store::LocalSummaries,
    },
    model::*,
};
use std::sync::{
    Arc, Mutex, MutexGuard, PoisonError,
    atomic::{AtomicBool, AtomicI64, Ordering},
};

#[path = "support/conversation_sample.rs"]
mod sample;
#[path = "support/quiet_context.rs"]
mod quiet_context;
#[path = "support/saved_conversations.rs"]
mod saved_conversations;
use quiet_context::TestClock;
use sample::{CERTIFIED, WORK, id, mail};
use saved_conversations::{Scratch, assert_saved, build, save};

static TURN: Mutex<()> = Mutex::new(());
const HOUR: i64 = 3_600;
const DAY: i64 = 24 * HOUR;
const SERVICE: &str = "Prova · https://ia.example.invalid";
/// It has a word that no message has: «ribasso».
const LINES: &str = "- Giulia propone 15.000 € per il cantiere [301]\n- Ribasso accettato: 12.500 € [302, 303]\nI lavori cominciano lunedì [304]";

type Act = Box<dyn FnOnce() + Send>;
struct Writer {
    generator: Mutex<Option<Generator>>,
    answer: Mutex<Result<String, String>>,
    /// The conversations it was given to summarise.
    read: Mutex<Vec<String>>,
    /// What the questions gave it to read.
    given: Mutex<Vec<String>>,
    /// Done while it writes the next summary.
    meanwhile: Mutex<Option<Act>>,
}
impl Default for Writer {
    fn default() -> Self {
        Self { generator: Mutex::new(Some(generator(SERVICE))), answer: Mutex::new(Ok(LINES.into())), read: Mutex::default(), given: Mutex::default(), meanwhile: Mutex::default() }
    }
}
fn generator(service: &str) -> Generator {
    Generator { service: service.into(), model: "modello".into() }
}
impl AssistantGateway for Writer {
    fn summarize(&self, _: &Settings, kind: &str, text: &str) -> AppResult<String> {
        assert_eq!(kind, summary::KIND);
        self.read.lock().unwrap().push(text.into());
        if let Some(act) = self.meanwhile.lock().unwrap().take() {
            act();
        }
        self.answer.lock().unwrap().clone().map_err(AppError::external)
    }
    fn reply(&self, _: &Settings, _: &Email, _: &str) -> AppResult<String> {
        panic!("nobody asked for a reply")
    }
    fn ask(&self, _: &Settings, _: &str, context: &str) -> AppResult<String> {
        self.given.lock().unwrap().push(context.into());
        Ok("answer".into())
    }
    fn classify(&self, _: &Settings, _: &Email, _: &[String]) -> AppResult<(Category, Vec<String>)> {
        panic!("nobody asked for a label")
    }
    fn generator(&self, _: &Settings) -> Option<Generator> {
        self.generator.lock().unwrap().clone()
    }
}

/// The provider, that gives the text of the messages that are not on this computer.
#[derive(Default)]
struct Mailbox {
    /// Why it does not answer.
    down: Mutex<Option<String>>,
    asked: Mutex<Vec<u64>>,
}
impl MailGateway for Mailbox {
    fn load_body(&self, _: &Account, email: &Email) -> AppResult<Email> {
        if let Some(reason) = &*self.down.lock().unwrap() {
            return Err(AppError::external(reason));
        }
        self.asked.lock().unwrap().push(email.id);
        Ok(Email { body: format!("Testo scaricato {}.", email.id), ..email.clone() })
    }
    fn sync(&self, _: &Account) -> AppResult<SyncBatch> {
        panic!("the provider was asked for mail")
    }
    fn apply(&self, _: &Account, _: u32, _: RemoteAction) -> AppResult<()> {
        panic!("the provider's mail was changed")
    }
    fn send(&self, _: &Account, _: &str, _: OutgoingMessage) -> AppResult<()> {
        panic!("a message was sent")
    }
    fn check_login(&self, _: &Account) -> AppResult<()> {
        panic!("somebody signed in")
    }
}

struct App {
    repository: Arc<SqliteStoreRepository>,
    clock: Arc<TestClock>,
    mailbox: Arc<Mailbox>,
    compute: Arc<FakeCompute>,
    context: Arc<ServiceContext>,
    search: Arc<LocalSearch>,
    writer: Arc<Writer>,
    summaries: SummaryService,
    scratch: Scratch,
    _turn: MutexGuard<'static, ()>,
}
impl App {
    /// The negotiation of the guide a few hours after its last message, one message alone, and the same words in a
    /// certified conversation.
    fn new() -> App {
        let mut store = sample::store();
        store.accounts[0].search_index.enabled = true;
        store.accounts[1].provider_id = "pec".into();
        store.emails = sample::negotiation().into();
        let last = store.email(id::START).unwrap().date;
        let certified = |id, answers, body: &str| Email { body: body.into(), ..mail(id, CERTIFIED, "Inbox", &format!("riservata-{id}@legal"), answers, last) };
        store.emails.push(mail(390, WORK, "Inbox", "sola@x", "", last));
        store.emails.push(certified(400, "", "Copia riservata del preventivo PRV-418."));
        store.emails.push(certified(401, "riservata-400@legal", "Ricevuta, riservata."));
        Self::with(&store, last + 4 * HOUR)
    }
    fn with(store: &Store, now: i64) -> App {
        let turn = TURN.lock().unwrap_or_else(PoisonError::into_inner);
        let scratch = Scratch::new();
        std::fs::write(scratch.0.join("store-engine.txt"), "sqlite").unwrap();
        let app = Self::start(scratch, now, Arc::default(), Arc::default(), turn);
        save(app.repository.as_ref(), store);
        build(&app.repository, now, 250);
        app
    }
    /// Qamille starts on the folder of `scratch`.
    fn start(scratch: Scratch, now: i64, compute: Arc<FakeCompute>, writer: Arc<Writer>, turn: MutexGuard<'static, ()>) -> App {
        // The tests of this file read it only while they hold the turn.
        unsafe { std::env::set_var("QAMILLE_DATA", &scratch.0) };
        let repository = Arc::new(SqliteStoreRepository::open(scratch.db()).unwrap());
        let clock = Arc::new(TestClock(AtomicI64::new(now)));
        let mut context = Arc::into_inner(quiet_context::context_with(repository.clone(), clock.clone())).unwrap();
        context.compute = compute.clone();
        let mailbox = Arc::<Mailbox>::default();
        context.mail = mailbox.clone();
        let context = Arc::new(context);
        let search = Arc::new(LocalSearch::new(compute.clone()));
        let summaries = service(&context, &writer, &scratch);
        App { repository, clock, mailbox, compute, context, search, writer, summaries, scratch, _turn: turn }
    }
    /// Words and vectors of all the mail.
    fn indexed(self) -> Self {
        let store = self.repository.read().unwrap();
        for email in store.emails.iter() {
            let content = IndexContent { email: Email::clone(email), media: vec![], warnings: vec![] };
            assert!(self.search.index_document(&store, &content, &AtomicBool::new(false)).unwrap().indexed);
        }
        self
    }
    /// Turned on for the ordinary account, and all that there is to write is written.
    fn written(self) -> Self {
        self.summaries.configure(WORK, Some(SERVICE.into()), false).unwrap();
        self.work();
        assert_eq!(self.requests(), 1);
        self
    }
    /// The steps there are to do; how many they were.
    fn work(&self) -> usize {
        let mut steps = 0;
        while self.summaries.step().unwrap() {
            steps += 1;
            assert!(steps < 500, "the summaries never end");
        }
        steps
    }
    fn later(&self, seconds: i64) {
        self.clock.0.fetch_add(seconds, Ordering::SeqCst);
    }
    /// Steps after the queue is made again and the conversations are quiet.
    fn work_later(&self) -> usize {
        self.later(summary::QUIET + 60);
        self.work()
    }
    fn requests(&self) -> usize {
        self.writer.read.lock().unwrap().len()
    }
    fn change(&self, change: impl Fn(&mut Store)) {
        self.repository.transaction(&mut |store| { change(store); Ok(()) }).unwrap();
    }
    fn status(&self, account: u32) -> SummaryStatus {
        self.summaries.status().unwrap().into_iter().find(|status| status.account_id == account).unwrap()
    }
    fn state(&self) -> &'static str {
        self.status(WORK).state
    }
    fn ask(&self, question: &str) -> Answer {
        AssistantService::new(self.context.clone(), self.writer.clone(), self.search.clone())
            .with_summaries(self.summaries.clone())
            .ask(question)
            .unwrap()
    }
    fn given(&self) -> String {
        self.writer.given.lock().unwrap().last().unwrap().clone()
    }
    fn listed(&self, search: &str) -> Vec<u64> {
        let mail = MailService::new(self.context.clone()).with_search_index(self.search.clone());
        mail.list(MailQuery { search: search.into(), ..Default::default() }).unwrap().items.iter().map(|row| row.id).collect()
    }
    fn file(&self, account: u32) -> std::path::PathBuf {
        self.scratch.0.join(format!("conversation-summaries/{account}.sqlite"))
    }
}
fn service(context: &Arc<ServiceContext>, writer: &Arc<Writer>, scratch: &Scratch) -> SummaryService {
    SummaryService::new(context.clone(), writer.clone(), Arc::new(LocalSummaries::new(scratch.0.clone())))
}
fn ids(hits: &[SearchHit]) -> Vec<u64> {
    hits.iter().map(|hit| hit.email_id).collect()
}

#[test]
fn c8_without_consent_nothing_is_asked_and_the_mail_is_found_as_before() {
    let app = App::new().indexed();
    for _ in 0..3 {
        assert_eq!(app.work_later(), 0);
    }
    assert_eq!(app.requests(), 0);
    assert!(!app.scratch.0.join("conversation-summaries").exists());
    let status = app.status(WORK);
    assert_eq!((status.state, status.conversations, status.agreed), ("off", 1, None));
    assert_eq!(status.generator, Some(generator(SERVICE)), "who would read the mail is known before the person agrees");
    // The certified account is not among those that can be turned on.
    assert_eq!(app.summaries.status().unwrap().len(), 1);
    assert_eq!(app.summaries.configure(CERTIFIED, Some(SERVICE.into()), false).unwrap_err().code, "not_found");
    assert!(app.summaries.of(id::QUOTE).unwrap().is_none());
    assert_eq!(app.listed("PRV-418 in:inbox").len(), 3);
    assert!(app.ask("Qual è il totale del preventivo PRV-418?").sources.len() >= 3);
}

#[test]
fn c8_without_a_service_or_with_its_quota_used_up_the_search_goes_on() {
    let app = App::new().indexed();
    *app.writer.generator.lock().unwrap() = None;
    // Nobody can agree to a service that is not there.
    assert_eq!(app.summaries.configure(WORK, Some(SERVICE.into()), false).unwrap_err().code, "validation");
    *app.writer.generator.lock().unwrap() = Some(generator(SERVICE));
    app.summaries.configure(WORK, Some(SERVICE.into()), false).unwrap();
    *app.writer.generator.lock().unwrap() = None;
    assert_eq!((app.work_later(), app.requests(), app.state()), (0, 0, "needs_service"));

    *app.writer.generator.lock().unwrap() = Some(generator(SERVICE));
    *app.writer.answer.lock().unwrap() = Err("quota".into());
    assert_eq!(app.work_later(), 1);
    assert_eq!((app.requests(), app.state()), (1, "retrying"));
    assert_eq!(app.status(WORK).notice.as_deref(), Some("quota"));
    assert_eq!(app.work(), 0, "the service rests after a failure");
    let answer = app.ask("Qual è il totale del preventivo PRV-418?");
    assert!(ids(&answer.sources).contains(&id::AGREEMENT));
    assert_eq!(answer.coverage.meaning, Some(5), "the messages of the ordinary account");
    assert_eq!(app.listed("PRV-418 in:inbox").len(), 3);
    // Every failure waits longer, and after the last one only a change of the conversation asks again.
    for _ in 0..40 {
        app.later(DAY / 2);
        app.work();
    }
    assert_eq!(app.requests(), 5);
    assert_eq!((app.status(WORK).waiting, app.status(WORK).failed), (0, 1));
    *app.writer.answer.lock().unwrap() = Ok(LINES.into());
    let now = app.clock.0.load(Ordering::SeqCst);
    app.change(|store| store.emails.push(mail(305, WORK, "Inbox", "prv-5@cantiere", "prv-4@cantiere", now)));
    app.work_later();
    assert_eq!((app.requests(), app.state()), (6, "ready"));
}

#[test]
fn a_summary_is_written_once_for_what_a_conversation_says() {
    let app = App::new().written();
    let read = app.writer.read.lock().unwrap()[0].clone();
    let at = |text: &str| read.find(text).unwrap_or_else(|| panic!("«{text}» is missing from: {read}"));
    assert!(at("Message [301]") < at("15.000 €") && at("15.000 €") < at("Message [302]") && at("Message [303]") < at("Message [304]"));
    assert!(!read.contains("riservata") && !read.contains("[390]"), "{read}");
    assert_eq!(app.state(), "ready");
    let shown = app.summaries.of(id::DISCOUNT).unwrap().unwrap();
    let lines: Vec<(&str, Vec<u64>)> = shown.lines.iter().map(|line| (line.text.as_str(), line.messages.iter().map(|source| source.id).collect())).collect();
    assert_eq!(
        lines,
        [
            ("Giulia propone 15.000 € per il cantiere", vec![id::QUOTE]),
            ("Ribasso accettato: 12.500 €", vec![id::DISCOUNT, id::AGREEMENT]),
            ("I lavori cominciano lunedì", vec![id::START]),
        ]
    );
    // What is done to a message does not change what it says.
    app.change(|store| {
        for email in store.emails.iter_mut() {
            email.read = !email.read;
            email.labels = vec!["Viaggi".into()];
        }
        store.emails.by_id_mut(id::QUOTE).unwrap().folder = "Archive".into();
    });
    assert_eq!(app.work_later(), 0);
    // Another start of the program: what was written is there.
    let again = service(&app.context, &app.writer, &app.scratch);
    assert!(!again.step().unwrap() && again.of(id::START).unwrap().is_some());
    assert_eq!(app.requests(), 1);
}

#[test]
fn answers_that_follow_each_other_quickly_cost_one_summary() {
    let app = App::new().written();
    for n in 0..3 {
        let date = app.clock.0.load(Ordering::SeqCst);
        app.change(|store| store.emails.push(mail(310 + n, WORK, "Inbox", &format!("ancora-{n}@x"), "prv-4@cantiere", date)));
        // The queue is made again while the conversation is still talking.
        app.later(120);
        assert_eq!(app.work(), 0);
    }
    assert!(app.summaries.of(id::QUOTE).unwrap().is_none(), "the summary of before does not know the last messages");
    assert_eq!(app.status(WORK).waiting, 1);
    app.work_later();
    assert_eq!(app.requests(), 2);
    assert!(app.summaries.of(312).unwrap().is_some());
}

#[test]
fn a_conversation_that_talks_again_waits_until_it_is_quiet() {
    let app = App::new().written();
    let answer = |id: u64| {
        let date = app.clock.0.load(Ordering::SeqCst);
        app.change(|store| store.emails.push(mail(id, WORK, "Inbox", &format!("ancora-{id}@x"), "prv-4@cantiere", date)));
    };
    answer(310);
    app.later(summary::QUIET - 10);
    assert_eq!(app.work(), 0);
    // Its time has come, and it has just said something that the queue of ten seconds ago does not know.
    app.later(10);
    answer(311);
    app.work();
    assert_eq!(app.requests(), 1);
    app.work_later();
    assert_eq!(app.requests(), 2);
    assert!(app.summaries.of(311).unwrap().is_some());
}

#[test]
fn neither_a_date_to_come_nor_a_clock_put_back_stops_the_summaries() {
    let app = App::new().written();
    let now = app.clock.0.load(Ordering::SeqCst);
    app.change(|store| store.emails.push(mail(310, WORK, "Inbox", "ancora-310@x", "prv-4@cantiere", now + 30 * DAY)));
    app.later(60);
    assert_eq!(app.work(), 0, "it waits to be quiet as the others");
    app.work_later();
    assert_eq!(app.requests(), 2);
    app.later(-DAY);
    app.change(|store| store.emails.push(mail(311, WORK, "Inbox", "ancora-311@x", "prv-4@cantiere", now - DAY)));
    app.work();
    app.work_later();
    assert_eq!(app.requests(), 3);
}

#[test]
fn of_a_long_conversation_the_service_reads_the_latest_messages_and_no_other_is_downloaded() {
    let now = 1_772_528_400 + 30 * DAY;
    for (subject, most) in [("Cantiere".to_owned(), summary::MESSAGES), ("lungo ".repeat(300), 25)] {
        let mut store = sample::store();
        store.emails = (0..300u64)
            .map(|n| {
                let answers = if n == 0 { String::new() } else { format!("lunga-{}@x", n - 1) };
                let email = mail(1_000 + n, WORK, "Inbox", &format!("lunga-{n}@x"), &answers, now - DAY + n as i64 * 60);
                let there = n % 2 == 1;
                Email { subject: subject.clone(), remote_only: there, body: if there { String::new() } else { "parola ".repeat(500) }, ..email }
            })
            .collect::<Vec<_>>()
            .into();
        let app = App::with(&store, now);
        *app.writer.answer.lock().unwrap() = Ok("Del primo [1000]\nDell’ultimo [1299]".into());
        app.summaries.configure(WORK, Some(SERVICE.into()), false).unwrap();
        app.work();
        let read = app.writer.read.lock().unwrap()[0].clone();
        assert!(read.chars().count() <= summary::CHARACTERS, "{}", read.chars().count());
        let messages: Vec<u64> = (1_000..1_300).filter(|id| read.contains(&format!("Message [{id}]"))).collect();
        assert!((10..=most).contains(&messages.len()) && messages == (1_300 - messages.len() as u64..1_300).collect::<Vec<_>>(), "{messages:?}");
        assert!(read.contains("Testo scaricato 1299."));
        assert_eq!(*app.mailbox.asked.lock().unwrap(), messages.iter().copied().filter(|id| id % 2 == 1).collect::<Vec<_>>());
        // It is about the whole conversation, and a line about what the service did not read is not believed.
        let shown = app.summaries.of(1_000).unwrap().unwrap();
        assert_eq!(shown.lines.iter().map(|line| line.text.as_str()).collect::<Vec<_>>(), ["Dell’ultimo"]);
    }
}

#[test]
fn a_mailbox_that_does_not_answer_costs_no_try() {
    let stuck = |reason: &str| {
        let app = App::new();
        app.change(|store| {
            let agreement = store.emails.by_id_mut(id::AGREEMENT).unwrap();
            (agreement.remote_only, agreement.body) = (true, String::new());
        });
        *app.mailbox.down.lock().unwrap() = Some(reason.into());
        app.summaries.configure(WORK, Some(SERVICE.into()), false).unwrap();
        for _ in 0..10 {
            assert!(app.work() <= 1, "the mailbox is asked once, then it rests");
            app.later(DAY);
        }
        let status = app.status(WORK);
        assert_eq!((app.requests(), status.today, status.notice.as_deref()), (0, 0, Some(reason)));
        (app, status)
    };
    for reason in ["IMAP connect: os error 10060", "IMAP login: No Response: [AUTHENTICATIONFAILED] Invalid credentials (Failure)", "Connection Lost"] {
        let (app, status) = stuck(reason);
        assert_eq!((status.waiting, status.failed), (1, 0), "{reason}");
        *app.mailbox.down.lock().unwrap() = None;
        app.work_later();
        assert_eq!((app.requests(), app.state(), app.status(WORK).notice), (1, "ready", None), "{reason}");
        assert!(app.writer.read.lock().unwrap()[0].contains("Testo scaricato 303."));
    }
    // One message that cannot be read does not keep the others waiting for ever.
    let (_, status) = stuck("The message is no longer on the server");
    assert_eq!((status.waiting, status.failed), (0, 1));
}

/// A server that breaks off at one message does it every time.
#[test]
fn one_message_that_never_arrives_does_not_keep_the_other_conversations_waiting() {
    let app = App::new();
    app.change(|store| {
        let agreement = store.emails.by_id_mut(id::AGREEMENT).unwrap();
        (agreement.remote_only, agreement.body) = (true, String::new());
        let before = store.email(id::QUOTE).unwrap().date;
        store.emails.push(mail(391, WORK, "Inbox", "altro-391@x", "", before - HOUR));
        store.emails.push(mail(392, WORK, "Inbox", "altro-392@x", "altro-391@x", before - 60));
    });
    *app.mailbox.down.lock().unwrap() = Some("Connection Lost".into());
    *app.writer.answer.lock().unwrap() = Ok(format!("{LINES}\nUn altro scambio [391, 392]"));
    app.summaries.configure(WORK, Some(SERVICE.into()), false).unwrap();
    app.work();
    assert_eq!((app.requests(), app.state()), (0, "retrying"), "the latest conversation comes first");
    // Both could go now: the one that nothing went wrong with is older.
    app.later(HOUR);
    app.work();
    assert!(app.summaries.of(391).unwrap().is_some());
    let status = app.status(WORK);
    assert_eq!((app.requests(), status.waiting, status.failed), (1, 1, 0));
    *app.mailbox.down.lock().unwrap() = None;
    app.later(HOUR);
    app.work();
    assert_eq!((app.requests(), app.state()), (2, "ready"));
    assert!(app.summaries.of(id::QUOTE).unwrap().is_some());
}

#[test]
fn what_went_wrong_is_over_when_nothing_is_left_to_ask_for() {
    let app = App::new();
    *app.writer.answer.lock().unwrap() = Err("quota".into());
    app.summaries.configure(WORK, Some(SERVICE.into()), false).unwrap();
    app.work();
    assert_eq!((app.state(), app.status(WORK).notice.as_deref()), ("retrying", Some("quota")));
    app.change(|store| store.emails.retain(|email| email.id == id::QUOTE));
    app.work_later();
    assert_eq!((app.state(), app.status(WORK).notice), ("ready", None));
}

#[test]
fn a_summary_suggests_the_messages_to_read_and_is_never_the_evidence() {
    let app = App::new().written().indexed();
    // No message has this word. Without the summaries nothing answers.
    let question = "Quale ribasso?";
    let alone = AssistantService::new(app.context.clone(), app.writer.clone(), app.search.clone());
    *app.compute.fail.lock().unwrap() = Some(("compute_unavailable", "off".into()));
    assert!(alone.ask(question).unwrap().sources.is_empty());
    let answer = app.ask(question);
    let given = app.given();
    assert!(ids(&answer.sources).contains(&id::DISCOUNT) && ids(&answer.sources).contains(&id::AGREEMENT), "{given}");
    assert!(given.contains("Confermiamo il nuovo totale di 12.500 €") && !given.contains("Ribasso"), "{given}");
    assert!(answer.sources.iter().all(|hit| hit.passage.is_empty() && hit.score == 0.0), "a suggestion is not a quotation");
}

#[test]
fn c6_a_summary_that_looks_like_the_answer_does_not_pass_the_filters() {
    let app = App::new().written().indexed();
    let store = app.repository.read().unwrap();
    let suggested = |question: &str| {
        let query = ParsedQuery::parse(&store, question, app.clock.0.load(Ordering::SeqCst)).unwrap();
        app.summaries.suggested(&store, &Asked { query: &query, words: &["ribasso".into()], vector: None, closest: None }).unwrap()
    };
    // The discount is in a message that was sent, two days after the offer: it is outside of all of these.
    for question in ["from:giulia@cantiere.example.invalid ribasso", "ribasso on:2026-03-03", "ribasso in:inbox"] {
        assert!(suggested(question).is_empty(), "{question}");
        let answer = app.ask(question);
        assert!(!ids(&answer.sources).contains(&id::DISCOUNT) && !ids(&answer.around).contains(&id::DISCOUNT), "{question}");
        assert!(!app.given().contains("Ribasso") && !app.given().contains("sconto"), "{question}");
    }
    assert_eq!(suggested("ribasso after:2026-03-01"), [id::DISCOUNT, id::AGREEMENT, id::QUOTE], "all of its messages pass");
}

#[test]
fn one_message_that_is_gone_takes_the_summary_away_at_once() {
    for change in [
        (|store: &mut Store| store.emails.by_id_mut(id::DISCOUNT).unwrap().folder = "Trash".into()) as fn(&mut Store),
        |store| drop(store.emails.remove_id(id::DISCOUNT)),
        |store| store.emails.by_id_mut(id::DISCOUNT).unwrap().remote_content_hash = "altro".into(),
    ] {
        let app = App::new().written();
        app.change(change);
        assert!(app.summaries.of(id::QUOTE).unwrap().is_none());
        assert!(!ids(&app.ask("Quale ribasso?").sources).contains(&id::AGREEMENT));
        // Without a service it cannot be written again, and what it said of the message is deleted all the same.
        *app.writer.generator.lock().unwrap() = None;
        app.work_later();
        assert_eq!(app.status(WORK).ready, 0);
        let left = std::fs::read(app.file(WORK)).unwrap();
        assert!(!left.windows(7).any(|bytes| bytes == b"Ribasso"), "a deleted summary stays in the file");
    }
}

#[test]
fn a_summary_of_a_conversation_that_changed_meanwhile_is_refused() {
    let app = App::new();
    app.summaries.configure(WORK, Some(SERVICE.into()), false).unwrap();
    let repository = app.repository.clone();
    *app.writer.meanwhile.lock().unwrap() = Some(Box::new(move || {
        repository.transaction(&mut |store| { drop(store.emails.remove_id(id::DISCOUNT)); Ok(()) }).unwrap();
    }));
    assert!(app.summaries.step().unwrap());
    assert_eq!((app.requests(), app.status(WORK).ready), (1, 0));
    assert!(app.summaries.of(id::QUOTE).unwrap().is_none());
}

#[test]
fn turning_them_off_hides_and_deletes_them_also_during_a_request() {
    let app = App::new().written();
    app.summaries.configure(WORK, None, false).unwrap();
    assert!(app.summaries.of(id::QUOTE).unwrap().is_none());
    assert!(!app.file(WORK).exists());
    assert_eq!(app.state(), "off");
    assert_eq!((app.work_later(), app.requests()), (0, 1));
    assert_eq!(app.repository.read().unwrap().emails.len(), 7, "the mail is as it was");

    app.summaries.configure(WORK, Some(SERVICE.into()), false).unwrap();
    let service = app.summaries.clone();
    *app.writer.meanwhile.lock().unwrap() = Some(Box::new(move || service.configure(WORK, None, false).unwrap()));
    assert!(app.summaries.step().unwrap());
    assert_eq!(app.requests(), 2);
    assert!(app.summaries.of(id::QUOTE).unwrap().is_none());
    app.work_later();
    assert!(!app.file(WORK).exists());

    // An account that is not there any more leaves nothing either.
    app.summaries.configure(WORK, Some(SERVICE.into()), false).unwrap();
    app.work_later();
    assert!(app.file(WORK).exists());
    app.change(|store| {
        store.accounts.retain(|account| account.id != WORK);
        store.emails.retain(|email| email.account_id != WORK);
    });
    app.work_later();
    assert!(!app.file(WORK).exists());
}

#[test]
fn a_pause_keeps_what_is_written_and_another_service_asks_the_person_again() {
    let app = App::new().written();
    let newer = |store: &mut Store| store.emails.push(mail(305, WORK, "Inbox", "prv-5@cantiere", "prv-4@cantiere", store.email(id::START).unwrap().date + HOUR));
    app.summaries.configure(WORK, Some(SERVICE.into()), true).unwrap();
    assert!(app.summaries.of(id::QUOTE).unwrap().is_some());
    app.change(newer);
    assert_eq!((app.work_later(), app.requests(), app.state()), (0, 1, "paused"));

    let other = "Altro · https://altra.example.invalid";
    *app.writer.generator.lock().unwrap() = Some(generator(other));
    app.summaries.configure(WORK, Some(SERVICE.into()), false).unwrap();
    assert_eq!((app.work_later(), app.requests(), app.state()), (0, 1, "service_changed"), "the mail does not go to a service nobody agreed to");
    app.summaries.configure(WORK, Some(other.into()), false).unwrap();
    app.work_later();
    assert_eq!((app.requests(), app.state()), (2, "ready"));
}

#[test]
fn a_day_has_a_limit_and_the_next_one_goes_on() {
    let now = 1_772_528_400 + 12 * HOUR;
    let mut store = sample::store();
    store.emails = (0..60u64)
        .flat_map(|n| {
            let date = now - DAY + n as i64 * 60;
            let first = format!("prima-{n}@x");
            [mail(1_000 + 2 * n, WORK, "Inbox", &first, "", date), mail(1_001 + 2 * n, WORK, "Inbox", &format!("seconda-{n}@x"), &first, date + 30)]
        })
        .collect::<Vec<_>>()
        .into();
    let app = App::with(&store, now);
    // The line names the messages of the latest conversation: of the others it is not believed, and costs all the same.
    *app.writer.answer.lock().unwrap() = Ok("Una riga [1118, 1119]".into());
    app.summaries.configure(WORK, Some(SERVICE.into()), false).unwrap();
    app.work();
    assert_eq!(app.requests(), summary::DAILY);
    let status = app.status(WORK);
    assert_eq!((status.state, status.ready, status.today), ("daily_limit", 1, summary::DAILY));
    assert!(app.writer.read.lock().unwrap()[0].contains("Message [1118]"), "the latest conversation first");
    app.later(DAY);
    app.work();
    assert_eq!(app.requests(), 2 * summary::DAILY, "the ones that wait for another try, and the ones never asked");
}

#[test]
fn a_line_without_its_messages_is_not_believed() {
    let app = App::new();
    *app.writer.answer.lock().unwrap() = Ok("Tutto bene\nAccordo a 12.500 € [303]\nUn altro messaggio [999]".into());
    app.summaries.configure(WORK, Some(SERVICE.into()), false).unwrap();
    app.work();
    let shown = app.summaries.of(id::QUOTE).unwrap().unwrap();
    assert_eq!(shown.lines.iter().map(|line| line.text.as_str()).collect::<Vec<_>>(), ["Accordo a 12.500 €"]);
}

#[test]
fn the_vectors_of_the_summaries_follow_the_service_without_writing_them_again() {
    let app = App::new().written().indexed();
    let made = app.compute.inferences().documents;
    *app.compute.embedding.lock().unwrap() = Some(profile("altro", 48, false));
    assert_eq!(app.work(), 1);
    assert_eq!(app.compute.inferences().documents, made + 1);
    assert_eq!((app.work_later(), app.requests()), (0, 1));
    let saved = LocalSummaries::new(app.scratch.0.clone());
    let mut spaces = Vec::new();
    saved.each(WORK, &mut |summary| spaces.push(summary.vector.map(|(space, vector)| (space.id, space.dimensions, space.metric, vector.len())))).unwrap();
    assert_eq!(spaces, [Some(("altro".into(), 48, Metric::Cosine, 48))]);
}

#[test]
fn the_vectors_of_the_summaries_wait_for_the_index_and_rest_after_a_failure() {
    let app = App::new();
    app.change(|store| store.accounts[0].search_index.enabled = false);
    let app = app.written();
    app.work_later();
    assert_eq!(app.compute.inferences().documents, 0, "the mail of the account is not indexed");
    app.change(|store| store.accounts[0].search_index.enabled = true);
    *app.compute.fail.lock().unwrap() = Some((codes::INVALID_ANSWER, "not a vector".into()));
    app.later(60);
    for _ in 0..6 {
        assert_eq!(app.work(), 0);
        app.later(10);
    }
    assert_eq!(app.compute.inferences().documents, 1, "once a minute");
    *app.compute.fail.lock().unwrap() = None;
    assert_eq!(app.work(), 1);
    assert_eq!((app.compute.inferences().documents, app.requests()), (2, 1));
}

/// The rest after a failure is of one account.
#[test]
fn the_vectors_of_an_account_do_not_wait_for_another_one() {
    const OTHER: u32 = 3;
    let app = App::new();
    app.change(|store| {
        let last = store.email(id::START).unwrap().date;
        let other = Account { id: OTHER, email: "altro@example.invalid".into(), ..store.accounts[0].clone() };
        store.accounts[0].search_index.enabled = false;
        store.accounts.push(other);
        store.emails.push(mail(391, OTHER, "Inbox", "altro-391@x", "", last - HOUR));
        store.emails.push(mail(392, OTHER, "Inbox", "altro-392@x", "altro-391@x", last));
    });
    *app.writer.answer.lock().unwrap() = Ok(format!("{LINES}\nUn altro scambio [391, 392]"));
    *app.compute.fail.lock().unwrap() = Some((codes::INVALID_ANSWER, "not a vector".into()));
    for account in [WORK, OTHER] {
        app.summaries.configure(account, Some(SERVICE.into()), false).unwrap();
    }
    app.work();
    assert_eq!(app.requests(), 2);
    *app.compute.fail.lock().unwrap() = None;
    app.later(60);
    // The index of the first account is in pause: its vectors stay for later, those of the second are made.
    let asked = app.compute.inferences().documents;
    assert_eq!((app.work(), app.compute.inferences().documents), (1, asked + 1));
}

#[test]
fn a_file_of_summaries_that_cannot_be_read_is_written_again() {
    let app = App::new().written();
    std::fs::write(app.file(WORK), vec![7u8; 8_192]).unwrap();
    // The mail answers all the same.
    assert!(!app.ask("Qual è il totale del preventivo PRV-418?").sources.is_empty());
    let _ = app.summaries.step();
    app.work_later();
    assert_eq!((app.requests(), app.state()), (2, "ready"));
    assert!(app.summaries.of(id::QUOTE).unwrap().is_some());
}

impl App {
    /// The conversations kept on the disk are thrown away, as after an update or a failure: the lists use the mail
    /// itself until they are made again.
    fn forget_conversations(&self) {
        rusqlite::Connection::open(self.scratch.db())
            .unwrap()
            .execute_batch(
                "DELETE FROM conversation_rows; DELETE FROM conversation_keys; DELETE FROM conversation_members;
                 DELETE FROM conversations; DELETE FROM conversation_state; DELETE FROM index_jobs;",
            )
            .unwrap();
    }
    /// The conversations of the inbox, what a search finds, and the messages closest to a question.
    fn mail(&self) -> (serde_json::Value, Vec<u64>, Vec<(u64, f32)>) {
        let mail = MailService::new(self.context.clone()).with_search_index(self.search.clone());
        let inbox = mail.list(MailQuery { folder: "Inbox".into(), threads: true, limit: 50, ..Default::default() }).unwrap();
        let store = self.repository.read().unwrap();
        let question = ParsedQuery::parse(&store, "totale preventivo cantiere", 0).unwrap();
        let close = self.search.search_reported(&store, &question, 20).unwrap().hits;
        let mut inbox = serde_json::to_value(&inbox).unwrap();
        for row in inbox["items"].as_array_mut().unwrap() {
            // Only to be given back: it is made in another way when the conversations are not kept.
            assert!(row.as_object_mut().unwrap().remove("members_revision").is_some());
        }
        (inbox, self.listed("PRV-418"), close.iter().map(|hit| (hit.email_id, hit.score)).collect())
    }
    fn summary(&self) -> serde_json::Value {
        serde_json::to_value(self.summaries.of(id::QUOTE).unwrap()).unwrap()
    }
}

#[test]
fn every_part_comes_on_its_own_and_none_is_needed() {
    let mut first = None;
    for parts in 0..8 {
        let [conversations, indexes, summaries] = [1, 2, 4].map(|part| parts & part != 0);
        let mut app = App::new();
        if !conversations {
            app.forget_conversations();
        }
        if indexes {
            app = app.indexed();
        }
        if summaries {
            app = app.written();
        }
        let (inbox, mut found, _) = app.mail();
        found.sort_unstable();
        assert!(!found.is_empty());
        let seen = first.get_or_insert_with(|| (inbox.clone(), found.clone()));
        assert_eq!((&inbox, &found), (&seen.0, &seen.1), "conversations {conversations}, indexes {indexes}, summaries {summaries}");
        assert!(ids(&app.ask("Qual è il totale del preventivo PRV-418?").sources).contains(&id::AGREEMENT));
        assert_eq!(app.requests(), usize::from(summaries));
    }
}

fn copy(from: &std::path::Path, to: &std::path::Path) {
    std::fs::create_dir_all(to).unwrap();
    for entry in std::fs::read_dir(from).unwrap() {
        let entry = entry.unwrap();
        let target = to.join(entry.file_name());
        if entry.path().is_dir() {
            copy(&entry.path(), &target);
        } else {
            std::fs::copy(entry.path(), target).unwrap();
        }
    }
}

#[test]
fn a_copy_of_the_folder_has_everything_and_what_is_made_from_the_mail_can_be_made_again() {
    let app = App::new().indexed().written();
    let (mail, summary, work) = (app.mail(), app.summary(), app.compute.inferences());
    let store = serde_json::to_value(app.repository.read().unwrap()).unwrap();
    assert!(!summary.is_null());
    let now = app.clock.0.load(Ordering::SeqCst);

    // Qamille is closed, the folder copied, and the original goes on.
    let App { repository, context, search, summaries, scratch, compute, writer, _turn: turn, .. } = app;
    drop((repository, context, search, summaries));
    let kept = Scratch::new();
    copy(&scratch.0, &kept.0);
    let original = App::start(scratch, now, compute.clone(), writer.clone(), turn);
    original.change(|store| store.emails.retain(|email| email.id != id::AGREEMENT));
    original.summaries.configure(WORK, None, false).unwrap();
    assert_ne!(original.mail(), mail);
    let App { repository, context, search, summaries, scratch: _original, _turn: turn, .. } = original;
    drop((repository, context, search, summaries));

    let app = App::start(kept, now, compute.clone(), writer.clone(), turn);
    assert_eq!((app.mail(), app.summary()), (mail.clone(), summary.clone()));
    assert_eq!(serde_json::to_value(app.repository.read().unwrap()).unwrap(), store, "mail, drafts, tasks, reminders and settings");
    assert_eq!((app.work_later(), app.requests()), (0, 1), "the summary is not asked for again");
    assert_eq!((compute.inferences().documents, compute.inferences().segmentations), (work.documents, work.segmentations));

    // The conversations are thrown away: the same lists without them, then with the ones made again from the mail.
    app.forget_conversations();
    assert_eq!(app.mail(), mail);
    build(&app.repository, now, 3);
    assert_saved(&app.scratch.db(), &app.repository.read().unwrap(), now);
    assert_eq!((app.mail(), app.summary()), (mail.clone(), summary));

    // So are the words, the vectors and the summaries.
    for folder in ["search-lexical", "search-vectors", "conversation-summaries"] {
        std::fs::remove_dir_all(app.scratch.0.join(folder)).unwrap();
    }
    let (inbox, mut found, _) = app.mail();
    let mut expected = mail.1.clone();
    found.sort_unstable();
    expected.sort_unstable();
    assert_eq!((inbox, found), (mail.0.clone(), expected));
    assert!(app.summary().is_null());
    let app = app.indexed();
    assert_eq!(app.mail(), mail);
    assert!(app.work_later() > 0);
    assert_eq!(app.requests(), 2, "whoever agreed has it written again");
    assert!(!app.summary().is_null());
}
