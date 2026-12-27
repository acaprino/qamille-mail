//! The people seen in the saved mail (`Correspondents`), kept between one question and the next: only
//! the messages that came since are read, and everything again when one left its account, or came among
//! the sent ones or left them. A name corrected in a message already read shows with the next start.
use super::sqlite_store::{Cur, db};
use crate::{
    application::AppResult,
    domain::{
        contact_view::Correspondents,
        glance::mark,
        model::Email,
    },
};
use rusqlite::Connection;
use std::{collections::BTreeMap, sync::Arc};

#[derive(Clone, Default)]
pub(super) struct Known {
    pub(super) people: Arc<Correspondents>,
    /// The last message read: its `emails.seq`, which another one takes when it goes away, and its id.
    last: Option<(i64, i64)>,
    /// How many messages there were in each account, and how many of them sent.
    messages: BTreeMap<u32, (i64, i64)>,
}

/// `known` brought up to the messages of `connection`, which has them all at a glance.
pub(super) fn follow(connection: &Connection, known: Known) -> AppResult<Known> {
    let messages: BTreeMap<u32, (i64, i64)> = connection
        .prepare_cached("SELECT account_id, count(*), sum(folder = 'Sent') FROM message_glances GROUP BY account_id")
        .and_then(|mut statement| statement.query_map([], |row| Ok((row.get(0)?, (row.get(1)?, row.get(2)?))))?.collect())
        .map_err(db)?;
    let same_last = match known.last {
        Some(last) => connection
            .prepare_cached("SELECT EXISTS (SELECT 1 FROM emails WHERE seq = ?1 AND id = ?2)")
            .and_then(|mut statement| statement.query_row(last, |row| row.get(0)))
            .map_err(db)?,
        None => false,
    };
    if same_last {
        let grown = read(connection, known)?;
        if grown.messages == messages {
            return Ok(grown);
        }
    }
    read(connection, Known::default())
}

fn read(connection: &Connection, mut known: Known) -> AppResult<Known> {
    // The columns before the body: the others would be read through it.
    let mut statement = connection
        .prepare_cached(
            "SELECT e.seq, e.id, g.marks, e.account_id, e.folder, e.from_name, e.from_addr, e.recipients_to, e.recipients_cc \
             FROM emails e CROSS JOIN message_glances g ON g.account_id = e.account_id AND g.id = e.id \
             WHERE e.seq > ?1 ORDER BY e.seq",
        )
        .map_err(db)?;
    let mut rows = statement.query([known.last.map_or(0, |(seq, _)| seq)]).map_err(db)?;
    while let Some(row) = rows.next().map_err(db)? {
        let mut c = Cur::new(row);
        let (last, marks, email) = (|| {
            let (last, marks): ((i64, i64), u32) = ((c.get()?, c.get()?), c.get()?);
            let email = Email {
                account_id: c.get()?,
                folder: c.get()?,
                from_name: c.get()?,
                from_addr: c.get()?,
                to: c.json()?,
                cc: c.json()?,
                ..Default::default()
            };
            rusqlite::Result::Ok((last, marks, email))
        })()
        .map_err(db)?;
        known.last = Some(last);
        let counted = known.messages.entry(email.account_id).or_default();
        counted.0 += 1;
        counted.1 += i64::from(email.folder == "Sent");
        // The receipts of a certified mailbox come from the provider, not from a person.
        if marks & mark::RECEIPT == 0 {
            Arc::make_mut(&mut known.people).add(&email);
        }
    }
    Ok(known)
}
