//! A message whose provider gives it already taken apart and decoded, put together again so that the one reader reads it
//! (ADR-0017). It is good for showing a message and naming its files, never for giving its original.
use crate::domain::text::base64;

/// A node of the message, as the provider names it.
#[derive(Default)]
pub(crate) struct Piece {
    /// Its type, in lower case.
    pub mime: String,
    /// `Content-Type`, `Content-Disposition` and `Content-ID` as they were written; the others do not count here.
    pub headers: Vec<(String, String)>,
    /// Decoded, unless it is `apart`.
    pub content: Vec<u8>,
    /// How to ask for a content that did not come with the rest.
    pub apart: Option<String>,
    /// Bytes of the content, also of one that did not come.
    pub size: u64,
    /// What a container holds. An attached message is one file: its own pieces are not here.
    pub pieces: Vec<Piece>,
}

impl Piece {
    fn header(&self, name: &str) -> Option<String> {
        let (_, value) = self.headers.iter().find(|(known, _)| known.eq_ignore_ascii_case(name))?;
        Some(value.chars().map(|ch| if ch.is_control() { ' ' } else { ch }).collect())
    }

    /// The piece at `section`, numbered as [`super::Part::section`] does.
    pub fn at(&self, section: &[u32]) -> Option<&Piece> {
        if self.pieces.is_empty() {
            return (section == [1]).then_some(self);
        }
        section.iter().try_fold(self, |piece, number| piece.pieces.get((*number as usize).checked_sub(1)?))
    }

    /// Puts at `section` a content that was `apart`.
    pub fn fill(&mut self, section: &[u32], content: Vec<u8>) {
        let mut piece = self;
        if !piece.pieces.is_empty() {
            for number in section {
                let Some(next) = (*number as usize).checked_sub(1).and_then(|at| piece.pieces.get_mut(at)) else { return };
                piece = next;
            }
        }
        (piece.size, piece.content, piece.apart) = (content.len() as u64, content, None);
    }

    /// Bytes of all its contents.
    pub fn weight(&self) -> u64 {
        self.pieces.iter().map(Self::weight).fold(self.size, u64::saturating_add)
    }

    /// Bytes of the contents that are here.
    pub fn held(&self) -> usize {
        self.pieces.iter().map(Self::held).fold(self.content.len(), usize::saturating_add)
    }

    /// The message. What is `apart` is an empty part in its place.
    pub fn assemble(&self) -> Vec<u8> {
        let mut raw = Vec::new();
        self.write(&mut raw, &mut 0);
        raw
    }

