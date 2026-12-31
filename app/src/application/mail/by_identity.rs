//! A mailbox read by the identity of its messages (docs/specs/2026-12-27-gmail-api-design.md, 3 and 4). A look
//! (`look`) brings in what changed since the last one, wherever it happened, and the first one opens the list from the
//! newest messages of the Inbox. The inventory (`backfill`) goes through all the others behind it, a few at a time.
//! Every answer is written in one transaction with the place it leaves the reading at, and only if nobody has moved
//! that place meanwhile: what is interrupted starts again from there, and an answer that comes late changes nothing.
use super::{ARRIVAL_SLACK_SECS, LastMerge, MailService, REMOTE_PAGE, lock_set};
use crate::application::{
    AppError, AppResult,
    events::AppEvent,
    history,
    mailbox_ports::{CURSOR_EXPIRED, Change, HEADERS_AT_ONCE, Headers, Listed, MailboxSource, PAGE, PAGE_EXPIRED, PAUSED, Pace},
};
use crate::domain::{
    emails::{Parts, SharedEmail, Which},
    glance::mark,
    history::HistoryProgress,
    mail_identity::known,
    message_rule::{self, DecisionState, RuleDecision},
    model::{Account, Attachment, Email, Store},
    remote_sync::{self, Inventory, RemoteLabel, RemoteState, RemoteSync, deleted, unverified},
    sync_merge,
    undo::messages_waiting,
};
use std::{
    collections::{BTreeMap, HashMap, HashSet},
    sync::{Arc, atomic::Ordering},
};

/// The first list a person sees.
const FIRST: usize = 25;
/// The names of the labels are read again this often: a change of name is in no list of changes.
const LABELS_SECS: i64 = 15 * 60;
/// The messages downloaded and saved together for an account that keeps all its mail on this computer.
const DOWNLOADS: usize = 10;
/// The messages whose files a look asks for, when a rule needs them to decide.
const FILES_AT_ONCE: usize = 10;

/// The labels of every message, read from the lists of each label: 500 messages for the price of a quarter of one.
/// Only for the messages that are here already, whose headers need not come again.
#[derive(Default)]
pub(super) struct Census {
    generation: u32,
    /// The labels still to list, the next one last.
    left: Vec<String>,
    place: String,
    labels: HashMap<u64, Vec<String>>,
}

/// What the changes say of one message, whatever their order and however many times they come.
#[derive(Default)]
struct Told {
    arrived: bool,
    gone: bool,
    /// Each label once, as the last change left it.
    labels: Vec<(String, bool)>,
}

/// A message as it was just written.
pub(super) struct Written {
    id: u64,
    received: i64,
    new: bool,
    files_unknown: bool,
}

/// One page of what the provider's own search found, each message with its row here.
#[derive(Default)]
pub(super) struct Found {
    pub rows: Vec<u64>,
    /// Messages of the page, those that take no row included.
    pub listed: u32,
    pub added: usize,
    /// The next page; empty after the last.
    pub next: String,
    /// Why part of this page is missing: it has to be asked for again.
    pub error: Option<AppError>,
}

/// What a change of the archive works on: the account goes back in its place when the change ends.
pub(super) struct Writing<'a> {
    store: &'a mut Store,
    pub(super) account: Account,
    /// The archive when the answer was asked for.
    seen: &'a Store,
    /// Messages with an action of the person that has not left yet.
    held: HashSet<u64>,
    touched: Vec<u64>,
    events: Vec<AppEvent>,
    /// The rules have put something in the queue of this process.
    rules_due: bool,
}

impl MailService {
    /// The account with its credentials, and the archive as it is now.
    pub(super) fn opened(&self, account_id: u32) -> AppResult<(Account, Arc<Store>)> {
        let store = self.context.repository.read_pinned()?;
        Ok((self.context.account(&store, account_id)?, store))
    }
    pub(super) fn source(&self, account: &Account) -> AppResult<&dyn MailboxSource> {
        self.context.mail.mailbox(account).ok_or_else(|| AppError::new("unsupported_capability", "This account does not read its mail this way"))
    }

    /// Writes what was asked for `account`. `None` when the reading of this mailbox has moved on since, in this process
    /// or in another one: the answer is old, and nothing of it is kept.
    pub(super) fn write_mailbox<T>(&self, account: &Account, seen: &Store, change: impl FnOnce(&mut Writing) -> AppResult<T>) -> AppResult<Option<T>> {
        let lock = self.account_lock(account.id);
        let guard = lock.lock().map_err(|_| AppError::storage("Mail operation lock failed"))?;
        let mut rules_due = false;
        let written = self.context.update_with_events(|store| {
            let Some(own) = store.account(account.id).filter(|own| own.email == account.email && own.remote.step() == account.remote.step()).cloned() else {
                return Ok((None, Vec::new()));
            };
            let held = messages_waiting(store);
            let mut writing = Writing { store, account: own, seen, held, touched: Vec::new(), events: Vec::new(), rules_due: false };
            let value = change(&mut writing)?;
            let Writing { store, account: own, mut touched, mut events, rules_due: due, .. } = writing;
            rules_due = due;
            let account_id = own.id;
            if let Some(kept) = store.accounts.iter_mut().find(|kept| kept.id == account_id) {
                *kept = own;
            }
            touched.sort_unstable();
            touched.dedup();
            if !touched.is_empty() {
                events.splice(0..0, [AppEvent::EmailChanged { account_id, ids: touched }, AppEvent::CountsChanged { account_id }]);
            }
            Ok((Some(value), events))
        })?;
        drop(guard);
        if let Some(wake) = self.rule_queue.get().filter(|_| rules_due) {
            wake();
        }
        Ok(written)
    }

