use super::*;
use gmail::over_api;
use qamille::{
    application::{mail::MailQuery, mailbox_compare::{Comparison, compare}},
    domain::{message_rule::{Condition, Rule, RuleAction}, remote_sync::deleted},
    model::{Draft, RemoteLocation},
};
use std::collections::{BTreeMap, HashSet};

/// The largest identity there is: a sign, or a number of JavaScript, would lose it.
const LARGEST: &str = "ffffffffffffffff";

/// A message as the reading over IMAP wrote it.
fn from_imap(account: &Account, uid: u32, subject: &str) -> Email {
    Email {
        account_id: account.id,
        folder: "Inbox".into(),
        uid: Some(uid),
        remote_folder: Some("INBOX".into()),
        remote_uid_validity: Some(7),
        message_id: format!("{uid}@example.invalid"),
        thread_id: format!("{uid}@example.invalid"),
        subject: subject.into(),
        from_name: "Bruno Verdi".into(),
        from_addr: "bruno@example.invalid".into(),
        to: vec![account.email.clone()],
        body: format!("Testo di «{subject}»"),
        date: 1_790_000_000 + i64::from(uid),
        ..Default::default()
    }
}
fn keep(app: &App, rows: Vec<Email>) -> Vec<u64> {
    app.change(|store| {
        let add = |row: Email| {
            let id = store.new_id();
            store.emails.push(Email { id, ..row });
            id
        };
        rows.into_iter().map(add).collect()
    })
}
/// The row without what the provider alone says of it, and without its places in the folders: a mailbox read by identity
/// does not follow them.
fn mine(row: Email) -> Email {
    Email {
        remote_thread: String::new(),
        remote_labels: Vec::new(),
        remote_generation: 0,
        uid: None,
        remote_folder: None,
        remote_uid_validity: None,
        remote_locations: Vec::new(),
        ..row
    }
}

// G07

#[test]
fn an_identity_of_sixty_four_bits_finds_its_row_again_and_loses_nothing_of_it() {
    let bench = Bench::new();
    let (alba, bice) = (bench.person("alba", &["modify"]), bench.person("bice", &["modify"]));
    let mut threads = Vec::new();
    for account in [&alba, &bice] {
        arrive(account, "Domanda", json!({"messageId": "domanda@example.invalid"}));
        let offer = arrive(account, "Offerta", json!({"id": LARGEST, "inReplyTo": "domanda@example.invalid", "labels": ["\\Inbox", "Clienti", "Fatture"], "flags": ["\\Seen"]}));
        assert_eq!(offer["id"], LARGEST);
        assert_ne!(offer["thread"], LARGEST);
        threads.push(offer["thread"].as_str().unwrap().to_owned());
    }

    // The archive as it is today, with what the person and Qamille have added to the message.
    let app = App::new(&bench, &[&alba, &bice]);
    let file = bench.root.join("offerta.pdf");
    std::fs::write(&file, "%PDF-1.4").unwrap();
    let kept = keep(&app, vec![Email {
        remote_global_id: Some(u64::MAX),
        remote_locations: vec![RemoteLocation { folder: "Fatture".into(), uid: 9, uid_validity: Some(7) }],
        read: true,
        labels: vec!["Clienti".into(), "Fatture".into(), "solo qui".into()],
        pinned: true,
        due: Some(1_800_000_000),
        reminder_at: Some(1_800_000_100),
        assigned_to: Some("Alba".into()),
        attachments: vec![Attachment { id: 77, name: "offerta.pdf".into(), size: 8, mime: "application/pdf".into(), path: Some(file.to_str().unwrap().into()), inline_text: None }],
        ..from_imap(&alba, 4, "Offerta")
    }])[0];
    app.change(|store| store.drafts.push(Draft { id: 9001, account_id: alba.id, to: "bruno@example.invalid".into(), subject: "Re: Offerta".into(), ..Default::default() }));
    let before = mine(app.row(&alba, "Offerta"));
    assert_eq!(before.id, kept);

    for start in 0..2 {
        let app = App::new(&bench, &[&alba, &bice]);
        assert_eq!(mine(app.row(&alba, "Offerta")), before, "the archive was opened again");
        for (account, thread) in [&alba, &bice].into_iter().zip(&threads) {
            app.over_api(account);
            app.sync(account);
            app.finish(&bench, account);
            let row = app.row(account, "Offerta");
            assert_eq!((row.remote_global_id, &row.remote_thread, row.folder.as_str()), (Some(u64::MAX), thread, "Inbox"));
            assert_eq!(app.rows(account).len(), 2, "one row each, whatever their labels");
            assert_eq!(app.account(account).remote.generation, start + 1);
            // The second time the whole mailbox is looked at again.
            google().order(json!({"do": "forgetHistory", "email": account.email}));
        }
        assert_eq!(mine(app.row(&alba, "Offerta")), before);
        assert!(file.exists());
        assert_eq!(app.context.read().unwrap().drafts.iter().map(|draft| draft.id).collect::<Vec<_>>(), [9001]);
        assert_ne!(app.row(&bice, "Offerta").id, kept);
    }
    only_lists(&bench.requests());
}

