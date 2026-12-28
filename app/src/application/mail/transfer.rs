//! Moves one mailbox from a way of reaching its provider to another, or stops it (docs/specs/2026-12-27-gmail-api-design.md,
//! 8). One transaction changes who may write. Whoever asked something on the way before finds the mailbox moved, and what
//! it brings is not written; an action that waits in the queue leaves on the new way. While something is on its way to the
//! provider the mailbox stays where it is. Only an explicit local command requests a move.
use super::{MailService, lock_set};
use crate::application::{AppError, AppResult, events::AppEvent, mailbox_ports::Start};
use crate::domain::{
    history::HistoryProgress,
    model::Store,
    outbox::DeliveryStatus,
    remote_sync::{Transport, go_back},
    undo::{UndoOperation, UndoStatus},
};

pub(super) fn moved() -> AppError {
    AppError::new("mailbox_moved", "The connection of this account changed meanwhile. Sync again.")
}

/// Whether a message is leaving this mailbox, or an action on its mail is at the provider: their end belongs to the way they took.
fn under_way(store: &Store, account_id: u32) -> bool {
    let of_mail = |id: u64| store.email(id).is_some_and(|row| row.account_id == account_id);
    let of_draft = |id: u64| store.drafts.iter().any(|draft| draft.id == id && draft.account_id == account_id);
    store.outbox.iter().any(|one| one.draft.account_id == account_id && one.status == DeliveryStatus::Sending)
        || store.undo_actions.iter().filter(|one| one.status == UndoStatus::Committing).any(|one| match &one.operation {
            UndoOperation::Mail { email_id, .. } => of_mail(*email_id),
            other => other.draft_id().is_some_and(of_draft),
        })
}

impl MailService {
    pub fn sync_connected(&self, account_id: u32) -> AppResult<super::SyncReport> {
        self.sync_account(account_id)
    }

    /// The mailbox goes by `to` from now on. What the sign-in does not open is refused, and nothing changes: a mailbox that
    /// cannot go back to its folders can only be suspended.
    pub fn move_to(&self, account_id: u32, to: Transport) -> AppResult<()> {
        let (account, _) = self.opened(account_id)?;
        if account.transport() == to {
            return Ok(());
        }
        let mut there = account.clone();
        there.remote.transport = to;
        if there.transport() != to {
            return Err(AppError::new("unsupported_capability", "This account does not read its mail this way"));
        }
        if to != Transport::Suspended {
            self.context.mail.check_login(&there)?;
        }
        // A suspended mailbox has nothing to look at a last time: it begins like a new one.
        let looks = self.context.mail.capabilities(&account).sync;
        // Read before the last look on the way before: between the two no message is missed, and none is new twice.
        let start = if looks && to == Transport::Identities { Some(self.source(&there)?.start(&there)?) } else { None };
        // When it does not go well the new way finds what is missing by itself.
        if looks {
            self.sync_account(account_id)?;
        }

        let (account, _) = self.opened(account_id)?;
        let lock = self.account_lock(account_id);
        let _guard = lock.lock().map_err(|_| AppError::storage("Mail operation lock failed"))?;
        // The actions of this process that are not in the queue.
        let acting: Vec<u64> = lock_set(&self.in_flight).iter().copied().collect();
        self.context.update_with_events(|store| {
            if under_way(store, account_id) || acting.iter().any(|id| store.email(*id).is_some_and(|row| row.account_id == account_id)) {
                return Err(AppError::new("mailbox_busy", "Something of this account is still on its way to the provider. Try again in a moment."));
            }
            let now = self.context.clock.now();
            let own = store.accounts.iter_mut().find(|own| own.id == account_id).filter(|own| own.same_way(&account)).ok_or_else(moved)?;
            own.offline_sync_error = None;
            match start {
                None => go_back(own, to),
                Some(Start { cursor, total, labels }) => {
                    own.remote.transport = to;
                    own.remote.begin(cursor, labels, now);
                    let HistoryProgress { unread_notice_shown, mark_read_before, .. } = own.history;
                    own.history = HistoryProgress { total, unread_notice_shown, mark_read_before, ..Default::default() };
                }
            }
            Ok(((), vec![AppEvent::AccountsChanged]))
        })
    }
}
