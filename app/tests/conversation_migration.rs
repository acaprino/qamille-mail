//! The first building of the conversations on the archive of an earlier Qamille (C9): it stops and
//! goes on, other processes write meanwhile, and nothing else of the archive changes. No test here
//! has a server, a network or a model to ask.
use qamille::{
    application::{indexing_ports::IndexContent, ports::*},
    domain::{conversation::View, listing::{self, List, Range}, search::ParsedQuery},
    infrastructure::{
        fake_compute::{FakeCompute, Inferences},
        gateways::LocalSearch,
        meeting_repository::WorkspaceUiLock,
        sqlite_store::SqliteStoreRepository,
        store_migration,
    },
    model::*,
};
use rusqlite::{Connection, types::Value};
use std::{
    collections::BTreeMap,
    io::{BufRead, BufReader, Write},
    path::Path,
    sync::{Arc, Barrier, atomic::{AtomicBool, Ordering}},
    time::{Duration, Instant},
};

#[path = "support/conversation_sample.rs"]
mod sample;
#[path = "support/saved_conversations.rs"]
mod saved_conversations;
use sample::{CERTIFIED, NOW, WORK, id, mail};
use saved_conversations::*;

/// The sample in a database of the version before the conversations.
fn archive() -> Scratch {
    let scratch = Scratch::new();
    save(&SqliteStoreRepository::open(scratch.db()).unwrap(), &sample::store());
    as_version_nine(&scratch.db());
    scratch
}

fn change(repository: &dyn StoreRepository, mut change: impl FnMut(&mut Store)) {
    repository
        .transaction(&mut |store| {
            change(store);
            Ok(())
        })
        .unwrap();
}

/// Every row of every table that existed before the conversations, but the version itself.
fn rows_of_the_mail(db: &Path) -> BTreeMap<String, Vec<Vec<Value>>> {
    const NEW: [&str; 7] = [
        "conversations", "conversation_state", "conversation_members", "conversation_keys", "conversation_rows", "index_jobs",
        "message_glances",
    ];
    let raw = Connection::open(db).unwrap();
    let mut statement = raw.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'").unwrap();
    let tables: Vec<String> = statement.query_map([], |row| row.get(0)).unwrap().map(Result::unwrap).collect();
    tables
        .into_iter()
        .filter(|table| !NEW.contains(&table.as_str()))
        .map(|table| {
            let mut statement = raw.prepare(&format!("SELECT * FROM {table}")).unwrap();
            let columns = statement.column_count();
            let mut rows: Vec<Vec<Value>> = statement
                .query_map([], |row| (0..columns).map(|at| row.get(at)).collect())
                .unwrap()
                .map(Result::unwrap)
                .filter(|row: &Vec<Value>| !["schema_version", "message_glances"].iter().any(|name| row[0] == Value::Text((*name).into())))
                .collect();
            rows.sort_by_key(|row| format!("{row:?}"));
            (table, rows)
        })
        .collect()
}

/// The bytes of every file under `root` but those of the database and the locks.
fn files(root: &Path) -> BTreeMap<String, Vec<u8>> {
    let mut found = BTreeMap::new();
    let mut folders = vec![root.to_path_buf()];
    while let Some(folder) = folders.pop() {
        for entry in std::fs::read_dir(folder).unwrap() {
            let path = entry.unwrap().path();
            let name = path.strip_prefix(root).unwrap().to_string_lossy().replace('\\', "/");
            if path.is_dir() {
                folders.push(path);
            } else if !name.starts_with("store.sqlite") && !name.ends_with(".lock") {
                found.insert(name, std::fs::read(path).unwrap());
            }
        }
    }
    found
}

fn json(store: &Store) -> serde_json::Value {
    serde_json::to_value(store).unwrap()
}

/// The window's start on `root`: it may bring the database to the shape of this version.
fn start(root: &Path) -> store_migration::OpenedStore {
    let ui = WorkspaceUiLock::acquire(root).unwrap();
    store_migration::open_workspace(root, Some(&ui)).unwrap()
}

