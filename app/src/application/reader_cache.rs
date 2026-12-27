//! What the reader keeps in memory for this session, one budget for all of it: the texts the person
//! opened and, apart, at most two neighbours prepared from this computer
//! (docs/specs/2026-12-27-posta-uso-quotidiano-design.md, section 1). Nothing here reaches the store.
//!
//! The opened texts come first: some were downloaded, and dropping one to prepare a neighbour would
//! cost a download later. A preparation only takes the room they leave.
use crate::domain::mail_identity::content_revision;
use crate::domain::model::Email;
use std::collections::VecDeque;

const MIB: usize = 1024 * 1024;
const MAX_BYTES: usize = 16 * MIB;
const MAX_OPENED: usize = 20;
pub const PRELOAD_ENTRIES: usize = 2;
pub const PRELOAD_ENTRY_BYTES: usize = 4 * MIB;
pub const PRELOAD_BYTES: usize = PRELOAD_ENTRIES * PRELOAD_ENTRY_BYTES;

/// Which text a neighbour is. The profile is the service itself: one per data folder.
#[derive(Clone, Debug, PartialEq, Eq)]
pub(super) struct PreloadKey {
    pub view: String,
    pub account_id: u32,
    pub id: u64,
    pub revision: String,
    pub members_revision: String,
}

/// What the preparation did in this session. Counts and sizes only.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct PreloadStats {
    /// Neighbours read from this computer and kept.
    pub prepared: u64,
    /// Explicit openings that found their text prepared.
    pub reused: u64,
    /// Neighbours with nothing to prepare here: too large, or only on the server.
    pub skipped: u64,
    /// Prepared texts dropped before anybody opened them.
    pub discarded: u64,
    /// Bytes held now, those of a preparation in progress included.
    pub bytes: usize,
    pub peak_bytes: usize,
}

/// Text, HTML, names and addresses, and the files whose text came with the message.
fn size(email: &Email) -> usize {
    let lists = [&email.to, &email.cc, &email.reply_to_addresses, &email.references, &email.labels];
    email.body.len() + email.body_html.len()
        + email.subject.len() + email.from_name.len() + email.from_addr.len()
        + lists.into_iter().flatten().map(String::len).sum::<usize>()
        + email.attachments.iter().map(|a| {
            a.name.len() + a.path.as_ref().map_or(0, String::len) + a.inline_text.as_ref().map_or(0, String::len)
        }).sum::<usize>()
}

fn same_text(cached: &Email, email: &Email) -> bool {
    cached.id == email.id && cached.account_id == email.account_id
        && cached.remote_global_id == email.remote_global_id
        // The search index records the hash of a message already open: same message, first hash.
        && (cached.remote_content_hash.is_empty() || cached.remote_content_hash == email.remote_content_hash)
        && cached.message_id == email.message_id
        && cached.uid == email.uid && cached.remote_folder == email.remote_folder
        && cached.remote_uid_validity == email.remote_uid_validity
}

#[derive(Default)]
pub(super) struct ReaderCache {
    opened: VecDeque<Email>,
    prepared: Vec<(PreloadKey, Email)>,
    /// Bytes promised to preparations still reading.
    reserved: usize,
    /// The last generation the page asked for: a request that arrives late changes nothing.
    generation: u64,
    /// The neighbours of that generation, none during a pause: only their texts are kept.
    wanted: Vec<PreloadKey>,
    /// Grows whenever the work in progress stops being wanted.
    epoch: u64,
    paused: u8,
    stats: PreloadStats,
}

impl ReaderCache {
    /// The text of `email` when it is still the one kept. A prepared one becomes an opened one.
    pub fn open(&mut self, email: &Email) -> Option<Email> {
        if let Some(at) = self.opened.iter().position(|cached| same_text(cached, email)) {
            let cached = self.opened.remove(at)?;
            self.opened.push_back(cached.clone());
            return Some(cached);
        }
        let at = self.prepared.iter().position(|(key, _)| key.id == email.id)?;
        let (key, prepared) = self.prepared.remove(at);
        if key.account_id != email.account_id || key.revision != content_revision(email) {
            self.stats.discarded += 1;
            return None;
        }
        self.stats.reused += 1;
        self.remember(&prepared);
        Some(prepared)
    }

