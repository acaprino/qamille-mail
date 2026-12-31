//! SQLite (WAL) adapter for the mail aggregate, ADR-0007 decision 1.
//!
//! The in-memory `Store` stays the model: `read` rebuilds its small tables and leaves the messages
//! in the database, which gives them when they are asked for (`sqlite_messages`, `Emails::archived`).
//! `transaction` hands such a store to the operation, then writes back only the records that changed
//! (diff by id, one UPSERT per table) inside one `BEGIN IMMEDIATE`. Of the messages it compares only
//! those the operation touched, so what a read or a write costs does not grow with the mailbox.
//!
//! * INV-002: readers run in a deferred read transaction on their own pooled
//!   connection. In WAL mode they never wait for the writer, in this process or in
//!   another one (desktop and MCP share the file); no file lock guards a read.
//! * Writers are serialised by SQLite's single writer slot. The operation runs
//!   while it is held, so it always sees the previous writer's committed state and
//!   no update is lost; `busy_timeout` makes a second writer wait instead of fail.
//!   A collision that still fails immediately — WAL reports some `SQLITE_BUSY` /
//!   `SQLITE_LOCKED` without consulting the busy handler — repeats the whole
//!   attempt, up to five times with pauses of 50–800 ms, before it is reported
//!   (Review Focus 4: two processes writing the same rows must retry, never fail).
//! * An operation that asks for the whole list of messages still gets it, and pays for it
//!   (`whole_reads` counts them): the services ask for what they need instead.
//! * Order of the in-memory vectors is part of the data (undo actions apply in
//!   order, accounts are listed in creation order): each table has `seq`, and the
//!   diff re-inserts the tail of a table when records were moved or inserted
//!   before existing ones. Plain appends, edits and removals touch only their rows.
//! * Persistence rules are those of the JSON adapter: managed files are stored as
//!   portable `workspace:/` references, received HTML (reader-only) is never
//!   written, and secrets (`#[serde(skip)]`) never reach the data file.
//! * Every record is built and read with exhaustive struct patterns and literals,
//!   so adding a field to the model fails to compile here instead of silently
//!   dropping it.
//! * Quota admission, cleanup intents and file reconciliation reuse the JSON
//!   adapter's path-derived helpers unchanged; only the persistence differs.
use super::{
    conversation_store, correspondents, glance_store,
    repository::JsonStoreRepository, rule_store,
    sqlite_messages::{self, Lease, Messages, Pool},
};
use crate::{
    application::{
        AppError, AppResult,
        ports::{ChangeFeedRow, StoreRepository},
    },
    domain::{
        contact_view::Correspondents,
        emails::{Changes, Emails, MessageSource, Parts},
        outbox::Delivery,
        saved_search::{GRAMMAR, SavedSearch},
        undo::UndoAction,
    },
    model::{
        Account, Attachment, Draft, Email, Event, Meeting, RemoteLocation, Settings, Signature, Store,
    },
};
use rusqlite::{
    Connection, OptionalExtension, Row, TransactionBehavior, params_from_iter,
    types::{FromSql, Type, Value},
};
use serde::{Deserialize, Serialize, de::DeserializeOwned};
use std::{
    cell::RefCell,
    collections::{HashMap, HashSet},
    path::{Path, PathBuf},
    sync::{Arc, Mutex, MutexGuard, OnceLock, PoisonError, atomic::Ordering},
    thread,
    time::Duration,
};

/// How long a derived quota usage is trusted before the files are measured again.
pub(super) const USAGE_TTL: std::time::Duration = std::time::Duration::from_secs(60);
const SCHEMA: &str = include_str!("sqlite_schema.sql");
/// The shape recorded in `meta.schema_version`:
/// 1 — initial tables (Task 4.1). Development databases of the tail of that
///     period already carry the undo retry columns, earlier ones do not: the
///     columns reached the schema script while the recorded version stayed 1.
/// 2 — `undo_actions.retry_at_ms` / `attempts` guaranteed (ADR-0007 decision 8).
///     Version 1 databases migrate in place (see `migrate`), rows are kept.
/// 3 — `change_feed` (Task 4.3): the cross-process announcement table, created
///     purely by the idempotent schema script; version 2 databases gain the
///     table on the next open and record 3.
/// 5 — `accounts.history` (W3.1), added in place with an empty JSON object.
/// 6 — reply addresses. 7 — sender aliases and signature placement. 8 — `emails.pec`.
/// 9 — `emails.reference_ids`, the References header; empty for mail saved before.
/// 10 — the conversations and their work (`sqlite_conversations.sql`), empty until
///     `maintain_conversations` builds them.
/// 11 — the messages at a glance (`sqlite_glances.sql`), filled by `maintain_conversations` too.
/// 12 — `accounts.remote` and `emails.remote_thread`, `remote_labels` and `remote_generation`: a mailbox
///     read by the identity of each message (`domain::remote_sync`). A Qamille that does not know them
///     keeps them, but would go on using IMAP for a mailbox that has left it: such a mailbox needs version 12.
/// 13 — `outbox.attempt`: when a delivery was handed to the provider, and by which way.
/// 14 — the index of the messages listed in Sent, whatever their folder: the messages at a glance and the
///     conversations are made again by `maintain_conversations`.
const SCHEMA_VERSION: u32 = 14;
/// The last shape a Qamille that does not know the conversations can write. Started later it refuses
/// version 10, but one that is already running would go on writing mail without its conversations.
const SHARED_VERSION: u32 = 9;
/// The row of `meta` with the searches the person keeps, a short list read and written whole. A Qamille
/// that does not know them leaves the row as it is. Keep future entries intact when editing other searches.
const SAVED_SEARCHES: &str = "saved_searches";
/// The row of `meta` with the rules of the person, in their order. Their decisions are a table (`rule_store`).
const RULES: &str = "rules";
/// Messages of one step of `maintain_conversations`: what a write of the person may have to wait,
/// some tens of milliseconds (at most 0.2 s) when the mailbox has 100,000 messages.
const CONVERSATION_BATCH: usize = 250;
/// Messages of a lost word index queued by one write.
const RECOVERED_AT_ONCE: usize = 2_000;
/// How long a write waits for a writer in *another process* (the MCP server).
const BUSY_TIMEOUT: Duration = Duration::from_millis(5000);
/// Whole-attempt retries when SQLite reports `SQLITE_BUSY` / `SQLITE_LOCKED`
/// despite the busy timeout: WAL answers some collisions immediately, without
/// consulting the handler (Review Focus 4 — a cross-process collision must
/// never reach the user).
const BUSY_RETRIES: u32 = 5;
/// First retry pause; doubles per attempt up to `BUSY_RETRY_MAX` (50 … 800 ms).
const BUSY_RETRY_MIN: Duration = Duration::from_millis(50);
const BUSY_RETRY_MAX: Duration = Duration::from_millis(800);
pub struct SqliteStoreRepository {
    pool: Arc<Pool>,
    /// Where a store read from here takes its messages.
    messages: Arc<dyn MessageSource>,
    /// Writers of this process queue here, so only another process is ever held to
    /// the busy timeout, and SQLite never polls on behalf of an in-process writer.
    writer: Mutex<()>,
    /// Quota admission, cleanup intents and file reconciliation depend only on the
    /// data directory, which is `path`'s parent. The JSON file it names is never
    /// opened: this value is used for its helpers alone.
    files: JsonStoreRepository,
    /// The history lives in `activity.sqlite` beside the store (centro attività), not in the
    /// store database: the same file whichever engine runs, so the MCP process and a JSON-era
    /// workspace share it.
    activity: super::activity_db::ActivityDb,
    /// The last committed small tables this process knows, by store generation (W2.2).
    /// Reads share them until any process commits again; writes start from them.
    snapshot: Mutex<SnapshotSlot>,
    /// `used_bytes` per account at a store generation, for the quota check of
    /// the next write (measured, then derived from each change), with the instant
    /// of the measure: index files grow outside the transactions, so a derived
    /// value is trusted for `USAGE_TTL` at most.
    usage: Mutex<Option<(i64, std::time::Instant, HashMap<u32, u64>)>>,
    /// The people seen in mail, once somebody asked for them.
    people: Mutex<Option<correspondents::Known>>,
}

/// Where the snapshot is kept.
#[derive(Default)]
struct SnapshotSlot {
    kept: Option<Snapshot>,
    /// When it was last read or written (`release_memory`).
    used: Option<std::time::Instant>,
}

/// A committed store and the `generation` it was read or written at. Every
/// commit, by any process, moves the generation (`meta.generation`).
struct Snapshot {
    generation: i64,
    base: Base,
}

/// What a write starts from: the committed store and its small tables on disk.
#[derive(Clone)]
struct Base {
    /// The small tables, and the messages still in the database.
    store: Arc<Store>,
    /// Disk form of everything but the emails, as committed: the base the small
    /// tables are compared with (memory-only changes made on read, such as an
    /// adopted old signature, are then still written by the next write).
    rest: Arc<Store>,
}

/// The store generation: incremented by every write transaction that changed
/// something (any process).
pub(super) fn generation(connection: &Connection) -> AppResult<i64> {
    Ok(meta(connection, "generation")?.and_then(|value| value.parse().ok()).unwrap_or(0))
}

// ---------------------------------------------------------------------------
// Connections
// ---------------------------------------------------------------------------

pub(super) fn db(error: rusqlite::Error) -> AppError {
    match error.sqlite_error_code() {
        Some(rusqlite::ErrorCode::DiskFull) => AppError::new(
            "disk_full",
            "Not enough free disk space. The operation is paused; no mail was removed.",
        ),
        Some(rusqlite::ErrorCode::DatabaseCorrupt | rusqlite::ErrorCode::NotADatabase) => {
            AppError::storage(format!(
                "Mail data cannot be read. The database file is unchanged: {error}"
            ))
        }
        _ => AppError::storage(format!("Mail database: {error}")),
    }
}

/// `SQLITE_BUSY` / `SQLITE_LOCKED`: a writer of *another process* holds the
/// write lock (or WAL reported the collision without consulting the busy
/// handler). Nothing was committed; the attempt may be repeated as a whole.
fn busy(error: &rusqlite::Error) -> bool {
    matches!(
        error.sqlite_error_code(),
        Some(rusqlite::ErrorCode::DatabaseBusy | rusqlite::ErrorCode::DatabaseLocked)
    )
}

/// Why one write attempt stopped. `Busy` carries, when the attempt had already
/// evicted cached content physically before its commit was refused, the emails
/// whose indexes a *final* failure must mark for rebuilding; a retry instead
/// re-runs the operation on a fresh read and needs no recovery.
enum Refused {
    Busy { error: AppError, evicted: Option<HashSet<u64>> },
    Failed(AppError),
}
impl From<AppError> for Refused {
    fn from(error: AppError) -> Self {
        Self::Failed(error)
    }
}

thread_local! {
    /// Write slots held by this thread, by repository: a write started inside a
    /// write of the same repository can only deadlock, so it is refused instead.
    static WRITING: RefCell<Vec<usize>> = const { RefCell::new(Vec::new()) };
}

struct WriteSlot<'a> {
    id: usize,
    _guard: MutexGuard<'a, ()>,
}
impl Drop for WriteSlot<'_> {
    fn drop(&mut self) {
        WRITING.with(|held| {
            let mut held = held.borrow_mut();
            if let Some(at) = held.iter().rposition(|id| *id == self.id) {
                held.remove(at);
            }
        });
    }
}

