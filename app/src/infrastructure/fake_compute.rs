//! A compute gateway without a model, for tests: passages are sentences, a vector counts the
//! words of the text in hashed buckets, as many as the values of the profile (texts sharing words
//! score high), documents are read as UTF-8, a speech window is one segment saying how long it is.
//! It records the calls so a test can see what reached the "server". Only for tests (`test-support`).
use crate::application::compute::{ComputeGateway, ComputeHealth, ComputeModel, EmbeddingItem, SpeechSegment, codes};
use crate::application::{AppError, AppResult};
use crate::domain::embedding::{EmbeddingProfile, Metric, PROFILE_VERSION, Role, VectorSpace};
use std::ops::Range;
use std::sync::Mutex;
use std::sync::atomic::AtomicBool;

#[derive(Default)]
pub struct FakeCompute {
    pub calls: Mutex<Vec<String>>,
    /// When set, every inference fails with this code (and its message). With `INVALID_ANSWER` the server still
    /// says how it is.
    pub fail: Mutex<Option<(&'static str, String)>>,
    /// The gateway's identity; `fake` when unset.
    pub identity: Option<String>,
    /// Speech models (`whisper-base`) the fake server has installed.
    pub speech_ready: Mutex<Vec<String>>,
    /// The profile that the server declares; `None`: 256 values and images.
    pub embedding: Mutex<Option<EmbeddingProfile>>,
}

/// How much of each kind of work reached the gateway, each kind counted apart.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Inferences {
    /// Texts cut into passages.
    pub segmentations: usize,
    /// Passages turned into vectors, not the requests that carried them.
    pub documents: usize,
    pub queries: usize,
    pub images: usize,
}

impl FakeCompute {
    /// A fake that calls itself `identity` (`local`, or a server address).
    pub fn with_identity(identity: &str) -> Self {
        FakeCompute { identity: Some(identity.to_owned()), ..Default::default() }
    }
}

fn words(text: &str) -> impl Iterator<Item = String> + '_ {
    text.split(|c: char| !c.is_alphanumeric()).filter(|w| w.chars().count() > 2).map(str::to_lowercase)
}

/// The profile of a server that embeds in `space`: unit vectors, passages by sentence.
pub fn profile(space: &str, dimensions: usize, images: bool) -> EmbeddingProfile {
    EmbeddingProfile {
        version: PROFILE_VERSION,
        space: VectorSpace { id: space.into(), dimensions, metric: Metric::Cosine },
        profile_id: format!("{space}/{dimensions}/{images}"),
        images,
        chunker_id: "sentences".into(),
        batch: 16,
        input_bytes: 32 * 1024,
    }
}

/// Words hashed into `dimensions` buckets, normalized.
pub fn bag_of_words(text: &str, dimensions: usize) -> Vec<f32> {
    let mut vector = vec![0f32; dimensions];
    for word in words(text) {
        let mut hash: u64 = 0xcbf29ce484222325;
        for byte in word.bytes() {
            hash ^= byte as u64;
            hash = hash.wrapping_mul(0x100000001b3);
        }
        vector[(hash % dimensions as u64) as usize] += 1.0;
    }
    let norm = vector.iter().map(|x| x * x).sum::<f32>().sqrt();
    if norm == 0.0 {
        vector[0] = 1.0;
    } else {
        vector.iter_mut().for_each(|x| *x /= norm);
    }
    vector
}

impl FakeCompute {
    fn record(&self, call: impl Into<String>) -> AppResult<()> {
        self.calls.lock().unwrap_or_else(|e| e.into_inner()).push(call.into());
        match self.fail.lock().unwrap_or_else(|e| e.into_inner()).clone() {
            Some((code, message)) => Err(AppError::new(code, message)),
            None => Ok(()),
        }
    }

    /// The profile served now: the one a test set, or 256 values and images.
    pub fn profile(&self) -> EmbeddingProfile {
        self.embedding.lock().unwrap_or_else(|e| e.into_inner()).clone().unwrap_or_else(|| profile("fake", 256, true))
    }

    /// Like the server: work asked with a profile of before is refused before it starts.
    fn expect(&self, asked: &EmbeddingProfile) -> AppResult<()> {
        if *asked == self.profile() { Ok(()) } else { Err(AppError::new(codes::PROFILE_CHANGED, "Another profile")) }
    }

    pub fn calls(&self) -> Vec<String> {
        self.calls.lock().unwrap_or_else(|e| e.into_inner()).clone()
    }

