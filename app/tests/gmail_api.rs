//! The Gmail API as Qamille uses it: sign-in and permissions (G04), refused tokens and revocations (G05), quotas,
//! batches, pauses and bytes (G06). The other side is the Google of the tests, a program of its own that charges the same
//! units; its clock and Qamille's are moved together, so no test waits for a minute to pass.
#[path = "support/gmail.rs"]
mod gmail;

use gmail::{Bench, google, over_api};
use qamille::{
    application::{AppError, AppResult, ports::{MailGateway, OutgoingMessage, RemoteAction, SyncRequest}},
    domain::outbox::RemoteDraft,
    infrastructure::{
        gmail_downloads::Budget,
        provider_registry::ProviderRegistry,
        providers::gmail::api::{Call, Clock, GmailApi, Method},
        refused_sign_in,
    },
    model::{Account, Draft},
    oauth,
};
use serde_json::{Value, json};
use std::{process::Command, sync::atomic::Ordering, time::Duration};

const LABELS: &str = "/labels";
/// In a process of its own, whose log another test reads.
const ALONE: &str = "QAMILLE_GMAIL_API_ALONE";

fn read(api: &GmailApi, account: &Account) -> AppResult<Value> {
    api.read(&Call::interactive(account), Method::Labels, LABELS)
}
fn code<T>(result: AppResult<T>) -> &'static str {
    result.err().map_or("", |error| error.code)
}
fn named(requests: &[Value], method: &str) -> usize {
    requests.iter().filter(|request| request["method"] == method).count()
}
/// The sizes of the batches, in the order they came.
fn batches(requests: &[Value]) -> Vec<usize> {
    let mut sizes = Vec::new();
    let mut at = 0;
    while at < requests.len() {
        let size = requests[at]["batch"].as_u64().unwrap() as usize;
        sizes.push(size);
        at += size;
    }
    sizes
}
fn message(to: &str) -> OutgoingMessage {
    OutgoingMessage {
        from_alias: None,
        message_id: None,
        to: vec![to.into()],
        cc: vec![],
        bcc: vec![],
        subject: "Preventivo".into(),
        plain: "Buongiorno".into(),
        html: None,
        in_reply_to: None,
        references: vec![],
        thread: None,
        attachments: vec![],
    }
}
fn draft(account: &Account) -> RemoteDraft {
    RemoteDraft {
        id: String::new(),
        revision: String::new(),
        raw: String::new(),
        thread_id: None,
        attachment_lease: None,
        draft: Draft { account_id: account.id, to: "bruno@example.invalid".into(), subject: "Preventivo".into(), body: "Buongiorno".into(), cloud_sync_key: "bozza-1".into(), ..Default::default() },
    }
}

// G04

#[test]
fn a_mailbox_with_gmail_modify_alone_works_with_imap_and_smtp_closed() {
    let bench = Bench::new();
    let account = over_api(bench.person("alba", &["modify"]));
    google().order(json!({"do": "mail", "open": false}));
    let before = bench.state()["connections"].clone();
    let mail = bench.mail();

    mail.check_login(&account).unwrap();
    let can = mail.capabilities(&account);
    assert_eq!((can.provider_id.as_str(), can.remote_drafts, can.labels), ("gmail", true, true));
    assert!(can.sync && can.history && can.remote_search && can.remote_actions && can.send);

    mail.manage_label(&account, "create", "Fatture", None).unwrap();
    mail.manage_label(&account, "rename", "Fatture", Some("Ricevute")).unwrap();
    assert!(mail.list_labels(&account).unwrap().to_string().contains("Ricevute"));
    google().order(json!({"do": "alias", "email": account.email, "sendAsEmail": "studio@example.invalid", "displayName": "Studio", "verificationStatus": "accepted"}));
    assert_eq!(mail.list_sender_aliases(&account).unwrap()[0].email, "studio@example.invalid");

    let saved = mail.save_remote_draft(&account, &draft(&account)).unwrap();
    let again = mail.save_remote_draft(&account, &saved).unwrap();
    assert_eq!(code(mail.save_remote_draft(&account, &saved)), "cloud_save_not_started", "the draft has changed on Gmail");
    let listed = mail.list_remote_drafts(&account).unwrap();
    assert_eq!((listed.len(), listed[0].draft.subject.as_str()), (1, "Preventivo"));
    mail.send_remote_draft(&account, "Alba", message("bruno@example.invalid"), &again.id, &again.revision).unwrap();
    assert!(mail.list_remote_drafts(&account).unwrap().is_empty());

    mail.send(&account, "Alba", message("bruno@example.invalid")).unwrap();

    // What belongs to folders is refused, and does not go by IMAP.
    let known = Default::default();
    assert_eq!(code(mail.sync_with_policy(&account, &SyncRequest { max_bytes: None, known: &known })), "unsupported_capability");
    assert_eq!(code(mail.apply(&account, 1, RemoteAction::Archive)), "unsupported_capability");

    let state = bench.state();
    assert_eq!(state["connections"], before, "neither IMAP nor SMTP was tried");
    assert_eq!(state["problems"], json!([]));
    assert_eq!(state["outbox"].as_array().unwrap().iter().filter(|sent| sent["from"] == account.email.as_str()).map(|sent| sent["via"].clone()).collect::<Vec<_>>(), ["api", "api"]);
}

