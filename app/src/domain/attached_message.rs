//! Messages carried inside another message (`message/rfc822` parts, `.eml`
//! files such as a PEC `postacert.eml`), read straight from their bytes.
//! A nested part is addressed by the attachment indexes walked from the outer
//! attachment, so `[]` is the attachment itself and `[1, 0]` is the first
//! attachment of the second attachment of that message.
use mail_parser::{Address, MessageParser, MimeHeaders, PartType};
use serde::Serialize;
use std::{borrow::Cow, collections::HashMap};

/// Deeper chains are refused: real forwards nest two or three levels.
pub const MAX_DEPTH: usize = 8;

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct AttachedPart {
    pub index: u32,
    pub name: String,
    pub size: u64,
    pub mime: String,
    /// True when the part is itself a message that can be opened the same way.
    pub message: bool,
}

#[derive(Clone, Debug, Serialize)]
pub struct AttachedMessage {
    pub subject: String,
    pub from_name: String,
    pub from_addr: String,
    pub to: Vec<String>,
    pub cc: Vec<String>,
    /// Unix seconds; absent when the message has no Date header.
    pub date: Option<i64>,
    pub body: String,
    pub body_html: String,
    pub attachments: Vec<AttachedPart>,
}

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

fn part_name(part: &mail_parser::MessagePart) -> String {
    if let Some(name) = part.attachment_name().map(str::trim).filter(|n| !n.is_empty()) {
        return name.to_string();
    }
    let mime = if matches!(part.body, PartType::Message(_)) {
        "message/rfc822".to_string()
    } else {
        part_mime(part)
    };
    match extension_for(&mime) {
        Some("eml") => "message.eml".into(),
        Some(extension) => format!("attachment.{extension}"),
        None => "attachment".into(),
    }
}

/// The bytes of a part as they were sent. The parser turns every `text/*` into UTF-8 and puts a sign where it does not
/// understand: good to read, wrong for a file to keep or to send on. What cannot be decoded for sure stays as the parser
/// gives it. `message` is the one that holds the part.
pub fn part_bytes<'a>(message: &'a mail_parser::Message<'_>, part: &'a mail_parser::MessagePart<'_>) -> Cow<'a, [u8]> {
    use mail_parser::{Encoding, decoders::{base64::base64_decode, quoted_printable::quoted_printable_decode}};
    let (start, end) = (part.raw_body_offset() as usize, part.raw_end_offset() as usize);
    let sent: Option<Cow<'a, [u8]>> = match (&part.body, message.raw_message.get(start..end)) {
        // A broken part that is UTF-8 may have been cut by the parser, which does not move its end.
        (PartType::Text(_) | PartType::Html(_), Some(raw)) if !part.is_encoding_problem || std::str::from_utf8(raw).is_err() => match part.encoding {
            Encoding::None => Some(raw.into()),
            // Four letters are three bytes: one alone is none, and the parser may make one up.
            Encoding::Base64 if raw.split(|byte| *byte == b'=').any(|run| run.iter().filter(|byte| !byte.is_ascii_whitespace()).count() % 4 == 1) => None,
            Encoding::Base64 => base64_decode(raw).map(Cow::Owned),
            Encoding::QuotedPrintable => {
                let mut raw = raw;
                if matches!(message.raw_message.get(end), Some(b'\r' | b'\n')) {
                    // Blanks before a line break were added on the way (RFC 2045, 6.7), and a last `=` only breaks the line.
                    while let [rest @ .., b' ' | b'\t' | b'\r' | b'\x0C'] = raw {
                        raw = rest;
                    }
                    raw = raw.strip_suffix(b"=").unwrap_or(raw);
                }
                // The decoder says nothing of an escape cut short at the end: the `=` added here makes it refuse one.
                quoted_printable_decode(&[raw, b"="].concat()).map(Cow::Owned)
            }
        },
        _ => None,
    };
    sent.unwrap_or_else(|| part.contents().into())
}

/// What to read the words of a part from: as the parser converted them, because it knows the alphabet the message
/// declares, or as they were sent, when the file says its own (UTF-8, or the mark of UTF-16) or the parser did not know
/// the one declared and lost some.
pub fn part_text<'a>(message: &'a mail_parser::Message<'_>, part: &'a mail_parser::MessagePart<'_>) -> Cow<'a, [u8]> {
    let (PartType::Text(text) | PartType::Html(text)) = &part.body else { return part.contents().into() };
    let sent = part_bytes(message, part);
    let own = sent.starts_with(&[0xFF, 0xFE]) || sent.starts_with(&[0xFE, 0xFF]) || (!sent.is_ascii() && std::str::from_utf8(&sent).is_ok());
    // A byte that an alphabet the parser knows does not have is lost alone: read in another, every letter would be wrong.
    let known = part.content_type().and_then(|kind| kind.attribute("charset"))
        .is_some_and(|name| mail_parser::decoders::charsets::map::charset_decoder(name.as_bytes()).is_some());
    if own || (!known && text.contains(char::REPLACEMENT_CHARACTER)) { sent } else { part.contents().into() }
}

