//! Certified mailboxes (PEC): reading the provider's envelopes, following a sent message through
//! its receipts, and keeping the mailbox against a server that is played in memory.
use qamille::infrastructure::providers::imap::protocol;
use qamille::{
    application::{AppError, AppResult, ServiceContext, drafts::DraftService, mail::MailService, ports::*},
    domain::pec::{self, PecKind, PecState},
    infrastructure::{mail::Remote, pec as gateway, repository::MemoryRepository},
    model::*,
};
use sha2::{Digest, Sha256};
use std::{
    collections::VecDeque,
    io::{Read, Write},
    path::PathBuf,
    sync::{Arc, Mutex, MutexGuard, atomic::{AtomicUsize, Ordering}},
};

const ME: &str = "studio@pec.example";
const ACCEPTED_AT: &str = "10/12/2026 10:00:00";

// ---- What a provider writes ----

fn multipart(headers: &str, parts: &[(&str, &str)]) -> Vec<u8> {
    let mut text = format!("{headers}MIME-Version: 1.0\r\nContent-Type: multipart/mixed; boundary=\"outer\"\r\n\r\n");
    for (head, body) in parts {
        text.push_str(&format!("--outer\r\n{head}\r\n\r\n{body}\r\n"));
    }
    text.push_str("--outer--\r\n");
    text.into_bytes()
}
const XML: &str = "Content-Type: application/xml; name=\"daticert.xml\"\r\nContent-Disposition: inline; filename=\"daticert.xml\"";
const INNER: &str = "Content-Type: message/rfc822; name=\"postacert.eml\"\r\nContent-Disposition: attachment; filename=\"postacert.eml\"";

fn daticert(kind: &str, when: &str, recipients: &[(&str, &str)], about: Option<&str>) -> String {
    let (day, hour) = when.split_once(' ').unwrap();
    let recipients: String = recipients.iter().map(|(kind, a)| format!("<destinatari tipo=\"{kind}\">{a}</destinatari>")).collect();
    let about = about.map(|a| format!("<consegna>{a}</consegna>")).unwrap_or_default();
    format!(
        "<?xml version=\"1.0\" encoding=\"UTF-8\"?><!-- <msgid>no</msgid> --><postacert tipo=\"{kind}\" errore=\"nessuno\">\
         <intestazione><mittente>{ME}</mittente>{recipients}<risposte>{ME}</risposte><oggetto>Diffida</oggetto></intestazione>\
         <dati><gestore-emittente>Gestore &amp; C.</gestore-emittente><data zona=\"+0100\"><giorno>{day}</giorno><ora>{hour}</ora></data>\
         <identificativo>opec1@gestore.example</identificativo><msgid>&lt;mio-1@pec.example&gt;</msgid>{about}</dati></postacert>"
    )
}

fn receipt(header: &str, when: &str, recipients: &[(&str, &str)], about: Option<&str>) -> Vec<u8> {
    let tag = format!("{header}-{}", about.unwrap_or("tutti")).replace('@', ".");
    multipart(
        &format!("From: posta-certificata@gestore.example\r\nTo: {ME}\r\nSubject: Ricevuta {tag}\r\nMessage-ID: <{tag}{}@gestore.example>\r\nDate: Thu, 10 Dec 2026 10:00:05 +0100\r\nX-Ricevuta: {header}\r\nX-Riferimento-Message-ID: <mio-1@pec.example>\r\n", when.replace([' ', ':', '/'], "")),
        &[("Content-Type: text/plain", "Ricevuta"), (XML, &daticert(header, when, recipients, about))],
    )
}

fn certified(id: &str, subject: &str) -> Vec<u8> {
    let inner = format!(
        "From: Anna Bianchi <anna@altra.example>\r\nTo: {ME}\r\nSubject: {subject}\r\nMessage-ID: <{id}@gestore.example>\r\nDate: Wed, 09 Dec 2026 09:00:00 +0100\r\n\
         MIME-Version: 1.0\r\nContent-Type: multipart/mixed; boundary=\"inner\"\r\n\r\n--inner\r\nContent-Type: text/html\r\n\r\n<p>Il <b>contratto</b></p>\r\n\
         --inner\r\nContent-Type: application/pdf; name=\"contratto.pdf\"\r\nContent-Disposition: attachment; filename=\"contratto.pdf\"\r\n\r\nPDF\r\n--inner--"
    );
    multipart(
        &format!("From: \"Per conto di: anna@altra.example\" <posta-certificata@gestore.example>\r\nReply-To: anna@altra.example\r\nTo: {ME}\r\nSubject: POSTA CERTIFICATA: {subject}\r\nMessage-ID: <{id}@gestore.example>\r\nDate: Wed, 09 Dec 2026 09:00:10 +0100\r\nX-Trasporto: posta-certificata\r\n"),
        &[("Content-Type: text/plain", "Messaggio di posta certificata"), (XML, &daticert("posta-certificata", "09/12/2026 09:00:10", &[("certificato", ME)], None)), (INNER, &inner)],
    )
}

fn mine() -> Vec<u8> {
    format!("From: {ME}\r\nTo: a@pec.example, b@pec.example\r\nCc: c@mail.example\r\nSubject: Diffida\r\nMessage-ID: <mio-1@pec.example>\r\nDate: Thu, 10 Dec 2026 09:59:00 +0100\r\n\r\nTesto\r\n").into_bytes()
}

// ---- The server ----

