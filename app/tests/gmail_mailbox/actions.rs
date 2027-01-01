use super::*;
use gmail::over_api;
use qamille::{
    application::{account_worker::WorkerRegistry, history::mark_old_unread_read},
    domain::{
        message_rule::{Condition, DecisionState, Rule, RuleAction},
        undo::UndoStatus,
    },
};
use std::collections::HashSet;

/// An account over the API whose labels are Gmail's too, with everything it has already read.
fn ready(bench: &Bench, account: &Account) -> App {
    let app = App::new(bench, &[account]);
    app.change(|store| store.settings.push_labels = true);
    app.sync(account);
    app.finish(bench, account);
    app.events.take();
    bench.requests();
    app
}
/// Gives `label` to the messages that arrive and satisfy `condition`.
fn label_when(app: &App, account: &Account, condition: Condition, label: &str) {
    let action = RuleAction::Label { label: label.into() };
    app.rules.save(Rule { id: 0, revision: 0, account_id: account.id, all: true, conditions: vec![condition], action, enabled: true, activated_at: 0, after_id: 0, seen_id: 0 }).unwrap();
}
fn subject(value: &str) -> Condition {
    Condition::Subject { value: value.into() }
}
fn decisions(app: &App) -> Vec<DecisionState> {
    app.context.read().unwrap().rule_decisions.iter().map(|decision| decision.state).collect()
}
/// No action waits, failed or is still going.
fn queue_is_empty(app: &App) -> bool {
    app.context.read().unwrap().undo_actions.is_empty()
}

// G16

#[test]
fn an_archived_invoice_comes_back_with_what_happened_to_it_meanwhile() {
    let bench = Bench::new();
    let account = over_api(bench.person("alba", &["modify"]));
    arrive(&account, "Fattura", json!({"labels": ["\\Inbox", "Clienti", "Fatture"]}));
    let app = ready(&bench, &account);
    let before = app.row(&account, "Fattura");

    // Taken back in time, it never leaves this computer.
    let action = app.undo.queue_mail(before.id, "archive".into(), None).unwrap();
    app.undo.undo(action.id).unwrap();
    bench.pass(31_000);
    app.carry_out();
    assert!(bench.requests().is_empty());

    app.act(&bench, before.id, "archive", None);
    assert!(queue_is_empty(&app));
    assert_eq!(writes(&bench.requests()), ["messages.modify"]);
    assert_eq!(app.row(&account, "Fattura").folder, "Archive");
    assert!(!has(&there(&account, "Fattura"), "\\Inbox"));

    // Meanwhile, on the web and in another program.
    google().order(json!({"do": "label", "email": account.email, "name": "Clienti", "rename": "Clienti attivi"}));
    relabel(&account, "Fattura", &[], &["UNREAD"]);
    app.act(&bench, before.id, "moveToInbox", None);
    assert_eq!(writes(&bench.requests()), ["messages.modify"]);
    let now = there(&account, "Fattura");
    assert!(["\\Inbox", "Clienti attivi", "Fatture"].iter().all(|label| has(&now, label)), "{now}");
    assert_eq!(now["flags"], json!(["\\Seen"]));
    let row = app.row(&account, "Fattura");
    assert_eq!((row.id, row.remote_global_id, row.folder.as_str(), row.read), (before.id, before.remote_global_id, "Inbox", true));

    // A change of name is in no list of changes: it comes with the names, that are read again now and then.
    bench.pass(16 * 60_000);
    relabel(&account, "Fattura", &["STARRED"], &[]);
    app.sync(&account);
    let mut labels = app.row(&account, "Fattura").labels;
    labels.sort();
    assert_eq!(labels, ["Clienti attivi", "Fatture"]);

    // A label Gmail does not have yet is made once, and one the message has already is not given again.
    bench.requests();
    app.act(&bench, before.id, "attachLabel", Some("Da pagare"));
    app.act(&bench, before.id, "attachLabel", Some("Fatture"));
    assert_eq!(writes(&bench.requests()), ["labels.create", "messages.modify"]);
    assert!(has(&there(&account, "Fattura"), "Da pagare"));
    assert!(queue_is_empty(&app));
    assert_eq!(bench.state()["problems"], json!([]));
}

