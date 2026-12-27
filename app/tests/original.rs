//! The original of a message (PU22–PU24 of docs/playbook/posta-uso-quotidiano.md): what is shown, what is saved, and what
//! happens when it cannot be read or is no longer the one asked. Synthetic mail; the provider here counts every request.
use qamille::{
    application::{
        AppError, AppResult, ServiceContext,
        mail::{ExportFormat, MailService},
        original::OriginalService,
        ports::*,
    },
    domain::{
        original::{SourceKind, find, headers, page},
        pec::{ORIGINAL_NAME, PROVIDER, PecInfo, PecKind},
    },
    infrastructure::{fake_compute::FakeCompute, repository::MemoryRepository},
    model::*,
};
use std::sync::{Arc, Mutex, atomic::{AtomicBool, Ordering::SeqCst}};

struct Now;
impl Clock for Now {
    fn now(&self) -> i64 {
        2_000_000_000
    }
}
struct Secrets;
impl SecretStore for Secrets {
    fn get(&self, _: &str) -> AppResult<String> {
        Ok("synthetic".into())
    }
    fn set(&self, _: &str, _: &str) -> AppResult<()> {
        Ok(())
    }
}
struct Files;
impl AttachmentGateway for Files {
    fn total_size(&self, _: &[String]) -> AppResult<u64> {
        Ok(0)
    }
    fn read_text(&self, _: &Attachment) -> AppResult<String> {
        Ok(String::new())
    }
}

#[derive(Default)]
struct Provider {
    raw: Mutex<Vec<u8>>,
    offline: AtomicBool,
    denied: AtomicBool,
    asked: Mutex<Vec<&'static str>>,
    /// Runs once, while an original is on its way.
    meanwhile: Mutex<Option<Box<dyn FnOnce() + Send>>>,
}
impl Provider {
    fn note(&self, what: &'static str) {
        self.asked.lock().unwrap().push(what);
    }
}
impl MailGateway for Provider {
    fn authorize_read(&self, _: &Account) -> AppResult<()> {
        if self.denied.load(SeqCst) { Err(AppError::new("permission_denied", "revoked")) } else { Ok(()) }
    }
    fn originals(&self, _: &Account, emails: &[Email]) -> AppResult<Vec<Vec<u8>>> {
        self.note("original");
        let work = self.meanwhile.lock().unwrap().take();
        if let Some(work) = work {
            work();
        }
        if self.offline.load(SeqCst) {
            return Err(AppError::external("offline"));
        }
        Ok(emails.iter().map(|_| self.raw.lock().unwrap().clone()).collect())
    }
    fn sync(&self, _: &Account) -> AppResult<SyncBatch> {
        self.note("sync");
        Err(AppError::external("offline"))
    }
    fn apply(&self, _: &Account, _: u32, _: RemoteAction) -> AppResult<()> {
        self.note("apply");
        Ok(())
    }
    fn send(&self, _: &Account, _: &str, _: OutgoingMessage) -> AppResult<()> {
        self.note("send");
        Ok(())
    }
    fn check_login(&self, _: &Account) -> AppResult<()> {
        self.note("login");
        Ok(())
    }
}

struct App {
    provider: Arc<Provider>,
    context: Arc<ServiceContext>,
    mail: MailService,
    originals: OriginalService,
}
/// Message 1 of a mailbox, whose original is `raw`, and message 2 written in the sample mailbox.
fn app(raw: &[u8]) -> App {
    let store = Store {
        accounts: vec![
            Account { id: 1, kind: AccountKind::Gmail, email: "ada@example.test".into(), ..Default::default() },
            Account { id: 2, kind: AccountKind::Sample, email: "demo@example.test".into(), ..Default::default() },
        ],
        emails: [
            Email { id: 1, account_id: 1, folder: "Inbox".into(), subject: "Preventivo: 3/4".into(), message_id: "uno@example.test".into(), uid: Some(7), ..Default::default() },
            Email { id: 2, account_id: 2, folder: "Inbox".into(), from_addr: "demo@example.test".into(), subject: "Esempio".into(), body: "Testo".into(), ..Default::default() },
        ].into_iter().collect(),
        ..Default::default()
    };
    let provider = Arc::new(Provider { raw: Mutex::new(raw.to_vec()), ..Default::default() });
    let context = Arc::new(ServiceContext {
        compute: Arc::new(FakeCompute::default()),
        events: Arc::new(NullSink),
        repository: Arc::new(MemoryRepository::new(store)),
        mail: provider.clone(),
        secrets: Arc::new(Secrets),
        clock: Arc::new(Now),
        attachments: Arc::new(Files),
    });
    let mail = MailService::new(context.clone());
    App { provider, originals: OriginalService::new(mail.clone()), mail, context }
}
impl App {
    fn change(&self, change: impl Fn(&mut Email)) {
        self.context.update(|store| {
            store.emails.iter_mut().filter(|email| email.id == 1).for_each(|email| change(email));
            Ok(())
        }).unwrap();
    }
    fn refused(&self, token: &str) -> &'static str {
        self.originals.page(token, 0, true, 0).unwrap_err().code
    }
}

