//! Certified mailboxes (PEC) over the standard IMAP and SMTP every Italian provider offers.
//!
//! The whole mailbox is kept on this computer: each message is stored once, as the provider
//! delivered it, and shown as the message its sender wrote. Nothing is deleted here because it
//! disappeared from the server: the originals are the person's proof.
use crate::infrastructure::providers::imap::{protocol, self as common};
use super::Remote;
pub mod catalog;
mod aruba;
mod legalmail;
mod namirial;
mod poste;
mod register;
use crate::application::{AppError, AppResult, ports::*};
use crate::domain::{
    emails::{Parts, Which},
    mail_export::key,
    mail_identity::same_folder,
    outbox::ProviderCapabilities,
    pec::{self, PecInfo, PecKind},
};
use crate::model::{Account, Attachment, Email, RemoteLocation};
use lettre::Transport;
use sha2::{Digest, Sha256};
use std::collections::{BTreeMap, HashMap, HashSet, btree_map::Entry};
use std::io::{Read, Write};
use std::path::{Path, PathBuf};

/// One pass downloads about this much, then saves; the next pass continues.
const PASS_BYTES: u64 = 64 * 1024 * 1024;
const REFUSED: &str = "The certified mail provider refused the user name or the password. Enter the password again.";
/// Order of download; every other folder of the server counts as "Archive".
const ROLES: [&str; 5] = ["Inbox", "Sent", "Archive", "Trash", "Spam"];

pub struct PecGateway {
    attachments: PathBuf,
}
impl PecGateway {
    pub fn new(attachments: PathBuf) -> Self {
        Self { attachments }
    }
}

/// Writes a file that must survive a power cut: the row that names it is saved right after.
fn keep(path: &Path, bytes: &[u8]) -> std::io::Result<()> {
    let mut file = std::fs::File::create(path)?;
    file.write_all(bytes)?;
    file.sync_all()
}

fn hash(bytes: &[u8]) -> String {
    format!("{:x}", Sha256::digest(bytes))
}

// ---- Signing in ----

/// A refusal reads the same whatever the provider wrote; any other error stays as it is.
fn login_error(error: AppError) -> AppError {
    if error.code == "sign_in_expired" { AppError::new(error.code, REFUSED) } else { error }
}

fn sign_in(account: &Account) -> AppResult<common::Session> {
    let mut session = common::Session::open(common::connect_stream(account).map_err(AppError::external)?, |mut client| {
        client.read_greeting().map_err(|e| AppError::external(format!("IMAP connect: {e}")))?;
        common::password(client, account).map_err(|e| login_error(crate::infrastructure::oauth::provider_error(e)))
    })?;
    session.socket = Some(native_tls::TlsStream::get_ref);
    crate::application::connectivity::note_success(account.id);
    Ok(session)
}

fn connect(account: &Account) -> AppResult<common::Session> {
    crate::infrastructure::refused_sign_in::attempt(account, || sign_in(account))
}

// ---- Folders and messages ----

struct Folder {
    name: String,
    role: &'static str,
    validity: Option<u32>,
    messages: BTreeMap<u32, Flags>,
}

#[derive(Clone, Copy)]
struct Flags {
    seen: bool,
    flagged: bool,
    answered: bool,
}
impl Flags {
    fn of(row: &protocol::types::Fetch) -> Self {
        let has = |flag| row.flags().contains(&flag);
        Self { seen: has(protocol::types::Flag::Seen), flagged: has(protocol::types::Flag::Flagged), answered: has(protocol::types::Flag::Answered) }
    }
}

/// The role of a server folder; `None` for one whose messages are not mail to keep.
/// The server's own marks win; few providers send them, so the usual names follow.
fn role(name: &protocol::types::Name) -> Option<&'static str> {
    use protocol::types::NameAttribute;
    for attribute in name.attributes() {
        match attribute {
            NameAttribute::NoSelect => return None,
            NameAttribute::Custom(mark) => match mark.to_ascii_lowercase().as_str() {
                "\\drafts" | "\\all" | "\\flagged" | "\\nonexistent" => return None,
                "\\sent" => return Some("Sent"),
                "\\trash" => return Some("Trash"),
                "\\junk" => return Some("Spam"),
                _ => {}
            },
            _ => {}
        }
    }
    let path = name.name();
    if path.contains(['\r', '\n']) {
        return None;
    }
    let leaf = name.delimiter().filter(|d| !d.is_empty()).and_then(|d| path.rsplit(d).next()).unwrap_or(path);
    Some(match leaf.to_lowercase().as_str() {
        _ if path.eq_ignore_ascii_case("INBOX") => "Inbox",
        "drafts" | "draft" | "bozze" => return None,
        "sent" | "sent items" | "sent messages" | "sent mail" | "inviata" | "inviati" | "inviate" | "posta inviata" | "messaggi inviati" | "elementi inviati" | "spedite" => "Sent",
        "trash" | "cestino" | "deleted items" | "deleted messages" | "posta eliminata" => "Trash",
        "spam" | "junk" | "junk e-mail" | "junk mail" | "posta indesiderata" => "Spam",
        _ => "Archive",
    })
}

