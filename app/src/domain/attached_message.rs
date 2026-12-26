//! Messages carried inside another message (`message/rfc822` parts, `.eml`
//! files such as a PEC `postacert.eml`), read straight from their bytes.
//! A nested part is addressed by the attachment indexes walked from the outer
//! attachment, so `[]` is the attachment itself and `[1, 0]` is the first
//! attachment of the second attachment of that message.
use super::message::Message;
pub use super::message::is_message;
use serde::Serialize;
use std::collections::HashMap;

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

/// The files of a whole message, in the order its attachments are listed.
pub fn files(raw: &[u8]) -> Result<Vec<(String, Vec<u8>)>, String> {
    let message = Message::attached(raw)?;
    Ok(message.files().map(|part| (part.name(), part.bytes().into_owned())).collect())
}

/// The pictures the text of a message asks for (`cid:`), by Content-ID and in the order asked: as many as fit in
/// `at_once` bytes, and always the first. What the message does not carry is left out.
pub fn pictures(raw: &[u8], ids: &[String], at_once: usize) -> Vec<(String, Vec<u8>)> {
    let Some(message) = Message::parse(raw) else { return Vec::new() };
    // By name, once: the sender chooses how many names and how many parts there are.
    let mut parts = HashMap::new();
    for part in message.files() {
        if let Some(id) = part.content_id() {
            parts.entry(id).or_insert(part);
        }
    }
    let mut found: Vec<(String, Vec<u8>)> = Vec::new();
    let mut used = 0;
    for id in ids {
        let Some(part) = parts.get(id.as_str()) else { continue };
        let bytes = part.bytes();
        used += bytes.len();
        if !found.is_empty() && used > at_once {
            break;
        }
        found.push((id.clone(), bytes.into_owned()));
    }
    found
}

pub fn parse(raw: &[u8]) -> Result<AttachedMessage, String> {
    let message = Message::attached(raw)?;
    let email = message.envelope(0, 0);
    let (to, cc) = message.recipients();
    let attachments = message.files().enumerate().map(|(index, part)| AttachedPart {
        index: index as u32,
        size: part.bytes().len() as u64,
        message: part.is_message(),
        name: part.name(),
        mime: part.mime(),
    }).collect();
    Ok(AttachedMessage {
        subject: message
            .subject()
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .unwrap_or("(no subject)")
            .to_string(),
        from_name: email.from_name.trim().to_owned(),
        from_addr: email.from_addr.trim().to_owned(),
        to,
        cc,
        date: (!email.date_missing).then_some(email.date),
        body: email.body,
        body_html: email.body_html,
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
            let message = Message::attached(&current)?;
            let part = message
                .files().nth(index as usize)
                .ok_or("The attachment is no longer available.")?;
            (part.name(), part.bytes().into_owned())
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
