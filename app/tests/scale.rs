//! Scale test of the mail store (W2.1): 100,000 messages in SQLite.
//! Heavy: run alone, in release, and read the table it prints:
//!   cargo test --jobs 2 --release --no-default-features --test scale -- --ignored --nocapture
//! It fails when a measure exceeds the budget of the spec's goal 5 by more than 50%.
use qamille::{
    application::{
        AppResult, ServiceContext,
        mail::{MailQuery, MailService},
        history,
        ports::{
            AttachmentGateway, Clock, HistoryBatch, HistoryRequest, MailGateway, NullSink,
            OutgoingMessage, RemoteAction, SecretStore, StoreRepository, SyncBatch,
        },
        workspace::WorkspaceService,
    },
    domain::emails::Which,
    domain::model::{Account, AccountKind, Attachment, Email, RemoteLocation, Store},
    infrastructure::{fake_compute::FakeCompute, sqlite_store::SqliteStoreRepository},
};
use std::{
    path::PathBuf,
    sync::Arc,
    time::{Duration, Instant},
};

struct Scratch(PathBuf);
impl Drop for Scratch {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}
/// All Mail of `messages` UIDs for account 1, served by the history like Gmail would.
struct NoMail {
    messages: u32,
}
impl MailGateway for NoMail {
    fn history_batch(&self, _: &Account, request: &HistoryRequest) -> AppResult<HistoryBatch> {
        let mut progress = request.progress.clone();
        if progress.uid_validity != Some(7) {
            progress.restart(7);
        }
        let uid_next = self.messages + 1;
        let range = progress.plan(uid_next, request.batch_uids);
        let mut rng = Rng(0x9E37_79B9_7F4A_7C15);
        let emails = range
            .map(|range| {
                (range.start..=range.end)
                    .map(|uid| {
                        let mut email = message(u64::from(uid) * 3, &mut rng);
                        email.account_id = 1;
                        email.uid = Some(uid);
                        email.remote_locations.clear();
                        email
                    })
                    .collect()
            })
            .unwrap_or_default();
        Ok(HistoryBatch { folder: "[Gmail]/All Mail".into(), uid_validity: 7, uid_next, exists: self.messages, range, emails, ..Default::default() })
    }
    fn sync(&self, _: &Account) -> AppResult<SyncBatch> {
        Ok(SyncBatch { emails: vec![], archive_folder: None, trash_folder: None })
    }
    fn apply(&self, _: &Account, _: u32, _: RemoteAction) -> AppResult<()> {
        Ok(())
    }
    fn send(&self, _: &Account, _: &str, _: OutgoingMessage) -> AppResult<()> {
        Ok(())
    }
    fn check_login(&self, _: &Account) -> AppResult<()> {
        Ok(())
    }
}
struct Secrets;
impl SecretStore for Secrets {
    fn get(&self, _: &str) -> AppResult<String> {
        Ok("scale".into())
    }
    fn set(&self, _: &str, _: &str) -> AppResult<()> {
        Ok(())
    }
}
struct FixedClock;
impl Clock for FixedClock {
    fn now(&self) -> i64 {
        1_800_000_000
    }
}
struct NoFiles;
impl AttachmentGateway for NoFiles {
    fn total_size(&self, paths: &[String]) -> AppResult<u64> {
        Ok(paths.len() as u64)
    }
    fn read_text(&self, _: &Attachment) -> AppResult<String> {
        Ok(String::new())
    }
}

/// A deterministic pseudo-random sequence, so every run measures the same store.
struct Rng(u64);
impl Rng {
    fn next(&mut self, bound: u64) -> u64 {
        self.0 ^= self.0 << 13;
        self.0 ^= self.0 >> 7;
        self.0 ^= self.0 << 17;
        self.0 % bound.max(1)
    }
}

