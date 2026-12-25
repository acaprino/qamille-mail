//! `/admin/api/transcription`: chi trascrive, scelto dal pannello (i modelli di questo server o un
//! servizio compatibile con OpenAI su un indirizzo interno). `/health` dichiara il modello in uso,
//! l'audio non esce verso un servizio esterno, un servizio che non risponde è una pausa. E ciò che
//! il server installa da sé all'avvio (`models_auto_install`).
mod support;

use std::sync::atomic::{AtomicBool, AtomicU16, AtomicUsize, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use axum::Router;
use axum::body::{Body, Bytes};
use axum::extract::{ConnectInfo, State};
use axum::http::{HeaderMap, Request, StatusCode, header};
use axum::response::{IntoResponse, Response};
use axum::routing::post;
use qamille_compute::speech::Segment;
use qamille_server::compute::speech::{SpeechBackend, TranscriptionInput};
use qamille_server::compute::{ComputeAuth, ComputeBackend, ComputeError, ComputeState, DIM, MODEL_ID, ModelStatus};
use serde_json::{Value, json};
use support::llm_env::{Fake, rebuild, ts_server};
use support::{ADMIN_KEY, TestResponse, TestServer, bearer, loopback, request, test_config, user_with_device};
use tower::ServiceExt;

const SERVICE_KEY: &str = "sk-trascrizione-del-servizio-4321";
const REMOTE_MODEL: &str = "Systran/faster-whisper-medium";

fn status(id: &str, kind: &str, state: &str) -> ModelStatus {
    ModelStatus {
        id: id.to_owned(),
        kind: kind.to_owned(),
        state: state.to_owned(),
        percent: None,
        done_bytes: 0,
        total_bytes: 0,
        error: None,
        loaded: false,
        dimensions: 0,
        quantization: String::new(),
    }
}

/// Modelli finti: ognuno manca finché un'installazione riesce; le prime `failures` non riescono.
struct Models {
    kind: &'static str,
    ids: Vec<&'static str>,
    ready: Mutex<Vec<String>>,
    failures: AtomicUsize,
    asked: Mutex<Vec<String>>,
}

impl Models {
    fn new(kind: &'static str, ids: &[&'static str], ready: &[&str], failures: usize) -> Arc<Models> {
        Arc::new(Models {
            kind,
            ids: ids.to_vec(),
            ready: Mutex::new(ready.iter().map(|id| (*id).to_owned()).collect()),
            failures: AtomicUsize::new(failures),
            asked: Mutex::new(Vec::new()),
        })
    }

    fn list(&self) -> Vec<ModelStatus> {
        let ready = self.ready.lock().unwrap();
        self.ids.iter().map(|id| status(id, self.kind, if ready.iter().any(|r| r == id) { "ready" } else { "missing" })).collect()
    }

    fn add(&self, id: &str) -> Result<ModelStatus, ComputeError> {
        self.asked.lock().unwrap().push(id.to_owned());
        if self.failures.try_update(Ordering::SeqCst, Ordering::SeqCst, |left| left.checked_sub(1)).is_ok() {
            return Err(ComputeError::Internal("no network".to_owned()));
        }
        self.ready.lock().unwrap().push(id.to_owned());
        Ok(status(id, self.kind, "ready"))
    }

    fn asked(&self) -> Vec<String> {
        self.asked.lock().unwrap().clone()
    }
}

impl SpeechBackend for Models {
    fn models(&self) -> Vec<ModelStatus> {
        self.list()
    }
    fn install(&self, id: &str) -> Result<ModelStatus, ComputeError> {
        self.add(id)
    }
    fn transcribe(&self, input: &TranscriptionInput, _: &AtomicBool) -> Result<Vec<Segment>, ComputeError> {
        Ok(vec![Segment { start_ms: 0, end_ms: 1000, text: format!("qui con {}", input.model) }])
    }
}

