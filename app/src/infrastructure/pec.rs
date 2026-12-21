//! Certified mailboxes (PEC) over the standard IMAP and SMTP every Italian provider offers.
//!
//! The whole mailbox is kept on this computer: each message is stored once, as the provider
//! delivered it, and shown as the message its sender wrote. Nothing is deleted here because it
//! disappeared from the server: the originals are the person's proof.
use super::mail;
use crate::application::{AppError, AppResult, ports::*};
use crate::domain::{
    mail_export::key,
    mail_identity::same_folder,
    outbox::ProviderCapabilities,
    pec::{self, PecInfo, PecKind},
};
use crate::model::{Account, Attachment, Email, RemoteLocation};
use lettre::Transport;
use sha2::{Digest, Sha256};
use std::collections::{BTreeMap, HashMap, HashSet};
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::sync::{Mutex, PoisonError};
use std::time::{Duration, Instant};

/// One pass downloads about this much, then saves; the next pass continues.
const PASS_BYTES: u64 = 64 * 1024 * 1024;
/// A refused password is not tried again for this long: providers lock the mailbox.
const REFUSAL_PAUSE: Duration = Duration::from_secs(3600);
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

fn hash(bytes: &[u8]) -> String {
    format!("{:x}", Sha256::digest(bytes))
}

// ---- Signing in ----

/// The last refused password of each account, as a hash, and when it was refused.
static REFUSALS: Mutex<BTreeMap<u32, (String, Instant)>> = Mutex::new(BTreeMap::new());

fn refused_recently(account: &Account) -> bool {
    REFUSALS.lock().unwrap_or_else(PoisonError::into_inner).get(&account.id)
        .is_some_and(|(password, at)| *password == hash(account.password.as_bytes()) && at.elapsed() < REFUSAL_PAUSE)
}

/// Tells a refused password from a passing trouble. `text` is the error of the IMAP library.
fn login_error(account: &Account, text: &str) -> AppError {
    let lower = text.to_lowercase();
    let answered = lower.starts_with("no response") || lower.starts_with("bad response");
    let passing = ["unavailable", "try again", "too many", "tempora", "inuse", "limit"].iter().any(|word| lower.contains(word));
    if !answered || passing {
        return AppError::external(format!("IMAP login: {text}"));
    }
    if account.id != 0 {
        REFUSALS.lock().unwrap_or_else(PoisonError::into_inner)
            .insert(account.id, (hash(account.password.as_bytes()), Instant::now()));
    }
    AppError::new("sign_in_expired", REFUSED)
}

type Session = imap::Session<native_tls::TlsStream<std::net::TcpStream>>;

fn sign_in(account: &Account) -> AppResult<Session> {
    let mut client = imap::Client::new(mail::connect_stream(account).map_err(AppError::external)?);
    client.read_greeting().map_err(|e| AppError::external(format!("IMAP connect: {e}")))?;
    let user = if account.username.is_empty() { &account.email } else { &account.username };
    let session = client.login(user, &account.password).map_err(|(error, _)| login_error(account, &error.to_string()))?;
    REFUSALS.lock().unwrap_or_else(PoisonError::into_inner).remove(&account.id);
    crate::application::connectivity::note_success(account.id);
    Ok(session)
}

fn connect(account: &Account) -> AppResult<Session> {
    if refused_recently(account) {
        return Err(AppError::new("sign_in_expired", REFUSED));
    }
    sign_in(account)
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
    fn of(row: &imap::types::Fetch) -> Self {
        let has = |flag| row.flags().contains(&flag);
        Self { seen: has(imap::types::Flag::Seen), flagged: has(imap::types::Flag::Flagged), answered: has(imap::types::Flag::Answered) }
    }
}

