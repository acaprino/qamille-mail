//! What a message holds, by its Gmail identity: its texts and files as Gmail takes them apart, or its original. What was
//! read last serves the next request for the same message, so its files, its pictures and an export after its text ask
//! as little as they can. Nothing here marks a message as read. Sources and prices: docs/provider/gmail.md.
use super::{ApiGateway, Call, Clock, GmailApi, Method, Payer, Urgency, mailbox::{items, row, text, token, unreadable}};
use crate::application::{AppError, AppResult, indexing_ports::*, mailbox_ports::PAUSED, ports::PICTURES_AT_ONCE};
use crate::domain::{
    attached_message,
    indexing::FolderProgress,
    mail_identity::assign_attachment_ids,
    message::{Message, decode_web_base64, pieces::Piece},
    remote_sync::identity_of,
};
use crate::infrastructure::{
    attach::parse_message,
    providers::gmail::{mail_cache_download::{attachment_from_original, parse_downloaded_content}, mail_index_source::parse_content},
    refused_sign_in,
};
use crate::model::{Account, Email};
use serde_json::Value;
use std::{
    borrow::Cow,
    collections::{HashMap, VecDeque},
    sync::{Arc, Mutex, MutexGuard, PoisonError, Weak, atomic::{AtomicBool, Ordering}},
    time::{Duration, Instant},
};

/// Of the texts a message shows, what is asked for by itself when Gmail does not send it with the rest. As over IMAP.
const TEXTS: u64 = 2 * 1024 * 1024;
/// How many messages stay in memory, and how many bytes of them: those a person asked for, and those read for the index,
/// which never take the place of the first.
const KEPT: [(usize, usize); 2] = [(8, 16 * 1024 * 1024), (2, 4 * 1024 * 1024)];
const KEPT_FOR: Duration = Duration::from_secs(600);
/// So many files cost as much as the whole message, which has the others too.
const FILES_OF_A_WHOLE: usize = 3;
/// For so many seconds a message is new, and does not wait for what the history leaves of the bytes of a day.
const NEW_FOR: i64 = 86_400;
/// The largest message read for the index, as over IMAP.
const INDEXED: usize = 32 * 1024 * 1024;

#[derive(Clone)]
enum Content {
    /// With every text the message shows.
    Pieces(Arc<Piece>),
    /// The very bytes Gmail has: they hold the pieces too.
    Original(Arc<Vec<u8>>),
}

struct Kept {
    mailbox: String,
    id: u64,
    content: Content,
    bytes: usize,
    at: Instant,
}

/// What was read last.
#[derive(Default)]
pub struct Shelf {
    kept: [Mutex<VecDeque<Kept>>; 2],
    turns: Mutex<HashMap<(String, u64), Weak<Mutex<()>>>>,
}

fn locked<T>(lock: &Mutex<T>) -> MutexGuard<'_, T> {
    lock.lock().unwrap_or_else(PoisonError::into_inner)
}

impl Shelf {
    fn find(&self, mailbox: &str, id: u64, whole: bool) -> Option<Content> {
        self.kept.iter().find_map(|kept| {
            let mut kept = locked(kept);
            kept.retain(|one| one.at.elapsed() < KEPT_FOR);
            let found = kept.iter().find(|one| one.id == id && one.mailbox == mailbox)?;
            (!whole || matches!(found.content, Content::Original(_))).then(|| found.content.clone())
        })
    }
    fn keep(&self, urgency: Urgency, mailbox: &str, id: u64, content: &Content) {
        let place = usize::from(urgency == Urgency::Background);
        let (messages, room) = KEPT[place];
        let bytes = match content {
            Content::Pieces(root) => root.held(),
            Content::Original(raw) => raw.len(),
        };
        if bytes > room {
            return;
        }
        let mut kept = locked(&self.kept[place]);
        kept.retain(|one| one.id != id || one.mailbox != mailbox);
        kept.push_back(Kept { mailbox: mailbox.into(), id, content: content.clone(), bytes, at: Instant::now() });
        while kept.len() > messages || kept.iter().map(|one| one.bytes).sum::<usize>() > room {
            kept.pop_front();
        }
    }
    /// The requests for one message go one at a time: the second finds what the first has read.
    fn turn(&self, mailbox: &str, id: u64) -> Arc<Mutex<()>> {
        let mut turns = locked(&self.turns);
        turns.retain(|_, turn| turn.strong_count() > 0);
        let turn = turns.get(&(mailbox.to_owned(), id)).and_then(Weak::upgrade).unwrap_or_default();
        turns.insert((mailbox.to_owned(), id), Arc::downgrade(&turn));
        turn
    }
}

