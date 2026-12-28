//! One page of a list: its rows in order and what the whole list counts, by conversation or by single
//! message.
//!
//! The archive finds them in the tables it keeps beside the mail (`MessageSource::rows`). `scan` finds
//! the same by looking at every message: for a list in memory, and while the archive is not ready.
use super::{
    conversation::{self, View, conversation_ids, holds_pin},
    emails::{Emails, Parts, SharedEmail, Unreadable, Which},
    mail_identity::members_revision,
    model::Email,
    rules::{Section, section_of},
};
use std::{
    cmp::Reverse,
    collections::{HashMap, HashSet},
};

/// Where a row stands in its list: the newest first, then the greatest id.
#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord)]
pub struct Place {
    pub date: i64,
    pub id: u64,
}

/// What a list shows: a view by conversation (`threads`) or by message.
#[derive(Clone, Copy, Debug)]
pub struct List<'a> {
    pub view: View<'a>,
    pub threads: bool,
    pub now: i64,
}
impl List<'_> {
    fn counts(&self, email: &Email) -> Totals {
        let unread = !email.read;
        Totals { rows: 1, unread: unread.into(), priority: (unread && section_of(email) == Section::Priority).into() }
    }
}

/// Which rows are asked for: `limit` of those after `after`, the first `skip` left out.
#[derive(Clone, Copy, Debug, Default)]
pub struct Range {
    pub after: Option<Place>,
    pub skip: usize,
    pub limit: usize,
}

/// What the whole list holds.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Totals {
    pub rows: usize,
    /// Unread messages.
    pub unread: usize,
    /// Rows under «Priority» with something to read. One in a conversation with a pin is under «Pins».
    pub priority: usize,
}
impl Totals {
    pub fn add(&mut self, other: Self) {
        self.rows += other.rows;
        self.unread += other.unread;
        self.priority += other.priority;
    }
}

/// A row as the archive finds it, with the number of its conversation there.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Found {
    pub place: Place,
    pub account_id: u32,
    pub conversation: i64,
}

/// What `MessageSource::rows` finds.
#[derive(Default)]
pub struct Rows {
    /// In no order when they are of more than one account.
    pub rows: Vec<Found>,
    /// How many rows come before these: up to the one that was asked for, included.
    pub before: usize,
    /// Priority counts here also what a pin holds.
    pub totals: Totals,
    /// The conversations left out, in a list by conversation: they are not as the archive has them.
    pub apart: Vec<i64>,
}

/// A conversation as the archive keeps it.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Conversation {
    /// The message it is named after.
    pub anchor: u64,
    /// Changes when a message comes, goes or says something else.
    pub revision: String,
    /// All its messages, in store order.
    pub messages: Vec<u64>,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Listed {
    pub place: Place,
    pub account_id: u32,
    /// In a list by message: its conversation holds a pin.
    pub pinned: bool,
    /// In a list by conversation.
    pub conversation: Option<Conversation>,
}

#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct Page {
    pub rows: Vec<Listed>,
    /// How many rows of the list come before the first of these.
    pub start: usize,
    pub totals: Totals,
}

/// One page of `list` for `account` (`None`: for every account).
pub fn page(emails: &Emails, account: Option<u32>, list: &List, range: &Range) -> Result<Page, Unreadable> {
    match kept(emails, account, list, range)? {
        Some(page) => Ok(page),
        None => scan(emails, account, list, range),
    }
}

