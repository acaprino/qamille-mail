//! What the composer asks before a send (`docs/playbook/posta-uso-quotidiano.md`, PU04–PU07 and PU09): a promised file
//! that is not there, a subject that is not there, and a confirmation that holds for one revision. PU08, with the
//! limits of a certified provider, is in `pec.rs`.
use qamille::{
    application::{AppError, AppResult, ServiceContext, drafts::DraftService, mcp_outbox, ports::*, undo::UndoService, mail::MailService},
    domain::{outbox::SendWarning::{self, MissingAttachment, MissingSubject}, send_review},
    infrastructure::repository::MemoryRepository,
    model::*,
};
use std::sync::{Arc, Mutex, atomic::{AtomicBool, AtomicU64, Ordering}};

const OFFLINE: &str = "Connection error: dns error: failed to lookup address information (os error 11001)";

#[derive(Default)]
struct Gateway {
    sent: Mutex<Vec<OutgoingMessage>>,
    /// The next delivery does not start, as without a connection.
    offline: AtomicBool,
}
impl MailGateway for Gateway {
    fn sync(&self, _: &Account) -> AppResult<SyncBatch> {
        Ok(SyncBatch { emails: vec![], archive_folder: None, trash_folder: None })
    }
    fn apply(&self, _: &Account, _: u32, _: RemoteAction) -> AppResult<()> {
        Ok(())
    }
    fn send(&self, _: &Account, _: &str, message: OutgoingMessage) -> AppResult<()> {
        if self.offline.swap(false, Ordering::SeqCst) {
            return Err(AppError::delivery_not_started(OFFLINE));
        }
        self.sent.lock().unwrap().push(message);
        Ok(())
    }
    fn check_login(&self, _: &Account) -> AppResult<()> {
        Ok(())
    }
}
struct Hands(AtomicU64);
impl Clock for Hands {
    fn now(&self) -> i64 {
        self.now_ms() / 1000
    }
    fn now_ms(&self) -> i64 {
        self.0.load(Ordering::SeqCst) as i64
    }
}
struct Secrets;
impl SecretStore for Secrets {
    fn get(&self, _: &str) -> AppResult<String> {
        Ok("test-only".into())
    }
    fn set(&self, _: &str, _: &str) -> AppResult<()> {
        Ok(())
    }
}
struct Files;
impl AttachmentGateway for Files {
    fn total_size(&self, paths: &[String]) -> AppResult<u64> {
        if paths.iter().any(|path| path.contains("mancante")) {
            return Err(AppError::validation("Attachment unavailable"));
        }
        Ok(paths.len() as u64)
    }
    fn read_text(&self, _: &Attachment) -> AppResult<String> {
        Ok(String::new())
    }
    fn read_bytes(&self, _: &Attachment) -> AppResult<Vec<u8>> {
        Ok(b"%PDF-1.4".to_vec())
    }
}

