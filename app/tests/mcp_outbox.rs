use qamille::{
    application::{
        AppError, AppResult, ServiceContext, drafts::DraftService, mcp_outbox, ports::*,
    },
    domain::outbox::DeliveryStatus,
    infrastructure::repository::MemoryRepository,
    model::*,
};
use std::sync::{
    Arc, Mutex,
    atomic::{AtomicBool, AtomicU64, Ordering},
};

struct Time;
impl Clock for Time {
    fn now(&self) -> i64 {
        2_000_000_000
    }
}
struct Secrets;
impl SecretStore for Secrets {
    fn get(&self, _: &str) -> AppResult<String> {
        Ok(String::new())
    }
    fn set(&self, _: &str, _: &str) -> AppResult<()> {
        Ok(())
    }
}
struct Files;
impl AttachmentGateway for Files {
    fn total_size(&self, _: &[String]) -> AppResult<u64> {
        Ok(0)
    }
    fn read_text(&self, _: &Attachment) -> AppResult<String> {
        Ok(String::new())
    }
    fn read_bytes(&self, attachment: &Attachment) -> AppResult<Vec<u8>> {
        if attachment.path.as_deref() == Some("managed-synthetic.txt") {
            Ok(b"synthetic attachment bytes".to_vec())
        } else {
            Err(AppError::validation("Unknown synthetic attachment"))
        }
    }
}
#[derive(Default)]
struct Mail {
    sent: AtomicU64,
    cloud_sent: AtomicU64,
    cloud_ids: Mutex<Vec<String>>,
    fail: AtomicBool,
    cannot_submit: AtomicBool,
    unreachable: AtomicBool,
    messages: Mutex<Vec<OutgoingMessage>>,
    alias_reads: AtomicU64,
    aliases_unreadable: AtomicBool,
}
impl MailGateway for Mail {
    fn list_sender_aliases(&self, _: &Account) -> AppResult<Vec<SenderAlias>> {
        self.alias_reads.fetch_add(1, Ordering::SeqCst);
        if self.aliases_unreadable.load(Ordering::SeqCst) {
            return Err(AppError::external("Could not read Gmail aliases"));
        }
        Ok(["Sender@example.test", "Team@example.test", "sales@example.test", "SALES@example.test"]
            .into_iter().map(|email| SenderAlias { email: email.into(), ..Default::default() }).collect())
    }
    fn send_remote_draft(
        &self,
        _: &Account,
        _: &str,
        message: OutgoingMessage,
        id: &str,
        revision: &str,
    ) -> AppResult<()> {
        assert_eq!(revision, "revision-1");
        let mut ids = self.cloud_ids.lock().unwrap();
        let position = ids
            .iter()
            .position(|item| item == id)
            .ok_or_else(|| AppError::missing("Cloud draft"))?;
        ids.remove(position);
        self.cloud_sent.fetch_add(1, Ordering::SeqCst);
        self.messages.lock().unwrap().push(message);
        Ok(())
    }
    fn sync(&self, _: &Account) -> AppResult<SyncBatch> {
        Ok(SyncBatch {
            emails: vec![],
            archive_folder: None,
            trash_folder: None,
        })
    }
    fn apply(&self, _: &Account, _: u32, _: RemoteAction) -> AppResult<()> {
        Ok(())
    }
    fn send(&self, _: &Account, _: &str, message: OutgoingMessage) -> AppResult<()> {
        if self.cannot_submit.load(Ordering::SeqCst) {
            return Err(AppError::delivery_not_started("Token refresh failed before submission"));
        }
        if self.unreachable.load(Ordering::SeqCst) {
            return Err(AppError::delivery_not_started("connection error: io: refused by the firewall (os error 10013)"));
        }
        self.sent.fetch_add(1, Ordering::SeqCst);
        self.messages.lock().unwrap().push(message);
        std::thread::sleep(std::time::Duration::from_millis(20));
        if self.fail.load(Ordering::SeqCst) {
            Err(AppError::external("simulated ambiguous disconnect"))
        } else {
            Ok(())
        }
    }
    fn check_login(&self, _: &Account) -> AppResult<()> {
        Ok(())
    }
}
fn setup() -> (Arc<ServiceContext>, Arc<Mail>) {
    let mail = Arc::new(Mail::default());
    let store = Store {
        accounts: vec![Account {
            id: 1,
            email: "sender@example.test".into(),
            ..Default::default()
        }],
        drafts: vec![Draft {
            id: 10,
            account_id: 1,
            to: "to@example.test".into(),
            bcc: "private@example.test".into(),
            subject: "Synthetic".into(),
            body: "Original body".into(),
            updated: 100,
            ..Default::default()
        }],
        next_id: 100,
        settings: Settings {
            mcp_access: Access::Send,
            ..Default::default()
        },
        ..Default::default()
    };
    (
        Arc::new(ServiceContext { compute: std::sync::Arc::new(qamille::infrastructure::fake_compute::FakeCompute::default()),
            events: Arc::new(NullSink),
            repository: Arc::new(MemoryRepository::new(store)),
            mail: mail.clone(),
            secrets: Arc::new(Secrets),
            clock: Arc::new(Time),
            attachments: Arc::new(Files),
        }),
        mail,
    )
}
#[test]
fn failed_recovery_creates_no_placeholder_and_retry_copies_only_content() -> AppResult<()> {
    let (context, _) = setup();
    let drafts = DraftService::new(context.clone());
    let original = drafts.list()?.remove(0);
    let mut edits = Draft {
        from_alias: Some("removed@example.test".into()),
        body: "Local edits".into(),
        quote: "Original conversation".into(),
        request_id: "old-request".into(),
        remote_id: Some("remote".into()),
        remote_revision: Some("rev".into()),
        cloud_content_hash: "hash".into(),
        cloud_sync_key: "sync".into(),
        cloud_sync_pending: true,
        send_at: Some(1234),
        ..original.clone()
    };
    assert!(drafts.save_copy(edits.clone()).is_err());
    assert_eq!(drafts.list()?.len(), 1);
    edits.from_alias = None;
    let copy = drafts.save_copy(edits)?;
    let stored = drafts.list()?;
    assert_eq!(stored.len(), 2);
    assert_eq!(stored.iter().find(|d| d.id == original.id).unwrap().body, original.body);
    assert_ne!(copy.id, original.id);
    let saved = stored.iter().find(|d| d.id == copy.id).unwrap();
    assert_eq!(saved.body, "Local edits");
    assert_eq!(saved.bcc, original.bcc);
    assert_eq!(saved.quote, "Original conversation");
    assert!(saved.request_id.is_empty() && saved.cloud_sync_key.is_empty() && saved.cloud_content_hash.is_empty());
    assert!(!saved.cloud_sync_pending);
    assert_eq!(saved.remote_id, None);
    assert_eq!(saved.remote_revision, None);
    assert_eq!(saved.send_at, None);
    Ok(())
}

