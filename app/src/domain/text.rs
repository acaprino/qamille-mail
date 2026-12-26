//! Plain text conversion, with no filesystem or UI dependencies.
pub fn strip_xml(s: &str) -> String {
    let mut out = String::with_capacity(s.len() / 2);
    let mut in_tag = false;
    let mut tag = String::new();
    for ch in s.chars() {
        match ch {
            '<' => {
                in_tag = true;
                tag.clear();
            }
            '>' => {
                in_tag = false;
                let t = tag.to_lowercase();
                if t.starts_with("/w:p") || t.starts_with("br") || t.starts_with("/p") || t.starts_with("/tr") || t.starts_with("/div") || t.starts_with("/si") || t.starts_with("/a:p") {
                    out.push('\n');
                } else if t.starts_with("w:tab") || t.starts_with("/td") {
                    out.push('\t');
                }
            }
            c if in_tag => tag.push(c),
            c => out.push(c),
        }
    }
    out.replace("&amp;", "&").replace("&lt;", "<").replace("&gt;", ">").replace("&quot;", "\"").replace("&apos;", "'").replace("&nbsp;", " ")
}

/// Compare complete ASCII tag names, retaining offsets into the original UTF-8.
/// A visible <header> must never be treated as the beginning of <head>.
pub(crate) fn visible_html(html: &str) -> String {
    let lower = html.to_ascii_lowercase();
    let mut out = String::with_capacity(html.len());
    let mut start = 0;
    let mut hidden = None;
    for (pos, _) in lower.match_indices('<') {
        let tag = &lower[pos + 1..];
        let name = tag.split(|ch: char| ch.is_ascii_whitespace() || matches!(ch, '<' | '>')).next().unwrap_or("");
        if let Some(end) = hidden {
            if end == "/head" && name == "body" {
                start = pos;
                hidden = None;
            } else if name == end {
                let Some(close) = tag.find('>') else { break };
                start = pos + close + 2;
                hidden = None;
            }
        } else if pos >= start {
            hidden = match name {
                "head" => Some("/head"),
                "style" => Some("/style"),
                "script" => Some("/script"),
                "title" => Some("/title"),
                _ => None,
            };
            if hidden.is_some() {
                out.push_str(&html[start..pos]);
            }
        }
    }
    if hidden.is_none() {
        out.push_str(&html[start..]);
    }
    out
}

#[test]
fn html_keeps_visible_headers_after_unicode_and_ignores_hidden_parts() {
    let text = html_to_text("<HEAD><title>hidden</title></HEAD><header>Testata</header><p>\u{130}A<script>\u{130}hidden</script>\u{20ac}B</p>");
    assert!(text.contains("Testata") && text.contains("\u{130}A\u{20ac}B") && !text.contains("hidden"));
}

pub fn html_to_text(html: &str) -> String {
    let t = strip_xml(&visible_html(html));
    let mut out = String::new();
    let mut blank = 0;
    for line in t.lines() {
        let l = line.split_whitespace().collect::<Vec<_>>().join(" ");
        if l.is_empty() {
            blank += 1;
            if blank <= 1 {
                out.push('\n');
            }
        } else {
            blank = 0;
            out.push_str(&l);
            out.push('\n');
        }
    }
    out.trim().to_string()
}

/// The text of a file, whose encoding nobody declares: the one its first bytes name, else UTF-8, else the one Excel and
/// Notepad still write on Windows, which covers Latin-1 too.
pub fn decode_text(bytes: &[u8]) -> String {
    let charset: &[u8] = if bytes.starts_with(&[0xFF, 0xFE]) || bytes.starts_with(&[0xFE, 0xFF]) {
        b"utf-16"
    } else {
        // A few broken bytes in a text full of UTF-8 accents do not make it a Windows one.
        let (broken, accents) = bytes.utf8_chunks().fold((0usize, 0usize), |(broken, accents), chunk| {
            (broken + usize::from(!chunk.invalid().is_empty()), accents + chunk.valid().chars().filter(|c| !c.is_ascii()).count())
        });
        if broken <= accents {
            return String::from_utf8_lossy(bytes).trim_start_matches('\u{feff}').to_string();
        }
        b"windows-1252"
    };
    mail_parser::decoders::charsets::map::charset_decoder(charset)
        .map_or_else(|| String::from_utf8_lossy(bytes).into_owned(), |decode| decode(bytes))
}