fn message(id: u64, rng: &mut Rng) -> Email {
    let account_id = 1 + (id % 3) as u32;
    let folder = match rng.next(100) {
        0..60 => "Archive",
        60..85 => "Inbox",
        85..95 => "Sent",
        _ => "Trash",
    };
    let labels = (0..rng.next(4)).map(|n| format!("Label {}", (id + n) % 40)).collect();
    let attachments = (0..rng.next(4))
        .map(|n| Attachment {
            id: id * 1000 + n,
            name: format!("document-{n}.pdf"),
            mime: "application/pdf".into(),
            size: 10_000 + rng.next(2_000_000),
            path: None,
            inline_text: None,
        })
        .collect();
    let remote_locations = (0..1 + rng.next(2))
        .map(|n| RemoteLocation { folder: if n == 0 { "[Gmail]/All Mail".into() } else { "INBOX".into() }, uid: (id * 2 + n) as u32, uid_validity: Some(7) })
        .collect();
    Email {
        id,
        account_id,
        folder: folder.into(),
        thread_id: format!("thread-{}@example.com", id / (1 + rng.next(8))),
        message_id: format!("m{id}@example.com"),
        from_name: format!("Sender {}", id % 997),
        from_addr: format!("sender{}@example{}.com", id % 997, id % 13),
        to: vec![format!("me{account_id}@example.com")],
        subject: format!("Subject {} about invoice {}", id, id % 311),
        date: 1_800_000_000 - rng.next(10 * 365 * 86_400) as i64,
        read: rng.next(100) >= 20,
        labels,
        attachments,
        remote_locations,
        uid: Some(id as u32 * 2),
        remote_folder: Some("[Gmail]/All Mail".into()),
        remote_uid_validity: Some(7),
        remote_global_id: Some(1_000_000_000 + id),
        remote_only: true,
        ..Default::default()
    }
}

fn build(n: usize) -> (Scratch, Arc<SqliteStoreRepository>, Arc<ServiceContext>) {
    build_with(n, 0)
}
/// `n` messages written at once, plus a history of `history` messages served by the gateway.
fn build_with(n: usize, history: u32) -> (Scratch, Arc<SqliteStoreRepository>, Arc<ServiceContext>) {
    let root = std::env::temp_dir().join(format!("qamille-scale-{}-{n}-{history}", std::process::id()));
    let _ = std::fs::remove_dir_all(&root);
    std::fs::create_dir_all(root.join("data")).unwrap();
    let scratch = Scratch(root.clone());
    let repository = Arc::new(SqliteStoreRepository::open(root.join("data").join("store.sqlite")).unwrap());
    let mut rng = Rng(0x9E37_79B9_7F4A_7C15);
    repository
        .transaction(&mut |store: &mut Store| {
            for id in 1..=3 {
                store.accounts.push(Account {
                    id,
                    kind: AccountKind::Gmail,
                    provider_id: "gmail".into(),
                    email: format!("me{id}@example.com"),
                    username: format!("me{id}@example.com"),
                    name: format!("Account {id}"),
                    ..Default::default()
                });
            }
            store.emails = (1..=n as u64).map(|id| message(id, &mut rng)).collect();
            store.next_id = n as u64 + 1;
            store.settings.time_zone = "Europe/Rome".into();
            store.settings.locale = "it-IT".into();
            Ok(())
        })
        .unwrap();
    let context = services(repository.clone(), Arc::default(), history);
    (scratch, repository, context)
}
fn services(repository: Arc<SqliteStoreRepository>, compute: Arc<FakeCompute>, history: u32) -> Arc<ServiceContext> {
    Arc::new(ServiceContext {
        compute,
        events: Arc::new(NullSink),
        repository,
        mail: Arc::new(NoMail { messages: history }),
        secrets: Arc::new(Secrets),
        clock: Arc::new(FixedClock),
        attachments: Arc::new(NoFiles),
    })
}

/// Median of five timed runs after one untimed run.
fn measure(mut work: impl FnMut()) -> Duration {
    work();
    let mut runs: Vec<Duration> = (0..5)
        .map(|_| {
            let started = Instant::now();
            work();
            started.elapsed()
        })
        .collect();
    runs.sort();
    runs[2]
}

fn resident_mb() -> Option<u64> {
    let statm = std::fs::read_to_string("/proc/self/statm").ok()?;
    let pages: u64 = statm.split_whitespace().nth(1)?.parse().ok()?;
    Some(pages * 4096 / 1024 / 1024)
}