#[test]
fn alias_reply_uses_its_own_signature_and_keeps_the_chosen_order_through_delivery() -> AppResult<()> {
    use qamille::application::workspace::{SenderSettings, WorkspaceService};
    let (context, mail) = setup();
    let workspace = WorkspaceService::new(context.clone());
    let drafts = DraftService::new(context.clone());
    let signature = workspace.save_signature(Signature {
        name: "Team".into(), body: "<strong>Team</strong>".into(), html: true, ..Default::default()
    })?;
    let alias = SenderAlias {
        email: "team@example.test".into(), name: "Support".into(),
        signature_id: Some(signature.id), signature_after_quote: true,
    };
    workspace.save_sender_settings(1, SenderSettings::default(), SenderSettings {
        signature: SignatureBinding::None, signature_after_quote: false, aliases: vec![alias],
    })?;
    let before_import = SenderSettings {
        signature: SignatureBinding::None, aliases: context.read()?.accounts[0].aliases.clone(), ..Default::default()
    };
    assert_eq!(workspace.import_sender_aliases(1)?, 1);
    let stale = workspace.save_sender_settings(1, before_import, SenderSettings::default()).unwrap_err();
    assert_eq!(stale.code, "conflict");
    assert_eq!(workspace.import_sender_aliases(1)?, 0);
    assert_eq!(context.read()?.accounts[0].aliases.len(), 2);
    context.update(|store| {
        store.emails.push(Email {
            id: 11, account_id: 1, from_addr: "client@example.test".into(),
            to: vec!["Team@Example.test".into()], cc: vec!["copy@example.test".into()],
            body: "Original".into(), read: true, ..Default::default()
        });
        Ok(())
    })?;
    let mut reply = drafts.create(None, Some(11), false)?;
    assert_eq!(reply.from_alias.as_deref(), Some("team@example.test"));
    assert_eq!(reply.signature_id, Some(signature.id));
    assert!(reply.signature_after_quote);
    let forwarded = drafts.create(None, Some(11), true)?;
    let forwarded_html = qamille::richtext::render_draft(&context.read()?, &forwarded).html.unwrap();
    assert!(forwarded_html.contains("<strong>Team</strong>"));
    qamille::mcp::tools::call(context.clone(), "create_draft", &serde_json::json!({
        "mode": "reply_all", "reply_to": "11", "idempotency_key": "alias-reply-all"
    }))?;
    let assisted = context.read()?.drafts.pop().unwrap();
    assert_eq!(assisted.from_alias, reply.from_alias);
    assert_eq!(assisted.signature_id, reply.signature_id);
    assert!(assisted.signature_after_quote);
    assert_eq!(assisted.cc, "copy@example.test");
    reply.format = BodyFormat::Html;
    reply.body = "<p>Reply</p>".into();
    let saved = drafts.save(reply)?;
    let rendered = qamille::richtext::render_draft(&context.read()?, &saved);
    let html = rendered.html.unwrap();
    assert!(html.find("</blockquote>").unwrap() < html.find("<strong>Team</strong>").unwrap());
    assert!(rendered.plain.ends_with("Team"));
    let saved = drafts.save(Draft { signature_after_quote: false, ..saved })?;
    drafts.send(saved.id)?;
    let messages = mail.messages.lock().unwrap();
    let sent = &messages[0];
    assert_eq!(sent.from_alias.as_deref(), Some("team@example.test"));
    assert_eq!(sent.plain.matches("Team").count(), 1);
    assert!(sent.plain.find("Team").unwrap() < sent.plain.find("Original").unwrap());
    let html = sent.html.as_ref().unwrap();
    assert!(html.find("<strong>Team</strong>").unwrap() < html.find("<blockquote").unwrap());
    let store = context.read()?;
    let copy = store.emails.iter().find(|e| e.local_sent).unwrap();
    assert_eq!((&*copy.from_addr, &*copy.from_name), ("team@example.test", "Support"));
    assert_eq!(store.accounts[0].email, "sender@example.test");
    assert_eq!(store.accounts[0].last_signature, None);
    assert_eq!(drafts.create(Some(1), None, false)?.signature_id, None);
    Ok(())
}

#[test]
fn unconfigured_senders_duplicates_and_stale_signature_references_are_rejected() -> AppResult<()> {
    use qamille::application::workspace::{SenderSettings, WorkspaceService};
    let (context, _) = setup();
    let workspace = WorkspaceService::new(context.clone());
    let drafts = DraftService::new(context.clone());
    let mut draft = drafts.list()?.remove(0);
    draft.from_alias = Some("unlisted@example.test".into());
    assert!(drafts.save(draft).is_err());
    let alias = |email: &str| SenderAlias { email: email.into(), ..Default::default() };
    for aliases in [
        vec![alias("sender@example.test")],
        vec![alias("a@example.test"), alias("A@example.test")],
        vec![alias("a@example.test\r\nBcc: other@example.test")],
        vec![SenderAlias { signature_id: Some(999), ..alias("a@example.test") }],
    ] {
        assert!(workspace.save_sender_settings(1, SenderSettings::default(), SenderSettings {
            signature: SignatureBinding::None, signature_after_quote: true, aliases,
        }).is_err());
    }
    assert!(context.read()?.accounts[0].aliases.is_empty());
    Ok(())
}

/// What the page sends when a person types one alias.
fn typed(email: &str, name: &str) -> qamille::application::workspace::SenderSettings {
    qamille::application::workspace::SenderSettings {
        aliases: vec![SenderAlias { email: email.into(), name: name.into(), ..Default::default() }],
        ..Default::default()
    }
}

/// Gmail replaces such a sender with the main address and delivers without an error.
#[test]
fn an_alias_gmail_has_not_verified_is_refused_and_nothing_is_saved() -> AppResult<()> {
    use qamille::application::workspace::{SenderSettings, WorkspaceService};
    let (context, mail) = setup();
    context.update(|store| {
        store.accounts[0].oauth_client_id = "client".into();
        Ok(())
    })?;
    let workspace = WorkspaceService::new(context.clone());
    let refused = workspace.save_sender_settings(1, SenderSettings::default(), typed("unlisted@example.test", "")).unwrap_err();
    assert_eq!(refused.code, "validation");
    assert!(refused.message.starts_with("Gmail has not verified unlisted@example.test: "), "{refused}");
    // Without Gmail's answer nobody knows, so the person tries again.
    mail.aliases_unreadable.store(true, Ordering::SeqCst);
    let unknown = workspace.save_sender_settings(1, SenderSettings::default(), typed("team@example.test", "")).unwrap_err();
    assert_eq!(unknown.code, "external");
    assert!(context.read()?.accounts[0].aliases.is_empty());
    Ok(())
}

#[test]
fn gmail_is_asked_only_about_an_address_added_to_a_google_sign_in() -> AppResult<()> {
    use qamille::application::workspace::{SenderSettings, WorkspaceService};
    let (context, mail) = setup();
    let workspace = WorkspaceService::new(context.clone());
    // An app password does not open Gmail's list: the alias is saved, and the page says that nobody checked it.
    assert!(!workspace.asks_gmail(1, &typed("unlisted@example.test", ""))?);
    workspace.save_sender_settings(1, SenderSettings::default(), typed("unlisted@example.test", ""))?;
    // The same mailbox now signs in with Google: an alias saved before is renamed and removed as always.
    context.update(|store| {
        store.accounts[0].oauth_client_id = "client".into();
        Ok(())
    })?;
    mail.aliases_unreadable.store(true, Ordering::SeqCst);
    assert!(!workspace.asks_gmail(1, &typed("Unlisted@example.test", "Support"))?);
    workspace.save_sender_settings(1, typed("unlisted@example.test", ""), typed("Unlisted@example.test", "Support"))?;
    workspace.save_sender_settings(1, typed("Unlisted@example.test", "Support"), SenderSettings::default())?;
    assert_eq!(mail.alias_reads.load(Ordering::SeqCst), 0);
    // An address Gmail has verified is saved however it is typed.
    mail.aliases_unreadable.store(false, Ordering::SeqCst);
    assert!(workspace.asks_gmail(1, &typed("TEAM@example.test", ""))?);
    workspace.save_sender_settings(1, SenderSettings::default(), typed(" TEAM@example.test ", ""))?;
    assert_eq!(mail.alias_reads.load(Ordering::SeqCst), 1);
    assert_eq!(context.read()?.accounts[0].aliases[0].email, "TEAM@example.test");
    Ok(())
}

