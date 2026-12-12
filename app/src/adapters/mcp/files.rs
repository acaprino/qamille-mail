//! Explicitly allowed imports and managed exports for MCP. No unrestricted path reads.
use crate::application::{AppError, AppResult};
use crate::model::Store;
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use std::{
    fs::{File, OpenOptions},
    io::{Read, Seek, SeekFrom, Write},
    path::{Path, PathBuf},
    collections::HashSet,
    time::Duration,
};

const LIFETIME: i64 = 86400;
const MAX_FILE: u64 = 256 * 1024 * 1024;
const MAX_MANAGED_BYTES: u64 = 1024 * 1024 * 1024;
const MAX_MANAGED_FILES: usize = 256;
const ORPHAN_AGE: Duration = Duration::from_secs(3600);

fn storage_lock(base: &Path, file: &str) -> AppResult<File> {
    std::fs::create_dir_all(base)?;
    Ok(OpenOptions::new().create(true).read(true).write(true).truncate(false).open(base.join(file))?)
}

/// Protects resolving/using a handle from expiry cleanup. Long imports hold this lease in
/// their worker until the source is no longer needed.
pub(super) fn use_lease() -> AppResult<File> {
    let lease = storage_lock(&Store::data_dir(), "mcp-files-use.lock")?;
    lease.lock_shared()?;
    Ok(lease)
}

fn id_name(name: &str) -> bool {
    name.len() == 48 && name.bytes().all(|byte| byte.is_ascii_hexdigit())
}

pub fn bind_profile(handle: &str, profile: &str, grants: &str) -> AppResult<()> {
    let id = valid_handle(handle)?;
    let path = root()?.join(format!("{id}.json"));
    let mut value: Value = serde_json::from_slice(&std::fs::read(&path)?)?;
    if let Some(owner) = value.get("owner_profile") {
        if owner != profile || value["owner_grants"] != grants {
            return Err(AppError::new(
                "permission_denied",
                "File belongs to another assistant grant",
            ));
        }
        return Ok(());
    }
    value["owner_profile"] = json!(profile);
    value["owner_grants"] = json!(grants);
    let temporary = path.with_extension(format!("{}.tmp", std::process::id()));
    let mut file = File::create(&temporary)?;
    file.write_all(&serde_json::to_vec(&value)?)?;
    file.sync_all()?;
    drop(file);
    std::fs::rename(temporary, path)?;
    Ok(())
}
pub fn check_profile(handle: &str, profile: &str, grants: &str) -> AppResult<()> {
    let id = valid_handle(handle)?;
    let value: Value = serde_json::from_slice(&std::fs::read(root()?.join(format!("{id}.json")))?)?;
    if value
        .get("owner_profile")
        .is_some_and(|owner| owner != profile || value["owner_grants"] != grants)
    {
        return Err(AppError::new(
            "permission_denied",
            "File is outside this assistant profile or its permissions changed",
        ));
    }
    Ok(())
}
#[derive(Serialize, Deserialize)]
struct Descriptor {
    path: PathBuf,
    name: String,
    mime_type: String,
    expires_at: i64,
    #[serde(default)]
    account_ids: Option<Vec<u32>>,
}

fn root() -> AppResult<PathBuf> {
    let p = Store::data_dir().join("mcp-files");
    std::fs::create_dir_all(&p)?;
    managed_root(&p)
}

