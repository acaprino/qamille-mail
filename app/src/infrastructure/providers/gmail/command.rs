//! Explicit, offline-from-the-UI changes of transport for one Gmail login.
use crate::application::{
    AppError, AppResult, ServiceContext, mail::MailService, mailbox_ports::Pace,
    ports::{NullSink, OutgoingMessage},
};
use crate::domain::{outbox::{self, DeliveryStatus, RemoteDraft}, remote_sync::Transport};
use crate::infrastructure::{
    compute_factory, gateways::{KeyringSecrets, LocalAttachments, SystemClock},
    meeting_repository::WorkspaceUiLock, provider_registry::ProviderRegistry,
    sqlite_store::{SqliteStoreRepository, schema_is_current}, store_migration, workspace_guard,
};
use crate::model::{Account, Draft, Store};
use std::sync::Arc;

pub struct Command {
    id: u32,
    action: Action,
}

enum Action {
    Status,
    Switch(Transport),
    Probe { send: bool },
}

fn name(transport: Transport) -> &'static str {
    match transport {
        Transport::Folders => "imap",
        Transport::Identities => "api",
        Transport::Suspended => "suspended",
    }
}

impl Command {
    pub fn parse(args: &[String]) -> AppResult<Self> {
        let invalid = || AppError::validation("Invalid Gmail transport command");
        let (id, rest) = args.split_first().ok_or_else(invalid)?;
        let id = id.parse::<u32>().ok().filter(|n| *n > 0 && id.bytes().all(|b| b.is_ascii_digit())).ok_or_else(invalid)?;
        let action = match rest {
            [op] if op == "status" => Action::Status,
            [op] if op == "probe" => Action::Probe { send: false },
            [op, flag] if op == "probe" && flag == "--send-to-self" => Action::Probe { send: true },
            [op, flag] if flag == "--confirm" => Action::Switch(match op.as_str() {
                "api" => Transport::Identities,
                "imap" => Transport::Folders,
                "suspend" => Transport::Suspended,
                _ => return Err(invalid()),
            }),
            _ => return Err(invalid()),
        };
        Ok(Self { id, action })
    }

    /// Keep the desktop and assistants out until the last write. No background workers or send queue.
    pub fn in_workspace(self) -> AppResult<&'static str> {
        if std::env::var_os("QAMILLE_DEMO").as_deref() == Some(std::ffi::OsStr::new("1")) {
            return Err(AppError::validation("This command is unavailable in the demo"));
        }
        let root = Store::data_dir();
        let _ui = WorkspaceUiLock::acquire(&root)?;
        let _alone = workspace_guard::migration_lock(&root)?;
        let path = store_migration::sqlite_path(&root);
        if !store_migration::sqlite_active(&root)? || !path.is_file() {
            return Err(AppError::missing("SQLite workspace"));
        }
        if !matches!(self.action, Action::Switch(_)) && !schema_is_current(&path)? {
            return Err(AppError::new("upgrade_required", "Open this workspace in the current Qamille first"));
        }
        self.run(Arc::new(ServiceContext {
            repository: Arc::new(SqliteStoreRepository::open(path)?),
            mail: Arc::new(ProviderRegistry::initial(root.join("attachments"))),
            events: Arc::new(NullSink),
            compute: compute_factory::routed(),
            secrets: Arc::new(KeyringSecrets),
            clock: Arc::new(SystemClock),
            attachments: Arc::new(LocalAttachments),
        }))
    }

    pub fn run(self, context: Arc<ServiceContext>) -> AppResult<&'static str> {
        let store = context.read_shared()?;
        let account = store.account(self.id).ok_or_else(|| AppError::missing("Account"))?;
        if !account.has_google_login() {
            return Err(AppError::new("unsupported_capability", "A Gmail account signed in with Google is required"));
        }
        let current = account.transport();
        match self.action {
            Action::Status => Ok(name(current)),
            Action::Switch(to) if current == to => Ok(name(current)),
            Action::Switch(to) => {
                if to != Transport::Suspended && store.outbox.iter().any(|item| {
                    item.draft.account_id == self.id && matches!(item.status, DeliveryStatus::Sending | DeliveryStatus::Unknown | DeliveryStatus::SentNotSaved)
                }) {
                    return Err(AppError::new("mailbox_busy", "Check outstanding sends before switching transport"));
                }
                drop(store);
                MailService::new(context.clone()).move_to(self.id, to)?;
                if context.read_shared()?.account(self.id).map(Account::transport) != Some(to) {
                    return Err(AppError::new("mailbox_moved", "The mailbox changed during the switch"));
                }
                Ok(name(to))
            }
            Action::Probe { send } => {
                if account.suspended() || (send && !account.by_identity()) {
                    return Err(AppError::validation("The requested probe is unavailable on this transport"));
                }
                let account = context.account(&store, self.id)?;
                drop(store);
                probe(&context, &account, send)
            }
        }
    }
}

fn probe(context: &ServiceContext, account: &Account, send: bool) -> AppResult<&'static str> {
    if !account.by_identity() {
        context.mail.check_login(account)?;
    }
    let source = context.mail.mailbox(account).ok_or_else(|| AppError::missing("Gmail API"))?;
    // getProfile verifies both the effective grant and the address before any write.
    let start = source.start(account)?;
    let page = source.page(account, Some("INBOX"), "", 1, Pace::Now)?;
    let read = |id| {
        let headers = source.headers(account, &[id], &start.cursor, Pace::Now);
        if let Some(error) = headers.error {
            return Err(error);
        }
        headers.found.into_iter().find(|(key, _)| *key == id).and_then(|(_, row)| row)
            .ok_or_else(|| AppError::missing("Gmail message"))
    };
    if let Some(&(id, _)) = page.messages.first() {
        read(id)?;
    }
    if !send {
        return Ok(name(account.transport()));
    }
    let id = send_to_self(context, account)?;
    if !read(id).is_ok_and(|row| row.email.subject == SUBJECT) {
        return Err(unconfirmed());
    }
    Ok("sent")
}

const SUBJECT: &str = "Qamille - prova Gmail API";

fn unconfirmed() -> AppError {
    AppError::new("send_unconfirmed", "Check Drafts and Sent in Gmail before doing anything else")
}

fn send_to_self(context: &ServiceContext, account: &Account) -> AppResult<u64> {
    let address = account.email.parse::<lettre::Address>().map_err(|_| AppError::validation("Invalid mailbox address"))?;
    let draft = Draft {
        account_id: account.id, to: address.to_string(), subject: SUBJECT.into(),
        body: "Messaggio sintetico inviato alla stessa casella per verificare la bozza e l'invio con Qamille.".into(),
        cloud_sync_key: format!("gmail-probe-{}", context.clock.now_ms()),
        ..Default::default()
    };
    let message = OutgoingMessage {
        from_alias: None, message_id: Some(outbox::message_id(&draft)),
        to: vec![draft.to.clone()], cc: vec![], bcc: vec![],
        subject: draft.subject.clone(), plain: draft.body.clone(), html: None,
        in_reply_to: None, references: vec![], thread: None, attachments: vec![],
    };
    let saved = context.mail.save_remote_draft(account, &RemoteDraft {
        id: String::new(), revision: String::new(), raw: String::new(), thread_id: None, attachment_lease: None, draft,
    })?;
    let receipt = context.mail.deliver(account, "Qamille", message, Some((&saved.id, &saved.revision)))?;
    receipt.id.ok_or_else(unconfirmed)
}
