use super::{AppError, AppResult, ServiceContext, events::AppEvent, ports::{OutgoingMessage, RegionalSettings}};
use crate::domain::{
    emails::{Parts, SharedEmail, Which},
    mail_identity::{known, merge_remote, parse_recipient},
    message::NO_SUBJECT,
    model::{Draft, Email, NO_SIGNATURE, SignatureBinding, Store},
    outbox::SendWarning,
    richtext, rules, send_review,
};
use std::sync::{Arc, Mutex};

pub fn addresses(s: &str) -> Vec<String> {
    let (mut quoted, mut escaped, mut angle) = (false, false, false);
    s.split(|ch| {
        if escaped {
            escaped = false;
        } else if quoted && ch == '\\' {
            escaped = true;
        } else if ch == '"' {
            quoted = !quoted;
        } else if !quoted {
            match ch {
                '<' => angle = true,
                '>' => angle = false,
                ',' | ';' if !angle => return true,
                _ => {}
            }
        }
        false
    }).map(str::trim).filter(|s| !s.is_empty()).map(String::from).collect()
}

/// The worker rechecks the exact version the compose window approved, under the write lock.
/// Entries from older versions without a revision require a fresh user confirmation.
pub(super) fn check_confirmation(store: &Store, id: u64) -> AppResult<()> {
    for action in store.undo_actions.iter().filter(|a| a.operation.draft_id() == Some(id)
        && a.status != crate::domain::undo::UndoStatus::Failed) {
        let draft = store.drafts.iter().find(|d| d.id == id).ok_or_else(|| AppError::missing("Draft"))?;
        if action.operation.draft_revision() != Some(draft.updated) {
            return Err(AppError::new("revision_conflict", "This draft changed. Reopen it before confirming."));
        }
        if action.status == crate::domain::undo::UndoStatus::Pending {
            return Err(AppError::new("action_pending", "Undo the pending draft action first"));
        }
    }
    Ok(())
}

pub(super) fn validate_sender(store: &Store, draft: &Draft) -> AppResult<()> {
    let account = store.account(draft.account_id).ok_or_else(|| AppError::missing("Account"))?;
    if account.sender_address(draft.from_alias.as_deref()).is_none() {
        return Err(AppError::validation("Choose a sender configured for this account"));
    }
    if draft.signature_id.is_some_and(|id| store.signature(id).is_none()) {
        return Err(AppError::missing("Signature"));
    }
    Ok(())
}

/// The text a reply or a forward carries below the new one, headed in the language of the program.
fn quoted(email: &Email, forward: bool, regional: &RegionalSettings) -> String {
    let italian = regional.locale.starts_with("it");
    let date = rules::fmt_full_in(email.date, &regional.locale, regional.time_zone.parse().unwrap_or(chrono_tz::UTC));
    if !forward {
        return if italian {
            format!("Il {date}, {} ha scritto:\n{}", email.from_addr, email.body)
        } else {
            format!("On {date}, {} wrote:\n{}", email.from_addr, email.body)
        };
    }
    let from = if email.from_name.is_empty() || email.from_name == email.from_addr {
        email.from_addr.clone()
    } else {
        format!("{} <{}>", email.from_name, email.from_addr)
    };
    let (title, labels) = if italian {
        ("Messaggio inoltrato", ["Da", "Data", "Oggetto", "A", "Cc"])
    } else {
        ("Forwarded message", ["From", "Date", "Subject", "To", "Cc"])
    };
    let mut text = format!("---------- {title} ----------\n");
    for (label, value) in labels.iter().zip([from, date, email.subject.clone(), email.to.join(", "), email.cc.join(", ")]) {
        if !value.is_empty() {
            text.push_str(&format!("{label}: {value}\n"));
        }
    }
    text + "\n" + &email.body
}

/// The person's mailboxes an address belongs to: the one it names or, when it names none, those that can write as it.
pub(crate) fn owners(store: &Store, to: &str) -> Vec<u32> {
    let Ok(mailbox) = parse_recipient(to) else { return Vec::new() };
    let address = mailbox.email.to_string();
    let named: Vec<_> = store.accounts.iter().filter(|account| account.email.eq_ignore_ascii_case(&address)).map(|account| account.id).collect();
    if !named.is_empty() {
        return named;
    }
    store.accounts.iter().filter(|account| account.alias(&address).is_some()).map(|account| account.id).collect()
}

