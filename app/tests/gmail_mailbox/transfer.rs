//! IMAP and SMTP answer here beside the API, with TLS: every test runs in a process of its own (support/alone.rs).
use super::*;
use gmail::{over_api, process::alone};
use qamille::{
    application::{
        mail::MailQuery,
        mailbox_compare::{Comparison, compare},
    },
    domain::{outbox::DeliveryStatus, remote_sync::sign_in_with, undo::UndoStatus},
    model::Draft,
};
use sending::{delivery, everything_that_sends, left, notices, ready, send, to_bruno, write};

const SUSPENDED: &str = "This mailbox is suspended";

/// Everything that its folders say of a mailbox, the older mail too.
fn over_imap(app: &App, account: &Account) {
    app.sync(account);
    while app.mail.backfill(account.id).unwrap() {}
}
/// The IMAP commands that change a mailbox.
fn changes(state: &Value) -> Vec<&str> {
    let changing = [" STORE ", " COPY ", " MOVE ", " APPEND ", " EXPUNGE"];
    state["imap"].as_array().unwrap().iter().map(|line| line.as_str().unwrap()).filter(|line| changing.iter().any(|command| line.to_uppercase().contains(command))).collect()
}
fn requests(state: &Value) -> &[Value] {
    state["requests"].as_array().unwrap()
}
/// The next IMAP command like `command` waits for `release`.
fn hold(command: &str) {
    google().order(json!({"do": "holdMail", "command": command}));
}
fn release() {
    google().order(json!({"do": "release"}));
}
/// The bytes counted for IMAP.
fn imap_bytes(bench: &Bench) -> i64 {
    let ledger = rusqlite::Connection::open(bench.root.join("gmail-downloads.sqlite3")).unwrap();
    ledger.query_row("SELECT COALESCE(SUM(bytes), 0) FROM downloads", [], |row| row.get(0)).unwrap()
}
/// All that this computer has of a mailbox.
fn kept(app: &App, account: &Account) -> (Value, Vec<Email>) {
    (serde_json::to_value(app.account(account)).unwrap(), app.rows(account))
}

// G22

#[test]
fn automatic_transfer_keeps_the_archive_and_honours_the_explicit_way_after_restart() {
    alone("transfer::automatic_transfer_keeps_the_archive_and_honours_the_explicit_way_after_restart", || {
        let bench = Bench::new();
        let [alba, bice] = ["alba", "bice"].map(|name| bench.person(name, &["mail"]));
        let password = bench.with_password("dora", false);
        let pec = bench.with_password("studio", true);
        let accounts = [&alba, &bice, &password, &pec];
        let app = App::new(&bench, &accounts);
        arrive(&alba, "Prima", json!({}));
        app.sync(&alba);
        let id = app.row(&alba, "Prima").id;
        app.mail.sync_connected(alba.id).unwrap();
        assert!(app.account(&alba).by_identity());
        app.mail.sync_connected(alba.id).unwrap();
        assert_eq!(app.account(&alba).remote.generation, 1);
        assert_eq!(app.row(&alba, "Prima").id, id);
        assert_eq!(app.rows(&alba).len(), 1);
        assert!(!app.account(&bice).by_identity());
        for account in [&alba, &bice] {
            qamille::infrastructure::providers::gmail::command::Command::parse(&[
                account.id.to_string(), "imap".into(), "--confirm".into(),
            ]).unwrap().run(app.context.clone()).unwrap();
        }
        drop(app);
        let app = App::new(&bench, &accounts);
        bench.state();
        for account in accounts {
            app.mail.sync_connected(account.id).unwrap();
            assert_eq!(app.account(account).transport(), Transport::Folders);
        }
        assert!(bench.requests().is_empty());
        app.mail.move_to(bice.id, Transport::Identities).unwrap();
        assert!(app.account(&bice).by_identity());
    });
}

