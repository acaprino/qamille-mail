//! The messages a sync read against the rows of the store: which row each one is, and what of the row
//! it changes. The rows stay in their archive: only those that change are read whole.
use super::{
    emails::{Emails, Parts, SharedEmail, Unreadable, Which},
    mail_identity::{known, same_message},
    model::{Attachment, Email, Store},
    rules,
};
use std::collections::HashMap;

/// Messages looked up together.
pub const BATCH: usize = 200;

/// The row of `account_id` that each message is, if any: the row it carries the id of, else the one with
/// its Gmail identity, else the one `known` finds.
pub fn rows_of(emails: &Emails, account_id: u32, incoming: &[&Email]) -> Result<Vec<Option<u64>>, Unreadable> {
    let mut rows = Vec::with_capacity(incoming.len());
    for batch in incoming.chunks(BATCH) {
        let ids: Vec<u64> = batch.iter().map(|email| email.id).filter(|id| *id != 0).collect();
        let own: HashMap<u64, SharedEmail> = emails
            .pick(&ids, Parts::Heads)?
            .into_iter()
            .filter(|row| row.account_id == account_id)
            .map(|row| (row.id, row))
            .collect();
        let globals: Vec<u64> = batch.iter().filter_map(|email| email.remote_global_id).collect();
        let mut same: HashMap<u64, SharedEmail> = HashMap::new();
        if !globals.is_empty() {
            emails.visit(Some(account_id), Which::Global(&globals), Parts::Heads, |row| {
                if let Some(global) = row.remote_global_id {
                    same.entry(global).or_insert_with(|| row.clone());
                }
            })?;
        }
        for email in batch {
            // A certified mailbox matches its rows itself, by their id.
            let row = own
                .get(&email.id)
                .filter(|row| email.pec.is_some() || same_message(row, email))
                .or_else(|| same.get(&email.remote_global_id?).filter(|row| same_message(row, email)));
            rows.push(row.map(|row| row.id).or_else(|| known(emails, account_id, email)));
        }
    }
    Ok(rows)
}

/// Candidate keys for `same_message`. A key alone is never evidence of identity.
#[derive(Hash, Eq, PartialEq)]
enum Key {
    Global(u64),
    Uid(u32),
    Fingerprint(String),
    OwnSent(String),
    Content(String),
}
fn keys(email: &Email) -> impl Iterator<Item = Key> + '_ {
    email
        .remote_global_id
        .map(Key::Global)
        .into_iter()
        .chain(email.uid.map(Key::Uid))
        .chain(email.remote_locations.iter().map(|location| Key::Uid(location.uid)))
        .chain((!email.outgoing_fingerprint.is_empty()).then(|| Key::Fingerprint(email.outgoing_fingerprint.clone())))
        .chain(
            ((email.local_sent || email.is_sent()) && !email.message_id.is_empty())
                .then(|| Key::OwnSent(email.message_id.trim_matches(['<', '>']).to_string())),
        )
        .chain((!email.remote_content_hash.is_empty()).then(|| Key::Content(email.remote_content_hash.clone())))
}

/// The rows a merge has changed or added so far: the archive still has them as they were, or not at all.
#[derive(Default)]
pub struct Written {
    ids: std::collections::HashSet<u64>,
    by_key: HashMap<Key, Vec<u64>>,
}
impl Written {
    pub fn add(&mut self, email: &Email) {
        self.ids.insert(email.id);
        for key in keys(email) {
            let ids = self.by_key.entry(key).or_default();
            if ids.last() != Some(&email.id) {
                ids.push(email.id);
            }
        }
    }
    pub fn has(&self, id: u64) -> bool {
        self.ids.contains(&id)
    }
    /// The one of them that is the same message as `email`. What the sync says of a known row carries its
    /// id: that row comes first. The copy written here at the send comes last: another row of the same
    /// message has its place at the provider.
    pub fn find(&self, emails: &Emails, email: &Email) -> Option<u64> {
        keys(email)
            .filter_map(|key| self.by_key.get(&key))
            .flatten()
            .filter_map(|id| emails.by_id(*id))
            .filter(|row| same_message(row, email))
            .map(|row| (row.id != email.id, row.local_sent, row.id))
            .min()
            .map(|(.., id)| id)
    }
}

/// Adds a message a sync brought in, sorted as the settings ask. Answers its id.
pub fn admit(store: &mut Store, mut email: Email) -> u64 {
    email.id = store.new_id();
    let id = email.id;
    for (index, attachment) in email.attachments.iter_mut().enumerate() {
        attachment.id = id.saturating_mul(1000).saturating_add(index as u64);
    }
    // Certified mail starts legal terms: no guess may take it out of sight.
    let guess = email.pec.is_none();
    if guess && store.settings.auto_classify {
        email.category = rules::classify_offline(&email);
    }
    if guess && store.settings.auto_tag {
        email.labels = rules::labels_offline(&email);
    }
    email.classified = true;
    store.emails.push(email);
    id
}

