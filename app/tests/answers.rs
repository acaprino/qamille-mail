//! What the assistant and MCP read to answer a question (C5, C6 and C7 of the plan of 27 December 2026):
//! only what is inside the filters and the permissions, as it is when the answer leaves.
//!
//! The indexes are written under `QAMILLE_DATA`, which is of the whole process: the tests take turns.
use qamille::{
    application::{
        AppResult, ServiceContext,
        assistant::{Answer, AssistantService},
        indexing_ports::IndexContent,
        mail::{MailQuery, MailService},
        ports::*,
    },
    domain::retrieval::Coverage,
    infrastructure::{fake_compute::FakeCompute, gateways::LocalSearch, sqlite_store::SqliteStoreRepository},
    mcp::server::Server,
    model::*,
};
use serde_json::{Value, json};
use std::sync::{
    Arc, Mutex, MutexGuard, PoisonError,
    atomic::{AtomicBool, AtomicUsize, Ordering},
};

#[path = "support/conversation_sample.rs"]
mod sample;
#[path = "support/halfway.rs"]
mod halfway;
#[path = "support/quiet_context.rs"]
mod quiet_context;
#[path = "support/saved_conversations.rs"]
mod saved_conversations;
use halfway::Halfway;
use sample::{CERTIFIED, NOW, WORK, id, mail};
use saved_conversations::{Scratch, build, save};

static TURN: Mutex<()> = Mutex::new(());

/// Keeps what it is given to read. `room` 0: as much as any service.
#[derive(Default)]
struct Reader {
    given: Mutex<Vec<String>>,
    room: AtomicUsize,
}
impl AssistantGateway for Reader {
    fn summarize(&self, _: &Settings, _: &str, _: &str) -> AppResult<String> {
        panic!("nobody asked for a summary")
    }
    fn reply(&self, _: &Settings, _: &Email, _: &str) -> AppResult<String> {
        panic!("nobody asked for a reply")
    }
    fn ask(&self, _: &Settings, _: &str, context: &str) -> AppResult<String> {
        self.given.lock().unwrap().push(context.into());
        Ok("answer".into())
    }
    fn classify(&self, _: &Settings, _: &Email, _: &[String]) -> AppResult<(Category, Vec<String>)> {
        panic!("nobody asked for a label")
    }
    fn room(&self, _: &Settings) -> usize {
        match self.room.load(Ordering::SeqCst) {
            0 => 48_000,
            room => room,
        }
    }
}

