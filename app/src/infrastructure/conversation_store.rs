//! The conversations kept in SQLite (specification of 27 December 2026, section 2).
//!
//! The rules are those of `domain::conversation`; here they are applied to the messages a write
//! touched and to the conversations it can reach, and only the rows that differ are written.
//!
//! * `follow` runs inside the transaction that writes the messages: mail and conversations are
//!   committed together or not at all.
//! * `advance` builds the conversations of a mailbox that has none, a batch for each short
//!   transaction: it reads the messages by `emails.seq` and then repeats the changes that other
//!   writes recorded in `change_feed` meanwhile. It continues where it stopped after a crash.
//! * `verify` compares the result with the rules before `settle` declares it ready.
//!
//! All of it is derived from the messages and rebuilt from them. No text, vector or attachment is
//! read, no server is asked.
use super::{
    sqlite_messages::OWNERS,
    sqlite_store::{Cur, db},
};
use crate::{
    application::{AppError, AppResult},
    domain::{
        conversation::{self, link_keys},
        pec::PecInfo,
    },
    model::{Attachment, Email},
};
use rusqlite::{Connection, OptionalExtension, Params};
use std::collections::{BTreeMap, BTreeSet, HashMap};

pub(super) const SCHEMA: &str = include_str!("sqlite_conversations.sql");
/// The work of `index_jobs` that builds the conversations of an account, and the version of the rules it applies.
const JOB: &str = "conversations";
const RULES: i64 = 2;
/// The most messages of a new account whose conversations are made in the write that brings them.
const AT_ONCE: usize = 1_000;
/// How long a failed building waits, doubled at each attempt.
const RETRY_AFTER: i64 = 60;
const RETRY_AT_MOST: i64 = 86_400;

/// The messages of one account a write inserted, changed or removed, and whether what they say changed.
pub(super) type Touched = BTreeMap<u64, bool>;

