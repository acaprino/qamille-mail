-- Schema version 10: the conversations of the mail store, and the work that rebuilds derived data.
-- Applied by `sqlite_store::apply_schema` with the other tables, only while no other process uses the
-- workspace (`store_migration::upgrade_if_alone`): an older Qamille would write mail without these rows.
--
-- Everything here is derived from `emails` by the rules of `domain::conversation` and can be thrown
-- away and built again (`conversation_store`). No text of a message is copied.
-- The composite foreign keys keep a row from naming a message or a conversation of another account.
-- They are checked at the commit, because putting messages in a new order deletes and inserts them
-- again inside one transaction.

-- A foreign key needs it: `id` alone is already unique.
CREATE UNIQUE INDEX IF NOT EXISTS emails_by_account ON emails (account_id, id);

-- One row for each account whose conversations are being built or are ready. `after_seq` is the last
-- message read (`emails.seq`), `feed_seq` the last change repeated (`change_feed.seq`).
CREATE TABLE IF NOT EXISTS conversation_state (
    account_id INTEGER PRIMARY KEY,
    generation INTEGER NOT NULL,
    status     TEXT NOT NULL CHECK (status IN ('building', 'ready')),
    after_seq  INTEGER NOT NULL,
    feed_seq   INTEGER NOT NULL
);

-- AUTOINCREMENT: the id of a conversation that ended never names another one.
CREATE TABLE IF NOT EXISTS conversations (
    conversation_id  INTEGER PRIMARY KEY AUTOINCREMENT,
    account_id       INTEGER NOT NULL,
    anchor_id        INTEGER NOT NULL,
    content_revision INTEGER NOT NULL,
    view_revision    INTEGER NOT NULL,
    next_change_at   INTEGER,
    UNIQUE (account_id, conversation_id)
);
CREATE INDEX IF NOT EXISTS conversations_by_change ON conversations (next_change_at) WHERE next_change_at IS NOT NULL;

CREATE TABLE IF NOT EXISTS conversation_members (
    account_id      INTEGER NOT NULL,
    email_id        INTEGER NOT NULL,
    conversation_id INTEGER NOT NULL,
    date            INTEGER NOT NULL,
    parent_id       INTEGER,
    PRIMARY KEY (account_id, email_id),
    FOREIGN KEY (account_id, email_id) REFERENCES emails (account_id, id) DEFERRABLE INITIALLY DEFERRED,
    FOREIGN KEY (account_id, conversation_id) REFERENCES conversations (account_id, conversation_id) DEFERRABLE INITIALLY DEFERRED
) WITHOUT ROWID;
-- Ids are u64 kept in a signed INTEGER: `email_id < 0` puts those above `i64::MAX` last, as in Rust.
-- `parent_id` completes the row: an index that lacks a column loses, for the planner, to the key of
-- the table, and finding one conversation would read the whole account.
CREATE INDEX IF NOT EXISTS conversation_members_by_date
    ON conversation_members (account_id, conversation_id, date, (email_id < 0), email_id, parent_id);

CREATE TABLE IF NOT EXISTS conversation_keys (
    account_id INTEGER NOT NULL,
    link_key   TEXT NOT NULL,
    email_id   INTEGER NOT NULL,
    PRIMARY KEY (account_id, link_key, email_id),
    FOREIGN KEY (account_id, email_id) REFERENCES conversation_members (account_id, email_id) ON DELETE CASCADE
) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS conversation_keys_by_email ON conversation_keys (account_id, email_id);

-- What a list shows of a conversation: one row for each view that holds at least one of its messages.
CREATE TABLE IF NOT EXISTS conversation_rows (
    account_id      INTEGER NOT NULL,
    view_key        TEXT NOT NULL,
    conversation_id INTEGER NOT NULL,
    head_id         INTEGER NOT NULL,
    sort_date       INTEGER NOT NULL,
    section         TEXT NOT NULL,
    pinned          INTEGER NOT NULL,
    done            INTEGER NOT NULL,
    messages        INTEGER NOT NULL,
    unread          INTEGER NOT NULL,
    attachments     INTEGER NOT NULL,
    PRIMARY KEY (account_id, conversation_id, view_key),
    FOREIGN KEY (account_id, conversation_id) REFERENCES conversations (account_id, conversation_id) ON DELETE CASCADE
) WITHOUT ROWID;
-- The order of a list, with what its totals look at: a page and the totals read only the index.
DROP INDEX IF EXISTS conversation_rows_by_order;
CREATE INDEX IF NOT EXISTS conversation_rows_in_order
    ON conversation_rows (view_key, account_id, sort_date DESC, (head_id < 0) DESC, head_id DESC, unread, section);

-- Work on derived data that outlives a restart. `profile_id` is the opaque name of the profile the work
-- was asked for, empty when it needs none: nothing here knows a model, a provider or a vector length.
CREATE TABLE IF NOT EXISTS index_jobs (
    kind            TEXT NOT NULL,
    source          TEXT NOT NULL,
    revision        INTEGER NOT NULL,
    profile_id      TEXT NOT NULL DEFAULT '',
    status          TEXT NOT NULL CHECK (status IN ('pending', 'failed', 'done')),
    attempts        INTEGER NOT NULL DEFAULT 0,
    next_attempt_at INTEGER NOT NULL DEFAULT 0,
    error           TEXT,
    PRIMARY KEY (kind, source, revision, profile_id)
) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS index_jobs_by_attempt ON index_jobs (kind, next_attempt_at) WHERE status <> 'done';