/// Who a reply goes to: whoever wrote the message or, for one the person sent, whoever they sent it to.
fn reply_target(store: &Store, email: &Email) -> String {
    let own = |to: &str| !owners(store, to).is_empty();
    // Another mailbox of the person is somebody to write to, even when the one the message sits in can write as it.
    let here = |to: &str| owners(store, to).contains(&email.account_id);
    // A message among the sent left from here, whichever of the person's addresses it carries.
    let sent = here(&email.from_addr) || ((email.local_sent || email.folder == "Sent") && own(&email.from_addr));
    // A form of one's own site writes as oneself and names who asked in Reply-To.
    if sent && email.reply_to_addresses.iter().all(|to| own(to)) {
        let others: Vec<_> = email.to.iter().map(String::as_str).filter(|to| !here(to)).collect();
        if !others.is_empty() {
            return others.join(", ");
        }
    }
    email.reply_recipients().join(", ")
}

/// The Message-IDs of the conversation above `parent`, oldest first, for the References header.
fn ancestors(store: &Store, parent: &Email) -> Vec<String> {
    const LONGEST_CHAIN: usize = 20;
    fn bare(id: &str) -> &str { id.trim().trim_matches(['<', '>']) }
    let own = bare(&parent.message_id);
    let mut chain: Vec<String> = Vec::new();
    let mut message = Some(SharedEmail::from(parent.clone()));
    while let Some(email) = message {
        let known = chain.len();
        for id in std::iter::once(&email.in_reply_to).chain(email.references.iter().rev()).map(|id| bare(id)) {
            if !id.is_empty() && id != own && !chain.iter().any(|above| above == id) {
                chain.push(id.to_owned());
            }
        }
        // Its References name everything above it, also what is not saved here: only a message without them
        // (sent from here, or saved before they were kept) is followed through its own parent.
        let followed = email.references.is_empty() && chain.len() > known && chain.len() < LONGEST_CHAIN;
        let above = bare(&email.in_reply_to);
        let link = [above.to_owned()].into();
        let found = followed
            .then(|| store.emails.select(Some(parent.account_id), Which::Linked(&link), Parts::Heads, |e| bare(&e.message_id) == above));
        message = found.and_then(|found| store.emails.note(found).into_iter().next());
    }
    if chain.len() > LONGEST_CHAIN {
        // The first message is the one that names the conversation: a long chain loses those after it.
        let first = chain.pop();
        chain.truncate(LONGEST_CHAIN - 1);
        chain.extend(first);
    }
    chain.into_iter().rev().collect()
}

/// Start desktop and assistant drafts with the same sender, signature and quoted conversation.
pub(crate) fn new_message(
    store: &Store, account_id: u32, source: Option<&Email>, forward: bool, regional: &RegionalSettings, now: i64,
) -> AppResult<Draft> {
    let account = store.account(account_id).ok_or_else(|| AppError::missing("Account"))?;
    let mut draft = Draft {
        account_id,
        signature_id: store.signature_for_new(account_id),
        signature_after_quote: account.signature_after_quote,
        updated: now,
        ..Default::default()
    };
    if let Some(email) = source {
        let prefix = if forward { send_review::FORWARD_MARK } else { send_review::REPLY_MARK };
        // The words shown for a message without a subject are nobody's subject.
        let subject = if email.subject == NO_SUBJECT { "" } else { email.subject.as_str() };
        draft.subject = if subject.to_lowercase().starts_with(&prefix.to_lowercase()) {
            subject.to_owned()
        } else {
            format!("{prefix} {subject}")
        };
        draft.quote = quoted(email, forward, regional);
        if !forward {
            if email.pec.as_ref().is_some_and(|pec| pec.kind.is_receipt()) {
                return Err(AppError::validation("A receipt cannot be answered"));
            }
            draft.to = reply_target(store, email);
            draft.reply_to = Some(email.id);
        }
        if account.id == email.account_id {
            // The first of our addresses in To/Cc wins. A primary recipient beats a copied alias.
            let recipient = email.to.iter().chain(&email.cc).find(|address| {
                account.email.eq_ignore_ascii_case(address) || account.alias(address).is_some()
            });
            // The other mailbox a reply goes to can be an alias of this one too: it does not write to itself.
            let alias = recipient.and_then(|address| account.alias(address)).filter(|alias| {
                owners(store, &alias.email).contains(&account_id) || !addresses(&draft.to).iter().any(|to| to.eq_ignore_ascii_case(&alias.email))
            });
            if let Some(alias) = alias {
                draft.from_alias = Some(alias.email.clone());
                draft.signature_id = alias.signature_id;
                draft.signature_after_quote = alias.signature_after_quote;
            } else if !forward && account.signature == SignatureBinding::MostRecent {
                draft.signature_id = store.signature_for_reply(email);
            }
        }
    }
    Ok(draft)
}

