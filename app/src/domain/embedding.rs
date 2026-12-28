//! The embedding contract as the app sees it (`docs/specs/2026-12-27-embedding-design.md`): what
//! makes two vectors comparable, and what an answer must look like before it is written. No model
//! is named here: a service says which space its vectors live in, and every length, metric and
//! limit comes from its profile.
use serde::{Deserialize, Serialize};
use std::ops::Range;

/// The version of the contract that a server declares in `embedding_profile`.
pub const PROFILE_VERSION: u32 = 2;
/// Most components accepted for one vector.
pub const MAX_DIMENSIONS: usize = 4096;
/// Most items this app puts in one request, whatever the service allows: the work can be
/// cancelled between two requests.
pub const MAX_BATCH: usize = 16;
/// Largest input this app sends as one item, title included.
const MAX_INPUT_BYTES: usize = 1024 * 1024;
/// How far from one the length of a normalized vector may be.
const NORM_TOLERANCE: f32 = 0.01;

/// How two vectors are compared.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Metric {
    /// Unit vectors.
    Cosine,
    /// The scalar product of the vectors as they are.
    Dot,
}

impl Metric {
    pub fn name(self) -> &'static str {
        match self {
            Metric::Cosine => "cosine",
            Metric::Dot => "dot",
        }
    }
    pub fn named(name: &str) -> Option<Metric> {
        [Metric::Cosine, Metric::Dot].into_iter().find(|metric| metric.name() == name)
    }
}

/// What a text is for: the service prepares questions and documents its own way.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Role {
    Query,
    Document,
}

/// Vectors of the same space can be compared; of two spaces never, whatever their length.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct VectorSpace {
    /// The opaque identity that the service declares.
    pub id: String,
    pub dimensions: usize,
    pub metric: Metric,
}

impl VectorSpace {
    /// The space of the vectors that name a model and a length, as the contract v1 and the files
    /// written with it do: unit vectors, compared with the cosine.
    pub fn named(model: &str, dimensions: usize) -> VectorSpace {
        VectorSpace { id: format!("{model}@{dimensions}"), dimensions, metric: Metric::Cosine }
    }
    /// How close two vectors of this space are.
    pub fn score(&self, a: &[f32], b: &[f32]) -> f32 {
        // Cosine vectors have length one: their product is the cosine.
        a.iter().zip(b).map(|(a, b)| a * b).sum()
    }
}

/// What a service does now: a job reads it once and names it in every request.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct EmbeddingProfile {
    /// The contract it was declared with: 2, or 1 for the adapter of older servers.
    pub version: u32,
    pub space: VectorSpace,
    /// The opaque identity of this configuration.
    pub profile_id: String,
    /// Images are embedded in the same space as the texts.
    pub images: bool,
    pub chunker_id: String,
    /// Items in one request.
    pub batch: usize,
    /// Bytes of one item, title included.
    pub input_bytes: usize,
}

/// `embedding_profile` as `GET /health` sends it.
#[derive(Clone, Debug, Deserialize)]
pub struct DeclaredProfile {
    pub version: u32,
    pub space_id: String,
    pub profile_id: String,
    pub dimensions: usize,
    pub encoding: String,
    pub metric: String,
    pub normalization: String,
    pub inputs: Vec<String>,
    pub roles: Vec<String>,
    pub chunker_id: String,
    pub limits: DeclaredLimits,
}

#[derive(Clone, Debug, Deserialize)]
pub struct DeclaredLimits {
    pub batch: usize,
    pub input_bytes: usize,
}

/// Why a profile or an answer cannot be used. Never contains what was sent.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Unusable(pub &'static str);

impl std::fmt::Display for Unusable {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str(self.0)
    }
}

impl DeclaredProfile {
    /// The profile, if this app can work with it. Checked before any memory is reserved.
    pub fn accept(self) -> Result<EmbeddingProfile, Unusable> {
        let identity = |id: &str| !id.is_empty() && id.len() <= 512 && id.bytes().all(|byte| byte.is_ascii_graphic());
        if self.version != PROFILE_VERSION {
            return Err(Unusable("unknown version"));
        }
        if !identity(&self.space_id) || !identity(&self.profile_id) || !identity(&self.chunker_id) {
            return Err(Unusable("missing identity"));
        }
        if !(1..=MAX_DIMENSIONS).contains(&self.dimensions) {
            return Err(Unusable("dimensions out of range"));
        }
        if self.encoding != "float32" {
            return Err(Unusable("unknown encoding"));
        }
        let metric = match (self.metric.as_str(), self.normalization.as_str()) {
            ("cosine", "l2") => Metric::Cosine,
            ("dot", "none") => Metric::Dot,
            _ => return Err(Unusable("unknown metric")),
        };
        let has = |list: &[String], name: &str| list.iter().any(|item| item == name);
        if !has(&self.inputs, "text") || !has(&self.roles, "query") || !has(&self.roles, "document") {
            return Err(Unusable("no text search"));
        }
        if self.limits.batch == 0 || self.limits.input_bytes == 0 {
            return Err(Unusable("limits out of range"));
        }
        Ok(EmbeddingProfile {
            version: self.version,
            space: VectorSpace { id: self.space_id, dimensions: self.dimensions, metric },
            profile_id: self.profile_id,
            images: has(&self.inputs, "image"),
            chunker_id: self.chunker_id,
            batch: self.limits.batch.min(MAX_BATCH),
            input_bytes: self.limits.input_bytes.min(MAX_INPUT_BYTES),
        })
    }
}

