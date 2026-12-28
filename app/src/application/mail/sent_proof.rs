//! The proof that a message has left, for a send that nobody confirmed (docs/specs/2026-12-27-gmail-api-design.md, 7).
//! It is looked for among the sent messages, after a look at a mailbox read by identity. One message that is certainly
//! the one written here closes the send. With none, with two, or with one that cannot be read, the send stays to
//! verify: nothing here sends a message again.
use super::{ARRIVAL_SLACK_SECS, MailService, lock_set};
use crate::application::{
    AppError, AppResult, activity,
    drafts::{DraftService, has_left},
    events::AppEvent,
    mcp_outbox::{pending_draft_action, recovery_deadline},
};
use crate::domain::{
    activity::ActivityOutcome,
    emails::{Parts, SharedEmail},
    mail_identity::{same_words, sent_content},
    model::{Account, Email, Store},
    outbox::{Delivery, DeliveryStatus},
    sync_merge,
    undo::{UndoAction, UndoOperation, UndoStatus},
};

/// With more messages than these that look like it, the answer would be a doubt anyway.
const ALIKE: usize = 10;

/// Handed to the provider, without a word on how it ended. The person has not closed its notice yet.
fn in_doubt(delivery: &Delivery) -> bool {
    delivery.attempt.is_some() && matches!(delivery.status, DeliveryStatus::Unknown | DeliveryStatus::SentNotSaved)
}
fn same_id(left: &Email, right: &Email) -> bool {
    left.message_id.trim_matches(['<', '>']) == right.message_id.trim_matches(['<', '>'])
}

impl MailService {
    /// The look that calls this has gone well, and stays so whatever happens here: the next one tries again.
    pub(super) fn prove_sent(&self, account_id: u32) {
        if let Err(error) = self.look_for_proofs(account_id) {
            eprintln!("sent mail: the sends to verify of account {account_id} were not looked for: {}", error.code);
        }
    }

    fn look_for_proofs(&self, account_id: u32) -> AppResult<()> {
        // An action still under way tells its own end.
        let open = |store: &Store, one: &Delivery| in_doubt(one) && one.draft.account_id == account_id && !pending_draft_action(store, one.draft.id);
        let store = self.context.read_shared()?;
        if !store.outbox.iter().any(|one| open(&store, one)) {
            return Ok(());
        }
        drop(store);
        let (account, store) = self.opened(account_id)?;
        let drafts = DraftService::new(self.context.clone());
        for delivery in store.outbox.iter().filter(|one| open(&store, one)) {
            // Without its files, nobody can tell which message it is.
            let Ok(written) = drafts.sent_copy(&store, &delivery.draft, &delivery.plain, &delivery.sender_name) else { continue };
            if let Some(found) = self.proof(&account, &store, delivery, &written)? {
                self.close_sent(account_id, delivery, written, &found)?;
            }
        }
        Ok(())
    }

    /// The one message at the provider that is `written`. The Message-ID is enough: Qamille makes it from the sender,
    /// the recipients, the text and the files, and only the owner of the mailbox puts messages among the sent.
    fn proof(&self, account: &Account, store: &Store, delivery: &Delivery, written: &Email) -> AppResult<Option<SharedEmail>> {
        let Some(sent) = account.remote.labels.iter().find(|label| label.name == "\\Sent") else { return Ok(None) };
        let started = delivery.attempt.as_ref().map_or(delivery.created_at, |attempt| attempt.started_at);
        let when = started - ARRIVAL_SLACK_SECS..=recovery_deadline(started) + ARRIVAL_SLACK_SECS;
        let mut near = Vec::new();
        store.emails.glances(Some(account.id), |row| {
            if when.contains(&row.date) {
                near.push(row.id);
            }
        })?;
        let mut alike: Vec<SharedEmail> = Vec::new();
        for ids in near.chunks(sync_merge::BATCH) {
            alike.extend(store.emails.pick(ids, Parts::Heads)?.into_iter().filter(|row| {
                row.remote_global_id.is_some() && !row.local_sent && !row.remote_deleted && row.remote_labels.contains(&sent.id)
                    && (same_id(row, written) || (row.from_addr.eq_ignore_ascii_case(&written.from_addr) && same_words(&row.subject, &written.subject)))
            }));
        }
        if alike.iter().any(|row| same_id(row, written)) {
            alike.retain(|row| same_id(row, written));
        } else if alike.len() > ALIKE {
            return Ok(None);
        } else {
            let mut same = Vec::new();
            for row in alike {
                match self.same_as_written(account, delivery, written, &row)? {
                    Some(true) => same.push(row),
                    Some(false) => {}
                    None => return Ok(None),
                }
            }
            alike = same;
        }
        Ok(if alike.len() == 1 { alike.pop() } else { None })
    }

    /// Whether a sent message has the content that was written here; `None` when it did not come. Each is downloaded once.
    fn same_as_written(&self, account: &Account, delivery: &Delivery, written: &Email, row: &Email) -> AppResult<Option<bool>> {
        let known = lock_set(&self.compared).get(&(delivery.id, row.id)).copied();
        if known.is_some() {
            return Ok(known);
        }
        let raw = self.context.mail.originals(account, std::slice::from_ref(row))?.pop().unwrap_or_default();
        if raw.is_empty() {
            return Ok(None);
        }
        let same = sent_content(written, &raw).is_some();
        lock_set(&self.compared).insert((delivery.id, row.id), same);
        Ok(Some(same))
    }

    /// Writes that the message has left, as its own answer would have done, and takes its notice away.
    fn close_sent(&self, account_id: u32, delivery: &Delivery, mut sent: Email, found: &Email) -> AppResult<()> {
        let receipt = std::mem::replace(&mut sent.message_id, found.message_id.clone());
        sent.remote_global_id = found.remote_global_id;
        sent.remote_thread.clone_from(&found.remote_thread);
        let lock = self.account_lock(account_id);
        let _guard = lock.lock().map_err(|_| AppError::storage("Mail operation lock failed"))?;
        let notices = self.context.update_with_events(|store| {
            let there = store.email(found.id).is_some_and(|row| row.remote_global_id == found.remote_global_id && !row.local_sent);
            let Some(at) = store.outbox.iter().position(|one| one.id == delivery.id && in_doubt(one)).filter(|_| there) else {
                return Ok((Vec::new(), Vec::new()));
            };
            let mut events = has_left(store, &delivery.draft, sent, delivery.requires_mcp_send);
            let over = |one: &UndoAction| one.status == UndoStatus::Failed && matches!(one.operation, UndoOperation::SendDraft { draft_id, .. } if draft_id == delivery.draft.id);
            let notices: Vec<u64> = store.undo_actions.iter().filter(|one| over(one)).map(|one| one.id).collect();
            store.undo_actions.retain(|one| !over(one));
            events.extend(notices.iter().map(|id| AppEvent::UndoRemoved { id: *id }));
            let one = &mut store.outbox[at];
            one.status = DeliveryStatus::Sent;
            one.error = None;
            one.updated_at = self.context.clock.now();
            one.compact(receipt);
            Ok((notices, events))
        })?;
        for id in notices {
            activity::set_undo_outcome(&self.context, id, ActivityOutcome::Done, None);
        }
        Ok(())
    }
}