fn list<T: Read + Write>(session: &mut protocol::Session<T>) -> Result<Vec<Folder>, String> {
    let names = session.list(Some(""), Some("*")).map_err(|e| e.to_string())?;
    let mut folders: Vec<_> = names.iter()
        .filter_map(|name| Some(Folder { name: name.name().to_string(), role: role(name)?, validity: None, messages: BTreeMap::new() }))
        .collect();
    drop(names);
    folders.sort_by_key(|folder| ROLES.iter().position(|role| *role == folder.role));
    let mut readable = Vec::with_capacity(folders.len());
    for mut folder in folders {
        let common::Mailbox { uid_validity: validity, exists, .. } = match common::open(session, common::Mode::Read, &folder.name) {
            Ok(opened) => opened,
            // A folder this user may not open does not stop the others.
            Err(protocol::Error::No(_)) if folder.role != "Inbox" => continue,
            Err(error) => return Err(error.to_string()),
        };
        folder.validity = validity;
        // shortcut: the flags of every message are read at each pass; ask only for the changes
        // (CONDSTORE) if very large mailboxes make a pass slow.
        if exists > 0 {
            let rows = session.uid_fetch("1:*", "(UID FLAGS)").map_err(|e| e.to_string())?;
            folder.messages = rows.iter().filter_map(|row| Some((row.uid?, Flags::of(row)))).collect();
        }
        readable.push(folder);
    }
    Ok(readable)
}

/// Where the message is on the server: the current place first, then the others it was seen in.
fn locations(email: &Email) -> Vec<RemoteLocation> {
    let main = email.uid.map(|uid| RemoteLocation {
        folder: email.remote_folder.clone().unwrap_or_else(|| "INBOX".into()),
        uid,
        uid_validity: email.remote_uid_validity,
    });
    let mut all: Vec<_> = main.into_iter().collect();
    for other in &email.remote_locations {
        if !all.contains(other) {
            all.push(other.clone());
        }
    }
    all
}

fn place(email: &mut Email, location: RemoteLocation) {
    email.uid = Some(location.uid);
    email.remote_folder = Some(location.folder);
    email.remote_uid_validity = location.uid_validity;
}

