//! Chi trascrive, scelto dal pannello `/admin` (`/admin/api/transcription`): i modelli installati su
//! questo server (whisper.cpp, predefinito) oppure un servizio compatibile con OpenAI
//! (`POST <indirizzo>/audio/transcriptions`) su un indirizzo interno.
//!
//! - Con un servizio ogni trascrizione va lì, qualunque modello chieda il client: `/health` dichiara
//!   il suo modello, e le app usano quello che il server dichiara.
//! - Valgono le regole del modello di embedding ([`crate::embedding`]): solo indirizzi interni a ogni
//!   connessione (l'audio delle riunioni resta sull'infrastruttura di chi gestisce il server), una
//!   prova prima di salvare, la chiave cifrata e mai mostrata, un errore del servizio è una pausa.
//!
//! Nel log: mai chiavi, audio o testi.

use std::fmt;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, RwLock};
use std::time::Duration;

use qamille_compute::speech::{self as whisper, Segment};
use serde::{Deserialize, Serialize};

use crate::compute::speech::{SpeechBackend, TranscriptionInput};
use crate::compute::{ComputeError, MODEL_ID, ModelStatus};
use crate::embedding::{
    PROBE_TIMEOUT, PROBE_UNREACHABLE, PROVIDER_BUILTIN, PROVIDER_OPENAI, RemoteError, ServiceSettingsInput, one_at_a_time, service_agent,
    status_error, transport_error,
};
use crate::llm::{ApiKey, BaseUrl, key_hint, parse_base_url, trimmed};

/// Il file, nella cartella dei dati, con il servizio scelto dal pannello (permessi 0600, cifrato
/// se contiene la chiave).
pub const SETTINGS_FILE: &str = "transcription-settings.json";
/// Il nome del modello va in `/health` e nelle trascrizioni salvate dalle app.
const MAX_MODEL_BYTES: usize = 128;

/// Ciò che l'app riceve quando il servizio non risponde o risponde male (`503 model_missing`, una
/// pausa); tradotto in `desktop/src/lib/backend-text.ts`.
pub const UNAVAILABLE: &str = "The transcription service of this server is not answering. Try again in a few minutes.";
/// Ciò che l'app riceve di un audio che il servizio rifiuta (`422`); tradotto nello stesso file.
pub const REFUSED: &str = "The transcription service refused this audio.";

/// Ciò che il pannello dice di una chiamata non riuscita.
fn explain(error: &RemoteError) -> String {
    match error {
        RemoteError::BadAnswer => "La risposta del servizio non contiene una trascrizione.".to_owned(),
        RemoteError::PublicAddress(host) => {
            format!("Il nome «{host}» si risolve in un indirizzo pubblico: l'audio delle riunioni uscirebbe dal server.")
        }
        other => other.to_string(),
    }
}

#[derive(Deserialize)]
struct Answer {
    #[serde(default)]
    text: Option<String>,
    #[serde(default)]
    segments: Option<Vec<Row>>,
}

#[derive(Deserialize)]
struct Row {
    #[serde(default)]
    start: f64,
    #[serde(default)]
    end: Option<f64>,
    text: String,
}

/// I segmenti di `verbose_json` (secondi) in millisecondi dentro la durata dell'audio; un servizio
/// che dà solo `text` ha un solo segmento lungo quanto l'audio.
fn parse_answer(raw: &[u8], duration_ms: u64) -> Result<Vec<Segment>, RemoteError> {
    let answer: Answer = serde_json::from_slice(raw).map_err(|_| RemoteError::BadAnswer)?;
    let rows = match answer {
        Answer { segments: Some(rows), text } if !rows.is_empty() || text.is_none() => rows,
        Answer { text: Some(text), .. } => vec![Row { start: 0.0, end: None, text }],
        _ => return Err(RemoteError::BadAnswer),
    };
    let ms = |seconds: f64| ((seconds.max(0.0) * 1000.0) as u64).min(duration_ms);
    Ok(rows
        .into_iter()
        .filter_map(|row| {
            let (start_ms, end_ms, text) = (ms(row.start), row.end.map_or(duration_ms, ms), row.text.trim());
            (!whisper::is_blank(text) && end_ms > start_ms).then(|| Segment { start_ms, end_ms, text: text.to_owned() })
        })
        .collect())
}

/// Quanto può durare una chiamata: otto volte l'audio, tra due e dieci minuti. Finché dura tiene
/// un posto tra le richieste dell'utente e tra i caricamenti del server.
fn call_limit(seconds: f64) -> Duration {
    Duration::from_secs_f64((seconds * 8.0).clamp(120.0, whisper::WINDOW_LIMIT.as_secs_f64()))
}

