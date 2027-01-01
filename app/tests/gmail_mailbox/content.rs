use super::*;
use gmail::over_api;
use qamille::{
    application::{
        compute::codes,
        mail::{ExportFormat, MailQuery, PreloadRequest, PreloadRow},
        mailbox_compare::compare,
        storage::AccountStorageService,
    },
    domain::{indexing::VERSION, storage::{AccountStoragePolicy, StorageLimit}},
};
use sha2::{Digest, Sha256};
use std::collections::HashSet;

/// Two files with the same name, one small enough to come with its message, and a message inside the message.
const FIRST: &str = "%PDF-1.4 acconto di novembre";
const SECOND: &str = "%PDF-1.4 saldo di novembre, con le voci della fornitura e il riepilogo dell'imposta";
const FORWARDED: &str = "From: Carla Neri <carla@example.invalid>\r\nTo: bruno@example.invalid\r\nSubject: Ordine\r\nMessage-ID: <ordine@example.invalid>\r\nMIME-Version: 1.0\r\nContent-Type: text/plain; charset=utf-8\r\n\r\nL'ordine della fornitura.";

/// What was asked to Gmail since the last time, all of it only read.
fn asked(bench: &Bench) -> Vec<String> {
    let name = |request: &Value| {
        assert_eq!(request["write"], false, "{request}");
        format!("{} {}", request["method"].as_str().unwrap(), request["format"].as_str().unwrap()).trim().to_owned()
    };
    bench.requests().iter().map(name).collect()
}
/// The text, every file with its own bytes and the export of the message.
fn whole(app: &App, account: &Account, id: u64) {
    let read = app.mail.read(id).unwrap();
    assert_eq!(read.body.trim(), "In allegato le due fatture.");
    let files: Vec<(&str, u64)> = read.attachments.iter().map(|file| (file.name.as_str(), file.size)).collect();
    assert_eq!(files, [("fattura.pdf", FIRST.len() as u64), ("fattura.pdf", SECOND.len() as u64), ("ordine.eml", FORWARDED.len() as u64)]);
    for (file, bytes) in read.attachments.iter().zip([FIRST, SECOND, FORWARDED]) {
        assert_eq!(String::from_utf8(app.mail.attachment_document(id, file.id).unwrap().bytes).unwrap(), bytes);
    }
    let there = &google().order(json!({"do": "messages", "email": account.email, "subject": "Fatture"}))["messages"][0];
    let export = app.mail.export(&[id], ExportFormat::Eml).unwrap();
    assert_eq!(format!("{:x}", Sha256::digest(&export.bytes)), there["sha256"].as_str().unwrap(), "the very bytes Gmail has");
    assert!(there["flags"].as_array().unwrap().is_empty(), "nobody has read it yet");
}

// G13

#[test]
fn a_notification_reads_the_code_from_the_html_preview_once_and_leaves_mail_unread() {
    let bench = Bench::new();
    let account = over_api(bench.person("alba", &["modify"]));
    arrive(&account, "Precedente", json!({"body": "Già presente al primo avvio."}));
    let app = App::new(&bench, &[&account]);
    app.sync(&account);
    app.finish(&bench, &account);
    assert!(app.announced().is_empty());
    bench.pass(1_000);
    bench.requests();

    // Gmail supplies an empty plain alternative, the page and a separate attachment.
    let mail = qamille::domain::message::Message::parse(include_bytes!("../messages/two-factor.eml")).unwrap();
    let subject = mail.subject().unwrap();
    arrive(&account, subject, json!({
        "html": mail.html().unwrap(),
        "files": [{"name": "note.txt", "type": "text/plain", "bytes": "OTP: 921483"}],
    }));
    app.sync(&account);
    assert_eq!(app.announced(), [subject]);
    only_lists(&bench.requests());
    let header = app.row(&account, subject);
    assert!(header.remote_only && header.body.is_empty() && !header.read);
    assert_eq!(app.mail.verification_code(&header).as_deref(), Some("QWXJTRNBZY"));
    assert_eq!(asked(&bench), ["messages.get full"]);

    let stored = app.row(&account, subject);
    assert!(stored.remote_only && stored.body.is_empty() && !stored.read);
    assert!(there(&account, subject)["flags"].as_array().unwrap().is_empty());
    let opened = app.mail.read(header.id).unwrap();
    assert!(opened.body.contains("QWXJTRNBZY"));
    assert_eq!(app.mail.verification_code(&opened).as_deref(), Some("QWXJTRNBZY"));
    assert!(asked(&bench).is_empty(), "opening the notification reuses the preview");
}