/// Writes that the message of `draft` has left: its copy among the sent, and what follows for the draft, for the message
/// it answers and for the signature.
pub(super) fn has_left(store: &mut Store, draft: &Draft, mut sent: Email, by_assistant: bool) -> Vec<AppEvent> {
    let (id, account_id) = (draft.id, sent.account_id);
    // Preserve an external edit made while SMTP was running.
    let had_draft = store.drafts.iter().any(|d| d.id == id);
    store.drafts.retain(|d| d.id != id || d.updated != draft.updated);
    let draft_removed = had_draft && !store.drafts.iter().any(|d| d.id == id);
    let listed = known(&store.emails, account_id, &sent);
    let sent_id = listed.unwrap_or_else(|| store.new_id());
    sent.id = sent_id;
    sent.thread_id = draft.reply_to.and_then(|r| store.email(r)).map(|e| e.thread_id.clone()).unwrap_or_else(|| sent.message_id.trim_matches(['<', '>']).to_string());
    // thread_id copies the parent's thread, which is one level too high for a reply to a
    // reply, so the direct parent is recorded on its own (ADR-0010).
    sent.in_reply_to = draft.reply_to.and_then(|r| store.email(r)).map(|e| e.message_id.trim_matches(['<', '>']).to_string()).unwrap_or_default();
    for (index, attachment) in sent.attachments.iter_mut().enumerate() { attachment.id = sent_id.saturating_mul(1000).saturating_add(index as u64); }
    match listed.and_then(|id| store.emails.by_id_mut(id)) {
        // The provider listed it before this write: one message, one row, with the text and the files written here.
        // Where the mailbox is read by identity, all the rest is as the provider says.
        Some(row) if row.remote_generation > 0 => {
            row.local_sent = true;
            row.outgoing_fingerprint = sent.outgoing_fingerprint;
            row.body = sent.body;
            row.attachments = sent.attachments;
            (row.remote_only, row.storage_evicted, row.attachments_unknown) = (false, false, false);
        }
        Some(row) => {
            merge_remote(&mut sent, row);
            *row = sent.into();
        }
        None => store.emails.push(sent),
    }
    let mut touched = vec![sent_id];
    if let Some(e) = draft.reply_to.and_then(|r| store.email_mut(r)) {
        e.replied = true;
        touched.push(e.id);
    }
    if draft.from_alias.is_none() {
        // «None» is remembered only where the person could choose: not without signatures, nor for a mailbox
        // bound to one, nor for what an assistant sends.
        let has_signatures = !store.signatures.is_empty();
        if let Some(a) = store.accounts.iter_mut().find(|a| a.id == account_id) {
            if draft.signature_id.is_some() {
                a.last_signature = draft.signature_id;
            } else if has_signatures && !by_assistant && a.signature == SignatureBinding::MostRecent {
                a.last_signature = Some(NO_SIGNATURE);
            }
        }
    }
    let mut events = Vec::new();
    if draft_removed {
        events.push(AppEvent::DraftsChanged { ids: vec![id] });
    }
    events.push(AppEvent::EmailChanged { account_id, ids: touched });
    events.push(AppEvent::CountsChanged { account_id });
    events
}

