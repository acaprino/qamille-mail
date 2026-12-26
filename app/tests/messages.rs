//! Synthetic mail only. Check both the bytes a user can take away and the
//! words the application can find, including a real SQLite FTS round trip.
use qamille::{
    domain::{attached_message, mail_identity::assign_attachment_ids, message::{Message, Size}, pec},
    infrastructure::{lexical_index, mail, mail_index_source},
    model::{Account, Attachment, Email, Store},
};
use std::path::PathBuf;

const DUPLICATES: &[u8] = include_bytes!("messages/omonimi.eml");
const PICTURE: &[u8] = include_bytes!("messages/immagine.eml");
const INVOICE: &[u8] = include_bytes!("messages/fattura.eml");
const TEXT: &[u8] = include_bytes!("messages/testo.eml");
const NAMES: &[u8] = include_bytes!("messages/nomi.eml");
const ENVELOPE: &[u8] = include_bytes!("messages/busta.eml");

struct Scratch(PathBuf);
impl Scratch {
    fn new(case: &str) -> Self {
        let path = std::env::temp_dir().join(format!("qamille-mime-{case}-{}", std::process::id()));
        std::fs::create_dir(&path).unwrap();
        Self(path)
    }
}
impl Drop for Scratch {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}

fn indexed(raw: &[u8]) -> Email {
    let source = Email { id: 7, account_id: 2, folder: "Inbox".into(), ..Default::default() };
    mail_index_source::parse_content(raw, &source).unwrap().email
}

#[test]
fn same_name_type_and_size_keep_their_own_bytes_in_each_reader() {
    let dir = Scratch::new("order");
    let mut saved = mail::parse_message(DUPLICATES, 7, 2, &dir.0).unwrap();
    let mut listed = saved.clone();
    listed.attachments[0].id = 83;
    listed.attachments[1].id = 26;
    assign_attachment_ids(&listed, &mut saved.attachments);
    let forward = attached_message::files(DUPLICATES).unwrap();
    let search = indexed(DUPLICATES);
    assert_eq!(saved.attachments.len(), 2);
    assert_eq!(search.attachments.len(), 2);
    assert_eq!(forward.len(), 2);
    for (i, (id, word)) in [(83, "rosso"), (26, "verde")].into_iter().enumerate() {
        let file = &saved.attachments[i];
        assert_eq!(file.id, id);
        assert_eq!(file.name, "nota.txt");
        assert_eq!(file.size, 5);
        assert_eq!(std::fs::read(file.path.as_ref().unwrap()).unwrap(), word.as_bytes());
        assert_eq!(forward[i].1, word.as_bytes());
        assert_eq!(attached_message::nested(DUPLICATES, &[i as u32]).unwrap().1, word.as_bytes());
        assert_eq!(search.attachments[i].inline_text.as_deref(), Some(word));
    }
}

#[test]
fn a_cid_picture_has_the_same_name_and_contents_for_display_forwarding_and_indexing() {
    let email = Message::parse(PICTURE).unwrap().email(7, 2);
    assert!(email.body_html.contains("cid:logo@example.invalid"));
    let ids = ["missing@example.invalid".into(), "logo@example.invalid".into()];
    let pictures = attached_message::pictures(PICTURE, &ids, 1024);
    assert_eq!(pictures.len(), 1);
    assert_eq!(pictures[0].0, ids[1]);
    assert!(pictures[0].1.starts_with(b"GIF89a"));
    let files = attached_message::files(PICTURE).unwrap();
    assert_eq!(files.len(), 1);
    assert_eq!(files[0].0, "attachment.gif");
    assert_eq!(email.attachments[0].name, files[0].0);
    assert_eq!(files[0].1, pictures[0].1);
    let index = mail_index_source::parse_content(PICTURE, &email).unwrap();
    assert_eq!(index.email.attachments[0].name, files[0].0);
    assert_eq!(index.media[0].bytes, files[0].1);
}

#[test]
fn a_signed_invoice_is_found_by_words_only_in_the_xml_after_the_source_is_evicted() {
    let root = Scratch::new("invoice");
    let mut email = indexed(INVOICE);
    let query = "ViolettaQuarantadue";
    assert!(!email.subject.contains(query) && !email.body.contains(query));
    assert!(email.attachments[0].inline_text.as_ref().unwrap().contains(query));
    let files = attached_message::files(INVOICE).unwrap();
    assert_eq!(files[0].0, "fattura.xml.p7m");
    assert!(files[0].1.starts_with(&[0x30]));
    assert_eq!(files[0].1.len() as u64, email.attachments[0].size);
    lexical_index::write(&root.0, &email, None).unwrap();

    // Remove every other possible source of a match before searching the index.
    email.search_index.version = 3;
    email.search_index.content_hash.clone_from(&email.remote_content_hash);
    email.remote_only = true;
    email.attachments[0].inline_text = None;
    let mut store = Store::default();
    store.accounts.push(Account { id: 2, ..Default::default() });
    store.emails.push(email);
    let search = |word| lexical_index::search(&root.0, &store, word, Some(2), 0, "").unwrap().unwrap();
    assert_eq!(search(query), [7]);
    assert!(search("ViolettaCinquantadue").is_empty());
}