#[test]
fn a_notification_checks_a_subject_code_against_the_body_and_skips_forwarded_mail() {
    let bench = Bench::new();
    let account = over_api(bench.person("alba", &["modify"]));
    let app = App::new(&bench, &[&account]);
    let (conflict, forwarded) = ("OTP: 012345", "Fwd: OTP: QWXJTRNBZY");
    for subject in [conflict, forwarded] {
        arrive(&account, subject, json!({"body": "Your 2FA code is: QWXJTRNBZY"}));
    }
    app.sync(&account);
    bench.requests();
    assert_eq!(app.mail.verification_code(&app.row(&account, forwarded)), None);
    assert!(asked(&bench).is_empty(), "a forward needs no preview");
    assert_eq!(app.mail.verification_code(&app.row(&account, conflict)), None);
    assert_eq!(asked(&bench), ["messages.get full"]);
}

#[test]
fn one_reading_serves_the_index_the_text_the_files_and_the_export() {
    let bench = Bench::new();
    let account = over_api(bench.person("alba", &["modify"]));
    google().order(json!({"do": "limits", "included": 40}));
    let pdf = |bytes: &str| json!({"name": "fattura.pdf", "type": "application/pdf", "bytes": bytes});
    arrive(&account, "Fatture", json!({"body": "In allegato le due fatture.", "files": [pdf(FIRST), pdf(SECOND), {"name": "ordine.eml", "type": "message/rfc822", "bytes": FORWARDED}]}));
    let app = App::new(&bench, &[&account]);
    app.sync(&account);
    app.finish(&bench, &account);
    let id = app.row(&account, "Fatture").id;
    bench.requests();

    app.index(&bench);
    assert_eq!(asked(&bench), ["messages.get raw"]);
    whole(&app, &account, id);
    assert!(asked(&bench).is_empty(), "the index has just read it");

    // Qamille starts again, and the message is opened twice at once.
    drop(app);
    let app = App::new(&bench, &[&account]);
    std::thread::scope(|scope| {
        for _ in 0..2 {
            scope.spawn(|| app.mail.read(id).unwrap());
        }
    });
    assert_eq!(asked(&bench), ["messages.get full"]);
    whole(&app, &account, id);
    assert_eq!(asked(&bench), ["messages.attachments.get", "messages.attachments.get", "messages.get raw"], "the first file came with the message");
    whole(&app, &account, id);
    assert!(asked(&bench).is_empty());
}

/// The copy among the Sent keeps a file of 0 bytes, and Gmail gives nothing to ask for it by.
#[test]
fn an_empty_file_is_read_as_it_is() {
    let bench = Bench::new();
    let account = over_api(bench.person("alba", &["modify"]));
    let file = json!({"name": "vuoto.pdf", "type": "application/pdf", "bytes": ""});
    arrive(&account, "Vuoto", json!({"labels": ["\\Sent"], "flags": ["\\Seen"], "from": account.email, "to": "bruno@example.invalid", "files": [file]}));
    let app = App::new(&bench, &[&account]);
    app.sync(&account);
    // The first look lists the inbox alone: what was sent comes with the rest of the mailbox.
    app.finish(&bench, &account);
    let id = app.row(&account, "Vuoto").id;
    let file = app.mail.read(id).unwrap().attachments.remove(0);
    assert_eq!((file.name.as_str(), file.size), ("vuoto.pdf", 0));
    assert!(app.mail.attached_document(id, file.id, &[]).unwrap().bytes.is_empty());
}

#[test]
fn who_opens_a_message_does_not_wait_for_the_index() {
    let bench = Bench::new();
    let account = over_api(bench.person("alba", &["modify"]));
    arrive(&account, "Urgente", json!({"body": "Serve oggi."}));
    let app = App::new(&bench, &[&account]);
    app.sync(&account);
    app.finish(&bench, &account);
    let id = app.row(&account, "Urgente").id;
    bench.fail(&account, "messages.get", json!({"hold": true}));
    std::thread::scope(|scope| {
        let index = scope.spawn(|| app.indexer.step());
        until("the index waits for its message", || bench.state()["held"] == 1);
        assert_eq!(app.mail.read(id).unwrap().body.trim(), "Serve oggi.");
        assert_eq!(asked(&bench), ["messages.get full"]);
        google().order(json!({"do": "release"}));
        assert!(index.join().unwrap().unwrap());
    });
    assert_eq!(app.row(&account, "Urgente").search_index.version, VERSION);
}

