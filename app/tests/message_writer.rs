//! Exercise the real adapters up to the transport boundary. No mail is sent.
use qamille::{
    domain::{attached_message, mail_export, message::Message},
    mail::{self, Outgoing},
    model::{Account, Attachment, Email},
};
use std::path::PathBuf;

fn sender() -> Account {
    Account { email: "ada@example.invalid".into(), ..Default::default() }
}

fn letter() -> Outgoing {
    Outgoing {
        from_alias: None,
        message_id: Some("<letter@example.invalid>".into()),
        to: vec!["mia@example.invalid".into()],
        cc: vec![],
        bcc: vec!["private@example.invalid".into()],
        subject: "Città e dintorni".into(),
        body: "Testo".into(),
        html: None,
        in_reply_to: None,
        references: vec![],
        attachments: vec![],
    }
}

#[test]
fn blind_recipients_stay_in_the_smtp_envelope_but_reach_the_draft_api() {
    let account = sender();
    let mut out = letter();
    out.to.clear();
    out.bcc.push(r#""Rossi, Mario" <other@example.invalid>"#.into());
    for message in [
        mail::build_message(&account, "Ada", &out).unwrap(),
        mail::build_delivery(&account, "Ada", &out).unwrap(),
    ] {
        let recipients = message.envelope().to().iter().map(ToString::to_string).collect::<Vec<_>>();
        assert_eq!(recipients, ["private@example.invalid", "other@example.invalid"]);
        let raw = message.formatted();
        let parsed = Message::parse(&raw).unwrap();
        assert!(parsed.header("Bcc").is_none());
        assert!(parsed.draft_key().is_none());
        let serialized = String::from_utf8_lossy(&raw);
        assert!(!serialized.contains("private@example.invalid"));
        assert!(!serialized.contains("other@example.invalid"));
    }
    for (bytes, key) in [
        (mail::cloud_draft(&account, "Ada", &out, "draft-23").unwrap(), Some("draft-23")),
        (mail::cloud_delivery(&account, "Ada", &out).unwrap(), None),
    ] {
        let message = Message::parse(&bytes).unwrap();
        let bcc = message.header("Bcc").unwrap();
        assert!(bcc.contains("private@example.invalid"));
        assert!(bcc.contains("other@example.invalid"));
        assert_eq!(message.draft_key(), key);
        assert_eq!(message.message_id(), Some("letter@example.invalid"));
        assert_eq!(message.subject(), Some(out.subject.as_str()));
    }
}

#[test]
fn draft_keys_are_optional_single_headers_and_older_keys_still_import() {
    let account = sender();
    let mut out = letter();
    out.bcc.clear();
    let raw = mail::cloud_draft(&account, "Ada", &out, "").unwrap();
    let message = Message::parse(&raw).unwrap();
    assert!(message.header("Bcc").is_none());
    assert!(message.draft_key().is_none());
    assert!(mail::cloud_draft(&account, "Ada", &out, "key\r\nUnexpected: value").is_err());
    for name in ["X-Qemille-Draft-Id", "X-Sparklone-Draft-Id"] {
        let raw = format!("From: Ada <ada@example.invalid>\r\n{name}: old-23\r\n\r\nTesto");
        assert_eq!(Message::parse(raw.as_bytes()).unwrap().draft_key(), Some("old-23"));
    }
}

#[test]
fn reply_keeps_the_thread_and_checks_the_alias_before_opening_files() {
    let mut out = letter();
    out.references = vec!["root@example.invalid".into(), "<mid@example.invalid>".into()];
    out.in_reply_to = Some("parent@example.invalid".into());
    let bytes = mail::build_delivery(&sender(), "Rossi, Ada", &out).unwrap().formatted();
    let email = Message::parse(&bytes).unwrap().email(4, 1);
    assert_eq!(email.from_name, "Rossi, Ada");
    assert_eq!(email.in_reply_to, "parent@example.invalid");
    assert_eq!(email.references, ["root@example.invalid", "mid@example.invalid", "parent@example.invalid"]);
    assert_eq!(email.body, "Testo");
    out.from_alias = Some("unknown@example.invalid".into());
    out.attachments.push("no-such-directory/missing.pdf".into());
    let error = mail::build_delivery(&sender(), "Ada", &out).unwrap_err();
    assert!(error.contains("sender configured"));
    out.from_alias = None;
    assert!(mail::cloud_delivery(&sender(), "Ada", &out).unwrap_err().contains("missing.pdf"));
}

#[test]
fn editable_html_and_certified_mail_keep_data_urls_both_delivery_paths_use_one_cid() {
    let picture = "data:image/png;base64,UElYRUxT";
    let html = format!(r#"<p>Testo</p><img src="{picture}"><img src='{picture}'><p>src="{picture}"</p>"#);
    let mut out = letter();
    out.html = Some(html.clone());
    out.bcc.clear();
    let account = sender();
    for bytes in [
        mail::cloud_draft(&account, "Ada", &out, "editable").unwrap(),
        mail::build_message(&account, "Ada", &out).unwrap().formatted(),
    ] {
        let message = Message::parse(&bytes).unwrap();
        assert_eq!(message.html().unwrap().trim_end(), html);
        assert_eq!(message.files().count(), 0);
    }
    for bytes in [
        mail::cloud_delivery(&account, "Ada", &out).unwrap(),
        mail::build_delivery(&account, "Ada", &out).unwrap().formatted(),
    ] {
        let message = Message::parse(&bytes).unwrap();
        let text = message.html().unwrap();
        let files = message.files().collect::<Vec<_>>();
        assert_eq!(files.len(), 1);
        assert_eq!(files[0].bytes().as_ref(), b"PIXELS");
        let cid = format!("cid:{}", files[0].content_id().unwrap());
        assert_eq!(text.matches(&cid).count(), 2);
        assert!(text.contains(&format!(r#"<p>src="{picture}"</p>"#)));
    }
}

struct Folder(PathBuf);
impl Folder {
    fn new() -> Self {
        // Tests run in parallel in one process, and the clock of a Windows runner can give the same nanosecond twice:
        // a counter keeps every folder's name its own.
        static NEXT: std::sync::atomic::AtomicUsize = std::sync::atomic::AtomicUsize::new(0);
        let n = NEXT.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
        let stamp = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap();
        let path = std::env::temp_dir().join(format!("qamille-writer-{}-{}-{n}", std::process::id(), stamp.as_nanos()));
        std::fs::create_dir(&path).unwrap();
        Self(path)
    }

    fn put(&self, relative: &str, bytes: &[u8]) -> String {
        let path = self.0.join(relative);
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::fs::write(&path, bytes).unwrap();
        path.to_string_lossy().into_owned()
    }
}
impl Drop for Folder {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}

#[test]
fn forwarded_files_retain_their_order_names_and_original_bytes() {
    let root = Folder::new();
    let mut out = letter();
    let invoice = attached_message::files(include_bytes!("messages/fattura.eml")).unwrap().remove(0);
    out.html = Some("<p>Testo</p>".into());
    out.attachments = vec![
        root.put("one/nota.txt", b"prima"),
        root.put("two/nota.txt", b"dopo!"),
        root.put("special/fattura.xml.p7m", &invoice.1),
        root.put("special/testo.txt", b"Citt\xe0"),
    ];
    let raw = mail::build_delivery(&sender(), "Ada", &out).unwrap().formatted();
    let message = Message::parse(&raw).unwrap();
    assert_eq!(message.html().unwrap().trim_end(), "<p>Testo</p>");
    assert_eq!(attached_message::files(&raw).unwrap(), [
        ("nota.txt".into(), b"prima".to_vec()),
        ("nota.txt".into(), b"dopo!".to_vec()),
        invoice,
        ("testo.txt".into(), b"Citt\xe0".to_vec()),
    ]);
}

#[test]
fn seven_bit_messages_are_nested_and_binary_eml_is_preserved_as_a_file() {
    let root = Folder::new();
    let mut out = letter();
    let clean = b"From: a@example.invalid\r\nSubject: Avviso\r\n\r\nTesto\r\n";
    let binary = b"Subject: X\r\n\r\n\xff\0";
    out.attachments = vec![root.put("avviso.eml", clean), root.put("binary.eml", binary)];
    let raw = mail::build_message(&sender(), "Ada", &out).unwrap().formatted();
    let message = Message::parse(&raw).unwrap();
    let parts: Vec<_> = message.files().collect();
    assert_eq!(parts.len(), 2);
    assert_eq!(parts[0].mime(), "message/rfc822");
    assert_eq!(Message::parse(&parts[0].bytes()).unwrap().subject(), Some("Avviso"));
    assert_eq!(parts[1].mime(), "application/octet-stream");
    assert_eq!(parts[1].bytes().as_ref(), binary);
}

#[test]
fn an_attached_message_stays_a_message_with_long_lines_and_through_the_gmail_api_with_any_bytes() {
    let root = Folder::new();
    let line = |count: usize| format!("Subject: Rapporto\r\nContent-Transfer-Encoding: base64\r\n\r\n{}\r\n", "Q".repeat(count));
    let files: [(&str, Vec<u8>); 6] = [
        ("base64.eml", line(76).into()),
        ("limite.eml", line(998).into()),
        ("accenti.eml", "Subject: Rapporto\r\n\r\nPerché è così\r\n".into()),
        ("lunga.eml", line(999).into()),
        ("unix.eml", "Subject: Rapporto\n\nTesto\n".into()),
        ("nullo.eml", b"Subject: Rapporto\r\n\r\n\xff\0\r\n".to_vec()),
    ];
    let mut out = letter();
    out.attachments = files.iter().map(|(name, bytes)| root.put(name, bytes)).collect();
    let account = sender();
    let kinds = |raw: &[u8]| {
        let message = Message::parse(raw).unwrap();
        let kept: Vec<_> = message.files().map(|file| (file.name(), file.bytes().into_owned())).collect();
        assert_eq!(kept, files.iter().map(|(name, bytes)| (name.to_string(), bytes.clone())).collect::<Vec<_>>());
        message.files().map(|file| file.mime()).collect::<Vec<_>>()
    };
    let (message, file) = ("message/rfc822", "application/octet-stream");
    for raw in [mail::build_message(&account, "Ada", &out), mail::build_delivery(&account, "Ada", &out)] {
        assert_eq!(kinds(&raw.unwrap().formatted()), [message, message, file, file, file, file]);
    }
    for raw in [mail::cloud_draft(&account, "Ada", &out, "draft-1"), mail::cloud_delivery(&account, "Ada", &out)] {
        assert_eq!(kinds(&raw.unwrap()), [message; 6]);
    }
}

#[test]
fn local_export_preserves_date_and_declared_type_and_refuses_a_missing_payload() {
    let email = Email {
        from_addr: sender().email,
        to: vec!["mia@example.invalid".into()],
        subject: "Archivio".into(),
        message_id: "<sample@example.invalid>".into(),
        date: 1_700_000_000,
        body: "Testo".into(),
        attachments: vec![Attachment {
            name: "prova.pdf".into(), mime: "application/pdf".into(), ..Default::default()
        }],
        ..Default::default()
    };
    assert!(mail_export::eml(&email, vec![]).is_err());
    let bytes = mail_export::eml(&email, vec![b"pdf".to_vec()]).unwrap();
    let message = Message::parse(&bytes).unwrap();
    assert_eq!(message.email(1, 1).date, email.date);
    assert_eq!(message.message_id(), Some("sample@example.invalid"));
    assert_eq!(message.files().next().unwrap().mime(), "application/pdf");
}
