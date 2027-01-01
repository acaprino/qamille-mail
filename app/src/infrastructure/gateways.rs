use super::{ai, oauth, rag, secret};
#[cfg(test)]
use super::mail;
#[cfg(test)]
use crate::domain::model::Account;
use crate::application::{AppError, AppResult, ports::*};
use crate::domain::model::{Category, Email, Settings, Store};
use crate::domain::{retrieval::WordIndex, search::ParsedQuery};
use std::sync::{Arc, atomic::AtomicBool};

pub struct SystemClock;
impl Clock for SystemClock {
    fn regional(&self, settings: &Settings) -> RegionalSettings {
        RegionalSettings { time_zone: super::timezone::resolved_timezone(settings), locale: super::timezone::resolved_locale(settings), warning: super::timezone::timezone_warning(settings) }
    }
    fn now_ms(&self) -> i64 {
        chrono::Utc::now().timestamp_millis()
    }
    fn now(&self) -> i64 {
        crate::domain::model::now_ts()
    }
}

pub struct LocalAttachments;
impl AttachmentGateway for LocalAttachments {
    fn persistent_paths(&self, paths: &[String]) -> AppResult<Vec<String>> {
        let root = Store::data_dir();
        paths.iter().map(|path| super::portable_files::persistent_path(path, &root)).collect()
    }
    fn snapshot_outgoing(&self, paths:&[String], key:&str)->AppResult<Vec<String>> {
        snapshot_outgoing_in(&Store::data_dir().join("outbox-files"), paths, key)
    }
    fn cleanup_cache(&self, store: &Store) -> AppResult<()> {
        super::mail_cache::cleanup(&Store::data_dir().join("attachments"), store)
    }
    fn read_bytes(&self, attachment: &crate::model::Attachment) -> AppResult<Vec<u8>> {
        if let Some(path) = &attachment.path {
            return std::fs::read(path).map_err(|_| AppError::storage(format!("Attachment unavailable: {}", attachment.name)));
        }
        attachment.inline_text.as_ref().map(|text| text.as_bytes().to_vec())
            .ok_or_else(|| AppError::storage(format!("Attachment unavailable: {}", attachment.name)))
    }
    fn total_size(&self, paths: &[String]) -> AppResult<u64> {
        let mut size = 0u64;
        for path in paths {
            let metadata = std::fs::metadata(path).map_err(|_| {
                AppError::validation(
                    "An attachment is no longer available. Remove it or attach it again.",
                )
            })?;
            if !metadata.is_file() {
                return Err(AppError::validation("Attachments must be files"));
            }
            size = size.saturating_add(metadata.len());
        }
        Ok(size)
    }
    fn text_from_bytes(&self, name: &str, bytes: &[u8]) -> AppResult<String> {
        super::search_support::bytes_attachment_text(name, bytes).map_err(AppError::validation)
    }
    fn read_text(&self, attachment: &crate::model::Attachment) -> AppResult<String> {
        super::search_support::cached_attachment_text(attachment).ok_or_else(|| AppError::external(format!("Attachment text unavailable: {}", attachment.name)))
    }
}

fn snapshot_outgoing_in(root: &std::path::Path, paths: &[String], key: &str) -> AppResult<Vec<String>> {
    use sha2::{Digest, Sha256};
    use std::io::Write;
    let folder = root.join(format!("{:x}", Sha256::digest(key.as_bytes())));
    let mut output = Vec::new();
    for (index, path) in paths.iter().enumerate() {
        let bytes = std::fs::read(path)
            .map_err(|_| AppError::validation("An outgoing attachment is unavailable"))?;
        // Keep disambiguation in the directory: mail providers use the basename
        // as the visible attachment filename.
        let name = std::path::Path::new(path).file_name()
            .ok_or_else(|| AppError::validation("Invalid attachment name"))?;
        let target_folder = folder.join(format!("{index}-{:x}", Sha256::digest(&bytes)));
        std::fs::create_dir_all(&target_folder)?;
        let target = target_folder.join(name);
        if target.exists() {
            if std::fs::read(&target)? != bytes {
                return Err(AppError::storage("An outgoing attachment snapshot has changed"));
            }
        } else {
            let mut file = std::fs::OpenOptions::new().write(true).create_new(true).open(&target)?;
            file.write_all(&bytes)?;
            file.sync_all()?;
        }
        output.push(target.to_string_lossy().into_owned());
    }
    Ok(output)
}