/// Builds the conversations as the maintenance does and prints what it took. From here on every
/// write of mail keeps them too, inside the same budgets.
fn conversations(scratch: &Scratch, repository: &SqliteStoreRepository) {
    let megabytes = || {
        repository.checkpoint().unwrap();
        std::fs::metadata(scratch.0.join("data").join("store.sqlite")).unwrap().len() / 1024 / 1024
    };
    let before = megabytes();
    let memory = resident_mb();
    let started = Instant::now();
    let mut steps = Vec::new();
    loop {
        let step = Instant::now();
        if !repository.maintain_conversations(1_800_000_000).unwrap() {
            break;
        }
        steps.push(step.elapsed());
    }
    let took = started.elapsed();
    steps.sort();
    println!(
        "conversations built in {took:?}: {} steps, median {:?}, longest {:?}; database {before} MB → {} MB; \
         resident memory {memory:?} MB → {:?} MB",
        steps.len(),
        steps[steps.len() / 2],
        // The comparison before an account is ready, one for each, is the longest: it only reads.
        &steps[steps.len().saturating_sub(5)..],
        megabytes(),
        resident_mb()
    );
    // Reading the whole account for each conversation would take hours.
    assert!(took < Duration::from_secs(120), "building the conversations took {took:?}");
}

/// What a write costs to a conversation of thousands of messages, which is read and compared whole.
fn large_conversation(context: &Arc<ServiceContext>) {
    const MESSAGES: u64 = 5_000;
    let mut rng = Rng(7);
    let first = context.read().unwrap().next_id;
    let rows: Vec<Email> = (first..first + MESSAGES)
        .map(|id| Email { account_id: 1, thread_id: "grande@example.com".into(), ..message(id, &mut rng) })
        .collect();
    let started = Instant::now();
    context.update(|store| { store.next_id = first + MESSAGES; store.emails.extend(rows.iter().cloned()); Ok(()) }).unwrap();
    println!("a conversation of {MESSAGES} messages written in {:?}", started.elapsed());
    let one = measure(|| {
        context
            .update(|store| {
                let email = store.email_mut(first).unwrap();
                email.read = !email.read;
                Ok(())
            })
            .unwrap()
    });
    println!("one of its messages marked read in {one:?}");
}