#[test]
fn old_mail_is_marked_as_read_at_gmail_also_where_it_is_not_listed_here() {
    let bench = Bench::new();
    let account = over_api(bench.person("alba", &["modify"]));
    let at = |days: i64| api::Clock::now(&*bench.clock) - days * 86_400_000;
    for (subject, days) in [("Di oggi", 0), ("Vecchia", 90), ("Vecchissima", 200)] {
        arrive(&account, subject, json!({"at": at(days)}));
    }
    let app = ready(&bench, &account);
    app.change(|store| {
        let id = store.emails.iter().find(|email| email.subject == "Vecchissima").unwrap().id;
        store.emails.retain(|email| email.id != id);
    });
    assert_eq!(mark_old_unread_read(&app.context, account.id, 30).unwrap(), 1);
    bench.fail(&account, "messages.batchModify", json!({"error": "unavailable"}));
    // The first time Gmail does not answer, and the request stays.
    let _ = app.mail.backfill(account.id);
    assert!(app.account(&account).history.mark_read_before.is_some());
    while app.mail.backfill(account.id).unwrap() {}
    assert_eq!(app.account(&account).history.mark_read_before, None);
    let read = |subject: &str| there(&account, subject)["flags"] == json!(["\\Seen"]);
    assert!(read("Vecchia") && read("Vecchissima") && !read("Di oggi"));
    app.sync(&account);
    assert!(app.row(&account, "Vecchia").read && !app.row(&account, "Di oggi").read);
}

// G17

/// The queue as Qamille runs it, to its end.
fn run(app: &App, bench: &Bench, wait_ms: i64) {
    let registry = WorkerRegistry::new(app.mail.clone(), DraftService::new(app.context.clone()), app.context.clone(), app.events.clone(), Arc::new(app.undo.clone()));
    let started = Instant::now();
    while !queue_is_empty(app) {
        assert!(started.elapsed() < Duration::from_secs(90), "{:?}", app.context.read().unwrap().undo_actions.first());
        app.undo.commit_due(&registry).unwrap();
        std::thread::sleep(Duration::from_millis(20));
        if app.context.read().unwrap().undo_actions.iter().all(|row| row.status != UndoStatus::Committing) {
            bench.pass(wait_ms);
        }
    }
}

#[test]
fn an_action_on_a_thousand_messages_goes_once_to_each_of_them_and_to_nothing_else() {
    const MANY: usize = 1_001;
    let bench = Bench::new();
    let account = over_api(bench.person("alba", &["modify"]));
    for number in 1..=MANY {
        arrive(&account, &format!("Fattura {number}"), json!({"messageId": format!("fattura-{number}@example.invalid")}));
    }
    let app = ready(&bench, &account);
    let chosen: Vec<Email> = app.rows(&account);
    assert_eq!(chosen.len(), MANY);
    let ids: Vec<u64> = chosen.iter().map(|row| row.id).collect();
    assert_eq!(app.undo.queue_together(&ids, "archive".into(), None).unwrap().len(), MANY);
    // The answer that comes after the choice is not part of it.
    let reply = arrive(&account, "Re: Fattura 1", json!({"inReplyTo": "fattura-1@example.invalid"}));
    // Of the first request three messages are left out, and the answer to the second is lost on its way.
    bench.fail(&account, "messages.batchModify", json!({"partial": 3}));
    bench.fail(&account, "messages.batchModify", json!({"lost": true}));
    bench.pass(61_000);
    run(&app, &bench, 6_000);

    let requests = bench.requests();
    let mut asked: HashMap<&str, usize> = HashMap::new();
    for request in requests.iter().filter(|request| request["write"] == true) {
        let ids = request["ids"].as_array().unwrap();
        assert!(["messages.modify", "messages.batchModify"].contains(&request["method"].as_str().unwrap()) && ids.len() <= 1_000, "{request}");
        ids.iter().for_each(|id| *asked.entry(id.as_str().unwrap()).or_default() += 1);
    }
    let known: HashSet<String> = chosen.iter().map(|row| format!("{:x}", row.remote_global_id.unwrap())).collect();
    assert_eq!(asked.keys().map(|id| id.to_string()).collect::<HashSet<_>>(), known);
    assert!(!known.contains(reply["id"].as_str().unwrap()));
    let twice = asked.values().filter(|times| **times > 1).count();
    assert_eq!((twice, asked.values().sum::<usize>()), (3, MANY + 3), "only what was left out is asked for again");
    assert!(writes(&requests).len() <= 12, "{:?}", writes(&requests));

    app.sync(&account);
    let store = app.context.read().unwrap();
    for row in store.emails.iter() {
        let (folder, there) = if row.subject.starts_with("Re:") { ("Inbox", true) } else { ("Archive", false) };
        assert_eq!((row.folder.as_str(), row.remote_labels.contains(&"INBOX".to_owned())), (folder, there), "{}", row.subject);
    }
    assert_eq!(app.announced(), ["Re: Fattura 1"]);
    let found = google().order(json!({"do": "messages", "email": account.email, "subject": "Fattura 1001"}));
    assert!(!has(&found["messages"][0], "\\Inbox"));
}

