//! Keep the decoded file distinct from any text produced for display or indexing.
use mail_parser::{Charset, Encoding, MessagePart};
use std::borrow::Cow;

/// Whether an attachment should open as a message rather than a document.
/// Keep in step with `desktop/src/lib/attached-message.ts`.
pub fn is_message(name: &str, mime: &str) -> bool {
    let mime = mime.trim();
    mime.eq_ignore_ascii_case("message/rfc822")
        || mime.eq_ignore_ascii_case("message/global")
        || name
            .rsplit_once('.')
            .is_some_and(|(_, extension)| extension.trim().eq_ignore_ascii_case("eml"))
}

fn part_mime(part: &mail_parser::MessagePart) -> String {
    part.content_type()
        .map(|c| format!("{}/{}", c.ctype(), c.subtype().unwrap_or("octet-stream")))
        .unwrap_or_else(|| "application/octet-stream".into())
        .to_ascii_lowercase()
}

/// Extension for an unnamed part, so previews and text extraction, which pick
/// a format by extension, still recognise it.
fn extension_for(mime: &str) -> Option<&'static str> {
    Some(match mime {
        "message/rfc822" | "message/global" => "eml",
        "application/pdf" => "pdf",
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document" => "docx",
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" => "xlsx",
        "application/vnd.openxmlformats-officedocument.presentationml.presentation" => "pptx",
        "application/vnd.oasis.opendocument.text" => "odt",
        "application/vnd.oasis.opendocument.spreadsheet" => "ods",
        "application/vnd.oasis.opendocument.presentation" => "odp",
        "application/xml" | "text/xml" => "xml",
        "application/json" => "json",
        "text/plain" => "txt",
        "text/html" => "html",
        "text/csv" => "csv",
        "text/calendar" => "ics",
        "image/png" => "png",
        "image/jpeg" => "jpg",
        "image/gif" => "gif",
        "image/webp" => "webp",
        _ => return None,
    })
}

pub(crate) fn file_name(name: Option<&str>, mime: &str) -> String {
    if let Some(name) = name.map(str::trim).filter(|n| !n.is_empty()) {
        return name.to_owned();
    }
    match extension_for(mime) {
        Some("eml") => "message.eml".into(),
        Some(extension) => format!("attachment.{extension}"),
        None => "attachment".into(),
    }
}

/// A borrowed leaf of the current message. A forwarded email is a single leaf.
/// Its own parts belong to another message and may reuse all the same names.
#[derive(Clone, Copy)]
pub struct Part<'a> {
    pub(super) part: MessagePart<'a>,
    pub(super) index: usize,
}

impl<'a> Part<'a> {
    pub fn mime(self) -> String {
        if self.part.is_message() && self.part.content_type().is_none() {
            "message/rfc822".into()
        } else {
            part_mime(&self.part)
        }
    }

    pub fn name(self) -> String {
        self.name_for(&self.mime())
    }

    pub(super) fn name_for(self, mime: &str) -> String {
        // Fix separators only in MIME headers. Rewriting the whole message
        // would also change offsets and bytes inside a file.
        let name = self.part.attachment_name();
        let headers = self.part.raw_headers();
        if let Some(name) = name
            && headers.windows(2).any(|s| s == b"?=")
            && let Ok(raw) = std::str::from_utf8(headers)
        {
            let joined = joined_words(raw);
            if joined != raw
                && let Some(parsed) = mail_parser::MessageParser::default().parse(joined.as_bytes())
                && let Some(corrected) = parsed.attachment_name()
                && crate::domain::mail_identity::same_words(name, corrected)
            {
                return file_name(Some(corrected), mime);
            }
        }
        file_name(name, mime)
    }

    pub fn content_id(self) -> Option<&'a str> {
        self.part.content_id().map(|id| id.trim().trim_matches(['<', '>']))
    }

    pub fn is_message(self) -> bool {
        self.part.is_message() || is_message(&self.name(), &self.mime())
    }

    pub fn bytes(self) -> Cow<'a, [u8]> {
        part_bytes(self.part)
    }

    pub fn text_bytes(self) -> Cow<'a, [u8]> {
        part_text(self.part)
    }

    /// The existing index uses the ordinal of the MIME node, including containers.
    pub(crate) fn ordinal(self) -> usize {
        self.index
    }
}