fn managed_root(path: &Path) -> AppResult<PathBuf> {
    if !plain_metadata(&path.symlink_metadata()?, true) {
        return Err(AppError::storage("Assistant file storage is not a regular directory"));
    }
    Ok(path.canonicalize()?)
}
fn token() -> AppResult<String> {
    let mut bytes = [0u8; 24];
    getrandom::fill(&mut bytes).map_err(|_| AppError::storage("File handle unavailable"))?;
    Ok(bytes.iter().map(|b| format!("{b:02x}")).collect())
}
fn valid_handle(handle: &str) -> AppResult<&str> {
    let id = handle.strip_prefix("qamille://files/").unwrap_or(handle);
    if !id_name(id) {
        return Err(AppError::validation("Invalid managed file handle"));
    }
    Ok(id)
}
fn allowed(path: &Path) -> AppResult<PathBuf> {
    let canonical = path.canonicalize()?;
    let managed = root()?;
    let mut roots = Vec::new();
    if let Some(value) = std::env::var_os("QAMILLE_MCP_FILE_ROOTS") {
        roots.extend(std::env::split_paths(&value).filter_map(|p| p.canonicalize().ok()));
    }
    allowed_import(&canonical, &managed, &roots)?;
    validate_file(&canonical)?;
    Ok(canonical)
}
fn allowed_import(canonical: &Path, managed: &Path, roots: &[PathBuf]) -> AppResult<()> {
    // Managed descriptors and payloads must only be accessed through their original
    // handles: importing either would strip their profile/account grant ownership.
    if canonical.starts_with(managed) {
        return Err(AppError::new(
            "permission_denied",
            "Use the original file handle to access managed MCP files",
        ));
    }
    if !roots.iter().any(|r| canonical.starts_with(r)) {
        return Err(AppError::new(
            "permission_denied",
            "Choose a file inside QAMILLE_MCP_FILE_ROOTS",
        ));
    }
    Ok(())
}
fn validate_file(canonical: &Path) -> AppResult<()> {
    let meta = std::fs::metadata(&canonical)?;
    if !meta.is_file() || meta.len() > MAX_FILE {
        return Err(AppError::validation(
            "Managed files must be regular files up to 256 MiB",
        ));
    }
    Ok(())
}
fn save_descriptor(
    path: PathBuf,
    name: String,
    mime: &str,
    account_ids: Option<Vec<u32>>,
) -> AppResult<Value> {
    let id = token()?;
    let size = std::fs::metadata(&path)?.len();
    let managed = root()?;
    let relative = path.strip_prefix(&managed)
        .map_err(|_| AppError::storage("File is outside managed storage"))?.to_path_buf();
    let descriptor = Descriptor {
        path: relative,
        name: name.clone(),
        mime_type: mime.into(),
        expires_at: crate::model::now_ts() + LIFETIME,
        account_ids,
    };
    let mut f = OpenOptions::new()
        .create_new(true)
        .write(true)
        .open(root()?.join(format!("{id}.json")))?;
    f.write_all(&serde_json::to_vec(&descriptor)?)?;
    f.sync_all()?;
    Ok(
        json!({"handle":id,"uri":format!("qamille://files/{id}"),"name":name,"mime_type":mime,"size":size,"expires_at":descriptor.expires_at}),
    )
}
pub fn register(path: &Path) -> AppResult<Value> {
    let source = allowed(path)?;
    let name = source
        .file_name()
        .and_then(|v| v.to_str())
        .unwrap_or("file")
        .to_owned();
    // Snapshot inputs: a user changing the original file cannot change a queued send.
    // Keep the original basename intact for providers that derive MIME filenames
    // from attachment paths. The random identity belongs to its parent directory.
    let source_file = File::open(&source)?;
    let size = source_file.metadata()?.len();
    let _publication = reserve(size)?;
    let target = payload_target(source.file_name().unwrap_or_else(|| std::ffi::OsStr::new("file")))?;
    publish_payload(target, name, "application/octet-stream", None, |file| {
        let copied = std::io::copy(&mut source_file.take(size + 1), file)?;
        if copied != size {
            return Err(AppError::validation("The file changed during import"));
        }
        Ok(())
    })
}
fn payload_target(name: &std::ffi::OsStr) -> AppResult<PathBuf> {
    let mut components = Path::new(name).components();
    if !matches!(
        (components.next(), components.next()),
        (Some(std::path::Component::Normal(_)), None)
    ) {
        return Err(AppError::validation("Managed files need a single filename"));
    }
    let directory = root()?.join(token()?);
    std::fs::create_dir(&directory)?;
    Ok(directory.join(name))
}
fn safe_name(name: &str) -> String {
    let value: String = name
        .chars()
        .map(|c| {
            if c.is_alphanumeric() || matches!(c, '.' | '-' | '_') {
                c
            } else {
                '_'
            }
        })
        .take(100)
        .collect();
    if value.is_empty() || matches!(value.as_str(), "." | "..") {
        "file".into()
    } else {
        value
    }
}
pub fn write(name: &str, mime: &str, bytes: &[u8]) -> AppResult<Value> {
    write_internal(name, mime, bytes, None)
}
pub fn write_scoped(name: &str, mime: &str, bytes: &[u8], account_ids: &[u32]) -> AppResult<Value> {
    write_internal(name, mime, bytes, Some(account_ids.to_vec()))
}
fn write_internal(
    name: &str,
    mime: &str,
    bytes: &[u8],
    account_ids: Option<Vec<u32>>,
) -> AppResult<Value> {
    if bytes.len() as u64 > MAX_FILE {
        return Err(AppError::validation("Export exceeds 256 MiB"));
    }
    let _publication = reserve(bytes.len() as u64)?;
    let name = safe_name(name);
    let target = payload_target(std::ffi::OsStr::new(&name))?;
    publish_payload(target, name, mime, account_ids, |file| {
        file.write_all(bytes)?;
        Ok(())
    })
}