struct Desk {
    context: Arc<ServiceContext>,
    gateway: Arc<Gateway>,
    clock: Arc<Hands>,
    drafts: DraftService,
    undo: UndoService,
}
impl Desk {
    fn new() -> Self {
        let mut store = sample_store();
        store.drafts.clear();
        for account in &mut store.accounts {
            account.kind = AccountKind::Gmail;
        }
        Self::with(store, Arc::default(), Arc::new(Hands(AtomicU64::new(2_000_000_000_000))))
    }
    fn with(store: Store, gateway: Arc<Gateway>, clock: Arc<Hands>) -> Self {
        let context = Arc::new(ServiceContext {
            compute: Arc::new(qamille::infrastructure::fake_compute::FakeCompute::default()),
            events: Arc::new(NullSink),
            repository: Arc::new(MemoryRepository::new(store)),
            mail: gateway.clone(),
            secrets: Arc::new(Secrets),
            clock: clock.clone(),
            attachments: Arc::new(Files),
        });
        let drafts = DraftService::new(context.clone());
        let undo = UndoService::new(context.clone(), MailService::new(context.clone()), drafts.clone());
        Self { context, gateway, clock, drafts, undo }
    }
    /// The program closed and opened again on the same data.
    fn restarted(&self) -> Self {
        let saved = serde_json::to_string(&self.context.read().unwrap()).unwrap();
        let desk = Self::with(serde_json::from_str(&saved).unwrap(), self.gateway.clone(), self.clock.clone());
        desk.undo.recover_interrupted().unwrap();
        desk
    }
    fn write(&self, subject: &str, body: &str) -> Draft {
        let draft = self.drafts.create(Some(1), None, false).unwrap();
        self.drafts.save(Draft { to: "cliente@example.com".into(), subject: subject.into(), body: body.into(), ..draft }).unwrap()
    }
    fn asks(&self, draft: &Draft) -> Vec<SendWarning> {
        self.drafts.send_warnings(draft.id, draft.updated).unwrap()
    }
    /// The code of a refused send.
    fn refusal(&self, draft: &Draft, accepted: &[SendWarning]) -> &'static str {
        self.undo.queue_send(draft.id, draft.updated, accepted).unwrap_err().code
    }
    fn queued(&self) -> usize {
        let store = self.context.read().unwrap();
        store.undo_actions.len() + store.outbox.len()
    }
    fn wait(&self, milliseconds: u64) {
        self.clock.0.fetch_add(milliseconds, Ordering::SeqCst);
        self.undo.process_due().unwrap();
    }
    fn sent(&self) -> usize {
        self.gateway.sent.lock().unwrap().len()
    }
}

fn plain(body: &str) -> Draft {
    Draft { subject: "Offerta".into(), body: body.into(), ..Default::default() }
}
fn html(body: &str) -> Draft {
    Draft { format: BodyFormat::Html, ..plain(body) }
}

#[test]
fn pu04_a_promised_file_is_asked_before_the_queue_and_only_a_new_send_leaves_with_it() {
    let desk = Desk::new();
    let draft = desk.write("Contratto", "In allegato il contratto");
    assert_eq!(desk.asks(&draft), [MissingAttachment]);
    assert_eq!(desk.refusal(&draft, &[]), "send_confirmation_required");
    assert_eq!(desk.queued(), 0, "the question comes before the queue");

    let attached = desk.drafts.save(Draft { attachments: vec!["contratto.pdf".into()], ..draft }).unwrap();
    desk.wait(60_000);
    assert_eq!((desk.queued(), desk.sent()), (0, 0), "adding the file sends nothing");
    desk.undo.queue_send(attached.id, attached.updated, &[]).unwrap();
    desk.wait(5_000);
    let sent = desk.gateway.sent.lock().unwrap();
    assert_eq!(sent.len(), 1);
    assert_eq!(sent[0].attachments, ["contratto.pdf"]);
}