#[test]
fn a_change_that_is_not_confirmed_is_looked_at_before_it_is_asked_again() {
    let bench = Bench::new();
    let account = over_api(bench.person("alba", &["modify"]));
    for number in 0..12 {
        arrive(&account, &format!("Avviso {number}"), json!({}));
    }
    let app = ready(&bench, &account);
    let ids: Vec<u64> = app.rows(&account).iter().map(|row| row.id).collect();
    let archive = || {
        ids.iter().for_each(|id| drop(app.undo.queue_mail(*id, "moveToTrash".into(), None).unwrap()));
        bench.pass(31_000);
        app.carry_out();
    };
    // Accepted, and done to nobody: the queue comes back to it.
    bench.fail(&account, "messages.batchModify", json!({"partial": 12}));
    archive();
    let waiting = app.context.read().unwrap().undo_actions.clone();
    assert!(waiting.len() == 12 && waiting.iter().all(|row| row.status == UndoStatus::Pending && row.attempts == 1), "{waiting:?}");
    assert_eq!(writes(&bench.requests()), ["messages.batchModify"]);
    bench.pass(6_000);
    app.carry_out();
    assert!(queue_is_empty(&app));
    assert_eq!(writes(&bench.requests()), ["messages.batchModify"]);
    assert!(app.rows(&account).iter().all(|row| row.folder == "Trash"));

    // Qamille closes when Gmail has already done it: at the next start it finds that out, and asks for nothing.
    ids.iter().for_each(|id| drop(app.undo.queue_mail(*id, "moveToInbox".into(), None).unwrap()));
    for number in 0..12 {
        relabel(&account, &format!("Avviso {number}"), &["INBOX"], &["TRASH"]);
    }
    app.change(|store| store.undo_actions.iter_mut().for_each(|row| row.status = UndoStatus::Committing));
    drop(app);
    let app = App::new(&bench, &[&account]);
    bench.pass(31_000);
    app.carry_out();
    assert!(queue_is_empty(&app));
    assert!(writes(&bench.requests()).is_empty());
    assert!(app.rows(&account).iter().all(|row| row.folder == "Inbox"));

    // A message that is no longer there does not stop the others.
    google().order(json!({"do": "erase", "email": account.email, "subject": "Avviso 5"}));
    for row in app.rows(&account).iter().filter(|row| ["Avviso 4", "Avviso 5"].contains(&row.subject.as_str())) {
        app.undo.queue_mail(row.id, "markAsSpam".into(), None).unwrap();
    }
    bench.pass(31_000);
    app.carry_out();
    let left = app.context.read().unwrap().undo_actions.clone();
    assert_eq!(left.iter().map(|row| (row.subject.as_str(), row.status)).collect::<Vec<_>>(), [("Avviso 5", UndoStatus::Failed)]);
    assert_eq!(app.row(&account, "Avviso 4").folder, "Spam");
    assert!(app.row(&account, "Avviso 5").remote_deleted);
}

