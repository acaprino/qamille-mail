//! The rows beside the open one, prepared from this computer only: PU01–PU03 and C4 of
//! docs/playbook/posta-uso-quotidiano.md. Synthetic mail; any use of the network fails the test.
use qamille::{
    application::{
        AppError, AppResult, ServiceContext,
        mail::{MailQuery, MailService, PRELOAD_BYTES, PRELOAD_ENTRY_BYTES, PreloadPause, PreloadRequest, PreloadRow},
        ports::*,
    },
    domain::pec::{ORIGINAL_NAME, PROVIDER, PecInfo},
    infrastructure::{
        pec::PecGateway, provider_registry::ProviderRegistry, repository::MemoryRepository, sqlite_store::SqliteStoreRepository,
    },
    model::*,
};
use sha2::{Digest, Sha256};
use std::{
    collections::HashMap,
    io::Write,
    path::PathBuf,
    sync::{Arc, Mutex, atomic::{AtomicBool, AtomicU64, Ordering::SeqCst}, mpsc},
    time::{Duration, Instant},
};

#[path = "support/saved_conversations.rs"]
mod saved_conversations;

struct Now;
impl Clock for Now {
    fn now(&self) -> i64 {
        2_000_000_000
    }
}
/// Reading a credential is counted: a preparation has no use for one.
#[derive(Default)]
struct Secrets(AtomicU64);
impl SecretStore for Secrets {
    fn get(&self, _: &str) -> AppResult<String> {
        self.0.fetch_add(1, SeqCst);
        Ok("synthetic".into())
    }
    fn set(&self, _: &str, _: &str) -> AppResult<()> {
        Ok(())
    }
}
struct Files;
impl AttachmentGateway for Files {
    fn total_size(&self, _: &[String]) -> AppResult<u64> {
        Ok(0)
    }
    fn read_text(&self, _: &Attachment) -> AppResult<String> {
        Ok(String::new())
    }
}

/// A provider that tells apart what it reads here and what it would ask its server.
#[derive(Default)]
struct Provider {
    server: AtomicU64,
    /// Texts read for an opening, and texts read for a preparation.
    opened: AtomicU64,
    prepared: AtomicU64,
    denied: AtomicBool,
    /// The size of the text of a message, when it is not a few bytes.
    sizes: Mutex<HashMap<u64, usize>>,
    /// Runs once, while the text of a neighbour is being read.
    meanwhile: Mutex<Option<Box<dyn FnOnce() + Send>>>,
}
impl Provider {
    fn html(&self, id: u64) -> String {
        let text = format!("<p>Testo {id}</p>");
        let size = self.sizes.lock().unwrap().get(&id).copied().unwrap_or(0);
        format!("{text}{}", " ".repeat(size.saturating_sub(text.len())))
    }
}
impl MailGateway for Provider {
    fn authorize_read(&self, _: &Account) -> AppResult<()> {
        if self.denied.load(SeqCst) { Err(AppError::new("permission_denied", "revoked")) } else { Ok(()) }
    }
    fn load_body(&self, _: &Account, email: &Email) -> AppResult<Email> {
        let asked = if email.remote_only { &self.server } else { &self.opened };
        asked.fetch_add(1, SeqCst);
        Ok(Email { body: "Scaricato".into(), body_html: self.html(email.id), ..email.clone() })
    }
    fn load_local_body(&self, _: &Account, email: &Email, max_bytes: usize) -> AppResult<Option<Email>> {
        assert!(!email.remote_only && max_bytes <= PRELOAD_ENTRY_BYTES);
        self.prepared.fetch_add(1, SeqCst);
        let meanwhile = self.meanwhile.lock().unwrap().take();
        if let Some(work) = meanwhile {
            work();
        }
        let body_html = self.html(email.id);
        Ok((body_html.len() <= max_bytes).then(|| Email { body_html, ..email.clone() }))
    }
    fn sync(&self, _: &Account) -> AppResult<SyncBatch> {
        self.server.fetch_add(1, SeqCst);
        Err(AppError::external("offline"))
    }
    fn apply(&self, _: &Account, _: u32, _: RemoteAction) -> AppResult<()> {
        self.server.fetch_add(1, SeqCst);
        Ok(())
    }
    fn send(&self, _: &Account, _: &str, _: OutgoingMessage) -> AppResult<()> {
        self.server.fetch_add(1, SeqCst);
        Ok(())
    }
    fn check_login(&self, _: &Account) -> AppResult<()> {
        self.server.fetch_add(1, SeqCst);
        Ok(())
    }
}