/// The message as Gmail names it. By its headers alone nobody can say which one it is.
pub(super) fn identity(email: &Email) -> AppResult<u64> {
    email.remote_global_id.ok_or_else(|| AppError::new("identity_unverified", "Qamille does not know yet which message of Gmail this is. Synchronize the account and try again."))
}

/// The base64 text of an answer, read where it is: a second copy of a large message would weigh as much as the first.
fn decoded(body: &[u8]) -> AppResult<Vec<u8>> {
    #[derive(serde::Deserialize)]
    struct Text<'a> {
        #[serde(borrow, default, alias = "raw")]
        data: Cow<'a, str>,
    }
    let text: Text = serde_json::from_slice(body).map_err(|_| unreadable())?;
    decode_web_base64(&text.data).ok_or_else(unreadable)
}

fn piece(node: &Value) -> AppResult<Piece> {
    let mime = node["mimeType"].as_str().unwrap_or("text/plain").to_ascii_lowercase();
    let body = &node["body"];
    let content = body["data"].as_str().map_or(Some(Vec::new()), decode_web_base64).ok_or_else(unreadable)?;
    Ok(Piece {
        headers: items(&node["headers"]).map(|one| (text(&one["name"]), text(&one["value"]))).collect(),
        size: body["size"].as_u64().unwrap_or(content.len() as u64),
        apart: body["attachmentId"].as_str().filter(|_| content.is_empty()).map(str::to_owned),
        // The parts of an attached message belong to that message.
        pieces: if mime == "message/rfc822" { Vec::new() } else { items(&node["parts"]).map(piece).collect::<AppResult<_>>()? },
        content,
        mime,
    })
}

/// The files of a message in the order they are listed, each with its Content-ID.
fn files(root: &Piece) -> AppResult<Vec<(Option<String>, &Piece)>> {
    let raw = root.assemble();
    let message = Message::parse(&raw).ok_or_else(unreadable)?;
    message.files().map(|part| Ok((part.content_id().map(str::to_owned), root.at(&part.section()).ok_or_else(unreadable)?))).collect()
}

/// `email` with its text and the list of its files.
fn opened(content: &Content, email: &Email) -> AppResult<Email> {
    let parsed = |raw: &[u8]| Message::parse(raw).map(|message| message.email(email.id, email.account_id)).ok_or_else(unreadable);
    let mut read = match content {
        Content::Original(raw) => parsed(raw)?,
        Content::Pieces(root) => {
            let mut read = parsed(&root.assemble())?;
            for (file, (_, piece)) in read.attachments.iter_mut().zip(files(root)?) {
                file.size = piece.size;
            }
            read
        }
    };
    assign_attachment_ids(email, &mut read.attachments);
    Ok(Email { body: read.body, body_html: read.body_html, attachments: read.attachments, remote_only: false, ..email.clone() })
}

impl GmailApi {
    /// What the message holds, from memory when it was just read; `whole` for its original.
    fn content(&self, call: &Call, id: u64, whole: bool) -> AppResult<Content> {
        let mailbox = Payer::of(call.account).mailbox().to_owned();
        if let Some(content) = self.shelf.find(&mailbox, id, whole) {
            return Ok(content);
        }
        let turn = self.shelf.turn(&mailbox, id);
        let turn = locked(&turn);
        if let Some(content) = self.shelf.find(&mailbox, id, whole) {
            return Ok(content);
        }
        // The index can wait for its quota: whoever opens the message meanwhile does not wait with it.
        let _turn = (call.urgency == Urgency::Interactive).then_some(turn);
        let content = if whole {
            self.raw(call, id)?
        } else {
            let message = self.read(call, Method::Message, &format!("/messages/{id:x}?format=full"))?;
            self.complete(call, id, &message)?
        };
        self.shelf.keep(call.urgency, &mailbox, id, &content);
        Ok(content)
    }