#[test]
fn a_sign_in_that_is_not_enough_says_what_is_missing() {
    let bench = Bench::new();
    let headers_only = over_api(bench.person("alba", &["metadata"]));
    let reader = over_api(bench.person("bruno", &["readonly"]));
    let mail = bench.mail();
    for account in [&headers_only, &reader] {
        assert_eq!(code(mail.check_login(account)), "gmail_permission_missing");
    }
    assert_eq!(code(mail.list_remote_drafts(&headers_only)), "gmail_permission_missing");
    assert_eq!(code(mail.save_remote_draft(&reader, &draft(&reader))), "cloud_save_not_started");
    assert!(bench.requests().is_empty(), "nothing is asked that the permission does not cover");

    let off = over_api(bench.person_in(900, "carla", &["modify"]));
    google().order(json!({"do": "disable", "project": "900"}));
    assert_eq!(code(bench.mail().check_login(&off)), "gmail_api_disabled");
    assert_eq!(bench.requests().len(), 1, "asking again would not help");

    let swapped = over_api(bench.person("dario", &["modify"]));
    google().order(json!({"do": "profile", "email": swapped.email, "shown": "altra@example.invalid"}));
    assert_eq!(code(bench.mail().check_login(&swapped)), "gmail_account_mismatch");
}

#[test]
fn only_the_effective_permissions_of_the_renewed_token_open_the_mailbox() {
    let bench = Bench::new();
    let account = over_api(bench.person("alba", &["modify", "metadata"]));
    let mail = bench.mail();
    mail.check_login(&account).unwrap();
    let before = bench.state();
    google().order(json!({"do": "expire", "email": account.email, "scopes": ["https://www.googleapis.com/auth/gmail.metadata"]}));
    assert_eq!(code(mail.check_login(&account)), "gmail_permission_missing");
    let after = bench.state();
    assert_eq!(after["renewals"].as_u64().unwrap(), before["renewals"].as_u64().unwrap() + 1);
    assert_eq!(after["requests"], json!([]), "the new token can read the profile but cannot run the mailbox");
    assert_eq!(after["connections"], before["connections"]);
}

#[test]
fn no_list_of_permissions_is_not_consent_to_move_or_watch_a_mailbox() {
    let bench = Bench::new();
    let account = over_api(bench.person("alba", &[]));
    let mail = bench.mail();
    let before = bench.state()["connections"].clone();
    assert_eq!(code(mail.check_login(&account)), "gmail_permission_missing");
    assert!(bench.requests().is_empty());
    assert_eq!(code(mail.watch(&account)), "idle_unsupported");
    assert_eq!(bench.state()["connections"], before);
}