/// A certified message: its formatted text is not in the store, it is read from its original here.
fn certified(id: u64) -> Email {
    Email {
        id, account_id: 1, folder: "Inbox".into(), subject: format!("Messaggio {id}"), body: format!("Testo {id}"),
        date: 1_900_000_000 - id as i64, message_id: format!("m{id}@pec.example"),
        remote_content_hash: format!("hash{id}"), pec: Some(Box::new(PecInfo::default())), ..Default::default()
    }
}
fn online(id: u64) -> Email {
    Email { remote_only: true, body: String::new(), pec: None, uid: Some(id as u32), ..certified(id) }
}

struct App {
    /// The folder of its archive, when it has one.
    _archive: Option<saved_conversations::Scratch>,
    provider: Arc<Provider>,
    secrets: Arc<Secrets>,
    context: Arc<ServiceContext>,
    mail: MailService,
    generation: AtomicU64,
}
fn context(store: Store, mail: Arc<dyn MailGateway>, secrets: Arc<Secrets>) -> Arc<ServiceContext> {
    context_of(Arc::new(MemoryRepository::new(store)), mail, secrets)
}
fn context_of(repository: Arc<dyn StoreRepository>, mail: Arc<dyn MailGateway>, secrets: Arc<Secrets>) -> Arc<ServiceContext> {
    Arc::new(ServiceContext {
        compute: Arc::new(qamille::infrastructure::fake_compute::FakeCompute::default()),
        events: Arc::new(NullSink),
        repository, mail, secrets, clock: Arc::new(Now), attachments: Arc::new(Files),
    })
}
fn account(id: u32) -> Account {
    Account { id, provider_id: PROVIDER.into(), kind: AccountKind::Gmail, email: format!("studio{id}@pec.example"), ..Default::default() }
}
impl App {
    fn new(emails: Vec<Email>) -> Self {
        Self::with(Arc::new(MemoryRepository::new(Self::store(emails))), None)
    }
    /// The same with the archive of the app, its lists ready.
    fn saved(emails: Vec<Email>) -> Self {
        let scratch = saved_conversations::Scratch::new();
        let repository = Arc::new(SqliteStoreRepository::open(scratch.db()).unwrap());
        saved_conversations::save(repository.as_ref(), &Self::store(emails));
        saved_conversations::build(&repository, Now.now(), 100);
        Self::with(repository, Some(scratch))
    }
    fn store(emails: Vec<Email>) -> Store {
        Store { accounts: vec![account(1)], emails: emails.into_iter().collect(), ..Default::default() }
    }
    fn with(repository: Arc<dyn StoreRepository>, archive: Option<saved_conversations::Scratch>) -> Self {
        let (provider, secrets) = (Arc::new(Provider::default()), Arc::new(Secrets::default()));
        let context = context_of(repository, provider.clone(), secrets.clone());
        let mail = MailService::new(context.clone());
        Self { _archive: archive, provider, secrets, mail, context, generation: AtomicU64::new(0) }
    }
    fn rows(&self, threads: bool) -> Vec<PreloadRow> {
        rows(&self.mail, threads)
    }
    fn row(&self, id: u64) -> PreloadRow {
        self.rows(false).into_iter().find(|row| row.id == id).unwrap()
    }
    fn ask(&self, view: &str, rows: Vec<PreloadRow>) {
        let generation = self.generation.fetch_add(1, SeqCst) + 1;
        self.mail.preload(PreloadRequest { generation, view: view.into(), rows });
    }
    fn beside(&self, ids: &[u64]) {
        self.ask("messages", ids.iter().map(|id| self.row(*id)).collect());
    }
    fn prepared(&self, texts: u64) {
        until("the neighbours are prepared", || self.mail.preload_stats().prepared == texts);
    }
    fn nothing_on_the_server(&self) {
        assert_eq!(self.provider.server.load(SeqCst), 0, "a preparation never asks the server");
        assert_eq!(self.secrets.0.load(SeqCst), 0, "a preparation never reads a credential");
    }
}
fn rows(mail: &MailService, threads: bool) -> Vec<PreloadRow> {
    let page = mail.list(MailQuery { folder: "Inbox".into(), threads, ..Default::default() }).unwrap();
    page.items.into_iter().map(|item| PreloadRow {
        account_id: item.account_id, id: item.id, revision: item.revision, members_revision: item.members_revision,
    }).collect()
}
fn until(what: &str, check: impl Fn() -> bool) {
    let started = Instant::now();
    while !check() {
        assert!(started.elapsed() < Duration::from_secs(10), "waited too long: {what}");
        std::thread::sleep(Duration::from_millis(5));
    }
}
/// Long enough for a preparation of a few bytes that must not happen.
fn a_moment() {
    std::thread::sleep(Duration::from_millis(150));
}