// G08

#[test]
fn a_likeness_is_not_an_identity() {
    let bench = Bench::new();
    let account = bench.person("alba", &["modify"]);
    let at = 1_790_000_012_000_i64;
    let there = arrive(&account, "Preventivo", json!({"messageId": "12@example.invalid", "at": at}));
    let app = App::new(&bench, &[&account]);
    // The same Message-ID, the same day, the same subject and a number that the folder has given twice.
    let kept = keep(&app, vec![from_imap(&account, 12, "Preventivo"), Email { remote_uid_validity: Some(8), body: "Un altro".into(), ..from_imap(&account, 12, "Preventivo") }]);
    let before = app.named(&account, "Preventivo");

    app.over_api(&account);
    app.sync(&account);
    app.finish(&bench, &account);
    let (old, new): (Vec<Email>, Vec<Email>) = app.named(&account, "Preventivo").into_iter().partition(|row| kept.contains(&row.id));
    assert_eq!(old, before, "nobody can say which message they are");
    assert_eq!((new.len(), new[0].remote_global_id), (1, Some(hex(&there["id"]))));
    assert_eq!(app.account(&account).remote.inventory.unverified, 2);
    only_lists(&bench.requests());
    let comparison = compare(&app.context, account.id).unwrap();
    assert_eq!(comparison, Comparison { common: 1, unverified: 2, ..Default::default() });
}

// G09

#[test]
fn the_first_list_opens_long_before_the_whole_mailbox_is_known() {
    let bench = Bench::new();
    let account = over_api(bench.person("alba", &["modify"]));
    bench.archive(&account, 620);
    bench.pass(61_000);
    google().order(json!({"do": "mail", "open": false}));
    // In the batch of the first list one message is not found and one has to be asked for again.
    bench.fail(&account, "messages.get", json!({"error": "missing", "skip": 3}));
    bench.fail(&account, "messages.get", json!({"error": "unavailable", "skip": 5}));

    let app = App::new(&bench, &[&account]);
    assert_eq!(app.sync(&account), 24);
    let first = bench.requests();
    only_lists(&first);
    assert_eq!(["getProfile", "labels.list", "messages.list", "messages.get"].map(|method| count(&first, method)), [1, 1, 1, 26]);
    let page = app.mail.list(MailQuery { folder: "Inbox".into(), account_id: Some(account.id), limit: 50, ..Default::default() }).unwrap();
    assert_eq!((page.items.len(), page.items[0].subject.as_str()), (24, "Messaggio 1"));
    let history = app.account(&account).history;
    assert_eq!((history.total, history.fetched, history.complete), (620, 0, false));
    assert!(app.announced().is_empty(), "nothing of this is new mail");

    // Qamille closes after the first group of the inventory, and goes on from there.
    assert!(app.mail.backfill(account.id).unwrap());
    let known = app.rows(&account).len();
    drop(app);
    let app = App::new(&bench, &[&account]);
    assert_eq!(app.rows(&account).len(), known);
    app.sync(&account);
    app.finish(&bench, &account);

    // Every hundredth message is spam, another is in the bin; the two drafts are in a list of their own.
    let rows = app.rows(&account);
    let ids: HashSet<u64> = rows.iter().map(|row| row.remote_global_id.unwrap()).collect();
    assert_eq!((rows.len(), ids.len()), (618, 618));
    let place = |folder: &str| rows.iter().filter(|row| row.folder == folder).count();
    assert_eq!((place("Spam"), place("Trash")), (7, 7));
    assert!(rows.iter().all(|row| row.remote_only && row.body.is_empty()));
    let history = app.account(&account).history;
    assert_eq!((history.fetched, history.complete), (620, true));
    let requests = bench.requests();
    only_lists(&requests);
    // Each one once, and again the one that was not found.
    assert_eq!(count(&requests, "messages.get"), 620 - 24);
    assert!(app.announced().is_empty());
}

