//! A message at a glance: what the counters, the quotas, the deadlines, the lists of single messages
//! and the queue of the search index look at. The archive keeps it beside every message
//! (`infrastructure::glance_store`), so none of them reads the messages.
use super::{model::Email, rules::Section};

/// What is either true or false of a message, one bit each in `Glance::marks`. The bits are stored:
/// a new meaning takes a new bit and a new `RULES`, unless no message written before can have it.
pub mod mark {
    pub const READ: u32 = 1;
    pub const DONE: u32 = 1 << 1;
    pub const PINNED: u32 = 1 << 2;
    /// Set aside, or with a due date.
    pub const TASK: u32 = 1 << 3;
    pub const DATE_MISSING: u32 = 1 << 4;
    /// Its content was let go to make room (`Email::storage_evicted`).
    pub const EVICTED: u32 = 1 << 5;
    /// Its content was never here, or is no more (`Email::remote_only`).
    pub const REMOTE_ONLY: u32 = 1 << 6;
    /// Its place at the provider (`uid`) is in the INBOX there.
    pub const IN_INBOX: u32 = 1 << 7;
    /// It has other places at the provider (`remote_locations`).
    pub const ELSEWHERE: u32 = 1 << 8;
    /// The search index has only a part of it.
    pub const INDEX_PARTIAL: u32 = 1 << 9;
    /// The search index has its words and not its vectors.
    pub const INDEX_WORDS_ONLY: u32 = 1 << 10;
    /// The search index read the content it has now.
    pub const INDEX_CURRENT: u32 = 1 << 11;
    /// Mail of a certified mailbox (`Email::pec`), and among it the receipts of the provider.
    pub const CERTIFIED: u32 = 1 << 12;
    pub const RECEIPT: u32 = 1 << 13;
    /// The copy written here when it was sent (`Email::local_sent`).
    pub const LOCAL_SENT: u32 = 1 << 14;
    /// Listed in Sent, whatever its folder (`Email::is_sent`), unless it is in the Trash or among the spam.
    pub const SENT: u32 = 1 << 15;
    /// The page it opens with is known (`Email::page`). It came without new `RULES`: no message had one before.
    pub const PAGE: u32 = 1 << 16;
}
/// The place of the section (`rules::section_of`) in `marks`: its rank, above the bits.
pub const SECTION: u32 = 24;
/// The version of what `Glance::of` says. When it changes, the saved ones are made again.
pub const RULES: u32 = 2;

/// FNV-1a of a content hash, to compare two of them in 8 bytes. It is saved, so it never changes.
pub fn digest(text: &str) -> u64 {
    text.bytes().fold(0xcbf2_9ce4_8422_2325, |sum, byte| (sum ^ u64::from(byte)).wrapping_mul(0x0100_0000_01b3))
}

#[derive(Clone, Copy, Debug)]
enum Size<'a> {
    Saved(u64),
    Of(&'a Email),
}

#[derive(Clone, Copy, Debug)]
pub struct Glance<'a> {
    pub id: u64,
    pub account_id: u32,
    pub folder: &'a str,
    pub date: i64,
    pub marks: u32,
    pub returned_at: Option<i64>,
    pub snoozed_until: Option<i64>,
    pub reminder_at: Option<i64>,
    pub global_id: Option<u64>,
    /// Its number in the provider's folder, and the numbering it belongs to.
    pub uid: Option<u32>,
    pub uid_validity: Option<u32>,
    /// The content it has at the provider (`digest` of `Email::remote_content_hash`).
    pub content: u64,
    pub index_version: u32,
    /// When the search index tries again.
    pub retry_at: i64,
    size: Size<'a>,
}

