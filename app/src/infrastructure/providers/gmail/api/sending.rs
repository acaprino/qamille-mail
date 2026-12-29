//! What leaves a mailbox: a new message, or a draft it has, as one request that carries the whole MIME. An answer that is
//! lost says nothing, so that request is never made again: only one that Google has certainly refused is.
use super::{Answer, Call, GmailApi, MAILBOX, Method, Refusal, Request, refusal};
use crate::application::{AppError, AppResult, connectivity, ports::OutgoingMessage};
use crate::domain::outbox::Accepted;
use crate::infrastructure::{mail_sender, oauth, providers::gmail::gmail_drafts, refused_sign_in};
use crate::model::Account;
use serde_json::{Value, json};

/// Google's address for requests that carry a file, up to 35 MB of MIME.
pub(super) const UPLOAD: &str = "/upload/";

const NOT_CONFIRMED: &str = "Gmail did not confirm this message. Qamille looks for it among the sent ones.";

/// Whether something refused for `reason` can go later by itself: Gmail asked to wait, or was never reached.
pub fn can_go_later(reason: &str) -> bool {
    refusal::asks_to_wait(reason) || connectivity::is_retryable_connect_error(reason)
}

impl GmailApi {
    /// Sends `message`, or the draft `draft` (its id and the revision last seen here) with these words. A draft is
    /// replaced and sent at once: refused, it stays as it was.
    pub(super) fn deliver(&self, account: &Account, name: &str, message: OutgoingMessage, draft: Option<(&str, &str)>) -> AppResult<Accepted> {
        let call = Call::long(account);
        let unsent = |error: AppError| {
            if error.code == "sign_in_expired" {
                refused_sign_in::record(account, error.message.clone());
            }
            AppError::delivery_not_started(error.message)
        };
        if let Some(refused) = refused_sign_in::held(account) {
            return Err(AppError::delivery_not_started(refused));
        }
        let mut thread = message.thread.clone();
        self.may_leave(&call, message.from_alias.as_deref(), draft).map_err(unsent)?;
        let raw = mail_sender::cloud_delivery(account, name, &message.into()).map_err(AppError::delivery_not_started)?;
        let method = if draft.is_some() { Method::SendDraft } else { Method::Send };
        let path = format!("{UPLOAD}{}/{}/send?uploadType=multipart", MAILBOX.trim_start_matches('/'), if draft.is_some() { "drafts" } else { "messages" });
        let mut rejected = None;
        loop {
            let place = thread.as_ref().map(|thread| json!({"threadId": thread})).unwrap_or_else(|| json!({}));
            let about = draft.map(|(id, _)| json!({"id": id, "message": place})).unwrap_or(place);
            let access = self.access(&call, method, rejected.as_ref()).map_err(unsent)?;
            self.pay(&call, &[method]).map_err(unsent)?;
            let request = Request { method, verb: "POST", path: &path, body: Some(related(&about, &raw)), read: false, units: method.units() };
            match self.ask(&call, &access, &request) {
                Ok(answer) => {
                    connectivity::note_success(account.id);
                    return Ok(accepted(&answer));
                }
                Err(Refusal::Token) if rejected.is_none() => rejected = Some(access),
                // The conversation is no longer there: the message begins one.
                Err(Refusal::Missing) if thread.is_some() => thread = None,
                Err(refusal) => {
                    if refusal == Refusal::Token {
                        oauth::forget_access(&account.email);
                    }
                    let error = refusal.error(self.clock.now());
                    return Err(if certainly_refused(&refusal) { unsent(error) } else { AppError::external(format!("{NOT_CONFIRMED} {}", error.message)) });
                }
            }
        }
    }

    /// What Gmail would do otherwise than asked, without saying it: with an alias it has not accepted it writes the
    /// address of the mailbox, and a draft changed elsewhere would lose what was written there.
    fn may_leave(&self, call: &Call, alias: Option<&str>, draft: Option<(&str, &str)>) -> AppResult<()> {
        let account = call.account;
        if let Some(alias) = alias.filter(|alias| !alias.eq_ignore_ascii_case(&account.email)) {
            let senders = gmail_drafts::accepted_aliases(&self.read(call, Method::Senders, gmail_drafts::SENDERS)?)?;
            if !senders.iter().any(|sender| sender.email.eq_ignore_ascii_case(alias)) {
                return Err(AppError::validation("Gmail has not verified this sender address. Verify it in the settings of Gmail, or choose another sender."));
            }
        }
        if let Some((id, revision)) = draft {
            let now = self.read(call, Method::DraftRevision, &format!("{}?format=minimal", gmail_drafts::path(id)?))?;
            if now["message"]["id"].as_str() != Some(revision) {
                return Err(AppError::validation(gmail_drafts::CHANGED_IN_THE_QUEUE));
            }
        }
        Ok(())
    }
}

/// Google answered no, or was never reached. A trouble of its own, and an answer that did not come, are not a no.
fn certainly_refused(refusal: &Refusal) -> bool {
    match refusal {
        Refusal::Passing { reason, .. } => reason.starts_with(super::NEVER_OPENED),
        Refusal::Other { status, .. } => (400..500).contains(status) && *status != 408,
        Refusal::Own(_) => false,
        _ => true,
    }
}

/// `multipart/related` with what the message is about and the message itself, as Google's uploads ask.
fn related(about: &Value, raw: &[u8]) -> (std::borrow::Cow<'static, str>, Vec<u8>) {
    use sha2::{Digest, Sha256};
    // Nobody can write it in a message: it depends on the whole of it.
    let boundary = format!("qamille_{:x}", Sha256::digest(raw));
    let head = format!("--{boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n{about}\r\n--{boundary}\r\nContent-Type: message/rfc822\r\n\r\n");
    let body = [head.as_bytes(), raw, format!("\r\n--{boundary}--\r\n").as_bytes()].concat();
    (format!("multipart/related; boundary={boundary}").into(), body)
}

/// The message Gmail has made. It took it also when its answer cannot be read: nothing must send it again.
fn accepted(answer: &Answer) -> Accepted {
    let said = answer.json().unwrap_or(Value::Null);
    Accepted {
        id: said["id"].as_str().and_then(|id| u64::from_str_radix(id, 16).ok()),
        thread: said["threadId"].as_str().unwrap_or_default().to_owned(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_a_no_of_google_or_no_connection_at_all_proves_that_nothing_left() {
        let passing = |reason: &str| Refusal::Passing { until: None, reason: reason.into() };
        let other = |status| Refusal::Other { status, reason: String::new() };
        for refusal in [Refusal::Token, Refusal::Missing, Refusal::Disabled, other(400), other(413), passing("connection error: host not found"), passing("connection error: io: refused (os error 10013)")] {
            assert!(certainly_refused(&refusal), "{refusal:?}");
        }
        for refusal in [passing("http status: 503"), passing("timeout: global"), passing("io: refused (os error 10013)"), other(408), other(302), Refusal::Own(AppError::external(""))] {
            assert!(!certainly_refused(&refusal), "{refusal:?}");
        }
    }

    #[test]
    fn a_message_whose_answer_cannot_be_read_was_accepted_all_the_same() {
        let read = |body: &str| accepted(&Answer { kind: String::new(), body: body.as_bytes().to_vec() });
        assert_eq!(read(r#"{"id":"1a","threadId":"2b"}"#), Accepted { id: Some(26), thread: "2b".into() });
        assert_eq!(read("<html>"), Accepted::default());
    }
}
