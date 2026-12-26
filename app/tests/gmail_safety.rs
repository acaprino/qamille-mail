//! Scripted IMAP only. No account or network is required.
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
        let client = imap::Client::new(Wire(Cursor::new(raw.into_bytes()), written.clone()));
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
        let stamp = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap();
        let path = std::env::temp_dir().join(format!("qamille-budget-{}-{}", std::process::id(), stamp.as_nanos()));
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