#[test]
fn a_disabled_api_keeps_working_folders_and_a_different_profile_is_never_imported() {
    alone("transfer::a_disabled_api_keeps_working_folders_and_a_different_profile_is_never_imported", || {
        let bench = Bench::new();
        let alba = bench.person_in(900, "alba", &["mail"]);
        let bice = bench.person("bice", &["modify"]);
        let app = App::new(&bench, &[&alba, &bice]);
        arrive(&alba, "Ancora IMAP", json!({}));
        google().order(json!({"do": "disable", "project": "900"}));
        assert!(app.mail.sync_connected(alba.id).unwrap().errors.is_empty());
        assert!(app.row(&alba, "Ancora IMAP").uid.is_some());
        bench.state();
        assert!(app.mail.sync_connected(alba.id).unwrap().errors.is_empty());
        assert!(bench.requests().is_empty(), "a permanent refusal is not retried on each IMAP signal");
        google().order(json!({"do": "profile", "email": bice.email, "shown": "altra@example.invalid"}));
        let errors = app.mail.sync_connected(bice.id).unwrap().errors;
        assert!(errors.len() == 1 && errors[0].contains("Google opened a different mailbox"), "{errors:?}");
        for account in [&alba, &bice] {
            assert_eq!(app.account(account).remote.generation, 0);
            assert_eq!(app.account(account).transport(), Transport::Folders);
        }
    });
}

#[test]
fn a_revoked_grant_during_automatic_transfer_offers_reconnect_without_changing_transport() {
    alone("transfer::a_revoked_grant_during_automatic_transfer_offers_reconnect_without_changing_transport", || {
        let bench = Bench::new();
        let alba = bench.person("alba", &["mail"]);
        let app = App::new(&bench, &[&alba]);
        google().order(json!({"do": "revoke", "email": alba.email}));
        let errors = app.mail.sync_connected(alba.id).unwrap().errors;
        assert!(errors.len() == 1 && errors[0].contains("Google no longer accepts this sign-in"), "{errors:?}");
        assert_eq!(app.account(&alba).transport(), Transport::Folders);
        assert!(app.mail.sync_status().accounts.iter().any(|a| a.account_id == alba.id && a.needs_reconnect));
    });
}

#[test]
fn the_renewed_grant_decides_if_the_last_imap_sync_is_allowed() {
    alone("transfer::the_renewed_grant_decides_if_the_last_imap_sync_is_allowed", || {
        let bench = Bench::new();
        let alba = bench.person("alba", &["mail", "modify"]);
        let bice = bench.person("bice", &["mail", "metadata"]);
        let app = App::new(&bench, &[&alba, &bice]);
        for (account, scope) in [(&alba, "modify"), (&bice, "metadata")] {
            app.context.mail.check_login(&over_api(account.clone())).unwrap();
            google().order(json!({"do": "expire", "email": account.email, "scopes": [format!("https://www.googleapis.com/auth/gmail.{scope}")]}));
            let before = bench.state()["connections"].clone();
            let errors = app.mail.sync_connected(account.id).unwrap().errors;
            if scope == "modify" {
                assert!(errors.is_empty());
                assert!(app.account(account).by_identity());
            } else {
                assert!(errors.len() == 1 && errors[0].contains("Google did not give Qamille this permission"), "{errors:?}");
                assert!(!app.account(account).by_identity());
            }
            assert_eq!(bench.state()["connections"], before);
        }
    });
}

#[test]
fn a_full_grant_with_imap_closed_reads_the_first_inbox_page_over_the_api() {
    alone("transfer::a_full_grant_with_imap_closed_reads_the_first_inbox_page_over_the_api", || {
        let bench = Bench::new();
        let alba = bench.person("alba", &["mail"]);
        let app = App::new(&bench, &[&alba]);
        arrive(&alba, "Prima pagina", json!({}));
        google().order(json!({"do": "mail", "open": false}));
        assert!(app.mail.sync_connected(alba.id).unwrap().errors.is_empty());
        assert!(app.account(&alba).by_identity());
        assert_eq!(app.row(&alba, "Prima pagina").subject, "Prima pagina");
    });
}