#[test]
fn a_message_put_back_from_the_bin_before_gmail_answers_stays_in_the_inbox() {
    let bench = Bench::new();
    let account = over_api(bench.person("alba", &["modify"]));
    arrive(&account, "Ordine", json!({}));
    let app = ready(&bench, &account);
    let id = app.row(&account, "Ordine").id;

    // Gmail is in trouble for two attempts, each of two requests: the third is fifteen seconds away.
    bench.fail(&account, "messages.trash", json!({"error": "unavailable", "times": 4}));
    app.undo.queue_mail(id, "moveToTrash".into(), None).unwrap();
    for _ in 0..2 {
        bench.pass(5_000);
        app.carry_out();
    }
    assert_eq!(writes(&bench.requests()), ["messages.trash"; 4]);
    assert_eq!(app.context.read().unwrap().undo_actions[0].attempts, 2);

    app.undo.queue_mail(id, "moveToInbox".into(), None).unwrap();
    for _ in 0..3 {
        bench.pass(5_000);
        app.carry_out();
    }
    assert!(queue_is_empty(&app));
    assert!(writes(&bench.requests()).is_empty(), "it is where it has to be");
    assert_eq!(app.row(&account, "Ordine").folder, "Inbox");
    assert!(has(&there(&account, "Ordine"), "\\Inbox"));
}

// G18

#[test]
fn spam_bin_and_back_with_a_rule_that_acts_once() {
    let bench = Bench::new();
    let account = over_api(bench.person("alba", &["modify"]));
    arrive(&account, "Primo", json!({"labels": ["\\Inbox", "Clienti"]}));
    let app = ready(&bench, &account);
    label_when(&app, &account, subject("ordine"), "Clienti");
    let place = |app: &App| {
        let (row, there) = (app.row(&account, "Ordine"), there(&account, "Ordine"));
        assert!(row.labels == ["Clienti"] && has(&there, "Clienti"), "{:?} {there}", row.labels);
        (row.folder, there["place"].as_str().unwrap().to_owned(), has(&there, "\\Inbox"))
    };

    // The same arrival by the changes, by the timer, after a new start and by a new look at the whole mailbox.
    arrive(&account, "Ordine", json!({}));
    bench.requests();
    assert_eq!(app.sync(&account), 1);
    app.carry_out();
    assert_eq!(app.sync(&account), 0);
    app.carry_out();
    drop(app);
    let app = App::new(&bench, &[&account]);
    assert_eq!(app.sync(&account), 0);
    google().order(json!({"do": "forgetHistory", "email": account.email}));
    app.sync(&account);
    app.finish(&bench, &account);
    app.carry_out();
    assert_eq!(writes(&bench.requests()), ["messages.modify"], "one application");
    assert_eq!(decisions(&app), [DecisionState::Done]);
    let id = app.row(&account, "Ordine").id;

    for (action, folder, at, inbox, asked) in [
        ("markAsSpam", "Spam", "spam", false, &["messages.modify"][..]),
        ("moveToTrash", "Trash", "trash", false, &["messages.trash"][..]),
        // Out of the bin it is in no folder until it is put back in the Inbox.
        ("moveToInbox", "Inbox", "all", true, &["messages.untrash", "messages.modify"][..]),
    ] {
        app.act(&bench, id, action, None);
        assert_eq!(place(&app), (folder.to_owned(), at.to_owned(), inbox), "{action}");
        assert_eq!(writes(&bench.requests()), asked, "{action}");
        app.sync(&account);
        app.carry_out();
        assert_eq!(place(&app).0, folder);
        assert!(writes(&bench.requests()).is_empty(), "nothing more after {action}");
    }
    // Restored on the web, it goes back to where Gmail says: to no folder.
    app.act(&bench, id, "moveToTrash", None);
    relabel(&account, "Ordine", &[], &["TRASH"]);
    app.sync(&account);
    app.carry_out();
    assert_eq!(place(&app), ("Archive".to_owned(), "all".to_owned(), false));
    assert_eq!(decisions(&app), [DecisionState::Done]);
    assert!(queue_is_empty(&app));
    assert_eq!(bench.state()["problems"], json!([]), "nothing was asked for that Qamille never asks, such as deleting a message");
}

