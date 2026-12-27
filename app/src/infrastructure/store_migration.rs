//! The move from `store.json` to the SQLite store, and the marker that names the
//! active engine (Task 4.3, ADR-0007 decision 1).
//!
//! A `store.json` is read and rewritten whole at every operation: with a large
//! mailbox that is seconds and hundreds of megabytes each time. The first process
//! that starts alone in a workspace (the window or an assistant) therefore imports
//! it into `store.sqlite`, checks the copy and writes the marker, which EVERY
//! process reads before choosing its repository: two processes on two engines
//! would lose mail. While another process uses the workspace, or when the import
//! fails, everything stays on `store.json` and the next start tries again.
//!
//! The JSON is never deleted: it stays as it was before the move. A demo keeps
//! its own JSON sample store and never comes here.
use super::{
    meeting_repository::WorkspaceUiLock,
    repository::JsonStoreRepository,
    sqlite_store::{SqliteStoreRepository, schema_is_current},
    workspace_guard,
};
use crate::application::{AppError, AppResult, ports::StoreRepository};
use std::{
    fs::{self, File},
    io::{ErrorKind, Write},
    path::{Path, PathBuf},
    sync::{Arc, Mutex, PoisonError, Weak},
};

/// What one start found and did.
#[derive(Clone, Debug, Default)]
pub struct MigrationReport {
    /// `store.json` was imported into `store.sqlite` by this start.
    pub migrated: bool,
    /// `store.json` existed but was unreadable: preserved as
    /// `store.damaged.json`, and the workspace starts empty (Review Focus 5).
    pub damaged: bool,
    /// The SQLite engine is the active store of every process (marker file).
    pub activated: bool,
    /// Why the workspace is still on `store.json`: `workspace_busy` while another
    /// process uses it, or what stopped the import.
    pub postponed: Option<AppError>,
    /// Why the database keeps the shape of an earlier version: `workspace_busy` while another process
    /// uses it, or what stopped the change. The mail works as before, without saved conversations.
    pub upgrade_postponed: Option<AppError>,
}

/// The store of a workspace, ready to use.
pub struct OpenedStore {
    pub repository: Arc<dyn StoreRepository>,
    /// Held as long as the process uses the store: no other process changes the engine meanwhile.
    pub guard: File,
    pub report: MigrationReport,
}

const ENGINE_MARKER: &str = "store-engine.txt";
const SQLITE_FILE: &str = "store.sqlite";
/// The copy while it is made: under this name nothing but an unfinished copy, thrown away at the next try.
const IMPORT_FILE: &str = "store.importing.sqlite";
/// The database and the two files SQLite keeps beside it.
const SQLITE_SUFFIXES: [&str; 3] = ["", "-wal", "-shm"];

pub fn sqlite_path(data_dir: &Path) -> PathBuf {
    data_dir.join(SQLITE_FILE)
}
fn marker_path(data_dir: &Path) -> PathBuf {
    data_dir.join(ENGINE_MARKER)
}

/// Only an absent marker selects JSON. A damaged or unreadable marker cannot select
/// an old JSON backup from an already activated workspace.
pub fn sqlite_active(data_dir: &Path) -> AppResult<bool> {
    match fs::read_to_string(marker_path(data_dir)) {
        Ok(content) if content.trim() == "sqlite" => Ok(true),
        Ok(_) => Err(AppError::storage("The mail store engine marker is invalid")),
        Err(error) if error.kind() == ErrorKind::NotFound => Ok(false),
        Err(error) => Err(AppError::storage(format!("The mail store engine marker could not be read: {error}"))),
    }
}

/// Opens the workspace's store for this process, after the move to SQLite when it is
/// possible now ([`activate_if_needed`]). Waits for another process that is moving it.
pub fn open_workspace(data_dir: &Path, ui: Option<&WorkspaceUiLock>) -> AppResult<OpenedStore> {
    let mut report = activate_if_needed(data_dir, ui)?;
    report.upgrade_postponed = upgrade_if_alone(data_dir)?;
    let guard = workspace_guard::reader_lock(data_dir)?;
    // Read again under the lock: another process may have moved the workspace in between.
    report.activated = sqlite_active(data_dir)?;
    let repository: Arc<dyn StoreRepository> = if report.activated {
        report.postponed = None;
        // The process that was in the way may have been the one changing the shape.
        if report.upgrade_postponed.is_some() && schema_is_current(&sqlite_path(data_dir))? {
            report.upgrade_postponed = None;
        }
        active_repository(data_dir)?
    } else {
        Arc::new(JsonStoreRepository::new(data_dir.join("store.json")))
    };
    Ok(OpenedStore { repository, guard, report })
}

