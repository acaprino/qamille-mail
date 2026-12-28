//! The messages of a mailbox by their Gmail identity: lists, headers, labels and what changed since the last look. The
//! identities are hexadecimal text here and nowhere else. Sources and prices: docs/provider/gmail.md.
use super::{ApiGateway, Call, GmailApi, Method};
use crate::application::{AppError, AppResult, mailbox_ports::*};
use crate::domain::remote_sync::{RemoteLabel, UNREAD, identity_of, sorted};
use crate::infrastructure::{oauth, providers::gmail::{gmail_drafts, mail}, refused_sign_in};
use crate::model::{Account, Email};
use serde_json::{Value, json};

/// What a list and a conversation show without opening the message, and what says that nobody wrote it by hand.
const HEADERS: [&str; 12] = [
    "From", "To", "Cc", "Reply-To", "Subject", "Date", "Message-ID", "In-Reply-To", "References", "List-Unsubscribe", "Precedence", "Auto-Submitted",
];

/// The label of what is in the bin.
const BIN: &str = "TRASH";

pub(super) fn unreadable() -> AppError {
    AppError::external("Gmail sent an answer that cannot be read")
}

/// An identifier of Google's that goes back in an address.
pub(super) fn token(value: &str) -> AppResult<&str> {
    let safe = !value.is_empty() && value.len() <= 4096 && value.bytes().all(|b| b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_' | b'.' | b'=' | b'~'));
    if safe { Ok(value) } else { Err(AppError::validation("Invalid Gmail identifier")) }
}

fn identity(value: &Value) -> AppResult<u64> {
    value["id"].as_str().and_then(identity_of).ok_or_else(unreadable)
}
pub(super) fn text(value: &Value) -> String {
    value.as_str().unwrap_or_default().to_owned()
}
fn texts(value: &Value) -> Vec<String> {
    value.as_array().into_iter().flatten().filter_map(Value::as_str).map(str::to_owned).collect()
}
pub(super) fn items(value: &Value) -> impl Iterator<Item = &Value> {
    value.as_array().into_iter().flatten()
}

/// The name of a label as the rest of Qamille reads it: Gmail's own begin with a backslash, as over IMAP.
fn label(value: &Value) -> Option<RemoteLabel> {
    let id = value["id"].as_str()?;
    let name = match id {
        "INBOX" => "\\Inbox",
        "SENT" => "\\Sent",
        "DRAFT" => "\\Draft",
        "TRASH" => "\\Trash",
        "SPAM" => "\\Spam",
        "STARRED" => "\\Starred",
        "IMPORTANT" => "\\Important",
        "UNREAD" => UNREAD,
        // The tabs of the inbox and the like: the person did not make them.
        id if value["type"] == "system" => return Some(RemoteLabel { id: id.into(), name: format!("\\{id}") }),
        _ => value["name"].as_str()?,
    };
    Some(RemoteLabel { id: id.into(), name: name.into() })
}

/// Gmail gives a name in clear, so without the quotes it may need: `Rossi, Mario <a@example.invalid>`.
fn mailboxes(value: &str) -> String {
    let mut found: Vec<String> = Vec::new();
    let mut one = String::new();
    let (mut quoted, mut escaped) = (false, false);
    for ch in value.chars() {
        match ch {
            _ if escaped => escaped = false,
            '\\' if quoted => escaped = true,
            '"' => quoted = !quoted,
            // Before its address a comma is of the name.
            ',' if !quoted && one.contains('@') => {
                found.push(std::mem::take(&mut one));
                continue;
            }
            _ => {}
        }
        one.push(ch);
    }
    found.push(one);
    let quote = |one: String| {
        let one = one.trim();
        match one.rsplit_once('<') {
            Some((name, address)) if !name.contains('"') && name.contains([',', ';', ':', '@', '(', ')', '<', '>', '[', ']', '\\']) => {
                format!("\"{}\" <{address}", name.trim().replace('\\', "\\\\"))
            }
            _ => one.to_owned(),
        }
    };
    found.into_iter().map(quote).filter(|one| !one.is_empty()).collect::<Vec<_>>().join(", ")
}

/// The message as a list has it: headers only, read by the common reader (ADR-0017).
pub(super) fn row(message: &Value, account_id: u32) -> AppResult<Email> {
    let id = identity(message)?;
    let mut header = String::new();
    for one in items(&message["payload"]["headers"]) {
        let (Some(name), Some(value)) = (one["name"].as_str(), one["value"].as_str()) else { continue };
        let Some(name) = HEADERS.iter().find(|known| known.eq_ignore_ascii_case(name)) else { continue };
        let value: String = value.chars().map(|ch| if ch.is_control() { ' ' } else { ch }).collect();
        let value = if matches!(*name, "From" | "To" | "Cc" | "Reply-To") { mailboxes(&value) } else { value };
        header.push_str(&format!("{name}: {value}\r\n"));
    }
    header.push_str("\r\n");
    let mut email = mail::listing(header.as_bytes(), account_id);
    email.remote_global_id = Some(id);
    email.remote_thread = text(&message["threadId"]);
    email.remote_labels = sorted(texts(&message["labelIds"]));
    // Headers do not say which files there are.
    email.attachments_unknown = true;
    email.received_at = message["internalDate"].as_str().and_then(|at| at.parse::<i64>().ok()).map(|at| at.div_euclid(1000));
    if let Some(received) = email.received_at.filter(|_| email.date_missing) {
        email.date = received;
        email.date_missing = false;
    }
    Ok(email)
}

impl GmailApi {
    fn catalogue(&self, account: &Account) -> AppResult<Vec<RemoteLabel>> {
        let answer = self.read(&Call::long(account), Method::Labels, "/labels")?;
        answer["labels"].as_array().ok_or_else(unreadable)?;
        Ok(items(&answer["labels"]).filter_map(label).collect())
    }
}

fn call(account: &Account, pace: Pace) -> Call<'_> {
    match pace {
        Pace::Now => Call::interactive(account),
        Pace::Asked => Call::long(account),
        Pace::Spare => Call::spare(account),
    }
}