    pub fn inferences(&self) -> Inferences {
        let mut count = Inferences::default();
        for call in self.calls() {
            match call.as_str() {
                "chunks" => count.segmentations += 1,
                "query" => count.queries += 1,
                "image" => count.images += 1,
                other => count.documents += other.strip_prefix("documents:").and_then(|n| n.parse().ok()).unwrap_or(0),
            }
        }
        count
    }
}

impl ComputeGateway for FakeCompute {
    fn chunk_text(&self, profile: &EmbeddingProfile, text: &str) -> AppResult<Vec<Range<usize>>> {
        self.expect(profile)?;
        self.record("chunks")?;
        // «1000 characters» instead of the sentences: as many passages as a model makes of a long text.
        if let Some(length) = profile.chunker_id.strip_suffix(" characters").and_then(|length| length.parse().ok()) {
            let starts: Vec<usize> = text.char_indices().map(|(at, _)| at).step_by(length).chain([text.len()]).collect();
            return Ok(starts.windows(2).map(|part| part[0]..part[1]).collect());
        }
        let mut offset = 0;
        Ok(text
            .split_inclusive(['.', '\n'])
            .filter_map(|piece| {
                let start = offset + piece.len() - piece.trim_start().len();
                offset += piece.len();
                (!piece.trim().is_empty()).then(|| start..start + piece.trim().len())
            })
            .collect())
    }
    fn embed(&self, profile: &EmbeddingProfile, role: Role, items: &[EmbeddingItem]) -> AppResult<Vec<Vec<f32>>> {
        self.expect(profile)?;
        self.record(match role {
            Role::Query => "query".to_owned(),
            Role::Document => format!("documents:{}", items.len()),
        })?;
        Ok(items.iter().map(|item| bag_of_words(item.text, profile.space.dimensions)).collect())
    }
    fn embed_image(&self, profile: &EmbeddingProfile, _mime: &str, bytes: &[u8]) -> AppResult<Vec<f32>> {
        self.expect(profile)?;
        self.record("image")?;
        if bytes.is_empty() {
            return Err(AppError::new(codes::DOCUMENT_UNREADABLE, "Empty image"));
        }
        Ok(bag_of_words("image picture photo", profile.space.dimensions))
    }
    fn extract_document(&self, name: &str, bytes: &[u8]) -> AppResult<String> {
        self.record("extract")?;
        if !super::attach::needs_reader(name) {
            return Err(AppError::new(codes::DOCUMENT_UNREADABLE, "Binary file, no text preview."));
        }
        Ok(String::from_utf8_lossy(bytes).trim().to_owned())
    }
    fn health(&self) -> AppResult<ComputeHealth> {
        self.record("health").or_else(|error| if error.code == codes::INVALID_ANSWER { Ok(()) } else { Err(error) })?;
        let ready = self.speech_ready.lock().unwrap_or_else(|e| e.into_inner()).clone();
        let mut models = vec![ComputeModel { id: "fake-embeddings".into(), state: "ready".into(), percent: Some(100), ..Default::default() }];
        for (size, bytes) in [("tiny", 77_691_713u64), ("base", 147_951_465), ("small", 487_601_967)] {
            let id = format!("whisper-{size}");
            let installed = ready.contains(&id);
            models.push(ComputeModel {
                state: if installed { "ready" } else { "missing" }.into(),
                percent: installed.then_some(100),
                done_bytes: if installed { bytes } else { 0 },
                total_bytes: bytes,
                id,
                quantization: "ggml".into(),
                ..Default::default()
            });
        }
        Ok(ComputeHealth { version: "fake".into(), models, embedding: Some(self.profile()), embedding_model: Some("fake-embeddings".into()), ..Default::default() })
    }
    fn transcribe_window(&self, wav: &[u8], model: &str, language: &str, _cancel: &AtomicBool) -> AppResult<Vec<SpeechSegment>> {
        self.record(format!("transcribe:{model}:{language}"))?;
        let ms = (wav.len().saturating_sub(44) as u64) * 1000 / 32_000;
        Ok(vec![SpeechSegment { start_ms: 0, end_ms: ms.max(1), text: format!("finestra di {ms} ms") }])
    }
    fn identity(&self) -> String {
        self.identity.clone().unwrap_or_else(|| "fake".into())
    }
    /// Remote only when it calls itself by a server address.
    fn is_remote(&self) -> bool {
        self.identity.as_deref().is_some_and(|identity| identity.starts_with("http"))
    }
}