#[cfg(test)]
mod outgoing_snapshot_tests {
    use super::*;

    #[test]
    fn snapshot_preserves_mime_filenames_and_duplicate_basenames() {
        let root = std::env::temp_dir().join(format!(
            "qamille-attachment-names-{}-{}", std::process::id(),
            std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos()
        ));
        let first = root.join("first");
        let second = root.join("second");
        std::fs::create_dir_all(&first).unwrap();
        std::fs::create_dir_all(&second).unwrap();
        let a = first.join("report.pdf");
        let b = second.join("report.pdf");
        std::fs::write(&a, b"first report").unwrap();
        std::fs::write(&b, b"second report").unwrap();
        let paths = vec![a.to_string_lossy().into_owned(), b.to_string_lossy().into_owned()];
        let snapshots = snapshot_outgoing_in(&root.join("snapshots"), &paths, "draft-1").unwrap();
        assert_ne!(snapshots[0], snapshots[1]);
        assert_eq!(std::fs::read(&snapshots[0]).unwrap(), b"first report");
        assert_eq!(std::fs::read(&snapshots[1]).unwrap(), b"second report");

        let message = mail::Outgoing {
            from_alias: None,
            message_id: None, to: vec!["recipient@example.test".into()], cc: vec![], bcc: vec![],
            subject: "Synthetic attachment".into(), body: "Body".into(), html: None,
            in_reply_to: None, references: vec![], attachments: snapshots.clone(),
        };
        let account = Account { email: "sender@example.test".into(), ..Default::default() };
        let mime = String::from_utf8(mail::build_message(&account, "Sender", &message).unwrap().formatted()).unwrap();
        assert_eq!(mime.matches("filename=\"report.pdf\"").count(), 2);

        std::fs::write(&a, b"newer report").unwrap();
        let newer = snapshot_outgoing_in(&root.join("snapshots"), &paths, "draft-1").unwrap();
        assert_ne!(snapshots[0], newer[0]);
        assert_eq!(std::fs::read(&snapshots[0]).unwrap(), b"first report");
        assert_eq!(std::fs::read(&newer[0]).unwrap(), b"newer report");
        assert_eq!(newer[1], snapshots[1]);
    }
}

pub struct KeyringSecrets;
/// A vault message with its code (`vault_codes`), for the interface to word it.
pub fn vault_error(message: String) -> AppError {
    AppError::new(secret::error_code(&message), message)
}
impl SecretStore for KeyringSecrets {
    fn get(&self, key: &str) -> AppResult<String> {
        secret::get_result(key).map_err(vault_error)
    }
    fn set(&self, key: &str, value: &str) -> AppResult<()> {
        secret::set(key, value).map_err(vault_error)
    }
    fn settings_credentials(&self, receipt: Option<&str>) -> AppResult<(String, String)> {
        secret::settings_credentials(receipt).map_err(|error| {
            if error == secret::SETTINGS_CHANGED { AppError::new("settings_changed", error) }
            else { vault_error(error) }
        })
    }
    fn replace_many(&self, updates: &[(&str, &str)]) -> AppResult<Vec<String>> {
        secret::replace_many(updates).map_err(vault_error)
    }
    fn settle_settings_credentials(&self, receipt: &str, _: bool) -> AppResult<()> {
        secret::settle_settings_credentials(receipt).map_err(vault_error)
    }
    fn check_writable(&self) -> AppResult<()> {
        secret::check_writable().map_err(vault_error)
    }
    fn set_aside_notice(&self) -> Option<String> {
        secret::set_aside_notice()
    }
}

