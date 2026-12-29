//! The messages at a glance kept in SQLite (`sqlite_glances.sql`, `domain::glance`).
//!
//! `follow` writes them in the transaction that writes the messages. `advance` makes those of an
//! archive that has none, a batch for each short transaction, and continues where it stopped; until it
//! ends, `each` gives nothing and the readers look at the messages.
use super::sqlite_store::{Cur, db, meta, put_meta};
use crate::{
    application::AppResult,
    domain::{
        emails::Which,
        glance::{Glance, RULES, mark},
    },
    model::Email,
};
use rusqlite::Connection;

pub(super) const SCHEMA: &str = include_str!("sqlite_glances.sql");
/// How far `advance` got: the version of the rules, then the last `emails.seq` read or `ready`.
const PROGRESS: &str = "message_glances";

#[derive(PartialEq)]
enum Progress {
    Ready,
    After(i64),
}

/// `None`: this database does not keep them.
fn progress(connection: &Connection) -> AppResult<Option<Progress>> {
    let Some(value) = meta(connection, PROGRESS)? else { return Ok(None) };
    let place = value.split_once(':').filter(|(rules, _)| *rules == RULES.to_string()).map(|(_, place)| place);
    Ok(Some(match place {
        Some("ready") => Progress::Ready,
        place => Progress::After(place.and_then(|place| place.parse().ok()).unwrap_or(0)),
    }))
}
fn set_progress(connection: &Connection, progress: Progress) -> AppResult<()> {
    let place = match progress {
        Progress::Ready => "ready".to_owned(),
        Progress::After(seq) => seq.to_string(),
    };
    put_meta(connection, PROGRESS, &format!("{RULES}:{place}"))
}

/// After the tables were made: an archive without messages has all its rows.
pub(super) fn start(connection: &Connection) -> AppResult<()> {
    if meta(connection, PROGRESS)?.is_some() {
        return Ok(());
    }
    let empty: bool =
        connection.query_row("SELECT NOT EXISTS (SELECT 1 FROM emails)", [], |row| row.get(0)).map_err(db)?;
    set_progress(connection, if empty { Progress::Ready } else { Progress::After(0) })
}

/// Whether every message has its row.
pub(super) fn ready(connection: &Connection) -> AppResult<bool> {
    Ok(progress(connection)? == Some(Progress::Ready))
}
/// Whether there is a batch to make. A database left in an older shape waits: the older Qamille that shares it
/// would make every row again by its own rules, and this one by these, without end.
pub(super) fn pending(connection: &Connection) -> AppResult<bool> {
    Ok(matches!(progress(connection)?, Some(Progress::After(_))) && current(connection)?)
}
/// Whether the database has the shape these rules came with (schema 14).
fn current(connection: &Connection) -> AppResult<bool> {
    connection
        .query_row("SELECT EXISTS (SELECT 1 FROM sqlite_master WHERE name = 'message_glances_sent')", [], |row| row.get(0))
        .map_err(db)
}

fn write(connection: &Connection, email: &Email) -> AppResult<()> {
    let glance = Glance::of(email);
    let Glance { id, account_id, folder, date, marks, returned_at, snoozed_until, reminder_at, global_id, uid, uid_validity, content, index_version, retry_at, .. } =
        glance;
    connection
        .prepare_cached(
            "INSERT OR REPLACE INTO message_glances (account_id, id, folder, date, marks, returned_at, snoozed_until, \
             reminder_at, global_id, uid, uid_validity, content, index_version, retry_at, bytes) \
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15)",
        )
        .and_then(|mut statement| {
            statement.execute((
                account_id,
                id as i64,
                folder,
                date,
                marks,
                returned_at,
                snoozed_until,
                reminder_at,
                global_id.map(|id| id as i64),
                uid,
                uid_validity,
                content as i64,
                index_version,
                retry_at,
                i64::try_from(glance.bytes()).unwrap_or(i64::MAX),
            ))
        })
        .map_err(db)?;
    Ok(())
}