#[test]
fn a_concurrent_credential_replacement_discards_the_old_cursor() {
    alone("transfer::a_concurrent_credential_replacement_discards_the_old_cursor", || {
        let bench = Bench::new();
        let alba = bench.person("alba", &["mail"]);
        let app = App::new(&bench, &[&alba]);
        hold("AUTHENTICATE");
        std::thread::scope(|scope| {
            let moving = scope.spawn(|| app.mail.sync_connected(alba.id));
            until("the previous token is in flight", || bench.state()["held"] == 1);
            app.context.secrets.set(&alba.credential_key(), "another-test-token").unwrap();
            release();
            assert_eq!(moving.join().unwrap().err().unwrap().code, "mailbox_moved");
        });
        assert_eq!(app.account(&alba).remote.generation, 0);
    });
}

#[test]
fn automatic_transfer_with_modify_never_opens_folders_or_submission() {
    alone("transfer::automatic_transfer_with_modify_never_opens_folders_or_submission", || {
        let bench = Bench::new();
        let alba = bench.person("alba", &["modify"]);
        let app = App::new(&bench, &[&alba]);
        arrive(&alba, "In arrivo", json!({}));
        google().order(json!({"do": "mail", "open": false}));
        let before = bench.state()["connections"].clone();
        assert!(app.mail.sync_connected(alba.id).unwrap().errors.is_empty());
        assert!(app.account(&alba).by_identity());
        assert_eq!(app.row(&alba, "In arrivo").subject, "In arrivo");
        assert_eq!(bench.state()["connections"], before);
    });
}

#[test]
fn one_mailbox_moves_with_what_waits_and_the_others_stay_as_they_are() {
    alone("transfer::one_mailbox_moves_with_what_waits_and_the_others_stay_as_they_are", || {
        let bench = Bench::new();
        let [alba, bice] = ["alba", "bice"].map(|name| bench.person(name, &["mail"]));
        let [dora, studio] = [("dora", false), ("studio", true)].map(|(name, certified)| bench.with_password(name, certified));
        for account in [&alba, &bice, &dora, &studio] {
            for subject in ["Prima", "Seconda"] {
                arrive(account, subject, json!({"body": format!("Il testo di {subject}")}));
            }
        }
        arrive(&alba, "Vecchia", json!({"labels": []}));
        let app = App::new(&bench, &[&alba, &bice, &dora, &studio]);
        for account in [&alba, &bice, &dora, &studio] {
            assert_eq!(app.sync(account), 2);
        }
        let [first, second] = ["Prima", "Seconda"].map(|subject| app.row(&alba, subject));
        assert!(first.uid.is_some() && !first.read);
        let others = || [&bice, &dora, &studio].map(|account| kept(&app, account));
        let before = others();

        // What is at the provider belongs to the way it took.
        app.undo.queue_mail(second.id, "archive".into(), None).unwrap();
        app.change(|store| store.undo_actions[0].status = UndoStatus::Committing);
        app.mail.sync_connected(alba.id).unwrap();
        assert!(!app.account(&alba).by_identity());
        assert_eq!(app.mail.move_to(alba.id, Transport::Identities).unwrap_err().code, "mailbox_busy");
        app.change(|store| store.undo_actions[0].status = UndoStatus::Pending);

        // The older mail is on its way over IMAP while the mailbox moves, and its answer says how things were.
        bench.state();
        hold(" FETCH ");
        std::thread::scope(|scope| {
            let late = scope.spawn(|| app.mail.backfill(alba.id));
            until("the older mail is on its way", || bench.state()["held"] == 1);
            google().order(json!({"do": "flag", "email": alba.email, "subject": "Prima", "flag": "\\Seen"}));
            app.mail.move_to(alba.id, Transport::Identities).unwrap();
            assert_eq!(app.sync(&alba), 0);
            let now = kept(&app, &alba);
            release();
            late.join().unwrap().unwrap();
            assert_eq!(kept(&app, &alba), now, "what the way before brings is not written");
        });
        let own = app.account(&alba);
        assert_eq!((own.transport(), own.remote.generation), (Transport::Identities, 1));
        assert!(app.row(&alba, "Prima").read && app.named(&alba, "Vecchia").is_empty());
        assert_eq!(others(), before);

        // The action that waited leaves on the new way, and that of the other mailbox on its own.
        bench.state();
        bench.pass(31_000);
        app.carry_out();
        let state = bench.state();
        // The inventory has not read the labels of this message again: every one the action takes away is asked for.
        assert_eq!(writes(requests(&state)), ["messages.untrash", "messages.modify"]);
        assert!(changes(&state).is_empty(), "{:?}", changes(&state));
        app.act(&bench, app.row(&bice, "Seconda").id, "archive", None);
        let state = bench.state();
        assert!(writes(requests(&state)).is_empty() && !changes(&state).is_empty());
        for account in [&alba, &bice] {
            assert!(!has(&there(account, "Seconda"), "\\Inbox"));
            assert_eq!(app.row(account, "Seconda").folder, "Archive");
        }
        assert_eq!(notices(&app), Vec::<String>::new());

        // The same messages, each once, with nothing unexplained between here and there.
        app.finish(&bench, &alba);
        assert_eq!((app.row(&alba, "Prima").id, app.row(&alba, "Seconda").id, app.row(&alba, "Vecchia").folder.as_str()), (first.id, second.id, "Archive"));
        assert_eq!(app.rows(&alba).len(), 3);
        assert_eq!(compare(&app.context, alba.id).unwrap(), Comparison { common: 3, ..Default::default() });
        bench.state();
        for account in [&bice, &dora, &studio] {
            arrive(account, "Terza", json!({"body": "Il testo di Terza"}));
            assert_eq!(app.sync(account), 1);
            assert!(app.mail.read(app.row(account, "Terza").id).unwrap().body.contains("Il testo di Terza"));
        }
        let state = bench.state();
        assert!(requests(&state).is_empty(), "the others do not travel on the API: {:?}", requests(&state));
        assert!(state["problems"].as_array().unwrap().is_empty(), "{}", state["problems"]);
    });
}

