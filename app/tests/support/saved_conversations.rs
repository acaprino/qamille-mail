//! The conversations as SQLite holds them, read with plain SQL and compared with the rules applied
//! to the messages of the store: nothing here goes through the code that wrote them.
#![allow(dead_code)]
use qamille::{
    application::ports::StoreRepository,
    domain::conversation::{self, link_keys},
    infrastructure::sqlite_store::SqliteStoreRepository,
    model::{Email, Store},
};
use rusqlite::Connection;
use std::{
    collections::{BTreeMap, BTreeSet},
    path::{Path, PathBuf},
    sync::atomic::{AtomicUsize, Ordering},
};

pub struct Scratch(pub PathBuf);
impl Scratch {
    pub fn new() -> Self {
        static NEXT: AtomicUsize = AtomicUsize::new(0);
        let name = format!("qamille-conversations-{}-{}", std::process::id(), NEXT.fetch_add(1, Ordering::Relaxed));
        let root = std::env::temp_dir().join(name);
        let _ = std::fs::remove_dir_all(&root);
        std::fs::create_dir_all(&root).unwrap();
        Self(root)
    }
    pub fn db(&self) -> PathBuf {
        self.0.join("store.sqlite")
    }
}
impl Drop for Scratch {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}

pub fn save(repository: &dyn StoreRepository, store: &Store) {
    repository
        .transaction(&mut |current| {
            *current = store.clone();
            Ok(())
        })
        .unwrap();
}

/// Every step there is to do, `batch` messages at a time; how many they were.
pub fn build(repository: &SqliteStoreRepository, now: i64, batch: usize) -> usize {
    let mut steps = 0;
    while repository.conversation_step(now, batch).unwrap() {
        steps += 1;
        assert!(steps < 10_000, "the conversations never end");
    }
    steps
}

/// The first part of the building, the messages at a glance: the steps that follow make the conversations.
pub fn glanced(repository: &SqliteStoreRepository, db: &Path) {
    let raw = Connection::open(db).unwrap();
    while glances_state(&raw).as_deref().is_some_and(|state| !state.ends_with(":ready")) {
        assert!(repository.conversation_step(0, 500).unwrap());
    }
}
/// How far the messages at a glance got: the version of the rules and `ready` or the last message done.
pub fn glances_state(raw: &Connection) -> Option<String> {
    raw.query_row("SELECT value FROM meta WHERE name = 'message_glances'", [], |row| row.get(0)).ok()
}

/// head, date, section, pinned, done, messages, unread, attachments
pub type Row = (u64, i64, String, bool, bool, i64, i64, i64);

#[derive(Debug, Clone, PartialEq)]
pub struct Saved {
    pub id: i64,
    pub anchor: u64,
    pub content: i64,
    pub view: i64,
    pub rows: BTreeMap<String, Row>,
}

pub type Members = (u32, Vec<u64>);