/// The only test that sets `QAMILLE_DATA`, which is of the whole process: the vectors are files there.
#[test]
fn c9_an_archive_gets_its_conversations_and_keeps_everything_else() {
    let scratch = Scratch::new();
    let root = scratch.0.clone();
    unsafe { std::env::set_var("QAMILLE_DATA", &root) };

    // An archive in use: mail, files, drafts, tasks, reminders, a meeting, and vectors of some messages.
    let mut store = sample::store();
    let file = root.join("attachments").join("9001-contratto.pdf");
    std::fs::create_dir_all(file.parent().unwrap()).unwrap();
    std::fs::write(&file, b"%PDF-1.7 contratto").unwrap();
    let with_file = store.email_mut(id::DISCOUNT).unwrap();
    with_file.attachments = vec![Attachment {
        id: 9_001,
        name: "contratto.pdf".into(),
        size: 18,
        mime: "application/pdf".into(),
        path: Some(file.to_string_lossy().into_owned()),
        inline_text: None,
    }];
    // One whose text is no longer on this computer: only its vectors are.
    let evicted = store.email_mut(id::RETURNED).unwrap();
    (evicted.body, evicted.remote_only, evicted.storage_evicted) = (String::new(), true, true);
    save(start(&root).repository.as_ref(), &store);
    let compute = Arc::new(FakeCompute::default());
    let search = LocalSearch::new(compute.clone());
    let embedded = [id::QUOTE, id::AGREEMENT, id::START, id::PEC_ANSWER];
    for id in embedded {
        let content = IndexContent { email: store.email(id).unwrap().clone(), media: vec![], warnings: vec![] };
        assert!(search.index_document(&store, &content, &AtomicBool::new(false)).unwrap().indexed);
    }
    // Vectors nobody here can read, made by a model and in a length this version knows nothing
    // about, and the index of the first versions.
    let old_vectors = root.join("search-index").join("1");
    std::fs::create_dir_all(&old_vectors).unwrap();
    std::fs::write(old_vectors.join(format!("{}.bin", id::RETURNED)), [7u8; 1_021]).unwrap();
    std::fs::write(root.join("rag_index.bin"), [9u8; 333]).unwrap();
    as_version_nine(&scratch.db());
    let mail_before = rows_of_the_mail(&scratch.db());
    let files_before = files(&root);
    let work = compute.inferences();
    assert!(work.documents >= embedded.len());
    for vectors in ["search-vectors/1.sqlite", "rag_index.bin"] {
        assert!(files_before.contains_key(vectors), "{vectors}: {:?}", files_before.keys());
    }

    // The update: the shape changes at once, the conversations come in steps, across restarts.
    let opened = start(&root);
    assert!(opened.report.upgrade_postponed.is_none() && !opened.report.migrated, "{:?}", opened.report);
    assert_eq!(version(&scratch.db()), "14");
    assert!(saved(&scratch.db()).is_empty(), "the opening does not make the person wait for the whole mailbox");
    let before = json(&opened.repository.read().unwrap());
    drop(opened);
    let mut steps = 0;
    loop {
        // Every five steps the window closes and opens again.
        let repository = SqliteStoreRepository::open_shared(scratch.db()).unwrap();
        let more = (0..5).all(|_| repository.conversation_step(NOW, 20).unwrap());
        assert_eq!(repository.whole_reads(), 0, "building never loads the mailbox");
        steps += 1;
        assert!(steps < 100);
        if !more {
            break;
        }
    }
    assert!(steps > 2, "the building was never interrupted");
    assert_eq!(states(&scratch.db()), [(WORK, ("ready".to_string(), 1)), (CERTIFIED, ("ready".to_string(), 1))].into());

    assert_eq!(rows_of_the_mail(&scratch.db()), mail_before, "messages, files, drafts, tasks, reminders and settings");
    let files_after = files(&root);
    let changed: Vec<_> = files_before.iter().filter(|(name, bytes)| files_after.get(*name) != Some(bytes)).map(|(name, _)| name).collect();
    assert!(changed.is_empty(), "files of the archive that changed: {changed:?}");
    assert_eq!(files_after.len(), files_before.len());
    assert_eq!(compute.inferences(), work, "nothing is embedded again");
    let opened = start(&root);
    let kept = opened.repository.read().unwrap();
    assert_eq!(json(&kept), before);
    assert_saved(&scratch.db(), &kept, NOW);
    // The vectors still answer, and only the question is embedded. The word index refuses an id above
    // `i64::MAX`, which the ids given out one by one never reach.
    let mut kept = kept;
    kept.emails.retain(|email| i64::try_from(email.id).is_ok());
    let hits = search.search(&kept, &ParsedQuery::parse(&kept, "totale del preventivo PRV-418", 0).unwrap(), 10).unwrap().hits;
    assert!(hits.iter().any(|hit| hit.email_id == id::QUOTE), "{:?}", hits.iter().map(|hit| hit.email_id).collect::<Vec<_>>());
    assert_eq!(compute.inferences(), Inferences { queries: work.queries + 1, ..work });
}

