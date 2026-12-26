use std::{fmt, io};
pub type Result<T> = std::result::Result<T, Error>;

#[derive(Debug)]
pub enum Error {
    Io(io::Error),
    No(String),
    Bad(String),
    Append,
    Malformed,
    Incomplete,
    InvalidCommand,
}
impl From<io::Error> for Error {
    fn from(error: io::Error) -> Self { Self::Io(error) }
}
impl fmt::Display for Error {
    fn fmt(&self, out: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Io(error) => write!(out, "IO error: {error}"),
            Self::No(reason) => write!(out, "No Response: {reason}"),
            Self::Bad(reason) => write!(out, "Bad Response: {reason}"),
            Self::Append => out.write_str("The server did not accept the message"),
            Self::Malformed => out.write_str("Invalid IMAP response"),
            Self::Incomplete => out.write_str("The mail server did not finish its answer. Try again."),
            Self::InvalidCommand => out.write_str("Invalid IMAP command"),
        }
    }
}
impl std::error::Error for Error {}
