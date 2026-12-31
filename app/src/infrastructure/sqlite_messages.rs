//! The connections of the SQLite store, and its messages read when they are asked for.
//!
//! A `Store` read from the database holds the small tables; its messages stay here (`Emails::archived`)
//! and come one by one, or a few at a time in store order. Each read sees the last committed state:
//! during a write nobody else can commit, so it is the state the write started from.
use super::{
    glance_store, list_store, portable_files,
    sqlite_store::{Cur, EMAILS, db, email_from, generation},
    threads,
};
use crate::{
    application::{AppError, AppResult},
    domain::{
        emails::{MessageSource, Parts, SavedFile, Unreadable, Which},
        glance::Glance,
        listing::{Conversation, List, Place, Rows},
    },
    model::{Attachment, Email, RemoteLocation},
};
use rusqlite::{Connection, params_from_iter, types::Value};
use std::{
    collections::HashMap,
    ops::{Deref, DerefMut},
    path::{Path, PathBuf},
    sync::{
        Arc, Mutex, OnceLock, PoisonError,
        atomic::{AtomicU64, Ordering},
    },
    time::Duration,
};

/// The fewest messages that are worth another thread to read them.
const PART: usize = 50;
/// Idle connections kept for reuse; more are opened on demand and dropped on return.
const POOL_LIMIT: usize = 8;
/// Safety valve only: a commit folds the log into the database file by itself once
/// the log passes this many pages (64 MiB). Normal operation never gets there,
/// because `checkpoint` runs from the maintenance job, not from a write.
const WAL_SAFETY_PAGES: u32 = 16_384;
/// The log file is truncated back to this size after a checkpoint.
const WAL_FILE_LIMIT: u64 = 64 * 1024 * 1024;

/// The connections to one database file.
pub(super) struct Pool {
    pub(super) path: PathBuf,
    busy_timeout: Duration,
    idle: Mutex<Vec<Connection>>,
    /// Times this process read the whole mailbox at once.
    pub(super) whole_reads: AtomicU64,
    /// Pages the database may not grow past, 0 for no limit: a full disk, for the tests.
    #[cfg(feature = "test-support")]
    pub(super) page_limit: std::sync::atomic::AtomicU32,
}
impl Pool {
    pub(super) fn new(path: PathBuf, busy_timeout: Duration) -> Self {
        Self {
            path,
            busy_timeout,
            idle: Mutex::new(Vec::new()),
            whole_reads: AtomicU64::new(0),
            #[cfg(feature = "test-support")]
            page_limit: std::sync::atomic::AtomicU32::new(0),
        }
    }
    pub(super) fn connect(&self) -> AppResult<Connection> {
        let connection = Connection::open(&self.path).map_err(db)?;
        connection
            .execute_batch(&format!(
                "PRAGMA busy_timeout={}; PRAGMA foreign_keys=ON; \
                 PRAGMA synchronous=FULL; PRAGMA wal_autocheckpoint={WAL_SAFETY_PAGES}; \
                 PRAGMA journal_size_limit={WAL_FILE_LIMIT};",
                self.busy_timeout.as_millis()
            ))
            .map_err(db)?;
        connection.set_prepared_statement_cache_capacity(64);
        Ok(connection)
    }
    pub(super) fn lease(&self) -> AppResult<Lease<'_>> {
        let idle = self.idle.lock().unwrap_or_else(PoisonError::into_inner).pop();
        let connection = match idle {
            Some(connection) => connection,
            None => self.connect()?,
        };
        #[cfg(feature = "test-support")]
        {
            let pages = match self.page_limit.load(Ordering::SeqCst) {
                0 => i64::from(u32::MAX) - 1,
                pages => i64::from(pages),
            };
            connection.pragma_update_and_check(None, "max_page_count", pages, |_| Ok(())).map_err(db)?;
        }
        Ok(self.lent(connection))
    }
    /// Lets go of the pages that the idle connections have read.
    pub(super) fn shrink(&self) {
        for connection in self.idle.lock().unwrap_or_else(PoisonError::into_inner).iter() {
            let _ = connection.execute_batch("PRAGMA shrink_memory;");
        }
    }
    /// `connection` as a lease of this pool, which keeps it afterwards.
    pub(super) fn lent(&self, connection: Connection) -> Lease<'_> {
        Lease { pool: self, connection: Some(connection) }
    }
}