impl ComputeBackend for Models {
    fn chunk(&self, text: &str) -> Result<Vec<String>, ComputeError> {
        Ok(vec![text.to_owned()])
    }
    fn embed(&self, inputs: &[String]) -> Result<Vec<Vec<f32>>, ComputeError> {
        Ok(inputs.iter().map(|_| vec![0.0625; DIM]).collect())
    }
    fn embed_image(&self, _: &[u8]) -> Result<Vec<f32>, ComputeError> {
        Ok(vec![0.0625; DIM])
    }
    fn extract(&self, _: &str, _: &[u8]) -> Result<String, ComputeError> {
        Ok(String::new())
    }
    fn models(&self) -> Vec<ModelStatus> {
        self.list()
    }
    fn install(&self, id: &str) -> Result<ModelStatus, ComputeError> {
        self.add(id)
    }
}

fn whisper(ready: &[&str]) -> Arc<Models> {
    Models::new("speech", &["whisper-tiny", "whisper-base", "whisper-small"], ready, 0)
}

/// Un finto servizio di trascrizione: ciò che risponde e ciò che ha ricevuto.
struct Service {
    status: AtomicU16,
    /// Risponde 400 alle richieste che contengono questo testo.
    refuses: Mutex<Option<&'static str>>,
    answer: Mutex<Value>,
    seen: Mutex<Vec<(Option<String>, String)>>,
}

async fn transcriptions(State(service): State<Arc<Service>>, headers: HeaderMap, body: Bytes) -> Response {
    let authorization = headers.get(header::AUTHORIZATION).and_then(|v| v.to_str().ok()).map(str::to_owned);
    let body = String::from_utf8_lossy(&body).into_owned();
    let refused = service.refuses.lock().unwrap().is_some_and(|text| body.contains(text));
    service.seen.lock().unwrap().push((authorization, body));
    let status = StatusCode::from_u16(if refused { 400 } else { service.status.load(Ordering::SeqCst) }).unwrap();
    let answer = service.answer.lock().unwrap().to_string();
    (status, [(header::CONTENT_TYPE, "application/json")], answer).into_response()
}

/// Il servizio su `127.0.0.1` e il suo indirizzo di base.
async fn service() -> (Arc<Service>, String) {
    let answer = json!({"text": "buongiorno a tutti", "segments": [{"start": 0.25, "end": 0.75, "text": " buongiorno a tutti"}]});
    let state = Arc::new(Service { status: AtomicU16::new(200), refuses: Mutex::new(None), answer: Mutex::new(answer), seen: Mutex::new(Vec::new()) });
    let router = Router::new().route("/v1/audio/transcriptions", post(transcriptions)).with_state(Arc::clone(&state));
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.expect("porta del finto servizio");
    let port = listener.local_addr().unwrap().port();
    tokio::spawn(async move {
        let _ = axum::serve(listener, router).await;
    });
    (state, format!("http://127.0.0.1:{port}/v1"))
}

fn server(speech: Arc<Models>) -> TestServer {
    let ts = TestServer::new(test_config());
    let server = ts_server(&ts).with_compute(Arc::new(Fake(Duration::ZERO)), speech, 1);
    rebuild(server, ts)
}

async fn admin(ts: &TestServer, method: &str, body: Option<Value>) -> TestResponse {
    let key = bearer(ADMIN_KEY);
    request(ts.admin(), method, "/admin/api/transcription", body, loopback(), &[("authorization", key.as_str())]).await
}

fn settings(url: &str) -> Value {
    json!({"provider": "openai-compatible", "base_url": url, "model": REMOTE_MODEL, "api_key": SERVICE_KEY})
}

fn settings_file(ts: &TestServer) -> std::path::PathBuf {
    ts.dir.path().join("transcription-settings.json")
}

async fn health(ts: &TestServer, device_key: &str) -> Value {
    request(&ts.public, "GET", "/health", None, loopback(), &[("authorization", &bearer(device_key))]).await.body
}

/// Un secondo di audio (16 kHz, mono, 16 bit), poi un secondo blocco `data` che la quota non conta.
fn wav() -> Vec<u8> {
    let data = 32_000_u32;
    let mut out = b"RIFF".to_vec();
    out.extend_from_slice(&(36 + data).to_le_bytes());
    out.extend_from_slice(b"WAVEfmt \x10\0\0\0\x01\0\x01\0");
    out.extend_from_slice(&16_000_u32.to_le_bytes());
    out.extend_from_slice(&32_000_u32.to_le_bytes());
    out.extend_from_slice(b"\x02\0\x10\0data");
    out.extend_from_slice(&data.to_le_bytes());
    out.resize(44 + data as usize, 1);
    out.extend_from_slice(b"data\x08\0\0\0NASCOSTO");
    out
}