/// The page from the tables of the archive. The messages this copy of the list changed, for example with
/// an action that can still be undone, are looked at here with their conversations.
fn kept(emails: &Emails, account: Option<u32>, list: &List, range: &Range) -> Result<Option<Page>, Unreadable> {
    let Some((source, accounts, changed)) = emails.kept_lists(account) else { return Ok(None) };
    let ids: Vec<u64> = changed.iter().map(|email| email.id).collect();
    let wanted = range.skip.saturating_add(range.limit);
    let Some(found) = source.rows(accounts.as_deref(), list, range.after, wanted, &ids)? else { return Ok(None) };
    let Rows { mut rows, mut before, mut totals, apart } = found;
    let mut pinned = HashSet::new();
    let mut own = Vec::new();
    if list.threads {
        for (number, conversation) in source.conversations(&apart)? {
            let members = emails.pick(&conversation.messages, Parts::Heads)?;
            let members: Vec<&Email> = members.iter().map(|email| &**email).collect();
            if let Some(row) = conversation::row_in(list.view, &members, list.now) {
                let account_id = members[0].account_id;
                own.push(Found { place: Place { date: row.date, id: row.head }, account_id, conversation: number });
                totals.add(counts(&row));
            }
        }
    } else {
        let numbers = source.conversations_of(&ids)?;
        for email in changed.iter().filter(|email| list.view.holds(email, list.now)) {
            let conversation = numbers.get(&email.id).copied().unwrap_or_default();
            own.push(Found { place: place(email), account_id: email.account_id, conversation });
            totals.add(list.counts(email));
        }
        let pins = emails.ids(account, Which::Pinned, |email| holds_pin(&[email]))?;
        pinned.extend(source.conversations_of(&pins)?.into_values());
        if totals.priority > 0 {
            for (_, conversation) in source.conversations(&pinned.iter().copied().collect::<Vec<_>>())? {
                let members = emails.pick(&conversation.messages, Parts::Heads)?;
                let under_pins = members.iter().filter(|email| list.view.holds(email, list.now) && list.counts(email).priority > 0);
                totals.priority = totals.priority.saturating_sub(under_pins.count());
            }
        }
    }
    if let Some(after) = range.after {
        let all = own.len();
        own.retain(|row| row.place < after);
        before += all - own.len();
    }
    rows.append(&mut own);
    rows.sort_unstable_by_key(|row| Reverse(row.place));
    let rows: Vec<Found> = rows.into_iter().skip(range.skip).take(range.limit).collect();
    let mut conversations = HashMap::new();
    if list.threads {
        let numbers: Vec<i64> = rows.iter().map(|row| row.conversation).collect();
        conversations.extend(source.conversations(&numbers)?);
    }
    let rows = rows
        .into_iter()
        .map(|row| Listed {
            place: row.place,
            account_id: row.account_id,
            pinned: pinned.contains(&row.conversation),
            conversation: conversations.remove(&row.conversation),
        })
        .collect();
    Ok(Some(Page { rows, start: before + range.skip, totals }))
}

/// The page found by looking at every message of `account`.
pub fn scan(emails: &Emails, account: Option<u32>, list: &List, range: &Range) -> Result<Page, Unreadable> {
    let mail = emails.select(account, Which::All, Parts::Heads, |_| true)?;
    let named = conversation_ids(&mail);
    let mut groups: HashMap<u64, Vec<&Email>> = HashMap::new();
    for email in &mail {
        groups.entry(named[&email.id]).or_default().push(email);
    }
    let mut totals = Totals::default();
    let mut rows: Vec<(Place, u64)> = Vec::new();
    if list.threads {
        for (name, members) in &groups {
            if let Some(row) = conversation::row_in(list.view, members, list.now) {
                rows.push((Place { date: row.date, id: row.head }, *name));
                totals.add(counts(&row));
            }
        }
    } else {
        for email in mail.iter().filter(|email| list.view.holds(email, list.now)) {
            let name = named[&email.id];
            let mut counted = list.counts(email);
            if counted.priority > 0 && holds_pin(&groups[&name]) {
                counted.priority = 0;
            }
            totals.add(counted);
            rows.push((place(email), name));
        }
    }
    rows.sort_unstable_by_key(|(place, _)| Reverse(*place));
    let start = range.after.map_or(0, |after| rows.partition_point(|(place, _)| *place >= after)) + range.skip;
    let rows = rows
        .into_iter()
        .skip(start)
        .take(range.limit)
        .map(|(place, name)| {
            let members = &groups[&name];
            Listed {
                place,
                account_id: members[0].account_id,
                pinned: !list.threads && holds_pin(members),
                conversation: list.threads.then(|| Conversation {
                    anchor: name,
                    revision: members_revision(members.iter().copied()),
                    messages: members.iter().map(|email| email.id).collect(),
                }),
            }
        })
        .collect();
    Ok(Page { rows, start, totals })
}

