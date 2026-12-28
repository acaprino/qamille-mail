//! A mailbox whose provider gives every message one identity: the list of its messages, their headers and what changed
//! since the last look (docs/specs/2026-12-27-gmail-api-design.md, 3 and 4). The places of a page and of the changes are
//! the provider's own words. What changes the mailbox gives and takes away labels, and nothing here deletes a message.
use super::{AppError, AppResult};
use crate::domain::{
    model::{Account, Email},
    remote_sync::RemoteLabel,
};

/// Headers asked for at once, and saved together.
pub const HEADERS_AT_ONCE: usize = 100;
/// The identities of a page of the inventory: the most Gmail gives.
pub const PAGE: usize = 500;
/// The messages one request changes: the most Gmail takes is a thousand, and a request that is lost puts all of its own in
/// doubt.
pub const CHANGED_AT_ONCE: usize = 200;
/// The changes from there are no longer kept: only a new look at the whole mailbox says what is in it.
pub const CURSOR_EXPIRED: &str = "cursor_expired";
/// The place of a page says nothing any more: the walk starts again from the first.
pub const PAGE_EXPIRED: &str = "page_expired";

/// The provider asked to wait, or the share of this kind of work is spent for now: nothing went wrong.
pub const PAUSED: &str = "gmail_api_paused";

/// Who is waiting for an answer.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Pace {
    /// A person, for these very messages: rather than wait long it ends with `PAUSED`.
    Now,
    /// The list on the screen: the first page and the new mail.
    Asked,
    /// Nobody: it leaves the way to everything else.
    Spare,
}

/// A mailbox before its first page: `cursor` is read first, so that nothing that happens meanwhile is missed.
pub struct Start {
    pub cursor: String,
    pub total: u32,
    pub labels: Vec<RemoteLabel>,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Change {
    Arrived,
    Gone,
    /// Given (`true`) or taken away.
    Labels(Vec<String>, bool),
}
pub struct Changes {
    /// Where the next look begins, when all of these are saved.
    pub cursor: String,
    /// In the order they happened; one can come twice.
    pub changes: Vec<(u64, Change)>,
}

pub struct Page {
    /// Each message and its thread, newest first.
    pub messages: Vec<(u64, String)>,
    /// Empty after the last page.
    pub next: String,
}

/// A message without its content.
#[derive(Clone)]
pub struct Listed {
    /// With its identity, its thread, the ids of its labels and the moment it was received; `RemoteSync::row` places it.
    pub email: Email,
    /// It changed after the cursor that was given: the next look will tell how.
    pub later: bool,
}
/// The headers that came, `None` for a message the provider no longer has, and why the others did not.
#[derive(Default)]
pub struct Headers {
    pub found: Vec<(u64, Option<Listed>)>,
    pub error: Option<AppError>,
}

pub trait MailboxSource: Send + Sync {
    /// Whether this same grant allows a final sync over folders before the switch.
    fn opens_folders(&self, _account: &Account) -> AppResult<bool> { Ok(false) }
    fn start(&self, account: &Account) -> AppResult<Start>;
    fn labels(&self, account: &Account) -> AppResult<Vec<RemoteLabel>>;
    /// Everything that changed since `cursor`, in every folder. `CURSOR_EXPIRED` when the provider no longer knows.
    fn changes(&self, account: &Account, cursor: &str) -> AppResult<Changes>;
    /// The messages with `label` (`None`: all of them, spam and bin included) after `place`; empty is the first page.
    fn page(&self, account: &Account, label: Option<&str>, place: &str, size: usize, pace: Pace) -> AppResult<Page>;
    /// The messages that the provider's own search finds for `query`, a page of them after `place`, for a person who
    /// waits. `everywhere`: spam and bin included.
    fn search(&self, account: &Account, query: &str, everywhere: bool, place: &str, size: usize) -> AppResult<Page>;
    /// `cursor`: see [`Listed::later`]. What came before an error is not lost.
    fn headers(&self, account: &Account, ids: &[u64], cursor: &str, pace: Pace) -> Headers;
    /// The whole message, with its files saved on this computer: nobody waits for it.
    fn download(&self, account: &Account, email: &Email) -> AppResult<Email>;

    /// Gives a message the labels `on`, takes away `off`, all by their ids, and answers those it has then.
    fn change(&self, account: &Account, id: u64, on: &[String], off: &[String]) -> AppResult<Vec<String>>;
    /// The same change for up to `CHANGED_AT_ONCE` messages. The answer does not say which of them took it.
    fn change_all(&self, account: &Account, ids: &[u64], on: &[String], off: &[String], pace: Pace) -> AppResult<()>;
    /// Makes a label of the person.
    fn add_label(&self, account: &Account, name: &str) -> AppResult<RemoteLabel>;
}