/// Come l'app: `verbose_json`, con il modello che `model` dice.
async fn transcribe(ts: &TestServer, device_key: &str, model: &str) -> TestResponse {
    let mut body = Vec::new();
    for (name, value) in [("model", model), ("language", "it"), ("response_format", "verbose_json")] {
        body.extend_from_slice(format!("--limite\r\nContent-Disposition: form-data; name=\"{name}\"\r\n\r\n{value}\r\n").as_bytes());
    }
    body.extend_from_slice(b"--limite\r\nContent-Disposition: form-data; name=\"file\"; filename=\"audio.wav\"\r\nContent-Type: audio/wav\r\n\r\n");
    body.extend_from_slice(&wav());
    body.extend_from_slice(b"\r\n--limite--\r\n");
    let mut request = Request::post("/v1/audio/transcriptions")
        .header(header::CONTENT_TYPE, "multipart/form-data; boundary=limite")
        .header(header::AUTHORIZATION, bearer(device_key))
        .body(Body::from(body))
        .unwrap();
    request.extensions_mut().insert(ConnectInfo(loopback()));
    let response = ts.public.clone().oneshot(request).await.unwrap();
    let (status, headers) = (response.status(), response.headers().clone());
    let bytes = axum::body::to_bytes(response.into_body(), usize::MAX).await.unwrap();
    let text = String::from_utf8_lossy(&bytes).into_owned();
    TestResponse { status, headers, body: serde_json::from_slice(&bytes).unwrap_or(Value::Null), text }
}

#[tokio::test]
async fn the_server_declares_the_largest_model_it_has_and_the_panel_needs_the_key() {
    let ts = server(whisper(&["whisper-tiny", "whisper-base"]));
    let login = user_with_device(&ts, "mario", "una password lunga").await;
    let none = request(ts.admin(), "GET", "/admin/api/transcription", None, loopback(), &[]).await;
    assert_eq!(none.status, 401, "{}", none.text);
    let public = request(&ts.public, "GET", "/admin/api/transcription", None, loopback(), &[("authorization", &bearer(ADMIN_KEY))]).await;
    assert_eq!(public.status, 404, "{}", public.text);
    let view = admin(&ts, "GET", None).await;
    assert_eq!(view.body, json!({
        "provider": "builtin",
        "base_url": null,
        "model": null,
        "api_key": null,
        "active": {"model": "whisper-base"},
        "builtin": {"model": "whisper-base", "state": "ready"},
        "last_error": null,
    }), "{}", view.text);
    let declared = health(&ts, &login.device_key).await;
    assert_eq!(declared["transcription"], json!({"model": "whisper-base"}), "{declared}");
    assert_eq!(declared["assistant"], json!({"model": null}), "{declared}");
    assert_eq!(declared["capabilities"]["transcriptions"], true, "{declared}");
    assert_eq!(transcribe(&ts, &login.device_key, "whisper-base").await.body["text"], "qui con whisper-base");

    // Senza modelli il server lo dice, invece di dichiararne uno.
    let empty = server(whisper(&[]));
    let login = user_with_device(&empty, "mario", "una password lunga").await;
    let declared = health(&empty, &login.device_key).await;
    assert_eq!(declared["transcription"], json!({"model": null}), "{declared}");
    assert_eq!(declared["capabilities"]["transcriptions"], false, "{declared}");
}

#[tokio::test]
async fn a_service_outside_or_that_does_not_transcribe_changes_nothing() {
    let ts = server(whisper(&["whisper-base"]));
    for address in ["https://api.openai.com/v1", "http://8.8.8.8:8080/v1"] {
        let refused = admin(&ts, "PUT", Some(settings(address))).await;
        assert_eq!(refused.status, 400, "{address}: {}", refused.text);
        let message = refused.body["error"]["message"].as_str().unwrap_or_default();
        assert!(message.contains("indirizzo interno") && message.contains("consenso"), "{message}");
    }
    let (service, url) = service().await;
    *service.answer.lock().unwrap() = json!({"data": []});
    let refused = admin(&ts, "PUT", Some(settings(&url))).await;
    assert_eq!(refused.status, 400, "{}", refused.text);
    assert!(refused.body["error"]["message"].as_str().unwrap_or_default().contains("trascrizione"), "{}", refused.text);
    service.status.store(404, Ordering::SeqCst);
    let missing = admin(&ts, "PUT", Some(settings(&url))).await;
    assert!(missing.body["error"]["message"].as_str().unwrap_or_default().contains("404"), "{}", missing.text);
    assert!(!missing.text.contains(SERVICE_KEY));
    assert!(!settings_file(&ts).exists());
    assert_eq!(admin(&ts, "GET", None).await.body["provider"], "builtin");
}

