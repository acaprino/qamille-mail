//! The vectors of the mail (specification of the embeddings, «Scrittura e lettura dei vettori»): one
//! database per account, `search-vectors/<account>.sqlite`, beside the one of the words. A row holds
//! the vectors of one message, all of one space, with where each passage is in its source. No text
//! is kept here.
//!
//! - A message is published whole, in one transaction: a crash leaves the vectors of before.
//! - `confirmed` is the space new vectors are written in. When the server embeds in another one the
//!   indexing stops until the person agrees ([`confirm`]); the old vectors stay, and each message
//!   leaves them when its new ones are published.
//! - Vectors of two spaces are never compared, whatever their length.
//! - The callers that write hold `store.lock`.
use super::legacy_vectors;
use crate::application::{AppError, AppResult, compute};
use crate::domain::embedding::{EmbeddingProfile, Metric, VectorSpace};
use crate::domain::emails::Parts;
use crate::domain::indexing::VectorCoverage;
use crate::model::Store;
use rusqlite::{Connection, OpenFlags, OptionalExtension, TransactionBehavior, params};
use std::collections::{BTreeSet, HashMap, HashSet};
use std::path::{Path, PathBuf};

const SCHEMA: i64 = 1;
/// Attachment, start, end, SHA-256 of the source, SHA-256 of what was embedded.
const REFERENCE_BYTES: usize = 8 + 4 + 4 + 32 + 32;
/// What a row takes beside its passages.
const ROW_BYTES: u64 = 160;
/// Extension of the files of vectors that older versions wrote.
const OLD: &str = "bin";
/// Extension of what could not be read: kept until its vectors are made again.
const UNREADABLE: &str = "unreadable";
/// Old files moved in one step, so that nobody waits long for the lock.
const ADOPTED: usize = 200;

#[derive(Clone, Debug, PartialEq)]
pub struct Passage {
    /// 0 means the message's own text.
    pub attachment_id: u64,
    /// Where it is in its source, in bytes; equal for an image, or when an old file did not say.
    pub start: u32,
    pub end: u32,
    /// SHA-256 of the source it was cut from: a passage is quoted only if the source is still that.
    pub source_hash: [u8; 32],
    /// SHA-256 of what was embedded, to use the vector again. Zeros when an old file did not say.
    pub input_hash: [u8; 32],
    pub vector: Vec<f32>,
}

/// The vectors of one message.
#[derive(Clone, Debug, PartialEq)]
pub struct Segment {
    pub email: u64,
    pub space: VectorSpace,
    pub chunker_id: String,
    /// `Email::remote_content_hash` of the content they were made from; empty when it is not known.
    pub content_hash: String,
    /// Images that the service could not embed: only those are missing when one can.
    pub missing_images: u32,
    pub passages: Vec<Passage>,
}

impl Segment {
    pub fn bytes(&self) -> u64 {
        segment_bytes(self.passages.len(), self.space.dimensions)
    }
}

/// What the vectors of a message take on the disk.
pub fn segment_bytes(passages: usize, dimensions: usize) -> u64 {
    ROW_BYTES + passages as u64 * (REFERENCE_BYTES as u64 + dimensions as u64 * 4)
}

/// The passage of a message closest to a question.
#[derive(Clone, Debug)]
pub struct Closest {
    pub score: f32,
    pub attachment_id: u64,
    pub start: u32,
    pub end: u32,
    pub source_hash: [u8; 32],
    pub content_hash: String,
}

/// What a question can be compared with in one account.
pub struct Comparable {
    /// The row of the question's space in this database, when it has vectors here.
    pub space: Option<i64>,
    /// Some messages have vectors of another space.
    pub others: bool,
    /// Some vectors could not be read and were set aside.
    pub unreadable: bool,
}

pub struct VectorIndex {
    db: Connection,
    file: PathBuf,
}

