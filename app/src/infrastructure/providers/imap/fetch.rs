use super::protocol;

pub(crate) trait ResponseStream {
    fn reserve_body(&self, _bytes: u64) -> Result<(), String> { Ok(()) }
    fn drain(&self, failed: &[u8]) -> Result<(), String>;
}

pub(crate) fn recover(error: &protocol::Error, stream: Option<&dyn ResponseStream>) -> Result<(), String> {
    match (error, stream) {
        (protocol::Error::Parse(protocol::error::ParseError::Invalid(read)), Some(stream)) => stream.drain(read),
        _ => Err(error.to_string()),
    }
}

/// Headers, flags and structure of `uids`. A message whose structure imap cannot read (a name that is
/// not UTF-8, an odd nested message) fails the reply of its whole group, and would stop the sync of the
/// account for good: the group is read again in halves, and that message without its structure.
pub(crate) fn fetch_rows<T: std::io::Read + std::io::Write>(
    s: &mut protocol::Session<T>,
    stream: Option<&dyn ResponseStream>,
    uids: &[u32],
) -> Result<Vec<protocol::types::ZeroCopy<Vec<protocol::types::Fetch>>>, String> {
    let set = uids.iter().map(u32::to_string).collect::<Vec<_>>().join(",");
    match s.uid_fetch(&set, "(UID FLAGS RFC822.SIZE INTERNALDATE BODYSTRUCTURE BODY.PEEK[HEADER])") {
        Ok(rows) => Ok(vec![rows]),
        Err(error) => {
            recover(&error, stream)?;
            if uids.len() > 1 {
                let (first, rest) = uids.split_at(uids.len() / 2);
                let mut rows = fetch_rows(s, stream, first)?;
                rows.extend(fetch_rows(s, stream, rest)?);
                return Ok(rows);
            }
            s.uid_fetch(&set, "(UID FLAGS RFC822.SIZE INTERNALDATE BODY.PEEK[HEADER])").map(|rows| vec![rows]).map_err(|e| e.to_string())
        }
    }
}