/// Outcome of a passive checkpoint: frames in the log and frames folded into the file.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Checkpoint {
    pub busy: bool,
    pub log_frames: i64,
    pub checkpointed_frames: i64,
}

fn stored_version(connection: &Connection) -> AppResult<Option<u32>> {
    let has_meta: bool = connection
        .query_row(
            "SELECT EXISTS (SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'meta')",
            [],
            |row| row.get(0),
        )
        .map_err(db)?;
    if !has_meta {
        return Ok(None);
    }
    meta(connection, "schema_version")?
        .map(|value| {
            value
                .parse()
                .map_err(|_| AppError::storage("Mail database has an unreadable schema version"))
        })
        .transpose()
}

/// Whether the opening may bring a database to `SCHEMA_VERSION`.
#[derive(Clone, Copy, PartialEq, Eq)]
enum Upgrade {
    /// No other process uses it.
    Allowed,
    /// Another process may be writing it: it only gains the columns it lacks, which an older writer leaves
    /// alone, and keeps its version. Everything works but what the missing versions brought. A new
    /// database has no older writer and is made whole.
    Postponed,
}

/// Whether the database at `path` already has the shape of this version, or a newer one that its
/// opening will refuse. Read without the writer's lock.
pub(super) fn schema_is_current(path: &Path) -> AppResult<bool> {
    let connection = Connection::open_with_flags(path, rusqlite::OpenFlags::SQLITE_OPEN_READ_ONLY).map_err(db)?;
    connection.busy_timeout(BUSY_TIMEOUT).map_err(db)?;
    Ok(stored_version(&connection)?.is_some_and(|version| version >= SCHEMA_VERSION))
}

/// Creates the tables on first use and migrates older databases in place. The
/// common case (schema already current) takes no write lock, so opening never
/// queues behind a running writer.
fn apply_schema(connection: &mut Connection, upgrade: Upgrade) -> AppResult<()> {
    let target = |version: Option<u32>| match (version, upgrade) {
        (Some(version), Upgrade::Postponed) => version.max(SHARED_VERSION),
        _ => SCHEMA_VERSION,
    };
    let ready = |connection: &Connection, version: Option<u32>| match version {
        Some(version) if version > SCHEMA_VERSION => Err(AppError::storage(format!(
            "This mail database was written by a newer Qamille (schema {version}); \
             update the app to open it. Nothing was changed."
        ))),
        Some(SCHEMA_VERSION) => Ok(true),
        // The last of the columns.
        Some(stored) => Ok(stored >= target(version) && has_column(connection, "outbox", "attempt")?),
        None => Ok(false),
    };
    if ready(connection, stored_version(connection)?)? {
        return Ok(());
    }
    let tx = connection
        .transaction_with_behavior(TransactionBehavior::Immediate)
        .map_err(db)?;
    // Another process may have created or migrated the schema while this one
    // waited for the lock.
    let version = stored_version(&tx)?;
    if ready(&tx, version)? {
        return Ok(());
    }
    tx.execute_batch(SCHEMA).map_err(db)?;
    migrate(&tx)?;
    let target = target(version);
    if target == SCHEMA_VERSION {
        tx.execute_batch(super::conversation_store::SCHEMA).map_err(db)?;
        tx.execute_batch(glance_store::SCHEMA).map_err(db)?;
        glance_store::start(&tx)?;
        if version.is_some_and(|version| version < 14) {
            super::conversation_store::begin_all(&tx)?;
        }
    }
    put_meta(&tx, "schema_version", &target.to_string())?;
    tx.commit().map_err(db)
}

/// Brings a database recorded below `SCHEMA_VERSION` to the current shape.
/// Every step is idempotent and keyed on the actual columns, not on the
/// recorded version: development databases exist with version 1 both without
/// and with the undo retry columns (they reached the schema script while the
/// version stayed 1 — gate G1). No step drops data; the store is not activated
/// in production yet, and every migration so far is a pure `ALTER TABLE ADD
/// COLUMN`, which keeps all rows. 2 → 3 needs no ALTER at all: the schema
/// script itself creates `change_feed` inside the same transaction that
/// records the new version.
fn migrate(connection: &Connection) -> AppResult<()> {
    for (table, column, alter) in [
        ("accounts", "aliases", "ALTER TABLE accounts ADD COLUMN aliases TEXT NOT NULL DEFAULT '[]'"),
        ("accounts", "signature_after_quote", "ALTER TABLE accounts ADD COLUMN signature_after_quote INTEGER NOT NULL DEFAULT 0"),
        // 11 → 12: how the provider is read by the identity of its messages; the defaults are "not yet".
        ("accounts", "remote", "ALTER TABLE accounts ADD COLUMN remote TEXT NOT NULL DEFAULT '{}'"),
        ("emails", "remote_thread", "ALTER TABLE emails ADD COLUMN remote_thread TEXT NOT NULL DEFAULT ''"),
        ("emails", "remote_labels", "ALTER TABLE emails ADD COLUMN remote_labels TEXT NOT NULL DEFAULT '[]'"),
        ("emails", "remote_generation", "ALTER TABLE emails ADD COLUMN remote_generation INTEGER NOT NULL DEFAULT 0"),
        // 12 → 13: `null` for a delivery that was never handed over, and for those of older versions.
        ("outbox", "attempt", "ALTER TABLE outbox ADD COLUMN attempt TEXT NOT NULL DEFAULT 'null'"),
        ("drafts", "from_alias", "ALTER TABLE drafts ADD COLUMN from_alias TEXT"),
        ("drafts", "signature_after_quote", "ALTER TABLE drafts ADD COLUMN signature_after_quote INTEGER NOT NULL DEFAULT 0"),
    ] {
        if !has_column(connection, table, column)? {
            connection.execute(alter, []).map_err(db)?;
        }
    }
    if !has_column(connection, "outbox", "receipt_message_id")? {
        connection.execute("ALTER TABLE outbox ADD COLUMN receipt_message_id TEXT", []).map_err(db)?;
    }
    if !has_column(connection, "emails", "reply_to_addresses")? {
        connection.execute("ALTER TABLE emails ADD COLUMN reply_to_addresses TEXT NOT NULL DEFAULT '[]'", []).map_err(db)?;
    }
    // 7 → 8: the PEC data of a message; `null` for every other message.
    if !has_column(connection, "emails", "pec")? {
        connection.execute("ALTER TABLE emails ADD COLUMN pec TEXT NOT NULL DEFAULT 'null'", []).map_err(db)?;
    }
    // 8 → 9: the References header of a message.
    if !has_column(connection, "emails", "reference_ids")? {
        connection.execute("ALTER TABLE emails ADD COLUMN reference_ids TEXT NOT NULL DEFAULT '[]'", []).map_err(db)?;
    }
    // 4 → 5: the history backfill cursor (W3.1); `{}` reads as not started.
    if !has_column(connection, "accounts", "history")? {
        connection
            .execute("ALTER TABLE accounts ADD COLUMN history TEXT NOT NULL DEFAULT '{}'", [])
            .map_err(db)?;
    }
    // 3 → 4: the direct parent of a message (ADR-0010). Received mail already
    // carries it in `thread_id` (the In-Reply-To header, or its own Message-ID
    // for a root), so only received mail is filled. A reply Qamille sent
    // copied its parent's thread, one level too high, so its parent stays
    // empty rather than a false link. Filling sits inside the branch that adds
    // the column, so it never runs twice.
    if !has_column(connection, "emails", "in_reply_to")? {
        connection
            .execute("ALTER TABLE emails ADD COLUMN in_reply_to TEXT NOT NULL DEFAULT ''", [])
            .map_err(db)?;
        connection
            .execute(
                "UPDATE emails SET in_reply_to = trim(thread_id, '<>') \
                 WHERE folder <> 'Sent' AND local_sent = 0 AND thread_id <> '' \
                 AND trim(thread_id, '<>') <> trim(message_id, '<>')",
                [],
            )
            .map_err(db)?;
    }
    // 1 → 2: the retry queue of ADR-0007 decision 8 persists its next attempt
    // and its attempt count on the undo action. The added columns default to
    // exactly what the model defaults to: no retry scheduled, no attempt made.
    for (column, alter) in [
        ("retry_at_ms", "ALTER TABLE undo_actions ADD COLUMN retry_at_ms INTEGER"),
        (
            "attempts",
            "ALTER TABLE undo_actions ADD COLUMN attempts INTEGER NOT NULL DEFAULT 0",
        ),
    ] {
        if !has_column(connection, "undo_actions", column)? {
            connection.execute(alter, []).map_err(db)?;
        }
    }
    Ok(())
}

fn has_column(connection: &Connection, table: &str, column: &str) -> AppResult<bool> {
    connection
        .query_row(
            "SELECT count(*) FROM pragma_table_info (?) WHERE name = ?",
            [table, column],
            |row| row.get::<_, i64>(0),
        )
        .map(|count| count > 0)
        .map_err(db)
}

impl SqliteStoreRepository {
    /// Opens (creating if needed) the database at `path`: WAL journal, a 5 s busy
    /// timeout, foreign keys on, and the schema applied. The file's directory is
    /// the data directory that managed attachments and indexes live in.
    /// Only for a database no other process uses: a workspace is opened with `open_shared`.
    pub fn open(path: impl Into<PathBuf>) -> AppResult<Self> {
        Self::open_with_busy_timeout(path, BUSY_TIMEOUT)
    }

    /// `open`, without the change of schema that an older process still writing could not follow.
    pub fn open_shared(path: impl Into<PathBuf>) -> AppResult<Self> {
        Self::open_as(path.into(), BUSY_TIMEOUT, Upgrade::Postponed)
    }

    pub fn open_with_busy_timeout(path: impl Into<PathBuf>, busy_timeout: Duration) -> AppResult<Self> {
        Self::open_as(path.into(), busy_timeout, Upgrade::Allowed)
    }

    fn open_as(path: PathBuf, busy_timeout: Duration, upgrade: Upgrade) -> AppResult<Self> {
        if let Some(parent) = path.parent() {
            std::fs::create_dir_all(parent)?;
        }
        let pool = Arc::new(Pool::new(path.clone(), busy_timeout));
        let repository = Self {
            files: JsonStoreRepository::new(path.clone()),
            activity: super::activity_db::ActivityDb::in_dir(
                path.parent().unwrap_or_else(|| Path::new("")),
            ),
            messages: Arc::new(Messages::new(pool.clone())),
            pool,
            writer: Mutex::new(()),
            snapshot: Mutex::new(SnapshotSlot::default()),
            usage: Mutex::new(None),
            people: Mutex::new(None),
        };
        let mut connection = repository.pool.connect()?;
        // auto_vacuum only takes effect on a database that has no tables yet, so it is
        // set here, before the journal mode writes the header: freed pages then wait
        // on the free list instead of shrinking the file inside a write
        // (`reclaim_space` returns them). On an existing database it is a no-op.
        // Never issued against an existing database: it would need a lock and so
        // queue behind a running writer.
        let tables: i64 = connection
            .query_row("SELECT count(*) FROM sqlite_master", [], |row| row.get(0))
            .map_err(db)?;
        if tables == 0 {
            connection.execute_batch("PRAGMA auto_vacuum=INCREMENTAL").map_err(db)?;
        }
        // The journal mode is stored in the file, so one connection sets it for all.
        let mode: String = connection
            .pragma_update_and_check(None, "journal_mode", "WAL", |row| row.get(0))
            .map_err(db)?;
        if !mode.eq_ignore_ascii_case("wal") {
            return Err(AppError::storage(format!(
                "This folder cannot hold the mail database: write-ahead logging is unavailable (journal mode {mode})"
            )));
        }
        apply_schema(&mut connection, upgrade)?;
        rule_store::install(&connection)?;
        drop(repository.pool.lent(connection));
        Ok(repository)
    }