fn parsed(raw: &[u8]) -> Result<mail_parser::Message<'_>, String> {
    let message = MessageParser::default()
        .parse(raw)
        .ok_or("The attached message could not be read.")?;
    // The parser accepts any text; a message needs at least one real mail header.
    let looks_like_mail = message.from().is_some()
        || message.to().is_some()
        || message.subject().is_some()
        || message.date().is_some()
        || message.message_id().is_some();
    if !looks_like_mail {
        return Err("The attachment is not an email message.".into());
    }
    Ok(message)
}

/// The files of a whole message, in the order its attachments are listed.
pub fn files(raw: &[u8]) -> Result<Vec<(String, Vec<u8>)>, String> {
    let message = parsed(raw)?;
    Ok(message.attachments().map(|part| (part_name(part), part_bytes(&message, part).into_owned())).collect())
}

/// The pictures the text of a message asks for (`cid:`), by Content-ID and in the order asked: as many as fit in
/// `at_once` bytes, and always the first. What the message does not carry is left out.
pub fn pictures(raw: &[u8], ids: &[String], at_once: usize) -> Vec<(String, Vec<u8>)> {
    let Some(message) = MessageParser::default().parse(raw) else { return Vec::new() };
    // By name, once: the sender chooses how many names and how many parts there are.
    let mut parts = HashMap::new();
    for part in message.attachments() {
        if let Some(id) = part.content_id() {
            parts.entry(id).or_insert(part);
        }
    }
    let mut found: Vec<(String, Vec<u8>)> = Vec::new();
    let mut used = 0;
    for id in ids {
        let Some(part) = parts.get(id.as_str()) else { continue };
        used += part.contents().len();
        if !found.is_empty() && used > at_once {
            break;
        }
        found.push((id.clone(), part.contents().to_vec()));
    }
    found
}

pub fn parse(raw: &[u8]) -> Result<AttachedMessage, String> {
    let message = parsed(raw)?;
    let (from_name, from_addr) = message
        .from()
        .and_then(|from| from.first())
        .map(|person| {
            let addr = person.address().unwrap_or("").trim().to_string();
            let name = person.name().map(str::trim).filter(|n| !n.is_empty());
            (name.map(String::from).unwrap_or_else(|| addr.clone()), addr)
        })
        .unwrap_or_default();
    let body_html = match message.html_part(0).map(|part| &part.body) {
        Some(PartType::Html(html)) if !html.trim().is_empty() => html.to_string(),
        _ => String::new(),
    };
    let attachments = message
        .attachments()
        .enumerate()
        .map(|(index, part)| {
            let name = part_name(part);
            let mime = part_mime(part);
            AttachedPart {
                index: index as u32,
                size: part_bytes(&message, part).len() as u64,
                message: matches!(part.body, PartType::Message(_)) || is_message(&name, &mime),
                name,
                mime,
            }
        })
        .collect();
    Ok(AttachedMessage {
        subject: message
            .subject()
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .unwrap_or("(no subject)")
            .to_string(),
        from_name,
        from_addr,
        to: people(message.to()),
        cc: people(message.cc()),
        date: message.date().map(|d| d.to_timestamp()),
        body: message.body_text(0).map(|t| t.to_string()).unwrap_or_default(),
        body_html,
        attachments,
    })
}

