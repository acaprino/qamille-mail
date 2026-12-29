//! One search over the mail, for the list, the search by meaning, the assistant and MCP.
//!
//! It looks once at every message that the store it is given may see, a few at a time and without the
//! texts. The ones that neither their headers nor the word index decide, and whose text is on this
//! computer, are then read whole, again a few at a time. What the filters leave out is not read, not
//! ranked and not counted. Words without filters need nearly every text, so then the messages are read
//! whole at once.
use super::{
    emails::{Parts, SharedEmail, Unreadable, Which},
    glance::digest,
    model::{Attachment, Email, Store},
    pec,
    search::{Order, ParsedQuery, Truth},
    sync_merge::BATCH,
};
use serde::Serialize;
use std::collections::{HashMap, HashSet};

/// The text of the files of one message that a search reads at most.
const FILE_TEXT: usize = 8 * 1024 * 1024;

/// What the word index of one account knows about a query.
#[derive(Clone, Debug, Default)]
pub struct IndexedWords {
    /// The content that each message had when it was indexed (`glance::digest` of its hash).
    pub contents: HashMap<u64, u64>,
    /// The messages that hold each text of the query (`ParsedQuery::phrases`).
    pub holders: Vec<((bool, String), HashSet<u64>)>,
    /// How well each message answers: BM25, the lowest first. Empty when nobody asked.
    pub relevance: HashMap<u64, f64>,
}
impl IndexedWords {
    /// Whether what the index knows is about the message as it is now.
    fn current(&self, email: &Email) -> bool {
        !email.storage_evicted
            && email.search_index.version >= 3
            && email.search_index.content_hash == email.remote_content_hash
            && self.contents.get(&email.id) == Some(&digest(&email.remote_content_hash))
    }
    fn holds(&self, id: u64, field: Option<&str>, text: &str) -> bool {
        self.holders.iter().any(|((body, phrase), ids)| *body == field.is_some() && phrase == text && ids.contains(&id))
    }
}
/// By account. One that is missing has no word index.
pub type WordIndex = HashMap<u32, IndexedWords>;

/// The accounts that `query` can find something in.
pub fn accounts(store: &Store, query: &ParsedQuery, account: Option<u32>) -> Vec<u32> {
    let named = query.accounts();
    store
        .accounts
        .iter()
        .map(|own| own.id)
        .filter(|id| account.is_none_or(|account| account == *id) && named.as_ref().is_none_or(|named| named.contains(id)))
        .collect()
}

/// How much of the mail that a question is about was looked at. Only the messages that whoever asks may
/// see and that pass the filters are counted.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize)]
pub struct Coverage {
    pub messages: usize,
    /// Those that the words of the question, and the files it asks for, were looked for in: the rest have
    /// a text, or a list of files, that is not here nor in the index.
    pub words: usize,
    /// Those that were compared by meaning; `None` when nothing was to compare.
    pub meaning: Option<usize>,
}

/// A message that answers a query with its words.
#[derive(Clone, Debug)]
pub struct Match {
    pub id: u64,
    pub account_id: u32,
    pub date: i64,
    /// Of the word index (BM25), and without one of `rules::score`.
    relevance: Option<f64>,
    score: i64,
    /// Days from the date that the query is around.
    distance: i64,
}
impl Match {
    /// One that only the server could find: after the others where the order is by relevance.
    pub fn of_server(email: &Email, query: &ParsedQuery) -> Self {
        Self {
            id: email.id,
            account_id: email.account_id,
            date: email.date,
            relevance: None,
            score: i64::MIN,
            distance: query.date_distance(email.date),
        }
    }
}

