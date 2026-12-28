//! What the archive gives of its messages without reading them all: the ones at a glance, the space they
//! take, the people in them, one state of the mail for as long as it is needed, and the rows a sync is about.
use qamille::{
    application::ports::StoreRepository,
    domain::{
        contact_view::Correspondents,
        emails::{Emails, Parts, Which},
        glance::Glance,
        storage, sync_merge,
    },
    infrastructure::sqlite_store::SqliteStoreRepository,
    model::*,
};
use rusqlite::Connection;
use std::{
    collections::{BTreeMap, HashMap},
    sync::Arc,
};

#[path = "support/conversation_sample.rs"]
mod sample;
#[path = "support/saved_conversations.rs"]
mod saved_conversations;
use sample::{CERTIFIED, NOW, WORK, id};
use saved_conversations::*;

fn change(repository: &dyn StoreRepository, mut change: impl FnMut(&mut Store)) {
    repository
        .transaction(&mut |store| {
            change(store);
            Ok(())
        })
        .unwrap();
}
fn told(glance: &Glance) -> String {
    let Glance { id, account_id, folder, date, marks, returned_at, snoozed_until, reminder_at, global_id, uid, uid_validity, content, index_version, retry_at, .. } =
        *glance;
    format!(
        "{account_id} {id} {folder} {date} {marks:b} {returned_at:?} {snoozed_until:?} {reminder_at:?} {global_id:?} {uid:?} \
         {uid_validity:?} {content} {index_version} {retry_at} {}",
        glance.bytes()
    )
}
/// The messages of `emails` at a glance, as it gives them and as its messages say.
fn assert_glances(emails: &Emails) {
    let mut given = BTreeMap::new();
    emails.glances(None, |glance| assert!(given.insert((glance.account_id, glance.id), told(glance)).is_none())).unwrap();
    let mut expected = BTreeMap::new();
    emails
        .visit(None, Which::All, Parts::Whole, |email| {
            expected.insert((email.account_id, email.id), told(&Glance::of(email)));
        })
        .unwrap();
    assert!(given == expected, "{:#?}", given.iter().filter(|(key, glance)| expected.get(*key) != Some(glance)).take(3).collect::<Vec<_>>());
}
fn assert_kept(repository: &SqliteStoreRepository) {
    let store = repository.read_shared().unwrap();
    assert_glances(&store.emails);
    let indexes: HashMap<u64, u64> = [(id::QUOTE, 700), (id::PEC_SENT, 90)].into();
    for account in [WORK, CERTIFIED] {
        let measured = storage::usage_with_storage_bytes(&store, account, &indexes, &HashMap::new()).map(|usage| usage.used_bytes);
        assert_eq!(storage::used_bytes(&store, account, &indexes, &HashMap::new()).unwrap(), measured, "the space of account {account}");
    }
    assert_eq!(*repository.correspondents().unwrap(), Correspondents::of(&store.emails).unwrap(), "the people");
}

#[test]
fn every_write_keeps_the_messages_at_a_glance_and_the_people_equal_to_the_mail() {
    let scratch = Scratch::new();
    let repository = SqliteStoreRepository::open(scratch.db()).unwrap();
    save(&repository, &sample::store());
    assert_eq!(glances_state(&Connection::open(scratch.db()).unwrap()).as_deref(), Some("1:ready"), "a new archive has them at once");
    let mut rng = sample::Rng::new(11);
    let mut next = 20_000;
    for step in 0..90 {
        change(&repository, |store| sample::random_change(&mut rng, store, &mut next));
        if step % 15 == 0 {
            assert_kept(&repository);
        }
        let store = repository.read_shared().unwrap();
        assert_eq!(*repository.correspondents().unwrap(), Correspondents::of(&store.emails).unwrap(), "the people after {step}");
    }
    assert_kept(&repository);
    // As a list that has changes of its own gives them, and one that shows one account only.
    let mut store = repository.read().unwrap();
    for account in [WORK, CERTIFIED] {
        let first = store.emails.ids(Some(account), Which::All, |_| true).unwrap()[0];
        let email = store.emails.by_id_mut(first).unwrap();
        email.folder = "Trash".into();
        email.body.push_str(" ancora");
    }
    assert_glances(&store.emails);
    let _hidden = store.emails.restrict(&[WORK]);
    assert_glances(&store.emails);
    let mut accounts = Vec::new();
    store.emails.glances(None, |glance| accounts.push(glance.account_id)).unwrap();
    assert!(!accounts.is_empty() && accounts.iter().all(|account| *account == WORK), "a changed message of another account is not shown");
}

#[test]
fn an_archive_of_before_gets_the_messages_at_a_glance_across_interruptions() {
    let scratch = Scratch::new();
    save(&SqliteStoreRepository::open(scratch.db()).unwrap(), &sample::store());
    as_version_nine(&scratch.db());
    let raw = Connection::open(scratch.db()).unwrap();
    let mut rng = sample::Rng::new(12);
    let mut next = 20_000;
    let mut states = Vec::new();
    loop {
        // Each time the window opens again. Until the end the counters read the messages.
        let repository = SqliteStoreRepository::open(scratch.db()).unwrap();
        states.push(glances_state(&raw).unwrap());
        if states.last().unwrap().ends_with(":ready") {
            break;
        }
        if states.len() % 3 == 0 {
            assert_kept(&repository);
        }
        assert!(repository.conversation_step(NOW, 60).unwrap());
        change(&repository, |store| sample::random_change(&mut rng, store, &mut next));
        assert!(states.len() < 200, "the messages at a glance never end");
    }
    assert!(states.len() > 5, "{states:?}");
    let repository = SqliteStoreRepository::open(scratch.db()).unwrap();
    assert_kept(&repository);
    build(&repository, NOW, 500);
    assert_saved(&scratch.db(), &repository.read().unwrap(), NOW);

    // Another version of the rules: they are made again.
    raw.execute("UPDATE meta SET value = '0:ready' WHERE name = 'message_glances'", []).unwrap();
    raw.execute("UPDATE message_glances SET marks = 0, bytes = 1", []).unwrap();
    assert_kept(&repository);
    build(&repository, NOW, 500);
    assert_eq!(glances_state(&raw).as_deref(), Some("1:ready"));
    assert_kept(&repository);
}