fn publish_payload(
    target: PathBuf,
    name: String,
    mime: &str,
    account_ids: Option<Vec<u32>>,
    write: impl FnOnce(&mut File) -> AppResult<()>,
) -> AppResult<Value> {
    let result = (|| {
        let mut file = OpenOptions::new().create_new(true).write(true).open(&target)?;
        write(&mut file)?;
        file.sync_all()?;
        drop(file);
        save_descriptor(target.clone(), name, mime, account_ids)
    })();
    if result.is_err() {
        let _ = std::fs::remove_file(&target);
        if let Some(directory) = target.parent() {
            let _ = std::fs::remove_dir(directory);
        }
    }
    result
}

fn reserve(bytes: u64) -> AppResult<File> {
    if bytes > MAX_FILE {
        return Err(AppError::validation("Managed files must be regular files up to 256 MiB"));
    }
    let lock = storage_lock(&Store::data_dir(), "mcp-files-publish.lock")?;
    lock.lock()?;
    let (mut count, mut used) = (0usize, 0u64);
    for entry in std::fs::read_dir(root()?)? {
        let entry = entry?;
        if id_name(&entry.file_name().to_string_lossy()) && plain_entry(&entry, true)? {
            count += 1;
            for file in std::fs::read_dir(entry.path())? {
                let file = file?;
                if plain_entry(&file, false)? {
                    used = used.saturating_add(file.metadata()?.len());
                }
            }
        }
    }
    if count >= MAX_MANAGED_FILES || used.saturating_add(bytes) > MAX_MANAGED_BYTES {
        return Err(AppError::new("storage_full", "Assistant file storage is full. Wait for old handles to expire or remove unused draft attachments."));
    }
    Ok(lock)
}

fn plain_entry(entry: &std::fs::DirEntry, directory: bool) -> AppResult<bool> {
    Ok(plain_metadata(&entry.path().symlink_metadata()?, directory))
}

fn plain_metadata(metadata: &std::fs::Metadata, directory: bool) -> bool {
    #[cfg(windows)]
    {
        use std::os::windows::fs::MetadataExt;
        if metadata.file_attributes() & 0x400 != 0 {
            return false;
        }
    }
    if directory { metadata.is_dir() } else { metadata.is_file() }
}

pub(super) fn cleanup(repository: &dyn crate::application::ports::StoreRepository) -> AppResult<()> {
    let workspace = Store::data_dir();
    let managed = workspace.join("mcp-files");
    if !managed.try_exists()? {
        return Ok(());
    }
    let use_lock = storage_lock(&workspace, "mcp-files-use.lock")?;
    if use_lock.try_lock().is_err() {
        return Ok(()); // A tool or import is still holding a managed file.
    }
    let publication = storage_lock(&workspace, "mcp-files-publish.lock")?;
    publication.lock()?;
    let store = repository.read_shared()?;
    cleanup_at(&managed_root(&managed)?, &store, crate::model::now_ts())
}

