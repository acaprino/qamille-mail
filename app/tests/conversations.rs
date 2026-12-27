//! The conversations (plan of 27 December 2026): the sample mailbox and what the list, the
//! filters and the quotes give for it.
//!
//! `support/conversation_reference.txt` was written from the path that computed everything in
//! memory, before the conversations moved to SQLite: every later phase is compared with it.
use qamille::{
    application::{
        AppResult, ServiceContext,
        assistant::AssistantService,
        indexing_ports::IndexContent,
        mail::{MailQuery, MailService},
        ports::*,
    },
    domain::conversation::conversation_ids,
    infrastructure::{
        fake_compute::{FakeCompute, Inferences},
        gateways::LocalSearch,
        repository::MemoryRepository,
    },
    model::*,
};
use std::{
    collections::BTreeMap,
    sync::{
        Arc,
        atomic::{AtomicBool, AtomicUsize, Ordering},
    },
};

#[path = "support/conversation_sample.rs"]
mod sample;
use sample::{CERTIFIED, NOW, WORK, id};

struct FixedClock;
impl Clock for FixedClock {
    fn now(&self) -> i64 {
        NOW
    }
}
struct NoSecrets;
impl SecretStore for NoSecrets {
    fn get(&self, _: &str) -> AppResult<String> {
        Ok(String::new())
    }
    fn set(&self, _: &str, _: &str) -> AppResult<()> {
        Ok(())
    }
}
struct NoFiles;
impl AttachmentGateway for NoFiles {
    fn total_size(&self, _: &[String]) -> AppResult<u64> {
        Ok(0)
    }
    fn read_text(&self, _: &Attachment) -> AppResult<String> {
        Ok(String::new())
    }
}
/// The provider is never asked for anything.
struct NoNetwork;
impl MailGateway for NoNetwork {
    fn sync(&self, _: &Account) -> AppResult<SyncBatch> {
        panic!("the conversations asked the provider for mail")
    }
    fn apply(&self, _: &Account, _: u32, _: RemoteAction) -> AppResult<()> {
        panic!("the conversations changed the provider's mail")
    }
    fn send(&self, _: &Account, _: &str, _: OutgoingMessage) -> AppResult<()> {
        panic!("the conversations sent a message")
    }
    fn check_login(&self, _: &Account) -> AppResult<()> {
        panic!("the conversations signed in")
    }
}

/// Answers with the sources it was given, and counts what a real one would be paid for.
#[derive(Default)]
struct Echo {
    syntheses: AtomicUsize,
    answers: AtomicUsize,
}
impl AssistantGateway for Echo {
    fn summarize(&self, _: &Settings, _: &str, text: &str) -> AppResult<String> {
        self.syntheses.fetch_add(1, Ordering::SeqCst);
        Ok(text.into())
    }
    fn reply(&self, _: &Settings, _: &Email, instruction: &str) -> AppResult<String> {
        Ok(instruction.into())
    }
    fn ask(&self, _: &Settings, _: &str, context: &str) -> AppResult<String> {
        self.answers.fetch_add(1, Ordering::SeqCst);
        Ok(context.into())
    }
    fn classify(&self, _: &Settings, email: &Email, _: &[String]) -> AppResult<(Category, Vec<String>)> {
        Ok((email.category, vec![]))
    }
}

fn context(repository: Arc<dyn StoreRepository>) -> Arc<ServiceContext> {
    Arc::new(ServiceContext {
        compute: Arc::new(FakeCompute::default()),
        events: Arc::new(NullSink),
        repository,
        mail: Arc::new(NoNetwork),
        secrets: Arc::new(NoSecrets),
        clock: Arc::new(FixedClock),
        attachments: Arc::new(NoFiles),
    })
}

const VIEWS: [&str; 12] = [
    "Inbox", "Waiting", "Tasks", "Snoozed", "Archive", "Sent", "Spam", "Trash",
    "label:Progetto", "label:Preventivi", "label:Amministrazione", "label:Viaggi",
];

fn numbers(ids: impl IntoIterator<Item = u64>) -> String {
    ids.into_iter().map(|id| id.to_string()).collect::<Vec<_>>().join(",")
}