/// Measures the operations of goal 5 on `context` and fails when one is 50% over its budget, or when one
/// that has nothing to look for reads the whole mailbox.
fn within_budget(repository: &SqliteStoreRepository, context: &Arc<ServiceContext>, before: Option<u64>) {
    let mail = MailService::new(context.clone());
    let workspace = WorkspaceService::new(context.clone());
    let mut next = context.read().unwrap().next_id;
    let target = context.read().unwrap().emails.ids(None, Which::All, |_| true).unwrap()[500];
    let mut rng = Rng(42);
    let inbox = |threads: bool| MailQuery { folder: "Inbox".into(), limit: 60, threads, ..Default::default() };
    // The page that follows ten others.
    let further = |threads: bool| {
        let mut page = mail.list(inbox(threads)).unwrap();
        for _ in 0..10 {
            page = mail.list(MailQuery { cursor: page.cursor, ..inbox(threads) }).unwrap();
        }
        MailQuery { cursor: page.cursor, ..inbox(threads) }
    };
    let further = [further(false), further(true)];
    let whole = repository.whole_reads();
    // (name, measured, budget from goal 5; None = report only)
    let rows: Vec<(&str, Duration, Option<Duration>)> = vec![
        ("read()", measure(|| drop(repository.read().unwrap())), None),
        ("read_shared()", measure(|| drop(context.read_shared().unwrap())), None),
        ("list Inbox, 60 rows", measure(|| drop(mail.list(inbox(false)).unwrap())), Some(Duration::from_millis(30))),
        ("list Inbox, conversations", measure(|| drop(mail.list(inbox(true)).unwrap())), Some(Duration::from_millis(30))),
        ("list Inbox, rows 601-660", measure(|| drop(mail.list(further[0].clone()).unwrap())), Some(Duration::from_millis(30))),
        ("list Inbox, conversations 601-660", measure(|| drop(mail.list(further[1].clone()).unwrap())), Some(Duration::from_millis(30))),
        ("workspace_snapshot", measure(|| drop(workspace.snapshot().unwrap())), Some(Duration::from_millis(100))),
        (
            "mark one message read",
            measure(|| {
                // The API of the mail actions (`MailService::commit_actions`):
                // the write names the one message it changes.
                context
                    .update(|store| {
                        let email = store.email_mut(target).unwrap();
                        email.read = !email.read;
                        Ok(())
                    })
                    .unwrap()
            }),
            Some(Duration::from_millis(50)),
        ),
        (
            "insert 25 metadata rows",
            measure(|| {
                let rows: Vec<Email> = (0..25).map(|_| { next += 1; message(next, &mut rng) }).collect();
                context.update(|store| { store.next_id = next + 1; store.emails.extend(rows.iter().cloned()); Ok(()) }).unwrap()
            }),
            Some(Duration::from_millis(250)),
        ),
        (
            "insert 500 metadata rows",
            measure(|| {
                let rows: Vec<Email> = (0..500).map(|_| { next += 1; message(next, &mut rng) }).collect();
                context.update(|store| { store.next_id = next + 1; store.emails.extend(rows.iter().cloned()); Ok(()) }).unwrap()
            }),
            Some(Duration::from_millis(250)),
        ),
    ];
    assert_eq!(repository.whole_reads(), whole, "a list or a write read the whole mailbox");
    let quiet = resident_mb();
    let search = measure(|| drop(mail.list(MailQuery { search: "invoice".into(), limit: 60, ..Default::default() }).unwrap()));
    let rows: Vec<_> = rows.into_iter().chain([("search one word", search, None)]).collect();
    let after = resident_mb();
    println!("\n| measure | median | budget |\n| --- | ---: | ---: |");
    for (name, took, budget) in &rows {
        println!("| {name} | {} ms | {} |", took.as_millis(), budget.map_or("—".into(), |b| format!("{} ms", b.as_millis())));
    }
    if let (Some(before), Some(quiet), Some(after)) = (before, quiet, after) {
        println!("| resident memory before the search | {before} MB → {quiet} MB (+{}) | — |", quiet.saturating_sub(before));
        println!("| resident memory | {before} MB → {after} MB (+{}) | +300 MB |", after.saturating_sub(before));
    }
    let over: Vec<String> = rows
        .iter()
        .filter_map(|(name, took, budget)| {
            let budget = (*budget)?;
            (took.as_secs_f64() > budget.as_secs_f64() * 1.5).then(|| format!("{name}: {} ms", took.as_millis()))
        })
        .collect();
    assert!(over.is_empty(), "over budget (+50%): {over:?}");
}

#[test]
#[ignore = "heavy: run alone with --release --ignored --nocapture"]
fn one_hundred_thousand_messages_stay_within_budget() {
    let before = resident_mb();
    let started = Instant::now();
    let (scratch, repository, context) = build(100_000);
    println!("built 100,000 messages in {:?}", started.elapsed());
    conversations(&scratch, &repository);
    within_budget(&repository, &context, before);
    large_conversation(&context);
}

#[test]
#[ignore = "heavy: run alone with --release --ignored --nocapture"]
fn one_hundred_thousand_messages_from_the_history_stay_within_budget() {
    // Gate of wave 3: the same budgets once the history has brought 100,000 rows in batches.
    let before = resident_mb();
    let (scratch, repository, context) = build_with(0, 100_000);
    let started = Instant::now();
    let mut batches = 1;
    while history::run_batch(&context, 1).unwrap() {
        batches += 1;
    }
    let store = context.read().unwrap();
    println!("history of 100,000 messages in {batches} batches: {:?}", started.elapsed());
    assert_eq!(store.emails.len(), 100_000);
    assert!(store.accounts[0].history.complete);
    drop(store);
    conversations(&scratch, &repository);
    within_budget(&repository, &context, before);
}