#[test]
fn c9_an_interruption_and_a_write_of_the_assistant_lose_and_repeat_nothing() {
    let scratch = archive();
    // Some steps in, the window closes.
    let window = SqliteStoreRepository::open(scratch.db()).unwrap();
    glanced(&window, &scratch.db());
    for _ in 0..4 {
        assert!(window.conversation_step(NOW, 25).unwrap());
    }
    let read = |sql: &str| -> i64 { Connection::open(scratch.db()).unwrap().query_row(sql, [], |row| row.get(0)).unwrap() };
    let after = read("SELECT after_seq FROM conversation_state WHERE account_id = 1");
    assert!(after > 0 && after < read("SELECT MAX(seq) FROM emails WHERE account_id = 1"), "half way through the account");
    drop(window);

    // The assistant archives a message already read, deletes one, and brings a copy that joins two.
    let assistant = SqliteStoreRepository::open_shared(scratch.db()).unwrap();
    let first = assistant.read().unwrap().emails.iter().find(|email| email.account_id == WORK).unwrap().id;
    change(&assistant, |store| {
        store.email_mut(first).unwrap().folder = "Archive".into();
        store.emails.retain(|email| email.id != id::DISCOUNT);
        let quote = store.email(id::QUOTE).unwrap().message_id.clone();
        let shared = store.email(id::SHARED_WORK).unwrap().message_id.clone();
        store.emails.push(mail(20_001, WORK, "Inbox", &quote, &shared, NOW - 100));
        store.email_mut(id::PEC_ANSWER).unwrap().read = true;
    });
    drop(assistant);

    let window = SqliteStoreRepository::open(scratch.db()).unwrap();
    build(&window, NOW, 25);
    let store = window.read().unwrap();
    assert_saved(&scratch.db(), &store, NOW);
    assert_eq!(states(&scratch.db())[&WORK], ("ready".to_string(), 1), "it went on, it did not start again");
    let ((_, joined), _) = conversation_of(&scratch.db(), 20_001);
    assert!(joined.contains(&id::QUOTE) && joined.contains(&id::SHARED_WORK) && !joined.contains(&id::DISCOUNT));
    assert_eq!(read("SELECT count(*) FROM index_jobs WHERE status = 'done' AND attempts = 0"), 2);
    // From here the writes of any process that knows the conversations keep them.
    let assistant = SqliteStoreRepository::open_shared(scratch.db()).unwrap();
    change(&assistant, |store| store.email_mut(id::START).unwrap().pinned = true);
    assert_saved(&scratch.db(), &window.read().unwrap(), NOW);
    assert!(!window.conversation_step(NOW, 25).unwrap());
}

#[test]
fn writes_of_every_kind_during_the_building_are_repeated() {
    let scratch = archive();
    let window = SqliteStoreRepository::open(scratch.db()).unwrap();
    let other = SqliteStoreRepository::open_shared(scratch.db()).unwrap();
    let mut rng = sample::Rng::new(7);
    let mut next = 20_000;
    let mut writes = 0;
    while window.conversation_step(NOW, 9).unwrap() {
        if writes < 120 {
            change(&other, |store| sample::random_change(&mut rng, store, &mut next));
            writes += 1;
        }
    }
    assert!(writes > 40, "only {writes} writes met the building");
    assert_saved(&scratch.db(), &window.read().unwrap(), NOW);
    assert!(states(&scratch.db()).values().all(|state| *state == ("ready".to_string(), 1)));
}

