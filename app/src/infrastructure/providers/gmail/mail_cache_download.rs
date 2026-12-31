use crate::infrastructure::providers::imap::{protocol, self as common, syntax, ResponseStream};
use super::mail;
use crate::domain::message::{self, Message};
#[cfg(test)]
use crate::domain::message::joined_words;
use super::mail::extension::GmailExtensions;
use crate::application::ports::{PolicySyncBatch, SyncBatch, SyncRequest};
use crate::domain::{emails::{Emails, Parts, SharedEmail, Which}, glance::mark, mail_identity::known as known_message};
use crate::model::{Account, Attachment, Email};
use std::{
    collections::{HashMap, HashSet},
    io::{Read, Write},
    path::Path,
    time::{Duration, Instant},
};

// Bound each background pass independently from the account's disk quota.
// Later passes reuse confirmed content and continue with the missing messages.
const OFFLINE_PASS_BYTES: u64 = 64 * 1024 * 1024;
/// Said only for an offline copy, which promises to have everything. Online, the next sync finds where a message went.
const MAILBOX_CHANGED: &str = "The mailbox changed during sync. Sync again to finish the offline copy.";

pub fn sync_account_policy(
    account: &Account,
    directory: &Path,
    request: &SyncRequest<'_>,
) -> Result<PolicySyncBatch, String> {
    let mut session = mail::connect_background(account)?;
    let extensions = session.extensions.clone();
    let gmail = session.capabilities().map_err(|e| e.to_string())?.has_str("X-GM-EXT-1");
    let result = fetch_policy_extended(&mut session, account, directory, request, gmail.then_some(&extensions as &dyn GmailExtensions), Some(&extensions));
    let _ = session.logout();
    result
}

#[cfg(feature = "test-support")]
pub fn metered_sync<T: Read + Write>(
    stream: T, budget: super::gmail_downloads::Budget, account: &Account, directory: &Path,
) -> Result<PolicySyncBatch, String> {
    let stream = super::gmail_downloads::Meter::new(stream, budget.clone());
    let mut session = mail::extension::Session::new(stream, account)?;
    session.extensions.budget = Some(std::sync::Arc::new(budget));
    let extensions = session.extensions.clone();
    let request = SyncRequest { max_bytes: None, known: &Default::default() };
    fetch_policy_extended(&mut session, account, directory, &request, None, Some(&extensions))
}

#[derive(Clone)]
struct Folder {
    remote: String,
    logical: String,
}

fn folder_plan<T: Read + Write>(
    session: &mut protocol::Session<T>,
    account: &Account,
) -> Result<(Vec<Folder>, Option<String>, Option<String>, Option<String>), String> {
    let mut folders = vec![Folder {
        remote: "INBOX".into(),
        logical: "Inbox".into(),
    }];
    let mut archive = None;
    let mut trash = None;
    let names = session
        .list(Some(""), Some("*"))
        .map_err(|e| e.to_string())?;
    let mut roles = HashSet::new();
    for name in names.iter() {
        for attr in name.attributes() {
            let protocol::types::NameAttribute::Custom(role) = attr else {
                continue;
            };
            let logical = match role.as_ref() {
                "\\All" => {
                    archive = Some(name.name().to_owned());
                    "Archive"
                }
                "\\Sent" => "Sent",
                "\\Trash" => {
                    trash = Some(name.name().to_owned());
                    "Trash"
                }
                "\\Junk" => "Spam",
                "\\Drafts" => "Drafts",
                _ => continue,
            };
            roles.insert(role.as_ref().to_owned());
            if account.storage_policy.keep_all_offline
                && !folders.iter().any(|folder| folder.remote == name.name())
            {
                folders.push(Folder {
                    remote: name.name().into(),
                    logical: logical.into(),
                });
            }
        }
    }
    // Keep Inbox/Sent membership when the same message also occurs in All Mail.
    folders.sort_by_key(|folder| folder.logical == "Archive");
    let missing: Vec<_> = ["\\All", "\\Sent", "\\Trash", "\\Junk", "\\Drafts"]
        .into_iter()
        .filter(|role| !roles.contains(*role))
        .collect();
    let notice = (account.storage_policy.keep_all_offline && !missing.is_empty()).then(|| format!(
        "Offline copy is partial: Gmail folders {} are not exposed over IMAP. Enable them in Gmail and sync again.",
        missing.join(", ")
    ));
    Ok((folders, archive, trash, notice))
}

fn on_this_computer(file: &Attachment) -> bool {
    file.path.as_ref().is_some_and(|path| {
        std::fs::metadata(path)
            .is_ok_and(|metadata| metadata.is_file() && metadata.len() == file.size)
    })
}

fn cached_content_ready(email: &Email) -> bool {
    !email.remote_only && email.attachments.iter().all(on_this_computer)
}

/// Whether the offline copy has nothing more to ask for. One made before the pages were kept is downloaded once more.
fn offline_copy_ready(email: &Email) -> bool {
    cached_content_ready(email) && email.page.as_ref().is_some_and(|page| page.path.is_none() || on_this_computer(page))
}

fn file_name(common: &syntax::BodyContentCommon<'_>) -> Option<String> {
    let disposition = common.disposition.as_ref().and_then(|d| d.params.as_deref());
    if common.ty.params.is_none() && disposition.is_none() {
        return None;
    }
    let content: Vec<_> = common.ty.params.iter().flatten()
        .map(|(key, value)| (key.as_ref(), value.as_ref())).collect();
    let disposition: Vec<_> = disposition.iter().flat_map(|params| params.iter())
        .map(|(key, value)| (key.as_ref(), value.as_ref())).collect();
    message::parameter_name(&content, &disposition)
}

/// Decode only the current message. A message/rfc822 leaf is one file even
/// when its own structure contains attachments with the same names.
pub fn listed_files(structure: &syntax::BodyStructure<'_>) -> Vec<message::FileInfo> {
    use syntax::{BodyStructure, ContentEncoding};
    let mut files = Vec::new();
    let mut pending = vec![(structure, Vec::new())];
    while let Some((node, mut section)) = pending.pop() {
        let (common, other) = match node {
            BodyStructure::Multipart { bodies, .. } => {
                for (i, body) in bodies.iter().enumerate().rev() {
                    let mut child = section.clone();
                    child.push(i as u32 + 1);
                    pending.push((body, child));
                }
                continue;
            }
            BodyStructure::Basic { common, other, .. }
            | BodyStructure::Text { common, other, .. }
            | BodyStructure::Message { common, other, .. } => (common, other),
        };
        let name = file_name(common);
        let mime = format!("{}/{}", common.ty.ty.to_ascii_lowercase(), common.ty.subtype.to_ascii_lowercase());
        let attached = common.disposition.as_ref().is_some_and(|d| d.ty.eq_ignore_ascii_case("attachment"));
        if !message::lists_file(&common.ty.ty, &common.ty.subtype, name.is_some(), attached) {
            continue;
        }
        if section.is_empty() {
            section.push(1);
        }
        let size = message::Size::from_wire(other.octets, matches!(other.transfer_encoding, ContentEncoding::Base64));
        let name = message::file_name(name.as_deref(), &mime);
        files.push(message::FileInfo::new(section, name, mime, other.id.as_deref(), size));
    }
    files
}

pub(super) fn attachment_metadata(
    structure: &syntax::BodyStructure<'_>,
    output: &mut Vec<crate::model::Attachment>,
) {
    for file in listed_files(structure) {
        output.push(file.attachment(output.len() as u64));
    }
}

fn same_location(left: &Email, right: &Email) -> bool {
    left.account_id == right.account_id
        && left.uid.is_some()
        && left.uid == right.uid
        && crate::domain::mail_identity::same_folder(
            left.remote_folder.as_deref().unwrap_or("INBOX"),
            right.remote_folder.as_deref().unwrap_or("INBOX"),
        )
        && left.from_addr == right.from_addr
        && left.subject == right.subject
        && left.date == right.date
}

fn confirmed_location(known: &Email, incoming: &Email) -> bool {
    if known.remote_content_hash.is_empty() || incoming.remote_uid_validity.is_none() {
        return false;
    }
    (same_location(known, incoming) && known.remote_uid_validity == incoming.remote_uid_validity)
        || known.remote_locations.iter().any(|location| {
            Some(location.uid) == incoming.uid
                && location.uid_validity == incoming.remote_uid_validity
                && crate::domain::mail_identity::same_folder(
                    &location.folder,
                    incoming.remote_folder.as_deref().unwrap_or("INBOX"),
                )
        })
}

fn add_location(target: &mut Email, source: &Email) {
    let Some(uid) = source.uid else { return };
    let folder = source.remote_folder.as_deref().unwrap_or("INBOX");
    if !target.remote_locations.iter().any(|location| {
        location.uid == uid
            && location.uid_validity == source.remote_uid_validity
            && crate::domain::mail_identity::same_folder(&location.folder, folder)
    }) {
        target.remote_locations.push(crate::model::RemoteLocation {
            folder: folder.into(),
            uid,
            uid_validity: source.remote_uid_validity,
        });
    }
    for location in &source.remote_locations {
        if !target.remote_locations.contains(location) {
            target.remote_locations.push(location.clone());
        }
    }
}

#[cfg(any(test, feature = "test-support"))]
pub fn fetch_policy<T: Read + Write>(
    session: &mut protocol::Session<T>,
    account: &Account,
    directory: &Path,
    request: &SyncRequest<'_>,
) -> Result<PolicySyncBatch, String> {
    fetch_policy_extended(session, account, directory, request, None, None)
}

