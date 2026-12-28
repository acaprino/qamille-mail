use super::api::{ApiGateway, GmailApi};
use super::mail;
use crate::infrastructure::oauth;
use crate::application::{AppError, AppResult, ports::*};
use crate::domain::{outbox::ProviderCapabilities, remote_sync::Transport};
use crate::model::{Account, Email, Store};

pub struct GmailGateway {
    pub attachments: std::path::PathBuf,
    reader: super::mail_reader::MailReader,
    /// One client for every mailbox: they share the project's quota.
    client: std::sync::Arc<GmailApi>,
    over_api: ApiGateway,
}
impl GmailGateway {
    pub fn new(attachments: std::path::PathBuf) -> Self {
        Self::with_client(attachments, GmailApi::default())
    }
    fn with_client(attachments: std::path::PathBuf, client: GmailApi) -> Self {
        let client = std::sync::Arc::new(client);
        let over_api = ApiGateway { api: client.clone(), attachments: attachments.clone() };
        Self { attachments, reader: super::mail_reader::MailReader::default(), over_api, client }
    }
    /// With the clock and the counts of a test.
    #[cfg(feature = "test-support")]
    pub fn for_test(attachments: std::path::PathBuf, client: GmailApi) -> Self {
        Self::with_client(attachments, client)
    }
}
/// The notices of the Inbox. Nothing is read or changed there.
pub(super) fn watch(account: &Account) -> AppResult<Box<dyn MailWatch>> {
    crate::infrastructure::idle::watch(account, |client, a| mail::authenticate(client, a)).map_err(|e| mail::sign_in_error(account, e))
}
/// A mailbox that nothing is asked of: it can neither go back to its folders nor go on over the API. What is on this
/// computer is read as before; what would need Gmail says why it does not go.
struct Suspended;
const SUSPENDED: &str = "This mailbox is suspended: Qamille shows what is on this computer, and asks Gmail for nothing.";
fn suspended<T>() -> AppResult<T> {
    Err(AppError::new("mailbox_suspended", SUSPENDED))
}
impl MailGateway for Suspended {
    fn capabilities(&self, account: &Account) -> ProviderCapabilities {
        // An action gets as far as this adapter, that says why it is refused.
        ProviderCapabilities { provider_id: account.resolved_provider_id().into(), remote_actions: true, ..Default::default() }
    }
    fn deliver(&self, _: &Account, _: &str, _: OutgoingMessage, _: Option<(&str, &str)>) -> AppResult<crate::domain::outbox::Accepted> {
        Err(AppError::delivery_not_started(SUSPENDED))
    }
    fn send(&self, _: &Account, _: &str, _: OutgoingMessage) -> AppResult<()> {
        Err(AppError::delivery_not_started(SUSPENDED))
    }
    fn sync(&self, _: &Account) -> AppResult<SyncBatch> { suspended() }
    fn resolve_identity(&self, _: &Account, _: &Email) -> AppResult<Email> { suspended() }
    fn apply(&self, _: &Account, _: u32, _: RemoteAction) -> AppResult<()> { suspended() }
    fn apply_message(&self, _: &Account, _: &Email, _: RemoteAction) -> AppResult<()> { suspended() }
    fn delete_remote_draft(&self, _: &Account, _: &str) -> AppResult<()> { suspended() }
    fn load_body(&self, _: &Account, _: &Email) -> AppResult<Email> { suspended() }
    fn attachment_bytes(&self, _: &Account, _: &Email, _: u64) -> AppResult<Vec<u8>> { suspended() }
    fn originals(&self, _: &Account, _: &[Email]) -> AppResult<Vec<Vec<u8>>> { suspended() }
    fn thread(&self, _: &Account, _: &Email) -> AppResult<Vec<Email>> { suspended() }
    fn check_login(&self, _: &Account) -> AppResult<()> { suspended() }
}
impl MailGateway for GmailGateway {
    fn transport(&self, account: &Account) -> Option<&dyn MailGateway> {
        match account.transport() {
            Transport::Folders => None,
            Transport::Identities => Some(&self.over_api),
            Transport::Suspended => Some(&Suspended),
        }
    }
    /// Also for an account that still goes by folders, to compare the two; nothing is written from there.
    fn mailbox(&self, account: &Account) -> Option<&dyn crate::application::mailbox_ports::MailboxSource> {
        account.has_google_login().then_some(&self.over_api as &dyn crate::application::mailbox_ports::MailboxSource)
    }
    fn provider_report(&self, account: &Account) -> AppResult<serde_json::Value> {
        if !account.is_real() { return Err(AppError::validation("This account has no remote mailbox")); }
        let session = mail::connect(account).map_err(AppError::external)?;
        let mut report = crate::infrastructure::providers::imap::report::inspect(account, session)?;
        // Drafts, aliases and labels of a sign-in with Google already go by its API.
        if account.has_google_login() {
            report["gmail_api"] = self.client.report(account)?;
        }
        Ok(report)
    }
    fn configure(&self, account: &mut Account) -> AppResult<()> {
        if account.resolved_provider_id() == "gmail" {
            mail::configure(account);
        }
        Ok(())
    }
    fn index_source(&self, account: &Account) -> Option<&dyn crate::application::indexing_ports::IndexSource> {
        if account.resolved_provider_id() == "gmail" {
            Some(&super::mail_index_source::GmailIndexSource)
        } else {
            None
        }
    }
    fn list_sender_aliases(&self, account: &Account) -> AppResult<Vec<crate::model::SenderAlias>> {
        super::gmail_drafts::list_sender_aliases(&self.client, account)
    }
    /// A draft that Gmail has too leaves through its API, that can ask to wait.
    fn retry_refused_delivery(&self, _account: &Account, reason: &str) -> bool {
        super::api::can_go_later(reason)
    }
    fn retry_scheduled_delivery(&self, _account: &Account, reason: &str) -> bool {
        super::api::asks_to_wait(reason)
    }
    fn send_remote_draft(&self,account:&Account,sender_name:&str,message:OutgoingMessage,id:&str,revision:&str)->AppResult<()>{super::gmail_drafts::send_snapshot(&self.client,account,sender_name,message,id,revision)}
    fn authorize_mcp_delivery(&self,profile:Option<&str>,account_id:u32)->AppResult<()> {
        let current = crate::infrastructure::mcp_config::active_workspace(&Store::data_dir())?;
        if current.account(account_id).is_none() { return Err(AppError::missing("Account")); }
        let maximum = current.settings.mcp_access;
        if maximum!=crate::model::Access::Send{return Err(AppError::new("permission_denied","MCP send permission was revoked"));}
        if let Some(name)=profile {let grant=crate::infrastructure::mcp_config::profile(name,maximum)?;if grant.access!=crate::model::Access::Send||grant.account_ids.as_ref().is_some_and(|ids|!ids.contains(&account_id)){return Err(AppError::new("permission_denied","MCP profile no longer allows sending from this account"));}}
        Ok(())
    }
    fn list_labels(&self,account:&Account)->AppResult<serde_json::Value>{super::gmail_drafts::list_labels(&self.client,account)}
    fn manage_label(&self,account:&Account,action:&str,name:&str,new_name:Option<&str>)->AppResult<serde_json::Value>{super::gmail_drafts::manage_label(&self.client,account,action,name,new_name)}
    fn capabilities(&self, account: &Account) -> crate::domain::outbox::ProviderCapabilities {
        let gmail=account.resolved_provider_id()=="gmail";
        crate::domain::outbox::ProviderCapabilities { provider_id: account.resolved_provider_id().into(), sync:gmail, send_limits: None, history:gmail, find_sent:gmail, remote_actions:gmail, remote_search:gmail, remote_drafts:gmail && !account.oauth_client_id.is_empty(), native_threads:gmail, labels:gmail, send: true, max_attachment_bytes: crate::rules::ATTACHMENT_CAP_BYTES }
    }
    fn list_remote_drafts(&self, account: &Account) -> AppResult<Vec<crate::domain::outbox::RemoteDraft>> { super::gmail_drafts::list(&self.client, account) }
    fn save_remote_draft(&self, account: &Account, draft: &crate::domain::outbox::RemoteDraft) -> AppResult<crate::domain::outbox::RemoteDraft> { super::gmail_drafts::save(&self.client, account, draft) }
    fn delete_remote_draft(&self, account: &Account, id: &str) -> AppResult<()> { super::gmail_drafts::delete(&self.client, account, id) }
    fn sync_with_policy(&self, account: &Account, request: &SyncRequest<'_>) -> AppResult<PolicySyncBatch> {
        // Google's refusal of the sign-in keeps its code (`sign_in_expired`) through the IMAP error.
        super::mail_cache_download::sync_account_policy(account, &self.attachments, request)
            .map_err(oauth::provider_error)
    }
    fn load_body(&self, account: &Account, email: &Email) -> AppResult<Email> {
        super::mail_cache_download::download_body(account, email).map_err(AppError::external)
    }
    fn load_body_preview(&self, account: &Account, email: &Email) -> AppResult<Email> {
        self.reader.read(account, email).map_err(AppError::external)
    }
    fn search(&self, account: &Account, request: &crate::application::ports::RemoteSearchRequest, cancel: &std::sync::atomic::AtomicBool) -> AppResult<crate::application::ports::RemoteSearchPage> {
        mail::search_account(account, request, cancel).map_err(AppError::external)
    }
    fn history_batch(&self, account: &Account, request: &crate::application::ports::HistoryRequest) -> AppResult<crate::application::ports::HistoryBatch> {
        mail::history_batch(account, request).map_err(AppError::external)
    }
    fn apply_message(&self, account: &Account, email: &Email, action: RemoteAction) -> AppResult<()> {
        let action = match action {
            RemoteAction::Seen(v) => mail::Remote::Seen(v),
            RemoteAction::Flag(v) => mail::Remote::Flag(v),
            RemoteAction::Move(v) => mail::Remote::Move(v),
            RemoteAction::Archive => mail::Remote::Archive,
            RemoteAction::Label(v) => mail::Remote::Label(v),
            RemoteAction::ExistingLabel(v) => mail::Remote::ExistingLabel(v),
            RemoteAction::RemoveLabel(v)=>mail::Remote::RemoveLabel(v),
            RemoteAction::Spam=>mail::Remote::Spam,
        };
        mail::push_message_action(account, email, action).map_err(AppError::external)
    }
    fn resolve_identity(&self, account: &Account, email: &Email) -> AppResult<Email> {
        mail::resolve_identity(account, email).map_err(mail::identity_error)
    }
    fn watch(&self, account: &Account) -> AppResult<Box<dyn MailWatch>> {
        // The listener can start before the worker has moved a newly reconnected mailbox.
        if account.has_google_login() && !account.remote.keep_folders {
            return self.over_api.watch(account);
        }
        crate::infrastructure::refused_sign_in::attempt(account, || watch(account))
    }
    fn originals(&self, account: &Account, emails: &[Email]) -> AppResult<Vec<Vec<u8>>> {
        mail::download_originals(account, emails).map_err(AppError::external)
    }
    fn attachment_bytes(&self, account: &Account, email: &Email, attachment_id: u64) -> AppResult<Vec<u8>> {
        super::mail_cache_download::download_attachment(account, email, attachment_id).map_err(AppError::external)
    }
    fn inline_pictures(&self, account: &Account, email: &Email, ids: &[String]) -> AppResult<Vec<(String, Vec<u8>)>> {
        self.reader.pictures(account, email, ids).map_err(AppError::external)
    }
    fn thread(&self, account: &Account, email: &Email) -> AppResult<Vec<Email>> {
        mail::download_thread(account, email).map_err(AppError::external)
    }
    fn sync(&self, a: &Account) -> AppResult<SyncBatch> {
        if a.resolved_provider_id() == "sample" {
            return Ok(SyncBatch {
                emails: vec![],
                archive_folder: None,
                trash_folder: None,
            });
        }
        let emails = mail::sync_account(a, &self.attachments, 0).map_err(oauth::provider_error)?;
        let (archive_folder, trash_folder) = mail::gmail_folders(a).map_err(oauth::provider_error)?;
        Ok(SyncBatch { emails, archive_folder, trash_folder })
    }
    fn apply(&self, a: &Account, uid: u32, action: RemoteAction) -> AppResult<()> {
        if a.resolved_provider_id() == "sample" {
            return Ok(());
        }
        let action = match action {
            RemoteAction::Seen(v) => mail::Remote::Seen(v),
            RemoteAction::Flag(v) => mail::Remote::Flag(v),
            RemoteAction::Move(v) => mail::Remote::Move(v),
            RemoteAction::Archive => mail::Remote::Archive,
            RemoteAction::Label(v) => mail::Remote::Label(v),
            RemoteAction::ExistingLabel(v) => mail::Remote::ExistingLabel(v),
            RemoteAction::RemoveLabel(v)=>mail::Remote::RemoveLabel(v),
            RemoteAction::Spam=>mail::Remote::Spam,
        };
        mail::push_action(a, uid, action).map_err(AppError::external)
    }
    fn send(&self, a: &Account, name: &str, message: OutgoingMessage) -> AppResult<()> {
        if a.resolved_provider_id() == "sample" {
            return Ok(());
        }
        mail::deliver(a, name, &message.into())
    }
    fn check_login(&self, a: &Account) -> AppResult<()> {
        mail::check_login(a).map_err(AppError::external)
    }
}
