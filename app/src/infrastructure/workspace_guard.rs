//! Exclude a change of the store engine while any process uses the workspace.
use crate::application::{AppError, AppResult, ports::StoreRepository};
use crate::model::Store;
use std::{
    fs::{File, OpenOptions},
    path::Path,
    sync::Arc,
};

fn engine_lock(root: &Path) -> AppResult<File> {
    std::fs::create_dir_all(root)?;
    let file = OpenOptions::new()
        .read(true)
        .write(true)
        .create(true)
        .truncate(false)
        .open(root.join("workspace-engine.lock"))?;
    Ok(file)
}

pub(super) fn migration_lock(root: &Path) -> AppResult<File> {
    let file = engine_lock(root)?;
    file.try_lock().map_err(|_| {
        AppError::new("workspace_busy", "Another Qamille process is using this workspace")
    })?;
    Ok(file)
}

/// Held by every process for as long as it uses the store. Waits for one that is moving the
/// workspace to the other engine, which ends by itself.
pub(crate) fn reader_lock(root: &Path) -> AppResult<File> {
    let file = engine_lock(root)?;
    file.lock_shared()?;
    Ok(file)
}

pub(crate) fn hold_reader(base: Arc<dyn StoreRepository>, guard: File) -> Arc<dyn StoreRepository> {
    Arc::new(WorkspaceReader { base, _guard: guard })
}
struct WorkspaceReader {
    base: Arc<dyn StoreRepository>,
    _guard: File,
}
impl StoreRepository for WorkspaceReader {
    fn includes_local_contacts(&self) -> bool {
        self.base.includes_local_contacts()
    }
    fn activity_log(&self) -> Option<&dyn crate::application::ports::ActivityStore> {
        self.base.activity_log()
    }
    fn append_activity(&self, entry: &crate::domain::activity::NewActivity, at_ms: i64) -> AppResult<Option<i64>> {
        self.base.append_activity(entry, at_ms)
    }
    fn read(&self) -> AppResult<Store> {
        self.base.read()
    }
    fn read_shared(&self) -> AppResult<Arc<Store>> {
        self.base.read_shared()
    }
    fn read_pinned(&self) -> AppResult<Arc<Store>> {
        self.base.read_pinned()
    }
    fn version(&self) -> AppResult<Option<i64>> {
        self.base.version()
    }
    fn correspondents(&self) -> AppResult<Arc<crate::domain::contact_view::Correspondents>> {
        self.base.correspondents()
    }
    fn release_memory(&self, idle: std::time::Duration) {
        self.base.release_memory(idle)
    }
    fn transaction(&self, f: &mut dyn FnMut(&mut Store) -> AppResult<()>) -> AppResult<()> {
        self.base.transaction(f)
    }
    fn reconcile_storage(&self) -> AppResult<()> {
        self.base.reconcile_storage()
    }
    fn message_storage_bytes(&self, s: &Store) -> AppResult<std::collections::HashMap<u64, u64>> {
        self.base.message_storage_bytes(s)
    }
    fn draft_storage_bytes(&self, s: &Store) -> AppResult<std::collections::HashMap<u32, crate::domain::storage::DraftStorageBytes>> {
        self.base.draft_storage_bytes(s)
    }
    fn poll_change_feed(&self, since: i64) -> AppResult<Vec<crate::application::ports::ChangeFeedRow>> {
        self.base.poll_change_feed(since)
    }
    fn change_feed_head(&self) -> AppResult<i64> {
        self.base.change_feed_head()
    }
    fn storage_checkpoint(&self) -> AppResult<()> {
        self.base.storage_checkpoint()
    }
    fn maintain_conversations(&self, now: i64) -> AppResult<bool> {
        self.base.maintain_conversations(now)
    }
}
