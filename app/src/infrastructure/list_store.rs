//! The pages of a list read from SQLite (`domain::listing`): the conversations from the rows kept for
//! each view (`sqlite_conversations.sql`), the single messages from the ones at a glance
//! (`sqlite_glances.sql`). An index gives them in the order of the list, so a page reads its own rows
//! and the totals read the index: no message is read here.
use super::{
    glance_store,
    sqlite_messages::OWNERS,
    sqlite_store::{Cur, db},
};
use crate::{
    application::AppResult,
    domain::{
        conversation::View,
        glance::{SECTION, mark},
        listing::{Conversation, Found, List, Place, Rows, Totals},
        rules::Section,
    },
};
use rusqlite::{Connection, params_from_iter, types::Value};
use std::collections::HashMap;

/// The values of a statement while it is written. Its text is the same for the same kind of list, so the
/// connection keeps it prepared.
#[derive(Clone, Default)]
struct Values(Vec<Value>);
impl Values {
    /// The name of `value` in the statement.
    fn put(&mut self, value: impl Into<Value>) -> String {
        self.0.push(value.into());
        format!("?{}", self.0.len())
    }
    fn numbers(&mut self, numbers: &[i64]) -> AppResult<String> {
        let list = serde_json::to_string(numbers)?;
        Ok(format!("(SELECT value FROM json_each({}))", self.put(list)))
    }
}

struct Statement {
    sql: String,
    values: Values,
}
impl Statement {
    fn all<T>(self, connection: &Connection, read: fn(&mut Cur) -> rusqlite::Result<T>) -> AppResult<Vec<T>> {
        connection
            .prepare_cached(&self.sql)
            .and_then(|mut statement| {
                statement.query_map(params_from_iter(self.values.0), |row| read(&mut Cur::new(row)))?.collect()
            })
            .map_err(db)
    }
}

/// The accounts to look at; `None` while the archive does not keep the lists of one of them.
fn owners(connection: &Connection, accounts: Option<&[u32]>) -> AppResult<Option<Vec<u32>>> {
    if !glance_store::ready(connection)? {
        return Ok(None);
    }
    let owners = match accounts {
        Some(accounts) => accounts.to_vec(),
        None => Statement { sql: OWNERS.into(), values: Values::default() }.all(connection, |c| c.get())?,
    };
    let mut values = Values::default();
    let these = values.numbers(&owners.iter().map(|id| i64::from(*id)).collect::<Vec<_>>())?;
    let sql = format!(
        "SELECT value FROM {these} WHERE NOT EXISTS (SELECT 1 FROM conversation_state WHERE account_id = value AND status = 'ready') \
         AND EXISTS (SELECT 1 FROM emails WHERE account_id = value) LIMIT 1"
    );
    let unready = Statement { sql, values }.all(connection, |c| c.get::<i64>())?;
    Ok(unready.is_empty().then_some(owners))
}

pub(super) fn ready(connection: &Connection, accounts: Option<&[u32]>) -> AppResult<bool> {
    Ok(owners(connection, accounts)?.is_some())
}

/// The rows of a list for one account.
struct Source {
    table: &'static str,
    conditions: Vec<String>,
    values: Values,
    /// Its order, and the number of its conversation where the table has it.
    date: &'static str,
    id: &'static str,
    number: &'static str,
    unread: String,
    priority: String,
}
impl Source {
    fn new(list: &List, account: u32, except: &[i64]) -> AppResult<Self> {
        let mut values = Values::default();
        let mut conditions = vec![format!("account_id = {}", values.put(account))];
        let priority = Section::Priority;
        if list.threads {
            conditions.push(format!("view_key = {}", values.put(list.view.key())));
            conditions.push(format!("conversation_id NOT IN {}", values.numbers(except)?));
            return Ok(Self {
                table: "conversation_rows",
                conditions,
                values,
                date: "sort_date",
                id: "head_id",
                number: "conversation_id",
                unread: "unread".into(),
                priority: format!("unread > 0 AND section = '{}'", priority.label()),
            });
        }
        let (table, shown) = shows(list, &mut values);
        conditions.extend(shown);
        conditions.push(format!("id NOT IN {}", values.numbers(except)?));
        let unread = format!("marks & {} = 0", mark::READ);
        Ok(Self {
            table,
            conditions,
            values,
            date: "COALESCE(returned_at, date)",
            id: "id",
            number: "0",
            priority: format!("{unread} AND marks >> {SECTION} = {}", priority.rank()),
            unread,
        })
    }
    fn statement(&self, what: &str, more: &[String], end: &str, values: Values) -> Statement {
        let conditions: Vec<&str> = self.conditions.iter().chain(more).map(String::as_str).collect();
        Statement { sql: format!("SELECT {what} FROM {} WHERE {} {end}", self.table, conditions.join(" AND ")), values }
    }
    /// The rows after `place`, or the ones before with its own.
    fn beside(&self, place: Place, after: bool, values: &mut Values) -> [String; 2] {
        let (date, id) = (self.date, self.id);
        let (than, or) = if after { ("<", "<") } else { (">", ">=") };
        let at = values.put(place.date);
        // An id above `i64::MAX` is negative here, and comes first as it does in Rust.
        let (high, low) = (values.put(i64::from((place.id as i64) < 0)), values.put(place.id as i64));
        // The first condition alone is where the index starts.
        [format!("{date} {than}= {at}"), format!("({date} {than} {at} OR ({id} < 0, {id}) {or} ({high}, {low}))")]
    }
    fn page(&self, after: Option<Place>, count: usize) -> Statement {
        let mut values = self.values.clone();
        let more = after.map(|place| self.beside(place, true, &mut values)).into_iter().flatten().collect::<Vec<_>>();
        let (date, id) = (self.date, self.id);
        let limit = values.put(i64::try_from(count).unwrap_or(i64::MAX));
        let end = format!("ORDER BY {date} DESC, ({id} < 0) DESC, {id} DESC LIMIT {limit}");
        self.statement(&format!("{date}, {id}, account_id, {}", self.number), &more, &end, values)
    }
    fn totals(&self) -> Statement {
        self.statement(&format!("count(*), sum({}), sum({})", self.unread, self.priority), &[], "", self.values.clone())
    }
    /// How many rows there are up to `place`.
    fn before(&self, place: Place) -> Statement {
        let mut values = self.values.clone();
        let more = self.beside(place, false, &mut values);
        self.statement("count(*)", &more, "", values)
    }
}

