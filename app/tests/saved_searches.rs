//! The searches the person keeps (PU10–PU12 of the playbook): what is stored, what is refused, and
//! what they say when they can no longer run as they were kept.
#[path = "support/contacts.rs"]
mod contacts;

use contacts::{NoMail, TestAttachments, TestClock, TestSecrets, account, base_store};
use qamille::{
    application::{ServiceContext, mail::{MailQuery, MailService}, ports::NullSink, workspace::WorkspaceService},
    domain::saved_search::SavedSearch,
    infrastructure::{fake_compute::FakeCompute, sqlite_store::SqliteStoreRepository},
    model::*,
};
use std::{
    path::{Path, PathBuf},
    sync::{Arc, atomic::{AtomicUsize, Ordering}},
};

struct Folder(PathBuf);
impl Folder {
    fn new() -> Self {
        static NEXT: AtomicUsize = AtomicUsize::new(0);
        let path = std::env::temp_dir().join(format!("qamille-searches-{}-{}", std::process::id(), NEXT.fetch_add(1, Ordering::Relaxed)));
        let _ = std::fs::remove_dir_all(&path);
        std::fs::create_dir_all(&path).unwrap();
        Self(path)
    }
}
impl Drop for Folder {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}

struct App {
    context: Arc<ServiceContext>,
    workspace: WorkspaceService,
}
impl App {
    /// The app opened on the database of `folder`, as after a restart.
    fn open(folder: &Path) -> Self {
        let context = Arc::new(ServiceContext {
            compute: Arc::new(FakeCompute::default()),
            events: Arc::new(NullSink),
            repository: Arc::new(SqliteStoreRepository::open(folder.join("qamille.sqlite")).unwrap()),
            mail: Arc::new(NoMail),
            secrets: Arc::new(TestSecrets::default()),
            clock: Arc::new(TestClock),
            attachments: Arc::new(TestAttachments),
        });
        Self { workspace: WorkspaceService::new(context.clone()), context }
    }
    fn new(folder: &Path) -> Self {
        let app = Self::open(folder);
        app.context.update(|store| {
            *store = Store { next_id: 100, ..base_store() };
            Ok(())
        }).unwrap();
        app
    }
    fn names(&self) -> Vec<String> {
        self.workspace.snapshot().unwrap().saved_searches.into_iter().map(|entry| entry.search.name).collect()
    }
    fn problem(&self, id: u64) -> Option<String> {
        self.workspace.snapshot().unwrap().saved_searches.into_iter().find(|entry| entry.search.id == id).unwrap().problem
    }
}

fn search(name: &str, query: &str) -> SavedSearch {
    SavedSearch { name: name.into(), query: query.into(), ..Default::default() }
}

/// PU10, PU11: order, name and criteria survive a restart; two names that read the same are refused.
#[test]
fn kept_searches_survive_a_restart_in_their_order() {
    let folder = Folder::new();
    let app = App::new(&folder.0);
    let bills = app.workspace.save_search(SavedSearch {
        accounts: Some(vec![1, 2]), sort: "relevance".into(), ..search(" Fatture da pagare ", " fattura -pagata has:attachment ")
    }).unwrap();
    assert_eq!((bills.name.as_str(), bills.query.as_str(), bills.revision), ("Fatture da pagare", "fattura -pagata has:attachment", 1));
    let yesterday = app.workspace.save_search(SavedSearch { period: "yesterday".into(), ..search("Ieri", "") }).unwrap();
    let quotes = app.workspace.save_search(search("Preventivi clienti", "subject:preventivo")).unwrap();

    for taken in ["ieri", "  IERI "] {
        assert_eq!(app.workspace.save_search(search(taken, "ciao")).unwrap_err().code, "validation");
    }
    let renamed = app.workspace.save_search(SavedSearch { name: "IERI".into(), ..yesterday.clone() }).unwrap();
    assert_eq!((renamed.id, renamed.revision), (yesterday.id, 2), "its own name in capitals is a rename");
    app.workspace.order_searches(vec![quotes.id, bills.id, yesterday.id]).unwrap();
    drop(app);

    let app = App::open(&folder.0);
    let kept = app.context.read().unwrap().saved_searches;
    assert_eq!(kept, [quotes, bills, renamed]);
}

