use super::*;
use gmail::over_api;
use qamille::{
    application::{mail::MailQuery, mcp_outbox, scheduler::SchedulerService},
    domain::{
        outbox::{Delivery, DeliveryStatus, SendWarning},
        undo::UndoStatus,
    },
    model::{BodyFormat, Draft, SenderAlias},
};

/// An account over the API with everything it has already read.
pub(super) fn ready(bench: &Bench, account: &Account) -> App {
    let app = App::new(bench, &[account]);
    app.sync(account);
    app.finish(bench, account);
    bench.requests();
    app
}
fn drafts(app: &App) -> DraftService {
    DraftService::new(app.context.clone())
}
pub(super) fn write(app: &App, account: &Account, reply_to: Option<u64>, words: impl FnOnce(&mut Draft)) -> Draft {
    let mut draft = drafts(app).create(Some(account.id), reply_to, false).unwrap();
    words(&mut draft);
    drafts(app).save(draft).unwrap()
}
pub(super) fn to_bruno(subject: &str) -> impl FnOnce(&mut Draft) {
    move |draft: &mut Draft| (draft.to, draft.subject, draft.body) = ("bruno@example.invalid".into(), subject.into(), format!("Il testo di {subject}"))
}
/// The person presses Send, and the time to take it back passes.
pub(super) fn send(app: &App, bench: &Bench, draft: &Draft) {
    app.undo.queue_send(draft.id, draft.updated, &[]).unwrap();
    bench.pass(31_000);
    app.carry_out();
}
pub(super) fn delivery(app: &App, draft: &Draft) -> Delivery {
    app.context.read().unwrap().outbox.iter().rfind(|delivery| delivery.draft.id == draft.id).unwrap().clone()
}
/// What the notices say of the sends that did not go through.
pub(super) fn notices(app: &App) -> Vec<String> {
    app.context.read().unwrap().undo_actions.iter().filter(|action| action.status == UndoStatus::Failed).map(|action| action.error.clone().unwrap()).collect()
}
/// How many times `subject` left this mailbox, by any way.
pub(super) fn left(bench: &Bench, account: &Account, subject: &str) -> usize {
    bench.state()["outbox"].as_array().unwrap().iter().filter(|sent| sent["from"] == account.email.as_str() && sent["subject"] == subject).count()
}
/// Everything in Qamille that could send a message by itself.
pub(super) fn everything_that_sends(app: &App, bench: &Bench) {
    app.carry_out();
    mcp_outbox::tick(app.context.clone()).unwrap();
    SchedulerService::new(app.context.clone(), drafts(app)).tick().unwrap();
    bench.pass(700_000);
    mcp_outbox::tick(app.context.clone()).unwrap();
    app.carry_out();
}

/// The files of the one message of `subject` in that mailbox, as Gmail has it.
fn files(email: &str, subject: &str) -> Vec<(String, Vec<u8>)> {
    let raw = google().order(json!({"do": "original", "email": email, "subject": subject}));
    // One character for each byte.
    let raw: Vec<u8> = raw["raw"].as_str().unwrap().chars().map(|byte| byte as u8).collect();
    qamille::domain::attached_message::files(&raw).unwrap()
}