#[test]
fn pu01_the_two_neighbours_are_prepared_and_opening_one_does_not_read_it_again() {
    let app = App::new((1..=5).map(certified).collect());
    let before = app.context.read().unwrap();
    // Without an open message nothing is prepared.
    app.ask("messages", vec![]);
    a_moment();
    assert_eq!(app.provider.prepared.load(SeqCst), 0);
    // B is open: A and C.
    app.mail.read(2).unwrap();
    app.beside(&[3, 1]);
    app.prepared(2);
    assert_eq!((app.provider.opened.load(SeqCst), app.provider.prepared.load(SeqCst)), (1, 2));
    // On to C: ready, and then only D is missing, since B was just open.
    assert_eq!(app.mail.read(3).unwrap().body_html, app.provider.html(3));
    assert_eq!(app.provider.opened.load(SeqCst), 1, "the prepared text is reused");
    app.beside(&[4, 2]);
    app.prepared(3);
    assert_eq!(app.provider.prepared.load(SeqCst), 3);
    assert_eq!(app.mail.read(2).unwrap().body_html, app.provider.html(2));
    assert_eq!(app.provider.opened.load(SeqCst), 1);
    let stats = app.mail.preload_stats();
    assert_eq!((stats.reused, stats.discarded), (1, 1), "C was opened, A was replaced: {stats:?}");
    // Nothing of this is in the store: no text, no read mark, no state.
    assert!(app.context.read().unwrap().emails == before.emails);
    app.nothing_on_the_server();
}

#[test]
fn pu01_a_conversation_is_prepared_only_while_its_messages_are_the_ones_of_the_list() {
    a_conversation_is_prepared_while_it_is_the_one_of_the_list(App::new);
    a_conversation_is_prepared_while_it_is_the_one_of_the_list(App::saved);
}
fn a_conversation_is_prepared_while_it_is_the_one_of_the_list(app: fn(Vec<Email>) -> App) {
    let answer = Email { id: 9, date: 1_900_000_100, message_id: "m9@pec.example".into(), thread_id: "m1@pec.example".into(), ..certified(9) };
    let app = app(vec![certified(1), certified(2), answer]);
    let rows = app.rows(true);
    assert_eq!(rows.iter().map(|row| row.id).collect::<Vec<_>>(), [9, 2]);
    assert!(rows.iter().all(|row| !row.members_revision.is_empty()));
    assert!(app.rows(false).iter().all(|row| row.members_revision.is_empty() && !row.revision.is_empty()));
    app.ask("conversations", vec![rows[0].clone()]);
    app.prepared(1);
    // Reading or moving a message changes what the row looks like, not what it says.
    app.context.update(|store| { store.email_mut(1).unwrap().read = true; store.email_mut(9).unwrap().pinned = true; Ok(()) }).unwrap();
    assert!(app.rows(true).iter().zip(&rows).all(|(now, then)| (&now.revision, &now.members_revision) == (&then.revision, &then.members_revision)));
    // Another member arrives: the row the page saw is not the conversation any more.
    app.ask("conversations", vec![]);
    app.context.update(|store| {
        store.emails.push(Email { thread_id: "m1@pec.example".into(), ..certified(8) });
        Ok(())
    }).unwrap();
    app.ask("conversations", vec![rows[0].clone()]);
    a_moment();
    assert_eq!(app.provider.prepared.load(SeqCst), 1);
    app.nothing_on_the_server();
}