#[test]
fn pu05_the_expressions_of_version_four_promise_a_file() {
    assert_eq!(send_review::EXPRESSIONS_VERSION, 4, "a new version needs its own examples here and in the guide");
    for text in [
        // Italian
        "In allegato il contratto", "Ti allego la fattura", "Vi allego i documenti.", "Allego: fattura e DDT",
        "Trovi allegato il preventivo", "Vedi offerta.pdf", "Vedi «Listino.XLSX».", "vedi l'offerta.docx",
        "Alleghiamo la fattura.", "Vi alleghiamo la documentazione.", "Si allega la documentazione.", "Ho allegato il contratto.",
        "Ti ho allegato la fattura.", "Allegata trovi la fattura.", "Trovi allegata la fattura.", "Trova allegata la fattura.",
        "Trovate allegato il documento.", "Troverai allegato il contratto.", "La fattura è allegata.", "Come da documento allegato.",
        "Allegati i documenti richiesti.", "Ciao, allegata la fattura di dicembre.", "- Allegata la fattura",
        "Allegata alla presente la fattura.", "Ti mando la fattura allegata.", "Ti invio l'allegato.", "Le inoltro la mail allegata",
        "Vedi allegato.", "Ecco l'allegato", "Vedi il file offerta.pdf", "Ecco il file offerta.pdf", "Ti giro offerta.pdf",
        // English
        "Please find attached the contract", "I've attached the invoice", "I’ve attached it", "See attached.",
        "See report.zip", "PLEASE FIND ATTACHED", "I have attached the contract.", "I attach the invoice.", "I attached the invoice.",
        "I am attaching the invoice.", "I'm attaching the invoice.", "We've attached the report", "Attached is the contract.",
        "Attached you will find the invoice.", "Hi, attached please find our offer", "Please see the attached invoice.",
        "Please see the enclosed contract", "Please find the invoice attached.", "Please find enclosed the contract.",
        "You will find the invoice attached", "The invoice is attached.", "Here's the file report.pdf",
        "Can you review the attached contract?", "I need you to check the attached invoice",
        "Can we review the attached budget tomorrow?", "I want Marco to check the attached figures.",
        "We need to review the attached budget together",
        "As we agreed see the attached timeline",
        // Spaces and line breaks of the text
        "Buongiorno,\u{a0}in \u{2003} allegato la bozza", "Come promesso, trovi in\nallegato la bozza",
        // Another sentence stays silent only for itself, and another matter of the same one too
        "Nessun allegato ieri. Oggi ti allego la fattura", "Senza allegati\nIn allegato il contratto",
        "Non vengo ma ti allego il verbale", "Non posso venire: vedi il file verbale.docx",
        "Se vuoi approfondire, in allegato trovi il rapporto", "Non dimenticare di leggere il contratto in allegato",
        "Grazie della telefonata, in allegato il contratto", "Grazie mille in allegato trovi il contratto",
        "Ho ricevuto la tua mail e ti allego il contratto", "Ho letto il contratto e in allegato trovi le mie note",
        // A question about the file, and a denial that belongs to another verb
        "Ciao Marco, fammi sapere se la bozza in allegato va bene.", "Controlla se l'elenco in allegato è completo",
        "Mi confermi se i dati in allegato sono corretti?", "Non so se la versione in allegato è l'ultima",
        "Dimmi se la fattura che ti mando in allegato è giusta", "Fammi sapere se la bozza che è in allegato va bene",
        "Fammi sapere se le foto inviate in allegato vanno bene.",
        "Senza impegno le allego il nostro preventivo", "Non avendo ricevuto risposta allego nuovamente la fattura",
        "Per non perdere tempo ti giro il contratto allegato", "Nessun problema trovi allegata la fattura",
        "Thanks please find attached the invoice", "No problem please find attached the form",
        "In case you did not receive it please find the invoice attached",
        // The meeting is tomorrow, or a later promise follows one that is for now.
        "Per la riunione di domani ti allego l'ordine del giorno",
        "Domani ti allego i dati. Oggi ti allego la fattura.",
        "Ho ricevuto in allegato il contratto e ti allego la copia firmata.",
    ] {
        assert_eq!(send_review::warnings(&plain(text)), [MissingAttachment], "{text}");
    }
    for text in [
        "Nessun allegato", "Senza allegati", "Non allego nulla", "Non ti allego il file, lo trovi in cartella", "No attachments",
        "Ti invierò il documento domani", "Un’allegoria del commercio", "Vedi la pagina 3 del pdf", "Vedi, offerta.pdf è già tua",
        "I will see you at the office", "The unattached file", "Oggi in ufficio, allegato o no",
        // No file, or not now
        "Domani ti allego la fattura", "Domani le alleghiamo i documenti.",
        "Ho ricevuto in allegato il contratto", "Abbiamo ricevuto in allegato la fattura.",
        "Non lo allego perché è troppo grande.", "Non te lo allego, lo trovi sul sito.", "Non le allego nulla.", "Se vuoi te lo allego.",
        "La fattura non è allegata", "Ti mando la mail senza allegati", "Nothing to see attached.", "I haven't attached anything",
        "Non gliela allego", "Non ti mando la fattura allegata", "Non trovi in allegato il contratto", "Non riesco a vedere l'allegato",
        "Non l'ho allegato perché pesa troppo.", "Non gliel’ho allegato, lo ha già",
        "Dimmi se il contratto non è in allegato", "Se vuoi lo mando in allegato", "If you want I attach the invoice",
        // Whether there is one
        "Dimmi se il contratto è allegato", "Fammi sapere se trovi allegato il contratto", "Let me know if the invoice is attached",
        "Dimmi se il contratto è in allegato oppure no.", "Fammi sapere se lo preferisci in allegato.",
        "Dimmi se la mando in allegato o la carico sul portale", "Se le mandate in allegato le stampiamo noi",
        // The file of somebody else
        "Grazie per il file in allegato.", "Ho ricevuto i documenti in allegato alla tua mail.", "Manca il file in allegato.",
        "Non vedo nulla in allegato, puoi rimandarmelo?", "Non c'era niente in allegato.", "Hai dimenticato il contratto in allegato?",
        "Puoi mandarmi il contratto in allegato?", "Mi mandi la fattura in allegato?", "La fattura, allegata alla tua mail, è sbagliata",
        "Il contratto allegato alla tua mail non si apre", "I did not see attached files.", "Thanks for the file attached",
        "I can't find the file attached to your mail", "The attached file you sent does not open",
        "Grazie per l'invio della fattura allegata", "Thanks, I have read the attached file and it is fine.",
        "I'll review the attached and let you know.", "We will check the attached invoice.",
        "I have just read the attached.", "I'm going to review the attached tonight",
        "We have carefully read the attached contract and have no objections.", "Tomorrow I will read the attached document.",
        "I tried to open the attached file but I get an error.", "When I open the attached file I get an error message.",
        "How do I open the attached file?", "I need to review the attached contract with my lawyer first.",
        "I was unable to open the attached document. Could you please send it again?",
        // A file that is only named
        "Il file si chiama offerta.pdf", "Ecco come aprire listino.pdf", "Ho aperto offerta.pdf e va bene",
        // Addresses
        "Leggi https://example.com/in%20allegato/offerta.pdf", "Vedi https://example.com/offerta.pdf", "Vedi www.example.com/offerta.pdf",
        "Scrivi a allego@example.com", "Compra su allego.example", "Vedi example.com/allego",
    ] {
        assert_eq!(send_review::warnings(&plain(text)), [], "{text}");
    }
}