/// The search over 5,000, 50,000 and 100,000 messages with a text, their words and their vectors on the
/// disk (phase 6 of the plan of the conversations). Half of the messages have their text here, half
/// only what the provider listed. `SCALE_DIMENSIONS`: the length of the vectors, 1,024 if unset.
mod search {
    use super::*;
    use qamille::{
        application::{compute::codes, indexing_ports::IndexContent, ports::SearchGateway},
        domain::{
            embedding::{EmbeddingProfile, VectorSpace},
            indexing::{MessageIndexState, VERSION},
            search::ParsedQuery,
        },
        infrastructure::{
            fake_compute::{bag_of_words, profile},
            gateways::LocalSearch,
            store_migration::active_repository,
            vector_index::VectorIndex,
        },
    };
    use std::{fmt::Write, sync::atomic::AtomicBool};

    const NOW: i64 = 1_800_000_000;
    const VOCABULARY: u64 = 30_000;
    const QUESTIONS: u64 = 100;
    /// The least the plan asks for.
    const REPETITIONS: usize = 30;

    /// The `n`th most used word.
    fn word(mut n: u64) -> String {
        const SYLLABLES: [&str; 20] =
            ["ba", "re", "ti", "lo", "mu", "sa", "ne", "vi", "co", "du", "fa", "ge", "pi", "ro", "tu", "za", "le", "mi", "no", "gu"];
        let mut word = String::new();
        for _ in 0..4 {
            word.push_str(SYLLABLES[(n % 20) as usize]);
            n /= 20;
        }
        word
    }
    /// A word as often as in a language: the `n`th one `n` times less than the first.
    fn any(rng: &mut Rng) -> String {
        word((VOCABULARY as f64).powf(rng.next(1 << 32) as f64 / (1u64 << 32) as f64) as u64)
    }
    /// About 240 words in two paragraphs: some 2,000 characters.
    fn text(id: u64, version: u64) -> String {
        let mut rng = Rng(id.wrapping_mul(0x9E37_79B9_7F4A_7C15) ^ version.wrapping_shl(1) | 1);
        let mut text = String::new();
        for paragraph in 0..2 {
            for _ in 0..60 + rng.next(120) {
                write!(text, "{} ", any(&mut rng)).unwrap();
                // Nearly every Italian text has an accent, and it is compared in another way.
                if rng.next(15) == 0 {
                    text.push_str("è ");
                }
            }
            if paragraph == 0 {
                text.push('\n');
            }
        }
        text
    }
    fn hash(id: u64, version: u64) -> String {
        format!("{id:032x}{version:032x}")
    }
    fn stored(id: u64, version: u64, rng: &mut Rng) -> Email {
        let here = id % 2 == 0;
        Email {
            remote_only: !here,
            body: if here { text(id, version) } else { String::new() },
            remote_content_hash: hash(id, version),
            search_index: MessageIndexState { version: VERSION, content_hash: hash(id, version), ..Default::default() },
            ..message(id, rng)
        }
    }

