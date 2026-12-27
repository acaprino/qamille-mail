//! Local semantic search (RAG). Vectors come from the compute server through [`ComputeGateway`]
//! (spec D3); the index ([`super::vector_index`]), BM25, the scores and the fusion stay here, on
//! the user's machine. No model is named: the question is embedded with the profile the server
//! declares now, and compared only with vectors of the same space.

use super::threads;
use crate::application::compute::{self, ComputeGateway, EmbeddingItem, codes};
use crate::application::{AppError, AppResult};
use crate::attach;
use crate::domain::embedding::{EmbeddingProfile, Metric, Role, VectorSpace};
use crate::domain::glance::digest;
use crate::domain::retrieval::{self, Candidate, Coverage, Search};
use crate::domain::search::ParsedQuery;
use crate::model::Store;
use sha2::{Digest, Sha256};
use std::collections::HashMap;
use std::path::Path;

/// The fewest messages that are worth another thread to compare them.
const PART: usize = 500;
pub const RRF_K: f64 = 60.0; // usual constant for rank fusion
pub const SCORE_WINDOW: f32 = 0.12; // estimated: keeps passages close to the best match

/// Vectors can be asked for now: the server declares how it embeds and its model is installed.
pub fn model_installed(compute: &dyn ComputeGateway) -> bool {
    compute.health().is_ok_and(|health| health.embedding_ready())
}

/// What the words and the vectors take, by message.
pub fn message_index_bytes(root: &Path, store: &Store) -> std::io::Result<HashMap<u64, u64>> {
    let mut sizes = super::vector_index::message_bytes(root)?;
    for (id, bytes) in super::lexical_index::message_bytes(root, store)? {
        *sizes.entry(id).or_default() += bytes;
    }
    Ok(sizes)
}

/// Called while the repository's store lock is held; never acquires that lock itself.
pub fn reconcile_index(root: &Path, store: &Store) -> std::io::Result<()> {
    super::lexical_index::reconcile(root, store)?;
    super::vector_index::reconcile(root, store)
}

/// Where a passage is in its source, and the source it was cut from.
#[derive(Clone, Debug)]
pub struct PassageReference {
    pub start: u32,
    pub end: u32,
    pub source_hash: [u8; 32],
}

/// A message that answers a search, and its closest passage when it was found by meaning.
#[derive(Clone, Debug)]
pub struct Hit {
    pub email_id: u64,
    pub attachment_id: u64,
    pub score: f32,
    pub passage: String,
    pub reference: Option<PassageReference>,
}

/// Combines meaning and exact words by rank, so names and invoice numbers still match.
pub fn fuse(semantic: &[Hit], keyword: &[u64], limit: usize) -> Vec<Hit> {
    let mut scores: HashMap<u64, f64> = HashMap::new();
    for (rank, h) in semantic.iter().enumerate() {
        *scores.entry(h.email_id).or_default() += 1.0 / (RRF_K + rank as f64 + 1.0);
    }
    for (rank, id) in keyword.iter().enumerate() {
        *scores.entry(*id).or_default() += 1.0 / (RRF_K + rank as f64 + 1.0);
    }
    let by_id: HashMap<u64, &Hit> = semantic.iter().map(|h| (h.email_id, h)).collect();
    let mut ordered: Vec<(u64, f64)> = scores.into_iter().collect();
    ordered.sort_by(|a, b| b.1.total_cmp(&a.1).then(b.0.cmp(&a.0)));
    ordered
        .into_iter()
        .take(limit)
        .map(|(id, _)| match by_id.get(&id) {
            Some(h) => (*h).clone(),
            None => Hit {
                email_id: id,
                attachment_id: 0,
                score: 0.0,
                passage: String::new(),
                reference: None,
            },
        })
        .collect()
}

/// What a search found: see [`crate::application::ports::SearchReport`].
pub struct Report {
    pub hits: Vec<Hit>,
    pub coverage: Coverage,
    /// `None` when nothing is missing, else why the results are words only (D8: the compute server is
    /// unreachable, the device was unlinked, another model) or which vectors could not be compared.
    pub missing: Option<AppError>,
    pub question: Option<(VectorSpace, Vec<f32>)>,
}

