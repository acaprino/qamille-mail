use super::{AppError, AppResult};
use crate::domain::activity::{
    ACTIVITY_RETENTION_MS, ActivityEntry, ActivityFilter, ActivityOutcome, NewActivity,
};
use crate::domain::contact_view::Correspondents;
use crate::domain::embedding::VectorSpace;
use crate::domain::model::{Account, Attachment, Category, Email, Settings, Store};
use crate::domain::retrieval::{Coverage, WordIndex};
use crate::domain::summary::{Generator, Source, Summary};

/// Atomic read-modify-write of the mail aggregate. An adapter must invoke the
/// operation once and commit only on Ok. Network work must stay outside it.
pub trait StoreRepository: Send + Sync {
    fn read(&self) -> AppResult<Store>;
    /// Only a workspace-wide grant includes its shared (unowned) address book.
    fn includes_local_contacts(&self) -> bool { true }
    /// The committed store, shared and read-only: an adapter that can keep it between writes avoids
    /// a read per call. The messages of a store may still be in the archive (`Emails`): read later,
    /// they are as they are then, perhaps newer than the rest.
    fn read_shared(&self) -> AppResult<std::sync::Arc<Store>> {
        self.read().map(std::sync::Arc::new)
    }
    /// The committed store with its messages as they are now, however long it is kept: for work that
    /// plans on them, asks a server and then compares. Not to be kept longer, because the store cannot
    /// fold its log meanwhile.
    fn read_pinned(&self) -> AppResult<std::sync::Arc<Store>> {
        self.read_shared()
    }
    /// A number that moves with every committed change, by any process, read without the store:
    /// a process that only waits for work looks at this instead of at the mailbox. `None` when the
    /// adapter has no such number, and the caller has to read.
    fn version(&self) -> AppResult<Option<i64>> { Ok(None) }
    /// The people seen in the mail of each account.
    fn correspondents(&self) -> AppResult<std::sync::Arc<Correspondents>> {
        Ok(std::sync::Arc::new(Correspondents::of(&self.read_shared()?.emails)?))
    }
    /// Lets go of the committed store kept for `read_shared` when nothing asked for it for `idle`;
    /// the next read loads it again. For a process nobody is using right now.
    fn release_memory(&self, _idle: std::time::Duration) {}
    fn transaction(&self, operation: &mut dyn FnMut(&mut Store) -> AppResult<()>) -> AppResult<()>;
    /// Inserts or enriches metadata-only rows of one account (history,
    /// indexing, server search): a known message, by `same_message`, keeps its
    /// local state and gains identity and location (`merge_remote`); a new one
    /// gets an id. One transaction; rows that would not fit the quota fail it.
    fn upsert_remote_metadata(&self, account_id: u32, rows: Vec<Email>) -> AppResult<UpsertOutcome> {
        let mut outcome = UpsertOutcome::default();
        self.transaction(&mut |store| {
            let (inserted, enriched) = crate::domain::mail_identity::merge_rows(store, account_id, &rows);
            outcome = UpsertOutcome { inserted, enriched };
            Ok(())
        })?;
        Ok(outcome)
    }
    /// Measured auxiliary bytes owned by messages (e.g. semantic vectors).
    fn message_storage_bytes(&self, _store: &Store) -> AppResult<std::collections::HashMap<u64, u64>> {
        Ok(std::collections::HashMap::new())
    }
    /// Unique workspace-owned draft files, excluding bytes already charged elsewhere.
    fn draft_storage_bytes(&self, _store: &Store) -> AppResult<std::collections::HashMap<u32, crate::domain::storage::DraftStorageBytes>> {
        Ok(std::collections::HashMap::new())
    }
    /// Removes only rebuildable entries whose source no longer exists locally.
    fn reconcile_storage(&self) -> AppResult<()> { Ok(()) }
    /// Committed changes from OTHER processes since `since` (exclusive), in
    /// feed order (Task 4.3, EX-005). Rows of the calling process are omitted:
    /// its writers already announced them. The default is an empty feed — the
    /// JSON-store era, where the interim scheduler cap in the desktop bridges
    /// cross-process deadlines instead.
    fn poll_change_feed(&self, _since: i64) -> AppResult<Vec<ChangeFeedRow>> { Ok(Vec::new()) }
    /// The feed's current tail: a poller starts here instead of replaying a
    /// history it has no context for.
    fn change_feed_head(&self) -> AppResult<i64> { Ok(0) }
    /// Fold the write-ahead log, return free pages and prune the feed. For the
    /// maintenance job only (Task 4.3 wiring of review 4.2 minor 3); stores
    /// without a log do nothing.
    fn storage_checkpoint(&self) -> AppResult<()> { Ok(()) }
    /// One short step of the work that keeps the conversations beside the mail: building them for a
    /// mailbox that has none, moving those whose snooze or reminder is over. `true` when there is
    /// more to do. For the maintenance job only; no server and no model takes part in it.
    fn maintain_conversations(&self, _now: i64) -> AppResult<bool> { Ok(false) }
    /// The activity log of this store's data directory (centro attività), or `None` when the store
    /// keeps none (a preview, or a test double). The log lives in its own file whatever engine the
    /// mail store runs on; the methods below all go through it.
    fn activity_log(&self) -> Option<&dyn ActivityStore> { None }
    /// Whether this store keeps a history; the UI says so when it does not.
    fn activity_supported(&self) -> bool { self.activity_log().is_some() }
    /// Appends one row at `at_ms` and returns its `seq`; `None` when the store keeps no log.
    fn append_activity(&self, entry: &NewActivity, at_ms: i64) -> AppResult<Option<i64>> {
        match self.activity_log() {
            Some(log) => log.append(entry, at_ms).map(Some),
            None => Ok(None),
        }
    }
    /// Sets the outcome (and the detail, when given) of the row whose `undo_id` matches and
    /// returns its `seq`; `None` when no row matches. The only update the log allows.
    fn set_activity_outcome(
        &self,
        undo_id: u64,
        outcome: ActivityOutcome,
        detail: Option<&str>,
    ) -> AppResult<Option<i64>> {
        match self.activity_log() {
            Some(log) => log.set_outcome(undo_id, outcome, detail),
            None => Ok(None),
        }
    }
    /// Newest first; `before_seq` is exclusive.
    fn activity_page(
        &self,
        before_seq: Option<i64>,
        limit: u32,
        filter: ActivityFilter,
    ) -> AppResult<Vec<ActivityEntry>> {
        match self.activity_log() {
            Some(log) => log.page(before_seq, limit, filter),
            None => Ok(Vec::new()),
        }
    }
    /// The newest row whose code is one of `codes` for this account (`None` matches the rows
    /// without an account).
    fn last_activity(&self, codes: &[&str], account_id: Option<u32>) -> AppResult<Option<ActivityEntry>> {
        match self.activity_log() {
            Some(log) => log.last(codes, account_id),
            None => Ok(None),
        }
    }
    /// When the user last opened the panel or the page; 0 before the first time.
    fn activity_seen_ms(&self) -> AppResult<i64> {
        match self.activity_log() {
            Some(log) => log.seen_ms(),
            None => Ok(0),
        }
    }
    fn set_activity_seen_ms(&self, at_ms: i64) -> AppResult<()> {
        match self.activity_log() {
            Some(log) => log.set_seen_ms(at_ms),
            None => Ok(()),
        }
    }
    /// Error rows and failed actions that changed after the seen marker.
    fn unseen_activity_errors(&self) -> AppResult<u32> {
        match self.activity_log() {
            Some(log) => log.unseen_errors(),
            None => Ok(0),
        }
    }
    /// The activity feed's tail: a poller starts here instead of replaying history.
    fn activity_feed_head(&self) -> AppResult<i64> {
        match self.activity_log() {
            Some(log) => log.feed_head(),
            None => Ok(0),
        }
    }
    /// The rows OTHER processes wrote or changed since `since`, and the new cursor. The
    /// desktop's poller turns them into `ActivityChanged` (the MCP process has no UI).
    fn poll_activity_feed(&self, since: i64) -> AppResult<(i64, Vec<u64>)> {
        match self.activity_log() {
            Some(log) => log.feed_since(since, std::process::id()),
            None => Ok((since, Vec::new())),
        }
    }
    /// Drops the rows older than [`ACTIVITY_RETENTION_MS`]; for the maintenance job.
    fn prune_activity(&self, now_ms: i64) -> AppResult<()> {
        match self.activity_log() {
            Some(log) => log.prune(now_ms - ACTIVITY_RETENTION_MS),
            None => Ok(()),
        }
    }
}

