//! The messages of the store, shared between its copies.
//!
//! Every write works on a copy of the store, a sync keeps the messages it started from, and the
//! readers hold the store they read. With a large mailbox each copy of the messages costs hundreds
//! of megabytes, so a copy of `Emails` shares them: a message is copied only when one of the two
//! changes it (`Arc::make_mut`), and two copies of the same message compare equal at once.
//!
//! Reading an element of `iter_mut` copies nothing; writing one of its fields does.
//!
//! A list may also leave its messages in an archive (`Emails::archived`, the SQLite store) and read
//! them when they are asked for: one by its id (`by_id`), some by what they have in common
//! (`visit`), all of them at a glance (`glances`), and only the changed ones are kept to be written
//! (`changes`). Everything else that a
//! list can do (its order, its length by position, `iter`) still works and reads every message, so it
//! belongs to small stores and to the few jobs that really need the whole mailbox.
use super::{
    glance::{Glance, mark},
    listing::{Conversation, List, Place, Rows},
    mail_identity::same_message,
    model::Email,
    storage::EmailDiff,
};
use serde::{Deserialize, Deserializer, Serialize, Serializer};
use std::{
    borrow::Borrow,
    collections::{BTreeSet, HashMap, HashSet},
    fmt,
    ops::{Deref, DerefMut, Index, IndexMut},
    sync::{Arc, Mutex, MutexGuard, OnceLock, PoisonError},
};

/// One message, shared until it is changed.
#[derive(Clone, Default, PartialEq, Eq)]
pub struct SharedEmail(Arc<Email>);

impl Deref for SharedEmail {
    type Target = Email;
    fn deref(&self) -> &Email {
        &self.0
    }
}
impl DerefMut for SharedEmail {
    fn deref_mut(&mut self) -> &mut Email {
        Arc::make_mut(&mut self.0)
    }
}
impl Borrow<Email> for SharedEmail {
    fn borrow(&self) -> &Email {
        &self.0
    }
}
impl From<Email> for SharedEmail {
    fn from(email: Email) -> Self {
        Self(Arc::new(email))
    }
}
impl From<SharedEmail> for Email {
    fn from(email: SharedEmail) -> Self {
        Arc::unwrap_or_clone(email.0)
    }
}
impl fmt::Debug for SharedEmail {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        self.0.fmt(f)
    }
}
impl Serialize for SharedEmail {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        self.0.as_ref().serialize(serializer)
    }
}
impl<'de> Deserialize<'de> for SharedEmail {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        Email::deserialize(deserializer).map(Self::from)
    }
}

/// The archive could not be read, with the reason.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Unreadable(pub String);

