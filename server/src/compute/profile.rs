//! The embedding contract v2 (`docs/specs/2026-12-27-embedding-design.md`): the profile that
//! `GET /health` declares and that every v2 request names, and how a model wants its inputs.
//!
//! The client sees opaque identities, limits and the rules to compare vectors. What belongs to a
//! model (its prompts, its tokenizer, its name) stays on this side.

use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};

use super::{ComputeError, DIM, MAX_INPUT_BYTES, MAX_INPUTS, MODEL_ID};

pub const VERSION: u32 = 2;
/// How the passages are cut: the tokenizer of EmbeddingGemma 2, 256 tokens, 20 shared. The same
/// for every model of this server.
pub const CHUNKER_ID: &str = "embeddinggemma-2/256-20";
/// The profile the client checked, where the body is not JSON (the image route).
pub const HEADER: &str = "x-qamille-embedding-profile";
/// Most components of a vector this server accepts from a service.
pub const MAX_DIMENSIONS: usize = 4096;

/// What a text is for: some models want questions and documents prepared differently.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Role {
    Query,
    Document,
}

/// One text of a v2 batch, as the client has it: without any model's prompt.
#[derive(Deserialize)]
pub struct Item {
    pub index: usize,
    pub text: String,
    #[serde(default)]
    pub title: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Limits {
    /// Items in one request.
    pub batch: usize,
    /// Bytes of one item, title included.
    pub input_bytes: usize,
}

/// What the vectors of this server are, and how to ask for them.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct EmbeddingProfile {
    pub version: u32,
    /// Vectors with the same id can be compared; any change to the weights, the dimensions or the
    /// preparation of the texts gives another one.
    pub space_id: String,
    /// The fingerprint of every other field.
    pub profile_id: String,
    pub dimensions: usize,
    pub encoding: &'static str,
    pub metric: &'static str,
    pub normalization: &'static str,
    pub inputs: Vec<&'static str>,
    pub roles: [Role; 2],
    pub chunker_id: &'static str,
    pub limits: Limits,
}

impl EmbeddingProfile {
    /// Unit vectors compared with the cosine: what this server returns for every model.
    pub fn new(space_id: String, dimensions: usize, images: bool) -> EmbeddingProfile {
        let mut profile = EmbeddingProfile {
            version: VERSION,
            space_id,
            profile_id: String::new(),
            dimensions,
            encoding: "float32",
            metric: "cosine",
            normalization: "l2",
            inputs: if images { vec!["text", "image"] } else { vec!["text"] },
            roles: [Role::Query, Role::Document],
            chunker_id: CHUNKER_ID,
            limits: Limits { batch: MAX_INPUTS, input_bytes: MAX_INPUT_BYTES },
        };
        profile.profile_id = hex::encode(Sha256::digest(serde_json::json!(profile).to_string()));
        profile
    }

    /// EmbeddingGemma 2 inside this server.
    pub fn builtin() -> EmbeddingProfile {
        EmbeddingProfile::new(Prompts::default().space_id(MODEL_ID, DIM), DIM, true)
    }

    pub fn images(&self) -> bool {
        self.inputs.contains(&"image")
    }

    /// `409` when the client worked out its request with another profile.
    pub fn expect(&self, profile_id: &str) -> Result<(), ComputeError> {
        if self.profile_id == profile_id { Ok(()) } else { Err(ComputeError::EmbeddingProfileChanged) }
    }
}

/// How a model wants questions and documents: templates where `{text}` and `{title}` are
/// replaced. Without them, the prompts of EmbeddingGemma 2, which are also what the clients of
/// v1 put in their texts.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct Prompts {
    pub query: Option<String>,
    pub document: Option<String>,
}

impl Prompts {
    /// Whether the texts prepared by a client of v1 are the ones these templates would give.
    pub fn as_v1(&self) -> bool {
        *self == Prompts::default()
    }

    pub fn input(&self, role: Role, title: &str, text: &str) -> String {
        match (role, &self.query, &self.document) {
            (Role::Query, Some(template), _) | (Role::Document, _, Some(template)) => fill(template, title.trim(), text),
            (Role::Query, None, _) => qamille_compute::embedder::query_prompt(text),
            (Role::Document, _, None) => qamille_compute::embedder::document_prompt(title, text),
        }
    }

    pub(crate) fn inputs(&self, role: Role, items: &[Item]) -> Vec<String> {
        items.iter().map(|item| self.input(role, item.title.as_deref().unwrap_or_default(), &item.text)).collect()
    }