    /// Reads what changed since the last look. `added` counts the messages that came with it, also when it ends badly.
    pub(super) fn look(&self, account_id: u32, added: &mut usize) -> AppResult<()> {
        let (account, seen) = self.opened(account_id)?;
        let source = self.source(&account)?;
        let started = self.context.clock.now();
        match self.catch_up(source, &account, &seen) {
            Err(error) if error.code == CURSOR_EXPIRED => self.begin(source, &account, &seen, added),
            Ok(true) => {
                self.read_waiting(source, account_id, added)?;
                self.looked(account_id, started)
            }
            // Somebody else is at it.
            other => other.map(drop),
        }
    }

    /// Brings into the rows what changed since the last look, and notes the messages that have to be read. Whether it was
    /// written: not when somebody else wrote meanwhile.
    pub(super) fn catch_up(&self, source: &dyn MailboxSource, account: &Account, seen: &Store) -> AppResult<bool> {
        if account.remote.cursor.is_empty() {
            return Err(AppError::new(CURSOR_EXPIRED, "This mailbox was never looked at"));
        }
        let changes = source.changes(account, &account.remote.cursor)?;
        let mut told: BTreeMap<u64, Told> = BTreeMap::new();
        for (id, change) in changes.changes {
            let one = told.entry(id).or_default();
            match change {
                Change::Arrived => one.arrived = true,
                Change::Gone => one.gone = true,
                Change::Labels(labels, on) => {
                    for label in labels {
                        one.labels.retain(|(known, _)| *known != label);
                        one.labels.push((label, on));
                    }
                }
            }
        }
        let now = self.context.clock.now();
        let named = told.values().all(|one| one.labels.iter().all(|(id, _)| account.remote.knows(std::slice::from_ref(id))));
        let old = !(0..LABELS_SECS).contains(&(now - account.remote.labels_at));
        let labels = if named && !old { None } else { Some(source.labels(account)?) };
        let written = self.write_mailbox(account, seen, |writing| {
            if let Some(labels) = labels {
                writing.name(labels, now)?;
            }
            writing.follow(&told)?;
            writing.let_go()?;
            writing.account.remote.cursor = changes.cursor;
            Ok(())
        })?;
        Ok(written.is_some())
    }

    /// The first look, and the one after the provider has forgotten the changes since the last: the place in the
    /// history, the newest messages of the Inbox, and an inventory to do again. What is here stays as it is until the
    /// inventory reaches it. No notification announces these messages, and the rules see those that came after the last
    /// look (`Writing::enter_late`).
    fn begin(&self, source: &dyn MailboxSource, account: &Account, seen: &Store, added: &mut usize) -> AppResult<()> {
        let started = self.context.clock.now();
        let start = source.start(account)?;
        let inbox = start.labels.iter().find(|label| label.name == "\\Inbox").map(|label| label.id.as_str());
        let page = source.page(account, inbox, "", FIRST, Pace::Asked)?;
        let ids: Vec<u64> = page.messages.iter().map(|(id, _)| *id).collect();
        let Headers { found, error } = source.headers(account, &ids, "", Pace::Asked);
        let written = self.write_mailbox(account, seen, |writing| {
            writing.account.remote.begin(start.cursor, start.labels, started);
            // A walk that was not over leaves its own to this one.
            writing.account.remote.inventory.since = account.remote.inventory.since.or(account.last_sync);
            let read: HashSet<u64> = found.iter().map(|(id, _)| *id).collect();
            for id in ids.iter().filter(|id| !read.contains(id)) {
                writing.account.remote.wait_for(*id, false);
            }
            let written = writing.enter_late(self, found, true)?;
            if account.last_sync.is_none() {
                message_rule::imported(writing.store, account.id);
            }
            let history = &mut writing.account.history;
            *history = HistoryProgress { total: start.total, unread_notice_shown: history.unread_notice_shown, mark_read_before: history.mark_read_before, ..Default::default() };
            writing.report();
            Ok(written.iter().filter(|one| one.new).count())
        })?;
        *added += written.unwrap_or_default();
        match error {
            Some(error) => Err(error),
            None => self.looked(account.id, started),
        }
    }

    /// Reads the messages the changes named, a group at a time: each group is saved with what is left of the list.
    fn read_waiting(&self, source: &dyn MailboxSource, account_id: u32, added: &mut usize) -> AppResult<()> {
        loop {
            let (account, seen) = self.opened(account_id)?;
            let lot = ready(&account.remote, &seen, account_id)?;
            if lot.is_empty() {
                return Ok(());
            }
            let Headers { found, error } = source.headers(&account, &lot, "", Pace::Asked);
            let unnamed = found.iter().filter_map(|(_, listed)| listed.as_ref()).any(|listed| !account.remote.knows(&listed.email.remote_labels));
            let labels = if unnamed { Some(source.labels(&account)?) } else { None };
            let read = found.len();
            let now = self.context.clock.now();
            let written = self.write_mailbox(&account, &seen, |writing| {
                if let Some(labels) = labels {
                    writing.name(labels, now)?;
                }
                writing.receive(self, &lot, found)
            })?;
            let moved_on = written.is_none();
            *added += written.unwrap_or_default();
            if let Some(error) = error {
                return Err(error);
            }
            // Another process is at it, or the provider said nothing.
            if moved_on || read == 0 {
                return Ok(());
            }
        }
    }