#[derive(Clone)]
pub struct DraftService {
    context: Arc<ServiceContext>,
    operation: Arc<Mutex<()>>,
}
impl DraftService {
    pub fn new(context: Arc<ServiceContext>) -> Self {
        Self {
            context,
            operation: Arc::new(Mutex::new(())),
        }
    }
    pub fn list(&self) -> AppResult<Vec<Draft>> {
        let mut drafts = self.context.read_shared()?.drafts.clone();
        drafts.sort_by_key(|d| std::cmp::Reverse(d.updated));
        Ok(drafts)
    }
    pub fn create(
        &self,
        account_id: Option<u32>,
        reply_to: Option<u64>,
        forward: bool,
    ) -> AppResult<Draft> {
        self.create_with_attachments(account_id, reply_to, forward, Vec::new())
    }
    /// `attachments` are managed copies: a forward carries the files of its source
    /// (`MailService::attachment_files`).
    pub fn create_with_attachments(
        &self,
        account_id: Option<u32>,
        reply_to: Option<u64>,
        forward: bool,
        attachments: Vec<String>,
    ) -> AppResult<Draft> {
        let email = reply_to.map(|id| super::mail::MailService::new(self.context.clone()).read(id)).transpose()?;
        self.context.update_with_events(|store| {
            let account_id = account_id
                .or_else(|| email.as_ref().map(|e| e.account_id))
                .or_else(|| store.accounts.first().map(|a| a.id))
                .ok_or_else(|| AppError::validation("Add an account first"))?;
            let regional = self.context.clock.regional(&store.settings);
            let mut draft = new_message(store, account_id, email.as_ref(), forward, &regional, self.context.clock.now())?;
            draft.id = store.new_id();
            draft.attachments = attachments;
            store.drafts.push(draft.clone());
            Ok((
                draft.clone(),
                vec![AppEvent::DraftsChanged {
                    ids: vec![draft.id],
                }],
            ))
        })
    }
    /// Recover local edits in one commit, even if the original changed or disappeared.
    pub fn save_copy(&self, source: Draft) -> AppResult<Draft> {
        self.context.update_with_events(|store| {
            validate_sender(store, &source)?;
            // Only message content belongs to the new draft, never delivery or provider state.
            let draft = Draft {
                id: store.new_id(),
                updated: self.context.clock.now(),
                account_id: source.account_id,
                from_alias: source.from_alias,
                signature_id: source.signature_id,
                signature_after_quote: source.signature_after_quote,
                to: source.to,
                cc: source.cc,
                bcc: source.bcc,
                subject: source.subject,
                body: source.body,
                reply_to: source.reply_to,
                attachments: source.attachments,
                format: source.format,
                quote: source.quote,
                ..Default::default()
            };
            let id = draft.id;
            store.drafts.push(draft.clone());
            Ok((draft, vec![AppEvent::DraftsChanged { ids: vec![id] }]))
        })
    }