#[test]
fn what_arrives_during_the_passage_is_announced_once() {
    alone("transfer::what_arrives_during_the_passage_is_announced_once", || {
        let bench = Bench::new();
        let alba = bench.person("alba", &["mail"]);
        arrive(&alba, "Di ieri", json!({}));
        let app = App::new(&bench, &[&alba]);
        app.sync(&alba);
        app.announced();
        arrive(&alba, "Prima del passaggio", json!({}));
        bench.state();
        hold("AUTHENTICATE");
        std::thread::scope(|scope| {
            // One that both ways bring, and one that came after the last look of the way before.
            let moving = scope.spawn(|| app.mail.move_to(alba.id, Transport::Identities));
            until("the last look over IMAP begins", || bench.state()["held"] == 1);
            arrive(&alba, "Nel passaggio", json!({}));
            hold(" FETCH ");
            release();
            until("the last look over IMAP has its list", || bench.state()["held"] == 1);
            arrive(&alba, "Dopo l'ultima lettura", json!({}));
            release();
            moving.join().unwrap().unwrap();
        });
        let mut announced = app.announced();
        app.sync(&alba);
        announced.extend(app.announced());
        announced.sort();
        assert_eq!(announced, ["Dopo l'ultima lettura", "Nel passaggio", "Prima del passaggio"]);
        app.finish(&bench, &alba);
        assert!(app.announced().is_empty());
        assert_eq!(app.rows(&alba).len(), 4);
    });
}

// G23