#[test]
fn many_pictures_cost_as_much_as_the_message() {
    let bench = Bench::new();
    let account = over_api(bench.person("alba", &["modify"]));
    let names = ["uno", "due", "tre", "quattro"];
    let pictures: Vec<Value> = names.iter().map(|name| json!({"id": name, "name": format!("{name}.gif"), "type": "image/gif", "bytes": format!("GIF89a {name}")})).collect();
    let html: String = names.iter().map(|name| format!("<img src=\"cid:{name}\">")).collect();
    arrive(&account, "Con le immagini", json!({"html": html, "pictures": pictures}));
    let cids = names.map(str::to_owned);
    let mut seen = Vec::new();
    // One alone, and all of them: from the pieces, then from the original.
    for (wanted, cost) in [(&cids[..1], "messages.attachments.get"), (&cids[..], "messages.get raw")] {
        let app = App::new(&bench, &[&account]);
        app.sync(&account);
        app.finish(&bench, &account);
        let id = app.row(&account, "Con le immagini").id;
        bench.requests();
        let found = app.mail.pictures(id, None, wanted).unwrap();
        assert_eq!(asked(&bench), ["messages.get full", cost]);
        assert_eq!(found.iter().map(|picture| &picture.cid).collect::<Vec<_>>(), wanted.iter().collect::<Vec<_>>());
        assert!(found.iter().all(|picture| picture.src.as_ref().is_some_and(|src| src.starts_with("data:image/gif;base64,"))));
        assert_eq!(found.iter().map(|picture| &picture.src).collect::<HashSet<_>>().len(), wanted.len(), "each has its own");
        seen.push(found[0].src.clone());
    }
    assert_eq!(seen[0], seen[1]);
}

#[test]
fn a_whole_conversation_comes_with_one_request() {
    let bench = Bench::new();
    let account = over_api(bench.person("alba", &["modify"]));
    arrive(&account, "Domanda", json!({"messageId": "domanda@example.invalid", "labels": [], "body": "Quanto costa?"}));
    arrive(&account, "Re: Domanda", json!({"inReplyTo": "domanda@example.invalid", "body": "Cento euro."}));
    arrive(&account, "Altro", json!({"body": "Un altro discorso."}));
    let app = App::new(&bench, &[&account]);
    app.sync(&account);
    assert!(app.named(&account, "Domanda").is_empty(), "the older mail is not here yet");
    bench.requests();
    let read = app.mail.thread(app.row(&account, "Re: Domanda").id).unwrap();
    assert_eq!(read.iter().map(|email| (email.subject.as_str(), email.body.trim())).collect::<Vec<_>>(), [("Domanda", "Quanto costa?"), ("Re: Domanda", "Cento euro.")]);
    assert_eq!(asked(&bench), ["threads.get full"]);
}

// G14

#[test]
fn a_label_costs_no_download_and_no_vector() {
    let bench = Bench::new();
    let account = over_api(bench.person("alba", &["modify"]));
    arrive(&account, "Contratto", json!({"body": "La clausola di recesso vale trenta giorni."}));
    arrive(&account, "Libreria", json!({"body": "Il preventivo del falegname arriva domani."}));
    let app = App::new(&bench, &[&account]);
    app.sync(&account);
    app.finish(&bench, &account);
    app.index(&bench);
    let index = |app: &App| ["Contratto", "Libreria"].map(|subject| {
        let index = app.row(&account, subject).search_index;
        (index.version, index.content_hash, index.semantic_pending)
    });
    let (before, vectors) = (index(&app), app.compute.inferences());
    assert!(before.iter().all(|one| one.0 == VERSION && !one.2) && vectors.documents >= 2, "{before:?} {vectors:?}");
    bench.requests();

    let label = google().order(json!({"do": "label", "email": account.email, "name": "Clienti"}));
    relabel(&account, "Contratto", &["STARRED", label["id"].as_str().unwrap()], &["UNREAD", "INBOX"]);
    app.sync(&account);
    app.index(&bench);
    let row = app.row(&account, "Contratto");
    assert_eq!((row.folder.as_str(), row.read, row.starred, &row.labels[..]), ("Archive", true, true, &["Clienti".to_owned()][..]));
    assert_eq!((index(&app), app.compute.inferences()), (before.clone(), vectors));
    only_lists(&bench.requests());

    // Without a server that embeds, the words are still found, and nothing is asked to Gmail.
    drop(app);
    let app = App::new(&bench, &[&account]);
    *app.compute.fail.lock().unwrap() = Some((codes::NOT_CONNECTED, "Not connected".into()));
    let found = |app: &App| {
        let page = app.mail.list(MailQuery { folder: "Archive".into(), search: "recesso".into(), limit: 10, ..Default::default() }).unwrap();
        page.items.iter().map(|item| item.id).collect::<Vec<_>>()
    };
    assert_eq!(found(&app), [row.id]);
    assert!(asked(&bench).is_empty());

    // Only the message whose content is no longer the one that was indexed is read again.
    *app.compute.fail.lock().unwrap() = None;
    let changed = app.row(&account, "Libreria").id;
    app.change(|store| store.emails.by_id_mut(changed).unwrap().remote_content_hash = "another".into());
    app.index(&bench);
    assert_eq!(asked(&bench), ["messages.get raw"]);
    assert_eq!(index(&app), before);
    assert_eq!(found(&app), [row.id]);
}