fn folder(root: &Path) -> PathBuf {
    root.join("search-vectors")
}
fn path(root: &Path, account: u32) -> PathBuf {
    folder(root).join(format!("{account}.sqlite"))
}
/// The database that could not be read, kept until its vectors are made again.
fn set_aside_path(root: &Path, account: u32) -> PathBuf {
    folder(root).join(format!("{account}.{UNREADABLE}"))
}
fn journal(file: &Path) -> PathBuf {
    PathBuf::from(format!("{}-journal", file.display()))
}
fn damaged(error: &rusqlite::Error) -> bool {
    matches!(error.sqlite_error_code(), Some(rusqlite::ErrorCode::DatabaseCorrupt | rusqlite::ErrorCode::NotADatabase))
        || matches!(error, rusqlite::Error::InvalidColumnType(..) | rusqlite::Error::FromSqlConversionFailure(..))
}
fn unreadable() -> AppError {
    AppError::new(compute::INDEX_UNREADABLE, compute::REINDEX_NOTICE)
}
fn key(id: u64) -> AppResult<i64> {
    i64::try_from(id).map_err(|_| AppError::validation("Message identifier exceeds SQLite range"))
}
fn floats(bytes: &[u8]) -> impl Iterator<Item = f32> + '_ {
    bytes.chunks_exact(4).map(|value| f32::from_le_bytes([value[0], value[1], value[2], value[3]]))
}
/// The product of a saved vector and `question`. The values are added a group at a time, so that the compiler can
/// use the wide registers of the processor.
fn product(saved: &[u8], question: &[f32]) -> f32 {
    const GROUP: usize = 16;
    let (saved, question) = (saved.chunks_exact(GROUP * 4), question.chunks_exact(GROUP));
    let rest: f32 = floats(saved.remainder()).zip(question.remainder()).map(|(a, b)| a * b).sum();
    let mut sums = [0f32; GROUP];
    for (saved, question) in saved.zip(question) {
        for ((sum, value), asked) in sums.iter_mut().zip(floats(saved)).zip(question) {
            *sum += value * asked;
        }
    }
    sums.iter().sum::<f32>() + rest
}
fn remove(file: &Path) -> std::io::Result<()> {
    match std::fs::remove_file(file) {
        Err(error) if error.kind() != std::io::ErrorKind::NotFound => Err(error),
        _ => Ok(()),
    }
}
fn u32_at(bytes: &[u8], at: usize) -> u32 {
    u32::from_le_bytes([bytes[at], bytes[at + 1], bytes[at + 2], bytes[at + 3]])
}
fn hash_at(bytes: &[u8], at: usize) -> [u8; 32] {
    let mut hash = [0; 32];
    hash.copy_from_slice(&bytes[at..at + 32]);
    hash
}
/// Attachment, start and end of a reference, and the hash of its source.
fn reference(bytes: &[u8]) -> (u64, u32, u32, [u8; 32]) {
    (u64::from(u32_at(bytes, 0)) | (u64::from(u32_at(bytes, 4)) << 32), u32_at(bytes, 8), u32_at(bytes, 12), hash_at(bytes, 16))
}

impl VectorIndex {
    /// The vectors of `account`, or `None` when it has none.
    pub fn open(root: &Path, account: u32) -> AppResult<Option<VectorIndex>> {
        let file = path(root, account);
        if !file.exists() {
            return Ok(None);
        }
        // Not read-only: after a crash the first one to open it puts the last transaction back.
        VectorIndex::connect(file, OpenFlags::SQLITE_OPEN_READ_WRITE).map(Some)
    }

    fn connect(file: PathBuf, flags: OpenFlags) -> AppResult<VectorIndex> {
        let db = Connection::open_with_flags(&file, flags | OpenFlags::SQLITE_OPEN_NO_MUTEX).map_err(|error| AppError::storage(format!("Vector index: {error}")))?;
        let mut index = VectorIndex { db, file };
        index.prepare()?;
        Ok(index)
    }

    fn prepare(&mut self) -> AppResult<()> {
        let version = (|| {
            self.db.busy_timeout(std::time::Duration::from_secs(5))?;
            self.db.execute_batch("PRAGMA cache_size=-8192; PRAGMA temp_store=FILE;")?;
            self.db.query_row("PRAGMA user_version", [], |row| row.get::<_, i64>(0))
        })()
        .map_err(|error| self.failure(error))?;
        match version {
            SCHEMA => Ok(()),
            0 => {
                let created = (|| {
                    self.db.execute_batch("PRAGMA auto_vacuum=INCREMENTAL;")?;
                    let tx = self.db.transaction_with_behavior(TransactionBehavior::Immediate)?;
                    tx.execute_batch(&format!(
                        "CREATE TABLE IF NOT EXISTS spaces(id INTEGER PRIMARY KEY, space TEXT NOT NULL, dimensions INTEGER NOT NULL, metric TEXT NOT NULL, confirmed INTEGER NOT NULL DEFAULT 0, UNIQUE(space, dimensions, metric));
                         CREATE TABLE IF NOT EXISTS segments(email INTEGER PRIMARY KEY, space INTEGER NOT NULL REFERENCES spaces(id), chunker TEXT NOT NULL, content_hash TEXT NOT NULL, passages INTEGER NOT NULL, missing_images INTEGER NOT NULL, bytes INTEGER NOT NULL, refs BLOB NOT NULL, vectors BLOB NOT NULL);
                         CREATE INDEX IF NOT EXISTS segments_by_space ON segments(space, missing_images, bytes);
                         CREATE TABLE IF NOT EXISTS set_aside(email INTEGER PRIMARY KEY, reason TEXT NOT NULL);
                         PRAGMA user_version={SCHEMA};"
                    ))?;
                    tx.commit()
                })();
                created.map_err(|error| self.failure(error))
            }
            // Written by a newer version: left as it is.
            _ => Err(unreadable()),
        }
    }