#[test]
fn back_over_imap_every_message_is_found_again_and_an_uncertain_send_is_not_repeated() {
    alone("transfer::back_over_imap_every_message_is_found_again_and_an_uncertain_send_is_not_repeated", || {
        let bench = Bench::new();
        let alba = bench.person("alba", &["mail"]);
        google().order(json!({"do": "label", "email": alba.email, "name": "Fatture"}));
        arrive(&alba, "Prima", json!({}));
        arrive(&alba, "Fattura", json!({"labels": ["\\Inbox", "Fatture"], "body": "Il testo della fattura"}));
        arrive(&alba, "Vecchia", json!({"labels": []}));
        let app = App::new(&bench, &[&alba]);
        over_imap(&app, &alba);
        let subjects = ["Prima", "Fattura", "Vecchia"];
        let identity = |subject: &str| {
            let row = app.row(&alba, subject);
            (row.id, row.remote_global_id)
        };
        let (before, counted) = (subjects.map(identity), imap_bytes(&bench));
        assert!(before.iter().all(|(_, there)| there.is_some()) && counted > 0);

        app.mail.move_to(alba.id, Transport::Identities).unwrap();
        app.finish(&bench, &alba);
        let counted = imap_bytes(&bench).max(counted);
        assert!(app.rows(&alba).iter().all(|row| row.uid.is_none() && row.remote_folder.is_none()));
        app.act(&bench, app.row(&alba, "Prima").id, "archive", None);
        bench.fail(&alba, "messages.send", json!({"error": "unavailable"}));
        let draft = write(&app, &alba, None, to_bruno("Incerta"));
        send(&app, &bench, &draft);
        assert_eq!((delivery(&app, &draft).status, notices(&app).len()), (DeliveryStatus::Unknown, 1));
        assert_eq!(imap_bytes(&bench), counted, "the API has a count of its own");

        // Not while a message is leaving.
        app.change(|store| store.outbox[0].status = DeliveryStatus::Sending);
        assert_eq!(app.mail.move_to(alba.id, Transport::Folders).unwrap_err().code, "mailbox_busy");
        app.change(|store| store.outbox[0].status = DeliveryStatus::Unknown);
        let command = qamille::infrastructure::providers::gmail::command::Command::parse(&[
            alba.id.to_string(), "imap".into(), "--confirm".into(),
        ]).unwrap();
        assert_eq!(command.run(app.context.clone()).unwrap_err().code, "mailbox_busy");
        app.mail.move_to(alba.id, Transport::Folders).unwrap();
        let own = app.account(&alba);
        assert_eq!((own.transport(), own.remote.generation, own.remote.cursor.as_str(), own.history.complete), (Transport::Folders, 2, "", false));

        // Before anything has listed the folders, an action finds its message by its identity.
        bench.state();
        app.act(&bench, app.row(&alba, "Vecchia").id, "pin", None);
        let state = bench.state();
        assert!(writes(requests(&state)).is_empty() && !changes(&state).is_empty(), "{:?}", notices(&app));
        assert!(there(&alba, "Vecchia")["flags"].as_array().unwrap().contains(&json!("\\Flagged")));

        over_imap(&app, &alba);
        // The star of an old message comes with the refresh that follows the walk.
        over_imap(&app, &alba);
        assert_eq!(subjects.map(identity), before);
        assert_eq!(app.rows(&alba).len(), 3);
        for subject in subjects {
            let row = app.row(&alba, subject);
            assert!(row.uid.is_some() && row.remote_folder.is_some() && row.remote_uid_validity.is_some(), "«{subject}» has no place");
        }
        assert_eq!((app.row(&alba, "Prima").folder.as_str(), app.row(&alba, "Vecchia").pinned), ("Archive", true));
        assert!(app.mail.read(app.row(&alba, "Fattura").id).unwrap().body.contains("Il testo della fattura"));
        assert!(imap_bytes(&bench) > counted, "what IMAP had already cost is still counted");
        assert_eq!(compare(&app.context, alba.id).unwrap(), Comparison { common: 3, ..Default::default() });

        everything_that_sends(&app, &bench);
        app.sync(&alba);
        assert_eq!((left(&bench, &alba, "Incerta"), delivery(&app, &draft).status, notices(&app).len()), (0, DeliveryStatus::Unknown, 1));
    });
}