/// Il corpo della richiesta: `file` (WAV), `model`, `response_format`, e `language` se è scelta.
fn multipart(audio: &[u8], model: &str, language: &str, format: &str) -> (String, Vec<u8>) {
    let boundary = format!("qamille-{}", uuid::Uuid::new_v4().simple());
    let mut fields = vec![("model", model), ("response_format", format)];
    if language != "auto" {
        fields.push(("language", language));
    }
    let mut body = Vec::with_capacity(audio.len() + 1024);
    for (name, value) in fields {
        body.extend_from_slice(format!("--{boundary}\r\nContent-Disposition: form-data; name=\"{name}\"\r\n\r\n{value}\r\n").as_bytes());
    }
    body.extend_from_slice(
        format!("--{boundary}\r\nContent-Disposition: form-data; name=\"file\"; filename=\"audio.wav\"\r\nContent-Type: audio/wav\r\n\r\n").as_bytes(),
    );
    body.extend_from_slice(audio);
    body.extend_from_slice(format!("\r\n--{boundary}--\r\n").as_bytes());
    (format!("multipart/form-data; boundary={boundary}"), body)
}

/// Il servizio compatibile con OpenAI che trascrive.
struct RemoteTranscriber {
    url: String,
    /// L'host dell'indirizzo, per dire quale nome non si risolve.
    host: String,
    model: String,
    key: Option<ApiKey>,
    agent: ureq::Agent,
    /// Il modello non dà i tempi e rifiuta `verbose_json` (Voxtral, Qwen3-ASR in vLLM): si chiede
    /// solo il testo.
    text_only: AtomicBool,
    /// L'ultima chiamata non riuscita, finché una riesce: ciò che il pannello mostra.
    last_error: Mutex<Option<(String, chrono::DateTime<chrono::Utc>)>>,
}

impl RemoteTranscriber {
    fn last_error(&self) -> Option<(String, chrono::DateTime<chrono::Utc>)> {
        self.last_error.lock().unwrap_or_else(|p| p.into_inner()).clone()
    }

    /// La prova: un secondo di silenzio, mai la voce di qualcuno.
    fn probe(&self) -> Result<(), RemoteError> {
        self.transcribe(&whisper::silent_second(), "auto", PROBE_TIMEOUT).map(drop)
    }

    fn transcribe(&self, audio: &[u8], language: &str, limit: Duration) -> Result<Vec<Segment>, RemoteError> {
        if !self.text_only.load(Ordering::Relaxed) {
            match self.call(audio, language, "verbose_json", limit) {
                Err(RemoteError::Status(400 | 422)) => {}
                answer => return answer,
            }
        }
        let segments = self.call(audio, language, "json", limit)?;
        self.text_only.store(true, Ordering::Relaxed);
        Ok(segments)
    }

    fn call(&self, audio: &[u8], language: &str, format: &str, limit: Duration) -> Result<Vec<Segment>, RemoteError> {
        let duration_ms = (whisper::wav_seconds(audio).unwrap_or(0.0) * 1000.0) as u64;
        let (content_type, body) = multipart(audio, &self.model, language, format);
        let mut request = self
            .agent
            .post(&self.url)
            .header("Content-Type", content_type)
            .header("User-Agent", concat!("qamille-server/", env!("CARGO_PKG_VERSION")));
        if let Some(key) = &self.key {
            request = request.header("Authorization", format!("Bearer {}", key.expose()));
        }
        let request = request.config().timeout_global(Some(limit)).build();
        let mut response = request.send(&body[..]).map_err(|error| transport_error(&error, &self.host))?;
        let status = response.status().as_u16();
        if !(200..300).contains(&status) {
            return Err(status_error(status, response.headers()));
        }
        let raw = response.body_mut().with_config().limit(whisper::MAX_RESULT_BYTES).read_to_vec().map_err(|_| RemoteError::BadAnswer)?;
        parse_answer(&raw, duration_ms)
    }

