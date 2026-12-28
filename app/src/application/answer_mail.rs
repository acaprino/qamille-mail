//! The mail that an answer is given from: what a search found, confirmed on the mail as it is now, and
//! the messages of the same conversations that help to read it.
use super::{AppResult, ports::SearchHit};
use crate::domain::{
    conversation,
    emails::{Emails, Parts, SharedEmail},
    listing::Conversations,
    model::{Email, Store},
    search::ParsedQuery,
};
use chrono_tz::Tz;
use std::collections::{HashMap, HashSet};

/// The messages to look for: more than an answer reads, because one conversation does not take all the places.
pub const SEARCHED: usize = 24;
/// The found messages that an answer reads at most.
const FOUND: usize = 8;
/// The found messages that come before the ones that a summary suggested.
pub const BEFORE_SUGGESTED: usize = 5;
/// Of one conversation, the found messages included.
const PER_CONVERSATION: usize = 4;
/// Beside the found messages, of all their conversations.
const AROUND: usize = 8;
/// The characters of a message that is given without a passage of its own.
const EXCERPT: usize = 1_800;

/// A source that was replaced meanwhile. The hash is missing until a message is downloaded.
fn same_source(then: &Email, now: &Email) -> bool {
    let (one, other) = (&then.remote_content_hash, &now.remote_content_hash);
    conversation::same_content(then, now) && (one == other || one.is_empty() || other.is_empty())
}

/// Whether the messages given for an answer are still there and say what they said in `then`.
pub fn still_there(hits: &[SearchHit], then: &Emails, now: &Emails) -> AppResult<bool> {
    let ids: Vec<u64> = hits.iter().map(|hit| hit.email_id).collect();
    let then = then.pick(&ids, Parts::Whole)?;
    let now: HashMap<u64, SharedEmail> = now.pick(&ids, Parts::Whole)?.into_iter().map(|email| (email.id, email)).collect();
    Ok(then.iter().all(|then| {
        now.get(&then.id).is_some_and(|now| same_source(then, now) && (now.folder == then.folder || !matches!(now.folder.as_str(), "Trash" | "Spam")))
    }))
}

/// The hits whose message is still there, still passes the filters of `query` and says what it said when
/// it was searched in `searched`. They keep their order.
pub fn confirmed(hits: Vec<SearchHit>, query: &ParsedQuery, searched: &Emails, now: &Emails) -> AppResult<Vec<(SearchHit, SharedEmail)>> {
    let ids: Vec<u64> = hits.iter().map(|hit| hit.email_id).collect();
    let by_id = |emails: Vec<SharedEmail>| emails.into_iter().map(|email| (email.id, email)).collect::<HashMap<_, _>>();
    let then = by_id(searched.pick(&ids, Parts::Whole)?);
    let now = by_id(now.pick(&ids, Parts::Whole)?);
    Ok(hits
        .into_iter()
        .filter_map(|hit| {
            let email = now.get(&hit.email_id)?;
            let same = then.get(&hit.email_id).is_some_and(|then| same_source(then, email));
            (same && query.may_answer(email)).then(|| (hit, email.clone()))
        })
        .collect())
}

/// Mail for the assistant. Every list goes from the oldest message to the newest.
#[derive(Default)]
pub struct AnswerMail {
    pub text: String,
    pub sources: Vec<SearchHit>,
    pub around: Vec<SearchHit>,
    pub left_out: Vec<SearchHit>,
}

struct Part {
    date: i64,
    hit: SearchHit,
    line: String,
    around: bool,
}