#[tokio::test]
async fn a_good_service_is_saved_declared_used_and_removed() {
    let ts = server(whisper(&["whisper-base"]));
    let login = user_with_device(&ts, "mario", "una password lunga").await;
    let (service, url) = service().await;
    let saved = admin(&ts, "PUT", Some(settings(&url))).await;
    assert_eq!(saved.status, 200, "{}", saved.text);
    assert_eq!(saved.body["model"], REMOTE_MODEL);
    assert_eq!(saved.body["active"], json!({"model": REMOTE_MODEL}));
    assert_eq!(saved.body["api_key"], json!({"hint": "…4321"}));
    assert!(!saved.text.contains(SERVICE_KEY), "{}", saved.text);
    assert!(!std::fs::read_to_string(settings_file(&ts)).unwrap().contains(SERVICE_KEY));
    // La prova: silenzio, con il modello e la chiave del servizio.
    let probe = service.seen.lock().unwrap()[0].clone();
    assert_eq!(probe.0.as_deref(), Some(bearer(SERVICE_KEY).as_str()));
    assert!(probe.1.contains(&format!("name=\"model\"\r\n\r\n{REMOTE_MODEL}\r\n")) && !probe.1.contains("name=\"language\""));

    // `/health` dichiara il suo modello, pronto; e ogni trascrizione va lì, anche di un'app che
    // chiede ancora un modello di questo server.
    let declared = health(&ts, &login.device_key).await;
    assert_eq!(declared["transcription"], json!({"model": REMOTE_MODEL}), "{declared}");
    assert!(declared["models"].as_array().unwrap().iter().any(|m| m["id"] == REMOTE_MODEL && m["kind"] == "speech" && m["state"] == "ready"), "{declared}");
    for model in [REMOTE_MODEL, "whisper-small"] {
        let answer = transcribe(&ts, &login.device_key, model).await;
        assert_eq!(answer.status, 200, "{}", answer.text);
        assert_eq!(answer.body["text"], "buongiorno a tutti");
        assert_eq!((answer.body["segments"][0]["start"].as_f64(), answer.body["segments"][0]["end"].as_f64()), (Some(0.25), Some(0.75)));
    }
    let last = service.seen.lock().unwrap().last().cloned().unwrap().1;
    assert!(last.contains(&format!("name=\"model\"\r\n\r\n{REMOTE_MODEL}\r\n")) && last.contains("name=\"language\"\r\n\r\nit\r\n"));
    assert!(!last.contains("NASCOSTO"), "solo l'audio che la quota conta");

    // Un salvataggio senza chiave tiene quella salvata; un riavvio riparte dal servizio.
    let mut again = settings(&url);
    again.as_object_mut().unwrap().remove("api_key");
    assert_eq!(admin(&ts, "PUT", Some(again)).await.body["api_key"], json!({"hint": "…4321"}));
    let restarted = ts_server(&ts).with_compute(Arc::new(Fake(Duration::ZERO)), whisper(&["whisper-base"]), 1);
    let ts = rebuild(restarted, ts);
    assert_eq!(health(&ts, &login.device_key).await["transcription"]["model"], REMOTE_MODEL);

    // Il servizio non risponde bene: una pausa per l'app, e il pannello dice che cosa e quando.
    service.status.store(500, Ordering::SeqCst);
    let paused = transcribe(&ts, &login.device_key, REMOTE_MODEL).await;
    assert_eq!((paused.status.as_u16(), paused.code()), (503, Some("model_missing")), "{}", paused.text);
    let failing = admin(&ts, "GET", None).await;
    assert!(failing.body["last_error"]["message"].as_str().is_some_and(|m| m.contains("500")), "{}", failing.text);
    service.status.store(200, Ordering::SeqCst);
    assert_eq!(transcribe(&ts, &login.device_key, REMOTE_MODEL).await.status, 200);
    assert!(admin(&ts, "GET", None).await.body["last_error"].is_null());

    // Tolto: tornano i modelli di questo server.
    let reset = admin(&ts, "DELETE", None).await;
    assert_eq!(reset.body["active"], json!({"model": "whisper-base"}), "{}", reset.text);
    assert!(!settings_file(&ts).exists());
    assert_eq!(transcribe(&ts, &login.device_key, "whisper-base").await.body["text"], "qui con whisper-base");
}