#[test]
fn only_the_mailboxes_that_moved_change_their_way() {
    let bench = Bench::new();
    let moved = over_api(bench.person("alba", &["mail"]));
    let stays = bench.person("bruno", &["mail"]);
    let mail = bench.mail();
    // Only folders are searched for what was just sent: by identity the answer of the send names it.
    assert!(!mail.capabilities(&moved).find_sent);
    // The same address with an app password has IMAP and SMTP only.
    let password = Account { oauth_client_id: String::new(), ..moved.clone() };
    for account in [&stays, &password] {
        let can = mail.capabilities(account);
        assert!(can.sync && can.send && can.history && can.remote_actions && can.find_sent, "{}", account.email);
    }
    let new = Account { remote: Default::default(), ..moved };
    assert!(ProviderRegistry::initial(bench.root.clone()).capabilities(&new).find_sent, "in Qamille itself nobody moves");
}

// G05

#[test]
fn a_token_that_ran_out_is_renewed_once_for_everybody_who_waits() {
    let bench = Bench::new();
    let account = bench.person("alba", &["modify"]);
    let api = bench.api();
    read(&api, &account).unwrap();
    let renewals = bench.state()["renewals"].as_u64().unwrap();
    google().order(json!({"do": "expire", "email": account.email}));
    std::thread::scope(|scope| {
        for _ in 0..8 {
            scope.spawn(|| read(&api, &account).unwrap());
        }
    });
    let state = bench.state();
    assert_eq!(state["renewals"].as_u64().unwrap(), renewals + 1);
    let refused = state["requests"].as_array().unwrap().len();
    assert_eq!(refused, 8, "every one was asked again with the new token");
}

#[test]
fn a_new_token_refused_too_stops_that_mailbox_and_no_other() {
    let bench = Bench::new();
    let (account, other) = (over_api(bench.person("alba", &["modify"])), over_api(bench.person("bruno", &["modify"])));
    let mail = bench.mail();
    mail.list_labels(&account).unwrap();
    let renewals = bench.state()["renewals"].as_u64().unwrap();
    bench.fail(&account, "labels.list", json!({"error": "unauthorized", "times": 2}));
    assert_eq!(code(mail.list_labels(&account)), "sign_in_expired");
    let state = bench.state();
    assert_eq!((state["requests"].as_array().unwrap().len(), state["renewals"].as_u64().unwrap()), (2, renewals + 1));
    assert_eq!(code(mail.list_labels(&account)), "sign_in_expired");
    assert!(bench.requests().is_empty(), "it waits for the person");
    mail.list_labels(&other).unwrap();
    // By hand it is tried at once, and the mailbox goes on.
    mail.check_login(&account).unwrap();
    mail.list_labels(&account).unwrap();
}

#[test]
fn a_refused_renewal_also_stops_api_requests_before_the_move() {
    let bench = Bench::new();
    let account = bench.person("alba", &["mail"]);
    let mail = bench.mail();
    bench.fail(&account, "labels.list", json!({"error": "unauthorized", "times": 2}));
    assert_eq!(code(mail.list_labels(&account)), "sign_in_expired");
    let before = bench.state();
    assert_eq!(code(mail.list_remote_drafts(&account)), "sign_in_expired");
    assert_eq!(code(mail.list_sender_aliases(&account)), "sign_in_expired");
    let after = bench.state();
    assert_eq!(after["renewals"], before["renewals"]);
    assert_eq!(after["requests"], json!([]));
}

