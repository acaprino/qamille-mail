//! The decisions of the person's rules in SQLite (`domain::message_rule`). The rules themselves are
//! one row of `meta`, as the kept searches are.
use super::sqlite_store::db;
use crate::{
    application::{AppError, AppResult},
    domain::{message_rule::{RuleDecision, UNAVAILABLE}, model::Store, undo::UndoOperation},
};
use rusqlite::{Connection, params};
use std::collections::HashMap;

const SCHEMA: &str = include_str!("sqlite_rules.sql");

/// Take no write lock once the tables are present.
pub(super) fn install(connection: &Connection) -> AppResult<()> {
    let installed: i64 = connection
        .query_row("SELECT count(*) FROM sqlite_master WHERE type='table' AND name IN ('rule_decisions', 'missing_file_lists')", [], |row| row.get(0))
        .map_err(db)?;
    if installed != 2 {
        connection.execute_batch(SCHEMA).map_err(db)?;
    }
    Ok(())
}

/// None means this version does not understand all the decisions. No part of the queue may run for them.
pub(super) fn read(connection: &Connection) -> AppResult<Option<Vec<RuleDecision>>> {
    let mut statement = connection
        .prepare_cached(
            "SELECT id, account_id, email_id, run, rule_id, revision, action, state, undo_id, held, at, error \
             FROM rule_decisions ORDER BY id",
        )
        .map_err(db)?;
    let mut rows = statement.query([]).map_err(db)?;
    let mut decisions = Vec::new();
    while let Some(row) = rows.next().map_err(db)? {
        let big = |at: usize| row.get::<_, i64>(at).map(|value| value as u64).map_err(db);
        let Ok(action) = serde_json::from_str(&row.get::<_, String>(6).map_err(db)?) else { return Ok(None) };
        let Ok(state) = serde_json::from_value(serde_json::Value::String(row.get(7).map_err(db)?)) else { return Ok(None) };
        decisions.push(RuleDecision {
            id: big(0)?,
            account_id: row.get(1).map_err(db)?,
            email_id: big(2)?,
            run: big(3)?,
            rule_id: big(4)?,
            revision: big(5)?,
            action,
            state,
            undo_id: row.get::<_, Option<i64>>(8).map_err(db)?.map(|value| value as u64),
            held: row.get(9).map_err(db)?,
            at: row.get(10).map_err(db)?,
            error: row.get(11).map_err(db)?,
        });
    }
    Ok(Some(decisions))
}

/// A pending decision we cannot read cannot give way to a manual change. On upgrade it could undo that change.
pub(super) fn protect(connection: &Connection, old: &Store, new: &Store) -> AppResult<()> {
    if !new.rules.is_empty() || !new.rule_decisions.is_empty() {
        return Err(AppError::storage(UNAVAILABLE));
    }
    if old.undo_actions != new.undo_actions {
        let mut pending = connection.prepare_cached(
            "SELECT EXISTS(SELECT 1 FROM rule_decisions WHERE email_id=?1 AND
             (undo_id IS NOT NULL OR state NOT IN ('done','already','failed','cancelled','undone')))"
        ).map_err(db)?;
        for action in &new.undo_actions {
            let UndoOperation::Mail { email_id, .. } = action.operation else { continue };
            if !old.undo_actions.iter().any(|old| old.id == action.id)
                && pending.query_row([email_id as i64], |row| row.get::<_, bool>(0)).map_err(db)? {
                return Err(AppError::storage(UNAVAILABLE));
            }
        }
    }
    // detach_mailbox removes the visible decisions and queue entries. Do the same for hidden ones.
    for account in old.accounts.iter().filter(|account| new.account(account.id).is_none()) {
        connection.execute("DELETE FROM undo_actions WHERE id IN (SELECT undo_id FROM rule_decisions WHERE account_id=?1)", [account.id]).map_err(db)?;
        connection.execute("DELETE FROM rule_decisions WHERE account_id=?1", [account.id]).map_err(db)?;
    }
    Ok(())
}

/// Writes what changed. The rows are compared as values, so a write that touches no rule costs one comparison.
pub(super) fn write(connection: &Connection, old: &[RuleDecision], new: &[RuleDecision]) -> AppResult<()> {
    if old == new {
        return Ok(());
    }
    let mut before: HashMap<u64, &RuleDecision> = old.iter().map(|decision| (decision.id, decision)).collect();
    let changed: Vec<&RuleDecision> = new.iter().filter(|decision| before.remove(&decision.id) != Some(*decision)).collect();
    let mut delete = connection.prepare_cached("DELETE FROM rule_decisions WHERE id = ?1").map_err(db)?;
    for id in before.keys() {
        delete.execute([*id as i64]).map_err(db)?;
    }
    let mut insert = connection
        .prepare_cached(
            "INSERT OR REPLACE INTO rule_decisions \
             (id, account_id, email_id, run, rule_id, revision, action, state, undo_id, held, at, error) \
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12)",
        )
        .map_err(db)?;
    for decision in changed {
        let state = serde_json::to_value(decision.state)?;
        insert
            .execute(params![
                decision.id as i64,
                decision.account_id,
                decision.email_id as i64,
                decision.run as i64,
                decision.rule_id as i64,
                decision.revision as i64,
                serde_json::to_string(&decision.action)?,
                state.as_str(),
                decision.undo_id.map(|id| id as i64),
                decision.held,
                decision.at,
                decision.error,
            ])
            .map_err(db)?;
    }
    Ok(())
}
