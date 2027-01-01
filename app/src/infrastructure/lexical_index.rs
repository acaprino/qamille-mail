//! Account-local BM25 index: terms/positions only, no duplicate source bodies.
use crate::{
    application::{AppError, AppResult},
    domain::{
        glance::{digest, mark},
        retrieval::{IndexedWords, WordIndex},
        search::ParsedQuery,
    },
    model::{Email, Store},
};
use rusqlite::{Connection, params};
use std::{
    collections::{HashMap, HashSet},
    path::{Path, PathBuf},
};

fn path(root: &Path, account: u32) -> PathBuf {
    root.join("search-lexical")
        .join(format!("{account}.sqlite"))
}
/// Where a lost index stays until every message it had is queued again: an empty file when there was none.
fn aside(root: &Path, account: u32) -> PathBuf {
    let stamp = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default()
        .as_nanos();
    path(root, account).with_file_name(format!("{account}.corrupt-{}-{stamp}.sqlite", std::process::id()))
}
/// The account of such a file, or of its journal.
fn set_aside(name: &str) -> Option<u32> {
    let (id, rest) = name.split_once(".corrupt-")?;
    if rest.ends_with(".sqlite") || rest.ends_with(".sqlite-journal") { id.parse().ok() } else { None }
}
/// Whether some messages of a lost index may still have to be queued.
fn recovering(root: &Path, account: u32) -> std::io::Result<bool> {
    let dir = root.join("search-lexical");
    if !dir.exists() {
        return Ok(false);
    }
    for entry in std::fs::read_dir(dir)? {
        if set_aside(&entry?.file_name().to_string_lossy()) == Some(account) {
            return Ok(true);
        }
    }
    Ok(false)
}
fn error(e: rusqlite::Error) -> AppError {
    if e.sqlite_error_code() == Some(rusqlite::ErrorCode::DiskFull) {
        AppError::new(
            "storage_full",
            "Account storage limit reached while writing the word index",
        )
    } else {
        AppError::storage(format!("Word index: {e}"))
    }
}
fn rebuildable(error: &rusqlite::Error) -> bool {
    matches!(
        error.sqlite_error_code(),
        Some(rusqlite::ErrorCode::DatabaseCorrupt | rusqlite::ErrorCode::NotADatabase)
    ) || matches!(
        error,
        rusqlite::Error::InvalidColumnType(..) | rusqlite::Error::FromSqlConversionFailure(..)
    ) || matches!(error,rusqlite::Error::SqliteFailure(_,Some(message)) if message.starts_with("no such table: documents") || message.starts_with("no such table: terms") || message.starts_with("no such column: hash"))
}
fn schema(db: &Connection) -> rusqlite::Result<()> {
    db.prepare("SELECT id,hash FROM documents LIMIT 0")?;
    db.prepare("SELECT rowid FROM terms LIMIT 0")?;
    Ok(())
}
fn sorted(ids: impl Iterator<Item = u64>) -> Vec<u64> {
    let mut ids: Vec<u64> = ids.collect();
    ids.sort_unstable();
    ids
}
pub struct Inspection {
    pub rebuild_ids: Vec<u64>,
    pub quarantined: bool,
}
/// Caller holds the repository lock. This scans only document IDs/hashes, not
/// text/vector pages. Deep FTS damage is signalled by a failing reader.
pub fn inspect(root: &Path, account: u32, store: &Store) -> AppResult<Inspection> {
    let file = path(root, account);
    let recovering = recovering(root, account)?;
    // The content that the index should have of each message, and whether it was not read whole.
    let mut expected: HashMap<u64, (u64, bool)> = HashMap::new();
    store.emails.glances(Some(account), |email| {
        if email.index_version >= 3 && !email.has(mark::EVICTED) {
            expected.insert(email.id, (email.content, email.has(mark::INDEX_PARTIAL)));
        }
    })?;
    let all = || sorted(expected.keys().copied());
    if !file.exists() {
        if !recovering {
            // An account whose messages could never be read whole may have had no file.
            if expected.values().all(|(_, partial)| *partial) {
                return Ok(Inspection {
                    rebuild_ids: Vec::new(),
                    quarantined: false,
                });
            }
            // Once there is a file again, only this tells that the words of the partial messages are not in it.
            std::fs::create_dir_all(root.join("search-lexical"))?;
            std::fs::File::create(aside(root, account))?;
        }
        return Ok(Inspection {
            rebuild_ids: all(),
            quarantined: false,
        });
    }
    let checked = (|| -> rusqlite::Result<Vec<u64>> {
        let db = Connection::open_with_flags(&file, rusqlite::OpenFlags::SQLITE_OPEN_READ_WRITE)?;
        db.busy_timeout(std::time::Duration::from_secs(5))?;
        schema(&db)?;
        if file.with_extension("repair").exists() {
            return Err(rusqlite::Error::SqliteFailure(
                rusqlite::ffi::Error::new(rusqlite::ffi::SQLITE_CORRUPT),
                None,
            ));
        }
        let mut found = HashSet::new();
        let mut statement = db.prepare("SELECT id,hash FROM documents")?;
        let mut rows = statement.query([])?;
        while let Some(row) = rows.next()? {
            let id = row.get::<_, i64>(0)? as u64;
            if let Some((content, _)) = expected.get(&id) {
                if digest(&row.get::<_, String>(1)?) == *content {
                    found.insert(id);
                }
            }
        }
        // A partial message may have no words at all: it is asked for again only when they were lost.
        let missing = expected.iter().filter(|(id, (_, partial))| (recovering || !partial) && !found.contains(*id));
        Ok(sorted(missing.map(|(id, _)| *id)))
    })();
    match checked {
        Ok(ids) => Ok(Inspection {
            rebuild_ids: ids,
            quarantined: false,
        }),
        Err(failure) if rebuildable(&failure) => {
            let quarantine = aside(root, account);
            match std::fs::remove_file(file.with_extension("repair")) {
                Ok(()) => {}
                Err(e) if e.kind() == std::io::ErrorKind::NotFound => {}
                Err(e) => return Err(e.into()),
            }
            let journal = PathBuf::from(format!("{}-journal", file.display()));
            let quarantined_journal = PathBuf::from(format!("{}-journal", quarantine.display()));
            if journal.exists() {
                std::fs::rename(&journal, &quarantined_journal)?;
            }
            if let Err(e) = std::fs::rename(&file, &quarantine) {
                if quarantined_journal.exists() {
                    let _ = std::fs::rename(quarantined_journal, journal);
                }
                return Err(e.into());
            }
            Ok(Inspection {
                rebuild_ids: all(),
                quarantined: true,
            })
        }
        Err(failure) => Err(error(failure)),
    }
}
/// Staged corrupt indexes are generated caches. Call only after invalidation
/// checkpoints of every message they had are durable, or for accounts absent
/// from the durable store.
pub fn discard_quarantines(root: &Path) -> std::io::Result<()> {
    let dir = root.join("search-lexical");
    if !dir.exists() {
        return Ok(());
    }
    for entry in std::fs::read_dir(dir)? {
        let entry = entry?;
        if !entry.file_type()?.is_file() {
            continue;
        }
        if set_aside(&entry.file_name().to_string_lossy()).is_some() {
            std::fs::remove_file(entry.path())?;
        }
    }
    Ok(())
}
fn key(id: u64) -> AppResult<i64> {
    i64::try_from(id).map_err(|_| AppError::validation("Message identifier exceeds SQLite range"))
}
fn configure(db: &Connection) -> AppResult<()> {
    db.busy_timeout(std::time::Duration::from_secs(5))
        .map_err(error)?;
    db.execute_batch("PRAGMA cache_size=-8192; PRAGMA temp_store=FILE; PRAGMA journal_mode=DELETE;")
        .map_err(error)
}
pub fn file_bytes(root: &Path, account: u32) -> u64 {
    std::fs::metadata(path(root, account)).map_or(0, |file| file.len())
}
pub fn write(root: &Path, email: &Email, remaining: Option<u64>) -> AppResult<()> {
    let target = path(root, email.account_id);
    let fresh = !target.exists();
    let file = if fresh {
        target.with_extension("new")
    } else {
        target.clone()
    };
    struct Temporary(Option<PathBuf>);
    impl Drop for Temporary {
        fn drop(&mut self) {
            if let Some(path) = &self.0 {
                let _ = std::fs::remove_file(path);
            }
        }
    }
    let _temporary = Temporary(fresh.then(|| file.clone()));
    if fresh && remaining.is_some_and(|n| n < 131072) {
        return Err(AppError::new(
            "storage_full",
            "Account needs at least 128 KiB for its word index and transaction reserve",
        ));
    }
    std::fs::create_dir_all(file.parent().unwrap())?;
    if fresh {
        // A crash before publication leaves only disposable, unpublished data.
        // Never reuse its pages as an unaccounted part of a new transaction.
        for orphan in [
            file.clone(),
            PathBuf::from(format!("{}-journal", file.display())),
        ] {
            match std::fs::remove_file(orphan) {
                Ok(()) => {}
                Err(e) if e.kind() == std::io::ErrorKind::NotFound => {}
                Err(e) => return Err(e.into()),
            }
        }
    }
    let attachment_text = email
        .attachments
        .iter()
        .map(|a| format!("{}\n{}", a.name, a.inline_text.as_deref().unwrap_or("")))
        .collect::<Vec<_>>()
        .join("\n");
    let working =
        (email.body.len() + attachment_text.len() + email.subject.len()) as u64 * 8 + 65536;
    let journal_budget = std::fs::metadata(&target)
        .map_or(0, |m| m.len())
        .saturating_mul(101)
        / 100
        + 65536;
    if remaining.is_some_and(|bytes| bytes < journal_budget) {
        return Err(AppError::new(
            "storage_full",
            "Account needs more transaction space to update its word index",
        ));
    }
    let _space = super::storage_fs::reserve(root, working.saturating_add(journal_budget))?;
    let mut db = Connection::open(&file).map_err(error)?;
    configure(&db)?;
    if fresh {
        db.execute_batch("PRAGMA auto_vacuum=INCREMENTAL;")
            .map_err(error)?;
    }
    let old_size = std::fs::metadata(&file)?.len();
    let max_bytes = remaining.map(|n| old_size.saturating_add(n.saturating_sub(journal_budget)));
    if let Some(bytes) = max_bytes {
        db.pragma_update(
            None,
            "max_page_count",
            (bytes / 4096).max(1).min(i64::MAX as u64) as i64,
        )
        .map_err(error)?;
    }
    db.execute_batch("CREATE VIRTUAL TABLE IF NOT EXISTS terms USING fts5(subject, sender, recipients, body, attachments, content='', contentless_delete=1, tokenize='unicode61', detail=full, columnsize=1);
        CREATE TABLE IF NOT EXISTS documents(id INTEGER PRIMARY KEY, hash TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS maintenance(key TEXT PRIMARY KEY,value INTEGER NOT NULL);").map_err(error)?;
    let tx = db.transaction().map_err(error)?;
    tx.execute("DELETE FROM terms WHERE rowid=?1", [key(email.id)?])
        .map_err(error)?;
    tx.execute("INSERT INTO terms(rowid,subject,sender,recipients,body,attachments) VALUES(?1,?2,?3,?4,?5,?6)",params![key(email.id)?,email.subject,format!("{} {}",email.from_name,email.from_addr),email.to.iter().chain(&email.cc).cloned().collect::<Vec<_>>().join(" "),email.body,attachment_text]).map_err(error)?;
    tx.execute(
        "INSERT OR REPLACE INTO documents(id,hash) VALUES(?1,?2)",
        params![key(email.id)?, email.remote_content_hash],
    )
    .map_err(error)?;
    tx.commit().map_err(error)?;
    drop(db);
    if fresh {
        std::fs::rename(file, target)?;
    }
    Ok(())
}
/// What the word indexes of `accounts` know about `query`, with how well each message answers when it is
/// `ranked`. One read for each text of the query, however many messages there are.
pub fn words(root: &Path, accounts: &[u32], query: &ParsedQuery, ranked: bool) -> AppResult<WordIndex> {
    let mut index = WordIndex::new();
    let phrases = query.phrases();
    if phrases.is_empty() {
        return Ok(index);
    }
    for account in accounts {
        let Some(reader) = Reader::open(root, *account)? else { continue };
        // First: a message indexed while this reads is then unknown to it and read whole, never left out.
        let contents = reader.contents()?;
        let holders = phrases
            .iter()
            .map(|phrase| Ok((phrase.clone(), reader.holders(phrase.0, &phrase.1)?)))
            .collect::<AppResult<_>>()?;
        let relevance = if ranked { reader.relevance(&query.words())? } else { HashMap::new() };
        index.insert(*account, IndexedWords { contents, holders, relevance });
    }
    Ok(index)
}
pub struct Reader {
    db: Connection,
    file: PathBuf,
}
/// Settings distinguishes a new account with no database from an index awaiting repair.
pub(super) fn indexed_contents(root: &Path, account: u32) -> Option<HashMap<u64, u64>> {
    match Reader::open(root, account).ok()? {
        Some(reader) => reader.contents().ok(),
        None if !path(root, account).try_exists().ok()? && !recovering(root, account).ok()? => Some(HashMap::new()),
        None => None,
    }
}
/// A text as FTS5 looks for it: its words one after the other. A NUL would end the query: here it parts two words,
/// as it does in the indexed texts.
fn phrase(text: &str) -> String {
    format!("\"{}\"", text.replace('"', "\"\"").replace('\0', " "))
}
impl Reader {
    pub fn open(root: &Path, account: u32) -> AppResult<Option<Self>> {
        let file = path(root, account);
        if !file.exists() {
            return Ok(None);
        }
        let db =
            match Connection::open_with_flags(&file, rusqlite::OpenFlags::SQLITE_OPEN_READ_ONLY) {
                Ok(db) => db,
                Err(failure) if rebuildable(&failure) => return Ok(None),
                Err(failure) => return Err(error(failure)),
            };
        match schema(&db) {
            Ok(()) => {}
            Err(failure) if rebuildable(&failure) => return Ok(None),
            Err(failure) => return Err(error(failure)),
        }
        if file.with_extension("repair").exists() {
            return Ok(None);
        }
        db.execute_batch("PRAGMA cache_size=-8192; PRAGMA temp_store=FILE;")
            .map_err(error)?;
        Ok(Some(Self { db, file }))
    }
    /// The rows of `sql`. A damaged index is marked, for the maintenance to make it again.
    fn read<T, C: FromIterator<T>>(
        &self,
        sql: &str,
        values: impl rusqlite::Params,
        row: impl FnMut(&rusqlite::Row) -> rusqlite::Result<T>,
    ) -> AppResult<C> {
        let rows = || -> rusqlite::Result<C> { self.db.prepare(sql)?.query_map(values, row)?.collect() };
        rows().map_err(|failure| {
            if rebuildable(&failure) {
                let _ = std::fs::write(self.file.with_extension("repair"), b"");
            }
            error(failure)
        })
    }
    /// The content that each message had when it was indexed (`glance::digest` of its hash).
    pub fn contents(&self) -> AppResult<HashMap<u64, u64>> {
        self.read("SELECT id, hash FROM documents", [], |row| {
            Ok((row.get::<_, i64>(0)? as u64, digest(&row.get::<_, String>(1)?)))
        })
    }
    fn holders(&self, body: bool, text: &str) -> AppResult<HashSet<u64>> {
        let wanted = format!("{}{}", if body { "body : " } else { "" }, phrase(text));
        self.read("SELECT rowid FROM terms WHERE terms MATCH ?1", [wanted], |row| Ok(row.get::<_, i64>(0)? as u64))
    }
    /// BM25 of the messages with any of `words`: a word in the subject counts five times one in the text.
    fn relevance(&self, words: &[String]) -> AppResult<HashMap<u64, f64>> {
        if words.is_empty() {
            return Ok(HashMap::new());
        }
        let wanted = words.iter().map(|word| phrase(word)).collect::<Vec<_>>().join(" OR ");
        self.read("SELECT rowid, bm25(terms, 5.0, 3.0, 2.0, 1.0, 1.0) FROM terms WHERE terms MATCH ?1", [wanted], |row| {
            Ok((row.get::<_, i64>(0)? as u64, row.get(1)?))
        })
    }
}
/// `Emails::sources` for the callers that work on files.
pub(super) fn sources(store: &Store) -> std::io::Result<HashMap<u64, u32>> {
    store.emails.sources().map_err(|error| std::io::Error::other(error.0))
}
pub fn message_bytes(root: &Path, store: &Store) -> std::io::Result<HashMap<u64, u64>> {
    let mut account_sizes: HashMap<u32, u64> = HashMap::new();
    let dir = root.join("search-lexical");
    if dir.exists() {
        for entry in std::fs::read_dir(dir)? {
            let entry = entry?;
            if !entry.file_type()?.is_file() {
                continue;
            }
            let name = entry.file_name();
            let name = name.to_string_lossy();
            let account = name
                .strip_suffix(".sqlite")
                .and_then(|id| id.parse::<u32>().ok())
                .or_else(|| set_aside(&name));
            if let Some(id) = account {
                *account_sizes.entry(id).or_default() += entry.metadata()?.len();
            }
        }
    }
    account_sizes.retain(|id, _| store.account(*id).is_some());
    if account_sizes.is_empty() {
        return Ok(HashMap::new());
    }
    let mut result = HashMap::new();
    let mut indexed: HashMap<u32, Vec<u64>> = HashMap::new();
    for (id, account) in sources(store)? {
        if account_sizes.contains_key(&account) {
            indexed.entry(account).or_default().push(id);
        }
    }
    for (account, mut ids) in indexed {
        let size = account_sizes[&account];
        ids.sort_unstable();
        for (index, id) in ids.iter().enumerate() {
            result.insert(*id, size / ids.len() as u64 + u64::from(index == 0) * (size % ids.len() as u64));
        }
    }
    Ok(result)
}
pub fn reconcile(root: &Path, store: &Store) -> std::io::Result<()> {
    reconcile_with_reservation(root, store, &mut |root, bytes| {
        super::storage_fs::reserve(root, bytes).map_err(|e| std::io::Error::other(e.message))
    })
}
fn reconcile_with_reservation(
    root: &Path,
    store: &Store,
    reserve: &mut dyn FnMut(&Path, u64) -> std::io::Result<super::storage_fs::DiskReservation>,
) -> std::io::Result<()> {
    let dir = root.join("search-lexical");
    if !dir.exists() {
        return Ok(());
    }
    let sources = sources(store)?;
    for file in std::fs::read_dir(dir)? {
        let file = file?;
        if !file.file_type()?.is_file() {
            continue;
        }
        let name = file.file_name();
        let name = name.to_string_lossy();
        if name
            .strip_suffix(".new")
            .or_else(|| name.strip_suffix(".new-journal"))
            .is_some_and(|id| id.parse::<u32>().is_ok())
        {
            std::fs::remove_file(file.path())?;
            continue;
        }
        let Some(account) = file
            .path()
            .file_stem()
            .and_then(|n| n.to_str())
            .and_then(|n| n.parse::<u32>().ok())
        else {
            continue;
        };
        if file.path().extension().and_then(|s| s.to_str()) != Some("sqlite") {
            continue;
        }
        if store.account(account).is_none() {
            std::fs::remove_file(file.path())?;
            continue;
        }
        let mut db = Connection::open(file.path()).map_err(std::io::Error::other)?;
        configure(&db).map_err(|e| std::io::Error::other(e.message))?;
        let had_maintenance: bool = db
            .query_row(
                "SELECT EXISTS(SELECT 1 FROM sqlite_schema WHERE name='maintenance')",
                [],
                |row| row.get(0),
            )
            .map_err(std::io::Error::other)?;
        db.execute_batch(
            "CREATE TABLE IF NOT EXISTS maintenance(key TEXT PRIMARY KEY,value INTEGER NOT NULL);",
        )
        .map_err(std::io::Error::other)?;
        let ids: Vec<i64> = db
            .prepare("SELECT id FROM documents")
            .and_then(|mut statement| statement.query_map([], |row| row.get(0))?.collect())
            .map_err(std::io::Error::other)?;
        let tx = db.transaction().map_err(std::io::Error::other)?;
        let mut removed = false;
        for id in ids {
            if sources.get(&(id as u64)) != Some(&account) {
                removed = true;
                tx.execute("DELETE FROM terms WHERE rowid=?1", [id])
                    .map_err(std::io::Error::other)?;
                tx.execute("DELETE FROM documents WHERE id=?1", [id])
                    .map_err(std::io::Error::other)?;
            }
        }
        if removed || !had_maintenance {
            tx.execute(
                "INSERT OR REPLACE INTO maintenance(key,value) VALUES('compact',1)",
                [],
            )
            .map_err(std::io::Error::other)?;
        }
        tx.commit().map_err(std::io::Error::other)?;
        let count: i64 = db
            .query_row("SELECT count(*) FROM documents", [], |row| row.get(0))
            .map_err(std::io::Error::other)?;
        if count == 0 {
            drop(db);
            std::fs::remove_file(file.path())?;
        } else if db
            .query_row(
                "SELECT EXISTS(SELECT 1 FROM maintenance WHERE key='compact' AND value=1)",
                [],
                |row| row.get::<_, bool>(0),
            )
            .map_err(std::io::Error::other)?
        {
            let _space = reserve(root, std::fs::metadata(file.path())?.len())?;
            db.execute_batch("INSERT INTO terms(terms) VALUES('optimize');")
                .map_err(std::io::Error::other)?;
            {
                let mut statement = db
                    .prepare("PRAGMA incremental_vacuum")
                    .map_err(std::io::Error::other)?;
                let mut rows = statement.query([]).map_err(std::io::Error::other)?;
                while rows.next().map_err(std::io::Error::other)?.is_some() {}
            }
            db.execute("DELETE FROM maintenance WHERE key='compact'", [])
                .map_err(std::io::Error::other)?;
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::domain::{indexing::MessageIndexState, model::Account, retrieval::Search};
    struct Fixture(PathBuf);
    impl Fixture {
        fn new() -> Self {
            // Tests run in parallel in one process, and the clock of a Windows runner can give the same nanosecond twice:
            // a counter keeps every folder's name its own.
            static NEXT: std::sync::atomic::AtomicUsize = std::sync::atomic::AtomicUsize::new(0);
            let n = NEXT.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
            let path = std::env::temp_dir().join(format!(
                "qamille-bm25-{}-{}-{n}",
                std::process::id(),
                std::time::SystemTime::now()
                    .duration_since(std::time::UNIX_EPOCH)
                    .unwrap()
                    .as_nanos()
            ));
            std::fs::create_dir_all(&path).unwrap();
            Self(path)
        }
    }
    impl Drop for Fixture {
        fn drop(&mut self) {
            let _ = std::fs::remove_dir_all(&self.0);
        }
    }
    fn email(id: u64, subject: &str, body: &str) -> Email {
        Email {
            id,
            account_id: 1,
            subject: subject.into(),
            body: body.into(),
            from_addr: "alice@example.com".into(),
            folder: "Inbox".into(),
            remote_only: true,
            remote_content_hash: format!("hash-{id}"),
            search_index: MessageIndexState {
                version: 3,
                content_hash: format!("hash-{id}"),
                ..Default::default()
            },
            ..Default::default()
        }
    }
    fn store(emails: Vec<Email>) -> Store {
        Store {
            accounts: vec![Account {
                id: 1,
                email: "owner@example.com".into(),
                ..Default::default()
            }],
            emails: emails
                .into_iter()
                .map(|mut e| {
                    e.body.clear();
                    e
                })
                .collect(),
            ..Default::default()
        }
    }
    /// What `query` finds with the index of account 1.
    fn search(root: &Path, store: &Store, query: &str) -> Vec<u64> {
        let query = ParsedQuery::parse(store, query, 0).unwrap();
        let words = &words(root, &[1], &query, true).unwrap();
        let search = Search { store, query: &query, account: None, words, text: &|_| None };
        search.run(query.order(""), false).unwrap().matches.iter().map(|found| found.id).collect()
    }
    #[test]
    fn bm25_ranks_subjects_and_finds_online_only_bodies_with_filters() {
        let root = Fixture::new();
        let a = email(1, "mercury invoice", "alpha beta payment");
        let b = email(2, "ordinary invoice", "mercury alpha middle beta");
        write(&root.0, &a, None).unwrap();
        write(&root.0, &b, None).unwrap();
        let store = store(vec![a, b]);
        for (query, found) in [
            ("mercury from:alice@example.com", &[1, 2][..]),
            ("\"alpha beta\"", &[1]),
            ("mercury from:bob@example.com", &[]),
            ("mercury -payment", &[2]),
            ("body:payment", &[1]),
        ] {
            assert_eq!(search(&root.0, &store, query), found, "{query}");
        }
    }
    #[test]
    fn replacement_and_hash_checks_never_return_obsolete_terms_or_other_accounts() {
        let root = Fixture::new();
        let mut e = email(1, "oldterm", "old body");
        write(&root.0, &e, None).unwrap();
        e.subject = "newterm".into();
        e.remote_content_hash = "new".into();
        e.search_index.content_hash = "new".into();
        write(&root.0, &e, None).unwrap();
        let mut store = store(vec![e]);
        assert!(search(&root.0, &store, "oldterm").is_empty());
        assert_eq!(search(&root.0, &store, "newterm"), [1]);
        assert_eq!(search(&root.0, &store, "body:old"), [1]);
        // The index says nothing of a content it did not read, nor of a message of another account.
        store.emails[0].remote_content_hash = "changed".into();
        assert!(search(&root.0, &store, "body:old").is_empty());
        store.emails[0].remote_content_hash = "new".into();
        store.emails[0].account_id = 2;
        assert!(search(&root.0, &store, "body:old").is_empty());
    }
    #[test]
    fn contentless_index_accounts_for_disk_and_removes_evicted_messages() {
        let root = Fixture::new();
        let marker = "Private source paragraph with original spacing and sentence ordering that must never be stored as a duplicate mail body.";
        let e = email(1, "invoice", marker);
        write(&root.0, &e, None).unwrap();
        let bytes = std::fs::read(path(&root.0, 1)).unwrap();
        assert!(
            !bytes
                .windows(marker.len())
                .any(|part| part == marker.as_bytes())
        );
        let second = email(2, "retainedterm", "retained body");
        write(&root.0, &second, None).unwrap();
        let mut store = store(vec![e, second]);
        assert_eq!(
            message_bytes(&root.0, &store)
                .unwrap()
                .values()
                .sum::<u64>(),
            std::fs::metadata(path(&root.0, 1)).unwrap().len()
        );
        store.emails[0].storage_evicted = true;
        reconcile(&root.0, &store).unwrap();
        assert_eq!(search(&root.0, &store, "retainedterm"), [2]);
        store.emails[1].storage_evicted = true;
        reconcile(&root.0, &store).unwrap();
        assert!(!path(&root.0, 1).exists());
    }
    #[test]
    fn failed_admission_does_not_publish_an_empty_or_partial_database() {
        let root = Fixture::new();
        let e = email(1, "huge", &"expanding tokens index ".repeat(100_000));
        assert_eq!(
            write(&root.0, &e, Some(131072)).unwrap_err().code,
            "storage_full"
        );
        assert!(!path(&root.0, 1).exists());
        assert!(!path(&root.0, 1).with_extension("new").exists());
        write(&root.0, &email(1, "small", "body"), Some(131072)).unwrap();
    }
    #[test]
    fn compaction_is_retried_after_failure_and_drains_every_vacuum_row() {
        let root = Fixture::new();
        let mut first = email(1, "old", "");
        first.body = (0..30000).map(|n| format!("uniqueterm{n} ")).collect();
        let second = email(2, "retained", "body");
        write(&root.0, &first, None).unwrap();
        write(&root.0, &second, None).unwrap();
        let store = store(vec![second]);
        let before = std::fs::metadata(path(&root.0, 1)).unwrap().len();
        let failure = reconcile_with_reservation(&root.0, &store, &mut |_, _| {
            Err(std::io::Error::other("simulated disk pressure"))
        });
        assert!(failure.is_err());
        {
            let db = Connection::open(path(&root.0, 1)).unwrap();
            assert_eq!(
                db.query_row(
                    "SELECT value FROM maintenance WHERE key='compact'",
                    [],
                    |row| row.get::<_, i64>(0)
                )
                .unwrap(),
                1
            );
        }
        // No more documents are removed in this invocation: pending maintenance
        // must still run, and PRAGMA rows must all be consumed.
        reconcile(&root.0, &store).unwrap();
        let after = std::fs::metadata(path(&root.0, 1)).unwrap().len();
        let db = Connection::open(path(&root.0, 1)).unwrap();
        assert_eq!(
            db.query_row("PRAGMA freelist_count", [], |row| row.get::<_, i64>(0))
                .unwrap(),
            0
        );
        assert!(after < before / 2, "before={before}, after={after}");
        assert!(
            !db.query_row(
                "SELECT EXISTS(SELECT 1 FROM maintenance WHERE key='compact')",
                [],
                |row| row.get::<_, bool>(0)
            )
            .unwrap()
        );
    }
    #[test]
    fn corrupt_optional_index_falls_back_but_genuine_open_errors_remain_visible() {
        let root = Fixture::new();
        std::fs::create_dir_all(root.0.join("search-lexical")).unwrap();
        std::fs::write(path(&root.0, 1), b"corrupt sqlite bytes").unwrap();
        assert!(Reader::open(&root.0, 1).unwrap().is_none());
        std::fs::remove_file(path(&root.0, 1)).unwrap();
        std::fs::create_dir(path(&root.0, 1)).unwrap();
        assert!(Reader::open(&root.0, 1).is_err());
    }
}
