//! Local command to change the transport of one Gmail login while the app is closed.
use crate::application::{
    AppError, AppResult, ServiceContext, mail::MailService, mailbox_ports::Pace,
    ports::{NullSink, OutgoingMessage},
};
use crate::domain::{conversation::normalize_id, outbox::{self, DeliveryStatus, RemoteDraft}, remote_sync::Transport};
use crate::infrastructure::{
    compute_factory, gateways::{KeyringSecrets, LocalAttachments, SystemClock},
    meeting_repository::WorkspaceUiLock, provider_registry::ProviderRegistry,
    sqlite_store::{SqliteStoreRepository, schema_is_current}, store_migration, workspace_guard,
};
use crate::model::{Account, BodyFormat, Draft, Store};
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
        let path = store_migration::sqlite_path(&root);
        // Lock files in an empty data directory would prevent adoption of the previous install.
        if !path.is_file() {
            return Err(AppError::missing("SQLite workspace"));
        }
        let _ui = WorkspaceUiLock::acquire(&root)?;
        let _alone = workspace_guard::migration_lock(&root)?;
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
            Action::Switch(to) if current == to && (to != Transport::Folders || account.remote.keep_folders) => Ok(name(current)),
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
            .filter(|row| row.email.remote_global_id == Some(id))
            .ok_or_else(|| AppError::missing("Gmail message"))
    };
    if let Some(&(id, _)) = page.messages.first() {
        read(id)?;
    }
    if !send {
        return Ok(name(account.transport()));
    }
    let (id, message_id) = send_to_self(context, account)?;
    let sent = read(id).map_err(|_| unconfirmed())?.email;
    if sent.subject != SUBJECT || !sent.remote_labels.iter().any(|label| label == "SENT") {
        return Err(unconfirmed());
    }
    Ok(if normalize_id(&sent.message_id) == normalize_id(&message_id) { "sent" } else { "sent_id_changed" })
}

const SUBJECT: &str = "Qamille - prova Gmail API";
const BODY: &str = "Messaggio sintetico inviato alla stessa casella per verificare la bozza e l'invio con Qamille.";

fn unconfirmed() -> AppError {
    AppError::new("send_unconfirmed", "Check Drafts and Sent in Gmail before doing anything else")
}

fn send_to_self(context: &ServiceContext, account: &Account) -> AppResult<(u64, String)> {
    let address = account.email.parse::<lettre::Address>().map_err(|_| AppError::validation("Invalid mailbox address"))?;
    // Distinct subjects let the read-back prove that Gmail used the uploaded MIME.
    let draft = Draft {
        account_id: account.id, to: address.to_string(), subject: "Qamille - bozza di prova Gmail API".into(),
        // The draft editor converts plain text to HTML on import. Supply the exact HTML to compare.
        format: BodyFormat::Html, body: format!("<p>{BODY}</p>"),
        cloud_sync_key: format!("gmail-probe-{}", context.clock.now_ms()),
        ..Default::default()
    };
    let saved = context.mail.save_remote_draft(account, &RemoteDraft {
        id: String::new(), revision: String::new(), raw: String::new(), thread_id: None, attachment_lease: None, draft: draft.clone(),
    })?;
    let actual = &saved.draft;
    if saved.revision.is_empty() || actual.to != draft.to || !actual.cc.is_empty() || !actual.bcc.is_empty()
        || actual.from_alias.is_some() || !actual.attachments.is_empty() || actual.subject != draft.subject
        || actual.format != draft.format || actual.body.trim() != draft.body || actual.cloud_sync_key != draft.cloud_sync_key
    {
        return Err(AppError::new("revision_conflict", "Check the changed draft in Gmail"));
    }
    let message_id = outbox::message_id(&draft);
    let message = OutgoingMessage {
        from_alias: None, message_id: Some(message_id.clone()),
        to: vec![draft.to], cc: vec![], bcc: vec![],
        subject: SUBJECT.into(), plain: BODY.into(), html: None,
        in_reply_to: None, references: vec![], thread: None, attachments: vec![],
    };
    let receipt = context.mail.deliver(account, "Qamille", message, Some((&saved.id, &saved.revision)))
        .map_err(|error| if error.code == "delivery_not_started" { error } else { unconfirmed() })?;
    Ok((receipt.id.ok_or_else(unconfirmed)?, message_id))
}