#[test]
fn calendar_and_contacts_open_with_the_mail_sign_in_when_their_own_is_missing_or_refused() {
    let bench = Bench::new();
    let mail_only = bench.person("alba", &["modify"]);
    let grant = |client: &str, scopes: &str| {
        let scopes: Vec<_> = scopes.split_whitespace().collect();
        google().order(json!({"do": "grant", "email": mail_only.email, "scopes": scopes, "client": client}))["refresh_token"].as_str().unwrap().to_owned()
    };
    let renewals = || bench.state()["renewals"].as_u64().unwrap();
    let calendar = |account: &Account, own: &str| oauth::service_tokens(account, "", own, oauth::CALENDAR_SCOPE);

    // The mail opens the mail alone: the person is asked, and Google is not asked at every reading.
    let before = renewals();
    assert!(calendar(&mail_only, "").unwrap().is_none());
    assert!(calendar(&mail_only, "").unwrap().is_none());
    assert_eq!(renewals(), before + 1);
    assert_eq!(calendar(&mail_only, "1//gone").err().unwrap(), oauth::SIGN_IN_EXPIRED);
    // A token of the application used before is no permission.
    google().order(json!({"do": "client", "id": "before.apps.googleusercontent.com", "secret": "", "project": "9"}));
    assert!(calendar(&mail_only, &grant("before.apps.googleusercontent.com", oauth::CALENDAR_SCOPE)).unwrap().is_none());

    // A sign-in for everything, which on another computer leaves only the mail's token.
    let client = mail_only.oauth_client_id.as_str();
    let everything = format!("{} {} {}", oauth::SCOPE, oauth::CALENDAR_SCOPE, oauth::CONTACTS_SCOPE);
    let account = Account { password: grant(client, &everything), ..mail_only.clone() };
    let mail = calendar(&account, "").unwrap().unwrap();
    assert!((3000..3600).contains(&mail.expires_in), "{mail:?}");
    let before = renewals();
    assert!(oauth::service_tokens(&account, "", "", oauth::CONTACTS_SCOPE).unwrap().unwrap().access == mail.access);
    assert_eq!(renewals(), before, "one token for all");
    for lost in ["1//gone".to_owned(), grant("before.apps.googleusercontent.com", &everything), grant(client, oauth::SCOPE)] {
        assert!(calendar(&account, &lost).unwrap().unwrap().access == mail.access);
    }

    // Its own token, while it is good, and an error that says nothing about the permission.
    assert!(calendar(&account, &grant(client, oauth::CALENDAR_SCOPE)).unwrap().unwrap().access != mail.access);
    let unknown = Account { oauth_client_id: "nobody.apps.googleusercontent.com".into(), ..account.clone() };
    assert!(calendar(&unknown, "1//gone").err().unwrap().contains("Contact the app developer"));

    // The calendar was refused the mail's token: the next one is new.
    oauth::forget_refused(&mail.access);
    let next = calendar(&account, "").unwrap().unwrap().access;
    assert!(next != mail.access);

    // The mail's sign-in has ended: the person is told that, and the mail's pause begins.
    oauth::forget_refused(&next);
    google().order(json!({"do": "revoke", "email": account.email}));
    assert_eq!(calendar(&account, "").err().unwrap(), oauth::SIGN_IN_EXPIRED);
    assert!(refused_sign_in::held(&account).is_some());
    assert_eq!(calendar(&account, "").err().unwrap(), oauth::SIGN_IN_EXPIRED);
}

#[test]
fn a_domain_that_says_no_is_not_asked_again() {
    let bench = Bench::new();
    let account = bench.person("alba", &["modify"]);
    bench.fail(&account, "labels.list", json!({"error": "policy"}));
    assert_eq!(code(read(&bench.api(), &account)), "gmail_domain_policy");
    assert_eq!(bench.requests().len(), 1);
}

#[test]
fn what_arrives_after_a_revocation_is_thrown_away() {
    let bench = Bench::new();
    let account = bench.person("alba", &["modify"]);
    let api = bench.api();
    read(&api, &account).unwrap();
    bench.fail(&account, "labels.list", json!({"hold": true}));
    std::thread::scope(|scope| {
        let late = scope.spawn(|| read(&api, &account));
        while bench.state()["held"] != 1 {
            std::thread::sleep(Duration::from_millis(5));
        }
        google().order(json!({"do": "revoke", "email": account.email}));
        assert_eq!(code(api.read(&Call::interactive(&account), Method::Profile, "/profile")), "sign_in_expired");
        // The answer was good when it left Google.
        google().order(json!({"do": "release"}));
        assert_eq!(code(late.join().unwrap()), "sign_in_expired");
    });
}