#[test]
fn concurrent_claim_and_key_replay_only_send_once() {
    let (context, mail) = setup();
    let a = mcp_outbox::enqueue(
        context.clone(),
        10,
        Some(100),
        Some("request-1"),
        None,
        true,
        None,
    )
    .unwrap();
    let b = mcp_outbox::enqueue(
        context.clone(),
        10,
        Some(100),
        Some("request-1"),
        None,
        true,
        None,
    )
    .unwrap();
    assert_eq!(a.id, b.id);
    let c = context.clone();
    let id = a.id;
    let first = std::thread::spawn(move || mcp_outbox::execute(c, id));
    let c = context.clone();
    let second = std::thread::spawn(move || mcp_outbox::execute(c, id));
    first.join().unwrap().unwrap();
    second.join().unwrap().unwrap();
    assert_eq!(mail.sent.load(Ordering::SeqCst), 1);
    assert_eq!(
        context.read().unwrap().outbox[0].status,
        DeliveryStatus::Sent
    );
    let replay = mcp_outbox::enqueue(
        context.clone(),
        10,
        Some(100),
        Some("request-1"),
        None,
        true,
        None,
    )
    .unwrap();
    assert_eq!(replay.id, id);
    assert_eq!(replay.status, DeliveryStatus::Sent);
    let stored = context.read().unwrap();
    assert!(stored.outbox[0].draft.body.is_empty());
    assert!(stored.outbox[0].plain.is_empty());
    let sent = mail.messages.lock().unwrap();
    assert_eq!(stored.outbox[0].receipt_message_id, sent[0].message_id);
    assert_eq!(sent[0].bcc, vec!["private@example.test"]);
    assert!(
        sent[0]
            .message_id
            .as_ref()
            .unwrap()
            .starts_with("<qamille-")
    );
}
#[test]
fn a_desktop_action_started_during_scheduler_preparation_keeps_its_revision() -> AppResult<()> {
    use qamille::application::{mail::MailService, scheduler::SchedulerService, undo::UndoService};
    use qamille::domain::undo::UndoStatus;

    struct Interrupt {
        context: Arc<ServiceContext>,
        claimed: bool,
        fail_preparation: bool,
    }
    impl AttachmentGateway for Interrupt {
        fn total_size(&self, _: &[String]) -> AppResult<u64> { Ok(0) }
        fn read_text(&self, _: &Attachment) -> AppResult<String> { Ok(String::new()) }
        fn snapshot_outgoing(&self, paths: &[String], _: &str) -> AppResult<Vec<String>> {
            let undo = UndoService::new(self.context.clone(), MailService::new(self.context.clone()),
                DraftService::new(self.context.clone()));
            undo.queue_draft_revision(10, "discard", None, 100)?;
            if self.claimed {
                self.context.update(|s| {
                    s.undo_actions[0].status = UndoStatus::Committing;
                    Ok(())
                })?;
            }
            if self.fail_preparation {
                return Err(AppError::validation("Cannot stage the file"));
            }
            Ok(paths.to_vec())
        }
    }

    for (claimed, fail_preparation) in [(false, false), (true, false), (false, true)] {
        let (base, mail) = setup();
        let due = Time.now() - 10;
        base.update(|s| {
            s.drafts[0].send_at = Some(due);
            Ok(())
        })?;
        let context = Arc::new(ServiceContext {
            compute: base.compute.clone(), events: base.events.clone(), repository: base.repository.clone(),
            mail: base.mail.clone(), secrets: base.secrets.clone(), clock: base.clock.clone(),
            attachments: Arc::new(Interrupt { context: base.clone(), claimed, fail_preparation }),
        });
        let scheduler = SchedulerService::new(context.clone(), DraftService::new(context));
        assert!(scheduler.send_due()?.is_empty());
        assert_eq!(scheduler.next_deadline()?, None, "no spin on a deadline blocked by a desktop action");
        let store = base.read()?;
        assert_eq!((store.drafts[0].updated, store.drafts[0].send_at), (100, Some(due)));
        assert!(store.outbox.is_empty());
        assert_eq!(mail.sent.load(Ordering::SeqCst), 0);
        if !claimed {
            let undo = UndoService::new(base.clone(), MailService::new(base.clone()), DraftService::new(base));
            undo.undo(store.undo_actions[0].id)?;
            assert_eq!(scheduler.next_deadline()?, Some(due * 1_000));
        }
    }
    Ok(())
}

#[test]
fn a_scheduled_delivery_and_a_desktop_confirmation_cannot_own_the_same_draft() -> AppResult<()> {
    use qamille::application::{mail::MailService, undo::UndoService};
    let (context, mail) = setup();
    let undo = UndoService::new(context.clone(), MailService::new(context.clone()), DraftService::new(context.clone()));
    let delivery = mcp_outbox::enqueue(context.clone(), 10, Some(100), Some("mcp"), Some(Time.now() + 60), true, None)?;
    for kind in ["schedule", "discard", "send"] {
        assert_eq!(undo.queue_draft_revision(10, kind, Some(Time.now() + 120), 100).unwrap_err().code, "delivery_pending");
    }
    context.update(|s| {
        s.outbox[0].status = DeliveryStatus::Failed;
        Ok(())
    })?;
    undo.queue_draft_revision(10, "schedule", Some(Time.now() + 120), 100)?;
    context.update(|s| {
        s.undo_actions[0].status = qamille::domain::undo::UndoStatus::Committing;
        Ok(())
    })?;
    let error = mcp_outbox::call(context.clone(), "retry_operation", &serde_json::json!({"id":delivery.id})).unwrap_err();
    assert_eq!(error.code, "action_pending");
    assert_eq!(context.read()?.outbox[0].status, DeliveryStatus::Failed);
    assert_eq!(mail.sent.load(Ordering::SeqCst), 0);
    Ok(())
}

#[test]
fn desktop_observes_the_schedulers_claim_instead_of_failing_or_resending() -> AppResult<()> {
    let (context, mail) = setup();
    let op = mcp_outbox::enqueue(context.clone(), 10, Some(100), None, None, false, None)?;
    context.update(|store| {
        store.outbox[0].status = DeliveryStatus::Sending;
        Ok(())
    })?;
    let scheduler = context.clone();
    let finish = std::thread::spawn(move || {
        std::thread::sleep(std::time::Duration::from_millis(50));
        scheduler.update(|store| {
            assert_eq!(store.outbox[0].id, op.id);
            store.outbox[0].status = DeliveryStatus::Sent;
            Ok(())
        }).unwrap();
    });
    let outcome = DraftService::new(context.clone()).send(10);
    finish.join().unwrap();
    outcome?;
    assert_eq!(mail.sent.load(Ordering::SeqCst), 0);
    assert_eq!(context.read()?.outbox.len(), 1);
    Ok(())
}

#[test]
fn retry_refuses_an_old_revision_and_a_second_live_delivery() -> AppResult<()> {
    for edit in [false, true] {
        let (context, mail) = setup();
        mail.cannot_submit.store(true, Ordering::SeqCst);
        let old = mcp_outbox::enqueue(context.clone(), 10, Some(100), Some("old"), None, true, None)?;
        assert_eq!(mcp_outbox::execute(context.clone(), old.id).unwrap_err().code, "delivery_not_started");
        let mut current = context.read()?.drafts[0].clone();
        if edit {
            current.to = "changed@example.test".into();
            current = DraftService::new(context.clone()).save(current)?;
        }
        let retry = || mcp_outbox::call(context.clone(), "retry_operation", &serde_json::json!({"id":old.id}));
        if edit {
            assert_eq!(retry().unwrap_err().code, "revision_conflict");
        }
        mcp_outbox::enqueue(context.clone(), 10, Some(current.updated), Some("new"), None, true, None)?;
        assert_eq!(retry().unwrap_err().code, if edit { "revision_conflict" } else { "delivery_pending" });
        let store = context.read()?;
        assert_eq!(store.outbox.iter().filter(|o| o.status == DeliveryStatus::Queued).count(), 1);
        assert_eq!(mail.sent.load(Ordering::SeqCst), 0);
    }
    Ok(())
}