fn fetch_policy_extended<T: Read + Write>(
    session: &mut protocol::Session<T>, account: &Account, directory: &Path,
    request: &SyncRequest<'_>, extensions: Option<&dyn GmailExtensions>, stream: Option<&dyn ResponseStream>,
) -> Result<PolicySyncBatch, String> {
    let offline = account.storage_policy.keep_all_offline;
    let (folders, archive_folder, trash_folder, mut notice) = folder_plan(session, account)?;
    let mut complete = offline && notice.is_none();
    let mut remaining = request.max_bytes.unwrap_or(u64::MAX);
    let mut pass_remaining = OFFLINE_PASS_BYTES;
    let mut output = Vec::new();
    let mut seen = HashSet::new();
    let mut inbox_membership = None;
    let progress = (|| -> Result<(), String> {
        for folder in folders {
            let mailbox = common::open(session, common::Mode::Read, &folder.remote).map_err(|e| e.to_string())?;
            if offline && mailbox.uid_validity.is_none() {
                complete = false;
                notice.get_or_insert_with(|| "Offline copy could not verify the mailbox identity. Sync again before relying on complete offline coverage.".into());
            }
            let mut ids: Vec<_> = mail::search_uids(session, "ALL")?.into_iter().collect();
            ids.sort_unstable_by_key(|uid| std::cmp::Reverse(*uid));
            if folder.logical == "Inbox" { inbox_membership = Some((mailbox.uid_validity, ids.iter().copied().collect::<HashSet<_>>())); }
            if !offline {
                ids.truncate(account.fetch_count.clamp(10, 500) as usize);
            }
            for batch in ids.chunks(100) {
                let set = batch
                    .iter()
                    .map(u32::to_string)
                    .collect::<Vec<_>>()
                    .join(",");
                let global_ids = extensions.map(|extension| extension.ids(&set)).transpose()?.unwrap_or_default();
                let metadata = mail::fetch_rows(session, stream, batch)?;
                // A flag that changes meanwhile comes as a row of its own, without headers, also for a message nobody asked for:
                // the rows kept are those asked for, each with its headers.
                let mut rows: Vec<_> = metadata.iter().flat_map(|rows| rows.iter()).filter(|row| row.uid.is_some_and(|uid| batch.contains(&uid))).collect();
                rows.sort_unstable_by_key(|row| (std::cmp::Reverse(row.uid), row.header().is_none()));
                rows.dedup_by_key(|row| row.uid);
                if extensions.is_some() && global_ids.is_empty() && !rows.is_empty() {
                    return Err("Gmail did not identify the messages of this folder; sync again".into());
                }
                if rows.len() != batch.len() {
                    complete = false;
                    if offline { notice.get_or_insert_with(|| MAILBOX_CHANGED.into()); }
                }
                'rows: for row in rows {
                    let Some((uid, header)) = row.uid.zip(row.header()) else {
                        complete = false;
                        notice.get_or_insert_with(|| "Gmail did not provide readable headers for some messages. Sync again to finish the offline copy.".into());
                        continue;
                    };
                    let mut email = mail::listing(header, account.id);
                    if !email.body.is_empty() {
                        notice.get_or_insert_with(|| email.body.clone());
                    }
                    email.remote_only = true;
                    email.uid = Some(uid);
                    email.remote_folder = Some(folder.remote.clone());
                    email.remote_uid_validity = mailbox.uid_validity;
                    email.remote_global_id = global_ids.get(&uid).copied();
                    if extensions.is_some() && email.remote_global_id.is_none() {
                        complete = false;
                        if offline { notice.get_or_insert_with(|| MAILBOX_CHANGED.into()); }
                        continue;
                    }
                    email.folder = folder.logical.clone();
                    match row.bodystructure() {
                        Some(structure) => attachment_metadata(structure, &mut email.attachments),
                        None => email.attachments_unknown = true,
                    }
                    if email.date_missing {
                        if let Some(date) = row.internal_date() {
                            email.date = date.timestamp();
                            email.date_missing = false;
                        }
                    }
                    // When Gmail received it, whatever its Date header says: whether it is new mail.
                    email.received_at = row.internal_date().map(|date| date.timestamp());
                    let key = format!(
                        "location:{}:{:?}:{uid}",
                        folder.remote, mailbox.uid_validity
                    );
                    if !seen.insert(key) {
                        continue;
                    }
                    let known = match known_message(request.known, account.id, &email) {
                        Some(id) => request.known.pick(&[id], Parts::Heads).map_err(|error| error.0)?.pop(),
                        None => None,
                    };
                    let ready = offline && known.as_deref().is_some_and(offline_copy_ready);
                    // Nothing to verify: only the page of its copy is missing, and it waits for room like a new message.
                    let page_alone = offline && !ready
                        && known.as_deref().is_some_and(|old| cached_content_ready(old) && confirmed_location(old, &email));
                    // Only an offline copy asks.
                    let possible_label_copy = offline && !page_alone && !email.message_id.is_empty() && {
                        let is_copy = |old: &Email| old.account_id == account.id
                            && old.message_id == email.message_id
                            && !old.remote_content_hash.is_empty();
                        let id = [crate::domain::conversation::normalize_id(&email.message_id).to_owned()].into();
                        output.iter().any(is_copy)
                            || !request.known.ids(Some(account.id), Which::Linked(&id), is_copy).map_err(|error| error.0)?.is_empty()
                    };
                    if let Some(old) = &known {
                        // The row keeps the content it has here, if any: only a download below replaces it.
                        // An online account may keep one until its own quota needs space.
                        // Files listed only now are new: the structure was missing when the row was written.
                        if !old.remote_only || !old.attachments.is_empty() {
                            email.attachments = old.attachments.clone();
                        }
                        email.remote_content_hash = old.remote_content_hash.clone();
                        email.remote_locations = old.remote_locations.clone();
                    }
                    let mut missing_content = offline
                        && !(ready && known.as_deref().is_some_and(|old| confirmed_location(old, &email)));
                    let new_metadata = if known.is_none() {
                        serde_json::to_vec_pretty(&email)
                            .map_err(|e| e.to_string())?
                            .len() as u64
                            + 64
                    } else {
                        0
                    };
                    if new_metadata > remaining {
                        complete = false;
                        notice.get_or_insert_with(|| "Offline copy is partial: the account's local storage limit has been reached.".into());
                        // A full account must not grow an unbounded metadata list while
                        // its protected contents already occupy all available space.
                        if offline && !possible_label_copy {
                            continue;
                        }
                    } else {
                        remaining = remaining.saturating_sub(new_metadata);
                    }
                    if missing_content {
                        let estimated = u64::from(row.size.unwrap_or(u32::MAX));
                        if (estimated <= remaining || possible_label_copy)
                            && estimated <= pass_remaining
                        {
                            // A label copy can be verified in RAM even when its bytes
                            // already fill the account quota; no second file is needed.
                            let reservation = crate::infrastructure::storage_fs::reserve(
                                directory,
                                if possible_label_copy { 0 } else { estimated },
                            ).and_then(|space| {
                                if let Some(stream) = stream {
                                    stream.reserve_body(estimated).map_err(|text| {
                                        pass_remaining = 0;
                                        notice = Some(text.clone());
                                        crate::application::AppError::external(text)
                                    })?;
                                }
                                Ok(space)
                            });
                            match reservation {
                                Err(error) => {
                                    notice.get_or_insert(error.message);
                                }
                                Ok(_reservation) => 'download: {
                                    let fetched = session
                                        .uid_fetch(uid.to_string(), "BODY.PEEK[]")
                                        .map_err(|e| e.to_string())?;
                                    let Some(raw) = fetched
                                        .iter()
                                        .filter(|message| message.uid == Some(uid))
                                        .find_map(|message| message.body())
                                    else {
                                        complete = false;
                                        notice.get_or_insert_with(|| MAILBOX_CHANGED.into());
                                        continue 'rows;
                                    };
                                    // Validate actual size before any managed file write.
                                    let Some(mut preview) = mail::parse_message_inner(raw, 0, account.id, None) else {
                                        // Keep this row and process the next UID even if the body is corrupt.
                                        pass_remaining = pass_remaining.saturating_sub(raw.len() as u64);
                                        email.body = "Gmail message could not be read".into();
                                        notice.get_or_insert_with(|| email.body.clone());
                                        break 'download;
                                    };
                                    use sha2::{Digest, Sha256};
                                    preview.remote_content_hash =
                                        format!("{:x}", Sha256::digest(raw));
                                    preview.uid = email.uid;
                                    preview.remote_folder = email.remote_folder.clone();
                                    preview.remote_uid_validity = email.remote_uid_validity;
                                    preview.remote_global_id = email.remote_global_id;
                                    preview.folder = email.folder.clone();
                                    if preview.date_missing {
                                        preview.date = email.date;
                                        preview.date_missing = email.date_missing;
                                    }
                                    if let Some(previous) = output.iter_mut().find(|old| {
                                        old.remote_content_hash == preview.remote_content_hash
                                            && crate::domain::mail_identity::same_message(
                                                old, &preview,
                                            )
                                    }) {
                                        add_location(previous, &preview);
                                        pass_remaining =
                                            pass_remaining.saturating_sub(raw.len() as u64);
                                        continue 'rows;
                                    }
                                    // Without room for a page, a copy that lacks only that is still one.
                                    let whole = if estimated <= remaining { offline_copy_ready } else { cached_content_ready };
                                    let verified_copy = request.known.select(
                                        Some(account.id), Which::Same(&preview), Parts::Whole,
                                        |old| old.remote_content_hash == preview.remote_content_hash && whole(old),
                                    ).map_err(|error| error.0)?;
                                    if let Some(previous) = verified_copy.first() {
                                        preview.body = previous.body.clone();
                                        preview.attachments = previous.attachments.clone();
                                        preview.page = previous.page.clone();
                                        preview.remote_locations =
                                            previous.remote_locations.clone();
                                        add_location(&mut preview, previous);
                                        email = preview;
                                        missing_content = false;
                                        pass_remaining =
                                            pass_remaining.saturating_sub(raw.len() as u64);
                                    } else {
                                        let serialized = serde_json::to_vec_pretty(&preview)
                                            .map_err(|e| e.to_string())?
                                            .len()
                                            as u64;
                                        let path_allowance =
                                            directory.to_string_lossy().len() as u64 + 160;
                                        let growth = preview.attachments.iter().fold(
                                            serialized + 64,
                                            |size, attachment| {
                                                size.saturating_add(attachment.size).saturating_add(
                                                    path_allowance
                                                        + attachment.name.len() as u64 * 6,
                                                )
                                            },
                                        );
                                        if growth <= remaining && raw.len() as u64 <= pass_remaining
                                        {
                                            let mut loaded =
                                                mail::parse_message(raw, 0, account.id, directory)
                                                    .ok_or("Gmail message could not be read")?;
                                            loaded.uid = email.uid;
                                            loaded.remote_folder = email.remote_folder.clone();
                                            loaded.remote_uid_validity = email.remote_uid_validity;
                                            loaded.remote_global_id = email.remote_global_id;
                                            loaded.remote_content_hash =
                                                preview.remote_content_hash;
                                            loaded.folder = email.folder.clone();
                                            if loaded.date_missing {
                                                loaded.date = email.date;
                                                loaded.date_missing = email.date_missing;
                                            }
                                            missing_content = !offline_copy_ready(&loaded);
                                            remaining = remaining.saturating_sub(growth);
                                            pass_remaining =
                                                pass_remaining.saturating_sub(raw.len() as u64);
                                            email = loaded;
                                        } else {
                                            pass_remaining =
                                                pass_remaining.saturating_sub(raw.len() as u64);
                                        }
                                    }
                                }
                            }
                        }
                        if missing_content {
                            complete = false;
                            notice.get_or_insert_with(|| if estimated > OFFLINE_PASS_BYTES {
                            "Offline copy is partial: a message exceeds the 64 MiB download safety limit. Its content remains available online.".into()
                        } else if estimated > remaining {
                            "Offline copy is partial: increase this account's storage limit to continue.".into()
                        } else {
                            "Offline copy is still being prepared. The next sync continues downloading missing content.".into()
                        });
                        }
                    }
                    email.read = row
                        .flags()
                        .iter()
                        .any(|flag| matches!(flag, protocol::types::Flag::Seen));
                    email.starred = row
                        .flags()
                        .iter()
                        .any(|flag| matches!(flag, protocol::types::Flag::Flagged));
                    email.replied = row
                        .flags()
                        .iter()
                        .any(|flag| matches!(flag, protocol::types::Flag::Answered));
                    if let Some(previous) = output
                        .iter_mut()
                        .find(|old| crate::domain::mail_identity::same_message(old, &email))
                    {
                        add_location(previous, &email);
                        continue;
                    }
                    output.push(email);
                }
            }
        }
        if let Some(extensions) = extensions {
            reconcile_known(session, extensions, account, request.known, inbox_membership.as_ref(), &mut output)?;
        }
        Ok(())
    })();
    if let Err(error) = progress {
        if output.is_empty() {
            return Err(error);
        }
        complete = false;
        notice = Some(format!(
            "Sync stopped before completion: {error}. Confirmed downloads are retained; sync again to continue."
        ));
    }
    Ok(PolicySyncBatch {
        batch: SyncBatch {
            emails: output,
            archive_folder,
            trash_folder,
        },
        offline_complete: complete,
        notice,
    })
}