/// Every saved conversation by its account and its messages, in order of id.
pub fn saved(db: &Path) -> BTreeMap<Members, Saved> {
    let raw = Connection::open(db).unwrap();
    let mut members: BTreeMap<i64, Vec<u64>> = BTreeMap::new();
    let mut statement = raw.prepare("SELECT conversation_id, email_id FROM conversation_members").unwrap();
    for row in statement.query_map([], |row| Ok((row.get::<_, i64>(0)?, row.get::<_, i64>(1)? as u64))).unwrap() {
        let (conversation, email) = row.unwrap();
        members.entry(conversation).or_default().push(email);
    }
    let mut rows: BTreeMap<i64, BTreeMap<String, Row>> = BTreeMap::new();
    let mut statement = raw
        .prepare("SELECT conversation_id, view_key, head_id, sort_date, section, pinned, done, messages, unread, attachments FROM conversation_rows")
        .unwrap();
    for row in statement
        .query_map([], |row| {
            Ok((
                row.get::<_, i64>(0)?,
                row.get::<_, String>(1)?,
                (row.get::<_, i64>(2)? as u64, row.get(3)?, row.get(4)?, row.get(5)?, row.get(6)?, row.get(7)?, row.get(8)?, row.get(9)?),
            ))
        })
        .unwrap()
    {
        let (conversation, view, saved) = row.unwrap();
        rows.entry(conversation).or_default().insert(view, saved);
    }
    let mut statement = raw
        .prepare("SELECT conversation_id, account_id, anchor_id, content_revision, view_revision FROM conversations")
        .unwrap();
    statement
        .query_map([], |row| Ok((row.get::<_, i64>(0)?, row.get::<_, u32>(1)?, row.get::<_, i64>(2)? as u64, row.get(3)?, row.get(4)?)))
        .unwrap()
        .map(|row| {
            let (id, account, anchor, content, view) = row.unwrap();
            let mut held = members.remove(&id).unwrap_or_default();
            held.sort_unstable();
            ((account, held), Saved { id, anchor, content, view, rows: rows.remove(&id).unwrap_or_default() })
        })
        .collect()
}

/// The conversation that holds `email`.
pub fn conversation_of(db: &Path, email: u64) -> (Members, Saved) {
    saved(db).into_iter().find(|((_, members), _)| members.contains(&email)).unwrap_or_else(|| panic!("{email} is in no conversation"))
}

fn computed(store: &Store) -> Vec<Vec<&Email>> {
    let named = conversation::conversation_ids(&store.emails);
    let mut groups: BTreeMap<(u32, u64), Vec<&Email>> = BTreeMap::new();
    for email in &store.emails {
        groups.entry((email.account_id, named[&email.id])).or_default().push(email);
    }
    groups.into_values().collect()
}

/// The saved conversations are exactly those the rules give for `store`: the same messages
/// together, the same rows, parents and keys, nothing left over and nothing twice.
pub fn assert_saved(db: &Path, store: &Store, now: i64) {
    let found = saved(db);
    let mut expected = BTreeMap::new();
    let mut parents = BTreeMap::new();
    let mut keys = BTreeSet::new();
    for group in computed(store) {
        let mut members: Vec<u64> = group.iter().map(|email| email.id).collect();
        members.sort_unstable();
        let rows: BTreeMap<String, Row> = conversation::rows(&group, now)
            .into_iter()
            .map(|(view, row)| {
                let row = (
                    row.head,
                    row.date,
                    row.section.label().to_string(),
                    row.pinned,
                    row.done,
                    row.messages as i64,
                    row.unread as i64,
                    row.attachments as i64,
                );
                (view, row)
            })
            .collect();
        let known = conversation::known_parents(&group);
        for email in &group {
            parents.insert((email.account_id, email.id), (email.date, known.get(&email.id).copied()));
            keys.extend(link_keys(&email.message_id, &email.thread_id).map(|key| (email.account_id, key.to_string(), email.id)));
        }
        expected.insert((group[0].account_id, members), rows);
    }
    let differences: Vec<_> = expected
        .iter()
        .filter(|(members, rows)| found.get(*members).map(|saved| &saved.rows) != Some(rows))
        .map(|(members, rows)| format!("{members:?}\n  rules {rows:?}\n  saved {:?}", found.get(members)))
        .take(3)
        .collect();
    assert!(differences.is_empty(), "{}", differences.join("\n"));
    assert_eq!(found.len(), expected.len(), "conversations without messages, or kept after they ended");
    assert!(found.iter().all(|((_, members), saved)| members.contains(&saved.anchor)), "a conversation is named after a message it holds");

    let raw = Connection::open(db).unwrap();
    let mut statement = raw.prepare("SELECT account_id, email_id, date, parent_id FROM conversation_members").unwrap();
    let saved_parents: BTreeMap<(u32, u64), (i64, Option<u64>)> = statement
        .query_map([], |row| {
            let parent = row.get::<_, Option<i64>>(3)?.map(|id| id as u64);
            Ok(((row.get(0)?, row.get::<_, i64>(1)? as u64), (row.get(2)?, parent)))
        })
        .unwrap()
        .map(Result::unwrap)
        .collect();
    assert_eq!(saved_parents, parents, "dates and parents");
    let mut statement = raw.prepare("SELECT account_id, link_key, email_id FROM conversation_keys").unwrap();
    let saved_keys: BTreeSet<(u32, String, u64)> = statement
        .query_map([], |row| Ok((row.get(0)?, row.get(1)?, row.get::<_, i64>(2)? as u64)))
        .unwrap()
        .map(Result::unwrap)
        .collect();
    assert_eq!(saved_keys, keys, "keys");
    assert_sound(&raw);
}

