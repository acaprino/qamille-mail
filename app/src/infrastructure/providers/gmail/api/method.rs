//! What Qamille asks of the Gmail API: the name, the price and the permissions of each request, from Google's
//! reference and quota table (docs/provider/gmail.md, with the date they were read).
use std::time::Duration;

/// One name for every price: reading a message costs more when its content comes too.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Method {
    Profile,
    Messages,
    Headers,
    Message,
    Original,
    Attachment,
    Thread,
    History,
    Modify,
    ModifyMany,
    Trash,
    Untrash,
    Senders,
    Labels,
    CreateLabel,
    RenameLabel,
    DeleteLabel,
    Drafts,
    DraftRevision,
    Draft,
    CreateDraft,
    UpdateDraft,
    DeleteDraft,
    SendDraft,
    Send,
}

const EVERYTHING: &str = "https://mail.google.com";
const GMAIL: &str = "https://www.googleapis.com/auth/gmail.";
const MODIFY: &str = "modify";

impl Method {
    /// The name in the logs, the quota units, and the `gmail.*` permissions that open it. The full one opens all.
    const fn facts(self) -> (&'static str, u32, &'static [&'static str]) {
        match self {
            Self::Profile => ("getProfile", 1, &[MODIFY, "readonly", "metadata", "compose"]),
            Self::Messages => ("messages.list", 5, &[MODIFY, "readonly", "metadata"]),
            Self::Headers => ("messages.get(metadata)", 20, &[MODIFY, "readonly", "metadata"]),
            Self::Message => ("messages.get(full)", 60, &[MODIFY, "readonly"]),
            Self::Original => ("messages.get(raw)", 60, &[MODIFY, "readonly"]),
            Self::Attachment => ("attachments.get", 20, &[MODIFY, "readonly"]),
            Self::Thread => ("threads.get(full)", 120, &[MODIFY, "readonly"]),
            Self::History => ("history.list", 2, &[MODIFY, "readonly", "metadata"]),
            Self::Modify => ("messages.modify", 5, &[MODIFY]),
            Self::ModifyMany => ("messages.batchModify", 50, &[MODIFY]),
            Self::Trash => ("messages.trash", 20, &[MODIFY]),
            Self::Untrash => ("messages.untrash", 5, &[MODIFY]),
            Self::Senders => ("settings.sendAs.list", 1, &[MODIFY, "readonly", "settings.basic"]),
            Self::Labels => ("labels.list", 1, &[MODIFY, "readonly", "metadata", "labels"]),
            Self::CreateLabel => ("labels.create", 5, &[MODIFY, "labels"]),
            Self::RenameLabel => ("labels.patch", 5, &[MODIFY, "labels"]),
            Self::DeleteLabel => ("labels.delete", 5, &[MODIFY, "labels"]),
            Self::Drafts => ("drafts.list", 5, &[MODIFY, "readonly", "compose"]),
            Self::DraftRevision => ("drafts.get(minimal)", 20, &[MODIFY, "readonly", "compose"]),
            Self::Draft => ("drafts.get(raw)", 60, &[MODIFY, "readonly", "compose"]),
            Self::CreateDraft => ("drafts.create", 10, &[MODIFY, "compose"]),
            Self::UpdateDraft => ("drafts.update", 15, &[MODIFY, "compose"]),
            Self::DeleteDraft => ("drafts.delete", 10, &[MODIFY, "compose"]),
            Self::SendDraft => ("drafts.send", 100, &[MODIFY, "compose"]),
            Self::Send => ("messages.send", 100, &[MODIFY, "compose", "send"]),
        }
    }
    pub const fn name(self) -> &'static str {
        self.facts().0
    }
    pub const fn units(self) -> u32 {
        self.facts().1
    }
    /// Whether it counts for how much a mailbox can send.
    pub const fn sends(self) -> bool {
        matches!(self, Self::SendDraft | Self::Send)
    }
    /// How long the whole request can take: a message of 25 MB is 35 MB of text, on its way here or there.
    pub const fn time(self) -> Duration {
        Duration::from_secs(match self {
            Self::SendDraft | Self::Send => 270,
            Self::Message | Self::Original | Self::Attachment | Self::Thread | Self::CreateDraft | Self::UpdateDraft => 180,
            _ => 30,
        })
    }
    /// Whether the permissions Google lists cover this request. A list that is not there cannot be judged: Google will.
    pub fn allowed_by(self, granted: &str) -> bool {
        granted.trim().is_empty() || any(granted, self.facts().2)
    }
}

/// Reading, changing and sending: what a mailbox needs to live on the Gmail API alone. IMAP and SMTP are not in it.
pub fn covers_mail(granted: &str) -> bool {
    granted.trim().is_empty() || any(granted, &[MODIFY])
}

pub fn covers_imap(granted: &str) -> bool {
    granted.trim().is_empty() || any(granted, &[])
}

fn any(granted: &str, names: &[&str]) -> bool {
    granted.split_whitespace().any(|scope| {
        let scope = scope.trim_end_matches('/');
        scope == EVERYTHING || scope.strip_prefix(GMAIL).is_some_and(|name| names.contains(&name))
    })
}