/// Gmail lists a message without its files: in the acceptance run of 29 December 2026 they were known 38 seconds after it.
#[test]
fn a_search_by_file_says_that_some_files_are_not_read_yet() {
    let bench = Bench::new();
    let account = over_api(bench.person("alba", &["modify"]));
    arrive(&account, "Listino", json!({"body": "I prezzi.", "files": [{"name": "listino.csv", "type": "text/csv", "bytes": "vite;10"}]}));
    arrive(&account, "Saluti", json!({"body": "A presto."}));
    let app = App::new(&bench, &[&account]);
    app.sync(&account);
    app.finish(&bench, &account);
    let find = |search: &str| {
        let page = app.mail.list(MailQuery { folder: "Inbox".into(), search: search.into(), limit: 10, ..Default::default() }).unwrap();
        let info = page.search.unwrap();
        (page.items.into_iter().map(|item| item.subject).collect::<Vec<_>>(), info.coverage, info.notice)
    };
    for search in ["type:csv", "filename:listino", "has:attachment", "-has:attachment"] {
        assert_eq!(find(search), (vec![], "partial".to_owned(), Some("Attachments not read yet in 2 messages.".to_owned())), "{search}");
    }

    // Gmail knows them, and its answer covers the search that asked.
    for (search, subject) in [("has:attachment", "Listino"), ("-has:attachment", "Saluti")] {
        assert!(app.mail.search_remote(search, None, None).unwrap().errors.is_empty());
        let (found, coverage, _) = find(search);
        assert_eq!((found, coverage.as_str()), (vec![subject.to_owned()], "complete"), "{search}");
    }

    app.index(&bench);
    let read = [("type:csv", "Listino"), ("filename:listino", "Listino"), ("-type:csv", "Saluti")];
    for (search, subject) in read {
        assert_eq!(find(search), (vec![subject.to_owned()], "complete".to_owned(), None), "{search}");
    }
    // As the versions that never cleared the mark left it.
    let id = app.row(&account, "Saluti").id;
    app.change(|store| store.emails.by_id_mut(id).unwrap().attachments_unknown = true);
    for (search, subject) in read {
        assert_eq!(find(search), (vec![subject.to_owned()], "complete".to_owned(), None), "{search}");
    }
}

// G15