#[test]
fn pu05_only_the_words_of_the_author_count() {
    for body in [
        "<p>Ti <b>alle</b>go la <i>fattura</i></p>",
        "<ul><li>In allegato il contratto</li></ul>",
        "<p>In allegato il contratto</p><blockquote><p>Nessun allegato</p></blockquote>",
        "<blockquote><p>Domanda</p></blockquote><p>Vedi <a href=\"https://example.com/x\">offerta.pdf</a></p>",
        // A title between dashes is no forward, and a quotation nobody closed ends nowhere
        "<div>----- Offerta -----</div><div>In allegato il contratto</div>",
        "<div><blockquote>Domanda</div><p>In allegato il contratto</p>",
        // A margin no screen has
        "<div style=\"margin-left: 18446744073709551615px\"><p style=\"margin-left: 18446744073709551615px\">In allegato il contratto</p></div>",
    ] {
        assert_eq!(send_review::warnings(&html(body)), [MissingAttachment], "{body}");
    }
    for body in [
        // Quoted by the person or by the program the draft comes from
        "<p>Grazie</p><blockquote><p>In allegato</p><ul><li>Ti allego la fattura</li></ul><blockquote>See attached</blockquote></blockquote>",
        "<div>Grazie</div><div>-- </div><div>In allegato trovi i nostri orari</div>",
        "<div>Ti inoltro la mail</div><div>---------- Forwarded message ---------</div><div>In allegato</div>",
        "<div>Eccola</div><div>-----Messaggio originale-----</div><div>In allegato</div>",
        "<p>Grazie</p><blockquote>Uno<blockquote>Due</blockquote>In allegato</blockquote><p>A presto</p>",
        // Markup and where a link goes
        "<p title=\"in allegato\">Ciao <img alt=\"in allegato\" src=\"data:image/png;base64,AA==\"></p><!-- in allegato --><style>/* in allegato */</style>",
        "<p>Leggi <a href=\"https://example.com/in allegato\">qui</a></p>",
    ] {
        assert_eq!(send_review::warnings(&html(body)), [], "{body}");
    }
    assert_eq!(send_review::warnings(&plain("Grazie\n> In allegato il contratto\n>> See attached")), []);
    assert_eq!(send_review::warnings(&Draft { format: BodyFormat::Rich, ..plain("**In** *allegato*\n> no") }), [MissingAttachment]);

    // The signature and the quoted conversation of a reply or a forward are not the text of the draft.
    let desk = Desk::new();
    desk.context.update(|store| {
        store.signatures.push(Signature { id: 900, name: "Studio".into(), body: "In allegato i nostri orari".into(), modified: 0, html: false });
        let source = store.emails.iter().next().unwrap().id;
        store.email_mut(source).unwrap().body = "In allegato il contratto".into();
        Ok(())
    }).unwrap();
    let source = desk.context.read().unwrap().emails.iter().next().unwrap().id;
    for forward in [false, true] {
        let draft = desk.drafts.create(Some(1), Some(source), forward).unwrap();
        assert!(draft.quote.contains("In allegato il contratto"));
        let draft = desk.drafts.save(Draft { to: "cliente@example.com".into(), body: "Ricevuto".into(), signature_id: Some(900), ..draft }).unwrap();
        assert_eq!(desk.asks(&draft), []);
        desk.undo.queue_send(draft.id, draft.updated, &[]).unwrap();
    }
}