#[test]
fn pu02_a_text_only_on_the_server_or_too_large_is_skipped_and_two_large_ones_fit() {
    let app = App::new((1..=4).map(certified).chain([online(5)]).collect());
    // Two texts of 4 MiB with what comes with them, and one that goes beyond.
    let full = PRELOAD_ENTRY_BYTES - 1024;
    app.provider.sizes.lock().unwrap().extend([(1, full), (2, full), (3, PRELOAD_ENTRY_BYTES + 1)]);
    app.beside(&[3, 5]);
    until("both are skipped", || app.mail.preload_stats().skipped == 2);
    let stats = app.mail.preload_stats();
    assert_eq!((stats.prepared, stats.bytes), (0, 0), "nothing partial is kept: {stats:?}");
    app.beside(&[1, 2]);
    app.prepared(2);
    let stats = app.mail.preload_stats();
    assert!(stats.bytes > 2 * full && stats.bytes <= PRELOAD_BYTES && stats.peak_bytes <= PRELOAD_BYTES, "{stats:?}");
    app.nothing_on_the_server();
    // An explicit opening still reads the one that was too large.
    assert_eq!(app.mail.read(3).unwrap().body_html.len(), PRELOAD_ENTRY_BYTES + 1);
}

#[test]
fn pu02_a_preparation_never_drops_a_text_that_was_downloaded() {
    let app = App::new((1..=2).map(certified).chain((11..=14).map(online)).collect());
    for id in 11..=14 {
        app.provider.sizes.lock().unwrap().insert(id, PRELOAD_ENTRY_BYTES - 1024);
        app.mail.read(id).unwrap();
    }
    assert_eq!(app.provider.server.load(SeqCst), 4);
    app.provider.sizes.lock().unwrap().insert(1, PRELOAD_ENTRY_BYTES / 2);
    app.beside(&[1]);
    until("there is no room", || app.mail.preload_stats().skipped == 1);
    for id in 11..=14 {
        app.mail.read(id).unwrap();
    }
    assert_eq!(app.provider.server.load(SeqCst), 4, "the downloaded texts are all still here");
}

#[test]
fn pu02_the_real_providers_open_no_connection_and_read_no_credential() {
    let server = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
    server.set_nonblocking(true).unwrap();
    let port = server.local_addr().unwrap().port();
    let folder = Folder::new("registry");
    let here = |account: Account| Account { imap_host: "127.0.0.1".into(), imap_port: port, smtp_host: "127.0.0.1".into(), smtp_port: port, ..account };
    let gmail = Account { id: 2, provider_id: "gmail".into(), email: "alba@gmail.example".into(), ..account(2) };
    let mut kept = Email { account_id: 2, pec: None, ..certified(3) };
    kept.body = "Una copia tenuta qui".into();
    let store = Store {
        accounts: vec![here(account(1)), here(gmail)],
        emails: [folder.original(1, "<p>Atto</p>"), Email { account_id: 2, ..online(2) }, kept].into_iter().collect(),
        ..Default::default()
    };
    let secrets = Arc::new(Secrets::default());
    let mail = MailService::new(context(store, Arc::new(ProviderRegistry::initial(folder.0.clone())), secrets.clone()));
    let rows = rows(&mail, false);
    // Both neighbours at each step, the message only on Gmail among them.
    for (generation, pair) in [[0, 1], [1, 2]].into_iter().enumerate() {
        let rows = pair.map(|at| rows[at].clone()).to_vec();
        mail.preload(PreloadRequest { generation: generation as u64 + 1, view: "messages".into(), rows });
        until("the message on Gmail is skipped", || mail.preload_stats().skipped == generation as u64 + 1);
    }
    a_moment();
    assert_eq!(mail.preload_stats().prepared, 1);
    assert_eq!(server.accept().unwrap_err().kind(), std::io::ErrorKind::WouldBlock, "no connection");
    assert_eq!(secrets.0.load(SeqCst), 0, "no credential");
}

#[test]
fn pu03_a_selection_that_moved_on_leaves_nothing_behind() {
    let app = App::new((1..=5).map(certified).collect());
    // The copy of 3 is slow; meanwhile the person is already elsewhere.
    let (started, reading) = mpsc::channel();
    let (go_on, slow) = mpsc::channel::<()>();
    *app.provider.meanwhile.lock().unwrap() = Some(Box::new(move || { started.send(()).unwrap(); slow.recv().unwrap(); }));
    app.beside(&[3, 1]);
    reading.recv_timeout(Duration::from_secs(10)).unwrap();
    assert_eq!(app.mail.preload_stats().bytes, PRELOAD_ENTRY_BYTES, "a text being read counts for all it may take");
    // An explicit opening does not wait for it, and neither do the neighbours wanted now.
    assert_eq!(app.mail.read(4).unwrap().body_html, app.provider.html(4));
    app.beside(&[5]);
    app.prepared(1);
    go_on.send(()).unwrap();
    until("the late text is dropped", || app.mail.preload_stats().discarded == 1);
    let stats = app.mail.preload_stats();
    assert_eq!((stats.prepared, app.provider.prepared.load(SeqCst)), (1, 2), "1 was not even read");
    assert!(stats.bytes < 4096, "its memory is free: {stats:?}");
    // A request that arrives after a newer one changes nothing.
    app.mail.preload(PreloadRequest { generation: 1, view: "messages".into(), rows: vec![app.row(1)] });
    a_moment();
    assert_eq!(app.mail.preload_stats().prepared, 1);
    // An empty view frees the rest.
    app.ask("messages", vec![]);
    assert_eq!(app.mail.preload_stats().bytes, 0);
    app.nothing_on_the_server();
}