/// Like an index being filled beside it: more is written during the comparison at the end than one step repeats.
#[test]
fn the_building_ends_while_the_mail_goes_on_changing() {
    let scratch = Scratch::new();
    let mut store = sample::store();
    store.emails.extend((30_000..32_000).map(|id| mail(id, WORK, "Inbox", &format!("<{id}@many.example>"), "", NOW - id as i64)));
    save(&SqliteStoreRepository::open(scratch.db()).unwrap(), &store);
    as_version_nine(&scratch.db());
    let window = SqliteStoreRepository::open(scratch.db()).unwrap();
    let other = SqliteStoreRepository::open_shared(scratch.db()).unwrap();
    glanced(&window, &scratch.db());
    // Every message of the account has its conversation: only the comparison is left.
    let raw = Connection::open(scratch.db()).unwrap();
    let left = "SELECT EXISTS (SELECT 1 FROM emails WHERE account_id = 1 AND seq > COALESCE((SELECT after_seq FROM conversation_state WHERE account_id = 1), 0))";
    while raw.query_row(left, [], |row| row.get(0)).unwrap() {
        assert!(window.conversation_step(NOW, 500).unwrap());
    }
    let going = AtomicBool::new(true);
    let end = std::thread::scope(|scope| {
        scope.spawn(|| {
            while going.load(Ordering::Relaxed) {
                change(&other, |store| {
                    let email = store.email_mut(id::START).unwrap();
                    email.read = !email.read;
                });
                std::thread::sleep(Duration::from_millis(5));
            }
        });
        let started = Instant::now();
        let end = std::iter::repeat_with(|| window.conversation_step(NOW, 2)).find(|more| !matches!(more, Ok(true)) || started.elapsed() > Duration::from_secs(60));
        going.store(false, Ordering::Relaxed);
        end
    });
    assert!(matches!(end, Some(Ok(false))), "after a minute: {end:?}");
    assert!(states(&scratch.db()).values().all(|state| *state == ("ready".to_string(), 1)));
    assert_saved(&scratch.db(), &window.read().unwrap(), NOW);
}

/// The process the next test kills. A normal run does nothing.
#[test]
#[ignore = "child process of the interrupted building; started by it, not by hand"]
fn building_child() {
    let Ok(dir) = std::env::var("QAMILLE_BUILDING_DIR") else { return };
    let repository = SqliteStoreRepository::open(Path::new(&dir).join("store.sqlite")).unwrap();
    let mut out = std::io::stdout();
    while repository.conversation_step(NOW, 2).unwrap() {
        writeln!(out, "\nstep").unwrap();
        out.flush().unwrap();
    }
}

#[test]
fn a_building_that_is_killed_goes_on_from_its_last_step() {
    let scratch = archive();
    glanced(&SqliteStoreRepository::open(scratch.db()).unwrap(), &scratch.db());
    let mut reached = 0;
    for steps in [3, 20, 45] {
        let mut child = std::process::Command::new(std::env::current_exe().unwrap())
            .args(["--ignored", "--exact", "building_child", "--nocapture", "--test-threads=1"])
            .env("QAMILLE_BUILDING_DIR", &scratch.0)
            .stdout(std::process::Stdio::piped())
            .spawn()
            .unwrap();
        let mut lines = BufReader::new(child.stdout.take().unwrap()).lines().map_while(Result::ok).filter(|line| line == "step");
        let seen = lines.by_ref().take(steps).count();
        // No destructor and no last write: whatever step is open is lost.
        child.kill().unwrap();
        child.wait().unwrap();
        assert_eq!(seen, steps, "the building ended before it could be killed");
        let raw = Connection::open(scratch.db()).unwrap();
        assert_sound(&raw);
        let members: i64 = raw.query_row("SELECT count(*) FROM conversation_members", [], |row| row.get(0)).unwrap();
        assert!(members > reached, "nothing was kept: {members} after {reached}");
        reached = members;
    }
    let repository = SqliteStoreRepository::open(scratch.db()).unwrap();
    assert!(reached < repository.read().unwrap().emails.len() as i64, "it was killed after the end");
    build(&repository, NOW, 50);
    assert_saved(&scratch.db(), &repository.read().unwrap(), NOW);
    assert!(states(&scratch.db()).values().all(|state| *state == ("ready".to_string(), 1)));
}

