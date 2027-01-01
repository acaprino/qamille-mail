//! The embedding contract from the side of the app (E1 to E9 of
//! `docs/specs/2026-12-27-embedding-design.md`): any space, length and prompt takes the same path,
//! two spaces are never compared, and no failure of the service or of the disk loses a vector or
//! publishes half of one. No test names a model that the app would have to know.
//!
//! The vectors are written under `QAMILLE_DATA`, which is of the whole process: the tests take turns.
use qamille::{
    application::{
        AppError, AppResult, ServiceContext,
        compute::{self, ComputeGateway, codes},
        events::AppEvent,
        indexing::MailIndexService,
        indexing_ports::{IndexContent, IndexMedia, IndexPage, IndexSource},
        ports::*,
    },
    domain::{
        embedding::{Metric, VectorSpace},
        indexing::{FolderProgress, VERSION, VectorCoverage},
        retrieval::Coverage,
        search::ParsedQuery,
        storage::StorageLimit,
    },
    infrastructure::{
        compute_factory::ComputeFactory,
        fake_compute::{FakeCompute, Inferences, bag_of_words, profile},
        gateways::LocalSearch,
        http_compute::{Endpoint, FixedEndpoint, HttpCompute},
        meeting_repository::WorkspaceUiLock,
        rag,
        rag_segments::source_text,
        store_migration::{self, OpenedStore},
        vector_index::{self, Passage, Segment, VectorIndex},
    },
    model::*,
};
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use std::{
    io::{BufRead, BufReader, Read, Write},
    path::{Path, PathBuf},
    sync::{
        Arc, Mutex, MutexGuard, PoisonError,
        atomic::{AtomicBool, AtomicI64, Ordering},
    },
};

#[path = "support/quiet_context.rs"]
mod quiet_context;
#[path = "support/halfway.rs"]
mod halfway;
use halfway::Halfway;
use quiet_context::TestClock;

static TURN: Mutex<()> = Mutex::new(());

/// A workspace of the test and its services, connected to one embedding service at a time.
struct World {
    root: PathBuf,
    opened: OpenedStore,
    clock: Arc<TestClock>,
    context: Arc<ServiceContext>,
    search: Arc<LocalSearch>,
    indexer: MailIndexService,
    said: Arc<Said>,
    _turn: MutexGuard<'static, ()>,
}

/// What the person is told.
#[derive(Default)]
struct Said(Mutex<Vec<String>>);
impl EventSink for Said {
    fn emit(&self, event: AppEvent) {
        if let AppEvent::Notice { text } = event {
            self.0.lock().unwrap().push(text);
        }
    }
}

struct Password;
impl SecretStore for Password {
    fn get(&self, _: &str) -> AppResult<String> {
        Ok("saved".into())
    }
    fn set(&self, _: &str, _: &str) -> AppResult<()> {
        Ok(())
    }
}

/// A folder already read to the end, whose messages all carry the same picture.
struct Pictures;
impl IndexSource for Pictures {
    fn folders(&self, _: &Account) -> AppResult<Vec<FolderProgress>> {
        Ok(vec![FolderProgress { name: "INBOX".into(), role: "Inbox".into(), ..Default::default() }])
    }
    fn next(&self, _: &Account, folder: &FolderProgress, _: &AtomicBool) -> AppResult<IndexPage> {
        Ok(IndexPage { progress: FolderProgress { complete: true, ..folder.clone() }, email: None })
    }
    fn content(&self, _: &Account, email: &Email, _: &AtomicBool) -> AppResult<IndexContent> {
        Ok(with_picture(email))
    }
}

fn with_picture(email: &Email) -> IndexContent {
    let attachment_id = email.attachments.first().map_or(0, |file| file.id);
    IndexContent { email: email.clone(), media: vec![IndexMedia { attachment_id, mime: "image/png".into(), bytes: vec![1, 2, 3] }], warnings: vec![] }
}

type Services = (Arc<ServiceContext>, Arc<LocalSearch>, MailIndexService);

fn services(opened: &OpenedStore, clock: &Arc<TestClock>, said: &Arc<Said>, compute: Arc<dyn ComputeGateway>) -> Services {
    let mut context = Arc::into_inner(quiet_context::context_with(opened.repository.clone(), clock.clone())).unwrap();
    (context.compute, context.secrets) = (compute.clone(), Arc::new(Password));
    let context = Arc::new(context);
    let notices = ComputeFactory::with(opened.repository.clone(), Arc::new(Password));
    notices.set_notices(said.clone());
    let search = Arc::new(LocalSearch::with_notices(compute, notices.notices()));
    let indexer = MailIndexService::new(context.clone(), Arc::new(Pictures), search.clone());
    (context, search, indexer)
}

impl World {
    fn new(compute: Arc<dyn ComputeGateway>, accounts: &[u32], emails: Vec<Email>) -> World {
        let turn = TURN.lock().unwrap_or_else(PoisonError::into_inner);
        let root = std::env::temp_dir().join(format!("qamille-embedding-contract-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        std::fs::create_dir_all(&root).unwrap();
        // The tests of this file read it only while they hold the turn.
        unsafe { std::env::set_var("QAMILLE_DATA", &root) };
        let ui = WorkspaceUiLock::acquire(&root).unwrap();
        let opened = store_migration::open_workspace(&root, Some(&ui)).unwrap();
        let clock = Arc::new(TestClock(AtomicI64::new(1_800_000_000)));
        let said = Arc::<Said>::default();
        let (context, search, indexer) = services(&opened, &clock, &said, compute);
        let world = World { root, opened, clock, context, search, indexer, said, _turn: turn };
        world.change(|store| {
            store.accounts = accounts.iter().map(|id| account(*id)).collect();
            store.emails = emails.clone().into();
        });
        world
    }
    /// The person connects another server, or the same one at another address.
    fn connect(&mut self, compute: Arc<dyn ComputeGateway>) {
        (self.context, self.search, self.indexer) = services(&self.opened, &self.clock, &self.said, compute);
        self.a_minute_later();
    }
    fn a_minute_later(&self) {
        self.clock.0.fetch_add(61, Ordering::SeqCst);
    }
    fn change(&self, mut change: impl FnMut(&mut Store)) {
        self.opened.repository.transaction(&mut |store| { change(store); Ok(()) }).unwrap();
    }
    fn store(&self) -> Store {
        self.opened.repository.read().unwrap()
    }
    /// Indexes until there is nothing to do.
    fn run(&self) {
        for _ in 0..200 {
            if !self.indexer.step().unwrap() {
                return;
            }
        }
        panic!("the indexing never ends");
    }
    fn index(&self, content: &IndexContent) -> AppResult<Vec<String>> {
        let report = self.search.index_document(&self.store(), content, &AtomicBool::new(false))?;
        assert!(report.indexed);
        Ok(report.warnings)
    }
    fn vectors(&self, email: u64) -> Option<Segment> {
        let account = self.store().email(email).unwrap().account_id;
        VectorIndex::open(&self.root, account).unwrap()?.segment(email).unwrap()
    }
    fn coverage(&self, account: u32) -> VectorCoverage {
        vector_index::coverage(&self.root, account)
    }
    fn ask(&self, question: &str) -> Answer {
        let store = self.store();
        let query = ParsedQuery::parse(&store, question, 0).unwrap();
        let report = self.search.search_reported(&store, &query, 10).unwrap();
        Answer { hits: report.hits, coverage: report.coverage, missing: report.missing.map(|error| error.code) }
    }
    /// Messages whose words are indexed and whose vectors are still to make, with no attempt spent.
    fn words_only(&self) -> Vec<u64> {
        let store = self.store();
        assert!(store.emails.iter().all(|email| email.search_index.attempts == 0), "a pause is not a failure of the message");
        store.emails.iter().filter(|email| email.search_index.version == VERSION && email.search_index.semantic_pending).map(|email| email.id).collect()
    }
}
impl Drop for World {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.root);
    }
}