/// Gmail takes apart an `.eml` that travels as a plain file: the messages a person attaches must arrive as they left.
#[test]
fn an_attached_message_reaches_the_other_person_whole() {
    let bench = Bench::new();
    let account = over_api(bench.person("alba", &["modify"]));
    google().order(json!({"do": "person", "email": "bruno@example.invalid"}));
    let app = ready(&bench, &account);
    let attached = [
        ("rapporto.eml", format!("Subject: Rapporto\r\nContent-Type: text/html; charset=utf-8\r\nContent-Transfer-Encoding: base64\r\n\r\n{}\r\n", "Q".repeat(76))),
        ("Verità e accenti nel nome di un messaggio più lungo di una riga.eml", "Subject: Accenti\r\nContent-Type: text/plain; charset=utf-8\r\n\r\nPerché è così\r\n".to_string()),
        ("nota.txt", "Una nota".to_string()),
    ];
    let draft = write(&app, &account, None, |draft| {
        to_bruno("Tre file")(draft);
        draft.attachments = attached.iter().map(|(name, words)| {
            let path = bench.root.join(name);
            std::fs::write(&path, words).unwrap();
            path.to_string_lossy().into_owned()
        }).collect();
    });
    send(&app, &bench, &draft);
    assert_eq!(notices(&app), Vec::<String>::new());
    assert_eq!(files("bruno@example.invalid", "Tre file"), attached.map(|(name, words)| (name.to_string(), words.into_bytes())));
}

/// Gmail leaves an empty file out of what it delivers, and the copy among the Sent does not tell.
#[test]
fn an_empty_file_is_asked_about_because_the_other_person_does_not_get_it() {
    let bench = Bench::new();
    let account = over_api(bench.person("alba", &["modify"]));
    google().order(json!({"do": "person", "email": "bruno@example.invalid"}));
    let app = ready(&bench, &account);
    let attached = [("vuoto.txt", ""), ("nota.txt", "Una nota")];
    let draft = write(&app, &account, None, |draft| {
        to_bruno("Un file vuoto")(draft);
        draft.attachments = attached.map(|(name, words)| {
            let path = bench.root.join(name);
            std::fs::write(&path, words).unwrap();
            path.to_string_lossy().into_owned()
        }).to_vec();
    });
    let asked = drafts(&app).send_warnings(draft.id, draft.updated).unwrap();
    assert_eq!(asked, [SendWarning::EmptyFile { name: "vuoto.txt".into() }]);
    assert_eq!(app.undo.queue_send(draft.id, draft.updated, &[]).unwrap_err().code, "send_confirmation_required");

    app.undo.queue_send(draft.id, draft.updated, &asked).unwrap();
    bench.pass(31_000);
    app.carry_out();
    assert_eq!(notices(&app), Vec::<String>::new());
    let expected = attached.map(|(name, words)| (name.to_string(), words.as_bytes().to_vec()));
    assert_eq!(files(&account.email, "Un file vuoto"), expected);
    assert_eq!(files("bruno@example.invalid", "Un file vuoto"), expected[1..]);
}

// G19