const PLAIN: &[u8] = b"Received: from b.example.test\r\n\tby c.example.test; Fri, 18 Dec 2026 10:00:02 +0100\r\n\
Received: from a.example.test\r\n by b.example.test; Fri, 18 Dec 2026 10:00:01 +0100\r\n\
From: Ada <ada@example.test>\r\nSubject: =?utf-8?Q?Perch=C3=A9?=\r\nMessage-ID: <uno@example.test>\r\n\
Content-Type: multipart/mixed; boundary=b\r\n\r\n--b\r\nContent-Type: text/html; charset=iso-8859-1\r\n\r\n\
<script>alert(1)</script><img src=\"https://example.test/p.gif\"> perch\xe9 \x00\xe2\x80\xaefdp.exe\r\n\
--b\r\nContent-Type: application/pdf; name=a.pdf\r\nContent-Transfer-Encoding: base64\r\n\r\nJVBERi0xLjQK\r\n--b--\r\n";

#[test]
fn pu22_headers_and_source_are_shown_as_text_and_saved_as_they_travelled() {
    let app = app(PLAIN);
    let sources = app.originals.open(1, "a").unwrap();
    assert_eq!(sources.iter().map(|s| (s.kind, s.size)).collect::<Vec<_>>(), [(SourceKind::Message, PLAIN.len() as u64)]);
    let shown = app.originals.page("a", 0, true, 0).unwrap();
    // The same order, the repeated fields and the folded lines; nothing is decoded.
    assert!(shown.text.starts_with("Received: from b.example.test\n\tby c.example.test; Fri, 18 Dec 2026 10:00:02 +0100\nReceived: from a.example.test\n by b"));
    assert!(shown.text.ends_with("Content-Type: multipart/mixed; boundary=b\n") && shown.text.contains("=?utf-8?Q?Perch=C3=A9?="));
    assert_eq!((shown.page, shown.pages, shown.from, shown.to), (0, 1, 0, headers(PLAIN).len()));
    let source = app.originals.page("a", 0, false, 0).unwrap();
    assert!(source.text.contains("<script>alert(1)</script>") && source.text.contains("JVBERi0xLjQK"));
    // A byte that is no text, a control character and one that turns the line round: each has its placeholder.
    assert!(source.text.contains("perch\u{FFFD} \u{FFFD}\u{FFFD}fdp.exe"));
    let (bytes, name) = app.originals.file("a", 0).unwrap();
    assert_eq!((bytes.as_slice(), name.as_str()), (PLAIN, "email-1-Preventivo_ 3_4.eml"));
    // Read once from the provider, with nothing written there or here.
    assert_eq!(*app.provider.asked.lock().unwrap(), ["original"]);
    assert!(!app.context.read().unwrap().email(1).unwrap().read);
}