/// A pooled connection, returned on drop unless it was left inside a transaction.
pub(super) struct Lease<'a> {
    pool: &'a Pool,
    connection: Option<Connection>,
}
impl Lease<'_> {
    /// The connection itself, for a use that outlives the lease. `Pool::lent` gives it back.
    fn keep(mut self) -> AppResult<Connection> {
        self.connection.take().ok_or_else(|| AppError::new("database_error", "The connection is gone"))
    }
}
impl Deref for Lease<'_> {
    type Target = Connection;
    fn deref(&self) -> &Connection {
        self.connection.as_ref().expect("a lease holds its connection until dropped")
    }
}
impl DerefMut for Lease<'_> {
    fn deref_mut(&mut self) -> &mut Connection {
        self.connection.as_mut().expect("a lease holds its connection until dropped")
    }
}
impl Drop for Lease<'_> {
    fn drop(&mut self) {
        if let Some(connection) = self.connection.take().filter(|connection| connection.is_autocommit()) {
            if let Ok(mut idle) = self.pool.idle.lock() {
                if idle.len() < POOL_LIMIT {
                    idle.push(connection);
                }
            }
        }
    }
}

impl From<AppError> for Unreadable {
    fn from(error: AppError) -> Self {
        Self(error.message)
    }
}

/// Gives a message its in-memory form: the files under the data directory, where the database `file`
/// is, by their full path.
pub(super) fn resolve_files(email: &mut Email, file: &Path) -> AppResult<()> {
    if let Some(root) = file.parent() {
        for path in email.files_mut().filter_map(|file| file.path.as_mut()) {
            *path = portable_files::resolve_path(path, root)?;
        }
    }
    Ok(())
}

