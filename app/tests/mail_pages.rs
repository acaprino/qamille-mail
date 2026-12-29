//! The pages of a list read from the tables SQLite keeps (`domain::listing`): the rows, the order and the
//! counts of looking at every message, without reading the mailbox. C3 of the plan of 27 December 2026.
use qamille::{
    application::{
        mail::{MailPage, MailQuery, MailService},
        ports::StoreRepository,
        workspace::WorkspaceService,
    },
    domain::{
        conversation::View,
        emails::{Emails, Parts, Which},
        listing::{self, List, Listed, Page, Place, Range},
    },
    infrastructure::sqlite_store::SqliteStoreRepository,
    model::*,
};
use std::sync::{
    Arc,
    atomic::{AtomicI64, Ordering},
};

#[path = "support/conversation_sample.rs"]
mod sample;
#[path = "support/saved_conversations.rs"]
mod saved_conversations;
#[path = "support/quiet_context.rs"]
mod quiet_context;
use quiet_context::{TestClock, context, context_with};
use sample::{CERTIFIED, DEADLINE, NOW, WORK, mail};
use saved_conversations::*;

/// `store` in a database of its own, with its conversations ready.
fn ready(store: &Store) -> (Scratch, Arc<SqliteStoreRepository>) {
    let scratch = Scratch::new();
    let repository = Arc::new(SqliteStoreRepository::open(scratch.db()).unwrap());
    save(repository.as_ref(), store);
    build(&repository, NOW, 250);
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

/// A row without the name and the revision of its conversation, which each way of finding it gives its own.
fn told(row: &Listed) -> (Place, u32, bool, Option<Vec<u64>>) {
    (row.place, row.account_id, row.pinned, row.conversation.as_ref().map(|conversation| conversation.messages.clone()))
}

const ROWS: usize = 7;

/// Every list of `emails`: its first pages, by place and by number, are parts of the whole list.
fn assert_pages(emails: &Emails, now: i64) {
    let whole: Emails = emails.select(None, Which::All, Parts::Whole, |_| true).unwrap().into_iter().collect();
    for account in [Some(WORK), Some(CERTIFIED), None] {
        for folder in ["Inbox", "Waiting", "Tasks", "Snoozed", "archive", "Sent", "Trash", "label:Progetto", "label:nobody"] {
            for threads in [true, false] {
                let name = format!("{folder} of {account:?}, conversations {threads}, at {now}");
                let list = List { view: View::of(folder), threads, now };
                let all = listing::scan(&whole, account, &list, &Range { limit: usize::MAX, ..Default::default() }).unwrap();
                let read = |after: Option<Place>, skip: usize| -> Page {
                    let page = listing::page(emails, account, &list, &Range { after, skip, limit: ROWS }).unwrap();
                    let kept = |row: &Listed| row.conversation.as_ref().is_none_or(|found| found.revision.contains('.'));
                    assert!(page.rows.iter().all(kept), "{name}: the tables were not used");
                    let expected: Vec<_> = all.rows.iter().skip(page.start).take(ROWS).map(told).collect();
                    assert_eq!(page.rows.iter().map(told).collect::<Vec<_>>(), expected, "{name}, after {after:?} and {skip} more");
                    assert_eq!(page.totals, all.totals, "{name}");
                    page
                };
                let first = read(None, 0);
                assert_eq!(first.start, 0, "{name}");
                assert_eq!(read(None, ROWS).start, ROWS, "{name}");
                if let Some(last) = first.rows.last() {
                    let next = read(Some(last.place), 0);
                    assert_eq!(next.start, first.rows.len(), "{name}");
                    assert_eq!(read(Some(last.place), 2).start, next.start + 2, "{name}");
                }
            }
        }
    }
}

#[test]
fn a_page_from_the_tables_is_the_page_found_by_looking_at_every_message() {
    let (_scratch, repository) = ready(&sample::store());
    let mut rng = sample::Rng::new(sample::SEED);
    let mut next = 20_000;
    assert_pages(&repository.read().unwrap().emails, NOW);
    for step in 1..=80 {
        change(&repository, |store| sample::random_change(&mut rng, store, &mut next));
        if step % 20 == 0 {
            assert_pages(&repository.read_pinned().unwrap().emails, NOW);
        }
    }
    // The snoozes and the reminders are over, and the maintenance did not move them yet.
    assert_pages(&repository.read().unwrap().emails, DEADLINE + 1_000_000);

    // Changes of this copy alone, as those of an action that can still be undone.
    let mut store = repository.read().unwrap();
    let ids = store.emails.ids(None, Which::All, |_| true).unwrap();
    let mut changed = repository.read().unwrap();
    for (at, id) in ids.iter().enumerate().filter(|(at, _)| at % 9 == 0) {
        let email = changed.emails.by_id_mut(*id).unwrap();
        match at / 9 % 6 {
            0 => email.read = !email.read,
            1 => email.folder = "Archive".into(),
            2 => email.pinned = !email.pinned,
            3 => email.snoozed_until = Some(DEADLINE),
            4 => email.labels = vec!["Progetto".into()],
            _ => email.done = !email.done,
        }
    }
    assert_pages(&changed.emails, NOW);
    // The same in a list that shows one account only.
    let _hidden = changed.emails.restrict(&[WORK]);
    assert_pages(&changed.emails, NOW);
    // A message that is only here takes its conversation apart: the list is looked at.
    store.emails.push(mail(90_000, WORK, "Inbox", "only-here@x", "", NOW));
    let list = List { view: View::Inbox, threads: true, now: NOW };
    let page = listing::page(&store.emails, Some(WORK), &list, &Range { limit: 100, ..Default::default() }).unwrap();
    assert!(page.rows.iter().any(|row| row.place.id == 90_000));
}

/// Gmail keeps one message with two labels: it has one row, in the Inbox, and Sent lists it by its label.
#[test]
fn a_message_to_oneself_is_in_the_inbox_and_in_sent() {
    const MINE: u64 = 80_000;
    let labels = |labels: &[&str]| -> Vec<String> { labels.iter().map(|label| label.to_string()).collect() };
    let mut store = sample::store();
    store.emails.push(Email { remote_labels: labels(&["INBOX", "SENT"]), ..mail(MINE, WORK, "Inbox", "to-oneself@x", "", NOW - 10) });
    let (_scratch, repository) = ready(&store);
    // How many rows of each list, by conversation and message by message.
    let listed = || {
        let store = repository.read_pinned().unwrap();
        assert_pages(&store.emails, NOW);
        ["Inbox", "Sent", "Archive", "Trash"].map(|folder| {
            [true, false].map(|threads| {
                let list = List { view: View::of(folder), threads, now: NOW };
                let page = listing::page(&store.emails, Some(WORK), &list, &Range { limit: 1_000, ..Default::default() }).unwrap();
                page.rows.iter().filter(|row| row.place.id == MINE).count()
            })
        })
    };
    assert_eq!(listed(), [[1, 1], [1, 1], [0, 0], [0, 0]]);

    let context = context(repository.clone(), NOW);
    let sent = repository.read().unwrap().emails.iter().filter(|email| email.folder == "Sent").count() + 1;
    assert_eq!(WorkspaceService::new(context.clone()).snapshot().unwrap().counts["Sent"], sent);
    let search = MailQuery { search: "in:sent".into(), account_id: Some(WORK), limit: 100, ..Default::default() };
    assert!(ids(&MailService::new(context.clone()).list(search).unwrap()).contains(&MINE));
    let folders = qamille::mcp::tools::call(context, "list_folders", &serde_json::json!({ "limit": 100 })).unwrap()["data"]["items"].clone();
    let counted = folders.as_array().unwrap().iter().filter(|folder| folder["name"] == "Sent").map(|folder| folder["count"].as_u64().unwrap()).sum::<u64>();
    assert_eq!(counted, sent as u64);

    // The label alone moves it in and out of Sent; the Trash takes it from both.
    change(&repository, |store| store.emails.by_id_mut(MINE).unwrap().remote_labels = labels(&["INBOX"]));
    assert_eq!(listed(), [[1, 1], [0, 0], [0, 0], [0, 0]]);
    change(&repository, |store| {
        let email = store.emails.by_id_mut(MINE).unwrap();
        (email.remote_labels, email.folder) = (labels(&["SENT"]), "Archive".into());
    });
    assert_eq!(listed(), [[0, 0], [1, 1], [1, 1], [0, 0]]);
    change(&repository, |store| store.emails.by_id_mut(MINE).unwrap().folder = "Trash".into());
    assert_eq!(listed(), [[0, 0], [0, 0], [0, 0], [1, 1]]);
}

#[test]
fn a_page_reads_its_index_and_nothing_else() {
    let (_scratch, repository) = ready(&sample::store());
    let place = Place { date: NOW, id: 500 };
    for (folder, threads, index) in [
        ("Inbox", true, "conversation_rows_in_order"),
        ("Archive", true, "conversation_rows_in_order"),
        ("Sent", true, "conversation_rows_in_order"),
        ("label:Progetto", true, "conversation_rows_in_order"),
        ("Inbox", false, "message_glances_in_order"),
        ("Archive", false, "message_glances_in_order"),
        ("Sent", false, "message_glances_sent"),
    ] {
        let list = List { view: View::of(folder), threads, now: NOW };
        for after in [None, Some(place)] {
            let steps = repository.list_plan(WORK, &list, after).unwrap();
            let own: Vec<_> = steps.iter().filter(|step| !["json_each", "SUBQUERY", "BLOOM"].iter().any(|word| step.contains(word))).collect();
            let covered = |step: &&String| step.starts_with("SEARCH") && step.contains(&format!("USING COVERING INDEX {index}"));
            assert!(!own.is_empty() && own.iter().all(covered), "{folder}, conversations {threads}, after {after:?}: {steps:#?}");
        }
    }
}

struct App {
    scratch: Scratch,
    repository: Arc<SqliteStoreRepository>,
    clock: Arc<TestClock>,
    mail: MailService,
}
impl App {
    fn new(store: &Store) -> Self {
        let (scratch, repository) = ready(store);
        let clock = Arc::new(TestClock(AtomicI64::new(NOW)));
        let mail = MailService::new(context_with(repository.clone(), clock.clone()));
        Self { scratch, repository, clock, mail }
    }
    fn page(&self, cursor: Option<String>, limit: usize) -> qamille::application::AppResult<MailPage> {
        self.mail.list(MailQuery { folder: "Inbox".into(), threads: true, limit, cursor, ..Default::default() })
    }
    /// The other process on the same archive, for example the MCP server.
    fn elsewhere(&self, work: impl FnMut(&mut Store)) {
        change(&SqliteStoreRepository::open(self.scratch.db()).unwrap(), work);
    }
}
fn ids(page: &MailPage) -> Vec<u64> {
    page.items.iter().map(|row| row.id).collect()
}

/// Thirty conversations of the same second, and one of two messages that comes back later.
fn same_second() -> Store {
    let mut store = sample::store();
    let mut emails: Vec<Email> = (1..=30).map(|id| mail(id, WORK, "Inbox", &format!("same{id}@x"), "", NOW - 500)).collect();
    for (id, answers) in [(40, ""), (41, "late40@x")] {
        emails.push(Email { snoozed_until: Some(NOW + 60), ..mail(id, WORK, "Inbox", &format!("late{id}@x"), answers, NOW - 100) });
    }
    store.emails = emails.into();
    store
}

#[test]
fn c3_pages_of_the_same_date_follow_each_other_whatever_happens_meanwhile() {
    let app = App::new(&same_second());
    let expected: Vec<u64> = (1..=30).rev().collect();
    let first = app.page(None, 10).unwrap();
    assert_eq!((ids(&first), first.total, first.next_offset), (expected[..10].to_vec(), 30, Some(10)));
    let second = app.page(first.cursor.clone(), 10).unwrap();
    assert_eq!((ids(&second), second.next_offset), (expected[10..20].to_vec(), Some(20)));
    let last = app.page(second.cursor.clone(), 10).unwrap();
    assert_eq!((ids(&last), last.next_offset, last.cursor), (expected[20..].to_vec(), None, None));

    // Another process reads one message: the rows are where they were, and the page goes on.
    app.elsewhere(|store| store.emails.by_id_mut(28).unwrap().read = true);
    assert_eq!(ids(&app.page(first.cursor.clone(), 10).unwrap()), expected[10..20]);
    // It archives a row that was already given: the page that follows would skip one.
    app.elsewhere(|store| store.emails.by_id_mut(25).unwrap().folder = "Archive".into());
    assert_eq!(app.page(first.cursor.clone(), 10).err().unwrap().code, "list_changed");
    // Who took that row from its page by itself says so, and goes on.
    let followed = MailQuery { folder: "Inbox".into(), threads: true, limit: 10, cursor: first.cursor.clone(), offset: 9, ..Default::default() };
    assert_eq!(ids(&app.mail.list(followed).unwrap()), expected[10..20]);
    let again = app.page(None, 10).unwrap();
    assert_eq!(ids(&again), [30, 29, 28, 27, 26, 24, 23, 22, 21, 20]);
    assert_eq!(ids(&app.page(again.cursor.clone(), 3).unwrap()), [19, 18, 17]);

    // The snooze of a conversation ends. No maintenance ran: the list shows it all the same, on top.
    app.clock.0.store(NOW + 61, Ordering::SeqCst);
    let now = app.page(None, 10).unwrap();
    assert_eq!((now.items[0].message_ids.clone(), now.total), (vec![41, 40], 30));
    assert_eq!(app.page(again.cursor, 10).err().unwrap().code, "list_changed");
    // The cursor of a list is of no use to another one.
    let other = MailQuery { folder: "Archive".into(), threads: true, cursor: now.cursor.clone(), ..Default::default() };
    assert_eq!(app.mail.list(other).err().unwrap().code, "list_changed");
    assert_eq!(app.page(Some("1.2".into()), 10).err().unwrap().code, "list_changed");

    // What was selected stays what a command acts on, also when the conversation grew meanwhile.
    let chosen = now.items[0].message_ids.clone();
    app.elsewhere(|store| store.emails.push(mail(50, WORK, "Inbox", "late50@x", "late41@x", NOW + 30)));
    for id in &chosen {
        app.mail.act(*id, "archive", None).unwrap();
    }
    let page = app.page(None, 10).unwrap();
    assert_eq!((page.items[0].id, page.items[0].message_ids.clone()), (50, vec![50]), "the new message was not chosen");
}

#[test]
fn the_pages_and_the_replies_never_read_the_whole_mailbox() {
    let app = App::new(&sample::store());
    let before = app.repository.whole_reads();
    for threads in [true, false] {
        for account_id in [None, Some(WORK)] {
            let query = |cursor| MailQuery { folder: "Inbox".into(), threads, account_id, limit: 20, cursor, ..Default::default() };
            let first = app.mail.list(query(None)).unwrap();
            let next = app.mail.list(query(first.cursor.clone())).unwrap();
            assert!(!next.items.is_empty() && ids(&next).iter().all(|id| !ids(&first).contains(id)));
            app.mail.replies(first.items[0].id, "Inbox", 0, 30).unwrap();
        }
    }
    let call = |arguments: serde_json::Value| {
        let context = context(app.repository.clone(), NOW);
        qamille::mcp::tools::call(context, "list_emails", &arguments).unwrap()["data"].clone()
    };
    let first = call(serde_json::json!({ "limit": 5 }));
    let next = call(serde_json::json!({ "limit": 5, "cursor": first["next_cursor"] }));
    assert_eq!(call(serde_json::json!({ "limit": 5, "page": 2 }))["items"], next["items"]);
    assert_ne!(first["items"], next["items"]);
    assert_eq!(app.repository.whole_reads(), before);
}