/// The best hits for `query` among the messages of `store`, and what they do not cover. The search
/// itself never fails for that.
pub fn search_disk_reported(store: &Store, query: &ParsedQuery, limit: usize, compute: &dyn ComputeGateway) -> Result<Report, String> {
    let root = &Store::data_dir();
    let question = query.semantic_words();
    let meaning = !question.trim().is_empty();
    let words = super::lexical_index::words(root, &retrieval::accounts(store, query, None), query, true).map_err(|error| error.message)?;
    let search = Search { store, query, account: None, words: &words, text: &super::search_support::cached_attachment_text };
    let found = search.run(query.order(""), meaning).map_err(|error| error.0)?;
    let keyword: Vec<u64> = found.matches.iter().map(|found| found.id).collect();
    let mut coverage = found.coverage;
    if !meaning {
        return Ok(Report { hits: fuse(&[], &keyword, limit), coverage, missing: None, question: None });
    }
    let Compared { best, compared, missing, question } = by_meaning(root, found.candidates, &question, limit, compute)
        .unwrap_or_else(|error| Compared { missing: Some(error), ..Default::default() });
    coverage.meaning = Some(compared);
    let mut hits = fuse(&best, &keyword, limit);
    hydrate_hits(store, &mut hits);
    Ok(Report { hits, coverage, missing, question })
}

#[derive(Default)]
struct Compared {
    /// The closest messages.
    best: Vec<Hit>,
    /// How many were compared.
    compared: usize,
    /// What could not be.
    missing: Option<AppError>,
    question: Option<(VectorSpace, Vec<f32>)>,
}

/// The best passage of each of the `candidates` closest to `words`. The question is embedded once,
/// whatever the number of accounts, and only when some message has vectors of the server's space.
fn by_meaning(root: &Path, mut candidates: Vec<Candidate>, words: &str, limit: usize, compute: &dyn ComputeGateway) -> AppResult<Compared> {
    // Account by account, in the order of its file.
    candidates.sort_unstable_by_key(|candidate| (candidate.account_id, candidate.id));
    let profile = compute.embedding_profile()?;
    match ranked_passages(root, &candidates, words, limit, compute, &profile) {
        // The server changed its model in between: once more, with the vectors of the new one.
        Err(error) if error.code == codes::PROFILE_CHANGED => ranked_passages(root, &candidates, words, limit, compute, &compute.embedding_profile()?),
        ranked => ranked,
    }
}

fn ranked_passages(root: &Path, candidates: &[Candidate], words: &str, limit: usize, compute: &dyn ComputeGateway, profile: &EmbeddingProfile) -> AppResult<Compared> {
    let (mut unreadable, mut others, mut mismatch) = (false, super::vector_index::adopting(root), None);
    let mut accounts = Vec::new();
    for messages in candidates.chunk_by(|a, b| a.account_id == b.account_id) {
        let opened = super::vector_index::VectorIndex::open(root, messages[0].account_id).and_then(|index| {
            index.map(|index| Ok((index.comparable(&profile.space)?, index.check(&profile.space).err()))).transpose()
        });
        match opened {
            Ok(Some((comparable, other))) => {
                unreadable |= comparable.unreadable;
                others |= comparable.others;
                mismatch = mismatch.or(other);
                accounts.extend(comparable.space.map(|_| messages));
            }
            Ok(None) => {}
            Err(error) if error.code == compute::INDEX_UNREADABLE => unreadable = true,
            Err(error) => return Err(error),
        }
    }
    let missing = |unreadable: bool| match (unreadable, others) {
        (true, _) => Some(AppError::new(compute::INDEX_UNREADABLE, compute::REINDEX_NOTICE)),
        (false, true) => Some(AppError::new(compute::SEMANTIC_PARTIAL, compute::SEMANTIC_PARTIAL_MESSAGE)),
        (false, false) => None,
    };
    if accounts.is_empty() {
        // Nothing to compare the question with: it does not leave this computer.
        return Ok(Compared { missing: mismatch.or(missing(unreadable)), ..Default::default() });
    }
    let question = compute.embed(profile, Role::Query, &[EmbeddingItem { title: "", text: words }])?.pop().ok_or_else(|| compute::invalid_answer("no vector"))?;
    let mut best: Vec<Hit> = Vec::new();
    let mut compared = 0;
    for messages in accounts {
        let parts = threads::read(messages.len(), PART, threads::available(), |_, part| closest_messages(root, &messages[part], &profile.space, &question, limit));
        for part in parts {
            let part = part?;
            part.best.into_iter().for_each(|hit| retain_ranked_hit(&mut best, hit, limit));
            compared += part.compared;
            unreadable |= part.unreadable;
        }
    }
    // The window is of cosines: the products of another metric have no scale of their own.
    if let Some(top) = best.first().map(|hit| hit.score).filter(|_| profile.space.metric == Metric::Cosine) {
        best.retain(|hit| hit.score >= top - SCORE_WINDOW);
    }
    Ok(Compared { best, compared, missing: missing(unreadable), question: Some((profile.space.clone(), question)) })
}