    struct Mailbox {
        data: PathBuf,
        repository: Arc<SqliteStoreRepository>,
        context: Arc<ServiceContext>,
        compute: Arc<FakeCompute>,
        search: Arc<LocalSearch>,
        profile: EmbeddingProfile,
        rng: Rng,
        messages: u64,
        _scratch: Scratch,
    }
    impl Mailbox {
        fn new(dimensions: usize) -> Self {
            let (scratch, repository, context) = build(0);
            let data = scratch.0.join("data");
            drop((repository, context));
            // The only test of its run (`--ignored search::`).
            unsafe { std::env::set_var("QAMILLE_DATA", &data) };
            std::fs::write(data.join("store-engine.txt"), "sqlite").unwrap();
            // The one that the index reads too, as in the app.
            let repository = active_repository(&data).unwrap();
            // About the 256 tokens of a passage of the server's own model.
            let profile = EmbeddingProfile { chunker_id: "1000 characters".into(), ..profile("scale", dimensions, false) };
            let compute = Arc::new(FakeCompute::default());
            *compute.embedding.lock().unwrap() = Some(profile.clone());
            let context = services(repository.clone(), compute.clone(), 0);
            let search = Arc::new(LocalSearch::new(compute.clone()));
            Self { data, repository, context, compute, search, profile, rng: Rng(11), messages: 0, _scratch: scratch }
        }
        fn index(&self, id: u64, version: u64) {
            let email = Email { body: text(id, version), ..stored(id, version, &mut Rng(id | 1)) };
            let content = IndexContent { email, media: vec![], warnings: vec![] };
            assert!(self.search.index_document(&Store::default(), &content, &AtomicBool::new(false)).unwrap().indexed);
        }
        /// Adds messages until they are `size`, with their conversations, words and vectors.
        fn grow(&mut self, size: u64) {
            let first = self.messages + 1;
            let started = Instant::now();
            for from in (first..=size).step_by(500) {
                let rows: Vec<Email> = (from..=size.min(from + 499)).map(|id| stored(id, 0, &mut self.rng)).collect();
                self.context.update(|store| { store.next_id = size + 1; store.emails.extend(rows.iter().cloned()); Ok(()) }).unwrap();
            }
            let written = started.elapsed();
            let started = Instant::now();
            while self.repository.maintain_conversations(NOW).unwrap() {}
            let grouped = started.elapsed();
            let started = Instant::now();
            for id in first..=size {
                self.index(id, 0);
            }
            let added = size + 1 - first;
            println!(
                "\n{size} messages: {added} written in {written:?}, conversations in {grouped:?}, words and vectors in {:?} ({:.1} ms each)",
                started.elapsed(),
                started.elapsed().as_secs_f64() * 1000.0 / added as f64
            );
            self.messages = size;
            self.repository.checkpoint().unwrap();
            let folder = |name: &str| std::fs::read_dir(self.data.join(name)).unwrap().map(|file| file.unwrap().metadata().unwrap().len()).sum::<u64>() / 1024 / 1024;
            println!(
                "on the disk: mail {} MB, words {} MB, vectors {} MB",
                std::fs::metadata(self.data.join("store.sqlite")).unwrap().len() / 1024 / 1024,
                folder("search-lexical"),
                folder("search-vectors")
            );
        }
        /// Three words of one message, some rare: its passages are the closest ones.
        fn question(&self, n: u64) -> String {
            let id = 1 + n.wrapping_mul(0x9E37_79B9) % self.messages;
            let text = text(id, 0);
            let mut words: Vec<&str> = text.split_whitespace().collect();
            words.sort_unstable();
            words.dedup();
            let step = words.len() / 3;
            format!("{} {} {}", words[0], words[step], words[2 * step])
        }
        fn asked(&self, text: &str) -> usize {
            let store = self.context.read_shared().unwrap();
            let query = ParsedQuery::parse(&store, text, NOW).unwrap();
            self.search.search_reported(&store, &query, 10).unwrap().coverage.meaning.unwrap()
        }
        /// Only the comparison with the vectors of every message, by one thread.
        fn scanned(&self, space: &VectorSpace, question: &[f32]) -> f32 {
            let mut best = f32::MIN;
            for account in 1..=3u32 {
                let index = VectorIndex::open(&self.data, account).unwrap().unwrap();
                let row = index.comparable(space).unwrap().space.unwrap();
                for id in (1..=self.messages).filter(|id| 1 + (id % 3) as u32 == account) {
                    best = best.max(index.closest(row, space, id, question).unwrap().unwrap().score);
                }
            }
            best
        }
        fn measure(&self) {
            let size = self.messages;
            println!("\n| {size} messages | runs | first | median | p95 |\n| --- | ---: | ---: | ---: | ---: |");
            let mail = MailService::new(self.context.clone()).with_search_index(self.search.clone());
            let inbox = |threads: bool| MailQuery { folder: "Inbox".into(), limit: 60, threads, ..Default::default() };
            let database = self.data.join("store.sqlite");
            row("open the store and list", REPETITIONS, |_| {
                let repository = Arc::new(SqliteStoreRepository::open_shared(&database).unwrap());
                drop(MailService::new(services(repository, self.compute.clone(), 0)).list(inbox(true)).unwrap());
            });
            row("counters, labels and settings", REPETITIONS, |_| drop(WorkspaceService::new(self.context.clone()).snapshot().unwrap()));
            row("first page", REPETITIONS, |_| drop(mail.list(inbox(true)).unwrap()));
            let cursor = mail.list(inbox(true)).unwrap().cursor;
            row("next page", REPETITIONS, |_| drop(mail.list(MailQuery { cursor: cursor.clone(), ..inbox(true) }).unwrap()));
            row("open a message", REPETITIONS, |n| drop(mail.read(2 + 2 * (n as u64 * 7919 % (size / 2 - 1))).unwrap()));
            row("open a conversation", REPETITIONS, |n| drop(mail.conversation(2 + 2 * (n as u64 * 7919 % (size / 2 - 1))).unwrap()));
            let before = resident_mb();
            // From the words that nearly every message has to the ones of a few.
            let one = |n: usize| word((VOCABULARY as f64).powf((n + 1) as f64 / QUESTIONS as f64) as u64);
            let page = |search: String| mail.list(MailQuery { search, limit: 60, ..Default::default() }).unwrap();
            row("search one word", QUESTIONS as usize, |n| drop(page(one(n))));
            row("search two words", QUESTIONS as usize, |n| drop(page(format!("{} {}", one(n / 2), one(n)))));
            row("search one word from a sender", QUESTIONS as usize, |n| drop(page(format!("from:sender{} {}", n * 7, one(n)))));
            row("search what nobody wrote", REPETITIONS, |n| assert_eq!(page(format!("introvabile{n}")).total, 0));
            let questions: Vec<String> = (0..QUESTIONS).map(|n| self.question(n)).collect();
            *self.compute.fail.lock().unwrap() = Some((codes::UNREACHABLE, "off".into()));
            row("question, words only", questions.len(), |n| assert_eq!(self.asked(&questions[n]), 0));
            *self.compute.fail.lock().unwrap() = None;
            row("question, words and vectors", questions.len(), |n| assert!(self.asked(&questions[n]) > 0));
            row("question about a sender", questions.len(), |n| assert!(self.asked(&format!("from:sender{} {}", n * 7, questions[n])) < size as usize / 5));
            row("vectors of every message, one thread", questions.len(), |n| {
                let vector = bag_of_words(&questions[n], self.profile.space.dimensions);
                assert!(self.scanned(&self.profile.space, &vector) > 0.0);
            });
            println!("| resident memory of the searches | | {before:?} MB | {:?} MB | |", resident_mb());
            // The text of a message changed: its row, then its words and its vectors.
            let changed = |n: usize| 1 + (n as u64 * 7919) % size;
            row("a changed message, its row", REPETITIONS, |n| {
                let id = changed(n);
                let email = stored(id, size, &mut Rng(id | 1));
                self.context
                    .update(|store| {
                        let old = store.email_mut(id).unwrap();
                        (old.body, old.remote_content_hash, old.search_index) = (email.body.clone(), email.remote_content_hash.clone(), email.search_index.clone());
                        Ok(())
                    })
                    .unwrap();
            });
            row("a changed message, its words and vectors", REPETITIONS, |n| self.index(changed(n), size));
        }
    }

    /// Prints how long `work` took the first time, and the median and the 95th percentile of all.
    fn row(name: &str, runs: usize, mut work: impl FnMut(usize)) {
        let mut times: Vec<Duration> = (0..runs)
            .map(|n| {
                let started = Instant::now();
                work(n);
                started.elapsed()
            })
            .collect();
        let ms = |time: Duration| format!("{:.1} ms", time.as_secs_f64() * 1000.0);
        let first = times[0];
        times.sort();
        let p95 = times[(runs * 95).div_ceil(100) - 1];
        println!("| {name} | {runs} | {} | {} | {} |", ms(first), ms(times[runs / 2]), ms(p95));
    }

    #[test]
    #[ignore = "heavy: run alone with --release --ignored --nocapture search::"]
    fn words_and_vectors_of_a_growing_mailbox() {
        let dimensions = std::env::var("SCALE_DIMENSIONS").map_or(1_024, |value| value.parse().unwrap());
        println!("vectors of {dimensions} values, {} {}", std::env::consts::OS, std::env::consts::ARCH);
        let mut mailbox = Mailbox::new(dimensions);
        for size in [5_000, 50_000, 100_000] {
            mailbox.grow(size);
            mailbox.measure();
        }
    }
}