#[test]
fn pre_submission_error_allows_an_explicit_retry_of_the_same_revision() {
    let (context, mail) = setup();
    let drafts = DraftService::new(context.clone());
    mail.cannot_submit.store(true, Ordering::SeqCst);
    assert_eq!(drafts.send(10).unwrap_err().code, "delivery_not_started");
    let failed = context.read().unwrap();
    assert_eq!(failed.outbox[0].status, DeliveryStatus::Failed);
    assert_eq!(failed.drafts.len(), 1);
    assert_eq!(mail.sent.load(Ordering::SeqCst), 0);
    mail.cannot_submit.store(false, Ordering::SeqCst);
    drafts.send(10).unwrap();
    let store = context.read().unwrap();
    assert_eq!(store.outbox.len(), 1);
    assert_eq!(store.outbox[0].status, DeliveryStatus::Sent);
    assert_eq!(mail.sent.load(Ordering::SeqCst), 1);
}

#[test]
fn a_replacement_mailbox_cannot_submit_an_orphan_delivery() {
    let (context, mail) = setup();
    let queued = mcp_outbox::enqueue(context.clone(), 10, None, None, None, false, None).unwrap();
    context.update(|store| {
        store.accounts[0].email = "replacement@example.test".into();
        store.drafts.clear();
        Ok(())
    }).unwrap();
    let stopped = mcp_outbox::execute(context, queued.id).unwrap();
    assert_eq!(stopped.status, DeliveryStatus::NeedsReview);
    assert_eq!(mail.sent.load(Ordering::SeqCst), 0);
}

#[test]
fn a_legacy_handoff_survives_a_restart_before_the_first_provider_call() {
    let (context, mail) = setup();
    let draft = context.update(|store| {
        store.drafts[0].send_at = Some(Time.now() - 20);
        Ok(store.drafts[0].clone())
    }).unwrap();
    let queued = mcp_outbox::enqueue_due(context.clone(), &draft).unwrap();
    let saved = context.read().unwrap();
    assert!(saved.drafts[0].send_at.is_none());
    assert_eq!(saved.outbox[0].id, queued.id);
    assert_eq!(mail.sent.load(Ordering::SeqCst), 0);
    let restarted = Arc::new(ServiceContext {
        repository: Arc::new(MemoryRepository::new(saved)),
        compute: context.compute.clone(), events: context.events.clone(), mail: mail.clone(),
        secrets: context.secrets.clone(), clock: context.clock.clone(), attachments: context.attachments.clone(),
    });
    mcp_outbox::tick(restarted.clone()).unwrap();
    mcp_outbox::tick(restarted.clone()).unwrap();
    assert!(restarted.read().unwrap().drafts.is_empty());
    assert_eq!(mail.sent.load(Ordering::SeqCst), 1);
}

#[test]
fn ambiguous_delivery_stays_uncertain_after_worker_restart() {
    let (context, mail) = setup();
    mail.fail.store(true, Ordering::SeqCst);
    let op = mcp_outbox::enqueue(
        context.clone(),
        10,
        None,
        Some("uncertain"),
        None,
        true,
        None,
    )
    .unwrap();
    assert!(mcp_outbox::execute(context.clone(), op.id).is_err());
    assert_eq!(
        context.read().unwrap().outbox[0].status,
        DeliveryStatus::Unknown
    );
    mcp_outbox::tick(context.clone()).unwrap();
    mcp_outbox::tick(context.clone()).unwrap();
    assert_eq!(mail.sent.load(Ordering::SeqCst), 1);
    assert!(DraftService::new(context.clone()).send(10).is_err());
    assert_eq!(mail.sent.load(Ordering::SeqCst), 1);
    assert!(DraftService::new(context).discard(10).is_err());
}

/// Nobody watches the send of an assistant: it waits for the connection, and after a quarter of an hour the person decides.
#[test]
fn a_send_of_an_assistant_waits_for_the_connection_and_then_the_person_decides() -> AppResult<()> {
    use qamille::application::scheduler::SchedulerService;
    // The clock stands still: the times of the delivery move instead.
    for when in [None, Some(Time.now() + 60)] {
        for late in [false, true] {
            let (context, mail) = setup();
            let scheduler = SchedulerService::new(context.clone(), DraftService::new(context.clone()));
            let asked = |ago: i64| context.update(|store| {
                let delivery = &mut store.outbox[0];
                delivery.created_at = Time.now() - ago;
                delivery.requested_send_at = when.map(|_| Time.now() - ago);
                delivery.send_at = Time.now();
                Ok(())
            });
            mail.unreachable.store(true, Ordering::SeqCst);
            let status = mcp_outbox::enqueue(context.clone(), 10, Some(100), Some("assistant"), when, true, None)?.status;
            asked(0)?;
            scheduler.tick()?;
            let store = context.read()?;
            assert_eq!((&store.outbox[0].status, store.outbox[0].send_at), (&status, Time.now() + 60));
            assert!(store.outbox[0].error.is_some() && store.undo_actions.is_empty());
            // Not before its minute, even though the connection is back.
            mail.unreachable.store(late, Ordering::SeqCst);
            scheduler.tick()?;
            assert_eq!((context.read()?.outbox[0].status.clone(), mail.sent.load(Ordering::SeqCst)), (status, 0));
            asked(if late { 901 } else { 900 })?;
            scheduler.tick()?;
            mail.unreachable.store(false, Ordering::SeqCst);
            scheduler.tick()?;
            let store = context.read()?;
            assert_eq!((store.outbox[0].status.clone(), mail.sent.load(Ordering::SeqCst), store.undo_actions.len()),
                if late { (DeliveryStatus::NeedsReview, 0, 1) } else { (DeliveryStatus::Sent, 1, 0) });
        }
    }
    Ok(())
}

#[test]
fn application_send_replay_never_reports_an_uncertain_delivery_as_sent() {
    let (context, mail) = setup();
    let drafts = DraftService::new(context.clone());
    mail.fail.store(true, Ordering::SeqCst);
    assert!(drafts.send(10).is_err());
    mail.fail.store(false, Ordering::SeqCst);
    let error = drafts.send(10).unwrap_err();
    assert_eq!(error.code, "delivery_unknown");
    assert_eq!(context.read().unwrap().outbox[0].status, DeliveryStatus::Unknown);
    assert_eq!(mail.sent.load(Ordering::SeqCst), 1);
}

struct BlockingCloud {
    drafts: Mutex<Vec<qamille::domain::outbox::RemoteDraft>>,
    created: std::sync::Barrier,
    resume: std::sync::Barrier,
    first_save: AtomicBool,
    fail_first_response: bool,
    saves: AtomicU64,
}

struct RetryCloud {
    attempts: AtomicU64,
    first_error: &'static str,
    accept_first: bool,
    remote: Mutex<Vec<qamille::domain::outbox::RemoteDraft>>,
}
impl MailGateway for RetryCloud {
    fn capabilities(&self, _: &Account) -> qamille::domain::outbox::ProviderCapabilities {
        qamille::domain::outbox::ProviderCapabilities { remote_drafts: true, ..Default::default() }
    }
    fn list_remote_drafts(&self, _: &Account) -> AppResult<Vec<qamille::domain::outbox::RemoteDraft>> {
        Ok(self.remote.lock().unwrap().clone())
    }
    fn save_remote_draft(&self, _: &Account, draft: &qamille::domain::outbox::RemoteDraft) -> AppResult<qamille::domain::outbox::RemoteDraft> {
        let first = self.attempts.fetch_add(1, Ordering::SeqCst) == 0;
        let mut saved = draft.clone();
        saved.id = "retry-cloud".into();
        saved.revision = "revision-1".into();
        if !first || self.accept_first { *self.remote.lock().unwrap() = vec![saved.clone()]; }
        if first { Err(AppError::new(self.first_error, "synthetic cloud failure")) } else { Ok(saved) }
    }
    fn sync(&self, _: &Account) -> AppResult<SyncBatch> { unreachable!() }
    fn apply(&self, _: &Account, _: u32, _: RemoteAction) -> AppResult<()> { unreachable!() }
    fn send(&self, _: &Account, _: &str, _: OutgoingMessage) -> AppResult<()> { unreachable!() }
    fn check_login(&self, _: &Account) -> AppResult<()> { unreachable!() }
}

