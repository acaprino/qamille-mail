//! Conversations: which messages belong together, the list row they form and the replies under it.
//!
//! A conversation is a set, computed here once for the list, the export, the reminders, the
//! actions and the rows SQLite keeps (`infrastructure::conversation_store`). ADR-0010 adds the
//! parent of each message, from `Email::in_reply_to`, and walks the set in tree order.
use super::{
    emails::{Emails, Parts, SharedEmail, Unreadable, Which},
    glance::{Glance, mark},
    model::{Email, Store},
    pec::attachment_count,
    rules::{Section, section_of},
};
use std::{
    cmp::Reverse,
    collections::{BTreeMap, BTreeSet, HashMap, HashSet},
};

/// The keys that link a message to others of its account: Message-ID and thread, without angle
/// brackets, never empty.
pub fn link_keys<'a>(message_id: &'a str, thread_id: &'a str) -> impl Iterator<Item = &'a str> {
    let (message, thread) = (normalize_id(message_id), normalize_id(thread_id));
    [message, if thread == message { "" } else { thread }].into_iter().filter(|link| !link.is_empty())
}

/// Resolve provider thread IDs and reply chains without joining different accounts
/// or treating missing IDs as a shared conversation. The group is named after its first message
/// in the order of `emails`.
pub fn conversation_ids<E: std::borrow::Borrow<Email>>(emails: &[E]) -> HashMap<u64, u64> {
    fn root(parents: &mut [usize], mut index: usize) -> usize {
        while parents[index] != index {
            parents[index] = parents[parents[index]];
            index = parents[index];
        }
        index
    }
    let mut parents: Vec<_> = (0..emails.len()).collect();
    let mut links = HashMap::new();
    for (index, email) in emails.iter().map(E::borrow).enumerate() {
        for link in link_keys(&email.message_id, &email.thread_id) {
            if let Some(&other) = links.get(&(email.account_id, link)) {
                let a = root(&mut parents, index);
                let b = root(&mut parents, other);
                parents[a.max(b)] = a.min(b);
            } else {
                links.insert((email.account_id, link), index);
            }
        }
    }
    emails.iter().map(E::borrow).enumerate().map(|(index, email)| {
        (email.id, emails[root(&mut parents, index)].borrow().id)
    }).collect()
}

/// Every message of the conversation of `anchor`, itself included, in the order it is saved: the
/// group `conversation_ids` makes of all the mail, found by following the links from one message to
/// the others.
pub fn members(emails: &Emails, anchor: &Email, parts: Parts) -> Result<Vec<SharedEmail>, Unreadable> {
    let account = Some(anchor.account_id);
    let mut new: BTreeSet<String> = link_keys(&anchor.message_id, &anchor.thread_id).map(str::to_owned).collect();
    if new.is_empty() {
        return emails.pick(&[anchor.id], parts);
    }
    let mut keys = BTreeSet::new();
    let mut rounds = 0;
    loop {
        rounds += 1;
        let found = emails.select(account, Which::Linked(&new), parts, |_| true)?;
        keys.append(&mut new);
        let links = found.iter().flat_map(|email| link_keys(&email.message_id, &email.thread_id));
        new.extend(links.filter(|link| !keys.contains(*link)).map(str::to_owned));
        if new.is_empty() {
            // Every member has one of the keys: asked for together, they come in order.
            return if rounds == 1 { Ok(found) } else { emails.select(account, Which::Linked(&keys), parts, |_| true) };
        }
    }
}

/// Every message of the conversation of `anchor`, in the order it was written.
pub fn thread(store: &Store, anchor: &Email) -> Result<Vec<Email>, Unreadable> {
    let mut emails: Vec<Email> = members(&store.emails, anchor, Parts::Whole)?.into_iter().map(Email::from).collect();
    emails.sort_by_key(|e| (e.date, e.id));
    Ok(emails)
}