/// The activity log's storage (centro attività), implemented by `infrastructure::activity_db`.
/// Every method is one short operation; see `StoreRepository` for what each is for.
pub trait ActivityStore: Send + Sync {
    fn append(&self, entry: &NewActivity, at_ms: i64) -> AppResult<i64>;
    fn set_outcome(
        &self,
        undo_id: u64,
        outcome: ActivityOutcome,
        detail: Option<&str>,
    ) -> AppResult<Option<i64>>;
    fn page(
        &self,
        before_seq: Option<i64>,
        limit: u32,
        filter: ActivityFilter,
    ) -> AppResult<Vec<ActivityEntry>>;
    fn last(&self, codes: &[&str], account_id: Option<u32>) -> AppResult<Option<ActivityEntry>>;
    fn seen_ms(&self) -> AppResult<i64>;
    fn set_seen_ms(&self, at_ms: i64) -> AppResult<()>;
    fn unseen_errors(&self) -> AppResult<u32>;
    fn feed_head(&self) -> AppResult<i64>;
    fn feed_since(&self, since: i64, exclude_pid: u32) -> AppResult<(i64, Vec<u64>)>;
    fn prune(&self, before_ms: i64) -> AppResult<()>;
}

/// One committed cross-process change (SQLite change feed, Task 4.3).
#[derive(Clone, Debug, PartialEq)]
pub struct ChangeFeedRow {
    /// Feed position; a poller advances its cursor with it.
    pub seq: i64,
    /// What changed, in the `AppEvent` kebab-case vocabulary where one exists
    /// (`email-changed`, `drafts-changed`, `undo-changed`, `outbox-changed`,
    /// `accounts-changed`).
    pub kind: String,
    pub account_id: Option<u32>,
    /// The record ids the transaction touched (changed or deleted).
    pub ids: Vec<u64>,
}
impl ChangeFeedRow {
    /// The local UI events one row from another process announces (EX-005).
    /// Kinds a poller cannot synthesize from ids alone (undo rows carry whole
    /// actions; accounts and settings refresh through their own surfaces) map
    /// to nothing; the poller wakes the scheduler separately.
    pub fn events(&self) -> Vec<super::events::AppEvent> {
        use super::events::AppEvent;
        match (self.kind.as_str(), self.account_id) {
            ("email-changed", Some(account_id)) => vec![
                AppEvent::EmailChanged {
                    account_id,
                    ids: self.ids.clone(),
                },
                AppEvent::CountsChanged { account_id },
            ],
            ("drafts-changed", _) => vec![AppEvent::DraftsChanged {
                ids: self.ids.clone(),
            }],
            _ => Vec::new(),
        }
    }
}