    /// Per la richiesta di un'app. Un errore del servizio è una pausa, e resta scritto per il
    /// pannello finché una chiamata riesce.
    fn serve(&self, input: &TranscriptionInput) -> Result<Vec<Segment>, ComputeError> {
        // Solo i campioni che la quota conta: ffmpeg, dietro molti servizi, leggerebbe anche il resto del file.
        let unreadable = || ComputeError::DocumentUnreadable(REFUSED.to_owned());
        let audio = whisper::counted_wav(&input.audio).ok_or_else(unreadable)?;
        let limit = call_limit(whisper::wav_seconds(&audio).unwrap_or(0.0));
        let failure = match self.transcribe(&audio, &input.language, limit) {
            Ok(segments) => {
                *self.last_error.lock().unwrap_or_else(|p| p.into_inner()) = None;
                return Ok(segments);
            }
            // Il servizio rifiuta questo audio ma non quello di prova: riprovare non servirebbe.
            Err(RemoteError::Status(400 | 422)) if self.probe().is_ok() => return Err(unreadable()),
            Err(failure) => failure,
        };
        tracing::warn!(reason = failure.label(), "il servizio di trascrizione non ha risposto bene");
        *self.last_error.lock().unwrap_or_else(|p| p.into_inner()) = Some((explain(&failure), chrono::Utc::now()));
        Err(match failure {
            RemoteError::TooLarge | RemoteError::RateLimited { .. } => ComputeError::from(failure),
            _ => ComputeError::ModelMissing(UNAVAILABLE.to_owned()),
        })
    }
}

/// Il servizio in uso, sostituito a caldo dal pannello; `None`: i modelli di questo server.
#[derive(Clone, Default)]
pub struct TranscriptionHolder(Arc<RwLock<Option<Arc<RemoteTranscriber>>>>);

impl TranscriptionHolder {
    fn get(&self) -> Option<Arc<RemoteTranscriber>> {
        self.0.read().unwrap_or_else(|p| p.into_inner()).clone()
    }

    fn replace(&self, remote: Option<Arc<RemoteTranscriber>>) {
        *self.0.write().unwrap_or_else(|p| p.into_inner()) = remote;
    }
}

/// I modelli locali, con le trascrizioni dal servizio quando il pannello ne ha scelto uno.
pub struct SwitchableSpeech {
    local: Arc<dyn SpeechBackend>,
    remote: TranscriptionHolder,
}

impl SwitchableSpeech {
    pub fn new(local: Arc<dyn SpeechBackend>, remote: TranscriptionHolder) -> SwitchableSpeech {
        SwitchableSpeech { local, remote }
    }
}

impl SpeechBackend for SwitchableSpeech {
    fn models(&self) -> Vec<ModelStatus> {
        let mut models = self.local.models();
        if let Some(remote) = self.remote.get() {
            models.push(ModelStatus {
                id: remote.model.clone(),
                kind: "speech".to_owned(),
                state: "ready".to_owned(),
                percent: None,
                done_bytes: 0,
                total_bytes: 0,
                error: None,
                loaded: false,
                dimensions: 0,
                quantization: String::new(),
            });
        }
        models
    }

    fn active(&self) -> Option<String> {
        match self.remote.get() {
            Some(remote) => Some(remote.model.clone()),
            None => self.local.active(),
        }
    }

    fn install(&self, id: &str) -> Result<ModelStatus, ComputeError> {
        self.local.install(id)
    }

    fn transcribe(&self, input: &TranscriptionInput, cancel: &AtomicBool) -> Result<Vec<Segment>, ComputeError> {
        match self.remote.get() {
            // shortcut: a cancelled request still runs to its end at the service (at most `call_limit`), stop it when windows get longer than the app's 15 seconds
            Some(remote) => remote.serve(input),
            None => self.local.transcribe(input, cancel),
        }
    }
}

/// Il servizio salvato dal pannello (senza servizio non c'è il file).
#[derive(Serialize, Deserialize)]
struct Settings {
    #[serde(default)]
    base_url: Option<String>,
    #[serde(default)]
    model: Option<String>,
    #[serde(default)]
    api_key: Option<String>,
}

impl Settings {
    /// Nessun file: `None`. Un file illeggibile o non valido vale come assente, con un avviso.
    fn load(file: &crate::settings::File) -> Option<Settings> {
        let bytes = match file.read() {
            Ok(bytes) => bytes,
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => return None,
            Err(_) => {
                tracing::warn!(file = SETTINGS_FILE, "impostazioni della trascrizione illeggibili: valgono i modelli di questo server");
                return None;
            }
        };
        let settings = serde_json::from_slice(&bytes).ok();
        if settings.is_none() {
            tracing::warn!(file = SETTINGS_FILE, "impostazioni della trascrizione non valide: valgono i modelli di questo server");
        }
        settings
    }

