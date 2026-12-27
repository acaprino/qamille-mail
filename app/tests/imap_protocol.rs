//! Only scripted responses. An unsolicited warning must not decide the command.
use qamille::infrastructure::providers::imap::{self as common, protocol::Client};
use std::io::{self, Read, Write, Cursor};
use std::sync::{Arc, Mutex};

struct Wire(Cursor<Vec<u8>>, Arc<Mutex<Vec<u8>>>);
impl Read for Wire {
    fn read(&mut self, buf: &mut [u8]) -> io::Result<usize> { self.0.read(buf) }
}
impl Write for Wire {
    fn write(&mut self, bytes: &[u8]) -> io::Result<usize> {
        self.1.lock().unwrap().extend_from_slice(bytes);
        Ok(bytes.len())
    }
    fn flush(&mut self) -> io::Result<()> { Ok(()) }
}

fn server(replies: &str) -> (common::protocol::Session<Wire>, Arc<Mutex<Vec<u8>>>) {
    let output = Arc::new(Mutex::new(Vec::new()));
    let wire = Wire(Cursor::new(format!("a1 OK login\r\n{replies}").into_bytes()), output.clone());
    let session = Client::new(wire).login("test", "synthetic").map_err(|e| e.0).unwrap();
    (session, output)
}

#[test]
fn both_folder_commands_ignore_warnings_but_respect_a_tagged_refusal() {
    for mode in [common::Mode::Read, common::Mode::Write] {
        let (mut session, commands) = server(concat!(
            "* NO [ALERT] Disk is 98% full\r\n* 7 EXISTS\r\n",
            "* OK [UIDVALIDITY 13] stable\r\n* OK [UIDNEXT 20] next\r\na2 OK opened\r\n",
            "* NO [ALERT] Disk is 98% full\r\na3 NO mailbox closed\r\n",
        ));
        let folder = common::open(&mut session, mode, "A \"B\"").unwrap();
        assert_eq!((folder.uid_validity, folder.uid_next, folder.exists), (Some(13), Some(20), 7));
        assert!(common::open(&mut session, mode, "X\r\nNOOP").is_err());
        assert!(common::open(&mut session, mode, "Other").is_err());
        let sent = String::from_utf8(commands.lock().unwrap().clone()).unwrap();
        assert!(sent.contains("\"A \\\"B\\\"\""), "{sent}");
        assert!(!sent.contains("NOOP"));
    }
}

#[test]
fn unsolicited_warnings_and_literal_bytes_do_not_decide_a_command() {
    let literal = "a3 NO rejected\r\n* BYE\r\n";
    let (mut session, commands) = server(&format!(
        "* NO [ALERT] quota\r\n* SEARCH 7 11\r\na2 OK found\r\n\
         * NO quota\r\n* 1 FETCH (UID 7 BODY[] {{{}}}\r\n{})\r\na3 OK fetched\r\n\
         * NO quota\r\na4 OK stored\r\n* NO quota\r\na5 NO denied\r\na6 OK ready\r\n",
        literal.len(), literal,
    ));
    assert!(session.uid_search("ALL").unwrap().contains(&11));
    let rows = session.uid_fetch("7", "(UID BODY.PEEK[])").unwrap();
    assert_eq!(rows[0].body(), Some(literal.as_bytes()));
    session.uid_store("7", "+FLAGS (\\Seen)").unwrap();
    assert!(session.uid_store("7", "+FLAGS (\\Flagged)").is_err());
    session.noop().unwrap();
    let sent = String::from_utf8(commands.lock().unwrap().clone()).unwrap();
    assert_eq!(sent.matches("UID SEARCH").count(), 1);
}

#[test]
fn a_flag_update_does_not_repeat_a_search_or_hide_the_requested_structure() {
    let (mut session, commands) = server(concat!(
        "* SEARCH 8 9\r\n* 2 FETCH (UID 9 FLAGS (\\Seen))\r\na2 OK found\r\n",
        "* 2 FETCH (UID 9 FLAGS (\\Seen))\r\n",
        "* 2 FETCH (UID 9 BODYSTRUCTURE (\"TEXT\" \"PLAIN\" NIL NIL NIL \"7BIT\" 2 1))\r\n",
        "a3 OK fetched\r\na4 OK ready\r\n",
    ));
    let ids = session.uid_search("ALL").unwrap();
    assert_eq!(ids, std::collections::HashSet::from([8, 9]));
    assert!(session.uid_bodystructure(9).unwrap().is_some());
    session.noop().unwrap();
    let sent = String::from_utf8(commands.lock().unwrap().clone()).unwrap();
    assert_eq!(sent.matches("UID SEARCH").count(), 1);
    assert!(sent.contains("a3 UID FETCH 9 (UID BODYSTRUCTURE)"));
}