    /// A damaged database is marked, for [`reconcile`] to set it aside.
    fn failure(&self, error: rusqlite::Error) -> AppError {
        if damaged(&error) {
            let _ = std::fs::write(self.file.with_extension("repair"), b"");
            return unreadable();
        }
        if error.sqlite_error_code() == Some(rusqlite::ErrorCode::DiskFull) {
            return AppError::new("disk_full", "Not enough free disk space. The operation is paused; no mail was removed.");
        }
        AppError::storage(format!("Vector index: {error}"))
    }

    /// The space new vectors are written in; `None` before the first ones.
    pub fn confirmed(&self) -> AppResult<Option<VectorSpace>> {
        self.db
            .query_row("SELECT space, dimensions, metric FROM spaces WHERE confirmed=1", [], space_of)
            .optional()
            .map_err(|error| self.failure(error))?
            .transpose()
    }

    /// `model_mismatch` until the person agrees that the vectors of this account are made in `space`.
    pub fn check(&self, space: &VectorSpace) -> AppResult<()> {
        match self.confirmed()? {
            Some(confirmed) if confirmed != *space => Err(AppError::new(compute::codes::MODEL_MISMATCH, compute::MODEL_MISMATCH_MESSAGE)),
            _ => Ok(()),
        }
    }

    /// What of this account can be compared with a question of `space`.
    pub fn comparable(&self, space: &VectorSpace) -> AppResult<Comparable> {
        self.db
            .query_row(
                "WITH used AS (SELECT id, space=?1 AND dimensions=?2 AND metric=?3 AS same FROM spaces WHERE EXISTS(SELECT 1 FROM segments WHERE segments.space=spaces.id))
                 SELECT (SELECT id FROM used WHERE same), EXISTS(SELECT 1 FROM used WHERE NOT same), EXISTS(SELECT 1 FROM set_aside)",
                params![space.id, space.dimensions as i64, space.metric.name()],
                |row| Ok(Comparable { space: row.get(0)?, others: row.get(1)?, unreadable: row.get(2)? }),
            )
            .map_err(|error| self.failure(error))
    }

    /// The messages whose vectors are of `space`; `images`: without those with images still to embed.
    pub fn ready(&self, space: &VectorSpace, images: bool) -> AppResult<Vec<u64>> {
        let Some(space) = self.comparable(space)?.space else { return Ok(Vec::new()) };
        self.ids("SELECT email FROM segments WHERE space=?1 AND (missing_images=0 OR NOT ?2)", params![space, images])
    }

    /// Up to `limit` messages of `space` with images still to embed.
    pub fn without_images(&self, space: &VectorSpace, limit: usize) -> AppResult<Vec<u64>> {
        let Some(space) = self.comparable(space)?.space else { return Ok(Vec::new()) };
        self.ids("SELECT email FROM segments WHERE space=?1 AND missing_images>0 LIMIT ?2", params![space, limit as i64])
    }

    fn ids(&self, sql: &str, values: &[&dyn rusqlite::ToSql]) -> AppResult<Vec<u64>> {
        let read = || -> rusqlite::Result<Vec<u64>> { self.db.prepare(sql)?.query_map(values, |row| Ok(row.get::<_, i64>(0)? as u64))?.collect() };
        read().map_err(|error| self.failure(error))
    }

    /// What the vectors of `email` take now.
    fn bytes(&self, email: u64) -> AppResult<u64> {
        self.db
            .query_row("SELECT bytes FROM segments WHERE email=?1", [key(email)?], |row| row.get::<_, i64>(0))
            .optional()
            .map(|bytes| bytes.unwrap_or(0) as u64)
            .map_err(|error| self.failure(error))
    }