#[test]
fn remote_draft_pull_cannot_change_recipients_during_undo() -> AppResult<()> {
    let (base, _) = setup();
    let cloud = Arc::new(RetryCloud {
        attempts: AtomicU64::new(1), first_error: "unused", accept_first: true, remote: Mutex::default(),
    });
    let context = Arc::new(ServiceContext {
        compute: base.compute.clone(), events: base.events.clone(), repository: base.repository.clone(),
        mail: cloud.clone(), secrets: base.secrets.clone(), clock: base.clock.clone(), attachments: base.attachments.clone(),
    });
    let sync = |direction| mcp_outbox::call(context.clone(), "sync_drafts",
        &serde_json::json!({"account_id":1,"direction":direction}));
    sync("push")?;
    let approved = context.read()?.drafts[0].clone();
    let undo = qamille::application::undo::UndoService::new(
        context.clone(), qamille::application::mail::MailService::new(context.clone()),
        DraftService::new(context.clone()),
    );
    let pending = undo.queue_draft_revision(10, "send", None, approved.updated)?;
    {
        let mut remote = cloud.remote.lock().unwrap();
        remote[0].revision = "revision-2".into();
        remote[0].draft.to = "changed@example.test".into();
    }
    assert_eq!(sync("pull")?["pulled"], 0);
    assert_eq!(context.read()?.drafts[0], approved);
    undo.undo(pending.id)?;
    assert_eq!(sync("pull")?["pulled"], 1);
    assert_eq!(context.read()?.drafts[0].to, "changed@example.test");
    Ok(())
}

#[test]
fn legacy_cloud_draft_is_only_rewritten_when_its_signature_or_placement_changes() -> AppResult<()> {
    use sha2::{Digest, Sha256};
    let (base, _) = setup();
    let cloud = Arc::new(RetryCloud {
        attempts: AtomicU64::new(1), first_error: "unused", accept_first: true, remote: Mutex::default(),
    });
    let context = Arc::new(ServiceContext {
        compute: base.compute.clone(), events: base.events.clone(), repository: base.repository.clone(),
        mail: cloud.clone(), secrets: base.secrets.clone(), clock: base.clock.clone(), attachments: base.attachments.clone(),
    });
    context.update(|store| {
        store.signatures.push(Signature { id: 8, body: "Team".into(), ..Default::default() });
        let d = &mut store.drafts[0];
        d.remote_id = Some("retry-cloud".into());
        d.remote_revision = Some("revision-1".into());
        d.signature_id = Some(8);
        d.quote = "Earlier message".into();
        let legacy = serde_json::to_vec(&(&d.to, &d.cc, &d.bcc, &d.subject, &d.body, &d.attachments, d.format))?;
        d.cloud_content_hash = format!("{:x}", Sha256::digest(legacy));
        Ok(())
    })?;
    let sync = || mcp_outbox::call(context.clone(), "sync_drafts", &serde_json::json!({"account_id":1,"direction":"push"}));
    assert_eq!(sync()?["pushed"], 0);
    let legacy = context.read()?.drafts[0].cloud_content_hash.clone();
    let workspace = qamille::application::workspace::WorkspaceService::new(context.clone());
    workspace.save_signature(Signature { id: 8, name: "Team".into(), body: "Updated".into(), ..Default::default() })?;
    assert_eq!(sync()?["pushed"], 1);
    assert!(cloud.remote.lock().unwrap()[0].draft.body.contains("Updated"));
    assert_eq!(sync()?["pushed"], 0);
    let mut draft = context.read()?.drafts.pop().unwrap();
    draft.signature_after_quote = true;
    DraftService::new(context.clone()).save(draft)?;
    assert_eq!(sync()?["pushed"], 1);
    assert_eq!(sync()?["pushed"], 0);
    context.update(|store| { store.drafts[0].cloud_content_hash = legacy; Ok(()) })?;
    workspace.delete_signature(8)?;
    assert_eq!(sync()?["pushed"], 1);
    assert!(!cloud.remote.lock().unwrap()[0].draft.body.contains("Updated"));
    assert_eq!(sync()?["pushed"], 0);
    Ok(())
}

#[test]
fn definite_cloud_failure_retries_but_uncertain_absence_never_duplicates() {
    for (code, accepted) in [("cloud_save_not_started", false), ("external", false), ("external", true)] {
        let (base, _) = setup();
        let cloud = Arc::new(RetryCloud { attempts: AtomicU64::new(0), first_error: code, accept_first: accepted, remote: Mutex::new(vec![]) });
        let context = Arc::new(ServiceContext { compute: std::sync::Arc::new(qamille::infrastructure::fake_compute::FakeCompute::default()), events: Arc::new(NullSink), repository: base.repository.clone(), mail: cloud.clone(),
            secrets: base.secrets.clone(), clock: base.clock.clone(), attachments: base.attachments.clone() });
        let sync = |direction| mcp_outbox::call(context.clone(), "sync_drafts", &serde_json::json!({"account_id":1,"direction":direction}));
        assert_eq!(sync("both").unwrap_err().code, code);
        assert_eq!(context.read().unwrap().drafts[0].cloud_sync_pending, code != "cloud_save_not_started");
        sync("pull").unwrap();
        let retry = sync("both");
        if code == "cloud_save_not_started" {
            assert_eq!(retry.unwrap()["pushed"], 1);
            assert_eq!(cloud.attempts.load(Ordering::SeqCst), 2);
            assert!(!context.read().unwrap().drafts[0].cloud_sync_pending);
        } else if accepted {
            assert_eq!(retry.unwrap()["pushed"], 0);
            assert_eq!(cloud.attempts.load(Ordering::SeqCst), 1);
            assert_eq!(context.read().unwrap().drafts[0].remote_id.as_deref(), Some("retry-cloud"));
        } else {
            assert_eq!(retry.unwrap_err().code, "cloud_sync_unknown");
            assert_eq!(cloud.attempts.load(Ordering::SeqCst), 1);
        }
    }
}
impl BlockingCloud {
    fn new(fail_first_response: bool) -> Self {
        Self {
            drafts: Mutex::new(Vec::new()), created: std::sync::Barrier::new(2),
            resume: std::sync::Barrier::new(2), first_save: AtomicBool::new(true),
            fail_first_response, saves: AtomicU64::new(0),
        }
    }
}
impl MailGateway for BlockingCloud {
    fn capabilities(&self, _: &Account) -> qamille::domain::outbox::ProviderCapabilities {
        qamille::domain::outbox::ProviderCapabilities {
            provider_id: "synthetic-cloud".into(), remote_drafts: true, ..Default::default()
        }
    }
    fn list_remote_drafts(&self, _: &Account) -> AppResult<Vec<qamille::domain::outbox::RemoteDraft>> {
        Ok(self.drafts.lock().unwrap().clone())
    }
    fn save_remote_draft(&self, _: &Account, draft: &qamille::domain::outbox::RemoteDraft) -> AppResult<qamille::domain::outbox::RemoteDraft> {
        let mut saved = draft.clone();
        saved.id = "cloud-1".into();
        saved.revision = format!("revision-{}", self.saves.fetch_add(1, Ordering::SeqCst) + 1);
        *self.drafts.lock().unwrap() = vec![saved.clone()];
        if self.first_save.swap(false, Ordering::SeqCst) {
            self.created.wait();
            self.resume.wait();
            if self.fail_first_response {
                return Err(AppError::external("Response lost after creating the cloud draft"));
            }
        }
        Ok(saved)
    }
    fn sync(&self, _: &Account) -> AppResult<SyncBatch> { unreachable!() }
    fn apply(&self, _: &Account, _: u32, _: RemoteAction) -> AppResult<()> { unreachable!() }
    fn send(&self, _: &Account, _: &str, _: OutgoingMessage) -> AppResult<()> { unreachable!() }
    fn check_login(&self, _: &Account) -> AppResult<()> { unreachable!() }
}
fn cloud_context(cloud: Arc<BlockingCloud>) -> Arc<ServiceContext> {
    let (base, _) = setup();
    Arc::new(ServiceContext { compute: std::sync::Arc::new(qamille::infrastructure::fake_compute::FakeCompute::default()),
        events: Arc::new(NullSink),
        repository: base.repository.clone(), mail: cloud,
        secrets: base.secrets.clone(), clock: base.clock.clone(), attachments: base.attachments.clone(),
    })
}