#[test]
fn a_spent_quota_stops_one_mailbox_says_why_and_repeats_nothing() {
    let bench = Bench::new();
    let (alba, bice) = (over_api(bench.person("alba", &["modify"])), over_api(bench.person("bice", &["modify"])));
    for number in 0..60 {
        arrive(&alba, &format!("Nota {number}"), json!({}));
    }
    arrive(&bice, "Una sola", json!({}));
    let app = App::new(&bench, &[&alba, &bice]);
    for account in [&alba, &bice] {
        app.sync(account);
        app.finish(&bench, account);
    }
    bench.pass(61_000);
    bench.requests();
    app.events.take();
    let of = |requests: &[Value], account: &Account| requests.iter().filter(|request| request["email"] == account.email.as_str()).count();
    let done = |app: &App| app.rows(&alba).iter().filter(|row| row.search_index.version == VERSION).count();

    // Half of the minute is for the index; the other half, and the other mailbox, do not notice.
    while app.indexer.step().unwrap() {}
    let requests = bench.requests();
    assert_eq!((of(&requests, &alba), of(&requests, &bice), done(&app)), (50, 1, 50));
    let progress = app.account(&alba).search_index;
    assert_eq!(progress.state, STATE_PROVIDER_PAUSED);
    assert!(progress.notice.as_ref().is_some_and(|notice| notice.starts_with("Gmail limits the requests for this mailbox.")), "{progress:?}");
    assert_ne!(app.account(&bice).search_index.state, STATE_PROVIDER_PAUSED);
    let waits = |app: &App| {
        let wait = |event| if let AppEvent::IndexWaiting { account_id, waiting, provider } = event { Some((account_id, waiting, provider)) } else { None };
        let mut waits: Vec<_> = app.events.take().into_iter().filter_map(wait).collect();
        waits.dedup();
        waits
    };
    assert_eq!(waits(&app), [(alba.id, true, true)]);
    assert!(app.rows(&alba).iter().all(|row| row.search_index.attempts == 0));
    let left = app.rows(&alba).into_iter().find(|row| row.search_index.version != VERSION).unwrap();
    assert!(app.mail.read(left.id).is_ok(), "who opens a message has the other half");
    bench.requests();

    app.index(&bench);
    assert_eq!((of(&bench.requests(), &alba), done(&app)), (10, 60));
    assert_eq!(waits(&app), [(alba.id, false, false)]);

    // Google itself asks to wait: neither the index nor the opening insists, and neither goes over IMAP.
    arrive(&alba, "Dopo", json!({}));
    app.sync(&alba);
    bench.requests();
    bench.fail(&alba, "messages.get", json!({"error": "tooMany", "retryAfter": 600}));
    while app.indexer.step().unwrap() {}
    assert!(app.account(&alba).search_index.notice.is_some_and(|notice| notice.ends_with("in 10 min.")));
    let new = app.row(&alba, "Dopo").id;
    assert_eq!(app.mail.read(new).unwrap_err().code, "gmail_api_paused");
    let state = bench.state();
    assert_eq!(state["requests"].as_array().unwrap().len(), 1);
    assert!(state["imap"].as_array().unwrap().is_empty());
    bench.pass(601_000);
    app.index(&bench);
    assert_eq!(done(&app), 61);

    // The compute server is another cause, with another name: the words are here all the same.
    arrive(&alba, "Senza server", json!({}));
    app.sync(&alba);
    *app.compute.fail.lock().unwrap() = Some((codes::NOT_CONNECTED, "Not connected".into()));
    app.index(&bench);
    assert_eq!((done(&app), app.account(&alba).search_index.state.as_str()), (62, "needs_server"));
}

/// In the acceptance run of 29 December 2026 the first indexing of a large mailbox had spent the bytes of the day, and what came
/// after could not be searched by its text or its files until the next one.
#[test]
fn the_history_leaves_a_part_of_the_day_to_the_mail_that_comes_after() {
    let bench = Bench::new();
    let account = over_api(bench.person("alba", &["modify"]));
    arrive(&account, "Della settimana scorsa", json!({"at": api::Clock::now(&*bench.clock) - 7 * 86_400_000}));
    let app = App::new(&bench, &[&account]);
    app.sync(&account);
    app.finish(&bench, &account);
    let ledger = rusqlite::Connection::open(bench.root.join("gmail-api.sqlite3")).unwrap();
    let spent = |bytes: i64| assert!(ledger.execute("UPDATE downloads SET bytes = ?1 / (SELECT COUNT(*) FROM downloads) + 1", [bytes]).unwrap() > 0);
    let read = || {
        while app.indexer.step().unwrap() {}
        let mut read: Vec<_> = app.rows(&account).into_iter().filter(|row| row.search_index.version == VERSION).map(|row| row.subject).collect();
        read.sort();
        read
    };

    spent(1_800_000_000);
    arrive(&account, "Appena arrivato", json!({}));
    app.sync(&account);
    assert_eq!(read(), ["Appena arrivato"]);
    assert_eq!(app.account(&account).search_index.state, STATE_PROVIDER_PAUSED);

    // That part ends too.
    spent(2_000_000_000);
    arrive(&account, "Arrivato dopo", json!({}));
    app.sync(&account);
    bench.pass(61_000);
    assert_eq!(read(), ["Appena arrivato"]);

    // The next day.
    ledger.execute("DELETE FROM downloads", []).unwrap();
    bench.pass(61_000);
    assert_eq!(read(), ["Appena arrivato", "Arrivato dopo", "Della settimana scorsa"]);
}