/// The messages of one database.
pub(super) struct Messages {
    pool: Arc<Pool>,
    /// The connection whose open read decides which messages there are (`StoreRepository::read_pinned`).
    /// Without it each read sees the last commit.
    pinned: Option<Mutex<Connection>>,
    /// More connections that see the same messages as `pinned`, to read many of them sooner.
    beside: OnceLock<Vec<Mutex<Connection>>>,
}
impl Messages {
    pub(super) fn new(pool: Arc<Pool>) -> Self {
        Self { pool, pinned: None, beside: OnceLock::new() }
    }
    /// These messages as they are now, with the connection they are read from.
    pub(super) fn pinned(pool: Arc<Pool>) -> AppResult<Self> {
        let connection = pool.lease()?.keep()?;
        // The first read that follows decides the state, and the connection stays in it.
        connection.execute_batch("BEGIN").map_err(db)?;
        Ok(Self { pool, pinned: Some(Mutex::new(connection)), beside: OnceLock::new() })
    }
    /// One for each other thread, or fewer when a write has changed the mail since.
    fn beside(&self) -> &[Mutex<Connection>] {
        self.beside.get_or_init(|| {
            let Ok(seen) = self.on(generation) else { return Vec::new() };
            let same = || {
                let lease = self.pool.lease().ok()?;
                lease.execute_batch("BEGIN").ok()?;
                if generation(&lease).ok()? != seen {
                    lease.execute_batch("COMMIT").ok()?;
                    return None;
                }
                Some(Mutex::new(lease.keep().ok()?))
            };
            (1..threads::available()).map_while(|_| same()).collect()
        })
    }
    /// Runs `read` on one state of the database.
    pub(super) fn on<T>(&self, read: impl FnOnce(&Connection) -> AppResult<T>) -> AppResult<T> {
        if let Some(connection) = &self.pinned {
            return read(&connection.lock().unwrap_or_else(PoisonError::into_inner));
        }
        let mut lease = self.pool.lease()?;
        let tx = lease.transaction().map_err(db)?;
        read(&tx)
    }
    fn read<T>(&self, read: impl FnOnce(&Connection) -> AppResult<T>) -> Result<T, Unreadable> {
        Ok(self.on(read)?)
    }
    fn runtime(&self, mut emails: Vec<Email>) -> Result<Vec<Email>, Unreadable> {
        for email in &mut emails {
            resolve_files(email, &self.pool.path)?;
        }
        Ok(emails)
    }
}
impl Drop for Messages {
    fn drop(&mut self) {
        for connection in self.pinned.take().into_iter().chain(self.beside.take().unwrap_or_default()) {
            let connection = connection.into_inner().unwrap_or_else(PoisonError::into_inner);
            // One still inside its transaction is not kept.
            let _ = connection.execute_batch("COMMIT");
            drop(self.pool.lent(connection));
        }
    }
}
impl MessageSource for Messages {
    fn ids(&self, accounts: Option<&[u32]>, which: &Which) -> Result<Vec<u64>, Unreadable> {
        // SQLite refuses an index it is told to use when nothing can match.
        if accounts.is_some_and(<[u32]>::is_empty) {
            return Ok(Vec::new());
        }
        self.read(|connection| {
            let (sql, values) = match which {
                Which::Timed | Which::Pinned if glance_store::ready(connection)? => {
                    (glance_store::kept_query(accounts.map(names), which), Vec::new())
                }
                _ => ids_query(accounts, which),
            };
            connection
                .prepare_cached(&sql)
                .and_then(|mut statement| {
                    statement.query_map(params_from_iter(values), |row| Ok(row.get::<_, i64>(0)? as u64))?.collect()
                })
                .map_err(db)
        })
    }
    fn load(&self, ids: &[u64], parts: Parts) -> Result<Vec<Email>, Unreadable> {
        if ids.is_empty() {
            return Ok(Vec::new());
        }
        // A few messages are not worth the other connections.
        let beside = if self.pinned.is_some() && ids.len() >= 2 * PART { self.beside() } else { Default::default() };
        let most = if self.pinned.is_some() { 1 + beside.len() } else { threads::available() };
        let read = threads::read(ids.len(), PART, most, |number, part| {
            let emails = match number.checked_sub(1).and_then(|other| beside.get(other)) {
                Some(connection) => load(&connection.lock().unwrap_or_else(PoisonError::into_inner), &ids[part], parts)?,
                None => self.read(|connection| load(connection, &ids[part], parts))?,
            };
            self.runtime(emails)
        });
        let mut emails = Vec::with_capacity(ids.len());
        for part in read {
            emails.extend(part?);
        }
        Ok(emails)
    }
    fn all(&self) -> Result<Vec<Email>, Unreadable> {
        self.pool.whole_reads.fetch_add(1, Ordering::Relaxed);
        self.runtime(self.read(load_all)?)
    }
    fn glances(&self, accounts: Option<&[u32]>, each: &mut dyn FnMut(&Glance)) -> Result<bool, Unreadable> {
        self.read(|connection| glance_store::each(connection, accounts, each))
    }
    fn files(&self, accounts: Option<&[u32]>) -> Result<Vec<SavedFile>, Unreadable> {
        let these = accounts.map(|accounts| format!("AND e.account_id IN ({})", names(accounts))).unwrap_or_default();
        let mut files: Vec<SavedFile> = self.read(|connection| {
            connection
                .prepare_cached(&format!(
                    "SELECT e.account_id, a.email_id, a.path, a.size FROM attachments a \
                     CROSS JOIN emails e ON e.id = a.email_id WHERE a.path IS NOT NULL {these}"
                ))
                .and_then(|mut statement| {
                    statement
                        .query_map([], |row| {
                            let mut c = Cur::new(row);
                            Ok(SavedFile { account_id: c.get()?, email_id: c.big()?, path: c.get()?, size: c.big()? })
                        })?
                        .collect()
                })
                .map_err(db)
        })?;
        if let Some(root) = self.pool.path.parent() {
            for file in &mut files {
                file.path = portable_files::resolve_path(&file.path, root)?;
            }
        }
        Ok(files)
    }
    fn labels(&self, accounts: Option<&[u32]>) -> Result<Vec<String>, Unreadable> {
        let these = accounts
            .map(|accounts| format!("WHERE email_id IN (SELECT id FROM emails WHERE account_id IN ({}))", names(accounts)))
            .unwrap_or_default();
        self.read(|connection| {
            connection
                .prepare_cached(&format!("SELECT DISTINCT label FROM email_labels {these}"))
                .and_then(|mut statement| statement.query_map([], |row| row.get(0))?.collect())
                .map_err(db)
        })
    }
    fn keeps_lists(&self, accounts: Option<&[u32]>) -> Result<bool, Unreadable> {
        self.read(|connection| list_store::ready(connection, accounts))
    }
    fn rows(
        &self,
        accounts: Option<&[u32]>,
        list: &List,
        after: Option<Place>,
        count: usize,
        apart: &[u64],
    ) -> Result<Option<Rows>, Unreadable> {
        self.read(|connection| list_store::rows(connection, accounts, list, after, count, apart))
    }
    fn conversations_of(&self, ids: &[u64]) -> Result<HashMap<u64, i64>, Unreadable> {
        self.read(|connection| list_store::conversations_of(connection, ids))
    }
    fn conversations(&self, numbers: &[i64]) -> Result<Vec<(i64, Conversation)>, Unreadable> {
        self.read(|connection| list_store::conversations(connection, numbers))
    }
}

