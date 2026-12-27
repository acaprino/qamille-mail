//! A single outstanding command per connection. Consume the matching tagged
//! completion before exposing any results. Data parsing failures after that
//! point can be retried on the same connection. Framing failures cannot.
pub mod error;
mod reader;
pub mod types;

use super::{imap_quote, syntax};
pub use error::Error;
use error::Result;
use reader::Budget;
use std::collections::HashSet;
use std::io::{BufReader, Read, Write};
use std::sync::{Arc, atomic::{AtomicBool, Ordering}};
use syntax::{MailboxDatum, Response};
use types::{Capabilities, Fetch, Flag, Name};

pub trait Authenticator {
    type Response: AsRef<[u8]>;
    fn process(&self, challenge: &[u8]) -> Self::Response;
}

pub struct Client<T>(Session<T>);
impl<T> std::fmt::Debug for Client<T> {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result { f.write_str("IMAP client") }
}

pub struct Session<T> {
    reader: Box<BufReader<T>>,
    tag: u64,
    poisoned: Arc<AtomicBool>,
}

fn quote(value: &str) -> Result<String> {
    imap_quote(value).map_err(|_| Error::InvalidCommand)
}

impl<T: Read + Write> Client<T> {
    pub fn new(stream: T) -> Self {
        Self::with_state(stream, Arc::new(AtomicBool::new(false)))
    }
    pub(super) fn with_state(stream: T, poisoned: Arc<AtomicBool>) -> Self {
        Self(Session { reader: Box::new(BufReader::new(stream)), tag: 0, poisoned })
    }
    pub fn read_greeting(&mut self) -> Result<()> {
        let line = Budget::new().response(&mut *self.0.reader)?;
        let mut words = line.split(|b| b.is_ascii_whitespace());
        if words.next() == Some(b"*") && words.next().is_some_and(|s| s.eq_ignore_ascii_case(b"OK")) {
            Ok(())
        } else {
            self.0.poisoned.store(true, Ordering::Relaxed);
            Err(Error::Incomplete)
        }
    }
    pub fn login(mut self, username: impl AsRef<str>, password: impl AsRef<str>)
        -> std::result::Result<Session<T>, (Error, Self)> {
        let result = (|| {
            let user = quote(username.as_ref())?;
            let password = quote(password.as_ref())?;
            self.0.simple(&format!("LOGIN {user} {password}"))
        })();
        match result { Ok(()) => Ok(self.0), Err(e) => Err((e, self)) }
    }
    pub fn authenticate<A: Authenticator>(mut self, mechanism: &str, auth: &A)
        -> std::result::Result<Session<T>, (Error, Self)> {
        let mut challenges = 0;
        let result = self.0.exchange(&format!("AUTHENTICATE {mechanism}"), |challenge, stream| {
            challenges += 1;
            if challenges > 2 { return Err(Error::Incomplete); }
            let answer = auth.process(challenge);
            let encoded = crate::domain::text::base64(answer.as_ref());
            stream.write_all(encoded.as_bytes())?;
            Ok(())
        });
        match result { Ok(_) => Ok(self.0), Err(e) => Err((e, self)) }
    }
}