struct Answer {
    hits: Vec<SearchHit>,
    coverage: Coverage,
    missing: Option<&'static str>,
}
impl Answer {
    fn ids(&self) -> Vec<u64> {
        self.hits.iter().map(|hit| hit.email_id).collect()
    }
    /// The messages found by their vectors: the words alone give no score.
    fn by_meaning(&self) -> Vec<u64> {
        self.hits.iter().filter(|hit| hit.score != 0.0).map(|hit| hit.email_id).collect()
    }
}

fn account(id: u32) -> Account {
    let mut account = Account { id, email: format!("casella{id}@example.com"), kind: AccountKind::Sample, ..Default::default() };
    account.search_index.enabled = true;
    account
}

fn message(id: u64, account_id: u32, subject: &str, body: &str) -> Email {
    Email {
        id,
        account_id,
        folder: "Inbox".into(),
        subject: subject.into(),
        from_name: "Maria".into(),
        from_addr: "maria@example.com".into(),
        body: body.into(),
        remote_content_hash: format!("hash-{id}"),
        date: 1_700_000_000 + id as i64,
        ..Default::default()
    }
}

fn invoice_and_train(account: u32) -> Vec<Email> {
    let first = u64::from(account) * 10;
    vec![
        message(first + 1, account, "Fattura", "La fattura di ottobre è pagata con bonifico."),
        message(first + 2, account, "Treno", "Il treno regionale per Cefalù parte alle nove."),
    ]
}

fn space(id: &str, dimensions: usize) -> VectorSpace {
    VectorSpace { id: id.into(), dimensions, metric: Metric::Cosine }
}

fn fake(space: &str, dimensions: usize, images: bool) -> Arc<FakeCompute> {
    let fake = FakeCompute::default();
    *fake.embedding.lock().unwrap() = Some(profile(space, dimensions, images));
    Arc::new(fake)
}

// --- A service of the contract v2 over HTTP -----------------------------------------------------

/// Changes the answer to a request, to break the contract.
type Break = fn(&Value, &mut Value);