    pub fn save(&self, mut draft: Draft) -> AppResult<Draft> {
        let _guard = self
            .operation
            .lock()
            .map_err(|_| AppError::storage("Draft operation lock failed"))?;
        self.context.update_with_events(|store| {
            if store.outbox.iter().any(|o|o.draft.id==draft.id && matches!(o.status,crate::domain::outbox::DeliveryStatus::Queued|crate::domain::outbox::DeliveryStatus::Scheduled|crate::domain::outbox::DeliveryStatus::Sending|crate::domain::outbox::DeliveryStatus::Unknown|crate::domain::outbox::DeliveryStatus::SentNotSaved)) {
                return Err(super::mcp_outbox::held_by_delivery(store, draft.id));
            }
            if store.undo_actions.iter().any(|a| {
                a.status != crate::domain::undo::UndoStatus::Failed
                    && a.operation.draft_id() == Some(draft.id)
            }) {
                return Err(AppError::validation(
                    "Undo the pending action before editing this draft",
                ));
            }
            validate_sender(store, &draft)?;
            if draft
                .send_at
                .is_some_and(|t| t > self.context.clock.now() + rules::MAX_DAYS_SEND_LATER * 86400)
            {
                return Err(AppError::validation(
                    "Scheduled messages must be within 180 days",
                ));
            }
            let existing = store
                .drafts
                .iter_mut()
                .find(|d| d.id == draft.id)
                .ok_or_else(|| AppError::missing("Draft"))?;
            if existing.updated != draft.updated {
                return Err(AppError::new(
                    "conflict",
                    "This draft changed elsewhere. Reopen it before saving.",
                ));
            }
            if draft.account_id != existing.account_id
                && (existing.cloud_sync_pending || existing.remote_id.is_some())
            {
                return Err(AppError::new(
                    "cloud_draft_account_locked",
                    "This draft is linked to a cloud account or is synchronizing. Create a new draft to send from another account.",
                ));
            }
            // Cloud synchronization owns these fields. An editor opened before a
            // provider request must not erase its claim or its completed result.
            draft.remote_id = existing.remote_id.clone();
            draft.remote_revision = existing.remote_revision.clone();
            draft.cloud_content_hash = existing.cloud_baseline(&store.signatures);
            draft.cloud_sync_key = existing.cloud_sync_key.clone();
            draft.cloud_sync_pending = existing.cloud_sync_pending;
            draft.updated = self.context.clock.now().max(existing.updated + 1);
            *existing = draft.clone();
            Ok((
                draft.clone(),
                vec![AppEvent::DraftsChanged {
                    ids: vec![draft.id],
                }],
            ))
        })
    }
    pub fn discard(&self, id: u64) -> AppResult<()> {
        self.discard_checked(id,None)
    }
    pub fn discard_revision(&self,id:u64,expected_revision:i64)->AppResult<()> {
        self.discard_checked(id,Some(expected_revision))
    }
    fn discard_checked(&self,id:u64,revision:Option<i64>)->AppResult<()> {
        let _guard = self
            .operation
            .lock()
            .map_err(|_| AppError::storage("Draft operation lock failed"))?;
        let snapshot=self.context.read()?;
        let draft=snapshot.drafts.iter().find(|d|d.id==id).cloned().ok_or_else(||AppError::missing("Draft"))?;
        let check=|store:&crate::model::Store|->AppResult<()>{
            check_confirmation(store, id)?;
            let d=store.drafts.iter().find(|d|d.id==id).ok_or_else(||AppError::missing("Draft"))?;
            if revision.is_some_and(|r|r!=d.updated)||d.updated!=draft.updated {return Err(AppError::new("revision_conflict","Draft changed before deletion"));}
            if store.outbox.iter().any(|o|o.draft.id==id&&matches!(o.status,crate::domain::outbox::DeliveryStatus::Queued|crate::domain::outbox::DeliveryStatus::Scheduled|crate::domain::outbox::DeliveryStatus::Sending|crate::domain::outbox::DeliveryStatus::Unknown|crate::domain::outbox::DeliveryStatus::SentNotSaved)){return Err(super::mcp_outbox::held_by_delivery(store, id));}
            if store.undo_actions.iter().any(|a|a.status==crate::domain::undo::UndoStatus::Pending&&a.operation.draft_id()==Some(id)){return Err(AppError::new("action_pending","Undo the pending draft action before deletion"));}
            Ok(())
        };
        check(&snapshot)?;
        if let Some(remote)=&draft.remote_id {let account=self.context.account(&snapshot,draft.account_id)?;self.context.mail.delete_remote_draft(&account,remote)?;}
        self.context.update_with_events(|store| {
            check(store)?;
            store.drafts.retain(|d| d.id != id);
            Ok((
                (),
                vec![AppEvent::DraftsChanged { ids: vec![id] }],
            ))
        })
    }
    pub fn send(&self, id: u64) -> AppResult<()> {
        let operation = super::mcp_outbox::enqueue(self.context.clone(), id, None, None, None, false, None)?;
        if operation.status == crate::domain::outbox::DeliveryStatus::Failed {
            super::mcp_outbox::retry_failed(&self.context, operation.id, false)?;
        }
        let delivery = super::mcp_outbox::execute(self.context.clone(), operation.id)?;
        let delivery = super::mcp_outbox::wait_for_delivery(&self.context, delivery)?;
        use crate::domain::outbox::DeliveryStatus;
        match delivery.status {
            DeliveryStatus::Sent => Ok(()),
            DeliveryStatus::Unknown => Err(AppError::new(
                "delivery_unknown",
                "Delivery is uncertain. Check the provider before sending again.",
            )),
            DeliveryStatus::SentNotSaved => Err(AppError::new(
                "sent_not_saved",
                "Message was sent but its local copy could not be saved. Do not send it again.",
            )),
            // The scheduler can make the attempt first: its failure is this one's, and is retried the same way.
            DeliveryStatus::Failed => Err(AppError::delivery_not_started(delivery.error.unwrap_or_default())),
            _ => Err(AppError::new(
                "delivery_pending",
                "Delivery has not completed. Check your Sent mail before sending again.",
            )),
        }
    }
    pub(crate) fn deliver_snapshot(&self, draft: &Draft, plain:&str, html:Option<String>,sender_name:&str,by_assistant:bool) -> AppResult<()> {
        let _guard = self
            .operation
            .lock()
            .map_err(|_| AppError::delivery_not_started("Draft operation lock failed"))?;
        let before_send = |error: AppError| AppError::delivery_not_started(error.message);
        let store = self.context.read_shared().map_err(before_send)?;
        let to = self.validate(&store, draft).map_err(before_send)?;
        let account = self.context.account(&store, draft.account_id).map_err(before_send)?;
        let mut sent = self.sent_copy(&store, draft, plain, sender_name).map_err(before_send)?;
        let rendered = richtext::Rendered { plain:plain.to_string(), html };
        let message = Self::outgoing(&store, draft, to, sent.message_id.clone(), rendered);
        let remote = draft.remote_id.as_deref().map(|id| (id, draft.remote_revision.as_deref().unwrap_or_default()));
        let accepted = self.context.mail.deliver(&account, sender_name, message, remote)?;
        sent.remote_global_id = accepted.id;
        sent.remote_thread = accepted.thread;
        self.context.update_with_events(|current| Ok(((), has_left(current, draft, sent, by_assistant))))
            .map_err(|e| AppError::new("sent_not_saved", format!("Message was sent but the local copy could not be saved. Do not send it again. {}", e.message)))
    }