/// The text of the messages `found`, the best first, and of the ones around them, in `room` characters.
/// `download` gives a message whose text is not on this computer, `None` when it cannot.
pub fn answer_mail(
    store: &Store,
    query: &ParsedQuery,
    mut found: Vec<(SearchHit, SharedEmail)>,
    room: usize,
    zone: Tz,
    download: &dyn Fn(u64) -> Option<Email>,
) -> AppResult<AnswerMail> {
    let ids: Vec<u64> = found.iter().map(|(_, email)| email.id).collect();
    let conversations = Conversations::of(&store.emails, None, &ids)?;
    let mut taken: HashMap<Option<i64>, usize> = HashMap::new();
    found.retain(|(_, email)| {
        let of_it = taken.entry(conversations.number(email.id)).or_default();
        *of_it += 1;
        *of_it <= PER_CONVERSATION
    });
    found.truncate(FOUND);
    let mut answer = AnswerMail::default();
    let mut parts = Vec::new();
    for (hit, email) in &found {
        let line = if !hit.passage.is_empty() {
            line("Message", email, zone, &hit.passage)
        } else if hit.attachment.is_none() && hit.score == 0.0 {
            // A keyword match can supply current message context, never a verified quotation. A message that
            // cannot be read any more (deleted meanwhile, no network) leaves the others their answer, and says
            // that it is not whole: what the few words that are here do not tell may well be in the rest.
            let (what, text) = match email.remote_only.then(|| download(email.id)) {
                Some(None) => ("Message that could not be read whole", email.snippet(EXCERPT)),
                Some(Some(whole)) => ("Message body", whole.snippet(EXCERPT)),
                None => ("Message body", email.snippet(EXCERPT)),
            };
            line(what, email, zone, &text)
        } else {
            String::new()
        };
        parts.push(Part { date: email.date, hit: hit.clone(), line, around: false });
    }
    for email in around(store, query, &found)? {
        let hit = SearchHit { email_id: email.id, score: 0.0, passage: String::new(), subject: Some(email.subject.clone()), attachment: None };
        let whole = if email.remote_only { download(email.id) } else { Some((*email).clone()) };
        match whole {
            // Its text is here now: the words that the question excludes or quotes count too.
            Some(whole) if query.semantic_matches(&whole, store) => {
                let line = line("In the same conversation, message", &whole, zone, &whole.snippet(EXCERPT));
                parts.push(Part { date: email.date, hit, line, around: true });
            }
            None if query.semantic_matches(&email, store) => answer.left_out.push(hit),
            _ => {}
        }
    }
    let mut left = room;
    let (mut given, dropped): (Vec<Part>, Vec<Part>) = parts.into_iter().partition(|part| {
        let size = part.line.chars().count();
        let fits = size <= left;
        left -= if fits { size } else { 0 };
        fits
    });
    given.sort_by_key(|part| (part.date, part.hit.email_id));
    answer.left_out.extend(dropped.into_iter().map(|part| part.hit));
    for part in given {
        answer.text.push_str(&part.line);
        let list = if part.around { &mut answer.around } else { &mut answer.sources };
        list.push(part.hit);
    }
    Ok(answer)
}

fn line(what: &str, email: &Email, zone: Tz, text: &str) -> String {
    let date = if email.date_missing { " (date unknown)".into() } else { format!(" on {}", super::assistant::written(email.date, zone)) };
    format!("{what} [{}] {} from {}{date}: {text}\n", email.id, email.subject, email.from_addr)
}

/// The messages around the found ones that `query` lets in, by the order of the message that brought them.
fn around(store: &Store, query: &ParsedQuery, found: &[(SearchHit, SharedEmail)]) -> AppResult<Vec<SharedEmail>> {
    let mut done: HashSet<u64> = HashSet::new();
    let mut chosen: Vec<u64> = Vec::new();
    for (_, email) in found {
        if done.contains(&email.id) || chosen.len() == AROUND {
            continue;
        }
        let mut group = conversation::members(&store.emails, email, Parts::Heads)?;
        done.extend(group.iter().map(|member| member.id));
        group.retain(|member| query.may_answer(member));
        let here: Vec<&Email> = found.iter().map(|(_, email)| &**email).filter(|email| group.iter().any(|member| member.id == email.id)).collect();
        let room = PER_CONVERSATION.saturating_sub(here.len()).min(AROUND - chosen.len());
        chosen.extend(conversation::around(&here, &group).into_iter().take(room));
    }
    Ok(store.emails.pick(&chosen, Parts::Whole)?)
}