struct App {
    scratch: Scratch,
    repository: Arc<SqliteStoreRepository>,
    compute: Arc<Halfway>,
    context: Arc<ServiceContext>,
    search: Arc<LocalSearch>,
    reader: Arc<Reader>,
    _turn: MutexGuard<'static, ()>,
}
impl App {
    /// The negotiation of the guide, and a copy of its price in the certified mailbox.
    fn new() -> App {
        let mut store = sample::store();
        store.accounts[1].provider_id = "pec".into();
        store.emails = sample::negotiation().into();
        store.emails.push(Email {
            subject: "Preventivo PRV-418".into(),
            body: "Copia riservata del preventivo PRV-418: 11.111 €.".into(),
            ..mail(400, CERTIFIED, "Inbox", "riservata@legal", "", NOW - 1)
        });
        assert!(store.accounts[1].is_pec());
        Self::with(&store)
    }
    fn with(store: &Store) -> App {
        let turn = TURN.lock().unwrap_or_else(PoisonError::into_inner);
        let scratch = Scratch::new();
        // The tests of this file read it only while they hold the turn.
        unsafe { std::env::set_var("QAMILLE_DATA", &scratch.0) };
        std::fs::write(scratch.0.join("store-engine.txt"), "sqlite").unwrap();
        let repository = Arc::new(SqliteStoreRepository::open(scratch.db()).unwrap());
        save(repository.as_ref(), store);
        build(&repository, NOW, 250);
        let compute = Halfway::new(Arc::new(FakeCompute::default()));
        let mut context = Arc::into_inner(quiet_context::context(repository.clone(), NOW)).unwrap();
        context.compute = compute.clone();
        let search = Arc::new(LocalSearch::new(compute.clone()));
        App { scratch, repository, compute, context: Arc::new(context), search, reader: Arc::default(), _turn: turn }
    }
    /// Words and vectors of all the mail.
    fn indexed(self) -> Self {
        let store = self.repository.read().unwrap();
        for email in store.emails.iter() {
            let content = IndexContent { email: Email::clone(email), media: vec![], warnings: vec![] };
            assert!(self.search.index_document(&store, &content, &AtomicBool::new(false)).unwrap().indexed);
        }
        self
    }
    fn ask(&self, question: &str) -> Answer {
        AssistantService::new(self.context.clone(), self.reader.clone(), self.search.clone()).ask(question).unwrap()
    }
    /// What the last question gave the assistant to read.
    fn given(&self) -> String {
        self.reader.given.lock().unwrap().last().unwrap().clone()
    }
    fn listed(&self, search: &str) -> Vec<u64> {
        let page = MailService::new(self.context.clone()).with_search_index(self.search.clone()).list(MailQuery { search: search.into(), ..Default::default() }).unwrap();
        assert_eq!(page.total, page.items.len());
        page.items.iter().map(|row| row.id).collect()
    }
    fn mcp(&self, query: &str) -> AppResult<Value> {
        Server::new(self.context.clone(), "default".into()).call_tool("semantic_search", &json!({ "query": query }))
    }
    /// What an assistant gets from `search_emails`: the messages of a page and the page itself.
    fn searched(&self, arguments: Value) -> AppResult<(Vec<u64>, Value)> {
        let mut page = Server::new(self.context.clone(), "default".into()).call_tool("search_emails", &arguments)?["data"].take();
        let rows = page["items"].take();
        Ok((rows.as_array().unwrap().iter().map(|row| row["id"].as_str().unwrap().parse().unwrap()).collect(), page))
    }
    fn change(&self, change: impl Fn(&mut Store)) {
        self.repository.transaction(&mut |store| { change(store); Ok(()) }).unwrap();
    }
    /// Changes the mail just before the service answers the next question.
    fn meanwhile(&self, change: impl Fn(&mut Store) + Send + 'static) {
        let repository = self.repository.clone();
        self.compute.at(0, move |_| {
            repository.transaction(&mut |store| { change(store); Ok(()) }).unwrap();
        });
    }
}

fn ids(hits: &[SearchHit]) -> Vec<u64> {
    hits.iter().map(|hit| hit.email_id).collect()
}
fn found(answer: &Value) -> Vec<u64> {
    let id = |item: &Value| item["email_id"].as_u64().or_else(|| item["email_id"].as_str()?.parse().ok()).unwrap();
    let mut ids: Vec<u64> = answer["data"]["items"].as_array().unwrap().iter().map(id).collect();
    ids.sort_unstable();
    ids
}

const PRICE: &str = "Quale cifra è stata accettata per il preventivo PRV-418?";

#[test]
fn c5_an_answer_reads_the_offer_and_the_agreement_and_a_date_leaves_the_agreement_out() {
    let app = App::new();
    let answer = app.ask(PRICE);
    let given = app.given();
    let at = |text: &str| given.find(text).unwrap_or_else(|| panic!("«{text}» is missing from: {given}"));
    assert!(at("15.000 €") < at("12.500 €"), "the offer, then the agreement");
    assert_eq!(ids(&answer.sources), [id::QUOTE, id::DISCOUNT, id::AGREEMENT]);
    // The last message has none of the words: it is there for its conversation.
    assert_eq!(ids(&answer.around), [id::START]);
    assert!(at("12.500 €") < at("In the same conversation, message [304]"));
    assert!(answer.left_out.is_empty());
    // The certified mailbox is neither read nor counted.
    assert!(!given.contains("11.111"));
    assert_eq!(answer.coverage, Coverage { messages: 4, words: 4, meaning: Some(0) });

    let answer = app.ask("Quale cifra è stata accettata per il preventivo PRV-418? on:2026-03-03");
    let given = app.given();
    assert!(given.contains("15.000 €"), "{given}");
    for later in ["12.500", "sconto", "Avvio", "[302]", "[303]", "[304]"] {
        assert!(!given.contains(later), "«{later}» is after the day that was asked for: {given}");
    }
    assert_eq!((ids(&answer.sources), ids(&answer.around)), (vec![id::QUOTE], vec![]));
    assert_eq!(answer.coverage.messages, 1);
}

