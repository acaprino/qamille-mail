//! The history backfill (W3.1): batches of All Mail metadata, newest first,
//! written with their cursor in one transaction. Never a body, never a delete.
use super::{AppError, AppResult, ServiceContext, events::AppEvent, ports::{HistoryRequest, LabelState}};
use crate::domain::{
    emails::{Parts, SharedEmail, Which},
    glance::{Glance, mark},
    history::{BATCH_UIDS, HistoryProgress, UNREAD_NOTICE_DAYS, UNREAD_NOTICE_THRESHOLD},
    model::{Account, Store},
    remote_sync::SYSTEM_FOLDERS,
    undo::messages_waiting,
};
use std::collections::HashMap;

/// Whether the account's history still has batches to read.
pub fn pending(context: &ServiceContext, account_id: u32) -> AppResult<bool> {
    let store = context.read_shared()?;
    Ok(store.account(account_id).is_some_and(|account| {
        context.mail.capabilities(account).history
            && !account.history.complete
            && account.history.stopped_for_space.is_none()
    }))
}

/// Whether a history job is worth queueing after a sync: the walk while it
/// lasts, then the label refresh of the newest messages (W3.2).
pub fn due(context: &ServiceContext, account_id: u32) -> AppResult<bool> {
    let store = context.read_shared()?;
    Ok(store.account(account_id).is_some_and(|account| {
        // The «history» of a certified mailbox is the rest of its download.
        let capabilities = context.mail.capabilities(account);
        if account.is_pec() {
            capabilities.sync && !account.offline_sync_complete && account.offline_sync_error.is_none()
        } else if account.by_identity() {
            work_due(account)
        } else {
            capabilities.history
        }
    }))
}

/// Whether a mailbox read by identity has work behind the looks, which bring what changes: the inventory, then the
/// contents of an account that keeps all its mail on this computer. And the old messages the person asked to mark as read.
pub(super) fn work_due(account: &Account) -> bool {
    let download = account.storage_policy.keep_all_offline && !account.offline_sync_complete && account.offline_sync_error.is_none();
    account.history.mark_read_before.is_some() || (account.history.stopped_for_space.is_none() && (!account.remote.inventory.complete || download))
}

/// Applies the Gmail state of recent messages to the rows that hold them.
/// A row with an action still pending, or changed since `snapshot` (the view
/// the request was planned on), keeps its local state: it is newer.
fn apply_refresh(store: &mut Store, snapshot: &Store, account_id: u32, states: &[LabelState]) -> AppResult<Vec<u64>> {
    if states.is_empty() {
        return Ok(Vec::new());
    }
    let by_global: HashMap<u64, &LabelState> = states.iter().map(|state| (state.global_id, state)).collect();
    let pending = messages_waiting(store);
    let named: Vec<u64> = by_global.keys().copied().collect();
    let read = |store: &Store| store.emails.select(Some(account_id), Which::Global(&named), Parts::Heads, |_| true);
    let seen: HashMap<u64, SharedEmail> = read(snapshot)?.into_iter().map(|e| (e.id, e)).collect();
    let ids: Vec<u64> = read(store)?.iter().map(|e| e.id).collect();
    let mut touched = Vec::new();
    store.emails.change_each(&ids, |email| {
        let Some(state) = email.remote_global_id.and_then(|g| by_global.get(&g)) else { return };
        let unchanged = seen.get(&email.id).is_some_and(|before| {
            before.folder == email.folder && before.labels == email.labels && before.read == email.read
                && before.starred == email.starred && before.replied == email.replied
        });
        if pending.contains(&email.id) || !unchanged {
            return;
        }
        let placement = crate::domain::gmail_labels::classify(&state.labels);
        if placement.skip {
            return;
        }
        // Only the places Gmail decides move: a folder of the person's own ("Projects") stays,
        // and labels are only added, because local labels (auto tags, labels not pushed to
        // Gmail) are not in Gmail's list.
        let folder = if SYSTEM_FOLDERS.contains(&email.folder.as_str()) { placement.folder } else { email.folder.clone() };
        let mut labels = email.labels.clone();
        for label in placement.labels {
            if !labels.contains(&label) {
                labels.push(label);
            }
        }
        let starred = state.starred || placement.starred;
        if email.folder != folder || email.labels != labels || email.read != state.read
            || email.starred != starred || email.replied != state.replied
        {
            // Moved back to the inbox elsewhere: a completed message is in no list there.
            if email.folder != "Inbox" && folder == "Inbox" {
                email.done = false;
            }
            email.folder = folder;
            email.labels = labels;
            email.read = state.read;
            email.starred = starred;
            email.replied = state.replied;
            touched.push(email.id);
        }
    });
    Ok(touched)
}

fn progress_of(account: &Account, complete: bool) -> AppEvent {
    AppEvent::HistoryProgress { account_id: account.id, fetched: account.history.fetched, total: account.history.total, complete }
}