#[test]
fn first_cloud_save_keeps_concurrent_edits_and_tracks_the_uploaded_revision() {
    let cloud = Arc::new(BlockingCloud::new(false));
    let context = cloud_context(cloud.clone());
    // The editor predates the cloud claim and therefore has none of its metadata.
    let mut editor = context.read().unwrap().drafts[0].clone();
    let worker_context = context.clone();
    let worker = std::thread::spawn(move || mcp_outbox::call(worker_context, "sync_drafts", &serde_json::json!({"account_id":1,"direction":"both"})));
    cloud.created.wait();
    editor.body = "Newer local text".into();
    let edited = DraftService::new(context.clone()).save(editor);
    cloud.resume.wait();
    let synced = worker.join().unwrap().unwrap();
    let mut editor = edited.unwrap();
    assert!(editor.cloud_sync_pending);
    assert!(!editor.cloud_sync_key.is_empty());
    assert!(!editor.cloud_content_hash.is_empty());
    assert_eq!(synced["pushed"], 1);
    let current = context.read().unwrap().drafts[0].clone();
    assert_eq!(current.body, "Newer local text");
    assert_eq!(current.remote_id.as_deref(), Some("cloud-1"));
    assert!(!current.cloud_sync_pending);

    // Saving the editor again also preserves a provider result received since
    // that editor snapshot was read.
    editor.subject = "Newer subject".into();
    let saved = DraftService::new(context.clone()).save(editor).unwrap();
    assert_eq!(saved.remote_id.as_deref(), Some("cloud-1"));
    assert!(!saved.cloud_sync_pending);
    let pulled = mcp_outbox::call(context.clone(), "sync_drafts", &serde_json::json!({"account_id":1,"direction":"pull"})).unwrap();
    assert_eq!(pulled["pulled"], 0);
    assert_eq!(context.read().unwrap().drafts[0].body, "Newer local text");
    let pushed = mcp_outbox::call(context.clone(), "sync_drafts", &serde_json::json!({"account_id":1,"direction":"push"})).unwrap();
    assert_eq!(pushed["pushed"], 1);
    assert_eq!(cloud.drafts.lock().unwrap()[0].draft.body, "Newer local text");
    assert_eq!(cloud.saves.load(Ordering::SeqCst), 2);
}

#[test]
fn lost_first_cloud_response_cannot_overwrite_an_edit_during_reconciliation() {
    let cloud = Arc::new(BlockingCloud::new(true));
    let context = cloud_context(cloud.clone());
    let mut editor = context.read().unwrap().drafts[0].clone();
    let worker_context = context.clone();
    let worker = std::thread::spawn(move || mcp_outbox::call(worker_context, "sync_drafts", &serde_json::json!({"account_id":1,"direction":"both"})));
    cloud.created.wait();
    editor.body = "Keep this unsynchronized edit".into();
    let edited = DraftService::new(context.clone()).save(editor);
    cloud.resume.wait();
    assert!(worker.join().unwrap().is_err());
    edited.unwrap();
    let result = mcp_outbox::call(context.clone(), "sync_drafts", &serde_json::json!({"account_id":1,"direction":"pull"})).unwrap();
    assert_eq!(result["conflicts"].as_array().unwrap().len(), 1);
    assert_eq!(result["pulled"], 0);
    assert_eq!(context.read().unwrap().drafts[0].body, "Keep this unsynchronized edit");
    assert_eq!(cloud.saves.load(Ordering::SeqCst), 1);
}

#[test]
fn cloud_draft_account_cannot_change_during_or_after_synchronization() {
    let cloud = Arc::new(BlockingCloud::new(false));
    let context = cloud_context(cloud.clone());
    context.update(|store| {
        store.accounts.push(Account { id: 2, email: "other@example.test".into(), ..Default::default() });
        Ok(())
    }).unwrap();
    // An editor opened before the claim must still respect its live account binding.
    let mut editor = context.read().unwrap().drafts[0].clone();
    let worker_context = context.clone();
    let worker = std::thread::spawn(move || mcp_outbox::call(worker_context, "sync_drafts", &serde_json::json!({"account_id":1,"direction":"push"})));
    cloud.created.wait();
    editor.account_id = 2;
    let changed = DraftService::new(context.clone()).save(editor);
    cloud.resume.wait();
    worker.join().unwrap().unwrap();
    let error = changed.unwrap_err();
    assert_eq!(error.code, "cloud_draft_account_locked");
    let current = context.read().unwrap().drafts[0].clone();
    assert_eq!(current.account_id, 1);
    assert_eq!(current.remote_id.as_deref(), Some("cloud-1"));
    let mut editor = current;
    editor.account_id = 2;
    assert_eq!(DraftService::new(context.clone()).save(editor).unwrap_err().code, "cloud_draft_account_locked");
    assert_eq!(context.read().unwrap().drafts[0].account_id, 1);
}