fn place(email: &Email) -> Place {
    Place { date: email.inbox_date(), id: email.id }
}
fn counts(row: &conversation::Row) -> Totals {
    Totals { rows: 1, unread: row.unread, priority: (row.unread > 0 && row.section == Section::Priority).into() }
}

/// The conversations that some messages are in, by number: what a list of results says of them.
pub struct Conversations {
    of: HashMap<u64, i64>,
    pinned: HashSet<i64>,
    /// Whether the numbers are those of the archive. The others are the message a conversation is named after.
    kept: bool,
}
impl Conversations {
    /// The ones of the messages `ids`, all of `account` when it is given.
    pub fn of(emails: &Emails, account: Option<u32>, ids: &[u64]) -> Result<Self, Unreadable> {
        if let Some((source, accounts, _)) = emails.kept_lists(account)
            && source.keeps_lists(accounts.as_deref())?
        {
            let pins = emails.ids(account, Which::Pinned, |email| holds_pin(&[email]))?;
            let pinned = source.conversations_of(&pins)?.into_values().collect();
            return Ok(Self { of: source.conversations_of(ids)?, pinned, kept: true });
        }
        let mail = emails.select(account, Which::All, Parts::Heads, |_| true)?;
        let of: HashMap<u64, i64> = conversation_ids(&mail).into_iter().map(|(id, name)| (id, name as i64)).collect();
        let pinned = mail.iter().filter(|email| holds_pin(&[&***email])).map(|email| of[&email.id]).collect();
        Ok(Self { of, pinned, kept: false })
    }
    pub fn number(&self, id: u64) -> Option<i64> {
        self.of.get(&id).copied()
    }
    /// Whether a pin holds the whole conversation of this message at the top.
    pub fn pinned(&self, id: u64) -> bool {
        self.number(id).is_some_and(|number| self.pinned.contains(&number))
    }
    /// The message that the conversation of each of `ids` is named after.
    pub fn anchors(&self, emails: &Emails, account: Option<u32>, ids: &[u64]) -> Result<HashMap<u64, u64>, Unreadable> {
        let numbers: Vec<(u64, i64)> = ids.iter().filter_map(|id| Some((*id, self.number(*id)?))).collect();
        let Some((source, ..)) = emails.kept_lists(account).filter(|_| self.kept) else {
            return Ok(numbers.into_iter().map(|(id, number)| (id, number as u64)).collect());
        };
        let wanted: Vec<i64> = numbers.iter().map(|(_, number)| *number).collect();
        let named: HashMap<i64, u64> =
            source.conversations(&wanted)?.into_iter().map(|(number, conversation)| (number, conversation.anchor)).collect();
        Ok(numbers.into_iter().filter_map(|(id, number)| Some((id, *named.get(&number)?))).collect())
    }
}

/// `Conversation::revision` of the conversation of `email`, as `page` gives it now.
pub fn revision(emails: &Emails, email: &Email) -> Result<String, Unreadable> {
    if let Some((source, accounts, _)) = emails.kept_lists(Some(email.account_id)) {
        if source.keeps_lists(accounts.as_deref())? {
            let numbers: Vec<i64> = source.conversations_of(&[email.id])?.into_values().collect();
            if let Some((_, conversation)) = source.conversations(&numbers)?.pop() {
                return Ok(conversation.revision);
            }
        }
    }
    let members: Vec<SharedEmail> = conversation::members(emails, email, Parts::Heads)?;
    Ok(members_revision(members.iter().map(|member| &**member)))
}