/// The space on this computer is another cause: Gmail is not asked in vain, and the older mail goes on when there is room.
#[test]
fn a_full_computer_stops_the_older_mail_and_not_the_new() {
    let bench = Bench::new();
    let account = over_api(bench.person("alba", &["modify"]));
    bench.archive(&account, 400);
    bench.pass(61_000);
    let app = App::new(&bench, &[&account]);
    app.sync(&account);
    let first = app.rows(&account).len();
    let storage = AccountStorageService::new(app.context.clone());
    let used = storage.get(account.id).unwrap().used_bytes;
    storage.update(account.id, AccountStoragePolicy { limit: StorageLimit::Limited { max_bytes: used * 3 / 2 }, ..Default::default() }, false).unwrap();

    while app.mail.backfill(account.id).unwrap() {}
    let own = app.account(&account);
    assert!(own.history.stopped_for_space.is_some() && own.history.last_error.is_some() && !own.remote.inventory.complete, "{:?}", own.history);
    assert_eq!(app.rows(&account).len(), first);
    bench.requests();
    arrive(&account, "Nuova", json!({}));
    assert_eq!(app.sync(&account), 1);
    while app.mail.backfill(account.id).unwrap() {}
    assert_eq!(count(&bench.requests(), "messages.list"), 0, "nothing would find a place");

    storage.update(account.id, AccountStoragePolicy::default(), false).unwrap();
    app.finish(&bench, &account);
    let compared = compare(&app.context, account.id).unwrap();
    assert_eq!((compared.common as usize, compared.only_there.into_keys().collect::<Vec<_>>()), (app.rows(&account).len(), vec!["draft"]));
}

#[test]
fn a_search_that_stops_halfway_keeps_what_came_and_goes_on_from_there() {
    let bench = Bench::new();
    let account = over_api(bench.person("alba", &["modify"]));
    bench.archive(&account, 120);
    bench.pass(61_000);
    let app = App::new(&bench, &[&account]);
    app.sync(&account);
    let known = app.rows(&account).len();
    app.events.take();
    bench.requests();

    bench.fail(&account, "messages.get", json!({"error": "tooMany", "retryAfter": 600, "skip": 30}));
    let first = app.mail.search_remote("messaggio", None, None).unwrap();
    assert!(first.errors.len() == 1 && first.errors[0].contains("Gmail limits"), "{:?}", first.errors);
    assert!(first.next.is_some() && first.added >= 25 && first.ids.len() < 50, "{} {}", first.added, first.ids.len());

    bench.pass(601_000);
    let (mut added, mut next, mut ids) = (first.added, first.next, first.ids);
    while next.is_some() {
        let page = app.mail.search_remote("messaggio", None, next).unwrap();
        assert!(page.errors.is_empty(), "{:?}", page.errors);
        (added, next, ids) = (added + page.added, page.next, page.ids);
    }
    // Two messages in the spam, two in the bin and a draft are not among them.
    let distinct: HashSet<u64> = ids.iter().copied().collect();
    assert_eq!((ids.len(), distinct.len()), (115, 115));
    assert_eq!(app.rows(&account).len(), known + added);
    let requests = bench.requests();
    only_lists(&requests);
    let (asked_for, spare) = (count(&requests, "messages.get"), 3);
    assert!(asked_for <= added + spare, "{asked_for} for {added}: only the refused one, and the draft that is no row, are asked again with their page");
    assert!(app.announced().is_empty(), "what a search finds is not new mail");

    // The rows beside the open one are prepared from this computer alone.
    let page = app.mail.list(MailQuery { folder: "Inbox".into(), limit: 2, ..Default::default() }).unwrap();
    let rows = page.items.into_iter().map(|row| PreloadRow { account_id: row.account_id, id: row.id, revision: row.revision, members_revision: row.members_revision }).collect();
    app.mail.preload(PreloadRequest { generation: 1, view: "messages".into(), rows });
    until("the neighbours are left out", || app.mail.preload_stats().skipped == 2);
    assert!(asked(&bench).is_empty());
}

