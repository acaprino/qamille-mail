//! Gmail drafts, aliases and labels over the Gmail API; public application ports remain provider-independent.
use super::api::{Call, GmailApi, Method};
use crate::{
    application::{AppError, AppResult},
    domain::{
        model::{Account, BodyFormat, Draft, SenderAlias, Store},
        outbox::RemoteDraft,
    },
};
use crate::domain::message::Message;
use serde_json::{Value, json};

pub fn encode(bytes: &[u8]) -> String {
    const ABC: &[u8] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
    let mut out = String::new();
    for c in bytes.chunks(3) {
        let bits = ((c[0] as u32) << 16)
            | ((c.get(1).copied().unwrap_or(0) as u32) << 8)
            | c.get(2).copied().unwrap_or(0) as u32;
        out.push(ABC[((bits >> 18) & 63) as usize] as char);
        out.push(ABC[((bits >> 12) & 63) as usize] as char);
        if c.len() > 1 {
            out.push(ABC[((bits >> 6) & 63) as usize] as char);
        }
        if c.len() > 2 {
            out.push(ABC[(bits & 63) as usize] as char);
        }
    }
    out
}
pub fn decode(text: &str) -> AppResult<Vec<u8>> {
    crate::domain::message::decode_web_base64(text)
        .ok_or_else(|| AppError::external("Invalid base64 draft returned by provider"))
}
pub(super) fn path(id: &str) -> AppResult<String> {
    if id.is_empty()
        || !id
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_'))
    {
        return Err(AppError::validation("Invalid remote draft identifier"));
    }
    Ok(format!("/drafts/{id}"))
}
fn read(api: &GmailApi, call: &Call, method: Method, path: &str) -> AppResult<Value> {
    api.read(call, method, path).map_err(|error| within("Gmail draft read failed", error))
}
/// A refusal with a remedy of its own keeps its code and its words.
fn within(what: &str, error: AppError) -> AppError {
    if error.code == "external" { AppError::external(format!("{what}: {}", error.message)) } else { error }
}
/// A write that Gmail may have accepted all the same: only what failed is said.
fn uncertain(what: &str, error: AppError) -> AppError {
    AppError::external(format!("{what}: {}", error.message))
}
pub(super) const SENDERS: &str = "/settings/sendAs?fields=sendAs(sendAsEmail,displayName,isPrimary,verificationStatus)";
/// It can stop a save, so it says what to check.
const ALIASES_UNREADABLE: &str = "Could not read Gmail aliases. Check the connection and try again. If you use your own Google project, check that Gmail API is enabled.";
pub fn list_sender_aliases(api: &GmailApi, account: &Account) -> AppResult<Vec<SenderAlias>> {
    if account.resolved_provider_id() != "gmail" || account.oauth_client_id.is_empty() {
        return Err(AppError::validation("Sign in with Google to import aliases"));
    }
    let value = api.read(&Call::interactive(account), Method::Senders, SENDERS)
        .map_err(|error| if error.code == "external" { AppError::external(ALIASES_UNREADABLE) } else { error })?;
    accepted_aliases(&value)
}

/// The other addresses that can sign what leaves this mailbox.
pub(super) fn accepted_aliases(value: &Value) -> AppResult<Vec<SenderAlias>> {
    let entries = value["sendAs"].as_array().ok_or_else(|| AppError::external(ALIASES_UNREADABLE))?;
    Ok(entries.iter()
        .filter(|a| a["isPrimary"] != true && a["verificationStatus"] == "accepted")
        .filter_map(|a| Some(SenderAlias {
            email: a["sendAsEmail"].as_str()?.to_owned(),
            name: a["displayName"].as_str().unwrap_or_default().to_owned(),
            ..Default::default()
        })).collect())
}

#[derive(Debug)]
struct DraftImport {
    root: std::path::PathBuf,
    id: String,
}
impl Drop for DraftImport {
    fn drop(&mut self) {
        if let Err(error) = crate::infrastructure::portable_files::release_draft_attachment_imports(&self.root, std::slice::from_ref(&self.id)) {
            eprintln!("Cloud draft staging cleanup failed: {}", error.code);
        }
    }
}