#[test]
fn pu03_the_click_on_a_text_being_prepared_waits_for_it_instead_of_reading_it_twice() {
    let app = App::new((1..=2).map(certified).collect());
    let (started, reading) = mpsc::channel();
    *app.provider.meanwhile.lock().unwrap() = Some(Box::new(move || {
        started.send(()).unwrap();
        std::thread::sleep(Duration::from_millis(100));
    }));
    app.beside(&[2]);
    reading.recv_timeout(Duration::from_secs(10)).unwrap();
    assert_eq!(app.mail.read(2).unwrap().body_html, app.provider.html(2));
    assert_eq!((app.provider.opened.load(SeqCst), app.mail.preload_stats().reused), (0, 1));
}

#[test]
fn pu03_the_click_still_gets_that_text_when_the_page_already_asks_for_other_neighbours() {
    let app = App::new((1..=3).map(certified).collect());
    let (started, reading) = mpsc::channel();
    let (go_on, slow) = mpsc::channel::<()>();
    *app.provider.meanwhile.lock().unwrap() = Some(Box::new(move || { started.send(()).unwrap(); slow.recv().unwrap(); }));
    app.beside(&[2]);
    reading.recv_timeout(Duration::from_secs(10)).unwrap();
    std::thread::scope(|scope| {
        let opening = scope.spawn(|| app.mail.read(2).unwrap().body_html);
        a_moment();
        // The message is on show before its text: the page wants the rows beside it.
        app.beside(&[1, 3]);
        go_on.send(()).unwrap();
        assert_eq!(opening.join().unwrap(), app.provider.html(2));
    });
    assert_eq!((app.provider.opened.load(SeqCst), app.mail.preload_stats().reused), (0, 1), "read once");
    app.prepared(3);
}

#[test]
fn pu03_a_row_asked_again_while_it_is_read_is_kept_without_reading_it_twice() {
    let app = App::new((1..=3).map(certified).collect());
    let (started, reading) = mpsc::channel();
    let (go_on, slow) = mpsc::channel::<()>();
    *app.provider.meanwhile.lock().unwrap() = Some(Box::new(move || { started.send(()).unwrap(); slow.recv().unwrap(); }));
    app.beside(&[2]);
    reading.recv_timeout(Duration::from_secs(10)).unwrap();
    // The list was refreshed: same row, new request.
    app.beside(&[2, 3]);
    app.prepared(1);
    go_on.send(()).unwrap();
    app.prepared(2);
    assert_eq!((app.provider.prepared.load(SeqCst), app.mail.preload_stats().discarded), (2, 0));
    app.nothing_on_the_server();
}

#[test]
fn pu03_a_text_that_breaks_its_reader_takes_no_room_and_stops_nothing_else() {
    let app = App::new((1..=3).map(certified).collect());
    *app.provider.meanwhile.lock().unwrap() = Some(Box::new(|| panic!("a text no reader expected")));
    app.beside(&[2, 3]);
    app.prepared(1);
    let stats = app.mail.preload_stats();
    assert!(stats.skipped == 1 && stats.bytes < 4096, "{stats:?}");
    assert_eq!(app.mail.read(2).unwrap().body_html, app.provider.html(2), "opening it reads it as always");
}

