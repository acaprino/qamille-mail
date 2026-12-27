//! Indexing one message: its words and its vectors are prepared outside every lock and written
//! together at the end, so that the work and what a failure loses are one document, not a mailbox.
use super::{rag, vector_index::{self, Passage, Segment, VectorIndex}};
use crate::{
    application::{AppError, AppResult, compute::{self, ComputeGateway, EmbeddingItem, codes}, indexing_ports::*},
    domain::embedding::{EmbeddingProfile, Role},
    model::{Email, Store},
};
use sha2::{Digest, Sha256};
use std::{collections::HashMap, path::Path, sync::{Mutex, PoisonError, atomic::{AtomicBool, Ordering}}, time::Instant};

/// Text sent in one request to be cut into passages.
const WINDOW_BYTES: usize = 200_000;
/// Most of a subject that goes with each passage.
const TITLE_BYTES: usize = 1024;
/// Most memory for the vectors of one message.
const WORKING_BYTES: u64 = 8 * 1024 * 1024;

pub fn source_text(email: &Email) -> String {
    format!("Subject: {}\nFrom: {} <{}>\nTo: {}\nCc: {}\nDate: {}\nAttachments: {}\n\n{}",
        email.subject, email.from_name, email.from_addr, email.to.join(", "), email.cc.join(", "), email.date,
        email.attachments.iter().map(|attachment| attachment.name.as_str()).collect::<Vec<_>>().join(", "), email.body)
}
/// A pause says nothing about the message, so it must never use up its attempts (INV-3). A
/// device the server no longer knows (`401`, A8) and a server with another model (D4) stop the
/// account's indexing without touching the message either.
fn embed_error(error: AppError) -> AppError {
    match error.code {
        codes::PROFILE_CHANGED | codes::MODEL_MISMATCH | codes::INVALID_ANSWER => error,
        codes::UNAUTHORIZED => AppError::new(COMPUTE_UNAUTHORIZED, error.message),
        code if compute::is_transient(code) => AppError::new(PAUSED_BY_SERVER, error.message),
        _ => AppError::external(error.message),
    }
}
/// The indexing code of a `401` from the compute server after sign-in.
pub const COMPUTE_UNAUTHORIZED: &str = "compute_unauthorized";
/// The indexing code of a wait: the message is tried again and loses no attempt.
const PAUSED_BY_SERVER: &str = "index_transient";

fn stopped(cancel: &AtomicBool) -> AppResult<()> {
    if cancel.load(Ordering::Relaxed) { Err(AppError::new("index_paused", "Indexing paused")) } else { Ok(()) }
}

/// `text` up to `limit` bytes, on a character boundary.
fn cut(text: &str, limit: usize) -> &str {
    let mut end = limit.min(text.len());
    while !text.is_char_boundary(end) { end -= 1; }
    &text[..end]
}

/// What identifies an input of the model: the same one gives the same vector again.
fn input_hash(kind: &str, title: &str, content: &[u8]) -> [u8; 32] {
    let mut hash = Sha256::new();
    for part in [kind.as_bytes(), title.as_bytes()] {
        hash.update((part.len() as u64).to_le_bytes());
        hash.update(part);
    }
    hash.update(content);
    hash.finalize().into()
}

pub fn index_document(content: &IndexContent, cancel: &AtomicBool, compute: &dyn ComputeGateway, room: &Room) -> AppResult<DocumentIndexReport> {
    let root = Store::data_dir();
    let result = match embed_document(&root, content, cancel, compute, room) {
        // The server changed its model halfway: nothing of the work done so far can be mixed with
        // the new one's. Once more from the start, if its vectors can still be compared.
        Err(error) if error.code == codes::PROFILE_CHANGED => embed_document(&root, content, cancel, compute, room),
        result => result,
    };
    result.map_err(|error| match error.code {
        // Vectors that cannot be read are set aside by the next maintenance.
        codes::PROFILE_CHANGED | compute::INDEX_UNREADABLE => AppError::new(PAUSED_BY_SERVER, error.message),
        _ => error,
    })
}