fn parse(value: &Value, account: &Account) -> AppResult<RemoteDraft> {
    parse_at(value, account, &Store::data_dir())
}

fn parse_at(value: &Value, account: &Account, root: &std::path::Path) -> AppResult<RemoteDraft> {
    let id = value["id"]
        .as_str()
        .ok_or_else(|| AppError::external("Draft id missing from Gmail response"))?
        .to_owned();
    path(&id)?;
    let raw = value["message"]["raw"]
        .as_str()
        .unwrap_or_default()
        .to_string();
    let bytes = decode(&raw)?;
    let parsed = Message::parse(&bytes)
        .ok_or_else(|| AppError::external("Gmail draft contains invalid MIME"))?;
    let email = parsed.envelope(0, account.id);
    // A draft is editable. Never import only the writable parts of one and
    // later overwrite its complete provider copy. Keep the MIME name as basename.
    let mut files = Vec::new();
    for part in parsed.files() {
        let name = part.name();
        if name.chars().any(|ch| ch.is_control() || r#"\/:*?"<>|"#.contains(ch)) {
            return Err(AppError::validation("The cloud draft contains an invalid attachment name"));
        }
        files.push((std::ffi::OsString::from(name), part.bytes().into_owned()));
    }
    let staged = crate::infrastructure::portable_files::stage_draft_attachment_bytes(root, files)?;
    let bcc = parsed.blind_copies().join(", ");
    let html = parsed.html().map(|h| h.into_owned());
    let draft = Draft {
        account_id: account.id,
        from_alias: Some(email.from_addr.as_str()).filter(|address| !address.is_empty())
            .filter(|email| !email.eq_ignore_ascii_case(&account.email)).map(str::to_owned),
        to: email.to.join(", "),
        cc: email.cc.join(", "),
        bcc,
        subject: parsed.subject().unwrap_or_default().to_owned(),
        body: html.clone().unwrap_or(email.body),
        format: if html.is_some() {
            BodyFormat::Html
        } else {
            BodyFormat::Plain
        },
        attachments: staged.paths,
        cloud_sync_key: parsed.draft_key().unwrap_or_default().to_owned(),
        ..Default::default()
    };
    Ok(RemoteDraft {
        id,
        revision: value["message"]["id"]
            .as_str()
            .unwrap_or_default()
            .to_string(),
        raw,
        thread_id: value["message"]["threadId"].as_str().map(str::to_owned),
        draft,
        attachment_lease: staged.lease_id.map(|id| {
            std::sync::Arc::new(DraftImport { root: root.to_owned(), id })
                as std::sync::Arc<dyn std::fmt::Debug + Send + Sync>
        }),
    })
}
pub fn list(api: &GmailApi, account: &Account) -> AppResult<Vec<RemoteDraft>> {
    // More than a hundred drafts cost more than a minute of the quota.
    let call = Call::long(account);
    let mut all = Vec::new();
    let mut page = String::new();
    loop {
        let result = read(api, &call, Method::Drafts, &format!("/drafts?maxResults=100{page}"))?;
        for draft in result["drafts"].as_array().into_iter().flatten() {
            let id = draft["id"]
                .as_str()
                .ok_or_else(|| AppError::external("Missing remote draft id"))?;
            match read(api, &call, Method::Draft, &format!("{}?format=raw", path(id)?)) {
                Ok(value) => all.push(parse(&value, account)?),
                // Sent or deleted since the list was made.
                Err(error) if error.code == "not_found" => {}
                Err(error) => return Err(error),
            }
        }
        match result["nextPageToken"].as_str().filter(|p| !p.is_empty()) {
            Some(next) => {
                if !next
                    .bytes()
                    .all(|c| c.is_ascii_alphanumeric() || matches!(c, b'_' | b'-' | b'='))
                {
                    return Err(AppError::external("Invalid Gmail pagination token"));
                }
                page = format!("&pageToken={next}");
            }
            None => break,
        }
    }
    Ok(all)
}
pub fn save(api: &GmailApi, account: &Account, draft: &RemoteDraft) -> AppResult<RemoteDraft> {
    let call = Call::interactive(account);
    let (method, verb, place, failed) = if draft.id.is_empty() {
        (Method::CreateDraft, "POST", Ok("/drafts".to_owned()), "Gmail draft create failed; synchronize before retrying")
    } else {
        (Method::UpdateDraft, "PUT", path(&draft.id), "Gmail draft update failed")
    };
    // Only this preparation phase is safe to retry: no create/update request has
    // been issued. Errors after it may mean Gmail accepted the write.
    let (place, payload) = place
        .and_then(|place| Ok((place, prepare_save(api, &call, method, draft)?)))
        .and_then(|ready| api.pay(&call, &[method]).map(|()| ready))
        .map_err(|error| AppError::new("cloud_save_not_started", error.message))?;
    let value = api.write_paid(&call, method, verb, &place, Some(&payload))
        .map_err(|error| uncertain(failed, error))?;
    let id = value["id"]
        .as_str()
        .ok_or_else(|| AppError::external("Gmail save returned no draft id"))?;
    parse(&read(api, &call, Method::Draft, &format!("{}?format=raw", path(id)?))?, account)
}