    fn raw(&self, call: &Call, id: u64) -> AppResult<Content> {
        let raw = decoded(&self.answer(call, Method::Original, &format!("/messages/{id:x}?format=raw"))?.body)?;
        if raw.is_empty() { Err(unreadable()) } else { Ok(Content::Original(Arc::new(raw))) }
    }

    fn original(&self, call: &Call, id: u64) -> AppResult<Arc<Vec<u8>>> {
        match self.content(call, id, true)? {
            Content::Original(raw) => Ok(raw),
            Content::Pieces(_) => Err(unreadable()),
        }
    }

    /// The pieces of `message`, with the texts it shows also when Gmail sends them apart.
    fn complete(&self, call: &Call, id: u64, message: &Value) -> AppResult<Content> {
        if !message["payload"].is_object() {
            return Err(unreadable());
        }
        let mut root = piece(&message["payload"])?;
        let shown = Message::parse(&root.assemble()).ok_or_else(unreadable)?.shown();
        let (mut room, mut ready, mut left_out) = (TEXTS, false, false);
        for section in shown {
            let Some(piece) = root.at(&section).filter(|piece| piece.mime.starts_with("text/")) else { continue };
            let Some(apart) = &piece.apart else {
                if piece.content.is_empty() && piece.size > 0 {
                    // Neither the text nor a way to ask for it.
                    return self.raw(call, id);
                }
                ready |= !piece.content.is_empty();
                continue;
            };
            if piece.size > room {
                left_out = true;
                continue;
            }
            room -= piece.size;
            let content = self.part(call, id, apart)?;
            root.fill(&section, content);
            ready = true;
        }
        if left_out && !ready {
            return Err(AppError::external("Message text exceeds the 2 MiB reader budget. Download the original message to read it."));
        }
        Ok(Content::Pieces(Arc::new(root)))
    }

    fn part(&self, call: &Call, id: u64, apart: &str) -> AppResult<Vec<u8>> {
        decoded(&self.answer(call, Method::Attachment, &format!("/messages/{id:x}/attachments/{}", token(apart)?))?.body)
    }

    /// The bytes of one file. `None` when only the original has them.
    fn piece(&self, call: &Call, id: u64, piece: &Piece) -> AppResult<Option<Vec<u8>>> {
        let Some(apart) = &piece.apart else {
            return Ok(Some(piece.content.clone()).filter(|content| !content.is_empty()));
        };
        match self.part(call, id, apart) {
            Ok(bytes) => Ok(Some(bytes)),
            // Gmail gives a file a new name every time, and may have forgotten this one.
            Err(error) if error.code == "not_found" || error.message.starts_with("http status: 400") => Ok(None),
            Err(error) => Err(error),
        }
    }

    fn attachment(&self, call: &Call, email: &Email, attachment_id: u64) -> AppResult<Vec<u8>> {
        let id = identity(email)?;
        let content = self.content(call, id, false)?;
        if let Content::Pieces(root) = &content {
            let position = opened(&content, email)?.attachments.iter().position(|file| file.id == attachment_id);
            let missing = || AppError::external("The attachment is no longer in this message");
            let (_, piece) = files(root)?.into_iter().nth(position.ok_or_else(missing)?).ok_or_else(missing)?;
            if let Some(bytes) = self.piece(call, id, piece)? {
                return Ok(bytes);
            }
        }
        let raw = self.original(call, id)?;
        attachment_from_original(&raw, email, attachment_id).map_err(AppError::external)
    }