/// Brings the rows up to a write of mail: the messages it wrote, and those it took out or moved to
/// another account.
pub(super) fn follow<'a>(
    connection: &Connection,
    gone: impl Iterator<Item = &'a Email>,
    written: impl Iterator<Item = &'a Email>,
) -> AppResult<()> {
    if progress(connection)?.is_none() {
        return Ok(());
    }
    for email in gone {
        connection
            .prepare_cached("DELETE FROM message_glances WHERE account_id = ?1 AND id = ?2")
            .and_then(|mut statement| statement.execute((email.account_id, email.id as i64)))
            .map_err(db)?;
    }
    for email in written {
        write(connection, email)?;
    }
    Ok(())
}

/// The next messages without their row, in store order.
pub(super) fn next(connection: &Connection, batch: usize) -> AppResult<Vec<(i64, u64)>> {
    let Some(Progress::After(seq)) = progress(connection)? else { return Ok(Vec::new()) };
    connection
        .prepare_cached("SELECT seq, id FROM emails WHERE seq > ?1 ORDER BY seq LIMIT ?2")
        .and_then(|mut statement| {
            statement.query_map((seq, batch as i64), |row| Ok((row.get(0)?, row.get::<_, i64>(1)? as u64)))?.collect()
        })
        .map_err(db)
}

/// Writes the rows of the messages that `next` gave; none ends the work.
pub(super) fn advance(connection: &Connection, last: Option<i64>, emails: &[Email]) -> AppResult<()> {
    for email in emails {
        write(connection, email)?;
    }
    set_progress(connection, last.map_or(Progress::Ready, Progress::After))
}

/// The pinned messages, or the ones with a snooze or a reminder, in store order; `accounts` as SQL. The
/// first condition is the one of a partial index.
pub(super) fn kept_query(accounts: Option<String>, which: &Which) -> String {
    let these = accounts.map(|accounts| format!("AND g.account_id IN ({accounts}) ")).unwrap_or_default();
    let (index, kept) = match which {
        Which::Pinned => ("kept", format!("g.marks & {} <> 0 AND g.marks & {} <> 0", mark::PINNED | mark::TASK, mark::PINNED)),
        _ => ("timed", "(g.snoozed_until IS NOT NULL OR g.reminder_at IS NOT NULL)".to_owned()),
    };
    format!(
        "SELECT g.id FROM message_glances g INDEXED BY message_glances_{index} CROSS JOIN emails e ON e.id = g.id \
         WHERE {kept} {these}ORDER BY e.seq"
    )
}

/// Gives every message of `accounts`; `false`, and none given, until all have their row.
pub(super) fn each(
    connection: &Connection,
    accounts: Option<&[u32]>,
    each: &mut dyn FnMut(&Glance),
) -> AppResult<bool> {
    if !ready(connection)? {
        return Ok(false);
    }
    let these = match accounts {
        Some(accounts) => {
            format!("WHERE account_id IN ({})", accounts.iter().map(u32::to_string).collect::<Vec<_>>().join(", "))
        }
        None => String::new(),
    };
    let mut statement = connection
        .prepare_cached(&format!(
            "SELECT id, account_id, folder, date, marks, bytes, returned_at, snoozed_until, reminder_at, global_id, \
             uid, uid_validity, content, index_version, retry_at FROM message_glances {these}"
        ))
        .map_err(db)?;
    let mut rows = statement.query([]).map_err(db)?;
    while let Some(row) = rows.next().map_err(db)? {
        read(&mut Cur::new(row), each).map_err(db)?;
    }
    Ok(true)
}
fn read(c: &mut Cur, each: &mut dyn FnMut(&Glance)) -> rusqlite::Result<()> {
    let mut glance = Glance::saved(c.big()?, c.get()?, c.text()?, c.get()?, c.get()?, c.big()?);
    glance.returned_at = c.get()?;
    glance.snoozed_until = c.get()?;
    glance.reminder_at = c.get()?;
    glance.global_id = c.opt_big()?;
    glance.uid = c.get()?;
    glance.uid_validity = c.get()?;
    glance.content = c.big()?;
    glance.index_version = c.get()?;
    glance.retry_at = c.get()?;
    each(&glance);
    Ok(())
}