#[test]
fn c6_two_messages_never_answer_half_of_a_question_each() {
    let app = App::new().indexed();
    // Giulia wrote in the conversation, and the sentence is in it: in a message that is not hers.
    let question = "from:giulia@cantiere.example.invalid \"chiediamo uno sconto\"";
    assert!(app.listed(question).is_empty());
    let answer = app.ask(question);
    assert!(answer.sources.is_empty() && answer.around.is_empty() && answer.left_out.is_empty());
    assert_eq!(app.given(), "");
    let result = app.mcp(question).unwrap();
    assert!(found(&result).is_empty());
    assert_eq!(result["meta"]["searched"]["messages"], 3, "hers, and only hers");
    assert_eq!(app.compute.service.inferences().queries, 0, "exact conditions have no meaning to look for");
    assert_eq!(app.listed("\"chiediamo uno sconto\""), [id::DISCOUNT]);
}

#[test]
fn c7_a_file_replaced_during_the_question_is_not_quoted_as_it_was() {
    let app = App::new().indexed();
    let question = "Qual è il totale del preventivo PRV-418?";
    let quoted = |answer: &Answer| answer.sources.iter().any(|hit| hit.attachment.as_ref().is_some_and(|file| file.name == "PRV-418.pdf"));
    assert!(quoted(&app.ask(question)));
    let asked = app.compute.service.inferences().queries;
    app.meanwhile(|store| {
        let new = Email { remote_content_hash: "hash-301-rev2".into(), ..sample::quote_with_another_pdf() };
        *store.emails.by_id_mut(id::QUOTE).unwrap() = new.into();
    });
    let answer = app.ask(question);
    assert!(!quoted(&answer));
    assert!(ids(&answer.sources).contains(&id::AGREEMENT));
    assert_eq!(app.compute.service.inferences().queries, asked + 2, "the search starts again, once");
}

#[test]
fn c7_what_is_gone_during_the_question_is_not_given() {
    let app = App::new().indexed();
    let question = "Qual è il totale del preventivo PRV-418?";
    app.meanwhile(|store| {
        store.emails.remove_id(id::AGREEMENT);
        store.emails.by_id_mut(id::DISCOUNT).unwrap().folder = "Trash".into();
    });
    let answer = app.ask(question);
    let given = app.given();
    assert_eq!(ids(&answer.sources), [id::QUOTE]);
    assert!(answer.around.is_empty(), "the last message was in the conversation for the one that is gone");
    assert!(!given.contains("[302]") && !given.contains("[303]") && !given.contains("sconto"), "{given}");
    assert_eq!(answer.coverage.messages, 2);

    app.meanwhile(|store| store.emails.by_id_mut(id::QUOTE).unwrap().folder = "Trash".into());
    assert!(!found(&app.mcp(question).unwrap()).contains(&id::QUOTE));
}

#[test]
fn c7_a_permission_withdrawn_during_the_question_gives_nothing() {
    let mut store = sample::store();
    store.emails = sample::negotiation().into();
    store.emails.push(Email { body: "Il preventivo PRV-418 di un altro.".into(), ..mail(400, CERTIFIED, "Inbox", "altra@x", "", NOW - 1) });
    let app = App::with(&store).indexed();
    let config = app.scratch.0.join("mcp-config.json");
    let allow = |accounts: &[u32]| {
        json!({"profiles": {"default": {"access": "ReadOnly", "account_ids": accounts, "calendar_ids": [], "ai_execute": false, "permanent_delete": false}}, "worker_autostart": false}).to_string()
    };
    std::fs::write(&config, allow(&[CERTIFIED])).unwrap();
    let result = app.mcp("preventivo PRV-418").unwrap();
    assert_eq!(found(&result), [400]);
    assert_eq!(result["meta"]["searched"], json!({"messages": 1, "words": 1, "meaning": 1}), "nothing tells that there is more mail");

    std::fs::write(&config, allow(&[WORK, CERTIFIED])).unwrap();
    assert!(found(&app.mcp("preventivo PRV-418").unwrap()).contains(&id::QUOTE));
    let less = allow(&[CERTIFIED]);
    app.compute.at(0, move |_| std::fs::write(&config, less).unwrap());
    assert_eq!(app.mcp("preventivo PRV-418").unwrap_err().code, "permission_denied");
}

#[test]
fn sources_that_do_not_fit_are_named_and_the_best_ones_stay() {
    let app = App::new();
    app.reader.room.store(420, Ordering::SeqCst);
    let answer = app.ask(PRICE);
    let given = app.given();
    assert!(!answer.sources.is_empty() && !answer.left_out.is_empty(), "{given}");
    assert_eq!(answer.sources.len() + answer.around.len() + answer.left_out.len(), 4);
    assert!(given.contains(&format!("Not shown here: {} more messages", answer.left_out.len())), "{given}");
    for hit in &answer.left_out {
        assert!(!given.contains(&format!("[{}]", hit.email_id)), "{given}");
    }
}