struct Mail {
    uid: u32,
    flags: String,
    raw: Vec<u8>,
}
struct Folder {
    name: &'static str,
    attributes: &'static str,
    validity: u32,
    next: u32,
    mail: Vec<Mail>,
}
#[derive(Default)]
struct Server {
    folders: Vec<Folder>,
    selected: usize,
    capabilities: &'static str,
    commands: Vec<String>,
    /// A warning comes before the `+` of an upload.
    warns_before_upload: bool,
    /// The server refuses the next complete literal, after accepting its size.
    rejects_literal: bool,
    /// A longer upload is refused in place of the `+`: until then a server knows its size, not its text.
    largest_upload: Option<usize>,
    /// The body of this message is refused.
    refused: Option<u32>,
    /// The connection drops during the next upload.
    drops_upload: bool,
}
impl Server {
    fn folder(&mut self, name: &str) -> &mut Folder {
        self.folders.iter_mut().find(|f| f.name == name).unwrap()
    }
    fn put(&mut self, folder: &str, flags: &str, raw: Vec<u8>) -> u32 {
        let folder = self.folder(folder);
        folder.next += 1;
        folder.mail.push(Mail { uid: folder.next, flags: flags.into(), raw });
        folder.next
    }
    fn transfer(&mut self, uid: u32, from: usize, to: &str) {
        let index = self.folders[from].mail.iter().position(|m| m.uid == uid).unwrap();
        let mail = self.folders[from].mail.remove(index);
        self.put(to, &mail.flags, mail.raw);
    }
    fn answer(&mut self, line: &str) -> Vec<u8> {
        self.commands.push(line.split_once(' ').unwrap().1.into());
        let (tag, command) = line.split_once(' ').unwrap();
        let quoted = || command.split('"').nth(1).unwrap_or_default().to_string();
        let mut out = Vec::new();
        let mut done = "OK done";
        if command.starts_with("LIST") {
            for f in &self.folders {
                out.extend(format!("* LIST ({}) \"/\" \"{}\"\r\n", f.attributes, f.name).bytes());
            }
        } else if command.starts_with("EXAMINE") || command.starts_with("SELECT") {
            self.selected = self.folders.iter().position(|f| f.name == quoted()).unwrap();
            let f = &self.folders[self.selected];
            // A server may warn while it answers.
            out.extend(format!("* NO Disk is 98% full\r\n* {} EXISTS\r\n* OK [UIDVALIDITY {}] valid\r\n", f.mail.len(), f.validity).bytes());
        } else if command.starts_with("CAPABILITY") {
            out.extend(format!("* CAPABILITY IMAP4rev1 {}\r\n", self.capabilities).bytes());
        } else if let Some(set) = command.strip_prefix("UID SEARCH UID ") {
            let found = self.folders[self.selected].mail.iter().any(|m| m.uid.to_string() == set);
            out.extend(if found { format!("* SEARCH {set}\r\n") } else { "* SEARCH\r\n".into() }.bytes());
        } else if let Some(rest) = command.strip_prefix("UID FETCH ") {
            let (set, items) = rest.split_once(' ').unwrap();
            if self.refused.is_some_and(|uid| uid.to_string() == set) {
                return format!("{tag} NO unavailable\r\n").into_bytes();
            }
            for (n, m) in self.folders[self.selected].mail.iter().enumerate().filter(|(_, m)| set == "1:*" || set == m.uid.to_string()) {
                out.extend(format!("* {} FETCH (UID {} FLAGS ({})", n + 1, m.uid, m.flags).bytes());
                if items.contains("BODY.PEEK[]") {
                    out.extend(format!(" INTERNALDATE \"10-Dec-2026 10:00:00 +0100\" BODY[] {{{}}}\r\n", m.raw.len()).bytes());
                    out.extend(&m.raw);
                }
                out.extend(b")\r\n");
            }
        } else if let Some(rest) = command.strip_prefix("UID MOVE ") {
            let uid = rest.split(' ').next().unwrap().parse().unwrap();
            self.transfer(uid, self.selected, &quoted());
        } else if command.starts_with("UID STORE ") {
            done = "OK stored";
        }
        out.extend(format!("{tag} {done}\r\n").bytes());
        out
    }
}

struct Wire {
    server: Arc<Mutex<Server>>,
    input: Vec<u8>,
    output: VecDeque<u8>,
    /// An APPEND waiting for its bytes: tag, folder, length.
    append: Option<(String, String, usize)>,
}
impl Read for Wire {
    fn read(&mut self, bytes: &mut [u8]) -> std::io::Result<usize> {
        self.output.read(bytes)
    }
}
impl Write for Wire {
    fn write(&mut self, bytes: &[u8]) -> std::io::Result<usize> {
        self.input.extend_from_slice(bytes);
        loop {
            if let Some((tag, folder, length)) = &self.append {
                if self.input.len() < length + 2 {
                    break;
                }
                let raw: Vec<u8> = self.input.drain(..length + 2).take(*length).collect();
                // Only a client out of step sends more than it announced: the rest is no command.
                self.input.clear();
                let reject = std::mem::take(&mut self.server.lock().unwrap().rejects_literal);
                if reject {
                    self.output.extend(format!("{tag} NO [OVERQUOTA] cannot save\r\n").bytes());
                } else {
                    self.server.lock().unwrap().put(folder, "\\Seen", raw);
                    self.output.extend(format!("{tag} OK appended\r\n").bytes());
                }
                self.append = None;
                continue;
            }
            let Some(end) = self.input.windows(2).position(|w| w == b"\r\n") else { break };
            let line: Vec<u8> = self.input.drain(..end + 2).take(end).collect();
            let line = String::from_utf8(line).unwrap();
            if line.contains(" APPEND ") {
                self.server.lock().unwrap().commands.push("APPEND".into());
                if std::mem::take(&mut self.server.lock().unwrap().drops_upload) {
                    return Ok(bytes.len());
                }
                let length: usize = line.rsplit_once('{').unwrap().1.trim_end_matches('}').parse().unwrap();
                if self.server.lock().unwrap().largest_upload.is_some_and(|largest| length > largest) {
                    self.output.extend(format!("{} NO [TOOBIG] too large\r\n", line.split(' ').next().unwrap()).bytes());
                    continue;
                }
                if self.server.lock().unwrap().warns_before_upload {
                    self.output.extend(b"* NO Disk is 98% full\r\n");
                }
                self.append = Some((line.split(' ').next().unwrap().into(), line.split('"').nth(1).unwrap().into(), length));
                self.output.extend(b"+ go\r\n");
            } else {
                let answer = self.server.lock().unwrap().answer(&line);
                self.output.extend(answer);
            }
        }
        Ok(bytes.len())
    }
    fn flush(&mut self) -> std::io::Result<()> {
        Ok(())
    }
}