impl ApiGateway {
    /// A page of the list of messages, chosen by `filter` and after `place`.
    fn list(&self, account: &Account, filter: &str, place: &str, size: usize, pace: Pace) -> AppResult<Page> {
        let mut path = format!("/messages?maxResults={size}&{filter}");
        if !place.is_empty() {
            path.push_str(&format!("&pageToken={}", token(place)?));
        }
        refused_sign_in::attempt(account, || {
            let answer = self.api.read(&call(account, pace), Method::Messages, &path)
                // The only part of this request that can go stale is its place.
                .map_err(|error| if !place.is_empty() && error.message.starts_with("http status: 400") { AppError::new(PAGE_EXPIRED, "Gmail no longer knows this page of the list") } else { error })?;
            let messages = items(&answer["messages"]).map(|one| Ok((identity(one)?, text(&one["threadId"])))).collect::<AppResult<_>>()?;
            Ok(Page { messages, next: text(&answer["nextPageToken"]) })
        })
    }
}

impl MailboxSource for ApiGateway {
    fn opens_folders(&self, account: &Account) -> AppResult<bool> {
        refused_sign_in::attempt(account, || self.api.opens_imap(&Call::interactive(account)))
    }

    fn start(&self, account: &Account) -> AppResult<Start> {
        refused_sign_in::attempt(account, || {
            // The profile first: what changes while the rest is read comes after its place in the history.
            let profile = self.api.profile(&Call::long(account))?;
            let cursor = text(&profile["historyId"]);
            token(&cursor).map_err(|_| unreadable())?;
            let total = profile["messagesTotal"].as_u64().unwrap_or_default().try_into().unwrap_or(u32::MAX);
            Ok(Start { cursor, total, labels: self.api.catalogue(account)? })
        })
    }