// G10

#[test]
fn what_changes_during_the_inventory_has_the_last_word() {
    let bench = Bench::new();
    let account = over_api(bench.person("alba", &["modify"]));
    bench.archive(&account, 560);
    // As new as an arrival, but already there: the first list has room for all but the first of them.
    for number in 0..26 {
        arrive(&account, &format!("Messaggio recente {number}"), json!({"labels": ["\\Inbox", "Clienti"]}));
    }
    bench.pass(61_000);
    let app = App::new(&bench, &[&account]);
    app.sync(&account);
    let subject = Condition::Subject { value: "messaggio".into() };
    app.rules.save(Rule { id: 0, revision: 0, account_id: account.id, all: true, conditions: vec![subject], action: RuleAction::Label { label: "Clienti".into() }, enabled: true, activated_at: 0, after_id: 0, seen_id: 0 }).unwrap();
    app.events.take();
    bench.requests();

    // The headers of the next messages have left Gmail when two things change there.
    google().order(json!({"do": "limits", "history": 2, "repeated": 1}));
    bench.fail(&account, "messages.get", json!({"hold": true}));
    std::thread::scope(|scope| {
        let late = scope.spawn(|| app.mail.backfill(account.id));
        until("the headers are on their way", || bench.state()["held"] == 1);
        relabel(&account, "Messaggio 1", &[], &["INBOX"]);
        relabel(&account, "Messaggio 2", &["STARRED"], &[]);
        relabel(&account, "Messaggio recente 25", &[], &["UNREAD"]);
        arrive(&account, "Messaggio nuovo", json!({}));
        let before = app.account(&account).remote.cursor;
        let look = scope.spawn(|| app.sync(&account));
        until("the changes are saved", || app.account(&account).remote.cursor != before);
        google().order(json!({"do": "release"}));
        assert_eq!(look.join().unwrap(), 3, "the two that were not here yet, and the new one");
        late.join().unwrap().unwrap();
    });
    let settled = |app: &App| {
        assert_eq!(app.row(&account, "Messaggio 1").folder, "Archive");
        assert!(app.row(&account, "Messaggio 2").starred);
        assert!(app.row(&account, "Messaggio recente 25").read);
        assert_eq!(app.row(&account, "Messaggio nuovo").folder, "Inbox");
    };
    settled(&app);
    assert_eq!(app.announced(), ["Messaggio nuovo"]);

    app.finish(&bench, &account);
    settled(&app);
    let new = app.row(&account, "Messaggio nuovo").id;
    let store = app.context.read().unwrap();
    assert_eq!(store.rule_decisions.iter().map(|decision| decision.email_id).collect::<Vec<_>>(), [new], "only what arrived is new for a rule");
    assert_eq!(app.rows(&account).len(), 560 - 2 + 27);
    assert!(app.announced().is_empty());
}

// G11

