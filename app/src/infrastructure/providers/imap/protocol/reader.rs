//! Frame the complete response, including literals, before interpreting data.
//! Only the tag of the outstanding command can complete it.
use super::{Error, Result};
use std::io::{BufRead, Read};
use std::time::{Duration, Instant};

const LINE_LIMIT: usize = 1024 * 1024;
const REPLY_LIMIT: usize = 128 * 1024 * 1024;

pub(super) struct Budget {
    deadline: Instant,
    remaining: usize,
}
impl Budget {
    pub(super) fn new() -> Self {
        Self { deadline: Instant::now() + Duration::from_secs(120), remaining: REPLY_LIMIT }
    }
    fn charge(&mut self, length: usize) -> Result<()> {
        self.remaining = self.remaining.checked_sub(length).ok_or(Error::Incomplete)?;
        if Instant::now() >= self.deadline { return Err(Error::Incomplete); }
        Ok(())
    }
    pub(super) fn response(&mut self, input: &mut impl BufRead) -> Result<Vec<u8>> {
        let mut data = Vec::new();
        loop {
            let start = data.len();
            let length = input.by_ref().take(LINE_LIMIT as u64 + 1).read_until(b'\n', &mut data)?;
            self.charge(length)?;
            if !(2..=LINE_LIMIT).contains(&length) || !data.ends_with(b"\r\n") {
                return Err(Error::Incomplete);
            }
            // Status text is free text. A trailing "{42}" there is not a literal.
            if start == 0 && !may_have_literal(&data) { break; }
            let Some(size) = super::super::wire::literal_size(&data[start..]) else { break };
            self.charge(size)?;
            let previous = data.len();
            data.resize(previous + size, 0);
            for chunk in data[previous..].chunks_mut(64 * 1024) {
                input.read_exact(chunk)?;
                self.charge(0)?;
            }
        }
        Ok(data)
    }
}

fn may_have_literal(line: &[u8]) -> bool {
    let Some(rest) = line.strip_prefix(b"* ") else { return false };
    let mut fields = rest.split(|b| b.is_ascii_whitespace());
    let first = fields.next().unwrap_or_default();
    let kind = if first.iter().all(u8::is_ascii_digit) { fields.next().unwrap_or_default() } else { first };
    [b"FETCH" as &[u8], b"LIST", b"LSUB", b"STATUS", b"ID", b"NAMESPACE", b"METADATA"]
        .iter().any(|name| kind.eq_ignore_ascii_case(name))
}