/// A change made on another window or process is not written over, and the messages stay.
#[test]
fn a_change_made_elsewhere_asks_to_reload() {
    let folder = Folder::new();
    let app = App::new(&folder.0);
    app.context.update(|store| {
        store.emails.push(Email { id: 1, account_id: 1, folder: "Inbox".into(), subject: "Preventivo".into(), ..Default::default() });
        Ok(())
    }).unwrap();
    let seen = app.workspace.save_search(search("Preventivi", "preventivo")).unwrap();
    let other = App::open(&folder.0);
    other.workspace.save_search(SavedSearch { name: "Offerte".into(), ..seen.clone() }).unwrap();
    let added = other.workspace.save_search(search("Fatture", "fattura")).unwrap();

    let conflict = |result: Result<(), qamille::application::AppError>| assert_eq!(result.unwrap_err().code, "revision_conflict");
    conflict(app.workspace.save_search(SavedSearch { query: "altro".into(), ..seen.clone() }).map(|_| ()));
    conflict(app.workspace.delete_search(seen.id, seen.revision));
    conflict(app.workspace.order_searches(vec![seen.id]));
    conflict(app.workspace.order_searches(vec![seen.id, seen.id]));
    assert_eq!(app.names(), ["Offerte", "Fatture"]);

    app.workspace.delete_search(seen.id, seen.revision + 1).unwrap();
    assert_eq!(app.workspace.delete_search(seen.id, 1).unwrap_err().code, "not_found");
    assert_eq!(app.names(), ["Fatture"]);
    assert_eq!((added.id, app.context.read().unwrap().emails.len()), (seen.id + 1, 1));
}

/// PU12: a mailbox that is gone, an operator this version does not know, a period it does not know.
#[test]
fn a_search_that_cannot_run_as_kept_says_why() {
    let folder = Folder::new();
    let app = App::new(&folder.0);
    let chosen = app.workspace.save_search(SavedSearch { accounts: Some(vec![2]), ..search("Casa", "is:unread") }).unwrap();
    let all = app.workspace.save_search(search("Tutto", "is:unread")).unwrap();
    assert_eq!((app.problem(chosen.id), app.problem(all.id)), (None, None));

    // Removed and connected again with the same address: it has another number.
    app.context.update(|store| {
        store.detach_mailbox(2, 0);
        let id = store.allocate_mailbox_id().unwrap();
        store.accounts.push(account(id, "alex@home.test", AccountKind::Gmail));
        Ok(())
    }).unwrap();
    assert!(app.problem(chosen.id).unwrap().contains("no longer connected"));
    assert_eq!(app.problem(all.id), None, "all the mailboxes, the new one too");

    app.context.update(|store| {
        for (id, change) in [("unknown", "priority:high fattura"), ("later", "fattura")] {
            store.saved_searches.push(SavedSearch { id: change.len() as u64, revision: 1, grammar: 1, ..search(id, change) });
        }
        let later = store.saved_searches.last_mut().unwrap();
        later.grammar = 2;
        Ok(())
    }).unwrap();
    assert!(app.problem("priority:high fattura".len() as u64).unwrap().contains("Unknown filter"));
    assert!(app.problem("fattura".len() as u64).unwrap().contains("newer Qamille"));
}

#[test]
fn only_a_search_that_can_run_is_kept() {
    let folder = Folder::new();
    let app = App::new(&folder.0);
    for refused in [
        search("  ", "fattura"),
        search("Vuota", " "),
        search("Operatore", "priority:high"),
        search("Virgolette", "\"aperta"),
        search("Casella nel testo", "fattura (from:a OR account:alex@work.test)"),
        SavedSearch { accounts: Some(vec![]), ..search("Nessuna casella", "fattura") },
        SavedSearch { accounts: Some(vec![1, 9]), ..search("Casella ignota", "fattura") },
        SavedSearch { period: "decade".into(), ..search("Periodo", "fattura") },
    ] {
        assert_eq!(app.workspace.save_search(refused.clone()).unwrap_err().code, "validation", "{refused:?}");
    }
    assert!(app.names().is_empty());
}

/// PU10: the unread count of the sidebar is what the list itself finds here, message by message.
#[test]
fn the_unread_count_is_the_list_narrowed_to_what_is_unread() {
    let folder = Folder::new();
    let app = App::new(&folder.0);
    app.context.update(|store| {
        for (id, account_id, subject, read) in [(1, 1, "Fattura 1", false), (2, 2, "Fattura 2", false), (3, 1, "Fattura 3", true), (4, 1, "Altro", false), (5, 3, "Fattura 5", false)] {
            store.emails.push(Email { id, account_id, subject: subject.into(), read, folder: "Inbox".into(), date: 1_900_000_000, ..Default::default() });
        }
        Ok(())
    }).unwrap();
    let page = MailService::new(app.context.clone()).list(MailQuery {
        folder: "Inbox".into(), search: "(fattura (account:alex@work.test OR account:alex@home.test)) is:unread".into(), limit: 1, ..Default::default()
    }).unwrap();
    assert_eq!((page.total, page.items.len()), (2, 1));
    assert_eq!(page.search.unwrap().coverage, "partial", "the history of these mailboxes is not complete");
}
