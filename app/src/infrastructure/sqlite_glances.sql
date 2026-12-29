-- Schema version 11: every message at a glance (`domain::glance`), so that the counters, the quotas,
-- the deadlines and the queue of the search index never read the messages.
-- Applied by `sqlite_store::apply_schema` like `sqlite_conversations.sql`, only while no other process
-- uses the workspace: an older Qamille would write mail without these rows.
--
-- Derived from `emails` by `Glance::of`: `glance_store` writes a row with each message, fills the rows
-- of an archive that has none, a few messages at a time, and says in `meta` how far it got.
CREATE TABLE IF NOT EXISTS message_glances (
    account_id    INTEGER NOT NULL,
    id            INTEGER NOT NULL,
    folder        TEXT NOT NULL,
    date          INTEGER NOT NULL,
    marks         INTEGER NOT NULL,
    returned_at   INTEGER,
    snoozed_until INTEGER,
    reminder_at   INTEGER,
    global_id     INTEGER,
    uid           INTEGER,
    uid_validity  INTEGER,
    content       INTEGER NOT NULL,
    index_version INTEGER NOT NULL,
    retry_at      INTEGER NOT NULL,
    bytes         INTEGER NOT NULL,
    PRIMARY KEY (account_id, id)
) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS message_glances_timed ON message_glances (account_id, id)
    WHERE snoozed_until IS NOT NULL OR reminder_at IS NOT NULL;
-- The pinned messages (4) and the tasks (8): `glance::mark`.
CREATE INDEX IF NOT EXISTS message_glances_kept ON message_glances (account_id, id) WHERE marks & 12 <> 0;
-- The messages listed in Sent (32768), whatever their folder, in the order of the list.
CREATE INDEX IF NOT EXISTS message_glances_sent ON message_glances
    (account_id, COALESCE(returned_at, date) DESC, (id < 0) DESC, id DESC, marks) WHERE marks & 32768 <> 0;
-- A folder message by message, in the order of its list (`list_store`). The last columns are what the
-- list and its totals look at, so that they read only the index.
CREATE INDEX IF NOT EXISTS message_glances_in_order ON message_glances
    (account_id, folder COLLATE NOCASE, COALESCE(returned_at, date) DESC, (id < 0) DESC, id DESC, marks, snoozed_until, reminder_at);

-- The files on disk that the messages name.
CREATE INDEX IF NOT EXISTS attachments_on_disk ON attachments (email_id, path, size) WHERE path IS NOT NULL;

-- One message by its identity at the provider (`Which::Global`, `Which::Same`).
CREATE INDEX IF NOT EXISTS emails_by_global_id ON emails (account_id, remote_global_id) WHERE remote_global_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS emails_by_content ON emails (account_id, remote_content_hash) WHERE remote_content_hash <> '';