/// The real gateway, with the server in memory in place of the network.
struct Gateway {
    server: Arc<Mutex<Server>>,
    root: PathBuf,
    budget: u64,
    local: gateway::PecGateway,
}
impl Gateway {
    fn session(&self) -> protocol::Session<Wire> {
        let wire = Wire { server: self.server.clone(), input: vec![], output: VecDeque::new(), append: None };
        protocol::Client::new(wire).login("user", "secret").map_err(|(error, _)| error).unwrap()
    }
}
impl MailGateway for Gateway {
    fn send_warnings(&self, account: &Account, sender: &str, message: OutgoingMessage)
        -> AppResult<Vec<qamille::domain::outbox::SendWarning>> {
        self.local.send_warnings(account, sender, message)
    }
    fn capabilities(&self, account: &Account) -> qamille::domain::outbox::ProviderCapabilities {
        self.local.capabilities(account)
    }
    fn sync_with_policy(&self, account: &Account, request: &SyncRequest<'_>) -> AppResult<PolicySyncBatch> {
        gateway::sync_in(&mut self.session(), account, &self.root, request.known, self.budget)
    }
    fn sync(&self, account: &Account) -> AppResult<SyncBatch> {
        self.local.sync(account)
    }
    fn load_body(&self, account: &Account, email: &Email) -> AppResult<Email> {
        self.local.load_body(account, email)
    }
    fn load_local_body(&self, account: &Account, email: &Email, max_bytes: usize) -> AppResult<Option<Email>> {
        self.local.load_local_body(account, email, max_bytes)
    }
    fn originals(&self, account: &Account, emails: &[Email]) -> AppResult<Vec<Vec<u8>>> {
        self.local.originals(account, emails)
    }
    fn resolve_identity(&self, account: &Account, email: &Email) -> AppResult<Email> {
        self.local.resolve_identity(account, email)
    }
    fn apply_message(&self, account: &Account, email: &Email, action: RemoteAction) -> AppResult<()> {
        match action {
            RemoteAction::Move(folder) if !folder.is_empty() => {
                gateway::apply_in(&mut self.session(), email, Remote::Move(folder)).map_err(AppError::external)
            }
            RemoteAction::Seen(value) => gateway::apply_in(&mut self.session(), email, Remote::Seen(value)).map_err(AppError::external),
            // Decided without a connection.
            other => self.local.apply_message(account, email, other),
        }
    }
    fn apply(&self, account: &Account, uid: u32, action: RemoteAction) -> AppResult<()> {
        self.local.apply(account, uid, action)
    }
    fn send(&self, _: &Account, _: &str, _: OutgoingMessage) -> AppResult<()> {
        Ok(())
    }
    fn check_login(&self, _: &Account) -> AppResult<()> {
        Ok(())
    }
}