/// Single outlet for UI events. Services build `AppEvent`s inside their writer
/// and `ServiceContext::update_with_events` hands them over after the commit.
pub trait EventSink: Send + Sync {
    fn emit(&self, event: super::events::AppEvent);
}

/// Sink that drops every event: tests, MCP and any context without a UI.
pub struct NullSink;
impl EventSink for NullSink {
    fn emit(&self, _event: super::events::AppEvent) {}
}

pub(crate) const STAGED_SETTINGS_CREDENTIALS: &str = "settings-credentials-staged";

#[derive(serde::Serialize, serde::Deserialize)]
pub struct SettingsCredentials {
    pub receipt: String,
    pub ai_key: Option<String>,
    pub google_client_secret: Option<String>,
    #[serde(default)]
    pub(crate) mailbox: Option<(String, String)>,
}

impl SettingsCredentials {
    pub(crate) fn new(ai_key: Option<String>, google_client_secret: Option<String>) -> AppResult<Self> {
        let mut receipt = [0u8; 24];
        getrandom::fill(&mut receipt).map_err(|_| super::AppError::storage("Cannot identify the credential update"))?;
        Ok(Self {
            receipt: receipt.iter().map(|byte| format!("{byte:02x}")).collect(),
            ai_key,
            google_client_secret,
            mailbox: None,
        })
    }

    pub(crate) fn values(&self) -> impl Iterator<Item = (&str, &str)> {
        [(AI_KEY, self.ai_key.as_deref()), (GOOGLE_SECRET, self.google_client_secret.as_deref())]
            .into_iter().filter_map(|(name, value)| value.map(|value| (name, value)))
            .chain(self.mailbox.iter().map(|(key, value)| (key.as_str(), value.as_str())))
    }
}

impl Drop for SettingsCredentials {
    fn drop(&mut self) {
        use zeroize::Zeroize;
        self.ai_key.zeroize();
        self.google_client_secret.zeroize();
        if let Some((_, secret)) = &mut self.mailbox { secret.zeroize(); }
    }
}

pub trait SecretStore: Send + Sync {
    fn get(&self, key: &str) -> AppResult<String>;
    fn set(&self, key: &str, value: &str) -> AppResult<()>;
    /// Reads the credentials matching the caller's settings snapshot.
    fn settings_credentials(&self, _receipt: Option<&str>) -> AppResult<(String, String)> {
        Ok((self.get(AI_KEY)?, self.get(GOOGLE_SECRET)?))
    }
    /// Applies a set of credentials together and returns the previous values, in the same order.
    fn replace_many(&self, updates: &[(&str, &str)]) -> AppResult<Vec<String>> {
        let old: Vec<_> = updates.iter().map(|(key, _)| self.get_for_sign_in(key)).collect::<AppResult<_>>()?;
        for (index, (key, value)) in updates.iter().enumerate() {
            if let Err(error) = self.set(key, value) {
                for ((key, _), old) in updates[..index].iter().zip(&old) {
                    self.set(key, old)?;
                }
                return Err(error);
            }
        }
        Ok(old)
    }
    fn stage_settings_credentials(&self, changes: &SettingsCredentials) -> AppResult<()> {
        let encoded = zeroize::Zeroizing::new(serde_json::to_string(changes)?);
        self.set(STAGED_SETTINGS_CREDENTIALS, &encoded)
    }
    fn settle_settings_credentials(&self, receipt: &str, committed: bool) -> AppResult<()> {
        let encoded = zeroize::Zeroizing::new(self.get(STAGED_SETTINGS_CREDENTIALS)?);
        if encoded.is_empty() {
            return Ok(());
        }
        let changes: SettingsCredentials = serde_json::from_str(&encoded)?;
        if changes.receipt != receipt {
            return Ok(());
        }
        let mut updates: Vec<_> = changes.values().filter(|_| committed).collect();
        updates.push((STAGED_SETTINGS_CREDENTIALS, ""));
        let _previous = zeroize::Zeroizing::new(self.replace_many(&updates)?);
        Ok(())
    }
    /// Removes the value: `get` answers empty afterwards. The vault removes a key set to empty.
    fn remove(&self, key: &str) -> AppResult<()> {
        self.set(key, "")
    }
    /// Before a sign-in that ends in `set`: an error when that `set` would be refused (credentials
    /// that a transfer passphrase opens, damaged files), so no login or device is made for nothing.
    fn check_writable(&self) -> AppResult<()> {
        Ok(())
    }
    /// A value read for a sign-in the person starts. Credentials of another Windows user or
    /// computer, with no passphrase to open them, read as empty: the sign-in goes on, and its
    /// `set` sets the old credentials aside. Every other error stays an error.
    fn get_for_sign_in(&self, key: &str) -> AppResult<String> {
        match self.get(key) {
            Err(error) if error.code == super::error::vault_codes::FOREIGN => Ok(String::new()),
            result => result,
        }
    }
    /// The folder a sign-in set the old credentials aside in, until the person was told.
    fn set_aside_notice(&self) -> Option<String> {
        None
    }
}

#[derive(Clone, serde::Serialize)]
pub struct RegionalSettings { pub time_zone: String, pub locale: String, pub warning: Option<String> }

