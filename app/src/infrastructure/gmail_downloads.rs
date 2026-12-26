//! A shared 24-hour allowance for Gmail background IMAP reads.
//! Reserve credit before reading, so two workers or a restart cannot spend
//! the same bytes. Only unused credit is returned when a session closes.
use crate::model::{Account, Store, now_ts};
use rusqlite::{Connection, TransactionBehavior, params};
use sha2::{Digest, Sha256};
use std::{
    io::{self, Read, Write},
    path::{Path, PathBuf},
    sync::{Arc, Mutex},
};

// Google publishes 2,500 MB/day for Workspace. Keep 500 MB for interactive
// use and other clients. Their traffic is not observable in this workspace.
const LIMIT: u64 = 2_000_000_000;
const BLOCK: u64 = 256 * 1024;
const SLOT: i64 = 300;
const DAY: i64 = 86_400;
pub(crate) const PAUSED: &str = "Gmail background downloads are paused for the daily limit. They will resume automatically.";
const UNAVAILABLE: &str = "Gmail background downloads are paused because the download counter is unavailable.";

#[derive(Clone)]
pub struct Budget(Arc<Mutex<Credit>>);

struct Credit {
    path: PathBuf,
    mailbox: String,
    limit: u64,
    slot: i64,
    left: u64,
    #[cfg(feature = "test-support")]
    clock: Option<i64>,
}

impl Credit {
    fn now(&self) -> i64 {
        #[cfg(feature = "test-support")]
        if let Some(now) = self.clock { return now; }
        now_ts()
    }

    fn open(&self) -> rusqlite::Result<Connection> {
        let db = Connection::open(&self.path)?;
        db.busy_timeout(std::time::Duration::from_secs(3))?;
        db.execute_batch("CREATE TABLE IF NOT EXISTS downloads (
            mailbox TEXT NOT NULL, slot INTEGER NOT NULL,
            bytes INTEGER NOT NULL CHECK (bytes >= 0),
            PRIMARY KEY (mailbox, slot))")?;
        Ok(db)
    }

    fn refund(&mut self) -> rusqlite::Result<()> {
        if self.left != 0 {
            self.open()?.execute(
                "UPDATE downloads SET bytes = bytes - ?3 WHERE mailbox = ?1 AND slot = ?2 AND bytes >= ?3",
                params![self.mailbox, self.slot, self.left as i64],
            )?;
            self.left = 0;
        }
        Ok(())
    }

    fn allocate(&mut self, amount: u64) -> rusqlite::Result<bool> {
        let slot = self.now().div_euclid(SLOT);
        if slot != self.slot {
            self.refund()?;
            self.slot = slot;
        }
        if amount <= self.left { return Ok(true); }
        let needed = amount - self.left;
        let mut db = self.open()?;
        let tx = db.transaction_with_behavior(TransactionBehavior::Immediate)?;
        // Keep the entire bucket overlapping the start of the rolling day.
        // A clock rollback cannot make future reservations disappear.
        tx.execute("DELETE FROM downloads WHERE slot < ?1", [slot - DAY / SLOT])?;
        let used: i64 = tx.query_row("SELECT COALESCE(SUM(bytes), 0) FROM downloads WHERE mailbox = ?1",
            [&self.mailbox], |row| row.get(0))?;
        let available = self.limit.saturating_sub(used as u64);
        if needed > available { return Ok(false); }
        let grant = needed.max(BLOCK).min(available);
        tx.execute("INSERT INTO downloads(mailbox, slot, bytes) VALUES (?1, ?2, ?3)
            ON CONFLICT(mailbox, slot) DO UPDATE SET bytes = bytes + excluded.bytes",
            params![self.mailbox, slot, grant as i64])?;
        tx.commit()?;
        self.left += grant;
        Ok(true)
    }

    fn ensure(&mut self, amount: u64) -> Result<(), &'static str> {
        match self.allocate(amount) {
            Ok(true) => Ok(()),
            Ok(false) => Err(PAUSED),
            Err(_) => Err(UNAVAILABLE),
        }
    }
}

impl Drop for Credit {
    fn drop(&mut self) {
        // If a write fails, the unused reservation stays charged until expiry.
        let _ = self.refund();
    }
}

impl Budget {
    fn new(root: &Path, user: &str, limit: u64) -> Self {
        let mailbox = format!("{:x}", Sha256::digest(user.trim().to_ascii_lowercase().as_bytes()));
        Self(Arc::new(Mutex::new(Credit {
            path: root.join("gmail-downloads.sqlite3"), mailbox, limit: limit.min(i64::MAX as u64), slot: 0, left: 0,
            #[cfg(feature = "test-support")]
            clock: None,
        })))
    }

    pub(super) fn for_account(account: &Account) -> Self {
        let user = if account.username.trim().is_empty() { &account.email } else { &account.username };
        Self::new(&Store::data_dir(), user, LIMIT)
    }

    #[cfg(feature = "test-support")]
    pub fn for_test(root: &Path, user: &str, limit: u64, now: i64) -> Self {
        let budget = Self::new(root, user, limit);
        budget.0.lock().unwrap().clock = Some(now);
        budget
    }

    pub fn reserve(&self, bytes: u64) -> Result<(), String> {
        self.0.lock().map_err(|_| UNAVAILABLE)?.ensure(bytes).map_err(str::to_owned)
    }
}

/// Wrap the decrypted IMAP stream below the buffer shared by imap and
/// Gmail extensions. Metadata, literals and partial replies count once.
pub struct Meter<T> {
    pub(super) inner: T,
    budget: Budget,
}

impl<T> Meter<T> {
    pub fn new(inner: T, budget: Budget) -> Self { Self { inner, budget } }
}

impl<T: Read> Read for Meter<T> {
    fn read(&mut self, out: &mut [u8]) -> io::Result<usize> {
        if out.is_empty() { return Ok(0); }
        let mut credit = self.budget.0.lock().map_err(|_| io::Error::other(UNAVAILABLE))?;
        credit.ensure(1).map_err(io::Error::other)?;
        let len = out.len().min(credit.left as usize);
        let n = self.inner.read(&mut out[..len])?;
        credit.left -= n as u64;
        Ok(n)
    }
}

impl<T: Write> Write for Meter<T> {
    fn write(&mut self, bytes: &[u8]) -> io::Result<usize> { self.inner.write(bytes) }
    fn flush(&mut self) -> io::Result<()> { self.inner.flush() }
}