/// The message as its sender wrote it, out of the provider's envelope. With `root` its files and
/// its original are saved there.
fn read_message(raw: &[u8], account: &Account, role: &str, root: Option<&Path>) -> AppResult<Email> {
    let content_hash = hash(raw);
    let mut original = None;
    if let Some(root) = root {
        // First of all: a message whose proof cannot be kept is not taken as downloaded.
        std::fs::create_dir_all(root)?;
        let path = root.join(format!("{}{}-{content_hash}-original.eml", crate::infrastructure::mail_cache::PREFIX, account.id));
        keep(&path, raw)?;
        original = Some(path.to_string_lossy().into_owned());
    }
    let parse = |bytes: &[u8], root| crate::infrastructure::attach::parse_message_inner(bytes, 0, account.id, root);
    let envelope = pec::open(raw);
    let mut email = match envelope.as_ref().and_then(|e| e.inner.as_deref()).and_then(|inner| parse(inner, root)) {
        Some(mut inner) => {
            // The provider's identifier and time are the certified ones, and answers cite them.
            if let Some(outer) = parse(raw, None) {
                (inner.message_id, inner.date, inner.date_missing) = (outer.message_id, outer.date, outer.date_missing);
            }
            if inner.in_reply_to.is_empty() {
                inner.thread_id.clone_from(&inner.message_id);
            }
            inner
        }
        None => {
            // Still a row: the person must see that something arrived, and has its original.
            let mut outer = parse(raw, root).unwrap_or_else(|| Email {
                account_id: account.id, subject: "(unreadable message)".into(), date_missing: true, ..Default::default()
            });
            // An envelope without its message still names the real sender in Reply-To.
            if envelope.as_ref().is_some_and(|e| matches!(e.info.kind, PecKind::Certified | PecKind::Anomaly)) {
                if let Some(sender) = outer.reply_to_addresses.first() {
                    (outer.from_name, outer.from_addr) = (sender.clone(), sender.clone());
                }
            }
            outer
        }
    };
    // Anyone can write this address in From, so among arrived mail it proves nothing.
    let mine = role == "Sent" || (!matches!(role, "Inbox" | "Spam") && email.from_addr.eq_ignore_ascii_case(&account.email));
    let info = envelope.map(|e| e.info).unwrap_or_else(|| PecInfo {
        kind: if mine { PecKind::Sent } else { PecKind::Plain },
        ..Default::default()
    });
    if info.at > 0 {
        (email.date, email.date_missing) = (info.at, false);
    }
    email.pec = Some(Box::new(info));
    email.folder = role.into();
    email.remote_content_hash = content_hash;
    email.attachments.push(Attachment {
        name: pec::ORIGINAL_NAME.into(),
        size: raw.len() as u64,
        mime: "message/rfc822".into(),
        path: original,
        ..Default::default()
    });
    Ok(email)
}