#[test]
fn a_reply_from_an_alias_leaves_once_in_its_conversation_and_the_blind_copy_stays_blind() {
    let bench = Bench::new();
    let account = over_api(bench.person("alba", &["modify"]));
    for person in ["bruno", "carla"] {
        google().order(json!({"do": "person", "email": format!("{person}@example.invalid")}));
    }
    for (alias, status) in [("ufficio", "accepted"), ("nuovo", "pending")] {
        google().order(json!({"do": "alias", "email": account.email, "sendAsEmail": format!("{alias}@example.invalid"), "displayName": alias, "verificationStatus": status}));
    }
    google().order(json!({"do": "mail", "open": false}));
    let connections = bench.state()["connections"].clone();
    let question = arrive(&account, "Sopralluogo", json!({"messageId": "sopralluogo@example.invalid"}));
    let app = ready(&bench, &account);
    app.change(|store| {
        let alias = |name: &str| SenderAlias { email: format!("{name}@example.invalid"), name: name.into(), ..Default::default() };
        store.accounts[0].aliases = vec![alias("ufficio"), alias("nuovo")];
    });
    let file = bench.root.join("preventivo.pdf");
    std::fs::write(&file, b"%PDF la prima versione").unwrap();
    let asked = app.row(&account, "Sopralluogo").id;

    // A promised file that is not there is asked about, and nothing leaves meanwhile.
    let mut draft = write(&app, &account, Some(asked), |draft| {
        (draft.from_alias, draft.bcc) = (Some("ufficio@example.invalid".into()), "carla@example.invalid".into());
        draft.body = "In allegato il preventivo.".into();
    });
    assert_eq!(drafts(&app).send_warnings(draft.id, draft.updated).unwrap(), [SendWarning::MissingAttachment]);
    assert_eq!(app.undo.queue_send(draft.id, draft.updated, &[]).unwrap_err().code, "send_confirmation_required");
    draft.attachments = vec![file.to_string_lossy().into_owned()];
    let draft = drafts(&app).save(draft).unwrap();

    // The second press finds the first, and the token that has just ended is renewed without a second send.
    app.undo.queue_send(draft.id, draft.updated, &[]).unwrap();
    assert!(app.undo.queue_send(draft.id, draft.updated, &[]).is_err());
    google().order(json!({"do": "expire", "email": account.email}));
    bench.requests();
    bench.pass(31_000);
    app.carry_out();
    assert_eq!(notices(&app), Vec::<String>::new());
    let state = bench.state();
    assert_eq!(writes(state["requests"].as_array().unwrap()), ["messages.send"]);
    assert_eq!(state["connections"], connections, "neither IMAP nor SMTP was tried");
    let sent = state["outbox"].as_array().unwrap().iter().rfind(|sent| sent["subject"] == "Re: Sopralluogo").unwrap().clone();
    assert_eq!(sent, json!({"from": "ufficio@example.invalid", "to": ["bruno@example.invalid", "carla@example.invalid"], "via": "api", "subject": "Re: Sopralluogo"}));
    for person in ["bruno", "carla"] {
        let raw = google().order(json!({"do": "original", "email": format!("{person}@example.invalid"), "subject": "Re: Sopralluogo"}));
        let raw = raw["raw"].as_str().unwrap();
        assert!(!raw.contains("carla@example.invalid") && !raw.contains("Bcc"), "{person} reads who had a blind copy");
        assert!(raw.contains("In-Reply-To: <sopralluogo@example.invalid>") && raw.contains("References: <sopralluogo@example.invalid>") && raw.contains("preventivo.pdf"), "{raw}");
    }

    // The answer of Gmail and its list are one message, in the conversation it answers.
    let there = there(&account, "Re: Sopralluogo");
    assert_eq!(there["thread"], question["thread"]);
    let row = app.row(&account, "Re: Sopralluogo");
    assert_eq!((row.remote_global_id, row.remote_thread.as_str(), row.folder.as_str()), (Some(hex(&there["id"])), there["thread"].as_str().unwrap(), "Sent"));
    app.sync(&account);
    let listed = app.row(&account, "Re: Sopralluogo");
    assert_eq!((listed.id, listed.folder.as_str(), listed.body.as_str(), listed.attachments.len()), (row.id, "Sent", row.body.as_str(), 1));
    assert!(app.row(&account, "Sopralluogo").replied && app.context.read().unwrap().drafts.is_empty());

    // Gmail would write the main address in the place of an alias nobody verified.
    let unverified = write(&app, &account, None, |draft| {
        to_bruno("Dal nuovo")(draft);
        draft.from_alias = Some("nuovo@example.invalid".into());
    });
    bench.requests();
    send(&app, &bench, &unverified);
    assert!(notices(&app)[0].starts_with("Gmail has not verified this sender address."), "{:?}", notices(&app));
    assert!(writes(&bench.requests()).is_empty());
    assert_eq!(app.context.read().unwrap().drafts.len(), 1);
}

