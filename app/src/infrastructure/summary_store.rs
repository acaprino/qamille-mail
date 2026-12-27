//! The summaries of the conversations and the queue of those to write: one database per account,
//! `conversation-summaries/<account>.sqlite`. Everything here can be written again from the mail, so a
//! database that cannot be read is deleted. Turning the summaries off deletes it too.
//!
//! `context_sources` says which messages each summary was written from, with what they said then.
use crate::application::{
    AppError, AppResult,
    ports::{SummaryJob, SummaryProgress, SummaryStore},
};
use crate::domain::{
    embedding::{Metric, VectorSpace},
    summary::{self, Source, Summary},
};
use rusqlite::{Connection, OpenFlags, OptionalExtension, Row, TransactionBehavior, params};
use std::collections::HashSet;
use std::path::{Path, PathBuf};

const SCHEMA: i64 = 1;
const TABLES: &str = "
CREATE TABLE summaries(id INTEGER PRIMARY KEY, revision TEXT NOT NULL UNIQUE, generator TEXT NOT NULL, lines TEXT NOT NULL,
    date INTEGER NOT NULL, written_at INTEGER NOT NULL, space TEXT, dimensions INTEGER, metric TEXT, vector BLOB);
CREATE TABLE context_sources(summary INTEGER NOT NULL REFERENCES summaries(id) ON DELETE CASCADE, place INTEGER NOT NULL,
    email INTEGER NOT NULL, revision TEXT NOT NULL, PRIMARY KEY(summary, place)) WITHOUT ROWID;
CREATE INDEX context_sources_by_email ON context_sources(email);
CREATE TABLE jobs(revision TEXT PRIMARY KEY, generator TEXT NOT NULL, email INTEGER NOT NULL, date INTEGER NOT NULL, due INTEGER NOT NULL,
    attempts INTEGER NOT NULL DEFAULT 0, failed INTEGER NOT NULL DEFAULT 0, reason TEXT) WITHOUT ROWID;
CREATE TABLE requests(day INTEGER PRIMARY KEY, number INTEGER NOT NULL);
CREATE TABLE rest(id INTEGER PRIMARY KEY CHECK(id=1), until INTEGER NOT NULL, reason TEXT NOT NULL);";
const SUMMARY: &str = "SELECT id, revision, generator, lines, date, written_at, space, dimensions, metric, vector FROM summaries";

/// Beside the mail of `root`.
pub struct LocalSummaries {
    root: PathBuf,
}

fn damaged(error: &rusqlite::Error) -> bool {
    matches!(error.sqlite_error_code(), Some(rusqlite::ErrorCode::DatabaseCorrupt | rusqlite::ErrorCode::NotADatabase))
        || matches!(error, rusqlite::Error::InvalidColumnType(..) | rusqlite::Error::FromSqlConversionFailure(..))
}
fn bad(column: usize, error: impl std::error::Error + Send + Sync + 'static) -> rusqlite::Error {
    rusqlite::Error::FromSqlConversionFailure(column, rusqlite::types::Type::Text, Box::new(error))
}
fn storage(error: &rusqlite::Error) -> AppError {
    if error.sqlite_error_code() == Some(rusqlite::ErrorCode::DiskFull) {
        return AppError::new("disk_full", "Not enough free disk space. The operation is paused; no mail was removed.");
    }
    AppError::storage(format!("Conversation summaries: {error}"))
}
fn delete(file: &Path) -> AppResult<()> {
    for file in [file.to_owned(), PathBuf::from(format!("{}-journal", file.display()))] {
        match std::fs::remove_file(file) {
            Err(error) if error.kind() != std::io::ErrorKind::NotFound => return Err(error.into()),
            _ => {}
        }
    }
    Ok(())
}

fn connect(file: &Path) -> rusqlite::Result<Connection> {
    let mut db = Connection::open_with_flags(file, OpenFlags::SQLITE_OPEN_READ_WRITE | OpenFlags::SQLITE_OPEN_CREATE | OpenFlags::SQLITE_OPEN_NO_MUTEX)?;
    db.busy_timeout(std::time::Duration::from_secs(5))?;
    // What is deleted here tells what mail said: it does not stay in the free pages.
    db.execute_batch("PRAGMA foreign_keys=ON; PRAGMA secure_delete=ON; PRAGMA temp_store=MEMORY;")?;
    if db.query_row("PRAGMA user_version", [], |row| row.get::<_, i64>(0))? == SCHEMA {
        return Ok(db);
    }
    let tx = db.transaction_with_behavior(TransactionBehavior::Immediate)?;
    match tx.query_row("PRAGMA user_version", [], |row| row.get::<_, i64>(0))? {
        0 => tx.execute_batch(&format!("{TABLES} PRAGMA user_version={SCHEMA};"))?,
        SCHEMA => {}
        // Of another version of the app: written again.
        _ => return Err(rusqlite::Error::SqliteFailure(rusqlite::ffi::Error::new(rusqlite::ffi::SQLITE_NOTADB), None)),
    }
    tx.commit()?;
    Ok(db)
}