#[test]
fn a_gmail_arrival_after_the_first_look_with_a_rule_survives_a_fast_pc_clock() {
    let bench = Bench::new();
    let account = over_api(bench.person("alba", &["modify"]));
    let app = App::new(&bench, &[&account]);
    app.sync(&account);
    let received = api::Clock::now(&*bench.clock) - 3_600_000;
    arrive(&account, "Ordine precedente", json!({"at": received}));
    bench.pass(60_000);
    let subject = Condition::Subject { value: "ordine".into() };
    app.rules.save(Rule { id: 0, revision: 0, account_id: account.id, all: true, conditions: vec![subject], action: RuleAction::Archive, enabled: true, activated_at: 0, after_id: 0, seen_id: 0 }).unwrap();
    app.sync(&account);
    bench.pass(60_000);
    arrive(&account, "Ordine storico", json!({"at": received - 61_i64 * 86_400_000}));
    arrive(&account, "Ordine nuovo", json!({"at": received + 120_000}));
    app.sync(&account);
    app.carry_out();
    assert_eq!(app.row(&account, "Ordine precedente").folder, "Inbox");
    assert_eq!(app.row(&account, "Ordine storico").folder, "Inbox");
    assert_eq!(app.row(&account, "Ordine nuovo").folder, "Archive");
}

#[test]
fn an_interruption_starts_again_from_what_was_saved() {
    let bench = Bench::new();
    let account = over_api(bench.person("alba", &["modify"]));
    for subject in ["Uno", "Due", "Tre"] {
        arrive(&account, subject, json!({}));
    }
    let app = App::new(&bench, &[&account]);
    app.sync(&account);
    app.finish(&bench, &account);
    app.events.take();

    // The second page of the changes does not come: nothing of the first is kept.
    relabel(&account, "Uno", &["STARRED"], &[]);
    relabel(&account, "Due", &[], &["INBOX"]);
    arrive(&account, "Quattro", json!({}));
    google().order(json!({"do": "limits", "history": 2}));
    bench.fail(&account, "history.list", json!({"error": "unavailable", "skip": 1, "times": 3}));
    let before = app.account(&account).remote;
    assert_eq!(app.mail.sync_account(account.id).unwrap().errors.len(), 1);
    assert_eq!(app.account(&account).remote, before);
    assert!(!app.row(&account, "Uno").starred && app.announced().is_empty());

    // The changes are saved and the new message is not: Qamille closes there.
    bench.fail(&account, "messages.get", json!({"error": "unavailable", "times": 3}));
    assert_eq!(app.mail.sync_account(account.id).unwrap().errors.len(), 1);
    let after = app.account(&account).remote;
    assert!(after.cursor != before.cursor && after.waiting.len() == 1, "{after:?}");
    assert_eq!((app.row(&account, "Uno").starred, app.row(&account, "Due").folder.as_str()), (true, "Archive"));
    assert!(app.named(&account, "Quattro").is_empty());
    drop(app);
    let app = App::new(&bench, &[&account]);
    assert_eq!((app.sync(&account), app.sync(&account)), (1, 0));
    assert_eq!(app.row(&account, "Quattro").folder, "Inbox");
    assert!(app.account(&account).remote.waiting.is_empty());

    // From here on arrivals are announced, once.
    arrive(&account, "Cinque", json!({}));
    app.events.take();
    assert_eq!((app.sync(&account), app.sync(&account)), (1, 0));
    assert_eq!(app.announced(), ["Cinque"]);
    only_lists(&bench.requests());
}