/// A batch that could not be read. The same failure again (All Mail hidden from IMAP, say) is not announced after
/// every sync: it is already recorded and shown in Settings → Search. What went wrong on a way the mailbox has left says
/// nothing of the way it is on.
pub(super) fn failed(context: &ServiceContext, account: &Account, error: AppError) -> AppResult<bool> {
    context.update_with_events(|store| {
        if let Some(current) = store.accounts.iter_mut().find(|a| a.id == account.id && a.same_way(account)) {
            current.history.last_error = Some(error.message.clone());
        }
        // The activity closes; Settings → Search shows the reason.
        Ok(((), vec![progress_of(account, true)]))
    })?;
    if account.history.last_error.as_deref() == Some(error.message.as_str()) { Ok(false) } else { Err(error) }
}

/// EX-8: the quota stops the walk; the list keeps what it has.
pub(super) fn stop_for_space(context: &ServiceContext, account: &Account, error: &AppError) -> AppResult<bool> {
    context.update_with_events(|store| {
        let mut oldest: Option<i64> = None;
        store.emails.glances(Some(account.id), |e| {
            if !e.has(mark::DATE_MISSING) {
                oldest = Some(oldest.map_or(e.date, |date| date.min(e.date)));
            }
        })?;
        if let Some(current) = store.accounts.iter_mut().find(|a| a.id == account.id && a.same_way(account)) {
            current.history.stopped_for_space = Some(oldest.unwrap_or(0));
            current.history.last_error = Some(error.message.clone());
        }
        Ok(((), vec![progress_of(account, true)]))
    })?;
    Ok(false)
}

/// EX-9: many old unread messages in the Inbox are asked about once per account. `older`: this batch brought earlier
/// mail, so they are counted again, on the rows, whoever wrote them: the synchronization and the search index list the
/// same messages, and may get there before the history.
pub(super) fn note_unread(store: &Store, account_id: u32, progress: &mut HistoryProgress, now: i64, older: bool) -> AppResult<Option<AppEvent>> {
    if older {
        let before = now - i64::from(UNREAD_NOTICE_DAYS) * 86_400;
        progress.unread_inbox = 0;
        store.emails.glances(Some(account_id), |e| progress.unread_inbox += u32::from(old_unread(e, before)))?;
    }
    if progress.unread_notice_shown || progress.unread_inbox <= UNREAD_NOTICE_THRESHOLD {
        return Ok(None);
    }
    progress.unread_notice_shown = true;
    Ok(Some(AppEvent::HistoryUnread { account_id, count: progress.unread_inbox }))
}

/// Reads and writes one batch; `Ok(true)` when another one is due right away.
pub fn run_batch(context: &ServiceContext, account_id: u32) -> AppResult<bool> {
    // `apply_refresh` compares it with what is there after the answer of the server.
    let store = context.repository.read_pinned()?;
    let Some(account) = store.account(account_id).cloned() else { return Ok(false) };
    if !context.mail.capabilities(&account).history {
        return Ok(false);
    }
    let authenticated = context.account(&store, account_id)?;
    let snapshot = store;
    let mut roles = account.history.requested.clone();
    let walked = account.history.complete || account.history.stopped_for_space.is_some();
    if account.storage_policy.include_spam_trash && walked {
        for role in ["Spam", "Trash"] {
            if !roles.iter().any(|r| r == role) {
                roles.push(role.into());
            }
        }
    }
    let request = HistoryRequest { progress: account.history.clone(), batch_uids: BATCH_UIDS, roles };
    let batch = match context.mail.history_batch(&authenticated, &request) {
        Ok(batch) => batch,
        Err(error) => return failed(context, &account, error),
    };
    let mut next = account.history.clone();
    if next.uid_validity != Some(batch.uid_validity) {
        next.restart(batch.uid_validity);
    }
    next.folder = batch.folder.clone();
    next.total = batch.exists;
    let written = context.update_with_events(|store| {
        let current = store
            .accounts
            .iter()
            .find(|a| a.id == account_id && a.email == account.email)
            .ok_or_else(|| AppError::missing("Account"))?;
        let moved = !current.same_way(&account);
        let current = current.history.clone();
        // Another writer moved the cursor meanwhile, or the mailbox took another way: this batch is stale. A
        // request added meanwhile (a folder, marking read) does not void it.
        if moved || current.cursor() != account.history.cursor() {
            return Ok((None, Vec::new()));
        }
        let (inserted, enriched) = crate::domain::mail_identity::merge_rows(store, account_id, &batch.emails);
        let (extra_inserted, extra_enriched) = crate::domain::mail_identity::merge_rows(store, account_id, &batch.extra);
        let mut progress = next.clone();
        if let Some(range) = batch.range {
            progress.advance(range, inserted.len() as u32);
        } else if progress.before_uid == 0 {
            // An empty All Mail: nothing to walk, the history is complete.
            progress.complete = true;
            progress.last_error = None;
        }
        progress.requested = current.requested.iter().filter(|r| !batch.roles_read.contains(r)).cloned().collect();
        progress.mark_read_before = current.mark_read_before.filter(|_| current.mark_read_before != account.history.mark_read_before);
        progress.unread_notice_shown = current.unread_notice_shown;
        let older = batch.range.is_some_and(|range| range.older);
        // `complete` closes the activity: a walk that is done or waits for space is not running.
        let mut events = vec![AppEvent::HistoryProgress {
            account_id,
            fetched: progress.fetched,
            total: progress.total,
            complete: progress.complete || progress.stopped_for_space.is_some(),
        }];
        events.extend(note_unread(store, account_id, &mut progress, context.clock.now(), older)?);
        if let Some(current) = store.accounts.iter_mut().find(|a| a.id == account_id) {
            current.history = progress.clone();
        }
        let mut ids = inserted;
        ids.extend(enriched);
        ids.extend(extra_inserted);
        ids.extend(extra_enriched);
        ids.extend(apply_refresh(store, &snapshot, account_id, &batch.refresh)?);
        ids.sort_unstable();
        ids.dedup();
        if !ids.is_empty() {
            events.push(AppEvent::EmailChanged { account_id, ids });
            events.push(AppEvent::CountsChanged { account_id });
        }
        Ok((Some(progress), events))
    });
    let progress = match written {
        Ok(Some(progress)) => progress,
        Ok(None) => return Ok(true),
        Err(error) if error.code == "storage_full" => {
            return stop_for_space(context, &account, &error);
        }
        Err(error) => return Err(error),
    };
    Ok(progress.plan(batch.uid_next, BATCH_UIDS).is_some_and(|range| range.older))
}