/// No row refers to a message or a conversation that does not exist, or that is of another account.
pub fn assert_sound(raw: &Connection) {
    let broken: i64 = raw.query_row("SELECT count(*) FROM pragma_foreign_key_check", [], |row| row.get(0)).unwrap();
    assert_eq!(broken, 0, "rows that refer to nothing");
    let result: String = raw.query_row("PRAGMA integrity_check", [], |row| row.get(0)).unwrap();
    assert_eq!(result, "ok");
}

/// status and generation of each account that has a state.
pub fn states(db: &Path) -> BTreeMap<u32, (String, i64)> {
    let raw = Connection::open(db).unwrap();
    let mut statement = raw.prepare("SELECT account_id, status, generation FROM conversation_state").unwrap();
    statement.query_map([], |row| Ok((row.get(0)?, (row.get(1)?, row.get(2)?)))).unwrap().map(Result::unwrap).collect()
}

pub fn version(db: &Path) -> String {
    Connection::open(db).unwrap().query_row("SELECT value FROM meta WHERE name = 'schema_version'", [], |row| row.get(0)).unwrap()
}

/// `db` as version 13 left it: Sent listed only the messages of that folder.
pub fn as_version_thirteen(db: &Path) {
    Connection::open(db)
        .unwrap()
        .execute_batch(
            "DROP INDEX message_glances_sent;
             UPDATE message_glances SET marks = marks & ~32768;
             UPDATE meta SET value = '1:ready' WHERE name = 'message_glances';
             DELETE FROM conversation_rows WHERE view_key = 'folder:sent' AND NOT EXISTS (
                 SELECT 1 FROM conversation_members m JOIN emails e ON e.account_id = m.account_id AND e.id = m.email_id
                 WHERE m.account_id = conversation_rows.account_id AND m.conversation_id = conversation_rows.conversation_id AND e.folder = 'Sent');
             UPDATE meta SET value = '13' WHERE name = 'schema_version';",
        )
        .unwrap();
}

/// `db` as the first version with the conversations left it: without the messages at a glance.
pub fn as_version_ten(db: &Path) {
    Connection::open(db)
        .unwrap()
        .execute_batch(
            "DROP TABLE message_glances; DROP INDEX attachments_on_disk; DROP INDEX emails_by_global_id; DROP INDEX emails_by_content;
             DELETE FROM meta WHERE name = 'message_glances';
             UPDATE meta SET value = '10' WHERE name = 'schema_version';",
        )
        .unwrap();
}

/// `db` as the version before the conversations left it: the same mail, none of the new tables and no free page
/// where they were.
pub fn as_version_nine(db: &Path) {
    as_version_ten(db);
    Connection::open(db)
        .unwrap()
        .execute_batch(
            "DROP TABLE conversation_rows; DROP TABLE conversation_keys; DROP TABLE conversation_members;
             DROP TABLE conversations; DROP TABLE conversation_state; DROP TABLE index_jobs;
             DROP INDEX emails_by_account;
             UPDATE meta SET value = '9' WHERE name = 'schema_version';
             VACUUM;",
        )
        .unwrap();
}