    /// The end of a look that went well.
    fn looked(&self, account_id: u32, started: i64) -> AppResult<()> {
        let (account, seen) = self.opened(account_id)?;
        let nothing_left = ready(&account.remote, &seen, account_id)?.is_empty();
        let now = self.context.clock.now();
        let last_id = self.write_mailbox(&account, &seen, |writing| {
            let own = &mut writing.account;
            own.last_sync = Some(now);
            own.offline_sync_error = None;
            // The cursor predates the downloads. A rule switched on during them must not see earlier arrivals.
            if !own.remote.waiting.iter().any(|row| row.arrived) {
                own.remote.looked_at = Some(started);
            }
            if own.remote.inventory.checked && !own.remote.inventory.complete && nothing_left {
                own.remote.inventory.complete = true;
                own.remote.inventory.since = None;
                own.history.complete = true;
                own.history.fetched = own.history.total;
                own.history.last_error = None;
                writing.report();
            }
            Ok(writing.store.next_id)
        })?;
        if let Some(last_id) = last_id {
            lock_set(&self.synced).insert(account_id, LastMerge { last_id, unlisted: Vec::new(), inbox: None });
            self.prove_sent(account_id);
            if let Err(error) = self.reconsider(account_id) {
                eprintln!("rules: what account {account_id} has left open was not decided: {}", error.code);
            }
        }
        Ok(())
    }

    /// What the rules have left open is asked again at every look, also when no mail came: an action whose end nobody
    /// saw, what a process without the queue noted, the messages whose files the headers do not name. The look that
    /// calls this has gone well, and stays so whatever happens here.
    fn reconsider(&self, account_id: u32) -> AppResult<()> {
        let store = self.context.read_shared()?;
        if self.rule_queue.get().is_none() || open_decisions(&store, account_id).next().is_none() {
            return Ok(());
        }
        let (account, seen) = self.opened(account_id)?;
        self.write_mailbox(&account, &seen, |writing| writing.reconsider(self, &HashMap::new()))?;

        let (account, seen) = self.opened(account_id)?;
        let mut waiting: Vec<(i64, u64)> = open_decisions(&seen, account_id).filter(|one| one.state == DecisionState::Waiting).map(|one| (one.at, one.email_id)).collect();
        waiting.sort_unstable_by(|a, b| b.cmp(a));
        // shortcut: ten messages that can never be read would hold the older ones. Set them aside if the pilot meets them.
        let ids: Vec<u64> = waiting.into_iter().map(|(_, id)| id).take(FILES_AT_ONCE).collect();
        let mut files: HashMap<u64, Vec<Attachment>> = HashMap::new();
        let mut error = None;
        for row in seen.emails.pick(&ids, Parts::Heads)?.iter().filter(|row| row.remote_only && row.folder == "Inbox") {
            match self.context.mail.load_body_preview(&account, row) {
                Ok(email) => drop(files.insert(row.id, email.attachments)),
                Err(failed) => {
                    let over = failed.code == PAUSED || failed.code == "sign_in_expired";
                    error = Some(failed);
                    if over {
                        break;
                    }
                }
            }
        }
        if !files.is_empty() {
            self.write_mailbox(&account, &seen, |writing| writing.reconsider(self, &files))?;
        }
        error.map_or(Ok(()), Err)
    }

    /// One step of the work behind the looks; `Ok(true)` when another one is due right away.
    pub fn backfill(&self, account_id: u32) -> AppResult<bool> {
        let store = self.context.read_shared()?;
        let own = store.account(account_id).is_some_and(Account::by_identity);
        drop(store);
        if !own {
            return history::run_batch(&self.context, account_id);
        }
        let (account, seen) = self.opened(account_id)?;
        let remote = &account.remote;
        if remote.cursor.is_empty() || !history::work_due(&account) {
            return Ok(false);
        }
        let source = self.source(&account)?;
        let step = if let Some(before) = account.history.mark_read_before {
            self.read_before(source, &account, &seen, before)
        } else if remote.inventory.complete {
            self.download_next(source, &account, &seen)
        } else if remote.inventory.walked {
            self.check_unseen(source, &account, &seen)
        } else {
            self.walk(source, &account, &seen)
        };
        match step {
            // The provider asked to wait, or this minute's share is spent: the next look comes back here.
            Err(error) if error.code == PAUSED => Ok(false),
            Err(error) if error.code == "storage_full" => history::stop_for_space(&self.context, &account, &error),
            Err(error) => history::failed(&self.context, &account, error),
            step => step,
        }
    }