    pub fn path(&self) -> &Path {
        &self.pool.path
    }

    fn write_slot(&self) -> AppResult<WriteSlot<'_>> {
        let id = &self.writer as *const _ as usize;
        if WRITING.with(|held| held.borrow().contains(&id)) {
            return Err(AppError::storage(
                "A write was started while another write of the same store is running on this thread",
            ));
        }
        let guard = self.writer.lock().unwrap_or_else(PoisonError::into_inner);
        WRITING.with(|held| held.borrow_mut().push(id));
        Ok(WriteSlot { id, _guard: guard })
    }

    /// Folds the write-ahead log into the database file. Passive: it takes neither
    /// the write slot nor a reader's snapshot, so it neither waits for nor delays
    /// a writer or a reader. For the maintenance job (Task 4.2), never for a write.
    pub fn checkpoint(&self) -> AppResult<Checkpoint> {
        let lease = self.lease()?;
        lease
            .query_row("PRAGMA wal_checkpoint(PASSIVE)", [], |row| {
                Ok(Checkpoint {
                    busy: row.get::<_, i64>(0)? != 0,
                    log_frames: row.get(1)?,
                    checkpointed_frames: row.get(2)?,
                })
            })
            .map_err(db)
    }

    /// Returns free pages to the file system (`None` = all). A write like any other,
    /// so it queues with the writers; for the maintenance job, never for a write.
    pub fn reclaim_space(&self, max_pages: Option<u32>) -> AppResult<u32> {
        let _slot = self.write_slot()?;
        let lease = self.lease()?;
        let free = |connection: &Connection| -> AppResult<u32> {
            connection.query_row("PRAGMA freelist_count", [], |row| row.get(0)).map_err(db)
        };
        let before = free(&lease)?;
        {
            // Each step of the pragma frees one page: it must be stepped to the end.
            let mut statement = lease
                .prepare(&format!("PRAGMA incremental_vacuum({})", max_pages.unwrap_or(0)))
                .map_err(db)?;
            let mut rows = statement.query([]).map_err(db)?;
            while rows.next().map_err(db)?.is_some() {}
        }
        Ok(before.saturating_sub(free(&lease)?))
    }

    /// Records the import provenance in `meta` (Task 4.3): a later open can
    /// tell a database migrated from `store.json` from a natively created one.
    pub fn record_migration_source(&self) -> AppResult<()> {
        let mut lease = self.lease()?;
        let tx = lease
            .transaction_with_behavior(TransactionBehavior::Immediate)
            .map_err(db)?;
        put_meta(&tx, "migrated_from", "store.json")?;
        tx.commit().map_err(db)
    }

    /// Committed change-feed rows with `seq > since`, excluding the rows
    /// written by `exclude_pid` (the desktop passes its own pid: its writers
    /// already announced those changes themselves). Bounded per call, so a
    /// poller that was idle for long cannot pull the whole table at once.
    pub fn poll_change_feed_from(
        &self,
        since: i64,
        exclude_pid: u32,
    ) -> AppResult<Vec<ChangeFeedRow>> {
        let lease = self.lease()?;
        let mut statement = lease
            .prepare_cached(
                "SELECT seq, kind, account_id, ids FROM change_feed \
                 WHERE seq > ?1 AND pid != ?2 ORDER BY seq LIMIT 500",
            )
            .map_err(db)?;
        let rows = statement
            .query_map((since, i64::from(exclude_pid)), |row| {
                let ids: String = row.get(3)?;
                Ok(ChangeFeedRow {
                    seq: row.get(0)?,
                    kind: row.get(1)?,
                    account_id: row.get::<_, Option<i64>>(2)?.map(|id| id as u32),
                    ids: serde_json::from_str(&ids).unwrap_or_default(),
                })
            })
            .map_err(db)?;
        rows.collect::<Result<Vec<_>, _>>().map_err(db)
    }

    fn lease(&self) -> AppResult<Lease<'_>> {
        self.pool.lease()
    }

    /// How many times this process read the whole mailbox at once.
    pub fn whole_reads(&self) -> u64 {
        self.pool.whole_reads.load(Ordering::Relaxed)
    }

    /// The database may grow by at most `pages` more pages, as on a disk that is nearly full; `None` ends it.
    #[cfg(feature = "test-support")]
    pub fn limit_growth(&self, pages: Option<u32>) -> AppResult<()> {
        let used: u32 = self.lease()?.query_row("PRAGMA page_count", [], |row| row.get(0)).map_err(db)?;
        self.pool.page_limit.store(pages.map_or(0, |pages| used + pages), Ordering::SeqCst);
        Ok(())
    }

    /// How SQLite reads the page of `list` that follows `after`, one line for each step.
    #[cfg(feature = "test-support")]
    pub fn list_plan(
        &self,
        account: u32,
        list: &crate::domain::listing::List,
        after: Option<crate::domain::listing::Place>,
    ) -> AppResult<Vec<String>> {
        super::list_store::plan(&*self.lease()?, account, list, after)
    }

    /// One short transaction of the writer, for the work that follows the mail.
    fn immediate<T>(&self, work: impl FnOnce(&Connection) -> AppResult<T>) -> AppResult<T> {
        let _slot = self.write_slot()?;
        let mut lease = self.lease()?;
        let tx = lease.transaction_with_behavior(TransactionBehavior::Immediate).map_err(db)?;
        let result = work(&tx)?;
        tx.commit().map_err(db)?;
        Ok(result)
    }

    /// The next messages without their row at a glance.
    fn glance_step(&self, batch: usize) -> AppResult<()> {
        self.immediate(|tx| {
            let next = glance_store::next(tx, batch)?;
            let ids: Vec<u64> = next.iter().map(|(_, id)| *id).collect();
            let mut emails = sqlite_messages::load(tx, &ids, Parts::Whole)?;
            for email in &mut emails {
                sqlite_messages::resolve_files(email, self.path())?;
            }
            glance_store::advance(tx, next.last().map(|(seq, _)| *seq), &emails)
        })
    }

    /// `maintain_conversations` with `batch` messages (or changes) for each step.
    pub fn conversation_step(&self, now: i64, batch: usize) -> AppResult<bool> {
        use super::conversation_store::{Step, advance, installed, pending, settle, verify};
        if glance_store::pending(&*self.lease()?)? {
            // First these: until they are complete the counters read the messages.
            self.glance_step(batch)?;
            return Ok(true);
        }
        {
            let lease = self.lease()?;
            if !installed(&lease)? || !pending(&lease, now)? {
                return Ok(false);
            }
        }
        let (account, generation) = match self.immediate(|tx| advance(tx, now, batch))? {
            Step::Idle => return Ok(false),
            Step::More => return Ok(true),
            Step::Verify { account, generation } => (account, generation),
        };
        // The comparison reads everything: one snapshot, while others go on writing.
        let verdict = {
            let mut lease = self.lease()?;
            let tx = lease.transaction_with_behavior(TransactionBehavior::Deferred).map_err(db)?;
            verify(&tx, account, now)?
        };
        // What the others wrote meanwhile is repeated here, a batch at a time. To compare again instead would never
        // end beside a writer that does not stop, like an index being filled.
        while !self.immediate(|tx| settle(tx, account, generation, verdict, now, batch))? {}
        Ok(true)
    }

    /// Disk form (portable references, no reader-only HTML) to the in-memory form
    /// every caller of the JSON adapter already receives.
    fn runtime(&self, mut store: Store) -> AppResult<Store> {
        if let Some(root) = self.path().parent() {
            super::portable_files::resolve_store_paths(&mut store, root)?;
        }
        store.adopt_old_signature();
        Ok(store)
    }

    fn slot(&self) -> MutexGuard<'_, SnapshotSlot> {
        self.snapshot.lock().unwrap_or_else(PoisonError::into_inner)
    }
    /// `store` with its messages in the database, none of them read yet.
    fn archived(&self, store: Store) -> Store {
        Store { emails: Emails::archived(self.messages.clone()), ..store }
    }
    /// Keeps `base` as the snapshot of `generation`, unless a newer one is kept.
    fn keep_snapshot(&self, generation: i64, base: Base) {
        let mut slot = self.slot();
        slot.used = Some(std::time::Instant::now());
        if slot.kept.as_ref().is_none_or(|kept| kept.generation <= generation) {
            slot.kept = Some(Snapshot { generation, base });
        }
    }
    /// The committed store of `generation`: the snapshot, or a read in `connection`.
    fn base(&self, connection: &Connection, generation: i64) -> AppResult<Base> {
        let kept = {
            let mut slot = self.slot();
            slot.used = Some(std::time::Instant::now());
            slot.kept.as_ref().filter(|kept| kept.generation == generation).map(|kept| kept.base.clone())
        };
        let base = match kept {
            Some(base) if !base.store.emails.heavy() => return Ok(base),
            // Whoever read so much of the mailbox keeps it; the next readers start again without.
            Some(base) => Base { store: Arc::new(self.archived(without_emails(&base.store))), rest: base.rest },
            None => {
                let rest = read_rest(connection)?;
                let store = self.archived(self.runtime(rest.clone())?);
                Base { store: Arc::new(store), rest: Arc::new(rest) }
            }
        };
        self.keep_snapshot(generation, base.clone());
        Ok(base)
    }
    fn forget_snapshot(&self) {
        self.slot().kept = None;
    }
    /// The store a write works on.
    fn working(&self, base: &Base) -> Store {
        self.archived(without_emails(&base.store))
    }

    /// After an aborted write: mark the indexes of the affected mail for rebuilding
    /// (physical cleanup may already have run) and consume the cleanup intent.
    fn recover(&self, affected: &HashSet<u64>) -> AppResult<()> {
        let mut lease = self.lease()?;
        let tx = lease
            .transaction_with_behavior(TransactionBehavior::Immediate)
            .map_err(db)?;
        self.forget_snapshot();
        let generation = generation(&tx)?;
        let base = self.base(&tx, generation)?;
        let mut store = self.working(&base);
        let pending = self.files.read_cleanup_intent(&store)?;
        let mut changed = JsonStoreRepository::invalidate_indexes(&mut store, affected);
        changed |= JsonStoreRepository::invalidate_indexes(&mut store, &pending);
        // What is left waits for the maintenance.
        let left = self.files.recover_lexical(&mut store, &mut changed, RECOVERED_AT_ONCE);
        if changed {
            let changes = store.emails.changes(&self.messages)?;
            write_store(&tx, &base.rest, &store, &changes, self.path().parent())?;
            tx.commit().map_err(db)?;
            self.forget_snapshot();
        } else {
            drop(tx);
        }
        self.files.clear_cleanup_intent()?;
        if !left? {
            if let Some(root) = self.path().parent() {
                super::lexical_index::discard_quarantines(root)?;
            }
        }
        Ok(())
    }

    /// One write of `reconcile_storage`: `true` when some messages of a lost word index are still to queue.
    /// The rest of the care comes after the last of them.
    fn reconcile_part(&self) -> AppResult<bool> {
        let _slot = self.write_slot()?;
        let mut lease = self.lease()?;
        let tx = lease
            .transaction_with_behavior(TransactionBehavior::Immediate)
            .map_err(db)?;
        let generation = generation(&tx)?;
        let base = self.base(&tx, generation)?;
        let mut store = self.working(&base);
        let before_pending = store.storage_maintenance_pending;
        let before_rebuild = store.storage_index_rebuild_required;
        let had_removals = !store.cache_removals.is_empty();
        let mut recovered = self.files.compact_delivery_receipts(&mut store)?;
        let mut intent_loaded = false;
        let mut left = true;
        let result = (|| {
            let pending = self.files.read_cleanup_intent(&store)?;
            intent_loaded = true;
            recovered |= JsonStoreRepository::invalidate_indexes(&mut store, &pending);
            left = self.files.recover_lexical(&mut store, &mut recovered, RECOVERED_AT_ONCE)?;
            if !left {
                self.files.reconcile_locked(&mut store)?;
            }
            AppResult::Ok(left)
        })();
        let done = matches!(result, Ok(false));
        store.storage_maintenance_pending = !done;
        if done {
            store.cache_removals.clear();
        }
        if recovered
            || before_pending != store.storage_maintenance_pending
            || before_rebuild != store.storage_index_rebuild_required
            || (had_removals && done)
        {
            let changes = store.emails.changes(&self.messages)?;
            let written = write_store(&tx, &base.rest, &store, &changes, self.path().parent())?;
            tx.commit().map_err(db)?;
            let committed = generation + i64::from(written.moved);
            store.emails = Emails::archived(self.messages.clone());
            self.keep_snapshot(committed, Base { store: Arc::new(store), rest: Arc::new(written.rest) });
        } else {
            drop(tx);
        }
        if intent_loaded {
            self.files.clear_cleanup_intent()?;
        }
        // Also when some other care failed: these would be queued again at every pass.
        if !left {
            if let Some(root) = self.path().parent() {
                super::lexical_index::discard_quarantines(root)?;
            }
        }
        result
    }

    /// The quota usage known for `generation` (derived by this process's last
    /// write, younger than `USAGE_TTL`), else measured on `before`, with the
    /// instant it was measured.
    fn known_usage(&self, generation: i64, before: &Store) -> (std::time::Instant, Option<HashMap<u32, u64>>) {
        let known = self
            .usage
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .as_ref()
            .filter(|(at, measured, _)| *at == generation && measured.elapsed() < USAGE_TTL)
            .map(|(_, measured, usage)| (*measured, usage.clone()));
        match known {
            Some((measured, usage)) => (measured, Some(usage)),
            // Measured again for a generation this process did not write, or when old.
            None => (std::time::Instant::now(), self.files.usage_by_account(before).ok()),
        }
    }

    /// Writes under the write slot, repeating a refused attempt (see `transaction`).
    fn write(&self, op: &mut dyn FnMut(&mut Store) -> AppResult<()>) -> AppResult<()> {
        let _slot = self.write_slot()?;
        // Review Focus 4: two processes writing the same rows must retry on
        // SQLITE_BUSY, never fail the user. `busy_timeout` covers the writer
        // that waits for another process's lock, but WAL reports some
        // collisions immediately, without consulting the handler: the whole
        // attempt is then repeated — it re-reads the committed state first, so
        // no update is lost — up to five times, pausing 50 to 800 ms.
        let mut pause = BUSY_RETRY_MIN;
        let mut refused: Option<(AppError, Option<HashSet<u64>>)> = None;
        for attempt in 0..=BUSY_RETRIES {
            match self.write_attempt(op) {
                Ok(()) => return Ok(()),
                Err(Refused::Busy { error, evicted }) => {
                    refused = Some((error, evicted));
                    if attempt < BUSY_RETRIES {
                        thread::sleep(pause);
                        pause = (pause * 2).min(BUSY_RETRY_MAX);
                    }
                }
                Err(Refused::Failed(error)) => return Err(error),
            }
        }
        let (error, evicted) = refused.expect("the loop only ends on a refused attempt");
        if let Some(evicted) = evicted {
            let _ = self.recover(&evicted);
        }
        Err(error)
    }

    /// One attempt at the write transaction. A `Busy` outcome leaves nothing
    /// committed, so the caller may repeat the attempt — which re-reads the
    /// committed state first, and no update is lost.
    fn write_attempt(&self, op: &mut dyn FnMut(&mut Store) -> AppResult<()>) -> Result<(), Refused> {
        let mut lease = self.lease()?;
        let tx = match lease.transaction_with_behavior(TransactionBehavior::Immediate) {
            Ok(tx) => tx,
            Err(error) if busy(&error) => {
                return Err(Refused::Busy { error: db(error), evicted: None });
            }
            Err(error) => return Err(Refused::Failed(db(error))),
        };
        // INV-8: the snapshot is the base only when no process committed since
        // it was taken (same generation, read under this write lock).
        let generation = generation(&tx)?;
        let base = self.base(&tx, generation)?;
        let mut store = self.working(&base);
        // An Err leaves `tx` to roll back: nothing of the operation is stored.
        op(&mut store)?;
        // HTML is reader-only: never stored.
        store.emails.forget_html();
        self.finish(tx, generation, &base, store)
    }

    /// The end of a write, once the operation ran on `store`: quota (derived
    /// from the touched messages when possible, else enforced on the files),
    /// rows, commit.
    fn finish(&self, tx: rusqlite::Transaction<'_>, generation: i64, base: &Base, mut store: Store) -> Result<(), Refused> {
        let before = &base.store;
        let mut changes = store.emails.changes(&self.messages).map_err(AppError::from)?;
        // Fast path (W2.3): when the quota usage derived from the touched
        // messages needs no eviction, nothing is measured.
        let (measured_at, known) = self.known_usage(generation, before);
        let usage = known
            .as_ref()
            .and_then(|previous| crate::domain::storage::derived_usage(before, &store, &changes, previous))
            .filter(|usage| JsonStoreRepository::within_limits(&store, usage));
        let mut affected = lost_sources(&changes);
        let mut lost = !affected.is_empty();
        if usage.is_none() {
            let reports = match self.files.enforce_physical(before, &mut store, &mut affected) {
                Ok(reports) => reports,
                Err(error) => {
                    drop(tx);
                    let _ = self.recover(&affected);
                    return Err(Refused::Failed(error));
                }
            };
            if reports.iter().any(|report| !report.evicted_ids.is_empty()) {
                changes = store.emails.changes(&self.messages).map_err(AppError::from)?;
                lost = true;
            }
        }
        if lost || !store.cache_removals.is_empty() {
            store.storage_maintenance_pending = true;
        }
        let written = match write_store(&tx, &base.rest, &store, &changes, self.path().parent()) {
            Ok(written) => written,
            Err(error) => {
                drop(tx);
                let _ = self.recover(&affected);
                return Err(Refused::Failed(error));
            }
        };
        if let Err(error) = tx.commit() {
            if busy(&error) {
                // The commit was refused with nothing stored; only when every
                // retry is refused too does the eviction this attempt already
                // performed physically have to be recovered.
                return Err(Refused::Busy { error: db(error), evicted: Some(affected) });
            }
            let _ = self.recover(&affected);
            return Err(Refused::Failed(db(error)));
        }
        if written.moved {
            *self.usage.lock().unwrap_or_else(PoisonError::into_inner) = usage.map(|usage| (generation + 1, measured_at, usage));
            store.emails = Emails::archived(self.messages.clone());
            self.keep_snapshot(generation + 1, Base { store: Arc::new(store), rest: Arc::new(written.rest) });
        }
        // The operation committed. Failure to remove a derived maintenance marker
        // is retried; it must not report a rollback to the caller.
        let _ = self.files.clear_cleanup_intent();
        Ok(())
    }
}

