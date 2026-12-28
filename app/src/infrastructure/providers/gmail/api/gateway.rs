//! A Gmail mailbox that lives on the Gmail API alone (docs/specs/2026-12-27-gmail-api-design.md). What it cannot do it
//! refuses: it never goes back to IMAP or SMTP by itself. No mailbox uses it outside the tests.
use super::{Call, GmailApi, can_go_later};
use crate::application::{AppError, AppResult, indexing_ports::IndexSource, mailbox_ports::MailboxSource, ports::*};
use crate::domain::outbox::{Accepted, ProviderCapabilities, RemoteDraft};
use crate::infrastructure::{providers::gmail::{gateway::watch, gmail_drafts, mail}, refused_sign_in};
use crate::model::{Account, Email, SenderAlias};
use serde_json::Value;
use std::sync::Arc;

pub struct ApiGateway {
    pub api: Arc<GmailApi>,
    /// Where the files of the messages kept on this computer go.
    pub attachments: std::path::PathBuf,
}

fn unsupported<T>() -> AppResult<T> {
    Err(AppError::new("unsupported_capability", "The Gmail API does not go through folders"))
}

impl MailGateway for ApiGateway {
    /// The addresses of IMAP and SMTP stay with the account, for the day it goes back to them.
    fn configure(&self, account: &mut Account) -> AppResult<()> {
        mail::configure(account);
        Ok(())
    }
    fn provider_report(&self, account: &Account) -> AppResult<Value> {
        Ok(serde_json::json!({"gmail_api": self.api.report(account)?}))
    }
    fn capabilities(&self, account: &Account) -> ProviderCapabilities {
        ProviderCapabilities {
            provider_id: account.resolved_provider_id().into(),
            sync: true,
            history: true,
            remote_actions: true,
            remote_search: true,
            native_threads: true,
            remote_drafts: true,
            labels: true,
            send: true,
            max_attachment_bytes: crate::rules::ATTACHMENT_CAP_BYTES,
            ..Default::default()
        }
    }
    /// By hand, so also during the pause after a refusal, and it ends it.
    fn check_login(&self, account: &Account) -> AppResult<()> {
        self.api.verify(&Call::interactive(account))?;
        refused_sign_in::forget(account);
        Ok(())
    }
    fn list_sender_aliases(&self, account: &Account) -> AppResult<Vec<SenderAlias>> {
        refused_sign_in::attempt(account, || gmail_drafts::list_sender_aliases(&self.api, account))
    }
    fn list_labels(&self, account: &Account) -> AppResult<Value> {
        refused_sign_in::attempt(account, || gmail_drafts::list_labels(&self.api, account))
    }
    fn manage_label(&self, account: &Account, action: &str, name: &str, new_name: Option<&str>) -> AppResult<Value> {
        refused_sign_in::attempt(account, || gmail_drafts::manage_label(&self.api, account, action, name, new_name))
    }
    fn list_remote_drafts(&self, account: &Account) -> AppResult<Vec<RemoteDraft>> {
        refused_sign_in::attempt(account, || gmail_drafts::list(&self.api, account))
    }
    fn save_remote_draft(&self, account: &Account, draft: &RemoteDraft) -> AppResult<RemoteDraft> {
        gmail_drafts::save(&self.api, account, draft)
    }
    fn delete_remote_draft(&self, account: &Account, id: &str) -> AppResult<()> {
        gmail_drafts::delete(&self.api, account, id)
    }
    fn send_remote_draft(&self, account: &Account, sender_name: &str, message: OutgoingMessage, id: &str, revision: &str) -> AppResult<()> {
        self.deliver(account, sender_name, message, Some((id, revision))).map(drop)
    }
    fn send(&self, account: &Account, sender_name: &str, message: OutgoingMessage) -> AppResult<()> {
        self.deliver(account, sender_name, message, None).map(drop)
    }
    fn deliver(&self, account: &Account, sender_name: &str, message: OutgoingMessage, draft: Option<(&str, &str)>) -> AppResult<Accepted> {
        self.api.deliver(account, sender_name, message, draft)
    }
    fn retry_refused_delivery(&self, _account: &Account, reason: &str) -> bool {
        can_go_later(reason)
    }
    fn retry_scheduled_delivery(&self, _account: &Account, reason: &str) -> bool {
        can_go_later(reason)
    }
    fn mailbox(&self, _account: &Account) -> Option<&dyn MailboxSource> {
        Some(self)
    }
    /// Only a signal, where the permission given includes IMAP: without it the timer does the same work.
    fn watch(&self, account: &Account) -> AppResult<Box<dyn MailWatch>> {
        if !self.api.opens_imap(&Call::interactive(account))? {
            return Err(AppError::new("idle_unsupported", "The permission given to Qamille does not include mail notifications"));
        }
        // IMAP can be closed to a mailbox whose sign-in is good: its refusal is not one of the Gmail API, and stops nothing else.
        watch(account).map_err(|error| AppError::new("idle_unavailable", error.message))
    }
    fn index_source(&self, _account: &Account) -> Option<&dyn IndexSource> {
        Some(self)
    }
    fn load_body(&self, account: &Account, email: &Email) -> AppResult<Email> {
        self.whole_message(account, email)
    }
    fn load_body_preview(&self, account: &Account, email: &Email) -> AppResult<Email> {
        self.message(account, email)
    }
    fn attachment_bytes(&self, account: &Account, email: &Email, attachment_id: u64) -> AppResult<Vec<u8>> {
        self.attachment(account, email, attachment_id)
    }
    fn inline_pictures(&self, account: &Account, email: &Email, ids: &[String]) -> AppResult<Vec<(String, Vec<u8>)>> {
        self.pictures(account, email, ids)
    }
    fn originals(&self, account: &Account, emails: &[Email]) -> AppResult<Vec<Vec<u8>>> {
        self.untouched(account, emails)
    }
    fn thread(&self, account: &Account, email: &Email) -> AppResult<Vec<Email>> {
        self.conversation(account, email)
    }
    fn sync(&self, _account: &Account) -> AppResult<SyncBatch> {
        unsupported()
    }
    fn apply(&self, _account: &Account, _uid: u32, _action: RemoteAction) -> AppResult<()> {
        unsupported()
    }
}
