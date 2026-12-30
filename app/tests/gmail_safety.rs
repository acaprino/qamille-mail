//! Scripted IMAP only. No account or network is required.
use qamille::infrastructure::providers::imap::protocol;
use qamille::infrastructure::{gmail_downloads::{Budget, Meter}, mail};
use std::{
    io::{self, Cursor, Read, Write},
    path::PathBuf,
    sync::{Arc, Mutex},
};

struct Wire(Cursor<Vec<u8>>, Arc<Mutex<Vec<u8>>>);
impl Read for Wire {
    fn read(&mut self, buf: &mut [u8]) -> io::Result<usize> { self.0.read(buf) }
}
impl Write for Wire {
    fn write(&mut self, buf: &[u8]) -> io::Result<usize> {
        self.1.lock().unwrap().extend_from_slice(buf);
        Ok(buf.len())
    }
    fn flush(&mut self) -> io::Result<()> { Ok(()) }
}

#[test]
fn refused_gmail_moves_never_fall_back_to_copy_or_deletion() {
    for reply in ["a2 NO not allowed\r\n", "a2 BAD invalid\r\n", ""] {
        let written = Arc::new(Mutex::new(Vec::new()));
        let raw = format!("a1 OK logged in\r\n{reply}");
        let client = protocol::Client::new(Wire(Cursor::new(raw.into_bytes()), written.clone()));
        let mut session = client.login("test", "test").map_err(|e| e.0).unwrap();
        assert!(mail::apply_uid_action(&mut session, 7, mail::Remote::Move("INBOX".into())).is_err());
        let commands = String::from_utf8(written.lock().unwrap().clone()).unwrap();
        assert!(commands.contains("UID MOVE 7"), "{commands}");
        for forbidden in ["COPY", "STORE", "EXPUNGE"] {
            assert!(!commands.contains(forbidden), "{commands}");
        }
    }
}

struct Folder(PathBuf);
impl Folder {
    fn new() -> Self {
        // Tests run in parallel in one process, and the clock of a Windows runner can give the same nanosecond twice:
        // a counter keeps every folder's name its own.
        static NEXT: std::sync::atomic::AtomicUsize = std::sync::atomic::AtomicUsize::new(0);
        let n = NEXT.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
        let stamp = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap();
        let path = std::env::temp_dir().join(format!("qamille-budget-{}-{}-{n}", std::process::id(), stamp.as_nanos()));
        std::fs::create_dir(&path).unwrap();
        Self(path)
    }
    fn budget(&self, user: &str, now: i64) -> Budget {
        Budget::for_test(&self.0, user, 100, now)
    }
}
impl Drop for Folder {
    fn drop(&mut self) { let _ = std::fs::remove_dir_all(&self.0); }
}

#[test]
fn cache_and_index_share_one_rolling_day_across_restarts_but_other_accounts_do_not() {
    let dir = Folder::new();
    let now = 86_390;
    {
        let cache = dir.budget("One@example.invalid", now);
        let mut reader = Meter::new(Cursor::new(vec![1; 61]), cache.clone());
        reader.read_exact(&mut [0; 61]).unwrap();
        let index = dir.budget("one@example.invalid", now + 30);
        assert!(index.reserve(40).is_err());
        assert!(dir.budget("two@example.invalid", now).reserve(100).is_ok());
    }
    let after_restart = dir.budget("one@example.invalid", now + 31);
    assert!(after_restart.reserve(40).is_err());
    after_restart.reserve(39).unwrap();
    assert!(dir.budget("one@example.invalid", now + 60).reserve(1).is_err());
    drop(after_restart);
    assert!(dir.budget("one@example.invalid", now + 86_399).reserve(100).is_err());
    dir.budget("one@example.invalid", now + 86_701).reserve(100).unwrap();
}

#[test]
fn an_underreported_message_and_a_failed_read_cannot_overdraw_the_account() {
    let dir = Folder::new();
    let budget = dir.budget("one@example.invalid", 10_000);
    budget.reserve(6).unwrap();
    let mut reader = Meter::new(Cursor::new(vec![1; 120]), budget);
    let mut data = Vec::new();
    assert!(reader.read_to_end(&mut data).is_err());
    assert_eq!(data.len(), 100);
    drop(reader);
    assert!(dir.budget("one@example.invalid", 10_100).reserve(1).is_err());
}

