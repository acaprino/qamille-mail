use super::protocol;
use std::io::{Read, Write};

#[derive(Clone, Copy)]
pub enum Mode { Read, Write }

#[derive(Default, Debug)]
pub struct Mailbox {
    pub uid_validity: Option<u32>,
    pub uid_next: Option<u32>,
    pub exists: u32,
}

/// Parse only the untagged mailbox data. The command reader checks the tag.
/// An unsolicited NO is an alert, not the result of SELECT.
pub fn open<T: Read + Write>(
    session: &mut protocol::Session<T>, mode: Mode, folder: impl AsRef<str>,
) -> protocol::error::Result<Mailbox> {
    let command = match mode { Mode::Read => "EXAMINE", Mode::Write => "SELECT" };
    let folder = imap_quote(folder.as_ref()).map_err(|e| std::io::Error::new(std::io::ErrorKind::InvalidInput, e))?;
    let answer = session.command(&format!("{command} {folder}"))?;
    let mut mailbox = Mailbox::default();
    for response in answer {
        let line = String::from_utf8_lossy(&response);
        let mut words = line.split_ascii_whitespace();
        if words.next() != Some("*") { continue; }
        let (Some(kind), Some(code)) = (words.next(), words.next()) else { continue };
        if code.eq_ignore_ascii_case("EXISTS") {
            mailbox.exists = kind.parse().unwrap_or(mailbox.exists);
        } else if kind.eq_ignore_ascii_case("OK") {
            let value = words.next().and_then(|v| v.strip_suffix(']')).and_then(|v| v.parse().ok());
            if code.eq_ignore_ascii_case("[UIDVALIDITY") { mailbox.uid_validity = value; }
            if code.eq_ignore_ascii_case("[UIDNEXT") { mailbox.uid_next = value; }
        }
    }
    Ok(mailbox)
}

pub(crate) fn imap_quote(value: &str) -> Result<String, String> {
    if value.chars().any(char::is_control) { return Err("Invalid message identifier".into()); }
    Ok(format!("\"{}\"", value.replace('\\', "\\\\").replace('"', "\\\"")))
}

pub(crate) fn search_uids<T: Read + Write>(
    session: &mut protocol::Session<T>, query: impl AsRef<str>,
) -> Result<std::collections::HashSet<u32>, String> {
    session.uid_search(query).map_err(|error| error.to_string())
}

/// Use only when UIDPLUS was announced and MOVE was not.
pub(crate) fn move_with_uidplus<T: Read + Write>(
    session: &mut protocol::Session<T>, uid: u32, folder: &str,
) -> Result<(), String> {
    let set = uid.to_string();
    session.uid_copy(&set, folder).map_err(|e| e.to_string())?;
    session.uid_store(&set, "+FLAGS (\\Deleted)").map_err(|e| e.to_string())?;
    session.uid_expunge(&set).map(|_| ()).map_err(|e| e.to_string())
}


pub(crate) fn apply_flag<T: Read + Write>(
    session: &mut protocol::Session<T>, uid: u32, seen: bool, value: bool,
) -> protocol::error::Result<()> {
    let flag = if seen { "\\Seen" } else { "\\Flagged" };
    let action = if value { '+' } else { '-' };
    session.uid_store(uid.to_string(), format!("{action}FLAGS ({flag})")).map(|_| ())
}