pub trait Clock: Send + Sync {
    fn regional(&self, settings: &Settings) -> RegionalSettings {
        let requested = if settings.time_zone.is_empty() { "UTC" } else { &settings.time_zone };
        let valid = requested.parse::<chrono_tz::Tz>().is_ok();
        RegionalSettings {
            time_zone: if valid { requested.into() } else { "UTC".into() },
            locale: if settings.locale.is_empty() { "en-US".into() } else { settings.locale.clone() },
            warning: (!valid).then(|| "Fuso non riconosciuto: uso UTC / Unknown time zone: using UTC".into()),
        }
    }
    fn now(&self) -> i64;
    fn now_ms(&self) -> i64 {
        self.now() * 1000
    }
}

pub trait AttachmentGateway: Send + Sync {
    /// Stable workspace-owned attachment identities, independent of a machine's folder path.
    fn persistent_paths(&self, paths: &[String]) -> AppResult<Vec<String>> { Ok(paths.to_vec()) }
    /// Preserve outgoing attachment bytes in managed storage before a delivery is queued.
    fn snapshot_outgoing(&self, paths:&[String], _key:&str)->AppResult<Vec<String>> { Ok(paths.to_vec()) }
    fn cleanup_cache(&self, _store: &Store) -> AppResult<()> { Ok(()) }
    fn total_size(&self, paths: &[String]) -> AppResult<u64>;
    fn read_text(&self, attachment: &Attachment) -> AppResult<String>;
    /// Text of a file that exists only as bytes, such as a part inside an
    /// attached message. Adapters with document extractors override this.
    fn text_from_bytes(&self, _name: &str, bytes: &[u8]) -> AppResult<String> {
        Ok(String::from_utf8_lossy(bytes).trim().to_string())
    }
    fn read_bytes(&self, attachment: &Attachment) -> AppResult<Vec<u8>> {
        attachment
            .inline_text
            .as_ref()
            .map(|text| text.as_bytes().to_vec())
            .ok_or_else(|| {
                super::AppError::validation(format!("Attachment unavailable: {}", attachment.name))
            })
    }
}

pub(crate) const MISSING_RULE_LABEL: &str = "The label of this rule is missing from this mailbox. Choose another label for the rule.";

#[derive(Clone, Debug)]
pub enum RemoteAction {
    Seen(bool),
    Flag(bool),
    Move(String),
    /// Takes the message out of the inbox; it stays in the mailbox.
    Archive,
    Label(String),
    /// A rule may apply a label, but only a person can create it.
    ExistingLabel(String),
    RemoveLabel(String),
    Spam,
}

pub struct SyncBatch {
    pub emails: Vec<Email>,
    pub archive_folder: Option<String>,
    pub trash_folder: Option<String>,
}

/// Coverage is an explicit provider result; a successful recent-inbox sync is
/// not evidence that the whole account is available without a connection.
pub struct PolicySyncBatch {
    pub batch: SyncBatch,
    pub offline_complete: bool,
    pub notice: Option<String>,
}

pub struct SyncRequest<'a> {
    pub max_bytes: Option<u64>,
    pub known: &'a crate::domain::emails::Emails,
}

pub struct OutgoingMessage {
    pub from_alias: Option<String>,
    pub message_id: Option<String>,
    pub to: Vec<String>,
    pub cc: Vec<String>,
    pub bcc: Vec<String>,
    pub subject: String,
    pub plain: String,
    pub html: Option<String>,
    pub in_reply_to: Option<String>,
    /// The Message-IDs above `in_reply_to`, oldest first.
    pub references: Vec<String>,
    /// The conversation of the provider a reply belongs to, when the mailbox knows it.
    pub thread: Option<String>,
    pub attachments: Vec<String>,
}

/// A dedicated notification connection. A timeout is a quiet heartbeat, not a change.
pub trait MailWatch: Send {
    fn wait(&mut self, timeout: std::time::Duration) -> AppResult<bool>;
}

/// How many bytes of pictures one answer to the page carries: they cross to it as text, a third larger.
pub const PICTURES_AT_ONCE: usize = 8 * 1024 * 1024;