fn put<T: PartialEq + Clone>(place: &mut T, value: &T) -> bool {
    let differs = place != value;
    if differs {
        place.clone_from(value);
    }
    differs
}

/// Brings what a sync read of a message into its row `old`. `seen` is the row as it was when the download
/// started: what changed here since then is newer than the download, and stays. Without its content
/// (`remote_only`) the message leaves the row the one it has. Returns whether the row changed.
pub fn merge(old: &mut Email, email: &Email, seen: Option<&Email>) -> bool {
    // A row written after the snapshot was moved too if it has a folder at the provider and no UID.
    let moved_since = seen.map_or(old.uid.is_none() && old.remote_folder.is_some(), |was| {
        was.folder != old.folder || was.uid != old.uid
    });
    let mut changed = false;
    if !email.reply_to_addresses.is_empty() {
        changed |= put(&mut old.reply_to_addresses, &email.reply_to_addresses);
    }
    if !email.references.is_empty() {
        changed |= put(&mut old.references, &email.references);
    }
    if seen.is_none_or(|was| was.read == old.read) {
        changed |= put(&mut old.read, &email.read);
    }
    if seen.is_none_or(|was| was.starred == old.starred) {
        changed |= put(&mut old.starred, &email.starred);
    }
    if seen.is_none_or(|was| was.replied == old.replied) {
        changed |= put(&mut old.replied, &email.replied);
    }
    // The parent the row recorded when the reply was sent (in_reply_to) is kept as it is.
    changed |= put(&mut old.remote_deleted, &email.remote_deleted);
    if email.remote_global_id.is_some() {
        changed |= put(&mut old.remote_global_id, &email.remote_global_id);
        changed |= put(&mut old.local_sent, &false);
    }
    let certified = email.pec.is_some();
    if certified {
        changed |= put(&mut old.pec, &email.pec);
        changed |= put(&mut old.local_sent, &email.local_sent);
    }
    if !moved_since {
        // Moved back to the inbox elsewhere: a completed message is in no list there.
        if old.folder != "Inbox" && email.folder == "Inbox" {
            old.done = false;
        }
        changed |= put(&mut old.folder, &email.folder);
        changed |= put(&mut old.uid, &email.uid);
        changed |= put(&mut old.remote_folder, &email.remote_folder);
        changed |= put(&mut old.remote_uid_validity, &email.remote_uid_validity);
        if certified {
            // Places the server no longer has are gone from the row.
            changed |= put(&mut old.remote_locations, &email.remote_locations);
        }
    }
    if old.remote_deleted {
        changed |= put(&mut old.remote_locations, &Vec::new());
    }
    for location in &email.remote_locations {
        if !old.remote_locations.contains(location) {
            old.remote_locations.push(location.clone());
            changed = true;
        }
    }
    if email.remote_only && old.remote_only && old.attachments.is_empty() {
        // A structure with zero files settles the question too.
        changed |= put(&mut old.attachments_unknown, &email.attachments_unknown);
        if !email.attachments.is_empty() {
            old.attachments = files(old.id, email);
            changed = true;
        }
    }
    if !email.remote_only {
        changed |= keep(old, email);
    }
    changed
}

/// The files of `email` with the ids they have in the row `id`.
fn files(id: u64, email: &Email) -> Vec<Attachment> {
    let mut files = email.attachments.clone();
    for (index, file) in files.iter_mut().enumerate() {
        file.id = id.saturating_mul(1000).saturating_add(index as u64);
    }
    files
}

/// Brings the content that was downloaded, with its files, into the row `old`. Returns whether the row changed.
pub fn keep(old: &mut Email, email: &Email) -> bool {
    let files = files(old.id, email);
    // An id that would only be given again is no change.
    let same_files = old.attachments.len() == files.len()
        && old.attachments.iter().zip(&files).all(|(stored, file)| {
            (&stored.name, stored.size, &stored.mime, &stored.path, &stored.inline_text)
                == (&file.name, file.size, &file.mime, &file.path, &file.inline_text)
        });
    old.attachments = files;
    let mut changed = !same_files;
    changed |= put(&mut old.remote_content_hash, &email.remote_content_hash);
    changed |= put(&mut old.body, &email.body);
    changed |= put(&mut old.remote_only, &false);
    changed |= put(&mut old.attachments_unknown, &false);
    changed |= put(&mut old.storage_evicted, &false);
    if email.page.is_some() {
        changed |= put(&mut old.page, &email.page);
    }
    changed
}
/// The files `old` names and `new` does not: a content that comes again can have other names for them.
pub fn left_behind(old: &Email, new: &Email) -> Vec<String> {
    old.saved_files().map(|(path, _)| path).filter(|path| new.saved_files().all(|(kept, _)| kept != *path)).cloned().collect()
}
