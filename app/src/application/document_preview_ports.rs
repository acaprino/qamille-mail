//! Which attachment types have a visual preview. The pages are rendered by embedded
//! WebAssembly engines in the WebView, and pictures by the WebView itself, so no engine
//! port is needed.

/// Extensions that can have a visual preview. The list is intentionally narrow:
/// legacy Office formats, macro-enabled files and other binaries keep the text extraction.
pub fn visual_extension(name: &str) -> Option<&'static str> {
    match name.rsplit('.').next().unwrap_or("").to_ascii_lowercase().as_str() {
        "pdf" => Some("pdf"),
        "docx" => Some("docx"),
        "xlsx" => Some("xlsx"),
        "pptx" => Some("pptx"),
        "png" | "jpg" | "jpeg" | "gif" | "webp" => Some("image"),
        _ => None,
    }
}

/// What the first bytes of a file say it is, among the kinds that can be drawn. Never SVG: it can carry code.
pub fn content_type(bytes: &[u8]) -> Option<&'static str> {
    Some(match bytes {
        [b'%', b'P', b'D', b'F', b'-', ..] => "application/pdf",
        [0x89, b'P', b'N', b'G', b'\r', b'\n', 0x1A, b'\n', ..] => "image/png",
        [0xFF, 0xD8, 0xFF, ..] => "image/jpeg",
        [b'G', b'I', b'F', b'8', b'7' | b'9', b'a', ..] => "image/gif",
        [b'R', b'I', b'F', b'F', _, _, _, _, b'W', b'E', b'B', b'P', ..] => "image/webp",
        _ => return None,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_first_bytes_name_only_the_kinds_that_can_be_drawn() {
        let cases: &[(&[u8], Option<&str>)] = &[
            (b"%PDF-1.7", Some("application/pdf")),
            (b"\x89PNG\r\n\x1A\n\0\0\0\rIHDR", Some("image/png")),
            (b"\xFF\xD8\xFF\xE0\0\x10JFIF", Some("image/jpeg")),
            (b"GIF87a", Some("image/gif")),
            (b"GIF89a", Some("image/gif")),
            (b"RIFF\x24\0\0\0WEBPVP8 ", Some("image/webp")),
            (b"RIFF\x24\0\0\0WAVEfmt ", None),
            (b"<svg xmlns=\"http://www.w3.org/2000/svg\"/>", None),
            (b"BM\x36\xEE\x36\0", None),
            (b"%PDF", None),
            (b"", None),
        ];
        for &(bytes, kind) in cases {
            assert_eq!(content_type(bytes), kind, "{}", bytes.escape_ascii());
        }
    }
}