    /// L'indirizzo e il nome del modello, se rispettano le regole.
    fn checked(&self) -> Result<(BaseUrl, String), String> {
        let address = trimmed(self.base_url.as_deref()).ok_or("Manca l'indirizzo del servizio.")?;
        let base = parse_base_url(&address).map_err(|reason| format!("Indirizzo non valido: {reason}."))?;
        if !base.is_internal() {
            return Err("Solo un indirizzo interno (questo server, la rete privata, un servizio di compose): con un servizio esterno l'audio delle riunioni uscirebbe dal server, e l'app non può ancora chiedere il consenso degli utenti.".to_owned());
        }
        let model = trimmed(self.model.as_deref()).ok_or("Manca il nome del modello.")?;
        if model.len() > MAX_MODEL_BYTES || !model.bytes().all(|b| b.is_ascii_graphic()) {
            return Err(format!("Il nome del modello può avere al massimo {MAX_MODEL_BYTES} caratteri ASCII, senza spazi."));
        }
        // Lo stesso nome di un modello di questo server: `/health` non distinguerebbe i due.
        let whisper = model.strip_prefix(whisper::ID_PREFIX).is_some_and(|size| whisper::CATALOG.iter().any(|spec| spec.size == size));
        if whisper || model == MODEL_ID || model.starts_with(qamille_compute::llm_catalog::ID_PREFIX) {
            return Err(format!("Il nome «{model}» è riservato ai modelli di questo server."));
        }
        Ok((base, model))
    }

    fn transcriber(&self) -> Result<RemoteTranscriber, String> {
        let (base, model) = self.checked()?;
        Ok(RemoteTranscriber {
            url: base.endpoint("/audio/transcriptions"),
            host: base.host,
            model,
            key: self.api_key.as_deref().and_then(ApiKey::new),
            agent: service_agent(whisper::WINDOW_LIMIT),
            text_only: AtomicBool::new(false),
            last_error: Mutex::new(None),
        })
    }
}

/// Chi trascrive, dal pannello: cosa è salvato, cosa gira, e il cambio a caldo.
pub struct TranscriptionAdmin {
    holder: TranscriptionHolder,
    local: Arc<dyn SpeechBackend>,
    file: crate::settings::File,
    /// Un salvataggio alla volta.
    lock: Mutex<()>,
}

impl fmt::Debug for TranscriptionAdmin {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("TranscriptionAdmin").field("path", &self.file.path).finish_non_exhaustive()
    }
}

impl TranscriptionAdmin {
    /// Con le impostazioni salvate già applicate, senza prova: il servizio può non essere ancora partito.
    pub(crate) fn new(holder: TranscriptionHolder, local: Arc<dyn SpeechBackend>, file: crate::settings::File) -> TranscriptionAdmin {
        if let Some(settings) = Settings::load(&file) {
            match settings.transcriber() {
                Ok(remote) => {
                    tracing::info!(model = %remote.model, "servizio di trascrizione scelto dal pannello");
                    holder.replace(Some(Arc::new(remote)));
                }
                Err(_) => tracing::error!(file = SETTINGS_FILE, "impostazioni della trascrizione non valide: valgono i modelli di questo server"),
            }
        }
        TranscriptionAdmin { holder, local, file, lock: Mutex::new(()) }
    }

    /// Ciò che mostra `GET /admin/api/transcription`: della chiave solo le ultime quattro lettere.
    pub fn view(&self) -> serde_json::Value {
        let remote = self.holder.get();
        let saved = Settings::load(&self.file).filter(|_| remote.is_some());
        let key = saved.as_ref().and_then(|settings| settings.api_key.as_deref()).and_then(ApiKey::new);
        let builtin = self.local.active();
        let state = self.local.models().into_iter().find(|model| Some(&model.id) == builtin.as_ref()).map(|model| model.state);
        serde_json::json!({
            "provider": if saved.is_some() { PROVIDER_OPENAI } else { PROVIDER_BUILTIN },
            "base_url": saved.as_ref().and_then(|settings| trimmed(settings.base_url.as_deref())),
            "model": saved.as_ref().and_then(|settings| trimmed(settings.model.as_deref())),
            "api_key": key.map(|key| serde_json::json!({"hint": key_hint(&key)})),
            "active": {"model": remote.as_ref().map(|remote| remote.model.clone()).or_else(|| builtin.clone())},
            "builtin": {"model": builtin, "state": state},
            "last_error": remote
                .and_then(|remote| remote.last_error())
                .map(|(message, at)| serde_json::json!({"message": message, "at": at.to_rfc3339_opts(chrono::SecondsFormat::Secs, true)})),
        })
    }