fn deleted_label(bench: &Bench, account: &Account, elapsed_ms: i64) {
    arrive(account, "Primo", json!({}));
    let app = App::new(bench, &[account]);
    app.change(|store| store.settings.push_labels = true);
    app.sync(account);
    if account.transport() == Transport::Identities {
        app.finish(bench, account);
    }
    app.act(bench, app.row(account, "Primo").id, "attachLabel", Some("Clienti"));
    assert!(has(&there(account, "Primo"), "Clienti"), "a person can create a label");
    label_when(&app, account, subject("ordine"), "Clienti");
    google().order(json!({"do": "label", "email": account.email, "name": "Clienti", "gone": true}));
    bench.pass(elapsed_ms);
    arrive(account, "Ordine", json!({}));
    app.sync(account);
    bench.state();
    app.carry_out();
    let state = bench.state();
    assert!(!has(&there(account, "Ordine"), "Clienti"), "a rule must not recreate a deleted label");
    assert_eq!(count(state["requests"].as_array().unwrap(), "labels.create"), 0);
    assert!(state["imap"].as_array().unwrap().iter().all(|line| !line.as_str().unwrap().contains(" CREATE ")));
    assert_eq!(decisions(&app), [DecisionState::Failed]);
    assert!(queue_is_empty(&app));
    let row = app.row(account, "Ordine");
    assert!(row.labels.is_empty(), "the rule must not claim success here either");
    app.act(bench, row.id, "attachLabel", Some("Clienti"));
    assert!(has(&there(account, "Ordine"), "Clienti"), "the person can still make it again");
    arrive(account, "Altro ordine", json!({}));
    app.sync(account);
    app.carry_out();
    assert!(has(&there(account, "Altro ordine"), "Clienti"), "the rule can use an existing label");
}

#[test]
fn a_rule_never_recreates_a_deleted_label_over_the_api() {
    // Both when the local catalogue still names the deleted label and when it has been refreshed.
    for elapsed in [0, 16 * 60_000] {
        let bench = Bench::new();
        deleted_label(&bench, &over_api(bench.person("alba", &["modify"])), elapsed);
    }
}

#[cfg(target_os = "linux")]
#[test]
fn a_rule_never_recreates_a_deleted_label_over_imap() {
    gmail::process::alone("actions::a_rule_never_recreates_a_deleted_label_over_imap", || {
        let bench = Bench::new();
        deleted_label(&bench, &bench.with_password("alba", false), 0);
    });
}