    /// The vectors of one message.
    pub fn segment(&self, email: u64) -> AppResult<Option<Segment>> {
        let row = self
            .db
            .query_row(
                "SELECT s.space, s.dimensions, s.metric, g.chunker, g.content_hash, g.missing_images, g.passages, g.refs, g.vectors
                 FROM segments g JOIN spaces s ON s.id=g.space WHERE g.email=?1",
                [key(email)?],
                |row| Ok((space_of(row)?, row.get::<_, String>(3)?, row.get::<_, String>(4)?, row.get::<_, u32>(5)?, row.get::<_, i64>(6)?, row.get::<_, Vec<u8>>(7)?, row.get::<_, Vec<u8>>(8)?)),
            )
            .optional()
            .map_err(|error| self.failure(error))?;
        let Some((space, chunker_id, content_hash, missing_images, count, refs, vectors)) = row else { return Ok(None) };
        let space = space?;
        if !sound(count, space.dimensions, &refs, &vectors) {
            return Err(unreadable());
        }
        let passages = refs
            .chunks_exact(REFERENCE_BYTES)
            .zip(vectors.chunks_exact(space.dimensions * 4))
            .map(|(bytes, vector)| {
                let (attachment_id, start, end, source_hash) = reference(bytes);
                Passage { attachment_id, start, end, source_hash, input_hash: hash_at(bytes, 48), vector: floats(vector).collect() }
            })
            .collect();
        Ok(Some(Segment { email, space, chunker_id, content_hash, missing_images, passages }))
    }

    /// The passage of `email` closest to `question`, both in the space of `row` ([`Comparable::space`]).
    /// `None` when the message has no vectors there.
    pub fn closest(&self, row: i64, space: &VectorSpace, email: u64, question: &[f32]) -> AppResult<Option<Closest>> {
        let found = (|| {
            let mut statement = self.db.prepare_cached("SELECT passages, content_hash, refs, vectors FROM segments WHERE email=?1 AND space=?2")?;
            let mut rows = statement.query(params![email as i64, row])?;
            let Some(row) = rows.next()? else { return Ok(Some(None)) };
            let (refs, vectors) = (row.get_ref(2)?.as_blob()?, row.get_ref(3)?.as_blob()?);
            if !sound(row.get(0)?, space.dimensions, refs, vectors) {
                return Ok(None);
            }
            let mut best: Option<(f32, usize)> = None;
            for (position, vector) in vectors.chunks_exact(space.dimensions * 4).enumerate() {
                let score = product(vector, question);
                if best.is_none_or(|(previous, _)| score > previous) {
                    best = Some((score, position));
                }
            }
            let content_hash = row.get::<_, String>(1)?;
            Ok(Some(best.map(|(score, position)| {
                let (attachment_id, start, end, source_hash) = reference(&refs[position * REFERENCE_BYTES..]);
                Closest { score, attachment_id, start, end, source_hash, content_hash }
            })))
        })()
        .map_err(|error: rusqlite::Error| self.failure(error))?;
        match found {
            Some(closest) if closest.as_ref().is_none_or(|closest| closest.score.is_finite()) => Ok(closest),
            _ => Err(unreadable()),
        }
    }

    fn coverage(&self) -> AppResult<VectorCoverage> {
        self.db
            .query_row(
                "SELECT count(*) FILTER (WHERE s.confirmed=1), count(*) FILTER (WHERE s.confirmed=0), count(*) FILTER (WHERE g.missing_images>0), EXISTS(SELECT 1 FROM set_aside)
                 FROM segments g JOIN spaces s ON s.id=g.space",
                [],
                |row| Ok(VectorCoverage { ready: row.get::<_, i64>(0)? as u64, other_space: row.get::<_, i64>(1)? as u64, images_waiting: row.get::<_, i64>(2)? as u64, unreadable: row.get(3)? }),
            )
            .map_err(|error| self.failure(error))
    }

    /// Writes `segments` in place of what their messages had, all or none.
    fn write(&mut self, segments: &[Segment]) -> AppResult<()> {
        let written = (|| -> Result<bool, rusqlite::Error> {
            let tx = self.db.transaction_with_behavior(TransactionBehavior::Immediate)?;
            for segment in segments {
                let space = space_row(&tx, &segment.space)?;
                let mut refs = Vec::with_capacity(segment.passages.len() * REFERENCE_BYTES);
                let mut vectors = Vec::with_capacity(segment.passages.len() * segment.space.dimensions * 4);
                for passage in &segment.passages {
                    if passage.vector.len() != segment.space.dimensions {
                        return Ok(false);
                    }
                    refs.extend(passage.attachment_id.to_le_bytes());
                    refs.extend(passage.start.to_le_bytes());
                    refs.extend(passage.end.to_le_bytes());
                    refs.extend(passage.source_hash);
                    refs.extend(passage.input_hash);
                    passage.vector.iter().for_each(|value| vectors.extend(value.to_le_bytes()));
                }
                let email = segment.email as i64;
                tx.prepare_cached("INSERT OR REPLACE INTO segments(email, space, chunker, content_hash, passages, missing_images, bytes, refs, vectors) VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?9)")?.execute(params![
                    email,
                    space,
                    segment.chunker_id,
                    segment.content_hash,
                    segment.passages.len() as i64,
                    segment.missing_images,
                    segment.bytes() as i64,
                    refs,
                    vectors
                ])?;
                tx.prepare_cached("DELETE FROM set_aside WHERE email=?1")?.execute([email])?;
            }
            tx.commit()?;
            Ok(true)
        })()
        .map_err(|error| self.failure(error))?;
        if written { Ok(()) } else { Err(compute::invalid_answer("a vector of another length")) }
    }
}