#[derive(Default)]
struct Closest {
    best: Vec<Hit>,
    compared: usize,
    unreadable: bool,
}

/// The `limit` of `messages`, all of one account, whose vectors are closest to `question`, both in `space`.
fn closest_messages(root: &Path, messages: &[Candidate], space: &VectorSpace, question: &[f32], limit: usize) -> AppResult<Closest> {
    let mut found = Closest::default();
    let Some(first) = messages.first() else { return Ok(found) };
    let Some(index) = super::vector_index::VectorIndex::open(root, first.account_id)? else { return Ok(found) };
    let Some(row) = index.comparable(space)?.space else { return Ok(found) };
    for message in messages {
        let closest = match index.closest(row, space, message.id, question) {
            Ok(Some(closest)) => closest,
            Ok(None) => continue,
            Err(error) if error.code == compute::INDEX_UNREADABLE => {
                found.unreadable = true;
                continue;
            }
            Err(error) => return Err(error),
        };
        // The vectors of a content that is no longer this one say nothing about the message.
        let current = if closest.content_hash.is_empty() { message.indexed } else { digest(&closest.content_hash) == message.content };
        if current {
            found.compared += 1;
            let quotable = closest.end > closest.start && closest.source_hash != [0; 32];
            retain_ranked_hit(&mut found.best, Hit {
                email_id: message.id,
                attachment_id: closest.attachment_id,
                score: closest.score,
                passage: String::new(),
                reference: quotable.then_some(PassageReference { start: closest.start, end: closest.end, source_hash: closest.source_hash }),
            }, limit);
        }
    }
    Ok(found)
}

/// Keeps `best` as the `limit` closest messages, the closest first.
fn retain_ranked_hit(best: &mut Vec<Hit>, hit: Hit, limit: usize) {
    let after = |other: &Hit| other.score.total_cmp(&hit.score).then(other.email_id.cmp(&hit.email_id)).is_gt();
    let place = best.partition_point(after);
    if place < limit {
        best.insert(place, hit);
        best.truncate(limit);
    }
}

/// A vector is not a quotation. Fill excerpts only after source bytes match their saved hash.
pub fn hydrate_hits(store: &Store, hits: &mut [Hit]) {
    for hit in hits {
        hit.passage.clear();
        let Some(reference) = &hit.reference else {
            continue;
        };
        let Some(email) = store.email(hit.email_id) else {
            continue;
        };
        let hash = |text: &str| -> [u8; 32] { Sha256::digest(text.as_bytes()).into() };
        let source = if hit.attachment_id == 0 {
            if email.remote_only && email.body.is_empty() {
                continue;
            }
            if email.search_index.version >= 2 { super::rag_segments::source_text(email) } else { format!("From {}. {}", email.from_name, email.body) }
        } else {
            let Some(attachment) = email.attachments.iter().find(|a| a.id == hit.attachment_id)
            else {
                continue;
            };
            let Ok(text) = attach::read_text(attachment) else {
                continue;
            };
            // Without this a file indexed by an older version would leave the answers until it is indexed again.
            if hash(&text) == reference.source_hash { text } else { attach::former_text(attachment).unwrap_or(text) }
        };
        if hash(&source) != reference.source_hash {
            continue;
        }
        if let Some(text) = source.get(reference.start as usize..reference.end as usize) {
            hit.passage = text.into();
        }
    }
}