#[test]
fn pu06_only_a_real_file_answers_and_a_missing_one_always_stops_the_send() {
    let logo = "<p>In allegato il contratto</p><p><img src=\"data:image/png;base64,AA==\"></p>";
    assert_eq!(send_review::warnings(&html(logo)), [MissingAttachment], "a picture of the text is not a file");
    for file in ["foto.png", "contratto.pdf"] {
        assert_eq!(send_review::warnings(&Draft { attachments: vec![file.into()], ..html(logo) }), []);
    }
    // A draft written in Gmail has the pictures of its text among its files.
    let linked = "<p>In allegato il contratto</p><img src=\"cid:logo@example.com\"><img src='cid:logo@example.com'>";
    for (files, asks) in [
        (vec!["logo.png"], true), (vec!["logo.png", "contratto.pdf"], false), (vec!["logo.png", "foto.jpg"], false),
        (vec!["contratto.pdf"], false),
    ] {
        let draft = Draft { attachments: files.iter().map(|file| file.to_string()).collect(), ..html(linked) };
        assert_eq!(!send_review::warnings(&draft).is_empty(), asks, "{files:?}");
    }
    // A forward keeps the files of its source.
    let desk = Desk::new();
    let source = desk.context.read().unwrap().emails.iter().next().unwrap().id;
    let forward = desk.drafts.create_with_attachments(Some(1), Some(source), true, vec!["contratto.pdf".into()]).unwrap();
    let forward = desk.drafts.save(Draft { to: "cliente@example.com".into(), body: "Ti allego il contratto".into(), ..forward }).unwrap();
    assert_eq!(desk.asks(&forward), []);

    let lost = desk.write("Contratto", "In allegato il contratto");
    let lost = desk.drafts.save(Draft { attachments: vec!["mancante.pdf".into()], ..lost }).unwrap();
    for accepted in [vec![], vec![MissingAttachment]] {
        assert_eq!(desk.refusal(&lost, &accepted), "validation", "what was accepted before does not bring the file back");
    }
    assert!(desk.drafts.send_warnings(lost.id, lost.updated).is_err(), "an error, not a question");
    assert_eq!((desk.queued(), desk.sent()), (0, 0));
}