struct Now;
impl Clock for Now {
    fn now(&self) -> i64 {
        1_797_000_000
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
    fn total_size(&self, paths: &[String]) -> AppResult<u64> {
        Ok(paths.len() as u64)
    }
    fn read_text(&self, _: &Attachment) -> AppResult<String> {
        Ok(String::new())
    }
}

struct Mailbox {
    server: Arc<Mutex<Server>>,
    root: PathBuf,
    context: Arc<ServiceContext>,
    mail: MailService,
}
impl Mailbox {
    fn new(budget: u64) -> Self {
        static NEXT: AtomicUsize = AtomicUsize::new(0);
        let root = std::env::temp_dir().join(format!("qamille-pec-{}-{}", std::process::id(), NEXT.fetch_add(1, Ordering::Relaxed)));
        std::fs::create_dir_all(&root).unwrap();
        let folder = |name, attributes| Folder { name, attributes, validity: 7, next: 0, mail: vec![] };
        let server = Arc::new(Mutex::new(Server {
            folders: vec![
                folder("INBOX", "\\HasChildren"),
                folder("INBOX/Bozze", "\\HasNoChildren"),
                folder("INBOX/Posta inviata", "\\HasNoChildren"),
                folder("INBOX/Cestino", "\\HasNoChildren"),
                folder("Pratiche", "\\HasNoChildren"),
            ],
            capabilities: "MOVE",
            ..Default::default()
        }));
        let mut store = Store::default();
        store.accounts = vec![Account {
            id: 1,
            provider_id: pec::PROVIDER.into(),
            kind: AccountKind::Gmail,
            email: ME.into(),
            storage_policy: qamille::domain::storage::AccountStoragePolicy { keep_all_offline: true, ..qamille::domain::storage::AccountStoragePolicy::legacy() },
            ..Default::default()
        }];
        let context = Arc::new(ServiceContext {
            compute: Arc::new(qamille::infrastructure::fake_compute::FakeCompute::default()),
            events: Arc::new(NullSink),
            repository: Arc::new(MemoryRepository::new(store)),
            mail: Arc::new(Gateway { server: server.clone(), root: root.clone(), budget, local: gateway::PecGateway::new(root.clone()) }),
            secrets: Arc::new(Secrets),
            clock: Arc::new(Now),
            attachments: Arc::new(Files),
        });
        Self { server, root, mail: MailService::new(context.clone()), context }
    }
    fn server(&self) -> MutexGuard<'_, Server> {
        self.server.lock().unwrap()
    }
    fn sync(&self) -> usize {
        let report = self.mail.sync_account(1).unwrap();
        assert!(report.errors.is_empty(), "{:?}", report.errors);
        report.added
    }
    /// A pass that goes wrong somewhere: what it brought, and what it tells.
    fn troubled_sync(&self) -> (usize, String) {
        let report = self.mail.sync_account(1).unwrap();
        assert!(!report.errors.is_empty());
        (report.added, report.errors.join("; "))
    }
    fn emails(&self) -> Vec<Email> {
        self.context.read_shared().unwrap().emails.iter().cloned().collect()
    }
    fn kind(&self, kind: PecKind) -> Email {
        self.emails().into_iter().find(|e| e.pec.as_ref().is_some_and(|p| p.kind == kind)).unwrap()
    }
}
impl Drop for Mailbox {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.root);
    }
}

fn states(email: &Email) -> Vec<(String, PecState)> {
    email.pec.as_ref().unwrap().recipients.iter().map(|r| (r.address.clone(), r.state)).collect()
}

// ---- The tests ----

#[test]
fn a_certified_message_reads_as_its_sender_wrote_it_and_keeps_the_original() {
    let mailbox = Mailbox::new(u64::MAX);
    let raw = certified("opec9", "Contratto");
    mailbox.server().put("INBOX", "", raw.clone());
    mailbox.server().put("INBOX/Bozze", "", mine());
    assert_eq!(mailbox.sync(), 1, "a draft on the server is not mail");
    let email = mailbox.kind(PecKind::Certified);
    assert_eq!((email.from_addr.as_str(), email.from_name.as_str(), email.subject.as_str()), ("anna@altra.example", "Anna Bianchi", "Contratto"));
    assert_eq!((email.folder.as_str(), email.read), ("Inbox", false));
    assert_eq!(email.pec.as_ref().unwrap().at, email.date, "the date is the certified one");
    assert_eq!(pec::attachment_count(&email), 1);
    assert_eq!(email.attachments[0].name, "contratto.pdf");
    assert_eq!(std::fs::read(pec::original(&email).unwrap().path.as_ref().unwrap()).unwrap(), raw);
    assert_eq!(mailbox.context.mail.originals(&Account::default(), &[email.clone()]).unwrap(), [raw.clone()]);
    assert!(mailbox.mail.read(email.id).unwrap().body_html.contains("<b>contratto</b>"));
    // A changed original is no longer the proof.
    std::fs::write(pec::original(&email).unwrap().path.as_ref().unwrap(), b"altro").unwrap();
    assert!(mailbox.context.mail.originals(&Account::default(), &[email]).is_err());
}

#[test]
fn the_receipts_of_a_sent_message_give_the_state_of_each_recipient() {
    let mailbox = Mailbox::new(u64::MAX);
    let everyone = [("certificato", "a@pec.example"), ("certificato", "b@pec.example"), ("esterno", "c@mail.example")];
    {
        let mut server = mailbox.server();
        server.put("INBOX/Posta inviata", "\\Seen", mine());
        server.put("INBOX", "", receipt("accettazione", ACCEPTED_AT, &everyone, None));
        server.put("INBOX", "", receipt("avvenuta-consegna", "10/12/2026 10:00:09", &everyone, Some("a@pec.example")));
        server.put("INBOX", "", receipt("preavviso-errore-consegna", "10/12/2026 22:00:09", &everyone, Some("b@pec.example")));
    }
    mailbox.sync();
    let sent = mailbox.kind(PecKind::Sent);
    let expected = |b| vec![("a@pec.example".to_string(), PecState::Delivered), ("b@pec.example".into(), b), ("c@mail.example".into(), PecState::Ordinary)];
    assert_eq!(states(&sent), expected(PecState::Late));
    assert_eq!(sent.pec.as_ref().unwrap().identifier, "opec1@gestore.example");
    // The confirmations are filed with the message; the notice waits in the inbox.
    for (kind, folder, read) in [(PecKind::Accepted, "Archive", true), (PecKind::Delivered, "Archive", true), (PecKind::Late, "Inbox", false)] {
        let receipt = mailbox.kind(kind);
        assert_eq!((receipt.folder.as_str(), receipt.read, &receipt.thread_id), (folder, read, &sent.thread_id), "{kind:?}");
    }
    // The second notice, a day after acceptance, is final although its header is the same.
    mailbox.server().put("INBOX", "", receipt("preavviso-errore-consegna", "11/12/2026 09:55:00", &everyone, Some("b@pec.example")));
    assert_eq!(mailbox.sync(), 1);
    assert_eq!(states(&mailbox.kind(PecKind::Sent)), expected(PecState::Undelivered));
    // Nothing new on the server: nothing new here, and the filed receipts stay filed.
    let before = mailbox.emails();
    assert_eq!(mailbox.sync(), 0);
    assert_eq!(mailbox.emails(), before);
}