/// What some messages have in common.
#[derive(Clone, Copy, Debug)]
pub enum Which<'a> {
    All,
    /// In the folder with this exact name.
    Folder(&'a str),
    /// With a snooze or a reminder.
    Timed,
    Pinned,
    /// With this exact label.
    Labelled(&'a str),
    /// With one of these Message-IDs, or in one of these threads (`conversation::link_keys`).
    Linked(&'a [String]),
    /// With one of these Gmail identities.
    Global(&'a [u64]),
    /// Still at the provider for what is known here, by its identity, and not seen there by this inventory
    /// (`RemoteSync::generation`).
    Unseen(u32),
    /// The same message as this one (`same_message`).
    Same(&'a Email),
}
impl Which<'_> {
    pub fn holds(&self, email: &Email) -> bool {
        match self {
            Self::All => true,
            Self::Folder(folder) => email.folder == *folder,
            Self::Timed => email.snoozed_until.is_some() || email.reminder_at.is_some(),
            Self::Pinned => email.pinned,
            Self::Labelled(label) => email.labels.iter().any(|own| own == label),
            Self::Linked(keys) => super::conversation::link_keys(&email.message_id, &email.thread_id)
                .any(|link| keys.iter().any(|key| key == link)),
            Self::Global(ids) => email.remote_global_id.is_some_and(|id| ids.contains(&id)),
            Self::Unseen(generation) => {
                email.remote_global_id.is_some() && !email.remote_deleted && email.remote_generation != *generation
            }
            Self::Same(other) => same_message(email, other),
        }
    }
}

/// How much of each message a reader needs.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Parts {
    /// Everything that is saved.
    Whole,
    /// All but the texts: the body and the text of the attachments are empty.
    Heads,
}

/// A file on disk that a message names.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct SavedFile {
    pub account_id: u32,
    pub email_id: u64,
    pub path: String,
    pub size: u64,
}

/// Where the messages of a list stay until they are asked for.
pub trait MessageSource: Send + Sync {
    /// The ids of the messages of `accounts` (`None`: of every account) that can be among `which`, in
    /// store order. A few too many are harmless, a missing one is not.
    fn ids(&self, accounts: Option<&[u32]>, which: &Which) -> Result<Vec<u64>, Unreadable>;
    /// These messages in this order, without the ones that are gone.
    fn load(&self, ids: &[u64], parts: Parts) -> Result<Vec<Email>, Unreadable>;
    /// Every message, in store order: for the whole list that something asked for.
    fn all(&self) -> Result<Vec<Email>, Unreadable>;
    /// Every message of `accounts` at a glance, in no order. `false`, and none given, while the archive
    /// does not have them all. `each` may not read this archive.
    fn glances(&self, accounts: Option<&[u32]>, each: &mut dyn FnMut(&Glance)) -> Result<bool, Unreadable>;
    /// The files on disk that the messages of `accounts` name.
    fn files(&self, accounts: Option<&[u32]>) -> Result<Vec<SavedFile>, Unreadable>;
    /// The labels of the messages of `accounts`, each one once.
    fn labels(&self, accounts: Option<&[u32]>) -> Result<Vec<String>, Unreadable>;
    /// Whether the archive keeps the lists of `accounts` beside their messages, and they are complete:
    /// until then `rows` finds nothing, and the two that follow may not know a message.
    fn keeps_lists(&self, _accounts: Option<&[u32]>) -> Result<bool, Unreadable> {
        Ok(false)
    }
    /// The first `count` rows of `list` after `after`, for each of `accounts`, and what the whole list
    /// counts, without the messages `apart` and, by conversation, without the conversations they are in.
    fn rows(
        &self,
        _accounts: Option<&[u32]>,
        _list: &List,
        _after: Option<Place>,
        _count: usize,
        _apart: &[u64],
    ) -> Result<Option<Rows>, Unreadable> {
        Ok(None)
    }
    /// The number of the conversation of each of these messages.
    fn conversations_of(&self, _ids: &[u64]) -> Result<HashMap<u64, i64>, Unreadable> {
        Ok(HashMap::new())
    }
    /// The conversations with these numbers, in this order, without the ones that ended.
    fn conversations(&self, _numbers: &[i64]) -> Result<Vec<(i64, Conversation)>, Unreadable> {
        Ok(Vec::new())
    }
}

/// Messages read at a time by `Emails::visit`.
const BATCH: usize = 200;
/// The same, without their texts.
const HEADS: usize = 1_000;
/// Messages a shared list may keep before its owner makes a new one (`Emails::heavy`).
const KEPT: usize = 500;

/// The messages looked up one by one, each at an address that stays the same as long as the list.
#[derive(Default)]
struct Found {
    places: Mutex<HashMap<u64, usize>>,
    /// Block `n` has `64 << n` places.
    blocks: [OnceLock<Box<[OnceLock<SharedEmail>]>>; 26],
}
impl Found {
    fn places(&self) -> MutexGuard<'_, HashMap<u64, usize>> {
        self.places.lock().unwrap_or_else(PoisonError::into_inner)
    }
    fn place(&self, at: usize) -> &OnceLock<SharedEmail> {
        let block = (at / 64 + 1).ilog2() as usize;
        let places = self.blocks[block].get_or_init(|| (0..64usize << block).map(|_| OnceLock::new()).collect());
        &places[at - 64 * ((1 << block) - 1)]
    }
    fn get(&self, id: u64) -> Option<&SharedEmail> {
        let at = *self.places().get(&id)?;
        self.place(at).get()
    }
    /// Keeps `email`, or gives the copy another thread kept first.
    fn keep(&self, email: SharedEmail) -> &SharedEmail {
        let mut places = self.places();
        let next = places.len();
        let at = *places.entry(email.id).or_insert(next);
        self.place(at).get_or_init(|| email)
    }
}