impl<T: Read + Write> Session<T> {
    fn exchange(&mut self, command: &str, mut continuation: impl FnMut(&[u8], &mut T) -> Result<()>)
        -> Result<Vec<Vec<u8>>> {
        if command.contains(['\r', '\n', '\0']) { return Err(Error::InvalidCommand); }
        if self.poisoned.load(Ordering::Relaxed) { return Err(Error::Incomplete); }
        self.tag += 1;
        let tag = format!("a{}", self.tag);
        let result = (|| {
            let mut replies = Vec::new();
            let mut budget = Budget::new();
            let stream = self.reader.get_mut();
            stream.write_all(format!("{tag} {command}\r\n").as_bytes())?;
            stream.flush()?;
            loop {
                let line = budget.response(&mut *self.reader)?;
                if let Some(data) = line.strip_prefix(b"+") {
                    let stream = self.reader.get_mut();
                    continuation(data.trim_ascii(), stream)?;
                    stream.write_all(b"\r\n")?;
                    stream.flush()?;
                    continue;
                }
                let mut fields = line.trim_ascii().splitn(3, |b| *b == b' ');
                let first = fields.next().ok_or(Error::Incomplete)?;
                let status = fields.next().ok_or(Error::Incomplete)?;
                if first == b"*" {
                    if status.is_empty() || !status[0].is_ascii_alphanumeric() {
                        return Err(Error::Incomplete);
                    }
                    if status.eq_ignore_ascii_case(b"BYE") && command != "LOGOUT" { return Err(Error::Incomplete); }
                    if !status.eq_ignore_ascii_case(b"NO") && !status.eq_ignore_ascii_case(b"BAD") {
                        if replies.len() >= 500_000 { return Err(Error::Incomplete); }
                        replies.push(line);
                    }
                    continue;
                }
                if first != tag.as_bytes() { return Err(Error::Incomplete); }
                if status.eq_ignore_ascii_case(b"OK") { return Ok(replies); }
                let reason = String::from_utf8_lossy(fields.next().unwrap_or_default()).into_owned();
                if status.eq_ignore_ascii_case(b"NO") { return Err(Error::No(reason)); }
                if status.eq_ignore_ascii_case(b"BAD") { return Err(Error::Bad(reason)); }
                return Err(Error::Incomplete);
            }
        })();
        if !matches!(&result, Ok(_) | Err(Error::No(_) | Error::Bad(_))) {
            self.poisoned.store(true, Ordering::Relaxed);
        }
        result
    }

