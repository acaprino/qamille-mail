//! MIME composition for both delivery and local export. No paths or transports.
use super::{DRAFT_ID, key, pictures};
use crate::domain::{mail_identity::parse_recipient, model::Email};
use lettre::{
    Address, Message,
    address::Envelope,
    message::{
        Attachment, Mailbox, MessageBuilder, MultiPart, SinglePart,
        header::{ContentType, HeaderName, HeaderValue},
    },
};

pub(crate) struct Fields<'a> {
    pub from_name: &'a str,
    pub from_addr: &'a str,
    pub subject: &'a str,
    pub message_id: Option<&'a str>,
    pub to: &'a [String],
    pub cc: &'a [String],
    pub bcc: &'a [String],
    pub in_reply_to: Option<&'a str>,
    pub references: &'a [String],
}

#[derive(Clone, Copy)]
pub(crate) enum Mode<'a> {
    /// Editable HTML or a certified copy, Bcc only in the SMTP envelope.
    Embedded,
    /// Inline images move to separate parts, Bcc only in the SMTP envelope.
    Smtp,
    /// A remote editor needs both the blind recipients and the draft key.
    Draft(&'a str),
    /// A draft API gets no separate SMTP envelope. Omit the editor key.
    Submission,
    /// Reconstruct local mail with its original date and attachment types.
    Export(i64),
}

pub(crate) struct Writer<'a> {
    headers: MessageBuilder,
    files: Vec<SinglePart>,
    mode: Mode<'a>,
}

impl<'a> Writer<'a> {
    pub(crate) fn new(fields: Fields<'_>, mode: Mode<'a>) -> Result<Self, String> {
        let address: Address = fields.from_addr.parse().map_err(|e| format!("From: {e}"))?;
        let from_address = address.clone();
        let name = fields.from_name.trim();
        let from = Mailbox::new((!name.is_empty()).then(|| name.to_owned()), address);
        let mut headers = Message::builder().from(from).subject(fields.subject.to_owned());
        if let Some(id) = fields.message_id {
            headers = headers.message_id(Some(id.to_owned()));
        }
        for to in fields.to {
            headers = headers.to(parse_recipient(to).map_err(|e| format!("To {to}: {e}"))?);
        }
        for cc in fields.cc {
            headers = headers.cc(parse_recipient(cc).map_err(|e| format!("Cc {cc}: {e}"))?);
        }
        for bcc in fields.bcc {
            headers = headers.bcc(parse_recipient(bcc).map_err(|e| format!("Bcc {bcc}: {e}"))?);
        }
        if let Some(parent) = fields.in_reply_to.filter(|id| !id.is_empty()) {
            let bracketed = |id: &str| if id.starts_with('<') { id.to_owned() } else { format!("<{id}>") };
            let refs = fields.references.iter().map(String::as_str)
                .chain([parent]).map(bracketed).collect::<Vec<_>>();
            headers = headers.in_reply_to(bracketed(parent)).references(refs.join(" "));
        }
        if matches!(mode, Mode::Draft(_) | Mode::Submission) {
            headers = headers.keep_bcc();
        }
        match mode {
            Mode::Draft(key) if !key.is_empty() => {
                if key.chars().any(char::is_control) {
                    return Err("Invalid draft identifier".into());
                }
                let name = HeaderName::new_from_ascii_str(DRAFT_ID);
                headers = headers.raw_header(HeaderValue::new(name, key.to_owned()));
            }
            Mode::Export(timestamp) => {
                let date = chrono::DateTime::from_timestamp(timestamp, 0).ok_or("Invalid message date")?;
                headers = headers.date(date.into());
                // A message to hidden recipients names none, and lettre asks for one that this copy never travels to.
                let nobody = Envelope::new(None, vec![from_address]).map_err(|e| e.to_string())?;
                headers = headers.envelope(nobody);
            }
            _ => {}
        }
        Ok(Self {
            headers,
            files: Vec::new(),
            mode,
        })
    }

    pub(crate) fn attach(&mut self, name: String, bytes: Vec<u8>) {
        self.files.push(attachment_part(name, bytes));
    }

    pub(crate) fn finish(self, plain: String, html: Option<&str>) -> Result<Message, String> {
        let mut parts = match html {
            Some(html) => {
                let detach = matches!(self.mode, Mode::Smtp | Mode::Submission);
                let alternatives = pictures::alternative(plain, html, detach);
                if self.files.is_empty() {
                    return self.headers.multipart(alternatives).map_err(|e| e.to_string());
                }
                MultiPart::mixed().multipart(alternatives)
            }
            None if self.files.is_empty() => {
                // Local exports have MIME-Version and a final CRLF. Keep
                // plain outbound bodies byte-for-byte compatible with SMTP.
                return match self.mode {
                    Mode::Export(_) => self.headers.singlepart(SinglePart::plain(plain)),
                    _ => self.headers.header(ContentType::TEXT_PLAIN).body(plain),
                }.map_err(|e| e.to_string());
            }
            None => MultiPart::mixed().singlepart(SinglePart::plain(plain)),
        };
        for file in self.files {
            parts = parts.singlepart(file);
        }
        self.headers.multipart(parts).map_err(|e| e.to_string())
    }
}

fn binary_type() -> ContentType {
    ContentType::parse("application/octet-stream").unwrap()
}

/// An attached `.eml` travels as `message/rfc822` so mail programs show it as a
/// message. RFC 2046 forbids base64 for that type, so a message that is not
/// 7-bit clean goes as a plain file, exactly as before.
fn attachment_part(name: String, bytes: Vec<u8>) -> SinglePart {
    use lettre::message::{Body, header::ContentTransferEncoding};
    let bytes = if super::is_message(&name, "") {
        match Body::new_with_encoding(bytes, ContentTransferEncoding::SevenBit) {
            Ok(body) => {
                return Attachment::new(name).body(body, ContentType::parse("message/rfc822").unwrap());
            }
            Err(bytes) => bytes,
        }
    } else {
        bytes
    };
    Attachment::new(name).body(bytes, binary_type())
}

/// Only for local/sample mail. A received message is exported from its original bytes.
pub fn eml(email: &Email, attachments: Vec<Vec<u8>>) -> Result<Vec<u8>, String> {
    if attachments.len() != email.attachments.len() {
        return Err("Missing attachment data".into());
    }
    let id = (!email.message_id.is_empty() && !email.message_id.contains(['\r', '\n']))
        .then(|| format!("<{}>", key(&email.message_id)));
    let fields = Fields {
        from_name: &email.from_name.replace(['\r', '\n'], " "),
        from_addr: &email.from_addr,
        subject: &email.subject.replace(['\r', '\n'], " "),
        message_id: id.as_deref(),
        to: &email.to,
        cc: &email.cc,
        bcc: &[],
        in_reply_to: None,
        references: &[],
    };
    let mut writer = Writer::new(fields, Mode::Export(email.date))?;
    for (meta, bytes) in email.attachments.iter().zip(attachments) {
        let mime = meta.mime.parse::<ContentType>().unwrap_or_else(|_| binary_type());
        let name = meta.name.replace(['\r', '\n'], "_");
        writer.files.push(Attachment::new(name).body(bytes, mime));
    }
    Ok(writer.finish(email.body.clone(), None)?.formatted())
}