fn cleanup_at(managed: &Path, store: &Store, now: i64) -> AppResult<()> {
    let references = store.emails.iter()
        .flat_map(|email| email.attachments.iter().filter_map(|file| file.path.as_deref()))
        .chain(store.drafts.iter().flat_map(|draft| draft.attachments.iter().map(String::as_str)))
        .chain(store.outbox.iter().flat_map(|item| item.draft.attachments.iter().map(String::as_str)))
        .chain(store.meetings.iter().filter_map(|meeting| meeting.audio_path.as_deref()));
    let mut keep = HashSet::new();
    for path in references.filter_map(|path| Path::new(path).parent()) {
        match path.canonicalize() {
            Ok(parent) if parent.parent() == Some(managed) => { keep.insert(parent); }
            Ok(_) => {}
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => {
                // A missing reference cannot use an unresolvable alias, but retain an explicitly
                // named managed directory if it is restored while this pass is running.
                if path.parent().and_then(Path::file_name)
                    .is_some_and(|name| name.to_string_lossy().eq_ignore_ascii_case("mcp-files"))
                {
                    if let Some(name) = path.file_name() {
                        keep.insert(managed.join(name));
                    }
                }
            }
            Err(error) => return Err(error.into()),
        }
    }
    let mut expired = Vec::new();
    for entry in std::fs::read_dir(managed)? {
        let entry = entry?;
        let name = entry.file_name();
        let name = name.to_string_lossy();
        if !plain_entry(&entry, false)? {
            continue;
        }
        if name.strip_suffix(".json").is_some_and(id_name) {
            let file = File::open(entry.path())?;
            let mut bytes = vec![];
            file.take(128 * 1024).read_to_end(&mut bytes)?;
            match serde_json::from_slice::<Descriptor>(&bytes) {
                Ok(descriptor) if descriptor.expires_at >= now => {
                    if let Some(parent) = managed.join(descriptor.path).parent() {
                        keep.insert(parent.to_path_buf());
                    }
                }
                Ok(_) => expired.push(entry.path()),
                Err(_) if old_entry(&entry, now)? => expired.push(entry.path()),
                Err(_) => {}
            }
        } else if let Some((id, _)) = name.split_once('.') {
            if id_name(id) && name.ends_with(".tmp") && old_entry(&entry, now)? {
                expired.push(entry.path());
            }
        }
    }
    for entry in std::fs::read_dir(managed)? {
        let entry = entry?;
        let path = entry.path();
        if !id_name(&entry.file_name().to_string_lossy()) || !plain_entry(&entry, true)?
            || keep.contains(&path) || !old_entry(&entry, now)?
        {
            continue;
        }
        // The publish path puts exactly one ordinary payload in a random directory.
        // Do not traverse or delete anything else placed next to it.
        let mut contents = std::fs::read_dir(&path)?;
        if let Some(file) = contents.next().transpose()? {
            if contents.next().is_some() || !plain_entry(&file, false)? {
                continue;
            }
            std::fs::remove_file(file.path())?;
        }
        std::fs::remove_dir(path)?;
    }
    for path in expired {
        std::fs::remove_file(path)?;
    }
    Ok(())
}

fn old_entry(entry: &std::fs::DirEntry, now: i64) -> AppResult<bool> {
    let modified = entry.metadata()?.modified()?;
    Ok(modified.duration_since(std::time::UNIX_EPOCH).is_ok_and(|modified|
        u64::try_from(now).is_ok_and(|now| now.saturating_sub(modified.as_secs()) >= ORPHAN_AGE.as_secs())))
}
pub fn resolve(handle: &str) -> AppResult<PathBuf> {
    resolve_scoped(handle, None)
}
pub fn resolve_scoped(handle: &str, allowed_accounts: Option<&[u32]>) -> AppResult<PathBuf> {
    let id = valid_handle(handle)?;
    let descriptor_path = root()?.join(format!("{id}.json"));
    if descriptor_path.canonicalize()?.parent() != Some(root()?.as_path()) {
        return Err(AppError::new(
            "permission_denied",
            "Invalid file descriptor",
        ));
    }
    let descriptor: Descriptor = serde_json::from_slice(&std::fs::read(descriptor_path)?)?;
    if descriptor.expires_at < crate::model::now_ts() {
        return Err(AppError::new("handle_expired", "Register the file again"));
    }
    if let (Some(allowed), Some(required)) = (allowed_accounts, &descriptor.account_ids) {
        if !required.iter().all(|id| allowed.contains(id)) {
            return Err(AppError::new(
                "permission_denied",
                "This file contains data from accounts outside the active profile",
            ));
        }
    }
    // Only snapshots owned by the managed directory may be resolved.
    let p = root()?.join(descriptor.path).canonicalize()?;
    if !p.starts_with(root()?) {
        return Err(AppError::new(
            "permission_denied",
            "File is outside managed storage",
        ));
    }
    validate_file(&p)?;
    Ok(p)
}
pub fn read(handle: &str, offset: u64, limit: usize) -> AppResult<Value> {
    read_scoped(handle, offset, limit, None)
}
pub fn read_scoped(
    handle: &str,
    offset: u64,
    limit: usize,
    allowed_accounts: Option<&[u32]>,
) -> AppResult<Value> {
    let path = resolve_scoped(handle, allowed_accounts)?;
    let mut file = File::open(&path)?;
    let total = file.metadata()?.len();
    if offset > total {
        return Err(AppError::validation("File offset exceeds size"));
    }
    file.seek(SeekFrom::Start(offset))?;
    let mut bytes = vec![0; limit.clamp(1, 48 * 1024).min((total - offset) as usize)];
    file.read_exact(&mut bytes)?;
    let next = offset + bytes.len() as u64;
    Ok(
        json!({"encoding":"base64","data":base64(&bytes),"offset":offset,"total_bytes":total,"next_offset":(next<total).then_some(next)}),
    )
}
fn base64(bytes: &[u8]) -> String {
    const TABLE: &[u8] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = String::new();
    for c in bytes.chunks(3) {
        let a = c[0] as u32;
        let b = c.get(1).copied().unwrap_or(0) as u32;
        let d = c.get(2).copied().unwrap_or(0) as u32;
        let n = (a << 16) | (b << 8) | d;
        out.push(TABLE[((n >> 18) & 63) as usize] as char);
        out.push(TABLE[((n >> 12) & 63) as usize] as char);
        out.push(if c.len() > 1 {
            TABLE[((n >> 6) & 63) as usize] as char
        } else {
            '='
        });
        out.push(if c.len() > 2 {
            TABLE[(n & 63) as usize] as char
        } else {
            '='
        });
    }
    out
}

