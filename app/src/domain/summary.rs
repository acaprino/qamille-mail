//! The summaries of conversations that an AI service writes in the background, for the accounts whose
//! owner agreed. A summary suggests where to look: what is quoted is always the messages. It holds only
//! while every message it was written from is there and says the same.
use super::{
    conversation,
    emails::{Emails, Parts, SharedEmail, Unreadable},
    embedding::VectorSpace,
    glance::{Glance, mark},
    listing::Conversations,
    model::{Account, Email},
};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::collections::{HashMap, HashSet};

/// What `AssistantGateway::summarize` is asked for.
pub const KIND: &str = "Conversation summary";
/// The version of what the service is asked. When it changes, the summaries are written again.
pub const INSTRUCTIONS: u32 = 1;
/// Only the conversations with a message of these last days, the latest first, and at most so many.
pub const RECENT: i64 = 90 * 86_400;
pub const CONVERSATIONS: usize = 200;
/// A conversation is left alone until it has been quiet for so long: answers that follow each other
/// quickly cost one summary.
pub const QUIET: i64 = 10 * 60;
/// Requests to the service in one day, for one account, the failed ones included.
pub const DAILY: usize = 50;
/// The characters of one conversation that the service reads at most.
pub const CHARACTERS: usize = 12_000;
/// The messages of one conversation that the service reads at most: the latest.
pub const MESSAGES: usize = 40;
/// The characters of a subject, and of an address, that introduce a message.
const HEAD: usize = 200;
/// Summaries kept for one account.
pub const KEPT: usize = 2_000;

/// The day that the requests of `now` are counted in.
pub fn day(now: i64) -> i64 {
    now.div_euclid(86_400)
}

/// What the person agreed to for one account. Nothing is sent before.
#[derive(Clone, Debug, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(default)]
pub struct SummaryConsent {
    /// The service that may read the conversations. Another one has to be agreed to again.
    pub service: Option<String>,
    pub paused: bool,
}

/// Who would write the summaries.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
pub struct Generator {
    /// Its name and its address, as the person reads them.
    pub service: String,
    /// Empty when the service chooses it.
    pub model: String,
}
impl Generator {
    /// Summaries of different ones are not the same summary.
    pub fn id(&self) -> String {
        format!("{INSTRUCTIONS}|{}|{}", self.service, self.model)
    }
}

/// A message that a summary was written from.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Source {
    pub email: u64,
    pub revision: String,
}

/// One sentence of a summary, and the messages it comes from.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct Line {
    pub text: String,
    pub messages: Vec<u64>,
}

#[derive(Clone, Debug, PartialEq)]
pub struct Summary {
    /// [`revision`] of its sources.
    pub revision: String,
    /// [`Generator::id`].
    pub generator: String,
    pub lines: Vec<Line>,
    /// The messages of the conversation, the oldest first: the service read the latest ([`read_from`]).
    pub sources: Vec<Source>,
    /// Of its latest message.
    pub date: i64,
    pub written_at: i64,
    pub vector: Option<(VectorSpace, Vec<f32>)>,
}
impl Summary {
    pub fn text(&self) -> String {
        self.lines.iter().map(|line| line.text.as_str()).collect::<Vec<_>>().join("\n")
    }
}

/// Certified mail is not summarised: it reaches the assistant only when the person asks about that message.
pub fn may_have_summaries(account: &Account) -> bool {
    !account.is_pec()
}

/// Of a conversation, what is summarised: neither drafts nor what was thrown away.
fn part_of_it(folder: &str) -> bool {
    !matches!(folder, "Trash" | "Spam" | "Drafts")
}

/// The messages of the conversation of `anchor` that its summary is written from, the oldest first. One that
/// is there twice counts once.
pub fn members(emails: &Emails, anchor: &Email) -> Result<Vec<SharedEmail>, Unreadable> {
    let mut members = conversation::members(emails, anchor, Parts::Heads)?;
    members.retain(|email| part_of_it(&email.folder));
    members.sort_by_key(|email| (email.date, email.id));
    let mut seen = HashSet::new();
    members.retain(|email| {
        let key = conversation::normalize_id(&email.message_id);
        key.is_empty() || seen.insert(key.to_owned())
    });
    Ok(members)
}

pub fn sources(members: &[SharedEmail]) -> Vec<Source> {
    members.iter().map(|email| Source { email: email.id, revision: said(email) }).collect()
}

/// Of the messages `ids`, those that a summary could be written from now.
pub fn there(emails: &Emails, ids: &[u64]) -> Result<Vec<Source>, Unreadable> {
    let mut there = emails.pick(ids, Parts::Heads)?;
    there.retain(|email| part_of_it(&email.folder));
    Ok(sources(&there))
}

/// Changes when what a message says changes, never when it is read, moved or labelled. It is saved, so it never
/// depends on what of the message is on this computer, but for the content that nobody has read yet.
fn said(email: &Email) -> String {
    let mut hash = Sha256::new();
    for field in [&email.remote_content_hash, &email.subject, &email.from_addr] {
        hash.update((field.len() as u64).to_le_bytes());
        hash.update(field.as_bytes());
    }
    hash.update(email.date.to_le_bytes());
    format!("{:x}", hash.finalize())
}