pub trait MailGateway: Send + Sync {
    /// Another way to the same mailbox, when an adapter has more than one: everything about `account` goes through it,
    /// its capabilities included. `None` is this adapter itself.
    fn transport(&self, _account: &Account) -> Option<&dyn MailGateway> { None }
    fn provider_report(&self, _account: &Account) -> AppResult<serde_json::Value> {
        Err(AppError::new("unsupported_capability", "No mailbox report for this account"))
    }
    fn retry_scheduled_delivery(&self, _account: &Account, _reason: &str) -> bool { false }
    fn send_warnings(&self, _account: &Account, _sender: &str, _message: OutgoingMessage)
        -> AppResult<Vec<crate::domain::outbox::SendWarning>> {
        Ok(Vec::new())
    }
    /// Pure policy for a known non-delivery. Never contacts a server.
    fn retry_refused_delivery(&self, _account: &Account, reason: &str) -> bool {
        super::connectivity::is_retryable_connect_error(reason)
    }
    fn configure(&self, _account: &mut Account) -> AppResult<()> { Ok(()) }
    fn index_source(&self, _account: &Account) -> Option<&dyn super::indexing_ports::IndexSource> { None }
    /// The mailbox by the identity of its messages, for a provider that gives them one and an account that can ask so.
    fn mailbox(&self, _account: &Account) -> Option<&dyn super::mailbox_ports::MailboxSource> { None }
    fn list_sender_aliases(&self, _account: &Account) -> AppResult<Vec<crate::model::SenderAlias>> {
        Err(AppError::new("unsupported_capability", "Sender import is unavailable for this account"))
    }
    fn send_remote_draft(&self,_account:&Account,_sender_name:&str,_message:OutgoingMessage,_id:&str,_revision:&str)->AppResult<()> {
        Err(super::AppError::new("unsupported_capability","Sending synchronized cloud drafts is unavailable for this provider"))
    }
    /// Sends a message, or the provider's own copy of its draft with these words: `draft` is its id and the revision
    /// last seen here. Answers which message it has become, as far as the provider says it.
    fn deliver(&self, account: &Account, sender_name: &str, message: OutgoingMessage, draft: Option<(&str, &str)>) -> AppResult<crate::domain::outbox::Accepted> {
        match draft {
            Some((id, revision)) => self.send_remote_draft(account, sender_name, message, id, revision),
            None => self.send(account, sender_name, message),
        }.map(|()| Default::default())
    }
    /// Revalidate a persisted MCP grant immediately before a remote delivery.
    fn authorize_mcp_delivery(&self,profile:Option<&str>,_account_id:u32)->AppResult<()> {
        if profile.is_some(){return Err(super::AppError::new("permission_denied","Named profile delivery authorization is unavailable"));}Ok(())
    }
    fn list_labels(&self,_account:&Account)->AppResult<serde_json::Value>{Err(super::AppError::new("unsupported_capability","Provider label management is unavailable"))}
    fn manage_label(&self,_account:&Account,_action:&str,_name:&str,_new_name:Option<&str>)->AppResult<serde_json::Value>{Err(super::AppError::new("unsupported_capability","Provider label management is unavailable"))}
    fn capabilities(&self, account: &Account) -> crate::domain::outbox::ProviderCapabilities {
        let remote = account.is_real() && !account.is_pec();
        crate::domain::outbox::ProviderCapabilities { provider_id: account.resolved_provider_id().into(), sync: remote, history: remote, find_sent: remote, remote_actions: remote, remote_search: remote, send: true, max_attachment_bytes: crate::rules::ATTACHMENT_CAP_BYTES, ..Default::default() }
    }
    fn list_remote_drafts(&self, _account: &Account) -> AppResult<Vec<crate::domain::outbox::RemoteDraft>> {
        Err(super::AppError::new("unsupported_capability", "This provider does not support cloud drafts"))
    }
    /// Return `cloud_save_not_started` only when no remote write began. All other
    /// failures are uncertain outcomes and require reconciliation before retry.
    fn save_remote_draft(&self, _account: &Account, _draft: &crate::domain::outbox::RemoteDraft) -> AppResult<crate::domain::outbox::RemoteDraft> {
        Err(super::AppError::new("unsupported_capability", "This provider does not support cloud drafts"))
    }
    fn delete_remote_draft(&self, _account: &Account, _id: &str) -> AppResult<()> {
        Err(super::AppError::new("unsupported_capability", "This provider does not support cloud drafts"))
    }
    fn sync_with_policy(&self, account: &Account, _request: &SyncRequest<'_>) -> AppResult<PolicySyncBatch> {
        Ok(PolicySyncBatch {
            batch: self.sync(account)?,
            offline_complete: false,
            notice: account.storage_policy.keep_all_offline.then(||
                "This provider has not verified a complete offline copy of the account".into()),
        })
    }
    fn load_body(&self, _account: &Account, _email: &Email) -> AppResult<Email> {
        Err(super::AppError::external("This message is online only. Connect to Gmail to download it."))
    }
    /// Reading the message must not wait for document text extraction.
    fn load_body_preview(&self, account: &Account, email: &Email) -> AppResult<Email> {
        self.load_body(account, email)
    }
    /// The text to show of a message, from a copy this computer already has and within `max_bytes` of
    /// working memory; `None` without one, or when it is larger. Never contacts a server, renews a
    /// credential or marks anything: a neighbour is prepared with it (`MailService::preload`).
    fn load_local_body(&self, _account: &Account, _email: &Email, _max_bytes: usize) -> AppResult<Option<Email>> {
        Ok(None)
    }
    /// Recheck access before serving temporary online content from memory.
    fn authorize_read(&self, _account: &Account) -> AppResult<()> { Ok(()) }
    /// Read-only provider search (`X-GM-RAW` for Gmail): metadata only, one page.
    fn search(&self, _account: &Account, _request: &RemoteSearchRequest, _cancel: &std::sync::atomic::AtomicBool) -> AppResult<RemoteSearchPage> {
        Err(super::AppError::external("Server search is unavailable for this account"))
    }
    /// One batch of the history backfill (W3.1): metadata of `request.range`
    /// in All Mail, or only the folder's state when its generation changed.
    fn history_batch(&self, _account: &Account, _request: &HistoryRequest) -> AppResult<HistoryBatch> {
        Err(super::AppError::new("unsupported_capability", "This provider does not bring older mail into the list"))
    }
    fn apply_message(&self, account: &Account, email: &Email, action: RemoteAction) -> AppResult<()> {
        let uid = email.uid.ok_or_else(|| super::AppError::external("Sync this message before applying a server action"))?;
        self.apply(account, uid, action)
    }
    /// Resolve a verified provider identity before an operation invalidates its
    /// current folder UID. RFC Message-ID headers alone are not identity proof.
    fn resolve_identity(&self, _account: &Account, email: &Email) -> AppResult<Email> {
        Ok(email.clone())
    }
    fn watch(&self, _account: &Account) -> AppResult<Box<dyn MailWatch>> {
        Err(super::AppError::new("idle_unsupported", "Mail notifications are unavailable; periodic sync remains active"))
    }
    fn originals(&self, _account: &Account, _emails: &[Email]) -> AppResult<Vec<Vec<u8>>> {
        Err(super::AppError::external(
            "Original message download is unavailable",
        ))
    }
    /// The original bytes of one attachment of a message that is not
    /// downloaded. `email` locates the message and its attachments are the
    /// list the reader showed, `attachment_id` one of their ids. The bytes stay
    /// in memory: online reads never enlarge the offline cache. Only adapters
    /// that can map an id to its part override this.
    fn attachment_bytes(&self, _account: &Account, _email: &Email, _attachment_id: u64) -> AppResult<Vec<u8>> {
        Err(super::AppError::external(
            "Attachment bytes unavailable for this provider",
        ))
    }
    /// See `domain::attached_message::pictures`. An adapter that can download only those parts overrides this.
    fn inline_pictures(&self, account: &Account, email: &Email, ids: &[String]) -> AppResult<Vec<(String, Vec<u8>)>> {
        let raw = self.originals(account, std::slice::from_ref(email))?.pop().unwrap_or_default();
        // The message its sender wrote travels inside the certified one.
        let raw = crate::domain::pec::open(&raw).and_then(|envelope| envelope.inner).unwrap_or(raw);
        Ok(crate::domain::attached_message::pictures(&raw, ids, PICTURES_AT_ONCE))
    }
    fn thread(&self, _account: &Account, _email: &Email) -> AppResult<Vec<Email>> {
        Err(super::AppError::external(
            "The complete conversation could not be downloaded",
        ))
    }
    fn sync(&self, account: &Account) -> AppResult<SyncBatch>;
    fn apply(&self, account: &Account, uid: u32, action: RemoteAction) -> AppResult<()>;
    fn send(&self, account: &Account, sender_name: &str, message: OutgoingMessage)
    -> AppResult<()>;
    fn check_login(&self, account: &Account) -> AppResult<()>;
}