/// Gmail keeps one message for who writes to themselves, with SENT and INBOX: one row, in both lists.
#[test]
fn a_message_to_oneself_is_one_row_in_the_inbox_and_in_sent() {
    let bench = Bench::new();
    let account = over_api(bench.person("alba", &["modify"]));
    let app = ready(&bench, &account);
    // How many rows of each list hold it, by conversation and message by message.
    let listed = |id: u64| {
        ["Inbox", "Sent", "Trash"].map(|folder| {
            [true, false].map(|threads| {
                let page = app.mail.list(MailQuery { folder: folder.into(), threads, ..Default::default() }).unwrap();
                page.items.iter().filter(|row| row.message_ids.contains(&id)).count()
            })
        })
    };
    for (subject, unreadable) in [("Promemoria", false), ("Appunti", true)] {
        let draft = write(&app, &account, None, |draft| {
            to_bruno(subject)(draft);
            draft.to = account.email.clone();
        });
        send(&app, &bench, &draft);
        if unreadable {
            // As it is when Gmail took the message and its answer could not be read.
            let id = app.row(&account, subject).id;
            app.change(|store| {
                let row = store.email_mut(id).unwrap();
                (row.remote_global_id, row.remote_thread) = (None, String::new());
            });
        }
        app.sync(&account);
        let row = app.row(&account, subject);
        assert_eq!((row.remote_global_id, row.folder.as_str()), (Some(hex(&there(&account, subject)["id"])), "Inbox"), "{subject}");
        assert_eq!(listed(row.id), [[1, 1], [1, 1], [0, 0]], "{subject}");
    }

    let id = app.row(&account, "Promemoria").id;
    app.act(&bench, id, "archive", None);
    assert!(has(&there(&account, "Promemoria"), "\\Sent") && !has(&there(&account, "Promemoria"), "\\Inbox"));
    assert_eq!(listed(id), [[0, 0], [1, 1], [0, 0]]);
    app.act(&bench, id, "moveToTrash", None);
    assert_eq!(listed(id), [[0, 0], [0, 0], [1, 1]]);
}

#[test]
fn what_google_did_not_take_leaves_later_by_itself_and_once() {
    let bench = Bench::new();
    let account = over_api(bench.person("alba", &["modify"]));
    let app = ready(&bench, &account);
    let draft = write(&app, &account, None, to_bruno("Troppi oggi"));
    bench.fail(&account, "messages.send", json!({"error": "sending", "until": api::Clock::now(&*bench.clock) + 120_000}));
    send(&app, &bench, &draft);
    assert_eq!((notices(&app).len(), left(&bench, &account, "Troppi oggi")), (0, 0), "a limit is a wait, not a failure");
    for _ in 0..10 {
        bench.pass(61_000);
        app.carry_out();
    }
    assert_eq!((notices(&app).len(), left(&bench, &account, "Troppi oggi")), (0, 1));

    // An answer with another subject begins a conversation, and one whose conversation is gone still leaves.
    arrive(&account, "Ritiro", json!({"messageId": "ritiro@example.invalid"}));
    app.sync(&account);
    let asked = app.row(&account, "Ritiro").id;
    let other = write(&app, &account, Some(asked), |draft| (draft.to, draft.subject) = ("bruno@example.invalid".into(), "Un'altra cosa".into()));
    let same = write(&app, &account, Some(asked), |draft| draft.body = "Va bene".into());
    google().order(json!({"do": "erase", "email": account.email, "subject": "Ritiro"}));
    for (draft, calls) in [(&other, 1), (&same, 2)] {
        bench.requests();
        app.undo.queue_draft(draft.id, "send", None).unwrap();
        bench.pass(31_000);
        app.carry_out();
        assert_eq!((notices(&app).len(), count(&bench.requests(), "messages.send")), (0, calls), "{}", draft.subject);
        assert_eq!(left(&bench, &account, &draft.subject), 1);
    }
}