/// The columns `space`, `dimensions`, `metric`, first in the row.
fn space_of(row: &rusqlite::Row) -> rusqlite::Result<AppResult<VectorSpace>> {
    let (id, dimensions, metric): (String, i64, String) = (row.get(0)?, row.get(1)?, row.get(2)?);
    Ok(Metric::named(&metric)
        .filter(|_| dimensions > 0)
        .map(|metric| VectorSpace { id, dimensions: dimensions as usize, metric })
        .ok_or_else(unreadable))
}

/// The lengths of a row are the ones its columns say.
fn sound(passages: i64, dimensions: usize, refs: &[u8], vectors: &[u8]) -> bool {
    usize::try_from(passages).is_ok_and(|passages| {
        passages.checked_mul(REFERENCE_BYTES) == Some(refs.len()) && passages.checked_mul(dimensions).and_then(|values| values.checked_mul(4)) == Some(vectors.len())
    })
}

/// The row of `space`, added when it is new; the first one is the confirmed one.
fn space_row(db: &Connection, space: &VectorSpace) -> rusqlite::Result<i64> {
    let values = params![space.id, space.dimensions as i64, space.metric.name()];
    db.prepare_cached("INSERT OR IGNORE INTO spaces(space, dimensions, metric, confirmed) VALUES(?1,?2,?3,NOT EXISTS(SELECT 1 FROM spaces WHERE confirmed=1))")?.execute(values)?;
    db.prepare_cached("SELECT id FROM spaces WHERE space=?1 AND dimensions=?2 AND metric=?3")?.query_row(values, |row| row.get(0))
}

fn create(root: &Path, account: u32) -> AppResult<VectorIndex> {
    std::fs::create_dir_all(folder(root))?;
    VectorIndex::connect(path(root, account), OpenFlags::SQLITE_OPEN_READ_WRITE | OpenFlags::SQLITE_OPEN_CREATE)
}

/// Publishes the vectors of one message. Refused with `model_mismatch` when the person has not
/// confirmed that space for the account.
pub fn publish(root: &Path, account: u32, segment: &Segment) -> AppResult<()> {
    key(segment.email)?;
    let _space = super::storage_fs::reserve(root, segment.bytes())?;
    let mut index = create(root, account)?;
    index.check(&segment.space)?;
    index.write(std::slice::from_ref(segment))
}

/// The accounts with something in the folder of the vectors.
fn accounts(root: &Path) -> std::io::Result<BTreeSet<u32>> {
    let files = match std::fs::read_dir(folder(root)) {
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(BTreeSet::new()),
        files => files?,
    };
    let mut accounts = BTreeSet::new();
    for file in files {
        accounts.extend(file?.path().file_stem().and_then(|stem| stem.to_string_lossy().parse::<u32>().ok()));
    }
    Ok(accounts)
}

/// What the vectors of a message take now: that much is given back when they are replaced.
pub fn bytes_of(root: &Path, account: u32, email: u64) -> AppResult<u64> {
    VectorIndex::open(root, account)?.map_or(Ok(0), |index| index.bytes(email))
}

/// The space confirmed for `account`.
pub fn confirmed_space(root: &Path, account: u32) -> AppResult<Option<VectorSpace>> {
    VectorIndex::open(root, account)?.map_or(Ok(None), |index| index.confirmed())
}

/// The confirmed spaces of every account that has vectors.
pub fn confirmed_spaces(root: &Path) -> AppResult<Vec<VectorSpace>> {
    let mut spaces = Vec::new();
    for account in accounts(root)? {
        spaces.extend(confirmed_space(root, account)?);
    }
    Ok(spaces)
}

/// The messages of every account whose vectors a server with `profile` has nothing to add to.
pub fn ready(root: &Path, profile: &EmbeddingProfile) -> AppResult<HashSet<u64>> {
    let mut ready = HashSet::new();
    for account in accounts(root)? {
        match VectorIndex::open(root, account).and_then(|index| index.map_or(Ok(Vec::new()), |index| index.ready(&profile.space, profile.images))) {
            Ok(ids) => ready.extend(ids),
            // Its vectors are made again.
            Err(error) if error.code == compute::INDEX_UNREADABLE => {}
            Err(error) => return Err(error),
        }
    }
    Ok(ready)
}