#[test]
fn a_mailbox_that_imap_does_not_open_can_only_be_suspended_and_stays_readable() {
    alone("transfer::a_mailbox_that_imap_does_not_open_can_only_be_suspended_and_stays_readable", || {
        let bench = Bench::new();
        let mut alba = over_api(bench.person("alba", &["modify"]));
        alba.storage_policy.keep_all_offline = true;
        arrive(&alba, "Letta", json!({"body": "Il testo di prima"}));
        let app = ready(&bench, &alba);
        while app.mail.backfill(alba.id).unwrap() {}
        arrive(&alba, "Mai aperta", json!({}));
        app.sync(&alba);
        bench.fail(&alba, "messages.send", json!({"error": "unavailable"}));
        let uncertain = write(&app, &alba, None, to_bruno("Incerta"));
        send(&app, &bench, &uncertain);
        assert_eq!(notices(&app).len(), 1);

        let before = kept(&app, &alba);
        assert_ne!(app.mail.move_to(alba.id, Transport::Folders).unwrap_err().message, "");
        assert_eq!(kept(&app, &alba), before, "a way that does not open changes nothing");
        app.sync(&alba);

        app.mail.move_to(alba.id, Transport::Suspended).unwrap();
        arrive(&alba, "Durante", json!({}));
        let connections = bench.state()["connections"].clone();
        drop(app);
        let app = App::new(&bench, &[&alba]);
        assert!(app.mail.sync_account(alba.id).is_err());
        assert!(app.mail.sync_connected(alba.id).is_err());
        assert!(!app.mail.backfill(alba.id).unwrap() && !app.indexer.step().unwrap());
        assert_eq!(app.mail.list(MailQuery { folder: "Inbox".into(), limit: 10, ..Default::default() }).unwrap().items.len(), 2);
        assert_eq!(app.mail.read(app.row(&alba, "Letta").id).unwrap().body.trim(), "Il testo di prima");
        assert_eq!(app.mail.read(app.row(&alba, "Mai aperta").id).unwrap_err().code, "mailbox_suspended");

        // What cannot go stays in sight with its reason, and the draft stays a draft.
        app.act(&bench, app.row(&alba, "Letta").id, "archive", None);
        let draft = write(&app, &alba, None, to_bruno("Bozza"));
        send(&app, &bench, &draft);
        let said = notices(&app);
        assert_eq!((said.len(), said.iter().filter(|text| text.starts_with(SUSPENDED)).count()), (3, 2), "{said:?}");
        assert_eq!(app.row(&alba, "Letta").folder, "Inbox");
        let drafts = || app.context.read().unwrap().drafts.iter().map(|draft| draft.id).collect::<Vec<_>>();
        assert_eq!(drafts(), [uncertain.id, draft.id]);
        everything_that_sends(&app, &bench);
        let state = bench.state();
        assert_eq!((requests(&state).len(), &state["connections"]), (0, &connections), "nothing is asked of Google");

        // The API opens again: the mailbox is as Gmail has it, and nothing leaves by itself.
        app.mail.move_to(alba.id, Transport::Identities).unwrap();
        app.sync(&alba);
        app.finish(&bench, &alba);
        assert_eq!(app.rows(&alba).len(), 3);
        everything_that_sends(&app, &bench);
        assert_eq!((left(&bench, &alba, "Incerta"), left(&bench, &alba, "Bozza"), drafts().len()), (0, 0, 2));

        // Whoever signs in with an app password has folders only.
        app.change(|store| sign_in_with(&mut store.accounts[0], String::new()));
        assert_eq!(app.account(&alba).remote.transport, Transport::Folders);
    });
}

// G24