fn prepare_save(api: &GmailApi, call: &Call, method: Method, draft: &RemoteDraft) -> AppResult<Value> {
    let account = call.account;
    api.ready(call, method)?;
    if !draft.id.is_empty() {
        let current = read(api, call, Method::DraftRevision, &format!("{}?format=minimal", path(&draft.id)?))?;
        if current["message"]["id"].as_str() != Some(draft.revision.as_str()) {
            return Err(AppError::new(
                "revision_conflict",
                "The Gmail draft changed remotely; synchronize before saving",
            ));
        }
    }
    let d = &draft.draft;
    let outgoing = super::mail::Outgoing {
        from_alias: d.from_alias.clone(),
        message_id: None,
        to: super::mail::split_addrs(&d.to),
        cc: super::mail::split_addrs(&d.cc),
        bcc: super::mail::split_addrs(&d.bcc),
        subject: d.subject.clone(),
        body: crate::richtext::convert_body(&d.body, d.format, BodyFormat::Plain),
        html: (d.format != BodyFormat::Plain)
            .then(|| crate::richtext::convert_body(&d.body, d.format, BodyFormat::Html)),
        in_reply_to: None, references: vec![],
        attachments: d.attachments.clone(),
    };
    let name = account.sender_name(d.from_alias.as_deref(), "");
    let bytes = crate::infrastructure::mail_sender::cloud_draft(account, name, &outgoing, &d.cloud_sync_key)
        .map_err(AppError::validation)?;
    Ok(json!({"message":{"raw":encode(&bytes)}}))
}
pub fn delete(api: &GmailApi, account: &Account, id: &str) -> AppResult<()> {
    api.write(&Call::interactive(account), Method::DeleteDraft, "DELETE", &path(id)?, None)
        .map_err(|error| uncertain("Gmail draft delete failed", error))?;
    Ok(())
}