/// Gives an active database the shape of this version, when no other process uses the workspace. One
/// that is still running an earlier Qamille would go on writing mail without its conversations: until
/// it closes the database stays as it is, and the next start tries again.
fn upgrade_if_alone(data_dir: &Path) -> AppResult<Option<AppError>> {
    let path = sqlite_path(data_dir);
    if !sqlite_active(data_dir)? || !path.try_exists()? || schema_is_current(&path)? {
        return Ok(None);
    }
    let _processes = match workspace_guard::migration_lock(data_dir) {
        Ok(lock) => lock,
        Err(error) => return Ok(Some(error)),
    };
    Ok(SqliteStoreRepository::open(path).err())
}

/// Moves a workspace still on `store.json` to SQLite, when no other process uses it: import,
/// check, marker. `ui` is the window's own lock; without it (an assistant) an open window
/// postpones the move, and a damaged `store.json` is left to the window, which says so.
pub fn activate_if_needed(data_dir: &Path, ui: Option<&WorkspaceUiLock>) -> AppResult<MigrationReport> {
    let active = MigrationReport { activated: true, ..Default::default() };
    if sqlite_active(data_dir)? {
        return Ok(active);
    }
    let postponed = |error: AppError| Ok(MigrationReport { postponed: Some(error), ..Default::default() });
    let _processes = match workspace_guard::migration_lock(data_dir) {
        Ok(lock) => lock,
        Err(error) => return postponed(error),
    };
    if ui.is_none() {
        // Released at once; a window that starts in this very moment tries again (`WorkspaceUiLock`).
        if let Err(error) = WorkspaceUiLock::acquire(data_dir) {
            return postponed(error);
        }
    }
    let json = JsonStoreRepository::new(data_dir.join("store.json"));
    let _source = json.lock()?;
    if sqlite_active(data_dir)? {
        return Ok(active);
    }
    let found = json.path().try_exists()?;
    let (store, damaged) = match json.load() {
        Ok(store) => (store, false),
        // A database of an earlier start may hold what the damaged file lost: nothing starts empty over it.
        Err(error) if error.code == "store_corrupt" && ui.is_some() && !sqlite_path(data_dir).try_exists()? => {
            // A failed rename leaves the original in place and fails startup, so a filesystem
            // error cannot initialize an empty workspace.
            fs::rename(json.path(), free_name(data_dir, "store.damaged", "json")?)?;
            (crate::model::Store::default(), true)
        }
        Err(error) => return Err(error),
    };
    match import(data_dir, store, found) {
        Ok(()) => Ok(MigrationReport { migrated: found && !damaged, damaged, activated: true, ..Default::default() }),
        Err(error) => Ok(MigrationReport { damaged, postponed: Some(error), ..Default::default() }),
    }
}

/// Reads the store of the ACTIVE engine from a data directory whose
/// `store.lock` the caller already holds (Task 4.3): the semantic index
/// commits must never be served the stale JSON backup while the SQLite
/// engine is active. No file locking happens here: the SQLite side is the
/// repository this process already uses, with its copy in memory, and the JSON
/// side is parsed directly.
pub fn read_active_store(data_dir: &Path) -> AppResult<Arc<crate::model::Store>> {
    if sqlite_active(data_dir)? {
        return active_repository(data_dir)?.read_shared();
    }
    let mut store: crate::model::Store =
        serde_json::from_slice(&std::fs::read(data_dir.join("store.json"))?)?;
    super::portable_files::resolve_store_paths(&mut store, data_dir)?;
    Ok(Arc::new(store))
}

/// Read committed settings without taking the store writer lock. The vault can need this
/// while a settings update owns that lock. Both engines publish their snapshots atomically.
pub(super) fn settings_credential_receipt(data_dir: &Path) -> AppResult<Option<String>> {
    #[derive(serde::Deserialize)]
    struct Receipt {
        settings_credential_receipt: Option<String>,
    }

    if sqlite_active(data_dir)? {
        use rusqlite::{Connection, OpenFlags, OptionalExtension};
        let connection = Connection::open_with_flags(sqlite_path(data_dir), OpenFlags::SQLITE_OPEN_READ_ONLY)
            .map_err(|error| AppError::storage(error.to_string()))?;
        let settings: Option<String> = connection.query_row("SELECT json FROM settings WHERE id = 1", [], |row| row.get(0))
            .optional().map_err(|error| AppError::storage(error.to_string()))?;
        return settings.map(|json| serde_json::from_str::<Receipt>(&json))
            .transpose()
            .map(|receipt| receipt.and_then(|settings| settings.settings_credential_receipt))
            .map_err(AppError::from);
    }

    #[derive(serde::Deserialize)]
    struct JsonStore {
        settings: Receipt,
    }
    match fs::File::open(data_dir.join("store.json")) {
        Ok(file) => Ok(serde_json::from_reader::<_, JsonStore>(std::io::BufReader::new(file))?.settings.settings_credential_receipt),
        Err(error) if error.kind() == ErrorKind::NotFound => Ok(None),
        Err(error) => Err(error.into()),
    }
}