/// Every conversation as the set of its messages: the name of the group is nobody's business.
fn groups(store: &Store) -> Vec<String> {
    let named = conversation_ids(&store.emails);
    let mut groups: BTreeMap<(u32, u64), Vec<u64>> = BTreeMap::new();
    for email in &store.emails {
        groups.entry((email.account_id, named[&email.id])).or_default().push(email.id);
    }
    let mut lines: Vec<_> = groups
        .into_iter()
        .map(|((account, _), mut ids)| {
            ids.sort_unstable();
            format!("{account}: {}", numbers(ids))
        })
        .collect();
    lines.sort();
    lines
}

/// The whole of a view, one line for each row: what is shown and the messages a command would act on.
fn view(mail: &MailService, folder: &str, account_id: Option<u32>) -> Vec<String> {
    let mut lines = Vec::new();
    let mut offset = Some(0);
    while let Some(at) = offset {
        let page = mail
            .list(MailQuery { folder: folder.into(), account_id, threads: true, offset: at, limit: 100, ..Default::default() })
            .unwrap();
        if at == 0 {
            lines.push(format!("rows={} unread={:?} priority={:?}", page.total, page.unread_total, page.priority_total));
        }
        lines.extend(page.items.iter().map(|row| {
            format!(
                "{} [{}] {}{}{}{} files={}",
                row.id,
                numbers(row.message_ids.iter().copied()),
                row.section,
                if row.read { "" } else { " unread" },
                if row.pinned { " pinned" } else { "" },
                if row.done { " done" } else { "" },
                row.attachment_count,
            )
        }));
        offset = page.next_offset;
    }
    lines
}

/// The views of each account and of both together, by a readable name.
fn views(mail: &MailService) -> BTreeMap<String, Vec<String>> {
    let mut all = BTreeMap::new();
    for (scope, account) in [("work", Some(WORK)), ("certified", Some(CERTIFIED)), ("both", None)] {
        for folder in VIEWS {
            all.insert(format!("{folder} {scope}"), view(mail, folder, account));
        }
    }
    all
}

fn filters(mail: &MailService) -> Vec<String> {
    [
        "PRV-418",
        "from:giulia",
        "from:giulia 12.500",
        "subject:\"Avvio lavori\"",
        "has:attachment filename:PRV-418",
        "label:Preventivi",
        "is:unread label:Progetto in:inbox",
        "on:2026-03-03 PRV-418",
        "after:2026-03-05 PRV-418",
        "in:spam ordine",
        "from:giulia in:sent",
    ]
    .into_iter()
    .map(|search| {
        let page = mail.list(MailQuery { search: search.into(), sort: "newest".into(), limit: 100, ..Default::default() }).unwrap();
        format!("{search} => {} [{}]", page.total, numbers(page.items.iter().map(|row| row.id)))
    })
    .collect()
}

/// What an answer may quote: the messages found for a question and, before and after its
/// transcript was corrected, the meeting.
fn quotes(store: &Store) -> Vec<String> {
    // The word index refuses an id above `i64::MAX`, which the ids given out one by one never reach.
    let mut store = store.clone();
    store.emails.retain(|email| i64::try_from(email.id).is_ok());
    let compute = Arc::new(FakeCompute::default());
    let search = Arc::new(LocalSearch::new(compute.clone()));
    let messages = sample::negotiation();
    for email in &messages {
        let content = IndexContent { email: email.clone(), media: vec![], warnings: vec![] };
        assert!(search.index_document(&store, &content, &AtomicBool::new(false)).unwrap().indexed);
    }
    let made = compute.inferences();
    assert!(made.segmentations > 0 && made.documents >= messages.len());
    assert_eq!((made.queries, made.images), (0, 0));

    let echo = Arc::new(Echo::default());
    let assistant = AssistantService::new(context(Arc::new(MemoryRepository::new(store))), echo.clone(), search);
    let mut lines = Vec::new();
    for question in ["Qual è il totale del preventivo PRV-418?", "Quando cominciano i lavori?"] {
        let mut sources: Vec<_> = assistant
            .ask(question)
            .unwrap()
            .sources
            .into_iter()
            .map(|hit| format!("{question} {} {}: {}", hit.email_id, hit.attachment.map(|file| file.name).unwrap_or_default(), hit.passage))
            .collect();
        // Two messages as good as each other have no order of their own.
        sources.sort();
        lines.extend(sources);
    }
    assert_eq!(echo.answers.load(Ordering::SeqCst), 2);
    assert_eq!(echo.syntheses.load(Ordering::SeqCst), 0);
    assert_eq!(compute.inferences(), Inferences { queries: 2, ..made }, "a question embeds only itself");
    for revision in [1, 2] {
        let found = qamille::application::meetings::search_details(&[sample::meeting(revision)], "preventivo sconto", 10).unwrap();
        lines.extend(found.into_iter().map(|hit| {
            format!(
                "meeting {} {} {} {} {:?}: {}",
                hit.meeting_id,
                hit.kind,
                hit.version.unwrap_or_default(),
                hit.segment_id.unwrap_or_default(),
                hit.at_ms,
                hit.text
            )
        }));
    }
    lines
}