    /// The space of the vectors of `model` with these prompts. With the prompts of v1 it is the
    /// identity the apps already wrote in their files (`<model>@<dimensions>`), so those vectors
    /// stay valid; other prompts add their fingerprint.
    pub fn space_id(&self, model: &str, dimensions: usize) -> String {
        let plain = format!("{model}@{dimensions}");
        if self.as_v1() {
            return plain;
        }
        let digest = hex::encode(Sha256::digest(serde_json::json!([self.query, self.document]).to_string()));
        format!("{plain}+{}", &digest[..16])
    }
}

/// `template` with its placeholders replaced once: a text that contains `{title}` stays as it is.
fn fill(template: &str, title: &str, text: &str) -> String {
    let mut out = String::with_capacity(template.len() + title.len() + text.len());
    let mut rest = template;
    while let Some(at) = rest.find('{') {
        out.push_str(&rest[..at]);
        rest = &rest[at..];
        if let Some(after) = rest.strip_prefix("{text}") {
            out.push_str(text);
            rest = after;
        } else if let Some(after) = rest.strip_prefix("{title}") {
            out.push_str(title);
            rest = after;
        } else {
            out.push('{');
            rest = &rest[1..];
        }
    }
    out.push_str(rest);
    out
}

/// Where each of `chunks` is in `text`, as byte ranges: they come in order and may overlap.
pub fn locate(text: &str, chunks: &[String]) -> Result<Vec<(usize, usize)>, ComputeError> {
    let mut from = 0;
    let mut ranges = Vec::with_capacity(chunks.len());
    for chunk in chunks {
        let start = text
            .get(from..)
            .and_then(|rest| rest.find(chunk.as_str()))
            .map(|at| from + at)
            .ok_or_else(|| ComputeError::Internal("A passage is not part of its text.".to_owned()))?;
        ranges.push((start, start + chunk.len()));
        from = start + text[start..].chars().next().map_or(0, char::len_utf8);
    }
    Ok(ranges)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_built_in_space_is_the_identity_the_apps_already_wrote() {
        let profile = EmbeddingProfile::builtin();
        assert_eq!((profile.space_id.as_str(), profile.dimensions, profile.images()), ("embeddinggemma-2@256", 256, true));
        assert_eq!(Prompts::default().space_id("bge-m3#1", 256), "bge-m3#1@256");
        assert_eq!(profile, EmbeddingProfile::builtin(), "the same configuration, the same id");
        assert_eq!(profile.profile_id.len(), 64);
    }

    #[test]
    fn dimensions_and_prompts_make_another_space_and_images_only_another_profile() {
        let own = Prompts { query: Some("query: {text}".to_owned()), document: Some("passage: {text}".to_owned()) };
        let plain = Prompts::default().space_id("m", 768);
        assert_eq!(plain, "m@768");
        assert!(own.space_id("m", 768).starts_with("m@768+"));
        let only_query = Prompts { query: own.query.clone(), document: None };
        assert_ne!(own.space_id("m", 768), only_query.space_id("m", 768));
        let (text, both) = (EmbeddingProfile::new(plain.clone(), 768, false), EmbeddingProfile::new(plain, 768, true));
        assert_eq!(text.space_id, both.space_id);
        assert_ne!(text.profile_id, both.profile_id);
        assert_eq!(text.expect(&both.profile_id), Err(ComputeError::EmbeddingProfileChanged));
        assert_eq!(text.expect(&text.profile_id), Ok(()));
    }

    #[test]
    fn a_template_is_filled_once_whatever_the_text_says() {
        let own = Prompts { query: Some("q: {text}".to_owned()), document: Some("{title} {x} | {text}".to_owned()) };
        assert_eq!(own.input(Role::Query, "ignored", "a {title} b"), "q: a {title} b");
        assert_eq!(own.input(Role::Document, " {text} ", "corpo"), "{text} {x} | corpo");
        assert_eq!(Prompts::default().input(Role::Document, "", "corpo"), "title: none | text: corpo");
        assert_eq!(Prompts::default().input(Role::Query, "", "città"), "task: search result | query: città");
    }

    #[test]
    fn passages_are_found_in_order_also_when_they_repeat() {
        let text = "è vero. è vero. sì";
        let chunks = ["è vero.", "è vero.", "sì"].map(str::to_owned);
        let ranges = locate(text, &chunks).unwrap();
        assert_eq!(ranges, vec![(0, 8), (9, 17), (18, 21)]);
        assert!(ranges.iter().zip(&chunks).all(|((start, end), chunk)| &text[*start..*end] == chunk));
        assert!(locate(text, &["altro".to_owned()]).is_err());
    }
}