/// The messages of a list that are still in the archive, and what was done to them since.
struct Archive {
    source: Arc<dyn MessageSource>,
    /// The accounts whose messages may be seen, `None` for all (`Emails::restrict`).
    only: Option<Vec<u32>>,
    found: Found,
    /// The messages changed or added, by id.
    touched: HashMap<u64, SharedEmail>,
    /// The ids of the added ones, in order.
    added: Vec<u64>,
    /// The messages taken out, as they were, perhaps without their texts.
    removed: HashMap<u64, SharedEmail>,
    /// Every message as it was, once the whole list was read.
    saved: OnceLock<Vec<SharedEmail>>,
    failure: Mutex<Option<Unreadable>>,
}
impl Archive {
    fn new(source: Arc<dyn MessageSource>) -> Self {
        Self {
            source,
            only: None,
            found: Found::default(),
            touched: HashMap::new(),
            added: Vec::new(),
            removed: HashMap::new(),
            saved: OnceLock::new(),
            failure: Mutex::new(None),
        }
    }
    fn failure(&self) -> MutexGuard<'_, Option<Unreadable>> {
        self.failure.lock().unwrap_or_else(PoisonError::into_inner)
    }
    /// The value read, or nothing: the first failure is remembered, and a list that has one is never
    /// written (`Emails::changes`).
    fn read<T>(&self, value: Result<T, Unreadable>) -> Option<T> {
        match value {
            Ok(value) => Some(value),
            Err(error) => {
                self.failure().get_or_insert(error);
                None
            }
        }
    }
    /// The accounts to look at when `account` is asked for.
    fn accounts(&self, account: Option<u32>) -> Option<Vec<u32>> {
        match (account, &self.only) {
            (None, None) => None,
            (Some(id), None) => Some(vec![id]),
            (None, Some(only)) => Some(only.clone()),
            (Some(id), Some(only)) => Some(only.iter().copied().filter(|seen| *seen == id).collect()),
        }
    }
    /// Whether the archive still has the message as this list does.
    fn untouched(&self, id: u64) -> bool {
        !self.touched.contains_key(&id) && !self.removed.contains_key(&id)
    }
    fn sees(&self, email: &Email) -> bool {
        self.only.as_ref().is_none_or(|only| only.contains(&email.account_id))
    }
    /// The changed and added messages that may be seen, of `account` (`None`: of all), in no order.
    fn changed(&self, account: Option<u32>) -> impl Iterator<Item = &SharedEmail> {
        self.touched.values().filter(move |email| self.sees(email) && account.is_none_or(|id| id == email.account_id))
    }
    /// The message as it is in the archive, whatever was done to it since.
    fn original(&self, id: u64) -> Result<Option<&SharedEmail>, Unreadable> {
        if let Some(found) = self.found.get(id) {
            return Ok(Some(found));
        }
        Ok(self.source.load(&[id], Parts::Whole)?.pop().map(|email| self.found.keep(email.into())))
    }
    fn whole(&self) -> Vec<SharedEmail> {
        let saved: Vec<SharedEmail> =
            self.read(self.source.all()).unwrap_or_default().into_iter().map(SharedEmail::from).collect();
        let saved = self.saved.get_or_init(|| saved);
        let mut list: Vec<SharedEmail> = saved
            .iter()
            .filter(|email| !self.removed.contains_key(&email.id))
            .map(|email| self.touched.get(&email.id).unwrap_or(email).clone())
            .collect();
        list.extend(self.added.iter().filter_map(|id| self.touched.get(id).cloned()));
        list.retain(|email| self.sees(email));
        list
    }
}
impl Clone for Archive {
    fn clone(&self) -> Self {
        let mut copy = Self::new(self.source.clone());
        for id in self.touched.keys() {
            if let Some(email) = self.found.get(*id) {
                copy.found.keep(email.clone());
            }
        }
        copy.only.clone_from(&self.only);
        copy.touched.clone_from(&self.touched);
        copy.added.clone_from(&self.added);
        copy.removed.clone_from(&self.removed);
        copy.saved.clone_from(&self.saved);
        *copy.failure() = self.failure().clone();
        copy
    }
}

/// The messages in store order. Also a slice of `SharedEmail`; `iter` and an index give the messages.
#[derive(Clone)]
pub struct Emails {
    /// Every message: always for a list made in memory, for one with an archive once something needed
    /// them all. From then on it is the list, and the archive only knows how it was.
    all: OnceLock<Vec<SharedEmail>>,
    archive: Option<Box<Archive>>,
}