/// The one SQLite repository of `data_dir` in this process: the services, the semantic index
/// and the permission checks share it, and with it the one copy of the mailbox in memory.
pub fn active_repository(data_dir: &Path) -> AppResult<Arc<SqliteStoreRepository>> {
    static OPEN: Mutex<Vec<(PathBuf, Weak<SqliteStoreRepository>)>> = Mutex::new(Vec::new());
    let path = sqlite_path(data_dir);
    let mut open = OPEN.lock().unwrap_or_else(PoisonError::into_inner);
    open.retain(|(_, repository)| repository.strong_count() > 0);
    if let Some(repository) = open.iter().find(|(known, _)| *known == path).and_then(|(_, repository)| repository.upgrade()) {
        return Ok(repository);
    }
    if !path.try_exists()? {
        return Err(AppError::storage("The active SQLite mail store is missing"));
    }
    let repository = Arc::new(SqliteStoreRepository::open_shared(path.clone())?);
    open.push((path, Arc::downgrade(&repository)));
    Ok(repository)
}

/// `store` in a new database, read back and counted, then the marker. Until the marker is
/// written `store.json` stays the store, whatever happens here.
fn import(data_dir: &Path, store: crate::model::Store, from_json: bool) -> AppResult<()> {
    let importing = data_dir.join(IMPORT_FILE);
    remove_database(&importing)?;
    let copied = copy_and_check(&importing, &store, from_json);
    if copied.is_err() {
        // Its space back at once: the disk may be what stopped the copy.
        let _ = remove_database(&importing);
    }
    copied?;
    // A database that is not the store (an earlier version prepared one at its first start) makes
    // room. Kept under another name, never deleted: a workspace that lost its marker would have
    // its mail there.
    let database = sqlite_path(data_dir);
    if database.try_exists()? {
        rename_database(&database, &free_name(data_dir, "store.unused", "sqlite")?)?;
    } else {
        // A log left without its database would be read as part of the new one.
        remove_database(&database)?;
    }
    rename_database(&importing, &database)?;
    let marker = marker_path(data_dir);
    let temporary = marker.with_extension("tmp");
    let mut file = File::create(&temporary)?;
    file.write_all(b"sqlite\n")?;
    file.sync_all()?;
    drop(file);
    fs::rename(temporary, marker)?;
    Ok(())
}

fn copy_and_check(path: &Path, store: &crate::model::Store, from_json: bool) -> AppResult<()> {
    let repository = SqliteStoreRepository::open(path)?;
    repository.transaction(&mut |current| {
        *current = store.clone();
        Ok(())
    })?;
    if from_json {
        repository.record_migration_source()?;
    }
    // Opened again: what is counted comes from the file, not from the copy in memory.
    drop(repository);
    let copy = SqliteStoreRepository::open(path)?.read_shared()?;
    let counts = |store: &crate::model::Store| {
        [
            store.accounts.len(), store.emails.len(), store.drafts.len(), store.outbox.len(), store.undo_actions.len(),
            store.events.len(), store.meetings.len(), store.signatures.len(),
        ]
    };
    if counts(&copy) != counts(store) {
        return Err(AppError::storage("The new mail database does not hold everything the mail file has"));
    }
    Ok(())
}

fn beside(database: &Path, suffix: &str) -> PathBuf {
    let mut name = database.as_os_str().to_owned();
    name.push(suffix);
    name.into()
}
fn missing_is_fine(result: std::io::Result<()>) -> AppResult<()> {
    match result {
        Err(error) if error.kind() != ErrorKind::NotFound => Err(error.into()),
        _ => Ok(()),
    }
}
fn remove_database(path: &Path) -> AppResult<()> {
    SQLITE_SUFFIXES.iter().try_for_each(|suffix| missing_is_fine(fs::remove_file(beside(path, suffix))))
}
/// The log first: a database without its log would open with less than it holds.
fn rename_database(from: &Path, to: &Path) -> AppResult<()> {
    SQLITE_SUFFIXES.iter().rev().try_for_each(|suffix| missing_is_fine(fs::rename(beside(from, suffix), beside(to, suffix))))
}

/// `<stem>.<extension>`, or `<stem>.<number>.<extension>` when a previous one is still there.
fn free_name(data_dir: &Path, stem: &str, extension: &str) -> AppResult<PathBuf> {
    let mut path = data_dir.join(format!("{stem}.{extension}"));
    let mut number = 0u32;
    while path.try_exists()? {
        number += 1;
        path = data_dir.join(format!("{stem}.{number}.{extension}"));
    }
    Ok(path)
}