impl<'a> Glance<'a> {
    pub fn of(email: &'a Email) -> Self {
        use mark::*;
        let index = &email.search_index;
        let marks = [
            (READ, email.read),
            (DONE, email.done),
            (PINNED, email.pinned),
            (TASK, email.due.is_some() || email.set_aside),
            (DATE_MISSING, email.date_missing),
            (EVICTED, email.storage_evicted),
            (REMOTE_ONLY, email.remote_only),
            (IN_INBOX, email.remote_folder.as_deref().is_some_and(|folder| folder.eq_ignore_ascii_case("INBOX"))),
            (ELSEWHERE, !email.remote_locations.is_empty()),
            (INDEX_PARTIAL, index.partial),
            (INDEX_WORDS_ONLY, index.semantic_pending),
            (INDEX_CURRENT, index.content_hash == email.remote_content_hash),
            (CERTIFIED, email.pec.is_some()),
            (RECEIPT, email.pec.as_ref().is_some_and(|pec| pec.kind.is_receipt())),
            (LOCAL_SENT, email.local_sent),
            (SENT, email.is_sent() && !matches!(email.folder.as_str(), "Trash" | "Spam")),
            (PAGE, email.page.is_some()),
        ]
        .into_iter()
        .filter(|(_, holds)| *holds)
        .fold((super::rules::section_of(email).rank() as u32) << SECTION, |marks, (mark, _)| marks | mark);
        Self {
            id: email.id,
            account_id: email.account_id,
            folder: &email.folder,
            date: email.date,
            marks,
            returned_at: email.returned_at,
            snoozed_until: email.snoozed_until,
            reminder_at: email.reminder_at,
            global_id: email.remote_global_id,
            uid: email.uid,
            uid_validity: email.remote_uid_validity,
            content: digest(&email.remote_content_hash),
            index_version: index.version,
            retry_at: index.retry_at,
            size: Size::Of(email),
        }
    }
    /// One that was saved, `bytes` included. The fields it is not given are for the caller to set.
    pub fn saved(id: u64, account_id: u32, folder: &'a str, date: i64, marks: u32, bytes: u64) -> Self {
        Self {
            id,
            account_id,
            folder,
            date,
            marks,
            returned_at: None,
            snoozed_until: None,
            reminder_at: None,
            global_id: None,
            uid: None,
            uid_validity: None,
            content: 0,
            index_version: 0,
            retry_at: 0,
            size: Size::Saved(bytes),
        }
    }
    /// What the message takes for the quota of its account, its files apart.
    pub fn bytes(&self) -> u64 {
        match self.size {
            Size::Saved(bytes) => bytes,
            Size::Of(email) => super::storage::serialized_bytes(email),
        }
    }
    pub fn has(&self, mark: u32) -> bool {
        self.marks & mark != 0
    }
    /// Its card in the inbox (`rules::section_of`).
    pub fn section(&self) -> Section {
        Section::ORDER.get((self.marks >> SECTION) as usize).copied().unwrap_or(Section::New)
    }

    /// The folders that list it: its own, and Sent for a message to oneself.
    pub fn folders(&self) -> impl Iterator<Item = &'a str> {
        let sent = self.has(mark::SENT) && !self.folder.eq_ignore_ascii_case("Sent");
        std::iter::once(self.folder).chain(sent.then_some("Sent"))
    }

    /// Neither in the Trash nor among the spam.
    pub fn is_live(&self) -> bool {
        !matches!(self.folder, "Trash" | "Spam")
    }
    pub fn is_task(&self) -> bool {
        !self.has(mark::DONE) && self.folder != "Trash" && self.has(mark::TASK)
    }
    /// The person is waiting for an answer to this message: it carries a follow-up reminder. It is out of
    /// the inbox and of the tasks until the reminder is due or an answer comes (`scheduler`), and is listed
    /// under «In attesa».
    pub fn is_waiting(&self) -> bool {
        !self.has(mark::DONE) && self.reminder_at.is_some() && self.is_live()
    }
    /// Waiting, and the reminder is still ahead: the message stays out of the inbox.
    pub fn waits_until_after(&self, now: i64) -> bool {
        self.is_waiting() && self.reminder_at.is_some_and(|at| at > now)
    }
    pub fn is_snoozed(&self, now: i64) -> bool {
        self.snoozed_until.is_some_and(|at| at > now)
    }
    /// A message that came back is as recent as its return.
    pub fn inbox_date(&self) -> i64 {
        self.returned_at.unwrap_or(self.date)
    }
    /// What identifies the message in the counts of the search index: the copies of one Gmail message
    /// are one.
    pub fn identity(&self) -> (Option<u64>, u64) {
        (self.global_id, if self.global_id.is_some() { 0 } else { self.id })
    }
}