#[test]
fn a_rule_about_files_decides_at_the_look_that_brings_the_message() {
    let bench = Bench::new();
    let account = over_api(bench.person("alba", &["modify"]));
    arrive(&account, "Primo", json!({"labels": ["\\Inbox", "Clienti", "Con file"]}));
    let app = ready(&bench, &account);
    label_when(&app, &account, Condition::Attachment, "Con file");
    label_when(&app, &account, subject("ordine"), "Clienti");
    let file = json!([{"name": "ordine.txt", "type": "text/plain", "bytes": "Dieci pezzi"}]);
    let labels = |subject: &str| {
        let (row, there) = (app.row(&account, subject), there(&account, subject));
        assert!(row.remote_only && ["Con file", "Clienti"].iter().all(|label| has(&there, label) == row.labels.iter().any(|own| own == label)), "{:?} {there}", row.labels);
        row.labels
    };
    // The contents asked for: the headers do not tell the files.
    let contents = || bench.requests().iter().filter(|request| request["method"] == "messages.get" && request["format"] == "full").count();

    arrive(&account, "Ordine con file", json!({"files": file}));
    arrive(&account, "Ordine senza file", json!({}));
    arrive(&account, "Saluti", json!({}));
    assert_eq!(app.sync(&account), 3);
    app.carry_out();
    assert_eq!((labels("Ordine con file"), labels("Ordine senza file"), labels("Saluti")), (vec!["Con file".to_owned()], vec!["Clienti".to_owned()], vec![]));
    assert_eq!(app.row(&account, "Ordine con file").attachments[0].name, "ordine.txt");
    assert_eq!(decisions(&app), [DecisionState::Done; 2], "the rule about files does not hold the one below it");
    assert_eq!(contents(), 3);
    assert_eq!(app.announced().len(), 3);

    // Gmail does not answer when the files are asked for: the look is good, and the next one decides, without new mail.
    bench.fail(&account, "messages.get", json!({"error": "unavailable", "skip": 1, "times": 3}));
    arrive(&account, "Altro ordine", json!({"files": file}));
    assert_eq!(app.sync(&account), 1);
    assert_eq!(decisions(&app), [DecisionState::Done, DecisionState::Done, DecisionState::Waiting]);
    bench.requests();
    assert_eq!(app.sync(&account), 0);
    app.carry_out();
    assert_eq!(labels("Altro ordine"), ["Con file"]);
    assert_eq!((decisions(&app), contents()), (vec![DecisionState::Done; 3], 1));

    assert_eq!(app.sync(&account), 0);
    app.carry_out();
    let requests = bench.requests();
    assert!(count(&requests, "messages.get") == 0 && writes(&requests).is_empty(), "{requests:?}");
    assert!(queue_is_empty(&app));
}

#[test]
fn an_action_of_a_rule_whose_end_nobody_saw_is_settled_without_new_mail() {
    let bench = Bench::new();
    let account = over_api(bench.person("alba", &["modify"]));
    arrive(&account, "Primo", json!({"labels": ["\\Inbox", "Clienti"]}));
    let app = ready(&bench, &account);
    label_when(&app, &account, subject("ordine"), "Clienti");
    arrive(&account, "Ordine partito", json!({}));
    arrive(&account, "Ordine perso", json!({}));
    assert_eq!(app.sync(&account), 2);
    // Qamille closes while Gmail answers: one of the two labels is there.
    app.change(|store| {
        store.undo_actions.clear();
        for decision in &mut store.rule_decisions {
            (decision.state, decision.undo_id) = (DecisionState::Uncertain, None);
        }
    });
    let label = app.account(&account).remote.labels.into_iter().find(|label| label.name == "Clienti").unwrap().id;
    relabel(&account, "Ordine partito", &[&label], &[]);
    bench.requests();

    assert_eq!(app.sync(&account), 0);
    app.carry_out();
    assert_eq!(writes(&bench.requests()), ["messages.modify"], "only the one that is missing");
    assert_eq!(decisions(&app), [DecisionState::Done; 2]);
    for subject in ["Ordine partito", "Ordine perso"] {
        assert!(app.row(&account, subject).labels == ["Clienti"] && has(&there(&account, subject), "Clienti"), "{subject}");
    }
    assert!(queue_is_empty(&app));

    // Stopped by the person while nobody knew: the next look says that it was done.
    app.change(|store| {
        for decision in &mut store.rule_decisions {
            (decision.state, decision.revision, decision.error) = (DecisionState::Cancelled, 0, Some("No answer".into()));
        }
    });
    app.events.take();
    app.sync(&account);
    assert!(app.events.take().contains(&AppEvent::RulesChanged), "the page of the rules reads them again");
    assert_eq!(decisions(&app), [DecisionState::Done; 2]);
    assert!(writes(&bench.requests()).is_empty());
}