/// The name and bytes of the part reached by `path`, starting from a message's
/// raw bytes. An empty path returns the input unchanged with no name.
pub fn nested(raw: &[u8], path: &[u32]) -> Result<(Option<String>, Vec<u8>), String> {
    if path.len() > MAX_DEPTH {
        return Err("The attachment is nested too deeply to open.".into());
    }
    let mut name = None;
    let mut current = raw.to_vec();
    for &index in path {
        let (next_name, next) = {
            let message = parsed(&current)?;
            let part = message
                .attachment(index)
                .ok_or("The attachment is no longer available.")?;
            (part_name(part), part_bytes(&message, part).into_owned())
        };
        name = Some(next_name);
        current = next;
    }
    Ok((name, current))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn pec() -> Vec<u8> {
        let inner = "From: Ufficio Tributi <protocollo@pec.comune.example>\r\n\
To: mario.rossi@pec.example\r\n\
Subject: Avviso di accertamento\r\n\
Date: Tue, 3 Nov 2026 14:20:00 +0100\r\n\
MIME-Version: 1.0\r\n\
Content-Type: multipart/mixed; boundary=\"in\"\r\n\
\r\n\
--in\r\n\
Content-Type: text/html; charset=utf-8\r\n\
\r\n\
<p>Gentile contribuente</p>\r\n\
--in\r\n\
Content-Type: application/pdf; name=\"Avviso.pdf\"\r\n\
Content-Disposition: attachment; filename=\"Avviso.pdf\"\r\n\
Content-Transfer-Encoding: base64\r\n\
\r\n\
JVBERi0xLjQK\r\n\
--in--\r\n";
        format!(
            "From: Posta Certificata <posta-certificata@pec.example>\r\n\
To: mario.rossi@example.com\r\n\
Subject: POSTA CERTIFICATA: Avviso\r\n\
MIME-Version: 1.0\r\n\
Content-Type: multipart/mixed; boundary=\"out\"\r\n\
\r\n\
--out\r\n\
Content-Type: text/plain; charset=utf-8\r\n\
\r\n\
Messaggio di posta certificata\r\n\
--out\r\n\
Content-Type: application/xml; name=\"daticert.xml\"\r\n\
Content-Disposition: attachment; filename=\"daticert.xml\"\r\n\
\r\n\
<postacert/>\r\n\
--out\r\n\
Content-Type: message/rfc822; name=\"postacert.eml\"\r\n\
Content-Disposition: attachment; filename=\"postacert.eml\"\r\n\
\r\n\
{inner}\
--out--\r\n"
        )
        .into_bytes()
    }

    #[test]
    fn the_files_of_a_message_come_whole_and_named() {
        let files = files(&pec()).unwrap();
        assert_eq!(files.iter().map(|(name, _)| name.as_str()).collect::<Vec<_>>(), ["daticert.xml", "postacert.eml"]);
        assert_eq!(files[0].1.trim_ascii_end(), b"<postacert/>");
        assert!(files[1].1.starts_with(b"From: Ufficio Tributi"));
    }

    #[test]
    fn names_unnamed_parts_from_their_type() {
        let raw = b"From: a@example.com\r\n\
Subject: Unnamed\r\n\
MIME-Version: 1.0\r\n\
Content-Type: multipart/mixed; boundary=\"b\"\r\n\
\r\n\
--b\r\n\
Content-Type: text/plain\r\n\
\r\n\
body\r\n\
--b\r\n\
Content-Type: application/pdf\r\n\
Content-Disposition: attachment\r\n\
Content-Transfer-Encoding: base64\r\n\
\r\n\
JVBERi0xLjQK\r\n\
--b\r\n\
Content-Type: application/x-unknown\r\n\
Content-Disposition: attachment\r\n\
\r\n\
data\r\n\
--b--\r\n";
        let names: Vec<_> = parse(raw).unwrap().attachments.into_iter().map(|a| a.name).collect();
        assert_eq!(names, ["attachment.pdf", "attachment"]);
        assert_eq!(nested(raw, &[0]).unwrap().0.as_deref(), Some("attachment.pdf"));
    }

    #[test]
    fn recognises_messages_by_extension_or_type() {
        assert!(is_message("postacert.eml", "application/octet-stream"));
        assert!(is_message("POSTACERT.EML", ""));
        assert!(is_message("attachment", "message/rfc822"));
        assert!(is_message("attachment", "Message/Global"));
        assert!(!is_message("daticert.xml", "application/xml"));
        assert!(!is_message("eml", "text/plain"));
    }

    #[test]
    fn reads_a_pec_envelope_and_lists_its_message_part() {
        let envelope = parse(&pec()).unwrap();
        assert_eq!(envelope.subject, "POSTA CERTIFICATA: Avviso");
        let names: Vec<_> = envelope.attachments.iter().map(|a| (a.name.as_str(), a.message)).collect();
        assert_eq!(names, [("daticert.xml", false), ("postacert.eml", true)]);
    }

    #[test]
    fn opens_postacert_with_headers_html_body_and_its_own_attachments() {
        let (name, bytes) = nested(&pec(), &[1]).unwrap();
        assert_eq!(name.as_deref(), Some("postacert.eml"));
        let message = parse(&bytes).unwrap();
        assert_eq!(message.subject, "Avviso di accertamento");
        assert_eq!(message.from_name, "Ufficio Tributi");
        assert_eq!(message.from_addr, "protocollo@pec.comune.example");
        assert_eq!(message.to, ["mario.rossi@pec.example"]);
        assert!(message.date.is_some());
        assert!(message.body_html.contains("Gentile contribuente"));
        assert_eq!(message.attachments.len(), 1);
        assert_eq!(message.attachments[0].name, "Avviso.pdf");
        assert!(!message.attachments[0].message);
    }

    #[test]
    fn walks_two_levels_to_a_document_inside_the_attached_message() {
        let (name, bytes) = nested(&pec(), &[1, 0]).unwrap();
        assert_eq!(name.as_deref(), Some("Avviso.pdf"));
        assert!(bytes.starts_with(b"%PDF-1.4"));
    }

    #[test]
    fn refuses_missing_parts_non_messages_and_excessive_depth() {
        assert!(nested(&pec(), &[7]).is_err());
        assert!(parse(b"just some text without headers").is_err());
        assert!(nested(&pec(), &[0; MAX_DEPTH + 1]).is_err());
        let (_, xml) = nested(&pec(), &[0]).unwrap();
        assert!(nested(&xml, &[0]).is_err());
    }

    /// A message with a line of text and one file: `part` is its headers and its bytes, `end` what closes the message.
    fn with_file(part: &[u8], end: &str) -> Vec<u8> {
        let head = b"From: a@example.com\r\nMIME-Version: 1.0\r\nContent-Type: multipart/mixed; boundary=b\r\n\r\n--b\r\nContent-Type: text/plain\r\n\r\nbody\r\n--b\r\n";
        [&head[..], part, end.as_bytes()].concat()
    }

    fn only_file(raw: &[u8]) -> Vec<u8> {
        let mut files = files(raw).unwrap();
        assert_eq!(files.len(), 1);
        assert_eq!(parse(raw).unwrap().attachments[0].size, files[0].1.len() as u64);
        files.remove(0).1
    }

    #[test]
    fn a_text_file_keeps_its_bytes_whatever_way_it_travels() {
        let latin: &[u8] = b"citt\xE0";
        let cases: &[(&str, &str, &[u8], &[u8])] = &[
            ("lines of both kinds, the last one empty", "8bit", b"citt\xE0\nuno\r\n", b"citt\xE0\nuno\r\n"),
            ("not the 7bit it declares", "7bit", latin, latin),
            ("a zero", "binary", b"citt\xE0\0", b"citt\xE0\0"),
            ("blanks added on the way", "quoted-printable", b"citt=E0 \t", latin),
            ("blanks the parser drops too", "quoted-printable", b"citt=E0 \x0C\r", latin),
            ("a blank of its own", "quoted-printable", b"citt=E0=20", b"citt\xE0 "),
            ("a soft line break at the end", "quoted-printable", b"citt=E0=", latin),
            ("base64 in lines", "base64", b"Y2l0\r\ndOA=", latin),
            ("base64 without its last sign", "base64", b"Y2l0dOA", latin),
            ("not the base64 it declares", "base64", b"citt\xE0, 15", b"citt\xE0, 15"),
            // What only the parser could make sense of stays as it gave it.
            ("not the quoted-printable it declares", "quoted-printable", b"citt\xE0 =ZZ", "citt\u{fffd} =ZZ".as_bytes()),
            ("an escape cut short", "quoted-printable", b"citt=E0=4", "citt\u{fffd}\r\n".as_bytes()),
            ("one letter too many", "base64", b"Y2l0dOA7c=", "citt\u{fffd};p".as_bytes()),
        ];
        for &(what, encoding, sent, file) in cases {
            let part = [format!("Content-Type: text/csv\r\nContent-Disposition: attachment; filename=conti.csv\r\nContent-Transfer-Encoding: {encoding}\r\n\r\n").as_bytes(), sent].concat();
            for end in ["\r\n--b--\r\n", "\r\n--b--"] {
                assert_eq!(only_file(&with_file(&part, end)), file, "{what}, {end:?}");
            }
        }
        // An alphabet that is wrong, or that nobody knows, says nothing about the file.
        for kind in ["text/csv; charset=utf-8", "text/csv; charset=x-invented", "text/xml; charset=utf-16", "text/html"] {
            let part = [format!("Content-Type: {kind}\r\nContent-Disposition: attachment; filename=conti.csv\r\n\r\n").as_bytes(), latin].concat();
            assert_eq!(only_file(&with_file(&part, "\r\n--b--\r\n")), latin, "{kind}");
        }
    }

    #[test]
    fn a_text_file_keeps_its_bytes_wherever_its_message_ends() {
        let part = b"Content-Type: text/csv; name=conti.csv\r\nContent-Disposition: attachment; filename=conti.csv\r\n\r\ncitt\xE0";
        assert_eq!(only_file(&with_file(part, "")), b"citt\xE0", "the closing line never came");
        // Before a boundary on the same line, a last `=` breaks no line and stays, as the parser gives it.
        let glued = b"Content-Type: text/csv; name=conti.csv\r\nContent-Disposition: attachment\r\nContent-Transfer-Encoding: quoted-printable\r\n\r\nperch=C3=A9 =";
        assert_eq!(only_file(&with_file(glued, "--b--\r\n")), "perché =".as_bytes());
        // The file is the whole message.
        for end in ["", "\r\n"] {
            let raw = [&b"From: a@example.com\r\n"[..], part, end.as_bytes()].concat();
            assert_eq!(only_file(&raw), [&b"citt\xE0"[..], end.as_bytes()].concat(), "{end:?}");
        }
        // The same message inside another one, in base64: the places are counted on its own bytes.
        let inner = b"Content-Type: message/rfc822\r\nContent-Transfer-Encoding: base64\r\n\r\nRnJvbTogYUBleGFtcGxlLmNvbQ0KQ29udGVudC1UeXBlOiB0ZXh0L2NzdjsgbmFtZT1jb250aS5jc3YNCkNvbnRlbnQtRGlzcG9zaXRpb246IGF0dGFjaG1lbnQ7IGZpbGVuYW1lPWNvbnRpLmNzdg0KDQpjaXR04A==";
        assert_eq!(nested(&with_file(inner, "\r\n--b--\r\n"), &[0, 0]).unwrap().1, b"citt\xE0");
        // An empty message in the last place does not take the closing line of the one that holds it.
        let empty = b"Content-Type: message/rfc822\r\nContent-Disposition: attachment; filename=vuoto.eml\r\n\r\n";
        assert_eq!(only_file(&with_file(empty, "--b--\r\n")), b"");
    }

    #[test]
    fn the_pictures_of_a_text_come_by_name_a_few_at_a_time() {
        let raw = b"From: a@example.com\r\nMIME-Version: 1.0\r\nContent-Type: multipart/related; boundary=r\r\n\r\n--r\r\nContent-Type: text/html\r\n\r\n<img src=\"cid:uno@studio\">\r\n\
--r\r\nContent-Type: image/png\r\nContent-ID: <uno@studio>\r\nContent-Transfer-Encoding: base64\r\n\r\nMTIzNA==\r\n\
--r\r\nContent-Type: image/png\r\nContent-ID: <due@studio>\r\nContent-Transfer-Encoding: base64\r\n\r\nNTY3OA==\r\n--r--\r\n";
        let ids = |names: &[&str]| names.iter().map(|name| name.to_string()).collect::<Vec<_>>();
        let (one, two) = (("uno@studio".to_string(), b"1234".to_vec()), ("due@studio".to_string(), b"5678".to_vec()));
        assert_eq!(pictures(raw, &ids(&["due@studio", "assente@studio", "uno@studio"]), 8), [two.clone(), one.clone()]);
        assert_eq!(pictures(raw, &ids(&["due@studio", "uno@studio"]), 7), [two], "the second waits for the next answer");
        assert_eq!(pictures(raw, &ids(&["uno@studio"]), 0), [one], "a picture larger than an answer still arrives");
        assert!(pictures(raw, &ids(&["assente@studio"]), 8).is_empty() && pictures(b"", &ids(&["uno@studio"]), 8).is_empty());
    }

    #[test]
    fn the_pictures_of_an_attached_message_are_its_own() {
        let inner = b"Content-Type: message/rfc822\r\n\r\nFrom: b@example.com\r\nMIME-Version: 1.0\r\nContent-Type: multipart/related; boundary=r\r\n\r\n\
--r\r\nContent-Type: image/png\r\nContent-ID: <uno@studio>\r\nContent-Transfer-Encoding: base64\r\n\r\nMTIzNA==\r\n--r--\r\n";
        let raw = with_file(inner, "\r\n--b--\r\n");
        let ids = ["uno@studio".to_string()];
        assert!(pictures(&raw, &ids, 8).is_empty(), "a message shows only what it carries itself");
        assert_eq!(pictures(&nested(&raw, &[0]).unwrap().1, &ids, 8), [(ids[0].clone(), b"1234".to_vec())]);
    }
}