#[derive(Clone, serde::Serialize)]
pub struct SearchAttachment {
    pub id: u64,
    pub name: String,
}

#[derive(Clone, serde::Serialize)]
pub struct SearchHit {
    pub email_id: u64,
    pub score: f32,
    pub passage: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub subject: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub attachment: Option<SearchAttachment>,
}
/// What a search found, and how much of the mail it is about was looked at.
#[derive(Clone, Default)]
pub struct SearchReport {
    pub hits: Vec<SearchHit>,
    pub coverage: Coverage,
    /// Why some messages were not compared by meaning.
    pub missing: Option<super::AppError>,
    /// The vector of the question, when one was made: nobody has to ask for it again.
    pub question: Option<(VectorSpace, Vec<f32>)>,
}
impl From<Vec<SearchHit>> for SearchReport {
    fn from(hits: Vec<SearchHit>) -> Self {
        Self { hits, ..Default::default() }
    }
}
/// Metadata only, for the settings page. A failed read is unknown, distinct from an empty index.
#[derive(Default)]
pub struct IndexedSources {
    /// Message ID to digest of the content at the last lexical write.
    pub words: Option<std::collections::HashMap<u64, u64>>,
    /// Message IDs with vectors in the confirmed space.
    pub semantic: Option<std::collections::HashSet<u64>>,
}

pub trait SearchGateway: Send + Sync {
    /// What the word indexes of `accounts` know about `query`, with how well each message answers when
    /// it is `ranked`.
    fn words(&self, _accounts: &[u32], _query: &crate::domain::search::ParsedQuery, _ranked: bool) -> AppResult<WordIndex> {
        Ok(WordIndex::new())
    }
    /// The words and the vectors of one message.
    fn index_document(&self, store: &Store, content: &super::indexing_ports::IndexContent, cancel: &std::sync::atomic::AtomicBool) -> AppResult<super::indexing_ports::DocumentIndexReport> {
        self.index_lexical(store, content, cancel)
    }
    /// Words only (BM25), without vectors: the search model is missing (EX-9).
    /// Sources without a word index have nothing to write.
    fn index_lexical(&self, _store: &Store, content: &super::indexing_ports::IndexContent, cancel: &std::sync::atomic::AtomicBool) -> AppResult<super::indexing_ports::DocumentIndexReport> {
        if cancel.load(std::sync::atomic::Ordering::Relaxed) { return Err(super::AppError::new("index_paused", "Indexing paused")); }
        Ok(super::indexing_ports::DocumentIndexReport { indexed: true, warnings: content.warnings.clone() })
    }
    /// The messages of `store` that answer `query` by their words or their meaning, the best first.
    fn search(&self, store: &Store, query: &crate::domain::search::ParsedQuery, limit: usize) -> AppResult<SearchReport>;
    fn installed(&self) -> bool;
    /// There is no server to make the vectors (the gateway says `compute_not_connected`): the
    /// account shows `needs_server` and not «waiting for the model».
    fn needs_server(&self) -> bool {
        false
    }
    /// Whether the vectors of an account can be made now: `Ok(false)` means words only for now. An
    /// error stops its indexing without touching any message: `compute_unauthorized` (the server
    /// no longer knows this device, A8) or `model_mismatch` (D4).
    fn semantic_readiness(&self, _account: u32) -> AppResult<bool> {
        Ok(self.installed())
    }
    /// Moves some of the vectors that an older version saved into the index of this one, without
    /// making any; `false` when there is nothing left to move.
    fn adopt_vectors(&self) -> AppResult<bool> {
        Ok(false)
    }
    /// What the search by meaning covers in an account.
    fn vector_coverage(&self, _account: u32) -> crate::domain::indexing::VectorCoverage {
        Default::default()
    }
    fn indexed_sources(&self, _account: u32) -> IndexedSources {
        IndexedSources::default()
    }
    /// Up to `limit` messages of an account with images that the service can embed now and could
    /// not before.
    fn images_to_embed(&self, _account: u32, _limit: usize) -> AppResult<Vec<u64>> {
        Ok(Vec::new())
    }
    /// The person agrees to make the vectors of every account in the space of the server connected
    /// now (D4 «reindex»). `redo` gets the messages that already have them and marks the others;
    /// only then is the new space accepted, so that a stop in between asks again.
    fn rebuild_vectors(&self, redo: &mut dyn FnMut(&std::collections::HashSet<u64>) -> AppResult<()>) -> AppResult<()> {
        redo(&std::collections::HashSet::new())
    }
    fn install_status(&self) -> ModelInstallStatus {
        ModelInstallStatus { installed: self.installed(), ..Default::default() }
    }
}