    /// The copy that stays among the sent, with its text, its files and what proves which message it is.
    pub(super) fn sent_copy(&self, store: &Store, draft: &Draft, plain: &str, sender_name: &str) -> AppResult<Email> {
        let account = store.account(draft.account_id).ok_or_else(|| AppError::missing("Account"))?;
        let from_addr = account.sender_address(draft.from_alias.as_deref())
            .ok_or_else(|| AppError::validation("Choose a sender configured for this account"))?;
        // Snapshot references are immutable and must be readable before sending.
        // Keep their original filenames and bytes available to local Sent/export.
        let mut attachments = Vec::new();
        let mut digests = Vec::new();
        for path in &draft.attachments {
            let name = std::path::Path::new(path).file_name().and_then(|n| n.to_str())
                .ok_or_else(|| AppError::validation("Attachment filename is invalid"))?.to_string();
            let mut attachment = crate::model::Attachment { name: name.clone(), mime: "application/octet-stream".into(), path: Some(path.clone()), ..Default::default() };
            let bytes = self.context.attachments.read_bytes(&attachment)?;
            attachment.size = bytes.len() as u64;
            use sha2::{Digest, Sha256};
            digests.push((name, format!("{:x}", Sha256::digest(&bytes))));
            attachments.push(attachment);
        }
        let mut sent = Email {
            account_id: account.id, folder: "Sent".into(), local_sent: true,
            message_id: super::mcp_outbox::message_id(draft, self.context.attachments.as_ref())?,
            from_name: sender_name.to_string(), from_addr: from_addr.to_owned(), to: addresses(&draft.to), cc: addresses(&draft.cc),
            subject: draft.subject.clone(), body: plain.to_owned(), date: self.context.clock.now(),
            read: true, classified: true, attachments, ..Default::default()
        };
        sent.outgoing_fingerprint = crate::domain::mail_identity::outgoing_fingerprint(&sent, &digests);
        Ok(sent)
    }
    fn outgoing(store: &Store, draft: &Draft, to: Vec<String>, message_id: String, rendered: richtext::Rendered) -> OutgoingMessage {
        let parent = draft.reply_to.and_then(|id| store.email(id));
        OutgoingMessage {
            from_alias: draft.from_alias.clone(),
            message_id:Some(message_id),
            to,
            cc: addresses(&draft.cc),
            bcc: addresses(&draft.bcc),
            subject: draft.subject.clone(),
            plain: rendered.plain,
            html: rendered.html,
            in_reply_to: parent.map(|e| e.message_id.clone()),
            references: parent.map(|e| ancestors(store, e)).unwrap_or_default(),
            // A reply with a subject of its own begins another conversation, as one from another mailbox does.
            thread: parent.filter(|e| e.account_id == draft.account_id && !e.remote_deleted && !e.remote_thread.is_empty() && send_review::same_subject(&e.subject, &draft.subject))
                .map(|e| e.remote_thread.clone()),
            attachments: draft.attachments.clone(),
        }
    }