impl EmbeddingProfile {
    /// The vectors of one request, in the order of its items: each index once, the length of the
    /// profile, finite values and, for unit vectors, a length of one. All or none.
    pub fn vectors(&self, count: usize, answer: Vec<(usize, Vec<f32>)>) -> Result<Vec<Vec<f32>>, Unusable> {
        if answer.len() != count {
            return Err(Unusable("another number of vectors"));
        }
        let mut ordered: Vec<Option<Vec<f32>>> = vec![None; count];
        for (index, vector) in answer {
            let slot = ordered.get_mut(index).ok_or(Unusable("an index out of range"))?;
            if slot.is_some() {
                return Err(Unusable("the same index twice"));
            }
            if vector.len() != self.space.dimensions {
                return Err(Unusable("a vector of another length"));
            }
            if vector.iter().any(|value| !value.is_finite()) {
                return Err(Unusable("a value that is not a number"));
            }
            if self.space.metric == Metric::Cosine {
                let norm = vector.iter().map(|value| value * value).sum::<f32>().sqrt();
                if (norm - 1.0).abs() > NORM_TOLERANCE {
                    return Err(Unusable("a vector that is not normalized"));
                }
            }
            *slot = Some(vector);
        }
        ordered.into_iter().collect::<Option<Vec<_>>>().ok_or(Unusable("a missing vector"))
    }
}

/// The passages of `text`, from the ranges in bytes that a service gave: inside the text, on
/// character boundaries, not empty and in order. They may overlap.
pub fn ranges(text: &str, answer: &[(usize, usize)]) -> Result<Vec<Range<usize>>, Unusable> {
    let mut previous = 0;
    answer
        .iter()
        .map(|&(start, end)| {
            if start < previous || start >= end || text.get(start..end).is_none() {
                return Err(Unusable("a passage outside its text"));
            }
            previous = start;
            Ok(start..end)
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn declared() -> DeclaredProfile {
        DeclaredProfile {
            version: 2,
            space_id: "space".into(),
            profile_id: "profile".into(),
            dimensions: 2,
            encoding: "float32".into(),
            metric: "cosine".into(),
            normalization: "l2".into(),
            inputs: vec!["text".into()],
            roles: vec!["query".into(), "document".into()],
            chunker_id: "sentences".into(),
            limits: DeclaredLimits { batch: 500, input_bytes: usize::MAX },
        }
    }

    #[test]
    fn a_profile_is_refused_before_it_is_used() {
        let good = declared().accept().unwrap();
        assert_eq!((good.batch, good.input_bytes, good.images), (MAX_BATCH, MAX_INPUT_BYTES, false), "the limits of the app hold too");
        let refused: [fn(&mut DeclaredProfile); 12] = [
            |p| p.version = 3,
            |p| p.space_id.clear(),
            |p| p.profile_id = "with spaces".into(),
            |p| p.dimensions = 0,
            |p| p.dimensions = MAX_DIMENSIONS + 1,
            |p| p.encoding = "int8".into(),
            |p| p.metric = "euclidean".into(),
            |p| p.normalization = "none".into(),
            |p| p.inputs = vec!["image".into()],
            |p| p.roles = vec!["document".into()],
            |p| p.limits.batch = 0,
            |p| p.limits.input_bytes = 0,
        ];
        for (case, change) in refused.into_iter().enumerate() {
            let mut profile = declared();
            change(&mut profile);
            assert!(profile.accept().is_err(), "case {case}");
        }
    }

    #[test]
    fn a_batch_is_whole_or_refused() {
        let profile = declared().accept().unwrap();
        let (x, y) = (vec![1.0, 0.0], vec![0.0, 1.0]);
        assert_eq!(profile.vectors(2, vec![(1, y.clone()), (0, x.clone())]), Ok(vec![x.clone(), y.clone()]));
        for answer in [
            vec![(0, x.clone())],
            vec![(0, x.clone()), (0, y.clone())],
            vec![(0, x.clone()), (2, y.clone())],
            vec![(0, x.clone()), (1, vec![1.0])],
            vec![(0, x.clone()), (1, vec![f32::NAN, 0.0])],
            vec![(0, x.clone()), (1, vec![3.0, 4.0])],
        ] {
            assert!(profile.vectors(2, answer.clone()).is_err(), "{answer:?}");
        }
        let dot = DeclaredProfile { metric: "dot".into(), normalization: "none".into(), ..declared() }.accept().unwrap();
        assert!(dot.vectors(1, vec![(0, vec![3.0, 4.0])]).is_ok(), "a scalar product needs no unit vectors");
    }

    #[test]
    fn passages_stay_inside_their_text() {
        let text = "città. poi";
        assert_eq!(ranges(text, &[(0, 7), (6, 11)]), Ok(vec![0..7, 6..11]), "they may overlap");
        for answer in [[(0, 5)], [(3, 3)], [(5, 2)], [(0, 40)]] {
            assert!(ranges(text, &answer).is_err(), "{answer:?}");
        }
        assert!(ranges(text, &[(7, 11), (0, 4)]).is_err(), "out of order");
    }
}