/// The messages a write took out, or whose saved content it let go.
fn lost_sources(changes: &Changes) -> HashSet<u64> {
    let Changes { before, after, diff } = changes;
    let evicted = diff.changed.iter().filter_map(|(new, old)| {
        let (new, old) = (&after[*new], &before[(*old)?]);
        (new.storage_evicted && !old.storage_evicted).then_some(new.id)
    });
    evicted.chain(diff.removed.iter().map(|old| before[*old].id)).collect()
}

/// Everything but the emails, copied.
fn without_emails(store: &Store) -> Store {
    // Exhaustive: a new `Store` field must be copied here.
    let Store {
        outbox, cache_removals, storage_maintenance_pending, storage_index_rebuild_required,
        undo_actions, accounts, emails: _, drafts, events, meetings, settings, next_id, signatures,
        saved_searches, rules, rule_decisions, rules_unavailable,
    } = store;
    Store {
        outbox: outbox.clone(),
        cache_removals: cache_removals.clone(),
        storage_maintenance_pending: *storage_maintenance_pending,
        storage_index_rebuild_required: *storage_index_rebuild_required,
        undo_actions: undo_actions.clone(),
        accounts: accounts.clone(),
        emails: Emails::new(),
        drafts: drafts.clone(),
        events: events.clone(),
        meetings: meetings.clone(),
        settings: settings.clone(),
        next_id: *next_id,
        signatures: signatures.clone(),
        saved_searches: saved_searches.clone(),
        rules: rules.clone(),
        rules_unavailable: *rules_unavailable,
        rule_decisions: rule_decisions.clone(),
    }
}

impl StoreRepository for SqliteStoreRepository {
    fn activity_log(&self) -> Option<&dyn crate::application::ports::ActivityStore> {
        Some(&self.activity)
    }
    fn read(&self) -> AppResult<Store> {
        Ok((*self.read_shared()?).clone())
    }

    fn read_shared(&self) -> AppResult<Arc<Store>> {
        let mut lease = self.lease()?;
        // One deferred transaction = one consistent snapshot across all tables, and
        // in WAL mode it neither blocks nor is blocked by a writer.
        let tx = lease
            .transaction_with_behavior(TransactionBehavior::Deferred)
            .map_err(db)?;
        let generation = generation(&tx)?;
        Ok(self.base(&tx, generation)?.store)
    }

    fn read_pinned(&self) -> AppResult<Arc<Store>> {
        let messages = Messages::pinned(self.pool.clone())?;
        let base = messages.on(|connection| self.base(connection, generation(connection)?))?;
        Ok(Arc::new(Store { emails: Emails::archived(Arc::new(messages)), ..without_emails(&base.store) }))
    }

    fn version(&self) -> AppResult<Option<i64>> {
        generation(&*self.lease()?).map(Some)
    }

    fn correspondents(&self) -> AppResult<Arc<Correspondents>> {
        let mut lease = self.lease()?;
        let tx = lease.transaction_with_behavior(TransactionBehavior::Deferred).map_err(db)?;
        if !glance_store::ready(&tx)? {
            return Ok(Arc::new(Correspondents::of(&self.read_shared()?.emails)?));
        }
        let mut kept = self.people.lock().unwrap_or_else(PoisonError::into_inner);
        let known = correspondents::follow(&tx, kept.take().unwrap_or_default())?;
        Ok(kept.insert(known).people.clone())
    }

    fn release_memory(&self, idle: Duration) {
        let released = {
            let mut slot = self.slot();
            if slot.used.is_some_and(|used| used.elapsed() < idle) {
                return;
            }
            slot.kept.take()
        };
        self.people.lock().unwrap_or_else(PoisonError::into_inner).take();
        self.pool.shrink();
        // Freed with the slot already open: what a reader kept may take a moment.
        drop(released);
    }

    fn transaction(&self, op: &mut dyn FnMut(&mut Store) -> AppResult<()>) -> AppResult<()> {
        self.write(op)
    }

    fn message_storage_bytes(&self, store: &Store) -> AppResult<HashMap<u64, u64>> {
        self.files.message_storage_bytes(store)
    }

    fn draft_storage_bytes(
        &self,
        store: &Store,
    ) -> AppResult<HashMap<u32, crate::domain::storage::DraftStorageBytes>> {
        self.files.draft_storage_bytes(store)
    }