    pub(super) fn command(&mut self, command: &str) -> Result<Vec<Vec<u8>>> {
        self.exchange(command, |_, _| Err(Error::Incomplete))
    }
    pub fn run_command_and_read_response(&mut self, command: impl AsRef<str>) -> Result<Vec<u8>> {
        Ok(self.command(command.as_ref())?.concat())
    }
    fn simple(&mut self, command: &str) -> Result<()> {
        self.command(command).map(|_| ())
    }
    pub fn logout(&mut self) -> Result<()> {
        let result = self.simple("LOGOUT");
        self.poisoned.store(true, Ordering::Relaxed);
        result
    }
    pub fn noop(&mut self) -> Result<()> { self.simple("NOOP") }
    pub fn capabilities(&mut self) -> Result<Capabilities> {
        let mut values = Vec::new();
        for line in self.command("CAPABILITY")? {
            let mut fields = line.split(|b| b.is_ascii_whitespace()).skip(1);
            if fields.next().is_some_and(|word| word.eq_ignore_ascii_case(b"CAPABILITY")) {
                values.extend(fields.filter(|word| !word.is_empty()).map(|word| String::from_utf8_lossy(word).into_owned()));
            }
        }
        Ok(Capabilities(values))
    }
    pub fn list(&mut self, reference: Option<&str>, pattern: Option<&str>) -> Result<Vec<Name>> {
        let reference = quote(reference.unwrap_or(""))?;
        let pattern = quote(pattern.unwrap_or("*"))?;
        let mut names = Vec::new();
        for line in self.command(&format!("LIST {reference} {pattern}"))? {
            if !is_data(&line, 1, b"LIST") { continue; }
            match Response::parse(&line) {
                Ok(([], Response::MailboxData(MailboxDatum::List(data)))) => names.push(Name::new(data)),
                _ => return Err(Error::Malformed),
            }
        }
        Ok(names)
    }
    pub fn uid_search(&mut self, query: impl AsRef<str>) -> Result<HashSet<u32>> {
        let mut found = HashSet::new();
        let mut answered = false;
        for line in self.command(&format!("UID SEARCH {}", query.as_ref()))? {
            if !is_data(&line, 1, b"SEARCH") { continue; }
            match Response::parse(&line) {
                Ok(([], Response::MailboxData(MailboxDatum::Search(ids)))) => {
                    answered = true;
                    found.extend(ids);
                }
                _ => return Err(Error::Malformed),
            }
        }
        if !answered { return Err(Error::Malformed); }
        Ok(found)
    }
    fn read_rows(&mut self, command: &str) -> Result<Vec<Fetch>> {
        let mut rows = Vec::new();
        for line in self.command(command)? {
            if !is_data(&line, 2, b"FETCH") { continue; }
            match Response::parse(&line) {
                Ok(([], Response::Fetch(_, attrs))) => rows.push(Fetch::new(attrs)),
                _ => return Err(Error::Malformed),
            }
        }
        Ok(rows)
    }
    pub fn fetch(&mut self, set: impl AsRef<str>, query: impl AsRef<str>) -> Result<Vec<Fetch>> {
        self.read_rows(&format!("FETCH {} {}", set.as_ref(), query.as_ref()))
    }
    pub fn uid_fetch(&mut self, set: impl AsRef<str>, query: impl AsRef<str>) -> Result<Vec<Fetch>> {
        self.read_rows(&format!("UID FETCH {} {}", set.as_ref(), query.as_ref()))
    }
    /// Only the requested UID can justify fetching the whole message. The parser
    /// can consume a malformed BODYSTRUCTURE as an unknown extension. Prefer a
    /// valid structure anywhere in the completed reply, including after FLAGS.
    pub fn uid_bodystructure(&mut self, uid: u32) -> Result<Option<syntax::BodyStructure<'static>>> {
        let rows = self.uid_fetch(uid.to_string(), "(UID BODYSTRUCTURE)")?;
        let mut unknown = false;
        for row in rows.into_iter().filter(|row| row.uid == Some(uid)) {
            for value in row.attributes {
                match value {
                    syntax::AttributeValue::BodyStructure(body) => return Ok(Some(body)),
                    syntax::AttributeValue::Unknown => unknown = true,
                    _ => {}
                }
            }
        }
        if unknown { return Err(Error::Malformed); }
        Ok(None)
    }
    pub fn uid_store(&mut self, set: impl AsRef<str>, query: impl AsRef<str>) -> Result<()> {
        self.simple(&format!("UID STORE {} {}", set.as_ref(), query.as_ref()))
    }
    pub fn uid_copy(&mut self, set: &str, folder: &str) -> Result<()> {
        self.simple(&format!("UID COPY {set} {}", quote(folder)?))
    }
    pub fn uid_mv(&mut self, set: impl AsRef<str>, folder: &str) -> Result<()> {
        self.simple(&format!("UID MOVE {} {}", set.as_ref(), quote(folder)?))
    }
    pub fn uid_expunge(&mut self, set: &str) -> Result<()> {
        self.simple(&format!("UID EXPUNGE {set}"))
    }
    pub fn create(&mut self, folder: &str) -> Result<()> {
        self.simple(&format!("CREATE {}", quote(folder)?))
    }
    pub fn append_with_flags(&mut self, folder: &str, raw: &[u8], flags: &[Flag]) -> Result<()> {
        let flags = flags.iter().map(|flag| match flag {
            Flag::Seen => "\\Seen", Flag::Answered => "\\Answered", Flag::Flagged => "\\Flagged",
        }).collect::<Vec<_>>().join(" ");
        let command = format!("APPEND {} ({flags}) {{{}}}", quote(folder)?, raw.len());
        let mut sent = false;
        self.exchange(&command, |_, stream| {
            if sent { return Err(Error::Incomplete); }
            sent = true;
            stream.write_all(raw)?;
            Ok(())
        })?;
        if sent { Ok(()) } else { Err(Error::Append) }
    }
}

fn is_data(line: &[u8], index: usize, kind: &[u8]) -> bool {
    line.split(|b| b.is_ascii_whitespace()).filter(|w| !w.is_empty())
        .nth(index).is_some_and(|w| w.eq_ignore_ascii_case(kind))
}