#[test]
fn a_downloaded_message_opens_as_it_was_written_without_its_server() {
    let bench = Bench::new();
    let mut account = over_api(bench.person("alba", &["modify"]));
    account.storage_policy.keep_all_offline = true;
    let html = "<p>Il listino di <b>gennaio</b>.</p><img src=\"cid:logo\">";
    arrive(&account, "Listino", json!({
        "html": html,
        "body": "Il listino di gennaio.",
        "pictures": [{"id": "logo", "name": "logo.gif", "type": "image/gif", "bytes": "GIF89a il logo"}],
        "files": [{"name": "prezzi.txt", "type": "text/plain", "bytes": "Dieci euro"}],
    }));
    arrive(&account, "Nota", json!({"body": "Solo testo."}));
    let app = App::new(&bench, &[&account]);
    app.sync(&account);
    app.finish(&bench, &account);
    while app.mail.backfill(account.id).unwrap() {}
    let id = app.row(&account, "Listino").id;
    drop(app);

    let app = App::new(&bench, &[&account]);
    let opens = || {
        bench.requests();
        let read = app.mail.read(id).unwrap();
        assert_eq!((read.body_html.as_str(), read.attachments.len()), (html, 2));
        let picture = app.mail.pictures(id, None, &["logo".into()]).unwrap().remove(0);
        assert_eq!(picture.src.unwrap(), "data:image/gif;base64,R0lGODlhIGlsIGxvZ28=");
        assert_eq!(app.mail.selection(&[id]).unwrap()[0].body_html, html, "what is printed");
        assert_eq!(asked(&bench), [""; 0], "Gmail was asked for nothing");
    };
    opens();
    assert_eq!(app.row(&account, "Nota").page.unwrap().path, None, "a message without HTML has nothing more to keep");

    // One downloaded before the pages were kept, when a file could have another name.
    let old = bench.root.join("attachments").join("gmail-prezzi");
    std::fs::write(&old, "Dieci euro").unwrap();
    app.change(|store| {
        let row = store.email_mut(id).unwrap();
        row.page = None;
        row.attachments[1].path = Some(old.to_string_lossy().into_owned());
        store.accounts.iter_mut().find(|own| own.id == account.id).unwrap().offline_sync_complete = false;
    });
    while app.mail.backfill(account.id).unwrap() {}
    assert_eq!(asked(&bench), ["messages.get raw"], "that one alone");
    assert!(app.account(&account).offline_sync_complete);
    app.context.cleanup_mail_cache().unwrap();
    assert!(!old.exists(), "no message names it any more");
    opens();
}

#[test]
fn the_offline_copy_goes_on_from_the_message_it_stopped_at() {
    let bench = Bench::new();
    let mut account = over_api(bench.person("alba", &["modify"]));
    account.storage_policy.keep_all_offline = true;
    for number in 0..14 {
        arrive(&account, &format!("Verbale {number}"), json!({"body": format!("Testo {number}."), "files": [{"name": "verbale.txt", "type": "text/plain", "bytes": format!("Verbale numero {number}")}]}));
    }
    let app = App::new(&bench, &[&account]);
    app.sync(&account);
    app.finish(&bench, &account);
    bench.requests();
    assert!(app.mail.backfill(account.id).unwrap());
    let here = |app: &App| app.rows(&account).iter().filter(|row| !row.remote_only).count();
    let some = here(&app);
    assert!((1..14).contains(&some), "{some}");
    drop(app);

    let app = App::new(&bench, &[&account]);
    while app.mail.backfill(account.id).unwrap() {}
    assert_eq!(asked(&bench), vec!["messages.get raw"; 14], "each one once");
    assert!(app.account(&account).offline_sync_complete);
    for number in 0..14 {
        let row = app.row(&account, &format!("Verbale {number}"));
        assert_eq!((row.remote_only, row.body.trim()), (false, format!("Testo {number}.").as_str()));
        assert_eq!(std::fs::read_to_string(row.attachments[0].path.as_ref().unwrap()).unwrap(), format!("Verbale numero {number}"));
    }
    relabel(&account, "Verbale 3", &["STARRED"], &["INBOX"]);
    app.sync(&account);
    while app.mail.backfill(account.id).unwrap() {}
    let row = app.row(&account, "Verbale 3");
    assert!(row.starred && row.folder == "Archive" && !row.remote_only && row.attachments[0].path.is_some());
    only_lists(&bench.requests());
}