/// A firewall or a VPN refuses the connection, with whatever error: the message was not written yet.
#[cfg(target_os = "linux")]
#[test]
fn a_send_whose_connection_never_opened_leaves_by_itself_when_it_opens() {
    gmail::process::alone("sending::a_send_whose_connection_never_opened_leaves_by_itself_when_it_opens", || {
        let bench = Bench::new();
        let account = over_api(bench.person("alba", &["modify"]));
        let app = ready(&bench, &account);
        let draft = write(&app, &account, None, to_bruno("Dietro il firewall"));
        google().order(json!({"do": "opening", "cut": true}));
        send(&app, &bench, &draft);
        let waiting = (delivery(&app, &draft).status, notices(&app).len(), bench.requests().len());
        assert_eq!(waiting, (DeliveryStatus::Failed, 0, 0), "{:?}", delivery(&app, &draft).error);

        google().order(json!({"do": "opening", "cut": false}));
        bench.pass(60_000);
        app.carry_out();
        everything_that_sends(&app, &bench);
        assert_eq!((delivery(&app, &draft).status, notices(&app).len(), left(&bench, &account, "Dietro il firewall")), (DeliveryStatus::Sent, 0, 1));
    });
}

// G20

#[test]
fn a_draft_changed_on_the_web_is_not_sent_over_and_a_confirmed_one_leaves_as_itself() {
    let bench = Bench::new();
    let account = over_api(bench.person("alba", &["modify"]));
    let app = ready(&bench, &account);
    let synchronize = || mcp_outbox::call(app.context.clone(), "sync_drafts", &json!({"account_id": account.id, "direction": "both"})).unwrap();
    let on_the_web = || google().order(json!({"do": "drafts", "email": account.email}))["drafts"].as_array().unwrap().clone();
    let draft = write(&app, &account, None, to_bruno("Offerta"));
    assert_eq!(synchronize()["pushed"], 1);

    let stored = |id: u64| app.context.read().unwrap().drafts.iter().find(|draft| draft.id == id).unwrap().clone();
    app.undo.queue_send(draft.id, stored(draft.id).updated, &[]).unwrap();
    google().order(json!({"do": "redraft", "email": account.email, "to": "bruno@example.invalid", "subject": "Offerta", "body": "Riscritta sul web"}));
    bench.requests();
    bench.pass(31_000);
    app.carry_out();
    assert_eq!(notices(&app), ["The cloud draft changed after it was queued; review it before sending"]);
    assert!(writes(&bench.requests()).is_empty());
    assert_eq!((stored(draft.id).body.as_str(), on_the_web()[0]["body"].as_str().unwrap().trim()), ("Il testo di Offerta", "Riscritta sul web"));

    // The person reads the notice, takes the version of the web and has it leave later: the draft itself is sent.
    let notice = app.context.read().unwrap().undo_actions[0].id;
    app.undo.dismiss(notice).unwrap();
    assert_eq!(synchronize()["pulled"], 1);
    let confirmed = stored(draft.id);
    assert!(confirmed.body.contains("Riscritta sul web"), "{}", confirmed.body);
    let at = app.context.clock.now() + 3_600;
    app.undo.queue_draft(draft.id, "schedule", Some(at)).unwrap();
    bench.pass(31_000);
    app.carry_out();
    let scheduler = SchedulerService::new(app.context.clone(), drafts(&app));
    scheduler.tick().unwrap();
    assert_eq!(left(&bench, &account, "Offerta"), 0);
    bench.pass(3_600_000);
    assert_eq!(scheduler.tick().unwrap(), Vec::<String>::new());
    scheduler.tick().unwrap();
    let state = bench.state();
    assert_eq!(writes(state["requests"].as_array().unwrap()), ["drafts.send"]);
    let sent: Vec<&Value> = state["outbox"].as_array().unwrap().iter().filter(|sent| sent["subject"] == "Offerta").collect();
    assert_eq!((sent.len(), &sent[0]["via"], on_the_web().len()), (1, &json!("api"), 0));
    let row = app.row(&account, "Offerta");
    assert_eq!(row.remote_global_id, Some(hex(&there(&account, "Offerta")["id"])));
    app.sync(&account);
    assert_eq!(app.row(&account, "Offerta").id, row.id);
}

// G21