/// The names of the versions are for the list of the app: indexing changes them, and the pages of an assistant go on.
#[test]
fn an_assistant_never_sees_which_version_a_row_stands_for() {
    let app = App::new((1..=3).map(online).collect());
    let list = |cursor: serde_json::Value| {
        qamille::mcp::tools::call(app.context.clone(), "list_emails", &serde_json::json!({ "limit": 2, "cursor": cursor })).unwrap()
    };
    let first = list(serde_json::Value::Null);
    let row = first["data"]["items"][0].as_object().unwrap();
    assert!(row.contains_key("subject") && !row.contains_key("revision") && !row.contains_key("members_revision"), "{row:?}");
    app.context.update(|store| { store.email_mut(1).unwrap().remote_content_hash = "indexed".into(); Ok(()) }).unwrap();
    assert_eq!(list(first["data"]["next_cursor"].clone())["data"]["items"].as_array().unwrap().len(), 1);
}

#[test]
fn pu03_what_changed_while_reading_is_not_kept() {
    type Change = fn(&App);
    let changes: [(&str, Change); 5] = [
        ("another revision", |app| app.context.update(|store| { store.email_mut(2).unwrap().body = "Riscritto".into(); Ok(()) }).unwrap()),
        ("access revoked", |app| app.provider.denied.store(true, SeqCst)),
        ("the message removed", |app| app.context.update(|store| { store.emails.retain(|email| email.id != 2); Ok(()) }).unwrap()),
        ("the account removed", |app| app.context.update(|store| { store.accounts.clear(); Ok(()) }).unwrap()),
        ("the window in the tray", |app| app.mail.pause_preload(PreloadPause::Hidden)),
    ];
    for (what, change) in changes {
        let app = Arc::new(App::new((1..=3).map(certified).collect()));
        let during = Arc::downgrade(&app);
        *app.provider.meanwhile.lock().unwrap() = Some(Box::new(move || change(&during.upgrade().unwrap())));
        app.beside(&[2]);
        until(what, || app.mail.preload_stats().discarded == 1);
        let stats = app.mail.preload_stats();
        assert_eq!((stats.prepared, stats.bytes), (0, 0), "{what}: {stats:?}");
        app.nothing_on_the_server();
    }
}

#[test]
fn pu03_what_changed_after_preparing_is_not_shown() {
    let ready = || {
        let app = App::new((1..=3).map(certified).collect());
        app.beside(&[2]);
        app.prepared(1);
        app
    };
    // Another text under the same message: read again.
    let app = ready();
    app.context.update(|store| { store.email_mut(2).unwrap().subject = "Corretto".into(); Ok(()) }).unwrap();
    app.mail.read(2).unwrap();
    let stats = app.mail.preload_stats();
    assert_eq!((app.provider.opened.load(SeqCst), stats.reused, stats.discarded, stats.bytes), (1, 0, 1, 0));
    // Access revoked: neither shown nor kept.
    let app = ready();
    app.provider.denied.store(true, SeqCst);
    let _ = app.mail.read(2);
    let stats = app.mail.preload_stats();
    assert_eq!((stats.reused, stats.discarded, stats.bytes), (0, 1, 0));
    // The account or the message gone.
    let app = ready();
    app.mail.forget_account(1);
    assert_eq!(app.mail.preload_stats().bytes, 0);
    let app = ready();
    app.context.update(|store| { store.emails.retain(|email| email.id != 2); Ok(()) }).unwrap();
    assert!(app.mail.read(2).is_err());
    assert_eq!(app.mail.preload_stats().bytes, 0);
}

#[test]
fn pu03_the_tray_and_a_shortage_of_memory_free_the_neighbours_until_both_are_over() {
    let app = App::new((1..=3).map(certified).collect());
    app.beside(&[2, 3]);
    app.prepared(2);
    app.mail.pause_preload(PreloadPause::Hidden);
    assert_eq!(app.mail.preload_stats().bytes, 0);
    app.mail.pause_preload(PreloadPause::LowMemory);
    app.mail.resume_preload(PreloadPause::Hidden);
    app.beside(&[2, 3]);
    a_moment();
    assert_eq!(app.provider.prepared.load(SeqCst), 2);
    // Reading goes on as always.
    assert_eq!(app.mail.read(2).unwrap().body_html, app.provider.html(2));
    app.mail.resume_preload(PreloadPause::LowMemory);
    app.beside(&[3]);
    app.prepared(3);
}