/// Puts the results in the order asked for. Two that are equal in it go by date, then by id.
pub fn sort(matches: &mut [Match], order: Order) {
    let newest = |a: &Match, b: &Match| (b.date, b.id).cmp(&(a.date, a.id));
    matches.sort_unstable_by(|a, b| match order {
        Order::Newest => newest(a, b),
        Order::Oldest => a.date.cmp(&b.date).then(b.id.cmp(&a.id)),
        Order::Nearest => a.distance.cmp(&b.distance).then_with(|| newest(a, b)),
        Order::Relevance => match (a.relevance, b.relevance) {
            (Some(one), Some(other)) => one.total_cmp(&other),
            (one, other) if one.is_some() != other.is_some() => other.is_some().cmp(&one.is_some()),
            _ => b.score.cmp(&a.score).then(a.distance.cmp(&b.distance)),
        }
        .then_with(|| newest(a, b)),
    });
}

/// A message that its vectors may bring up: it passes every condition of the query that is not about
/// meaning.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Candidate {
    pub id: u64,
    pub account_id: u32,
    /// The content it has now (`glance::digest` of its hash).
    pub content: u64,
    /// Its own state says that it was indexed as it is now.
    pub indexed: bool,
}

#[derive(Default)]
pub struct Results {
    /// In the order asked for.
    pub matches: Vec<Match>,
    pub candidates: Vec<Candidate>,
    pub coverage: Coverage,
    /// The messages left undecided whose files the query asks for, when nobody has read yet which ones they have.
    pub without_files: usize,
}

/// How many of the messages `ids` of `store` each search finds, and how much of them it could look in. Every message is read
/// once, whatever the number of the searches.
pub fn count(store: &Store, searches: &[Search], ids: &[u64]) -> Result<Vec<(usize, Coverage)>, Unreadable> {
    let mut counts = vec![(0, Coverage::default()); searches.len()];
    for ids in ids.chunks(BATCH) {
        let mut found: Vec<Results> = searches.iter().map(|_| Results::default()).collect();
        let mut open: Vec<HashSet<u64>> = vec![HashSet::new(); searches.len()];
        for email in store.emails.pick(ids, Parts::Heads)? {
            for (at, search) in searches.iter().enumerate().filter(|(_, search)| search.account.is_none_or(|id| id == email.account_id)) {
                if search.look(&email, Parts::Heads, Order::Newest, false, &mut found[at]) {
                    open[at].insert(email.id);
                }
            }
        }
        let whole: Vec<u64> = ids.iter().copied().filter(|id| open.iter().any(|open| open.contains(id))).collect();
        for email in store.emails.pick(&whole, Parts::Whole)? {
            for (at, search) in searches.iter().enumerate().filter(|(at, _)| open[*at].contains(&email.id)) {
                search.decide(email.clone(), Order::Newest, false, &mut found[at]);
            }
        }
        for ((count, coverage), found) in counts.iter_mut().zip(found) {
            *count += found.matches.len();
            coverage.messages += found.coverage.messages;
            coverage.words += found.coverage.words;
        }
    }
    Ok(counts)
}