#[test]
fn pu22_a_long_source_is_cut_into_pages_that_join_again_and_is_searched_across_them() {
    let mut raw = b"Subject: Lungo\r\n\r\n".to_vec();
    while raw.len() < 150_000 {
        raw.extend_from_slice("riga con perché\r\n".as_bytes());
    }
    // A line longer than a page: the cut must not fall inside a letter.
    raw.extend_from_slice("è€".repeat(40_000).as_bytes());
    raw.extend_from_slice(b"\r\nUltima Riga\r\n");
    let pages: Vec<_> = (0..page(&raw, 0).pages).map(|at| page(&raw, at)).collect();
    assert!(pages.len() > 4 && pages.iter().all(|p| p.to - p.from <= 72 * 1024));
    assert!(pages.windows(2).all(|two| two[0].to == two[1].from) && pages.last().unwrap().to == raw.len());
    let joined: String = pages.iter().map(|p| p.text.as_str()).collect();
    assert!(joined == String::from_utf8(raw.clone()).unwrap().replace("\r\n", "\n"));
    assert_eq!(page(&raw, 99).page, pages.len() - 1, "the last page answers for the ones after it");

    let found = find(&raw, "ultima riga", 0, 0).unwrap();
    assert_eq!(found.page, pages.len() - 1);
    let units: Vec<u16> = pages[found.page].text.encode_utf16().collect();
    assert_eq!(String::from_utf16(&units[found.start..found.end]).unwrap(), "Ultima Riga");
    assert_eq!(find(&raw, "ultima riga", found.page, found.end), Some(found.clone()), "the only place is found again");
    let first = find(&raw, "PERCHé", 0, 0).unwrap();
    let next = find(&raw, "PERCHé", 0, first.end).unwrap();
    assert_eq!((first.page, next.page, next.start - first.start), (0, 0, 16));
    assert_eq!((find(&raw, "assente", 0, 0), find(&raw, "", 0, 0), find(b"", "a", 0, 0)), (None, None, None));

    // Words across the end of a page, in a line longer than one: three numbers of six letters and seven bytes each.
    let line: String = (0..30_000).map(|number| format!("{number:05}è")).collect();
    let border = page(line.as_bytes(), 0).to / 7 - 1;
    let words = &line[border * 7..(border + 3) * 7];
    let across = find(line.as_bytes(), words, 0, 0).unwrap();
    assert_eq!((across.page, across.start, across.end), (0, border * 6, (border + 3) * 6));
    assert!(across.end > page(line.as_bytes(), 0).text.chars().count(), "it ends on the page after");
    assert_eq!(find(line.as_bytes(), words, 0, across.end), Some(across), "the only place is found again");
    assert_eq!((page(b"", 0).text.as_str(), headers(b"Subject: solo\n"), headers(b"\r\ntesto")), ("", &b"Subject: solo\n"[..], &b""[..]));
}

/// A certified envelope whose message carries two different files called `documento.eml`.
fn certified() -> (Vec<u8>, [Vec<u8>; 3]) {
    let one = b"From: Uno <uno@example.test>\r\nSubject: Uno\r\n\r\nPrimo".to_vec();
    let two = b"From: Due <due@example.test>\r\nSubject: Due\r\n\r\nSecondo".to_vec();
    let inner = [
        &b"From: Anna <anna@altra.example>\r\nSubject: Contratto\r\nMIME-Version: 1.0\r\nContent-Type: multipart/mixed; boundary=in\r\n\r\n\
--in\r\nContent-Type: text/plain\r\n\r\nEcco\r\n--in\r\nContent-Type: message/rfc822; name=documento.eml\r\nContent-Disposition: attachment; filename=documento.eml\r\n\r\n"[..],
        &one,
        b"\r\n--in\r\nContent-Type: application/octet-stream\r\nContent-Disposition: attachment; filename=documento.eml\r\nContent-Transfer-Encoding: base64\r\n\r\n",
        b"RnJvbTogRHVlIDxkdWVAZXhhbXBsZS50ZXN0Pg0KU3ViamVjdDogRHVlDQoNClNlY29uZG8=",
        b"\r\n--in--",
    ].concat();
    let outer = [
        &b"From: posta-certificata@pec.example\r\nSubject: POSTA CERTIFICATA: Contratto\r\nX-Trasporto: posta-certificata\r\nMIME-Version: 1.0\r\n\
Content-Type: multipart/mixed; boundary=out\r\n\r\n--out\r\nContent-Type: text/plain\r\n\r\nMessaggio di posta certificata\r\n\
--out\r\nContent-Type: message/rfc822; name=postacert.eml\r\nContent-Disposition: attachment; filename=postacert.eml\r\n\r\n"[..],
        &inner,
        b"\r\n--out--\r\n",
    ].concat();
    (outer, [inner, one, two])
}

#[test]
fn pu23_the_envelope_the_message_and_two_files_with_one_name_are_told_apart() {
    let (outer, [inner, one, two]) = certified();
    let app = app(&outer);
    // Its server no longer has it and it never had a Message-ID: the original kept here is still the one shown.
    app.change(|email| {
        email.message_id.clear();
        email.remote_deleted = true;
        email.pec = Some(Box::new(PecInfo { kind: PecKind::Certified, ..Default::default() }));
        email.attachments = vec![Attachment { name: ORIGINAL_NAME.into(), mime: "message/rfc822".into(), ..Default::default() }];
    });
    app.context.update(|store| {
        store.accounts[0].provider_id = PROVIDER.into();
        Ok(())
    }).unwrap();
    let sources = app.originals.open(1, "pec").unwrap();
    assert_eq!(sources.iter().map(|s| (s.kind, s.section.as_str(), s.name.as_str())).collect::<Vec<_>>(), [
        (SourceKind::Envelope, "", ""),
        (SourceKind::Certified, "2", "postacert.eml"),
        (SourceKind::Attached, "2.2", "documento.eml"),
        (SourceKind::Attached, "2.3", "documento.eml"),
    ]);
    for (index, expected) in [(3, &two), (0, &outer), (1, &inner), (2, &one)] {
        assert!(*app.originals.file("pec", index).unwrap().0 == *expected, "source {index}");
    }
    assert!(app.originals.page("pec", 2, true, 0).unwrap().text.contains("Subject: Uno"));
    assert_eq!(app.originals.page("pec", 4, true, 0).unwrap_err().code, "original_closed");
}

