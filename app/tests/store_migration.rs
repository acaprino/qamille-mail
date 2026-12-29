//! Task 4.3 (ADR-0007 decision 1): the one-time import from `store.json` into
//! the SQLite store, the engine marker both processes read, and the
//! cross-process change feed the desktop poller turns into local events
//! (EX-005, EX-006, Review Focus 5, decision D-crossproc).

use rusqlite::Connection;
use qamille::{
    application::ports::StoreRepository,
    domain::model::{Store, sample_store},
    infrastructure::{
        meeting_repository::WorkspaceUiLock, repository::JsonStoreRepository,
        sqlite_store::SqliteStoreRepository, store_migration,
    },
};
use std::path::{Path, PathBuf};

struct Scratch(PathBuf);
impl Scratch {
    fn new(tag: &str) -> Self {
        let root = std::env::temp_dir().join(format!(
            "qamille-migration-{tag}-{}-{}",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        std::fs::create_dir_all(root.join("data")).unwrap();
        Self(root)
    }
    fn data(&self) -> PathBuf {
        self.0.join("data")
    }
    fn json(&self) -> PathBuf {
        self.data().join("store.json")
    }
    fn db(&self) -> PathBuf {
        self.data().join("store.sqlite")
    }
}
impl Drop for Scratch {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}

/// The EX-006 store shape: two accounts, 67 messages.
fn ex006_store() -> Store {
    let mut store = sample_store();
    let template = store.emails[0].clone();
    while store.emails.len() < 67 {
        let index = store.emails.len();
        let mut email = template.clone();
        email.id = store.new_id();
        email.message_id = format!("<padded-{index}@example.com>");
        email.subject = format!("Padded {index}");
        store.emails.push(email);
    }
    store
}

fn write_json(path: &Path, store: &Store) {
    JsonStoreRepository::new(path)
        .transaction(&mut |current| {
            *current = store.clone();
            Ok(())
        })
        .unwrap();
}

/// `Store` has no `PartialEq`: the persistence contract is the serialized
/// document (the plan's fallback for the EX-006 comparison).
fn serde_equal(left: &Store, right: &Store) {
    assert_eq!(
        serde_json::to_value(left).unwrap(),
        serde_json::to_value(right).unwrap()
    );
}

/// The window's start: it holds its own lock and may move the workspace.
fn open_window(scratch: &Scratch) -> store_migration::MigrationReport {
    let ui = WorkspaceUiLock::acquire(&scratch.data()).unwrap();
    store_migration::activate_if_needed(&scratch.data(), Some(&ui)).unwrap()
}

#[test]
fn ex006_json_store_moves_to_sqlite_and_the_json_stays_as_it_was() {
    let scratch = Scratch::new("ex006");
    write_json(&scratch.json(), &ex006_store());
    let bytes_before = std::fs::read(scratch.json()).unwrap();
    assert!(!store_migration::sqlite_active(&scratch.data()).unwrap());

    let report = open_window(&scratch);
    assert!(report.migrated && report.activated, "{report:?}");
    assert!(!report.damaged && report.postponed.is_none(), "{report:?}");
    assert!(store_migration::sqlite_active(&scratch.data()).unwrap());

    // The JSON original is preserved untouched, and both stores answer with the same content.
    assert_eq!(std::fs::read(scratch.json()).unwrap(), bytes_before);
    let json_read = JsonStoreRepository::new(scratch.json()).read().unwrap();
    let sqlite_read = store_migration::read_active_store(&scratch.data()).unwrap();
    serde_equal(&json_read, &sqlite_read);
    assert_eq!((sqlite_read.emails.len(), sqlite_read.accounts.len()), (67, 2));

    // The import records its provenance.
    let source: String = Connection::open(scratch.db())
        .unwrap()
        .query_row("SELECT value FROM meta WHERE name = 'migrated_from'", [], |row| row.get(0))
        .unwrap();
    assert_eq!(source, "store.json");

    // The next start finds the database in use and imports nothing.
    let again = open_window(&scratch);
    assert!(again.activated && !again.migrated && !again.damaged, "{again:?}");
    assert_eq!(std::fs::read(scratch.json()).unwrap(), bytes_before);
}

#[test]
fn an_unreadable_json_is_preserved_and_the_window_starts_empty() {
    let scratch = Scratch::new("damaged");
    std::fs::write(scratch.json(), b"{ this is not json").unwrap();
    // An assistant has nowhere to say it: it stops, and the file stays where it is.
    let refused = store_migration::activate_if_needed(&scratch.data(), None);
    assert_eq!(refused.err().unwrap().code, "store_corrupt");
    assert!(scratch.json().exists() && !scratch.db().exists());

    let report = open_window(&scratch);
    assert!(report.damaged && report.activated, "Review Focus 5: the damage is reported: {report:?}");
    assert_eq!(std::fs::read(scratch.data().join("store.damaged.json")).unwrap(), b"{ this is not json");
    assert!(!scratch.json().exists(), "the unreadable file was renamed aside");
    assert!(store_migration::read_active_store(&scratch.data()).unwrap().emails.is_empty());

    let again = open_window(&scratch);
    assert!(again.activated && !again.damaged, "said once: {again:?}");
}

#[test]
fn a_new_workspace_starts_on_sqlite() {
    let scratch = Scratch::new("fresh");
    let report = open_window(&scratch);
    assert!(report.activated && !report.migrated && !report.damaged, "{report:?}");
    assert!(!scratch.json().exists());
    assert!(store_migration::read_active_store(&scratch.data()).unwrap().accounts.is_empty());
}

#[test]
fn a_database_nobody_uses_makes_room_and_is_kept() {
    // An earlier version prepared `store.sqlite` at its first start and went on with `store.json`.
    let scratch = Scratch::new("dark-db");
    let mut old = ex006_store();
    old.emails[0].subject = "Before".into();
    SqliteStoreRepository::open(scratch.db())
        .unwrap()
        .transaction(&mut |current| {
            *current = old.clone();
            Ok(())
        })
        .unwrap();
    let mut store = old.clone();
    store.emails[0].subject = "Updated since".into();
    write_json(&scratch.json(), &store);

    assert!(open_window(&scratch).activated);
    let active = store_migration::read_active_store(&scratch.data()).unwrap();
    assert_eq!(active.emails[0].subject, "Updated since", "the mail in use is what moved");
    let kept = SqliteStoreRepository::open(scratch.data().join("store.unused.sqlite")).unwrap().read().unwrap();
    assert_eq!(kept.emails[0].subject, "Before");
}

#[test]
fn a_broken_unused_database_does_not_stop_the_move() {
    let scratch = Scratch::new("broken-db");
    write_json(&scratch.json(), &ex006_store());
    std::fs::write(scratch.db(), b"broken staging database").unwrap();

    assert!(open_window(&scratch).activated);
    assert_eq!(store_migration::read_active_store(&scratch.data()).unwrap().emails.len(), 67);
    assert_eq!(std::fs::read(scratch.data().join("store.unused.sqlite")).unwrap(), b"broken staging database");
}

#[test]
fn a_move_that_was_cut_off_starts_again_and_leaves_nothing_behind() {
    let scratch = Scratch::new("cut-off");
    write_json(&scratch.json(), &ex006_store());
    // What a computer switched off in the middle of the copy leaves.
    for name in ["store.importing.sqlite", "store.importing.sqlite-wal"] {
        std::fs::write(scratch.data().join(name), b"half a copy").unwrap();
    }

    assert!(open_window(&scratch).activated);
    assert_eq!(store_migration::read_active_store(&scratch.data()).unwrap().emails.len(), 67);
    let left: Vec<_> = std::fs::read_dir(scratch.data()).unwrap()
        .map(|entry| entry.unwrap().file_name().into_string().unwrap())
        .filter(|name| name.contains("importing") || name.contains("unused"))
        .collect();
    assert!(left.is_empty(), "{left:?}");
}

#[test]
fn an_invalid_marker_cannot_switch_the_workspace_to_the_old_json() {
    let scratch = Scratch::new("invalid-marker");
    write_json(&scratch.json(), &ex006_store());
    std::fs::write(scratch.data().join("store-engine.txt"), b"sql").unwrap();

    assert!(store_migration::activate_if_needed(&scratch.data(), None).is_err());
    assert!(!scratch.db().exists());
}

#[test]
fn an_assistant_moves_the_workspace_only_when_the_window_is_closed() {
    let scratch = Scratch::new("assistant");
    write_json(&scratch.json(), &ex006_store());
    let window = WorkspaceUiLock::acquire(&scratch.data()).unwrap();
    let report = store_migration::activate_if_needed(&scratch.data(), None).unwrap();
    assert!(!report.activated && report.postponed.is_some(), "{report:?}");
    assert!(!scratch.db().exists());
    drop(window);
    assert!(store_migration::activate_if_needed(&scratch.data(), None).unwrap().activated);
}

#[test]
fn every_part_of_a_process_shares_one_copy_of_the_mailbox() {
    let scratch = Scratch::new("one-copy");
    write_json(&scratch.json(), &ex006_store());
    let opened = store_migration::open_workspace(&scratch.data(), None).unwrap();
    assert!(opened.report.activated);
    let services = opened.repository.read_shared().unwrap();
    let index = store_migration::read_active_store(&scratch.data()).unwrap();
    assert!(std::sync::Arc::ptr_eq(&services, &index));
}

#[test]
fn the_feed_announces_committed_changes_to_the_other_process() {
    let scratch = Scratch::new("feed");
    let writer = SqliteStoreRepository::open(scratch.db()).unwrap();
    let seeded = sample_store();
    let (email_id, draft_id) = (seeded.emails[0].id, seeded.drafts[0].id);
    let seed = seeded.clone();
    writer
        .transaction(&mut |current| {
            *current = seed.clone();
            Ok(())
        })
        .unwrap();
    // The poller starts from the tail: the seeding's own rows are history.
    let reader = SqliteStoreRepository::open(scratch.db()).unwrap();
    let head = reader.change_feed_head().unwrap();

    writer
        .transaction(&mut |store| {
            let email = store.email_mut(email_id).unwrap();
            email.done = true;
            email.labels.push("Feed".into());
            let draft = store
                .drafts
                .iter_mut()
                .find(|d| d.id == draft_id)
                .unwrap();
            draft.subject = "Changed".into();
            Ok(())
        })
        .unwrap();

    // What the desktop poller sees: the rows of a foreign pid.
    let foreign = reader.poll_change_feed_from(head, 999_999).unwrap();
    let email_row = foreign
        .iter()
        .find(|row| row.kind == "email-changed")
        .expect("the email change is announced");
    assert_eq!(email_row.account_id, Some(1));
    assert_eq!(email_row.ids, vec![email_id]);
    let draft_row = foreign
        .iter()
        .find(|row| row.kind == "drafts-changed")
        .expect("the draft change is announced");
    assert_eq!(draft_row.ids, vec![draft_id]);
    assert!(foreign.iter().all(|row| row.seq > head));
    assert!(reader.change_feed_head().unwrap() >= foreign.last().unwrap().seq);

    // The events the poller synthesizes from the rows.
    assert_eq!(email_row.events().len(), 2, "the message and its counts");
    assert_eq!(draft_row.events().len(), 1);

    // A process's own rows are skipped: its writers already announced them.
    assert!(
        reader.poll_change_feed(head).unwrap().is_empty(),
        "same pid: the feed answers nothing"
    );
}

#[test]
fn a_v2_database_gains_the_feed_table_and_records_the_current_version() {
    let scratch = Scratch::new("v2");
    let repo = SqliteStoreRepository::open(scratch.db()).unwrap();
    let seeded = sample_store();
    let email_id = seeded.emails[0].id;
    let seed = seeded.clone();
    repo.transaction(&mut |current| {
        *current = seed.clone();
        Ok(())
    })
    .unwrap();
    drop(repo);
    // A database as version 2 left it: recorded 2, no feed table.
    let raw = Connection::open(scratch.db()).unwrap();
    raw.execute_batch(
        "UPDATE meta SET value = '2' WHERE name = 'schema_version';
         DROP TABLE change_feed;",
    )
    .unwrap();
    drop(raw);

    let again = SqliteStoreRepository::open(scratch.db()).unwrap();
    let version: String = Connection::open(scratch.db())
        .unwrap()
        .query_row(
            "SELECT value FROM meta WHERE name = 'schema_version'",
            [],
            |row| row.get(0),
        )
        .unwrap();
    assert_eq!(version, "14", "the recorded version moves to the current one");
    // The data survived and the feed works on the upgraded database.
    assert!(again.read().unwrap().emails.iter().any(|e| e.id == email_id));
    let head = again.change_feed_head().unwrap();
    again
        .transaction(&mut |store| {
            store.email_mut(email_id).unwrap().done = true;
            Ok(())
        })
        .unwrap();
    assert!(again.change_feed_head().unwrap() > head);
}

/// A store as version 11 left it, which may be in use by a Qamille that knows nothing of `domain::remote_sync`.
#[test]
fn a_v11_database_gains_the_columns_of_the_provider_whoever_opens_it_first() {
    let scratch = Scratch::new("v11");
    let repo = SqliteStoreRepository::open(scratch.db()).unwrap();
    let seeded = sample_store();
    repo.transaction(&mut |current| {
        *current = seeded.clone();
        Ok(())
    })
    .unwrap();
    drop(repo);
    let old = "ALTER TABLE accounts DROP COLUMN remote;
         ALTER TABLE emails DROP COLUMN remote_thread;
         ALTER TABLE emails DROP COLUMN remote_labels;
         ALTER TABLE emails DROP COLUMN remote_generation;
         ALTER TABLE outbox DROP COLUMN attempt;
         UPDATE meta SET value = '11' WHERE name = 'schema_version';";
    Connection::open(scratch.db()).unwrap().execute_batch(old).unwrap();
    let version = || -> String {
        Connection::open(scratch.db()).unwrap().query_row("SELECT value FROM meta WHERE name = 'schema_version'", [], |row| row.get(0)).unwrap()
    };

    // Beside another process: the columns come, the version stays, and an older writer finds what it knows.
    let shared: Vec<_> = std::thread::scope(|scope| {
        let open = || scope.spawn(|| SqliteStoreRepository::open_shared(scratch.db()).unwrap());
        [open(), open(), open()].map(|one| one.join().unwrap()).into_iter().collect()
    });
    assert_eq!(version(), "11");
    for repo in &shared {
        serde_equal(&repo.read().unwrap(), &seeded);
    }
    let id = seeded.emails[0].id;
    let account_id = seeded.accounts[0].id;
    shared[0]
        .transaction(&mut |store| {
            let row = store.email_mut(id).unwrap();
            row.remote_global_id = Some(u64::MAX);
            row.remote_labels = vec!["INBOX".into(), "Label_1".into()];
            row.remote_generation = 3;
            store.accounts.iter_mut().find(|account| account.id == account_id).unwrap().remote.cursor = "18446744073709551615".into();
            Ok(())
        })
        .unwrap();
    let written = shared[1].read().unwrap();
    drop(shared);

    // By itself: the version moves too, once, and nothing is lost on the way.
    let alone: Vec<_> = std::thread::scope(|scope| {
        let open = || scope.spawn(|| SqliteStoreRepository::open(scratch.db()).unwrap());
        [open(), open(), open()].map(|one| one.join().unwrap()).into_iter().collect()
    });
    assert_eq!(version(), "14");
    for repo in &alone {
        serde_equal(&repo.read().unwrap(), &written);
    }
    let store = SqliteStoreRepository::open(scratch.db()).unwrap().read().unwrap();
    let row = store.email(id).unwrap();
    assert_eq!((row.remote_global_id, row.remote_labels.len(), row.remote_generation), (Some(u64::MAX), 2, 3));
    assert_eq!(store.account(account_id).unwrap().remote.cursor, "18446744073709551615");
}

/// The activation gate of the 4.3 brief (controller addition 2): the real
/// `store.json` of the release workspace migrates losslessly into the SQLite
/// store and the JSON original survives byte-identical. Skipped on a machine
/// without the release data; no activation without this test green.
#[test]
fn real_store_json_migrates_losslessly() {
    let source =
        Path::new(env!("CARGO_MANIFEST_DIR")).join("../release/Qamille/data/store.json");
    if !source.exists() {
        return;
    }
    let scratch = Scratch::new("real");
    std::fs::copy(&source, scratch.json()).unwrap();
    let bytes_before = std::fs::read(scratch.json()).unwrap();

    let report = open_window(&scratch);
    assert!(report.migrated && !report.damaged, "{report:?}");

    let json_read = JsonStoreRepository::new(scratch.json()).read().unwrap();
    let sqlite_read = SqliteStoreRepository::open(scratch.db())
        .unwrap()
        .read()
        .unwrap();
    serde_equal(&json_read, &sqlite_read);
    assert!(!json_read.emails.is_empty() && !json_read.accounts.is_empty(), "the real store has mail");

    // The gate names drafts, undo rows and labels explicitly.
    assert_eq!(sqlite_read.drafts.len(), json_read.drafts.len());
    assert_eq!(sqlite_read.undo_actions.len(), json_read.undo_actions.len());
    let labels = |store: &Store| store.emails.iter().map(|email| email.labels.len()).sum::<usize>();
    assert_eq!(labels(&sqlite_read), labels(&json_read));
    assert_eq!(
        std::fs::read(scratch.json()).unwrap(),
        bytes_before,
        "the original is untouched"
    );
}

#[test]
fn the_engine_cannot_change_while_an_mcp_reader_owns_the_workspace() {
    let scratch = Scratch::new("active-reader");
    write_json(&scratch.json(), &ex006_store());
    let reader = std::fs::OpenOptions::new()
        .create(true)
        .truncate(false)
        .read(true)
        .write(true)
        .open(scratch.data().join("workspace-engine.lock"))
        .unwrap();
    reader.try_lock_shared().unwrap();
    let report = open_window(&scratch);
    assert_eq!(report.postponed.unwrap().code, "workspace_busy");
    assert!(!store_migration::sqlite_active(&scratch.data()).unwrap());
    drop(reader);
    assert!(open_window(&scratch).activated);
}
