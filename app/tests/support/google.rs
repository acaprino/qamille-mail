//! The Google of the tests (desktop/tests/support/fake-google/serve.mjs), a program of its own: one mailbox seen
//! through the Gmail API, IMAP and SMTP. It ends with the test.
#![allow(dead_code)]
use serde_json::Value;
use std::io::{BufRead, BufReader};
use std::process::{Child, Command, Stdio};

pub struct Google {
    /// Its input stays open for as long as this lives: when it closes, the program ends.
    _program: Child,
    ports: Value,
}

impl Google {
    /// In clear, or with TLS when `arguments` name a certificate.
    pub fn start(arguments: &[&str]) -> Self {
        let script = concat!(env!("CARGO_MANIFEST_DIR"), "/../desktop/tests/support/fake-google/serve.mjs");
        let mut program = Command::new("node").arg(script).args(arguments).stdin(Stdio::piped()).stdout(Stdio::piped()).spawn().expect("the Google of the tests runs on Node");
        let mut line = String::new();
        BufReader::new(program.stdout.take().unwrap()).read_line(&mut line).unwrap();
        Self { _program: program, ports: serde_json::from_str(&line).expect("the Google of the tests says its ports") }
    }

    /// `https`, `imap`, `smtp` or `submission`.
    pub fn port(&self, name: &str) -> u16 {
        self.ports[name].as_u64().unwrap() as u16
    }

    /// An order of serve.mjs, and its answer.
    pub fn order(&self, order: Value) -> Value {
        let agent: ureq::Agent = ureq::Agent::config_builder().http_status_as_error(false).build().into();
        let mut answer = agent.post(format!("http://127.0.0.1:{}", self.port("control"))).send_json(&order).unwrap();
        let (status, body) = (answer.status(), answer.body_mut().with_config().limit(1 << 30).read_json::<Value>().unwrap());
        assert_eq!(status, 200, "{order}: {body}");
        body
    }
}