#[test]
fn pu23_a_message_inside_is_saved_as_a_message_whatever_its_name() {
    for (name, proposed) in [("offerta.pdf", "offerta.pdf.eml"), ("COPIA.EML", "COPIA.EML")] {
        let raw = format!("Message-ID: <uno@example.test>\r\nContent-Type: multipart/mixed; boundary=b\r\n\r\n--b\r\n\
Content-Type: message/rfc822; name={name}\r\nContent-Disposition: attachment; filename={name}\r\n\r\nSubject: Uno\r\n\r\nPrimo\r\n--b--\r\n");
        let app = app(raw.as_bytes());
        app.originals.open(1, "name").unwrap();
        assert_eq!(app.originals.file("name", 1).unwrap().1, proposed);
    }
}

#[test]
fn pu23_a_message_without_an_original_says_so_and_only_the_export_rebuilds_it() {
    let app = app(PLAIN);
    assert_eq!(app.originals.open(2, "a").unwrap_err().code, "original_missing");
    assert_eq!(app.refused("a"), "original_closed");
    assert_eq!(app.originals.open(9, "a").unwrap_err().code, "not_found");
    assert!(app.provider.asked.lock().unwrap().is_empty());
    assert!(!app.mail.export(&[2], ExportFormat::Eml).unwrap().bytes.is_empty());
}

#[test]
fn pu24_offline_it_can_be_tried_again_and_an_answer_nobody_waits_for_is_dropped() {
    let app = app(PLAIN);
    app.provider.offline.store(true, SeqCst);
    assert_eq!(app.originals.open(1, "a").unwrap_err().code, "external");
    assert_eq!(app.refused("a"), "original_closed", "nothing empty is left open");
    app.provider.offline.store(false, SeqCst);
    app.originals.open(1, "b").unwrap();
    // Closed while it was arriving, and then replaced by another panel.
    let originals = app.originals.clone();
    *app.provider.meanwhile.lock().unwrap() = Some(Box::new(move || originals.close("c")));
    assert_eq!(app.originals.open(1, "c").unwrap_err().code, "original_closed");
    let originals = app.originals.clone();
    *app.provider.meanwhile.lock().unwrap() = Some(Box::new(move || { originals.open(1, "e").unwrap(); }));
    assert_eq!(app.originals.open(1, "d").unwrap_err().code, "original_closed");
    app.originals.close("d");
    assert!(app.originals.page("e", 0, true, 0).is_ok(), "a late close does not touch the panel that followed");
    app.originals.close("e");
    assert_eq!(app.refused("e"), "original_closed");
    // The two requests of a panel closed at once can arrive the other way round.
    let asked = app.provider.asked.lock().unwrap().len();
    app.originals.close("f");
    assert_eq!(app.originals.open(1, "f").unwrap_err().code, "original_closed");
    assert_eq!(app.provider.asked.lock().unwrap().len(), asked, "nothing is read for a panel that is gone");
}

#[test]
fn pu24_a_message_that_changed_or_left_and_a_revoked_permission_show_nothing_more() {
    let app = app(PLAIN);
    let context = app.context.clone();
    *app.provider.meanwhile.lock().unwrap() = Some(Box::new(move || {
        context.update(|store| {
            store.emails.iter_mut().filter(|email| email.id == 1).for_each(|email| email.message_id = "altro@example.test".into());
            Ok(())
        }).unwrap();
    }));
    assert_eq!(app.originals.open(1, "a").unwrap_err().code, "original_changed", "changed while it was arriving");
    app.originals.open(1, "b").unwrap();
    app.change(|email| email.remote_content_hash = "arrivato".into());
    app.change(|email| email.folder = "Archive".into());
    assert!(app.originals.page("b", 0, true, 0).is_ok(), "a move, or the text that arrives, changes nothing in the original");
    app.provider.denied.store(true, SeqCst);
    assert_eq!(app.refused("b"), "permission_denied");
    app.provider.denied.store(false, SeqCst);
    assert_eq!(app.refused("b"), "original_closed", "what was read is gone with the permission");
    app.originals.open(1, "c").unwrap();
    app.change(|email| email.remote_deleted = true);
    assert_eq!(app.refused("c"), "original_changed");
}