/// `View::holds` in SQL, and where to look: the few messages with a date or a task, and the sent ones, are in a
/// partial index, used only where its own condition is repeated.
fn shows(list: &List, values: &mut Values) -> (&'static str, Vec<String>) {
    const TIMED_ONLY: &str = "message_glances INDEXED BY message_glances_timed";
    const KEPT_ONLY: &str = "message_glances INDEXED BY message_glances_kept";
    const SENT_ONLY: &str = "message_glances INDEXED BY message_glances_sent";
    const LIVE: &str = "folder NOT IN ('Trash', 'Spam')";
    const TIMED: &str = "(snoozed_until IS NOT NULL OR reminder_at IS NOT NULL)";
    let undone = format!("marks & {} = 0", mark::DONE);
    match list.view {
        View::Inbox => {
            let now = values.put(list.now);
            let conditions = vec![
                "folder = 'Inbox' COLLATE NOCASE".into(),
                "folder = 'Inbox'".into(),
                undone,
                format!("(snoozed_until IS NULL OR snoozed_until <= {now})"),
                format!("(reminder_at IS NULL OR reminder_at <= {now})"),
            ];
            ("message_glances", conditions)
        }
        View::Waiting => (TIMED_ONLY, vec![TIMED.into(), "reminder_at IS NOT NULL".into(), undone, LIVE.into()]),
        View::Tasks => {
            let kept = format!("marks & {} <> 0", mark::PINNED | mark::TASK);
            (KEPT_ONLY, vec![kept, format!("marks & {} <> 0", mark::TASK), undone, LIVE.into()])
        }
        View::Snoozed => {
            (TIMED_ONLY, vec![TIMED.into(), format!("snoozed_until > {}", values.put(list.now)), LIVE.into()])
        }
        View::Label(label) => {
            let label = values.put(label.to_owned());
            let labelled = format!("id IN (SELECT email_id FROM email_labels WHERE label = {label})");
            ("message_glances", vec![labelled, LIVE.into()])
        }
        View::Folder(folder) if folder.eq_ignore_ascii_case("Sent") => {
            (SENT_ONLY, vec![format!("marks & {} <> 0", mark::SENT)])
        }
        View::Folder(folder) => {
            ("message_glances", vec![format!("folder = {} COLLATE NOCASE", values.put(folder.to_owned()))])
        }
    }
}

/// See `MessageSource::rows`.
pub(super) fn rows(
    connection: &Connection,
    accounts: Option<&[u32]>,
    list: &List,
    after: Option<Place>,
    count: usize,
    apart: &[u64],
) -> AppResult<Option<Rows>> {
    // No list by conversation is kept for the whole Inbox folder (`conversation::views`).
    if list.threads && matches!(list.view, View::Folder(folder) if folder.eq_ignore_ascii_case("Inbox")) {
        return Ok(None);
    }
    let Some(owners) = owners(connection, accounts)? else { return Ok(None) };
    let mut except: Vec<i64> = apart.iter().map(|id| *id as i64).collect();
    if list.threads {
        except = moved(connection, &owners, list.now, &except)?;
    }
    let size = |count: i64| usize::try_from(count).unwrap_or_default();
    let mut found = Rows::default();
    for account in owners {
        let source = Source::new(list, account, &except)?;
        found.rows.extend(source.page(after, count).all(connection, |c| {
            Ok(Found { place: Place { date: c.get()?, id: c.big()? }, account_id: c.get()?, conversation: c.get()? })
        })?);
        // A sum of nothing is NULL.
        for [rows, unread, priority] in source.totals().all(connection, |c| {
            Ok([c.get()?, c.get::<Option<i64>>()?.unwrap_or_default(), c.get::<Option<i64>>()?.unwrap_or_default()])
        })? {
            found.totals.add(Totals { rows: size(rows), unread: size(unread), priority: size(priority) });
        }
        if let Some(place) = after {
            for rows in source.before(place).all(connection, |c| c.get::<i64>())? {
                found.before += size(rows);
            }
        }
    }
    if list.threads {
        found.apart = except;
    } else {
        let ids: Vec<u64> = found.rows.iter().map(|row| row.place.id).collect();
        let numbers = conversations_of(connection, &ids)?;
        for row in &mut found.rows {
            row.conversation = numbers.get(&row.place.id).copied().unwrap_or_default();
        }
    }
    Ok(Some(found))
}