fn require_history(context: &ServiceContext, store: &Store, account_id: u32) -> AppResult<()> {
    match store.account(account_id) {
        Some(account) if context.mail.capabilities(account).history => Ok(()),
        Some(_) => Err(AppError::validation("Only Gmail accounts have a server history")),
        None => Err(AppError::missing("Account")),
    }
}

/// Asks for the newest messages of "Spam" or "Trash" with the next history
/// batch: opening the folder in the interface. The caller queues the batch.
pub fn request_folder(context: &ServiceContext, account_id: u32, role: &str) -> AppResult<()> {
    if !matches!(role, "Spam" | "Trash") {
        return Err(AppError::validation("Only Spam and Trash are fetched on request"));
    }
    context.update(|store| {
        // Every folder of a certified mailbox is already downloaded, and an inventory by identity lists them all.
        if store.account(account_id).is_some_and(|a| a.is_pec() || a.by_identity()) {
            return Ok(());
        }
        require_history(context, store, account_id)?;
        let history = &mut store.accounts.iter_mut().find(|a| a.id == account_id).expect("checked").history;
        if !history.requested.iter().any(|r| r == role) {
            history.requested.push(role.into());
        }
        Ok(())
    })
}

/// Lists Spam and Trash with the history of an account, or stops doing so.
pub fn set_include_spam_trash(context: &ServiceContext, account_id: u32, enabled: bool) -> AppResult<()> {
    context.update(|store| {
        require_history(context, store, account_id)?;
        store.accounts.iter_mut().find(|a| a.id == account_id).expect("checked").storage_policy.include_spam_trash = enabled;
        Ok(())
    })
}

fn old_unread(email: &Glance, before: i64) -> bool {
    email.folder == "Inbox" && !email.has(mark::READ) && !email.has(mark::DATE_MISSING) && email.date < before
}

/// The choice of the unread notice: Inbox messages unread and older than
/// `days` are marked read now in the list and on Gmail with the next batch.
/// Returns how many rows changed.
pub fn mark_old_unread_read(context: &ServiceContext, account_id: u32, days: u32) -> AppResult<usize> {
    let before = context.clock.now() - i64::from(days) * 86_400;
    context.update_with_events(|store| {
        require_history(context, store, account_id)?;
        let pending = messages_waiting(store);
        let mut ids = Vec::new();
        store.emails.glances(Some(account_id), |email| {
            if old_unread(email, before) && !pending.contains(&email.id) {
                ids.push(email.id);
            }
        })?;
        ids.sort_unstable();
        store.emails.change_each(&ids, |email| email.read = true);
        store.accounts.iter_mut().find(|a| a.id == account_id).expect("checked").history.mark_read_before = Some(before);
        let count = ids.len();
        let events = if ids.is_empty() {
            Vec::new()
        } else {
            vec![AppEvent::EmailChanged { account_id, ids }, AppEvent::CountsChanged { account_id }]
        };
        Ok((count, events))
    })
}