/// The accounts as SQL. Numbers, never text: the statement stays the same for the same accounts.
fn names(accounts: &[u32]) -> String {
    accounts.iter().map(u32::to_string).collect::<Vec<_>>().join(", ")
}

/// The accounts that have messages, found by jumping from one to the next in the index.
pub(super) const OWNERS: &str = "WITH RECURSIVE owner (id) AS (SELECT min(account_id) FROM emails \
     UNION ALL SELECT (SELECT min(account_id) FROM emails WHERE account_id > owner.id) FROM owner WHERE owner.id IS NOT NULL) \
     SELECT id FROM owner WHERE id IS NOT NULL";

/// The query of `Messages::ids` and its values. `+account_id` keeps the planner from an index that
/// finds a whole account when another one finds the message.
pub(super) fn ids_query(accounts: Option<&[u32]>, which: &Which) -> (String, Vec<Value>) {
    let owners = match accounts {
        Some(accounts) => names(accounts),
        None => OWNERS.to_owned(),
    };
    let of_owners = |condition: &str| format!("SELECT id FROM emails WHERE account_id IN ({owners}){condition} ORDER BY seq");
    let texts = |list: &[String]| Value::Text(serde_json::to_string(list).unwrap_or_default());
    match which {
        Which::All => (of_owners(""), Vec::new()),
        Which::Folder(folder) => (of_owners(" AND folder = ?1"), vec![Value::Text((*folder).to_owned())]),
        Which::Timed => (of_owners(" AND (snoozed_until IS NOT NULL OR reminder_at IS NOT NULL)"), Vec::new()),
        Which::Pinned => (of_owners(" AND pinned = 1"), Vec::new()),
        Which::Labelled(label) => (
            format!(
                "SELECT e.id FROM email_labels l CROSS JOIN emails e ON e.id = l.email_id \
                 WHERE l.label = ?1 AND e.account_id IN ({owners}) ORDER BY e.seq"
            ),
            vec![Value::Text((*label).to_owned())],
        ),
        Which::Global(ids) => {
            let ids: Vec<i64> = ids.iter().map(|id| *id as i64).collect();
            (
                of_owners(" AND remote_global_id IN (SELECT value FROM json_each(?1))"),
                vec![Value::Text(serde_json::to_string(&ids).unwrap_or_default())],
            )
        }
        Which::Unseen(generation) => (
            of_owners(" AND remote_global_id IS NOT NULL AND remote_deleted = 0 AND remote_generation <> ?1"),
            vec![Value::Integer(i64::from(*generation))],
        ),
        Which::Linked(keys) => {
            // A header is saved as it came, with or without its angle brackets.
            let forms: Vec<String> = keys.iter().flat_map(|key| [key.clone(), format!("<{key}>")]).collect();
            (
                format!(
                    "SELECT id FROM (SELECT seq, id FROM emails WHERE +account_id IN ({owners}) AND message_id IN (SELECT value FROM json_each(?1)) \
                     UNION SELECT seq, id FROM emails WHERE account_id IN ({owners}) AND thread_id IN (SELECT value FROM json_each(?1))) ORDER BY seq"
                ),
                vec![texts(&forms)],
            )
        }
        Which::Same(email) => same_query(&owners, email),
    }
}

