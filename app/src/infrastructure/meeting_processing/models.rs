//! The speech model of the compute server (`/health`, spec D3). The server chooses it and its
//! administrator sets it up: the app neither lists models nor installs them (INV-41).
use crate::application::{
    AppResult,
    compute::{ComputeGateway, SPEECH_MODEL_PREFIX},
};

/// The Whisper models the windows were already cached with: short name and SHA-256 of the ggml
/// file. Both are part of the cache key since before the server, so those entries stay valid.
const CATALOG: &[(&str, &str)] = &[
    ("tiny", "be07e048e1e599ad46341c8d2a135645097a538221678b7acdd1b1919c6e1b21"),
    ("base", "60ed5bc3dd14eea856493d334349b405782ddcaf0028d4b5df4088345fba2efe"),
    ("small", "1be3a9b2063867b937e64e2ec7483364a79917e157fa98c5d94b5c1fffea987b"),
];

/// The SHA-256 of a catalog model, by its short name.
pub(super) fn sha256(name: &str) -> Option<&'static str> {
    CATALOG.iter().find(|(id, _)| *id == name).map(|(_, sha256)| *sha256)
}

/// How the cache and the transcript name the server's model: `whisper-base` → `base` as they
/// always did, `server/<id>` for any other.
pub(super) fn cached_name(id: &str) -> String {
    match id.strip_prefix(SPEECH_MODEL_PREFIX).filter(|name| sha256(name).is_some()) {
        Some(name) => name.to_owned(),
        None => format!("server/{id}"),
    }
}

/// The model the compute server transcribes with now; `None` while it has none ready.
pub(super) fn ready(compute: &dyn ComputeGateway) -> AppResult<Option<String>> {
    Ok(compute.health()?.speech_model().filter(|model| model.ready()).map(|model| model.id.clone()))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::domain::meeting::LOCAL_SPEECH_MODELS;
    use crate::infrastructure::fake_compute::FakeCompute;
    #[test]
    fn the_names_of_the_cache_do_not_change() {
        assert_eq!(CATALOG.iter().map(|(id, _)| *id).collect::<Vec<_>>(), LOCAL_SPEECH_MODELS);
        assert_eq!(cached_name("whisper-base"), "base");
        assert_eq!(cached_name("base"), "server/base", "a model that is not the catalog's");
        assert_eq!(cached_name("whisper-large"), "server/whisper-large");
    }

    #[test]
    fn the_model_comes_from_the_compute_server() {
        let compute = FakeCompute::default();
        assert_eq!(ready(&compute).unwrap(), None);
        compute.speech_ready.lock().unwrap().push("whisper-base".into());
        assert_eq!(ready(&compute).unwrap().as_deref(), Some("whisper-base"));
    }
}