    fn reconcile_storage(&self) -> AppResult<()> {
        while self.reconcile_part()? {
            // The person's writes go between two parts.
            std::thread::sleep(Duration::from_millis(20));
        }
        Ok(())
    }

    fn poll_change_feed(&self, since: i64) -> AppResult<Vec<ChangeFeedRow>> {
        self.poll_change_feed_from(since, std::process::id())
    }

    fn maintain_conversations(&self, now: i64) -> AppResult<bool> {
        self.conversation_step(now, CONVERSATION_BATCH)
    }

    fn change_feed_head(&self) -> AppResult<i64> {
        let lease = self.lease()?;
        lease
            .query_row("SELECT COALESCE(MAX(seq), 0) FROM change_feed", [], |row| {
                row.get(0)
            })
            .map_err(db)
    }

    fn storage_checkpoint(&self) -> AppResult<()> {
        // Maintenance cadence only, never a user write: fold the WAL, return
        // the free pages, then prune the feed — 10 000 rows is far more than a
        // 2 s poller can fall behind, and the rows are pure announcements.
        self.checkpoint()?;
        self.reclaim_space(None)?;
        let lease = self.lease()?;
        lease
            .execute(
                "DELETE FROM change_feed WHERE seq <= \
                 (SELECT COALESCE(MAX(seq), 0) FROM change_feed) - 10000",
                [],
            )
            .map_err(db)?;
        drop(lease);
        // The activity history keeps 90 days (centro attività): the same pass, never a user write.
        self.prune_activity(
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .map(|elapsed| elapsed.as_millis() as i64)
                .unwrap_or(0),
        )
    }
}

// ---------------------------------------------------------------------------
// Tables
// ---------------------------------------------------------------------------

/// A record table: `cols[0]` is the unique `id`; `seq` (insertion order) is implicit.
pub(super) struct Table {
    name: &'static str,
    pub(super) cols: &'static [&'static str],
    select: OnceLock<String>,
    upsert: OnceLock<String>,
    delete: OnceLock<String>,
}
impl Table {
    const fn new(name: &'static str, cols: &'static [&'static str]) -> Self {
        Self {
            name,
            cols,
            select: OnceLock::new(),
            upsert: OnceLock::new(),
            delete: OnceLock::new(),
        }
    }
    fn select(&self) -> &str {
        self.select.get_or_init(|| {
            format!("SELECT {} FROM {} ORDER BY seq", self.cols.join(", "), self.name)
        })
    }
    fn upsert(&self) -> &str {
        self.upsert.get_or_init(|| {
            let marks: Vec<_> = (1..=self.cols.len()).map(|n| format!("?{n}")).collect();
            let updates: Vec<_> = self.cols[1..]
                .iter()
                .map(|col| format!("{col} = excluded.{col}"))
                .collect();
            format!(
                "INSERT INTO {} ({}) VALUES ({}) ON CONFLICT (id) DO UPDATE SET {}",
                self.name,
                self.cols.join(", "),
                marks.join(", "),
                updates.join(", ")
            )
        })
    }
    fn delete(&self) -> &str {
        self.delete
            .get_or_init(|| format!("DELETE FROM {} WHERE id = ?1", self.name))
    }
}

static ACCOUNTS: Table = Table::new(
    "accounts",
    &[
        "id", "provider_id", "search_index", "name", "email", "color", "kind", "imap_host",
        "imap_port", "smtp_host", "smtp_port", "username", "oauth_client_id", "signature",
        "last_signature", "archive_folder", "trash_folder", "last_sync", "fetch_count",
        "storage_policy", "offline_sync_complete", "offline_sync_error", "history",
        "aliases", "signature_after_quote", "remote",
    ],
);
pub(super) static EMAILS: Table = Table::new(
    "emails",
    &[
        "id", "account_id", "folder", "thread_id", "message_id", "local_sent", "remote_deleted",
        "outgoing_fingerprint", "uid", "remote_folder", "remote_uid_validity",
        "remote_content_hash", "remote_global_id", "from_name", "from_addr", "recipients_to",
        "recipients_cc", "subject", "body", "remote_only", "storage_evicted", "date",
        "date_missing", "read", "starred", "pinned", "done", "muted", "set_aside", "replied",
        "priority_thread", "category", "snoozed_until", "reminder_at", "due", "assigned_to",
        "classified", "returned_at", "bulk", "auto_submitted", "calendar", "search_index",
        "in_reply_to", "reply_to_addresses", "pec", "reference_ids", "remote_thread",
        "remote_labels", "remote_generation",
    ],
);
static DRAFTS: Table = Table::new(
    "drafts",
    &[
        "id", "account_id", "to_addrs", "cc_addrs", "bcc_addrs", "request_id", "remote_id",
        "remote_revision", "cloud_content_hash", "cloud_sync_key", "cloud_sync_pending",
        "subject", "body", "reply_to", "send_at", "attachments", "updated", "format",
        "signature_id", "quote", "from_alias", "signature_after_quote",
    ],
);
static OUTBOX: Table = Table::new(
    "outbox",
    &[
        "id", "delivery_key", "request_hash", "draft", "plain", "html", "sender_name",
        "attachment_bytes", "status", "created_at", "updated_at", "send_at",
        "requested_send_at", "error", "owner_pid", "requires_mcp_send", "source_profile", "receipt_message_id", "attempt",
    ],
);
static UNDO_ACTIONS: Table = Table::new(
    "undo_actions",
    &["id", "operation", "subject", "created_at_ms", "expires_at_ms", "status", "error", "retry_at_ms", "attempts"],
);
static EVENTS: Table = Table::new(
    "events",
    &[
        "id", "title", "starts_at", "ends_at", "location", "attendees", "meeting_link",
        "conference", "rsvp", "notes", "color",
    ],
);
static MEETINGS: Table = Table::new(
    "meetings",
    &[
        "id", "title", "date", "duration_secs", "audio_path", "transcript", "notes", "summary",
        "key_points", "action_items", "event_id",
    ],
);
static SIGNATURES: Table = Table::new("signatures", &["id", "name", "body", "modified", "html"]);

// ---------------------------------------------------------------------------
// Value conversion (u64 ids and sizes keep their 64 bits in a signed INTEGER)
// ---------------------------------------------------------------------------

fn int(value: impl Into<i64>) -> Value {
    Value::Integer(value.into())
}
fn opt_int<T: Into<i64>>(value: Option<T>) -> Value {
    value.map_or(Value::Null, int)
}
fn big(value: u64) -> Value {
    Value::Integer(value as i64)
}
fn opt_big(value: Option<u64>) -> Value {
    value.map_or(Value::Null, big)
}
fn text(value: &str) -> Value {
    Value::Text(value.to_owned())
}
fn opt_text(value: &Option<String>) -> Value {
    value.as_deref().map_or(Value::Null, text)
}
fn json<T: Serialize + ?Sized>(value: &T) -> AppResult<Value> {
    Ok(Value::Text(serde_json::to_string(value)?))
}
/// A unit enum stored under its serde name (`"Gmail"`, `"needs_review"`).
fn name<T: Serialize>(value: &T) -> AppResult<Value> {
    match serde_json::to_value(value)? {
        serde_json::Value::String(name) => Ok(Value::Text(name)),
        other => Err(AppError::storage(format!("Expected a plain enum value, got {other}"))),
    }
}

/// Reads columns left to right, in the order of the table's `cols`.
pub(super) struct Cur<'r, 's> {
    row: &'r Row<'s>,
    at: usize,
}
impl<'r, 's> Cur<'r, 's> {
    pub(super) fn new(row: &'r Row<'s>) -> Self {
        Self { row, at: 0 }
    }
    pub(super) fn get<T: FromSql>(&mut self) -> rusqlite::Result<T> {
        let value = self.row.get(self.at)?;
        self.at += 1;
        Ok(value)
    }
    /// A text that is only looked at.
    pub(super) fn text(&mut self) -> rusqlite::Result<&'r str> {
        let at = self.at;
        self.at += 1;
        self.row
            .get_ref(at)?
            .as_str()
            .map_err(|e| rusqlite::Error::FromSqlConversionFailure(at, Type::Text, Box::new(e)))
    }
    pub(super) fn big(&mut self) -> rusqlite::Result<u64> {
        Ok(self.get::<i64>()? as u64)
    }
    pub(super) fn opt_big(&mut self) -> rusqlite::Result<Option<u64>> {
        Ok(self.get::<Option<i64>>()?.map(|value| value as u64))
    }
    pub(super) fn json<T: DeserializeOwned>(&mut self) -> rusqlite::Result<T> {
        let at = self.at;
        let text: String = self.get()?;
        serde_json::from_str(&text)
            .map_err(|e| rusqlite::Error::FromSqlConversionFailure(at, Type::Text, Box::new(e)))
    }
    pub(super) fn name<T: DeserializeOwned>(&mut self) -> rusqlite::Result<T> {
        let at = self.at;
        let text: String = self.get()?;
        serde_json::from_value(serde_json::Value::String(text))
            .map_err(|e| rusqlite::Error::FromSqlConversionFailure(at, Type::Text, Box::new(e)))
    }
}

// ---------------------------------------------------------------------------
// Rows: one `*_row` (write) and one `*_from` (read) per record kind
// ---------------------------------------------------------------------------

fn account_row(account: &Account) -> AppResult<Vec<Value>> {
    let Account {
        provider_id, search_index, id, name: account_name, email, color, kind, imap_host,
        imap_port, smtp_host, smtp_port, username, password: _, oauth_client_id, signature,
        last_signature, archive_folder, trash_folder, last_sync, fetch_count, storage_policy,
        offline_sync_complete, offline_sync_error, history, aliases, signature_after_quote, remote,
    } = account;
    Ok(vec![
        int(*id),
        text(provider_id),
        json(search_index)?,
        text(account_name),
        text(email),
        json(color)?,
        name(kind)?,
        text(imap_host),
        int(*imap_port),
        text(smtp_host),
        int(*smtp_port),
        text(username),
        text(oauth_client_id),
        json(signature)?,
        opt_big(*last_signature),
        text(archive_folder),
        text(trash_folder),
        opt_int(*last_sync),
        int(*fetch_count),
        json(storage_policy)?,
        int(*offline_sync_complete),
        opt_text(offline_sync_error),
        json(history)?,
        json(aliases)?,
        int(*signature_after_quote),
        json(remote)?,
    ])
}
fn account_from(c: &mut Cur) -> rusqlite::Result<Account> {
    Ok(Account {
        id: c.get()?,
        provider_id: c.get()?,
        search_index: c.json()?,
        name: c.get()?,
        email: c.get()?,
        color: c.json()?,
        kind: c.name()?,
        imap_host: c.get()?,
        imap_port: c.get()?,
        smtp_host: c.get()?,
        smtp_port: c.get()?,
        username: c.get()?,
        password: String::new(),
        oauth_client_id: c.get()?,
        signature: c.json()?,
        last_signature: c.opt_big()?,
        archive_folder: c.get()?,
        trash_folder: c.get()?,
        last_sync: c.get()?,
        fetch_count: c.get()?,
        storage_policy: c.json()?,
        offline_sync_complete: c.get()?,
        offline_sync_error: c.get()?,
        history: c.json()?,
        aliases: c.json()?,
        signature_after_quote: c.get()?,
        remote: c.json()?,
    })
}

