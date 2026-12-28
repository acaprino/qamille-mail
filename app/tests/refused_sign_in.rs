//! A refused sign-in, the same for Gmail and for certified mail: how it is told from a passing trouble, what waits for an hour
//! after it, and what the person asks for by hand, which never waits.
use qamille::infrastructure::providers::imap::protocol;
use qamille::{
    application::{AppError, connectivity::is_retryable_connect_error, indexing_ports::IndexSource, ports::*},
    domain::emails::Emails,
    infrastructure::{gateways::GmailGateway, mail_index_source::GmailIndexSource, pec::PecGateway, refused_sign_in},
    mail::friendly_login_error,
    model::{Account, AccountKind, Email, Store},
    oauth::provider_error,
    secret,
};
use std::{
    io::{Cursor, Read, Write},
    net::TcpListener,
    path::PathBuf,
    process::Command,
    sync::{Arc, Mutex, MutexGuard, PoisonError, atomic::{AtomicUsize, Ordering}},
};

/// Gmail's answer to a revoked app password, as Qamille reads it.
const REFUSED: &str = "IMAP login: No Response: [AUTHENTICATIONFAILED] Invalid credentials (Failure)";
const BROWSER: &str = "a1 NO [ALERT] Please log in via your web browser: https://support.google.com/mail/accounts/answer/78754 (Failure)\r\n";
const IMAP_OFF: &str = "a1 NO [ALERT] Your account is not enabled for IMAP use. Please visit your Gmail settings page and enable your account for IMAP access. (Failure)\r\n";
/// Where the vault keeps the refusals.
const KEPT: &str = "refused-sign-ins";
/// The port of the server, for `started_again`.
const PORT: &str = "QAMILLE_REFUSED_SIGN_IN_PORT";

/// A server that has already written its answer to the sign-in.
struct Wire(Cursor<Vec<u8>>);
impl Read for Wire {
    fn read(&mut self, bytes: &mut [u8]) -> std::io::Result<usize> {
        self.0.read(bytes)
    }
}
impl Write for Wire {
    fn write(&mut self, bytes: &[u8]) -> std::io::Result<usize> {
        Ok(bytes.len())
    }
    fn flush(&mut self) -> std::io::Result<()> {
        Ok(())
    }
}
/// What the IMAP library makes of `answer`, in the words of `mail::authenticate`.
fn sign_in_error(answer: &str) -> String {
    let client = protocol::Client::new(Wire(Cursor::new(answer.as_bytes().to_vec())));
    let (error, _) = client.login("studio@example.com", "old").err().unwrap();
    format!("IMAP login: {error}")
}

/// A mail server that hangs up on whoever connects, and counts them.
struct Server {
    port: u16,
    asked: Arc<AtomicUsize>,
}
impl Server {
    fn start() -> Self {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let port = listener.local_addr().unwrap().port();
        let asked = Arc::new(AtomicUsize::new(0));
        let count = asked.clone();
        std::thread::spawn(move || {
            for client in listener.incoming() {
                // Counted before the client learns that it was turned away.
                count.fetch_add(1, Ordering::SeqCst);
                drop(client);
            }
        });
        Self { port, asked }
    }
    fn asked(&self) -> usize {
        self.asked.load(Ordering::SeqCst)
    }
}

/// One test at a time, each with an empty data folder: `QAMILLE_DATA` is process-wide.
struct Workspace {
    root: PathBuf,
    _turn: MutexGuard<'static, ()>,
}
impl Workspace {
    fn new() -> Self {
        static TURN: Mutex<()> = Mutex::new(());
        let turn = TURN.lock().unwrap_or_else(PoisonError::into_inner);
        let root = std::env::temp_dir().join(format!("qamille-refused-sign-in-{}", std::process::id()));
        unsafe { std::env::set_var("QAMILLE_DATA", &root) };
        Self { root, _turn: turn }
    }
}
impl Drop for Workspace {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.root);
    }
}