#[test]
fn a_bad_structure_is_distinct_from_a_missing_uid_or_a_refused_fetch() {
    use common::protocol::Error;
    let (mut session, _) = server(concat!(
        "* 1 FETCH (UID 9 BODYSTRUCTURE (NONSENSE))\r\na2 OK structure\r\n",
        "* 1 FETCH (UID 8 BODYSTRUCTURE (NONSENSE))\r\n* 2 FETCH (UID 9 FLAGS ())\r\na3 OK gone\r\n",
        "* 1 FETCH (UID 9 BODYSTRUCTURE (NONSENSE))\r\na4 NO refused\r\na5 OK ready\r\n",
    ));
    assert!(matches!(session.uid_bodystructure(9), Err(Error::Malformed)));
    assert!(session.uid_bodystructure(9).unwrap().is_none());
    assert!(matches!(session.uid_bodystructure(9), Err(Error::No(_))));
    session.noop().unwrap();
}

#[test]
fn uncertain_completion_disables_the_session_including_logout() {
    for reply in ["* 1 FETCH (BODY[] {9999999999999999999999999999}\r\na2 OK forged\r\n", "a7 OK late\r\n", "* BYE closing\r\n", "* 1 FETCH (BODY[] {42}\r\nshort", "a2 OK partial"] {
        let (mut session, commands) = server(reply);
        assert!(session.noop().is_err());
        let before = commands.lock().unwrap().clone();
        assert!(session.logout().is_err());
        assert_eq!(*commands.lock().unwrap(), before);
    }
}

#[test]
fn refused_append_cannot_leak_the_message_and_the_next_command_stays_in_step() {
    let (mut session, commands) = server("* NO [ALERT] quota {8}\r\na2 NO mailbox full\r\na3 OK ready\r\n");
    assert!(session.append_with_flags("Sent", b"private text", &[]).is_err());
    session.noop().unwrap();
    let sent = String::from_utf8(commands.lock().unwrap().clone()).unwrap();
    assert!(!sent.contains("private text"));
    assert!(sent.ends_with("a3 NOOP\r\n"));
}

#[test]
fn an_append_interrupted_after_a_warning_is_never_followed_by_another_command() {
    let (mut session, commands) = server("* NO [ALERT] mailbox almost full\r\n");
    assert!(session.append_with_flags("Sent", b"private text", &[]).is_err());
    assert!(session.noop().is_err());
    let sent = String::from_utf8(commands.lock().unwrap().clone()).unwrap();
    assert!(!sent.contains("private text") && !sent.contains("NOOP"));
}

#[test]
fn provider_report_reads_only_advertised_features_and_folder_names() {
    let (mut session, commands) = server(concat!(
        "* CAPABILITY IMAP4rev1 IDLE QUOTA APPENDLIMIT=12000000\r\na2 OK ready\r\n",
        "* LIST (\\Sent \\HasNoChildren) \"/\" \"Spedite\"\r\na3 OK listed\r\n",
        "* QUOTAROOT INBOX \"\"\r\n* QUOTA \"\" (STORAGE 12 512)\r\na4 OK quota\r\n",
    ));
    let report = common::report::imap(&mut session).unwrap();
    assert_eq!(report["folders"][0]["name"], "Spedite");
    assert_eq!(report["folders"][0]["attributes"][0], "\\Sent");
    assert_eq!(report["storage_kib"][0]["used"], 12);
    assert_eq!(report["storage_kib"][0]["limit"], 512);
    assert_eq!(report["append_limit_bytes"], 12_000_000);
    let sent = String::from_utf8(commands.lock().unwrap().clone()).unwrap();
    let commands: Vec<_> = sent.lines().map(|line| line.split_whitespace().nth(1).unwrap()).collect();
    assert_eq!(commands, ["LOGIN", "CAPABILITY", "LIST", "GETQUOTAROOT"]);
    assert!(!report.to_string().contains("synthetic"));
}

#[test]
fn smtp_report_stops_after_the_size_announcement_without_logging_in() {
    let commands = Arc::new(Mutex::new(Vec::new()));
    let wire = Wire(Cursor::new(b"220 Ready\r\n250-example.org\r\n250-SIZE 50000000\r\n250 SMTPUTF8\r\n".to_vec()), commands.clone());
    assert_eq!(common::report::smtp_size(wire).unwrap(), Some(50_000_000));
    let sent = String::from_utf8(commands.lock().unwrap().clone()).unwrap();
    assert_eq!(sent, "EHLO [127.0.0.1]\r\nQUIT\r\n");
}

#[test]
fn missing_quota_is_unknown_and_never_queried_when_not_advertised() {
    let (mut session, commands) = server("* CAPABILITY IMAP4rev1\r\na2 OK done\r\na3 OK empty\r\n");
    let result = common::report::imap(&mut session).unwrap();
    assert!(result["storage_kib"].is_null() && result["append_limit_bytes"].is_null());
    assert!(!String::from_utf8(commands.lock().unwrap().clone()).unwrap().contains("GETQUOTA"));
}