/// Scalar columns of an email. Labels, remote locations, attachments and the page live in
/// their own tables; the reader-only HTML is deliberately not stored.
fn email_row(email: &Email) -> AppResult<Vec<Value>> {
    let Email {
        search_index, id, account_id, folder, thread_id, message_id, local_sent, remote_deleted,
        outgoing_fingerprint, uid, remote_folder, remote_uid_validity, remote_content_hash,
        remote_global_id, remote_locations: _, from_name, from_addr, to, cc, subject, body,
        body_html: _, remote_only, storage_evicted, date, date_missing, received_at: _, read, starred, pinned,
        done, muted, set_aside, replied, priority_thread, category, labels: _, snoozed_until,
        reminder_at, due, assigned_to, attachments: _, attachments_unknown: _, page: _, classified, returned_at, bulk,
        auto_submitted, calendar, in_reply_to, reply_to_addresses, pec, references, remote_thread,
        remote_labels, remote_generation,
    } = email;
    Ok(vec![
        big(*id),
        int(*account_id),
        text(folder),
        text(thread_id),
        text(message_id),
        int(*local_sent),
        int(*remote_deleted),
        text(outgoing_fingerprint),
        opt_int(*uid),
        opt_text(remote_folder),
        opt_int(*remote_uid_validity),
        text(remote_content_hash),
        opt_big(*remote_global_id),
        text(from_name),
        text(from_addr),
        json(to)?,
        json(cc)?,
        text(subject),
        text(body),
        int(*remote_only),
        int(*storage_evicted),
        int(*date),
        int(*date_missing),
        int(*read),
        int(*starred),
        int(*pinned),
        int(*done),
        int(*muted),
        int(*set_aside),
        int(*replied),
        int(*priority_thread),
        name(category)?,
        opt_int(*snoozed_until),
        opt_int(*reminder_at),
        opt_int(*due),
        opt_text(assigned_to),
        int(*classified),
        opt_int(*returned_at),
        int(*bulk),
        int(*auto_submitted),
        int(*calendar),
        json(search_index)?,
        text(in_reply_to),
        json(reply_to_addresses)?,
        json(pec)?,
        json(references)?,
        text(remote_thread),
        json(remote_labels)?,
        int(*remote_generation),
    ])
}
pub(super) fn email_from(c: &mut Cur) -> rusqlite::Result<Email> {
    Ok(Email {
        id: c.big()?,
        account_id: c.get()?,
        folder: c.get()?,
        thread_id: c.get()?,
        message_id: c.get()?,
        local_sent: c.get()?,
        remote_deleted: c.get()?,
        outgoing_fingerprint: c.get()?,
        uid: c.get()?,
        remote_folder: c.get()?,
        remote_uid_validity: c.get()?,
        remote_content_hash: c.get()?,
        remote_global_id: c.opt_big()?,
        remote_locations: Vec::new(),
        from_name: c.get()?,
        from_addr: c.get()?,
        to: c.json()?,
        cc: c.json()?,
        subject: c.get()?,
        body: c.get()?,
        body_html: String::new(),
        remote_only: c.get()?,
        storage_evicted: c.get()?,
        date: c.get()?,
        date_missing: c.get()?,
        // Only for the sync that downloaded it (`Email::received_at`): never stored.
        received_at: None,
        read: c.get()?,
        starred: c.get()?,
        pinned: c.get()?,
        done: c.get()?,
        muted: c.get()?,
        set_aside: c.get()?,
        replied: c.get()?,
        priority_thread: c.get()?,
        category: c.name()?,
        labels: Vec::new(),
        snoozed_until: c.get()?,
        reminder_at: c.get()?,
        due: c.get()?,
        assigned_to: c.get()?,
        attachments: Vec::new(),
        classified: c.get()?,
        returned_at: c.get()?,
        bulk: c.get()?,
        auto_submitted: c.get()?,
        calendar: c.get()?,
        search_index: c.json()?,
        in_reply_to: c.get()?,
        reply_to_addresses: c.json()?,
        pec: c.json()?,
        references: c.json()?,
        remote_thread: c.get()?,
        remote_labels: c.json()?,
        remote_generation: c.get()?,
        attachments_unknown: c.get()?,
        page: None,
    })
}

fn attachment_row(attachment: &Attachment) -> Vec<Value> {
    let Attachment { id, name, size, mime, path, inline_text } = attachment;
    vec![big(*id), text(name), big(*size), text(mime), opt_text(path), opt_text(inline_text)]
}

fn draft_row(draft: &Draft) -> AppResult<Vec<Value>> {
    let Draft {
        id, account_id, to, cc, bcc, request_id, remote_id, remote_revision, cloud_content_hash,
        cloud_sync_key, cloud_sync_pending, subject, body, reply_to, send_at, attachments,
        updated, format, signature_id, quote, from_alias, signature_after_quote,
    } = draft;
    Ok(vec![
        big(*id),
        int(*account_id),
        text(to),
        text(cc),
        text(bcc),
        text(request_id),
        opt_text(remote_id),
        opt_text(remote_revision),
        text(cloud_content_hash),
        text(cloud_sync_key),
        int(*cloud_sync_pending),
        text(subject),
        text(body),
        opt_big(*reply_to),
        opt_int(*send_at),
        json(attachments)?,
        int(*updated),
        name(format)?,
        opt_big(*signature_id),
        text(quote),
        opt_text(from_alias),
        int(*signature_after_quote),
    ])
}
fn draft_from(c: &mut Cur) -> rusqlite::Result<Draft> {
    Ok(Draft {
        id: c.big()?,
        account_id: c.get()?,
        to: c.get()?,
        cc: c.get()?,
        bcc: c.get()?,
        request_id: c.get()?,
        remote_id: c.get()?,
        remote_revision: c.get()?,
        cloud_content_hash: c.get()?,
        cloud_sync_key: c.get()?,
        cloud_sync_pending: c.get()?,
        subject: c.get()?,
        body: c.get()?,
        reply_to: c.opt_big()?,
        send_at: c.get()?,
        attachments: c.json()?,
        updated: c.get()?,
        format: c.name()?,
        signature_id: c.opt_big()?,
        quote: c.get()?,
        from_alias: c.get()?,
        signature_after_quote: c.get()?,
    })
}

fn delivery_row(delivery: &Delivery) -> AppResult<Vec<Value>> {
    let Delivery {
        id, key, request_hash, draft, plain, html, sender_name, attachment_bytes, status,
        created_at, updated_at, send_at, requested_send_at, error, owner_pid,
        requires_mcp_send, source_profile, receipt_message_id, attempt,
    } = delivery;
    Ok(vec![
        big(*id),
        text(key),
        text(request_hash),
        json(draft)?,
        text(plain),
        opt_text(html),
        text(sender_name),
        big(*attachment_bytes),
        name(status)?,
        int(*created_at),
        int(*updated_at),
        int(*send_at),
        opt_int(*requested_send_at),
        opt_text(error),
        opt_int(*owner_pid),
        int(*requires_mcp_send),
        opt_text(source_profile),
        opt_text(receipt_message_id),
        json(attempt)?,
    ])
}
fn delivery_from(c: &mut Cur) -> rusqlite::Result<Delivery> {
    Ok(Delivery {
        id: c.big()?,
        key: c.get()?,
        request_hash: c.get()?,
        draft: c.json()?,
        plain: c.get()?,
        html: c.get()?,
        sender_name: c.get()?,
        attachment_bytes: c.big()?,
        status: c.name()?,
        created_at: c.get()?,
        updated_at: c.get()?,
        send_at: c.get()?,
        requested_send_at: c.get()?,
        error: c.get()?,
        owner_pid: c.get()?,
        requires_mcp_send: c.get()?,
        source_profile: c.get()?,
        receipt_message_id: c.get()?,
        attempt: c.json()?,
    })
}

fn undo_row(action: &UndoAction) -> AppResult<Vec<Value>> {
    let UndoAction { id, operation, subject, created_at_ms, expires_at_ms, status, error, retry_at_ms, attempts } = action;
    Ok(vec![
        big(*id),
        json(operation)?,
        text(subject),
        int(*created_at_ms),
        int(*expires_at_ms),
        name(status)?,
        opt_text(error),
        opt_int(*retry_at_ms),
        int(*attempts),
    ])
}
fn undo_from(c: &mut Cur) -> rusqlite::Result<UndoAction> {
    Ok(UndoAction {
        id: c.big()?,
        operation: c.json()?,
        subject: c.get()?,
        created_at_ms: c.get()?,
        expires_at_ms: c.get()?,
        status: c.name()?,
        error: c.get()?,
        retry_at_ms: c.get()?,
        attempts: c.get()?,
    })
}

fn event_row(event: &Event) -> AppResult<Vec<Value>> {
    let Event {
        id, title, start, end, location, attendees, meeting_link, conference, rsvp, notes, color,
    } = event;
    Ok(vec![
        big(*id),
        text(title),
        int(*start),
        int(*end),
        text(location),
        json(attendees)?,
        opt_text(meeting_link),
        text(conference),
        name(rsvp)?,
        text(notes),
        json(color)?,
    ])
}
fn event_from(c: &mut Cur) -> rusqlite::Result<Event> {
    Ok(Event {
        id: c.big()?,
        title: c.get()?,
        start: c.get()?,
        end: c.get()?,
        location: c.get()?,
        attendees: c.json()?,
        meeting_link: c.get()?,
        conference: c.get()?,
        rsvp: c.name()?,
        notes: c.get()?,
        color: c.json()?,
    })
}

fn meeting_row(meeting: &Meeting) -> AppResult<Vec<Value>> {
    let Meeting {
        id, title, date, duration_secs, audio_path, transcript, notes, summary, key_points,
        action_items, event_id,
    } = meeting;
    Ok(vec![
        big(*id),
        text(title),
        int(*date),
        big(*duration_secs),
        opt_text(audio_path),
        text(transcript),
        text(notes),
        text(summary),
        json(key_points)?,
        json(action_items)?,
        opt_big(*event_id),
    ])
}
fn meeting_from(c: &mut Cur) -> rusqlite::Result<Meeting> {
    Ok(Meeting {
        id: c.big()?,
        title: c.get()?,
        date: c.get()?,
        duration_secs: c.big()?,
        audio_path: c.get()?,
        transcript: c.get()?,
        notes: c.get()?,
        summary: c.get()?,
        key_points: c.json()?,
        action_items: c.json()?,
        event_id: c.opt_big()?,
    })
}

fn signature_row(signature: &Signature) -> Vec<Value> {
    let Signature { id, name, body, modified, html } = signature;
    vec![big(*id), text(name), text(body), int(*modified), int(*html)]
}
fn signature_from(c: &mut Cur) -> rusqlite::Result<Signature> {
    Ok(Signature {
        id: c.big()?,
        name: c.get()?,
        body: c.get()?,
        modified: c.get()?,
        html: c.get()?,
    })
}

// ---------------------------------------------------------------------------
// Reading
// ---------------------------------------------------------------------------

fn select<T>(
    connection: &Connection,
    table: &Table,
    read: fn(&mut Cur) -> rusqlite::Result<T>,
) -> AppResult<Vec<T>> {
    let mut statement = connection.prepare_cached(table.select()).map_err(db)?;
    let rows = statement
        .query_map([], |row| read(&mut Cur::new(row)))
        .map_err(db)?;
    rows.collect::<Result<Vec<_>, _>>().map_err(db)
}