#[test]
fn cloud_save_cannot_bind_a_response_to_a_changed_account_or_sync_key() {
    for change_account in [true, false] {
        let cloud = Arc::new(BlockingCloud::new(false));
        let context = cloud_context(cloud.clone());
        context.update(|store| {
            store.accounts.push(Account { id: 2, email: "other@example.test".into(), ..Default::default() });
            Ok(())
        }).unwrap();
        let worker_context = context.clone();
        let worker = std::thread::spawn(move || mcp_outbox::call(worker_context, "sync_drafts", &serde_json::json!({"account_id":1,"direction":"push"})));
        cloud.created.wait();
        // Simulate an external repository update rather than bypassing the public
        // draft service's restriction through another application call.
        context.update(|store| {
            if change_account { store.drafts[0].account_id = 2; }
            else { store.drafts[0].cloud_sync_key = "replacement-cloud-key".into(); }
            Ok(())
        }).unwrap();
        cloud.resume.wait();
        assert_eq!(worker.join().unwrap().unwrap_err().code, "revision_conflict");
        let current = context.read().unwrap().drafts[0].clone();
        assert!(current.remote_id.is_none());
        assert!(current.remote_revision.is_none());
        assert!(current.cloud_sync_pending);
    }
}
#[test]
fn queued_snapshot_is_immutable_and_stale_revision_never_enqueues() {
    let (context, mail) = setup();
    assert!(
        mcp_outbox::enqueue(
            context.clone(),
            10,
            Some(99),
            Some("stale"),
            None,
            true,
            None
        )
        .is_err()
    );
    let op = mcp_outbox::enqueue(
        context.clone(),
        10,
        Some(100),
        Some("snapshot"),
        None,
        true,
        None,
    )
    .unwrap();
    context
        .update(|store| {
            store.drafts[0].body = "Newer edit".into();
            store.drafts[0].updated += 1;
            Ok(())
        })
        .unwrap();
    mcp_outbox::execute(context.clone(), op.id).unwrap();
    assert_eq!(mail.messages.lock().unwrap()[0].plain, "Original body");
    assert_eq!(context.read().unwrap().drafts[0].body, "Newer edit");
}
#[test]
fn cancellation_and_revocation_prevent_provider_calls() {
    let (context, mail) = setup();
    let op = mcp_outbox::enqueue(
        context.clone(),
        10,
        None,
        Some("cancel"),
        Some(Time.now() + 60),
        true,
        None,
    )
    .unwrap();
    mcp_outbox::call(
        context.clone(),
        "cancel_operation",
        &serde_json::json!({"id":op.id}),
    )
    .unwrap();
    mcp_outbox::execute(context.clone(), op.id).unwrap();
    assert_eq!(mail.sent.load(Ordering::SeqCst), 0);
    let op =
        mcp_outbox::enqueue(context.clone(), 10, None, Some("revoke"), None, true, None).unwrap();
    context
        .update(|s| {
            s.settings.mcp_access = Access::ReadOnly;
            Ok(())
        })
        .unwrap();
    mcp_outbox::execute(context.clone(), op.id).unwrap();
    assert_eq!(
        context.read().unwrap().outbox.last().unwrap().status,
        DeliveryStatus::NeedsReview
    );
    assert_eq!(mail.sent.load(Ordering::SeqCst), 0);
}
#[test]
fn overdue_scheduled_delivery_requires_review() {
    let (context, mail) = setup();
    let op = mcp_outbox::enqueue(
        context.clone(),
        10,
        None,
        Some("late"),
        Some(Time.now() + 60),
        true,
        None,
    )
    .unwrap();
    context
        .update(|s| {
            s.outbox[0].send_at = Time.now() - 901;
            Ok(())
        })
        .unwrap();
    mcp_outbox::execute(context.clone(), op.id).unwrap();
    assert_eq!(
        context.read().unwrap().outbox[0].status,
        DeliveryStatus::NeedsReview
    );
    assert_eq!(mail.sent.load(Ordering::SeqCst), 0);
}
#[test]
fn mcp_send_returns_queue_and_never_calls_network_inline() {
    let (context, mail) = setup();
    let response = mcp_outbox::call(
        context.clone(),
        "send_draft",
        &serde_json::json!({"id":"10","expected_revision":100,"idempotency_key":"async"}),
    )
    .unwrap();
    assert_eq!(response["status"], "queued");
    assert_eq!(mail.sent.load(Ordering::SeqCst), 0);
    mcp_outbox::tick(context).unwrap();
    assert_eq!(mail.sent.load(Ordering::SeqCst), 1);
}

#[test]
fn cloud_draft_uses_cloud_sender_removes_remote_draft_and_never_sends_smtp() {
    let (context, mail) = setup();
    mail.cloud_ids.lock().unwrap().push("cloud-1".into());
    context
        .update(|store| {
            store.drafts[0].remote_id = Some("cloud-1".into());
            store.drafts[0].remote_revision = Some("revision-1".into());
            Ok(())
        })
        .unwrap();
    let operation = mcp_outbox::enqueue(
        context.clone(),
        10,
        None,
        Some("cloud-send"),
        None,
        true,
        None,
    )
    .unwrap();
    mcp_outbox::execute(context.clone(), operation.id).unwrap();
    mcp_outbox::execute(context.clone(), operation.id).unwrap();
    assert_eq!(mail.sent.load(Ordering::SeqCst), 0);
    assert_eq!(mail.cloud_sent.load(Ordering::SeqCst), 1);
    assert!(mail.cloud_ids.lock().unwrap().is_empty());
    assert!(context.read().unwrap().drafts.is_empty());
    assert_eq!(
        context.read().unwrap().outbox[0].status,
        DeliveryStatus::Sent
    );
}

#[test]
fn send_email_supports_html_bcc_only_and_managed_attachments() {
    let (context, mail) = setup();
    let args = serde_json::json!({"account_id":"1","bcc":["private@example.test"],"subject":"HTML","body":"Fallback","html":"<b>Hello</b>","format":"html","attachments":["synthetic-handle"],"_attachment_paths":["managed-synthetic.txt"],"idempotency_key":"rich-send"});
    let response = mcp_outbox::call(context.clone(), "send_email", &args).unwrap();
    assert_eq!(response["status"], "queued");
    mcp_outbox::tick(context.clone()).unwrap();
    let stored = context.read().unwrap();
    assert_eq!(stored.outbox.last().unwrap().status, DeliveryStatus::Sent);
    let sent = stored.emails.iter().find(|email| email.folder == "Sent" && email.local_sent).unwrap();
    assert_eq!(sent.attachments.len(), 1);
    let attachment = &sent.attachments[0];
    assert_eq!(attachment.name, "managed-synthetic.txt");
    assert_eq!(attachment.path.as_deref(), Some("managed-synthetic.txt"));
    assert_eq!(attachment.size, b"synthetic attachment bytes".len() as u64);
    assert_eq!(context.attachments.read_bytes(attachment).unwrap(), b"synthetic attachment bytes");
    let messages = mail.messages.lock().unwrap();
    let message = messages.last().unwrap();
    assert_eq!(message.message_id.as_deref(), Some(sent.message_id.as_str()));
    assert!(message.to.is_empty());
    assert_eq!(message.bcc, vec!["private@example.test"]);
    assert!(message.html.as_ref().unwrap().contains("<b>Hello</b>"));
    assert!(message.plain.contains("Hello"));
    assert_eq!(message.attachments, vec!["managed-synthetic.txt"]);
    drop(messages);
    let mut replay = args;
    replay.as_object_mut().unwrap().remove("_attachment_paths");
    let same = mcp_outbox::call(context, "send_email", &replay).unwrap();
    assert_eq!(same["operation_id"], response["operation_id"]);
    assert_eq!(mail.sent.load(Ordering::SeqCst), 1);
}

#[test]
fn closing_the_notice_of_an_uncertain_send_frees_the_draft_and_sends_nothing() -> AppResult<()> {
    use qamille::application::{mail::MailService, scheduler::SchedulerService, undo::UndoService};
    for from_mcp in [false, true] {
        let (context, mail) = setup();
        let drafts = DraftService::new(context.clone());
        let undo = UndoService::new(context.clone(), MailService::new(context.clone()), drafts.clone());
        let scheduler = SchedulerService::new(context.clone(), drafts.clone());
        mail.fail.store(true, Ordering::SeqCst);
        if from_mcp {
            let op = mcp_outbox::enqueue(context.clone(), 10, None, Some("assistant"), None, true, None)?;
            assert!(mcp_outbox::execute(context.clone(), op.id).is_err());
        } else {
            assert!(drafts.send(10).is_err());
        }
        mail.fail.store(false, Ordering::SeqCst);
        let draft = drafts.list()?.remove(0);
        assert_eq!(drafts.save(draft.clone()).unwrap_err().code, "delivery_pending");
        scheduler.tick()?;
        scheduler.tick()?;
        let notices = context.read()?.undo_actions.clone();
        assert_eq!(notices.len(), 1, "one notice, whoever started the send");
        assert_eq!(notices[0].operation.draft_id(), Some(10));

        undo.dismiss(notices[0].id)?;
        scheduler.tick()?;
        mcp_outbox::tick(context.clone())?;
        assert!(context.read()?.undo_actions.is_empty());
        assert_eq!(mail.sent.load(Ordering::SeqCst), 1, "never sent again by itself");
        if from_mcp {
            drafts.save(Draft { body: "Edited".into(), ..draft })?;
        }
        drafts.send(10)?;
        assert_eq!(mail.sent.load(Ordering::SeqCst), 2);
        assert!(context.read()?.drafts.is_empty());
    }
    Ok(())
}