#[test]
fn a_history_that_gmail_has_forgotten_is_read_again_without_emptying_the_archive() {
    let bench = Bench::new();
    let account = over_api(bench.person("alba", &["modify"]));
    bench.archive(&account, 620);
    bench.pass(61_000);
    let app = App::new(&bench, &[&account]);
    app.sync(&account);
    app.finish(&bench, &account);
    let before = app.rows(&account);
    let erased = app.row(&account, "Messaggio 300");
    app.change(|store| store.emails.by_id_mut(erased.id).unwrap().pinned = true);

    google().order(json!({"do": "erase", "email": account.email, "subject": "Messaggio 300"}));
    relabel(&account, "Messaggio 301", &["TRASH"], &[]);
    relabel(&account, "Messaggio 1", &["STARRED"], &["INBOX"]);
    google().order(json!({"do": "forgetHistory", "email": account.email}));
    bench.pass(61_000);
    bench.requests();
    app.events.take();
    app.sync(&account);
    let state = app.account(&account);
    assert_eq!((state.remote.generation, state.history.complete), (2, false));
    assert_eq!(app.rows(&account).len(), before.len());
    assert!(!app.row(&account, "Messaggio 300").remote_deleted, "a list that does not name it proves nothing");

    app.finish(&bench, &account);
    let after = app.rows(&account);
    let ids = |rows: &[Email]| rows.iter().map(|row| (row.id, row.remote_global_id)).collect::<Vec<_>>();
    assert_eq!(ids(&after), ids(&before));
    let gone = app.row(&account, "Messaggio 300");
    assert!(gone.remote_deleted && gone.pinned && gone.folder == "Trash");
    assert_eq!(after.iter().filter(|row| row.remote_deleted).count(), 1);
    assert_eq!(app.row(&account, "Messaggio 301").folder, "Trash");
    let first = app.row(&account, "Messaggio 1");
    assert_eq!((first.folder.as_str(), first.starred), ("Archive", true));
    let requests = bench.requests();
    only_lists(&requests);
    // The first list, the two drafts and the one that no list named: the others are recognised by the lists of their labels.
    assert_eq!(count(&requests, "messages.get"), 25 + 2 + 1);
    assert!(app.announced().is_empty());
}

// The comparison before a mailbox changes its way

#[test]
fn a_comparison_explains_every_difference_and_changes_none() {
    let bench = Bench::new();
    let account = bench.person("alba", &["modify"]);
    let there = |subject: &str, how: Value| hex(&arrive(&account, subject, how)["id"]);
    let same = there("Uguale", json!({"flags": ["\\Seen"], "labels": ["\\Inbox", "Clienti"]}));
    let changed = there("Etichetta e lettura", json!({"flags": ["\\Seen"], "labels": ["\\Inbox", "Clienti", "Riservata"]}));
    let archived = there("Archiviata altrove", json!({"labels": []}));
    there("Spam", json!({"place": "spam", "labels": []}));
    there("Bozza", json!({"labels": ["\\Draft"], "flags": ["\\Draft", "\\Seen"]}));
    there("Non ancora scaricata", json!({"labels": []}));

    let app = App::new(&bench, &[&account]);
    let row = |uid: u32, subject: &str, id: u64| Email { remote_global_id: Some(id), ..from_imap(&account, uid, subject) };
    let mut left = row(5, "Eliminata per sempre", 5);
    deleted(&mut left, 0);
    keep(&app, vec![
        Email { read: true, labels: vec!["Clienti".into(), "solo qui".into()], ..row(1, "Uguale", same) },
        Email { labels: vec!["Clienti".into()], ..row(2, "Etichetta e lettura", changed) },
        row(3, "Archiviata altrove", archived),
        row(4, "Solo qui", 4),
        left,
        Email { remote_global_id: None, ..from_imap(&account, 6, "Senza identità") },
    ]);
    let before = serde_json::to_value(app.context.read().unwrap()).unwrap();
    app.events.take();
    bench.requests();
    let expected = Comparison {
        common: 3,
        other_folder: 1,
        other_labels: 1,
        other_read: 1,
        only_there: BTreeMap::from([("draft", 1), ("not_listed_yet", 1), ("spam_or_bin", 1)]),
        only_here: 1,
        unverified: 1,
        ..Default::default()
    };
    assert_eq!(compare(&app.context, account.id).unwrap(), expected);
    assert_eq!(serde_json::to_value(app.context.read().unwrap()).unwrap(), before);
    assert!(app.events.take().is_empty());
    let requests = bench.requests();
    only_lists(&requests);
    assert_eq!(count(&requests, "messages.get"), 0, "no message is read");
}
