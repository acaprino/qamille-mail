//! A Gmail mailbox that lives on the Gmail API alone (docs/specs/2026-12-27-gmail-api-design.md). What it cannot do it
//! refuses: it never goes back to IMAP or SMTP by itself. No mailbox uses it outside the tests.
use super::{Call, GmailApi};
use crate::application::{AppError, AppResult, mailbox_ports::MailboxSource, ports::*};
use crate::domain::outbox::{ProviderCapabilities, RemoteDraft};
use crate::infrastructure::{providers::gmail::{gateway::watch, gmail_drafts, mail}, refused_sign_in};
use crate::model::{Account, SenderAlias};
use serde_json::Value;
use std::sync::Arc;

pub struct ApiGateway(pub Arc<GmailApi>);

fn unsupported<T>() -> AppResult<T> {
    Err(AppError::new("unsupported_capability", "This account does not read or send mail through the Gmail API yet"))
}

impl MailGateway for ApiGateway {
    /// The addresses of IMAP and SMTP stay with the account, for the day it goes back to them.
    fn configure(&self, account: &mut Account) -> AppResult<()> {
        mail::configure(account);
        Ok(())
    }
    fn capabilities(&self, account: &Account) -> ProviderCapabilities {
        ProviderCapabilities {
            provider_id: account.resolved_provider_id().into(),
            sync: true,
            history: true,
            remote_drafts: true,
            labels: true,
            max_attachment_bytes: crate::rules::ATTACHMENT_CAP_BYTES,
            ..Default::default()
        }
    }
    /// By hand, so also during the pause after a refusal, and it ends it.
    fn check_login(&self, account: &Account) -> AppResult<()> {
        self.0.verify(&Call::interactive(account))?;
        refused_sign_in::forget(account);
        Ok(())
    }
    fn list_sender_aliases(&self, account: &Account) -> AppResult<Vec<SenderAlias>> {
        refused_sign_in::attempt(account, || gmail_drafts::list_sender_aliases(&self.0, account))
    }
    fn list_labels(&self, account: &Account) -> AppResult<Value> {
        refused_sign_in::attempt(account, || gmail_drafts::list_labels(&self.0, account))
    }
    fn manage_label(&self, account: &Account, action: &str, name: &str, new_name: Option<&str>) -> AppResult<Value> {
        refused_sign_in::attempt(account, || gmail_drafts::manage_label(&self.0, account, action, name, new_name))
    }
    fn list_remote_drafts(&self, account: &Account) -> AppResult<Vec<RemoteDraft>> {
        refused_sign_in::attempt(account, || gmail_drafts::list(&self.0, account))
    }
    fn save_remote_draft(&self, account: &Account, draft: &RemoteDraft) -> AppResult<RemoteDraft> {
        gmail_drafts::save(&self.0, account, draft)
    }
    fn delete_remote_draft(&self, account: &Account, id: &str) -> AppResult<()> {
        gmail_drafts::delete(&self.0, account, id)
    }
    fn send_remote_draft(&self, account: &Account, sender_name: &str, message: OutgoingMessage, id: &str, revision: &str) -> AppResult<()> {
        gmail_drafts::send_snapshot(&self.0, account, sender_name, message, id, revision)
    }
    fn mailbox(&self, _account: &Account) -> Option<&dyn MailboxSource> {
        Some(self)
    }
    /// Only a signal, where the permission given includes IMAP: without it the timer does the same work.
    fn watch(&self, account: &Account) -> AppResult<Box<dyn MailWatch>> {
        if !self.0.opens_imap(&Call::interactive(account))? {
            return Err(AppError::new("idle_unsupported", "The permission given to Qamille does not include mail notifications"));
        }
        watch(account).map_err(|error| if error.code == "sign_in_expired" { error } else { AppError::new("idle_unavailable", error.message) })
    }
    fn load_body(&self, _account: &Account, _email: &crate::model::Email) -> AppResult<crate::model::Email> {
        unsupported()
    }
    fn sync(&self, _account: &Account) -> AppResult<SyncBatch> {
        unsupported()
    }
    fn apply(&self, _account: &Account, _uid: u32, _action: RemoteAction) -> AppResult<()> {
        unsupported()
    }
    fn send(&self, _account: &Account, _sender_name: &str, _message: OutgoingMessage) -> AppResult<()> {
        unsupported()
    }
}