/// A list the person opens (`MailQuery::folder`). The messages it holds are the only ones its
/// commands act on.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum View<'a> {
    Inbox,
    Waiting,
    Tasks,
    Snoozed,
    Label(&'a str),
    Folder(&'a str),
}
impl<'a> View<'a> {
    pub fn of(folder: &'a str) -> Self {
        match folder {
            "" | "Inbox" => Self::Inbox,
            "Waiting" => Self::Waiting,
            "Tasks" => Self::Tasks,
            "Snoozed" => Self::Snoozed,
            other => other.strip_prefix("label:").map_or(Self::Folder(other), Self::Label),
        }
    }
    pub fn holds(self, email: &Email, now: i64) -> bool {
        let labelled = |label: &str| email.labels.iter().any(|own| own == label);
        self.shows(&Glance::of(email), now) && !matches!(self, Self::Label(label) if !labelled(label))
    }
    /// The same of a message at a glance, which does not say its labels: a label holds any message that
    /// can be in its list.
    pub fn shows(self, email: &Glance, now: i64) -> bool {
        match self {
            Self::Inbox => {
                email.folder == "Inbox"
                    && !email.has(mark::DONE)
                    && !email.is_snoozed(now)
                    && !email.waits_until_after(now)
            }
            Self::Waiting => email.is_waiting(),
            Self::Tasks => email.is_task() && email.is_live(),
            Self::Snoozed => email.is_snoozed(now) && email.is_live(),
            Self::Label(_) => email.is_live(),
            Self::Folder(folder) if folder.eq_ignore_ascii_case("Sent") => email.has(mark::SENT),
            Self::Folder(folder) => email.folder.eq_ignore_ascii_case(folder),
        }
    }
    /// The name its saved rows are found by.
    pub fn key(self) -> String {
        match self {
            Self::Inbox => "Inbox".into(),
            Self::Waiting => "Waiting".into(),
            Self::Tasks => "Tasks".into(),
            Self::Snoozed => "Snoozed".into(),
            Self::Label(label) => format!("label:{label}"),
            Self::Folder(folder) => format!("folder:{}", folder.to_ascii_lowercase()),
        }
    }
}

/// The keys of the views that hold `email`. The whole Inbox folder of the provider, finished and
/// snoozed mail included, is not one of them: no list of the app opens it.
pub fn views(email: &Email, now: i64) -> BTreeSet<String> {
    let folder = (!email.folder.eq_ignore_ascii_case("Inbox")).then_some(View::Folder(&email.folder));
    [View::Inbox, View::Waiting, View::Tasks, View::Snoozed, View::Folder("Sent")]
        .into_iter()
        .chain(email.labels.iter().map(|label| View::Label(label)))
        .chain(folder)
        .filter(|view| view.holds(email, now))
        .map(View::key)
        .collect()
}

/// The order of a list: the newest first.
pub fn list_order(email: &Email) -> (Reverse<i64>, Reverse<u64>) {
    (Reverse(email.inbox_date()), Reverse(email.id))
}

/// A pin holds the whole conversation at the top: every message of a conversation with a pinned
/// one is in Pins, also a reply that arrived after the pin.
pub fn holds_pin<E: std::borrow::Borrow<Email>>(conversation: &[E]) -> bool {
    conversation
        .iter()
        .map(E::borrow)
        .any(|e| e.pinned && !matches!(e.folder.as_str(), "Trash" | "Spam"))
}

/// What a list shows of a conversation, computed from its messages in that view.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Row {
    /// The message the row stands for: the first of the view.
    pub head: u64,
    pub date: i64,
    pub section: Section,
    pub pinned: bool,
    pub done: bool,
    pub messages: usize,
    pub unread: usize,
    pub attachments: usize,
}

/// The row of `members`, the messages of one conversation in one view, in the order of the view.
/// `pinned` says the conversation holds a pin (`holds_pin`), in the view or elsewhere.
pub fn row(members: &[&Email], pinned: bool) -> Option<Row> {
    let head = members.first()?;
    let section = members.iter().map(|e| section_of(e)).min_by_key(|section| section.rank())?;
    let pinned = pinned || section == Section::Pins;
    Some(Row {
        head: head.id,
        date: head.inbox_date(),
        section: if pinned { Section::Pins } else { section },
        pinned,
        done: members.iter().all(|e| e.done),
        messages: members.len(),
        unread: members.iter().filter(|e| !e.read).count(),
        attachments: members.iter().map(|e| attachment_count(e)).sum(),
    })
}

/// The rows of one conversation, by the key of the view that shows them.
pub fn rows(conversation: &[&Email], now: i64) -> BTreeMap<String, Row> {
    let pinned = holds_pin(conversation);
    let mut ordered = conversation.to_vec();
    ordered.sort_by_key(|e| list_order(e));
    let mut members: BTreeMap<String, Vec<&Email>> = BTreeMap::new();
    for email in ordered {
        for view in views(email, now) {
            members.entry(view).or_default().push(email);
        }
    }
    members.into_iter().filter_map(|(view, members)| Some((view, row(&members, pinned)?))).collect()
}

/// The messages of `conversation` that `view` holds, in its order: the ones the commands of its row act on.
pub fn shown<'a>(view: View, conversation: &[&'a Email], now: i64) -> Vec<&'a Email> {
    let mut shown: Vec<&Email> = conversation.iter().copied().filter(|email| view.holds(email, now)).collect();
    shown.sort_by_key(|email| list_order(email));
    shown
}