/// The messages that `same_message` can accept: except for a common Gmail identity or a common
/// content, it wants the same Message-ID, and the same date when there is none.
fn same_query(owners: &str, email: &Email) -> (String, Vec<Value>) {
    let bare = email.message_id.trim_matches(['<', '>']);
    let mut values =
        vec![Value::Text(email.message_id.clone()), Value::Text(bare.to_owned()), Value::Text(format!("<{bare}>"))];
    let mut conditions = Vec::new();
    let mut also = |condition: &str, value: Value| {
        values.push(value);
        conditions.push(condition.replace('#', &format!("?{}", values.len())));
    };
    if bare.is_empty() {
        also("+account_id IN (@) AND message_id IN (?1, ?2, ?3) AND date = #", Value::Integer(email.date));
    }
    if let Some(id) = email.remote_global_id {
        also("account_id IN (@) AND remote_global_id = #", Value::Integer(id as i64));
    }
    if !email.remote_content_hash.is_empty() {
        also(
            "account_id IN (@) AND remote_content_hash = # AND remote_content_hash <> ''",
            Value::Text(email.remote_content_hash.clone()),
        );
    }
    if !bare.is_empty() {
        conditions.push("+account_id IN (@) AND message_id IN (?1, ?2, ?3)".to_owned());
    }
    let parts: Vec<String> = conditions
        .iter()
        .map(|condition| format!("SELECT seq, id FROM emails WHERE {}", condition.replace('@', owners)))
        .collect();
    (format!("SELECT id FROM ({}) ORDER BY seq", parts.join(" UNION ")), values)
}

fn columns(parts: Parts) -> &'static str {
    static WHOLE: OnceLock<String> = OnceLock::new();
    static HEADS: OnceLock<String> = OnceLock::new();
    let columns = match parts { Parts::Whole => &WHOLE, Parts::Heads => &HEADS };
    columns.get_or_init(|| {
        EMAILS.cols.iter()
            .map(|&column| if column == "body" && parts == Parts::Heads { "'' AS body" } else { column })
            .chain(["id IN (SELECT email_id FROM missing_file_lists)"])
            .collect::<Vec<_>>().join(", ")
    })
}