#[test]
fn a_message_sent_from_here_is_filed_once_in_the_sent_folder_of_the_server() {
    let mailbox = Mailbox::new(u64::MAX);
    let copies = mailbox.root.join("pec-outbox/1");
    std::fs::create_dir_all(&copies).unwrap();
    std::fs::write(copies.join(format!("{:x}.eml", Sha256::digest(b"mio-1@pec.example"))), mine()).unwrap();
    // A sending whose answer was lost and that no receipt proves is not filed as sent.
    mailbox.sync();
    assert!(!mailbox.server().commands.iter().any(|c| c == "APPEND"));
    mailbox.context.update(|store| {
        let id = store.new_id();
        store.emails.push(Email {
            id, account_id: 1, folder: "Sent".into(), message_id: "<mio-1@pec.example>".into(), thread_id: "mio-1@pec.example".into(),
            local_sent: true, read: true, from_addr: ME.into(), to: vec!["a@pec.example".into()], subject: "Diffida".into(), ..Default::default()
        });
        Ok(())
    }).unwrap();
    // The connection drops during the upload: the mail of the pass is kept, the copy goes again.
    mailbox.server().drops_upload = true;
    mailbox.server().put("INBOX", "", certified("opec1", "Uno"));
    let (added, told) = mailbox.troubled_sync();
    assert_eq!(added, 1);
    assert!(told.contains("Sent folder"), "{told}");
    for _ in 0..3 {
        mailbox.sync();
    }
    assert_eq!(mailbox.server().commands.iter().filter(|c| *c == "APPEND").count(), 2);
    assert_eq!(mailbox.server().folder("INBOX/Posta inviata").mail.len(), 1);
    assert_eq!(mailbox.server().folder("INBOX/Posta inviata").mail[0].raw, mine());
    assert_eq!(mailbox.emails().len(), 2, "the server's copy is the message sent from here");
    let sent = mailbox.kind(PecKind::Sent);
    assert_eq!((sent.local_sent, sent.uid), (false, Some(1)));
    assert!(pec::original(&sent).is_some());
    assert_eq!(std::fs::read_dir(&copies).unwrap().count(), 0);
}

#[test]
fn spedite_is_a_sent_folder() {
    // Its name in the webmail of Legalmail, which does not say that it marks it.
    let mailbox = Mailbox::new(u64::MAX);
    mailbox.server().folder("INBOX/Posta inviata").name = "INBOX/Spedite";
    mailbox.server().put("INBOX/Spedite", "\\Seen", mine());
    mailbox.sync();
    assert_eq!(mailbox.kind(PecKind::Sent).folder, "Sent");
}

#[test]
fn moves_follow_both_ways_and_nothing_is_lost_when_the_server_deletes() {
    let mailbox = Mailbox::new(u64::MAX);
    mailbox.server().put("INBOX", "", certified("opec1", "Uno"));
    mailbox.server().put("INBOX", "", certified("opec2", "Due"));
    mailbox.sync();
    let id = |subject: &str| mailbox.emails().iter().find(|e| e.subject == subject).unwrap().id;
    let folder = |subject: &str| mailbox.emails().iter().find(|e| e.subject == subject).unwrap().folder.clone();
    let (one, two) = (id("Uno"), id("Due"));
    mailbox.mail.act(one, "moveToTrash", None).unwrap();
    assert_eq!(mailbox.server().folder("INBOX/Cestino").mail.len(), 1);
    // Archiving is only here, and the message can still be moved on the server afterwards.
    mailbox.mail.act(two, "archive", None).unwrap();
    assert_eq!(mailbox.server().folder("INBOX").mail.len(), 1);
    assert_eq!(mailbox.sync(), 0, "a moved message is not a new one");
    assert_eq!((folder("Uno").as_str(), folder("Due").as_str()), ("Trash", "Archive"));
    // Back and again to the Trash before a synchronization: refused, not lost in silence.
    mailbox.mail.act(one, "moveToInbox", None).unwrap();
    assert_eq!(mailbox.server().folder("INBOX").mail.len(), 2);
    assert!(mailbox.mail.act(one, "moveToTrash", None).unwrap_err().message.contains("Sync this message"));
    assert!(mailbox.mail.act(one, "pin", None).is_err());
    assert!(mailbox.mail.act(one, "markAsSeen", None).is_ok(), "opening it is no error");
    assert_eq!(folder("Uno"), "Inbox");
    mailbox.sync();
    mailbox.mail.act(one, "moveToTrash", None).unwrap();
    assert_eq!((folder("Uno").as_str(), mailbox.server().folder("INBOX").mail.len()), ("Trash", 1));
    mailbox.mail.act(two, "moveToTrash", None).unwrap();
    assert_eq!(mailbox.server().folder("INBOX/Cestino").mail.len(), 2);
    mailbox.server().folder("INBOX/Cestino").mail.clear();
    assert_eq!(mailbox.sync(), 0);
    assert_eq!(mailbox.emails().len(), 2, "this computer keeps its copies");
    // The server deleted it after the move: only the copy here is left, and it can be moved.
    mailbox.mail.act(one, "moveToInbox", None).unwrap();
    assert_eq!(folder("Uno"), "Inbox");
    // Moved from another program: the row follows.
    mailbox.server().put("INBOX", "", certified("opec3", "Tre"));
    mailbox.sync();
    let uid = mailbox.server().folder("INBOX").mail[0].uid;
    mailbox.server().transfer(uid, 0, "Pratiche");
    assert_eq!(mailbox.sync(), 0);
    assert_eq!(folder("Tre"), "Archive");
}