/// The row of `conversation` in `view`, when the view holds any of it.
pub fn row_in(view: View, conversation: &[&Email], now: i64) -> Option<Row> {
    row(&shown(view, conversation, now), holds_pin(conversation))
}

/// When the passing of time alone will move a message of the conversation from a view to another.
pub fn next_change(conversation: &[&Email], now: i64) -> Option<i64> {
    conversation.iter().flat_map(|e| [e.snoozed_until, e.reminder_at]).flatten().filter(|at| *at > now).min()
}

/// The message each one answers, when it is in the conversation (the lowest id if there are copies).
pub fn known_parents(conversation: &[&Email]) -> HashMap<u64, u64> {
    let mut by_key: HashMap<&str, u64> = HashMap::new();
    for email in conversation {
        let key = normalize_id(&email.message_id);
        if !key.is_empty() {
            by_key.entry(key).and_modify(|id| *id = email.id.min(*id)).or_insert(email.id);
        }
    }
    conversation
        .iter()
        .filter_map(|e| by_key.get(parent_header(e)).filter(|parent| **parent != e.id).map(|parent| (e.id, *parent)))
        .collect()
}

/// Whether two versions of a message sit in the same conversation, views and counts.
pub fn same_place(a: &Email, b: &Email) -> bool {
    (a.id, a.account_id, a.local_sent) == (b.id, b.account_id, b.local_sent)
        && a.folder == b.folder
        && a.is_sent() == b.is_sent()
        && a.message_id == b.message_id
        && a.thread_id == b.thread_id
        && a.in_reply_to == b.in_reply_to
        && (a.date, a.returned_at, a.snoozed_until, a.reminder_at, a.due) == (b.date, b.returned_at, b.snoozed_until, b.reminder_at, b.due)
        && (a.read, a.pinned, a.done, a.set_aside, a.category) == (b.read, b.pinned, b.done, b.set_aside, b.category)
        && a.labels == b.labels
        && attachment_count(a) == attachment_count(b)
}

/// Whether two versions of a message say the same thing. A body downloaded or removed from this
/// computer is the same mail; flags, labels and folders are not content.
pub fn same_content(a: &Email, b: &Email) -> bool {
    let files = |e: &Email| e.attachments.iter().map(|file| (file.name.clone(), file.size, file.mime.clone())).collect::<Vec<_>>();
    let here = |e: &Email| !e.remote_only && !e.storage_evicted;
    a.date == b.date
        && a.subject == b.subject
        && a.from_name == b.from_name
        && a.from_addr == b.from_addr
        && a.to == b.to
        && a.cc == b.cc
        && files(a) == files(b)
        && (!here(a) || !here(b) || a.body == b.body)
}

/// The other messages of a conversation that help to read the `found` ones, the most telling first: the
/// latest, that may have changed all that comes before it, then what each found message answers, then the
/// rest of what came after the first of them, from the newest. A message that is there twice counts once.
pub fn around(found: &[&Email], group: &[SharedEmail]) -> Vec<u64> {
    let Some(first) = found.iter().map(|email| (email.date, email.id)).min() else { return Vec::new() };
    let mut later: Vec<&SharedEmail> = group.iter().filter(|email| (email.date, email.id) > first).collect();
    later.sort_by_key(|email| std::cmp::Reverse((email.date, email.id)));
    let answered = found.iter().filter_map(|email| {
        let parent = parent_header(email);
        group.iter().find(|other| !parent.is_empty() && normalize_id(&other.message_id) == parent)
    });
    let mut ids: HashSet<u64> = found.iter().map(|email| email.id).collect();
    let mut keys: HashSet<&str> = found.iter().map(|email| normalize_id(&email.message_id)).collect();
    let ordered = later.first().copied().into_iter().chain(answered).chain(later.iter().skip(1).copied());
    ordered
        .filter(|email| {
            let key = normalize_id(&email.message_id);
            ids.insert(email.id) && (key.is_empty() || keys.insert(key))
        })
        .map(|email| email.id)
        .collect()
}

/// Replies a list row carries; the rest are read on demand (`read_replies`).
pub const REPLY_CAP: usize = 30;

/// One message under a conversation's main row. `parent_id` is `None` for a root of the
/// tree, including a message that answers the main row itself.
pub struct ReplyNode<'a> {
    pub email: &'a Email,
    pub parent_id: Option<u64>,
}

/// A Message-ID without angle brackets or surrounding spaces.
pub fn normalize_id(value: &str) -> &str {
    super::message::key(value)
}