    /// `attached_message::pictures`, asking for those files alone when it costs less.
    fn pictures(&self, call: &Call, email: &Email, ids: &[String]) -> AppResult<Vec<(String, Vec<u8>)>> {
        let id = identity(email)?;
        let of_whole = |raw: &[u8]| Ok(attached_message::pictures(raw, ids, PICTURES_AT_ONCE));
        let root = match self.content(call, id, false)? {
            Content::Original(raw) => return of_whole(&raw),
            Content::Pieces(root) => root,
        };
        let mut named: HashMap<String, &Piece> = HashMap::new();
        for (name, piece) in files(&root)? {
            if let Some(name) = name {
                named.entry(name).or_insert(piece);
            }
        }
        let (mut wanted, mut used) = (Vec::new(), 0);
        for name in ids {
            let Some(piece) = named.get(name) else { continue };
            used += piece.size;
            if !wanted.is_empty() && used > PICTURES_AT_ONCE as u64 {
                break;
            }
            wanted.push((name, *piece));
        }
        let to_ask = wanted.iter().filter(|(_, piece)| piece.content.is_empty()).count();
        if to_ask >= FILES_OF_A_WHOLE && root.weight() <= PICTURES_AT_ONCE as u64 {
            return of_whole(&self.original(call, id)?);
        }
        let mut found = Vec::new();
        for (name, piece) in wanted {
            match self.piece(call, id, piece)? {
                Some(bytes) => found.push((name.clone(), bytes)),
                None => return of_whole(&self.original(call, id)?),
            }
        }
        Ok(found)
    }

    /// Every message of the conversation of `email`, oldest first. The drafts are not part of it yet.
    fn conversation(&self, call: &Call, email: &Email) -> AppResult<Vec<Email>> {
        let thread = if email.remote_thread.is_empty() {
            text(&self.read(call, Method::Headers, &format!("/messages/{:x}?format=minimal", identity(email)?))?["threadId"])
        } else {
            email.remote_thread.clone()
        };
        let answer = self.read(call, Method::Thread, &format!("/threads/{}?format=full", token(&thread)?))?;
        let mut emails = Vec::new();
        for message in items(&answer["messages"]) {
            let Some(listed) = call.account.remote.row(row(message, call.account.id)?) else { continue };
            let id = message["id"].as_str().and_then(identity_of).ok_or_else(unreadable)?;
            let read = opened(&self.complete(call, id, message)?, &Email { id: emails.len() as u64 + 1, ..listed })?;
            emails.push(read);
        }
        if emails.is_empty() {
            return Err(AppError::external("The conversation is no longer available on the server"));
        }
        emails.sort_by_key(|email| (email.date, email.id));
        Ok(emails)
    }
}

impl ApiGateway {
    pub(super) fn message(&self, account: &Account, email: &Email) -> AppResult<Email> {
        refused_sign_in::attempt(account, || opened(&self.api.content(&Call::interactive(account), identity(email)?, false)?, email))
    }
    /// With the text of its files too.
    pub(super) fn whole_message(&self, account: &Account, email: &Email) -> AppResult<Email> {
        refused_sign_in::attempt(account, || {
            let raw = self.api.original(&Call::interactive(account), identity(email)?)?;
            parse_downloaded_content(&raw, email, true).map_err(AppError::external)
        })
    }
    pub(super) fn attachment(&self, account: &Account, email: &Email, attachment_id: u64) -> AppResult<Vec<u8>> {
        refused_sign_in::attempt(account, || self.api.attachment(&Call::interactive(account), email, attachment_id))
    }
    pub(super) fn pictures(&self, account: &Account, email: &Email, ids: &[String]) -> AppResult<Vec<(String, Vec<u8>)>> {
        refused_sign_in::attempt(account, || self.api.pictures(&Call::interactive(account), email, ids))
    }
    pub(super) fn untouched(&self, account: &Account, emails: &[Email]) -> AppResult<Vec<Vec<u8>>> {
        let whole = |email: &Email| self.api.original(&Call::long(account), identity(email)?).map(Arc::unwrap_or_clone);
        refused_sign_in::attempt(account, || emails.iter().map(whole).collect())
    }
    /// With its files saved beside those of the other messages. Nobody waits for it.
    pub(super) fn saved(&self, account: &Account, email: &Email) -> AppResult<Email> {
        refused_sign_in::attempt(account, || {
            let raw = self.api.original(&Call::spare(account), identity(email)?)?;
            let saved = parse_message(&raw, email.id, email.account_id, &self.attachments).ok_or_else(unreadable)?;
            // Without its page the message would be downloaded again and again.
            if saved.page.is_none() { Err(AppError::storage("The downloaded message could not be saved on this computer")) } else { Ok(saved) }
        })
    }
    pub(super) fn conversation(&self, account: &Account, email: &Email) -> AppResult<Vec<Email>> {
        refused_sign_in::attempt(account, || self.api.conversation(&Call::long(account), email))
    }
}