#[test]
fn a_full_disk_stops_the_building_and_undoes_the_whole_write() {
    let scratch = archive();
    let repository = SqliteStoreRepository::open(scratch.db()).unwrap();
    repository.limit_growth(Some(4)).unwrap();
    let error = loop {
        match repository.conversation_step(NOW, 20) {
            Ok(more) => assert!(more, "the conversations fit in four pages"),
            Err(error) => break error,
        }
    };
    assert_eq!(error.code, "disk_full");
    assert_sound(&Connection::open(scratch.db()).unwrap());
    repository.limit_growth(None).unwrap();
    build(&repository, NOW, 20);
    let before = repository.read().unwrap();
    assert_saved(&scratch.db(), &before, NOW);
    assert!(states(&scratch.db()).values().all(|state| *state == ("ready".to_string(), 1)), "a full disk is not an error of the conversations");

    // Mail and conversations are written together: when they do not fit, neither is.
    repository.limit_growth(Some(1)).unwrap();
    let refused = repository.transaction(&mut |store| {
        store.emails.extend((0..400).map(|n| mail(30_000 + n, WORK, "Inbox", &format!("pieno-{n}@x"), "", NOW - 500)));
        Ok(())
    });
    assert_eq!(refused.unwrap_err().code, "disk_full");
    repository.limit_growth(None).unwrap();
    let after = SqliteStoreRepository::open(scratch.db()).unwrap().read().unwrap();
    assert_eq!(json(&after), json(&before));
    assert_saved(&scratch.db(), &after, NOW);
}

#[test]
fn two_processes_can_build_at_the_same_time() {
    let scratch = archive();
    let together = Barrier::new(2);
    std::thread::scope(|scope| {
        for _ in 0..2 {
            scope.spawn(|| {
                let repository = SqliteStoreRepository::open(scratch.db()).unwrap();
                together.wait();
                build(&repository, NOW, 15);
            });
        }
    });
    let repository = SqliteStoreRepository::open(scratch.db()).unwrap();
    assert_saved(&scratch.db(), &repository.read().unwrap(), NOW);
    assert!(states(&scratch.db()).values().all(|state| *state == ("ready".to_string(), 1)));
}

#[test]
fn an_account_whose_changes_were_forgotten_starts_again() {
    let scratch = archive();
    let repository = SqliteStoreRepository::open(scratch.db()).unwrap();
    glanced(&repository, &scratch.db());
    assert!(repository.conversation_step(NOW, 25).unwrap());
    let first = repository.read().unwrap().emails.iter().find(|email| email.account_id == WORK).unwrap().id;
    change(&repository, |store| store.email_mut(first).unwrap().pinned = true);
    change(&repository, |store| store.email_mut(first).unwrap().labels.push("Dopo".into()));
    // What the store does with the oldest changes, long before it reaches this one.
    Connection::open(scratch.db())
        .unwrap()
        .execute("DELETE FROM change_feed WHERE seq < (SELECT MAX(seq) FROM change_feed)", [])
        .unwrap();
    build(&repository, NOW, 25);
    assert_saved(&scratch.db(), &repository.read().unwrap(), NOW);
    assert_eq!(states(&scratch.db())[&WORK], ("ready".to_string(), 2));
    assert_eq!(states(&scratch.db())[&CERTIFIED], ("ready".to_string(), 1));
}

#[test]
fn conversations_that_do_not_match_are_never_used_and_are_built_again_later() {
    let scratch = archive();
    let repository = SqliteStoreRepository::open(scratch.db()).unwrap();
    glanced(&repository, &scratch.db());
    assert!(repository.conversation_step(NOW, 1_000).unwrap());
    let raw = Connection::open(scratch.db()).unwrap();
    let spoiled = "UPDATE conversation_rows SET unread = unread + 1 WHERE conversation_id = (SELECT MIN(conversation_id) FROM conversations)";
    assert!(raw.execute(spoiled, []).unwrap() > 0);
    build(&repository, NOW, 1_000);
    let job = || -> (String, i64, i64, Option<String>) {
        raw.query_row("SELECT status, attempts, next_attempt_at, error FROM index_jobs WHERE source = '1'", [], |row| {
            Ok((row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?))
        })
        .unwrap()
    };
    assert_eq!(job(), ("failed".into(), 1, NOW + 60, Some("conversations_differ_in_rows".into())));
    assert_eq!(states(&scratch.db())[&WORK], ("building".to_string(), 2));
    assert_eq!(states(&scratch.db())[&CERTIFIED].0, "ready", "one account does not hold the other back");

    // Meanwhile the mail is written as always.
    change(&repository, |store| store.email_mut(id::QUOTE).unwrap().pinned = true);
    assert!(!repository.conversation_step(NOW + 59, 1_000).unwrap(), "not before its time");
    build(&repository, NOW + 60, 1_000);
    assert_eq!(job(), ("done".into(), 0, 0, None));
    assert_saved(&scratch.db(), &repository.read().unwrap(), NOW + 60);
}