#[test]
fn a_passage_cut_while_the_contents_come_goes_on_and_loses_nothing() {
    alone("transfer::a_passage_cut_while_the_contents_come_goes_on_and_loses_nothing", || {
        let bench = Bench::new();
        let mut alba = bench.person("alba", &["mail"]);
        alba.storage_policy.keep_all_offline = true;
        let deed = |subject: String, labels: &[&str]| {
            let files = json!([{"name": "atto.txt", "type": "text/plain", "bytes": format!("L'atto di {subject}")}]);
            arrive(&alba, &subject, json!({"labels": labels, "body": format!("Il testo di {subject}"), "files": files}));
        };
        (0..4).for_each(|number| deed(format!("Contratto {number}"), &["\\Inbox"]));
        let app = App::new(&bench, &[&alba]);
        for _ in 0..4 {
            over_imap(&app, &alba);
        }
        // What the person has only here.
        let file = bench.root.join("offerta.pdf");
        std::fs::write(&file, "%PDF-1.4").unwrap();
        let id = app.row(&alba, "Contratto 1").id;
        app.change(|store| {
            let row = store.emails.by_id_mut(id).unwrap();
            (row.due, row.assigned_to) = (Some(1_800_000_000), Some("Alba".into()));
            row.labels.push("solo qui".into());
            store.drafts.push(Draft { id: 9001, account_id: alba.id, subject: "Offerta".into(), attachments: vec![file.to_string_lossy().into_owned()], ..Default::default() });
        });
        // Without the places in the folders, that a mailbox read by identity does not follow.
        let mine = |app: &App| {
            let mut rows = app.rows(&alba);
            rows.retain(|row| row.subject.starts_with("Contratto"));
            rows.sort_by_key(|row| row.id);
            rows.into_iter().map(|row| {
                let files: Vec<_> = row.attachments.iter().map(|file| (file.id, std::fs::read(file.path.as_ref().unwrap()).unwrap())).collect();
                (row.id, row.remote_global_id, row.body, row.labels, row.due, row.assigned_to, row.remote_only, files)
            }).collect::<Vec<_>>()
        };
        let before = mine(&app);
        assert!(before.len() == 4 && before.iter().all(|row| !row.6 && row.7.len() == 1), "{before:?}");

        app.mail.move_to(alba.id, Transport::Identities).unwrap();
        (0..14).for_each(|number| deed(format!("Fascicolo {number}"), &[]));
        app.finish(&bench, &alba);
        bench.requests();
        bench.fail(&alba, "messages.get", json!({"lost": true, "skip": 3}));
        assert!(app.mail.backfill(alba.id).unwrap());
        drop(app);

        let app = App::new(&bench, &[&alba]);
        while app.mail.backfill(alba.id).unwrap() {}
        let read = bench.requests();
        assert_eq!(read.iter().filter(|request| request["format"] == "raw").count(), 15, "each content once, and the lost one again");
        only_reads(&read);
        assert!(app.account(&alba).offline_sync_complete);
        assert_eq!(mine(&app), before);
        assert_eq!(app.rows(&alba).len(), 18);
        for number in 0..14 {
            let row = app.row(&alba, &format!("Fascicolo {number}"));
            assert_eq!((row.remote_only, row.body.trim()), (false, format!("Il testo di Fascicolo {number}").as_str()));
            assert_eq!(std::fs::read_to_string(row.attachments[0].path.as_ref().unwrap()).unwrap(), format!("L'atto di Fascicolo {number}"));
        }
        assert!(file.exists());
        assert_eq!(app.context.read().unwrap().drafts.iter().map(|draft| draft.id).collect::<Vec<_>>(), [9001]);
        assert_eq!(bench.state()["outbox"].as_array().unwrap().len(), 0);

        // What it cost, by day, by method and by how it ended.
        let account = app.context.account(&app.context.read_shared().unwrap(), alba.id).unwrap();
        let report = &app.context.mail.provider_report(&account).unwrap()["gmail_api"];
        let asked = report["asked"].as_array().unwrap();
        let lost: i64 = asked.iter().filter(|one| one["method"] == "messages.get(raw)" && one["ended"] != "done").map(|one| one["requests"].as_i64().unwrap()).sum();
        assert_eq!(lost, 1, "{report}");
        assert!(report["bytes_of_a_day"].as_u64().unwrap() > 0 && report["inventory"]["complete"] == true, "{report}");
        assert!(!report.to_string().contains("example.invalid"), "numbers only");
    });
}
fn only_reads(requests: &[Value]) {
    assert!(writes(requests).is_empty(), "{:?}", writes(requests));
}