    /// What the composer asks about this exact revision before it is queued, for every account: what the message seems
    /// to lack, then what its provider may refuse. What cannot be sent at all is an error, not a question. No
    /// credentials, outgoing snapshot, network operation or automatic retry is involved.
    pub fn send_warnings(&self, id: u64, revision: i64) -> AppResult<Vec<SendWarning>> {
        let store = self.context.read_shared()?;
        let draft = store.drafts.iter().find(|draft| draft.id == id)
            .ok_or_else(|| AppError::missing("Draft"))?;
        if draft.updated != revision {
            return Err(AppError::new("revision_conflict", "This draft changed. Reopen it before confirming."));
        }
        let account = store.account(draft.account_id).ok_or_else(|| AppError::missing("Account"))?;
        let to = self.validate(&store, draft)?;
        validate_sender(&store, draft)?;
        let mut warnings = send_review::warnings(draft);
        if self.context.mail.capabilities(account).send_limits.is_none() { return Ok(warnings); }
        let sender = account.sender_name(draft.from_alias.as_deref(), &store.settings.user_name);
        let id = super::mcp_outbox::message_id(draft, self.context.attachments.as_ref())?;
        let rendered = richtext::render_draft(&store, draft);
        let message = Self::outgoing(&store, draft, to, id, rendered);
        warnings.extend(self.context.mail.send_warnings(account, sender, message)?);
        Ok(warnings)
    }

    pub fn validate_send(&self, id: u64) -> AppResult<()> {
        let store = self.context.read_shared()?;
        let draft = store
            .drafts
            .iter()
            .find(|d| d.id == id)
            .ok_or_else(|| AppError::missing("Draft"))?;
        self.validate(&store, draft)?;
        validate_sender(&store, draft)?;
        self.context.account(&store, draft.account_id)?;
        Ok(())
    }
    fn validate(&self, store: &crate::model::Store, draft: &Draft) -> AppResult<Vec<String>> {
        let to = addresses(&draft.to);
        if store.account(draft.account_id).is_some_and(|account| account.is_pec()) {
            // The provider refuses these after taking the message (DM 2 November 2005, 6.3.1).
            if !addresses(&draft.bcc).is_empty() {
                return Err(AppError::validation("Certified mail cannot have Bcc recipients"));
            }
            if to.is_empty() {
                return Err(AppError::validation("Certified mail needs at least one recipient in To"));
            }
            if draft.from_alias.is_some() {
                return Err(AppError::validation("Certified mail is sent only from the address of its mailbox"));
            }
        }
        if to.is_empty() && addresses(&draft.cc).is_empty() && addresses(&draft.bcc).is_empty() {
            return Err(AppError::validation("Add at least one recipient"));
        }
        if draft.subject.contains(['\r','\n']){return Err(AppError::validation("Subject must not contain line breaks"));}
        if let Some(wrong) = to
            .iter()
            .chain(addresses(&draft.cc).iter())
            .chain(addresses(&draft.bcc).iter())
            .find(|a| a.contains(['\r', '\n']) || parse_recipient(a).is_err())
        {
            return Err(AppError::validation(format!("Check the recipient address: {wrong}")));
        }
        let size = self.context.attachments.total_size(&draft.attachments)?;
        if size > rules::ATTACHMENT_CAP_BYTES {
            return Err(AppError::validation("Attachments exceed the 25 MB limit"));
        }
        Ok(to)
    }
}