#[test]
fn a_server_without_a_safe_move_is_never_asked_to_delete() {
    let mailbox = Mailbox::new(u64::MAX);
    mailbox.server().capabilities = "IDLE";
    mailbox.server().put("INBOX", "", certified("opec1", "Uno"));
    mailbox.sync();
    let id = mailbox.emails()[0].id;
    assert!(mailbox.mail.act(id, "moveToTrash", None).is_err());
    assert_eq!(mailbox.emails()[0].folder, "Inbox");
    assert!(!mailbox.server().commands.iter().any(|c| c.contains("STORE") || c.contains("COPY") || c.contains("EXPUNGE")));
}

#[test]
fn a_large_mailbox_arrives_in_passes_newest_first() {
    let mailbox = Mailbox::new(1);
    for n in 1..=3 {
        mailbox.server().put("INBOX", "\\Seen", certified(&format!("opec{n}"), &format!("Numero {n}")));
    }
    let complete = || mailbox.context.read_shared().unwrap().accounts[0].offline_sync_complete;
    let more = || qamille::application::history::due(&mailbox.context, 1).unwrap();
    assert_eq!((mailbox.sync(), complete()), (1, false));
    assert!(more(), "the rest does not wait for the next check of the mail");
    assert_eq!(mailbox.emails()[0].subject, "Numero 3");
    assert_eq!((mailbox.sync(), mailbox.sync(), complete()), (1, 1, true));
    assert_eq!(mailbox.sync(), 0);
    assert!(!more());
}

#[test]
fn a_message_the_server_refuses_does_not_hold_back_the_others() {
    let mailbox = Mailbox::new(u64::MAX);
    for n in 1..=3 {
        mailbox.server().put("INBOX", "", certified(&format!("opec{n}"), &format!("Numero {n}")));
    }
    mailbox.server().refused = Some(2);
    assert_eq!(mailbox.troubled_sync().0, 2);
    let account = mailbox.context.read_shared().unwrap().accounts[0].clone();
    assert!(!account.offline_sync_complete && account.offline_sync_error.is_some());
    mailbox.server().refused = None;
    assert_eq!(mailbox.sync(), 1);
}

/// A message sent from here, whose copy waits for the server. Gives back its text, which ends with `more`.
fn leave_copy(mailbox: &Mailbox, id: &str, more: &str) -> Vec<u8> {
    let raw = (String::from_utf8(mine()).unwrap().replace("mio-1", id) + more).into_bytes();
    let copies = mailbox.root.join("pec-outbox/1");
    std::fs::create_dir_all(&copies).unwrap();
    std::fs::write(copies.join(format!("{:x}.eml", Sha256::digest(format!("{id}@pec.example")))), &raw).unwrap();
    mailbox.context.update(|store| {
        let row = store.new_id();
        store.emails.push(Email {
            id: row, account_id: 1, folder: "Sent".into(), message_id: format!("<{id}@pec.example>"), thread_id: format!("{id}@pec.example"),
            local_sent: true, read: true, from_addr: ME.into(), to: vec!["a@pec.example".into()], subject: "Diffida".into(), ..Default::default()
        });
        Ok(())
    }).unwrap();
    raw
}
fn copies_left(mailbox: &Mailbox) -> usize {
    std::fs::read_dir(mailbox.root.join("pec-outbox/1")).unwrap().count()
}
/// The texts in the sent folder of the server.
fn filed(mailbox: &Mailbox) -> Vec<Vec<u8>> {
    mailbox.server().folder("INBOX/Posta inviata").mail.iter().map(|m| m.raw.clone()).collect()
}

#[test]
fn a_warning_before_the_continuation_does_not_cancel_or_duplicate_a_sent_copy() {
    let mailbox = Mailbox::new(u64::MAX);
    let copies = ["mio-1", "mio-2"].map(|id| leave_copy(&mailbox, id, ""));
    mailbox.server().put("INBOX", "", certified("opec1", "Uno"));
    mailbox.server().warns_before_upload = true;
    mailbox.sync();
    let mut both = filed(&mailbox);
    both.sort();
    assert_eq!(both, copies, "each of them once and whole");
    mailbox.sync();
    assert_eq!(copies_left(&mailbox), 0);
}

#[test]
fn a_sent_copy_the_server_refuses_does_not_hold_back_the_others() {
    let long = "Testo\r\n".repeat(100);
    // Both ways round: the order of the files in a folder is not the same on every disk.
    for refused in ["mio-1", "mio-2"] {
        let mailbox = Mailbox::new(u64::MAX);
        let copies = ["mio-1", "mio-2"].map(|id| leave_copy(&mailbox, id, if id == refused { long.as_str() } else { "" }));
        let largest = mine().len();
        mailbox.server().largest_upload = Some(largest);
        for _ in 0..2 {
            let (_, told) = mailbox.troubled_sync();
            assert!(told.contains("Sent folder"), "{told}");
        }
        assert_eq!(filed(&mailbox), copies.iter().filter(|raw| raw.len() == largest).cloned().collect::<Vec<_>>(), "{refused}");
        mailbox.server().largest_upload = None;
        mailbox.sync();
        mailbox.sync();
        assert_eq!((filed(&mailbox).len(), copies_left(&mailbox)), (2, 0), "{refused}");
    }
}

