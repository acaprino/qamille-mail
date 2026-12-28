//! Google mail, its local example account and its read-only index source.
pub mod api;
pub mod command;
mod gateway;
pub use gateway::GmailGateway;
pub mod mail;
pub mod gmail_drafts;
pub mod mail_index_source;
mod mail_reader;
mod mail_cache_download;
#[cfg(feature = "test-support")]
pub use mail_cache_download::metered_sync;
#[cfg(feature = "test-support")]
pub mod gmail_downloads;
#[cfg(not(feature = "test-support"))]
mod gmail_downloads;
