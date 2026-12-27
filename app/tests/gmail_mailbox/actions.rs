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
    for row in &chosen {
        app.undo.queue_mail(row.id, "archive".into(), None).unwrap();
    }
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

// G18

#[test]
fn spam_bin_and_back_with_a_rule_that_acts_once() {
    let bench = Bench::new();
    let account = over_api(bench.person("alba", &["modify"]));
    arrive(&account, "Primo", json!({"labels": ["\\Inbox", "Clienti"]}));
    let app = ready(&bench, &account);
    let subject = Condition::Subject { value: "ordine".into() };
    app.rules.save(Rule { id: 0, revision: 0, account_id: account.id, all: true, conditions: vec![subject], action: RuleAction::Label { label: "Clienti".into() }, enabled: true, activated_at: 0, after_id: 0, seen_id: 0 }).unwrap();
    let place = |app: &App| {
        let (row, there) = (app.row(&account, "Ordine"), there(&account, "Ordine"));
        assert!(row.labels == ["Clienti"] && has(&there, "Clienti"), "{:?} {there}", row.labels);
        (row.folder, there["place"].as_str().unwrap().to_owned(), has(&there, "\\Inbox"))
    };
    let decisions = |app: &App| app.context.read().unwrap().rule_decisions.iter().map(|decision| decision.state).collect::<Vec<_>>();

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
