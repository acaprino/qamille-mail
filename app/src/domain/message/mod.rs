//! Message format shared by the reader, drafts, saved mail, PEC and the index.
//! No I/O. A parsed message owns its structure and borrows the input bytes.
mod body;
mod encoding;
mod files;
mod metadata;
mod pictures;
pub(crate) mod pieces;
pub(crate) mod write;
pub(crate) use encoding::{decode_base64, decode_charset, decode_web_base64};
pub use metadata::{FileInfo, FileRole, Size};
pub use files::{Part, is_message};
pub(crate) use files::{file_name, parameter_name};
#[cfg(test)]
pub(crate) use files::joined_words;

use super::model::Email;
use mail_parser::{AddressList, MessageParser};
use std::borrow::Cow;

pub(crate) fn key(value: &str) -> &str {
    value.trim().trim_start_matches('<').trim_end_matches('>')
}

const DRAFT_ID: &str = "X-Qamille-Draft-Id";
/// Shown in place of the subject of a message that has none. No draft takes it for a subject.
pub(crate) const NO_SUBJECT: &str = "(no subject)";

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
        self.inner.subject().filter(|s| !s.trim().is_empty())
    }

    pub fn message_id(&self) -> Option<&str> {
        self.inner.message_id()
    }

    pub fn header(&self, name: &'static str) -> Option<&str> {
        std::str::from_utf8(self.inner.headers().get(name)?.raw_value()).ok()
    }

    /// For an editable draft or an explicit request for HTML, plain text can
    /// be converted. The message reader only shows HTML sent by the author.
    pub fn html(&self) -> Option<Cow<'_, str>> {
        self.original_html().or_else(|| self.inner.body_html(0))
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

    /// Global part IDs include nested messages. File positions in the index
    /// are local to the current message, including its multipart containers.
    fn parts(&self) -> impl Iterator<Item = Part<'_>> {
        self.inner.root().parts().enumerate().map(|(index, part)| Part { part, index })
    }

    pub fn files(&self) -> impl Iterator<Item = Part<'_>> {
        self.parts().filter(|item| {
            let part = item.part;
            if part.is_multipart() {
                return false;
            }
            let (major, minor) = part.content_type()
                .map(|ty| (ty.ctype(), ty.subtype().unwrap_or_default()))
                .unwrap_or(("text", "plain"));
            let named = part.attachment_name().is_some();
            let attached = part.content_disposition().is_some_and(|d| d.is_attachment());
            lists_file(major, minor, named, attached) || part.is_attachment() || part.is_message()
        })
    }

    /// The message as it was written, without the bytes of its files: its texts, and what tells its files apart.
    pub(crate) fn without_files(&self) -> Vec<u8> {
        let source = self.inner.root().source_bytes();
        // A named page is a text of the message and a file of it.
        let shown = self.shown();
        let (mut page, mut from) = (Vec::new(), 0);
        for file in self.files().filter(|file| !shown.contains(&file.section())) {
            page.extend_from_slice(source.get(from..file.part.offset_body() as usize).unwrap_or_default());
            from = file.part.offset_end() as usize;
        }
        page.extend_from_slice(source.get(from..).unwrap_or_default());
        page
    }

    /// The certification of an attached email never belongs to its envelope.
    pub(crate) fn named(&self, names: &[&str]) -> Option<Part<'_>> {
        self.parts().find(|item| {
            item.part.attachment_name().is_some_and(|name| names.iter().any(|n| name.trim().eq_ignore_ascii_case(n)))
        })
    }

    pub(crate) fn embedded_message(&self) -> Option<Part<'_>> {
        self.parts().find(|item| item.part.is_message())
    }

    pub(crate) fn part_count(&self) -> usize {
        self.parts().count()
    }

    pub fn email(&self, id: u64, account_id: u32) -> Email {
        let mut email = self.envelope(id, account_id);
        email.attachments = self.files().enumerate().map(|(i, part)| {
            part.descriptor(Vec::new()).attachment(id.saturating_mul(100).saturating_add(i as u64))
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
        let (body, body_html) = self.bodies();
        let header = |name| self.header(name).map(|v| v.trim().to_lowercase());
        let precedence = header("Precedence").unwrap_or_default();
        let bulk = header("List-Unsubscribe").is_some() || precedence == "bulk" || precedence == "list";
        let auto_submitted = header("Auto-Submitted").is_some_and(|v| !v.starts_with("no"));
        let calendar = msg.root().parts().any(|p| p.content_type().is_some_and(|c| c.ctype().eq_ignore_ascii_case("text") && c.subtype().is_some_and(|x| x.eq_ignore_ascii_case("calendar"))))
            || msg.attachments().any(|p| p.attachment_name().is_some_and(|name| name.to_ascii_lowercase().ends_with(".ics")));
        let message_id = msg.message_id().unwrap_or("").to_string();
        let in_reply_to = msg.in_reply_to().and_then(|ids| ids.first()).map(String::from);
        let thread = in_reply_to.clone().unwrap_or_else(|| message_id.clone());
        let references = msg.references().into_iter().flat_map(|ids| ids.iter()).map(str::to_owned).collect();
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
            subject: self.subject().unwrap_or(NO_SUBJECT).to_string(),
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
    Some(parsed.parts().next()?.bytes().into_owned())
}

fn addresses(list: Option<AddressList<'_>>) -> Vec<String> {
    list.map(|x| x.mailboxes().filter_map(|p| p.address().map(String::from)).collect()).unwrap_or_default()
}

fn people(address: Option<AddressList<'_>>) -> Vec<String> {
    address
        .map(|list| {
            list.mailboxes()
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