#[test]
fn a_pinned_store_keeps_its_mail_while_another_process_writes() {
    let scratch = Scratch::new();
    let repository = Arc::new(SqliteStoreRepository::open(scratch.db()).unwrap());
    save(repository.as_ref(), &sample::store());
    let pinned = repository.read_pinned().unwrap();
    let shared = repository.read_shared().unwrap();
    change(&SqliteStoreRepository::open(scratch.db()).unwrap(), |store| {
        store.emails.by_id_mut(id::QUOTE).unwrap().subject = "Cambiato".into();
        store.emails.remove_id(id::START).unwrap();
    });
    assert_ne!(pinned.emails.by_id(id::QUOTE).unwrap().subject, "Cambiato");
    assert!(pinned.emails.by_id(id::START).is_some());
    assert_eq!(shared.emails.by_id(id::QUOTE).unwrap().subject, "Cambiato", "without it a message is read as it is by then");
    drop(pinned);
    // Its connection goes back to the others and sees the last state again.
    assert!(repository.read_pinned().unwrap().emails.by_id(id::START).is_none());
}

/// Enough of them that several connections read them together.
#[test]
fn many_messages_of_a_pinned_store_are_all_of_one_state() {
    const MANY: u64 = 2_500;
    let scratch = Scratch::new();
    let repository = SqliteStoreRepository::open(scratch.db()).unwrap();
    let email = |id: u64| Email { id, account_id: WORK, folder: "Archive".into(), subject: "prima".into(), body: format!("testo {id}"), date: id as i64, ..Default::default() };
    save(&repository, &Store { emails: (1..=MANY).map(email).collect(), next_id: MANY + 1, ..sample::store() });
    let subjects = |store: &Store| {
        let mut seen: BTreeMap<String, usize> = BTreeMap::new();
        store.emails.visit(None, Which::All, Parts::Heads, |email| *seen.entry(email.subject.clone()).or_default() += 1).unwrap();
        seen
    };
    let all = |subject: &str, count: u64| BTreeMap::from([(subject.to_owned(), count as usize)]);
    let (read, unread) = (repository.read_pinned().unwrap(), repository.read_pinned().unwrap());
    assert_eq!(subjects(&read), all("prima", MANY));
    change(&SqliteStoreRepository::open(scratch.db()).unwrap(), |store| {
        store.emails.remove_id(1_200).unwrap();
        let ids = store.emails.ids(None, Which::All, |_| true).unwrap();
        store.emails.change_each(&ids, |email| email.subject = "dopo".into());
    });
    // The second one had read nothing before the write.
    for pinned in [&read, &unread] {
        assert_eq!(subjects(pinned), all("prima", MANY));
        let wanted: Vec<u64> = (1..=MANY).rev().collect();
        let picked = pinned.emails.pick(&wanted, Parts::Whole).unwrap();
        assert!(picked.iter().map(|email| email.id).eq(wanted), "in the order asked for");
        assert!(picked.iter().all(|email| email.body == format!("testo {}", email.id)));
    }
    for store in [repository.read_shared().unwrap(), repository.read_pinned().unwrap()] {
        assert_eq!(subjects(&store), all("dopo", MANY - 1));
    }
}

#[test]
fn a_message_of_a_sync_finds_its_row_by_identity() {
    let rows: Emails =
        (1..=3_000).map(|id| Email { id, account_id: 1, uid: Some(id as u32), remote_global_id: Some(id), ..Default::default() }).collect();
    let incoming: Vec<Email> = rows.iter().map(|row| Email { id: 0, ..Email::clone(row) }).collect();
    let found = sync_merge::rows_of(&rows, 1, &incoming.iter().collect::<Vec<_>>()).unwrap();
    assert!(found.iter().zip(1..).all(|(row, id)| *row == Some(id)));
    let different = Email { id: 0, remote_global_id: Some(11_001), ..rows[0].clone() };
    assert_eq!(sync_merge::rows_of(&rows, 1, &[&different]).unwrap(), [None], "a shared UID is not enough");
    assert_eq!(sync_merge::rows_of(&rows, 2, &[&incoming[0]]).unwrap(), [None], "nor the row of another account");
}

#[test]
fn a_message_to_oneself_archived_elsewhere_leaves_the_inbox_here() {
    // The copy written when it left, and the one that arrived.
    let sent = Email { id: 1, account_id: 1, folder: "Sent".into(), local_sent: true, message_id: "<own@example.com>".into(), ..Default::default() };
    let arrived = Email { id: 2, folder: "Inbox".into(), local_sent: false, remote_global_id: Some(700), ..sent.clone() };
    let rows: Emails = vec![sent.clone(), arrived.clone()].into();
    let mut written = sync_merge::Written::default();
    written.add(&sent);
    written.add(&arrived);
    // As the sync says it: of a row it knows, or of a message the folder of the sent ones lists.
    for id in [2, 0] {
        let listed = Email { id, folder: "Sent".into(), ..arrived.clone() };
        assert_eq!(sync_merge::rows_of(&rows, 1, &[&listed]).unwrap(), [Some(2)], "{id}");
        assert_eq!(written.find(&rows, &listed), Some(2), "{id}, after both were written by the same sync");
    }
}