#[test]
fn pu07_a_subject_is_missing_when_nobody_wrote_one() {
    let desk = Desk::new();
    for subject in ["", "   ", "\u{a0}\u{2003}\u{3000}\t", "\u{200b}\u{feff}"] {
        let draft = desk.write(subject, "Ciao");
        assert_eq!(desk.asks(&draft), [MissingSubject], "{subject:?}");
        assert_eq!(desk.refusal(&draft, &[]), "send_confirmation_required");
        assert_eq!(desk.context.read().unwrap().drafts.iter().find(|d| d.id == draft.id).unwrap().subject, subject, "the field stays as it was");
    }
    // Short, or the same word as an automatic mark, but written by the person.
    for subject in ["OK", "?", "Re:", "Fwd:", "Re"] {
        assert_eq!(desk.asks(&desk.write(subject, "Ciao")), [], "{subject:?}");
    }

    let source = desk.context.read().unwrap().emails.iter().next().unwrap().id;
    let answer = |of: &str, forward| {
        desk.context.update(|store| {
            store.email_mut(source).unwrap().subject = of.into();
            Ok(())
        }).unwrap();
        let draft = desk.drafts.create(Some(1), Some(source), forward).unwrap();
        desk.drafts.save(Draft { to: "cliente@example.com".into(), ..draft }).unwrap()
    };
    // «(no subject)» is what the list shows for a message without one.
    for (of, forward, subject) in [
        ("", false, "Re: "), ("(no subject)", false, "Re: "), ("(no subject)", true, "Fwd: "),
        ("Re:", false, "Re:"), ("RE: Re:", false, "RE: Re:"), ("Re:", true, "Fwd: Re:"),
    ] {
        let draft = answer(of, forward);
        assert_eq!(draft.subject, subject);
        assert_eq!(desk.asks(&draft), [MissingSubject], "{of:?} {forward}");
    }
    for (of, forward) in [("Preventivo", false), ("Preventivo", true), ("Re: Preventivo", false)] {
        assert_eq!(desk.asks(&answer(of, forward)), [], "{of:?} {forward}");
    }
    let shortened = desk.drafts.save(Draft { subject: "Re: OK".into(), ..answer("", false) }).unwrap();
    assert_eq!(desk.asks(&shortened), []);
    assert_eq!((desk.queued(), desk.sent()), (0, 0), "asking queues nothing");
}

#[test]
fn an_accepted_question_holds_for_its_revision_and_its_warnings_only() {
    let desk = Desk::new();
    let draft = desk.write("", "In allegato il contratto");
    let both = [MissingAttachment, MissingSubject];
    assert_eq!(desk.asks(&draft), both);
    assert_eq!(desk.refusal(&draft, &[MissingSubject]), "send_confirmation_required", "one of the two was never read");

    // Another window changes the sender or the text before the answer.
    for change in [
        Draft { account_id: 2, signature_id: None, ..draft.clone() },
        Draft { body: "Ti allego la fattura".into(), ..draft.clone() },
    ] {
        let current = desk.context.read().unwrap().drafts.iter().find(|d| d.id == draft.id).unwrap().updated;
        let changed = desk.drafts.save(Draft { updated: current, ..change }).unwrap();
        assert_eq!(desk.refusal(&draft, &both), "revision_conflict");
        assert_eq!(desk.drafts.send_warnings(draft.id, draft.updated).unwrap_err().code, "revision_conflict");
        assert_eq!(desk.asks(&changed), both, "the new question reads the current revision");
    }
    let current = desk.context.read().unwrap().drafts.iter().find(|d| d.id == draft.id).unwrap().clone();
    let fixed = desk.drafts.save(Draft { subject: "Contratto".into(), ..current }).unwrap();
    assert_eq!(desk.refusal(&fixed, &both), "send_confirmation_required", "the answer was to another question");
    assert_eq!((desk.queued(), desk.sent()), (0, 0));
    desk.undo.queue_send(fixed.id, fixed.updated, &[MissingAttachment]).unwrap();
}