#[test]
fn c4_five_messages_in_a_row_never_prepare_more_than_two_small_local_ones() {
    let app = App::saved([certified(1), certified(2), certified(3), certified(4), online(5)].into());
    app.provider.sizes.lock().unwrap().insert(3, PRELOAD_ENTRY_BYTES * 2);
    let unread: Vec<_> = app.context.read().unwrap().emails.iter().map(|email| (email.id, email.read)).collect();
    let rows = app.rows(false);
    // The arrow keys down the list and back. The page names two rows; a longer request changes nothing.
    for at in [0, 1, 2, 3, 4, 3, 2, 1, 0] {
        let mut wanted = Vec::new();
        wanted.extend(rows.get(at + 1).cloned());
        wanted.extend(at.checked_sub(1).map(|before| rows[before].clone()));
        wanted.extend(rows.iter().cloned());
        let before = app.provider.prepared.load(SeqCst);
        app.ask("messages", wanted);
        a_moment();
        let stats = app.mail.preload_stats();
        assert!(app.provider.prepared.load(SeqCst) - before <= 2, "{stats:?}");
        assert!(stats.bytes <= PRELOAD_BYTES && stats.peak_bytes <= PRELOAD_BYTES, "{stats:?}");
    }
    app.nothing_on_the_server();
    assert_eq!(app.context.read().unwrap().emails.iter().map(|email| (email.id, email.read)).collect::<Vec<_>>(), unread);
}

/// A folder with synthetic originals, removed at the end.
struct Folder(PathBuf);
impl Folder {
    fn new(name: &str) -> Self {
        let root = std::env::temp_dir().join(format!("qamille-preload-{name}-{}", std::process::id()));
        std::fs::create_dir_all(&root).unwrap();
        Self(root)
    }
    fn original(&self, id: u64, html: &str) -> Email {
        let raw = format!("From: anna@altra.example\r\nTo: studio1@pec.example\r\nSubject: Messaggio {id}\r\nMessage-ID: <m{id}@pec.example>\r\nMIME-Version: 1.0\r\nContent-Type: text/html; charset=utf-8\r\n\r\n{html}\r\n");
        let path = self.0.join(format!("{id}-original.eml"));
        std::fs::write(&path, &raw).unwrap();
        Email {
            remote_content_hash: format!("{:x}", Sha256::digest(raw.as_bytes())),
            attachments: vec![Attachment {
                name: ORIGINAL_NAME.into(), mime: "message/rfc822".into(), size: raw.len() as u64,
                path: Some(path.to_string_lossy().into_owned()), ..Default::default()
            }],
            ..certified(id)
        }
    }
}
impl Drop for Folder {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}

/// With the certified adapter and real files. The times go to the output, for the comparison the plan asks;
/// what a slow machine cannot change is checked: the second opening needs no file.
#[test]
fn pu03_an_original_is_read_once_within_its_limit_and_the_times_are_measured() {
    let folder = Folder::new("originals");
    let paragraphs = "<p>Il contratto di prova, con una riga abbastanza lunga da pesare qualcosa.</p>\r\n".repeat(10_000);
    let huge = format!("<p>{}</p>", "x".repeat(PRELOAD_ENTRY_BYTES));
    let emails = [folder.original(1, &paragraphs), folder.original(2, &paragraphs), folder.original(3, &huge)];
    let paths: Vec<_> = emails.iter().map(|email| PathBuf::from(email.attachments[0].path.as_ref().unwrap())).collect();
    let store = Store { accounts: vec![account(1)], emails: emails.into_iter().collect(), ..Default::default() };
    let mail = MailService::new(context(store, Arc::new(PecGateway::new(folder.0.clone())), Arc::default()));
    let rows = rows(&mail, false);
    let started = Instant::now();
    let cold = mail.read(1).unwrap();
    let cold_time = started.elapsed();
    mail.preload(PreloadRequest { generation: 1, view: "messages".into(), rows: vec![rows[1].clone(), rows[2].clone()] });
    until("one is prepared, the other skipped", || { let stats = mail.preload_stats(); (stats.prepared, stats.skipped) == (1, 1) });
    let stats = mail.preload_stats();
    std::fs::remove_file(&paths[1]).unwrap();
    let started = Instant::now();
    let warm = mail.read(2).unwrap();
    let warm_time = started.elapsed();
    assert!(cold.body_html.len() > 700_000 && warm.body_html == cold.body_html);
    assert!(stats.bytes >= warm.body_html.len() && stats.peak_bytes <= PRELOAD_BYTES, "{stats:?}");
    // Straight to the output of the process: the text a passing test prints is not in the log of Verify.
    let _ = writeln!(std::io::stderr(), "open: cold {cold_time:?}, prepared {warm_time:?}; {:?}", mail.preload_stats());
}