struct Service {
    space: &'static str,
    dimensions: usize,
    prompts: (&'static str, &'static str),
    /// The route whose answers are changed, and how.
    broken: Mutex<Option<(&'static str, Break)>>,
    /// The error that every request but `/health` gets: status, code, seconds to wait.
    refuses: Mutex<Option<(u16, &'static str, u64)>>,
    seen: Mutex<Vec<(String, Value)>>,
}

impl Service {
    fn start(space: &'static str, dimensions: usize, prompts: (&'static str, &'static str)) -> (Arc<Service>, Arc<dyn ComputeGateway>) {
        let service = Arc::new(Service { space, dimensions, prompts, broken: Mutex::default(), refuses: Mutex::default(), seen: Mutex::default() });
        let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let base_url = format!("http://{}", listener.local_addr().unwrap());
        let served = service.clone();
        std::thread::spawn(move || {
            for stream in listener.incoming().flatten() {
                let served = served.clone();
                std::thread::spawn(move || served.serve(stream));
            }
        });
        let endpoint = Endpoint { base_url: base_url.clone(), token: "token".into(), identity: base_url };
        (service, Arc::new(HttpCompute::new(Arc::new(FixedEndpoint(endpoint)))))
    }
    fn serve(&self, mut stream: std::net::TcpStream) {
        let mut reader = BufReader::new(stream.try_clone().unwrap());
        let (mut first, mut length) = (String::new(), 0);
        if reader.read_line(&mut first).is_err() {
            return;
        }
        loop {
            let mut line = String::new();
            if reader.read_line(&mut line).is_err() || line.trim().is_empty() {
                break;
            }
            if let Some(value) = line.to_ascii_lowercase().strip_prefix("content-length:") {
                length = value.trim().parse().unwrap_or(0);
            }
        }
        let mut body = vec![0; length];
        let _ = reader.read_exact(&mut body);
        let path = first.split_whitespace().nth(1).unwrap_or("").to_owned();
        let body = serde_json::from_slice(&body).unwrap_or(Value::Null);
        let (status, answer) = self.answer(&path, &body);
        self.seen.lock().unwrap().push((path, body));
        let answer = answer.to_string();
        let _ = write!(stream, "HTTP/1.1 {status} X\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{answer}", answer.len());
    }
    fn answer(&self, path: &str, body: &Value) -> (u16, Value) {
        let failure = |code: &str, wait: u64| json!({"error": {"code": code, "message": "Refused by the test", "retry_after_s": wait}});
        let refused = *self.refuses.lock().unwrap();
        let mut answer = match (path, refused) {
            ("/health", _) => json!({
                "status": "ok", "version": "test",
                "models": [{"id": "any-model", "state": "ready", "percent": 100}],
                "embedding_profile": {
                    "version": 2, "space_id": self.space, "profile_id": "profile-of-the-test", "model": "any-model", "state": "ready",
                    "dimensions": self.dimensions, "encoding": "float32", "metric": "cosine", "normalization": "l2",
                    "inputs": ["text", "image"], "roles": ["query", "document"], "chunker_id": "sentences", "limits": {"batch": 16, "input_bytes": 32768},
                },
            }),
            (_, Some((status, code, wait))) => return (status, failure(code, wait)),
            ("/qamille/v2/chunks", _) => {
                let fake = FakeCompute::default();
                let ranges = fake.chunk_text(&fake.profile(), body["text"].as_str().unwrap()).unwrap();
                let ranges: Vec<_> = ranges.iter().map(|range| [range.start, range.end]).collect();
                json!({"profile_id": "profile-of-the-test", "chunker_id": "sentences", "ranges": ranges})
            }
            ("/qamille/v2/embeddings", _) => {
                let prompt = if body["role"] == "query" { self.prompts.0 } else { self.prompts.1 };
                let vector = |item: &Value| bag_of_words(&format!("{prompt} {}", item["text"].as_str().unwrap()), self.dimensions);
                let data: Vec<_> = body["items"].as_array().unwrap().iter().map(|item| json!({"index": item["index"], "embedding": vector(item)})).collect();
                json!({"profile_id": "profile-of-the-test", "space_id": self.space, "data": data})
            }
            ("/qamille/v2/embeddings/image", _) => return (422, failure("document_unreadable", 0)),
            _ => return (404, failure("not_found", 0)),
        };
        if let Some((_, change)) = self.broken.lock().unwrap().filter(|(route, _)| *route == path) {
            change(body, &mut answer);
        }
        (200, answer)
    }
    /// The bodies sent to `path`.
    fn sent(&self, path: &str) -> Vec<Value> {
        self.seen.lock().unwrap().iter().filter(|(seen, _)| seen == path).map(|(_, body)| body.clone()).collect()
    }
}

// --- E1 -------------------------------------------------------------------------------------------

#[test]
fn e1_any_name_length_and_prompt_takes_the_same_path() {
    for (id, dimensions, prompts) in [("acme/alpha#1", 256, ("", "")), ("a-space-nobody-heard-of", 768, ("domanda aperta su", "brano archiviato da"))] {
        let (service, compute) = Service::start(id, dimensions, prompts);
        let world = World::new(compute, &[1], invoice_and_train(1));
        world.run();
        assert_eq!(world.words_only(), [0u64; 0]);
        for email in &world.store().emails.iter().cloned().collect::<Vec<_>>() {
            let segment = world.vectors(email.id).unwrap();
            assert_eq!(segment.space, space(id, dimensions));
            assert!(segment.passages.iter().all(|passage| passage.vector.len() == dimensions));
            assert_eq!(segment.content_hash, email.remote_content_hash);
        }
        let answer = world.ask("bonifico ottobre");
        assert_eq!((answer.by_meaning().first(), answer.missing), (Some(&11), None), "{id}");
        assert!(answer.hits[0].passage.contains("bonifico"), "the passage is quoted from the message: {:?}", answer.hits[0].passage);

        // The service prepares the texts its own way: the app sends the role, the title and the words.
        let sent = service.sent("/qamille/v2/embeddings");
        let (questions, documents): (Vec<_>, Vec<_>) = sent.iter().partition(|body| body["role"] == "query");
        assert_eq!(questions.iter().map(|body| body["items"].clone()).collect::<Vec<_>>(), [json!([{"index": 0, "text": "bonifico ottobre", "title": ""}])]);
        let sources: Vec<String> = world.store().emails.iter().map(source_text).collect();
        for body in documents {
            assert_eq!((&body["role"], &body["profile_id"]), (&json!("document"), &json!("profile-of-the-test")));
            for item in body["items"].as_array().unwrap() {
                assert!(["Fattura", "Treno"].contains(&item["title"].as_str().unwrap()));
                assert!(sources.iter().any(|source| source.contains(item["text"].as_str().unwrap())), "{item}");
            }
        }
        assert!(service.sent("/v1/embeddings").is_empty());
    }
}

#[test]
fn e1_the_name_and_the_state_of_the_model_are_not_part_of_the_contract() {
    let cases: [(&str, Break, bool); 4] = [
        ("no model at all", |_, answer| {
            answer["models"] = json!([]);
            let profile = answer["embedding_profile"].as_object_mut().unwrap();
            profile.remove("model");
            profile.remove("state");
        }, true),
        ("a model that is not listed", |_, answer| answer["models"] = json!([]), true),
        ("a model that is not listed and is not there yet", |_, answer| {
            answer["models"] = json!([]);
            answer["embedding_profile"]["state"] = json!("downloading");
        }, false),
        ("no profile", |_, answer| answer["embedding_profile"] = Value::Null, false),
    ];
    for (case, change, embeds) in cases {
        let (service, compute) = Service::start("a-space", 256, ("", ""));
        *service.broken.lock().unwrap() = Some(("/health", change));
        let world = World::new(compute, &[1], invoice_and_train(1));
        world.run();
        assert_eq!(world.words_only().is_empty(), embeds, "{case}");
        assert_eq!(world.ask("bonifico ottobre").by_meaning().contains(&11), embeds, "{case}");
        assert_eq!(world.search.install_status().installed, embeds, "{case}");
        let row = world.indexer.status().unwrap().remove(0);
        assert_eq!(row.words_present, Some(2), "{case}");
        assert_eq!(row.semantic_present, Some(if embeds { 2 } else { 0 }), "{case}");
        assert_eq!(*world.said.0.lock().unwrap(), [""; 0], "{case}");
    }
}

#[test]
fn search_settings_count_saved_words_while_the_server_is_unavailable_and_after_it_returns() {
    let service = fake("texts", 256, false);
    *service.fail.lock().unwrap() = Some((codes::UNREACHABLE, "offline".into()));
    let world = World::new(service.clone(), &[1], invoice_and_train(1));
    world.run();
    let status = || world.indexer.status().unwrap().remove(0);
    let row = status();
    assert_eq!(world.search.install_status().reason, Some(codes::UNREACHABLE));
    assert_eq!((row.total, row.indexed_present), (Some(2), 0));
    assert_eq!((row.words_present, row.semantic_present), (Some(2), Some(0)));

    *service.fail.lock().unwrap() = None;
    world.a_minute_later();
    world.run();
    let row = status();
    assert_eq!((row.words_present, row.semantic_present), (Some(2), Some(2)));
    assert_eq!(row.indexed_present, 2);
    *service.fail.lock().unwrap() = Some((codes::UNAUTHORIZED, "private response".into()));
    let model = world.search.install_status();
    assert_eq!((model.installed, model.reason, model.error), (false, Some(codes::UNAUTHORIZED), None));
    let row = status();
    assert_eq!((row.words_present, row.semantic_present), (Some(2), Some(2)));
}

#[test]
fn a_partial_message_may_have_words_or_have_been_skipped_entirely() {
    let (service, compute) = Service::start("a-space", 256, ("", ""));
    *service.broken.lock().unwrap() = Some(("/health", |_, answer| {
        // A v1 server lists the model under embedding, before embedding_profile existed.
        answer["embedding_profile"] = Value::Null;
        answer["embedding"] = json!({"model": "any-model", "dimensions": 256});
        answer["models"][0]["state"] = json!("missing");
        answer["models"][0]["error"] = json!("HTTP status 503");
    }));
    let mail = invoice_and_train(1);
    let world = World::new(compute, &[1], mail.clone());
    let model = world.search.install_status();
    assert_eq!((model.reason, model.error.as_deref()), (Some(codes::MODEL_MISSING), Some("HTTP status 503")));
    world.search.index_lexical(&world.store(), &with_picture(&mail[0]), &AtomicBool::new(false)).unwrap();
    world.change(|store| {
        for id in [11, 12] {
            let email = store.emails.by_id_mut(id).unwrap();
            email.search_index.version = VERSION;
            email.search_index.content_hash = email.remote_content_hash.clone();
            email.search_index.partial = true;
            email.search_index.semantic_pending = id == 11;
        }
    });
    let row = world.indexer.status().unwrap().remove(0);
    assert_eq!((row.progress.partial, row.indexed_present), (2, 0));
    assert_eq!((row.words_present, row.semantic_present), (Some(1), Some(0)));
}

// --- E2 -------------------------------------------------------------------------------------------

#[test]
fn e2_the_space_decides_not_the_length_nor_the_address() {
    let first = fake("a-model@256", 256, true);
    let mut world = World::new(first.clone(), &[1], invoice_and_train(1));
    world.run();
    assert_eq!(world.ask("bonifico ottobre").by_meaning(), [11]);

    // The same length and the same name, with other prompts.
    *first.embedding.lock().unwrap() = Some(profile("a-model@256+other-prompts", 256, true));
    let before = first.inferences();
    let answer = world.ask("bonifico ottobre");
    assert_eq!((answer.by_meaning(), answer.ids(), answer.missing), (vec![], vec![11], Some(codes::MODEL_MISMATCH)));
    world.change(|store| store.emails.push(message(13, 1, "Sedie", "Le sedie nuove arrivano lunedì.")));
    world.a_minute_later();
    assert!(world.indexer.step().unwrap());
    assert_eq!(world.store().accounts[0].search_index.state, "model_mismatch");
    assert_eq!(first.inferences(), before, "nothing is asked for a comparison that cannot be made");
    assert_eq!(world.coverage(1), VectorCoverage { ready: 2, ..Default::default() }, "the vectors stay");

    // Another address with the space of before.
    let moved = Arc::new(FakeCompute { identity: Some("https://another.example".into()), ..Default::default() });
    *moved.embedding.lock().unwrap() = Some(profile("a-model@256", 256, true));
    world.connect(moved.clone());
    world.run();
    assert_eq!(world.ask("bonifico ottobre").by_meaning(), [11]);
    let passages = world.vectors(13).unwrap().passages.len();
    assert_eq!(moved.inferences().documents, passages, "only the new message is embedded");
}

// --- E3 -------------------------------------------------------------------------------------------

#[test]
fn e3_a_text_only_service_works_at_once_and_only_the_pictures_are_made_later() {
    let service = fake("texts", 256, false);
    let mut email = message(11, 1, "Fattura", "La fattura di ottobre è pagata con bonifico.");
    email.attachments = vec![Attachment { id: 9_001, name: "cantiere.png".into(), mime: "image/png".into(), size: 3, ..Default::default() }];
    (email.uid, email.remote_uid_validity, email.remote_folder) = (Some(1), Some(7), Some("INBOX".into()));
    let world = World::new(service.clone(), &[1], vec![email]);
    world.change(|store| {
        store.accounts[0].kind = AccountKind::Gmail;
        store.accounts[0].search_index.inventory_attempted = true;
    });
    world.run();
    assert_eq!(world.words_only(), [0u64; 0], "the text is done");
    assert_eq!(world.ask("bonifico ottobre").by_meaning(), [11]);
    assert_eq!(world.coverage(1), VectorCoverage { ready: 1, images_waiting: 1, ..Default::default() });
    let texts = service.inferences();
    assert_eq!(texts.images, 0);
    world.run();
    assert_eq!(service.inferences(), texts, "a service without images is not asked again");

    // The same space, now with images.
    *service.embedding.lock().unwrap() = Some(profile("texts", 256, true));
    world.run();
    let all = service.inferences();
    assert_eq!((all.documents, all.segmentations, all.images), (texts.documents, texts.segmentations, 1), "only the missing part");
    assert_eq!(world.coverage(1), VectorCoverage { ready: 1, ..Default::default() });
    let answer = world.ask("image picture photo");
    assert_eq!(answer.hits[0].attachment.as_ref().map(|file| file.name.as_str()), Some("cantiere.png"));
    world.run();
    assert_eq!(service.inferences().images, 1);
}

// --- E4 -------------------------------------------------------------------------------------------

/// A message of several requests for vectors.
fn long_message(id: u64) -> Email {
    let body: String = (1..=40).map(|n| format!("Il punto {n} del capitolato riguarda la voce {n}.\n")).collect();
    message(id, 1, "Capitolato", &body)
}

#[test]
fn e4_a_change_between_two_requests_never_mixes_two_spaces() {
    let service = fake("before", 256, true);
    let halfway = Halfway::new(service.clone());
    let change = |service: &FakeCompute| *service.embedding.lock().unwrap() = Some(profile("after", 256, true));

    // The first message of the account: it starts again, whole, with the new service.
    halfway.at(1, change);
    let world = World::new(halfway.clone(), &[1], vec![long_message(11)]);
    world.run();
    let segment = world.vectors(11).unwrap();
    assert_eq!(segment.space, space("after", 256));
    assert!(segment.passages.len() > 40);
    assert_eq!(service.inferences().documents, 16 + segment.passages.len(), "one request lost, none of its vectors kept");
    assert_eq!(world.words_only(), [0u64; 0]);

    // With vectors already there, the work of the new message stops and nothing of it is written.
    halfway.at(1, |service: &FakeCompute| *service.embedding.lock().unwrap() = Some(profile("later still", 256, true)));
    world.change(|store| store.emails.push(long_message(12)));
    assert!(world.indexer.step().unwrap());
    assert_eq!(world.store().accounts[0].search_index.state, "model_mismatch");
    assert_eq!(world.vectors(12), None);
    assert_eq!(world.vectors(11), Some(segment));
    assert_eq!(world.words_only(), [0u64; 0]);

    // The service changes while it is asked: the answer is of the words alone.
    change(&service);
    halfway.at(0, |service: &FakeCompute| *service.embedding.lock().unwrap() = Some(profile("later still", 256, true)));
    let answer = world.ask("capitolato voce");
    assert_eq!((answer.by_meaning(), answer.missing), (vec![], Some(codes::MODEL_MISMATCH)));
    assert!(answer.ids().contains(&11));
    change(&service);
    assert_eq!(world.ask("capitolato voce").by_meaning(), [11]);
}

// --- E5 -------------------------------------------------------------------------------------------

#[test]
fn e5_an_answer_against_the_contract_writes_nothing_and_costs_the_message_nothing() {
    let vectors = "/qamille/v2/embeddings";
    let cases: [(&str, &str, Break); 8] = [
        ("the same index twice", vectors, |_, answer| answer["data"][1]["index"] = json!(0)),
        ("one vector less", vectors, |_, answer| drop(answer["data"].as_array_mut().unwrap().pop())),
        ("another length", vectors, |_, answer| drop(answer["data"][0]["embedding"].as_array_mut().unwrap().pop())),
        ("a value that is not a number", vectors, |_, answer| answer["data"][0]["embedding"][0] = Value::Null),
        ("a vector that is not of length one", vectors, |_, answer| answer["data"][0]["embedding"][0] = json!(7.0)),
        ("another space", vectors, |_, answer| answer["space_id"] = json!("somewhere-else")),
        ("a passage that cuts a character", "/qamille/v2/chunks", |body, answer| {
            answer["ranges"] = json!([[0, body["text"].as_str().unwrap().find('è').unwrap() + 1]]);
        }),
        ("a passage outside its text", "/qamille/v2/chunks", |body, answer| {
            answer["ranges"] = json!([[0, body["text"].as_str().unwrap().len() + 1]]);
        }),
    ];
    for (case, path, change) in cases {
        let (service, compute) = Service::start("a-space", 256, ("", ""));
        *service.broken.lock().unwrap() = Some((path, change));
        let world = World::new(compute, &[1], vec![message(11, 1, "Fattura", "La fattura di ottobre è pagata con bonifico.")]);
        world.run();
        assert_eq!(world.words_only(), [11], "{case}: the words are in, the vectors wait");
        assert_eq!(world.vectors(11), None, "{case}");
        assert_eq!(world.store().emails[0].search_index.notice.as_deref().map(|notice| notice.starts_with(compute::INVALID_ANSWER_MESSAGE)), Some(true), "{case}");
        assert_eq!(world.ask("bonifico").ids(), [11], "{case}");
        let asked = service.sent(path).len();
        world.run();
        assert_eq!(service.sent(path).len(), asked, "{case}: not asked again at once");

        // The service is repaired: the next look makes the vectors.
        *service.broken.lock().unwrap() = None;
        world.a_minute_later();
        world.run();
        assert_eq!(world.words_only(), [0u64; 0], "{case}");
        assert_eq!(world.ask("bonifico ottobre").by_meaning(), [11], "{case}");
    }
}

#[test]
fn e5_a_busy_service_is_a_wait_and_an_unreadable_picture_costs_only_itself() {
    let (service, compute) = Service::start("a-space", 256, ("", ""));
    *service.refuses.lock().unwrap() = Some((429, "rate_limited", 60));
    let mut email = message(11, 1, "Fattura", "La fattura di ottobre è pagata con bonifico.");
    email.attachments = vec![Attachment { id: 9_001, name: "rotta.png".into(), ..Default::default() }];
    let world = World::new(compute, &[1], vec![email.clone()]);
    world.run();
    let waiting = world.store().emails[0].search_index.clone();
    assert_eq!((waiting.version, waiting.attempts, waiting.retry_at > 0), (0, 0, true), "{waiting:?}");
    assert_eq!(world.vectors(11), None);
    *service.refuses.lock().unwrap() = None;
    world.a_minute_later();
    world.run();
    assert_eq!(world.ask("bonifico ottobre").by_meaning(), [11]);

    email.remote_content_hash = "with a picture".into();
    world.change(|store| store.emails[0].remote_content_hash = "with a picture".into());
    let warnings = world.index(&with_picture(&email)).unwrap();
    assert_eq!(warnings.len(), 1, "{warnings:?}");
    let segment = world.vectors(11).unwrap();
    assert!(segment.missing_images == 0 && segment.passages.iter().all(|passage| passage.attachment_id == 0), "the picture is set aside, not waited for");
}

#[test]
fn a_profile_that_cannot_be_used_is_not_a_reason_to_ask_with_the_older_contract() {
    let (service, compute) = Service::start("a-space", 256, ("", ""));
    *service.broken.lock().unwrap() = Some(("/health", |_, answer| {
        answer["embedding_profile"]["version"] = json!(3);
        answer["embedding"] = json!({"model": "any-model", "dimensions": 256});
    }));
    let world = World::new(compute, &[1], invoice_and_train(1));
    world.run();
    assert_eq!(world.words_only(), [11, 12]);
    let model = world.search.install_status();
    assert_eq!((model.installed, model.reason), (false, Some(codes::INVALID_ANSWER)));
    assert_eq!(world.ask("bonifico").ids(), [11]);
    world.a_minute_later();
    world.run();
    assert_eq!(*world.said.0.lock().unwrap(), [format!("{}: unknown version", compute::INVALID_ANSWER_MESSAGE)], "said once");
    let paths: Vec<String> = service.seen.lock().unwrap().iter().map(|(path, _)| path.clone()).collect();
    assert!(paths.iter().all(|path| path == "/health"), "{paths:?}");
}

// --- E6 -------------------------------------------------------------------------------------------

/// The bytes of a file of vectors of an older version, one record for each passage of `email`.
fn old_file(format: &str, model: &str, dimensions: usize, email: &Email) -> Vec<u8> {
    let source = source_text(email);
    let fake = FakeCompute::default();
    let passages = fake.chunk_text(&fake.profile(), &source).unwrap();
    let mut bytes = format.as_bytes().to_vec();
    bytes.extend((dimensions as u32).to_le_bytes());
    bytes.extend((passages.len() as u64).to_le_bytes());
    if format == "SLRAG05" {
        let mut names = [0u8; 64];
        names[..model.len()].copy_from_slice(model.as_bytes());
        names[48..53].copy_from_slice(b"q4f16");
        bytes.extend(names);
    }
    for passage in passages {
        if format != "SLRAG03" {
            bytes.extend(email.account_id.to_le_bytes());
        }
        for number in [email.id, 0, 0] {
            bytes.extend(number.to_le_bytes());
        }
        let text = &source[passage.clone()];
        if format == "SLRAG03" {
            bytes.extend((text.len() as u32).to_le_bytes());
            bytes.extend(text.as_bytes());
        } else {
            bytes.extend((passage.start as u32).to_le_bytes());
            bytes.extend((passage.end as u32).to_le_bytes());
            bytes.extend(Sha256::digest(source.as_bytes()));
        }
        bag_of_words(text, dimensions).iter().for_each(|value| bytes.extend(value.to_le_bytes()));
    }
    bytes
}

/// A message that an older version had indexed.
fn indexed(mut email: Email) -> Email {
    email.search_index.version = VERSION;
    email.search_index.content_hash = email.remote_content_hash.clone();
    email
}

const OLD_MODEL: &str = "embeddinggemma-2";

fn write_old(root: &Path, id: u64, bytes: &[u8]) {
    let folder = root.join("search-index").join("1");
    std::fs::create_dir_all(&folder).unwrap();
    std::fs::write(folder.join(format!("{id}.bin")), bytes).unwrap();
}

fn old_files(root: &Path) -> Vec<String> {
    let mut names: Vec<String> = std::fs::read_dir(root.join("search-index").join("1")).unwrap().map(|file| file.unwrap().file_name().to_string_lossy().into_owned()).collect();
    names.sort();
    names
}

#[test]
fn e6_the_vectors_of_every_older_format_are_moved_and_the_others_are_explained() {
    let emails: Vec<Email> = [
        (1, "Fattura", "La fattura di ottobre è pagata con bonifico."),
        (2, "Treno", "Il treno regionale per Cefalù parte alle nove."),
        (3, "Riunione", "La riunione con il fornitore è spostata a giovedì."),
        (4, "Sedie", "Le sedie nuove arrivano lunedì mattina."),
        (5, "Preventivo", "Il preventivo del falegname arriva domani."),
        (6, "Collaudo", "Il collaudo della caldaia finisce presto."),
    ]
    .into_iter()
    .map(|(id, subject, body)| indexed(message(id, 1, subject, body)))
    .collect();
    let service = fake("embeddinggemma-2@256", 256, true);
    let world = World::new(service.clone(), &[1], emails.clone());
    write_old(&world.root, 1, &old_file("SLRAG05", OLD_MODEL, 256, &emails[0]));
    write_old(&world.root, 2, &old_file("SLRAG04", "", 256, &emails[1]));
    let whole = old_file("SLRAG05", OLD_MODEL, 256, &emails[2]);
    write_old(&world.root, 3, &whole[..whole.len() - 1]);
    // A length that no version without the name of the model wrote.
    write_old(&world.root, 4, &old_file("SLRAG04", "", 768, &emails[3]));
    write_old(&world.root, 6, b"SLRAG99 and then something else");
    // The oldest, one for every message: the newer vectors of the first message win.
    let mut oldest = old_file("SLRAG03", "", 256, &emails[4]);
    let first = old_file("SLRAG03", "", 256, &message(1, 1, "", "Altro."));
    let count = |file: &[u8]| u64::from_le_bytes(file[11..19].try_into().unwrap());
    let all = count(&oldest) + count(&first);
    oldest[11..19].copy_from_slice(&all.to_le_bytes());
    oldest.extend(&first[19..]);
    std::fs::write(world.root.join("rag_index.bin"), &oldest).unwrap();

    // Before they are moved, and without any service.
    *service.fail.lock().unwrap() = Some((codes::UNREACHABLE, "No network".into()));
    world.run();
    *service.fail.lock().unwrap() = None;
    assert_eq!(service.inferences(), Default::default(), "nothing is embedded again");
    assert_eq!(old_files(&world.root), ["3.unreadable", "4.unreadable", "6.unreadable"], "what cannot be used is kept beside");
    assert_eq!(std::fs::read(world.root.join("search-index/1/3.unreadable")).unwrap(), whole[..whole.len() - 1]);
    assert!(!world.root.join("rag_index.bin").exists());
    assert_eq!(world.coverage(1), VectorCoverage { ready: 3, unreadable: true, ..Default::default() });
    assert_eq!(vector_index::confirmed_spaces(&world.root).unwrap(), [space("embeddinggemma-2@256", 256)]);

    // They answer as they did, and say what is missing.
    for (question, id, quoted) in [("bonifico ottobre", 1, true), ("treno Cefalù", 2, true), ("preventivo falegname", 5, false)] {
        let answer = world.ask(question);
        assert_eq!((answer.by_meaning(), answer.missing), (vec![id], Some(compute::INDEX_UNREADABLE)), "{question}");
        assert_eq!(!answer.hits[0].passage.is_empty(), quoted, "{question}");
    }
    let answer = world.ask("fornitore giovedì");
    assert_eq!((answer.ids().contains(&3), answer.by_meaning().contains(&3)), (true, false), "its words still find it");

    // «Reindex» makes only the ones that are missing.
    let before = service.inferences().documents;
    world.indexer.reindex_vectors().unwrap();
    world.run();
    let made: usize = [3, 4, 6].iter().map(|id| world.vectors(*id).unwrap().passages.len()).sum();
    assert_eq!(service.inferences().documents - before, made);
    assert_eq!(world.coverage(1), VectorCoverage { ready: 6, ..Default::default() });
    assert_eq!(old_files(&world.root), [""; 0]);
    assert_eq!(world.ask("fornitore giovedì").missing, None);
}

#[test]
fn e6_older_vectors_of_another_model_stay_until_the_person_decides() {
    let email = indexed(message(1, 1, "Fattura", "La fattura di ottobre è pagata con bonifico."));
    let service = fake("of-today", 768, true);
    let world = World::new(service.clone(), &[1], vec![email.clone()]);
    write_old(&world.root, 1, &old_file("SLRAG05", OLD_MODEL, 256, &email));
    world.run();
    assert_eq!(world.store().accounts[0].search_index.state, "model_mismatch");
    let answer = world.ask("bonifico ottobre");
    assert_eq!((answer.ids(), answer.by_meaning(), answer.missing), (vec![1], vec![], Some(codes::MODEL_MISMATCH)));
    assert_eq!((service.inferences(), world.coverage(1).ready), (Default::default(), 1));
    world.indexer.reindex_vectors().unwrap();
    assert_eq!(world.coverage(1), VectorCoverage { other_space: 1, ..Default::default() }, "until the new ones are there");
    world.run();
    assert_eq!(world.vectors(1).unwrap().space, space("of-today", 768));
    assert_eq!(world.ask("bonifico ottobre").by_meaning(), [1]);
}

// --- E7 -------------------------------------------------------------------------------------------

#[test]
fn e7_an_interruption_at_any_point_repeats_no_work_and_loses_none() {
    let service = fake("a-space", 256, true);
    let halfway = Halfway::new(service.clone());
    let world = World::new(halfway.clone(), &[1], vec![long_message(11)]);
    let content = |world: &World, id: u64| IndexContent { email: world.store().email(id).unwrap().clone(), media: vec![], warnings: vec![] };

    // Stopped between two requests: nothing is written.
    let cancel = Arc::new(AtomicBool::new(false));
    let stop = cancel.clone();
    halfway.at(1, move |_: &FakeCompute| stop.store(true, Ordering::SeqCst));
    let error = world.search.index_document(&world.store(), &content(&world, 11), &cancel).map(|_| ()).unwrap_err();
    assert_eq!(error.code, "index_paused");
    assert_eq!(world.vectors(11), None);
    assert_eq!(world.ask("capitolato").by_meaning(), [0u64; 0]);

    // Stopped after the vectors, before the words: only the words are written.
    world.run();
    let (segment, work) = (world.vectors(11).unwrap(), service.inferences());
    std::fs::remove_file(world.root.join("search-lexical").join("1.sqlite")).unwrap();
    world.change(|store| store.emails[0].search_index = Default::default());
    world.a_minute_later();
    world.run();
    assert_eq!(service.inferences(), work);
    assert_eq!(world.vectors(11), Some(segment.clone()));
    assert_eq!(world.ask("capitolato voce").by_meaning(), [11]);

    // The same text under another identity of the content: its vectors are used again.
    world.change(|store| {
        store.emails[0].body.push_str("Una voce in più.\n");
        store.emails[0].remote_content_hash = "longer".into();
    });
    world.run();
    let longer = world.vectors(11).unwrap();
    assert_eq!((longer.passages.len(), longer.content_hash.as_str()), (segment.passages.len() + 1, "longer"));
    assert_eq!(service.inferences().documents - work.documents, 1, "only the new passage is embedded");

    // Stopped after the old vectors were moved, before their file went away.
    let old = indexed(message(12, 1, "Fattura", "La fattura di ottobre è pagata con bonifico."));
    world.change(|store| store.emails.push(old.clone()));
    let bytes = old_file("SLRAG05", "a-space", 256, &old);
    write_old(&world.root, 12, &bytes);
    while vector_index::adopt(&world.root).unwrap() {}
    let moved = world.vectors(12).unwrap();
    write_old(&world.root, 12, &bytes);
    while vector_index::adopt(&world.root).unwrap() {}
    assert_eq!(world.vectors(12), Some(moved));
    assert_eq!(old_files(&world.root), [""; 0]);
    // A message that is gone does not come back with its file.
    write_old(&world.root, 99, &bytes);
    while vector_index::adopt(&world.root).unwrap() {}
    assert_eq!(old_files(&world.root), [""; 0]);
    assert_eq!(world.coverage(1).ready + world.coverage(1).other_space, 2);
}

/// Phase 7 of the plan: Qamille starts again at every step while the vectors are made anew, and a third
/// service takes the place of the second one halfway.
#[test]
fn e7_new_starts_and_another_service_halfway_leave_every_message_an_answer() {
    let mut world = World::new(fake("first", 256, false), &[1, 2, 3], [1, 2, 3].iter().flat_map(|account| invoice_and_train(*account)).collect());
    world.run();
    // One step makes the vectors of one account.
    for (name, steps) in [("second", 1), ("third", 100)] {
        let service = fake(name, 256, false);
        world.connect(service.clone());
        world.indexer.reindex_vectors().unwrap();
        for _ in 0..steps {
            world.connect(service.clone());
            let more = world.indexer.step().unwrap();
            let made: Vec<u64> = [11, 21, 31].into_iter().filter(|id| world.vectors(*id).expect("the old ones until the new ones are there").space == space(name, 256)).collect();
            let answer = world.ask("bonifico ottobre");
            let (mut found, mut close) = (answer.ids(), answer.by_meaning());
            found.sort_unstable();
            close.sort_unstable();
            assert_eq!((found, close), (vec![11, 21, 31], made.clone()), "{name}: the words everywhere, the meaning where the vectors are of the service in use");
            assert_eq!(answer.missing, (made.len() < 3).then_some(compute::SEMANTIC_PARTIAL));
            if !more {
                break;
            }
        }
        let documents: usize = [1, 2, 3].iter().flat_map(|account| [account * 10 + 1, account * 10 + 2]).map(|id| world.vectors(id).unwrap()).filter(|vectors| vectors.space == space(name, 256)).map(|vectors| vectors.passages.len()).sum();
        assert_eq!(service.inferences().documents, documents, "{name}: no passage twice");
        assert_eq!(world.coverage(1), VectorCoverage { ready: 2, ..Default::default() });
        assert_eq!(world.coverage(3), if steps == 1 { VectorCoverage { other_space: 2, ..Default::default() } } else { VectorCoverage { ready: 2, ..Default::default() } });
    }
}

#[test]
fn e7_a_full_account_publishes_nothing_and_goes_on_when_there_is_room() {
    let service = fake("a-space", 256, true);
    let world = World::new(service.clone(), &[1], vec![long_message(11)]);
    // Room for the message and its words, not for forty vectors.
    world.change(|store| store.accounts[0].storage_policy.limit = StorageLimit::Limited { max_bytes: 40_000 });
    assert!(world.indexer.step().unwrap());
    let blocked = world.store().accounts[0].search_index.clone();
    assert_eq!(blocked.state, "blocked", "{:?}", blocked.notice);
    assert_eq!(world.vectors(11), None);
    assert_eq!(world.store().emails[0].search_index.attempts, 0);
    world.change(|store| store.accounts[0].storage_policy.limit = StorageLimit::Limited { max_bytes: 40_000_000 });
    world.a_minute_later();
    world.run();
    assert_eq!(world.ask("capitolato voce").by_meaning(), [11]);
    let bytes = vector_index::message_bytes(&world.root).unwrap()[&11];
    assert_eq!(bytes, world.vectors(11).unwrap().bytes(), "they count in the room of the account");
}

#[test]
fn e7_damaged_vectors_leave_the_words_and_are_made_again_on_request() {
    let service = fake("a-space", 256, true);
    let world = World::new(service.clone(), &[1], invoice_and_train(1));
    world.run();
    let file = world.root.join("search-vectors").join("1.sqlite");

    // One row: the others answer.
    rusqlite::Connection::open(&file).unwrap().execute("UPDATE segments SET vectors = x'0000' WHERE email = 11", []).unwrap();
    let answer = world.ask("fattura treno");
    assert_eq!((answer.by_meaning(), answer.missing), (vec![12], Some(compute::INDEX_UNREADABLE)));
    assert!(world.ask("bonifico").ids().contains(&11), "its words still find it");

    // The whole database: the search says it, the maintenance keeps it aside.
    std::fs::write(&file, vec![7u8; 9_000]).unwrap();
    let answer = world.ask("bonifico");
    assert_eq!((answer.ids(), answer.by_meaning(), answer.missing), (vec![11], vec![], Some(compute::INDEX_UNREADABLE)));
    world.opened.repository.reconcile_storage().unwrap();
    assert!(!file.exists() && file.with_extension("unreadable").exists());
    assert!(world.store().storage_index_rebuild_required);
    assert_eq!(world.coverage(1), VectorCoverage { unreadable: true, ..Default::default() });
    world.indexer.reindex_vectors().unwrap();
    world.run();
    assert_eq!(world.coverage(1), VectorCoverage { ready: 2, ..Default::default() });
    world.opened.repository.reconcile_storage().unwrap();
    assert!(!world.store().storage_index_rebuild_required);
    assert_eq!(world.ask("bonifico ottobre").by_meaning(), [11]);
}

// --- E8, E9 and the ranking -----------------------------------------------------------------------

/// Every search compares the question with the vectors that are published now: nothing else, that could
/// be late or missing, says which messages are close.
#[test]
fn e8_a_permitted_part_with_recent_changes_is_compared_whole_and_costs_no_inference() {
    const TOPICS: [&str; 5] = ["fattura", "bonifico", "treno", "hotel", "contratto"];
    // Two topics, the first one said up to four times: no message has the three of the question.
    let about = |id: usize| format!("{}{}", format!("{} ", TOPICS[id % 5]).repeat(1 + id % 4), TOPICS[id / 5 % 5]);
    let sent = |id: u64| {
        let account = if id % 2 == 1 { 1 } else { 2 };
        Email { from_addr: if id.is_multiple_of(3) { "paolo@example.com" } else { "maria@example.com" }.into(), ..message(id, account, "Oggetto", &about(id as usize)) }
    };
    let service = fake("exact", 64, false);
    let world = World::new(service.clone(), &[1, 2], (1..=80).map(sent).collect());
    world.run();
    // One message says something else, one has just arrived, one is gone and its vectors are still there.
    world.change(|store| {
        let changed = store.email_mut(7).unwrap();
        (changed.body, changed.remote_content_hash) = ("treno bonifico".into(), "hash-7-again".into());
        store.emails.push(sent(85));
    });
    world.a_minute_later();
    world.run();
    world.change(|store| store.emails.retain(|email| email.id != 61));
    let work = service.inferences();

    let mut permitted = world.store();
    permitted.accounts.retain(|account| account.id == 1);
    permitted.emails.retain(|email| email.account_id == 1);
    let query = ParsedQuery::parse(&permitted, "from:maria@example.com fattura bonifico treno", 0).unwrap();
    let report = world.search.search_reported(&permitted, &query, 10).unwrap();

    // The same ranking made here, from the vectors of each permitted message.
    let question = bag_of_words("fattura bonifico treno", 64);
    let score = |vector: &[f32]| vector.iter().zip(&question).map(|(a, b)| a * b).sum::<f32>();
    let closest = |id: u64| world.vectors(id).unwrap().passages.iter().map(|passage| score(&passage.vector)).fold(f32::MIN, f32::max);
    let sources: Vec<u64> = (1..=80).chain([85]).filter(|id| id % 2 == 1 && id % 3 != 0 && *id != 61).collect();
    let mut exact: Vec<f32> = sources.iter().map(|id| closest(*id)).collect();
    exact.sort_by(|a, b| b.total_cmp(a));
    let least = exact[0] - rag::SCORE_WINDOW;
    exact.retain(|score| *score >= least);
    assert_eq!((report.coverage.messages, report.coverage.meaning), (sources.len(), Some(sources.len())), "every permitted message, and no other");
    let mut found: Vec<u64> = report.hits.iter().map(|hit| hit.email_id).collect();
    assert_eq!(found[0], 7, "the message as it is now");
    for (hit, best) in report.hits.iter().zip(&exact) {
        assert!((hit.score - best).abs() < 1e-5 && (hit.score - closest(hit.email_id)).abs() < 1e-5, "message {}", hit.email_id);
    }
    found.sort_unstable();
    assert_eq!((found, exact.len()), (vec![1, 5, 7, 11, 35, 55, 77, 85], 8));
    assert_eq!(service.inferences(), Inferences { queries: work.queries + 1, ..work });
}

#[test]
fn e9_one_question_serves_every_account_and_the_one_left_behind_answers_with_its_words() {
    let service = fake("retired", 256, true);
    let emails = [1, 2, 3].iter().flat_map(|account| invoice_and_train(*account)).collect();
    let world = World::new(service.clone(), &[1, 2, 3], emails);
    let enable = |accounts: &[u32]| world.change(|store| store.accounts.iter_mut().for_each(|account| account.search_index.enabled = accounts.contains(&account.id)));
    enable(&[3]);
    world.run();
    *service.embedding.lock().unwrap() = Some(profile("in use", 768, true));
    enable(&[1, 2]);
    world.a_minute_later();
    world.run();
    let work = service.inferences();
    let answer = world.ask("bonifico ottobre");
    let mut found = answer.ids();
    found.sort_unstable();
    assert_eq!(found, [11, 21, 31]);
    let mut close = answer.by_meaning();
    close.sort_unstable();
    assert_eq!((close, answer.missing), (vec![11, 21], Some(compute::SEMANTIC_PARTIAL)));
    // The words were looked for everywhere, the meaning in the two accounts of the space in use.
    assert_eq!(answer.coverage, Coverage { messages: 6, words: 6, meaning: Some(4) });
    assert_eq!(service.inferences().queries, work.queries + 1, "one vector for the question");
}

fn passage(vector: [f32; 2], start: u32) -> Passage {
    Passage { attachment_id: 0, start, end: start + 1, source_hash: [0; 32], input_hash: [0; 32], vector: vector.into() }
}

#[test]
fn the_window_is_of_cosines_and_a_message_answers_with_its_closest_passage() {
    for metric in [Metric::Cosine, Metric::Dot] {
        let service = Arc::new(FakeCompute::default());
        let mut chosen = profile("plane", 2, false);
        chosen.space.metric = metric;
        *service.embedding.lock().unwrap() = Some(chosen.clone());
        let halfway = Halfway::new(service);
        *halfway.question.lock().unwrap() = Some(vec![1.0, 0.0]);
        let world = World::new(halfway, &[1], invoice_and_train(1).into_iter().map(indexed).collect());
        for (email, passages) in [(11, vec![passage([0.0, 1.0], 0), passage([1.0, 0.0], 1), passage([0.8, 0.6], 2)]), (12, vec![passage([0.6, 0.8], 0)])] {
            let content_hash = format!("hash-{email}");
            vector_index::publish(&world.root, 1, &Segment { email, space: chosen.space.clone(), chunker_id: "any".into(), content_hash, missing_images: 0, passages }).unwrap();
        }
        let answer = world.ask("zzz");
        assert_eq!(answer.hits[0].score, 1.0, "the closest passage, not the first");
        let expected: &[u64] = if metric == Metric::Cosine { &[11] } else { &[11, 12] };
        assert_eq!(answer.by_meaning(), expected, "{metric:?}: each message once");
    }
}

#[test]
fn vectors_of_another_length_are_never_written() {
    let service = fake("plane", 2, false);
    let world = World::new(service, &[1], invoice_and_train(1));
    let wrong = Segment {
        email: 11,
        space: space("plane", 3),
        chunker_id: "any".into(),
        content_hash: String::new(),
        missing_images: 0,
        passages: vec![passage([1.0, 0.0], 0)],
    };
    let error: AppError = vector_index::publish(&world.root, 1, &wrong).unwrap_err();
    assert_eq!(error.code, codes::INVALID_ANSWER);
    assert_eq!(world.vectors(11), None);
}
