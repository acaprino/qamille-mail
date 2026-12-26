//! Portable message exports and account-scoped conversation membership.
use super::model::{Email, Store};
pub use super::message::write::eml;
pub(crate) use super::message::key;
use std::collections::HashMap;

/// Resolve provider thread IDs and reply chains without joining different accounts
/// or treating missing IDs as a shared conversation.
pub fn conversation_ids<E: std::borrow::Borrow<Email>>(emails: &[E]) -> HashMap<u64, u64> {
    fn root(parents: &mut [usize], mut index: usize) -> usize {
        while parents[index] != index {
            parents[index] = parents[parents[index]];
            index = parents[index];
        }
        index
    }
    let mut parents: Vec<_> = (0..emails.len()).collect();
    let mut links = HashMap::new();
    for (index, email) in emails.iter().map(E::borrow).enumerate() {
        for link in [key(&email.message_id), key(&email.thread_id)] {
            if link.is_empty() { continue; }
            if let Some(&other) = links.get(&(email.account_id, link)) {
                let a = root(&mut parents, index);
                let b = root(&mut parents, other);
                parents[a.max(b)] = a.min(b);
            } else {
                links.insert((email.account_id, link), index);
            }
        }
    }
    emails.iter().map(E::borrow).enumerate().map(|(index, email)| {
        (email.id, emails[root(&mut parents, index)].borrow().id)
    }).collect()
}

pub fn thread(store: &Store, anchor: &Email) -> Vec<Email> {
    let groups = conversation_ids(&store.emails);
    let group = groups.get(&anchor.id);
    let mut emails: Vec<_> = store
        .emails
        .iter()
        .filter(|e| e.account_id == anchor.account_id &&
            (e.id == anchor.id || group.is_some_and(|g| groups.get(&e.id) == Some(g))))
        .cloned()
        .collect();
    emails.sort_by_key(|e| (e.date, e.id));
    emails
}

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