#[test]
fn the_log_names_no_mailbox_and_no_token() {
    let output = Command::new(std::env::current_exe().unwrap()).args(["--exact", "refused_in_every_way", "--nocapture"]).env(ALONE, "1").output().unwrap();
    let log = format!("{}\n{}", String::from_utf8_lossy(&output.stdout), String::from_utf8_lossy(&output.stderr));
    assert!(output.status.success() && log.contains("1 passed"), "{log}");
    for class in ["token", "domain_policy", "mailbox_limit", "project_limit", "passing"] {
        assert!(log.contains(&format!("Gmail API labels.list: {class} after ")), "{class} is not in the log: {log}");
    }
    for secret in ["ya29", "1//", "Bearer", "example.invalid", "googleusercontent", "http://"] {
        assert!(!log.contains(secret), "{secret} is in the log: {log}");
    }
}

/// Run by the test above, in a process of its own.
#[test]
fn refused_in_every_way() {
    if std::env::var_os(ALONE).is_none() {
        return;
    }
    let bench = Bench::new();
    for error in ["unauthorized", "policy", "userQuota", "projectQuota", "unavailable"] {
        let account = bench.person("alba", &["modify"]);
        bench.fail(&account, "labels.list", json!({"error": error, "times": 9}));
        let error = read(&bench.api(), &account).unwrap_err();
        assert!(!format!("{error:?}").contains(&account.email));
    }
}

// G06

const NAMES: [&str; 3] = ["From", "Subject", "Date"];

/// In the order of `ids`.
fn headers(api: &GmailApi, call: &Call, ids: &[String]) -> AppResult<Vec<Option<Value>>> {
    let mut found = vec![None; ids.len()];
    api.headers(call, ids, &NAMES, &mut |at, message| found[at] = message).map(|()| found)
}

#[test]
fn twenty_five_headers_travel_together_for_five_hundred_units() {
    let bench = Bench::new();
    let account = bench.person("alba", &["modify"]);
    let mut ids = bench.archive(&account, 24);
    ids.insert(7, "abc".into());
    let found = headers(&bench.api(), &bench.background(&account), &ids).unwrap();
    let requests = bench.requests();
    assert_eq!(batches(&requests), [25]);
    assert_eq!(requests.iter().map(|request| request["units"].as_u64().unwrap()).sum::<u64>(), 500);
    assert!(requests.iter().all(|request| request["format"] == "metadata"));
    for (index, (id, message)) in ids.iter().zip(&found).enumerate() {
        match message {
            Some(message) => assert_eq!((message["id"].as_str(), message["payload"]["headers"].as_array().unwrap().len()), (Some(id.as_str()), 3)),
            None => assert_eq!(index, 7, "only the one that is not on Gmail is missing"),
        }
    }
    assert_eq!(found.iter().filter(|message| message.is_none()).count(), 1);
}

#[test]
fn a_limit_shrinks_the_batch_and_every_message_still_comes() {
    let bench = Bench::new();
    let account = bench.person("alba", &["modify"]);
    let ids = bench.archive(&account, 100);
    bench.manual_time();
    bench.fail(&account, "messages.get", json!({"error": "userQuota"}));
    let found = headers(&bench.api(), &bench.background(&account), &ids).unwrap();
    assert!(ids.iter().zip(&found).all(|(id, message)| message.as_ref().is_some_and(|message| message["id"] == id.as_str())));
    let requests = bench.requests();
    // One part came back: 24 are good and are not asked again.
    assert_eq!(requests.len(), 101);
    assert_eq!(batches(&requests), [25, 12, 12, 12, 12, 15, 13]);
    let waited = bench.waited();
    assert!((1000..2000).contains(&waited), "first quota pause: {waited} ms");
}

