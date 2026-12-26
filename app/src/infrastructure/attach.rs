//! Attachment reading: turns PDF, Word, Excel, RTF, text, CSV, HTML and calendar files into plain text
//! for preview, search, AI and the MCP server. Plain text is read here; PDF and Office files go
//! to the compute server (spec D3: the document readers live in `qamille-server`).

use crate::application::compute::codes;
use crate::application::document_preview_ports::content_type;
use crate::application::{AppError, AppResult};
use crate::model::Attachment;
use crate::rules::ATTACHMENT_CAP_BYTES;

pub use crate::domain::text::html_to_text;
use crate::domain::text::{decode_text, rtf_to_text};

/// Formats that need a document reader. Those run only in the compute server's parser
/// process (spec D2, INV-11); the app reads plain text itself. The same list as
/// `qamille_compute::extract::needs_reader` (the app does not link that crate, INV-1).
pub fn needs_reader(name: &str) -> bool {
    matches!(extension(name).as_str(), "pdf" | "docx" | "xlsx" | "pptx" | "odt" | "ods" | "odp")
}

fn extension(name: &str) -> String {
    name.rsplit('.').next().unwrap_or("").to_lowercase()
}

/// Text of a file that needs no document reader, as the former in-process reader gave it;
/// `None` for the formats of [`needs_reader`] and for a PDF, whatever its name.
pub fn plain_text(name: &str, bytes: &[u8]) -> Option<Result<String, String>> {
    if needs_reader(name) || content_type(bytes) == Some("application/pdf") {
        return None;
    }
    let text = match extension(name).as_str() {
        "html" | "htm" => html_to_text(&decode_text(bytes)),
        "txt" | "md" | "csv" | "tsv" | "json" | "xml" | "ics" | "log" | "eml" | "yaml" | "yml" => decode_text(bytes),
        "rtf" => {
            let text = decode_text(bytes);
            if text.trim_start().starts_with("{\\rtf") { rtf_to_text(&text) } else { text }
        }
        "png" | "jpg" | "jpeg" | "gif" | "webp" => return Some(Err("Image file (no text to read).".into())),
        "wav" | "mp3" | "m4a" | "ogg" => return Some(Err("Audio file: open it to listen.".into())),
        _ => {
            let s = decode_text(bytes);
            // What was not understood is a sign too, and no text has a zero.
            let signs = s.chars().filter(|c| *c == char::REPLACEMENT_CHARACTER || (c.is_control() && !c.is_whitespace())).count();
            if s.contains('\0') || signs * 10 >= s.chars().count() {
                return Some(Err("Binary file, no text preview.".into()));
            }
            s
        }
    };
    Some(Ok(text.trim().to_string()))
}

/// Text of a file with the error codes of the compute port: document formats go to the
/// compute server, so a pause (`compute::is_transient`) is told apart from a bad file.
pub fn document_text(name: &str, bytes: &[u8]) -> AppResult<String> {
    if bytes.len() as u64 > ATTACHMENT_CAP_BYTES {
        return Err(AppError::new(codes::PAYLOAD_TOO_LARGE, "File is larger than 25 MB."));
    }
    match plain_text(name, bytes) {
        Some(result) => result.map_err(|message| AppError::new(codes::DOCUMENT_UNREADABLE, message)),
        None => {
            // The server goes by the name: a PDF known only by its first bytes takes it here.
            let known = if needs_reader(name) { name.to_string() } else { format!("{name}.pdf") };
            super::compute_factory::current().extract_document(&known, bytes)
        }
    }
}

pub fn bytes_to_text(name: &str, bytes: &[u8]) -> Result<String, String> {
    document_text(name, bytes).map_err(|error| error.message)
}

pub fn read_text(a: &Attachment) -> Result<String, String> {
    if let Some(t) = &a.inline_text {
        return Ok(t.clone());
    }
    let p = a.path.as_ref().ok_or("Attachment not downloaded.")?;
    let bytes = std::fs::read(p).map_err(|e| e.to_string())?;
    bytes_to_text(&a.name, &bytes)
}

/// The text [`read_text`] gave of a saved file before [`decode_text`] looked for its alphabet. The passages indexed
/// then are quoted from it.
pub fn former_text(a: &Attachment) -> Option<String> {
    if needs_reader(&a.name) {
        return None;
    }
    let text = String::from_utf8_lossy(&std::fs::read(a.path.as_ref()?).ok()?).into_owned();
    let text = if matches!(extension(&a.name).as_str(), "html" | "htm") { html_to_text(&text) } else { text };
    Some(text.trim().to_string())
}