fn gateways() -> [(&'static str, Box<dyn MailGateway>); 2] {
    [("gmail", Box::new(GmailGateway::new(PathBuf::new()))), ("pec", Box::new(PecGateway::new(PathBuf::new())))]
}

fn mailbox(provider: &str, password: &str, port: u16) -> Account {
    Account {
        id: 7,
        provider_id: provider.into(),
        email: "studio@example.com".into(),
        password: password.into(),
        kind: AccountKind::Gmail,
        imap_host: "127.0.0.1".into(),
        imap_port: port,
        smtp_host: "127.0.0.1".into(),
        smtp_port: port,
        ..Default::default()
    }
}

/// The server refuses these credentials to something that signs in by itself.
fn refuse(account: &Account) {
    let error = refused_sign_in::attempt::<()>(account, || Err(provider_error(REFUSED.into()))).unwrap_err();
    assert_eq!((error.code, error.message.as_str()), ("sign_in_expired", REFUSED));
}

/// Everything that signs in without the person asking for it in Settings, and why it could not.
fn alone(gateway: &dyn MailGateway, account: &Account) -> Vec<(&'static str, AppError)> {
    let known = Emails::default();
    let message = OutgoingMessage {
        from_alias: None,
        message_id: None,
        to: vec!["anna@example.org".into()],
        cc: vec![],
        bcc: vec![],
        subject: "Preventivo".into(),
        plain: "Buongiorno".into(),
        html: None,
        in_reply_to: None,
        references: vec![],
        thread: None,
        attachments: vec![],
    };
    let mut tried = vec![
        ("the watcher", gateway.watch(account).err()),
        ("the sync", gateway.sync_with_policy(account, &SyncRequest { max_bytes: None, known: &known }).err()),
        ("an action", gateway.apply_message(account, &Email::default(), RemoteAction::Seen(true)).err()),
        ("a sending", gateway.send(account, "Studio", message).err()),
    ];
    if account.provider_id == "gmail" {
        tried.push(("the index", GmailIndexSource.folders(account).err()));
    }
    tried.into_iter().map(|(what, error)| (what, error.expect(what))).collect()
}

#[test]
fn a_refusal_is_told_from_a_passing_trouble_by_the_words_of_the_server() {
    for answer in [
        "a1 NO [AUTHENTICATIONFAILED] Invalid credentials (Failure)\r\n",
        "a1 NO [AUTHENTICATIONFAILED] Too many failed attempts, try again later.\r\n",
        BROWSER,
        "a1 NO [ALERT] Application-specific password required: https://support.google.com/accounts/answer/185833 (Failure)\r\n",
        IMAP_OFF,
        "a1 NO Invalid user name or password\r\n",
        "a1 BAD Login failed\r\n",
    ] {
        let raw = sign_in_error(answer);
        for error in [friendly_login_error(&raw, false), friendly_login_error(&raw, true), raw] {
            assert_eq!(provider_error(error.clone()).code, "sign_in_expired", "{error}");
            assert!(!is_retryable_connect_error(&error), "{error}");
        }
    }
    for answer in [
        "a1 NO [UNAVAILABLE] Temporary System Problem. Try again later (Failure)\r\n",
        "a1 NO [SERVERBUG] Internal error occurred. Refer to server log for more information.\r\n",
        "a1 NO [ALERT] Too many simultaneous connections. (Failure)\r\n",
        "a1 NO [ALERT] Account exceeded command or bandwidth limits. (Failure)\r\n",
        "a1 NO System Error (Failure)\r\n",
        // The connection closed without an answer.
        "",
    ] {
        let error = sign_in_error(answer);
        assert_eq!(provider_error(error.clone()).code, "external", "{error}");
        assert!(is_retryable_connect_error(&error), "{error}");
    }
}

/// The IMAP library takes the `[ALERT]` away: what is left are Google's words.
#[test]
fn a_sign_in_to_confirm_in_the_browser_says_what_to_do() {
    let told = friendly_login_error(&sign_in_error(BROWSER), false);
    assert!(told.starts_with("Google wants you to confirm this sign-in in your browser. Open Gmail on the web once, then connect the account again. ("), "{told}");
}

#[test]
fn refused_credentials_wait_whatever_asks_and_what_is_asked_by_hand_does_not() {
    let _workspace = Workspace::new();
    for (provider, gateway) in gateways() {
        let server = Server::start();
        let old = mailbox(provider, "old", server.port);
        refuse(&old);
        for (what, error) in alone(&*gateway, &old) {
            assert_eq!(error.message, REFUSED, "{provider}, {what}");
            match what {
                "the watcher" | "the sync" => assert_eq!(error.code, "sign_in_expired", "{provider}, {what}"),
                // The draft can be used again.
                "a sending" => assert_eq!(error.code, "delivery_not_started", "{provider}, {what}"),
                _ => {}
            }
        }
        assert_eq!(server.asked(), 0, "{provider}: the server was asked again");
        assert_ne!(gateway.check_login(&old).unwrap_err().message, REFUSED, "{provider}");
        assert_eq!(server.asked(), 1, "{provider}: by hand it is tried at once");
        let new = alone(&*gateway, &mailbox(provider, "new", server.port));
        assert_eq!(server.asked(), 1 + new.len(), "{provider}: a new password is tried at once");
    }
}

#[test]
fn with_imap_switched_off_gmail_can_still_send() {
    let _workspace = Workspace::new();
    let server = Server::start();
    let account = mailbox("gmail", "old", server.port);
    let told = friendly_login_error(&sign_in_error(IMAP_OFF), false);
    refused_sign_in::attempt::<()>(&account, || Err(provider_error(told.clone()))).unwrap_err();
    for (what, error) in alone(&GmailGateway::new(PathBuf::new()), &account) {
        assert_eq!(error.message == told, what != "a sending", "{what}: {error}");
    }
    assert_eq!(server.asked(), 1, "only the sending asks the server");
}

#[test]
fn a_restart_does_not_end_the_pause() {
    let _workspace = Workspace::new();
    let server = Server::start();
    for (provider, _) in gateways() {
        refuse(&mailbox(provider, "old", server.port));
    }
    let output = Command::new(std::env::current_exe().unwrap())
        .args(["--exact", "started_again", "--nocapture"])
        .env("QAMILLE_DATA", Store::data_dir())
        .env(PORT, server.port.to_string())
        .output()
        .unwrap();
    let told = format!("{}\n{}", String::from_utf8_lossy(&output.stdout), String::from_utf8_lossy(&output.stderr));
    assert!(output.status.success() && told.contains("1 passed"), "{told}");
    assert_eq!(server.asked(), 0, "the server was asked again");
}

/// Qamille started again, by the test above, in a process of its own.
#[test]
fn started_again() {
    let Ok(port) = std::env::var(PORT) else { return };
    for (provider, gateway) in gateways() {
        for (what, error) in alone(&*gateway, &mailbox(provider, "old", port.parse().unwrap())) {
            assert_eq!(error.message, REFUSED, "{provider}, {what}");
        }
    }
}

/// As on a full disk: here, a folder has the place of the vault's file.
#[test]
fn a_pause_that_cannot_be_saved_lasts_while_qamille_is_open() {
    let workspace = Workspace::new();
    let vault = workspace.root.join("credentials.json");
    std::fs::create_dir_all(&vault).unwrap();
    let account = mailbox("pec", "old", 1);
    refuse(&account);
    assert!(refused_sign_in::held(&account).is_some());
    // The next test finds no pause, and a vault that can be written.
    std::fs::remove_dir(&vault).unwrap();
    refused_sign_in::forget(&account);
    assert!(refused_sign_in::held(&account).is_none());
}

#[test]
fn after_an_hour_the_same_credentials_are_tried_again() {
    let _workspace = Workspace::new();
    let server = Server::start();
    let account = mailbox("pec", "old", server.port);
    let gateway = PecGateway::new(PathBuf::new());
    refuse(&account);
    let later = |seconds: i64| {
        let mut refusals: serde_json::Value = serde_json::from_str(&secret::get(KEPT)).unwrap();
        for refusal in refusals.as_object_mut().unwrap().values_mut() {
            refusal["at"] = (refusal["at"].as_i64().unwrap() - seconds).into();
        }
        secret::set(KEPT, &refusals.to_string()).unwrap();
        gateway.watch(&account).err().unwrap().code
    };
    assert_eq!((later(3500), server.asked()), ("sign_in_expired", 0));
    assert_eq!((later(100), server.asked()), ("external", 1));
}

#[test]
fn every_mailbox_waits_for_itself_and_a_passing_trouble_makes_none_wait() {
    let _workspace = Workspace::new();
    let mailboxes: Vec<Account> = (1..=8).map(|id| Account { id, ..mailbox("pec", "old", 1) }).collect();
    // Qamille starts, and they all sign in together.
    std::thread::scope(|scope| {
        for mailbox in &mailboxes {
            scope.spawn(move || refuse(mailbox));
        }
    });
    assert!(mailboxes.iter().all(|mailbox| refused_sign_in::held(mailbox).is_some()));
    refused_sign_in::forget(&mailboxes[0]);
    assert!(refused_sign_in::held(&mailboxes[0]).is_none());
    assert!(refused_sign_in::held(&mailboxes[1]).is_some());

    let error = refused_sign_in::attempt::<()>(&mailboxes[0], || Err(provider_error("IMAP connect: timed out".into()))).unwrap_err();
    assert_eq!(error.code, "external");
    assert_eq!(refused_sign_in::attempt(&mailboxes[0], || Ok("in")), Ok("in"));
}

#[test]
fn only_an_explicit_smtp_credentials_refusal_starts_the_pause() {
    let _workspace = Workspace::new();
    for (provider, _) in gateways() {
        let account = mailbox(provider, "old", 0);
        for status in [None, Some(421), Some(454), Some(550), Some(552)] {
            refused_sign_in::smtp(&account, status, || REFUSED.into());
            assert!(refused_sign_in::held(&account).is_none());
        }
        refused_sign_in::smtp(&account, Some(535), || REFUSED.into());
        assert_eq!(refused_sign_in::held(&account).as_deref(), Some(REFUSED));
        assert!(refused_sign_in::held(&mailbox(provider, "new", 0)).is_none());
        refused_sign_in::forget(&account);
    }
}

#[test]
fn an_expired_application_password_waits_for_the_person_even_after_an_hour() {
    let _workspace = Workspace::new();
    for host in ["mbox.cert.legalmail.it", "imaps.sicurezzapostale.it"] {
        let mut account = mailbox("pec", "old", 993);
        account.imap_host = host.into();
        refuse(&account);
        let mut refusals: serde_json::Value = serde_json::from_str(&secret::get(KEPT)).unwrap();
        for refusal in refusals.as_object_mut().unwrap().values_mut() {
            refusal["at"] = (refusal["at"].as_i64().unwrap() - 86_400).into();
        }
        secret::set(KEPT, &refusals.to_string()).unwrap();
        assert!(refused_sign_in::held(&account).is_some());
        let mut renewed = account.clone();
        renewed.password = "synthetic-new".into();
        assert!(refused_sign_in::held(&renewed).is_none());
        refused_sign_in::forget(&account);
        assert!(refused_sign_in::held(&account).is_none());
    }
}