/// Keep the name and identity of a future search, but never run a partial interpretation of it.
fn read_searches(document: &str) -> AppResult<Vec<SavedSearch>> {
    let rows: Vec<serde_json::Value> = serde_json::from_str(document)?;
    rows.into_iter().map(|row| {
        if let Ok(search) = SavedSearch::deserialize(&row) {
            return Ok(search);
        }
        let id = row["id"].as_u64().ok_or_else(|| AppError::storage("Saved search has no identity"))?;
        Ok(SavedSearch {
            id,
            revision: row["revision"].as_u64().unwrap_or_default(),
            name: row["name"].as_str().unwrap_or_default().into(),
            grammar: u32::MAX,
            ..Default::default()
        })
    }).collect()
}

fn write_searches(connection: &Connection, before: &[SavedSearch], searches: &[SavedSearch]) -> AppResult<()> {
    let mut rows = searches.iter().map(serde_json::to_value).collect::<Result<Vec<_>, _>>()?;
    if before.iter().any(|search| search.grammar > GRAMMAR) {
        let document = meta(connection, SAVED_SEARCHES)?.ok_or_else(|| AppError::storage("Saved searches are missing"))?;
        let originals: Vec<serde_json::Value> = serde_json::from_str(&document)?;
        let mut future: HashMap<_, _> = before.iter().zip(originals)
            .filter(|(old, _)| old.grammar > GRAMMAR).map(|(old, row)| (old.id, (old, row))).collect();
        for (search, row) in searches.iter().zip(&mut rows) {
            if let Some((old, original)) = future.remove(&search.id) {
                if search != old {
                    return Err(AppError::validation(crate::domain::saved_search::NEWER));
                }
                *row = original;
            }
        }
    }
    put_meta(connection, SAVED_SEARCHES, &serde_json::to_string(&rows)?)
}

/// Everything but the messages, as it is on disk.
fn read_rest(connection: &Connection) -> AppResult<Store> {
    let meta: HashMap<String, String> = {
        let mut statement = connection.prepare_cached("SELECT name, value FROM meta").map_err(db)?;
        statement
            .query_map([], |row| Ok((row.get(0)?, row.get(1)?)))
            .map_err(db)?
            .collect::<Result<_, _>>()
            .map_err(db)?
    };
    let flag = |key: &str| meta.get(key).is_some_and(|value| value == "1");
    let next_id = match meta.get("next_id") {
        Some(value) => value
            .parse()
            .map_err(|_| AppError::storage("Mail database has an unreadable id counter"))?,
        None => 0,
    };
    let settings: Option<String> = connection
        .query_row("SELECT json FROM settings WHERE id = 1", [], |row| row.get(0))
        .optional()
        .map_err(db)?;
    let settings = match settings {
        Some(document) => serde_json::from_str::<Settings>(&document)
            .map_err(|e| AppError::storage(format!("Mail settings cannot be read: {e}")))?,
        None => Settings::default(),
    };
    let saved_searches = match meta.get(SAVED_SEARCHES) {
        Some(document) => read_searches(document)?,
        None => Vec::new(),
    };
    let rules = serde_json::from_str(meta.get(RULES).map_or("[]", String::as_str));
    let (rules, rule_decisions, rules_unavailable) = match (rules, rule_store::read(connection)?) {
        (Ok(rules), Some(decisions)) => (rules, decisions, false),
        _ => (Vec::new(), Vec::new(), true),
    };
    // An orphaned queue entry would otherwise be carried out as a manual action. Leave it on disk.
    let undo_actions = if rules_unavailable {
        let sql = format!("SELECT {} FROM undo_actions WHERE id NOT IN
            (SELECT undo_id FROM rule_decisions WHERE undo_id IS NOT NULL) ORDER BY seq", UNDO_ACTIONS.cols.join(", "));
        let mut statement = connection.prepare_cached(&sql).map_err(db)?;
        statement.query_map([], |row| undo_from(&mut Cur::new(row))).map_err(db)?
            .collect::<Result<Vec<_>, _>>().map_err(db)?
    } else {
        select(connection, &UNDO_ACTIONS, undo_from)?
    };

    let cache_removals = {
        let mut statement = connection
            .prepare_cached("SELECT path FROM cache_removals ORDER BY position")
            .map_err(db)?;
        statement
            .query_map([], |row| row.get(0))
            .map_err(db)?
            .collect::<Result<_, _>>()
            .map_err(db)?
    };

    Ok(Store {
        outbox: select(connection, &OUTBOX, delivery_from)?,
        cache_removals,
        storage_maintenance_pending: flag("storage_maintenance_pending"),
        storage_index_rebuild_required: flag("storage_index_rebuild_required"),
        undo_actions,
        accounts: select(connection, &ACCOUNTS, account_from)?,
        emails: Emails::new(),
        drafts: select(connection, &DRAFTS, draft_from)?,
        events: select(connection, &EVENTS, event_from)?,
        meetings: select(connection, &MEETINGS, meeting_from)?,
        settings,
        next_id,
        signatures: select(connection, &SIGNATURES, signature_from)?,
        saved_searches,
        rules,
        rule_decisions,
        rules_unavailable,
    })
}

// ---------------------------------------------------------------------------
// Writing: diff by id
// ---------------------------------------------------------------------------

/// Brings one table from `old` (what the transaction read) to `new`. Writes the
/// rows that changed, deletes those that disappeared, and returns the ids whose
/// row was inserted from scratch, so that dependent child rows are rewritten too.
/// Writes the difference of one table and reports the ids it inserted or
/// re-sequenced (`fresh`). `touched` additionally collects every id whose row
/// changed shape — inserted, updated, re-sequenced or deleted — for the
/// cross-process change feed (Task 4.3).
fn sync<T>(
    connection: &Connection,
    table: &Table,
    old: &[T],
    new: &[T],
    key: impl Fn(&T) -> i64,
    row: impl Fn(&T) -> AppResult<Vec<Value>>,
    touched: &mut HashSet<i64>,
) -> AppResult<HashSet<i64>> {
    let new_ids: Vec<i64> = new.iter().map(&key).collect();
    let mut present = HashSet::with_capacity(new_ids.len());
    for id in &new_ids {
        if !present.insert(*id) {
            return Err(AppError::storage(format!(
                "Mail database: two {} share the id {}",
                table.name, *id as u64
            )));
        }
    }
    let old_ids: Vec<i64> = old.iter().map(&key).collect();
    // The surviving old records must stay a prefix of the new order; from the first
    // difference on (a move, or an insert before existing records) every record is
    // re-inserted so `seq`, and with it the vector order, is rebuilt.
    let kept: Vec<i64> = old_ids.iter().copied().filter(|id| present.contains(id)).collect();
    let matching = kept.iter().zip(&new_ids).take_while(|(a, b)| a == b).count();
    let resequence_from = if matching == kept.len() { new_ids.len() } else { matching };
    let previous: HashMap<i64, &T> = old.iter().map(|record| (key(record), record)).collect();

    let mut delete = connection.prepare_cached(table.delete()).map_err(db)?;
    for id in old_ids.iter().filter(|id| !present.contains(id)) {
        delete.execute([id]).map_err(db)?;
        touched.insert(*id);
    }
    let mut fresh = HashSet::new();
    let mut upsert = connection.prepare_cached(table.upsert()).map_err(db)?;
    for (index, record) in new.iter().enumerate() {
        let id = new_ids[index];
        let values = row(record)?;
        debug_assert_eq!(values.len(), table.cols.len(), "{} row shape", table.name);
        match previous.get(&id) {
            None => {
                fresh.insert(id);
            }
            Some(_) if index >= resequence_from => {
                delete.execute([id]).map_err(db)?;
                fresh.insert(id);
            }
            Some(existing) => {
                if row(existing)? == values {
                    continue;
                }
            }
        }
        touched.insert(id);
        upsert.execute(params_from_iter(values.iter())).map_err(db)?;
    }
    Ok(fresh)
}

/// The `emails` table difference: deletes the vanished rows, upserts the new and changed ones, when
/// their disk row differs. Returns the written emails with their previous version, `None` for those
/// (re)inserted from scratch, whose child rows must be written whole. Keeps `seq` like `sync`.
fn sync_emails<'a>(
    connection: &Connection,
    changes: &'a Changes,
    root: Option<&Path>,
    touched: &mut HashSet<i64>,
) -> AppResult<Vec<(&'a Email, Option<&'a Email>)>> {
    let Changes { before, after, diff } = changes;
    let mut delete = connection.prepare_cached(EMAILS.delete()).map_err(db)?;
    for index in &diff.removed {
        let id = before[*index].id as i64;
        delete.execute([id]).map_err(db)?;
        touched.insert(id);
    }
    let mut records: Vec<(&Email, Option<&Email>)> =
        diff.changed.iter().map(|(new, old)| (&after[*new], old.map(|old| &before[old]))).collect();
    if !diff.order_kept {
        // `changes` holds the whole list.
        let mut present = HashSet::with_capacity(after.len());
        if let Some(email) = after.iter().find(|email| !present.insert(email.id)) {
            return Err(AppError::storage(format!("Mail database: two emails share the id {}", email.id)));
        }
        // The surviving old records must stay a prefix of the new order (`seq`): from the first
        // difference on, every record is inserted again.
        let kept = before.iter().filter(|email| present.contains(&email.id));
        let matching = kept.clone().zip(after).take_while(|(old, new)| old.id == new.id).count();
        if matching < kept.count() {
            for email in after.iter().skip(matching) {
                delete.execute([email.id as i64]).map_err(db)?;
            }
            records = diff
                .changed
                .iter()
                .filter(|(new, _)| *new < matching)
                .map(|(new, old)| (&after[*new], old.map(|old| &before[old])))
                .chain(after.iter().skip(matching).map(|email| (email, None)))
                .collect();
        }
    }
    let mut upsert = connection.prepare_cached(EMAILS.upsert()).map_err(db)?;
    for (record, previous) in &records {
        let values = email_row(&portable_email(record, root)?)?;
        if let Some(old) = previous {
            // Same disk row (only its labels or its files differ).
            if email_row(&portable_email(old, root)?)? == values {
                continue;
            }
        }
        touched.insert(record.id as i64);
        upsert.execute(params_from_iter(values.iter())).map_err(db)?;
    }
    Ok(records)
}

/// Returns whether a child row was written: the message's own row may be the same.
fn write_children(
    connection: &Connection,
    id: i64,
    previous: Option<&Email>,
    email: &Email,
) -> AppResult<bool> {
    let existing = previous.is_some();
    let mut written = false;
    if previous.is_some_and(|old| old.attachments_unknown) != email.attachments_unknown {
        let sql = if email.attachments_unknown {
            "INSERT INTO missing_file_lists (email_id) VALUES (?1)"
        } else {
            "DELETE FROM missing_file_lists WHERE email_id = ?1"
        };
        connection.prepare_cached(sql).and_then(|mut s| s.execute([id])).map_err(db)?;
        written = true;
    }
    if previous.is_none_or(|old| old.labels != email.labels) {
        written = true;
        if existing {
            connection
                .prepare_cached("DELETE FROM email_labels WHERE email_id = ?1")
                .and_then(|mut s| s.execute([id]))
                .map_err(db)?;
        }
        let mut insert = connection
            .prepare_cached("INSERT INTO email_labels (email_id, position, label) VALUES (?1, ?2, ?3)")
            .map_err(db)?;
        for (position, label) in email.labels.iter().enumerate() {
            insert.execute((id, position as i64, label)).map_err(db)?;
        }
    }
    if previous.is_none_or(|old| old.remote_locations != email.remote_locations) {
        written = true;
        if existing {
            connection
                .prepare_cached("DELETE FROM remote_locations WHERE email_id = ?1")
                .and_then(|mut s| s.execute([id]))
                .map_err(db)?;
        }
        let mut insert = connection
            .prepare_cached("INSERT INTO remote_locations (email_id, position, folder, uid, uid_validity) VALUES (?1, ?2, ?3, ?4, ?5)")
            .map_err(db)?;
        for (position, location) in email.remote_locations.iter().enumerate() {
            let RemoteLocation { folder, uid, uid_validity } = location;
            insert
                .execute((id, position as i64, folder, uid, uid_validity))
                .map_err(db)?;
        }
    }
    let rows = |email: &Email| email.page.iter().chain(&email.attachments).map(attachment_row).collect::<Vec<_>>();
    if previous.is_none_or(|old| old.page.is_some() != email.page.is_some() || rows(old) != rows(email)) {
        written = true;
        if existing {
            connection
                .prepare_cached("DELETE FROM attachments WHERE email_id = ?1")
                .and_then(|mut s| s.execute([id]))
                .map_err(db)?;
        }
        let mut insert = connection
            .prepare_cached("INSERT INTO attachments (email_id, position, id, name, size, mime, path, inline_text) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)")
            .map_err(db)?;
        // The files count from 0, and the page is before them.
        for (position, values) in (-i64::from(email.page.is_some())..).zip(rows(email)) {
            insert
                .execute(params_from_iter([int(id), int(position)].iter().chain(values.iter())))
                .map_err(db)?;
        }
    }
    Ok(written)
}

