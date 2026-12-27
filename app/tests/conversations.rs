//! The conversations (plan of 27 December 2026): the sample mailbox and what the list, the
//! filters and the quotes give for it.
//!
//! `support/conversation_reference.txt` was written from the path that computed everything in
//! memory, before the conversations moved to SQLite: every later phase is compared with it.
//! Then the conversations SQLite keeps: they follow every write of mail, C1 and C2 included. Their
//! first building on an existing archive is in `conversation_migration.rs`.
use qamille::{
    application::{
        AppResult,
        assistant::AssistantService,
        indexing_ports::IndexContent,
        mail::{MailQuery, MailService},
        maintenance::MaintenanceService,
        ports::*,
    },
    domain::{
        conversation::{View, conversation_ids, list_order},
        listing::{self, List, Range},
    },
    infrastructure::{
        fake_compute::{FakeCompute, Inferences},
        gateways::LocalSearch,
        repository::MemoryRepository,
        sqlite_store::SqliteStoreRepository,
    },
    model::*,
};
use std::{
    collections::{BTreeMap, HashMap},
    path::Path,
    sync::{
        Arc,
        atomic::{AtomicBool, AtomicUsize, Ordering},
    },
};

#[path = "support/conversation_sample.rs"]
mod sample;
#[path = "support/saved_conversations.rs"]
mod saved_conversations;
#[path = "support/quiet_context.rs"]
mod quiet_context;
use quiet_context::context;
use sample::{CERTIFIED, NOW, WORK, id, mail};
use saved_conversations::*;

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
fn views(service: &MailService) -> BTreeMap<String, Vec<String>> {
    let mut all = BTreeMap::new();
    for (scope, account) in [("work", Some(WORK)), ("certified", Some(CERTIFIED)), ("both", None)] {
        for folder in VIEWS {
            all.insert(format!("{folder} {scope}"), view(service, folder, account));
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
    let assistant = AssistantService::new(context(Arc::new(MemoryRepository::new(store)), NOW), echo.clone(), search);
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

const REFERENCE: &str = include_str!("support/conversation_reference.txt");

/// Compared line by line: a difference names the row, not 1,000 lines of text.
fn same_as_the_reference(found: &str) {
    let saved = REFERENCE;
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
    let mail = MailService::new(context(Arc::new(MemoryRepository::new(store.clone())), NOW));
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

// ---- The conversations SQLite keeps ----

/// The sample in a database of its own, with its conversations ready.
fn ready(store: &Store) -> (Scratch, Arc<SqliteStoreRepository>) {
    let scratch = Scratch::new();
    let repository = Arc::new(SqliteStoreRepository::open(scratch.db()).unwrap());
    save(repository.as_ref(), store);
    build(&repository, NOW, 37);
    (scratch, repository)
}

fn change(repository: &SqliteStoreRepository, mut change: impl FnMut(&mut Store)) {
    repository
        .transaction(&mut |store| {
            change(store);
            Ok(())
        })
        .unwrap();
}

/// The lists of the reference written again from the saved rows alone: an index gives the order, the
/// members and the rule of the view give the messages a command acts on.
fn saved_lists(db: &Path, store: &Store) -> BTreeMap<String, Vec<String>> {
    let raw = rusqlite::Connection::open(db).unwrap();
    let emails: HashMap<u64, &Email> = store.emails.iter().map(|email| (email.id, email)).collect();
    let mut members: HashMap<i64, Vec<&Email>> = HashMap::new();
    let mut statement = raw.prepare("SELECT conversation_id, email_id FROM conversation_members").unwrap();
    for row in statement.query_map([], |row| Ok((row.get::<_, i64>(0)?, row.get::<_, i64>(1)? as u64))).unwrap() {
        let (conversation, email) = row.unwrap();
        members.entry(conversation).or_default().push(emails[&email]);
    }
    let mut lists = BTreeMap::new();
    for (scope, account) in [("work", Some(WORK)), ("certified", Some(CERTIFIED)), ("both", None)] {
        for folder in VIEWS {
            let shown = View::of(folder);
            let mut lines = Vec::new();
            let (mut total_unread, mut priority) = (0, 0);
            let mut statement = raw
                .prepare(
                    "SELECT conversation_id, head_id, section, pinned, done, unread, attachments, messages FROM conversation_rows \
                     WHERE view_key = ?1 AND (?2 IS NULL OR account_id = ?2) \
                     ORDER BY sort_date DESC, (head_id < 0) DESC, head_id DESC",
                )
                .unwrap();
            let mut rows = statement.query((shown.key(), account)).unwrap();
            while let Some(row) = rows.next().unwrap() {
                let mut held: Vec<_> =
                    members[&row.get::<_, i64>(0).unwrap()].iter().copied().filter(|email| shown.holds(email, NOW)).collect();
                held.sort_by_key(|email| list_order(email));
                let (head, section) = (row.get::<_, i64>(1).unwrap() as u64, row.get::<_, String>(2).unwrap());
                let (pinned, done, unread) = (row.get::<_, bool>(3).unwrap(), row.get::<_, bool>(4).unwrap(), row.get::<_, i64>(5).unwrap());
                assert_eq!(row.get::<_, i64>(7).unwrap(), held.len() as i64, "the count of {folder} {scope}, row {head}");
                total_unread += unread;
                priority += usize::from(unread > 0 && section == "Priority");
                lines.push(format!(
                    "{head} [{}] {section}{}{}{} files={}",
                    numbers(held.iter().map(|email| email.id)),
                    if unread == 0 { "" } else { " unread" },
                    if pinned { " pinned" } else { "" },
                    if done { " done" } else { "" },
                    row.get::<_, i64>(6).unwrap(),
                ));
            }
            let inbox = folder == "Inbox";
            let headline = format!(
                "rows={} unread={:?} priority={:?}",
                lines.len(),
                inbox.then_some(total_unread),
                inbox.then_some(priority)
            );
            lines.insert(0, headline);
            lists.insert(format!("{folder} {scope}"), lines);
        }
    }
    lists
}

#[test]
fn the_saved_conversations_give_the_lists_of_the_reference() {
    let store = sample::store();
    let (scratch, repository) = ready(&store);
    assert_saved(&scratch.db(), &store, NOW);
    let mut sections: BTreeMap<&str, Vec<&str>> = BTreeMap::new();
    let mut name = "";
    for line in REFERENCE.lines() {
        if let Some(title) = line.strip_prefix("# ") {
            name = title;
        } else if !line.is_empty() {
            sections.entry(name).or_default().push(line);
        }
    }
    let lists = saved_lists(&scratch.db(), &store);
    assert_eq!(lists.len(), 36);
    for (name, lines) in &lists {
        assert_eq!(lines, &sections[name.as_str()], "{name}");
    }
    let mut groups: Vec<_> =
        saved(&scratch.db()).keys().map(|(account, members)| format!("{account}: {}", numbers(members.iter().copied()))).collect();
    groups.sort();
    assert_eq!(groups, sections["conversations"]);
    assert_eq!(repository.whole_reads(), 1, "the building reads batches, never the whole mailbox");
}

#[test]
fn every_write_keeps_the_saved_conversations_equal_to_the_rules() {
    let (scratch, repository) = ready(&sample::store());
    let mut rng = sample::Rng::new(sample::SEED);
    let mut next = 20_000;
    for step in 0..150 {
        change(&repository, |store| sample::random_change(&mut rng, store, &mut next));
        if step % 5 == 0 {
            assert_saved(&scratch.db(), &repository.read().unwrap(), NOW);
        }
    }
    assert_saved(&scratch.db(), &repository.read().unwrap(), NOW);
    let states = states(&scratch.db());
    assert!(states.values().all(|state| *state == ("ready".to_string(), 1)), "no write had to start an account again: {states:?}");

    // An account that goes away takes its conversations with it.
    change(&repository, |store| {
        store.accounts.retain(|account| account.id != CERTIFIED);
        store.emails.retain(|email| email.account_id != CERTIFIED);
    });
    assert_saved(&scratch.db(), &repository.read().unwrap(), NOW);
    assert_eq!(saved_conversations::states(&scratch.db()).keys().copied().collect::<Vec<_>>(), [WORK]);
}

/// Two conversations in one account, and in the other the same keys as the second.
fn two_conversations() -> Store {
    let mut store = sample::store();
    store.emails = vec![
        mail(1, WORK, "Inbox", "a-1@x", "", 100),
        mail(2, WORK, "Inbox", "a-2@x", "a-1@x", 110),
        // Their parent has not arrived: only its key joins them.
        mail(3, WORK, "Inbox", "b-1@x", "ponte@x", 120),
        mail(4, WORK, "Inbox", "b-2@x", "ponte@x", 130),
        mail(5, CERTIFIED, "Inbox", "b-1@x", "ponte@x", 120),
    ]
    .into();
    store
}

#[test]
fn c1_a_late_key_joins_two_conversations_and_its_removal_parts_them() {
    let (scratch, repository) = ready(&two_conversations());
    let of = |email| conversation_of(&scratch.db(), email);
    let ((_, first), before) = of(1);
    let ((_, second), late) = of(3);
    let (_, elsewhere) = of(5);
    assert_eq!((first, second), (vec![1, 2], vec![3, 4]));

    let vectors: Vec<_> = repository.read().unwrap().emails.iter().map(|email| (email.id, email.search_index.clone())).collect();
    change(&repository, |store| store.emails.push(mail(6, WORK, "Inbox", "ponte@x", "a-2@x", 125)));
    let ((account, together), joined) = of(3);
    assert_eq!((account, together), (WORK, vec![1, 2, 3, 4, 6]));
    assert_eq!(joined.id, before.id, "the conversation with the oldest message goes on");
    assert!(joined.content > before.content);
    assert_eq!(of(5), ((CERTIFIED, vec![5]), elsewhere.clone()), "the same key in another account joins nothing");

    change(&repository, |store| store.emails.retain(|email| email.id != 6));
    let ((_, first), after) = of(1);
    let ((_, second), apart) = of(3);
    assert_eq!((first, second), (vec![1, 2], vec![3, 4]));
    assert_eq!(after.id, before.id);
    assert!(apart.id > late.id && apart.id != before.id, "a conversation that ended does not lend its id: {} after {}", apart.id, late.id);
    assert_eq!(of(5), ((CERTIFIED, vec![5]), elsewhere));
    let now: Vec<_> = repository.read().unwrap().emails.iter().map(|email| (email.id, email.search_index.clone())).collect();
    assert_eq!(now, vectors, "nothing asks to embed again messages that did not change");
    assert_saved(&scratch.db(), &repository.read().unwrap(), NOW);

    // The first message goes: the conversation keeps its id and is named after the next one.
    change(&repository, |store| store.emails.retain(|email| email.id != 1));
    let ((_, left), named) = of(2);
    assert_eq!((left, named.id, named.anchor), (vec![2], before.id, 2));
}

#[test]
fn c2_archiving_from_the_inbox_moves_only_what_the_inbox_shows() {
    let mut store = sample::store();
    // The certified message with its receipts and the answer, and one more that ended in Spam.
    store.emails.push(mail(339, CERTIFIED, "Spam", "pec-spam@x", "pec-1@legal", 1_773_500_000));
    let (scratch, repository) = ready(&store);
    let service = MailService::new(context(repository.clone(), NOW));
    let inbox = || {
        let query = MailQuery { folder: "Inbox".into(), account_id: Some(CERTIFIED), threads: true, limit: 200, ..Default::default() };
        service.list(query).unwrap().items
    };
    let row = inbox().into_iter().find(|row| row.message_ids.contains(&id::PEC_ANSWER)).unwrap();
    assert_eq!(row.message_ids, [id::PEC_ANSWER, id::PEC_DELIVERED, id::PEC_ACCEPTED], "the commands of the row act on these");
    let shown: Vec<_> = row.replies.iter().map(|reply| reply.id).collect();
    assert!(shown.contains(&id::PEC_SENT) && !shown.contains(&339), "Sent is there to read, Spam is not: {shown:?}");
    let ((_, members), saved) = conversation_of(&scratch.db(), id::PEC_ANSWER);
    assert_eq!(members, [id::PEC_SENT, id::PEC_ACCEPTED, id::PEC_DELIVERED, id::PEC_ANSWER, 339]);
    let counts = |rows: &BTreeMap<String, Row>| rows.iter().map(|(view, row)| (view.clone(), row.5, row.6)).collect::<Vec<_>>();
    let line = |view: &str, messages, unread| (view.to_string(), messages, unread);
    assert_eq!(
        counts(&saved.rows),
        [line("Inbox", 3, 2), line("folder:sent", 1, 0), line("folder:spam", 1, 1)],
        "the unread message in Spam is in no other count"
    );

    for id in &row.message_ids {
        service.act(*id, "archive", None).unwrap();
    }
    let folder = |id| repository.read().unwrap().email(id).unwrap().folder.clone();
    assert_eq!(row.message_ids.iter().map(|id| folder(*id)).collect::<Vec<_>>(), ["Archive"; 3]);
    assert_eq!((folder(id::PEC_SENT), folder(339)), ("Sent".into(), "Spam".into()));
    assert!(inbox().iter().all(|row| !row.message_ids.contains(&id::PEC_ANSWER)));
    let (_, after) = conversation_of(&scratch.db(), id::PEC_ANSWER);
    assert_eq!(counts(&after.rows), [line("folder:archive", 3, 2), line("folder:sent", 1, 0), line("folder:spam", 1, 1)]);
    assert_eq!((after.id, after.content), (saved.id, saved.content), "moving mail changes the lists, not what was written");
    assert!(after.view > saved.view);
    assert_saved(&scratch.db(), &repository.read().unwrap(), NOW);
}

#[test]
fn revisions_tell_a_change_of_the_lists_from_a_change_of_the_text() {
    let (scratch, repository) = ready(&sample::store());
    let mut last = conversation_of(&scratch.db(), id::QUOTE).1;
    let mut moved = |name: &str, edit: &dyn Fn(&mut Email)| {
        change(&repository, |store| edit(store.email_mut(id::QUOTE).unwrap()));
        let now = conversation_of(&scratch.db(), id::QUOTE).1;
        let grown = (now.content - last.content, now.view - last.view);
        assert_eq!(now.id, last.id, "{name}");
        last = now;
        grown
    };
    assert_eq!(moved("unread", &|email| email.read = false), (0, 1));
    assert_eq!(moved("a label alone", &|email| email.labels.push("Nuova".into())), (0, 1));
    assert_eq!(moved("its index", &|email| email.search_index.attempts = 1), (0, 0));
    assert_eq!(moved("its text leaves this computer", &|email| (email.remote_only, email.body) = (true, String::new())), (0, 0));
    assert_eq!(moved("another PDF", &|email| *email = Email { read: email.read, labels: email.labels.clone(), ..sample::quote_with_another_pdf() }), (1, 0));
}

#[test]
fn a_snooze_that_ends_moves_the_conversation_without_new_mail() {
    let (scratch, repository) = ready(&sample::store());
    let ends = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_secs() as i64 + 3_600;
    change(&repository, |store| store.email_mut(id::SHARED_WORK).unwrap().snoozed_until = Some(ends));
    let views = || conversation_of(&scratch.db(), id::SHARED_WORK).1.rows.into_keys().collect::<Vec<_>>();
    assert_eq!(views(), ["Snoozed"]);
    assert!(!repository.conversation_step(ends - 1, 500).unwrap(), "nothing to do before the time");
    assert_eq!(build(&repository, ends, 500), 1);
    assert_eq!(views(), ["Inbox"]);
    assert_saved(&scratch.db(), &repository.read().unwrap(), ends);
}

#[test]
fn a_new_account_has_its_conversations_with_its_first_messages() {
    let (scratch, repository) = ready(&sample::store());
    let account = |id: u32| Account { id, email: format!("nuova-{id}@example.invalid"), ..Default::default() };
    let messages = |account: u32, first: u64, count: u64| {
        (first..first + count).map(move |id| {
            let answers = if id % 3 == 0 { String::new() } else { format!("nuova-{}@x", id - 1) };
            mail(id, account, "Inbox", &format!("nuova-{id}@x"), &answers, NOW - id as i64 % 1_000)
        })
    };
    change(&repository, |store| store.accounts.extend([account(3), account(4)]));
    change(&repository, |store| store.emails.extend(messages(3, 40_000, 30)));
    // No maintenance ran: the lists of all accounts still read the saved rows.
    assert_eq!(states(&scratch.db())[&3], ("ready".to_string(), 1));
    let store = repository.read().unwrap();
    let list = List { view: View::Inbox, threads: true, now: NOW };
    let page = listing::page(&store.emails, None, &list, &Range { limit: 50, ..Default::default() }).unwrap();
    let kept = |row: &listing::Listed| row.conversation.as_ref().is_some_and(|found| found.revision.contains('.'));
    assert!(!page.rows.is_empty() && page.rows.iter().all(kept), "every message was read");
    assert_saved(&scratch.db(), &store, NOW);
    change(&repository, |store| store.emails.extend(messages(3, 40_030, 5)));
    assert_saved(&scratch.db(), &repository.read().unwrap(), NOW);

    // So many at once would hold the write: the maintenance makes them.
    change(&repository, |store| store.emails.extend(messages(4, 50_000, 1_001)));
    assert!(!states(&scratch.db()).contains_key(&4));
    build(&repository, NOW, 250);
    assert_saved(&scratch.db(), &repository.read().unwrap(), NOW);
}

#[test]
fn the_maintenance_builds_the_conversations_without_a_server() {
    let scratch = Scratch::new();
    let repository = Arc::new(SqliteStoreRepository::open(scratch.db()).unwrap());
    save(repository.as_ref(), &sample::store());
    as_version_nine(&scratch.db());
    let repository = Arc::new(SqliteStoreRepository::open(scratch.db()).unwrap());
    let maintenance = MaintenanceService::new(context(repository.clone(), NOW));
    assert!(saved(&scratch.db()).is_empty());
    maintenance.run_once().unwrap();
    assert_saved(&scratch.db(), &repository.read().unwrap(), NOW);
}