/// One pass over the mailbox: the changes of the rows already `known`, then the messages this
/// computer does not have, newest first, until `budget` bytes. Public for the integration tests,
/// which play the server.
#[doc(hidden)]
pub fn sync_in<T: Read + Write>(
    session: &mut protocol::Session<T>, account: &Account, root: &Path, known: &crate::domain::emails::Emails, budget: u64,
) -> AppResult<PolicySyncBatch> {
    let folders = list(session).map_err(AppError::external)?;
    let mut seen: HashMap<RemoteKey, Flags> = HashMap::new();
    for folder in &folders {
        seen.extend(folder.messages.iter().map(|(&uid, &flags)| ((folder.name.clone(), folder.validity, uid), flags)));
    }
    // Their headers say where they are; the text of one is read only to give it back (`whole`).
    let kept = known.select(Some(account.id), Which::All, Parts::Heads, |_| true)?;
    let whole = |index: usize| -> AppResult<Email> {
        known.pick(&[kept[index].id], Parts::Whole)?.pop().map(Email::from).ok_or_else(|| AppError::missing("Message"))
    };
    let present = |email: &Email| locations(email).into_iter().find(|l| seen.contains_key(&remote_key(l)));
    let mut located: HashSet<RemoteKey> = HashSet::new();
    // Rows to give back, by their position in `kept`; new messages follow in `fresh`.
    let mut changed: BTreeMap<usize, Email> = BTreeMap::new();
    let mut fresh: Vec<Email> = Vec::new();
    let mut by_hash: HashMap<String, Row> = HashMap::new();
    let mut unconfirmed: HashMap<String, usize> = HashMap::new();
    for (index, old) in kept.iter().enumerate() {
        located.extend(locations(old).iter().map(remote_key));
        if !old.remote_content_hash.is_empty() {
            by_hash.insert(old.remote_content_hash.clone(), Row::Known(index));
        }
        if old.local_sent {
            unconfirmed.insert(key(&old.message_id).to_string(), index);
        }
        let Some(location) = present(old) else { continue };
        let flags = seen[&remote_key(&location)];
        let mut row = Email::from(old.clone());
        row.remote_locations.retain(|other| *other != location && seen.contains_key(&remote_key(other)));
        place(&mut row, location);
        apply_flags(&mut row, flags);
        if row != **old {
            let Email { body, attachments, .. } = whole(index)?;
            changed.insert(index, Email { body, attachments, ..row });
        }
    }

    let role_of = |name: Option<&str>| {
        let name = name.unwrap_or("INBOX");
        folders.iter().find(|folder| same_folder(&folder.name, name)).map(|folder| folder.role)
    };
    let mut used = 0u64;
    let mut complete = true;
    let mut trouble = None;
    let mut refused = None;
    let mut unfiled = None;
    // A copy the server has but could not give must not be handed to it again.
    let mut sent_known = true;
    'folders: for folder in &folders {
        let missing: Vec<u32> = folder.messages.keys().rev().copied()
            .filter(|uid| !located.contains(&(folder.name.clone(), folder.validity, *uid))).collect();
        if missing.is_empty() {
            continue;
        }
        if used >= budget {
            complete = false;
            break;
        }
        if let Err(error) = common::open(session, common::Mode::Read, &folder.name) {
            trouble = Some(error.to_string());
            break;
        }
        for uid in missing {
            if used >= budget {
                complete = false;
                break 'folders;
            }
            let rows = match session.uid_fetch(uid.to_string(), "(UID FLAGS INTERNALDATE BODY.PEEK[])") {
                Ok(rows) => rows,
                // One message the server cannot give does not hold back the older ones.
                Err(error @ (protocol::Error::No(_) | protocol::Error::Bad(_))) => {
                    refused = Some(error.to_string());
                    sent_known &= folder.role != "Sent";
                    continue;
                }
                Err(error) => {
                    trouble = Some(error.to_string());
                    break 'folders;
                }
            };
            // Gone since the list was read.
            let Some((row, raw)) = rows.iter().find(|row| row.uid == Some(uid)).and_then(|row| Some((row, row.body()?))) else { continue };
            used += raw.len() as u64;
            let location = RemoteLocation { folder: folder.name.clone(), uid, uid_validity: folder.validity };
            let content_hash = hash(raw);
            match by_hash.get(&content_hash).copied() {
                Some(Row::Fresh(index)) => fresh[index].remote_locations.push(location),
                Some(Row::Known(index)) => {
                    let old = match changed.entry(index) {
                        Entry::Occupied(old) => old.into_mut(),
                        Entry::Vacant(place) => place.insert(whole(index)?),
                    };
                    if present(old).is_some() {
                        old.remote_locations.push(location);
                    } else {
                        // Moved on the server: the row follows, unless the person had put it
                        // somewhere else here.
                        if role_of(old.remote_folder.as_deref()) == Some(old.folder.as_str()) {
                            old.folder = folder.role.into();
                        }
                        place(old, location);
                        apply_flags(old, Flags::of(row));
                    }
                }
                None => {
                    let mut email = match read_message(raw, account, folder.role, Some(root)) {
                        Ok(email) => email,
                        // Not kept, so not taken: it is tried again at the next pass.
                        Err(error) => {
                            refused = Some(error.message);
                            sent_known &= folder.role != "Sent";
                            continue;
                        }
                    };
                    // The message is taken all the same: an antivirus that holds one of its files
                    // must not hide that a certified message arrived.
                    if email.attachments.iter().any(|a| a.path.is_none()) {
                        refused = Some(format!("An attachment of \u{201c}{}\u{201d} could not be saved. It is still inside the original message, which you can export.", email.subject));
                    }
                    let copy_of = email.pec.as_ref().filter(|pec| pec.kind == PecKind::Sent).and_then(|pec| {
                        unconfirmed.remove(key(&email.message_id)).or_else(|| unconfirmed.remove(key(&pec.reference)))
                    });
                    if let Some(index) = copy_of {
                        // The provider's copy of a message sent from here: the same row, now with
                        // its place on the server and the original as it was sent.
                        let old = &kept[index];
                        let mut row = Email {
                            body: email.body,
                            attachments: email.attachments,
                            remote_content_hash: email.remote_content_hash,
                            local_sent: false,
                            pec: old.pec.clone().or(email.pec),
                            ..Email::from(old.clone())
                        };
                        place(&mut row, location);
                        by_hash.insert(content_hash, Row::Known(index));
                        changed.insert(index, row);
                        continue;
                    }
                    place(&mut email, location);
                    apply_flags(&mut email, Flags::of(row));
                    email.received_at = row.internal_date().map(|date| date.timestamp());
                    by_hash.insert(content_hash, Row::Fresh(fresh.len()));
                    fresh.push(email);
                }
            }
        }
    }
    if let Some(error) = &trouble {
        // What was downloaded before the trouble is saved; with nothing to save, it is an error.
        if fresh.is_empty() && changed.is_empty() {
            return Err(AppError::external(error.clone()));
        }
    } else if complete {
        if refused.is_none() {
            // Moved from here and then found nowhere: the server no longer has it, so nothing
            // is left to wait for (`apply_in`).
            for (index, _) in kept.iter().enumerate().filter(|(_, old)| old.uid.is_none() && !old.remote_locations.is_empty()) {
                if let Entry::Vacant(place) = changed.entry(index) {
                    place.insert(Email { remote_locations: Vec::new(), ..whole(index)? });
                }
            }
        }
        if sent_known {
            let rows: Vec<&Email> = kept.iter().enumerate().map(|(index, old)| changed.get(&index).unwrap_or(old)).chain(&fresh).collect();
            let sent = folders.iter().find(|folder| folder.role == "Sent").map(|folder| folder.name.as_str());
            unfiled = file_sent_copies(session, &copies_dir(root, account.id), &rows, sent);
        }
    }
    Ok(PolicySyncBatch {
        batch: SyncBatch {
            emails: changed.into_values().chain(fresh).collect(),
            archive_folder: None,
            trash_folder: folders.iter().find(|folder| folder.role == "Trash").map(|folder| folder.name.clone()),
        },
        offline_complete: complete && trouble.is_none() && refused.is_none(),
        notice: trouble.or(refused).or(unfiled),
    })
}