    pub fn holds(&self, email: &Email) -> bool {
        self.opened.iter().any(|cached| same_text(cached, email))
    }

    /// Keeps a text the person opened. It takes the room of a neighbour, then of the oldest texts.
    pub fn remember(&mut self, email: &Email) {
        let size = size(email);
        self.opened.retain(|cached| cached.id != email.id);
        if size + self.reserved > MAX_BYTES {
            return;
        }
        while self.opened.len() >= MAX_OPENED {
            self.opened.pop_front();
        }
        while self.bytes() + size > MAX_BYTES {
            if self.prepared.pop().is_some() {
                self.stats.discarded += 1;
            } else if self.opened.pop_front().is_none() {
                return;
            }
        }
        self.opened.push_back(email.clone());
    }

    /// Whatever is kept of one message, or of a whole account, goes.
    pub fn forget(&mut self, gone: impl Fn(&Email) -> bool) {
        self.opened.retain(|cached| !gone(cached));
        self.drop_prepared(|(_, email)| gone(email));
    }

    /// The neighbours wanted from now on replace the ones before. `None`: an older request, or a
    /// moment without preparations.
    pub fn begin(&mut self, generation: u64, wanted: &[PreloadKey]) -> Option<u64> {
        if generation <= self.generation {
            return None;
        }
        self.generation = generation;
        self.epoch += 1;
        self.drop_prepared(|(key, _)| !wanted.contains(key));
        if self.paused != 0 {
            return None;
        }
        self.wanted = wanted.to_vec();
        Some(self.epoch)
    }

    /// Frees the neighbours and disowns the work in progress. The opened texts stay.
    pub fn release(&mut self) {
        self.epoch += 1;
        self.wanted.clear();
        self.drop_prepared(|_| true);
    }

    pub fn pause(&mut self, reason: u8) {
        self.paused |= reason;
        self.release();
    }

    pub fn resume(&mut self, reason: u8) {
        self.paused &= !reason;
    }

    pub fn wants(&self, epoch: u64) -> bool {
        self.epoch == epoch
    }

    pub fn prepared(&self, key: &PreloadKey) -> bool {
        self.prepared.iter().any(|(kept, _)| kept == key)
    }

    pub fn skip(&mut self) {
        self.stats.skipped += 1;
    }

    /// Room for one preparation, taken before reading: `None` when the opened texts leave none.
    pub fn reserve(&mut self) -> Option<usize> {
        let neighbours = self.prepared_bytes() + self.reserved;
        let room = PRELOAD_ENTRY_BYTES
            .min(PRELOAD_BYTES.saturating_sub(neighbours))
            .min(MAX_BYTES.saturating_sub(self.bytes()));
        if room == 0 {
            return None;
        }
        self.reserved += room;
        self.stats.peak_bytes = self.stats.peak_bytes.max(neighbours + room);
        Some(room)
    }

    /// Ends the preparation that reserved `room`. Its text stays if it fits, it is still wanted, also by a request
    /// newer than its own or by somebody already opening it (`awaited`), and the store still says the same (`current`).
    pub fn settle(&mut self, room: usize, key: PreloadKey, loaded: Option<Email>, current: bool, awaited: bool) {
        self.reserved = self.reserved.saturating_sub(room);
        let Some(email) = loaded.filter(|email| size(email) <= room) else {
            return self.skip();
        };
        let wanted = awaited || self.wanted.contains(&key);
        if !current || !wanted || self.prepared.len() >= PRELOAD_ENTRIES || self.holds(&email) {
            self.stats.discarded += 1;
            return;
        }
        self.prepared.push((key, email));
        self.stats.prepared += 1;
    }

    pub fn stats(&self) -> PreloadStats {
        PreloadStats { bytes: self.prepared_bytes() + self.reserved, ..self.stats }
    }

    fn drop_prepared(&mut self, gone: impl Fn(&(PreloadKey, Email)) -> bool) {
        let before = self.prepared.len();
        self.prepared.retain(|entry| !gone(entry));
        self.stats.discarded += (before - self.prepared.len()) as u64;
    }

    fn prepared_bytes(&self) -> usize {
        self.prepared.iter().map(|(_, email)| size(email)).sum()
    }

    fn bytes(&self) -> usize {
        self.opened.iter().map(size).sum::<usize>() + self.prepared_bytes() + self.reserved
    }
}