fn floats(bytes: &[u8]) -> Vec<f32> {
    bytes.chunks_exact(4).map(|value| f32::from_le_bytes([value[0], value[1], value[2], value[3]])).collect()
}
fn blob(vector: &[f32]) -> Vec<u8> {
    vector.iter().flat_map(|value| value.to_le_bytes()).collect()
}

fn vector_of(row: &Row) -> rusqlite::Result<Option<(VectorSpace, Vec<f32>)>> {
    let Some(id) = row.get::<_, Option<String>>(6)? else { return Ok(None) };
    let dimensions = row.get::<_, i64>(7)? as usize;
    let vector = floats(row.get_ref(9)?.as_blob()?);
    Ok(Metric::named(&row.get::<_, String>(8)?)
        .filter(|_| vector.len() == dimensions)
        .map(|metric| (VectorSpace { id, dimensions, metric }, vector)))
}

fn sources_of(db: &Connection, id: i64) -> rusqlite::Result<Vec<Source>> {
    db.prepare_cached("SELECT email, revision FROM context_sources WHERE summary=?1 ORDER BY place")?
        .query_map([id], |row| Ok(Source { email: row.get::<_, i64>(0)? as u64, revision: row.get(1)? }))?
        .collect()
}
fn summary_of(db: &Connection, row: &Row) -> rusqlite::Result<Summary> {
    Ok(Summary {
        revision: row.get(1)?,
        generator: row.get(2)?,
        lines: serde_json::from_str(row.get_ref(3)?.as_str()?).map_err(|error| bad(3, error))?,
        sources: sources_of(db, row.get(0)?)?,
        date: row.get(4)?,
        written_at: row.get(5)?,
        vector: vector_of(row)?,
    })
}

impl LocalSummaries {
    pub fn new(root: PathBuf) -> Self {
        Self { root }
    }
    fn folder(&self) -> PathBuf {
        self.root.join("conversation-summaries")
    }
    fn file(&self, account: u32) -> PathBuf {
        self.folder().join(format!("{account}.sqlite"))
    }
    /// A database that cannot be read is deleted, and `work` fails this once.
    fn run<T>(&self, file: &Path, work: impl FnOnce(&mut Connection) -> rusqlite::Result<T>) -> AppResult<T> {
        let done = connect(file).and_then(|mut db| work(&mut db));
        done.map_err(|error| {
            if damaged(&error) && let Err(error) = delete(file) {
                return error;
            }
            storage(&error)
        })
    }
    /// What an account without summaries answers is the default.
    fn read<T: Default>(&self, account: u32, work: impl FnOnce(&Connection) -> rusqlite::Result<T>) -> AppResult<T> {
        let file = self.file(account);
        if file.exists() { self.run(&file, |db| work(db)) } else { Ok(T::default()) }
    }
    fn write<T>(&self, account: u32, work: impl FnOnce(&Connection) -> rusqlite::Result<T>) -> AppResult<T> {
        std::fs::create_dir_all(self.folder())?;
        self.run(&self.file(account), |db| {
            let tx = db.transaction_with_behavior(TransactionBehavior::Immediate)?;
            let done = work(&tx)?;
            tx.commit()?;
            Ok(done)
        })
    }
}

impl SummaryStore for LocalSummaries {
    fn accounts(&self) -> AppResult<Vec<u32>> {
        let files = match std::fs::read_dir(self.folder()) {
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(Vec::new()),
            files => files?,
        };
        let mut accounts = HashSet::new();
        for file in files {
            accounts.extend(file?.path().file_stem().and_then(|stem| stem.to_string_lossy().parse::<u32>().ok()));
        }
        Ok(accounts.into_iter().collect())
    }

    fn remove(&self, account: u32) -> AppResult<()> {
        delete(&self.file(account))
    }