type RemoteKey = (String, Option<u32>, u32);
fn remote_key(location: &RemoteLocation) -> RemoteKey {
    (location.folder.clone(), location.uid_validity, location.uid)
}

#[derive(Clone, Copy)]
enum Row {
    Known(usize),
    Fresh(usize),
}

fn apply_flags(email: &mut Email, flags: Flags) {
    // A confirmation filed with its message stays read here, even if the server says it is not.
    let filed = email.folder == "Archive" && email.pec.as_ref().is_some_and(|pec| pec.kind.is_confirmation());
    email.read = flags.seen || (filed && email.read);
    email.starred = flags.flagged;
    email.replied |= flags.answered;
}

// ---- Sent copies ----

// The provider does not put what a mail program sends in the Sent folder: the program must. The
// bytes wait on disk from before the sending until their copy is seen on the server.
// shortcut: removing the mailbox leaves the copies still waiting; delete the folder there if
// providers turn out to refuse them often.

fn copies_dir(root: &Path, account_id: u32) -> PathBuf {
    root.join("pec-outbox").join(account_id.to_string())
}

fn copy_name(message_id: &str) -> String {
    format!("{}.eml", hash(key(message_id).as_bytes()))
}

/// Gives back what the person must know when a copy could not be filed. It never stops the pass:
/// the mail just downloaded matters more, and the copy is tried again at the next one. When it gives
/// something back nothing may use the session any more: the server may still wait for a copy.
fn file_sent_copies<T: Read + Write>(session: &mut protocol::Session<T>, dir: &Path, rows: &[&Email], sent_folder: Option<&str>) -> Option<String> {
    let mut waiting: Vec<String> = match std::fs::read_dir(dir) {
        Ok(entries) => entries.filter_map(|entry| entry.ok()?.file_name().into_string().ok()).collect(),
        Err(_) => return None,
    };
    if waiting.is_empty() {
        return None;
    }
    // A queue: the copy that stops the uploads below gets a new time, and the next pass starts from the others.
    waiting.sort_by_cached_key(|file| dir.join(file).metadata().and_then(|file| file.modified()).ok());
    let failed = |error: &dyn std::fmt::Display| Some(format!("The copy of a sent certified message could not be put in the provider's Sent folder: {error}"));
    let mut trouble = None;
    let mut on_server = HashSet::new();
    let mut proved = HashSet::new();
    for email in rows {
        let Some(info) = &email.pec else {
            proved.insert(copy_name(&email.message_id));
            continue;
        };
        if info.kind == PecKind::Sent && !email.local_sent {
            on_server.insert(copy_name(&email.message_id));
            on_server.insert(copy_name(&info.reference));
        } else if info.kind == PecKind::Sent {
            proved.insert(copy_name(&email.message_id));
        } else if info.kind.is_receipt() && info.kind != PecKind::Refused {
            // A receipt proves a sending whose answer was lost.
            proved.insert(copy_name(&info.reference));
        }
    }
    for file in waiting {
        let path = dir.join(&file);
        // `.filed` marks a copy the server said it has: it is never handed twice. One whose
        // answer was lost is not marked, and is handed again if the server does not show it.
        let name = file.strip_suffix(".filed").unwrap_or(&file);
        if on_server.contains(name) {
            // Still there, it is removed at the next pass.
            let _ = std::fs::remove_file(&path);
        } else if name == file && proved.contains(name) {
            let Some(folder) = sent_folder else {
                trouble = Some("The provider has no Sent folder: create one named Sent on its website to keep there the messages you send".into());
                continue;
            };
            let raw = match std::fs::read(&path) {
                Ok(raw) => raw,
                Err(error) => {
                    trouble = failed(&error);
                    continue;
                }
            };
            match session.append_with_flags(folder, &raw, &[protocol::types::Flag::Seen]) {
                // Not renamed, it is recognized on the server at the next pass.
                Ok(()) => drop(std::fs::rename(&path, dir.join(format!("{name}.filed")))),
                // Even a tagged refusal ends this pass and puts this copy last.
                // Only a tagged confirmation proves that the server kept this copy.
                Err(error) => {
                    let _ = std::fs::OpenOptions::new().write(true).open(&path).and_then(|file| file.set_modified(std::time::SystemTime::now()));
                    return match error {
                        protocol::Error::Append => failed(&"the server did not take it. Qamille will try again by itself."),
                        error => failed(&error),
                    };
                }
            }
        }
    }
    trouble
}