#[test]
fn a_send_whose_answer_was_lost_is_closed_by_the_message_itself_and_never_repeated() {
    let bench = Bench::new();
    let account = over_api(bench.person("alba", &["modify"]));
    let app = ready(&bench, &account);
    // Gmail has taken it, does not list it yet, and has given it a Message-ID of its own.
    google().order(json!({"do": "limits", "late": true, "ownIds": true}));
    bench.fail(&account, "messages.send", json!({"lost": true}));
    let draft = write(&app, &account, None, to_bruno("Contratto"));
    send(&app, &bench, &draft);
    let uncertain = |app: &App| {
        let delivery = delivery(app, &draft);
        assert_eq!((delivery.status, delivery.attempt.map(|attempt| attempt.transport)), (DeliveryStatus::Unknown, Some(Transport::Identities)));
        assert_eq!(notices(app).len(), 1);
    };
    uncertain(&app);
    assert!(notices(&app)[0].starts_with("Delivery result is uncertain; do not resend automatically. Gmail did not confirm this message."), "{:?}", notices(&app));

    drop(app);
    let app = App::new(&bench, &[&account]);
    app.sync(&account);
    everything_that_sends(&app, &bench);
    app.sync(&account);
    uncertain(&app);
    assert!(app.undo.queue_draft(draft.id, "send", None).is_err(), "the draft waits for the end of its send");
    assert_eq!(left(&bench, &account, "Contratto"), 1);

    // It comes, and it is that one: same sender, recipients, subject, text and files.
    google().order(json!({"do": "show"}));
    app.sync(&account);
    assert_eq!((delivery(&app, &draft).status, notices(&app).len()), (DeliveryStatus::Sent, 0));
    let row = app.row(&account, "Contratto");
    let there = there(&account, "Contratto");
    assert_eq!((row.remote_global_id, row.folder.as_str(), row.local_sent, row.body.as_str()), (Some(hex(&there["id"])), "Sent", true, "Il testo di Contratto"));
    assert!(row.message_id.ends_with("@mail.example.invalid>") || row.message_id.ends_with("@mail.example.invalid"), "{}", row.message_id);
    assert!(app.context.read().unwrap().drafts.is_empty());
    everything_that_sends(&app, &bench);
    app.sync(&account);
    assert_eq!((left(&bench, &account, "Contratto"), app.named(&account, "Contratto").len()), (1, 1));
}

#[test]
fn a_qamille_that_closed_while_it_was_sending_finds_its_message_among_the_sent() {
    let bench = Bench::new();
    let account = over_api(bench.person("alba", &["modify"]));
    let app = ready(&bench, &account);
    bench.fail(&account, "messages.send", json!({"lost": true}));
    let draft = write(&app, &account, None, to_bruno("Verbale"));
    send(&app, &bench, &draft);
    // As the disk was in the middle of the request.
    app.change(|store| {
        store.outbox[0].status = DeliveryStatus::Sending;
        store.undo_actions[0].status = UndoStatus::Committing;
    });
    drop(app);
    let app = App::new(&bench, &[&account]);
    app.sync(&account);
    assert_eq!((delivery(&app, &draft).status, notices(&app).len()), (DeliveryStatus::Sending, 1), "it can still be on its way in another process");
    everything_that_sends(&app, &bench);
    assert_eq!(delivery(&app, &draft).status, DeliveryStatus::Unknown);
    bench.requests();
    app.sync(&account);
    assert_eq!((delivery(&app, &draft).status, notices(&app).len(), left(&bench, &account, "Verbale")), (DeliveryStatus::Sent, 0, 1));
    assert_eq!(app.named(&account, "Verbale").len(), 1);
}