/// Changes when a message comes, goes or says something else. It is saved.
pub fn revision(sources: &[Source]) -> String {
    let mut hash = Sha256::new();
    for source in sources {
        hash.update(source.email.to_le_bytes());
        hash.update(source.revision.as_bytes());
    }
    format!("{:x}", hash.finalize())
}

/// A conversation that deserves a summary.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Wanted {
    /// One of its messages: the latest.
    pub email: u64,
    pub date: i64,
}

/// The conversations of `account` with an exchange to summarise, the latest first.
pub fn wanted(emails: &Emails, account: u32, now: i64) -> Result<Vec<Wanted>, Unreadable> {
    let mut recent: Vec<(i64, u64)> = Vec::new();
    emails.glances(Some(account), |email: &Glance| {
        if email.date > now - RECENT && !email.has(mark::DATE_MISSING) && !email.has(mark::CERTIFIED) && part_of_it(email.folder) {
            recent.push((email.date, email.id));
        }
    })?;
    recent.sort_unstable_by(|a, b| b.cmp(a));
    let ids: Vec<u64> = recent.iter().map(|(_, id)| *id).collect();
    let conversations = Conversations::of(emails, Some(account), &ids)?;
    let mut sizes: HashMap<i64, usize> = HashMap::new();
    for number in ids.iter().filter_map(|id| conversations.number(*id)) {
        *sizes.entry(number).or_default() += 1;
    }
    let mut seen = HashSet::new();
    Ok(recent
        .into_iter()
        .filter(|(_, id)| conversations.number(*id).is_some_and(|number| sizes[&number] > 1 && seen.insert(number)))
        .take(CONVERSATIONS)
        .map(|(date, email)| Wanted { email, date })
        .collect())
}

/// What introduces a message to the service. Its sender chose how long the subject and the address are.
fn head(email: &Email, written: &impl Fn(&Email) -> String) -> String {
    let start = |text: &str| text.chars().take(HEAD).collect::<String>();
    format!("Message [{}] {} from {} on {}:\n", email.id, start(&email.subject), start(&email.from_addr), written(email))
}

/// Where what the service reads of a conversation starts: the latest messages, as many as leave half of its
/// `room` to what they say.
pub fn read_from(members: &[SharedEmail], written: impl Fn(&Email) -> String, room: usize) -> usize {
    let mut heads = 0;
    let read = members
        .iter()
        .rev()
        .take(MESSAGES)
        .take_while(|email| {
            heads += head(email, &written).chars().count() + 2;
            heads <= room / 2
        })
        .count();
    members.len().saturating_sub(read.max(1))
}

/// What the service reads: the messages in order, each with its number. The start of the longest ones
/// is kept when they do not all fit.
pub fn conversation_text(messages: &[Email], written: impl Fn(&Email) -> String, room: usize) -> String {
    let heads: Vec<String> = messages.iter().map(|email| head(email, &written)).collect();
    let heads_size: usize = heads.iter().map(|head| head.chars().count() + 2).sum();
    let mut sizes: Vec<usize> = messages.iter().map(|email| email.body.chars().count()).collect();
    sizes.sort_unstable();
    // The most that each may take so that all of them fit: the short ones leave their room to the others.
    let mut left = room.saturating_sub(heads_size);
    let mut most = usize::MAX;
    for (index, size) in sizes.iter().enumerate() {
        let share = left / (sizes.len() - index);
        if *size > share {
            most = share;
            break;
        }
        left -= size;
    }
    messages
        .iter()
        .zip(heads)
        .map(|(email, head)| format!("{head}{}\n\n", email.body.chars().take(most).collect::<String>()))
        .collect()
}

/// The lines of an answer that name the messages they come from. What names none, or a message the
/// service did not read, is not believed: `None` when nothing is left.
pub fn lines(answer: &str, sources: &[Source]) -> Option<Vec<Line>> {
    let known: HashSet<u64> = sources.iter().map(|source| source.email).collect();
    let lines: Vec<Line> = answer.lines().filter_map(|line| line_of(line, &known)).take(8).collect();
    (!lines.is_empty()).then_some(lines)
}

fn line_of(line: &str, known: &HashSet<u64>) -> Option<Line> {
    let mut text = String::new();
    let mut messages = Vec::new();
    let mut rest = line.trim().trim_start_matches(['-', '*', '•']);
    while let Some(start) = rest.find('[') {
        let inside = &rest[start + 1..];
        let end = inside.find(']')?;
        let ids: Option<Vec<u64>> = inside[..end].split(',').map(|id| id.trim().parse().ok()).collect();
        match ids {
            Some(ids) => {
                if ids.iter().any(|id| !known.contains(id)) {
                    return None;
                }
                text.push_str(rest[..start].trim_end());
                messages.extend(ids);
            }
            // Brackets of the text itself.
            None => text.push_str(&rest[..start + end + 2]),
        }
        rest = &inside[end + 1..];
    }
    text.push_str(rest);
    let text = text.trim().to_owned();
    let mut seen = HashSet::new();
    messages.retain(|id| seen.insert(*id));
    (!text.is_empty() && !messages.is_empty()).then_some(Line { text, messages })
}