/// The words of an RTF document (RTF 1.9.1), without its formatting, its fonts, its pictures and its properties.
pub fn rtf_to_text(rtf: &str) -> String {
    const HIDDEN: [&str; 6] = ["fonttbl", "colortbl", "stylesheet", "info", "pict", "fldinst"];
    // In UTF-16, as `\u` writes it: a sign outside the basic plane comes as two of them.
    let mut out: Vec<u16> = Vec::new();
    // Of each open group: whether it is hidden, and how many characters follow a `\u` for programs that cannot show it.
    let mut groups: Vec<(bool, u8)> = Vec::new();
    let mut skip = 0u8;
    let mut rest = rtf.chars().peekable();
    while let Some(ch) = rest.next() {
        let (hidden, fallback) = groups.last().copied().unwrap_or((false, 1));
        let sign = match ch {
            '{' => { groups.push((hidden, fallback)); skip = 0; continue; }
            '}' => { groups.pop(); skip = 0; continue; }
            '\r' | '\n' => continue,
            '\\' => match rest.next() {
                Some(first) if first.is_ascii_alphabetic() => {
                    let mut word = String::from(first);
                    while let Some(letter) = rest.next_if(char::is_ascii_alphabetic) { word.push(letter); }
                    let mut number = String::new();
                    if let Some(minus) = rest.next_if_eq(&'-') { number.push(minus); }
                    while let Some(digit) = rest.next_if(char::is_ascii_digit) { number.push(digit); }
                    // One space ends the word and belongs to it.
                    rest.next_if_eq(&' ');
                    let number = number.parse::<i32>().unwrap_or(0);
                    match word.as_str() {
                        "par" | "line" | "row" | "sect" | "page" => '\n',
                        "tab" | "cell" => '\t',
                        "lquote" => '\u{2018}', "rquote" => '\u{2019}', "ldblquote" => '\u{201c}', "rdblquote" => '\u{201d}',
                        "endash" => '\u{2013}', "emdash" => '\u{2014}', "bullet" => '\u{2022}',
                        "u" => {
                            if !hidden { out.push(number as u16); }
                            skip = fallback;
                            continue;
                        }
                        "bin" => { rest.by_ref().take(number.max(0) as usize).for_each(drop); continue; }
                        "uc" => { if let Some(group) = groups.last_mut() { group.1 = number.clamp(0, 255) as u8; } continue; }
                        hide if HIDDEN.contains(&hide) => { if let Some(group) = groups.last_mut() { group.0 = true; } continue; }
                        _ => continue,
                    }
                }
                // An optional part: a program that does not know it leaves it out whole.
                Some('*') => { if let Some(group) = groups.last_mut() { group.0 = true; } continue; }
                Some('\'') => match u8::from_str_radix(&rest.by_ref().take(2).collect::<String>(), 16) {
                    Ok(byte) => decode_text(&[byte]).chars().next().unwrap_or(' '),
                    Err(_) => continue,
                },
                Some('~') => ' ',
                Some('_') => '-',
                Some('\r' | '\n') => '\n',
                Some(literal @ ('\\' | '{' | '}')) => literal,
                _ => continue,
            },
            letter => letter,
        };
        if skip > 0 { skip -= 1; continue; }
        if !hidden { out.extend_from_slice(sign.encode_utf16(&mut [0; 2])); }
    }
    String::from_utf16_lossy(&out)
}

pub fn base64(bytes: &[u8]) -> String {
    const TABLE: &[u8] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = String::new();
    for c in bytes.chunks(3) {
        let a = c[0] as u32;
        let b = c.get(1).copied().unwrap_or(0) as u32;
        let d = c.get(2).copied().unwrap_or(0) as u32;
        let n = (a << 16) | (b << 8) | d;
        out.push(TABLE[((n >> 18) & 63) as usize] as char);
        out.push(TABLE[((n >> 12) & 63) as usize] as char);
        out.push(if c.len() > 1 {
            TABLE[((n >> 6) & 63) as usize] as char
        } else {
            '='
        });
        out.push(if c.len() > 2 {
            TABLE[(n & 63) as usize] as char
        } else {
            '='
        });
    }
    out
}

#[test]
fn encoding_matches_standard_vectors() {
    assert_eq!(base64(b""), "");
    assert_eq!(base64(b"f"), "Zg==");
    assert_eq!(base64(b"fo"), "Zm8=");
    assert_eq!(base64(b"foo"), "Zm9v");
}