#[test]
fn latin1_keeps_the_file_bytes_and_indexes_readable_text() {
    let dir = Scratch::new("text");
    let email = mail::parse_message(TEXT, 7, 2, &dir.0).unwrap();
    let file = &email.attachments[0];
    assert_eq!(file.size, 5);
    assert_eq!(std::fs::read(file.path.as_ref().unwrap()).unwrap(), b"Citt\xe0");
    assert_eq!(attached_message::files(TEXT).unwrap()[0].1, b"Citt\xe0");
    assert_eq!(indexed(TEXT).attachments[0].inline_text.as_deref(), Some("Città"));
}

#[test]
fn inner_certificate_data_cannot_supply_the_outer_envelope() {
    let envelope = pec::open(ENVELOPE).unwrap();
    assert_eq!(envelope.info.kind, pec::PecKind::Certified);
    assert!(envelope.info.identifier.is_empty());
    assert_eq!(envelope.info.reference, "esterno@example.invalid");
    let outer = attached_message::parse(ENVELOPE).unwrap();
    assert_eq!(outer.attachments.len(), 1);
    assert!(outer.attachments[0].message);
    let inner = attached_message::parse(&envelope.inner.unwrap()).unwrap();
    assert_eq!(inner.attachments[0].name, "daticert.xml");
}

#[test]
fn the_previous_name_of_an_unnamed_file_still_opens_it() {
    let mut email = Message::parse(PICTURE).unwrap().email(7, 2);
    let original = Email {
        id: 7,
        attachments: vec![Attachment { id: 45, name: "attachment".into(), mime: "image/gif".into(), ..Default::default() }],
        ..Default::default()
    };
    assign_attachment_ids(&original, &mut email.attachments);
    assert_eq!(email.attachments[0].id, 45);
}

#[test]
fn an_ambiguous_partial_list_does_not_hand_out_the_first_file_twice() {
    let old = Email {
        id: 8,
        attachments: vec![Attachment { id: 72, name: "nota.txt".into(), mime: "text/plain".into(), ..Default::default() }],
        ..Default::default()
    };
    let mut files = Message::parse(DUPLICATES).unwrap().email(8, 2).attachments;
    assign_attachment_ids(&old, &mut files);
    assert!(files.iter().all(|file| file.id != 72));
    assert_ne!(files[0].id, files[1].id);
}

#[test]
fn only_spaces_between_encoded_words_are_removed() {
    let files = attached_message::files(NAMES).unwrap();
    assert_eq!(files[0], ("Perché no.txt".to_owned(), b"?= =?".to_vec()));
    assert_eq!(files[1].0, "Città nuova.txt");
    assert_eq!(files[2].0, "due  spazi.txt");
}

#[test]
fn three_imap_servers_and_the_original_agree_on_the_files() {
    use imap_proto::{AttributeValue, Response};
    for (server, mut responses) in [
        ("Dovecot 2.3", &include_bytes!("messages/dovecot-2.3.imap")[..]),
        ("Dovecot 2.4", &include_bytes!("messages/dovecot-2.4.imap")[..]),
        ("Cyrus 3.8", &include_bytes!("messages/cyrus-3.8.imap")[..]),
    ] {
        for (i, raw) in [ENVELOPE, INVOICE, PICTURE, DUPLICATES, TEXT, NAMES].into_iter().enumerate() {
            // A literal may span several lines. Consume one whole FETCH at a time.
            let (remaining, response) = imap_proto::parse_response(responses)
                .unwrap_or_else(|e| panic!("{server} message {}: {e:?}", i + 1));
            responses = remaining;
            let Response::Fetch(seq, values) = response else { panic!("Expected FETCH from {server}") };
            assert_eq!(seq, i as u32 + 1);
            let [AttributeValue::Rfc822Size(size), AttributeValue::BodyStructure(structure)] = values.as_slice()
                else { panic!("Missing size or structure for {server} message {seq}") };
            assert_eq!(*size as usize, raw.len());
            let listed = mail::listed_files(structure);
            let message = Message::parse(raw).unwrap();
            let files: Vec<_> = message.files().map(|part| part.info()).collect();
            assert_eq!(listed.len(), files.len(), "{server} message {seq}");
            for (mut before, after) in listed.into_iter().zip(files) {
                assert!(matches!(before.size, Size::Estimate(_)));
                assert!(matches!(after.size, Size::Exact(_)));
                before.size = after.size;
                assert_eq!(before, after, "{server} message {seq}");
            }
        }
        assert!(responses.is_empty(), "Unconsumed response from {server}");
    }
}