/// Reads the rows of `sql`, which names a message in its first column, in the order it gives them.
fn grouped<T>(
    connection: &Connection,
    sql: &str,
    ids: Option<&str>,
    read: fn(&mut Cur) -> rusqlite::Result<T>,
) -> AppResult<HashMap<u64, Vec<T>>> {
    let mut statement = connection.prepare_cached(sql).map_err(db)?;
    let mut rows = statement.query(params_from_iter(ids)).map_err(db)?;
    let mut grouped: HashMap<u64, Vec<T>> = HashMap::new();
    while let Some(row) = rows.next().map_err(db)? {
        let mut cursor = Cur::new(row);
        let owner = cursor.big().map_err(db)?;
        grouped.entry(owner).or_default().push(read(&mut cursor).map_err(db)?);
    }
    Ok(grouped)
}

/// Gives `emails` their labels, locations and files; `ids` names them, `None` when they are all.
fn complete(connection: &Connection, emails: &mut [Email], ids: Option<&str>, parts: Parts) -> AppResult<()> {
    let these = if ids.is_some() { "WHERE email_id IN (SELECT value FROM json_each(?1))" } else { "" };
    let text = if parts == Parts::Whole { "inline_text" } else { "NULL" };
    let mut labels = grouped(
        connection,
        &format!("SELECT email_id, label FROM email_labels {these} ORDER BY email_id, position"),
        ids,
        |c| c.get::<String>(),
    )?;
    let mut locations = grouped(
        connection,
        &format!("SELECT email_id, folder, uid, uid_validity FROM remote_locations {these} ORDER BY email_id, position"),
        ids,
        |c| Ok(RemoteLocation { folder: c.get()?, uid: c.get()?, uid_validity: c.get()? }),
    )?;
    // The page of a message comes before its files (`write_children`).
    let mut files = grouped(
        connection,
        &format!("SELECT email_id, position < 0, id, name, size, mime, path, {text} FROM attachments {these} ORDER BY email_id, position"),
        ids,
        |c| {
            let page: bool = c.get()?;
            Ok((page, Attachment {
                id: c.big()?,
                name: c.get()?,
                size: c.big()?,
                mime: c.get()?,
                path: c.get()?,
                inline_text: c.get()?,
            }))
        },
    )?;
    for email in emails {
        email.labels = labels.remove(&email.id).unwrap_or_default();
        email.remote_locations = locations.remove(&email.id).unwrap_or_default();
        for (page, file) in files.remove(&email.id).unwrap_or_default() {
            if page {
                email.page = Some(file);
            } else {
                email.attachments.push(file);
            }
        }
    }
    Ok(())
}

/// These messages in this order, as they are on disk, without the ones that are gone.
pub(super) fn load(connection: &Connection, ids: &[u64], parts: Parts) -> AppResult<Vec<Email>> {
    let names = serde_json::to_string(&ids.iter().map(|id| *id as i64).collect::<Vec<_>>())?;
    let mut statement = connection
        .prepare_cached(&format!("SELECT {} FROM emails WHERE id IN (SELECT value FROM json_each(?1))", columns(parts)))
        .map_err(db)?;
    let mut emails = statement
        .query_map([&names], |row| email_from(&mut Cur::new(row)))
        .map_err(db)?
        .collect::<Result<Vec<_>, _>>()
        .map_err(db)?;
    complete(connection, &mut emails, Some(&names), parts)?;
    if emails.len() > 1 {
        let order: HashMap<u64, usize> = ids.iter().enumerate().map(|(at, id)| (*id, at)).collect();
        emails.sort_by_key(|email| order.get(&email.id).copied());
    }
    Ok(emails)
}

/// Every message in store order, as it is on disk.
fn load_all(connection: &Connection) -> AppResult<Vec<Email>> {
    let mut statement = connection
        .prepare_cached(&format!("SELECT {} FROM emails ORDER BY seq", columns(Parts::Whole)))
        .map_err(db)?;
    let mut emails = statement
        .query_map([], |row| email_from(&mut Cur::new(row)))
        .map_err(db)?
        .collect::<Result<Vec<_>, _>>()
        .map_err(db)?;
    complete(connection, &mut emails, None, Parts::Whole)?;
    Ok(emails)
}