/// The offline copy can bring a sent message before Qamille knows that it left.
#[test]
fn a_message_downloaded_while_it_was_being_sent_keeps_its_own_pictures() {
    let bench = Bench::new();
    let mut account = over_api(bench.person("alba", &["modify"]));
    account.storage_policy.keep_all_offline = true;
    let app = ready(&bench, &account);
    bench.fail(&account, "messages.send", json!({"lost": true}));
    let pasted = "data:image/gif;base64,R0lGODlhIGlsIGxvZ28=";
    let photo = bench.root.join("foto.gif");
    std::fs::write(&photo, "GIF89a la foto").unwrap();
    let draft = write(&app, &account, None, |draft| {
        to_bruno("Verbale")(draft);
        (draft.format, draft.body) = (BodyFormat::Html, format!("<p>Ecco il logo</p><img src=\"{pasted}\">"));
        draft.attachments = vec![photo.to_string_lossy().into_owned()];
    });
    send(&app, &bench, &draft);
    app.change(|store| {
        store.outbox[0].status = DeliveryStatus::Sending;
        store.undo_actions[0].status = UndoStatus::Committing;
    });
    drop(app);
    let app = App::new(&bench, &[&account]);
    app.sync(&account);
    while app.mail.backfill(account.id).unwrap() {}
    assert!(app.row(&account, "Verbale").page.is_some(), "it is here before anyone knows that it left");
    everything_that_sends(&app, &bench);
    app.sync(&account);
    assert_eq!(delivery(&app, &draft).status, DeliveryStatus::Sent);

    let read = app.mail.read(app.row(&account, "Verbale").id).unwrap();
    let cid = read.body_html.split("cid:").nth(1).unwrap().split('"').next().unwrap().to_owned();
    assert_eq!(app.mail.pictures(read.id, None, &[cid]).unwrap()[0].src.as_deref(), Some(pasted));
}

#[test]
fn a_send_without_one_certain_answer_stays_in_sight_until_the_person_closes_it() {
    let bench = Bench::new();
    let account = over_api(bench.person("alba", &["modify"]));
    let app = ready(&bench, &account);
    google().order(json!({"do": "limits", "ownIds": true}));
    // The connection fell before Gmail had the message, and the person wrote something alike on the web.
    bench.fail(&account, "messages.send", json!({"error": "unavailable"}));
    let never = write(&app, &account, None, to_bruno("Invito"));
    send(&app, &bench, &never);
    arrive(&account, "Invito", json!({"labels": ["\\Sent"], "flags": ["\\Seen"], "from": account.email, "to": "bruno@example.invalid", "body": "Scritto dal telefono"}));
    // Two messages that could both be it.
    bench.fail(&account, "messages.send", json!({"lost": true}));
    let twice = write(&app, &account, None, to_bruno("Circolare"));
    send(&app, &bench, &twice);
    google().order(json!({"do": "again", "email": account.email, "subject": "Circolare", "messageId": "seconda@example.invalid"}));

    bench.requests();
    app.sync(&account);
    let contents = |requests: Vec<Value>| requests.iter().filter(|request| request["format"] == "raw").count();
    let requests = bench.requests();
    assert!(writes(&requests).is_empty());
    assert_eq!(contents(requests), 3);
    everything_that_sends(&app, &bench);
    relabel(&account, "Invito", &["STARRED"], &[]);
    app.sync(&account);
    assert_eq!(contents(bench.requests()), 0, "a content is compared once");
    for draft in [&never, &twice] {
        assert_eq!(delivery(&app, draft).status, DeliveryStatus::Unknown);
    }
    assert_eq!(notices(&app).len(), 2);
    assert_eq!((left(&bench, &account, "Invito"), left(&bench, &account, "Circolare")), (0, 1));

    // The person has looked, closes the notice and sends it again: that is a choice, and one more message.
    let notice = app.context.read().unwrap().undo_actions.iter().find(|action| action.operation.draft_id() == Some(never.id)).unwrap().id;
    app.undo.dismiss(notice).unwrap();
    app.undo.queue_draft(never.id, "send", None).unwrap();
    bench.pass(31_000);
    app.carry_out();
    assert_eq!((left(&bench, &account, "Invito"), notices(&app).len()), (1, 1));
}