#[test]
fn the_reason_of_a_delay_goes_away_with_the_delivery() {
    let mailbox = Mailbox::new(u64::MAX);
    let to_all = [("certificato", "a@pec.example"), ("certificato", "b@pec.example")];
    let notice = String::from_utf8(receipt("preavviso-errore-consegna", "10/12/2026 22:00:09", &to_all, Some("a@pec.example"))).unwrap();
    mailbox.server().put("INBOX/Posta inviata", "\\Seen", mine());
    mailbox.server().put("INBOX", "", notice.replace("errore=\"nessuno\"", "errore=\"altro\"").into_bytes());
    mailbox.sync();
    let error = || mailbox.kind(PecKind::Sent).pec.unwrap().error;
    assert_eq!(error(), "altro");
    mailbox.server().put("INBOX", "", receipt("avvenuta-consegna", "10/12/2026 23:00:00", &to_all, Some("a@pec.example")));
    mailbox.sync();
    assert_eq!(error(), "");
}

#[test]
fn a_search_does_not_find_the_envelope() {
    let mailbox = Mailbox::new(u64::MAX);
    mailbox.server().put("INBOX", "", certified("opec1", "Con un file"));
    mailbox.server().put("INBOX", "", mine());
    mailbox.sync();
    let found = |search: &str| {
        let query = qamille::application::mail::MailQuery {
            folder: "Inbox".into(), account_id: Some(1), search: search.into(), offset: 0, limit: 50, threads: false, sort: String::new(), cursor: None,
        };
        mailbox.mail.list(query).unwrap().items.len()
    };
    assert_eq!(found("has:attachment"), 1);
    assert_eq!(found("filename:contratto"), 1);
    assert_eq!(found("filename:originale"), 0);
}

#[test]
fn certified_mail_is_not_sent_against_its_rules() {
    let mailbox = Mailbox::new(u64::MAX);
    let drafts = DraftService::new(mailbox.context.clone());
    let check = |draft: Draft| {
        mailbox.context.update(|store| {
            store.drafts = vec![Draft { id: 5, account_id: 1, subject: "Diffida".into(), ..draft }];
            Ok(())
        }).unwrap();
        drafts.validate_send(5).map_err(|e| e.message)
    };
    let to = || "a@pec.example".to_string();
    assert!(check(Draft { to: to(), ..Default::default() }).is_ok());
    assert!(check(Draft { to: to(), bcc: "b@pec.example".into(), ..Default::default() }).unwrap_err().contains("Bcc"));
    assert!(check(Draft { cc: to(), ..Default::default() }).unwrap_err().contains("in To"));
}

#[test]
fn an_envelope_is_known_by_its_headers_never_by_its_subject() {
    assert!(pec::open(b"Subject: ACCETTAZIONE: Diffida\r\nFrom: x@example.com\r\n\r\nfalsa").is_none());
    let anomaly = multipart(
        "Subject: ANOMALIA MESSAGGIO: Ciao\r\nX-Trasporto: errore\r\n",
        &[(INNER, "From: x@example.com\r\nSubject: Ciao\r\n\r\nordinaria")],
    );
    let envelope = pec::open(&anomaly).unwrap();
    assert_eq!(envelope.info.kind, PecKind::Anomaly);
    assert!(String::from_utf8(envelope.inner.unwrap()).unwrap().contains("ordinaria"));
    // A provider's notice without its XML file is still linked through the header.
    let bare = pec::open(b"X-Ricevuta: non-accettazione\r\nX-Riferimento-Message-ID: <mio-1@pec.example>\r\n\r\nno").unwrap();
    assert_eq!((bare.info.kind, bare.info.reference.as_str()), (PecKind::Refused, "mio-1@pec.example"));
}

#[test]
fn a_refusal_after_upload_ends_the_session_without_losing_any_mail() {
    let mailbox = Mailbox::new(u64::MAX);
    let copies = ["mio-1", "mio-2"].map(|id| leave_copy(&mailbox, id, ""));
    mailbox.server().put("INBOX", "", certified("opec1", "Uno"));
    mailbox.server().rejects_literal = true;
    let (added, told) = mailbox.troubled_sync();
    assert_eq!(added, 1);
    assert!(told.contains("Sent folder"), "{told}");
    assert_eq!(mailbox.server().commands.iter().filter(|c| *c == "APPEND").count(), 1);
    assert!(filed(&mailbox).is_empty());
    assert_eq!(copies_left(&mailbox), 2);
    mailbox.sync();
    let mut both = filed(&mailbox);
    both.sort();
    assert_eq!(both, copies);
    mailbox.sync();
    assert_eq!(copies_left(&mailbox), 0);
}

#[test]
fn the_desktop_catalog_and_the_mail_adapter_agree_on_every_host() {
    use gateway::catalog::{entries, for_host};
    let catalog = entries();
    let preview: serde_json::Value = serde_json::from_str(include_str!("../../desktop/src/lib/pec-preview.json")).unwrap();
    assert_eq!(serde_json::to_value(&catalog).unwrap(), preview);
    for item in catalog {
        let operator = for_host(&item.servers.imap_host.to_uppercase());
        assert_eq!(operator.entry().id, item.id);
        assert_eq!(operator.retry_password(), !matches!(item.id, "legalmail" | "namirial"));
        assert!(!operator.retry_refused_delivery("SMTP: permanent error (550): bad address"));
        assert!(operator.retry_refused_delivery("SMTP: transient error (421): unavailable"));
    }
    for host in ["imap.studio.example", "imaps.pec.aruba.it.example", ""] {
        assert_eq!(for_host(host).entry().id, "other");
    }
}