pub use super::providers::gmail::GmailGateway;

pub struct GoogleOAuth;
impl GoogleIdentity for GoogleOAuth {
    fn client_credentials(&self, client_id: &str, client_secret: &str) -> AppResult<(String, String)> {
        super::google_oauth_config::credentials(client_id, client_secret)
    }
    fn sign_in(&self, client_id: &str, client_secret: &str, login_hint: &str) -> AppResult<GoogleGrant> {
        oauth::sign_in(client_id, client_secret, oauth::SCOPE, login_hint).map_err(AppError::external)
    }
    fn reconnect_imap(&self, client_id: &str, client_secret: &str, email: &str) -> AppResult<GoogleGrant> {
        oauth::sign_in(client_id, client_secret, oauth::IMAP_SCOPE, email).map_err(AppError::external)
    }
    fn cancel_sign_in(&self) {
        oauth::cancel_sign_in();
    }
    fn sign_in_page(&self) -> Option<String> {
        oauth::sign_in_page()
    }
}

/// Search over the local index; vectors and passages come from the compute gateway.
pub struct LocalSearch {
    compute: Arc<dyn crate::application::compute::ComputeGateway>,
    notices: Arc<super::compute_factory::Notices>,
    room: super::rag_segments::Room,
}
impl LocalSearch {
    pub fn new(compute: Arc<dyn crate::application::compute::ComputeGateway>) -> Self {
        Self::with_notices(compute, super::compute_factory::notices())
    }
    /// With the notices of a factory of its own (tests).
    pub fn with_notices(compute: Arc<dyn crate::application::compute::ComputeGateway>, notices: Arc<super::compute_factory::Notices>) -> Self {
        Self { compute, notices, room: Default::default() }
    }
    /// The gateway of this moment: one operation keeps it to the end (D3).
    fn gateway(&self) -> Arc<dyn crate::application::compute::ComputeGateway> {
        crate::application::compute::pinned(&self.compute)
    }
    /// The search, without the notices of what it does not cover ([`rag::search_disk_reported`]).
    pub fn search_reported(&self, store: &Store, query: &ParsedQuery, limit: usize) -> AppResult<SearchReport> {
        let compute = self.gateway();
        let found = rag::search_disk_reported(store, query, limit, &*compute).map_err(AppError::external)?;
        let hits = found
            .hits
            .into_iter()
            .map(|hit| {
                let email = store.email(hit.email_id);
                let attachment = email
                    .filter(|_| hit.attachment_id != 0)
                    .and_then(|email| email.attachments.iter().find(|file| file.id == hit.attachment_id))
                    .map(|file| SearchAttachment {
                        id: file.id,
                        name: file.name.clone(),
                    });
                SearchHit {
                    email_id: hit.email_id,
                    score: hit.score,
                    passage: hit.passage,
                    subject: email.map(|email| email.subject.clone()),
                    attachment,
                }
            })
            .collect();
        Ok(SearchReport { hits, coverage: found.coverage, missing: found.missing, question: found.question })
    }
}
impl Default for LocalSearch {
    /// The gateway of this process (`compute_factory::routed`).
    fn default() -> Self {
        Self::new(super::compute_factory::routed())
    }
}
const SEMANTIC_NOTICE: &str = "semantic-unavailable";
impl SearchGateway for LocalSearch {
    fn words(&self, accounts: &[u32], query: &ParsedQuery, ranked: bool) -> AppResult<WordIndex> {
        super::lexical_index::words(&Store::data_dir(), accounts, query, ranked)
    }
    fn index_document(&self, _: &Store, content: &crate::application::indexing_ports::IndexContent, cancel: &AtomicBool) -> AppResult<crate::application::indexing_ports::DocumentIndexReport> {
        super::rag_segments::index_document(content, cancel, &*self.gateway(), &self.room)
    }
    fn index_lexical(&self, _: &Store, content: &crate::application::indexing_ports::IndexContent, cancel: &AtomicBool) -> AppResult<crate::application::indexing_ports::DocumentIndexReport> {
        super::rag_segments::index_lexical(content, cancel, &self.room)
    }
    /// What the results do not cover is said once, until it changes (D8).
    fn search(&self, store: &Store, query: &ParsedQuery, limit: usize) -> AppResult<SearchReport> {
        let report = self.search_reported(store, query, limit)?;
        use crate::application::compute::{INDEX_UNREADABLE, REINDEX_NOTICE, SEMANTIC_PARTIAL, SEMANTIC_PARTIAL_MESSAGE, SEMANTIC_UNAVAILABLE_MESSAGE};
        let notice = report.missing.as_ref().map(|error| match error.code {
            INDEX_UNREADABLE => (INDEX_UNREADABLE, REINDEX_NOTICE),
            SEMANTIC_PARTIAL => (SEMANTIC_PARTIAL, SEMANTIC_PARTIAL_MESSAGE),
            _ => (SEMANTIC_NOTICE, SEMANTIC_UNAVAILABLE_MESSAGE),
        });
        for key in [INDEX_UNREADABLE, SEMANTIC_PARTIAL, SEMANTIC_NOTICE] {
            if notice.is_none_or(|(current, _)| current != key) {
                self.notices.forget(key);
            }
        }
        if let Some((key, message)) = notice {
            self.notices.once(key, message);
        }
        Ok(report)
    }
    fn installed(&self) -> bool {
        rag::model_installed(&*self.gateway())
    }
    fn needs_server(&self) -> bool {
        matches!(self.gateway().health(), Err(e) if e.code == crate::application::compute::codes::NOT_CONNECTED)
    }
    /// Whether vectors can be made now. A device the server refuses (`401`, A8) and a server with
    /// another space than the account's vectors (D4) stop its indexing; the second is said once per
    /// pair of spaces.
    fn semantic_readiness(&self, account: u32) -> AppResult<bool> {
        use crate::application::compute::codes;
        let compute = self.gateway();
        let profile = match compute.embedding_profile() {
            Ok(profile) => profile,
            Err(error) if error.code == codes::UNAUTHORIZED => return Err(AppError::new(super::rag_segments::COMPUTE_UNAUTHORIZED, error.message)),
            // A pause, no session or a server that does not embed: words only for now, the
            // vectors follow (EX-3).
            Err(error) => {
                // Waiting does not mend a profile that this app cannot work with: said once.
                if error.code == codes::INVALID_ANSWER && compute.health().is_ok_and(|health| health.embedding_refused.is_some()) {
                    self.notices.once(&format!("profile:{}:{}", compute.identity(), error.message), &error.message);
                }
                return Ok(false);
            }
        };
        match super::vector_index::confirmed_space(&Store::data_dir(), account) {
            Ok(Some(confirmed)) if confirmed != profile.space => {
                let message = crate::application::compute::MODEL_MISMATCH_MESSAGE;
                self.notices.once(&format!("mismatch:{}:{}:{}", compute.identity(), confirmed.id, profile.space.id), message);
                Err(AppError::new(codes::MODEL_MISMATCH, message))
            }
            // An index that cannot be read is set aside by the maintenance; the words go on.
            Err(error) if error.code != crate::application::compute::INDEX_UNREADABLE => Err(error),
            Err(_) => Ok(false),
            Ok(_) => Ok(rag::model_installed(&*compute)),
        }
    }
    fn adopt_vectors(&self) -> AppResult<bool> {
        super::vector_index::adopt(&Store::data_dir())
    }
    fn vector_coverage(&self, account: u32) -> crate::domain::indexing::VectorCoverage {
        super::vector_index::coverage(&Store::data_dir(), account)
    }
    fn indexed_sources(&self, account: u32) -> IndexedSources {
        let root = Store::data_dir();
        let words = super::lexical_index::indexed_contents(&root, account);
        // The space index contains the message IDs. No vector or message body is loaded.
        let semantic = super::vector_index::VectorIndex::open(&root, account).and_then(|index| {
            if let Some(index) = index && let Some(space) = index.confirmed()? {
                return index.ready(&space, false).map(|ids| ids.into_iter().collect());
            }
            Ok(Default::default())
        });
        IndexedSources { words, semantic: semantic.ok() }
    }
    fn images_to_embed(&self, account: u32, limit: usize) -> AppResult<Vec<u64>> {
        // No server, no profile or no images: there is nothing to do now.
        let Some(profile) = self.gateway().embedding_profile().ok().filter(|profile| profile.images) else { return Ok(Vec::new()) };
        let index = super::vector_index::VectorIndex::open(&Store::data_dir(), account);
        match index.and_then(|index| index.map_or(Ok(Vec::new()), |index| index.without_images(&profile.space, limit))) {
            // The maintenance sets it aside.
            Err(error) if error.code == crate::application::compute::INDEX_UNREADABLE => Ok(Vec::new()),
            images => images,
        }
    }
    fn rebuild_vectors(&self, redo: &mut dyn FnMut(&std::collections::HashSet<u64>) -> AppResult<()>) -> AppResult<()> {
        let root = Store::data_dir();
        let profile = self.gateway().embedding_profile()?;
        // The vectors that an older version saved count as well.
        while super::vector_index::adopt(&root)? {}
        redo(&super::vector_index::ready(&root, &profile)?)?;
        super::vector_index::confirm(&root, &profile.space)
    }
    fn install_status(&self) -> ModelInstallStatus {
        use crate::application::compute::codes;
        let health = match self.gateway().health() {
            Ok(health) => health,
            Err(error) => return ModelInstallStatus { reason: Some(error.code), ..Default::default() },
        };
        // The same readiness check as the indexer. A model marked ready may have
        // advertised a profile this client cannot use.
        if health.embedding_refused.is_some() {
            return ModelInstallStatus { reason: Some(codes::INVALID_ANSWER), ..Default::default() };
        }
        let Some(model) = health.search_model() else {
            return ModelInstallStatus { reason: Some("no_search_model"), ..Default::default() };
        };
        let reason = match model.state.as_str() {
            _ if health.embedding_ready() => None,
            "downloading" => Some(codes::MODEL_DOWNLOADING),
            "missing" => Some(codes::MODEL_MISSING),
            _ => Some(codes::INVALID_ANSWER),
        };
        ModelInstallStatus {
            installed: reason.is_none(),
            reason,
            running: model.state == "downloading",
            done_bytes: model.done_bytes,
            total_bytes: model.total_bytes,
            error: model.error.clone(),
        }
    }
}

pub struct ConfiguredAssistant;
impl AssistantGateway for ConfiguredAssistant {
    fn summarize(&self, s: &Settings, kind: &str, text: &str) -> AppResult<String> {
        ai::summarize(s, kind, text).map_err(AppError::external)
    }
    fn reply(&self, s: &Settings, e: &Email, instruction: &str) -> AppResult<String> {
        ai::generate_reply(s, e, instruction).map_err(AppError::external)
    }
    fn ask(&self, s: &Settings, q: &str, context: &str) -> AppResult<String> {
        ai::ask_assistant(s, q, context).map_err(AppError::external)
    }
    fn generator(&self, s: &Settings) -> Option<crate::domain::summary::Generator> {
        ai::generator(s)
    }
    fn room(&self, s: &Settings) -> usize {
        ai::assistant_room(s)
    }
    fn classify(
        &self,
        s: &Settings,
        e: &Email,
        labels: &[String],
    ) -> AppResult<(Category, Vec<String>)> {
        Ok(ai::classify(s, e, labels))
    }
}
