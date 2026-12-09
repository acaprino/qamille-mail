//! One-time import from `store.json` into the SQLite store, and the engine
//! activation marker (Task 4.3, ADR-0007 decision 1).
//!
//! The migration never deletes the JSON: it stays the pre-migration backup and
//! the demo mode's store. Activation is a separate, deliberate step — a marker
//! file in the data directory that BOTH the desktop and the MCP process read
//! before choosing their repository, so the two can never diverge onto two
//! engines (a split across `store.json` and `store.sqlite` would lose mail).
//! The marker is not written by default: this plan merges the engine dark
//! (controller addition 4 to the 4.3 brief).
use crate::application::{AppError, AppResult, ports::StoreRepository};
use std::{fs, io::{ErrorKind, Write}, path::{Path, PathBuf}};

/// What one startup call of [`migrate_if_needed`] decided and found.
#[derive(Clone, Debug)]
pub struct MigrationReport {
    /// `store.json` was imported into a fresh `store.sqlite` by this call.
    pub migrated: bool,
    /// `store.json` existed but was unreadable: preserved as
    /// `store.damaged.json`, and an empty database was created (Review
    /// Focus 5).
    pub damaged: bool,
    pub emails: usize,
    pub accounts: usize,
    /// The SQLite engine is the active store of both processes (marker file).
    pub activated: bool,
}

const ENGINE_MARKER: &str = "store-engine.txt";
const SQLITE_FILE: &str = "store.sqlite";
const DAMAGED_FILE: &str = "store.damaged.json";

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

/// Activates the SQLite engine for both processes: migrates if needed, proves
/// the database opens and reads, and only then writes the marker. Fails
/// without writing anything when the database cannot serve the store.
pub fn activate_sqlite(data_dir: &Path) -> AppResult<MigrationReport> {
    // Both UI executables and every MCP process must be closed before changing their engine.
    let _ui = super::meeting_repository::WorkspaceUiLock::acquire(data_dir)?;
    let _processes = super::workspace_guard::legacy(data_dir)?;
    let json = super::repository::JsonStoreRepository::new(data_dir.join("store.json"));
    let _source = json.lock()?;
    if sqlite_active(data_dir)? {
        return active_report(data_dir);
    }
    let store = json.load()?;
    let mut report = import(data_dir, store, false)?;
    let marker = marker_path(data_dir);
    let temporary = marker.with_extension("tmp");
    let mut file = fs::File::create(&temporary)?;
    file.write_all(b"sqlite\n")?;
    file.sync_all()?;
    drop(file);
    fs::rename(temporary, marker)?;
    report.activated = true;
    Ok(report)
}

/// Reads the store of the ACTIVE engine from a data directory whose
/// `store.lock` the caller already holds (Task 4.3): the semantic index
/// commits must never be served the stale JSON backup while the SQLite
/// engine is active. No file locking happens here — the SQLite side reads
/// through WAL, and the JSON side is parsed directly.
pub fn read_active_store(data_dir: &Path) -> AppResult<crate::model::Store> {
    if sqlite_active(data_dir)? {
        return active_repository(data_dir)?.read();
    }
    let mut store: crate::model::Store =
        serde_json::from_slice(&std::fs::read(data_dir.join("store.json"))?)?;
    super::portable_files::resolve_store_paths(&mut store, data_dir)?;
    Ok(store)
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

/// Imports `store.json` into `store.sqlite` the first time (keeping the JSON
/// untouched); every later call reports the current counts without changing
/// anything. An unreadable JSON is preserved as `store.damaged.json` and an
/// empty database is created (Review Focus 5). With neither file present the
/// workspace is fresh and nothing is created: the engine choice at open time
/// decides the first store.
pub fn migrate_if_needed(data_dir: &Path) -> AppResult<MigrationReport> {
    if sqlite_active(data_dir)? {
        return active_report(data_dir);
    }
    let json = super::repository::JsonStoreRepository::new(data_dir.join("store.json"));
    let _source = json.lock()?;
    let dark_db = sqlite_path(data_dir).try_exists()?;
    let exists = json.path().try_exists()?;
    let store = match json.load() {
        Ok(store) => store,
        Err(error) if error.code == "store_corrupt" && !dark_db => {
            // Keep each previous damaged file. A failed rename leaves the original in place
            // and fails startup, so a filesystem error cannot initialize an empty workspace.
            let mut damaged = data_dir.join(DAMAGED_FILE);
            let mut number = 0u32;
            while damaged.try_exists()? {
                number += 1;
                damaged = data_dir.join(format!("store.damaged.{number}.json"));
            }
            fs::rename(json.path(), damaged)?;
            return import(data_dir, crate::model::Store::default(), true);
        }
        Err(error) => return Err(error),
    };
    if exists && !dark_db {
        return import(data_dir, store, false);
    }
    Ok(report(&store, false))
}

pub(super) fn active_repository(data_dir: &Path) -> AppResult<super::sqlite_store::SqliteStoreRepository> {
    let path = sqlite_path(data_dir);
    if !path.try_exists()? {
        return Err(AppError::storage("The active SQLite mail store is missing"));
    }
    super::sqlite_store::SqliteStoreRepository::open(path)
}

fn active_report(data_dir: &Path) -> AppResult<MigrationReport> {
    Ok(report(&active_repository(data_dir)?.read()?, true))
}

fn report(store: &crate::model::Store, activated: bool) -> MigrationReport {
    MigrationReport {
        migrated: false,
        damaged: false,
        emails: store.emails.len(),
        accounts: store.accounts.len(),
        activated,
    }
}

fn import(data_dir: &Path, store: crate::model::Store, damaged: bool) -> AppResult<MigrationReport> {
    let repository = super::sqlite_store::SqliteStoreRepository::open(sqlite_path(data_dir))?;
    repository.transaction(&mut |current| {
        *current = store.clone();
        Ok(())
    })?;
    repository.record_migration_source()?;
    repository.read()?;
    Ok(MigrationReport {
        migrated: true,
        damaged,
        ..report(&store, false)
    })
}