    /// The next messages of the page the inventory is at. The page is left when nothing of it is missing here.
    // shortcut: a message pushed off a page by a deletion above it would be missed if the pages were counted by place; Gmail's go on after a message. Check it on the pilot.
    fn walk(&self, source: &dyn MailboxSource, account: &Account, seen: &Store) -> AppResult<bool> {
        let remote = &account.remote;
        let page = match source.page(account, None, &remote.inventory.page, PAGE, Pace::Spare) {
            Err(error) if error.code == PAGE_EXPIRED => {
                self.write_mailbox(account, seen, |writing| {
                    let inventory = &mut writing.account.remote.inventory;
                    *inventory = Inventory { since: inventory.since, ..Default::default() };
                    Ok(())
                })?;
                return Ok(true);
            }
            page => page?,
        };
        let ids: Vec<u64> = page.messages.iter().map(|(id, _)| *id).collect();
        let here = rows(seen, account.id, &ids)?;
        let known = |rows: &Vec<SharedEmail>| rows.iter().all(|row| row.remote_generation == remote.generation);
        let old: Vec<&(u64, String)> = page.messages.iter().filter(|(id, _)| here.get(id).is_some_and(|rows| !known(rows))).collect();
        if !old.is_empty() && !self.census(source, account)? {
            return Ok(true);
        }
        let mut states: HashMap<u64, RemoteState> = HashMap::new();
        if let Some(census) = lock_set(&self.census).get(&account.id) {
            for (id, thread) in old {
                let labels = remote_sync::sorted(census.labels.get(id).cloned().unwrap_or_default());
                states.extend(here[id].iter().map(|row| (row.id, RemoteState { id: *id, thread: thread.clone(), labels: labels.clone() })));
            }
        }
        let apart: HashSet<u64> = remote.inventory.apart.iter().copied().chain(remote.waiting.iter().map(|waiting| waiting.id)).collect();
        let mut missing: Vec<u64> = ids.iter().copied().filter(|id| !here.contains_key(id) && !apart.contains(id)).collect();
        let left = missing.len().saturating_sub(HEADERS_AT_ONCE);
        missing.truncate(HEADERS_AT_ONCE);
        let Headers { found, error } = if missing.is_empty() { Headers::default() } else { source.headers(account, &missing, &remote.cursor, Pace::Spare) };
        let over = left == 0 && error.is_none();
        let resolved = (ids.len() - left - (missing.len() - found.len())) as u32;
        let now = self.context.clock.now();
        self.write_mailbox(account, seen, |writing| {
            writing.place(&states)?;
            // What takes no row, or is told by the next look, is not asked for again.
            let own = writing.account.remote.clone();
            let (found, aside): (Vec<_>, Vec<_>) = found.into_iter().partition(|(_, listed)| {
                listed.as_ref().is_some_and(|listed| !listed.later && !own.placement(&listed.email.remote_labels).0.skip)
            });
            writing.enter_late(self, found, false)?;
            let inventory = &mut writing.account.remote.inventory;
            let mut fetched = inventory.done + resolved;
            if over {
                inventory.done += ids.len() as u32;
                fetched = inventory.done;
                inventory.walked = page.next.is_empty();
                inventory.page = page.next;
                inventory.apart.clear();
            } else {
                inventory.apart.extend(aside.iter().map(|(id, _)| *id));
            }
            writing.counted(fetched, now)
        })?;
        match error {
            Some(error) => Err(error),
            None => Ok(true),
        }
    }

    /// Lists the next messages of one label. Whether every label was listed.
    fn census(&self, source: &dyn MailboxSource, account: &Account) -> AppResult<bool> {
        let generation = account.remote.generation;
        let taken = lock_set(&self.census).remove(&account.id).filter(|census| census.generation == generation);
        let mut census = taken.unwrap_or_else(|| Census {
            generation,
            left: account.remote.labels.iter().filter(|label| label.matters()).map(|label| label.id.clone()).collect(),
            ..Default::default()
        });
        let step = census.left.last().cloned().map(|label| (source.page(account, Some(&label), &census.place, PAGE, Pace::Spare), label));
        let result = match step {
            None => Ok(()),
            Some((Ok(page), label)) => {
                for (id, _) in page.messages {
                    let labels = census.labels.entry(id).or_default();
                    if !labels.contains(&label) {
                        labels.push(label.clone());
                    }
                }
                census.place = page.next;
                if census.place.is_empty() {
                    census.left.pop();
                }
                Ok(())
            }
            Some((Err(error), _)) if error.code == PAGE_EXPIRED => {
                census.place.clear();
                Ok(())
            }
            // The label was deleted meanwhile: nothing has it.
            Some((Err(error), _)) if error.code == "not_found" => {
                census.left.pop();
                census.place.clear();
                Ok(())
            }
            Some((Err(error), _)) => Err(error),
        };
        let ready = census.left.is_empty();
        lock_set(&self.census).insert(account.id, census);
        result.map(|()| ready)
    }

    /// Asks by itself for every message that no page named: only its own answer says that it is gone.
    fn check_unseen(&self, source: &dyn MailboxSource, account: &Account, seen: &Store) -> AppResult<bool> {
        lock_set(&self.census).remove(&account.id);
        let waiting: HashSet<u64> = account.remote.waiting.iter().map(|waiting| waiting.id).collect();
        let mut unseen: Vec<u64> = Vec::new();
        seen.emails.walk(Some(account.id), Which::Unseen(account.remote.generation), Parts::Heads, |row| {
            unseen.extend(row.remote_global_id.filter(|id| !waiting.contains(id) && !unseen.contains(id)));
            unseen.len() < HEADERS_AT_ONCE
        })?;
        let Headers { found, error } = if unseen.is_empty() { Headers::default() } else { source.headers(account, &unseen, "", Pace::Spare) };
        let read = found.len();
        self.write_mailbox(account, seen, |writing| {
            if unseen.is_empty() {
                let mut doubtful = 0;
                writing.store.emails.visit(Some(account.id), Which::All, Parts::Heads, |row| doubtful += u32::from(unverified(row)))?;
                writing.account.remote.inventory.checked = true;
                writing.account.remote.inventory.unverified = doubtful;
                return Ok(());
            }
            writing.enter_late(self, found, false)?;
            Ok(())
        })?;
        if let Some(error) = error {
            return Err(error);
        }
        if unseen.is_empty() {
            // What changed while the last pages were read: only then is the list whole.
            self.look(account.id, &mut 0)?;
        }
        Ok(read > 0)
    }
}