    fn queue(&self, account: u32, generator: &str, jobs: &[SummaryJob]) -> AppResult<()> {
        if jobs.is_empty() && !self.file(account).exists() {
            return Ok(());
        }
        let wanted: HashSet<&str> = jobs.iter().map(|job| job.revision.as_str()).collect();
        self.write(account, |db| {
            db.execute("DELETE FROM jobs WHERE generator<>?1", [generator])?;
            let queued: Vec<String> = db.prepare("SELECT revision FROM jobs")?.query_map([], |row| row.get(0))?.collect::<rusqlite::Result<_>>()?;
            for revision in queued.iter().filter(|revision| !wanted.contains(revision.as_str())) {
                db.prepare_cached("DELETE FROM jobs WHERE revision=?1")?.execute([revision])?;
            }
            for job in jobs {
                db.prepare_cached("INSERT OR IGNORE INTO jobs(revision, generator, email, date, due, attempts) VALUES(?1,?2,?3,?4,?5,?6)")?
                    .execute(params![job.revision, generator, job.email as i64, job.date, job.due, job.attempts])?;
            }
            // With nothing left to ask for, what went wrong before is over.
            db.execute("DELETE FROM rest WHERE NOT EXISTS(SELECT 1 FROM jobs)", []).map(|_| ())
        })
    }

    fn next(&self, account: u32, now: i64, daily: usize) -> AppResult<Option<SummaryJob>> {
        self.read(account, |db| {
            db.query_row(
                "SELECT email, revision, date, due, attempts FROM jobs WHERE failed=0 AND due<=?1
                 AND NOT EXISTS(SELECT 1 FROM rest WHERE until>?1) AND NOT EXISTS(SELECT 1 FROM requests WHERE day=?2 AND number>=?3)
                 ORDER BY reason IS NOT NULL, date DESC, email DESC LIMIT 1",
                params![now, summary::day(now), daily as i64],
                |row| Ok(SummaryJob { email: row.get::<_, i64>(0)? as u64, revision: row.get(1)?, date: row.get(2)?, due: row.get(3)?, attempts: row.get(4)? }),
            )
            .optional()
        })
    }

    fn asked(&self, account: u32, day: i64) -> AppResult<()> {
        self.write(account, |db| {
            db.execute("DELETE FROM requests WHERE day<?1", [day])?;
            db.execute("INSERT INTO requests(day, number) VALUES(?1, 1) ON CONFLICT(day) DO UPDATE SET number=number+1", [day]).map(|_| ())
        })
    }

    fn failed(&self, account: u32, revision: &str, retry: Option<i64>, reason: &str) -> AppResult<()> {
        self.write(account, |db| {
            db.execute(
                "UPDATE jobs SET attempts=attempts+1, due=coalesce(?2, due), failed=?2 IS NULL, reason=?3 WHERE revision=?1",
                params![revision, retry, reason],
            )
            .map(|_| ())
        })
    }

    fn postpone(&self, account: u32, revision: &str, until: i64, reason: &str) -> AppResult<()> {
        self.write(account, |db| db.execute("UPDATE jobs SET due=?2, reason=?3 WHERE revision=?1", params![revision, until, reason]).map(|_| ()))
    }

    fn pause(&self, account: u32, until: i64, reason: &str) -> AppResult<()> {
        self.write(account, |db| db.execute("INSERT OR REPLACE INTO rest(id, until, reason) VALUES(1, ?1, ?2)", params![until, reason]).map(|_| ()))
    }

    fn drop_job(&self, account: u32, revision: &str) -> AppResult<()> {
        if !self.file(account).exists() {
            return Ok(());
        }
        self.write(account, |db| db.execute("DELETE FROM jobs WHERE revision=?1", [revision]).map(|_| ()))
    }

    fn publish(&self, account: u32, summary: &Summary) -> AppResult<()> {
        let lines = serde_json::to_string(&summary.lines).map_err(|error| AppError::storage(error.to_string()))?;
        self.write(account, |db| {
            db.execute("DELETE FROM summaries WHERE revision=?1", [&summary.revision])?;
            for source in &summary.sources {
                db.prepare_cached("DELETE FROM summaries WHERE id IN (SELECT summary FROM context_sources WHERE email=?1)")?.execute([source.email as i64])?;
            }
            let vector = summary.vector.as_ref();
            db.execute(
                "INSERT INTO summaries(revision, generator, lines, date, written_at, space, dimensions, metric, vector) VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?9)",
                params![
                    summary.revision,
                    summary.generator,
                    lines,
                    summary.date,
                    summary.written_at,
                    vector.map(|(space, _)| &space.id),
                    vector.map(|(space, _)| space.dimensions as i64),
                    vector.map(|(space, _)| space.metric.name()),
                    vector.map(|(_, vector)| blob(vector))
                ],
            )?;
            let id = db.last_insert_rowid();
            for (place, source) in summary.sources.iter().enumerate() {
                db.prepare_cached("INSERT INTO context_sources(summary, place, email, revision) VALUES(?1,?2,?3,?4)")?
                    .execute(params![id, place as i64, source.email as i64, source.revision])?;
            }
            db.execute("DELETE FROM jobs WHERE revision=?1", [&summary.revision])?;
            // The service answers again.
            db.execute("DELETE FROM rest", []).map(|_| ())
        })
    }