/// Resolve only known records absent from the bounded response. Full INBOX
/// membership distinguishes an old message outside the window from a move.
fn reconcile_known<T: Read + Write>(
    session: &mut protocol::Session<T>, extensions: &dyn GmailExtensions,
    account: &Account, known: &Emails, inbox: Option<&(Option<u32>, HashSet<u32>)>,
    output: &mut Vec<Email>,
) -> Result<(), String> {
    let listed: HashSet<u64> = output.iter().filter_map(|incoming| incoming.remote_global_id).collect();
    let mut sent = Vec::new();
    // The messages to look for, by their Gmail identity, and the UIDs of the Inbox that a row has.
    let mut missing = Missing { known, ids: HashMap::new() };
    let mut placed: HashSet<u32> = HashSet::new();
    known.glances(Some(account.id), |old| {
        if old.has(mark::LOCAL_SENT) {
            sent.push(old.id);
        }
        let uid = old.uid.filter(|_| old.has(mark::IN_INBOX))
            .filter(|_| inbox.is_some_and(|(generation, _)| generation.is_some() && *generation == old.uid_validity));
        placed.extend(uid);
        let still_there = uid.is_some_and(|uid| inbox.is_some_and(|(_, ids)| ids.contains(&uid)));
        if let Some(global) = old.global_id.filter(|global| {
            !old.has(mark::LOCAL_SENT) && old.folder == "Inbox" && !still_there && !listed.contains(global)
        }) {
            missing.ids.insert(global, old.id);
        }
    }).map_err(|error| error.0)?;
    if sent.is_empty() && missing.ids.is_empty() { return Ok(()); }
    let mut all = account.clone();
    all.storage_policy.keep_all_offline = true;
    let (mut folders, _, _, _) = folder_plan(session, &all)?;
    folders.sort_by_key(|folder| match folder.logical.as_str() {
        "Inbox" => 0, "Trash" => 1, "Spam" => 2, "Sent" => 3, "Archive" => 5, _ => 4,
    });
    let complete_membership = ["Archive", "Trash", "Spam"].iter()
        .all(|role| folders.iter().any(|folder| folder.logical == *role));
    for old in known.pick(&sent, Parts::Whole).map_err(|error| error.0)? {
        let old: &Email = &old;
        let Some(folder) = folders.iter().find(|folder| folder.logical == "Sent") else { continue };
        let mailbox = common::open(session, common::Mode::Read, &folder.remote).map_err(|e| e.to_string())?;
        let quoted = mail::imap_quote(&format!("<{}>", old.message_id.trim_matches(['<', '>'])))?;
        let ids = mail::search_uids(session, format!("HEADER Message-ID {quoted}"))?;
        // Header equality is only a candidate lookup. Multiple physical
        // messages are ambiguous even if their contents happen to match.
        if ids.len() != 1 { continue; }
        let uid = *ids.iter().next().unwrap();
        let size = session.uid_fetch(uid.to_string(), "(UID RFC822.SIZE)").map_err(|e| e.to_string())?;
        let Some(size) = size.iter().find(|row| row.uid == Some(uid)).and_then(|row| row.size) else { continue };
        if u64::from(size) > OFFLINE_PASS_BYTES { continue; }
        extensions.reserve_body(u64::from(size))?;
        let fetched = session.uid_fetch(uid.to_string(), "(UID FLAGS BODY.PEEK[])").map_err(|e| e.to_string())?;
        let Some(row) = fetched.iter().find(|row| row.uid == Some(uid)) else { continue };
        let Some(raw) = row.body().filter(|raw| raw.len() as u64 <= OFFLINE_PASS_BYTES) else { continue };
        let Some(mut incoming) = verified_sent_echo(old, raw) else { continue };
        let Some(global) = extensions.ids(&uid.to_string())?.remove(&uid) else { continue };
        incoming.remote_global_id = Some(global);
        incoming.uid = Some(uid);
        incoming.remote_uid_validity = mailbox.uid_validity;
        incoming.remote_folder = Some(folder.remote.clone());
        incoming.folder = "Sent".into();
        incoming.local_sent = false;
        incoming.keep_parent_of(old);
        incoming.read = row.flags().iter().any(|f| matches!(f, protocol::types::Flag::Seen));
        incoming.starred = row.flags().iter().any(|f| matches!(f, protocol::types::Flag::Flagged));
        incoming.replied = row.flags().iter().any(|f| matches!(f, protocol::types::Flag::Answered));
        // Preserve the immutable local snapshot, avoiding a second disk copy.
        if cached_content_ready(old) {
            incoming.attachments = old.attachments.clone();
        } else {
            incoming.remote_only = true;
            incoming.body.clear();
        }
        if let Some(existing) = output.iter_mut().find(|item| item.remote_global_id == Some(global)) {
            *existing = incoming;
        } else { output.push(incoming); }
    }
    // What does not fit in the budget waits for the next sync: new mail is merged only after this pass.
    let deadline = Instant::now() + RECONCILE_BUDGET;
    let mut moved_again = false;
    // Most of them are still in the Inbox: the history lists them by their place in All Mail. The
    // Gmail identities of the Inbox UIDs no row has say so in a few answers, instead of three
    // requests per message, which kept a large mailbox busy for minutes at every sync.
    let mut inbox_checked = false;
    if let Some((Some(generation), ids)) = inbox.filter(|_| !missing.ids.is_empty()) {
        placed.extend(output.iter()
            .filter(|row| row.account_id == account.id && row.remote_uid_validity == Some(*generation)
                && row.remote_folder.as_deref().is_some_and(|folder| folder.eq_ignore_ascii_case("INBOX")))
            .filter_map(|row| row.uid));
        let mut unknown: Vec<u32> = ids.difference(&placed).copied().collect();
        unknown.sort_unstable_by_key(|uid| std::cmp::Reverse(*uid));
        inbox_checked = unknown.is_empty() || common::open(session, common::Mode::Read, "INBOX").map_err(|e| e.to_string())?.uid_validity == Some(*generation);
        if inbox_checked {
            for chunk in unknown.chunks(IDENTITY_UIDS) {
                if missing.ids.is_empty() { break; }
                if Instant::now() > deadline { return Ok(()); }
                let here = extensions.ids(&format!("{}:{}", chunk[chunk.len() - 1], chunk[0]))?;
                let found = here.into_iter().filter(|(uid, _)| ids.contains(uid)).collect();
                place(session, "INBOX", "Inbox", Some(*generation), found, &mut missing, output)?;
            }
        }
    }
    // The bin and spam again at the end: one that goes there from All Mail meanwhile would be found nowhere, and called deleted.
    let again = folders.iter().filter(|folder| matches!(folder.logical.as_str(), "Trash" | "Spam"));
    for folder in folders.iter().filter(|folder| !inbox_checked || folder.logical != "Inbox").chain(again) {
        if missing.ids.is_empty() { break; }
        let mailbox = common::open(session, common::Mode::Read, &folder.remote).map_err(|e| e.to_string())?;
        let mut globals: Vec<u64> = missing.ids.keys().copied().collect();
        globals.sort_unstable();
        for chunk in globals.chunks(IDENTITY_SEARCH) {
            if Instant::now() > deadline { return Ok(()); }
            let uids = mail::search_uids(session, any_identity(chunk))?;
            if uids.is_empty() { continue; }
            if uids.len() > chunk.len() { return Err("Provider returned ambiguous message locations".into()); }
            let found = match (chunk, uids.iter().next()) {
                ([global], Some(uid)) => HashMap::from([(*uid, *global)]),
                _ => extensions.ids(&uid_set(uids.iter().copied()))?,
            };
            moved_again |= found.len() < uids.len();
            place(session, &folder.remote, &folder.logical, mailbox.uid_validity, found, &mut missing, output)?;
        }
    }
    // One found and gone before it said which it was may be any of those still missing: none is called deleted this time.
    if complete_membership && !moved_again {
        let mut gone: Vec<u64> = missing.ids.into_values().collect();
        gone.sort_unstable();
        for old in known.pick(&gone, Parts::Heads).map_err(|error| error.0)? {
            let mut tombstone = listed_again(old);
            tombstone.folder = "Trash".into();
            tombstone.remote_deleted = true;
            tombstone.uid = None;
            tombstone.remote_folder = None;
            tombstone.remote_uid_validity = None;
            tombstone.remote_locations.clear();
            output.push(tombstone);
        }
    }
    Ok(())
}

