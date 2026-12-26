//! Message format shared by the reader, drafts, saved mail, PEC and the index.
//! No I/O. A parsed message owns its structure and borrows the input bytes.
mod encoding;
mod files;
mod metadata;
mod pictures;
pub(crate) mod write;
pub(crate) use encoding::{decode_base64, decode_charset, decode_web_base64};
pub use metadata::{FileInfo, FileRole, Size};
pub use files::{Part, is_message};
pub(crate) use files::{file_name, parameter_name};
#[cfg(test)]
pub(crate) use files::joined_words;

use super::model::Email;
use mail_parser::{Address, MessageParser, MimeHeaders, PartType};
use std::borrow::Cow;

pub(crate) fn key(value: &str) -> &str {
    value.trim().trim_start_matches('<').trim_end_matches('>')
}

const DRAFT_ID: &str = "X-Qamille-Draft-Id";

pub struct Message<'a> {
    inner: mail_parser::Message<'a>,
}

impl<'a> Message<'a> {
    pub fn parse(raw: &'a [u8]) -> Option<Self> {
        MessageParser::default().parse(raw).map(|inner| Self { inner })
    }

    pub(crate) fn attached(raw: &'a [u8]) -> Result<Self, String> {
        let message = Self::parse(raw).ok_or("The attached message could not be read.")?;
        let m = &message.inner;
        if m.from().is_none() && m.to().is_none() && m.subject().is_none()
            && m.date().is_none() && m.message_id().is_none()
        {
            return Err("The attachment is not an email message.".into());
        }
        Ok(message)
    }

    pub fn subject(&self) -> Option<&str> {
        self.inner.subject()
    }

    pub fn message_id(&self) -> Option<&str> {
        self.inner.message_id()
    }

    pub fn header(&self, name: &'static str) -> Option<&str> {
        self.inner.header_raw(name)
    }

