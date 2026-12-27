//! The original of a message as text: which messages its bytes carry, and pages of them to read, search and copy.
//! Nothing here decodes a transport or follows anything: it is the message as it travelled. The bytes to save are the
//! ones given, never this text.
use super::{
    attached_message::MAX_DEPTH,
    message::Message,
    pec,
};
use serde::Serialize;

/// About as much text as one page holds. A page ends after a line when one ends near there.
const PAGE_BYTES: usize = 64 * 1024;
const LINE_BYTES: usize = 4 * 1024;
/// A message that carries more messages than this lists the first ones.
const MAX_SOURCES: usize = 50;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum SourceKind {
    /// The message itself.
    Message,
    /// The envelope a certified mail provider delivers.
    Envelope,
    /// A receipt of a certified mail provider.
    Receipt,
    /// The message its sender wrote, inside the envelope.
    Certified,
    /// Another message attached to it.
    Attached,
}

/// One message to read: the original itself, or one it carries.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
pub struct Source {
    pub kind: SourceKind,
    /// The part of the original, numbered as IMAP does («2.1»): it tells apart two files with the same name.
    pub section: String,
    pub name: String,
    pub size: u64,
    /// The steps of `attached_message::nested`; empty for the original itself.
    #[serde(skip)]
    pub path: Vec<u32>,
}

/// The original first, then every message inside it, in the order they are written.
pub fn sources(raw: &[u8]) -> Vec<Source> {
    let envelope = pec::open(raw);
    let kind = match &envelope {
        Some(envelope) if envelope.info.kind.is_receipt() => SourceKind::Receipt,
        Some(_) => SourceKind::Envelope,
        None => SourceKind::Message,
    };
    let mut found = vec![Source { kind, section: String::new(), name: String::new(), size: raw.len() as u64, path: vec![] }];
    if let Ok(message) = Message::attached(raw) {
        inside(&message, envelope.and_then(|envelope| envelope.inner), &[], &[], &mut found);
    }
    found
}

fn inside(message: &Message<'_>, mut certified: Option<Vec<u8>>, path: &[u32], section: &[u32], found: &mut Vec<Source>) {
    if path.len() == MAX_DEPTH {
        return;
    }
    for (index, part) in message.files().enumerate().filter(|(_, part)| part.is_message()) {
        if found.len() == MAX_SOURCES {
            return;
        }
        let bytes = part.bytes();
        // A file only called `.eml` has nothing to read as a message.
        let Ok(inner) = Message::attached(&bytes) else { continue };
        let kind = match certified.take_if(|certified| certified[..] == bytes[..]) {
            Some(_) => SourceKind::Certified,
            None => SourceKind::Attached,
        };
        let path = [path, &[index as u32]].concat();
        let section = [section, &part.section()].concat();
        found.push(Source {
            kind,
            section: section.iter().map(u32::to_string).collect::<Vec<_>>().join("."),
            name: part.name(),
            size: bytes.len() as u64,
            path: path.clone(),
        });
        inside(&inner, None, &path, &section, found);
    }
}

/// The headers, up to the empty line that ends them.
pub fn headers(raw: &[u8]) -> &[u8] {
    let mut end = 0;
    for line in raw.split_inclusive(|byte| *byte == b'\n') {
        if matches!(line, b"\n" | b"\r\n") {
            break;
        }
        end += line.len();
    }
    &raw[..end]
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
pub struct Page {
    pub text: String,
    pub page: usize,
    pub pages: usize,
    /// Where the page starts and ends, and how much there is, in bytes.
    pub from: usize,
    pub to: usize,
    pub total: usize,
}

/// A page of `raw`, the last one when there are fewer.
pub fn page(raw: &[u8], page: usize) -> Page {
    let pages = raw.len().div_ceil(PAGE_BYTES).max(1);
    let page = page.min(pages - 1);
    let (from, to) = (cut(raw, page), cut(raw, page + 1));
    Page { text: shown(&raw[from..to]), page, pages, from, to, total: raw.len() }
}

/// Where a page starts: after the last line that ends near there, or between two characters.
fn cut(raw: &[u8], page: usize) -> usize {
    let at = page * PAGE_BYTES;
    if at == 0 || at >= raw.len() {
        return at.min(raw.len());
    }
    match raw[at - LINE_BYTES..at].iter().rposition(|byte| *byte == b'\n') {
        Some(end) => at - LINE_BYTES + end + 1,
        None => (at - 3..=at).rev().find(|at| raw[*at] & 0xC0 != 0x80).unwrap_or(at),
    }
}

/// A character that turns the direction of a line, and shows an address or a name other than the one written.
pub fn turns_line(c: char) -> bool {
    matches!(c, '\u{202A}'..='\u{202E}' | '\u{2066}'..='\u{2069}')
}

/// What cannot be shown as it is has a placeholder: bytes that are no text, control characters and the ones that turn the line.
fn shown(bytes: &[u8]) -> String {
    String::from_utf8_lossy(bytes).replace("\r\n", "\n").chars().map(|c| match c {
        '\n' | '\t' => c,
        c if c.is_control() || turns_line(c) => char::REPLACEMENT_CHARACTER,
        c => c,
    }).collect()
}

/// A place in the text of a page, counted as the interface does (UTF-16). It can end on the page after.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
pub struct Found {
    pub page: usize,
    pub start: usize,
    pub end: usize,
}

/// The next place of `text` from the position `from` of `page`; after the end it goes on from the top. Capital and small
/// letters of the Latin alphabet are the same.
pub fn find(raw: &[u8], text: &str, from_page: usize, from: usize) -> Option<Found> {
    if text.is_empty() {
        return None;
    }
    let first = page(raw, from_page);
    let (at, pages) = (first.page, first.pages);
    // The page it starts from comes twice: what follows `from` first, and what comes before it last.
    (0..=pages).find_map(|step| {
        let Page { text: mut shown, page: at, .. } = page(raw, (at + step) % pages);
        let skipped = if step == 0 { bytes_of(&shown, from) } else { 0 };
        // A page that ends inside a line can end inside the words too: they are found where they begin.
        if at + 1 < pages && !shown.ends_with('\n') {
            shown.extend(page(raw, at + 1).text.chars().take(text.chars().count() - 1));
        }
        let start = skipped + shown.as_bytes()[skipped..].windows(text.len())
            .position(|window| window.eq_ignore_ascii_case(text.as_bytes()))?;
        let units = |text: &str| text.encode_utf16().count();
        let begins = units(&shown[..start]);
        Some(Found { page: at, start: begins, end: begins + units(&shown[start..start + text.len()]) })
    })
}

/// The bytes that the first `units` UTF-16 units of `text` take.
fn bytes_of(text: &str, units: usize) -> usize {
    let mut seen = 0;
    text.chars().take_while(|c| {
        let before = seen < units;
        seen += c.len_utf16();
        before
    }).map(char::len_utf8).sum()
}