/// How long one sync looks for messages that left the Inbox.
const RECONCILE_BUDGET: Duration = Duration::from_secs(5);
/// Inbox UIDs whose Gmail identity one request asks for.
const IDENTITY_UIDS: usize = 2000;
/// Gmail identities one search looks for: its command stays far below a server's line limit.
const IDENTITY_SEARCH: usize = 50;

fn uid_set(uids: impl Iterator<Item = u32>) -> String {
    uids.map(|uid| uid.to_string()).collect::<Vec<_>>().join(",")
}

/// The search for the messages with any of these Gmail identities.
fn any_identity(globals: &[u64]) -> String {
    let mut query = "OR ".repeat(globals.len().saturating_sub(1));
    query.push_str(&globals.iter().map(|global| format!("X-GM-MSGID {global}")).collect::<Vec<_>>().join(" "));
    query
}

/// The known messages that no listing has shown yet: their rows by Gmail identity.
struct Missing<'a> {
    known: &'a Emails,
    ids: HashMap<u64, u64>,
}

/// A known row as a listing gives it: without its content, so the merge leaves what the row has here.
fn listed_again(old: SharedEmail) -> Email {
    Email { remote_only: true, body: String::new(), ..old.into() }
}

/// Takes from `missing` the messages `found` (their Gmail identity by UID) in the folder examined, and
/// reports where they are and their flags. One that has moved again meanwhile waits for the next sync.
fn place<T: Read + Write>(
    session: &mut protocol::Session<T>, remote: &str, logical: &str, uid_validity: Option<u32>,
    found: HashMap<u32, u64>, missing: &mut Missing, output: &mut Vec<Email>,
) -> Result<(), String> {
    let mut found: Vec<(u32, u64)> = found.into_iter().filter(|(_, global)| missing.ids.contains_key(global)).collect();
    found.sort_unstable();
    for chunk in found.chunks(500) {
        let rows = session.uid_fetch(uid_set(chunk.iter().map(|(uid, _)| *uid)), "(UID FLAGS)").map_err(|e| e.to_string())?;
        let ids: Vec<u64> = chunk.iter().filter_map(|(_, global)| missing.ids.get(global).copied()).collect();
        let mut olds: HashMap<u64, SharedEmail> =
            missing.known.pick(&ids, Parts::Heads).map_err(|error| error.0)?.into_iter().map(|old| (old.id, old)).collect();
        for (uid, global) in chunk {
            // What stays in `missing` is taken for deleted.
            let Some(row) = rows.iter().find(|row| row.uid == Some(*uid)) else { missing.ids.remove(global); continue; };
            let Some(id) = missing.ids.remove(global) else { return Err("Provider returned ambiguous message locations".into()); };
            let Some(old) = olds.remove(&id) else { continue };
            let mut incoming = listed_again(old);
            incoming.folder = logical.into();
            incoming.uid = Some(*uid);
            incoming.remote_folder = Some(remote.into());
            incoming.remote_uid_validity = uid_validity;
            incoming.read = row.flags().iter().any(|f| matches!(f, protocol::types::Flag::Seen));
            incoming.starred = row.flags().iter().any(|f| matches!(f, protocol::types::Flag::Flagged));
            incoming.replied = row.flags().iter().any(|f| matches!(f, protocol::types::Flag::Answered));
            output.push(incoming);
        }
    }
    Ok(())
}

/// The copy of `old`, sent from here, that `raw` is at the provider: same Message-ID, sender, recipients, subject, text and files.
pub(super) fn verified_sent_echo(old: &Email, raw: &[u8]) -> Option<Email> {
    use sha2::{Digest, Sha256};
    if !old.local_sent { return None; }
    let mut incoming = crate::domain::mail_identity::sent_content(old, raw)?;
    if incoming.message_id.trim_matches(['<', '>']) != old.message_id.trim_matches(['<', '>']) { return None; }
    incoming.remote_content_hash = format!("{:x}", Sha256::digest(raw));
    Some(incoming)
}

/// Online-only reads stay in memory and never enlarge the offline cache.
pub fn download_body(account: &Account, email: &Email) -> Result<Email, String> {
    download_content(account, email, true)
}

/// The original bytes of one attachment of a message that is not downloaded,
/// with a single download. `email` locates the message and carries the
/// attachment list that `attachment_id` belongs to. Like `download_body`,
/// nothing is cached.
pub fn download_attachment(account: &Account, email: &Email, attachment_id: u64) -> Result<Vec<u8>, String> {
    let originals = mail::download_originals(account, std::slice::from_ref(email))?;
    let raw = originals
        .first()
        .filter(|raw| !raw.is_empty())
        .ok_or("Gmail did not return this message")?;
    attachment_from_original(raw, email, attachment_id)
}

/// Ids are given by `assign_attachment_ids` over the attachments in the order
/// the parser lists them, and `parse_downloaded_content` pairs each with the
/// part at the same position. The position of `attachment_id` therefore
/// selects its part; names and sizes never do, so same-named files stay apart.
pub(super) fn attachment_from_original(raw: &[u8], email: &Email, attachment_id: u64) -> Result<Vec<u8>, String> {
    let parsed = Message::parse(raw).ok_or("Gmail message could not be read")?;
    let mut loaded = parsed.email(email.id, email.account_id);
    crate::domain::mail_identity::assign_attachment_ids(email, &mut loaded.attachments);
    let index = loaded
        .attachments
        .iter()
        .position(|attachment| attachment.id == attachment_id)
        .ok_or("The attachment is no longer in this message")?;
    parsed.files().nth(index)
        .map(|part| part.bytes().into_owned())
        .ok_or_else(|| "The attachment is no longer in this message".into())
}

fn download_content(account: &Account, email: &Email, extract_attachments: bool) -> Result<Email, String> {
    let originals = mail::download_originals(account, std::slice::from_ref(email))?;
    let raw = originals
        .first()
        .ok_or("Gmail did not return this message")?;
    parse_downloaded_content(raw, email, extract_attachments)
}

pub(super) fn parse_downloaded_content(raw: &[u8], email: &Email, extract_attachments: bool) -> Result<Email, String> {
    let parsed = Message::parse(raw).ok_or("Gmail message could not be read")?;
    let mut loaded = parsed.email(email.id, email.account_id);
    use sha2::{Digest, Sha256};
    loaded.remote_content_hash = format!("{:x}", Sha256::digest(raw));
    crate::domain::mail_identity::assign_attachment_ids(email, &mut loaded.attachments);
    if extract_attachments {
        for (attachment, part) in loaded.attachments.iter_mut().zip(parsed.files()) {
            attachment.inline_text = crate::infrastructure::attach::bytes_to_text(&attachment.name, &part.text_bytes()).ok();
        }
    }
    Ok(loaded)
}

#[cfg(test)]
#[test]
fn message_preview_skips_attachment_extraction_but_preserves_names_sizes_and_ids() {
    let raw = b"From: test@example.com\r\nSubject: Invoice\r\nMIME-Version: 1.0\r\nContent-Type: multipart/mixed; boundary=parts\r\n\r\n--parts\r\nContent-Type: text/plain\r\n\r\nRead this message first.\r\n--parts\r\nContent-Type: text/plain\r\nContent-Disposition: attachment; filename=invoice.txt\r\n\r\nExtract this only on request.\r\n--parts--\r\n";
    let email = Email { id: 9, attachments: vec![crate::model::Attachment { id: 12345, name: "invoice.txt".into(), mime: "text/plain".into(), ..Default::default() }], ..Default::default() };
    let preview = parse_downloaded_content(raw, &email, false).unwrap();
    assert!(preview.body.contains("Read this message first."));
    assert_eq!(preview.attachments[0].id, 12345);
    assert_eq!(preview.attachments[0].name, "invoice.txt");
    assert!(preview.attachments[0].size > 0);
    assert!(preview.attachments[0].inline_text.is_none());
    let full = parse_downloaded_content(raw, &email, true).unwrap();
    assert_eq!(full.attachments[0].inline_text.as_deref(), Some("Extract this only on request."));
}