    fn labels(&self, account: &Account) -> AppResult<Vec<RemoteLabel>> {
        refused_sign_in::attempt(account, || self.api.catalogue(account))
    }

    fn changes(&self, account: &Account, cursor: &str) -> AppResult<Changes> {
        let start = token(cursor)?;
        refused_sign_in::attempt(account, || {
            let mut found = Changes { cursor: String::new(), changes: Vec::new() };
            let mut place = String::new();
            loop {
                let path = format!("/history?startHistoryId={start}&maxResults=500{place}");
                let answer = self.api.read(&Call::long(account), Method::History, &path)
                    .map_err(|error| if error.code == "not_found" { AppError::new(CURSOR_EXPIRED, "Gmail no longer keeps the changes since the last look") } else { error })?;
                if found.cursor.is_empty() {
                    // Of the first page: a later one may already count changes that this reading does not hold.
                    found.cursor = text(&answer["historyId"]);
                    token(&found.cursor).map_err(|_| unreadable())?;
                }
                for record in items(&answer["history"]) {
                    for one in items(&record["messagesAdded"]) {
                        found.changes.push((identity(&one["message"])?, Change::Arrived));
                    }
                    for (name, on) in [("labelsAdded", true), ("labelsRemoved", false)] {
                        for one in items(&record[name]) {
                            found.changes.push((identity(&one["message"])?, Change::Labels(texts(&one["labelIds"]), on)));
                        }
                    }
                    for one in items(&record["messagesDeleted"]) {
                        found.changes.push((identity(&one["message"])?, Change::Gone));
                    }
                }
                match answer["nextPageToken"].as_str() {
                    Some(next) => place = format!("&pageToken={}", token(next).map_err(|_| unreadable())?),
                    None => return Ok(found),
                }
            }
        })
    }

    fn page(&self, account: &Account, label: Option<&str>, place: &str, size: usize, pace: Pace) -> AppResult<Page> {
        let mut filter = String::from("includeSpamTrash=true");
        if let Some(label) = label {
            filter.push_str(&format!("&labelIds={}", oauth::encode(token(label)?)));
        }
        self.list(account, &filter, place, size, pace)
    }

    fn search(&self, account: &Account, query: &str, everywhere: bool, place: &str, size: usize) -> AppResult<Page> {
        self.list(account, &format!("includeSpamTrash={everywhere}&q={}", oauth::encode(query)), place, size, Pace::Now)
    }

    fn download(&self, account: &Account, email: &Email) -> AppResult<Email> {
        self.saved(account, email)
    }

    fn change(&self, account: &Account, id: u64, on: &[String], off: &[String]) -> AppResult<Vec<String>> {
        let place = format!("/messages/{id:x}");
        let labels = |answer: Value| if identity(&answer)? == id { Ok(sorted(texts(&answer["labelIds"]))) } else { Err(unreadable()) };
        let call = Call::interactive(account);
        refused_sign_in::attempt(account, || {
            let mut now = None;
            // The bin has requests of its own, and what they answer says what is still to do.
            for (ids, method, verb) in [(off, Method::Untrash, "untrash"), (on, Method::Trash, "trash")] {
                if ids.iter().any(|label| label == BIN) {
                    now = Some(labels(self.api.write(&call, method, "POST", &format!("{place}/{verb}"), None)?)?);
                }
            }
            let left = |ids: &[String], given: bool| -> Vec<String> {
                ids.iter().filter(|label| *label != BIN && now.as_ref().is_none_or(|now| now.contains(label) != given)).cloned().collect()
            };
            let (on, off) = (left(on, true), left(off, false));
            match now {
                Some(now) if on.is_empty() && off.is_empty() => Ok(now),
                _ => labels(self.api.write(&call, Method::Modify, "POST", &format!("{place}/modify"), Some(&json!({"addLabelIds": on, "removeLabelIds": off})))?),
            }
        })
    }