/// The header a message answers. A store written before `in_reply_to` existed (the JSON engine
/// keeps it as it was, and a migration cannot reach it) holds that header in `thread_id` for
/// received mail, so the same fallback the SQLite migration applies is applied here. A reply
/// Qamille sent copied its parent's thread, one level too high, so it is never read that way.
fn parent_header(email: &Email) -> &str {
    let stored = normalize_id(&email.in_reply_to);
    if !stored.is_empty() || email.local_sent || email.folder.eq_ignore_ascii_case("Sent") {
        return stored;
    }
    let thread = normalize_id(&email.thread_id);
    if thread == normalize_id(&email.message_id) {
        ""
    } else {
        thread
    }
}

/// The other messages of the conversation of `main`, in tree order, as the open view `view_folder`
/// lists them. `group` is every message of the conversation, the main one included.
///
/// Listed: not Trash or Spam (unless that folder is the open view, which holds its own members:
/// ADR-0010 INV-004 hides them from the live views only), not the main message nor a copy of it
/// (same Message-ID), and one copy per Message-ID, the lowest id. A message's parent is the one
/// its In-Reply-To names; when that cannot be found it hangs under the oldest message of the
/// whole conversation, if that one is listed, otherwise it is a root. A reply cycle opens at its
/// oldest message. Siblings and roots go by `(date, id)`, depth first.
pub fn reply_tree<'a>(
    main: &Email,
    group: &[&'a Email],
    view_folder: &str,
) -> Vec<ReplyNode<'a>> {
    let main_key = normalize_id(&main.message_id);
    let oldest = group.iter().min_by_key(|e| (e.date, e.id)).map(|e| e.id);
    // The Trash and Spam views list their own folder, the same way `list_mail` matches a folder.
    let hidden = |folder: &str| {
        matches!(folder, "Trash" | "Spam") && !folder.eq_ignore_ascii_case(view_folder)
    };

    let mut candidates: Vec<&'a Email> = group
        .iter()
        .copied()
        .filter(|e| e.id != main.id && !hidden(&e.folder))
        .filter(|e| {
            let key = normalize_id(&e.message_id);
            key.is_empty() || key != main_key
        })
        .collect();
    candidates.sort_by_key(|e| e.id);
    let mut seen = HashSet::new();
    candidates.retain(|e| {
        let key = normalize_id(&e.message_id);
        key.is_empty() || seen.insert(key)
    });
    candidates.sort_by_key(|e| (e.date, e.id));

    let by_id: HashMap<u64, &'a Email> = candidates.iter().map(|e| (e.id, *e)).collect();
    let by_key: HashMap<&str, u64> = candidates
        .iter()
        .filter(|e| !normalize_id(&e.message_id).is_empty())
        .map(|e| (normalize_id(&e.message_id), e.id))
        .collect();

    let mut parent: HashMap<u64, Option<u64>> = HashMap::new();
    for e in &candidates {
        let named = parent_header(e);
        let direct = if named.is_empty() {
            None
        } else if named == main_key {
            Some(None)
        } else {
            by_key.get(named).filter(|&&id| id != e.id).map(|&id| Some(id))
        };
        let chosen = direct.unwrap_or_else(|| {
            oldest.filter(|id| *id != e.id && by_id.contains_key(id))
        });
        parent.insert(e.id, chosen);
    }

    for e in &candidates {
        let mut path = vec![e.id];
        let mut current = e.id;
        while let Some(Some(next)) = parent.get(&current).copied() {
            if let Some(at) = path.iter().position(|id| *id == next) {
                let lowest = path[at..]
                    .iter()
                    .copied()
                    .min_by_key(|id| (by_id[id].date, *id))
                    .expect("a cycle has members");
                parent.insert(lowest, None);
                break;
            }
            path.push(next);
            current = next;
        }
    }

    let mut children: HashMap<Option<u64>, Vec<u64>> = HashMap::new();
    for e in &candidates {
        children.entry(parent[&e.id]).or_default().push(e.id);
    }
    let mut out = Vec::with_capacity(candidates.len());
    let mut visited = HashSet::new();
    let mut stack: Vec<u64> = children.get(&None).into_iter().flatten().rev().copied().collect();
    while let Some(id) = stack.pop() {
        if !visited.insert(id) {
            continue;
        }
        out.push(ReplyNode { email: by_id[&id], parent_id: parent[&id] });
        stack.extend(children.get(&Some(id)).into_iter().flatten().rev().copied());
    }
    // Opening each cycle makes every message reachable; should a case slip through, the
    // message still shows, in date order, instead of silently disappearing.
    for e in &candidates {
        if visited.insert(e.id) {
            out.push(ReplyNode { email: e, parent_id: parent[&e.id] });
        }
    }
    out
}