// ---- Actions ----

#[doc(hidden)]
pub fn apply_in<T: Read + Write>(session: &mut protocol::Session<T>, email: &Email, action: Remote) -> Result<(), String> {
    for location in locations(email) {
        let validity = match common::open(session, common::Mode::Write, &location.folder) {
            Ok(folder) => folder.uid_validity,
            Err(protocol::Error::No(_)) => continue,
            Err(error) => return Err(error.to_string()),
        };
        if validity != location.uid_validity
            || !common::search_uids(session, format!("UID {}", location.uid))?.contains(&location.uid)
        {
            continue;
        }
        if let Remote::Move(folder) = &action {
            if same_folder(folder, &location.folder) {
                return Ok(());
            }
            let capabilities = session.capabilities().map_err(|e| e.to_string())?;
            // One step, or not at all: a failed move must not leave the message marked as deleted.
            if capabilities.has_str("MOVE") {
                return session.uid_mv(location.uid.to_string(), folder).map_err(|e| e.to_string());
            }
            if !capabilities.has_str("UIDPLUS") {
                return Err("This provider cannot move messages safely. Move it from the provider's website.".into());
            }
            return common::move_with_uidplus(session, location.uid, folder);
        }
        return match action {
            Remote::Seen(value) => common::apply_flag(session, location.uid, true, value),
            Remote::Flag(value) => common::apply_flag(session, location.uid, false, value),
            _ => return Err("Unsupported certified mailbox action".into()),
        }.map_err(|error| error.to_string());
    }
    // Moved from here a moment ago: its new place is known only after a synchronization. Opening it
    // meanwhile is no error: at worst it is shown as unread again.
    if !matches!(action, Remote::Seen(true)) && email.uid.is_none() && !email.remote_locations.is_empty() {
        return Err("Sync this message before applying a server action".into());
    }
    // The server no longer has it: only the copy on this computer changes.
    Ok(())
}

/// The bytes the provider delivered, as they were stored.
fn read_original(email: &Email) -> AppResult<Vec<u8>> {
    Ok(read_original_within(email, u64::MAX)?.unwrap_or_default())
}

/// `None` for an original larger than `limit`: reading stops there, also for a file that grew meanwhile.
fn read_original_within(email: &Email, limit: u64) -> AppResult<Option<Vec<u8>>> {
    let missing = || AppError::storage("The original of this certified message is no longer on this computer");
    let path = pec::original(email).and_then(|file| file.path.as_ref()).ok_or_else(missing)?;
    let file = std::fs::File::open(path).map_err(|_| missing())?;
    let size = file.metadata().map_err(|_| missing())?.len();
    if size > limit {
        return Ok(None);
    }
    let mut raw = Vec::with_capacity(size as usize);
    file.take(limit.saturating_add(1)).read_to_end(&mut raw).map_err(|_| missing())?;
    if raw.len() as u64 > limit {
        return Ok(None);
    }
    if hash(&raw) != email.remote_content_hash {
        return Err(AppError::storage("The original of this certified message was changed on this computer"));
    }
    Ok(Some(raw))
}