fn embed_document(root: &Path, content: &IndexContent, cancel: &AtomicBool, compute: &dyn ComputeGateway, room: &Room) -> AppResult<DocumentIndexReport> {
    let email = &content.email;
    let mut report = DocumentIndexReport { indexed: false, warnings: content.warnings.clone() };
    let profile = compute.embedding_profile().map_err(embed_error)?;
    let index = VectorIndex::open(root, email.account_id)?;
    if let Some(index) = &index {
        index.check(&profile.space)?;
    }
    // A row that cannot be read is written again.
    let saved = index.and_then(|index| index.segment(email.id).ok().flatten()).filter(|saved| saved.space == profile.space);
    if let Some(saved) = &saved
        && !saved.content_hash.is_empty()
        && saved.content_hash == email.remote_content_hash
        && (saved.missing_images == 0 || !profile.images)
    {
        // The vectors are there: only the words were missing, or of an older index.
        commit(root, email, None, room)?;
        report.indexed = true;
        return Ok(report);
    }
    let mut work = Work { profile: &profile, compute, cancel, title: cut(&email.subject, TITLE_BYTES), saved: saved.as_ref(), passages: Vec::new(), warnings: Vec::new() };
    work.text(0, &source_text(email))?;
    for attachment in &email.attachments {
        if let Some(text) = &attachment.inline_text { work.text(attachment.id, text)?; }
    }
    let mut missing_images = 0;
    for media in &content.media {
        missing_images += u32::from(!work.media(media)?);
    }
    report.warnings.extend(std::mem::take(&mut work.warnings));
    let segment = Segment {
        email: email.id,
        space: profile.space.clone(),
        chunker_id: profile.chunker_id.clone(),
        content_hash: email.remote_content_hash.clone(),
        missing_images,
        passages: work.passages,
    };
    if segment.passages.is_empty() { return Err(AppError::new("index_content_unreadable", "No indexable content was found")); }
    commit(root, email, Some(&segment), room)?;
    report.indexed = true;
    Ok(report)
}