#[test]
fn aruba_advises_before_sending_without_blocking_ordinary_validation() {
    use qamille::domain::outbox::SendWarning;
    let mailbox = Mailbox::new(u64::MAX);
    let drafts = DraftService::new(mailbox.context.clone());
    let file = mailbox.root.join("allegato.ExE");
    std::fs::write(&file, b"example").unwrap();
    mailbox.context.update(|store| {
        store.accounts[0].imap_host = "imap.pec.it".into();
        store.drafts = vec![Draft {
            id: 5, account_id: 1, updated: 20,
            to: (0..500).map(|id| format!("test{id}@example.org")).collect::<Vec<_>>().join(","),
            cc: "studio@example.org".into(),
            attachments: vec![file.to_string_lossy().into_owned()],
            ..Default::default()
        }];
        Ok(())
    }).unwrap();
    assert!(drafts.send_warnings(5, 19).is_err());
    let warnings = drafts.send_warnings(5, 20).unwrap();
    assert!(warnings.contains(&SendWarning::Recipients { actual: 501, limit: 500 }));
    assert!(warnings.contains(&SendWarning::File { name: "allegato.ExE".into() }));
    assert!(drafts.validate_send(5).is_ok());
    mailbox.context.update(|store| {
        store.accounts[0].imap_host = "imap.private.example".into();
        Ok(())
    }).unwrap();
    assert_eq!(drafts.send_warnings(5, 20).unwrap(), [SendWarning::MissingSubject], "advice for every mailbox, not of this provider");
    assert!(mailbox.server().commands.is_empty());
}

#[test]
fn pu08_the_general_and_the_provider_warnings_are_one_question_about_one_revision() {
    use qamille::{application::undo::UndoService, domain::outbox::SendWarning};
    let mailbox = Mailbox::new(u64::MAX);
    let drafts = DraftService::new(mailbox.context.clone());
    let undo = UndoService::new(mailbox.context.clone(), mailbox.mail.clone(), drafts.clone());
    let many = (0..501).map(|id| format!("test{id}@example.org")).collect::<Vec<_>>().join(",");
    mailbox.context.update(|store| {
        store.accounts[0].imap_host = "imap.pec.it".into();
        store.drafts = vec![Draft { id: 5, account_id: 1, updated: 20, to: many.clone(), body: "In allegato la diffida".into(), ..Default::default() }];
        Ok(())
    }).unwrap();
    let three = [SendWarning::MissingAttachment, SendWarning::MissingSubject, SendWarning::Recipients { actual: 501, limit: 500 }];
    assert_eq!(drafts.send_warnings(5, 20).unwrap(), three);
    assert_eq!(serde_json::to_value(&three).unwrap(), serde_json::json!([
        { "kind": "missing_attachment" }, { "kind": "missing_subject" }, { "kind": "recipients", "actual": 501, "limit": 500 },
    ]), "the names the page reads");

    // Another window changes the text before the answer: nothing leaves, and the new question is about the new text.
    let draft = mailbox.context.read().unwrap().drafts[0].clone();
    let changed = drafts.save(Draft { body: "La diffida segue per posta".into(), ..draft }).unwrap();
    assert_eq!(undo.queue_send(5, 20, &three).unwrap_err().code, "revision_conflict");
    let two = drafts.send_warnings(5, changed.updated).unwrap();
    assert_eq!(two, three[1..]);
    assert_eq!(undo.queue_send(5, changed.updated, &three).unwrap_err().code, "send_confirmation_required");

    // What cannot be sent is refused, whatever was accepted.
    let wrong = drafts.save(Draft { to: format!("{many},non un indirizzo"), ..changed }).unwrap();
    assert!(drafts.send_warnings(5, wrong.updated).unwrap_err().message.contains("non un indirizzo"));
    assert_eq!(undo.queue_send(5, wrong.updated, &two).unwrap_err().code, "validation");
    assert!(mailbox.context.read().unwrap().undo_actions.is_empty());

    let right = drafts.save(Draft { to: many, ..wrong }).unwrap();
    undo.queue_send(5, right.updated, &two).unwrap();
    assert_eq!(mailbox.context.read().unwrap().undo_actions.len(), 1);
    assert!(mailbox.server().commands.is_empty());
}

#[test]
fn aruba_counts_each_recipient_and_the_entire_encoded_message() {
    use gateway::catalog::for_host;
    use qamille::domain::outbox::SendWarning;
    for host in ["imaps.pec.aruba.it", "IMAP.PEC.IT"] {
        let limits = for_host(host).send_limits().unwrap();
        assert!(limits.warnings([499, 1, 0], 200_000, &["fattura.xml.p7m".into()]).is_empty());
        assert!(limits.warnings([1, 1, 0], 50_000_000, &[]).is_empty());
        assert_eq!(limits.warnings([1, 2, 0], 50_000_000, &[]),
            [SendWarning::Size { bytes: 50_000_000, recipients: 3, limit: 100_000_000 }]);
        assert_eq!(limits.warnings([1, 0, 0], 100_000_001, &["C:\\office\\report.Ps1".into()]).len(), 2);
    }
    assert!(for_host("imap.pec.it.example").send_limits().is_none());
}

#[test]
fn legalmail_recognizes_spedite_without_a_special_use_attribute() {
    let mailbox = Mailbox::new(u64::MAX);
    mailbox.server().folder("INBOX/Posta inviata").name = "Spedite";
    let copy = leave_copy(&mailbox, "legalmail-1", "");
    mailbox.sync();
    assert_eq!(mailbox.server().folder("Spedite").mail[0].raw, copy);
}