#[test]
fn a_batch_refused_whole_or_cut_short_is_taken_up_again() {
    let bench = Bench::new();
    let account = bench.person("alba", &["modify"]);
    let ids = bench.archive(&account, 60);
    let api = bench.api();
    let whole = |how: Value| {
        bench.fail(&account, "batch", how);
        let found = headers(&api, &bench.background(&account), &ids[..25]).unwrap();
        assert!(found.iter().all(Option::is_some));
        (batches(&bench.requests()), bench.waited())
    };
    let (sizes, waited) = whole(json!({"error": "unavailable", "retryAfter": 20}));
    assert_eq!(sizes, [25], "nothing was read the first time");
    assert!((19_000..23_000).contains(&waited), "{waited}");
    let (sizes, waited) = whole(json!({"error": "tooMany", "retryAfter": 40}));
    assert_eq!(sizes, [12, 12, 1]);
    assert!((39_000..42_000).contains(&waited), "{waited}");

    bench.fail(&account, "messages.get", json!({"lost": true, "times": 3}));
    bench.fail(&account, "messages.get", json!({"error": "unavailable", "times": 2}));
    let found = headers(&api, &bench.background(&account), &ids).unwrap();
    assert!(found.iter().all(Option::is_some));
    assert_eq!(bench.requests().len(), 65);
}

#[test]
fn a_successful_part_does_not_buy_another_renewal_for_a_refused_part() {
    let bench = Bench::new();
    let account = bench.person("alba", &["modify"]);
    let ids = bench.archive(&account, 3);
    let before = bench.state()["renewals"].as_u64().unwrap();
    bench.fail(&account, "messages.get", json!({"error": "unauthorized", "times": 2}));
    bench.fail(&account, "messages.get", json!({"error": "unauthorized", "skip": 1}));
    let mut received = Vec::new();
    let result = bench.api().headers(&bench.background(&account), &ids, &NAMES, &mut |index, _| received.push(index));
    assert_eq!(code(result), "sign_in_expired");
    assert_eq!(received, [2, 1]);
    let state = bench.state();
    assert_eq!(state["renewals"].as_u64().unwrap(), before + 1);
    assert_eq!(batches(state["requests"].as_array().unwrap()), [3, 2]);
}

#[test]
fn a_batch_keeps_both_the_project_and_the_longer_mailbox_pause() {
    let bench = Bench::new();
    let account = bench.person_in(701, "alba", &["modify"]);
    let colleague = bench.person_in(701, "bruno", &["modify"]);
    let ids = bench.archive(&account, 3);
    bench.fail(&account, "messages.get", json!({"error": "tooMany", "retryAfter": 7200}));
    bench.fail(&account, "messages.get", json!({"error": "daily"}));
    assert_eq!(code(headers(&bench.api(), &bench.background(&account), &ids)), "gmail_api_paused");
    assert_eq!(code(read(&bench.api(), &colleague)), "gmail_api_paused");
    assert_eq!(bench.requests().len(), 3);
    bench.pass(3_601_000);
    read(&bench.api(), &colleague).unwrap();
    bench.requests();
    assert_eq!(code(read(&bench.api(), &account)), "gmail_api_paused");
    assert!(bench.requests().is_empty());
    bench.pass(3_600_000);
    read(&bench.api(), &account).unwrap();
}

#[test]
fn a_retry_after_longer_than_the_request_survives_a_restart() {
    let bench = Bench::new();
    let account = bench.person("alba", &["modify"]);
    bench.fail(&account, "labels.list", json!({"error": "unavailable", "retryAfter": 120}));
    assert!(read(&bench.api(), &account).is_err());
    bench.pass(60_000);
    assert_eq!(code(read(&bench.api(), &account)), "gmail_api_paused");
    assert_eq!(bench.requests().len(), 1);
    bench.pass(61_000);
    read(&bench.api(), &account).unwrap();
}