/// The vectors of one message in the making, all asked with one profile. The ones that the message
/// already has for the same input are used again.
struct Work<'a> {
    profile: &'a EmbeddingProfile,
    compute: &'a dyn ComputeGateway,
    cancel: &'a AtomicBool,
    title: &'a str,
    /// What the message has now, of the same space.
    saved: Option<&'a Segment>,
    passages: Vec<Passage>,
    warnings: Vec<String>,
}
impl Work<'_> {
    fn known(&self, input_hash: &[u8; 32]) -> Option<Vec<f32>> {
        let known = self.saved?.passages.iter().find(|passage| passage.input_hash == *input_hash)?;
        Some(known.vector.clone())
    }
    /// Every passage of one source.
    fn text(&mut self, attachment_id: u64, text: &str) -> AppResult<()> {
        let source_hash: [u8; 32] = Sha256::digest(text.as_bytes()).into();
        let hash = |piece: &str, title: &str| input_hash("document", title, piece.as_bytes());
        // The same source cut the same way: nothing to ask.
        if let Some(saved) = self.saved.filter(|saved| saved.chunker_id == self.profile.chunker_id) {
            let kept: Vec<Passage> = saved.passages.iter().filter(|passage| passage.attachment_id == attachment_id && passage.source_hash == source_hash).cloned().collect();
            let same = |passage: &Passage| text.get(passage.start as usize..passage.end as usize).is_some_and(|piece| hash(piece, self.title) == passage.input_hash);
            if !kept.is_empty() && kept.iter().all(same) {
                self.passages.extend(kept);
                return self.check_size();
            }
        }
        // Process every bounded window, rather than silently truncating long text.
        let mut offset = 0;
        while offset < text.len() {
            stopped(self.cancel)?;
            let window = cut(&text[offset..], WINDOW_BYTES);
            let pieces = self.compute.chunk_text(self.profile, window).map_err(embed_error)?;
            for batch in pieces.chunks(self.profile.batch.max(1)) {
                stopped(self.cancel)?;
                let mut asked = Vec::new();
                for range in batch {
                    let piece = window.get(range.clone()).ok_or_else(|| compute::invalid_answer("a passage outside its text"))?;
                    if self.title.len() + piece.len() > self.profile.input_bytes {
                        self.warnings.push("A passage is longer than the search service accepts".into());
                        continue;
                    }
                    let input_hash = hash(piece, self.title);
                    let start = offset + range.start;
                    let vector = self.known(&input_hash).unwrap_or_default();
                    if vector.is_empty() { asked.push((self.passages.len(), EmbeddingItem { title: self.title, text: piece })); }
                    self.passages.push(Passage { attachment_id, start: start as u32, end: (start + piece.len()) as u32, source_hash, input_hash, vector });
                }
                if !asked.is_empty() {
                    let items: Vec<EmbeddingItem> = asked.iter().map(|(_, item)| *item).collect();
                    let vectors = self.compute.embed(self.profile, Role::Document, &items).map_err(embed_error)?;
                    if vectors.len() != asked.len() { return Err(compute::invalid_answer("another number of vectors")); }
                    for ((position, _), vector) in asked.iter().zip(vectors) { self.passages[*position].vector = vector; }
                }
                self.check_size()?;
            }
            offset += window.len();
        }
        Ok(())
    }
    /// One part that is not text; `false`: an image that this service cannot embed.
    fn media(&mut self, media: &IndexMedia) -> AppResult<bool> {
        stopped(self.cancel)?;
        if !media.mime.starts_with("image/") {
            self.warnings.push(format!("Unsupported embedding modality: {}", media.mime));
            return Ok(true);
        }
        let input_hash = input_hash("image", &media.mime, &media.bytes);
        let vector = match self.known(&input_hash) {
            Some(vector) => vector,
            None if !self.profile.images => return Ok(false),
            None => match self.compute.embed_image(self.profile, &media.mime, &media.bytes) {
                Ok(vector) => vector,
                Err(error) if compute::is_transient(error.code) || matches!(error.code, codes::UNAUTHORIZED | codes::INVALID_ANSWER) => return Err(embed_error(error)),
                // A bad image costs only that image, never the message.
                Err(error) => {
                    self.warnings.push(format!("Image part {}: {}", media.attachment_id, error.message));
                    return Ok(true);
                }
            },
        };
        self.passages.push(Passage { attachment_id: media.attachment_id, start: 0, end: 0, source_hash: Sha256::digest(&media.bytes).into(), input_hash, vector });
        self.check_size()?;
        Ok(true)
    }
    fn check_size(&self) -> AppResult<()> {
        if vector_index::segment_bytes(self.passages.len(), self.profile.space.dimensions) > WORKING_BYTES {
            return Err(AppError::new("index_content_limit", "Message exceeds the 8 MiB vector working budget; source preserved"));
        }
        Ok(())
    }
}