pub fn human_size(n: u64) -> String {
    if n >= 1 << 20 {
        format!("{:.1} MB", n as f64 / (1u64 << 20) as f64)
    } else if n >= 1024 {
        format!("{} KB", n / 1024)
    } else {
        format!("{n} B")
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn plain_formats_are_read_here_and_documents_are_not() {
        assert_eq!(plain_text("note.TXT", b"  ciao  ").unwrap().unwrap(), "ciao");
        assert_eq!(plain_text("page.html", b"<p>uno</p><p>due</p>").unwrap().unwrap(), "uno\ndue");
        assert_eq!(plain_text("blob", &[0u8; 32]).unwrap().unwrap_err(), "Binary file, no text preview.");
        for name in ["a.pdf", "b.DOCX", "c.xlsx", "d.pptx", "e.odt", "f.ods", "g.odp"] {
            assert!(plain_text(name, b"x").is_none() && needs_reader(name), "{name}");
        }
        assert_eq!(document_text("big.txt", &vec![b'a'; ATTACHMENT_CAP_BYTES as usize + 1]).unwrap_err().code, codes::PAYLOAD_TOO_LARGE);
        assert_eq!(document_text("blob", &[0u8; 32]).unwrap_err().code, codes::DOCUMENT_UNREADABLE);
    }

    #[test]
    fn a_text_file_keeps_its_accents_whatever_program_wrote_it() {
        let text = "città; perché\r\n15 €";
        let utf16 = |mark: [u8; 2], bytes: fn(u16) -> [u8; 2]| mark.into_iter().chain(text.encode_utf16().flat_map(bytes)).collect::<Vec<u8>>();
        for (what, bytes) in [
            ("UTF-8", text.as_bytes().to_vec()),
            ("UTF-8 with its mark", [&b"\xEF\xBB\xBF"[..], text.as_bytes()].concat()),
            ("Windows-1252", b"citt\xE0; perch\xE9\r\n15 \x80".to_vec()),
            ("UTF-16, as Notepad writes it", utf16([0xFF, 0xFE], u16::to_le_bytes)),
            ("UTF-16, the other way round", utf16([0xFE, 0xFF], u16::to_be_bytes)),
        ] {
            for name in ["conti.csv", "senza nome"] {
                assert_eq!(plain_text(name, &bytes).unwrap().as_deref(), Ok(text), "{what}, {name}");
            }
        }
        assert_eq!(plain_text("pagina.html", b"<p>citt\xE0</p>").unwrap().as_deref(), Ok("città"));
        // A broken byte among UTF-8 accents breaks only itself.
        assert_eq!(plain_text("diario.log", b"citt\xC3\xA0, perch\xC3\xA9, \xFFfine").unwrap().as_deref(), Ok("città, perché, \u{fffd}fine"));
    }

    #[test]
    fn an_rtf_letter_is_read_without_its_codes() {
        let letter = [
            r"{\rtf1\ansi\ansicpg1252\uc1{\fonttbl{\f0 Arial;}}{\colortbl;\red0\green0\blue0;}{\info{\title Titolo}}",
            r"{\*\generator Programma;}{\pict\bin4 {}\\}\pard\f0 Gentile {\b Ada},\par Le mando i conti di citt\'e0 \endash  150 \u8364?\par",
            r"\'95\tab perch\u233\'e9 no\{1\}}",
        ].join("\r\n");
        assert_eq!(plain_text("lettera.rtf", letter.as_bytes()).unwrap().as_deref(), Ok("Gentile Ada,\nLe mando i conti di città – 150 €\n•\tperché no{1}"));
        // Broken or endless ones end too.
        for broken in [r"{\rtf1 ciao", r"{\rtf1 ciao}}}}", r"{\rtf1 ciao\bin2147483647", r"{\rtf1 ciao\", r"{\rtf1 ciao\'"] {
            assert_eq!(plain_text("rotta.rtf", broken.as_bytes()).unwrap().as_deref(), Ok("ciao"), "{broken}");
        }
        assert_eq!(plain_text("solo il nome.rtf", b"Gentile Ada").unwrap().as_deref(), Ok("Gentile Ada"));
    }

    #[test]
    fn a_file_that_is_no_text_is_never_read_as_signs() {
        let invoice = "<Fattura>Citt\u{e0}</Fattura>\n".repeat(20);
        for (what, bytes) in [
            ("a fax", [&b"II*\0\x08\0\0\0"[..], &[0xE3u8; 400]].concat()),
            ("a picture of Paint", [&b"BM\x36\xEE\x36\0\0\0\0\0\x36\0\0\0"[..], &[0xFFu8; 3000]].concat()),
            ("a signed invoice", [&b"\x30\x82\x24\xC7\x06\x09\x2A\x86\x48\x86\xF7\x0D\x01\x07\x02\x05\0"[..], invoice.as_bytes(), &[0xB7u8; 200]].concat()),
            ("no order, and no zero", (1..=255u8).cycle().take(2550).collect()),
        ] {
            for name in ["senza nome", "fattura.xml.p7m"] {
                assert_eq!(plain_text(name, &bytes).unwrap().unwrap_err(), "Binary file, no text preview.", "{what}, {name}");
            }
        }
        // A text of an unknown kind is still read: the colours of a terminal, one broken byte.
        let log = b"Citt\xC3\xA0 e perch\xC3\xA9: \x1B[31mrosso\x1B[0m, e poi ancora altre parole \xFF";
        assert_eq!(plain_text("programma.out", log).unwrap().unwrap(), "Città e perché: \u{1b}[31mrosso\u{1b}[0m, e poi ancora altre parole \u{fffd}");
    }
}
