//! Shared IMAP operations. Authentication policy, folder roles and
//! extension commands are supplied by the adapter.
pub mod protocol;
pub use imap_proto as syntax;
pub mod idle;
pub mod report;
pub(crate) mod wire;
mod transport;
mod fetch;
mod folders;
pub use folders::{Mode, Mailbox, open};
pub(crate) use folders::{imap_quote, search_uids, move_with_uidplus, apply_flag};
pub(crate) use transport::{connect_stream, login_error, password, smtp_transport};
pub(crate) use fetch::{ResponseStream, recover, fetch_rows};
pub(crate) type Session = wire::Session<native_tls::TlsStream<std::net::TcpStream>>;