/// Turns hits into the context handed to the AI model, quoting the passage that matched.
pub fn context_from_hits(store: &Store, hits: &[Hit]) -> String {
    let mut out = String::new();
    for h in hits {
        let Some(e) = store.email(h.email_id) else {
            continue;
        };
        let src = e
            .attachments
            .iter()
            .find(|a| a.id == h.attachment_id)
            .map(|a| format!("attachment {} of ", a.name))
            .unwrap_or_default();
        let text = if h.passage.is_empty() {
            e.snippet(1200)
        } else {
            h.passage.clone()
        };
        out.push_str(&format!(
            "[{}email {}] From: {} | Subject: {} | Date: {}\n{}\n\n",
            src,
            e.id,
            e.from_name,
            e.subject,
            if e.date_missing {
                "Date unavailable".into()
            } else {
                crate::infrastructure::timezone::format_timestamp(&store.settings, e.date)
            },
            text
        ));
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::model::Email;

    fn hit(id: u64, score: f32) -> Hit {
        Hit {
            email_id: id,
            attachment_id: 0,
            score,
            passage: String::new(),
            reference: None,
        }
    }

    #[test]
    fn semantic_query_uses_the_shared_grammar() {
        let store = Store::default();
        let query = crate::domain::search::ParsedQuery::parse(
            &store,
            "from:maria is:unread how much budget",
            0,
        )
        .unwrap();
        assert_eq!(query.semantic_words(), "how much budget");
        assert!(crate::domain::search::ParsedQuery::parse(&store, "re: budget", 0).is_err());
        let exact = crate::domain::search::ParsedQuery::parse(
            &store,
            "subject:budget \"contract signed\" estimate",
            0,
        )
        .unwrap();
        assert_eq!(exact.semantic_words(), "estimate");
    }

    #[test]
    fn fusion_rewards_both_lists() {
        let out = fuse(&[hit(1, 0.9), hit(2, 0.8)], &[2, 3], 10);
        assert_eq!(out[0].email_id, 2);
        assert_eq!(out.len(), 3);
    }

    fn temporary_root() -> std::path::PathBuf {
        // Tests run in parallel in one process, and the clock of a Windows runner can give the same nanosecond twice:
        // a counter keeps every folder's name its own.
        static NEXT: std::sync::atomic::AtomicUsize = std::sync::atomic::AtomicUsize::new(0);
        let n = NEXT.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
        let root = std::env::temp_dir().join(format!(
            "qamille-rag-{}-{}-{n}",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        std::fs::create_dir_all(&root).unwrap();
        root
    }

    #[test]
    fn quotes_require_current_source_hash_and_valid_utf8_range() {
        let mut store = Store {
            emails: vec![Email {
                id: 7,
                from_name: "Alice".into(),
                body: "città verified".into(),
                ..Default::default()
            }].into(),
            ..Default::default()
        };
        let source = format!("From Alice. {}", store.emails[0].body);
        let start = source.find("città").unwrap() as u32;
        let mut hits = vec![Hit {
            email_id: 7,
            attachment_id: 0,
            score: 0.8,
            passage: "stale quote".into(),
            reference: Some(PassageReference {
                start,
                end: source.len() as u32,
                source_hash: Sha256::digest(source.as_bytes()).into(),
            }),
        }];
        hydrate_hits(&store, &mut hits);
        assert_eq!(hits[0].passage, "città verified");
        store.emails[0].body = "changed body".into();
        hydrate_hits(&store, &mut hits);
        assert!(hits[0].passage.is_empty());
        store.emails[0].body.clear();
        store.emails[0].remote_only = true;
        hydrate_hits(&store, &mut hits);
        assert!(hits[0].passage.is_empty());
    }

    #[test]
    fn a_file_indexed_before_its_alphabet_was_looked_for_is_still_quoted() {
        let root = temporary_root();
        for (name, bytes, then) in [
            ("conti.csv", &b"\xEF\xBB\xBFcitt\xC3\xA0;15"[..], "\u{feff}città;15"),
            ("pagina.html", &b"<p>citt\xE0;15</p>"[..], "citt\u{fffd};15"),
        ] {
            let path = root.join(name);
            std::fs::write(&path, bytes).unwrap();
            let file = crate::model::Attachment { id: 70, name: name.into(), path: Some(path.to_string_lossy().into_owned()), ..Default::default() };
            let store = Store { emails: vec![Email { id: 7, attachments: vec![file], ..Default::default() }].into(), ..Default::default() };
            // The text it has now, and the one it had when the passage was indexed.
            for source in ["città;15", then] {
                let start = source.find("citt").unwrap();
                let reference = PassageReference { start: start as u32, end: source.len() as u32, source_hash: Sha256::digest(source.as_bytes()).into() };
                let mut hits = [Hit { attachment_id: 70, reference: Some(reference), ..hit(7, 0.8) }];
                hydrate_hits(&store, &mut hits);
                assert_eq!(hits[0].passage, &source[start..], "{name}");
            }
        }
        std::fs::remove_dir_all(root).unwrap();
    }
}