#[test]
fn what_gmail_was_doing_for_a_rule_switched_off_since_is_not_asked_again_at_the_next_start() {
    let bench = Bench::new();
    let account = over_api(bench.person("alba", &["modify"]));
    arrive(&account, "Primo", json!({"labels": ["\\Inbox", "Clienti"]}));
    let app = ready(&bench, &account);
    label_when(&app, &account, subject("ordine"), "Clienti");
    arrive(&account, "Ordine", json!({}));
    assert_eq!(app.sync(&account), 1);
    app.change(|store| store.undo_actions.iter_mut().for_each(|row| row.status = UndoStatus::Committing));
    let rule = app.rules.list().unwrap().remove(0).rule;
    app.rules.enable(rule.id, rule.revision, false).unwrap();
    bench.requests();
    app.mail.act_queued(&app.context.read().unwrap().undo_actions).unwrap_err();
    assert!(writes(&bench.requests()).is_empty(), "the queue had it, and had not asked for it yet");
    // Qamille closes there.
    app.undo.recover_interrupted().unwrap();
    bench.requests();

    app.carry_out();
    app.sync(&account);
    app.carry_out();
    assert!(writes(&bench.requests()).is_empty());
    assert_eq!(decisions(&app), [DecisionState::Cancelled]);
    assert!(queue_is_empty(&app));
}

// G11

#[test]
fn what_came_while_the_history_was_forgotten_meets_the_rules_in_silence() {
    const DAY: i64 = 86_400_000;
    let bench = Bench::new();
    let account = over_api(bench.person("alba", &["modify"]));
    arrive(&account, "Primo", json!({"labels": ["\\Inbox", "Clienti"]}));
    let app = ready(&bench, &account);
    label_when(&app, &account, subject("ordine"), "Clienti");
    bench.pass(2 * DAY);
    app.sync(&account);
    drop(app);

    // Received after the rule was written and before the last look: it was already there.
    let before = api::Clock::now(&*bench.clock) - DAY;
    arrive(&account, "Ordine di prima", json!({"at": before}));
    bench.pass(10 * DAY);
    // More than the first list has room for: the inventory finds the others.
    for number in 0..30 {
        arrive(&account, &format!("Ordine {number}"), json!({}));
    }
    google().order(json!({"do": "forgetHistory", "email": account.email}));

    let app = App::new(&bench, &[&account]);
    app.sync(&account);
    assert!(app.rows(&account).len() < 32, "the first list has room for all of them");
    app.finish(&bench, &account);
    app.carry_out();
    let labelled: Vec<String> = app.rows(&account).into_iter().filter(|row| row.subject.starts_with("Ordine") && row.labels == ["Clienti"]).map(|row| row.subject).collect();
    assert!(labelled.len() == 30 && !labelled.contains(&"Ordine di prima".to_owned()), "{labelled:?}");
    assert!(labelled.iter().all(|subject| has(&there(&account, subject), "Clienti")) && !has(&there(&account, "Ordine di prima"), "Clienti"));
    assert_eq!(decisions(&app), [DecisionState::Done; 30]);
    assert!(app.announced().is_empty(), "nobody is told of mail that is days old");
    assert_eq!(app.account(&account).remote.inventory.since, None);

    bench.requests();
    app.sync(&account);
    app.carry_out();
    assert!(writes(&bench.requests()).is_empty(), "each one once");
}

#[test]
fn a_rule_stopped_halfway_asks_for_nothing_more() {
    let bench = Bench::new();
    let account = over_api(bench.person("alba", &["modify"]));
    arrive(&account, "Primo", json!({"labels": ["\\Inbox", "Clienti"]}));
    let app = ready(&bench, &account);
    label_when(&app, &account, subject("ordine"), "Clienti");
    for number in 0..4 {
        arrive(&account, &format!("Ordine {number}"), json!({}));
    }
    assert_eq!(app.sync(&account), 4);
    let rule = app.context.read().unwrap().rules[0].id;

    // The first of the four is at Gmail when the person stops the rule.
    bench.fail(&account, "messages.modify", json!({"hold": true}));
    std::thread::scope(|scope| {
        let queue = scope.spawn(|| app.carry_out());
        until("the first change is at Gmail", || bench.state()["held"] == 1);
        app.rules.stop(rule, 0).unwrap();
        google().order(json!({"do": "release"}));
        queue.join().unwrap();
    });
    assert!(writes(&bench.requests()).is_empty(), "nothing leaves after the first");
    let labelled = (0..4).filter(|number| has(&there(&account, &format!("Ordine {number}")), "Clienti")).count();
    let ended = |state: DecisionState| decisions(&app).into_iter().filter(|one| *one == state).count();
    assert_eq!((labelled, ended(DecisionState::Done), ended(DecisionState::Cancelled)), (1, 1, 3));
    assert!(queue_is_empty(&app));
}

