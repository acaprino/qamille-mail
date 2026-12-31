//! Synthetic mail only. Check both the bytes a user can take away and the
//! words the application can find, including a real SQLite FTS round trip.
use qamille::infrastructure::providers::imap::protocol;
use qamille::{
    domain::{attached_message, mail_identity::assign_attachment_ids, message::{FileRole, Message, Size}, pec, retrieval::Search, search::{Order, ParsedQuery}},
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
const PAGE: &[u8] = include_bytes!("messages/pagina.eml");
const INVITATION: &[u8] = include_bytes!("messages/invito.eml");
const FAILURE: &[u8] = include_bytes!("messages/consegna.eml");
const SIGNED: &[u8] = include_bytes!("messages/firma.eml");
const TNEF: &[u8] = include_bytes!("messages/winmail.eml");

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
fn the_page_of_a_downloaded_message_reads_like_the_whole_one_without_its_files() {
    let whole = concat!(
        "From: Ada <ada@example.invalid>\r\nSubject: Listino\r\nMIME-Version: 1.0\r\nContent-Type: multipart/mixed; boundary=a\r\n\r\n",
        "--a\r\nContent-Type: multipart/related; boundary=b\r\n\r\n",
        "--b\r\nContent-Type: text/html; charset=utf-8\r\n\r\n<p>Il <b>listino</b>.</p><img src=\"cid:logo\">\r\n",
        "--b\r\nContent-Type: image/gif\r\nContent-ID: <logo>\r\nContent-Disposition: inline; filename=logo.gif\r\n",
        "Content-Transfer-Encoding: base64\r\n\r\nR0lGODlhIGlsIGxvZ28=\r\n--b--\r\n",
        "--a\r\nContent-Type: text/plain\r\nContent-Disposition: attachment; filename=prezzi.txt\r\n\r\nDieci euro\r\n",
        "--a\r\nContent-Type: message/rfc822\r\nContent-Disposition: attachment; filename=ordine.eml\r\n\r\n",
        "From: Carla <carla@example.invalid>\r\nSubject: Ordine\r\nContent-Type: text/plain\r\n\r\nVenti pezzi.\r\n--a--\r\n",
    );
    let dir = Scratch::new("page");
    let files = |email: &Email| email.attachments.iter().map(|file| (file.name.clone(), file.mime.clone())).collect::<Vec<_>>();
    // Its page, `None` for a message without HTML.
    let page = |raw: &[u8]| -> Option<String> {
        let saved = mail::parse_message(raw, 7, 2, &dir.0).unwrap();
        let page = saved.page.clone().unwrap();
        assert_eq!(page.path.is_none(), saved.body_html.is_empty(), "{}", saved.subject);
        let bytes = std::fs::read(page.path?).unwrap();
        assert_eq!(bytes.len() as u64, page.size);
        let read = Message::parse(&bytes).unwrap().email(7, 2);
        assert_eq!((&read.body_html, files(&read)), (&saved.body_html, files(&saved)));
        Some(String::from_utf8(bytes).unwrap())
    };
    let kept = page(whole.as_bytes()).unwrap();
    assert!(["R0lGOD", "Dieci euro", "Venti pezzi"].iter().all(|bytes| whole.contains(bytes) && !kept.contains(bytes)), "{kept}");
    assert!(page(PICTURE).is_some_and(|kept| !kept.contains("R0lGOD")));
    assert!(page(PAGE).is_some_and(|kept| kept.as_bytes() == PAGE), "a page with a name is a text too");
    for raw in [DUPLICATES, INVOICE, TEXT, NAMES, INVITATION, FAILURE, SIGNED, TNEF] {
        page(raw);
    }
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
    let search = |word| {
        let query = ParsedQuery::parse(&store, word, 0).unwrap();
        let words = lexical_index::words(&root.0, &[2], &query, false).unwrap();
        let found = Search { store: &store, query: &query, account: Some(2), words: &words, text: &|_| None }.run(Order::Newest, false).unwrap();
        found.matches.iter().map(|found| found.id).collect::<Vec<_>>()
    };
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
fn a_named_alternative_stays_visible_saveable_and_searchable() {
    let email = indexed(PAGE);
    assert_eq!(email.body, "Riunione in sala.");
    assert_eq!(email.body_html, "<p>Riunione in <b>sala</b>.</p>");
    assert_eq!(email.attachments.len(), 1);
    let file = &email.attachments[0];
    assert_eq!(file.name, "pagina.html");
    assert!(file.inline_text.as_deref().unwrap().contains("Riunione"));
    assert_eq!(attached_message::files(PAGE).unwrap()[0].1, email.body_html.as_bytes());
}

#[test]
fn an_invitation_and_a_failure_notice_keep_their_machine_readable_parts() {
    let invitation = Message::parse(INVITATION).unwrap().email(7, 2);
    assert!(invitation.calendar);
    assert_eq!(invitation.attachments[0].name, "attachment.ics");
    let calendar = attached_message::files(INVITATION).unwrap();
    assert!(calendar[0].1.starts_with(b"BEGIN:VCALENDAR"));
    let failure = Message::parse(FAILURE).unwrap().email(7, 2);
    assert_eq!(failure.body, "Recapito non riuscito.");
    assert_eq!(failure.attachments[0].mime, "message/delivery-status");
    let report = attached_message::files(FAILURE).unwrap();
    assert!(String::from_utf8_lossy(&report[0].1).contains("Status: 5.1.1"));
}

/// An invitation from Google Calendar, as Gmail delivered it on 29 December 2026: the same calendar as a third form of
/// the text, without a name, and as a file.
#[test]
fn a_calendar_that_repeats_a_named_one_is_shown_once() {
    const ICS: &str = "QkVHSU46VkNBTEVOREFSDQpNRVRIT0Q6UkVRVUVTVA0KRU5EOlZDQUxFTkRBUg0K";
    let raw = format!(
        "From: calendario@example.invalid\r\nSubject: Invito: Sopralluogo\r\nMIME-Version: 1.0\r\nContent-Type: multipart/mixed; boundary=fuori\r\n\r\n\
         --fuori\r\nContent-Type: multipart/alternative; boundary=dentro\r\n\r\n\
         --dentro\r\nContent-Type: text/plain; charset=utf-8\r\n\r\nSopralluogo\r\n\
         --dentro\r\nContent-Type: text/html; charset=utf-8\r\n\r\n<p>Sopralluogo</p>\r\n\
         --dentro\r\nContent-Type: text/calendar; charset=utf-8; method=REQUEST\r\nContent-Transfer-Encoding: base64\r\n\r\n{ICS}\r\n\
         --dentro--\r\n\
         --fuori\r\nContent-Type: application/ics; name=\"invite.ics\"\r\nContent-Disposition: attachment; filename=\"invite.ics\"\r\nContent-Transfer-Encoding: base64\r\n\r\n{ICS}\r\n\
         --fuori--\r\n"
    );
    let whole = Message::parse(raw.as_bytes()).unwrap().email(7, 2);
    let names = |email: &Email| email.attachments.iter().map(|file| file.name.clone()).collect::<Vec<_>>();
    assert_eq!(names(&whole), ["attachment.ics", "invite.ics"], "whoever forwards or exports it has both");
    assert_eq!((pec::files(&whole).count(), pec::attachment_count(&whole)), (1, 1));
    let shown = pec::without_repeated_calendars(whole.clone());
    assert_eq!(shown.attachments, whole.attachments[1..], "it opens by the id it had");
    assert!(attached_message::files(raw.as_bytes()).unwrap()[1].1.starts_with(b"BEGIN:VCALENDAR"));

    let file = |name: &str, mime: &str, size: u64| Attachment { name: name.into(), mime: mime.into(), size, ..Default::default() };
    let unnamed = |size: u64| file("attachment.ics", "text/calendar", size);
    // In doubt every one stays.
    for files in [
        vec![unnamed(48)],
        vec![unnamed(48), file("invite.ics", "application/ics", 47)],
        vec![unnamed(0), file("invite.ics", "application/ics", 0)],
        vec![unnamed(48), unnamed(48)],
        vec![unnamed(48), file("nota.txt", "text/plain", 48)],
        vec![file("attachment.ics", "application/ics", 48), file("invite.ics", "application/ics", 48)],
    ] {
        let email = Email { attachments: files.clone(), ..Default::default() };
        assert_eq!(pec::attachment_count(&email), files.len(), "{files:?}");
        assert_eq!(pec::without_repeated_calendars(email).attachments, files);
    }
}

#[test]
fn detached_signature_and_tnef_are_downloadable_files() {
    for (raw, name, mime, size) in [
        (SIGNED, "smime.p7s", "application/pkcs7-signature", 37),
        (TNEF, "winmail.dat", "application/ms-tnef", 6),
    ] {
        let message = Message::parse(raw).unwrap();
        let files = message.files().collect::<Vec<_>>();
        assert_eq!(files.len(), 1);
        assert_eq!(files[0].name(), name);
        assert_eq!(files[0].mime(), mime);
        assert_eq!(files[0].info().size, Size::Exact(size));
        assert_eq!(attached_message::nested(raw, &[0]).unwrap().1, files[0].bytes().as_ref());
    }
}

#[test]
fn three_imap_servers_and_the_original_agree_on_the_files() {
    use qamille::infrastructure::providers::imap::syntax;
    use syntax::{AttributeValue, Response};
    for (server, mut responses) in [
        ("Dovecot 2.3", &include_bytes!("messages/dovecot-2.3.imap")[..]),
        ("Dovecot 2.4", &include_bytes!("messages/dovecot-2.4.imap")[..]),
        ("Cyrus 3.8", &include_bytes!("messages/cyrus-3.8.imap")[..]),
    ] {
        let originals = [
            ENVELOPE, INVOICE, PICTURE, DUPLICATES, TEXT, NAMES,
            PAGE, INVITATION, FAILURE, SIGNED, TNEF,
        ];
        for (i, raw) in originals.into_iter().enumerate() {
            // A literal may span several lines. Consume one whole FETCH at a time.
            let (remaining, response) = syntax::Response::parse(responses)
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
            for (n, (mut before, after)) in listed.into_iter().zip(files).enumerate() {
                let role = match seq {
                    1 => FileRole::AttachedMessage,
                    3 => FileRole::InlinePicture,
                    _ => FileRole::Attachment,
                };
                assert_eq!(after.role, role, "{server} message {seq}");
                if seq == 3 {
                    assert_eq!(after.section, [1, 2]);
                    assert_eq!(after.content_id.as_deref(), Some("logo@example.invalid"));
                } else {
                    assert_eq!(after.section, [2 + n as u32]);
                }
                if seq == 5 {
                    // Citt=E0 on the wire, Città as five Latin-1 bytes.
                    assert_eq!(before.size, Size::Estimate(7));
                    assert_eq!(after.size, Size::Exact(5));
                }
                assert!(matches!(before.size, Size::Estimate(_)));
                assert!(matches!(after.size, Size::Exact(_)));
                before.size = after.size;
                assert_eq!(before, after, "{server} message {seq}");
            }
        }
        assert!(responses.is_empty(), "Unconsumed response from {server}");
    }
}

#[test]
fn asian_character_sets_are_readable_but_saving_preserves_the_original_encoding() {
    let dir = Scratch::new("multibyte");
    let cases: &[(&str, &[u8], &str)] = &[
        ("Shift_JIS", b"\x93\xfa\x96\x7b\x8c\xea", "日本語"),
        ("GB18030", b"\xd6\xd0\xce\xc4\xd3\xca\xbc\xfe", "中文邮件"),
        ("EUC-KR", b"\xc7\xd1\xb1\xb9\xbe\xee", "한국어"),
    ];
    for &(charset, bytes, words) in cases {
        let start = format!("From: a@example.invalid\r\nMIME-Version: 1.0\r\nContent-Type: multipart/mixed; boundary=b\r\n\r\n--b\r\nContent-Type: text/plain; charset={charset}\r\n\r\n");
        let file = format!("\r\n--b\r\nContent-Type: text/plain; charset={charset}\r\nContent-Disposition: attachment; filename=words.txt\r\n\r\n");
        let raw = [start.as_bytes(), bytes, file.as_bytes(), bytes, b"\r\n--b--\r\n"].concat();
        let email = mail::parse_message(&raw, 7, 2, &dir.0).unwrap();
        assert_eq!(email.body, words, "{charset}");
        assert_eq!(email.subject, "(no subject)");
        let saved = &email.attachments[0];
        assert_eq!(std::fs::read(saved.path.as_ref().unwrap()).unwrap(), bytes);
        assert_eq!(attached_message::files(&raw).unwrap()[0].1, bytes);
        assert_eq!(indexed(&raw).attachments[0].inline_text.as_deref(), Some(words), "{charset}");
    }
}

#[test]
fn two_texts_are_read_in_order_and_an_attached_page_does_not_replace_them() {
    let raw = concat!(
        "From: a@example.invalid\r\nSubject: \r\nContent-Type: multipart/mixed; boundary=b\r\n\r\n",
        "--b\r\nContent-Type: text/plain\r\n\r\nPrimo",
        "\r\n--b\r\nContent-Type: text/plain\r\n\r\nSecondo",
        "\r\n--b\r\nContent-Type: text/html\r\nContent-Disposition: attachment; filename=terzo.html\r\n\r\n<p>Terzo</p>",
        "\r\n--b--\r\n"
    );
    let email = indexed(raw.as_bytes());
    assert_eq!(email.subject, "(no subject)");
    assert_eq!(email.body, "Primo\nSecondo");
    assert!(email.body_html.is_empty());
    assert_eq!(email.attachments[0].name, "terzo.html");
}

#[test]
fn a_damaged_header_keeps_its_uid_and_does_not_hide_the_following_message() {
    use qamille::application::ports::SyncRequest;
    use std::io::{Cursor, Read, Write};
    struct Wire(Cursor<Vec<u8>>);
    impl Read for Wire {
        fn read(&mut self, out: &mut [u8]) -> std::io::Result<usize> { self.0.read(out) }
    }
    impl Write for Wire {
        fn write(&mut self, data: &[u8]) -> std::io::Result<usize> { Ok(data.len()) }
        fn flush(&mut self) -> std::io::Result<()> { Ok(()) }
    }
    let valid = "From: test@example.invalid\r\nSubject: Dopo\r\n\r\n";
    let replies = format!(concat!(
        "* OK hello\r\na1 OK login\r\na2 OK listed\r\n* 2 EXISTS\r\n* OK [UIDVALIDITY 13] ok\r\na3 OK examined\r\n",
        "* SEARCH 8 9\r\na4 OK searched\r\n",
        "* 1 FETCH (UID 9 FLAGS (\\Seen) RFC822.SIZE 12 BODY[HEADER] {{0}}\r\n)\r\n",
        "* 2 FETCH (UID 8 FLAGS () RFC822.SIZE 120 BODY[HEADER] {{{}}}\r\n{})\r\na5 OK fetched\r\n"
    ), valid.len(), valid);
    let mut client = protocol::Client::new(Wire(Cursor::new(replies.into_bytes())));
    client.read_greeting().unwrap();
    let mut session = client.login("test", "test").map_err(|e| e.0).unwrap();
    let mut account = Account { id: 3, ..Default::default() };
    account.storage_policy.keep_all_offline = false;
    let result = mail::fetch_policy(&mut session, &account, &std::env::temp_dir(),
        &SyncRequest { max_bytes: None, known: &Default::default() }).unwrap();
    let rows = result.batch.emails;
    assert_eq!(rows.len(), 2);
    assert_eq!(rows[0].uid, Some(9));
    assert_eq!(rows[0].remote_uid_validity, Some(13));
    assert!(rows[0].read && rows[0].remote_only);
    assert_eq!(rows[0].subject, "(no subject)");
    assert!(rows[0].body.contains("could not be read"));
    assert_eq!(rows[1].subject, "Dopo");
}
