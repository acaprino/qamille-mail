//! An embedding service that something happens to while it works.
#![allow(dead_code)]
use qamille::{
    application::{
        AppResult,
        compute::{ComputeGateway, ComputeHealth, EmbeddingItem, SpeechSegment},
    },
    domain::embedding::{EmbeddingProfile, Role},
    infrastructure::fake_compute::FakeCompute,
};
use std::{
    ops::Range,
    sync::{Arc, Mutex, atomic::AtomicBool},
};

/// A service that acts on its own just before it answers the request for vectors number `at`.
pub struct Halfway {
    pub service: Arc<FakeCompute>,
    at: Mutex<Option<(usize, Box<dyn FnOnce(&FakeCompute) + Send>)>>,
    /// The vector it gives a question, instead of the one of its words.
    pub question: Mutex<Option<Vec<f32>>>,
}
impl Halfway {
    pub fn new(service: Arc<FakeCompute>) -> Arc<Halfway> {
        Arc::new(Halfway { service, at: Mutex::default(), question: Mutex::default() })
    }
    pub fn at(&self, request: usize, act: impl FnOnce(&FakeCompute) + Send + 'static) {
        *self.at.lock().unwrap() = Some((request, Box::new(act)));
    }
}
impl ComputeGateway for Halfway {
    fn embed(&self, profile: &EmbeddingProfile, role: Role, items: &[EmbeddingItem]) -> AppResult<Vec<Vec<f32>>> {
        let mut at = self.at.lock().unwrap();
        match at.take() {
            Some((0, act)) => act(&self.service),
            Some((left, act)) => *at = Some((left - 1, act)),
            None => {}
        }
        drop(at);
        let question = self.question.lock().unwrap().clone().filter(|_| role == Role::Query);
        question.map_or_else(|| self.service.embed(profile, role, items), |vector| Ok(vec![vector]))
    }
    fn chunk_text(&self, profile: &EmbeddingProfile, text: &str) -> AppResult<Vec<Range<usize>>> {
        self.service.chunk_text(profile, text)
    }
    fn embed_image(&self, profile: &EmbeddingProfile, mime: &str, bytes: &[u8]) -> AppResult<Vec<f32>> {
        self.service.embed_image(profile, mime, bytes)
    }
    fn extract_document(&self, name: &str, bytes: &[u8]) -> AppResult<String> {
        self.service.extract_document(name, bytes)
    }
    fn health(&self) -> AppResult<ComputeHealth> {
        self.service.health()
    }
    fn transcribe_window(&self, wav: &[u8], model: &str, language: &str, cancel: &AtomicBool) -> AppResult<Vec<SpeechSegment>> {
        self.service.transcribe_window(wav, model, language, cancel)
    }
    fn identity(&self) -> String {
        self.service.identity()
    }
}