#[tokio::test]
async fn a_model_without_timestamps_is_asked_for_the_text_alone() {
    let ts = server(whisper(&[]));
    let login = user_with_device(&ts, "mario", "una password lunga").await;
    let (service, url) = service().await;
    // Come vLLM con Voxtral o Qwen3-ASR.
    *service.refuses.lock().unwrap() = Some("verbose_json");
    *service.answer.lock().unwrap() = json!({"text": "solo testo"});
    let saved = admin(&ts, "PUT", Some(settings(&url))).await;
    assert_eq!(saved.status, 200, "{}", saved.text);
    let answer = transcribe(&ts, &login.device_key, REMOTE_MODEL).await;
    assert_eq!((answer.status.as_u16(), answer.body["segments"][0]["end"].as_f64()), (200, Some(1.0)), "{}", answer.text);
    assert_eq!(answer.body["text"], "solo testo");
    // La prova l'ha già scoperto: nessuna richiesta persa.
    let formats: Vec<bool> = service.seen.lock().unwrap().iter().map(|(_, body)| body.contains("verbose_json")).collect();
    assert_eq!(formats, [true, false, false]);
}

#[tokio::test]
async fn a_refused_audio_is_told_apart_from_a_refusing_service() {
    let ts = server(whisper(&[]));
    let login = user_with_device(&ts, "mario", "una password lunga").await;
    let (service, url) = service().await;
    assert_eq!(admin(&ts, "PUT", Some(settings(&url))).await.status, 200);
    // La prova non dice la lingua: il servizio la accetta e rifiuta solo l'audio dell'app.
    *service.refuses.lock().unwrap() = Some("name=\"language\"");
    let refused = transcribe(&ts, &login.device_key, REMOTE_MODEL).await;
    assert_eq!((refused.status.as_u16(), refused.code()), (422, Some("document_unreadable")), "{}", refused.text);
    assert_eq!(refused.body["error"]["message"], qamille_server::transcription::REFUSED);
    service.status.store(400, Ordering::SeqCst);
    let paused = transcribe(&ts, &login.device_key, REMOTE_MODEL).await;
    assert_eq!((paused.status.as_u16(), paused.code()), (503, Some("model_missing")), "{}", paused.text);
}

fn wait_until(what: &str, done: impl Fn() -> bool) {
    let began = Instant::now();
    while !done() {
        assert!(began.elapsed() < Duration::from_secs(10), "{what}");
        std::thread::sleep(Duration::from_millis(10));
    }
}

#[test]
fn at_the_start_the_server_installs_what_it_lacks_and_tries_again() {
    let start = |search: &Arc<Models>, speech: &Arc<Models>| {
        ComputeState::new(search.clone(), ComputeAuth::fixed("0123456789abcdef0123456789abcdef"), "remote")
            .with_speech(speech.clone(), 1)
            .start_auto_install(vec![Duration::from_millis(20)]);
    };
    let search = Models::new("embedding", &[MODEL_ID], &[], 2);
    let speech = whisper(&[]);
    start(&search, &speech);
    wait_until("both are installed", || search.list()[0].state == "ready" && speech.active().is_some());
    assert_eq!(search.asked(), [MODEL_ID; 3], "two failures, then done");
    assert_eq!(speech.asked(), ["whisper-base"]);

    // Ciò che c'è già non si tocca: un modello di trascrizione qualunque basta.
    let search = Models::new("embedding", &[MODEL_ID], &[], 0);
    let speech = whisper(&["whisper-small"]);
    start(&search, &speech);
    wait_until("the search model is installed", || search.list()[0].state == "ready");
    std::thread::sleep(Duration::from_millis(100));
    assert!(speech.asked().is_empty());
}
