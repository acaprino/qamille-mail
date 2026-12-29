//! Durable delivery records shared by every host. A claimed delivery is never retried blindly.
use super::{model::{Draft, Signature}, remote_sync::Transport};
use serde::{Deserialize, Serialize};

impl Draft {
    /// Old builds stored only the content digest. Use the original sender and signature
    /// when comparing an untouched draft, and freeze them before the first local edit.
    pub(crate) fn cloud_baseline(&self, signatures: &[Signature]) -> String {
        let hash = &self.cloud_content_hash;
        if hash.is_empty() || hash.starts_with("v2:") {
            return hash.clone();
        }
        self.hash_with_sender(hash, signatures)
    }

    pub(crate) fn hash_with_sender(&self, content_hash: &str, signatures: &[Signature]) -> String {
        use sha2::{Digest, Sha256};
        let signature = self.signature_id.and_then(|id| signatures.iter().find(|s| s.id == id))
            .map(|s| (s.body.as_str(), s.html));
        let data = serde_json::to_vec(&(
            content_hash, &self.from_alias, self.signature_id, signature, self.signature_after_quote, &self.quote,
        )).expect("only strings, integers and booleans");
        format!("v2:{:x}", Sha256::digest(data))
    }
}

/// Callers supply stable managed attachment references, such as
/// `workspace:/outbox-files/<snapshot>/report.pdf`, rather than machine paths.
pub fn message_id(draft: &Draft) -> String {
    use sha2::{Digest, Sha256};
    format!(
        "<qamille-{:x}@qamille.local>",
        Sha256::digest(serde_json::to_vec(draft).unwrap_or_default())
    )
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum DeliveryStatus {
    Queued,
    Scheduled,
    Sending,
    Sent,
    SentNotSaved,
    Unknown,
    Failed,
    Cancelled,
    NeedsReview,
}

/// The one time a delivery was handed to the provider. It stays bound to the way it took, also when the mailbox has
/// taken another one since.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct Attempt {
    pub transport: Transport,
    pub started_at: i64,
}

/// What the provider says of a message it has taken: its identity there, if it gives one, and its conversation.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct Accepted {
    pub id: Option<u64>,
    pub thread: String,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Delivery {
    pub id: u64,
    pub key: String,
    pub request_hash: String,
    #[serde(default)]
    pub receipt_message_id: Option<String>,
    pub draft: Draft,
    #[serde(default)]
    pub plain: String,
    #[serde(default)]
    pub html: Option<String>,
    #[serde(default)]
    pub sender_name: String,
    #[serde(default)]
    pub attachment_bytes: u64,
    pub status: DeliveryStatus,
    pub created_at: i64,
    pub updated_at: i64,
    pub send_at: i64,
    #[serde(default)]
    pub requested_send_at: Option<i64>,
    pub error: Option<String>,
    pub owner_pid: Option<u32>,
    #[serde(default)]
    pub requires_mcp_send: bool,
    #[serde(default)]
    pub source_profile: Option<String>,
    /// `None` until it is handed over, and for what older versions sent.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub attempt: Option<Attempt>,
}

impl Delivery {
    /// Keep the identity needed for idempotent replay, while releasing completed message payloads.
    pub fn compact(&mut self, message_id: String) {
        self.receipt_message_id = Some(message_id);
        self.draft = Draft {
            id: self.draft.id,
            account_id: self.draft.account_id,
            updated: self.draft.updated,
            request_id: std::mem::take(&mut self.draft.request_id),
            ..Default::default()
        };
        self.plain.clear();
        self.html = None;
        self.sender_name.clear();
        self.attachment_bytes = 0;
    }
}

#[derive(Clone, Debug, Serialize, Deserialize, Default)]
#[serde(default)]
pub struct ProviderCapabilities {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub send_limits: Option<SendLimits>,
    pub history: bool,
    pub find_sent: bool,
    pub provider_id: String,
    pub sync: bool,
    pub remote_actions: bool,
    pub remote_search: bool,
    pub remote_drafts: bool,
    pub native_threads: bool,
    pub labels: bool,
    pub send: bool,
    pub max_attachment_bytes: u64,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct RemoteDraft {
    pub id: String,
    pub revision: String,
    pub raw: String,
    pub thread_id: Option<String>,
    pub draft: Draft,
    /// Keeps staged files alive until the provider result has been applied or discarded.
    #[serde(skip)]
    pub attachment_lease: Option<std::sync::Arc<dyn std::fmt::Debug + Send + Sync>>,
}

/// Advisory, never part of unattended or scheduled delivery validation.
#[derive(Clone, Debug, Default, Serialize, Deserialize)]
pub struct SendLimits {
    pub recipients: Option<usize>,
    pub recipients_per_field: Option<usize>,
    pub bytes_times_recipients: Option<u64>,
    pub blocked_extensions: Vec<String>,
}

/// Advice before a send started by a person: the provider's limits, and what the draft seems to lack
/// (`send_review`). Never part of the validation of an assistant's, a scheduled or a retried delivery.
#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum SendWarning {
    MissingAttachment,
    MissingSubject,
    EmptyFile { name: String },
    Recipients { actual: usize, limit: usize },
    Field { actual: usize, limit: usize },
    Size { bytes: u64, recipients: usize, limit: u64 },
    File { name: String },
}

impl SendLimits {
    pub fn warnings(&self, fields: [usize; 3], bytes: u64, paths: &[String]) -> Vec<SendWarning> {
        let mut warnings = Vec::new();
        let recipients = fields.iter().copied().fold(0usize, usize::saturating_add);
        if let Some(limit) = self.recipients.filter(|&max| recipients > max) {
            warnings.push(SendWarning::Recipients { actual: recipients, limit });
        }
        let largest = fields.into_iter().max().unwrap_or_default();
        if let Some(limit) = self.recipients_per_field.filter(|&max| largest > max) {
            warnings.push(SendWarning::Field { actual: largest, limit });
        }
        if let Some(limit) = self.bytes_times_recipients.filter(|&max| bytes.saturating_mul(recipients as u64) > max) {
            warnings.push(SendWarning::Size { bytes, recipients, limit });
        }
        for path in paths {
            let name = path.rsplit(['/', '\\']).next().unwrap_or_default();
            if let Some((_, extension)) = name.rsplit_once('.')
                && self.blocked_extensions.iter().any(|blocked| blocked.eq_ignore_ascii_case(extension)) {
                warnings.push(SendWarning::File { name: name.into() });
            }
        }
        warnings
    }
}
