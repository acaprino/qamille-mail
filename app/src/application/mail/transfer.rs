//! Moves one mailbox from a way of reaching its provider to another, or stops it (docs/specs/2026-12-27-gmail-api-design.md,
//! 8). One transaction changes who may write. Whoever asked something on the way before finds the mailbox moved, and what
//! it brings is not written; an action that waits in the queue leaves on the new way. While something is on its way to the
//! provider the mailbox stays where it is. An explicit return to folders overrides automatic migration.
use super::{MailService, SyncPhase, lock_set};
use crate::application::{AppError, AppResult, events::AppEvent, mailbox_ports::Start};
use crate::domain::{
    history::HistoryProgress,
    model::{Account, Store},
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

fn busy_mailbox() -> AppError {
    AppError::new("mailbox_busy", "Something of this account is still on its way to the provider. Try again in a moment.")
}

fn waits_for_send(store: &Store, id: u32) -> bool {
    store.outbox.iter().any(|item| item.draft.account_id == id
        && matches!(item.status, DeliveryStatus::Unknown | DeliveryStatus::SentNotSaved))
}

pub(crate) fn check_transfer(store: &Store, id: u32) -> AppResult<()> {
    if under_way(store, id) || waits_for_send(store, id) { Err(busy_mailbox()) } else { Ok(()) }
}

impl MailService {
    /// A refusal before the first sync must still make Reconnect available in account settings.
    fn migration_failed(&self, account: &Account, error: &AppError) -> AppResult<super::SyncReport> {
        let errors = vec![self.sync_failed(account, error)?];
        let needs_reconnect = lock_set(&self.sign_in_expired).contains(&account.id);
        self.sync_progress.update(account.id, SyncPhase::Error, 0, errors.clone(), needs_reconnect);
        self.context.events.emit(AppEvent::SyncProgress { account_id: account.id, phase: SyncPhase::Error, added: 0 });
        Ok(super::SyncReport { added: 0, errors })
    }

    /// The account worker runs this after login and at startup. The final sync of a transfer never re-enters it.
    pub fn sync_connected(&self, account_id: u32) -> AppResult<super::SyncReport> {
        let store = self.context.read_shared()?;
        if let Some(account) = store.account(account_id)
            && account.has_google_login() && account.transport() == Transport::Folders && !account.remote.keep_folders
            && let Some(source) = self.context.mail.mailbox(account)
        {
            let receipt = store.settings.settings_credential_receipt.clone();
            if lock_set(&self.deferred_migrations).get(&account_id) == Some(&receipt) {
                return self.sync_account(account_id);
            }
            let busy = check_transfer(&store, account_id).is_err();
            let account = match self.context.account(&store, account_id) {
                Ok(account) => account,
                Err(error) => return self.migration_failed(account, &error),
            };
            drop(store);
            let mut there = account.clone();
            there.remote.transport = Transport::Identities;
            if busy {
                return if source.opens_folders(&there)? { self.sync_account(account_id) } else { Err(busy_mailbox()) };
            }
            // A 401 during start can replace a full grant with gmail.modify. Only the renewed grant counts.
            let start = match source.start(&there) {
                Ok(start) => start,
                Err(error) => {
                    let refused = matches!(error.code, "gmail_api_disabled" | "gmail_domain_policy" | "gmail_permission_missing");
                    if (refused || matches!(error.code, "gmail_api_paused" | "external")) && source.opens_folders(&there)? {
                        if refused {
                            lock_set(&self.deferred_migrations).insert(account_id, receipt);
                            self.context.events.emit(AppEvent::Notice { text: error.message });
                        }
                        return self.sync_account(account_id);
                    }
                    return self.migration_failed(&account, &error);
                }
            };
            let start = if !source.opens_folders(&there)? {
                None
            } else if self.sync_account(account_id)?.errors.is_empty() {
                Some(start)
            } else {
                // A denied IMAP login can pause this credential. Verify the API again and read Inbox from scratch.
                self.context.mail.check_login(&there)?;
                None
            };
            self.commit_transfer(&account, Transport::Identities, start, true)?;
        }
        self.sync_account(account_id)
    }

    /// The mailbox goes by `to` from now on. What the sign-in does not open is refused, and nothing changes: a mailbox that
    /// cannot go back to its folders can only be suspended.
    pub fn move_to(&self, account_id: u32, to: Transport) -> AppResult<()> {
        let (account, _) = self.opened(account_id)?;
        if account.transport() == to {
            if to == Transport::Folders && account.has_google_login() && !account.remote.keep_folders {
                self.context.update(|store| {
                    let own = store.accounts.iter_mut().find(|own| own.id == account_id && own.same_way(&account)).ok_or_else(moved)?;
                    own.remote.keep_folders = true;
                    Ok(())
                })?;
            }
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

        self.commit_transfer(&account, to, start, false)
    }

    fn commit_transfer(&self, before: &Account, to: Transport, start: Option<Start>, automatic: bool) -> AppResult<()> {
        let account_id = before.id;
        let lock = self.account_lock(account_id);
        let _guard = lock.lock().map_err(|_| AppError::storage("Mail operation lock failed"))?;
        // The actions of this process that are not in the queue.
        let acting: Vec<u64> = lock_set(&self.in_flight).iter().copied().collect();
        self.context.update_with_events(|store| {
            // A reconnect can replace the token without changing the address or the client id.
            let account = self.context.account(store, account_id)?;
            if account.transport() != before.transport() || account.email != before.email || account.oauth_client_id != before.oauth_client_id
                || account.password != before.password || (to == Transport::Identities && !account.same_way(before))
                || (automatic && account.remote.keep_folders) {
                return Err(moved());
            }
            if under_way(store, account_id) || (automatic && waits_for_send(store, account_id))
                || acting.iter().any(|id| store.email(*id).is_some_and(|row| row.account_id == account_id)) {
                return Err(busy_mailbox());
            }
            let now = self.context.clock.now();
            let own = store.accounts.iter_mut().find(|own| own.id == account_id).ok_or_else(moved)?;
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
            own.remote.keep_folders = to == Transport::Folders;
            Ok(((), vec![AppEvent::AccountsChanged]))
        })
    }
}