#[cfg(test)]
mod tests {
    #[test]
    fn encoding_matches_standard_vectors() {
        assert_eq!(super::base64(b""), "");
        assert_eq!(super::base64(b"f"), "Zg==");
        assert_eq!(super::base64(b"fo"), "Zm8=");
        assert_eq!(super::base64(b"foo"), "Zm9v");
    }
    #[test]
    fn handles_cannot_traverse_directories() {
        for s in ["../secret", "qamille://files/../secret", "C:\\secret", ""] {
            assert!(super::valid_handle(s).is_err());
        }
    }
    #[test]
    fn managed_descriptors_and_payloads_cannot_be_imported_under_broad_roots() {
        use std::path::PathBuf;
        let external = PathBuf::from("workspace");
        let managed = external.join("mcp-files");
        let roots = vec![external.clone(), managed.clone()];
        for path in [managed.join("grant.json"), managed.join("payload.ics")] {
            assert_eq!(
                super::allowed_import(&path, &managed, &roots).unwrap_err().code,
                "permission_denied"
            );
        }
        assert!(super::allowed_import(&external.join("import.ics"), &managed, &roots).is_ok());
    }
    #[test]
    fn export_names_cannot_resolve_to_parent_or_current_directory() {
        for name in ["", ".", ".."] {
            assert_eq!(super::safe_name(name), "file");
        }
        assert_eq!(super::safe_name("../private.ics"), ".._private.ics");
    }

    #[test]
    fn expiry_removes_unused_files_without_breaking_an_existing_draft() {
        use super::{Descriptor, Store, cleanup_at, token};
        let root = std::env::temp_dir().join(format!("qamille-mcp-cleanup-{}", token().unwrap()));
        std::fs::create_dir(&root).unwrap();
        let root = root.canonicalize().unwrap();
        let now = crate::model::now_ts() + 7200;
        let payload = |expires_at| {
            let directory = root.join(token().unwrap());
            std::fs::create_dir(&directory).unwrap();
            let file = directory.join("report.txt");
            std::fs::write(&file, b"report").unwrap();
            let descriptor = root.join(format!("{}.json", token().unwrap()));
            std::fs::write(&descriptor, serde_json::to_vec(&Descriptor {
                path: file.strip_prefix(&root).unwrap().to_path_buf(),
                name: "report.txt".into(),
                mime_type: "text/plain".into(),
                expires_at,
                account_ids: None,
            }).unwrap()).unwrap();
            (file, descriptor)
        };
        let (expired_file, expired_handle) = payload(now - 1);
        let (draft_file, expired_draft_handle) = payload(now - 1);
        let (live_file, live_handle) = payload(now + 1);
        let mut store = Store::default();
        store.drafts.push(crate::model::Draft {
            attachments: vec![draft_file.to_string_lossy().into_owned()],
            ..Default::default()
        });

        cleanup_at(&root, &store, now).unwrap();
        assert!(!expired_file.exists() && !expired_handle.exists());
        assert!(draft_file.exists() && !expired_draft_handle.exists());
        assert!(live_file.exists() && live_handle.exists());
        std::fs::remove_dir_all(&root).unwrap();
    }
}