#[cfg(test)]
#[test]
fn an_online_attachment_is_the_part_its_id_names_even_when_names_repeat() {
    // Stored in a different order than the original lists them, with two
    // different files both called scan.txt: ids follow `assign_attachment_ids`.
    let raw = b"From: test@example.com\r\nSubject: Scans\r\nMIME-Version: 1.0\r\nContent-Type: multipart/mixed; boundary=parts\r\n\r\n--parts\r\nContent-Type: text/plain\r\n\r\nBody.\r\n--parts\r\nContent-Type: text/plain\r\nContent-Disposition: attachment; filename=scan.txt\r\n\r\nfirst\r\n--parts\r\nContent-Type: application/octet-stream\r\nContent-Disposition: attachment; filename=photo.jpg\r\nContent-Transfer-Encoding: base64\r\n\r\n/9j/2Q==\r\n--parts\r\nContent-Type: text/plain\r\nContent-Disposition: attachment; filename=scan.txt\r\n\r\nsecond\r\n--parts--\r\n";
    let stored = |id, name: &str, mime: &str| crate::model::Attachment { id, name: name.into(), mime: mime.into(), ..Default::default() };
    let email = Email {
        id: 9,
        attachments: vec![
            stored(30, "scan.txt", "text/plain"),
            stored(20, "photo.jpg", "application/octet-stream"),
            stored(10, "scan.txt", "text/plain"),
        ],
        ..Default::default()
    };
    assert_eq!(attachment_from_original(raw, &email, 30).unwrap(), b"first");
    assert_eq!(attachment_from_original(raw, &email, 10).unwrap(), b"second");
    assert_eq!(attachment_from_original(raw, &email, 20).unwrap(), [0xFF, 0xD8, 0xFF, 0xD9]);
    assert!(attachment_from_original(raw, &email, 99).is_err());
}

#[cfg(test)]
#[test]
fn an_online_text_file_keeps_its_bytes_and_is_read_with_its_accents() {
    let raw = b"From: ada@example.com\r\nSubject: Conti\r\nMIME-Version: 1.0\r\nContent-Type: multipart/mixed; boundary=b\r\n\r\n--b\r\nContent-Type: text/plain\r\n\r\nEcco.\r\n--b\r\nContent-Type: text/csv; name=conti.csv\r\nContent-Disposition: attachment; filename=conti.csv\r\nContent-Transfer-Encoding: quoted-printable\r\n\r\ncitt=E0;perch=E9\r\n--b--\r\n";
    let listed = crate::model::Attachment { id: 20, name: "conti.csv".into(), mime: "text/csv".into(), ..Default::default() };
    let email = Email { id: 9, attachments: vec![listed], ..Default::default() };
    assert_eq!(attachment_from_original(raw, &email, 20).unwrap(), b"citt\xE0;perch\xE9");
    assert_eq!(parse_downloaded_content(raw, &email, true).unwrap().attachments[0].inline_text.as_deref(), Some("città;perché"));
    // An alphabet only the message declares is still read.
    let raw = b"From: ada@example.com\r\nSubject: Nota\r\nMIME-Version: 1.0\r\nContent-Type: multipart/mixed; boundary=b\r\n\r\n--b\r\nContent-Type: text/plain\r\n\r\nEcco.\r\n--b\r\nContent-Type: text/plain; name=nota.txt; charset=koi8-r\r\nContent-Disposition: attachment; filename=nota.txt\r\n\r\n\xF0\xD2\xC9\xD7\xC5\xD4\r\n--b--\r\n";
    assert_eq!(parse_downloaded_content(raw, &email, true).unwrap().attachments[0].inline_text.as_deref(), Some("Привет"));
}

#[cfg(test)]
#[test]
fn an_online_attachment_is_found_by_the_ids_the_reader_listed_even_with_an_unnamed_part() {
    // The calendar part has no file name, so the server structure does not
    // list it and the stored ids skip it, while the parser counts it first.
    let raw = b"From: test@example.com\r\nSubject: Invitation\r\nMIME-Version: 1.0\r\nContent-Type: multipart/mixed; boundary=m\r\n\r\n--m\r\nContent-Type: multipart/alternative; boundary=a\r\n\r\n--a\r\nContent-Type: text/plain\r\n\r\nJoin us.\r\n--a\r\nContent-Type: text/calendar; method=REQUEST\r\n\r\nBEGIN:VCALENDAR\r\n--a--\r\n--m\r\nContent-Type: application/pdf\r\nContent-Disposition: attachment; filename=report.pdf\r\nContent-Transfer-Encoding: base64\r\n\r\nJVBERi0=\r\n--m--\r\n";
    let listed = |id, name: &str, mime: &str| crate::model::Attachment { id, name: name.into(), mime: mime.into(), ..Default::default() };
    // The list the reader showed after a server search: parser order, 9000 + index.
    let shown = Email {
        id: 9,
        attachments: vec![listed(9000, "attachment", "text/calendar"), listed(9001, "report.pdf", "application/pdf")],
        ..Default::default()
    };
    assert_eq!(attachment_from_original(raw, &shown, 9001).unwrap(), b"%PDF-");
    assert_eq!(attachment_from_original(raw, &shown, 9000).unwrap(), b"BEGIN:VCALENDAR");
}