/// What one step of the background work did.
#[derive(Debug, PartialEq, Eq)]
pub(super) enum Step {
    Idle,
    More,
    /// Every message was read and every change repeated: compare it, then `settle`.
    Verify { account: u32, generation: i64 },
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(super) enum Verdict {
    /// A write arrived after the last repeated change: repeat it first.
    Behind,
    Sound,
    Differs(&'static str),
}

struct State {
    generation: i64,
    ready: bool,
    after_seq: i64,
    feed_seq: i64,
}

#[derive(PartialEq)]
struct Member {
    conversation: i64,
    date: i64,
    parent: Option<u64>,
}

/// A row as it is stored.
#[derive(PartialEq)]
struct Saved {
    head: u64,
    date: i64,
    section: String,
    pinned: bool,
    done: bool,
    messages: i64,
    unread: i64,
    attachments: i64,
}
impl From<conversation::Row> for Saved {
    fn from(row: conversation::Row) -> Self {
        let conversation::Row { head, date, section, pinned, done, messages, unread, attachments } = row;
        Self {
            head,
            date,
            section: section.label().into(),
            pinned,
            done,
            messages: messages as i64,
            unread: unread as i64,
            attachments: attachments as i64,
        }
    }
}

/// A conversation as it was before the change.
struct Known {
    anchor: u64,
    next: Option<i64>,
    members: BTreeSet<u64>,
}

// ---------------------------------------------------------------------------
// Statements
// ---------------------------------------------------------------------------

fn execute(connection: &Connection, sql: &str, values: impl Params) -> AppResult<usize> {
    connection.prepare_cached(sql).and_then(|mut statement| statement.execute(values)).map_err(db)
}
fn one<T>(connection: &Connection, sql: &str, values: impl Params, read: fn(&mut Cur) -> rusqlite::Result<T>) -> AppResult<Option<T>> {
    connection
        .prepare_cached(sql)
        .and_then(|mut statement| statement.query_row(values, |row| read(&mut Cur::new(row))).optional())
        .map_err(db)
}
fn all<T>(connection: &Connection, sql: &str, values: impl Params, read: fn(&mut Cur) -> rusqlite::Result<T>) -> AppResult<Vec<T>> {
    connection
        .prepare_cached(sql)
        .and_then(|mut statement| statement.query_map(values, |row| read(&mut Cur::new(row)))?.collect())
        .map_err(db)
}
fn exists(connection: &Connection, sql: &str, values: impl Params) -> AppResult<bool> {
    Ok(one(connection, &format!("SELECT EXISTS ({sql})"), values, |c| c.get())?.unwrap_or(false))
}

/// Runs `work` so that its failure leaves the transaction as it was before it. A full disk is not a
/// failure of the conversations: it stops the whole write, as for the mail itself.
fn attempt<T>(connection: &Connection, work: impl FnOnce() -> AppResult<T>) -> AppResult<AppResult<T>> {
    connection.execute_batch("SAVEPOINT conversations").map_err(db)?;
    let result = work();
    if result.as_ref().is_err_and(|error| error.code == "disk_full") {
        return result.map(Ok);
    }
    if result.is_err() {
        connection.execute_batch("ROLLBACK TO conversations").map_err(db)?;
    }
    connection.execute_batch("RELEASE conversations").map_err(db)?;
    Ok(result)
}

// ---------------------------------------------------------------------------
// Messages
// ---------------------------------------------------------------------------

#[derive(Clone, Copy)]
enum Wanted {
    Message(u64),
    Conversation(i64),
}

/// Adds to `mail` the wanted messages of `account`, each with its `seq` and only what the rules read:
/// never the text, nor where the files are.
fn gather(connection: &Connection, account: u32, wanted: Wanted, mail: &mut BTreeMap<u64, (i64, Email)>) -> AppResult<()> {
    let (from, key) = match wanted {
        Wanted::Message(id) => ("emails e WHERE e.account_id = ?1 AND e.id = ?2", id as i64),
        Wanted::Conversation(id) => (
            "conversation_members m CROSS JOIN emails e ON e.account_id = m.account_id AND e.id = m.email_id \
             WHERE m.account_id = ?1 AND m.conversation_id = ?2",
            id,
        ),
    };
    let mut found = all(
        connection,
        &format!(
            "SELECT e.seq, e.account_id, e.id, e.folder, e.message_id, e.thread_id, e.in_reply_to, e.local_sent, e.date, e.read, \
             e.pinned, e.done, e.set_aside, e.category, e.snoozed_until, e.reminder_at, e.due, e.returned_at, \
             e.pec <> 'null', e.remote_labels FROM {from}"
        ),
        (account, key),
        |c| {
            Ok((
                c.get::<i64>()?,
                Email {
                    account_id: c.get()?,
                    id: c.big()?,
                    folder: c.get()?,
                    message_id: c.get()?,
                    thread_id: c.get()?,
                    in_reply_to: c.get()?,
                    local_sent: c.get()?,
                    date: c.get()?,
                    read: c.get()?,
                    pinned: c.get()?,
                    done: c.get()?,
                    set_aside: c.get()?,
                    category: c.name()?,
                    snoozed_until: c.get()?,
                    reminder_at: c.get()?,
                    due: c.get()?,
                    returned_at: c.get()?,
                    // The rules only ask whether the message is certified.
                    pec: c.get::<bool>()?.then(Box::<PecInfo>::default),
                    remote_labels: c.json()?,
                    ..Default::default()
                },
            ))
        },
    )?;
    let children = |table: &str| match wanted {
        Wanted::Message(_) => format!("{table} x WHERE x.email_id = ?2"),
        Wanted::Conversation(_) => format!(
            "conversation_members m CROSS JOIN {table} x ON x.email_id = m.email_id WHERE m.account_id = ?1 AND m.conversation_id = ?2"
        ),
    };
    let labels = all(
        connection,
        &format!("SELECT x.email_id, x.label FROM {} ORDER BY x.email_id, x.position", children("email_labels")),
        (account, key),
        |c| Ok((c.big()?, c.get::<String>()?)),
    )?;
    let files = all(
        connection,
        &format!("SELECT x.email_id, x.name, x.mime FROM {} AND x.position >= 0 ORDER BY x.email_id, x.position", children("attachments")),
        (account, key),
        |c| Ok((c.big()?, Attachment { id: 0, name: c.get()?, size: 0, mime: c.get()?, path: None, inline_text: None })),
    )?;
    if !labels.is_empty() || !files.is_empty() {
        let mut at: HashMap<u64, &mut Email> = found.iter_mut().map(|(_, email)| (email.id, email)).collect();
        for (id, label) in labels {
            if let Some(email) = at.get_mut(&id) {
                email.labels.push(label);
            }
        }
        for (id, file) in files {
            if let Some(email) = at.get_mut(&id) {
                email.attachments.push(file);
            }
        }
    }
    mail.extend(found.into_iter().map(|(seq, email)| (email.id, (seq, email))));
    Ok(())
}

/// The messages in the order they were stored, on which the name of a group depends.
fn stored_order(mail: &BTreeMap<u64, (i64, Email)>) -> Vec<&Email> {
    let mut ordered: Vec<_> = mail.values().collect();
    ordered.sort_by_key(|(seq, _)| *seq);
    ordered.into_iter().map(|(_, email)| email).collect()
}

fn keys_of(email: &Email) -> BTreeSet<String> {
    link_keys(&email.message_id, &email.thread_id).map(str::to_owned).collect()
}

fn members(connection: &Connection, account: u32, conversation: i64) -> AppResult<Vec<(u64, Member)>> {
    all(
        connection,
        "SELECT email_id, conversation_id, date, parent_id FROM conversation_members WHERE account_id = ?1 AND conversation_id = ?2",
        (account, conversation),
        |c| Ok((c.big()?, Member { conversation: c.get()?, date: c.get()?, parent: c.opt_big()? })),
    )
}

fn saved_keys(connection: &Connection, account: u32, conversation: i64) -> AppResult<BTreeMap<u64, BTreeSet<String>>> {
    let mut keys: BTreeMap<u64, BTreeSet<String>> = BTreeMap::new();
    for (id, key) in all(
        connection,
        "SELECT k.email_id, k.link_key FROM conversation_members m \
         CROSS JOIN conversation_keys k ON k.account_id = m.account_id AND k.email_id = m.email_id \
         WHERE m.account_id = ?1 AND m.conversation_id = ?2",
        (account, conversation),
        |c| Ok((c.big()?, c.get::<String>()?)),
    )? {
        keys.entry(id).or_default().insert(key);
    }
    Ok(keys)
}

fn saved_rows(connection: &Connection, account: u32, conversation: i64) -> AppResult<BTreeMap<String, Saved>> {
    Ok(all(
        connection,
        "SELECT view_key, head_id, sort_date, section, pinned, done, messages, unread, attachments \
         FROM conversation_rows WHERE account_id = ?1 AND conversation_id = ?2",
        (account, conversation),
        |c| {
            Ok((
                c.get::<String>()?,
                Saved {
                    head: c.big()?,
                    date: c.get()?,
                    section: c.get()?,
                    pinned: c.get()?,
                    done: c.get()?,
                    messages: c.get()?,
                    unread: c.get()?,
                    attachments: c.get()?,
                },
            ))
        },
    )?
    .into_iter()
    .collect())
}

fn rows_of(part: &[&Email], now: i64) -> BTreeMap<String, Saved> {
    conversation::rows(part, now).into_iter().map(|(view, row)| (view, row.into())).collect()
}

// ---------------------------------------------------------------------------
// The conversations a change can reach
// ---------------------------------------------------------------------------

/// Puts in order the conversations of the `touched` messages, those their keys now lead to and
/// those `named`. The others cannot have changed.
///
/// shortcut: a conversation is read and compared whole, so a write to one of thousands of messages
/// costs in proportion; build it in batches of its own when a real mailbox shows writes over 250 ms.
fn refresh(connection: &Connection, account: u32, touched: &Touched, named: &[i64], now: i64) -> AppResult<()> {
    let mut mail = BTreeMap::new();
    for id in touched.keys() {
        gather(connection, account, Wanted::Message(*id), &mut mail)?;
    }
    let mut reached: BTreeSet<i64> = named.iter().copied().collect();
    for id in touched.keys() {
        reached.extend(one(
            connection,
            "SELECT conversation_id FROM conversation_members WHERE account_id = ?1 AND email_id = ?2",
            (account, *id as i64),
            |c| c.get::<i64>(),
        )?);
    }
    // All the messages with one key are in one conversation: the first says which.
    for (_, email) in mail.values() {
        for key in link_keys(&email.message_id, &email.thread_id) {
            reached.extend(one(
                connection,
                "SELECT m.conversation_id FROM conversation_keys k \
                 CROSS JOIN conversation_members m ON m.account_id = k.account_id AND m.email_id = k.email_id \
                 WHERE k.account_id = ?1 AND k.link_key = ?2 LIMIT 1",
                (account, key),
                |c| c.get::<i64>(),
            )?);
        }
    }

    let mut known: BTreeMap<i64, Known> = BTreeMap::new();
    let mut before: BTreeMap<u64, Member> = BTreeMap::new();
    let mut keys: BTreeMap<u64, BTreeSet<String>> = BTreeMap::new();
    for id in reached {
        let Some((anchor, next)) = one(
            connection,
            "SELECT anchor_id, next_change_at FROM conversations WHERE account_id = ?1 AND conversation_id = ?2",
            (account, id),
            |c| Ok((c.big()?, c.get()?)),
        )?
        else {
            continue;
        };
        let held = members(connection, account, id)?;
        known.insert(id, Known { anchor, next, members: held.iter().map(|(id, _)| *id).collect() });
        before.extend(held);
        keys.append(&mut saved_keys(connection, account, id)?);
        gather(connection, account, Wanted::Conversation(id), &mut mail)?;
    }

    let ordered = stored_order(&mail);
    let groups = conversation::conversation_ids(&ordered);
    let mut parts: Vec<Vec<&Email>> = Vec::new();
    let mut part_of: HashMap<u64, usize> = HashMap::new();
    // A group is named after its first message, which `ordered` meets first.
    for email in &ordered {
        let group = groups[&email.id];
        let index = part_of.get(&group).copied().unwrap_or(parts.len());
        if index == parts.len() {
            parts.push(Vec::new());
        }
        part_of.insert(email.id, index);
        parts[index].push(email);
    }

    // Each conversation goes on where its reference message is, or its first message left when that
    // one is gone. Where two meet, the one with the oldest reference stays.
    let seq = |id: &u64| mail.get(id).map(|(seq, _)| *seq);
    let mut heirs: Vec<Option<(i64, i64, u64)>> = vec![None; parts.len()];
    let mut ended: Vec<i64> = Vec::new();
    for (id, was) in &known {
        let reference = Some(was.anchor)
            .filter(|anchor| mail.contains_key(anchor))
            .or_else(|| was.members.iter().copied().filter(|id| mail.contains_key(id)).min_by_key(seq));
        let Some((reference, age)) = reference.and_then(|reference| Some((reference, seq(&reference)?))) else {
            ended.push(*id);
            continue;
        };
        let heir = &mut heirs[part_of[&reference]];
        let claim = (age, *id, reference);
        match heir {
            Some(first) if *first < claim => ended.push(*id),
            _ => ended.extend(heir.replace(claim).map(|(_, other, _)| other)),
        }
    }

    for (index, part) in parts.iter().enumerate() {
        let (id, anchor, was) = match heirs[index] {
            Some((_, id, reference)) => (id, reference, known.get(&id)),
            None => {
                let anchor = part[0].id;
                execute(
                    connection,
                    "INSERT INTO conversations (account_id, anchor_id, content_revision, view_revision) VALUES (?1, ?2, 1, 1)",
                    (account, anchor as i64),
                )?;
                (connection.last_insert_rowid(), anchor, None)
            }
        };
        let left = was.is_some_and(|was| was.members.iter().any(|id| part_of.get(id) != Some(&index)));
        let moved = write_members(connection, account, id, part, &before)?;
        for email in part {
            write_keys(connection, account, email, keys.get(&email.id))?;
        }
        let seen = write_rows(connection, account, id, part, now)?;
        let said = left || moved || part.iter().any(|email| touched.get(&email.id) == Some(&true));
        let next = conversation::next_change(part, now);
        if was.is_none_or(|was| said || seen || was.anchor != anchor || was.next != next) {
            let grown = i64::from(was.is_some());
            execute(
                connection,
                "UPDATE conversations SET anchor_id = ?3, content_revision = content_revision + ?4, \
                 view_revision = view_revision + ?5, next_change_at = ?6 WHERE account_id = ?1 AND conversation_id = ?2",
                (account, id, anchor as i64, grown * i64::from(said), grown * i64::from(seen), next),
            )?;
        }
    }
    for id in before.keys().filter(|id| !mail.contains_key(id)) {
        execute(connection, "DELETE FROM conversation_members WHERE account_id = ?1 AND email_id = ?2", (account, *id as i64))?;
    }
    for id in ended {
        execute(connection, "DELETE FROM conversations WHERE account_id = ?1 AND conversation_id = ?2", (account, id))?;
    }
    Ok(())
}

fn write_members(connection: &Connection, account: u32, conversation: i64, part: &[&Email], before: &BTreeMap<u64, Member>) -> AppResult<bool> {
    let parents = conversation::known_parents(part);
    let mut changed = false;
    for email in part {
        let member = Member { conversation, date: email.date, parent: parents.get(&email.id).copied() };
        if before.get(&email.id) == Some(&member) {
            continue;
        }
        changed = true;
        execute(
            connection,
            "INSERT INTO conversation_members (account_id, email_id, conversation_id, date, parent_id) VALUES (?1, ?2, ?3, ?4, ?5) \
             ON CONFLICT (account_id, email_id) DO UPDATE SET conversation_id = excluded.conversation_id, date = excluded.date, \
             parent_id = excluded.parent_id",
            (account, email.id as i64, member.conversation, member.date, member.parent.map(|id| id as i64)),
        )?;
    }
    Ok(changed)
}

fn write_keys(connection: &Connection, account: u32, email: &Email, saved: Option<&BTreeSet<String>>) -> AppResult<()> {
    let current = keys_of(email);
    let none = BTreeSet::new();
    let saved = saved.unwrap_or(&none);
    for key in saved.difference(&current) {
        execute(
            connection,
            "DELETE FROM conversation_keys WHERE account_id = ?1 AND link_key = ?2 AND email_id = ?3",
            (account, key, email.id as i64),
        )?;
    }
    for key in current.difference(saved) {
        execute(
            connection,
            "INSERT INTO conversation_keys (account_id, link_key, email_id) VALUES (?1, ?2, ?3)",
            (account, key, email.id as i64),
        )?;
    }
    Ok(())
}

fn write_rows(connection: &Connection, account: u32, conversation: i64, part: &[&Email], now: i64) -> AppResult<bool> {
    let mut saved = saved_rows(connection, account, conversation)?;
    let mut changed = false;
    for (view, row) in rows_of(part, now) {
        if saved.remove(&view).is_some_and(|saved| saved == row) {
            continue;
        }
        changed = true;
        let Saved { head, date, section, pinned, done, messages, unread, attachments } = row;
        execute(
            connection,
            "INSERT OR REPLACE INTO conversation_rows (account_id, view_key, conversation_id, head_id, sort_date, section, \
             pinned, done, messages, unread, attachments) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11)",
            (account, &view, conversation, head as i64, date, &section, pinned, done, messages, unread, attachments),
        )?;
    }
    for view in saved.keys() {
        changed = true;
        execute(
            connection,
            "DELETE FROM conversation_rows WHERE account_id = ?1 AND view_key = ?2 AND conversation_id = ?3",
            (account, view, conversation),
        )?;
    }
    Ok(changed)
}

// ---------------------------------------------------------------------------
// With each write of mail
// ---------------------------------------------------------------------------

/// Whether this database keeps the conversations (schema 10).
pub(super) fn installed(connection: &Connection) -> AppResult<bool> {
    exists(connection, "SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'conversation_state'", [])
}

fn state(connection: &Connection, account: u32) -> AppResult<Option<State>> {
    one(
        connection,
        "SELECT generation, status = 'ready', after_seq, feed_seq FROM conversation_state WHERE account_id = ?1",
        [account],
        |c| Ok(State { generation: c.get()?, ready: c.get()?, after_seq: c.get()?, feed_seq: c.get()? }),
    )
}

/// Whether `touched` holds every message of an account, and they are few enough for one write.
fn all_here(connection: &Connection, account: u32, touched: &Touched) -> AppResult<bool> {
    let limit = AT_ONCE as i64 + 1;
    let ids = all(connection, "SELECT id FROM emails WHERE account_id = ?1 LIMIT ?2", (account, limit), |c| c.big())?;
    Ok((1..=AT_ONCE).contains(&ids.len()) && ids.iter().all(|id| touched.contains_key(id)))
}

/// Brings the conversations up to a write of mail, in its transaction and after its rows and its
/// `change_feed`. A new account has them with its first messages; one still being built only lets go of
/// the messages that no longer exist: the rest waits in the feed. A failure here never refuses the
/// mail: the account is built again.
pub(super) fn follow(connection: &Connection, touched: BTreeMap<u32, Touched>, now: i64) -> AppResult<()> {
    for (account, mut touched) in touched {
        let state = match state(connection, account)? {
            Some(state) => state,
            // Until the maintenance passes, the lists of all accounts would read every message.
            None if all_here(connection, account, &touched)? => {
                execute(
                    connection,
                    "INSERT INTO conversation_state (account_id, generation, status, after_seq, feed_seq) VALUES (?1, 1, 'ready', 0, 0)",
                    [account],
                )?;
                State { generation: 1, ready: true, after_seq: 0, feed_seq: 0 }
            }
            None => continue,
        };
        if !exists(connection, "SELECT 1 FROM emails WHERE account_id = ?1", [account])? {
            // The account was emptied or removed: nothing to compare one message at a time.
            clear(connection, account)?;
            if !exists(connection, "SELECT 1 FROM accounts WHERE id = ?1", [account])? {
                execute(connection, "DELETE FROM conversation_state WHERE account_id = ?1", [account])?;
                execute(connection, "DELETE FROM index_jobs WHERE kind = ?1 AND source = ?2", (JOB, account.to_string()))?;
            }
            continue;
        }
        if !state.ready {
            for id in touched.keys().copied().collect::<Vec<_>>() {
                if exists(connection, "SELECT 1 FROM emails WHERE account_id = ?1 AND id = ?2", (account, id as i64))? {
                    touched.remove(&id);
                }
            }
        }
        if touched.is_empty() {
            continue;
        }
        if let Err(error) = attempt(connection, || refresh(connection, account, &touched, &[], now))? {
            fail(connection, account, &error, now)?;
        }
    }
    Ok(())
}

/// Which messages a write touched, by account, for `follow`. `before` is the message it was, if any.
pub(super) fn touch<'a>(changes: impl Iterator<Item = (Option<&'a Email>, Option<&'a Email>)>) -> BTreeMap<u32, Touched> {
    let mut touched: BTreeMap<u32, Touched> = BTreeMap::new();
    for (before, after) in changes {
        let same = before.zip(after).map(|(before, after)| {
            (conversation::same_place(before, after), conversation::same_content(before, after))
        });
        if same == Some((true, true)) {
            continue;
        }
        for email in before.into_iter().chain(after) {
            let said = !matches!(same, Some((_, true)));
            *touched.entry(email.account_id).or_default().entry(email.id).or_default() |= said;
        }
    }
    touched
}

// ---------------------------------------------------------------------------
// Building, in the background
// ---------------------------------------------------------------------------

fn clear(connection: &Connection, account: u32) -> AppResult<()> {
    execute(connection, "DELETE FROM conversation_members WHERE account_id = ?1", [account])?;
    execute(connection, "DELETE FROM conversations WHERE account_id = ?1", [account])?;
    Ok(())
}

/// Starts the account from nothing.
fn restart(connection: &Connection, account: u32) -> AppResult<()> {
    clear(connection, account)?;
    begin(connection, account)
}

/// After the rules changed: every account is read again, and only the rows that differ are written.
pub(super) fn begin_all(connection: &Connection) -> AppResult<()> {
    execute(connection, "DELETE FROM index_jobs WHERE kind = ?1", [JOB])?;
    for account in all(connection, "SELECT account_id FROM conversation_state", [], |c| c.get::<u32>())? {
        begin(connection, account)?;
    }
    Ok(())
}

/// Starts the account from its first message. What is written from now on is in the feed after `feed_seq`.
fn begin(connection: &Connection, account: u32) -> AppResult<()> {
    execute(
        connection,
        "INSERT INTO conversation_state (account_id, generation, status, after_seq, feed_seq) \
         VALUES (?1, 1, 'building', 0, (SELECT COALESCE(MAX(seq), 0) FROM change_feed)) \
         ON CONFLICT (account_id) DO UPDATE SET generation = generation + 1, status = 'building', after_seq = 0, feed_seq = excluded.feed_seq",
        [account],
    )?;
    execute(
        connection,
        "INSERT INTO index_jobs (kind, source, revision, status) VALUES (?1, ?2, ?3, 'pending') \
         ON CONFLICT (kind, source, revision, profile_id) DO UPDATE SET status = 'pending'",
        (JOB, account.to_string(), RULES),
    )?;
    Ok(())
}

/// Throws away what cannot be trusted and leaves the building for later, a longer time at each failure.
fn fail(connection: &Connection, account: u32, error: &AppError, now: i64) -> AppResult<()> {
    restart(connection, account)?;
    let job = (JOB, account.to_string(), RULES);
    let attempts: i64 = one(
        connection,
        "SELECT attempts FROM index_jobs WHERE kind = ?1 AND source = ?2 AND revision = ?3 AND profile_id = ''",
        (job.0, &job.1, job.2),
        |c| c.get(),
    )?
    .unwrap_or(0);
    let pause = RETRY_AFTER.saturating_mul(1 << attempts.clamp(0, 11)).min(RETRY_AT_MOST);
    execute(
        connection,
        "UPDATE index_jobs SET status = 'failed', attempts = ?4, next_attempt_at = ?5, error = ?6 \
         WHERE kind = ?1 AND source = ?2 AND revision = ?3 AND profile_id = ''",
        (job.0, &job.1, job.2, attempts + 1, now.saturating_add(pause), error.code),
    )?;
    Ok(())
}

/// The next account without its conversations, unless its last failure asks to wait.
fn unbuilt(connection: &Connection, now: i64) -> AppResult<Option<u32>> {
    one(
        connection,
        &format!(
            "SELECT a.id FROM (SELECT id FROM accounts UNION SELECT id FROM ({OWNERS})) a \
             LEFT JOIN conversation_state s ON s.account_id = a.id \
             LEFT JOIN index_jobs j ON j.kind = ?1 AND j.source = CAST(a.id AS TEXT) AND j.revision = ?2 AND j.profile_id = '' \
             WHERE COALESCE(s.status, '') <> 'ready' AND COALESCE(j.next_attempt_at, 0) <= ?3 ORDER BY a.id LIMIT 1"
        ),
        (JOB, RULES, now),
        |c| c.get(),
    )
}

/// Whether there is something to do: read before taking the writer's place.
pub(super) fn pending(connection: &Connection, now: i64) -> AppResult<bool> {
    Ok(unbuilt(connection, now)?.is_some() || exists(connection, "SELECT 1 FROM conversations WHERE next_change_at <= ?1", [now])?)
}

/// One step, inside a transaction of its own: a batch of a mailbox being built, else the
/// conversations whose snooze or reminder is over.
pub(super) fn advance(connection: &Connection, now: i64, batch: usize) -> AppResult<Step> {
    if let Some(account) = unbuilt(connection, now)? {
        return Ok(match attempt(connection, || build(connection, account, now, batch))? {
            Ok(step) => step,
            Err(error) => {
                fail(connection, account, &error, now)?;
                Step::More
            }
        });
    }
    let mut due: BTreeMap<u32, Vec<i64>> = BTreeMap::new();
    for (account, conversation) in all(
        connection,
        "SELECT account_id, conversation_id FROM conversations WHERE next_change_at <= ?1 ORDER BY next_change_at LIMIT ?2",
        (now, batch as i64),
        |c| Ok((c.get::<u32>()?, c.get::<i64>()?)),
    )? {
        due.entry(account).or_default().push(conversation);
    }
    if due.is_empty() {
        return Ok(Step::Idle);
    }
    for (account, conversations) in due {
        if let Err(error) = attempt(connection, || refresh(connection, account, &Touched::new(), &conversations, now))? {
            fail(connection, account, &error, now)?;
        }
    }
    Ok(Step::More)
}

fn build(connection: &Connection, account: u32, now: i64, batch: usize) -> AppResult<Step> {
    let state = match state(connection, account)? {
        Some(state) => state,
        None => {
            restart(connection, account)?;
            state(connection, account)?.ok_or_else(|| AppError::storage("The conversations could not be started"))?
        }
    };
    // By `seq`, the key of the table: an index on the account would sort the whole mailbox at each batch.
    let messages = all(
        connection,
        "SELECT seq, id FROM emails NOT INDEXED WHERE account_id = ?1 AND seq > ?2 ORDER BY seq LIMIT ?3",
        (account, state.after_seq, batch as i64),
        |c| Ok((c.get::<i64>()?, c.big()?)),
    )?;
    if let Some((last, _)) = messages.last() {
        let touched = messages.iter().map(|(_, id)| (*id, true)).collect();
        refresh(connection, account, &touched, &[], now)?;
        execute(connection, "UPDATE conversation_state SET after_seq = ?2 WHERE account_id = ?1", (account, *last))?;
        return Ok(Step::More);
    }
    Ok(if repeat(connection, account, &state, now, batch)? {
        Step::Verify { account, generation: state.generation }
    } else {
        Step::More
    })
}

/// Repeats the changes written while the mailbox was being read; `true` when none is left. A feed that
/// no longer holds them all (it is pruned) cannot say what changed: the account starts again.
fn repeat(connection: &Connection, account: u32, state: &State, now: i64, batch: usize) -> AppResult<bool> {
    let (first, last): (Option<i64>, Option<i64>) =
        one(connection, "SELECT (SELECT MIN(seq) FROM change_feed), (SELECT MAX(seq) FROM change_feed)", [], |c| Ok((c.get()?, c.get()?)))?.unwrap_or_default();
    let missing = first.map_or(state.feed_seq > 0, |first| first > state.feed_seq + 1);
    if missing {
        restart(connection, account)?;
        return Ok(false);
    }
    let changes = all(
        connection,
        "SELECT seq, ids FROM change_feed WHERE seq > ?1 AND kind = 'email-changed' AND account_id = ?2 ORDER BY seq LIMIT ?3",
        (state.feed_seq, account, batch as i64),
        |c| Ok((c.get::<i64>()?, c.json::<Vec<u64>>()?)),
    )?;
    let finished = changes.len() < batch;
    let until = if finished { last } else { changes.last().map(|(seq, _)| *seq) };
    let touched: Touched = changes.into_iter().flat_map(|(_, ids)| ids).map(|id| (id, true)).collect();
    refresh(connection, account, &touched, &[], now)?;
    if let Some(until) = until.filter(|until| *until > state.feed_seq) {
        execute(connection, "UPDATE conversation_state SET feed_seq = ?2 WHERE account_id = ?1", (account, until))?;
    }
    Ok(finished)
}

/// Compares the conversations of an account with the rules, in one read of the database: every
/// message in exactly one conversation, each conversation joined by its keys and apart from the
/// others, the same order, parents and rows, and no change left to repeat.
pub(super) fn verify(connection: &Connection, account: u32, now: i64) -> AppResult<Verdict> {
    let Some(state) = state(connection, account)? else { return Ok(Verdict::Behind) };
    if exists(
        connection,
        "SELECT 1 FROM change_feed WHERE seq > ?1 AND kind = 'email-changed' AND account_id = ?2",
        (state.feed_seq, account),
    )? {
        return Ok(Verdict::Behind);
    }
    let count = |table: &str| {
        one(connection, &format!("SELECT count(*) FROM {table} WHERE account_id = ?1"), [account], |c| c.get::<i64>())
            .map(Option::unwrap_or_default)
    };
    let messages = count("emails")?;
    if messages != count("conversation_members")? {
        return Ok(Verdict::Differs("conversations_miss_messages"));
    }
    if exists(
        connection,
        "SELECT 1 FROM conversation_keys k CROSS JOIN conversation_members m ON m.account_id = k.account_id AND m.email_id = k.email_id \
         WHERE k.account_id = ?1 GROUP BY k.link_key HAVING MIN(m.conversation_id) <> MAX(m.conversation_id)",
        [account],
    )? {
        return Ok(Verdict::Differs("conversations_share_a_key"));
    }
    let mut found = 0;
    for (id, anchor, next) in all(
        connection,
        "SELECT conversation_id, anchor_id, next_change_at FROM conversations WHERE account_id = ?1",
        [account],
        |c| Ok((c.get::<i64>()?, c.big()?, c.get::<Option<i64>>()?)),
    )? {
        let mut mail = BTreeMap::new();
        gather(connection, account, Wanted::Conversation(id), &mut mail)?;
        let part = stored_order(&mail);
        let groups: BTreeSet<u64> = conversation::conversation_ids(&part).into_values().collect();
        if groups.len() != 1 || !mail.contains_key(&anchor) {
            return Ok(Verdict::Differs("conversations_not_joined"));
        }
        let parents = conversation::known_parents(&part);
        let keys = saved_keys(connection, account, id)?;
        let held: BTreeMap<u64, Member> = members(connection, account, id)?.into_iter().collect();
        for email in &part {
            let member = Member { conversation: id, date: email.date, parent: parents.get(&email.id).copied() };
            if held.get(&email.id) != Some(&member) || keys.get(&email.id).cloned().unwrap_or_default() != keys_of(email) {
                return Ok(Verdict::Differs("conversations_differ_in_messages"));
            }
        }
        // A snooze that ended since is not an error: `advance` moves it.
        if next.is_none_or(|next| next > now) && saved_rows(connection, account, id)? != rows_of(&part, now) {
            return Ok(Verdict::Differs("conversations_differ_in_rows"));
        }
        found += part.len() as i64;
    }
    Ok(if found == messages { Verdict::Sound } else { Verdict::Differs("conversations_miss_messages") })
}

/// Ends the building `verify` looked at, in a short transaction: repeats what was written since and
/// declares the account ready, or starts it again when the comparison failed. `false` when there is more to
/// repeat: with the same verdict, it goes on from there.
pub(super) fn settle(connection: &Connection, account: u32, generation: i64, verdict: Verdict, now: i64, batch: usize) -> AppResult<bool> {
    let Some(state) = state(connection, account)?.filter(|state| !state.ready && state.generation == generation) else {
        // Another process ended it, or started it again.
        return Ok(true);
    };
    match verdict {
        Verdict::Behind => Ok(true),
        Verdict::Differs(code) => fail(connection, account, &AppError::new(code, "The conversations do not match the messages"), now).map(|()| true),
        Verdict::Sound => {
            let finished = match attempt(connection, || repeat(connection, account, &state, now, batch))? {
                Ok(finished) => finished,
                Err(error) => return fail(connection, account, &error, now).map(|()| true),
            };
            if finished {
                execute(connection, "UPDATE conversation_state SET status = 'ready' WHERE account_id = ?1", [account])?;
                execute(
                    connection,
                    "UPDATE index_jobs SET status = 'done', attempts = 0, next_attempt_at = 0, error = NULL \
                     WHERE kind = ?1 AND source = ?2 AND revision = ?3 AND profile_id = ''",
                    (JOB, account.to_string(), RULES),
                )?;
            }
            Ok(finished)
        }
    }
}