/// The messages of `Emails`, by reference.
pub type Iter<'a> = std::iter::Map<std::slice::Iter<'a, SharedEmail>, fn(&'a SharedEmail) -> &'a Email>;

/// What was done to a list with an archive. When the messages were touched one by one, `before` and
/// `after` hold only those; when the whole list was read, everything. `diff` gives the positions in both.
pub struct Changes {
    pub before: Emails,
    pub after: Emails,
    pub diff: EmailDiff,
}

/// The messages `Emails::restrict` left out.
pub struct Withheld {
    /// For a whole list, with the ids of the others in their places.
    slots: Vec<Result<SharedEmail, u64>>,
}

impl Emails {
    pub fn new() -> Self {
        Self::whole(Vec::new())
    }
    fn whole(emails: Vec<SharedEmail>) -> Self {
        Self { all: OnceLock::from(emails), archive: None }
    }
    /// The messages of `source`, read when they are asked for.
    pub fn archived(source: Arc<dyn MessageSource>) -> Self {
        Self { all: OnceLock::new(), archive: Some(Box::new(Archive::new(source))) }
    }
    fn list(&self) -> &Vec<SharedEmail> {
        self.all.get_or_init(|| self.archive.as_ref().map(|archive| archive.whole()).unwrap_or_default())
    }
    fn list_mut(&mut self) -> &mut Vec<SharedEmail> {
        self.list();
        self.all.get_mut().expect("the list was just read")
    }
    /// The archive, while the list is still in it.
    fn in_archive(&self) -> Option<&Archive> {
        self.archive.as_deref().filter(|_| self.all.get().is_none())
    }
    fn in_archive_mut(&mut self) -> Option<&mut Archive> {
        self.archive.as_deref_mut().filter(|_| self.all.get().is_none())
    }
    /// Whether this list keeps so many messages of its archive that whoever shares it had better start
    /// a new one.
    pub fn heavy(&self) -> bool {
        self.archive.as_ref().is_some_and(|archive| {
            self.all.get().is_some() || archive.found.places().len() > KEPT || archive.failure().is_some()
        })
    }

    /// What a page of a list takes from an archive (`listing::page`): the archive, the accounts to look at
    /// and the messages changed here. `None` when there is no archive, and when a message came, went or
    /// changed its links: the conversations the archive keeps are not the ones of this list any more.
    #[allow(clippy::type_complexity)]
    pub(super) fn kept_lists(
        &self,
        account: Option<u32>,
    ) -> Option<(&dyn MessageSource, Option<Vec<u32>>, Vec<&SharedEmail>)> {
        let archive = self.in_archive().filter(|archive| archive.added.is_empty() && archive.removed.is_empty())?;
        let links = |email: &SharedEmail| (email.account_id, email.message_id.clone(), email.thread_id.clone());
        let same = |email: &SharedEmail| archive.found.get(email.id).is_some_and(|was| links(was) == links(email));
        archive
            .touched
            .values()
            .all(same)
            .then(|| (&*archive.source, archive.accounts(account), archive.changed(account).collect()))
    }

    pub fn by_id(&self, id: u64) -> Option<&SharedEmail> {
        let Some(archive) = self.in_archive() else {
            return self.list().iter().find(|email| email.id == id);
        };
        if let Some(email) = archive.touched.get(&id) {
            return Some(email).filter(|email| archive.sees(email));
        }
        if archive.removed.contains_key(&id) {
            return None;
        }
        archive.read(archive.original(id)).flatten().filter(|email| archive.sees(email))
    }
    /// The message to change. It is written again only if it really changed.
    pub fn by_id_mut(&mut self, id: u64) -> Option<&mut SharedEmail> {
        if self.in_archive().is_none() {
            return self.list_mut().iter_mut().find(|email| email.id == id);
        }
        let copy = self.by_id(id)?.clone();
        Some(self.in_archive_mut()?.touched.entry(id).or_insert(copy))
    }
    /// Takes one message out.
    pub fn remove_id(&mut self, id: u64) -> Option<SharedEmail> {
        let email = self.by_id(id)?.clone();
        match self.in_archive_mut() {
            None => self.list_mut().retain(|email| email.id != id),
            Some(archive) => archive.take_out(&email),
        }
        Some(email)
    }

    /// Every message of `account` (`None`: of all) that is among `which`, in store order except for the
    /// ones added since, or that a change put among them, which come last. `each` returns whether to go on.
    /// The messages pass by a few at a time: nothing is kept.
    pub fn walk(
        &self,
        account: Option<u32>,
        which: Which,
        parts: Parts,
        mut each: impl FnMut(&SharedEmail) -> bool,
    ) -> Result<(), Unreadable> {
        let holds = |email: &Email| account.is_none_or(|id| id == email.account_id) && which.holds(email);
        let Some(archive) = self.in_archive() else {
            for email in self.list().iter().filter(|email| holds(email)) {
                if !each(email) {
                    break;
                }
            }
            return Ok(());
        };
        let ids = archive.source.ids(archive.accounts(account).as_deref(), &which)?;
        let mut changed: HashMap<u64, &SharedEmail> =
            archive.changed(account).filter(|email| holds(email)).map(|email| (email.id, email)).collect();
        for ids in ids.chunks(if parts == Parts::Heads { HEADS } else { BATCH }) {
            let saved: Vec<u64> = ids.iter().copied().filter(|id| archive.untouched(*id)).collect();
            let mut saved = archive.source.load(&saved, parts)?.into_iter().peekable();
            for id in ids {
                let on = match saved.next_if(|email| email.id == *id) {
                    Some(email) => !(archive.sees(&email) && holds(&email)) || each(&email.into()),
                    None => changed.remove(id).is_none_or(|email| each(email)),
                };
                if !on {
                    return Ok(());
                }
            }
        }
        // In the order of their ids, the order in which messages arrive.
        let mut touched: Vec<&SharedEmail> = changed.into_values().collect();
        touched.sort_unstable_by_key(|email| email.id);
        for email in touched {
            if !each(email) {
                break;
            }
        }
        Ok(())
    }
    /// `walk` to the end.
    pub fn visit(
        &self,
        account: Option<u32>,
        which: Which,
        parts: Parts,
        mut each: impl FnMut(&SharedEmail),
    ) -> Result<(), Unreadable> {
        self.walk(account, which, parts, |email| {
            each(email);
            true
        })
    }
    /// The messages of `walk` that `wanted` accepts, kept. Without their texts (`Heads`) they are only to
    /// be looked at: a change goes through `by_id_mut`.
    pub fn select(
        &self,
        account: Option<u32>,
        which: Which,
        parts: Parts,
        mut wanted: impl FnMut(&Email) -> bool,
    ) -> Result<Vec<SharedEmail>, Unreadable> {
        let mut found = Vec::new();
        self.visit(account, which, parts, |email| {
            if wanted(email) {
                found.push(email.clone());
            }
        })?;
        Ok(found)
    }
    /// The ids `select` finds.
    pub fn ids(&self, account: Option<u32>, which: Which, mut wanted: impl FnMut(&Email) -> bool) -> Result<Vec<u64>, Unreadable> {
        let mut found = Vec::new();
        self.visit(account, which, Parts::Heads, |email| {
            if wanted(email) {
                found.push(email.id);
            }
        })?;
        Ok(found)
    }
    /// The messages with these ids, in this order, without the ones that are gone. A caller with many ids
    /// asks for a few at a time.
    pub fn pick(&self, ids: &[u64], parts: Parts) -> Result<Vec<SharedEmail>, Unreadable> {
        let mut found: HashMap<u64, SharedEmail> = HashMap::with_capacity(ids.len());
        match self.in_archive() {
            None => {
                let wanted: HashSet<u64> = ids.iter().copied().collect();
                found.extend(self.list().iter().filter(|email| wanted.contains(&email.id)).map(|email| (email.id, email.clone())));
            }
            Some(archive) => {
                let saved: Vec<u64> = ids.iter().copied().filter(|id| archive.untouched(*id)).collect();
                let saved = archive.source.load(&saved, parts)?.into_iter().map(|email| (email.id, SharedEmail::from(email)));
                found.extend(saved.filter(|(_, email)| archive.sees(email)));
                let changed = ids.iter().filter_map(|id| archive.touched.get(id)).filter(|email| archive.sees(email));
                found.extend(changed.map(|email| (email.id, email.clone())));
            }
        }
        Ok(ids.iter().filter_map(|id| found.remove(id)).collect())
    }
    /// Gives `each` these messages with their texts, a few at a time.
    pub fn read_each(&self, ids: &[u64], mut each: impl FnMut(SharedEmail)) -> Result<(), Unreadable> {
        // `pick` goes through a list in memory once, whatever it is asked for.
        let at_once = if self.in_archive().is_some() { BATCH } else { usize::MAX };
        for ids in ids.chunks(at_once) {
            self.pick(ids, Parts::Whole)?.into_iter().for_each(&mut each);
        }
        Ok(())
    }
    /// Changes these messages, read a few at a time.
    pub fn change_each(&mut self, ids: &[u64], mut change: impl FnMut(&mut SharedEmail)) {
        for ids in ids.chunks(BATCH) {
            if let Some(archive) = self.in_archive() {
                let missing: Vec<u64> =
                    ids.iter().copied().filter(|id| archive.untouched(*id) && archive.found.get(*id).is_none()).collect();
                for email in archive.read(archive.source.load(&missing, Parts::Whole)).unwrap_or_default() {
                    archive.found.keep(email.into());
                }
            }
            for id in ids {
                if let Some(email) = self.by_id_mut(*id) {
                    change(email);
                }
            }
        }
    }
    /// Every message of `account` (`None`: of all) at a glance, in no order.
    pub fn glances(&self, account: Option<u32>, mut each: impl FnMut(&Glance)) -> Result<(), Unreadable> {
        let Some(archive) = self.in_archive() else {
            return self.visit(account, Which::All, Parts::Whole, |email| each(&Glance::of(email)));
        };
        let kept = archive.source.glances(archive.accounts(account).as_deref(), &mut |glance| {
            if archive.untouched(glance.id) {
                each(glance);
            }
        })?;
        if !kept {
            return self.visit(account, Which::All, Parts::Whole, |email| each(&Glance::of(email)));
        }
        archive.changed(account).for_each(|email| each(&Glance::of(email)));
        Ok(())
    }
    /// The account of every message whose content is here, by id: what the search index can keep.
    pub fn sources(&self) -> Result<HashMap<u64, u32>, Unreadable> {
        let mut sources = HashMap::new();
        self.glances(None, |email| {
            if !email.has(mark::EVICTED) {
                sources.insert(email.id, email.account_id);
            }
        })?;
        Ok(sources)
    }
    /// The files on disk that the messages of `account` (`None`: of all) name.
    pub fn files(&self, account: Option<u32>) -> Result<Vec<SavedFile>, Unreadable> {
        fn named(email: &SharedEmail) -> impl Iterator<Item = SavedFile> + '_ {
            email.attachments.iter().filter_map(|file| {
                Some(SavedFile { account_id: email.account_id, email_id: email.id, path: file.path.clone()?, size: file.size })
            })
        }
        let Some(archive) = self.in_archive() else {
            let these = self.list().iter().filter(|email| account.is_none_or(|id| id == email.account_id));
            return Ok(these.flat_map(named).collect());
        };
        let mut files = archive.source.files(archive.accounts(account).as_deref())?;
        files.retain(|file| archive.untouched(file.email_id));
        files.extend(archive.changed(account).flat_map(named));
        Ok(files)
    }
    /// The labels in use, in alphabetical order. One that a change took from its last message is still
    /// here until the change is saved.
    pub fn labels(&self) -> Result<Vec<String>, Unreadable> {
        let labels: BTreeSet<String> = match self.in_archive() {
            None => self.list().iter().flat_map(|email| &email.labels).cloned().collect(),
            Some(archive) => archive
                .source
                .labels(archive.only.as_deref())?
                .into_iter()
                .chain(archive.changed(None).flat_map(|email| &email.labels).cloned())
                .collect(),
        };
        Ok(labels.into_iter().collect())
    }
    /// The value read, or an empty one where an answer cannot be refused: the failure is remembered, `check`
    /// tells it and the list is never written.
    pub fn note<T: Default>(&self, value: Result<T, Unreadable>) -> T {
        match (&self.archive, value) {
            (Some(archive), value) => archive.read(value).unwrap_or_default(),
            (None, value) => value.unwrap_or_default(),
        }
    }
    /// Whether every message asked for so far could be read.
    pub fn check(&self) -> Result<(), Unreadable> {
        self.archive.as_ref().and_then(|archive| archive.failure().clone()).map_or(Ok(()), Err)
    }
    /// Takes out the messages of `walk` that `unwanted` accepts and returns them, without their texts
    /// when they were still in the archive.
    pub fn take_out(
        &mut self,
        account: Option<u32>,
        which: Which,
        unwanted: impl FnMut(&Email) -> bool,
    ) -> Result<Vec<SharedEmail>, Unreadable> {
        let taken = self.select(account, which, Parts::Heads, unwanted)?;
        match self.in_archive_mut() {
            None => {
                let ids: HashSet<u64> = taken.iter().map(|email| email.id).collect();
                self.list_mut().retain(|email| !ids.contains(&email.id));
            }
            Some(archive) => taken.iter().for_each(|email| archive.take_out(email)),
        }
        Ok(taken)
    }

    /// Leaves in the list only the messages of `accounts`, until `restore` gets back what this returns.
    pub fn restrict(&mut self, accounts: &[u32]) -> Withheld {
        if let Some(archive) = self.in_archive_mut() {
            archive.only = Some(accounts.to_vec());
            return Withheld { slots: Vec::new() };
        }
        let list = self.list_mut();
        let slots = std::mem::take(list)
            .into_iter()
            .map(|email| {
                if !accounts.contains(&email.account_id) {
                    return Ok(email);
                }
                let id = email.id;
                list.push(email);
                Err(id)
            })
            .collect();
        Withheld { slots }
    }
    /// Puts back what `restrict` left out, where it was: removed messages leave no gap, new ones come last.
    pub fn restore(&mut self, withheld: Withheld) {
        if let Some(archive) = self.in_archive_mut() {
            archive.only = None;
            return;
        }
        let mut slots = withheld.slots;
        if let Some(archive) = self.archive.as_deref_mut().filter(|archive| archive.only.is_some()) {
            // The list was read while it was restricted: the others are as they were changed before.
            let only = archive.only.take().unwrap_or_default();
            let saved = archive.saved.get().into_iter().flatten().filter(|email| !archive.removed.contains_key(&email.id));
            let added = archive.added.iter().filter_map(|id| archive.touched.get(id));
            slots = saved
                .map(|email| archive.touched.get(&email.id).unwrap_or(email))
                .chain(added)
                .map(|email| if only.contains(&email.account_id) { Err(email.id) } else { Ok(email.clone()) })
                .collect();
        }
        let list = self.list_mut();
        let mut seen = std::mem::take(list).into_iter().peekable();
        for slot in slots {
            match slot {
                Ok(email) => list.push(email),
                Err(was) => list.extend(seen.next_if(|email| email.id == was)),
            }
        }
        list.extend(seen);
    }
    /// Whether a message changed or added since the list was read is of none of `accounts`.
    pub fn reaches_beyond(&self, accounts: &[u32]) -> bool {
        let beyond = |email: &SharedEmail| !accounts.contains(&email.account_id);
        match self.in_archive() {
            Some(archive) => archive.touched.values().any(beyond),
            None => self.list().iter().any(beyond),
        }
    }

    /// Clears the HTML of the messages kept here: it is for the reader only, and never stored.
    pub fn forget_html(&mut self) {
        fn forget(email: &mut SharedEmail) {
            if !email.body_html.is_empty() {
                email.body_html.clear();
            }
        }
        if let Some(list) = self.all.get_mut() {
            list.iter_mut().for_each(forget);
        } else if let Some(archive) = &mut self.archive {
            archive.touched.values_mut().for_each(forget);
        }
    }
    /// What was done to the messages of `source` to make this list. Refused when one of them could not
    /// be read, or when two share an id.
    pub fn changes(&self, source: &Arc<dyn MessageSource>) -> Result<Changes, Unreadable> {
        self.check()?;
        let Some(archive) = self.in_archive() else {
            let saved = match self.archive.as_ref().and_then(|archive| archive.saved.get()) {
                Some(saved) => saved.clone(),
                // Another list took the place of the one that was read.
                None => source.all()?.into_iter().map(SharedEmail::from).collect(),
            };
            let diff = super::storage::diff_emails(&saved, self.list());
            return Ok(Changes { before: Self::whole(saved), after: Self::whole(self.list().clone()), diff });
        };
        let (mut before, mut after) = (Vec::new(), Vec::new());
        let mut diff = EmailDiff { order_kept: true, ..Default::default() };
        let added: HashSet<u64> = archive.added.iter().copied().collect();
        let known: Vec<u64> = archive.added.iter().copied().filter(|id| !archive.removed.contains_key(id)).collect();
        if let Some(email) = archive.source.load(&known, Parts::Heads)?.first() {
            return Err(shared_id(email.id));
        }
        let mut changed: Vec<u64> = archive.touched.keys().copied().filter(|id| !added.contains(id)).collect();
        changed.sort_unstable();
        for id in changed {
            let email = &archive.touched[&id];
            let was = archive.original(id)?;
            if was == Some(email) {
                continue;
            }
            diff.changed.push((after.len(), was.map(|_| before.len())));
            before.extend(was.cloned());
            after.push(email.clone());
        }
        for id in &archive.added {
            diff.changed.push((after.len(), None));
            after.push(archive.touched[id].clone());
        }
        let mut removed: Vec<&SharedEmail> = archive.removed.values().collect();
        removed.sort_unstable_by_key(|email| email.id);
        for email in removed {
            diff.removed.push(before.len());
            before.push(email.clone());
        }
        Ok(Changes { before: Self::whole(before), after: Self::whole(after), diff })
    }

    pub fn len(&self) -> usize {
        match self.in_archive() {
            Some(archive) if archive.only.is_none() => {
                let saved = archive.read(archive.source.ids(None, &Which::All)).map_or(0, |ids| ids.len());
                (saved + archive.added.len()).saturating_sub(archive.removed.len())
            }
            _ => self.list().len(),
        }
    }
    pub fn is_empty(&self) -> bool {
        self.len() == 0
    }
    pub fn iter(&self) -> Iter<'_> {
        self.list().iter().map(|email| &**email)
    }
    /// The shared messages, to keep some of them without copying their content.
    pub fn shared(&self) -> std::slice::Iter<'_, SharedEmail> {
        self.list().iter()
    }
    pub fn push(&mut self, email: impl Into<SharedEmail>) {
        let email = email.into();
        match self.in_archive_mut() {
            None => self.list_mut().push(email),
            Some(archive) => {
                let id = email.id;
                if archive.touched.insert(id, email).is_some() {
                    archive.failure().get_or_insert(shared_id(id));
                } else {
                    archive.added.push(id);
                }
            }
        }
    }
    pub fn insert(&mut self, at: usize, email: impl Into<SharedEmail>) {
        self.list_mut().insert(at, email.into());
    }
    pub fn remove(&mut self, at: usize) -> Email {
        self.list_mut().remove(at).into()
    }
    pub fn pop(&mut self) -> Option<Email> {
        self.list_mut().pop().map(Email::from)
    }
    pub fn last(&self) -> Option<&Email> {
        self.list().last().map(|email| &**email)
    }
    pub fn first(&self) -> Option<&Email> {
        self.list().first().map(|email| &**email)
    }
    pub fn retain(&mut self, mut keep: impl FnMut(&Email) -> bool) {
        self.list_mut().retain(|email| keep(email));
    }
    pub fn truncate(&mut self, len: usize) {
        self.list_mut().truncate(len);
    }
    pub fn clear(&mut self) {
        self.list_mut().clear();
    }
}
impl Archive {
    fn take_out(&mut self, email: &SharedEmail) {
        let id = email.id;
        self.touched.remove(&id);
        if self.added.contains(&id) {
            self.added.retain(|added| *added != id);
        } else {
            // As it was before this list changed it, if it did.
            let was = self.found.get(id).unwrap_or(email).clone();
            self.removed.insert(id, was);
        }
    }
}
fn shared_id(id: u64) -> Unreadable {
    Unreadable(format!("Mail database: two emails share the id {id}"))
}
impl Default for Emails {
    fn default() -> Self {
        Self::new()
    }
}
impl PartialEq for Emails {
    fn eq(&self, other: &Self) -> bool {
        self.list() == other.list()
    }
}
impl Eq for Emails {}
impl Serialize for Emails {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        self.list().serialize(serializer)
    }
}
impl<'de> Deserialize<'de> for Emails {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        Vec::deserialize(deserializer).map(Self::whole)
    }
}
impl Deref for Emails {
    type Target = [SharedEmail];
    fn deref(&self) -> &[SharedEmail] {
        self.list()
    }
}
impl DerefMut for Emails {
    fn deref_mut(&mut self) -> &mut [SharedEmail] {
        self.list_mut()
    }
}
impl Index<usize> for Emails {
    type Output = Email;
    fn index(&self, at: usize) -> &Email {
        &self.list()[at]
    }
}
impl IndexMut<usize> for Emails {
    fn index_mut(&mut self, at: usize) -> &mut Email {
        &mut self.list_mut()[at]
    }
}
impl fmt::Debug for Emails {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self.in_archive() {
            Some(_) => f.write_str("Emails(in the archive)"),
            None => f.debug_list().entries(self.list()).finish(),
        }
    }
}
impl From<Vec<Email>> for Emails {
    fn from(emails: Vec<Email>) -> Self {
        emails.into_iter().collect()
    }
}
impl<E: Into<SharedEmail>> FromIterator<E> for Emails {
    fn from_iter<I: IntoIterator<Item = E>>(emails: I) -> Self {
        Self::whole(emails.into_iter().map(Into::into).collect())
    }
}
impl<E: Into<SharedEmail>> Extend<E> for Emails {
    fn extend<I: IntoIterator<Item = E>>(&mut self, emails: I) {
        for email in emails {
            self.push(email);
        }
    }
}
impl<'a> IntoIterator for &'a Emails {
    type Item = &'a Email;
    type IntoIter = Iter<'a>;
    fn into_iter(self) -> Iter<'a> {
        self.iter()
    }
}
impl<'a> IntoIterator for &'a mut Emails {
    type Item = &'a mut SharedEmail;
    type IntoIter = std::slice::IterMut<'a, SharedEmail>;
    fn into_iter(self) -> Self::IntoIter {
        self.list_mut().iter_mut()
    }
}
impl IntoIterator for Emails {
    type Item = Email;
    type IntoIter = std::iter::Map<std::vec::IntoIter<SharedEmail>, fn(SharedEmail) -> Email>;
    fn into_iter(mut self) -> Self::IntoIter {
        std::mem::take(self.list_mut()).into_iter().map(Email::from)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn three() -> Emails {
        (1..=3).map(|id| Email { id, subject: format!("Message {id}"), ..Default::default() }).collect()
    }
    /// The positions where `a` and `b` hold one and the same message in memory.
    fn same(a: &Emails, b: &Emails) -> Vec<bool> {
        a.shared().zip(b.shared()).map(|(a, b)| Arc::ptr_eq(&a.0, &b.0)).collect()
    }

    #[test]
    fn a_copy_shares_every_message_and_a_change_copies_only_its_own() {
        let before = three();
        let mut after = before.clone();
        assert_eq!(same(&before, &after), [true; 3]);
        for email in &mut after {
            if email.id == 2 {
                email.read = true;
            }
        }
        assert_eq!(same(&before, &after), [true, false, true], "looking at a message copies nothing");
        assert!(!before[1].read && after[1].read);
        assert_ne!(before, after);
    }

    #[test]
    fn the_stored_form_is_the_list_of_messages() {
        let emails = three();
        let list: Vec<Email> = emails.iter().cloned().collect();
        let document = serde_json::to_string(&emails).unwrap();
        assert_eq!(document, serde_json::to_string(&list).unwrap());
        assert_eq!(serde_json::from_str::<Emails>(&document).unwrap(), emails);
    }
}