pub(super) fn meta(connection: &Connection, name: &str) -> AppResult<Option<String>> {
    connection
        .prepare_cached("SELECT value FROM meta WHERE name = ?1")
        .and_then(|mut statement| statement.query_row([name], |row| row.get(0)).optional())
        .map_err(db)
}

pub(super) fn put_meta(connection: &Connection, name: &str, value: &str) -> AppResult<()> {
    connection
        .prepare_cached(
            "INSERT INTO meta (name, value) VALUES (?1, ?2) \
             ON CONFLICT (name) DO UPDATE SET value = excluded.value",
        )
        .and_then(|mut s| s.execute((name, value)))
        .map_err(db)?;
    Ok(())
}

/// Disk form of one email: portable file references, no reader-only HTML.
fn portable_email(email: &Email, root: Option<&Path>) -> AppResult<Email> {
    let mut email = email.clone();
    email.body_html.clear();
    if let Some(root) = root {
        let mut single = Store { emails: vec![email].into(), ..Default::default() };
        super::portable_files::persist_store_paths(&mut single, root)?;
        email = single.emails.pop().unwrap_or_default();
    }
    Ok(email)
}

/// Disk form of everything but the emails (cheap: no emails are copied).
fn portable_rest(store: &Store, root: Option<&Path>) -> AppResult<Store> {
    let mut rest = without_emails(store);
    if let Some(root) = root {
        super::portable_files::persist_store_paths(&mut rest, root)?;
    }
    Ok(rest)
}

/// Writes the difference between the committed store this transaction started from and `new_store`:
/// the messages that `changes` lists, and the small tables, whose disk form was `old`.
/// Every write moves the store generation that snapshots are keyed by.
/// Returns the disk form of the small tables it wrote, the next base.
fn write_store(
    connection: &Connection,
    old: &Store,
    new_store: &Store,
    changes: &Changes,
    root: Option<&Path>,
) -> AppResult<Written> {
    let changes_before = connection.total_changes();
    let new_rest = portable_rest(new_store, root)?;
    let new = &new_rest;
    // Exhaustive: a new `Store` field must be given a home here.
    let Store {
        outbox, cache_removals, storage_maintenance_pending, storage_index_rebuild_required,
        undo_actions, accounts, emails: _, drafts, events, meetings, settings, next_id, signatures,
        saved_searches, rules, rule_decisions, rules_unavailable: _,
    } = new;
    if old.rules_unavailable {
        rule_store::protect(connection, old, new)?;
    }

    // The per-table write sets double as the cross-process change feed's
    // payload (Task 4.3): what this transaction touched is what the other
    // process's poller must announce.
    let mut email_rows: HashSet<i64> = HashSet::new();
    let mut account_rows: HashSet<i64> = HashSet::new();
    let mut draft_rows: HashSet<i64> = HashSet::new();
    let mut outbox_rows: HashSet<i64> = HashSet::new();
    let mut undo_rows: HashSet<i64> = HashSet::new();

    // Emails first: deleting one cascades to its child rows.
    let changed = sync_emails(connection, changes, root, &mut email_rows)?;
    let deleted: Vec<&Email> = changes.diff.removed.iter().map(|index| &changes.before[*index]).collect();
    for (email, before) in &changed {
        let before = before.map(|old| portable_email(old, root)).transpose()?;
        // A label, a location or a file is a change of its message, also when its own row is the same.
        if write_children(connection, email.id as i64, before.as_ref(), &portable_email(email, root)?)? {
            email_rows.insert(email.id as i64);
        }
    }

    sync(connection, &ACCOUNTS, &old.accounts, accounts, |a| i64::from(a.id), account_row, &mut account_rows)?;
    sync(connection, &DRAFTS, &old.drafts, drafts, |d| d.id as i64, draft_row, &mut draft_rows)?;
    sync(connection, &OUTBOX, &old.outbox, outbox, |d| d.id as i64, delivery_row, &mut outbox_rows)?;
    sync(connection, &UNDO_ACTIONS, &old.undo_actions, undo_actions, |a| a.id as i64, undo_row, &mut undo_rows)?;
    // Meetings, calendar events and signatures refresh through their own
    // surfaces; the feed carries only what the poller can announce as typed
    // mail events or what can move a scheduler deadline.
    sync(connection, &EVENTS, &old.events, events, |e| e.id as i64, event_row, &mut HashSet::new())?;
    sync(connection, &MEETINGS, &old.meetings, meetings, |m| m.id as i64, meeting_row, &mut HashSet::new())?;
    sync(connection, &SIGNATURES, &old.signatures, signatures, |s| s.id as i64, |s| Ok(signature_row(s)), &mut HashSet::new())?;

    let document = serde_json::to_string(settings)?;
    if document != serde_json::to_string(&old.settings)? {
        connection
            .prepare_cached(
                "INSERT INTO settings (id, json) VALUES (1, ?1) \
                 ON CONFLICT (id) DO UPDATE SET json = excluded.json",
            )
            .and_then(|mut s| s.execute([&document]))
            .map_err(db)?;
    }
    if *saved_searches != old.saved_searches {
        write_searches(connection, &old.saved_searches, saved_searches)?;
    }
    if *rules != old.rules {
        put_meta(connection, RULES, &serde_json::to_string(rules)?)?;
    }
    rule_store::write(connection, &old.rule_decisions, rule_decisions)?;
    if *next_id != old.next_id {
        put_meta(connection, "next_id", &next_id.to_string())?;
    }
    for (key, value, was) in [
        (
            "storage_maintenance_pending",
            *storage_maintenance_pending,
            old.storage_maintenance_pending,
        ),
        (
            "storage_index_rebuild_required",
            *storage_index_rebuild_required,
            old.storage_index_rebuild_required,
        ),
    ] {
        if value != was {
            put_meta(connection, key, if value { "1" } else { "0" })?;
        }
    }
    if *cache_removals != old.cache_removals {
        connection.execute("DELETE FROM cache_removals", []).map_err(db)?;
        let mut insert = connection
            .prepare_cached("INSERT INTO cache_removals (position, path) VALUES (?1, ?2)")
            .map_err(db)?;
        for (position, path) in cache_removals.iter().enumerate() {
            insert.execute((position as i64, path)).map_err(db)?;
        }
    }

    // Cross-process change feed (Task 4.3, EX-005 / decision D-crossproc):
    // appended inside the same IMMEDIATE transaction, so a poller can never
    // see a feed row without the data it announces. `pid` is the writing
    // process: the desktop poller skips its own rows, whose writers already
    // emitted the events themselves.
    let pid = std::process::id();
    let created_ms = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|elapsed| elapsed.as_millis() as i64)
        .unwrap_or(0);
    // Only a transaction that wrote something moves the generation.
    let moved = connection.total_changes() != changes_before;
    if moved {
        let generation = generation(connection)?;
        put_meta(connection, "generation", &(generation + 1).to_string())?;
    }
    if !email_rows.is_empty() {
        // One row per account with the ids it touched; a deleted email takes
        // its account from `old` (the UI drops rows that read_rows omits).
        let mut per_account: HashMap<u32, Vec<u64>> = HashMap::new();
        let moved = changed.iter().flat_map(|(new, old)| std::iter::once(*new).chain(*old));
        for email in moved.chain(deleted.iter().copied()) {
            if email_rows.contains(&(email.id as i64)) {
                per_account
                    .entry(email.account_id)
                    .or_default()
                    .push(email.id);
            }
        }
        for (account_id, mut ids) in per_account {
            ids.sort_unstable();
            ids.dedup();
            append_feed(connection, "email-changed", Some(account_id), &ids, pid, created_ms)?;
        }
    }
    let sorted = |rows: &HashSet<i64>| -> Vec<u64> {
        let mut ids: Vec<u64> = rows.iter().map(|id| *id as u64).collect();
        ids.sort_unstable();
        ids
    };
    append_feed(connection, "accounts-changed", None, &sorted(&account_rows), pid, created_ms)?;
    append_feed(connection, "drafts-changed", None, &sorted(&draft_rows), pid, created_ms)?;
    append_feed(connection, "outbox-changed", None, &sorted(&outbox_rows), pid, created_ms)?;
    append_feed(connection, "undo-changed", None, &sorted(&undo_rows), pid, created_ms)?;
    // `changes` lists only messages that differ, or that were inserted again.
    let elsewhere = changed.iter().filter_map(|(new, old)| old.filter(|old| old.account_id != new.account_id));
    glance_store::follow(connection, deleted.iter().copied().chain(elsewhere), changed.iter().map(|(email, _)| *email))?;
    if !email_rows.is_empty() && conversation_store::installed(connection)? {
        // Messages put in a new order are written again without a previous version: they are the same.
        let known: HashMap<u64, &Email> =
            if changes.diff.order_kept { HashMap::new() } else { changes.before.iter().map(|email| (email.id, email)).collect() };
        let written = changed.iter().map(|(email, before)| (before.or_else(|| known.get(&email.id).copied()), Some(*email)));
        let touched = conversation_store::touch(written.chain(deleted.iter().map(|email| (Some(*email), None))));
        conversation_store::follow(connection, touched, created_ms / 1000)?;
    }
    Ok(Written { rest: new_rest, moved })
}

/// What `write_store` committed: the small tables' disk form and whether the
/// store generation moved (it does only when a row changed).
struct Written {
    rest: Store,
    moved: bool,
}

/// One change-feed row. An empty id list announces nothing (INV-004) and is
/// skipped; called inside the writing transaction only.
fn append_feed(
    connection: &Connection,
    kind: &str,
    account_id: Option<u32>,
    ids: &[u64],
    pid: u32,
    created_ms: i64,
) -> AppResult<()> {
    if ids.is_empty() {
        return Ok(());
    }
    let document = serde_json::to_string(ids)?;
    connection
        .prepare_cached(
            "INSERT INTO change_feed (kind, account_id, ids, pid, created_ms) \
             VALUES (?1, ?2, ?3, ?4, ?5)",
        )
        .and_then(|mut statement| {
            statement.execute((
                kind,
                account_id.map(i64::from),
                &document,
                i64::from(pid),
                created_ms,
            ))
        })
        .map_err(db)?;
    Ok(())
}
