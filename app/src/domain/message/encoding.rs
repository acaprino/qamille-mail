//! Character sets, transfer encodings and URL-safe payloads.
pub(crate) fn decode_charset(charset: &[u8], bytes: &[u8]) -> Option<String> {
    mail_parser::Charset::from_label(charset).map(|charset| charset.decode(bytes).into_owned())
}

pub(crate) fn decode_base64(bytes: &[u8]) -> Option<Vec<u8>> {
    let (decoded, malformed) = mail_parser::Encoding::Base64.decode_checked(bytes);
    (!malformed).then(|| decoded.into_owned())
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