/// The role of a server folder; `None` for one whose messages are not mail to keep.
/// The server's own marks win; few providers send them, so the usual names follow.
fn role(name: &imap::types::Name) -> Option<&'static str> {
    use imap::types::NameAttribute;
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
    let leaf = name.delimiter().filter(|d| !d.is_empty()).and_then(|d| path.rsplit(d).next()).unwrap_or(path);
    Some(match leaf.to_lowercase().as_str() {
        _ if path.eq_ignore_ascii_case("INBOX") => "Inbox",
        "drafts" | "draft" | "bozze" => return None,
        "sent" | "sent items" | "sent messages" | "sent mail" | "inviata" | "inviati" | "inviate" | "posta inviata" => "Sent",
        "trash" | "cestino" | "deleted items" | "deleted messages" | "posta eliminata" => "Trash",
        "spam" | "junk" | "junk e-mail" | "junk mail" | "posta indesiderata" => "Spam",
        _ => "Archive",
    })
}

fn list<T: Read + Write>(session: &mut imap::Session<T>) -> Result<Vec<Folder>, String> {
    let names = session.list(Some(""), Some("*")).map_err(|e| e.to_string())?;
    let mut folders: Vec<_> = names.iter()
        .filter_map(|name| Some(Folder { name: name.name().to_string(), role: role(name)?, validity: None, messages: BTreeMap::new() }))
        .collect();
    drop(names);
    folders.sort_by_key(|folder| ROLES.iter().position(|role| *role == folder.role));
    let mut readable = Vec::with_capacity(folders.len());
    for mut folder in folders {
        let mailbox = match session.examine(&folder.name) {
            Ok(mailbox) => mailbox,
            // A folder this user may not open does not stop the others.
            Err(imap::Error::No(_)) if folder.role != "Inbox" => continue,
            Err(error) => return Err(error.to_string()),
        };
        folder.validity = mailbox.uid_validity;
        // shortcut: the flags of every message are read at each pass; ask only for the changes
        // (CONDSTORE) if very large mailboxes make a pass slow.
        if mailbox.exists > 0 {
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
        let path = root.join(format!("gmail-{}-{content_hash}-original.eml", account.id));
        std::fs::write(&path, raw)?;
        original = Some(path.to_string_lossy().into_owned());
    }
    let parse = |bytes: &[u8], root| mail::parse_message_inner(bytes, 0, account.id, root);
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
    session: &mut imap::Session<T>, account: &Account, root: &Path, known: &[Email], budget: u64,
) -> AppResult<PolicySyncBatch> {
    let folders = list(session).map_err(AppError::external)?;
    let mut seen: HashMap<RemoteKey, Flags> = HashMap::new();
    for folder in &folders {
        seen.extend(folder.messages.iter().map(|(&uid, &flags)| ((folder.name.clone(), folder.validity, uid), flags)));
    }
    let present = |email: &Email| locations(email).into_iter().find(|l| seen.contains_key(&remote_key(l)));
    let mut located: HashSet<RemoteKey> = HashSet::new();
    // Rows to give back, by their position in `known`; new messages follow in `fresh`.
    let mut changed: BTreeMap<usize, Email> = BTreeMap::new();
    let mut fresh: Vec<Email> = Vec::new();
    let mut by_hash: HashMap<String, Row> = HashMap::new();
    let mut unconfirmed: HashMap<String, usize> = HashMap::new();
    for (index, old) in known.iter().enumerate() {
        located.extend(locations(old).iter().map(remote_key));
        if !old.remote_content_hash.is_empty() {
            by_hash.insert(old.remote_content_hash.clone(), Row::Known(index));
        }
        if old.local_sent {
            unconfirmed.insert(key(&old.message_id).to_string(), index);
        }
        let Some(location) = present(old) else { continue };
        let flags = seen[&remote_key(&location)];
        let mut row = old.clone();
        row.remote_locations.retain(|other| *other != location && seen.contains_key(&remote_key(other)));
        place(&mut row, location);
        apply_flags(&mut row, flags);
        if row != *old {
            changed.insert(index, row);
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
        if let Err(error) = session.examine(&folder.name) {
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
                Err(error @ (imap::Error::No(_) | imap::Error::Bad(_))) => {
                    refused = Some(error.to_string());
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
                    let old = changed.entry(index).or_insert_with(|| known[index].clone());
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
                    let mut email = read_message(raw, account, folder.role, Some(root))?;
                    let copy_of = email.pec.as_ref().filter(|pec| pec.kind == PecKind::Sent).and_then(|pec| {
                        unconfirmed.remove(key(&email.message_id)).or_else(|| unconfirmed.remove(key(&pec.reference)))
                    });
                    if let Some(index) = copy_of {
                        // The provider's copy of a message sent from here: the same row, now with
                        // its place on the server and the original as it was sent.
                        let old = &known[index];
                        let mut row = Email {
                            body: email.body,
                            attachments: email.attachments,
                            remote_content_hash: email.remote_content_hash,
                            local_sent: false,
                            pec: old.pec.clone().or(email.pec),
                            ..old.clone()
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
        let rows: Vec<&Email> = known.iter().enumerate().map(|(index, old)| changed.get(&index).unwrap_or(old)).chain(&fresh).collect();
        let sent = folders.iter().find(|folder| folder.role == "Sent").map(|folder| folder.name.as_str());
        file_sent_copies(session, &copies_dir(root, account.id), &rows, sent)?;
    }
    Ok(PolicySyncBatch {
        batch: SyncBatch {
            emails: changed.into_values().chain(fresh).collect(),
            archive_folder: None,
            trash_folder: folders.iter().find(|folder| folder.role == "Trash").map(|folder| folder.name.clone()),
        },
        offline_complete: complete && trouble.is_none() && refused.is_none(),
        notice: trouble.or(refused),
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
    // A confirmation filed with its message is read here, whatever the server says.
    let filed = email.folder == "Archive" && email.pec.as_ref().is_some_and(|pec| pec.kind.is_confirmation());
    if !filed {
        email.read = flags.seen;
    }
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

fn file_sent_copies<T: Read + Write>(session: &mut imap::Session<T>, dir: &Path, rows: &[&Email], sent_folder: Option<&str>) -> AppResult<()> {
    let waiting: Vec<String> = match std::fs::read_dir(dir) {
        Ok(entries) => entries.filter_map(|entry| entry.ok()?.file_name().into_string().ok()).collect(),
        Err(_) => return Ok(()),
    };
    if waiting.is_empty() {
        return Ok(());
    }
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
        // `.filed` marks a copy already handed to the server: it is never handed twice.
        let name = file.strip_suffix(".filed").unwrap_or(&file);
        if on_server.contains(name) {
            std::fs::remove_file(&path)?;
        } else if name == file && proved.contains(name) {
            let Some(folder) = sent_folder else { continue };
            let raw = std::fs::read(&path)?;
            let filed = dir.join(format!("{name}.filed"));
            std::fs::rename(&path, &filed)?;
            match session.append_with_flags(folder, raw, &[imap::types::Flag::Seen]) {
                Ok(()) => {}
                Err(imap::Error::No(_) | imap::Error::Bad(_) | imap::Error::Append) => std::fs::rename(&filed, &path)?,
                Err(error) => return Err(AppError::external(error.to_string())),
            }
        }
    }
    Ok(())
}

// ---- Actions ----

#[doc(hidden)]
pub fn apply_in<T: Read + Write>(session: &mut imap::Session<T>, email: &Email, action: mail::Remote) -> Result<(), String> {
    for location in locations(email) {
        let mailbox = match session.select(&location.folder) {
            Ok(mailbox) => mailbox,
            Err(imap::Error::No(_)) => continue,
            Err(error) => return Err(error.to_string()),
        };
        if mailbox.uid_validity != location.uid_validity
            || !session.uid_search(format!("UID {}", location.uid)).map_err(|e| e.to_string())?.contains(&location.uid)
        {
            continue;
        }
        if let mail::Remote::Move(folder) = &action {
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
        }
        return mail::apply_uid_action(session, location.uid, action);
    }
    // The server no longer has it here: only the copy on this computer changes.
    Ok(())
}

/// The bytes the provider delivered, as they were stored.
fn read_original(email: &Email) -> AppResult<Vec<u8>> {
    let missing = || AppError::storage("The original of this certified message is no longer on this computer");
    let path = pec::original(email).and_then(|file| file.path.as_ref()).ok_or_else(missing)?;
    let raw = std::fs::read(path).map_err(|_| missing())?;
    if hash(&raw) != email.remote_content_hash {
        return Err(AppError::storage("The original of this certified message was changed on this computer"));
    }
    Ok(raw)
}

impl MailGateway for PecGateway {
    fn capabilities(&self, _account: &Account) -> ProviderCapabilities {
        ProviderCapabilities {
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
        let _ = session.logout();
        result
    }
    fn sync(&self, _account: &Account) -> AppResult<SyncBatch> {
        Err(AppError::new("unsupported_capability", "Certified mail synchronizes with its stored messages only"))
    }
    fn load_body(&self, account: &Account, email: &Email) -> AppResult<Email> {
        let loaded = read_message(&read_original(email)?, account, &email.folder, None)?;
        Ok(Email { body: loaded.body, body_html: loaded.body_html, ..email.clone() })
    }
    fn originals(&self, _account: &Account, emails: &[Email]) -> AppResult<Vec<Vec<u8>>> {
        emails.iter().map(read_original).collect()
    }
    fn watch(&self, account: &Account) -> AppResult<Box<dyn MailWatch>> {
        if refused_recently(account) {
            return Err(AppError::new("sign_in_expired", REFUSED));
        }
        super::idle::watch(account).map_err(|error| match error.message.strip_prefix("IMAP login: ") {
            Some(text) => login_error(account, text),
            None => error,
        })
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
            RemoteAction::Archive | RemoteAction::Label(_) | RemoteAction::RemoveLabel(_) => return Ok(()),
            RemoteAction::Spam => return Err(AppError::validation("Certified mail cannot be marked as spam")),
            RemoteAction::Seen(value) => mail::Remote::Seen(value),
            RemoteAction::Flag(value) => mail::Remote::Flag(value),
            // Out of the Trash, with no archive on the server: back where it arrived. Into a Trash
            // the server does not have: only here.
            RemoteAction::Move(folder) if folder.is_empty() => match email.folder.as_str() {
                "Trash" | "Spam" => mail::Remote::Move("INBOX".into()),
                _ => return Ok(()),
            },
            RemoteAction::Move(folder) => mail::Remote::Move(folder),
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
        let message_id = message.message_id.clone().unwrap_or_default();
        let message = mail::build_message(account, sender_name, &mail::Outgoing {
            from_alias: message.from_alias,
            message_id: message.message_id,
            to: message.to,
            cc: message.cc,
            bcc: message.bcc,
            subject: message.subject,
            body: message.plain,
            html: message.html,
            in_reply_to: message.in_reply_to,
            attachments: message.attachments,
        }).map_err(not_started)?;
        let raw = message.formatted();
        let transport = mail::smtp_transport(account).map_err(not_started)?;
        // Connecting and signing in on their own first: whatever fails here sent nothing.
        match transport.test_connection() {
            Ok(true) => {}
            Ok(false) => return Err(not_started("The provider did not answer. Try again in a minute.".into())),
            Err(error) => return Err(not_started(format!("SMTP: {error}"))),
        }
        let dir = copies_dir(&self.attachments, account.id);
        let copy = dir.join(copy_name(&message_id));
        std::fs::create_dir_all(&dir).and_then(|()| std::fs::write(&copy, &raw)).map_err(|e| not_started(e.to_string()))?;
        match transport.send_raw(message.envelope(), &raw) {
            Ok(_) => {
                crate::application::connectivity::note_success(account.id);
                Ok(())
            }
            // The provider answered no: the message was not taken.
            Err(error) if error.is_permanent() || error.is_transient() => {
                let _ = std::fs::remove_file(&copy);
                Err(not_started(format!("SMTP: {error}")))
            }
            // The connection was lost: a receipt will tell whether the provider took it.
            Err(error) => Err(AppError::external(format!("SMTP: {error}"))),
        }
    }
    fn check_login(&self, account: &Account) -> AppResult<()> {
        let _ = sign_in(account)?.logout();
        match mail::smtp_transport(account).and_then(|t| t.test_connection().map_err(|e| e.to_string())) {
            Ok(true) => Ok(()),
            Ok(false) => Err(AppError::external("The provider did not answer the sending check. Try again in a minute.")),
            Err(error) => Err(AppError::external(format!("SMTP: {error}"))),
        }
    }
}