const LABELS: &str = "/labels";
pub fn list_labels(api: &GmailApi, account: &Account) -> AppResult<Value> {
    read(api, &Call::interactive(account), Method::Labels, LABELS)
}
pub fn manage_label(
    api: &GmailApi,
    account: &Account,
    action: &str,
    name: &str,
    new_name: Option<&str>,
) -> AppResult<Value> {
    if name.trim().is_empty() || name.contains(['\r', '\n']) {
        return Err(AppError::validation("A valid label name is required"));
    }
    let call = Call::interactive(account);
    if action == "create" {
        let label = json!({"name":name,"labelListVisibility":"labelShow","messageListVisibility":"show"});
        return api.write(&call, Method::CreateLabel, "POST", LABELS, Some(&label))
            .map_err(|error| within("Gmail label create failed", error));
    }
    let labels = read(api, &call, Method::Labels, LABELS)?;
    let label = labels["labels"]
        .as_array()
        .into_iter()
        .flatten()
        .find(|l| l["id"] == name || l["name"] == name)
        .ok_or_else(|| AppError::missing("Provider label"))?;
    if label["type"] == "system" {
        return Err(AppError::validation(
            "System labels cannot be renamed or deleted",
        ));
    }
    let id = label["id"]
        .as_str()
        .ok_or_else(|| AppError::external("Gmail label id missing"))?;
    if !id.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'_') {
        return Err(AppError::external("Invalid label id returned by Gmail"));
    }
    let url = format!("{LABELS}/{id}");
    match action {
        "delete" => {
            api.write(&call, Method::DeleteLabel, "DELETE", &url, None)
                .map_err(|error| within("Gmail label delete failed", error))?;
            Ok(json!({"deleted":id,"messages_deleted":false}))
        }
        "rename" => {
            let name = new_name
                .filter(|s| !s.trim().is_empty() && !s.contains(['\r', '\n']))
                .ok_or_else(|| AppError::validation("new_name is required"))?;
            api.write(&call, Method::RenameLabel, "PATCH", &url, Some(&json!({"name":name})))
                .map_err(|error| within("Gmail label rename failed", error))
        }
        _ => Err(AppError::validation(
            "action must be create, rename or delete",
        )),
    }
}

pub(super) const CHANGED_IN_THE_QUEUE: &str = "The cloud draft changed after it was queued; review it before sending";

/// Replace the cloud draft with the immutable outbox snapshot, then ask Gmail to
/// send that draft. Gmail removes the draft on acceptance; SMTP is never also used.
pub fn send_snapshot(
    api: &GmailApi,
    account: &Account,
    name: &str,
    message: crate::application::ports::OutgoingMessage,
    id: &str,
    revision: &str,
) -> AppResult<()> {
    let call = Call::interactive(account);
    (|| -> AppResult<()> {
        let url = path(id)?;
        let current = read(api, &call, Method::DraftRevision, &format!("{url}?format=minimal"))?;
        if current["message"]["id"].as_str() != Some(revision) {
            return Err(AppError::new(
                "revision_conflict",
                CHANGED_IN_THE_QUEUE,
            ));
        }
        let bytes = crate::infrastructure::mail_sender::cloud_delivery(account, name, &message.into())
            .map_err(AppError::validation)?;
        // Paid together: a draft already replaced would not be the one in the queue any more.
        api.pay(&call, &[Method::UpdateDraft, Method::SendDraft])?;
        api.write_paid(&call, Method::UpdateDraft, "PUT", &url, Some(&json!({"message":{"raw":encode(&bytes)}})))
            .map_err(|error| uncertain("Cloud draft preparation failed; synchronize before retrying", error))?;
        Ok(())
    })().map_err(|error| AppError::delivery_not_started(error.message))?;
    api.write_paid(&call, Method::SendDraft, "POST", "/drafts/send", Some(&json!({"id":id})))
        .map_err(|error| uncertain("Cloud delivery result is uncertain", error))?;
    Ok(())
}

