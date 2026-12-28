//! Mail provider adapters and their shared transports.
pub mod imap;
pub mod report;
pub mod gmail;
pub mod pec;

/// Push a local action to the server (best effort).
pub enum Remote {
    Seen(bool),
    Flag(bool),
    Move(String),
    Archive,
    Label(String),
    ExistingLabel(String),
    RemoveLabel(String),
    Spam,
}