/// `not_taken`: the provider surely does not have the message, so it can be sent again. Otherwise
/// its copy stays: a receipt will tell whether the provider took it.
fn sending_failed(not_taken: bool, error: &str, copy: &Path) -> AppError {
    let error = format!("SMTP: {error}");
    if !not_taken {
        return AppError::external(error);
    }
    let _ = std::fs::remove_file(copy);
    AppError::delivery_not_started(error)
}

impl MailGateway for PecGateway {
    fn provider_report(&self, account: &Account) -> AppResult<serde_json::Value> {
        common::report::inspect(account, connect(account)?)
    }
    fn retry_scheduled_delivery(&self, account: &Account, reason: &str) -> bool {
        catalog::for_host(&account.imap_host).retry_scheduled_delivery(reason)
    }
    fn retry_refused_delivery(&self, account: &Account, reason: &str) -> bool {
        catalog::for_host(&account.imap_host).retry_refused_delivery(reason)
    }
    fn send_warnings(&self, account: &Account, sender: &str, message: OutgoingMessage)
        -> AppResult<Vec<crate::domain::outbox::SendWarning>> {
        let Some(limits) = self.capabilities(account).send_limits else { return Ok(Vec::new()) };
        let fields = [message.to.len(), message.cc.len(), message.bcc.len()];
        let outgoing = message.into();
        let mime = crate::infrastructure::mail_sender::build_message(account, sender, &outgoing)
            .map_err(AppError::validation)?;
        let bytes = mime.formatted().len() as u64;
        Ok(limits.warnings(fields, bytes, &outgoing.attachments))
    }
    fn capabilities(&self, account: &Account) -> ProviderCapabilities {
        ProviderCapabilities {
            send_limits: catalog::for_host(&account.imap_host).send_limits(),
            provider_id: pec::PROVIDER.into(),
            sync: true,
            remote_actions: true,
            send: true,
            max_attachment_bytes: crate::rules::ATTACHMENT_CAP_BYTES,
            ..Default::default()
        }
    }
    fn sync_with_policy(&self, account: &Account, request: &SyncRequest<'_>) -> AppResult<PolicySyncBatch> {
        let mut session = connect(account)?;
        let result = sync_in(&mut session, account, &self.attachments, request.known, PASS_BYTES);
        // After a trouble the server may take the goodbye for the text of a copy (`file_sent_copies`).
        if result.as_ref().is_ok_and(|pass| pass.notice.is_none()) {
            let _ = session.logout();
        }
        result
    }
    fn sync(&self, _account: &Account) -> AppResult<SyncBatch> {
        Err(AppError::new("unsupported_capability", "Certified mail synchronizes with its stored messages only"))
    }
    fn load_body(&self, account: &Account, email: &Email) -> AppResult<Email> {
        let loaded = read_message(&read_original(email)?, account, &email.folder, None)?;
        Ok(Email { body: loaded.body, body_html: loaded.body_html, ..email.clone() })
    }
    fn load_local_body(&self, account: &Account, email: &Email, max_bytes: usize) -> AppResult<Option<Email>> {
        // The original, its decoded parts, the message inside the envelope and the text made from it
        // are in memory together: at most four times the original.
        let Some(raw) = read_original_within(email, max_bytes as u64 / 4)? else { return Ok(None) };
        let loaded = read_message(&raw, account, &email.folder, None)?;
        Ok(Some(Email { body: loaded.body, body_html: loaded.body_html, ..email.clone() }))
    }
    fn originals(&self, _account: &Account, emails: &[Email]) -> AppResult<Vec<Vec<u8>>> {
        emails.iter().map(read_original).collect()
    }
    fn watch(&self, account: &Account) -> AppResult<Box<dyn MailWatch>> {
        crate::infrastructure::refused_sign_in::attempt(account, || crate::infrastructure::idle::watch(account, |client, a| common::password(client, a)).map_err(login_error))
    }
    /// The place is kept beside the row before a move or an archive clears it.
    fn resolve_identity(&self, _account: &Account, email: &Email) -> AppResult<Email> {
        let mut email = email.clone();
        email.remote_locations = locations(&email);
        Ok(email)
    }
    fn apply_message(&self, account: &Account, email: &Email, action: RemoteAction) -> AppResult<()> {
        let action = match action {
            // Archive and labels are only here: the provider has no equivalent.
            RemoteAction::Archive | RemoteAction::Label(_) | RemoteAction::ExistingLabel(_) | RemoteAction::RemoveLabel(_) => return Ok(()),
            RemoteAction::Spam => return Err(AppError::validation("Certified mail cannot be marked as spam")),
            RemoteAction::Seen(value) => Remote::Seen(value),
            RemoteAction::Flag(value) => Remote::Flag(value),
            // Out of the Trash, with no archive on the server: back where it arrived. Into a Trash
            // the server does not have: only here.
            RemoteAction::Move(folder) if folder.is_empty() => match email.folder.as_str() {
                "Trash" | "Spam" => Remote::Move("INBOX".into()),
                _ => return Ok(()),
            },
            RemoteAction::Move(folder) => Remote::Move(folder),
        };
        let mut session = connect(account)?;
        let result = apply_in(&mut session, email, action);
        let _ = session.logout();
        result.map_err(AppError::external)
    }
    fn apply(&self, _account: &Account, _uid: u32, _action: RemoteAction) -> AppResult<()> {
        Err(AppError::external("Sync this message before applying a server action"))
    }
    fn send(&self, account: &Account, sender_name: &str, message: OutgoingMessage) -> AppResult<()> {
        let not_started = |text: String| AppError::delivery_not_started(text);
        if let Some(refusal) = crate::infrastructure::refused_sign_in::held(account) {
            return Err(not_started(refusal));
        }
        let message_id = message.message_id.clone().unwrap_or_default();
        let message = crate::infrastructure::mail_sender::build_message(account, sender_name, &message.into()).map_err(not_started)?;
        let raw = message.formatted();
        let transport = common::smtp_transport(account, None).map_err(not_started)?;
        // Connecting and signing in on their own first: whatever fails here sent nothing.
        match transport.test_connection() {
            Ok(true) => {}
            Ok(false) => return Err(not_started("The provider did not answer. Try again in a minute.".into())),
            Err(error) => {
                crate::infrastructure::refused_sign_in::smtp(account, error.status().map(u16::from), || REFUSED.into());
                return Err(not_started(format!("SMTP: {error}")));
            }
        }
        let dir = copies_dir(&self.attachments, account.id);
        let copy = dir.join(copy_name(&message_id));
        std::fs::create_dir_all(&dir).and_then(|()| keep(&copy, &raw)).map_err(|e| not_started(e.to_string()))?;
        match transport.send_raw(message.envelope(), &raw) {
            Ok(_) => {
                crate::application::connectivity::note_success(account.id);
                Ok(())
            }
            // The provider answered no, or the library stopped before the content (an address it
            // cannot send): the message was not taken.
            Err(error) => {
                crate::infrastructure::refused_sign_in::smtp(account, error.status().map(u16::from), || REFUSED.into());
                Err(sending_failed(error.is_permanent() || error.is_transient() || error.is_client(), &error.to_string(), &copy))
            }
        }
    }
    fn check_login(&self, account: &Account) -> AppResult<()> {
        let _ = sign_in(account)?.logout();
        crate::infrastructure::refused_sign_in::forget(account);
        match common::smtp_transport(account, None).and_then(|t| t.test_connection().map_err(|e| e.to_string())) {
            Ok(true) => Ok(()),
            Ok(false) => Err(AppError::external("The provider did not answer the sending check. Try again in a minute.")),
            Err(error) => Err(AppError::external(format!("SMTP: {error}"))),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_refused_password_asks_for_it_again_and_a_passing_trouble_does_not() {
        let told = |text: &str| login_error(crate::oauth::provider_error(format!("IMAP login: {text}")));
        for passing in ["No Response: [UNAVAILABLE] later", "No Response: too many connections", "Broken pipe"] {
            assert_eq!(told(passing), AppError::external(format!("IMAP login: {passing}")));
        }
        assert_eq!(told("No Response: [AUTHENTICATIONFAILED] wrong"), AppError::new("sign_in_expired", REFUSED));
    }

    #[test]
    fn a_sending_the_provider_may_have_taken_keeps_its_copy_and_is_not_offered_again() {
        let copy = std::env::temp_dir().join(format!("qamille-pec-copy-{}.eml", std::process::id()));
        std::fs::write(&copy, b"x").unwrap();
        let uncertain = sending_failed(false, "connection lost", &copy);
        assert!(copy.exists());
        let refused = sending_failed(true, "550 no", &copy);
        assert!(!copy.exists());
        assert_eq!(refused.code, AppError::delivery_not_started("x").code);
        assert_ne!(uncertain.code, refused.code);
    }
}
