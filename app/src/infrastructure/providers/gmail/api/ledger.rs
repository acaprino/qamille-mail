//! What the Gmail API has cost in the last minute, and the pauses Google asked for. They stay in a file of the data
//! folder: a second process of Qamille counts with the first, and a restart does not end a pause. The mailboxes and the
//! Google projects are there as digests. Google's figures and their date are in docs/provider/gmail.md.
use super::refusal::Limited;
use crate::model::Account;
use rusqlite::{Connection, OptionalExtension, TransactionBehavior, params};
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use std::path::PathBuf;

/// Google's minute, and a second for the trip: it counts a request when it arrives.
const WINDOW: i64 = 61_000;
/// Units a minute for one mailbox in one project.
const MAILBOX: u32 = 6_000;
/// The half that work nobody waits for may use: the rest is always free for who opens a message.
const BACKGROUND: u32 = 3_000;
/// Units a minute for every mailbox of one project. Qamille sees only those of this computer.
const PROJECT: u32 = 1_200_000;
/// The longest pause Qamille chooses, the one for a limit of the day, and the longest it accepts from Google.
const LONGEST: i64 = 64_000;
const DAILY: i64 = 3_600_000;
const FARTHEST: i64 = 86_400_000;
/// How long the counts of the requests are kept: a month.
const DAY: i64 = 86_400_000;
const DAYS: i64 = 30;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Urgency {
    /// A person is waiting.
    Interactive,
    Background,
}

/// The mailbox that spends, and the Google project of its sign-in.
pub struct Payer {
    project: String,
    mailbox: String,
}
impl Payer {
    pub fn of(account: &Account) -> Self {
        let digest = |text: &str| format!("{:x}", Sha256::digest(text.as_bytes()));
        // `<project number>-<name>.apps.googleusercontent.com`: two clients of one project share its limits.
        let client = account.oauth_client_id.trim();
        let project = client.split_once('-').map(|(number, _)| number).filter(|number| number.bytes().all(|b| b.is_ascii_digit())).unwrap_or(client);
        Self { project: digest(project), mailbox: digest(&account.email.trim().to_lowercase()) }
    }
    pub fn mailbox(&self) -> &str {
        &self.mailbox
    }
    /// The name of what is paused: no mailbox, for all of them.
    fn paused(&self, of: Limited) -> String {
        match of {
            Limited::Project => String::new(),
            Limited::Mailbox => self.mailbox.clone(),
            Limited::Sending => format!("{} sends", self.mailbox),
        }
    }
}

/// Times are milliseconds since 1970.
#[derive(Debug, PartialEq)]
pub enum Turn {
    Now,
    Wait { until: i64, of: Limited },
}

pub struct Ledger(pub PathBuf);

impl Ledger {
    fn open(&self) -> rusqlite::Result<Connection> {
        let db = Connection::open(&self.0)?;
        db.busy_timeout(std::time::Duration::from_secs(3))?;
        db.execute_batch(
            "CREATE TABLE IF NOT EXISTS units (project TEXT NOT NULL, mailbox TEXT NOT NULL, at INTEGER NOT NULL, units INTEGER NOT NULL);
            CREATE TABLE IF NOT EXISTS pauses (project TEXT NOT NULL, mailbox TEXT NOT NULL, until INTEGER NOT NULL,
                strikes INTEGER NOT NULL, PRIMARY KEY (project, mailbox));
            CREATE TABLE IF NOT EXISTS asked (mailbox TEXT NOT NULL, day INTEGER NOT NULL, method TEXT NOT NULL, ended TEXT NOT NULL,
                requests INTEGER NOT NULL, units INTEGER NOT NULL, ms INTEGER NOT NULL, PRIMARY KEY (mailbox, day, method, ended));",
        )?;
        Ok(db)
    }