#[test]
fn a_pause_outlives_a_restart_and_only_touches_who_it_is_for() {
    let bench = Bench::new();
    let (account, colleague) = (bench.person_in(700, "alba", &["modify"]), bench.person_in(700, "bruno", &["modify"]));
    let stranger = bench.person("carla", &["modify"]);
    for account in [&account, &colleague, &stranger] {
        read(&bench.api(), account).unwrap();
    }
    bench.requests();

    bench.fail(&account, "labels.list", json!({"error": "tooMany", "retryAfter": 40}));
    let error = read(&bench.api(), &account).unwrap_err();
    assert_eq!((error.code, error.message.as_str()), ("gmail_api_paused", "Gmail limits the requests for this mailbox. Qamille can ask again in 1 min."));
    // Qamille started again.
    assert_eq!(code(read(&bench.api(), &account)), "gmail_api_paused");
    assert_eq!(bench.requests().len(), 1, "a pause of Google's is kept also for who asks by hand");
    read(&bench.api(), &colleague).unwrap();
    // Work that can wait does.
    bench.api().read(&bench.background(&account), Method::Labels, LABELS).unwrap();
    assert!((35_000..41_000).contains(&bench.waited()));

    let until = bench.clock.now() + 600_000;
    bench.fail(&account, "labels.list", json!({"error": "tooMany", "until": until}));
    assert!(read(&bench.api(), &account).unwrap_err().message.contains("in 10 min"), "the time is in Google's sentence");

    bench.fail(&colleague, "labels.list", json!({"error": "daily"}));
    bench.requests();
    for account in [&colleague, &account] {
        let error = read(&bench.api(), account).unwrap_err();
        assert!(error.message.contains("every mailbox of this Google project"), "{error}");
    }
    assert_eq!(bench.requests().len(), 1);
    read(&bench.api(), &stranger).unwrap();
}

#[test]
fn the_last_unit_of_a_mailbox_and_of_its_project_can_be_spent_only_once() {
    let bench = Bench::new();
    let account = bench.person_in(702, "alba", &["modify"]);
    let colleague = bench.person_in(702, "bruno", &["modify"]);
    let stranger = bench.person("carla", &["modify"]);
    let api = bench.api();
    let full_minute = [Method::Send; 60];
    api.pay(&Call::interactive(&account), &full_minute).unwrap();
    assert_eq!(code(read(&bench.api(), &account)), "gmail_api_paused");
    read(&api, &colleague).unwrap();

    // 199 full mailboxes and 6,000 units for Bruno make 1,200,000. No messages need to leave.
    for index in 1..199 {
        let other = Account { email: format!("other{index}@example.invalid"), ..account.clone() };
        api.pay(&Call::interactive(&other), &full_minute).unwrap();
    }
    let mut last = vec![Method::Send; 59];
    last.extend([Method::Labels; 98]);
    api.pay(&Call::interactive(&colleague), &last).unwrap();
    read(&api, &colleague).unwrap();
    let newcomer = bench.person_in(702, "dario", &["modify"]);
    assert!(read(&bench.api(), &newcomer).unwrap_err().message.contains("every mailbox of this Google project"));
    read(&api, &stranger).unwrap();
    assert_eq!(bench.requests().len(), 3);
    bench.pass(62_000);
    read(&api, &account).unwrap();
    read(&api, &newcomer).unwrap();
}

#[test]
fn two_processes_count_together_and_stay_within_the_quota() {
    let bench = Bench::new();
    let account = bench.person("alba", &["modify"]);
    let ids = bench.archive(&account, 200);
    std::thread::scope(|scope| {
        for _ in 0..2 {
            scope.spawn(|| assert!(headers(&bench.api(), &bench.background(&account), &ids).unwrap().iter().all(Option::is_some)));
        }
    });
    let requests = bench.requests();
    assert_eq!(requests.len(), 400);
    assert!(requests.iter().all(|request| request["status"] == 200), "Google never had to refuse");
    for first in &requests {
        let from = first["at"].as_i64().unwrap();
        // A second less than a minute: a request is counted when it leaves, and Google sees it when it arrives.
        let minute: u64 = requests.iter().filter(|request| (from..from + 59_000).contains(&request["at"].as_i64().unwrap())).map(|request| request["units"].as_u64().unwrap()).sum();
        // One batch may have been on its way while the other process moved the clock.
        assert!(minute <= 3000 + 500, "{minute} units in a minute: half of the quota is for who opens a message");
    }
    assert!(bench.waited() >= 60_000);
    read(&bench.api(), &account).unwrap();
    assert_eq!(bench.waited(), 0, "a person does not wait for the background");
}