#[test]
fn the_archive_keeps_its_shape_while_an_earlier_version_uses_it() {
    let scratch = Scratch::new();
    let root = scratch.0.clone();
    save(start(&root).repository.as_ref(), &sample::store());
    as_version_nine(&scratch.db());
    // What every process holds for as long as it uses the workspace.
    let earlier = std::fs::OpenOptions::new().read(true).write(true).open(root.join("workspace-engine.lock")).unwrap();
    earlier.lock_shared().unwrap();

    let opened = start(&root);
    assert_eq!(opened.report.upgrade_postponed.as_ref().map(|error| error.code), Some("workspace_busy"));
    assert_eq!(version(&scratch.db()), "9");
    change(opened.repository.as_ref(), |store| store.email_mut(id::QUOTE).unwrap().pinned = true);
    assert!(opened.repository.read().unwrap().email(id::QUOTE).unwrap().pinned, "the mail works as before");
    assert!(!opened.repository.maintain_conversations(NOW).unwrap());
    assert_eq!(version(&scratch.db()), "9");
    drop(opened);

    // The earlier version closes: the next start changes the shape.
    drop(earlier);
    let opened = start(&root);
    assert!(opened.report.upgrade_postponed.is_none());
    assert_eq!(version(&scratch.db()), "14");
    while opened.repository.maintain_conversations(NOW).unwrap() {}
    assert_saved(&scratch.db(), &opened.repository.read().unwrap(), NOW);
}

#[test]
fn sent_gets_the_messages_to_oneself_that_the_earlier_version_did_not_list() {
    const MINE: u64 = 20_001;
    let scratch = Scratch::new();
    let root = scratch.0.clone();
    let mut store = sample::store();
    let labels = vec!["INBOX".into(), "SENT".into()];
    store.emails.push(Email { remote_labels: labels, ..mail(MINE, WORK, "Inbox", "to-oneself@x", "", NOW - 10) });
    let opened = start(&root);
    save(opened.repository.as_ref(), &store);
    while opened.repository.maintain_conversations(NOW).unwrap() {}
    drop(opened);
    let (_, kept) = conversation_of(&scratch.db(), MINE);
    as_version_thirteen(&scratch.db());
    assert!(!conversation_of(&scratch.db(), MINE).1.rows.contains_key("folder:sent"));
    let in_sent = |repository: &dyn StoreRepository| {
        let store = repository.read().unwrap();
        [true, false].map(|threads| {
            let list = List { view: View::Folder("Sent"), threads, now: NOW };
            let page = listing::page(&store.emails, Some(WORK), &list, &Range { limit: 1_000, ..Default::default() }).unwrap();
            page.rows.iter().filter(|row| row.place.id == MINE).count()
        })
    };

    // Beside the earlier version nothing is made again: it would undo it by its own rules. The lists read the messages.
    let earlier = std::fs::OpenOptions::new().read(true).write(true).open(root.join("workspace-engine.lock")).unwrap();
    earlier.lock_shared().unwrap();
    let opened = start(&root);
    assert!(opened.report.upgrade_postponed.is_some());
    assert!(!opened.repository.maintain_conversations(NOW).unwrap());
    let raw = Connection::open(scratch.db()).unwrap();
    assert_eq!((version(&scratch.db()).as_str(), glances_state(&raw).as_deref()), ("13", Some("1:ready")));
    assert_eq!(in_sent(opened.repository.as_ref()), [1, 1]);
    drop((opened, raw, earlier));

    let opened = start(&root);
    assert!(opened.report.upgrade_postponed.is_none());
    assert_eq!(version(&scratch.db()), "14");
    assert_eq!(in_sent(opened.repository.as_ref()), [1, 1], "before they are made again");
    while opened.repository.maintain_conversations(NOW).unwrap() {}
    assert_eq!(in_sent(opened.repository.as_ref()), [1, 1]);
    assert_saved(&scratch.db(), &opened.repository.read().unwrap(), NOW);
    assert_eq!(states(&scratch.db()), [(WORK, ("ready".to_string(), 2)), (CERTIFIED, ("ready".to_string(), 2))].into());
    assert_eq!(conversation_of(&scratch.db(), MINE).1.id, kept.id, "a conversation keeps its number");
}
