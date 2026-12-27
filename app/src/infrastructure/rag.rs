//! Local semantic search (RAG). Vectors come from the compute server through [`ComputeGateway`]
//! (spec D3); the index ([`super::vector_index`]), BM25, the scores and the fusion stay here, on
//! the user's machine. No model is named: the question is embedded with the profile the server
//! declares now, and compared only with vectors of the same space.

use crate::application::compute::{self, ComputeGateway, EmbeddingItem, codes};
use crate::application::{AppError, AppResult};
use crate::attach;
use crate::domain::embedding::{EmbeddingProfile, Metric, Role};
use crate::model::{Email, Store};
use sha2::{Digest, Sha256};
use std::collections::{HashMap, HashSet};
use std::path::Path;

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

/// The best hits, and what they do not cover: `None` when nothing is missing, else why the results
/// are words only (D8: the compute server is unreachable, the device was unlinked, another model)
/// or which vectors could not be compared. The search itself never fails for that.
pub fn search_disk_reported(store: &Store, query: &str, limit: usize, compute: &dyn ComputeGateway) -> Result<(Vec<Hit>, Option<AppError>), String> {
    search_disk_at(&Store::data_dir(), store, query, limit, compute)
}

fn search_disk_at(root: &Path, store: &Store, query: &str, limit: usize, compute: &dyn ComputeGateway) -> Result<(Vec<Hit>, Option<AppError>), String> {
    let mut prepared = store.clone();
    super::search_support::resolve_region(&mut prepared);
    let store = &prepared;
    let parsed = crate::domain::search::ParsedQuery::parse(store, query, crate::model::now_ts())?;
    let words = parsed.semantic_words();
    let mut readers=HashMap::new();
    let mut lexical=Vec::new();
    for account in &store.accounts {
        if let Some(reader)=super::lexical_index::Reader::open(root,account.id).map_err(|e|e.message)? {
            lexical.extend(reader.rank(store,&parsed,limit).map_err(|e|e.message)?);
            readers.insert(account.id,reader);
        }
    }
    lexical.sort_by(|a,b|a.1.total_cmp(&b.1).then(b.0.cmp(&a.0)));
    let ranked_ids: HashSet<_> = lexical.iter().map(|(id, _)| *id).collect();
    let mut allowed = HashMap::new();
    let mut fallback = Vec::new();
    let terms = parsed.words();
    for email in &store.emails {
        let reader=readers.get(&email.account_id);
        let indexed=match reader {Some(reader)=>reader.current(email).map_err(|e|e.message)?,None=>false};
        if indexed {
            let reader=reader.unwrap();
            if reader.matches(email,&parsed,true).map_err(|e|e.message)? {allowed.insert(email.id, email);}
            if reader.matches(email,&parsed,false).map_err(|e|e.message)? && !ranked_ids.contains(&email.id) {fallback.push((email.id,0,email.date));}
        } else {
            let candidate=super::search_support::prepare_email(email,&parsed);
            if parsed.matches(&candidate,store) {fallback.push((email.id,crate::rules::score(&candidate,&terms),email.date));}
            if parsed.semantic_matches(&candidate,store) {allowed.insert(email.id, email);}
        }
    }
    fallback.sort_by_key(|&(id,score,date)|std::cmp::Reverse((score,date,id)));
    let mut keyword:Vec<_>=lexical.into_iter().map(|(id,_)|id).collect();
    keyword.extend(fallback.into_iter().map(|(id,_,_)|id));
    if words.trim().is_empty() {return Ok((fuse(&[],&keyword,limit),None));}
    let (best, warning) = by_meaning(root, &allowed, &words, limit, compute).unwrap_or_else(|error| (Vec::new(), Some(error)));
    let mut hits = fuse(&best, &keyword, limit);
    hydrate_hits(store, &mut hits);
    Ok((hits, warning))
}

/// The best passage of each of the `allowed` messages closest to `words`, and what could not be
/// compared. The question is embedded once, whatever the number of accounts, and only when some
/// message has vectors of the server's space.
fn by_meaning(root: &Path, allowed: &HashMap<u64, &Email>, words: &str, limit: usize, compute: &dyn ComputeGateway) -> AppResult<(Vec<Hit>, Option<AppError>)> {
    let profile = compute.embedding_profile()?;
    match ranked_passages(root, allowed, words, limit, compute, &profile) {
        // The server changed its model in between: once more, with the vectors of the new one.
        Err(error) if error.code == codes::PROFILE_CHANGED => ranked_passages(root, allowed, words, limit, compute, &compute.embedding_profile()?),
        ranked => ranked,
    }
}

fn ranked_passages(root: &Path, allowed: &HashMap<u64, &Email>, words: &str, limit: usize, compute: &dyn ComputeGateway, profile: &EmbeddingProfile) -> AppResult<(Vec<Hit>, Option<AppError>)> {
    let mut by_account: HashMap<u32, Vec<&Email>> = HashMap::new();
    for email in allowed.values().filter(|email| !email.storage_evicted) {
        by_account.entry(email.account_id).or_default().push(email);
    }
    let (mut unreadable, mut others, mut mismatch) = (false, super::vector_index::adopting(root), None);
    let mut indexes = Vec::new();
    for (account, emails) in by_account {
        let opened = super::vector_index::VectorIndex::open(root, account).and_then(|index| {
            index.map(|index| index.comparable(&profile.space).map(|comparable| (index, comparable))).transpose()
        });
        match opened {
            Ok(Some((index, comparable))) => {
                unreadable |= comparable.unreadable;
                others |= comparable.others;
                mismatch = mismatch.or(index.check(&profile.space).err());
                indexes.extend(comparable.space.map(|space| (index, space, emails)));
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
    if indexes.is_empty() {
        // Nothing to compare the question with: it does not leave this computer.
        return Ok((Vec::new(), mismatch.or(missing(unreadable))));
    }
    let question = compute.embed(profile, Role::Query, &[EmbeddingItem { title: "", text: words }])?.pop().ok_or_else(|| compute::invalid_answer("no vector"))?;
    let mut best: Vec<Hit> = Vec::new();
    for (index, space, mut emails) in indexes {
        // In the order of the file.
        emails.sort_unstable_by_key(|email| email.id);
        for email in emails {
            let closest = match index.closest(space, &profile.space, email.id, &question) {
                Ok(Some(closest)) => closest,
                Ok(None) => continue,
                Err(error) if error.code == compute::INDEX_UNREADABLE => {
                    unreadable = true;
                    continue;
                }
                Err(error) => return Err(error),
            };
            // The vectors of a content that is no longer this one say nothing about the message.
            let current = if closest.content_hash.is_empty() {
                email.search_index.version < 2 || email.search_index.content_hash == email.remote_content_hash
            } else {
                closest.content_hash == email.remote_content_hash
            };
            if current {
                let quotable = closest.end > closest.start && closest.source_hash != [0; 32];
                retain_ranked_hit(&mut best, Hit {
                    email_id: email.id,
                    attachment_id: closest.attachment_id,
                    score: closest.score,
                    passage: String::new(),
                    reference: quotable.then_some(PassageReference { start: closest.start, end: closest.end, source_hash: closest.source_hash }),
                }, limit);
            }
        }
    }
    // The window is of cosines: the products of another metric have no scale of their own.
    if let Some(top) = best.first().map(|hit| hit.score).filter(|_| profile.space.metric == Metric::Cosine) {
        best.retain(|hit| hit.score >= top - SCORE_WINDOW);
    }
    Ok((best, missing(unreadable)))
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