    /// Prova il servizio, poi salva e applica: se la prova non riesce non cambia nulla.
    pub fn update(&self, input: ServiceSettingsInput) -> Result<serde_json::Value, String> {
        let _one_at_a_time = one_at_a_time(&self.lock)?;
        match input.provider.trim() {
            PROVIDER_BUILTIN => return self.back_to_builtin(),
            PROVIDER_OPENAI => {}
            _ => return Err(format!("Il provider è «{PROVIDER_BUILTIN}» o «{PROVIDER_OPENAI}».")),
        }
        let base_url = trimmed(input.base_url.as_deref());
        let api_key = if input.remove_api_key {
            None
        } else {
            // La chiave salvata vale solo per l'indirizzo per cui è stata scritta.
            trimmed(input.api_key.as_deref())
                .or_else(|| Settings::load(&self.file).filter(|saved| trimmed(saved.base_url.as_deref()) == base_url).and_then(|saved| saved.api_key))
        };
        let settings = Settings { base_url, model: trimmed(input.model.as_deref()), api_key };
        let remote = settings.transcriber()?;
        remote.probe().map_err(|error| match error {
            RemoteError::Unreachable => PROBE_UNREACHABLE.to_owned(),
            other => explain(&other),
        })?;
        let body = serde_json::to_vec_pretty(&settings).map_err(|_| "Le impostazioni non si possono salvare.".to_owned())?;
        self.file
            .save(&zeroize::Zeroizing::new(body), settings.api_key.is_some())
            .map_err(|_| "Il file delle impostazioni non si scrive nella cartella dei dati.".to_owned())?;
        tracing::info!(model = %remote.model, "servizio di trascrizione salvato dal pannello");
        self.holder.replace(Some(Arc::new(remote)));
        Ok(self.view())
    }

    /// Cancella il servizio salvato: trascrivono i modelli di questo server.
    pub fn reset(&self) -> Result<serde_json::Value, String> {
        let _one_at_a_time = one_at_a_time(&self.lock)?;
        self.back_to_builtin()
    }

    fn back_to_builtin(&self) -> Result<serde_json::Value, String> {
        match std::fs::remove_file(&self.file.path) {
            Ok(()) => {}
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => {}
            Err(_) => return Err("Il file delle impostazioni non si cancella.".to_owned()),
        }
        self.holder.replace(None);
        Ok(self.view())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn segment(start_ms: u64, end_ms: u64, text: &str) -> Segment {
        Segment { start_ms, end_ms, text: text.to_owned() }
    }

    #[test]
    fn segments_stay_inside_the_audio_and_a_bare_text_covers_it() {
        let rows = br#"{"text":"x","segments":[{"start":0.5,"end":1.25,"text":" ciao "},{"start":1.25,"end":30.0,"text":"a tutti"},{"start":2,"end":3,"text":"[BLANK_AUDIO]"},{"start":40,"end":41,"text":"fuori"}]}"#;
        assert_eq!(parse_answer(rows, 15_000).unwrap(), vec![segment(500, 1250, "ciao"), segment(1250, 15_000, "a tutti")]);
        assert_eq!(parse_answer(br#"{"text":" solo testo "}"#, 2000).unwrap(), vec![segment(0, 2000, "solo testo")]);
        assert_eq!(parse_answer(br#"{"text":"solo testo","segments":[]}"#, 2000).unwrap(), vec![segment(0, 2000, "solo testo")]);
        // Il silenzio non è un errore; una risposta d'altro genere sì.
        assert!(parse_answer(br#"{"text":""}"#, 1000).unwrap().is_empty());
        assert!(parse_answer(br#"{"segments":[]}"#, 1000).unwrap().is_empty());
        assert_eq!(parse_answer(br#"{"error":"no"}"#, 1000), Err(RemoteError::BadAnswer));
    }

    #[test]
    fn a_call_lasts_as_long_as_its_audio_deserves() {
        assert_eq!([1.0, 15.0, 40.0, 7200.0].map(|seconds| call_limit(seconds).as_secs()), [120, 120, 320, 600]);
    }

    #[test]
    fn only_an_internal_address_and_a_name_of_its_own() {
        let checked = |base_url: &str, model: &str| Settings { base_url: Some(base_url.to_owned()), model: Some(model.to_owned()), api_key: None }.checked();
        for model in ["whisper-1", "Systran/faster-whisper-medium", "base"] {
            assert!(checked("http://whisper:8000/v1", model).is_ok(), "{model}");
        }
        for external in ["https://api.openai.com/v1", "http://8.8.8.8/v1"] {
            assert!(checked(external, "whisper-1").unwrap_err().contains("indirizzo interno"), "{external}");
        }
        for model in ["whisper-base", MODEL_ID, "llm-medio", "due parole", "modèle", ""] {
            assert!(checked("http://127.0.0.1:1/v1", model).is_err(), "{model}");
        }
    }
}