/// The contents for the local index. The inventory lists the messages, so no folder is read again for it.
impl IndexSource for ApiGateway {
    fn folders(&self, _account: &Account) -> AppResult<Vec<FolderProgress>> {
        Ok(vec![FolderProgress { name: "Gmail".into(), role: "Archive".into(), complete: true, view: true, ..Default::default() }])
    }
    fn open(&self, account: &Account) -> AppResult<Option<Box<dyn IndexSession>>> {
        Ok(Some(Box::new(Contents { api: self.api.clone(), account: account.clone(), since: Instant::now() })))
    }
}

struct Contents {
    api: Arc<GmailApi>,
    account: Account,
    since: Instant,
}
impl Contents {
    fn read(&self, email: &Email, cancel: &AtomicBool) -> AppResult<IndexContent> {
        // The other accounts go on while this one waits for its quota.
        let history = self.api.clock.now() / 1000 - email.date > NEW_FOR;
        let call = Call::spare(&self.account).unless(cancel).of_history(history);
        let raw = refused_sign_in::attempt(&self.account, || self.api.original(&call, identity(email)?)).map_err(|error| {
            if cancel.load(Ordering::Relaxed) {
                AppError::new("index_paused", "Indexing paused")
            } else if error.code == PAUSED {
                AppError::new(PROVIDER_PAUSED, error.message)
            } else {
                error
            }
        })?;
        if raw.len() > INDEXED {
            return Err(AppError::new("index_content_limit", "Message exceeds the 32 MiB temporary download budget; contents not indexed"));
        }
        std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| parse_content(&raw, email)))
            .unwrap_or_else(|_| Err(AppError::new("index_panic", "Indexing stopped on this message: unreadable MIME")))
    }
}
impl IndexSession for Contents {
    fn next_batch(&mut self, folder: &FolderProgress, _max: usize, _cancel: &AtomicBool) -> AppResult<IndexBatch> {
        Ok(IndexBatch { progress: FolderProgress { complete: true, ..folder.clone() }, emails: Vec::new() })
    }
    fn contents(&mut self, emails: &[Email], cancel: &AtomicBool) -> Vec<AppResult<IndexContent>> {
        let mut stopped: Option<AppError> = None;
        let mut unanswered = 0;
        let mut results = Vec::new();
        for email in emails {
            let result = match &stopped {
                Some(error) => Err(error.clone()),
                None => self.read(email, cancel),
            };
            // What is not of this message alone stops the others too: they are not asked for.
            if let Err(error) = &result {
                unanswered = if error.code == "external" { unanswered + 1 } else { 0 };
                let whole = matches!(error.code, "index_paused" | PROVIDER_PAUSED | "sign_in_expired" | "gmail_permission_missing" | "gmail_api_disabled" | "gmail_domain_policy");
                if whole || unanswered == 2 {
                    stopped = Some(error.clone());
                }
            } else {
                unanswered = 0;
            }
            results.push(result);
        }
        results
    }
    /// As long as a connection over IMAP: then the credentials are read again.
    fn expired(&self) -> bool {
        self.since.elapsed() >= KEPT_FOR
    }
}