#[test]
fn the_local_command_changes_one_google_login_and_sends_only_when_asked() {
    use qamille::infrastructure::providers::gmail::command::Command;
    alone("transfer::the_local_command_changes_one_google_login_and_sends_only_when_asked", || {
        let bench = Bench::new();
        let alba = bench.person("alba", &["mail"]);
        let bice = bench.person("bice", &["mail"]);
        let password = bench.with_password("dora", false);
        let pec = bench.with_password("studio", true);
        let status = || Command::parse(&[alba.id.to_string(), "status".into()]).unwrap().in_workspace();
        assert_eq!(status().unwrap_err().code, "not_found");
        assert!(!bench.root.join("ui.lock").exists() && !bench.root.join("workspace-engine.lock").exists());
        let app = App::new(&bench, &[&alba, &bice, &password, &pec]);
        assert_eq!(status().unwrap_err().code, "workspace_busy");
        let run = |account: &Account, action: &str| {
            let mut args = vec![account.id.to_string()];
            args.extend(action.split_whitespace().map(str::to_owned));
            Command::parse(&args)?.run(app.context.clone())
        };
        for bad in ["", "all api --confirm", "0 api --confirm", "1 api", "1 imap", "1 api --confirm extra",
            "1 probe --send-to-self extra", "1 test-to-self", "1 --mcp", "1 api --send-to-self", "+1 status", "4294967296 status"] {
            assert!(Command::parse(&bad.split_whitespace().map(str::to_owned).collect::<Vec<_>>()).is_err(), "{bad}");
        }
        assert_eq!(run(&alba, "status").unwrap(), "imap");
        assert_eq!(run(&Account { id: u32::MAX, ..alba.clone() }, "api --confirm").unwrap_err().code, "not_found");
        for account in [&password, &pec] {
            assert_eq!(run(account, "api --confirm").unwrap_err().code, "unsupported_capability");
        }
        assert!(run(&alba, "probe --send-to-self").is_err());
        assert!(bench.requests().is_empty());
        assert_eq!(run(&alba, "probe").unwrap(), "imap");
        assert_eq!(run(&alba, "api --confirm").unwrap(), "api");
        assert_eq!(run(&alba, "probe").unwrap(), "api");
        assert_eq!(run(&alba, "api --confirm").unwrap(), "api");
        assert_eq!(app.account(&alba).remote.generation, 1);
        let before = bench.state();
        assert!(before["outbox"].as_array().unwrap().is_empty());
        only_reads(requests(&before));
        assert_eq!(run(&alba, "probe --send-to-self").unwrap(), "sent");
        let state = bench.state();
        let sent = state["outbox"].as_array().unwrap();
        assert_eq!(sent.len(), 1);
        assert_eq!(sent[0]["to"], json!([alba.email]));
        assert_eq!(sent[0]["via"], "api");
        assert_eq!(writes(requests(&state)), ["drafts.create", "drafts.send"]);
        assert_eq!(run(&alba, "imap --confirm").unwrap(), "imap");
        assert_eq!(run(&alba, "status").unwrap(), "imap");
        assert_eq!(run(&alba, "probe").unwrap(), "imap");
        assert_eq!(app.account(&alba).remote.generation, 2);
        for account in [&bice, &password, &pec] {
            assert_eq!(app.account(account).remote.generation, 0);
        }
        drop(app);
        assert_eq!(status().unwrap(), "imap");
    });
}

#[test]
fn the_local_command_refuses_partial_access_and_does_not_repeat_a_lost_send() {
    use qamille::infrastructure::providers::gmail::command::Command;
    alone("transfer::the_local_command_refuses_partial_access_and_does_not_repeat_a_lost_send", || {
        let bench = Bench::new();
        let alba = bench.person("alba", &["readonly"]);
        let bice = over_api(bench.person("bice", &["modify"]));
        let app = App::new(&bench, &[&alba, &bice]);
        let run = |account: &Account, op: &str, flag: &str| {
            Command::parse(&[account.id.to_string(), op.into(), flag.into()])?.run(app.context.clone())
        };
        assert_eq!(run(&alba, "api", "--confirm").unwrap_err().code, "gmail_permission_missing");
        assert_eq!(app.account(&alba).remote.generation, 0);
        bench.fail(&bice, "drafts.send", json!({"lost": true}));
        assert_eq!(run(&bice, "probe", "--send-to-self").unwrap_err().code, "send_unconfirmed");
        let state = bench.state();
        assert_eq!(writes(requests(&state)), ["drafts.create", "drafts.send"]);
        assert_eq!(state["outbox"].as_array().unwrap().len(), 1);
        google().order(json!({"do": "limits", "ownIds": true}));
        assert_eq!(run(&bice, "probe", "--send-to-self").unwrap(), "sent_id_changed");
        assert_eq!(run(&bice, "suspend", "--confirm").unwrap(), "suspended");
        bench.state();
        assert!(run(&bice, "probe", "--send-to-self").is_err());
        assert!(bench.requests().is_empty());
    });
}