/// What each account takes on this computer. Measuring it reads the whole mailbox, so the
/// measure is kept for as long as the store trusts its own, with what is indexed meanwhile added.
#[derive(Default)]
pub struct Room(Mutex<HashMap<u32, (Instant, u64)>>);
impl Room {
    /// Writes the vectors of `email`, when there are new ones, then its words, if the account's
    /// limit leaves room for both. The vectors go first: if the program stops in between, the next
    /// pass finds them and asks for nothing again. Only a measure made now refuses: mail may have
    /// been removed since the last.
    fn write(&self, root: &Path, store: &Store, email: &Email, vectors: Option<&Segment>) -> AppResult<()> {
        let account = store.account(email.account_id).ok_or_else(|| AppError::missing("Account"))?;
        let publish = || vectors.map_or(Ok(()), |segment| vector_index::publish(root, account.id, segment));
        let Some(limit) = account.storage_policy.admission_limit_bytes() else {
            publish()?;
            return super::lexical_index::write(root, email, None);
        };
        let before = super::lexical_index::file_bytes(root, account.id);
        // The usage after the vectors: what they replace is given back.
        let write = |used: u64| -> AppResult<u64> {
            let more = match vectors {
                Some(segment) => segment.bytes().saturating_sub(vector_index::bytes_of(root, account.id, email.id)?),
                None => 0,
            };
            let used = used.saturating_add(more);
            let left = limit.checked_sub(used).ok_or_else(|| AppError::new("storage_full", "Indexing paused: increase this account's storage limit to index more mail"))?;
            publish()?;
            super::lexical_index::write(root, email, Some(left))?;
            Ok(used)
        };
        let mut measures = self.0.lock().unwrap_or_else(PoisonError::into_inner);
        let known = measures.remove(&account.id).filter(|(at, _)| at.elapsed() < super::sqlite_store::USAGE_TTL);
        let written = known.map(|(at, used)| write(used).map(|used| (at, used)));
        let (at, used) = match written {
            Some(Ok(measure)) => measure,
            Some(Err(error)) if error.code != "storage_full" => return Err(error),
            _ => {
                let at = Instant::now();
                (at, write(measured(root, store, account.id)?)?)
            }
        };
        let grown = super::lexical_index::file_bytes(root, account.id).saturating_sub(before);
        measures.insert(account.id, (at, used.saturating_add(grown)));
        Ok(())
    }
}
fn measured(root: &Path, store: &Store, account: u32) -> AppResult<u64> {
    let index = rag::message_index_bytes(root, store)?;
    let drafts = super::repository::draft_storage_bytes(root, store)?;
    crate::domain::storage::used_bytes(store, account, &index, &drafts)?.ok_or_else(|| AppError::missing("Account"))
}
/// Writes the word index of one message without vectors (no search model yet).
pub fn index_lexical(content: &IndexContent, cancel: &AtomicBool, room: &Room) -> AppResult<DocumentIndexReport> {
    stopped(cancel)?;
    commit(&Store::data_dir(), &content.email, None, room)?;
    Ok(DocumentIndexReport { indexed: true, warnings: content.warnings.clone() })
}
/// Writes what was prepared, if the message is still the one it was prepared from.
fn commit(root: &Path, email: &Email, vectors: Option<&Segment>, room: &Room) -> AppResult<()> {
    let _lock = vector_index::lock(root)?;
    // The active engine decides the source (Task 4.3); the caller holds
    // `store.lock`, so no repository locking happens here.
    let store = super::store_migration::read_active_store(root)?;
    let current = store.email(email.id).filter(|current| current.account_id == email.account_id && !current.storage_evicted)
        .ok_or_else(|| AppError::new("index_source_changed", "Message was removed while indexing"))?;
    if current.remote_content_hash != email.remote_content_hash { return Err(AppError::new("index_source_changed", "Message changed while indexing")); }
    room.write(root, &store, email, vectors)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::domain::{model::Account, storage::StorageLimit};
    use std::path::PathBuf;

    fn mailbox(name: &str) -> (PathBuf, Store) {
        let root = std::env::temp_dir().join(format!("qamille-room-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        std::fs::create_dir_all(&root).unwrap();
        let mut store = Store::default();
        store.accounts.push(Account { id: 1, ..Default::default() });
        for id in 1..=4 {
            store.emails.push(Email { id, account_id: 1, subject: format!("Messaggio {id}"), body: format!("parola{id} ").repeat(4_000), ..Default::default() });
        }
        (root, store)
    }

    #[test]
    fn the_account_is_measured_once_and_what_is_indexed_is_added() {
        let (root, store) = mailbox("once");
        let room = Room::default();
        room.write(&root, &store, &store.emails[0], None).unwrap();
        let first = room.0.lock().unwrap()[&1].0;
        for email in store.emails.iter().skip(1) {
            room.write(&root, &store, email, None).unwrap();
        }
        let (at, used) = room.0.lock().unwrap()[&1];
        assert_eq!(at, first, "one measure for every message");
        assert_eq!(used, measured(&root, &store, 1).unwrap(), "the growth of the index is counted");
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn an_old_measure_never_refuses_and_a_full_account_does() {
        let (root, mut store) = mailbox("full");
        let room = Room::default();
        room.0.lock().unwrap().insert(1, (Instant::now(), u64::MAX));
        room.write(&root, &store, &store.emails[0], None).expect("there is room: the mail was removed since");
        let size = super::super::lexical_index::file_bytes(&root, 1);
        store.accounts[0].storage_policy.limit = StorageLimit::Limited { max_bytes: 10_000 };
        let error = room.write(&root, &store, &store.emails[1], None).unwrap_err();
        assert_eq!(error.code, "storage_full");
        assert_eq!(super::super::lexical_index::file_bytes(&root, 1), size, "nothing was written");
        let _ = std::fs::remove_dir_all(&root);
    }
}