/// Search model download, as shown in Settings while it installs in the background.
#[derive(Clone, Debug, Default, serde::Serialize)]
pub struct ModelInstallStatus {
    pub installed: bool,
    /// Why the service cannot embed now. Never a URL, a credential or an HTTP response body.
    pub reason: Option<&'static str>,
    pub running: bool,
    pub done_bytes: u64,
    pub total_bytes: u64,
    pub error: Option<String>,
}

pub trait AssistantGateway: Send + Sync {
    fn summarize(&self, settings: &Settings, kind: &str, text: &str) -> AppResult<String>;
    fn reply(&self, settings: &Settings, email: &Email, instruction: &str) -> AppResult<String>;
    fn ask(&self, settings: &Settings, question: &str, context: &str) -> AppResult<String>;
    /// The service that would write a summary in the background now, for the person to know where the mail goes.
    /// `None` without one: the built-in rules write none.
    fn generator(&self, _settings: &Settings) -> Option<Generator> {
        None
    }
    /// How many characters of question and context `ask` can use with the service of `settings`.
    fn room(&self, _settings: &Settings) -> usize {
        48_000
    }
    fn classify(
        &self,
        settings: &Settings,
        email: &Email,
        labels: &[String],
    ) -> AppResult<(Category, Vec<String>)>;
}

/// A conversation that waits for its summary.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct SummaryJob {
    /// One of its messages.
    pub email: u64,
    /// `summary::revision` when it was queued.
    pub revision: String,
    /// Of its latest message.
    pub date: i64,
    pub due: i64,
    /// Requests that failed.
    pub attempts: u32,
}
/// What the summaries of an account did and have to do.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct SummaryProgress {
    pub ready: usize,
    pub waiting: usize,
    /// Conversations that wait for a change after too many failures.
    pub failed: usize,
    /// Requests of the day.
    pub today: usize,
    pub retry_at: i64,
    pub notice: Option<String>,
}
/// The saved summaries and their queue, by account. All of it can be deleted and written again.
pub trait SummaryStore: Send + Sync {
    /// The accounts that something is saved for.
    fn accounts(&self) -> AppResult<Vec<u32>>;
    /// Deletes all that is saved for an account: summaries, vectors and queue.
    fn remove(&self, account: u32) -> AppResult<()>;
    /// The queue holds these `jobs` for `generator` and no others. One that was there keeps its time and its attempts.
    fn queue(&self, account: u32, generator: &str, jobs: &[SummaryJob]) -> AppResult<()>;
    /// The next one to do at `now`: the latest conversation, before the ones that something went wrong with. `None`
    /// also when the day had `daily` requests, or while the account rests after a failure ([`Self::pause`]).
    fn next(&self, account: u32, now: i64, daily: usize) -> AppResult<Option<SummaryJob>>;
    /// A request of `day` is about to be made.
    fn asked(&self, account: u32, day: i64) -> AppResult<()>;
    /// The request for `revision` failed. `retry` `None`: never again for that revision.
    fn failed(&self, account: u32, revision: &str, retry: Option<i64>, reason: &str) -> AppResult<()>;
    /// The job of `revision` waits until then. No request was made for it, so no attempt is counted.
    fn postpone(&self, account: u32, revision: &str, until: i64, reason: &str) -> AppResult<()>;
    /// Nothing is asked for this account until then, for a `reason` that lasts until a summary is written or nothing
    /// is left to write.
    fn pause(&self, account: u32, until: i64, reason: &str) -> AppResult<()>;
    fn drop_job(&self, account: u32, revision: &str) -> AppResult<()>;
    /// Saves a summary in place of those about the same messages, and ends its job.
    fn publish(&self, account: u32, summary: &Summary) -> AppResult<()>;
    fn summary(&self, account: u32, revision: &str) -> AppResult<Option<Summary>>;
    /// Every summary, one at a time.
    fn each(&self, account: u32, each: &mut dyn FnMut(Summary)) -> AppResult<()>;
    /// The messages of every summary, by its revision.
    fn sources(&self, account: u32) -> AppResult<Vec<(String, Vec<Source>)>>;
    /// The revisions that `generator` already summarised.
    fn revisions(&self, account: u32, generator: &str) -> AppResult<std::collections::HashSet<String>>;
    /// Deletes some summaries, and the oldest ones above `kept`.
    fn forget(&self, account: u32, revisions: &[String], kept: usize) -> AppResult<()>;
    /// Up to `limit` summaries without a vector of `space`.
    fn without_vector(&self, account: u32, space: &VectorSpace, limit: usize) -> AppResult<Vec<Summary>>;
    fn set_vector(&self, account: u32, revision: &str, space: &VectorSpace, vector: &[f32]) -> AppResult<()>;
    fn progress(&self, account: u32, day: i64) -> AppResult<SummaryProgress>;
}