/// Decode transport only. If a sender declares a false encoding, the
/// original bytes are safer than the decoder's best guess.
fn part_bytes(part: MessagePart<'_>) -> Cow<'_, [u8]> {
    let raw = part.raw_body();
    if part.encoding() == Encoding::QuotedPrintable {
        // The delimiter owns the final CRLF. On a real line ending remove
        // transport padding and the soft break, never an escaped space.
        let line_end = matches!(part.message().source_bytes().get(part.offset_end() as usize), Some(b'\r' | b'\n'));
        if line_end {
            let mut line = raw;
            while let [rest @ .., b' ' | b'\t' | b'\r' | b'\x0C'] = line {
                line = rest;
            }
            line = line.strip_suffix(b"=").unwrap_or(line);
            if line.len() != raw.len() {
                let (decoded, broken) = Encoding::QuotedPrintable.decode_checked(line);
                return if broken { raw.into() } else { decoded };
            }
        }
    }
    let (decoded, problems) = part.decoded_checked();
    if problems.is_empty() { decoded } else { raw.into() }
}

/// Preview and search use the declared alphabet. A UTF-16 mark or valid
/// non-ASCII UTF-8 already identifies the file. Keep unknown bytes available
/// to the document reader if the conversion would have lost characters.
fn part_text(part: MessagePart<'_>) -> Cow<'_, [u8]> {
    let sent = part_bytes(part);
    if !part.is_text() || sent.starts_with(&[0xFF, 0xFE]) || sent.starts_with(&[0xFE, 0xFF])
        || (!sent.is_ascii() && std::str::from_utf8(&sent).is_ok()) {
        return sent;
    }
    let charset = part.content_type().and_then(|kind| kind.attribute("charset"))
        .and_then(|label| Charset::from_label(label.as_bytes()));
    let Some(charset) = charset else { return sent };
    Cow::Owned(charset.decode(&sent).into_owned().into_bytes())
}

/// The white space between two encoded words only separates them (RFC 2047, 6.2), and the parser keeps it inside quotes.
pub(crate) fn joined_words(value: &str) -> String {
    let mut parts = value.split("?=");
    let mut joined = parts.next().unwrap_or_default().to_owned();
    for part in parts {
        joined.push_str("?=");
        let next = part.trim_start();
        joined.push_str(if next.starts_with("=?") { next } else { part });
    }
    joined
}

/// Decode IMAP's parameter pairs with the same MIME parser as a full message.
/// Only fixed header names are written. A quoted value must remain a single parameter.
pub(crate) fn parameter_name(content: &[(&str, &str)], disposition: &[(&str, &str)]) -> Option<String> {
    let mut headers = String::new();
    for (header, parameters) in [("Content-Type: application/octet-stream", content), ("Content-Disposition: attachment", disposition)] {
        headers.push_str(header);
        for &(name, value) in parameters {
            if !name.bytes().all(|b| b.is_ascii_alphanumeric() || matches!(b, b'*' | b'-' | b'_')) {
                continue;
            }
            let value = joined_words(&value.replace(char::is_control, " "));
            if name.ends_with('*') {
                headers.push_str(&format!("; {name}={value}"));
            } else {
                let escaped = value.replace('\\', "\\\\").replace('"', "\\\"");
                headers.push_str(&format!("; {name}=\"{escaped}\""));
            }
        }
        headers.push_str("\r\n");
    }
    headers.push_str("\r\n");
    mail_parser::MessageParser::default().parse(headers.as_bytes())?.attachment_name().map(str::to_owned)
}

impl super::Message<'_> {
    /// Compare sent files in MIME order. Images created from our HTML
    /// already belong to the body of the local copy.
    pub(crate) fn file_digests(&self) -> Vec<(String, String)> {
        use sha2::{Digest, Sha256};
        self.files()
            .filter(|part| !part.content_id().is_some_and(|id| id.starts_with(super::pictures::PICTURE_ID)))
            .map(|part| (part.name(), format!("{:x}", Sha256::digest(part.bytes().as_ref()))))
            .collect()
    }
}