impl MailService {
    /// One page of what the provider's own search finds. Only the messages that are not here yet are read, a few at a
    /// time, and those that came before a stop or an error stay.
    pub(super) fn find(&self, account_id: u32, query: &str, everywhere: bool, place: &str) -> AppResult<Found> {
        let (account, _) = self.opened(account_id)?;
        let page = self.source(&account)?.search(&account, query, everywhere, place, REMOTE_PAGE)?;
        let ids: Vec<u64> = page.messages.iter().map(|(id, _)| *id).collect();
        let mut found = Found { listed: ids.len() as u32, next: page.next, ..Default::default() };
        let mut asked: HashSet<u64> = HashSet::new();
        // What came in or changed after the last look: the look has to tell of it, so that new mail is new mail.
        let mut behind = false;
        let mut tries = 0;
        while found.error.is_none() {
            let (account, seen) = self.opened(account_id)?;
            let here = rows(&seen, account_id, &ids)?;
            let known = |id: &u64| here.get(id).is_some_and(|rows| rows.iter().any(|row| !row.remote_deleted));
            let waiting: HashSet<u64> = account.remote.waiting.iter().filter(|waiting| !waiting.known).map(|waiting| waiting.id).collect();
            behind |= ids.iter().any(|id| waiting.contains(id));
            let lot: Vec<u64> = ids.iter().copied().filter(|id| !asked.contains(id) && !waiting.contains(id) && !known(id)).take(FIRST).collect();
            if lot.is_empty() {
                break;
            }
            if self.search_cancel.load(Ordering::Relaxed) {
                found.error = Some(AppError::new("cancelled", "Server search cancelled"));
                break;
            }
            let Headers { found: came, error } = self.source(&account)?.headers(&account, &lot, &account.remote.cursor, Pace::Now);
            let read: Vec<u64> = came.iter().map(|(id, _)| *id).collect();
            let later = came.iter().any(|(_, listed)| listed.as_ref().is_some_and(|listed| listed.later));
            let written = self.write_mailbox(&account, &seen, |writing| {
                let now = came.into_iter().filter(|(_, listed)| listed.as_ref().is_some_and(|listed| !listed.later)).collect();
                let written = writing.enter_late(self, now, false)?;
                Ok(written.iter().filter(|one| one.new).count())
            })?;
            found.error = error;
            match written {
                Some(new) => {
                    found.added += new;
                    behind |= later;
                    asked.extend(read);
                }
                None if tries < 3 => tries += 1,
                None => found.error = Some(AppError::new("busy", "The mailbox is being synchronized. Try again in a moment.")),
            }
        }
        if behind && found.error.is_none() {
            found.error = self.look(account_id, &mut found.added).err();
        }
        let (_, seen) = self.opened(account_id)?;
        let mut here = rows(&seen, account_id, &ids)?;
        found.rows = ids.iter().filter_map(|id| here.remove(id)).flatten().map(|row| row.id).collect();
        Ok(found)
    }

    /// Brings the content of the next messages to this computer, newest first, for an account that keeps all of them.
    // shortcut: a message that can never be read holds those older than it when a whole group of them fails. Set them aside if the pilot meets one.
    fn download_next(&self, source: &dyn MailboxSource, account: &Account, seen: &Store) -> AppResult<bool> {
        let mut left: Vec<(i64, u64)> = Vec::new();
        seen.emails.glances(Some(account.id), |row| {
            // One downloaded before the pages were kept is downloaded once more (`Email::page`).
            if (row.has(mark::REMOTE_ONLY) || !row.has(mark::PAGE)) && row.global_id.is_some() {
                left.push((row.date, row.id));
            }
        })?;
        left.sort_unstable_by(|a, b| b.cmp(a));
        let ids: Vec<u64> = left.into_iter().map(|(_, id)| id).collect();
        let mut came: Vec<Email> = Vec::new();
        let mut error = None;
        let mut asked = 0;
        for ids in ids.chunks(DOWNLOADS) {
            for row in seen.emails.pick(ids, Parts::Heads)?.iter().filter(|row| !row.remote_deleted) {
                asked += 1;
                match source.download(account, row) {
                    Ok(email) => came.push(email),
                    // It is gone: the next look says so.
                    Err(failed) if failed.code == "not_found" => {}
                    Err(failed) => {
                        let over = failed.code == PAUSED || failed.code == "sign_in_expired";
                        error = Some(failed);
                        if over {
                            break;
                        }
                    }
                }
            }
            if asked > 0 {
                break;
            }
        }
        let paths: Vec<String> = came.iter().flat_map(Email::saved_files).map(|(path, _)| path.clone()).collect();
        let whole = asked == 0;
        let any = !came.is_empty();
        let written = self.write_mailbox(account, seen, |writing| {
            for email in &came {
                if let Some(row) = writing.store.emails.by_id_mut(email.id).filter(|row| (row.remote_only || row.page.is_none()) && !row.remote_deleted) {
                    let before = row.clone();
                    sync_merge::keep(row, email);
                    let left = sync_merge::left_behind(&before, row);
                    writing.store.cache_removals.extend(left);
                    writing.touched.push(email.id);
                }
            }
            writing.account.offline_sync_complete = whole;
            writing.account.offline_sync_error = error.as_ref().filter(|error| error.code != PAUSED).map(|error| error.message.clone());
            Ok(())
        });
        if !matches!(written, Ok(Some(()))) {
            // The files are on the disk and no message has them.
            self.context.update(|store| {
                for path in &paths {
                    if !store.cache_removals.contains(path) {
                        store.cache_removals.push(path.clone());
                    }
                }
                Ok(())
            })?;
            // The next try writes the same names: none of them can still wait to be deleted.
            let cleaned = self.context.cleanup_mail_cache();
            written?;
            cleaned?;
        }
        match error {
            Some(error) if !any => Err(error),
            _ => Ok(any),
        }
    }
}