/// The person agreed: from now on the vectors of every account are made in `space`. Those of
/// before stay until each message is indexed again; what could not be read is let go.
pub fn confirm(root: &Path, space: &VectorSpace) -> AppResult<()> {
    let _lock = lock(root)?;
    for account in accounts(root)? {
        let mut index = match VectorIndex::open(root, account) {
            Ok(Some(index)) => index,
            Ok(None) => continue,
            // Set aside by the next maintenance; the new one takes the first space it gets.
            Err(error) if error.code == compute::INDEX_UNREADABLE => continue,
            Err(error) => return Err(error),
        };
        (|| {
            let tx = index.db.transaction_with_behavior(TransactionBehavior::Immediate)?;
            let row = space_row(&tx, space)?;
            tx.execute("UPDATE spaces SET confirmed=(id=?1)", [row])?;
            tx.execute("DELETE FROM set_aside", [])?;
            tx.commit()
        })()
        .map_err(|error| index.failure(error))?;
    }
    for file in set_aside(root) {
        remove(&file)?;
    }
    for (_, _, file) in old_files(root, UNREADABLE, usize::MAX)? {
        remove(&file)?;
    }
    Ok(())
}

/// The databases that could not be read.
fn set_aside(root: &Path) -> Vec<PathBuf> {
    let files = std::fs::read_dir(folder(root)).into_iter().flatten().flatten().map(|file| file.path());
    files.filter(|file| file.extension().is_some_and(|extension| extension == UNREADABLE)).collect()
}

/// A whole database could not be read: only a new index gives its vectors back.
pub fn rebuild_required(root: &Path) -> bool {
    !set_aside(root).is_empty()
}

/// What the person can be told about the vectors of `account`.
pub fn coverage(root: &Path, account: u32) -> VectorCoverage {
    let index = VectorIndex::open(root, account).and_then(|index| index.map_or(Ok(VectorCoverage::default()), |index| index.coverage()));
    let mut coverage = index.unwrap_or_else(|error| VectorCoverage { unreadable: error.code == compute::INDEX_UNREADABLE, ..Default::default() });
    coverage.unreadable |= set_aside_path(root, account).exists();
    coverage
}

/// `store.lock`, held until the value is dropped.
pub(super) fn lock(root: &Path) -> AppResult<std::fs::File> {
    let lock = std::fs::OpenOptions::new().read(true).write(true).create(true).truncate(false).open(root.join("store.lock"))?;
    lock.lock()?;
    Ok(lock)
}

/// Bytes of the vectors of each message, those of the old files included. A database that cannot be
/// read counts nothing until [`reconcile`] sets it aside.
pub fn message_bytes(root: &Path) -> std::io::Result<HashMap<u64, u64>> {
    let mut sizes = HashMap::new();
    for account in accounts(root)? {
        let Ok(Some(index)) = VectorIndex::open(root, account) else { continue };
        let read = (|| -> rusqlite::Result<()> {
            let mut statement = index.db.prepare("SELECT email, bytes FROM segments INDEXED BY segments_by_space")?;
            let mut rows = statement.query([])?;
            while let Some(row) = rows.next()? {
                *sizes.entry(row.get::<_, i64>(0)? as u64).or_insert(0) += row.get::<_, i64>(1)? as u64;
            }
            Ok(())
        })();
        if let Err(error) = read {
            index.failure(error);
        }
    }
    for (_, email, file) in old_files(root, OLD, usize::MAX)? {
        *sizes.entry(email).or_insert(0) += std::fs::metadata(file).map_or(0, |file| file.len());
    }
    Ok(sizes)
}

/// Lets go the vectors of the messages that the store no longer has, and of the accounts that are
/// gone. The caller holds `store.lock`.
pub fn reconcile(root: &Path, store: &Store) -> std::io::Result<()> {
    let accounts = accounts(root)?;
    let mut old = old_files(root, OLD, usize::MAX)?;
    old.extend(old_files(root, UNREADABLE, usize::MAX)?);
    if accounts.is_empty() && old.is_empty() {
        return Ok(());
    }
    let sources = &super::lexical_index::sources(store)?;
    for (account, email, file) in old {
        if sources.get(&email) != Some(&account) {
            remove(&file)?;
        }
    }
    for account in accounts {
        let file = path(root, account);
        if store.account(account).is_none() {
            for file in [journal(&file), file.with_extension("repair"), set_aside_path(root, account), file] {
                remove(&file)?;
            }
            continue;
        }
        let kept = match file.with_extension("repair").exists() {
            true => None,
            false => VectorIndex::open(root, account).and_then(|index| index.map_or(Ok(0), |mut index| index.keep(account, sources))).map(Some).or_else(|error| {
                // Damaged just now, or by a newer version: the first has its mark.
                if file.with_extension("repair").exists() { Ok(None) } else if error.code == compute::INDEX_UNREADABLE { Ok(Some(1)) } else { Err(std::io::Error::other(error.message)) }
            })?,
        };
        match kept {
            Some(0) => {
                remove(&file)?;
                remove(&journal(&file))?;
            }
            Some(_) => {}
            None => {
                remove(&journal(&file))?;
                std::fs::rename(&file, set_aside_path(root, account))?;
                remove(&file.with_extension("repair"))?;
            }
        }
    }
    Ok(())
}