    fn write(&self, raw: &mut Vec<u8>, containers: &mut usize) {
        for name in ["Content-Disposition", "Content-ID"] {
            if let Some(value) = self.header(name) {
                raw.extend_from_slice(format!("{name}: {value}\r\n").as_bytes());
            }
        }
        if !self.pieces.is_empty() {
            *containers += 1;
            // No base64 text and no header can hold it.
            let boundary = format!("=_piece_{containers}_");
            raw.extend_from_slice(format!("Content-Type: {}; boundary=\"{boundary}\"\r\n\r\n", self.mime).as_bytes());
            for piece in &self.pieces {
                raw.extend_from_slice(format!("--{boundary}\r\n").as_bytes());
                piece.write(raw, containers);
                raw.extend_from_slice(b"\r\n");
            }
            raw.extend_from_slice(format!("--{boundary}--\r\n").as_bytes());
            return;
        }
        let kind = self.header("Content-Type").unwrap_or_else(|| self.mime.clone());
        // Nobody says whether a text still has the character set its header names or was already turned into UTF-8: one
        // that reads as UTF-8 is. The first of two equal parameters counts.
        let already = self.mime.starts_with("text/") && std::str::from_utf8(&self.content).is_ok_and(|text| !text.contains(['\0', '\u{1b}']));
        let kind = match kind.split_once(';') {
            Some((kind, rest)) if already => format!("{kind}; charset=utf-8;{rest}"),
            None if already => format!("{kind}; charset=utf-8"),
            _ => kind,
        };
        raw.extend_from_slice(format!("Content-Type: {kind}\r\nContent-Transfer-Encoding: base64\r\n\r\n").as_bytes());
        raw.extend_from_slice(base64(&self.content).as_bytes());
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::domain::message::Message;

    fn leaf(mime: &str, header: &str, content: &[u8]) -> Piece {
        Piece { mime: mime.into(), headers: vec![("content-type".into(), header.into())], content: content.into(), size: content.len() as u64, ..Default::default() }
    }

    #[test]
    fn a_message_in_pieces_reads_like_the_whole_one() {
        let mut file = leaf("application/pdf", "application/pdf; name=\"=?UTF-8?B?UGVyY2jDqS5wZGY=?=\"", b"");
        (file.apart, file.size) = (Some("one".into()), 900);
        file.headers.push(("Content-Disposition".into(), "attachment; filename=\"Perché.pdf\"".into()));
        let mut picture = leaf("image/png", "image/png", b"\x89PNG");
        picture.headers.push(("Content-ID".into(), "<logo@example.invalid>\r\nBcc: other@example.invalid".into()));
        let container = |mime: &str, pieces| Piece { mime: mime.into(), pieces, ..Default::default() };
        let root = container("multipart/mixed", vec![
            container("multipart/alternative", vec![
                leaf("text/plain", "text/plain; charset=\"iso-8859-1\"; format=flowed", "Città in UTF-8".as_bytes()),
                container("multipart/related", vec![leaf("text/html", "text/html; charset=windows-1252", b"<p>Citt\xe0 com'era</p>"), picture]),
            ]),
            leaf("message/rfc822", "message/rfc822; name=\"inoltrata.eml\"", b""),
            file,
        ]);
        let raw = root.assemble();
        let message = Message::parse(&raw).unwrap();
        let email = message.email(1, 1);
        assert!(!raw.windows(5).any(|bytes| bytes == b"\nBcc:"), "no header can hide in another");
        assert_eq!(email.body.trim(), "Città in UTF-8");
        assert_eq!(email.body_html.trim(), "<p>Città com'era</p>");
        let files: Vec<_> = message.files().map(|part| (part.name(), root.at(&part.section()).unwrap())).collect();
        assert_eq!(files.iter().map(|(name, _)| name.as_str()).collect::<Vec<_>>(), ["attachment.png", "inoltrata.eml", "Perché.pdf"]);
        assert_eq!((files[2].1.apart.as_deref(), files[2].1.size), (Some("one"), 900));
        assert_eq!(files[0].1.content, b"\x89PNG");
    }

    #[test]
    fn a_text_that_did_not_come_is_asked_for_where_the_message_shows_it() {
        let mut page = leaf("text/html", "text/html; name=\"pagina.html\"", b"");
        (page.apart, page.size) = (Some("page".into()), 40);
        let mut notes = leaf("text/plain", "text/plain; name=\"note.txt\"", b"");
        notes.headers.push(("Content-Disposition".into(), "attachment; filename=\"note.txt\"".into()));
        (notes.apart, notes.size) = (Some("notes".into()), 5);
        let shown = Piece { mime: "multipart/alternative".into(), pieces: vec![leaf("text/plain", "text/plain", b"breve"), page], ..Default::default() };
        let mut root = Piece { mime: "multipart/mixed".into(), pieces: vec![shown, notes], ..Default::default() };
        let raw = root.assemble();
        let mut missing = Message::parse(&raw).unwrap().shown();
        missing.retain(|section| root.at(section).is_some_and(|piece| piece.apart.is_some()));
        missing.dedup();
        assert_eq!(missing, [[1, 2]], "a file stays where it is");
        assert_eq!((root.weight(), root.held()), (50, 5));
        root.fill(&[1, 2], b"<p>Lunga</p>".to_vec());
        root.fill(&[4, 1], b"nowhere".to_vec());
        let raw = root.assemble();
        assert_eq!(Message::parse(&raw).unwrap().email(1, 1).body_html, "<p>Lunga</p>");
        assert_eq!(root.weight(), 22);
    }

    #[test]
    fn a_message_of_one_piece_is_its_first_section() {
        let text = leaf("text/plain", "text/plain; charset=iso-2022-jp", b"\x1b$B$3$s\x1b(B");
        let raw = text.assemble();
        let message = Message::parse(&raw).unwrap();
        assert_eq!(message.email(1, 1).body.trim(), "こん", "a text that still has its own character set keeps it");
        assert!(message.files().next().is_none());
        assert_eq!(text.at(&[1]).unwrap().size, text.size);
        assert!(text.at(&[2]).is_none());
        // Without headers of its own.
        let bare = Piece { mime: "text/plain".into(), content: "è".into(), ..Default::default() };
        let raw = bare.assemble();
        assert_eq!(Message::parse(&raw).unwrap().email(1, 1).body.trim(), "è");
    }
}