    /// For an editable draft or an explicit request for HTML, plain text can
    /// be converted. The message reader only shows HTML sent by the author.
    pub fn html(&self) -> Option<Cow<'_, str>> {
        self.inner.body_html(0)
    }

    /// Drafts saved before the two renamings may still have the older headers.
    pub fn draft_key(&self) -> Option<&str> {
        [DRAFT_ID, "X-Qemille-Draft-Id", "X-Sparklone-Draft-Id"]
            .into_iter().find_map(|name| self.header(name)).map(str::trim)
    }

    pub(crate) fn blind_copies(&self) -> Vec<String> {
        addresses(self.inner.bcc())
    }

    pub(crate) fn recipients(&self) -> (Vec<String>, Vec<String>) {
        (people(self.inner.to()), people(self.inner.cc()))
    }

    /// A named HTML alternative can be both displayed and saved. Relying
    /// solely on the parser's attachment list would drop it from the index.
    pub fn files(&self) -> impl Iterator<Item = Part<'_>> {
        self.inner.parts.iter().enumerate().filter_map(move |(index, part)| {
            if matches!(part.body, PartType::Multipart(_)) {
                return None;
            }
            let (major, minor) = part.content_type()
                .map(|ty| (ty.ctype(), ty.subtype().unwrap_or_default()))
                .unwrap_or(("text", "plain"));
            let named = part.attachment_name().is_some();
            let attached = part.content_disposition().is_some_and(|d| d.is_attachment());
            // Keep unnamed parts recovered by the parser, including damaged text.
            if lists_file(major, minor, named, attached)
                || self.inner.attachments.binary_search(&(index as u32)).is_ok()
            {
                self.part(index)
            } else {
                None
            }
        })
    }

    fn part(&self, index: usize) -> Option<Part<'_>> {
        Some(Part { message: &self.inner, part: self.inner.parts.get(index)?, index })
    }

    /// PEC identifies its envelope parts by header, including parts which
    /// appear inline. Never descend into an attached message.
    pub(crate) fn named(&self, names: &[&str]) -> Option<Part<'_>> {
        let index = self.inner.parts.iter().position(|part| {
            part.attachment_name().is_some_and(|name| names.iter().any(|n| name.trim().eq_ignore_ascii_case(n)))
        })?;
        self.part(index)
    }

    pub(crate) fn embedded_message(&self) -> Option<Part<'_>> {
        let index = self.inner.parts.iter().position(|part| matches!(part.body, PartType::Message(_)))?;
        self.part(index)
    }

    pub(crate) fn part_count(&self) -> usize {
        self.inner.parts.len()
    }

    pub fn email(&self, id: u64, account_id: u32) -> Email {
        let mut email = self.envelope(id, account_id);
        email.attachments = self.files().enumerate().map(|(i, part)| {
            part.info().attachment(id.saturating_mul(100).saturating_add(i as u64))
        }).collect();
        email
    }

    /// Header and body fields only. An indexer or server listing supplies
    /// its own attachment records and need not decode file payloads here.
    pub(crate) fn envelope(&self, id: u64, account_id: u32) -> Email {
        let msg = &self.inner;
        let (from_name, from_addr) = msg
            .from()
            .and_then(|f| f.first())
            .map(|f| {
                let addr = f.address().unwrap_or("").to_string();
                (f.name().map(String::from).unwrap_or_else(|| addr.clone()), addr)
            })
            .unwrap_or_default();
        let mut body = msg.body_text(0).map(|t| t.to_string()).unwrap_or_default();
        if body.trim().is_empty() && let Some(h) = msg.body_html(0) {
            body = super::text::html_to_text(&h);
        }
        // `body_html` would also convert a plain-only message; keep real HTML parts only.
        let body_html = match msg.html_part(0).map(|part| &part.body) {
            Some(mail_parser::PartType::Html(html)) if !html.trim().is_empty() => html.to_string(),
            _ => String::new(),
        };
        // The same headers the original reads for its machine-mail checks.
        let header = |name: &str| msg.header_raw(name).map(|v| v.trim().to_lowercase());
        let precedence = header("Precedence").unwrap_or_default();
        let bulk = header("List-Unsubscribe").is_some() || precedence == "bulk" || precedence == "list";
        let auto_submitted = header("Auto-Submitted").is_some_and(|v| !v.starts_with("no"));
        let calendar = msg.parts.iter().any(|p| p.content_type().is_some_and(|c| c.ctype().eq_ignore_ascii_case("text") && c.subtype().is_some_and(|x| x.eq_ignore_ascii_case("calendar"))))
            || msg.attachments().any(|p| p.attachment_name().is_some_and(|name| name.to_ascii_lowercase().ends_with(".ics")));
        let message_id = msg.message_id().unwrap_or("").to_string();
        let in_reply_to = msg.in_reply_to().as_text().map(String::from);
        let thread = in_reply_to.clone().unwrap_or_else(|| message_id.clone());
        let references = msg.references().as_text_list().unwrap_or_default().iter().map(|id| id.to_string()).collect();
        Email {
            id,
            account_id,
            folder: "Inbox".into(),
            thread_id: thread,
            message_id,
            in_reply_to: in_reply_to.unwrap_or_default(),
            from_name,
            from_addr,
            reply_to_addresses: addresses(msg.reply_to()),
            references,
            to: addresses(msg.to()),
            cc: addresses(msg.cc()),
            subject: msg.subject().unwrap_or("(no subject)").to_string(),
            body,
            body_html,
            date: msg.date().map(|d| d.to_timestamp()).unwrap_or(0),
            date_missing: msg.date().is_none(),
            bulk,
            auto_submitted,
            calendar,
            ..Default::default()
        }
    }
}

/// Apply the same rule to the fields available in both MIME and BODYSTRUCTURE.
/// Only unnamed body text can be left out of the list of downloadable files.
pub(crate) fn lists_file(major: &str, minor: &str, named: bool, attached: bool) -> bool {
    named || attached || !major.eq_ignore_ascii_case("text")
        || !(minor.eq_ignore_ascii_case("plain") || minor.eq_ignore_ascii_case("html"))
}

/// An IMAP section with its MIME headers, already selected by the server.
pub(crate) fn section_bytes(raw: &[u8]) -> Option<Vec<u8>> {
    let parsed = Message::parse(raw)?;
    Some(parsed.part(0)?.bytes().into_owned())
}

fn addresses(list: Option<&Address>) -> Vec<String> {
    list.map(|x| x.iter().filter_map(|p| p.address().map(String::from)).collect()).unwrap_or_default()
}

fn people(address: Option<&Address>) -> Vec<String> {
    address
        .map(|list| {
            list.iter()
                .filter_map(|person| {
                    let addr = person.address()?.trim();
                    Some(match person.name().map(str::trim) {
                        Some(name) if !name.is_empty() && name != addr => format!("{name} <{addr}>"),
                        _ => addr.to_string(),
                    })
                })
                .collect()
        })
        .unwrap_or_default()
}
