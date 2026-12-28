-- What the person's rules decided, one row for each message and occasion (`domain::message_rule`).
-- `run` 0 is the arrival of the message, so its delivery is decided once however often it is listed;
-- any other number is one application of a rule to earlier mail.
-- A Qamille that does not know these tables leaves them alone.
CREATE TABLE IF NOT EXISTS rule_decisions (
    id         INTEGER PRIMARY KEY,
    account_id INTEGER NOT NULL,
    email_id   INTEGER NOT NULL,
    run        INTEGER NOT NULL,
    rule_id    INTEGER NOT NULL,
    revision   INTEGER NOT NULL,
    action     TEXT NOT NULL,
    state      TEXT NOT NULL,
    undo_id    INTEGER,
    held       INTEGER NOT NULL,
    at         INTEGER NOT NULL,
    error      TEXT,
    UNIQUE (account_id, email_id, run)
);

-- A missing list is different from a list with no files. The marker follows its message, not a rule.
CREATE TABLE IF NOT EXISTS missing_file_lists (
    email_id INTEGER PRIMARY KEY REFERENCES emails (id) ON DELETE CASCADE
);