/// The decisions of the rules about the messages of an account that a look can close.
fn open_decisions(store: &Store, account_id: u32) -> impl Iterator<Item = &RuleDecision> {
    store.rule_decisions.iter().filter(move |one| one.account_id == account_id && (one.state == DecisionState::Waiting || one.unseen()))
}

/// The next messages to read of those the changes named. One the person is acting on waits for the end of the action.
fn ready(remote: &RemoteSync, store: &Store, account_id: u32) -> AppResult<Vec<u64>> {
    let mut ids: Vec<u64> = remote.waiting.iter().filter(|waiting| !waiting.known).map(|waiting| waiting.id).collect();
    let acting: Vec<u64> = messages_waiting(store).into_iter().collect();
    let held: HashSet<u64> = store.emails.pick(&acting, Parts::Heads)?.iter().filter(|row| row.account_id == account_id).filter_map(|row| row.remote_global_id).collect();
    ids.retain(|id| !held.contains(id));
    ids.truncate(HEADERS_AT_ONCE);
    Ok(ids)
}

/// The rows of these messages, by their identity: one each, unless two were written before it was known.
pub(super) fn rows(store: &Store, account_id: u32, ids: &[u64]) -> AppResult<HashMap<u64, Vec<SharedEmail>>> {
    let mut found: HashMap<u64, Vec<SharedEmail>> = HashMap::new();
    for ids in ids.chunks(sync_merge::BATCH) {
        store.emails.visit(Some(account_id), Which::Global(ids), Parts::Heads, |row| {
            if let Some(id) = row.remote_global_id {
                found.entry(id).or_default().push(row.clone());
            }
        })?;
    }
    Ok(found)
}

