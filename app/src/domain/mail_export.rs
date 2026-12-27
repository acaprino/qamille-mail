//! Portable message exports. Which messages belong together is in `conversation`.
use super::model::Email;
pub use super::message::write::eml;
pub(crate) use super::message::key;

pub fn filename(subject: &str, id: u64, extension: &str) -> String {
    let safe: String = subject
        .chars()
        .map(|c| {
            if c.is_control() || r#"\/:*?"<>|"#.contains(c) {
                '_'
            } else {
                c
            }
        })
        .take(80)
        .collect();
    let safe = safe.trim().trim_end_matches('.');
    format!(
        "email-{id}-{}.{}",
        if safe.is_empty() { "message" } else { safe },
        extension
    )
}

/// mboxrd: LF separators and one extra '>' before every body line matching >*From.
pub fn append_mbox(output: &mut Vec<u8>, email: &Email, raw: &[u8]) {
    let sender: String = email
        .from_addr
        .chars()
        .filter(|c| !c.is_whitespace() && !c.is_control())
        .collect();
    let date = chrono::DateTime::from_timestamp(email.date, 0).unwrap_or_default();
    output.extend_from_slice(
        format!(
            "From {} {}\n",
            if sender.is_empty() {
                "MAILER-DAEMON"
            } else {
                &sender
            },
            date.format("%a %b %e %H:%M:%S %Y")
        )
        .as_bytes(),
    );
    let mut body = false;
    for line in raw.split_inclusive(|b| *b == b'\n') {
        let line = line.strip_suffix(b"\n").unwrap_or(line);
        let line = line.strip_suffix(b"\r").unwrap_or(line);
        if body
            && line
                .iter()
                .copied()
                .skip_while(|b| *b == b'>')
                .collect::<Vec<_>>()
                .starts_with(b"From ")
        {
            output.push(b'>');
        }
        output.extend_from_slice(line);
        output.push(b'\n');
        if line.is_empty() {
            body = true;
        }
    }
    output.push(b'\n');
}