#[test]
fn a_write_is_asked_once_whatever_the_answer() {
    let bench = Bench::new();
    let account = over_api(bench.person("alba", &["modify"]));
    let mail = bench.mail();
    bench.fail(&account, "drafts.create", json!({"error": "unavailable"}));
    let error = mail.save_remote_draft(&account, &draft(&account)).unwrap_err();
    assert!(error.code == "external" && error.message.starts_with("Gmail draft create failed; synchronize before retrying"), "{error:?}");
    assert_eq!(named(&bench.requests(), "drafts.create"), 1);

    // Accepted, and the answer lost.
    let saved = mail.save_remote_draft(&account, &draft(&account)).unwrap();
    bench.fail(&account, "drafts.send", json!({"lost": true}));
    let error = mail.send_remote_draft(&account, "Alba", message("bruno@example.invalid"), &saved.id, &saved.revision).unwrap_err();
    assert!(error.code == "external" && error.message.starts_with("Gmail did not confirm this message."), "{error:?}");
    let state = bench.state();
    assert_eq!(named(state["requests"].as_array().unwrap(), "drafts.send"), 1);
    assert_eq!(state["outbox"].as_array().unwrap().iter().filter(|sent| sent["from"] == account.email.as_str()).count(), 1);

    // Who has sent too much still reads, and the next message does not leave.
    let saved = mail.save_remote_draft(&account, &draft(&account)).unwrap();
    bench.fail(&account, "drafts.send", json!({"error": "sending", "until": bench.clock.now() + 3_600_000}));
    assert_eq!(code(mail.send_remote_draft(&account, "Alba", message("bruno@example.invalid"), &saved.id, &saved.revision)), "delivery_not_started");
    bench.requests();
    let AppError { code, message } = mail.send_remote_draft(&account, "Alba", message("bruno@example.invalid"), &saved.id, &saved.revision).unwrap_err();
    assert_eq!((code, message.as_str()), ("delivery_not_started", "Gmail limits what this mailbox can send. Qamille can ask again in 60 min."));
    let requests = bench.requests();
    assert_eq!((named(&requests, "drafts.update"), named(&requests, "drafts.send")), (0, 0), "the draft stays as it was");
}

#[test]
fn the_bytes_of_the_api_and_of_imap_have_an_allowance_each() {
    let bench = Bench::new();
    let account = bench.person("alba", &["modify"]);
    let api = bench.api();
    read(&api, &account).unwrap();
    api.read(&bench.background(&account), Method::Labels, LABELS).unwrap();
    let ledger = rusqlite::Connection::open(bench.root.join("gmail-api.sqlite3")).unwrap();
    let bytes: i64 = ledger.query_row("SELECT SUM(bytes) FROM downloads", [], |row| row.get(0)).unwrap();
    let shown: u64 = bench.requests().iter().map(|request| request["bytes"].as_u64().unwrap()).sum();
    assert!(bytes as u64 > shown, "{bytes} bytes counted: the answers alone are {shown}, and their headers count too");
    assert!(!bench.root.join("gmail-downloads.sqlite3").exists(), "IMAP has spent nothing");

    ledger.execute("UPDATE downloads SET bytes = 2000000000", []).unwrap();
    let error = api.read(&bench.background(&account), Method::Labels, LABELS).unwrap_err();
    assert_eq!((error.code, error.message.as_str()), ("gmail_api_paused", "Gmail background downloads are paused for the daily limit. They will resume automatically."));
    assert!(bench.requests().is_empty());
    read(&api, &account).unwrap();
    Budget::for_test(&bench.root, &account.email, 1000, chrono::Utc::now().timestamp()).reserve(1000).unwrap();

    // Without the count, what nobody asked for stops.
    let blind = GmailApi::for_test(&bench.root.join("missing"), bench.clock.clone());
    assert_eq!(code(blind.read(&bench.background(&account), Method::Labels, LABELS)), "gmail_api_paused");
    read(&blind, &account).unwrap();
}

#[test]
fn work_that_is_cancelled_stops_before_the_next_request() {
    let bench = Bench::new();
    let account = bench.person("alba", &["modify"]);
    bench.going.store(true, Ordering::SeqCst);
    assert_eq!(code(bench.api().read(&bench.background(&account), Method::Labels, LABELS)), "cancelled");
    assert!(bench.requests().is_empty());
}
