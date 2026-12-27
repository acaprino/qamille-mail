//! The rows of one page of a list. A page reads the heads of its own conversations and the texts of the
//! messages it shows, a few at a time, whatever the mailbox holds.
use super::{
    AppResult,
    mail::{ConversationReply, EmailSummary},
};
use crate::domain::{
    conversation::{self, REPLY_CAP, holds_pin, reply_tree},
    emails::{Emails, Parts, SharedEmail},
    listing::{Conversation, List, Listed, Place},
    model::Email,
    rules::Section,
};
use std::collections::{HashMap, HashSet};

/// Messages read at a time, without and with their texts.
const HEADS: usize = 500;
const TEXTS: usize = 100;

/// Gives `each` these messages with their texts.
fn texts(emails: &Emails, ids: &[u64], mut each: impl FnMut(&Email)) -> AppResult<()> {
    for ids in ids.chunks(TEXTS) {
        emails.pick(ids, Parts::Whole)?.iter().for_each(|email| each(email));
    }
    Ok(())
}
fn row_of(email: &Email) -> EmailSummary {
    EmailSummary::from(email).with_revision(email)
}

/// The rows of a list by message.
pub(super) fn messages(emails: &Emails, listed: &[Listed]) -> AppResult<Vec<EmailSummary>> {
    let ids: Vec<u64> = listed.iter().map(|row| row.place.id).collect();
    let pinned: HashSet<u64> = listed.iter().filter(|row| row.pinned).map(|row| row.place.id).collect();
    let mut rows = Vec::with_capacity(ids.len());
    texts(emails, &ids, |email| {
        let mut row = row_of(email);
        if pinned.contains(&email.id) {
            row.pinned = true;
            row.section = Section::Pins.label().into();
        }
        rows.push(row);
    })?;
    Ok(rows)
}

/// The rows of a list by conversation, each with the first replies under it (ADR-0010). `folder` is the
/// view as it was asked for.
pub(super) fn conversations(emails: &Emails, list: &List, folder: &str, listed: &[Listed]) -> AppResult<Vec<EmailSummary>> {
    struct Shown<'a> {
        conversation: &'a Conversation,
        row: conversation::Row,
        members: Vec<&'a Email>,
        /// The replies and the message each one hangs under.
        replies: Vec<(u64, Option<u64>)>,
        more: usize,
        more_unread: bool,
    }
    let ids: Vec<u64> = listed.iter().filter_map(|row| row.conversation.as_ref()).flat_map(|group| &group.messages).copied().collect();
    let mut heads: HashMap<u64, SharedEmail> = HashMap::with_capacity(ids.len());
    for ids in ids.chunks(HEADS) {
        heads.extend(emails.pick(ids, Parts::Heads)?.into_iter().map(|email| (email.id, email)));
    }
    let shown: Vec<Shown> = listed
        .iter()
        .filter_map(|listed| {
            let conversation = listed.conversation.as_ref()?;
            let group: Vec<&Email> = conversation.messages.iter().filter_map(|id| heads.get(id)).map(|email| &**email).collect();
            let members = conversation::shown(list.view, &group, list.now);
            let row = conversation::row(&members, holds_pin(&group))?;
            let nodes = reply_tree(members[0], &group, folder);
            Some(Shown {
                conversation,
                row,
                members,
                replies: nodes.iter().take(REPLY_CAP).map(|node| (node.email.id, node.parent_id)).collect(),
                more: nodes.len().saturating_sub(REPLY_CAP),
                more_unread: nodes.iter().skip(REPLY_CAP).any(|node| !node.email.read),
            })
        })
        .collect();
    let mut rows: HashMap<u64, EmailSummary> = HashMap::new();
    let main: Vec<u64> = shown.iter().map(|shown| shown.row.head).collect();
    texts(emails, &main, |email| {
        rows.insert(email.id, row_of(email));
    })?;
    let mut replies: HashMap<u64, ConversationReply> = HashMap::new();
    let under: Vec<u64> = shown.iter().flat_map(|shown| &shown.replies).map(|(id, _)| *id).collect();
    texts(emails, &under, |email| {
        replies.insert(email.id, ConversationReply::of(email, None));
    })?;
    Ok(shown
        .into_iter()
        .filter_map(|shown| {
            let mut row = rows.remove(&shown.row.head)?;
            row.message_ids = shown.members.iter().map(|email| email.id).collect();
            row.read = shown.row.unread == 0;
            row.pinned = shown.row.pinned;
            row.done = shown.row.done;
            row.attachment_count = shown.row.attachments;
            row.section = shown.row.section.label().into();
            for label in shown.members.iter().skip(1).flat_map(|email| &email.labels) {
                if !row.labels.contains(label) {
                    row.labels.push(label.clone());
                }
            }
            row.conversation_id = shown.conversation.anchor;
            row.members_revision.clone_from(&shown.conversation.revision);
            let under = shown.replies.into_iter().filter_map(|(id, parent_id)| Some(ConversationReply { parent_id, ..replies.remove(&id)? }));
            row.replies = under.collect();
            row.replies_more = shown.more;
            row.replies_more_unread = shown.more_unread;
            Some(row)
        })
        .collect())
}

/// Where the next page of a list starts. The page that asks for it gets it as a text it only gives back.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(super) struct Cursor {
    /// The list it is of: the view and the accounts it was read with.
    pub list: u64,
    /// The last row given.
    pub place: Place,
    /// How many rows were given so far. When as many are no longer there, the list changed above.
    pub rows: usize,
}
impl Cursor {
    pub fn text(&self) -> String {
        format!("{:x}.{}.{}.{}", self.list, self.place.date, self.place.id, self.rows)
    }
    pub fn read(text: &str) -> Option<Self> {
        let mut parts = text.split('.');
        let cursor = Self {
            list: u64::from_str_radix(parts.next()?, 16).ok()?,
            place: Place { date: parts.next()?.parse().ok()?, id: parts.next()?.parse().ok()? },
            rows: parts.next()?.parse().ok()?,
        };
        parts.next().is_none().then_some(cursor)
    }
}