pub struct Search<'a> {
    /// Its messages are the only ones that exist for this search.
    pub store: &'a Store,
    pub query: &'a ParsedQuery,
    pub account: Option<u32>,
    pub words: &'a WordIndex,
    /// The text of a file on this computer.
    pub text: &'a dyn Fn(&Attachment) -> Option<String>,
}
impl Search<'_> {
    /// `meaning` asks for the candidates too.
    pub fn run(&self, order: Order, meaning: bool) -> Result<Results, Unreadable> {
        let parts = if self.query.only_words() { Parts::Whole } else { Parts::Heads };
        let mut found = Results::default();
        let mut open: Vec<u64> = Vec::new();
        self.store.emails.visit(self.account, Which::All, parts, |email| {
            if self.look(email, parts, order, meaning, &mut found) {
                open.push(email.id);
            }
        })?;
        self.store.emails.read_each(&open, |email| self.decide(email, order, meaning, &mut found))?;
        sort(&mut found.matches, order);
        Ok(found)
    }
    /// Decides a message from its headers and the word index. `true`: they leave it open, and it is to be read whole.
    fn look(&self, email: &SharedEmail, parts: Parts, order: Order, meaning: bool, found: &mut Results) -> bool {
        let query = self.query;
        // Without looking at the words that the meaning stands for: most messages end here when
        // there is a filter.
        let outline = query.outline(email);
        if outline == Truth::False {
            return false;
        }
        found.coverage.messages += 1;
        let here = !email.remote_only;
        if here && parts == Parts::Whole {
            self.decide(email.clone(), order, meaning, found);
            return false;
        }
        let index = self.words.get(&email.account_id).filter(|index| index.current(email));
        let complete = index.is_some() && !email.search_index.partial;
        let holds = |field: Option<&str>, text: &str| index.is_some_and(|index| index.holds(email.id, field, text));
        // A text that is here is still to be read, whatever the index says of it.
        let unknown = here || !complete;
        let words = if query.needs_content() { query.verdict(email, false, &holds, unknown) } else { outline };
        let close = match meaning {
            true if outline == Truth::Unknown => query.verdict(email, true, &holds, unknown),
            true => outline,
            false => Truth::False,
        };
        // The score of a message without an index counts the words of its text.
        let scored = order == Order::Relevance && words == Truth::True && index.is_none();
        if here && (words == Truth::Unknown || close == Truth::Unknown || scored) {
            return true;
        }
        found.coverage.words += usize::from(words != Truth::Unknown);
        found.without_files += usize::from(words == Truth::Unknown && query.waits_for_files(email));
        self.keep(found, email, words == Truth::True, close == Truth::True, order);
        false
    }
    /// Decides a message that is here whole.
    fn decide(&self, mut email: SharedEmail, order: Order, meaning: bool, found: &mut Results) {
        let query = self.query;
        let index = self.words.get(&email.account_id).filter(|index| index.current(&email));
        let complete = index.is_some() && !email.search_index.partial;
        let read = complete || self.read_files(&mut email);
        let (words, close) = match index {
            Some(index) => {
                let holds = |field: Option<&str>, text: &str| index.holds(email.id, field, text);
                (query.indexed_matches(&email, false, &holds), meaning && query.indexed_matches(&email, true, &holds))
            }
            None => (query.matches(&email, self.store), meaning && query.semantic_matches(&email, self.store)),
        };
        found.coverage.words += usize::from(words || read);
        self.keep(found, &email, words, close, order);
    }
    fn keep(&self, found: &mut Results, email: &Email, words: bool, meaning: bool, order: Order) {
        if words {
            let index = self.words.get(&email.account_id).filter(|index| index.current(email));
            let relevance = index.and_then(|index| index.relevance.get(&email.id).copied());
            let scored = order == Order::Relevance && relevance.is_none();
            found.matches.push(Match {
                relevance,
                score: if scored { super::rules::score(email, &self.query.words()) } else { 0 },
                ..Match::of_server(email, self.query)
            });
        }
        if meaning && !email.storage_evicted {
            let state = &email.search_index;
            found.candidates.push(Candidate {
                id: email.id,
                account_id: email.account_id,
                content: digest(&email.remote_content_hash),
                indexed: state.version < 2 || state.content_hash == email.remote_content_hash,
            });
        }
    }
    /// Gives the files of `email` their text, when the query can be about it. `false` when one has none.
    pub fn read_files(&self, email: &mut SharedEmail) -> bool {
        if !self.query.needs_attachment_content() {
            return true;
        }
        let original = pec::original_at(email);
        let mut used = 0;
        for at in (0..email.attachments.len()).filter(|at| Some(*at) != original) {
            if email.attachments[at].inline_text.is_none() && used < FILE_TEXT {
                if let Some(text) = (self.text)(&email.attachments[at]) {
                    email.attachments[at].inline_text = Some(text);
                }
            }
            used += email.attachments[at].inline_text.as_ref().map_or(0, String::len);
        }
        pec::files(email).all(|file| file.inline_text.as_ref().is_some_and(|text| !text.trim().is_empty()))
    }
}