impl Writing<'_> {
    /// How far the inventory is.
    fn report(&mut self) {
        let history = &self.account.history;
        self.events.push(AppEvent::HistoryProgress { account_id: self.account.id, fetched: history.fetched, total: history.total, complete: history.complete });
    }
    fn counted(&mut self, fetched: u32, now: i64) -> AppResult<()> {
        let history = &mut self.account.history;
        // Whole only when the last look says so.
        history.fetched = fetched.min(history.total.saturating_sub(1));
        history.last_error = None;
        let notice = history::note_unread(self.store, self.account.id, &mut self.account.history, now, true)?;
        self.report();
        self.events.extend(notice);
        Ok(())
    }

    /// The labels as they are named now, on the rows too.
    pub(super) fn name(&mut self, labels: Vec<RemoteLabel>, now: i64) -> AppResult<()> {
        let before = self.account.remote.clone();
        self.account.remote.labels = labels;
        self.account.remote.labels_at = now;
        for label in self.account.remote.renamed(&before) {
            let ids = self.store.emails.ids(Some(self.account.id), Which::Labelled(&label.name), |row| row.remote_labels.contains(&label.id))?;
            let remote = &self.account.remote;
            let touched = &mut self.touched;
            self.store.emails.change_each(&ids, |row| {
                if remote.rename(&before, row) {
                    touched.push(row.id);
                }
            });
        }
        Ok(())
    }

    /// Applies the changes to the messages that are here, and puts the others in the list of those to read.
    fn follow(&mut self, told: &BTreeMap<u64, Told>) -> AppResult<()> {
        let ids: Vec<u64> = told.keys().copied().collect();
        let here = rows(self.store, self.account.id, &ids)?;
        let mut states: HashMap<u64, RemoteState> = HashMap::new();
        for (id, told) in told {
            let remote = &mut self.account.remote;
            match here.get(id) {
                // Only its own answer says that it is gone.
                Some(rows) if told.gone => {
                    if rows.iter().any(|row| !row.remote_deleted) {
                        remote.wait_for(*id, false);
                    }
                }
                None if told.gone => remote.waiting.retain(|waiting| waiting.id != *id),
                Some(rows) if rows.iter().all(|row| row.remote_generation == remote.generation) => {
                    if !told.labels.is_empty() {
                        let state = |row: &SharedEmail| RemoteState { id: *id, thread: row.remote_thread.clone(), labels: RemoteSync::after(&row.remote_labels, &told.labels) };
                        states.extend(rows.iter().map(|row| (row.id, state(row))));
                    }
                }
                _ => remote.wait_for(*id, told.arrived),
            }
        }
        self.place(&states)
    }

    /// Brings into these rows, by their id here, what the provider says of their messages.
    pub(super) fn place(&mut self, states: &HashMap<u64, RemoteState>) -> AppResult<()> {
        let ids: Vec<u64> = states.keys().copied().collect();
        for ids in ids.chunks(sync_merge::BATCH) {
            let seen: HashMap<u64, SharedEmail> = self.seen.emails.pick(ids, Parts::Heads)?.into_iter().map(|row| (row.id, row)).collect();
            let (remote, held, touched) = (&self.account.remote, &self.held, &mut self.touched);
            self.store.emails.change_each(ids, |row| {
                let id = row.id;
                let was = seen.get(&id).map(|was| &**was);
                if let Some(state) = states.get(&id)
                    && remote.place(row, state, was, held.contains(&id))
                {
                    touched.push(id);
                }
            });
        }
        // The action can still be taken back: what the provider says counts again when it ends.
        for state in states.iter().filter(|(id, _)| self.held.contains(id)).map(|(_, state)| state) {
            self.account.remote.hold(state.id);
        }
        Ok(())
    }

    /// Shows what the provider said of the messages whose action has ended since: it is in their rows already.
    fn let_go(&mut self) -> AppResult<()> {
        let known: Vec<u64> = self.account.remote.waiting.iter().filter(|waiting| waiting.known).map(|waiting| waiting.id).collect();
        let mut here = rows(self.store, self.account.id, &known)?;
        here.retain(|_, rows| rows.iter().all(|row| !self.held.contains(&row.id)));
        self.account.remote.waiting.retain(|waiting| !waiting.known || !here.contains_key(&waiting.id));
        let mut states = HashMap::new();
        for (id, rows) in here {
            for row in rows.iter().filter(|row| !row.remote_deleted) {
                states.insert(row.id, RemoteState { id, thread: row.remote_thread.clone(), labels: row.remote_labels.clone() });
            }
        }
        self.place(&states)
    }

    /// Writes the messages whose headers came: into the row each one has, or as a new one. `sorted`: new mail, or the
    /// first list, that Qamille sorts by itself as it does with every synchronization.
    pub(super) fn enter(&mut self, found: Vec<(u64, Option<Listed>)>, sorted: bool) -> AppResult<Vec<Written>> {
        let ids: Vec<u64> = found.iter().map(|(id, _)| *id).collect();
        let here = rows(self.store, self.account.id, &ids)?;
        let mut states: HashMap<u64, RemoteState> = HashMap::new();
        let mut names: HashMap<u64, String> = HashMap::new();
        let (mut gone, mut written) = (Vec::new(), Vec::new());
        for (id, listed) in found {
            let mut rows: Vec<u64> = here.get(&id).into_iter().flatten().map(|row| row.id).collect();
            let Some(Listed { email, .. }) = listed else {
                gone.extend(rows);
                continue;
            };
            let state = RemoteState { id, thread: email.remote_thread.clone(), labels: email.remote_labels.clone() };
            let (received, files_unknown) = (email.received_at.unwrap_or(email.date), email.attachments_unknown);
            let email = self.account.remote.row(email);
            if rows.is_empty() {
                // A message sent from here has a row without the provider's identity.
                rows.extend(email.as_ref().and_then(|email| known(&self.store.emails, self.account.id, email)));
            }
            // The provider can give its own Message-ID to a message sent from here, and the answers to it name that one.
            if let Some(email) = email.as_ref().filter(|email| !email.message_id.is_empty()) {
                let other = |row: &&SharedEmail| row.local_sent && row.message_id.trim_matches(['<', '>']) != email.message_id.trim_matches(['<', '>']);
                names.extend(here.get(&id).into_iter().flatten().filter(other).map(|row| (row.id, email.message_id.clone())));
            }
            let (id, new) = match (rows.first(), email) {
                (Some(first), _) => (*first, false),
                (None, Some(email)) => (self.insert(email, sorted), true),
                // A draft: it is in a list of its own.
                (None, None) => continue,
            };
            states.extend(rows.into_iter().map(|row| (row, state.clone())));
            written.push(Written { id, received, new, files_unknown });
        }
        self.place(&states)?;
        let named: Vec<u64> = names.keys().copied().collect();
        self.store.emails.change_each(&named, |row| row.message_id = names[&row.id].clone());
        let (generation, touched) = (self.account.remote.generation, &mut self.touched);
        self.store.emails.change_each(&gone, |row| {
            if deleted(row, generation) {
                touched.push(row.id);
            }
        });
        Ok(written)
    }
    fn insert(&mut self, mut email: Email, sorted: bool) -> u64 {
        email.received_at = None;
        // The labels Qamille guesses go beside those of the provider.
        let labels = email.labels.clone();
        let id = if sorted {
            sync_merge::admit(self.store, email)
        } else {
            email.id = self.store.new_id();
            let id = email.id;
            self.store.emails.push(email);
            id
        };
        if let Some(row) = self.store.emails.by_id_mut(id).filter(|_| sorted) {
            let guessed = std::mem::replace(&mut row.labels, labels);
            for label in guessed {
                if !row.labels.contains(&label) {
                    row.labels.push(label);
                }
            }
        }
        self.account.offline_sync_complete = false;
        self.touched.push(id);
        id
    }

    /// Of the messages just written, those of the Inbox, as the rules look at them.
    fn inbox(&self, written: &[Written], new_since: Option<i64>) -> Vec<message_rule::Listed> {
        let here = |one: &&Written| self.store.email(one.id).is_some_and(|row| row.folder == "Inbox");
        written.iter().filter(here).map(|one| message_rule::Listed {
            id: one.id,
            received: one.received,
            new_since: new_since.filter(|_| one.new),
            files_unknown: one.files_unknown,
        }).collect()
    }
    fn ask_rules(&mut self, mail: &MailService, listed: &[message_rule::Listed], announced: &mut Vec<u64>) {
        if message_rule::unseen(self.store, self.account.id) {
            self.events.push(AppEvent::RulesChanged);
        }
        self.rules_due |= message_rule::receive(self.store, self.account.id, listed, announced, mail.rule_queue.get().is_some(), mail.context.clock.now_ms());
    }

    /// Writes messages that no change told of as new mail, so none of them is announced. After the provider has
    /// forgotten its changes, those received since the last look are new for the rules of the person all the same,
    /// however late they are found. The others were already there.
    fn enter_late(&mut self, mail: &MailService, found: Vec<(u64, Option<Listed>)>, sorted: bool) -> AppResult<Vec<Written>> {
        let since = self.account.remote.inventory.since.map(|since| since - ARRIVAL_SLACK_SECS);
        let (late, old): (Vec<_>, Vec<_>) = found.into_iter().partition(|(_, listed)| {
            listed.as_ref().zip(since).is_some_and(|(listed, since)| listed.email.received_at.unwrap_or(listed.email.date) >= since)
        });
        let mut written = self.enter(old, sorted)?;
        message_rule::passed_over(self.store, self.account.id);
        if !late.is_empty() {
            let late = self.enter(late, sorted)?;
            let inbox = self.inbox(&late, None);
            self.ask_rules(mail, &inbox, &mut Vec::new());
            written.extend(late);
        }
        Ok(written)
    }

    /// Asks the rules again about what they have left open; `files`: those of the messages whose list was just read.
    fn reconsider(&mut self, mail: &MailService, files: &HashMap<u64, Vec<Attachment>>) -> AppResult<()> {
        let named: Vec<u64> = files.keys().copied().collect();
        let touched = &mut self.touched;
        self.store.emails.change_each(&named, |row| {
            if row.remote_only && row.attachments.is_empty() && (row.attachments_unknown || !files[&row.id].is_empty()) {
                row.attachments_unknown = false;
                row.attachments = files[&row.id].clone();
                touched.push(row.id);
            }
        });
        // One that is still to read again says nothing of where it is now.
        let unread: HashSet<u64> = self.account.remote.waiting.iter().map(|waiting| waiting.id).collect();
        let open: Vec<u64> = open_decisions(self.store, self.account.id).map(|one| one.email_id).collect();
        let rows = self.store.emails.pick(&open, Parts::Heads)?;
        let listed: Vec<message_rule::Listed> = rows
            .iter()
            .filter(|row| row.folder == "Inbox" && row.remote_global_id.is_none_or(|id| !unread.contains(&id)))
            .map(|row| message_rule::Listed { id: row.id, received: row.date, new_since: None, files_unknown: !files.contains_key(&row.id) })
            .collect();
        self.ask_rules(mail, &listed, &mut Vec::new());
        Ok(())
    }

    /// Writes a group of the messages the changes named. Those that came in since the last look are new mail, for the
    /// notifications and for the rules of the person; the others are not announced. Answers how many messages are new here.
    fn receive(&mut self, mail: &MailService, lot: &[u64], found: Vec<(u64, Option<Listed>)>) -> AppResult<usize> {
        let account_id = self.account.id;
        let read: HashSet<u64> = found.iter().map(|(id, _)| *id).collect();
        let waiting = std::mem::take(&mut self.account.remote.waiting);
        let new: HashSet<u64> = waiting.iter().filter(|waiting| waiting.arrived).map(|waiting| waiting.id).collect();
        // What did not come goes to the end: one message that cannot be read does not hold the others.
        let (left, asked): (Vec<_>, Vec<_>) = waiting.into_iter().filter(|waiting| !read.contains(&waiting.id)).partition(|waiting| !lot.contains(&waiting.id));
        self.account.remote.waiting = left.into_iter().chain(asked).collect();
        let (new, other): (Vec<_>, Vec<_>) = found.into_iter().partition(|(id, _)| new.contains(id));
        let mut written = self.enter_late(mail, other, true)?;
        let arrivals = self.enter(new, true)?;
        // As in every synchronization: the first one of this process only says where new mail begins.
        let since = self.account.last_sync.filter(|_| lock_set(&mail.synced).contains_key(&account_id)).map(|last| last - ARRIVAL_SLACK_SECS);
        let row = |store: &Store, id: u64| store.email(id).map(|row| (row.folder == "Inbox", row.read || row.done));
        let mut announced: Vec<u64> = arrivals
            .iter()
            .filter(|one| one.new && since.is_some_and(|since| one.received >= since) && row(self.store, one.id) == Some((true, false)))
            .map(|one| one.id)
            .collect();
        // Only messagesAdded proves arrival since a previous look. A label change or an inventory does not.
        let mut inbox = self.inbox(&written, None);
        inbox.extend(self.inbox(&arrivals, self.account.remote.looked_at));
        written.extend(arrivals);
        self.ask_rules(mail, &inbox, &mut announced);
        self.events.push(AppEvent::MailArrived { account_id, ids: announced });
        Ok(written.iter().filter(|one| one.new).count())
    }
}

