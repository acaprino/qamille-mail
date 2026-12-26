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