#[test]
fn concurrent_reservations_cannot_claim_the_same_bytes() {
    let dir = Folder::new();
    let barrier = Arc::new(std::sync::Barrier::new(2));
    let handles: Vec<_> = (0..2).map(|_| {
        let budget = dir.budget("one@example.invalid", 10_000);
        let barrier = barrier.clone();
        std::thread::spawn(move || {
            barrier.wait();
            let ok = budget.reserve(70).is_ok();
            barrier.wait();
            ok
        })
    }).collect();
    let successes = handles.into_iter().map(|h| h.join().unwrap()).filter(|ok| *ok).count();
    assert_eq!(successes, 1);
}

#[test]
fn the_index_checks_size_before_requesting_a_body() {
    use qamille::{application::indexing_ports::IndexSession, infrastructure::mail_index_source::metered_session, model::Email};
    let dir = Folder::new();
    let budget = Budget::for_test(&dir.0, "test@example.invalid", 4096, 10_000);
    let written = Arc::new(Mutex::new(Vec::new()));
    let wire = Wire(Cursor::new(concat!(
        "* OK hello\r\na1 OK logged in\r\n",
        "* CAPABILITY IMAP4rev1 X-GM-EXT-1\r\na2 OK caps\r\n",
        "* 1 EXISTS\r\n* OK [UIDVALIDITY 7] ok\r\na3 OK examined\r\n",
        "* 1 FETCH (UID 9 RFC822.SIZE 5000)\r\na4 OK sizes\r\n",
        "* BYE done\r\na5 OK logout\r\n",
    ).as_bytes().to_vec()), written.clone());
    let mut session = metered_session(wire, budget).unwrap();
    let email = Email { uid: Some(9), remote_uid_validity: Some(7), ..Email::default() };
    let results = session.contents(&[email], &std::sync::atomic::AtomicBool::new(false));
    let err = results[0].as_ref().err().unwrap();
    assert!(err.message.contains("daily limit"), "{err:?}");
    let commands = String::from_utf8(written.lock().unwrap().clone()).unwrap();
    assert!(commands.contains("RFC822.SIZE"), "{commands}");
    assert!(!commands.contains("BODY.PEEK"), "{commands}");
}

#[test]
fn a_missing_ledger_directory_cannot_disable_the_limit() {
    let dir = Folder::new();
    let budget = Budget::for_test(&dir.0.join("missing"), "test@example.invalid", 4096, 10_000);
    assert!(budget.reserve(1).unwrap_err().contains("unavailable"));
}

#[test]
fn over_budget_offline_sync_keeps_the_headers_and_never_asks_for_the_body() {
    use qamille::{infrastructure::metered_sync, model::Account};
    let dir = Folder::new();
    let budget = Budget::for_test(&dir.0, "test@example.invalid", 4096, 10_000);
    let written = Arc::new(Mutex::new(Vec::new()));
    let header = "From: test@example.invalid\r\nSubject: Available online\r\n\r\n";
    let replies = format!(concat!(
        "* OK hello\r\na1 OK logged in\r\na2 OK listed\r\n",
        "* 1 EXISTS\r\n* OK [UIDVALIDITY 7] ok\r\na3 OK examined\r\n",
        "* SEARCH 9\r\na4 OK searched\r\n",
        "* 1 FETCH (UID 9 FLAGS () RFC822.SIZE 5000 BODY[HEADER] {{{}}}\r\n{})\r\na5 OK fetched\r\n"
    ), header.len(), header);
    let wire = Wire(Cursor::new(replies.into_bytes()), written.clone());
    let mut account = Account { id: 2, ..Default::default() };
    account.storage_policy.keep_all_offline = true;
    let sync = metered_sync(wire, budget, &account, &dir.0).unwrap();
    assert!(!sync.offline_complete);
    assert!(sync.notice.unwrap().contains("daily limit"));
    assert_eq!(sync.batch.emails.len(), 1);
    assert!(sync.batch.emails[0].remote_only);
    assert_eq!(sync.batch.emails[0].subject, "Available online");
    let commands = String::from_utf8(written.lock().unwrap().clone()).unwrap();
    assert!(commands.contains("BODY.PEEK[HEADER]"), "{commands}");
    assert!(!commands.contains("BODY.PEEK[]"), "{commands}");
}