fn reference(store: &Store, mail: &MailService) -> String {
    let mut text = String::from("Seed ");
    text.push_str(&format!("{}. Each row: the message shown, [the messages a command acts on], section, state.\n", sample::SEED));
    let mut section = |name: &str, lines: Vec<String>| {
        text.push_str(&format!("\n# {name}\n"));
        for line in lines {
            text.push_str(&line);
            text.push('\n');
        }
    };
    section("conversations", groups(store));
    for (name, lines) in views(mail) {
        section(&name, lines);
    }
    section("filters", filters(mail));
    section("quotes", quotes(store));
    text
}

/// Compared line by line: a difference names the row, not 1,000 lines of text.
fn same_as_the_reference(found: &str) {
    let saved = include_str!("support/conversation_reference.txt");
    if found == saved {
        return;
    }
    println!("---- found ----\n{found}---- end ----");
    let (mut section, mut differences) = ("", Vec::new());
    let mut lines = saved.lines();
    for line in found.lines() {
        if line.starts_with("# ") {
            section = line;
        }
        let expected = lines.next().unwrap_or("(nothing)");
        if line != expected && differences.len() < 5 {
            differences.push(format!("{section}\n  expected {expected}\n  found    {line}"));
        }
    }
    panic!("the sample no longer gives the reference:\n{}", differences.join("\n"));
}

/// The only test that sets `QAMILLE_DATA`, which is of the whole process: the passages are files there.
#[test]
fn the_list_the_filters_and_the_quotes_of_the_sample_are_those_of_the_reference() {
    let root = std::env::temp_dir().join(format!("qamille-conversations-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&root);
    std::fs::create_dir_all(&root).unwrap();
    unsafe { std::env::set_var("QAMILLE_DATA", &root) };
    let store = sample::store();
    std::fs::write(Store::path(), serde_json::to_vec(&store).unwrap()).unwrap();
    let mail = MailService::new(context(Arc::new(MemoryRepository::new(store.clone()))));
    let found = reference(&store, &mail);
    let _ = std::fs::remove_dir_all(&root);
    same_as_the_reference(&found);
}

#[test]
fn the_sample_has_the_cases_it_was_made_for() {
    let store = sample::store();
    let named = conversation_ids(&store.emails);
    let together = |ids: &[u64]| ids.iter().all(|id| named[id] == named[&ids[0]]);
    assert!(together(&[id::QUOTE, id::DISCOUNT, id::AGREEMENT, id::START]));
    assert!(together(&[id::ORDER_ASKED, id::ORDER_ANSWERED, id::ORDER_CONFIRMED, id::ORDER_SPAM, id::ORDER_TRASHED]));
    assert!(together(&[id::PEC_SENT, id::PEC_ACCEPTED, id::PEC_DELIVERED, id::PEC_ANSWER]));
    assert!(together(&id::CYCLE));
    assert!(together(&[id::FIRST_OF_LONG, id::FIRST_OF_LONG + 159]), "the long conversation is one, link by link");
    assert!(!together(&[id::SHARED_WORK, id::SHARED_CERTIFIED]), "the same Message-ID in two accounts");
    assert!(!together(&id::NAMELESS), "messages without identifiers");
    assert!(id::SAME_TIME[1] > i64::MAX as u64);
    assert_eq!(serde_json::to_string(&store).unwrap(), serde_json::to_string(&sample::store()).unwrap(), "the seed gives the same mail each time");
}