#[test]
fn a_failure_the_scheduler_met_first_is_retried_like_ones_own() -> AppResult<()> {
    let (context, mail) = setup();
    mail.cannot_submit.store(true, Ordering::SeqCst);
    let drafts = DraftService::new(context.clone());
    assert!(drafts.send(10).is_err());
    // The scheduler has claimed the retry when the queue asks for the same send, and fails too.
    context.update(|store| {
        store.outbox[0].status = DeliveryStatus::Sending;
        store.outbox[0].updated_at = Time.now();
        Ok(())
    })?;
    let failing = context.clone();
    let scheduler = std::thread::spawn(move || {
        std::thread::sleep(std::time::Duration::from_millis(50));
        failing.update(|store| {
            store.outbox[0].status = DeliveryStatus::Failed;
            store.outbox[0].error = Some("Connection error: offline".into());
            Ok(())
        })
    });
    let error = drafts.send(10).unwrap_err();
    scheduler.join().unwrap()?;
    assert_eq!((error.code, error.message.as_str()), ("delivery_not_started", "Connection error: offline"));
    assert_eq!(mail.sent.load(Ordering::SeqCst), 0);
    Ok(())
}

#[test]
fn a_wrong_address_is_named_and_a_name_with_punctuation_passes() -> AppResult<()> {
    let (context, _) = setup();
    let drafts = DraftService::new(context.clone());
    context.update(|store| { store.drafts[0].to = "Rossi (Acme) <to@example.invalid>, ann@".into(); Ok(()) })?;
    let error = drafts.validate_send(10).unwrap_err();
    assert_eq!((error.code, error.message.as_str()), ("validation", "Check the recipient address: ann@"));
    context.update(|store| { store.drafts[0].to = "Rossi (Acme) <to@example.invalid>".into(); Ok(()) })?;
    drafts.validate_send(10)?;
    Ok(())
}

#[test]
fn a_reply_to_ones_own_message_goes_on_with_the_conversation() -> AppResult<()> {
    let (context, mail) = setup();
    let drafts = DraftService::new(context.clone());
    context.update(|store| {
        store.settings.locale = "it-IT".into();
        store.settings.time_zone = "Asia/Tokyo".into();
        for (id, parent) in [(1, ""), (2, "m1@example.invalid"), (3, "m2@example.invalid")] {
            store.emails.push(Email {
                id, account_id: 1, message_id: format!("m{id}@example.invalid"), in_reply_to: parent.into(),
                from_addr: "Sender@example.test".into(), to: vec!["client@example.invalid".into(), "sender@example.test".into()],
                subject: "Prova".into(), body: "Testo".into(), read: true, ..Default::default()
            });
        }
        Ok(())
    })?;
    let reply = drafts.create(None, Some(3), false)?;
    assert_eq!(reply.to, "client@example.invalid");
    // Midnight UTC is nine in Tokyo: the quote says the time of Settings, not the computer's.
    assert_eq!(reply.quote, "Il gio 01 gen 1970, 09:00, Sender@example.test ha scritto:\nTesto");
    let forward = drafts.create(None, Some(3), true)?;
    assert!(forward.quote.starts_with("---------- Messaggio inoltrato ----------\nDa: Sender@example.test\n"), "{}", forward.quote);
    context.update(|store| { store.settings.locale = "en-US".into(); Ok(()) })?;
    assert!(drafts.create(None, Some(3), false)?.quote.contains(" wrote:\n"));
    drafts.send(reply.id)?;
    let messages = mail.messages.lock().unwrap();
    assert_eq!(messages[0].in_reply_to.as_deref(), Some("m3@example.invalid"));
    assert_eq!(messages[0].references, ["m1@example.invalid", "m2@example.invalid"]);
    Ok(())
}

#[test]
fn an_assisted_reply_to_everyone_leaves_ones_own_mailboxes_out_unless_nobody_else_is_there() -> AppResult<()> {
    let (context, _) = setup();
    let (work, home, client, colleague) = ("sender@example.test", "home@example.test", "client@example.test", "colleague@example.test");
    context.update(|store| {
        store.accounts.push(Account { id: 2, email: home.into(), ..Default::default() });
        Ok(())
    })?;
    let list = |people: Vec<&str>| people.into_iter().map(String::from).collect::<Vec<_>>();
    for (id, from, to, cc, reply_to, expected) in [
        (21u64, work, vec![home], vec![], vec![], (home, "")),
        (22, work, vec![home], vec![client], vec![], (home, client)),
        (23, work, vec![home, client], vec![], vec![], (client, "")),
        (24, work, vec!["Home <home@example.test>", client], vec![], vec![], (client, "")),
        (25, home, vec![work, client], vec![colleague], vec![], (client, colleague)),
        (26, client, vec![work, colleague], vec![], vec![], (client, colleague)),
        // A form of one's own site names who asked in Reply-To.
        (27, work, vec![work, colleague], vec![], vec![client], (client, colleague)),
    ] {
        context.update(|store| {
            store.emails.push(Email {
                id, account_id: 1, from_addr: from.into(), to: list(to), cc: list(cc), reply_to_addresses: list(reply_to),
                subject: "Prova".into(), body: "Testo".into(), read: true, ..Default::default()
            });
            Ok(())
        })?;
        qamille::mcp::tools::call(context.clone(), "create_draft", &serde_json::json!({
            "mode": "reply_all", "reply_to": id.to_string(), "idempotency_key": format!("everyone-{id}")
        }))?;
        let draft = context.read()?.drafts.pop().unwrap();
        assert_eq!((&*draft.to, &*draft.cc), expected, "message {id}");
    }
    Ok(())
}

#[test]
fn a_reply_names_also_the_messages_of_the_conversation_that_are_not_saved_here() -> AppResult<()> {
    let (context, mail) = setup();
    let drafts = DraftService::new(context.clone());
    let ids = |numbers: std::ops::RangeInclusive<u32>| numbers.map(|n| format!("m{n}@example.invalid")).collect::<Vec<_>>();
    context.update(|store| {
        // The third came with its References; the fourth, sent from here, knows only its parent. The last names thirty.
        for (id, parent, references) in [(3, 2, ids(1..=2)), (4, 3, vec![]), (31, 30, ids(1..=30))] {
            store.emails.push(Email {
                id, account_id: 1, message_id: format!("m{id}@example.invalid"), in_reply_to: format!("m{parent}@example.invalid"), references,
                from_addr: "client@example.invalid".into(), to: vec!["sender@example.test".into()], subject: format!("Prova {id}"), read: true, ..Default::default()
            });
        }
        Ok(())
    })?;
    for id in [4, 31] {
        let reply = drafts.create(None, Some(id), false)?;
        drafts.send(reply.id)?;
    }
    let messages = mail.messages.lock().unwrap();
    assert_eq!(messages[0].references, ids(1..=3));
    assert_eq!(messages[1].references, [ids(1..=1), ids(12..=30)].concat());
    Ok(())
}

#[test]
fn after_a_message_without_a_signature_the_next_one_starts_without_it() -> AppResult<()> {
    let (context, _) = setup();
    let drafts = DraftService::new(context.clone());
    context.update(|store| {
        store.signatures.push(Signature { id: 7, name: "Lavoro".into(), body: "Saluti".into(), ..Default::default() });
        Ok(())
    })?;
    assert_eq!(drafts.create(Some(1), None, false)?.signature_id, Some(7));
    drafts.send(10)?;
    assert_eq!(drafts.create(Some(1), None, false)?.signature_id, None);
    Ok(())
}
