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
