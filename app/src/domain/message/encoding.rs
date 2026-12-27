//! Character sets, transfer encodings and URL-safe payloads.
use mail_parser::{Charset, Encoding, MessagePart};
use std::borrow::Cow;

pub(crate) fn decode_charset(charset: &[u8], bytes: &[u8]) -> Option<String> {
    Charset::from_label(charset).map(|charset| charset.decode(bytes).into_owned())
}

pub(crate) fn decode_base64(bytes: &[u8]) -> Option<Vec<u8>> {
    let (decoded, malformed) = Encoding::Base64.decode_checked(bytes);
    (!malformed).then(|| decoded.into_owned())
}

/// Decode transport only. If a sender declares a false encoding, the
/// original bytes are safer than the decoder's best guess.
pub(super) fn part_bytes(part: MessagePart<'_>) -> Cow<'_, [u8]> {
    let raw = part.raw_body();
    // The tolerant MIME decoder silently discards a lone final symbol.
    // Two or three symbols may be unpadded data, one cannot encode a byte.
    if part.encoding() == Encoding::Base64 && raw.split(|b| *b == b'=')
        .any(|run| run.iter().filter(|b| !b.is_ascii_whitespace()).count() % 4 == 1) {
        return raw.into();
    }
    if part.encoding() == Encoding::QuotedPrintable {
        // The delimiter owns the final CRLF. On a real line ending remove
        // transport padding and the soft break, never an escaped space.
        let rest = part.message().source_bytes().get(part.offset_end() as usize..).unwrap_or_default();
        let line_end = matches!(rest.first(), Some(b'\r' | b'\n'));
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
        } else if raw.ends_with(b"=") && rest.starts_with(b"--") {
            // A broken sender put the next delimiter on the very same
            // line. The last equal sign is literal, not a soft break.
            let escaped = [raw, b"3D"].concat();
            let (decoded, broken) = Encoding::QuotedPrintable.decode_checked(&escaped);
            return if broken { raw.into() } else { Cow::Owned(decoded.into_owned()) };
        }
    }
    let (decoded, problems) = part.decoded_checked();
    if problems.is_empty() { decoded } else { raw.into() }
}

/// Preview and search use the declared alphabet. A UTF-16 mark or valid
/// non-ASCII UTF-8 already identifies the file. Keep unknown bytes available
/// to the document reader if the conversion would have lost characters.
pub(super) fn part_text(part: MessagePart<'_>) -> Cow<'_, [u8]> {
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

/// Unpadded URL-safe data and ordinary base64 embedded in HTML.
pub(crate) fn decode_web_base64(text: &str) -> Option<Vec<u8>> {
    let mut out = Vec::new();
    let mut bits = 0u32;
    let mut n = 0;
    for ch in text.bytes().filter(|c| *c != b'=') {
        let v = match ch {
            b'A'..=b'Z' => ch - b'A',
            b'a'..=b'z' => ch - b'a' + 26,
            b'0'..=b'9' => ch - b'0' + 52,
            b'-' | b'+' => 62,
            b'_' | b'/' => 63,
            _ => return None,
        };
        bits = (bits << 6) | u32::from(v);
        n += 6;
        if n >= 8 {
            n -= 8;
            out.push((bits >> n) as u8);
            bits &= (1 << n) - 1;
        }
    }
    Some(out)
}