    /// Books `units` when nothing is in the way, or says when to ask again. What is booked is spent, whatever Google
    /// answers: a refused request counts too.
    pub fn take(&self, payer: &Payer, units: u32, sends: bool, urgency: Urgency, clock: impl FnOnce() -> i64) -> rusqlite::Result<Turn> {
        let mut db = self.open()?;
        let tx = db.transaction_with_behavior(TransactionBehavior::Immediate)?;
        // Read when its turn comes: an older time would take what another process booked meanwhile for the future.
        let now = clock();
        // What is later than now was written before the clock went back.
        tx.execute("DELETE FROM units WHERE at <= ?1 OR at > ?2", [now - WINDOW, now + 1000])?;
        tx.execute("DELETE FROM pauses WHERE until > ?1", [now + FARTHEST])?;
        for of in [Limited::Project, Limited::Mailbox, Limited::Sending].into_iter().take(if sends { 3 } else { 2 }) {
            let until: Option<i64> = tx
                .query_row("SELECT until FROM pauses WHERE project = ?1 AND mailbox = ?2 AND until > ?3", params![payer.project, payer.paused(of), now], |row| row.get(0))
                .optional()?;
            if let Some(until) = until {
                return Ok(Turn::Wait { until, of });
            }
        }
        let limit = if urgency == Urgency::Background { BACKGROUND } else { MAILBOX };
        for (limit, of) in [(limit, Limited::Mailbox), (PROJECT, Limited::Project)] {
            // From the newest back: the first that does not fit beside these units has to leave the minute.
            let over: Option<i64> = tx
                .query_row(
                    "SELECT at FROM (SELECT at, SUM(units) OVER (ORDER BY at DESC, rowid DESC) AS total FROM units
                        WHERE project = ?1 AND (?2 OR mailbox = ?3)) WHERE total + ?4 > ?5 ORDER BY at DESC LIMIT 1",
                    params![payer.project, of == Limited::Project, payer.mailbox, units, limit],
                    |row| row.get(0),
                )
                .optional()?;
            if let Some(at) = over {
                return Ok(Turn::Wait { until: at + WINDOW, of });
            }
        }
        tx.execute("INSERT INTO units (project, mailbox, at, units) VALUES (?1, ?2, ?3, ?4)", params![payer.project, payer.mailbox, now, units])?;
        tx.commit()?;
        Ok(Turn::Now)
    }

    /// Counts one request, by its day and by how it ended. It decides nothing: without it the request is good all the same.
    pub fn note(&self, payer: &Payer, method: &str, ended: &str, units: u32, ms: i64, now: i64) {
        let written = self.open().and_then(|db| {
            let day = now.div_euclid(DAY);
            db.execute("DELETE FROM asked WHERE day <= ?1", [day - DAYS])?;
            db.execute(
                "INSERT INTO asked (mailbox, day, method, ended, requests, units, ms) VALUES (?1, ?2, ?3, ?4, 1, ?5, ?6)
                    ON CONFLICT (mailbox, day, method, ended) DO UPDATE SET
                        requests = requests + 1, units = units + excluded.units, ms = ms + excluded.ms",
                params![payer.mailbox, day, method, ended, units, ms],
            )
        });
        if written.is_err() {
            eprintln!("Gmail API: a request was not counted");
        }
    }

    /// What the last month asked for this mailbox, by day, and the pauses it is in now.
    pub fn report(&self, payer: &Payer, now: i64) -> rusqlite::Result<(Vec<Value>, Vec<Value>)> {
        let db = self.open()?;
        let asked = db
            .prepare("SELECT day, method, ended, requests, units, ms FROM asked WHERE mailbox = ?1 ORDER BY day, method, ended")?
            .query_map([&payer.mailbox], |row| {
                let day = chrono::DateTime::from_timestamp_millis(row.get::<_, i64>(0)? * DAY).map(|day| day.format("%F").to_string());
                Ok(json!({"day": day, "method": row.get::<_, String>(1)?, "ended": row.get::<_, String>(2)?, "requests": row.get::<_, i64>(3)?,
                    "units": row.get::<_, i64>(4)?, "ms": row.get::<_, i64>(5)?}))
            })?
            .collect::<rusqlite::Result<_>>()?;
        let mut pauses = Vec::new();
        for (of, name) in [(Limited::Project, "project"), (Limited::Mailbox, "mailbox"), (Limited::Sending, "sending")] {
            let until: Option<i64> = db
                .query_row("SELECT until FROM pauses WHERE project = ?1 AND mailbox = ?2 AND until > ?3", params![payer.project, payer.paused(of), now], |row| row.get(0))
                .optional()?;
            pauses.extend(until.map(|until| json!({"of": name, "until_ms": until})));
        }
        Ok((asked, pauses))
    }

    /// Google refused for too much: when to ask again. Each refusal soon after a pause makes the next one twice as
    /// long, up to a minute; those that come during a pause are of the same trouble.
    pub fn pause(&self, payer: &Payer, of: Limited, daily: bool, asked: Option<i64>, now: i64) -> rusqlite::Result<i64> {
        let mailbox = payer.paused(of);
        let mut db = self.open()?;
        let tx = db.transaction_with_behavior(TransactionBehavior::Immediate)?;
        let (before, strikes): (i64, u32) = tx
            .query_row("SELECT until, strikes FROM pauses WHERE project = ?1 AND mailbox = ?2", [&payer.project, &mailbox], |row| Ok((row.get(0)?, row.get(1)?)))
            .optional()?
            .unwrap_or_default();
        let strikes = if before > now { strikes } else if now - before < WINDOW { strikes + 1 } else { 1 };
        let wait = if daily { DAILY } else { backoff(strikes) };
        let until = (now + wait).max(asked.unwrap_or_default()).max(before).min(now + FARTHEST);
        tx.execute(
            "INSERT INTO pauses (project, mailbox, until, strikes) VALUES (?1, ?2, ?3, ?4)
                ON CONFLICT (project, mailbox) DO UPDATE SET until = excluded.until, strikes = excluded.strikes",
            params![payer.project, mailbox, until, strikes],
        )?;
        tx.commit()?;
        Ok(until)
    }
}

/// 1, 2, 4… seconds and a little more, so that who was refused together does not come back together.
pub fn backoff(strikes: u32) -> i64 {
    let mut chance = [0; 2];
    let _ = getrandom::fill(&mut chance);
    (1000_i64 << strikes.saturating_sub(1).min(6)).min(LONGEST) + i64::from(u16::from_le_bytes(chance)) % 1000
}