/// What a finished Google sign-in opened. One consent covers the mail, the calendar and the contacts, and the person
/// can leave some of them out on Google's page.
#[derive(Clone, Default)]
pub struct GoogleGrant {
    pub email: String,
    /// The refresh token, the same for every service it opens.
    pub token: String,
    pub mail: bool,
    pub calendar: bool,
    pub contacts: bool,
}
impl GoogleGrant {
    /// Saves the token for each service it opens, so that none of them asks for a sign-in of its own.
    pub fn keep(&self, secrets: &dyn SecretStore, account_id: u32) -> AppResult<()> {
        let keys = [
            (self.mail, account_key(&self.email)),
            (self.calendar, format!("calendar:{account_id}")),
            (self.contacts, format!("contacts:{account_id}")),
        ];
        let updates: Vec<_> = keys.iter().filter(|(open, _)| *open).map(|(_, key)| (key.as_str(), self.token.as_str())).collect();
        if !updates.is_empty() {
            let _previous = zeroize::Zeroizing::new(secrets.replace_many(&updates)?);
        }
        Ok(())
    }
}

pub trait GoogleIdentity: Send + Sync {
    fn client_credentials(&self, client_id: &str, client_secret: &str) -> AppResult<(String, String)> {
        if client_id.trim().is_empty() {
            return Err(AppError::new("google_not_configured", GOOGLE_NOT_CONFIGURED));
        }
        Ok((client_id.trim().into(), client_secret.trim().into()))
    }
    /// Asks for every permission Qamille uses; without the mail's it is an error.
    fn sign_in(&self, client_id: &str, client_secret: &str, login_hint: &str) -> AppResult<GoogleGrant>;
    /// Only a mailbox explicitly kept on IMAP needs the full mail permission again.
    fn reconnect_imap(&self, client_id: &str, client_secret: &str, email: &str) -> AppResult<GoogleGrant> {
        self.sign_in(client_id, client_secret, email)
    }
    /// Ends a sign-in that is waiting for the browser; does nothing when none is.
    fn cancel_sign_in(&self);
    /// The address of the Google page a sign-in waits on, for a browser window that never appeared.
    fn sign_in_page(&self) -> Option<String> {
        None
    }
}

pub const AI_KEY: &str = "ai-key";
pub const GOOGLE_SECRET: &str = "google-client-secret";
pub const GOOGLE_NOT_CONFIGURED: &str = "Google sign-in is not configured in this version of Qamille. Contact the app developer.";
pub fn account_key(email: &str) -> String {
    Account::credential_key_for("gmail", 0, email)
}
pub fn provider_account_key(provider:&str,account_id:u32)->String {format!("provider:{provider}:{account_id}")}

pub use crate::domain::search_remote::RemoteScope;

/// Where a provider search stopped: the folder, its generation and the lowest
/// UID already shown. A changed generation starts again from the first page.
#[derive(Clone, Debug, Default, PartialEq, Eq, serde::Serialize, serde::Deserialize)]
#[serde(default)]
pub struct RemoteCursor {
    pub folder: String,
    pub uid_validity: u32,
    pub before_uid: u32,
    /// Where a mailbox read by identity goes on, in the words of its provider, instead of the three above.
    #[serde(skip_serializing_if = "String::is_empty")]
    pub page: String,
}

#[derive(Clone, Debug, Default)]
pub struct RemoteSearchRequest {
    /// The provider's search language (see `domain::search_remote`).
    pub raw: String,
    /// Folders searched after All Mail.
    pub scopes: Vec<RemoteScope>,
    pub cursor: Option<RemoteCursor>,
    pub page_size: usize,
}

#[derive(Clone, Debug, Default)]
pub struct RemoteSearchPage {
    /// Metadata-only rows (`remote_only`), newest first.
    pub emails: Vec<Email>,
    /// Matches on the server, across every searched folder.
    pub total: u32,
    /// Messages in All Mail, for the coverage notice.
    pub mailbox_total: u32,
    pub next: Option<RemoteCursor>,
}

/// What `upsert_remote_metadata` did, in the order of the rows given.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct UpsertOutcome {
    pub inserted: Vec<u64>,
    pub enriched: Vec<u64>,
}

#[derive(Clone, Debug, Default)]
pub struct HistoryRequest {
    /// The walk so far; the gateway plans the next range from it once it knows
    /// the folder's generation and next UID.
    pub progress: crate::domain::history::HistoryProgress,
    pub batch_uids: u32,
    /// Further folders read with this batch, newest first: "Spam", "Trash".
    pub roles: Vec<String>,
}

#[derive(Clone, Debug, Default)]
pub struct HistoryBatch {
    pub folder: String,
    pub uid_validity: u32,
    pub uid_next: u32,
    pub exists: u32,
    /// The range read, planned on `progress` (restarted on a new generation);
    /// `None`: nothing left to read.
    pub range: Option<crate::domain::history::UidRange>,
    /// Metadata-only rows (`remote_only`), placed by their Gmail labels.
    pub emails: Vec<Email>,
    /// With nothing left to read: the Gmail state of the most recent messages,
    /// so labels changed on the web reach the list (W3.2).
    pub refresh: Vec<LabelState>,
    /// The newest messages of the `roles` asked, placed in their folder.
    pub extra: Vec<Email>,
    /// The roles actually read (a role Gmail does not expose is left out).
    pub roles_read: Vec<String>,
    /// Messages marked read on Gmail for `progress.mark_read_before`.
    pub marked_read: u32,
}

/// Flags and labels of one message of All Mail, by its Gmail identity (W3.2).
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct LabelState {
    pub global_id: u64,
    pub labels: Vec<String>,
    pub read: bool,
    pub starred: bool,
    pub replied: bool,
}
