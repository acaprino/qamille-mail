//! The people seen in the saved mail (`Correspondents`), kept between one question and the next: only
//! the messages that came since are read, and everything again when one was taken out.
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
use std::sync::Arc;

#[derive(Clone, Default)]
pub(super) struct Known {
    pub(super) people: Arc<Correspondents>,
    /// The last `emails.seq` read, and how many messages there were.
    last: i64,
    messages: i64,
}

/// `known` brought up to the messages of `connection`, which has them all at a glance.
pub(super) fn follow(connection: &Connection, known: Known) -> AppResult<Known> {
    let messages: i64 = connection.query_row("SELECT count(*) FROM emails", [], |row| row.get(0)).map_err(db)?;
    let grown = read(connection, known)?;
    if grown.messages == messages { Ok(grown) } else { read(connection, Known::default()) }
}

fn read(connection: &Connection, mut known: Known) -> AppResult<Known> {
    // The columns before the body: the others would be read through it.
    let mut statement = connection
        .prepare_cached(
            "SELECT e.seq, g.marks, e.account_id, e.folder, e.from_name, e.from_addr, e.recipients_to, e.recipients_cc \
             FROM emails e CROSS JOIN message_glances g ON g.account_id = e.account_id AND g.id = e.id \
             WHERE e.seq > ?1 ORDER BY e.seq",
        )
        .map_err(db)?;
    let mut rows = statement.query([known.last]).map_err(db)?;
    while let Some(row) = rows.next().map_err(db)? {
        let mut c = Cur::new(row);
        let (seq, marks, email) = (|| {
            let (seq, marks): (i64, u32) = (c.get()?, c.get()?);
            let email = Email {
                account_id: c.get()?,
                folder: c.get()?,
                from_name: c.get()?,
                from_addr: c.get()?,
                to: c.json()?,
                cc: c.json()?,
                ..Default::default()
            };
            rusqlite::Result::Ok((seq, marks, email))
        })()
        .map_err(db)?;
        known.last = seq;
        known.messages += 1;
        // The receipts of a certified mailbox come from the provider, not from a person.
        if marks & mark::RECEIPT == 0 {
            Arc::make_mut(&mut known.people).add(&email);
        }
    }
    Ok(known)
}