impl VectorIndex {
    /// Keeps the vectors of the messages of `account` in `sources` and says how many rows are left.
    fn keep(&mut self, account: u32, sources: &HashMap<u64, u32>) -> AppResult<usize> {
        let ids = self.ids("SELECT email FROM segments INDEXED BY segments_by_space UNION SELECT email FROM set_aside", &[])?;
        let gone: Vec<u64> = ids.iter().copied().filter(|id| sources.get(id) != Some(&account)).collect();
        if !gone.is_empty() {
            (|| {
                let tx = self.db.transaction_with_behavior(TransactionBehavior::Immediate)?;
                for id in &gone {
                    tx.prepare_cached("DELETE FROM segments WHERE email=?1")?.execute([*id as i64])?;
                    tx.prepare_cached("DELETE FROM set_aside WHERE email=?1")?.execute([*id as i64])?;
                }
                tx.commit()?;
                let mut vacuum = self.db.prepare("PRAGMA incremental_vacuum")?;
                let mut rows = vacuum.query([])?;
                while rows.next()?.is_some() {}
                Ok(())
            })()
            .map_err(|error| self.failure(error))?;
        }
        Ok(ids.len() - gone.len())
    }
}

/// Up to `limit` of the old files with the vectors of one message, by their extension: account,
/// message, file.
fn old_files(root: &Path, extension: &str, limit: usize) -> std::io::Result<Vec<(u32, u64, PathBuf)>> {
    let mut files = Vec::new();
    let folders = match std::fs::read_dir(root.join("search-index")) {
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(files),
        folders => folders?,
    };
    for folder in folders {
        let folder = folder?;
        let Ok(account) = folder.file_name().to_string_lossy().parse::<u32>() else { continue };
        if !folder.file_type()?.is_dir() {
            continue;
        }
        for file in std::fs::read_dir(folder.path())? {
            if files.len() == limit {
                return Ok(files);
            }
            let file = file?;
            let name = file.file_name();
            if let Some(email) = name.to_string_lossy().split_once('.').filter(|(_, found)| *found == extension).and_then(|(id, _)| id.parse::<u64>().ok()) {
                files.push((account, email, file.path()));
            }
        }
    }
    Ok(files)
}

/// Whether old files wait to be moved here: until then the search by meaning does not cover them.
pub fn adopting(root: &Path) -> bool {
    root.join("rag_index.bin").is_file() || old_files(root, OLD, 1).is_ok_and(|files| !files.is_empty())
}