#[test]
fn one_long_conversation_does_not_take_the_place_of_the_others() {
    let mut store = sample::store();
    // As good an answer as the ones of the long conversation, and older than more than eight of them.
    let date = store.email(id::FIRST_OF_LONG + 145).unwrap().date;
    store.emails.push(Email { subject: "Discussione lunga".into(), ..mail(8_000, WORK, "Inbox", "altra@x", "", date) });
    let app = App::with(&store);
    let before = app.repository.whole_reads();
    let answer = app.ask("discussione lunga");
    let mut all = ids(&answer.sources);
    all.extend(ids(&answer.around));
    assert!(all.contains(&8_000), "{all:?}");
    assert_eq!(all.len(), 5, "four of the long one and the other");
    app.listed("discussione lunga in:inbox is:unread");
    app.mcp("discussione lunga").unwrap();
    assert_eq!(app.repository.whole_reads(), before, "a search read the whole mailbox");
}

/// Tells how many times somebody asked for the time: a search does it once.
struct Counted(AtomicUsize);
impl Clock for Counted {
    fn now(&self) -> i64 {
        self.0.fetch_add(1, Ordering::SeqCst);
        NOW
    }
}

#[test]
fn a_page_of_what_an_assistant_searched_costs_one_search() {
    let mut store = sample::store();
    store.emails = (1..=250).map(|n| Email { subject: "Preventivo cantiere".into(), ..mail(10_000 + n, WORK, "Inbox", &format!("p{n}@x"), "", NOW - n as i64) }).collect::<Vec<_>>().into();
    let mut app = App::with(&store);
    let clock = Arc::new(Counted(AtomicUsize::new(0)));
    Arc::get_mut(&mut app.context).unwrap().clock = clock.clone();
    let search = |cursor: &Value| {
        let mut arguments = json!({ "query": "preventivo", "scope": "local", "page_size": 100 });
        if !cursor.is_null() {
            arguments["cursor"] = cursor.clone();
        }
        app.searched(arguments)
    };
    let (mut all, first) = search(&Value::Null).unwrap();
    assert_eq!(clock.0.load(Ordering::SeqCst), 1);
    assert_eq!((all.len(), first["total"].as_u64(), first["has_more"].as_bool()), (100, Some(250), Some(true)));

    // Read meanwhile: the rows are the same ones, in the same order.
    app.change(|store| store.emails.by_id_mut(10_001).unwrap().read = true);
    let (second, page) = search(&first["next_cursor"]).unwrap();
    let (third, last) = search(&page["next_cursor"]).unwrap();
    assert_eq!((second.len(), third.len(), last["next_cursor"].is_null(), last["has_more"].as_bool()), (100, 50, true, Some(false)));
    all.extend(second);
    all.extend(third);
    assert_eq!(all, (10_001..=10_250).collect::<Vec<u64>>(), "each one once, the latest first");

    // One more on top: the page that starts at the hundredth would give a message twice.
    app.change(|store| store.emails.push(Email { subject: "Preventivo cantiere".into(), ..mail(10_300, WORK, "Inbox", "p300@x", "", NOW) }));
    assert_eq!(search(&first["next_cursor"]).unwrap_err().code, "cursor_expired");
    assert_eq!(app.searched(json!({ "query": "cantiere", "scope": "local", "page_size": 100, "cursor": first["next_cursor"] })).unwrap_err().code, "cursor_expired");
}

#[test]
fn an_assistant_finds_the_words_of_a_text_that_is_only_on_the_server() {
    let app = App::new().indexed();
    app.change(|store| {
        let email = store.emails.by_id_mut(id::DISCOUNT).unwrap();
        email.remote_only = true;
        email.body.clear();
    });
    let sentence = "\"chiediamo uno sconto\"";
    assert_eq!(app.listed(sentence), [id::DISCOUNT]);
    assert_eq!(app.searched(json!({ "query": sentence, "scope": "local" })).unwrap().0, [id::DISCOUNT]);
    let odd = "\"uno\0sconto\"";
    assert_eq!(app.searched(json!({ "query": odd, "scope": "local" })).unwrap().0, [id::DISCOUNT], "no character breaks the query");
}