#[cfg(test)]
#[test]
fn an_online_attachment_is_found_also_when_its_name_is_read_with_other_spaces() {
    let listed = |id, name: &str, mime: &str| crate::model::Attachment { id, name: name.into(), mime: mime.into(), ..Default::default() };
    // Two encoded words on one line: the server's list gives the name without the space between them, the whole message with it.
    let raw = b"From: test@example.com\r\nSubject: Report\r\nMIME-Version: 1.0\r\nContent-Type: multipart/mixed; boundary=parts\r\n\r\n--parts\r\nContent-Type: text/plain\r\n\r\nBody.\r\n--parts\r\nContent-Type: application/pdf\r\nContent-Disposition: attachment; filename=\"=?UTF-8?Q?Perch=C3=A9?= =?UTF-8?Q?_no=2Epdf?=\"\r\nContent-Transfer-Encoding: base64\r\n\r\nJVBERi0=\r\n--parts--\r\n";
    for name in ["Perché no.pdf", "Perché  no.pdf"] {
        let email = Email { id: 9, attachments: vec![listed(30, name, "application/pdf")], ..Default::default() };
        assert_eq!(attachment_from_original(raw, &email, 30).as_deref(), Ok(&b"%PDF-"[..]), "{name}");
    }
    // Two files whose names differ only in a space stay apart, in whatever order the row has them.
    let raw = b"From: test@example.com\r\nSubject: Scans\r\nMIME-Version: 1.0\r\nContent-Type: multipart/mixed; boundary=parts\r\n\r\n--parts\r\nContent-Type: text/plain\r\n\r\nBody.\r\n--parts\r\nContent-Type: text/plain\r\nContent-Disposition: attachment; filename=\"a b.txt\"\r\n\r\nfirst\r\n--parts\r\nContent-Type: text/plain\r\nContent-Disposition: attachment; filename=ab.txt\r\n\r\nsecond\r\n--parts--\r\n";
    let email = Email { id: 9, attachments: vec![listed(30, "ab.txt", "text/plain"), listed(20, "a b.txt", "text/plain")], ..Default::default() };
    assert_eq!(attachment_from_original(raw, &email, 20).unwrap(), b"first");
    assert_eq!(attachment_from_original(raw, &email, 30).unwrap(), b"second");
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::{
        io::Cursor,
        sync::{Arc, Mutex},
    };
    struct Wire {
        input: Cursor<Vec<u8>>,
        output: Arc<Mutex<Vec<u8>>>,
    }
    impl Read for Wire {
        fn read(&mut self, buf: &mut [u8]) -> std::io::Result<usize> {
            self.input.read(buf)
        }
    }
    impl Write for Wire {
        fn write(&mut self, buf: &[u8]) -> std::io::Result<usize> {
            self.output.lock().unwrap().extend_from_slice(buf);
            Ok(buf.len())
        }
        fn flush(&mut self) -> std::io::Result<()> {
            Ok(())
        }
    }

    fn policy_session(replies: String) -> (protocol::Session<Wire>, Arc<Mutex<Vec<u8>>>) {
        let output = Arc::new(Mutex::new(Vec::new()));
        let mut client = protocol::Client::new(Wire {
            input: Cursor::new(format!("* OK ready\r\na1 OK login\r\n{replies}").into_bytes()),
            output: output.clone(),
        });
        client.read_greeting().unwrap();
        let session = client
            .login("synthetic", "synthetic")
            .map_err(|e| e.0)
            .unwrap();
        (session, output)
    }

    struct NoExtensions;
    impl ResponseStream for NoExtensions {
    }
    impl GmailExtensions for NoExtensions {
        fn ids(&self, _: &str) -> Result<std::collections::HashMap<u32, u64>, String> { panic!("Membership searches already use the verified global ID") }
    }
    fn cached_inbox() -> Email {
        Email { id: 9, account_id: 3, folder: "Inbox".into(), remote_folder: Some("INBOX".into()), uid: Some(9), remote_uid_validity: Some(7), remote_global_id: Some(700), body: "cached body".into(), pinned: true, ..Default::default() }
    }
    fn roles() -> &'static str {
        "* LIST (\\All) \"/\" \"All\"\r\n* LIST (\\Trash) \"/\" \"Bin\"\r\n* LIST (\\Junk) \"/\" \"Junk\"\r\na2 OK listed\r\n"
    }
    fn absent_responses(start: usize, folders: usize) -> String {
        (0..folders).map(|n| format!("* 0 EXISTS\r\na{} OK examined\r\n* SEARCH\r\na{} OK searched\r\n", start + n*2, start + n*2 + 1)).collect()
    }
    #[test]
    fn authoritative_absence_retains_cache_tasks_as_local_trash() {
        let (mut session, _) = policy_session(format!("{}{}", roles(), absent_responses(3, 5)));
        let mut output = vec![];
        reconcile_known(&mut session, &NoExtensions, &Account { id: 3, ..Default::default() }, &vec![cached_inbox()].into(), Some(&(Some(7), HashSet::new())), &mut output).unwrap();
        assert_eq!(output.len(), 1);
        assert_eq!(output[0].folder, "Trash");
        assert!(output[0].remote_deleted && output[0].pinned);
        assert!(output[0].remote_only && output[0].body.is_empty(), "the row keeps the content it has here");
        assert!(output[0].uid.is_none() && output[0].remote_folder.is_none() && output[0].remote_locations.is_empty());
    }
    #[test]
    fn missing_hidden_roles_or_transient_errors_never_prove_deletion() {
        let (mut session, _) = policy_session(format!("* LIST (\\All) \"/\" \"All\"\r\na2 OK listed\r\n{}", absent_responses(3, 2)));
        let mut output = vec![];
        let account = Account { id: 3, ..Default::default() };
        reconcile_known(&mut session, &NoExtensions, &account, &vec![cached_inbox()].into(), None, &mut output).unwrap();
        assert!(output.is_empty());
        let (mut session, _) = policy_session(format!("{}* 0 EXISTS\r\na3 OK examined\r\na4 NO retry later\r\n", roles()));
        assert!(reconcile_known(&mut session, &NoExtensions, &account, &vec![cached_inbox()].into(), None, &mut output).is_err());
        assert!(output.is_empty());
    }
    #[test]
    fn old_inbox_outside_window_and_unverified_legacy_messages_are_left_intact() {
        let (mut session, commands) = policy_session(String::new());
        let mut legacy = cached_inbox();
        legacy.remote_global_id = None;
        let mut output = vec![];
        reconcile_known(&mut session, &NoExtensions, &Account { id: 3, ..Default::default() }, &vec![cached_inbox(), legacy].into(), Some(&(Some(7), HashSet::from([9]))), &mut output).unwrap();
        assert!(output.is_empty());
        assert!(!String::from_utf8(commands.lock().unwrap().clone()).unwrap().contains("LIST"));
    }
    /// Gmail identities by UID, the answers a real `Extensions` reads beside imap.
    struct Identities(HashMap<u32, u64>, Mutex<Vec<String>>);
    impl ResponseStream for Identities {
    }
    impl GmailExtensions for Identities {
        fn ids(&self, sequence: &str) -> Result<HashMap<u32, u64>, String> {
            self.1.lock().unwrap().push(sequence.into());
            let ranges: Vec<(u32, u32)> = sequence.split(',').map(|range| {
                let (first, last) = range.split_once(':').unwrap_or((range, range));
                (first.parse().unwrap(), last.parse().unwrap())
            }).collect();
            Ok(self.0.iter().filter(|(uid, _)| ranges.iter().any(|(first, last)| (first..=last).contains(uid))).map(|(uid, global)| (*uid, *global)).collect())
        }
    }
    /// Rows as the history stores them: in the Inbox, known by their place in All Mail.
    fn from_history(count: u64) -> Vec<Email> {
        (1..=count).map(|n| Email { id: n, remote_folder: Some("All".into()), uid: Some(5000 + n as u32), remote_uid_validity: Some(3), remote_global_id: Some(10_000 + n), ..cached_inbox() }).collect()
    }
    #[test]
    fn old_inbox_messages_from_the_history_are_verified_together() {
        let rows: String = (1..=300).map(|n| format!("* {n} FETCH (UID {n} FLAGS ({}))\r\n", if n == 300 { "\\Seen" } else { "" })).collect();
        let (mut session, commands) = policy_session(format!("{}* OK [UIDVALIDITY 7] stable\r\na3 OK examined\r\n{rows}a4 OK fetched\r\n", roles()));
        let identities = Identities((1..=300).map(|n| (n, 10_000 + u64::from(n))).collect(), Mutex::default());
        let known = from_history(300).into();
        let mut output = vec![];
        reconcile_known(&mut session, &identities, &Account { id: 3, ..Default::default() }, &known, Some(&(Some(7), (1..=300).collect())), &mut output).unwrap();
        assert_eq!(output.len(), 300);
        assert!(output.iter().all(|row| row.folder == "Inbox" && row.remote_folder.as_deref() == Some("INBOX") && row.remote_uid_validity == Some(7) && !row.remote_deleted));
        assert!(output.iter().all(|row| u64::from(row.uid.unwrap()) == row.id && row.read == (row.id == 300)));
        assert_eq!(*identities.1.lock().unwrap(), ["1:300"]);
        // Sign-in, LIST, EXAMINE and one FETCH: three requests per message took minutes on a large mailbox.
        assert_eq!(String::from_utf8(commands.lock().unwrap().clone()).unwrap().lines().count(), 4);
        // Now that their place in the Inbox is known, the next sync asks nothing.
        let (mut session, commands) = policy_session(String::new());
        let mut again = vec![];
        reconcile_known(&mut session, &identities, &Account { id: 3, ..Default::default() }, &output.clone().into(), Some(&(Some(7), (1..=300).collect())), &mut again).unwrap();
        assert!(again.is_empty() && !String::from_utf8(commands.lock().unwrap().clone()).unwrap().contains("LIST"));
    }
    #[test]
    fn messages_that_left_the_inbox_are_looked_up_together() {
        // Three rows, none still in the Inbox: one in the bin, one archived, one deleted for good.
        let (mut session, commands) = policy_session(format!(
            "{}* OK [UIDVALIDITY 8] stable\r\na3 OK examined\r\n* SEARCH 41\r\na4 OK searched\r\n* 1 FETCH (UID 41 FLAGS ())\r\na5 OK fetched\r\n\
             * 0 EXISTS\r\na6 OK examined\r\n* SEARCH\r\na7 OK searched\r\n\
             * OK [UIDVALIDITY 12] stable\r\na8 OK examined\r\n* SEARCH 90\r\na9 OK searched\r\n* 1 FETCH (UID 90 FLAGS (\\Seen))\r\na10 OK fetched\r\n{}", roles(), absent_responses(11, 2)));
        let identities = Identities(HashMap::from([(41, 10_001), (90, 10_002)]), Mutex::default());
        let mut output = vec![];
        reconcile_known(&mut session, &identities, &Account { id: 3, ..Default::default() }, &from_history(3).into(), Some(&(Some(7), HashSet::new())), &mut output).unwrap();
        output.sort_by_key(|row| row.id);
        let places: Vec<_> = output.iter().map(|row| (row.id, row.folder.as_str(), row.uid, row.remote_deleted)).collect();
        assert_eq!(places, [(1, "Trash", Some(41), false), (2, "Archive", Some(90), false), (3, "Trash", None, true)]);
        let sent = String::from_utf8(commands.lock().unwrap().clone()).unwrap();
        assert!(sent.contains("UID SEARCH OR OR X-GM-MSGID 10001 X-GM-MSGID 10002 X-GM-MSGID 10003\r\n"), "{sent}");
        assert!(!sent.contains("INBOX"), "its whole membership is already known: {sent}");
    }
    #[test]
    fn missing_inbox_global_identity_is_found_in_archive() {
        let (mut session, _) = policy_session(format!("{}{}* OK [UIDVALIDITY 12] stable\r\na9 OK examined\r\n* SEARCH 90\r\na10 OK searched\r\n* 1 FETCH (UID 90 FLAGS (\\Seen))\r\na11 OK fetched\r\n", roles(), absent_responses(3, 3)));
        let mut output = vec![];
        reconcile_known(&mut session, &NoExtensions, &Account { id: 3, ..Default::default() }, &vec![cached_inbox()].into(), None, &mut output).unwrap();
        assert_eq!(output[0].folder, "Archive");
        assert_eq!(output[0].uid, Some(90));
        assert_eq!(output[0].remote_uid_validity, Some(12));
        assert!(output[0].pinned && output[0].read);
        assert!(!output[0].remote_deleted);
    }
    #[test]
    fn a_message_binned_while_it_is_looked_for_is_in_the_bin_and_not_deleted() {
        // In All Mail while the bin is searched, in the bin while All Mail is.
        let (mut session, _) = policy_session(format!(
            "{}{}* OK [UIDVALIDITY 8] stable\r\na9 OK examined\r\n* SEARCH 41\r\na10 OK searched\r\n* 1 FETCH (UID 41 FLAGS ())\r\na11 OK fetched\r\n", roles(), absent_responses(3, 3)));
        let mut output = vec![];
        reconcile_known(&mut session, &NoExtensions, &Account { id: 3, ..Default::default() }, &from_history(1).into(), Some(&(Some(7), HashSet::new())), &mut output).unwrap();
        assert_eq!(output.iter().map(|row| (row.folder.as_str(), row.uid, row.remote_deleted)).collect::<Vec<_>>(), [("Trash", Some(41), false)]);
    }
    #[test]
    fn a_message_that_moves_again_while_it_is_looked_for_is_neither_an_error_nor_deleted() {
        // Found in the bin by the search, no longer there when its flags are asked for.
        let (mut session, _) = policy_session(format!("{}* OK [UIDVALIDITY 8] stable\r\na3 OK examined\r\n* SEARCH 41\r\na4 OK searched\r\na5 OK fetched\r\n", roles()));
        let mut output = vec![];
        reconcile_known(&mut session, &NoExtensions, &Account { id: 3, ..Default::default() }, &from_history(1).into(), Some(&(Some(7), HashSet::new())), &mut output).unwrap();
        assert!(output.is_empty(), "it stays as it was until the next sync: {output:?}");
        // Of two found together, one leaves before its identity is asked for.
        let (mut session, _) = policy_session(format!(
            "{}* OK [UIDVALIDITY 8] stable\r\na3 OK examined\r\n* SEARCH 41 42\r\na4 OK searched\r\n* 1 FETCH (UID 41 FLAGS ())\r\na5 OK fetched\r\n{}", roles(), absent_responses(6, 4)));
        let one = Identities(HashMap::from([(41, 10_001)]), Mutex::default());
        reconcile_known(&mut session, &one, &Account { id: 3, ..Default::default() }, &from_history(2).into(), Some(&(Some(7), HashSet::new())), &mut output).unwrap();
        assert_eq!(output.iter().map(|row| (row.id, row.folder.as_str(), row.remote_deleted)).collect::<Vec<_>>(), [(1, "Trash", false)]);
    }
    const ONE_ROW: &str = "From: sender@example.com\r\nSubject: Online\r\nMessage-ID: <online@example.com>\r\nDate: Sun, 01 Nov 2026 10:00:00 +0000\r\n\r\n";
    const EVERY_FOLDER: &str = "* LIST (\\All) \"/\" \"All\"\r\n* LIST (\\Sent) \"/\" \"Sent\"\r\n* LIST (\\Trash) \"/\" \"Bin\"\r\n* LIST (\\Junk) \"/\" \"Junk\"\r\n* LIST (\\Drafts) \"/\" \"Drafts\"\r\na2 OK listed\r\n";
    /// Two messages in the inbox, and the answer that carries the headers of `uids` alone.
    fn inbox_of_two(list: &str, uids: &[u32]) -> String {
        let rows: String = uids.iter().map(|uid| format!("* 1 FETCH (UID {uid} FLAGS () RFC822.SIZE 200 BODY[HEADER] {{{}}}\r\n{ONE_ROW})\r\n", ONE_ROW.len())).collect();
        format!("{list}* OK [UIDVALIDITY 7] stable\r\n* 2 EXISTS\r\na3 OK examined\r\n* SEARCH 8 9\r\na4 OK searched\r\n{rows}a5 OK fetched\r\n")
    }
    fn sync_two(offline: bool, max_bytes: u64, replies: String, identities: &Identities) -> Result<PolicySyncBatch, String> {
        let (mut session, _) = policy_session(replies);
        let mut account = Account { id: 3, ..Default::default() };
        account.storage_policy.keep_all_offline = offline;
        fetch_policy_extended(&mut session, &account, &std::env::temp_dir(), &SyncRequest { max_bytes: Some(max_bytes), known: &Default::default() }, Some(identities), None)
    }
    fn both() -> Identities {
        Identities(HashMap::from([(8, 10_008), (9, 10_009)]), Mutex::default())
    }
    #[test]
    fn a_message_that_leaves_during_the_sync_is_no_trouble_for_an_online_account() {
        let result = sync_two(false, 100_000, inbox_of_two("a2 OK listed\r\n", &[9]), &both()).unwrap();
        assert_eq!(result.batch.emails.iter().map(|row| row.uid).collect::<Vec<_>>(), [Some(9)]);
        assert_eq!(result.notice, None);
    }
    #[test]
    fn a_flag_that_changes_during_the_sync_is_no_trouble() {
        // The server says it in the middle of another answer, with the UID or without, and for a message that is not being read too.
        for news in ["* 2 FETCH (FLAGS (\\Seen))\r\n", "* 2 FETCH (UID 9 FLAGS (\\Seen))\r\n", "* 1 FETCH (UID 7 FLAGS (\\Seen))\r\n"] {
            let replies = inbox_of_two("a2 OK listed\r\n", &[8, 9]).replace("a4 OK searched\r\n", &format!("a4 OK searched\r\n{news}"));
            let result = sync_two(false, 100_000, replies, &both()).unwrap();
            assert_eq!(result.batch.emails.iter().map(|row| row.uid).collect::<Vec<_>>(), [Some(9), Some(8)], "{news}");
            assert_eq!(result.notice, None, "{news}");
        }
    }
    #[test]
    fn a_flag_that_changes_during_a_search_is_no_trouble() {
        // The unsolicited flag is consumed during SEARCH. The next command fetches the rows.
        let replies = inbox_of_two("a2 OK listed\r\n", &[8, 9]).replace("a4 OK searched\r\n",
            "* 2 FETCH (UID 9 FLAGS (\\Seen))\r\na4 OK searched\r\n");
        let result = sync_two(false, 100_000, replies, &both()).unwrap();
        assert_eq!(result.batch.emails.iter().map(|row| row.uid).collect::<Vec<_>>(), [Some(9), Some(8)]);
        assert_eq!(result.notice, None);
    }
    #[test]
    fn a_message_that_leaves_during_the_sync_leaves_the_offline_copy_unfinished() {
        let result = sync_two(true, 0, inbox_of_two(EVERY_FOLDER, &[9]) + &absent_responses(6, 5), &both()).unwrap();
        assert_eq!(result.notice.as_deref(), Some("The mailbox changed during sync. Sync again to finish the offline copy."));
        assert!(!result.offline_complete);
    }
    #[test]
    fn a_message_that_leaves_before_its_content_comes_does_not_stop_the_offline_copy() {
        let whole = format!("{ONE_ROW}Hello\r\n");
        let contents = format!("a6 OK fetched\r\n* 1 FETCH (UID 8 BODY[] {{{}}}\r\n{whole})\r\na7 OK fetched\r\n", whole.len());
        let result = sync_two(true, 100_000, inbox_of_two(EVERY_FOLDER, &[8, 9]) + &contents + &absent_responses(8, 5), &both()).unwrap();
        assert_eq!(result.batch.emails.iter().map(|row| (row.uid, row.body.trim())).collect::<Vec<_>>(), [(Some(8), "Hello")]);
        assert_eq!(result.notice.as_deref(), Some("The mailbox changed during sync. Sync again to finish the offline copy."));
        assert!(!result.offline_complete);
    }
    #[test]
    fn a_row_without_its_gmail_identity_waits_for_the_next_sync_and_the_others_are_kept() {
        let one = Identities(HashMap::from([(8, 10_008)]), Mutex::default());
        let result = sync_two(false, 100_000, inbox_of_two("a2 OK listed\r\n", &[8, 9]), &one).unwrap();
        assert_eq!(result.batch.emails.iter().map(|row| (row.uid, row.remote_global_id)).collect::<Vec<_>>(), [(Some(8), Some(10_008))]);
        assert_eq!(result.notice, None);
    }
    #[test]
    fn no_identity_at_all_is_a_failure_that_is_said() {
        let none = Identities(HashMap::new(), Mutex::default());
        assert_eq!(sync_two(false, 100_000, inbox_of_two("a2 OK listed\r\n", &[8, 9]), &none).err().as_deref(), Some("Gmail did not identify the messages of this folder; sync again"));
    }
    #[test]
    fn sent_echo_requires_full_payload_not_just_matching_headers() {
        use sha2::{Digest, Sha256};
        let mut sent = Email {
            account_id: 3, local_sent: true, message_id: "<qamille-opaque@qamille.local>".into(),
            from_addr: "sender@example.com".into(), to: vec!["Recipient Name <receiver@EXAMPLE.COM>".into()], cc: vec!["Copy Name <copy@EXAMPLE.COM>".into()], subject: "Invoice".into(), body: "Hello".into(),
            date: 2_000_000_000, attachments: vec![crate::model::Attachment { name: "invoice.txt".into(), mime: "application/octet-stream".into(), ..Default::default() }], ..Default::default()
        };
        sent.outgoing_fingerprint = crate::domain::mail_identity::outgoing_fingerprint(&sent, &[("invoice.txt".into(), format!("{:x}", Sha256::digest(b"invoice")))]);
        let raw = crate::domain::mail_export::eml(&sent, vec![b"invoice".to_vec()]).unwrap();
        let verified = verified_sent_echo(&sent, &raw).unwrap();
        assert!(crate::domain::mail_identity::same_message(&sent, &verified));
        let impostor = crate::domain::mail_export::eml(&sent, vec![b"changed".to_vec()]).unwrap();
        assert!(verified_sent_echo(&sent, &impostor).is_none());
        let mut legacy = sent.clone();
        legacy.local_sent = false;
        assert!(verified_sent_echo(&legacy, &raw).is_none());
    }

    #[test]
    fn normal_policy_sync_requests_headers_without_body_download_or_disk_files() {
        let header = "From: sender@example.com\r\nSubject: Online\r\nMessage-ID: <online@example.com>\r\nDate: Sun, 01 Nov 2026 10:00:00 +0000\r\n\r\n";
        let (mut session, commands) = policy_session(format!(
            "a2 OK listed\r\n* 1 EXISTS\r\na3 OK examined\r\n* SEARCH 9\r\na4 OK searched\r\n* 1 FETCH (UID 9 FLAGS (\\Seen) RFC822.SIZE 20000000 BODY[HEADER] {{{}}}\r\n{header})\r\na5 OK fetched\r\n",
            header.len()
        ));
        let account = Account {
            id: 3,
            ..Default::default()
        };
        let result = fetch_policy(
            &mut session,
            &account,
            &std::env::temp_dir(),
            &SyncRequest {
                max_bytes: Some(100_000),
                known: &Default::default(),
            },
        )
        .unwrap();
        assert_eq!(result.batch.emails.len(), 1);
        assert!(result.batch.emails[0].remote_only);
        assert!(result.batch.emails[0].body.is_empty());
        assert!(result.batch.emails[0].read);
        assert!(!result.offline_complete);
        assert!(result.notice.is_none());
        let wire = String::from_utf8(commands.lock().unwrap().clone()).unwrap();
        assert!(wire.contains("EXAMINE \"INBOX\""));
        assert!(wire.contains("BODY.PEEK[HEADER]"));
        assert!(!wire.contains("BODY.PEEK[]"));
    }

    #[test]
    fn row_without_headers_is_skipped_and_marks_sync_incomplete() {
        let header = "From: sender@example.com\r\nSubject: Online\r\nMessage-ID: <online@example.com>\r\nDate: Sun, 01 Nov 2026 10:00:00 +0000\r\n\r\n";
        let (mut session, _) = policy_session(format!(
            "a2 OK listed\r\n* 2 EXISTS\r\na3 OK examined\r\n* SEARCH 8 9\r\na4 OK searched\r\n* 1 FETCH (UID 8 FLAGS (\\Seen))\r\n* 2 FETCH (UID 9 FLAGS (\\Seen) RFC822.SIZE 200 BODY[HEADER] {{{}}}\r\n{header})\r\na5 OK fetched\r\n",
            header.len()
        ));
        let account = Account { id: 3, ..Default::default() };
        let result = fetch_policy(
            &mut session, &account, &std::env::temp_dir(),
            &SyncRequest { max_bytes: Some(100_000), known: &Default::default() },
        ).unwrap();
        assert_eq!(result.batch.emails.len(), 1);
        assert_eq!(result.batch.emails[0].uid, Some(9));
        assert!(!result.offline_complete);
        assert!(result.notice.unwrap().contains("readable headers"));
    }

    #[test]
    fn gmail_policy_headers_capture_global_identity_through_real_session_transport() {
        let header = "From: sender@example.com\r\nSubject: Online\r\nMessage-ID: <online@example.com>\r\nDate: Sun, 01 Nov 2026 10:00:00 +0000\r\n\r\n";
        let script = format!("* OK ready\r\na1 OK login\r\na2 OK listed\r\n* OK [UIDVALIDITY 7] stable\r\n* 1 EXISTS\r\na3 OK examined\r\n* SEARCH 9\r\na4 OK searched\r\n* 1 FETCH (UID 9 X-GM-MSGID 700)\r\nimapx1 OK fetched\r\n* 1 FETCH (UID 9 FLAGS (\\Seen) RFC822.SIZE 200 BODY[HEADER] {{{}}}\r\n{header})\r\na5 OK fetched\r\na6 OK noop\r\n", header.len());
        let output = Arc::new(Mutex::new(Vec::new()));
        let account = Account { id: 3, ..Default::default() };
        let mut session = mail::extension::Session::new(Wire { input: Cursor::new(script.into_bytes()), output }, &account).unwrap();
        let extensions = session.extensions.clone();
        let result = fetch_policy_extended(&mut session, &account, &std::env::temp_dir(), &SyncRequest { max_bytes: Some(100_000), known: &Default::default() }, Some(&extensions), Some(&extensions)).unwrap();
        assert_eq!(result.batch.emails[0].remote_global_id, Some(700));
        assert!(result.batch.emails[0].remote_only);
        session.noop().unwrap();
    }

    #[test]
    fn full_offline_folder_discovery_is_localized_and_all_mail_is_last() {
        let (mut session, _) = policy_session(
            "* LIST (\\All) \"/\" \"Posta/Tutti\"\r\n* LIST (\\Sent) \"/\" \"Posta/Inviati\"\r\n* LIST (\\Trash) \"/\" \"Posta/Cestino\"\r\n* LIST (\\Junk) \"/\" \"Posta/Spam\"\r\n* LIST (\\Drafts) \"/\" \"Posta/Bozze\"\r\na2 OK listed\r\n".into()
        );
        let mut account = Account::default();
        account.storage_policy.keep_all_offline = true;
        let (folders, archive, trash, notice) = folder_plan(&mut session, &account).unwrap();
        assert_eq!(folders.len(), 6);
        assert_eq!(folders.last().unwrap().logical, "Archive");
        assert_eq!(archive.as_deref(), Some("Posta/Tutti"));
        assert_eq!(trash.as_deref(), Some("Posta/Cestino"));
        assert!(notice.is_none());
    }

    #[test]
    fn absent_folders_never_claim_complete_offline_coverage() {
        let (mut session, _) =
            policy_session("* LIST (\\All) \"/\" \"All Mail\"\r\na2 OK listed\r\n".into());
        let mut account = Account::default();
        account.storage_policy.keep_all_offline = true;
        let (_, _, _, notice) = folder_plan(&mut session, &account).unwrap();
        assert!(notice.unwrap().contains("partial"));
    }

    /// A PDF as the server describes it: how it travels, and how many bytes that takes.
    fn listed_pdf(transfer_encoding: syntax::ContentEncoding<'static>, octets: u32) -> syntax::BodyStructure<'static> {
        use syntax::{
            BodyContentCommon, BodyContentSinglePart, BodyStructure, ContentDisposition, ContentType,
        };
        BodyStructure::Basic {
            common: BodyContentCommon {
                ty: ContentType {
                    ty: "APPLICATION".into(),
                    subtype: "PDF".into(),
                    params: None,
                },
                disposition: Some(ContentDisposition {
                    ty: "ATTACHMENT".into(),
                    params: Some(vec![("FILENAME".into(), "report.pdf".into())]),
                }),
                language: None,
                location: None,
            },
            other: BodyContentSinglePart {
                id: None,
                md5: None,
                description: None,
                transfer_encoding,
                octets,
            },
            extension: None,
        }
    }

    #[test]
    fn the_size_of_a_listed_file_is_the_files_own() {
        use syntax::ContentEncoding;
        // The server counts a part as it travels: in base64 a file of 10 MB is 14 348 936 bytes.
        for (encoding, octets, size) in [
            (ContentEncoding::Base64, 14_348_936, 10_485_760),
            (ContentEncoding::Base64, 0, 0),
            (ContentEncoding::Base64, 2, 0),
            (ContentEncoding::SevenBit, 1_000, 1_000),
            (ContentEncoding::QuotedPrintable, 1_000, 1_000),
        ] {
            let mut listed = Vec::new();
            attachment_metadata(&listed_pdf(encoding, octets), &mut listed);
            assert_eq!(listed[0].size, size);
        }
    }

    #[test]
    fn attachment_descriptors_do_not_require_content_or_local_files() {
        use syntax::{BodyContentCommon, ContentDisposition, ContentEncoding, ContentType};
        let mut attachments = Vec::new();
        attachment_metadata(&listed_pdf(ContentEncoding::Base64, 20_000_000), &mut attachments);
        assert_eq!(attachments.len(), 1);
        assert_eq!(attachments[0].name, "report.pdf");
        assert_eq!(attachments[0].mime, "application/pdf");
        assert!(attachments[0].path.is_none() && attachments[0].inline_text.is_none());

        // The name comes as the message wrote it, in each of the forms mail programs use.
        for parameters in [
            vec![("FILENAME", "=?UTF-8?Q?Perch=C3=A9_no.pdf?=")],
            vec![("FILENAME", "=?UTF-8?B?UGVyY2jDqSBuby5wZGY=?=")],
            vec![("FILENAME*", "UTF-8''Perch%C3%A9%20no.pdf")],
            vec![("FILENAME*0*", "UTF-8''Perch%C3%A9"), ("FILENAME*1*", "%20no.pdf")],
            vec![("FILENAME", "=?UTF-8?Q?Perch=C3=A9?= =?UTF-8?Q?_no=2Epdf?=")],
            vec![("FILENAME", "=?UTF-8?Q?Perch=C3=A9?=\r\n =?UTF-8?B?IG5vLnBkZg==?=")],
        ] {
            let common = BodyContentCommon {
                ty: ContentType { ty: "APPLICATION".into(), subtype: "PDF".into(), params: None },
                disposition: Some(ContentDisposition { ty: "ATTACHMENT".into(), params: Some(parameters.iter().map(|&(key, value)| (key.into(), value.into())).collect()) }),
                language: None,
                location: None,
            };
            assert_eq!(file_name(&common).as_deref(), Some("Perché no.pdf"), "{parameters:?}");
        }
        // The spaces the sender did write stay.
        assert_eq!(joined_words("due  spazi, =?UTF-8?Q?citt=C3=A0?= e altro"), "due  spazi, =?UTF-8?Q?citt=C3=A0?= e altro");
    }

    #[test]
    fn exhausted_account_allowance_does_not_request_an_offline_body() {
        let header = "From: sender@example.com\r\nSubject: Too large\r\nMessage-ID: <large@example.com>\r\nDate: Sun, 01 Nov 2026 10:00:00 +0000\r\n\r\n";
        // One downloaded before the pages were kept: it is all here but its page.
        let without_page = Email {
            id: 1, uid: Some(9), remote_folder: Some("INBOX".into()), remote_uid_validity: Some(7), remote_content_hash: "hash".into(),
            ..mail::listing(header.as_bytes(), 3)
        };
        for known in [Emails::default(), vec![without_page].into()] {
            let (mut session, commands) = policy_session(format!(
                "a2 OK listed\r\n* OK [UIDVALIDITY 7] stable\r\n* 1 EXISTS\r\na3 OK examined\r\n* SEARCH 9\r\na4 OK searched\r\n* 1 FETCH (UID 9 FLAGS () RFC822.SIZE 20000000 BODY[HEADER] {{{}}}\r\n{header})\r\na5 OK fetched\r\n",
                header.len()
            ));
            let mut account = Account {
                id: 3,
                ..Default::default()
            };
            account.storage_policy.keep_all_offline = true;
            let result = fetch_policy(
                &mut session,
                &account,
                &std::env::temp_dir(),
                &SyncRequest {
                    max_bytes: Some(10_000),
                    known: &known,
                },
            )
            .unwrap();
            assert_eq!(result.batch.emails.len(), 1);
            assert!(result.batch.emails[0].remote_only);
            assert!(!result.offline_complete);
            assert!(
                !String::from_utf8(commands.lock().unwrap().clone())
                    .unwrap()
                    .contains("BODY.PEEK[]")
            );
        }
    }

    #[test]
    fn reused_uid_from_another_folder_is_not_the_same_message() {
        let email = Email {
            account_id: 1,
            uid: Some(7),
            remote_folder: Some("INBOX".into()),
            subject: "A".into(),
            ..Default::default()
        };
        let mut moved = email.clone();
        moved.remote_folder = Some("Sent".into());
        assert!(!same_location(&email, &moved));
        moved.remote_folder = Some("inbox".into());
        assert!(same_location(&email, &moved));
        moved.account_id = 2;
        assert!(!same_location(&email, &moved));
    }
}