    fn change_all(&self, account: &Account, ids: &[u64], on: &[String], off: &[String], pace: Pace) -> AppResult<()> {
        let ids: Vec<String> = ids.iter().map(|id| format!("{id:x}")).collect();
        let body = json!({"ids": ids, "addLabelIds": on, "removeLabelIds": off});
        refused_sign_in::attempt(account, || self.api.write(&call(account, pace), Method::ModifyMany, "POST", "/messages/batchModify", Some(&body)).map(drop))
    }

    fn add_label(&self, account: &Account, name: &str) -> AppResult<RemoteLabel> {
        refused_sign_in::attempt(account, || label(&gmail_drafts::manage_label(&self.api, account, "create", name, None)?).ok_or_else(unreadable))
    }

    fn headers(&self, account: &Account, ids: &[u64], cursor: &str, pace: Pace) -> Headers {
        let mut headers = Headers::default();
        let since: u64 = cursor.parse().unwrap_or(u64::MAX);
        let texts: Vec<String> = ids.iter().map(|id| format!("{id:x}")).collect();
        let mut wrong = None;
        let asked = refused_sign_in::attempt(account, || {
            self.api.headers(&call(account, pace), &texts, &HEADERS, &mut |index, message| {
                let listed = message.map(|message| {
                    let later = message["historyId"].as_str().and_then(|at| at.parse::<u64>().ok()).is_some_and(|at| at > since);
                    row(&message, account.id).map(|email| Listed { email, later })
                });
                match listed.transpose() {
                    Ok(listed) => headers.found.push((ids[index], listed)),
                    Err(error) => wrong = Some(error),
                }
            })
        });
        headers.error = asked.err().or(wrong);
        headers
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn a_name_in_clear_is_quoted_when_it_has_to_be() {
        for (value, expected) in [
            ("Bruno Verdi <bruno@example.invalid>", "Bruno Verdi <bruno@example.invalid>"),
            ("Rossi, Mario <mario@example.invalid>, bruno@example.invalid", "\"Rossi, Mario\" <mario@example.invalid>, bruno@example.invalid"),
            ("\"Rossi, Mario\" <mario@example.invalid>", "\"Rossi, Mario\" <mario@example.invalid>"),
            ("undisclosed-recipients:;", "undisclosed-recipients:;"),
            ("", ""),
        ] {
            assert_eq!(mailboxes(value), expected);
        }
    }

    #[test]
    fn a_message_without_its_content_says_what_is_known_and_what_is_not() {
        let message = json!({
            "id": "ffffffffffffffff", "threadId": "17979cfe362a0001", "labelIds": ["UNREAD", "INBOX"], "internalDate": "1798365600999",
            "payload": {"headers": [{"name": "from", "value": "Città, Ufficio <a@example.invalid>"}, {"name": "Subject", "value": "Perché\r\nBcc: x@example.invalid"}, {"name": "X-Other", "value": "no"}]}
        });
        let email = row(&message, 4).unwrap();
        assert_eq!((email.remote_global_id, email.remote_thread.as_str(), email.account_id), (Some(u64::MAX), "17979cfe362a0001", 4));
        assert_eq!((email.from_name.as_str(), email.from_addr.as_str()), ("Città, Ufficio", "a@example.invalid"));
        assert_eq!(email.subject.split_whitespace().collect::<Vec<_>>(), ["Perché", "Bcc:", "x@example.invalid"], "no header can hide in another");
        assert_eq!((email.date, email.date_missing, email.received_at, email.attachments_unknown), (1_798_365_600, false, Some(1_798_365_600), true));
        assert_eq!(email.remote_labels, ["INBOX", "UNREAD"]);
        assert!(row(&json!({"id": "12345678901234567890"}), 4).is_err());
    }
}