#[test]
fn what_nobody_saw_of_a_rule_that_is_stopped_is_told_by_the_next_look() {
    #[derive(Clone, Copy, Debug, PartialEq)]
    enum When {
        WhileGmailAnswers,
        BeforeTheNextAttempt,
        AfterANewStart,
    }
    for (when, back) in [When::WhileGmailAnswers, When::BeforeTheNextAttempt, When::AfterANewStart].into_iter().flat_map(|when| [(when, false), (when, true)]) {
        let bench = Bench::new();
        let account = over_api(bench.person("alba", &["modify"]));
        arrive(&account, "Primo", json!({"labels": ["\\Inbox", "Clienti"]}));
        let mut app = ready(&bench, &account);
        label_when(&app, &account, subject("ordine"), "Clienti");
        let subjects = ["Ordine 0", "Ordine 1"];
        subjects.iter().for_each(|subject| drop(arrive(&account, subject, json!({}))));
        assert_eq!(app.sync(&account), 2);
        let rule = app.context.read().unwrap().rules[0].id;
        let stop = |app: &App| if back { app.rules.take_back(rule, 0).map(drop) } else { app.rules.stop(rule, 0) }.unwrap();

        // Gmail gives the first label, and neither its answer nor the changes that tell it arrive.
        bench.fail(&account, "messages.modify", json!({"lost": true}));
        bench.fail(&account, "history.list", json!({"error": "unavailable", "hold": true}));
        bench.fail(&account, "history.list", json!({"error": "unavailable", "times": 2}));
        std::thread::scope(|scope| {
            let queue = scope.spawn(|| app.carry_out());
            until("the changes are asked for", || bench.state()["held"] == 1);
            if when == When::WhileGmailAnswers {
                stop(&app);
            }
            google().order(json!({"do": "release"}));
            queue.join().unwrap();
        });
        if when == When::AfterANewStart {
            app.change(|store| {
                store.undo_actions.iter_mut().for_each(|row| row.status = UndoStatus::Committing);
                store.rule_decisions.iter_mut().for_each(|decision| decision.state = DecisionState::Queued);
            });
            drop(app);
            app = App::new(&bench, &[&account]);
        }
        if when != When::WhileGmailAnswers {
            assert_eq!((decisions(&app), app.context.read().unwrap().undo_actions.len()), (vec![DecisionState::Uncertain; 2], 2), "{when:?}");
            stop(&app);
        }
        assert!(queue_is_empty(&app), "{when:?}: a rule that is stopped asks for nothing more");
        let labelled = || subjects.iter().filter(|subject| has(&there(&account, subject), "Clienti")).count();
        assert_eq!(labelled(), 1);
        bench.requests();

        assert_eq!(app.sync(&account), 0);
        app.carry_out();
        let ended = |state: DecisionState| decisions(&app).into_iter().filter(|one| *one == state).count();
        let asked = bench.requests();
        if back {
            assert_eq!((ended(DecisionState::Undone), labelled(), writes(&asked)), (2, 0, vec!["messages.modify"]), "{when:?}");
        } else {
            assert_eq!((ended(DecisionState::Done), ended(DecisionState::Cancelled), labelled(), writes(&asked)), (1, 1, 1, vec![]), "{when:?}");
        }
        assert!(app.context.read().unwrap().rule_decisions.iter().all(|decision| decision.error.is_none()), "{when:?}");
        assert!(queue_is_empty(&app));
    }
}