#[test]
fn pu09_a_double_confirmation_queues_once_and_undo_gives_the_draft_back() {
    let desk = Desk::new();
    let draft = desk.write("", "Ciao");
    desk.clock.0.fetch_add(90_000, Ordering::SeqCst);
    let pending = desk.undo.queue_send(draft.id, draft.updated, &[MissingSubject]).unwrap();
    assert_eq!(pending.created_at_ms, desk.clock.now_ms(), "the time to undo starts with the queue, not with the question");
    assert!(desk.undo.queue_send(draft.id, draft.updated, &[MissingSubject]).is_err());
    assert_eq!(desk.queued(), 1);

    desk.undo.undo(pending.id).unwrap();
    desk.wait(60_000);
    assert_eq!((desk.queued(), desk.sent()), (0, 0));
    assert_eq!(desk.context.read().unwrap().drafts.iter().find(|d| d.id == draft.id), Some(&draft));
}

#[test]
fn pu09_a_confirmed_send_leaves_once_through_a_restart_and_a_retry_without_new_questions() {
    let desk = Desk::new();
    let draft = desk.write("", "In allegato il contratto");
    desk.undo.queue_send(draft.id, draft.updated, &[MissingAttachment, MissingSubject]).unwrap();
    let desk = desk.restarted();
    desk.gateway.offline.store(true, Ordering::SeqCst);
    desk.wait(5_000);
    assert_eq!(desk.sent(), 0, "the first attempt did not start");
    let desk = desk.restarted();
    for _ in 0..3 {
        desk.wait(600_000);
    }
    assert_eq!(desk.sent(), 1);
    let store = desk.context.read().unwrap();
    assert!(store.undo_actions.is_empty() && store.drafts.iter().all(|d| d.id != draft.id));
}

#[test]
fn an_assistant_a_schedule_and_a_discarded_draft_are_never_asked() {
    let desk = Desk::new();
    let assistant = desk.write("", "In allegato il contratto");
    assert_eq!(desk.refusal(&assistant, &[]), "send_confirmation_required");
    mcp_outbox::enqueue(desk.context.clone(), assistant.id, Some(assistant.updated), Some("agent-1"), None, true, None).unwrap();
    let later = desk.write("", "In allegato il contratto");
    desk.undo.queue_draft_revision(later.id, "schedule", Some(desk.clock.now() + 3600), later.updated).unwrap();
    let gone = desk.write("", "In allegato il contratto");
    desk.undo.queue_draft_revision(gone.id, "discard", None, gone.updated).unwrap();
}

#[test]
fn a_reply_keeps_the_subject_whatever_marks_stand_before_it() {
    for (source, reply) in [("Ordine 12", "Re: Ordine 12"), ("Re: Ordine 12", "RE: re:Ordine 12 "), ("Fwd: Ordine 12", "Re: Fwd: Ordine 12"), ("(no subject)", "Re: "), ("", "")] {
        assert!(send_review::same_subject(source, reply), "{source:?} and {reply:?}");
    }
    for (source, reply) in [("Ordine 12", "Ordine 13"), ("Ordine 12", "Re: Ordine 12 bis"), ("Ordine 12", ""), ("Perché", "Re: Perchè")] {
        assert!(!send_review::same_subject(source, reply), "{source:?} and {reply:?}");
    }
}