    fn summary(&self, account: u32, revision: &str) -> AppResult<Option<Summary>> {
        self.read(account, |db| db.query_row(&format!("{SUMMARY} WHERE revision=?1"), [revision], |row| summary_of(db, row)).optional())
    }

    fn each(&self, account: u32, each: &mut dyn FnMut(Summary)) -> AppResult<()> {
        self.read(account, |db| {
            let mut statement = db.prepare(SUMMARY)?;
            let mut rows = statement.query([])?;
            while let Some(row) = rows.next()? {
                each(summary_of(db, row)?);
            }
            Ok(())
        })
    }

    fn sources(&self, account: u32) -> AppResult<Vec<(String, Vec<Source>)>> {
        self.read(account, |db| {
            db.prepare("SELECT id, revision FROM summaries")?.query_map([], |row| Ok((row.get(1)?, sources_of(db, row.get(0)?)?)))?.collect()
        })
    }

    fn revisions(&self, account: u32, generator: &str) -> AppResult<HashSet<String>> {
        self.read(account, |db| db.prepare("SELECT revision FROM summaries WHERE generator=?1")?.query_map([generator], |row| row.get(0))?.collect())
    }

    fn forget(&self, account: u32, revisions: &[String], kept: usize) -> AppResult<()> {
        let many = self.read(account, |db| db.query_row("SELECT count(*) FROM summaries", [], |row| row.get::<_, i64>(0)))?;
        if revisions.is_empty() && many as usize <= kept {
            return Ok(());
        }
        self.write(account, |db| {
            for revision in revisions {
                db.prepare_cached("DELETE FROM summaries WHERE revision=?1")?.execute([revision])?;
            }
            db.execute("DELETE FROM summaries WHERE id NOT IN (SELECT id FROM summaries ORDER BY date DESC, id DESC LIMIT ?1)", [kept as i64]).map(|_| ())
        })
    }

    fn without_vector(&self, account: u32, space: &VectorSpace, limit: usize) -> AppResult<Vec<Summary>> {
        self.read(account, |db| {
            db.prepare(&format!("{SUMMARY} WHERE space IS NOT ?1 OR dimensions IS NOT ?2 OR metric IS NOT ?3 OR length(vector) IS NOT ?2*4 ORDER BY date DESC LIMIT ?4"))?
                .query_map(params![space.id, space.dimensions as i64, space.metric.name(), limit as i64], |row| summary_of(db, row))?
                .collect()
        })
    }

    fn set_vector(&self, account: u32, revision: &str, space: &VectorSpace, vector: &[f32]) -> AppResult<()> {
        self.write(account, |db| {
            db.execute(
                "UPDATE summaries SET space=?2, dimensions=?3, metric=?4, vector=?5 WHERE revision=?1",
                params![revision, space.id, space.dimensions as i64, space.metric.name(), blob(vector)],
            )
            .map(|_| ())
        })
    }

    fn progress(&self, account: u32, day: i64) -> AppResult<SummaryProgress> {
        self.read(account, |db| {
            db.query_row(
                "SELECT (SELECT count(*) FROM summaries), (SELECT count(*) FROM jobs WHERE failed=0), (SELECT count(*) FROM jobs WHERE failed=1),
                        coalesce((SELECT number FROM requests WHERE day=?1), 0), coalesce((SELECT until FROM rest), 0),
                        coalesce((SELECT reason FROM rest), (SELECT reason FROM jobs WHERE failed=1 ORDER BY date DESC LIMIT 1))",
                [day],
                |row| {
                    let number = |at: usize| row.get::<_, i64>(at).map(|number| number as usize);
                    Ok(SummaryProgress { ready: number(0)?, waiting: number(1)?, failed: number(2)?, today: number(3)?, retry_at: row.get(4)?, notice: row.get(5)? })
                },
            )
        })
    }
}