#[cfg(test)]
mod tests {
    #[test]
    fn every_attachment_must_stage_and_its_name_survives_the_next_import() {
        let root = std::env::temp_dir().join(format!(
            "qamille-draft-import-{}-{}", std::process::id(),
            std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos(),
        ));
        std::fs::create_dir(&root).unwrap();
        let account = super::super::mail::gmail_account(1, "", "me@example.com", "", [0, 0, 0]);
        let parse = |raw: &[u8]| super::parse_at(
            &serde_json::json!({"id":"cloud","message":{"id":"revision","raw":super::encode(raw)}}),
            &account, &root,
        );
        let message = |second: &str| format!(concat!(
            "From: me@example.com\r\nTo: a@example.com\r\nSubject: Files\r\n",
            "MIME-Version: 1.0\r\nContent-Type: multipart/mixed; boundary=example\r\n\r\n",
            "--example\r\nContent-Type: text/plain\r\n\r\nBody\r\n",
            "--example\r\nContent-Type: application/octet-stream\r\nContent-Disposition: attachment; filename=\"first.txt\"\r\n\r\none\r\n",
            "--example\r\nContent-Type: application/octet-stream\r\nContent-Disposition: attachment; filename=\"{}\"\r\n\r\ntwo\r\n--example--\r\n"
        ), second);
        let first = parse(message("second.txt").as_bytes()).unwrap();
        assert_eq!(first.draft.attachments.len(), 2);
        // A directory in place of the second file must not turn it into a missing attachment.
        let second = std::path::Path::new(&first.draft.attachments[1]);
        std::fs::create_dir(second.with_file_name("blocked.txt")).unwrap();
        assert!(parse(message("blocked.txt").as_bytes()).is_err());
        assert_eq!(std::fs::read(second).unwrap(), b"two");
        let outgoing = super::super::mail::Outgoing {
            from_alias: None, message_id: None, to: vec!["a@example.com".into()],
            cc: vec![], bcc: vec![], subject: "Files".into(), body: "Body".into(), html: None,
            in_reply_to: None, references: vec![], attachments: first.draft.attachments.clone(),
        };
        let raw = super::super::mail::build_message(&account, "Me", &outgoing).unwrap().formatted();
        let again = parse(&raw).unwrap();
        assert_eq!(again.draft.attachments, first.draft.attachments);
        for (path, name) in again.draft.attachments.iter().zip(["first.txt", "second.txt"]) {
            assert_eq!(std::path::Path::new(path).file_name().unwrap(), name);
        }
        // A text file comes back with its own bytes, whatever its alphabet.
        let sheet = parse(b"From: me@example.com\r\nSubject: Files\r\nMIME-Version: 1.0\r\nContent-Type: multipart/mixed; boundary=b\r\n\r\n--b\r\nContent-Type: text/plain\r\n\r\nBody\r\n--b\r\nContent-Type: text/csv; name=conti.csv\r\nContent-Disposition: attachment; filename=conti.csv\r\nContent-Transfer-Encoding: quoted-printable\r\n\r\ncitt=E0\r\n--b--\r\n").unwrap();
        assert_eq!(std::fs::read(&sheet.draft.attachments[0]).unwrap(), b"citt\xE0");
        drop((first, again, sheet));
        std::fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn only_verified_secondary_senders_are_offered_for_import() {
        let aliases = super::accepted_aliases(&serde_json::json!({"sendAs": [
            {"sendAsEmail":"main@example.com","isPrimary":true,"verificationStatus":"accepted"},
            {"sendAsEmail":"wait@example.com","verificationStatus":"pending"},
            {"sendAsEmail":"help@example.com","displayName":"Help","verificationStatus":"accepted"}
        ]})).unwrap();
        assert_eq!(aliases.len(), 1);
        assert_eq!(aliases[0].email, "help@example.com");
        assert_eq!(aliases[0].name, "Help");
        assert!(super::accepted_aliases(&serde_json::json!({})).is_err());
    }

    #[test]
    fn cloud_preparation_errors_are_explicitly_safe_to_retry() {
        let account = crate::model::Account::default();
        let draft = crate::domain::outbox::RemoteDraft { id: String::new(), revision: String::new(), raw: String::new(), thread_id: None, attachment_lease: None, draft: crate::model::Draft::default() };
        let error = super::save(&super::GmailApi::default(), &account, &draft).unwrap_err();
        assert_eq!(error.code, "cloud_save_not_started");
        assert!(error.message.contains("Reconnect"));
    }
    #[test]
    fn base64url_roundtrip() {
        for length in 0..256 {
            let bytes: Vec<_> = (0..length).map(|x| x as u8).collect();
            let encoded = super::encode(&bytes);
            assert!(!encoded.contains('='));
            assert_eq!(super::decode(&encoded).unwrap(), bytes);
        }
    }
}