/// Moves a lot of the vectors that older versions wrote into the databases of today, without any
/// inference; `false` when it finds nothing to move. It can stop anywhere: a file goes away only
/// after its vectors are committed, and one already moved is only removed. A file that is not
/// sound keeps its bytes beside, under another name.
pub fn adopt(root: &Path) -> AppResult<bool> {
    // Read before the lock: only the commit needs it.
    let read: Vec<_> = old_files(root, OLD, ADOPTED)?
        .into_iter()
        .filter_map(|(account, email, file)| {
            // One that cannot be opened now (another program has it) waits for the next start.
            let legacy = legacy_vectors::decode(&std::fs::read(&file).ok()?).and_then(|legacy| {
                let own = legacy.records.iter().all(|(owner, id, _)| *id == email && (*owner == 0 || *owner == account));
                if own && !legacy.records.is_empty() { Ok(legacy) } else { Err("not the vectors of this message") }
            });
            Some((account, email, file, legacy))
        })
        .collect();
    if read.is_empty() {
        return adopt_single_file(root);
    }
    let _lock = lock(root)?;
    let store = super::store_migration::read_active_store(root)?;
    let ids: Vec<u64> = read.iter().map(|(_, email, ..)| *email).collect();
    let known = contents(&store, &ids)?;
    let mut by_account: HashMap<u32, (Vec<Segment>, Vec<(u64, &'static str)>)> = HashMap::new();
    let (mut moved, mut unsound) = (Vec::new(), Vec::new());
    for (account, email, file, legacy) in read {
        let content_hash = known.get(&email).filter(|(owner, _)| *owner == account).map(|(_, hash)| hash.clone());
        match (content_hash, legacy) {
            (Some(content_hash), Ok(legacy)) => {
                let passages = legacy.records.into_iter().map(|(_, _, passage)| passage).collect();
                by_account.entry(account).or_default().0.push(old_segment(email, legacy.space, content_hash, passages));
                moved.push(file);
            }
            (Some(_), Err(reason)) => {
                by_account.entry(account).or_default().1.push((email, reason));
                unsound.push(file);
            }
            // The message is gone, or its content was taken off this computer.
            (None, _) => moved.push(file),
        }
    }
    for (account, (segments, refused)) in by_account {
        add_old(root, account, segments, &refused)?;
    }
    for file in unsound {
        std::fs::rename(&file, file.with_extension(UNREADABLE))?;
    }
    for file in moved {
        remove(&file)?;
    }
    Ok(true)
}

/// The vectors of an old file. What was embedded is not recorded there, and the images that were
/// not are unknown.
fn old_segment(email: u64, space: VectorSpace, content_hash: String, passages: Vec<Passage>) -> Segment {
    Segment { email, space, chunker_id: "v1".into(), content_hash, missing_images: 0, passages }
}

/// The oldest index, one file for every message. The vectors that a message has from its own file
/// are newer and win.
/// shortcut: read whole, twice its size in memory once; it holds at most ninety days of mail. Read
/// it by records if larger ones turn up.
fn adopt_single_file(root: &Path) -> AppResult<bool> {
    let file = root.join("rag_index.bin");
    if !file.is_file() {
        return Ok(false);
    }
    let legacy = match legacy_vectors::decode(&std::fs::read(&file)?) {
        Ok(legacy) => legacy,
        Err(reason) => {
            // The bytes are kept. The messages it was for are indexed again anyway: it comes from
            // a version of the index older than any that is still current.
            eprintln!("The old search index was set aside: {reason}");
            let stamp = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap_or_default().as_nanos();
            std::fs::rename(&file, root.join(format!("rag_index.corrupt-{}-{stamp}.bin", std::process::id())))?;
            return Ok(true);
        }
    };
    let _lock = lock(root)?;
    let store = super::store_migration::read_active_store(root)?;
    let mut messages: HashMap<u64, (u32, Vec<Passage>)> = HashMap::new();
    let sources = store.emails.sources()?;
    for (owner, email, passage) in legacy.records {
        if let Some(account) = sources.get(&email).filter(|account| owner == 0 || owner == **account) {
            messages.entry(email).or_insert_with(|| (*account, Vec::new())).1.push(passage);
        }
    }
    let mut by_account: HashMap<u32, Vec<Segment>> = HashMap::new();
    for (email, (account, passages)) in messages {
        by_account.entry(account).or_default().push(old_segment(email, legacy.space.clone(), String::new(), passages));
    }
    for (account, segments) in by_account {
        add_old(root, account, segments, &[])?;
    }
    remove(&file)?;
    Ok(true)
}

/// Account of each of `ids`, and the content its vectors were made from, when the store knows it.
fn contents(store: &Store, ids: &[u64]) -> AppResult<HashMap<u64, (u32, String)>> {
    Ok(store
        .emails
        .pick(ids, Parts::Heads)?
        .into_iter()
        .filter(|email| !email.storage_evicted)
        .map(|email| {
            let index = &email.search_index;
            let hash = if index.semantic_pending { String::new() } else { index.content_hash.clone() };
            (email.id, (email.account_id, hash))
        })
        .collect())
}

/// Adds the vectors of old files where the message has none yet, and records the files that could
/// not be read.
fn add_old(root: &Path, account: u32, mut segments: Vec<Segment>, refused: &[(u64, &'static str)]) -> AppResult<()> {
    if segments.is_empty() && refused.is_empty() {
        return Ok(());
    }
    let _space = super::storage_fs::reserve(root, segments.iter().map(Segment::bytes).sum())?;
    let mut index = create(root, account)?;
    let present: HashSet<u64> = index.ids("SELECT email FROM segments INDEXED BY segments_by_space", &[])?.into_iter().collect();
    segments.retain(|segment| !present.contains(&segment.email) && i64::try_from(segment.email).is_ok());
    index.write(&segments)?;
    (|| {
        for (email, reason) in refused.iter().filter(|(email, _)| !present.contains(email)) {
            index.db.execute("INSERT OR REPLACE INTO set_aside(email, reason) VALUES(?1,?2)", params![*email as i64, reason])?;
        }
        Ok(())
    })()
    .map_err(|error| index.failure(error))
}