/// The conversations whose rows are not to be used at `now`: those of `messages`, and those whose snooze
/// or reminder is over and that `conversation_store::advance` has not moved yet.
fn moved(connection: &Connection, owners: &[u32], now: i64, messages: &[i64]) -> AppResult<Vec<i64>> {
    let mut values = Values::default();
    let these = values.numbers(&owners.iter().map(|id| i64::from(*id)).collect::<Vec<_>>())?;
    let (now, messages) = (values.put(now), values.numbers(messages)?);
    let sql = format!(
        "SELECT conversation_id FROM conversations WHERE next_change_at <= {now} AND +account_id IN {these} \
         UNION ALL SELECT conversation_id FROM conversation_members WHERE account_id IN {these} AND email_id IN {messages}"
    );
    let mut moved = Statement { sql, values }.all(connection, |c| c.get::<i64>())?;
    moved.sort_unstable();
    moved.dedup();
    Ok(moved)
}

/// The number of the conversation of each of these messages.
pub(super) fn conversations_of(connection: &Connection, ids: &[u64]) -> AppResult<HashMap<u64, i64>> {
    if ids.is_empty() {
        return Ok(HashMap::new());
    }
    let mut values = Values::default();
    let these = values.numbers(&ids.iter().map(|id| *id as i64).collect::<Vec<_>>())?;
    let sql = format!(
        "SELECT m.email_id, m.conversation_id FROM {these} n CROSS JOIN emails e ON e.id = n.value \
         CROSS JOIN conversation_members m ON m.account_id = e.account_id AND m.email_id = e.id"
    );
    Ok(Statement { sql, values }.all(connection, |c| Ok((c.big()?, c.get()?)))?.into_iter().collect())
}

/// These conversations by their numbers, without the ones that ended.
pub(super) fn conversations(connection: &Connection, numbers: &[i64]) -> AppResult<Vec<(i64, Conversation)>> {
    if numbers.is_empty() {
        return Ok(Vec::new());
    }
    let mut values = Values::default();
    let these = values.numbers(numbers)?;
    let of = format!("FROM {these} n CROSS JOIN conversations c ON c.conversation_id = n.value");
    let mut found: HashMap<i64, Conversation> =
        Statement { sql: format!("SELECT c.conversation_id, c.anchor_id, c.content_revision {of}"), values: values.clone() }
            .all(connection, |c| {
                let (number, anchor, revision) = (c.get::<i64>()?, c.big()?, c.get::<i64>()?);
                // A number is never used again, so the two together say one state of one conversation.
                Ok((number, Conversation { anchor, revision: format!("{number}.{revision}"), messages: Vec::new() }))
            })?
            .into_iter()
            .collect();
    let sql = format!(
        "SELECT m.conversation_id, m.email_id {of} \
         CROSS JOIN conversation_members m ON m.account_id = c.account_id AND m.conversation_id = c.conversation_id \
         CROSS JOIN emails e ON e.account_id = m.account_id AND e.id = m.email_id ORDER BY e.seq"
    );
    for (number, id) in (Statement { sql, values }).all(connection, |c| Ok((c.get::<i64>()?, c.big()?)))? {
        if let Some(conversation) = found.get_mut(&number) {
            conversation.messages.push(id);
        }
    }
    Ok(numbers.iter().filter_map(|number| Some((*number, found.remove(number)?))).collect())
}

/// How SQLite would read a page, one line for each step of each statement.
#[cfg(feature = "test-support")]
pub(super) fn plan(connection: &Connection, account: u32, list: &List, after: Option<Place>) -> AppResult<Vec<String>> {
    let source = Source::new(list, account, &[])?;
    let mut statements = vec![source.page(after, 61), source.totals()];
    statements.extend(after.map(|place| source.before(place)));
    let mut steps = Vec::new();
    for Statement { sql, values } in statements {
        let explained = Statement { sql: format!("EXPLAIN QUERY PLAN {sql}"), values };
        steps.extend(explained.all(connection, |c| {
            let (_, _, _) = (c.get::<i64>()?, c.get::<i64>()?, c.get::<i64>()?);
            c.get::<String>()
        })?);
    }
    Ok(steps)
}
