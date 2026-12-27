//! The mailbox the conversation work is measured on (plan of 27 December 2026, phase 0). Made here
//! from `SEED` alone, so every run and every phase compares the same mail: no real account, no
//! service, no model. What the list, the filters and the quotes gave for it before the
//! conversations moved to SQLite is in `conversation_reference.txt`.
use qamille::{
    domain::{
        indexing::{MessageIndexState, VERSION},
        meeting::{MeetingDetail, SummaryVersion, TranscriptSegment, TranscriptVersion},
        pec::{ORIGINAL_NAME, PecInfo, PecKind},
    },
    model::*,
};

pub const SEED: u64 = 20_261_227;
/// After every past date of the sample and before all its deadlines: a row made at the time of the
/// computer that runs the test is then the row made at `NOW`.
pub const NOW: i64 = 1_800_000_000;
/// The deadline of what is still snoozed or waiting (year 2096).
pub const DEADLINE: i64 = 4_000_000_000;
pub const WORK: u32 = 1;
pub const CERTIFIED: u32 = 2;
/// 3 March 2026, 09:00 UTC.
const QUOTE_DAY: i64 = 1_772_528_400;
const HOUR: i64 = 3_600;
const DAY: i64 = 24 * HOUR;
const LONG_CONVERSATION: u64 = 160;
const OTHER_MAIL: u64 = 260;
/// Ids above `i64::MAX` are stored as negative integers: their order is the one to get wrong.
const HIGH: u64 = 1 << 63;

/// The messages the tests name.
pub mod id {
    /// The quote of 3 March (15.000 €), the discount of 5, the agreement of 6 (12.500 €), the start of 7.
    pub const QUOTE: u64 = 301;
    pub const DISCOUNT: u64 = 302;
    pub const AGREEMENT: u64 = 303;
    pub const START: u64 = 304;
    /// The same Message-ID received by both accounts.
    pub const SHARED_WORK: u64 = 310;
    pub const SHARED_CERTIFIED: u64 = 311;
    /// One conversation in the Inbox, Sent, Spam and the Trash.
    pub const ORDER_ASKED: u64 = 320;
    pub const ORDER_ANSWERED: u64 = 321;
    pub const ORDER_CONFIRMED: u64 = 322;
    pub const ORDER_SPAM: u64 = 323;
    pub const ORDER_TRASHED: u64 = 324;
    /// A certified message with its two receipts and the answer.
    pub const PEC_SENT: u64 = 330;
    pub const PEC_ACCEPTED: u64 = 331;
    pub const PEC_DELIVERED: u64 = 332;
    pub const PEC_ANSWER: u64 = 333;
    /// No Message-ID and no thread: each alone, although the subject is the same.
    pub const NAMELESS: [u64; 2] = [340, 341];
    pub const SNOOZED: u64 = 350;
    pub const RETURNED: u64 = 351;
    pub const WAITING: u64 = 352;
    pub const DUE: u64 = 353;
    pub const SET_ASIDE: u64 = 354;
    /// Pinned in the Archive, with an answer in the Inbox.
    pub const PINNED: u64 = 355;
    pub const PINNED_ANSWER: u64 = 356;
    /// A reply cycle.
    pub const CYCLE: [u64; 2] = [360, 361];
    /// Same date, ids on the two sides of `i64::MAX`.
    pub const SAME_TIME: [u64; 2] = [370, super::HIGH + 1];
    pub const FIRST_OF_LONG: u64 = 1_000;
}

pub struct Rng(u64);
impl Rng {
    pub fn new(seed: u64) -> Self {
        Self(seed | 1)
    }
    pub fn next(&mut self, bound: u64) -> u64 {
        self.0 ^= self.0 << 13;
        self.0 ^= self.0 >> 7;
        self.0 ^= self.0 << 17;
        self.0 % bound.max(1)
    }
}

/// A received message as the provider stores it: an answer carries its parent in `thread_id` too,
/// a first message its own Message-ID.
pub fn mail(id: u64, account_id: u32, folder: &str, message_id: &str, answers: &str, date: i64) -> Email {
    let hash = format!("hash-{id}");
    Email {
        id,
        account_id,
        folder: folder.into(),
        message_id: message_id.into(),
        in_reply_to: answers.into(),
        thread_id: if answers.is_empty() { message_id } else { answers }.into(),
        subject: format!("Messaggio {id}"),
        from_name: format!("Mittente {}", id % 17),
        from_addr: format!("mittente{}@example.invalid", id % 17),
        to: vec!["lavoro@example.invalid".into()],
        body: format!("Testo del messaggio {id}."),
        // Its passages are on the disk already: nothing here has to be embedded again.
        search_index: MessageIndexState { version: VERSION, content_hash: hash.clone(), ..Default::default() },
        remote_content_hash: hash,
        date,
        ..Default::default()
    }
}
fn file(id: u64, name: &str, size: u64, text: &str) -> Attachment {
    Attachment { id, name: name.into(), size, mime: "application/pdf".into(), path: None, inline_text: Some(text.into()) }
}

/// The quote, the discount, the agreement and the start of the work.
pub fn negotiation() -> Vec<Email> {
    let giulia = |email: Email| Email {
        from_name: "Giulia Ferri".into(),
        from_addr: "giulia@cantiere.example.invalid".into(),
        labels: vec!["Progetto".into(), "Preventivi".into()],
        category: Category::Priority,
        ..email
    };
    vec![
        giulia(Email {
            subject: "Preventivo PRV-418".into(),
            body: "In allegato il preventivo PRV-418. Il totale proposto è 15.000 €.".into(),
            attachments: vec![file(3_010, "PRV-418.pdf", 48_000, "Preventivo PRV-418. Totale 15.000 €.")],
            read: true,
            ..mail(id::QUOTE, WORK, "Inbox", "prv-1@cantiere", "", QUOTE_DAY)
        }),
        // Written here: `thread_id` is the one of the parent, a level above the direct answer.
        Email {
            subject: "Re: Preventivo PRV-418".into(),
            from_name: "Lavoro".into(),
            from_addr: "lavoro@example.invalid".into(),
            body: "Come detto in riunione, chiediamo uno sconto sul preventivo PRV-418.".into(),
            local_sent: true,
            read: true,
            ..mail(id::DISCOUNT, WORK, "Sent", "prv-2@qamille", "prv-1@cantiere", QUOTE_DAY + 2 * DAY)
        },
        giulia(Email {
            subject: "Re: Preventivo PRV-418".into(),
            body: "Confermiamo il nuovo totale di 12.500 € per il preventivo PRV-418.".into(),
            ..mail(id::AGREEMENT, WORK, "Inbox", "prv-3@cantiere", "prv-2@qamille", QUOTE_DAY + 3 * DAY)
        }),
        giulia(Email {
            subject: "Avvio lavori".into(),
            body: "I lavori cominciano lunedì, come concordato.".into(),
            labels: vec!["Progetto".into()],
            ..mail(id::START, WORK, "Inbox", "prv-4@cantiere", "prv-3@cantiere", QUOTE_DAY + 4 * DAY)
        }),
    ]
}

fn named() -> Vec<Email> {
    let at = |hours: i64| QUOTE_DAY + 10 * DAY + hours * HOUR;
    let pec = |kind: PecKind| Some(Box::new(PecInfo { kind, identifier: format!("pec-{kind:?}"), ..Default::default() }));
    let mut emails = negotiation();
    emails.extend([
        mail(id::SHARED_WORK, WORK, "Inbox", "circolare@example", "", at(0)),
        mail(id::SHARED_CERTIFIED, CERTIFIED, "Inbox", "circolare@example", "", at(0)),
        mail(id::ORDER_ASKED, WORK, "Inbox", "ordine-1@x", "", at(1)),
        Email { local_sent: true, read: true, ..mail(id::ORDER_ANSWERED, WORK, "Sent", "ordine-2@x", "ordine-1@x", at(2)) },
        mail(id::ORDER_CONFIRMED, WORK, "Inbox", "ordine-3@x", "ordine-2@x", at(3)),
        mail(id::ORDER_SPAM, WORK, "Spam", "ordine-4@x", "ordine-1@x", at(4)),
        mail(id::ORDER_TRASHED, WORK, "Trash", "ordine-5@x", "ordine-1@x", at(5)),
        Email { pec: pec(PecKind::Sent), local_sent: true, read: true, ..mail(id::PEC_SENT, CERTIFIED, "Sent", "pec-1@legal", "", at(6)) },
        Email { pec: pec(PecKind::Accepted), ..mail(id::PEC_ACCEPTED, CERTIFIED, "Inbox", "pec-acc@gestore", "pec-1@legal", at(7)) },
        Email { pec: pec(PecKind::Delivered), read: true, ..mail(id::PEC_DELIVERED, CERTIFIED, "Inbox", "pec-cons@gestore", "pec-1@legal", at(8)) },
        Email {
            pec: pec(PecKind::Certified),
            // The certified original is kept with the message and is not one of its files.
            attachments: vec![
                file(3_330, "atto.pdf", 12_000, "Atto firmato"),
                Attachment { id: 3_331, name: ORIGINAL_NAME.into(), size: 15_000, mime: "message/rfc822".into(), path: None, inline_text: None },
            ],
            ..mail(id::PEC_ANSWER, CERTIFIED, "Inbox", "pec-2@legal", "pec-1@legal", at(9))
        },
        Email { subject: "Avviso".into(), ..mail(id::NAMELESS[0], WORK, "Inbox", "", "", at(10)) },
        Email { subject: "Avviso".into(), ..mail(id::NAMELESS[1], WORK, "Inbox", "", "", at(10)) },
        Email { snoozed_until: Some(DEADLINE), ..mail(id::SNOOZED, WORK, "Inbox", "rinviato@x", "", at(11)) },
        Email { snoozed_until: Some(at(20)), returned_at: Some(at(20)), ..mail(id::RETURNED, WORK, "Inbox", "tornato@x", "", at(12)) },
        Email { reminder_at: Some(DEADLINE), read: true, ..mail(id::WAITING, WORK, "Inbox", "attesa@x", "", at(13)) },
        Email { due: Some(DEADLINE), ..mail(id::DUE, WORK, "Archive", "scadenza@x", "", at(14)) },
        Email { set_aside: true, read: true, ..mail(id::SET_ASIDE, CERTIFIED, "Inbox", "parte@x", "", at(15)) },
        Email { pinned: true, read: true, ..mail(id::PINNED, WORK, "Archive", "puntina@x", "", at(16)) },
        Email { category: Category::Newsletter, ..mail(id::PINNED_ANSWER, WORK, "Inbox", "risposta@x", "puntina@x", at(17)) },
        mail(id::CYCLE[0], WORK, "Inbox", "ciclo-a@x", "ciclo-b@x", at(18)),
        mail(id::CYCLE[1], WORK, "Inbox", "ciclo-b@x", "ciclo-a@x", at(18)),
        mail(id::SAME_TIME[0], WORK, "Inbox", "pari-a@x", "", at(19)),
        mail(id::SAME_TIME[1], WORK, "Inbox", "pari-b@x", "", at(19)),
    ]);
    emails
}

/// Each answers an earlier one: the group is found only by following every link.
fn long_conversation(rng: &mut Rng) -> Vec<Email> {
    (0..LONG_CONVERSATION)
        .map(|n| {
            let answers = if n == 0 { String::new() } else { format!("lungo-{}@x", rng.next(n)) };
            Email {
                subject: "Discussione lunga".into(),
                read: rng.next(10) > 0,
                labels: if n % 40 == 0 { vec!["Progetto".into()] } else { vec![] },
                ..mail(
                    id::FIRST_OF_LONG + n,
                    WORK,
                    ["Inbox", "Archive", "Archive", "Sent", "Trash"][rng.next(5) as usize],
                    &format!("lungo-{n}@x"),
                    &answers,
                    QUOTE_DAY - 30 * DAY + n as i64 * HOUR,
                )
            }
        })
        .collect()
}

/// Ordinary mail of both accounts, with the links, flags and equal dates a real mailbox has.
fn other_mail(rng: &mut Rng) -> Vec<Email> {
    let labels = ["Progetto", "Amministrazione", "Viaggi", "Preventivi"];
    (0..OTHER_MAIL)
        .map(|n| {
            let account = 1 + rng.next(2) as u32;
            let (message_id, answers, thread) = match rng.next(10) {
                0..5 => (format!("altro-{n}@x"), String::new(), None),
                5..8 => (format!("altro-{n}@x"), format!("altro-{}@x", rng.next(n.max(1))), None),
                // Joined by the provider's thread, not by an answer.
                8 => (format!("<altro-{n}@x>"), String::new(), Some(format!("filo-{}@x", rng.next(20)))),
                _ => (String::new(), String::new(), None),
            };
            let folder = ["Inbox", "Inbox", "Inbox", "Archive", "Archive", "Sent", "Spam", "Trash"][rng.next(8) as usize];
            let id = 5_000 + n + if rng.next(8) == 0 { HIGH } else { 0 };
            let mut email = mail(id, account, folder, &message_id, &answers, QUOTE_DAY - 60 * DAY + rng.next(120) as i64 * 6 * HOUR);
            if let Some(thread) = thread {
                email.thread_id = thread;
            }
            email.read = rng.next(3) > 0;
            email.done = rng.next(12) == 0;
            email.pinned = rng.next(25) == 0;
            email.set_aside = rng.next(20) == 0;
            email.category = Category::ALL[rng.next(6) as usize];
            email.labels = (0..rng.next(3)).map(|_| labels[rng.next(4) as usize].to_string()).collect();
            email.attachments = (0..rng.next(3)).map(|k| file(id.wrapping_mul(10) + k, &format!("file-{k}.pdf"), 100 + k, "allegato")).collect();
            match rng.next(15) {
                0 => email.snoozed_until = Some(DEADLINE + n as i64),
                1 => email.reminder_at = Some(DEADLINE + n as i64),
                2 => email.due = Some(DEADLINE + n as i64),
                _ => {}
            }
            email
        })
        .collect()
}

/// The whole sample. The messages are in the order they were stored, which is not the one of their dates.
pub fn store() -> Store {
    let mut rng = Rng::new(SEED);
    let account = |id: u32, name: &str, email: &str| Account { id, name: name.into(), email: email.into(), ..Default::default() };
    let mut store = Store {
        accounts: vec![account(WORK, "Lavoro", "lavoro@example.invalid"), account(CERTIFIED, "Certificata", "certificata@legal.example.invalid")],
        next_id: 9_000,
        ..Default::default()
    };
    store.settings.time_zone = "UTC".into();
    store.settings.locale = "it-IT".into();
    let mut emails = other_mail(&mut rng);
    emails.extend(named());
    emails.extend(long_conversation(&mut rng));
    store.emails = emails.into();
    store.drafts = vec![
        Draft {
            id: 6_001,
            account_id: WORK,
            to: "giulia@cantiere.example.invalid".into(),
            subject: "Re: Avvio lavori".into(),
            body: "Va bene lunedì.".into(),
            reply_to: Some(id::START),
            updated: QUOTE_DAY + 5 * DAY,
            ..Default::default()
        },
        Draft { id: 6_002, account_id: CERTIFIED, subject: "Bozza PEC".into(), body: "Da completare".into(), updated: QUOTE_DAY, ..Default::default() },
    ];
    store.events = vec![Event { id: 7_001, title: "Riunione cantiere".into(), start: QUOTE_DAY + 2 * DAY, end: QUOTE_DAY + 2 * DAY + HOUR, ..Default::default() }];
    store.meetings = vec![meeting(2).meeting];
    store
}

/// One change of the many a mailbox sees in years, of any kind. `next` is the last id given.
#[allow(dead_code)]
pub fn random_change(rng: &mut Rng, store: &mut Store, next: &mut u64) {
    let any = |rng: &mut Rng, store: &Store| rng.next(store.emails.len() as u64) as usize;
    let at = any(rng, store);
    let other = store.emails[any(rng, store)].clone();
    let mut new = |answers: &str| {
        *next += 1;
        mail(*next, other.account_id, "Inbox", &format!("nuovo-{next}@x"), answers, NOW - 1_000 + *next as i64 % 997)
    };
    match rng.next(15) {
        0 | 1 => store.emails[at].read = !store.emails[at].read,
        2 => store.emails[at].folder = ["Inbox", "Archive", "Trash", "Spam"][rng.next(4) as usize].into(),
        3 => store.emails[at].labels = vec!["Progetto".into(), "Viaggi".into()],
        4 => drop(store.emails.remove(at)),
        5 => store.emails.push(new(&other.message_id)),
        // The parent of messages already here arrives after them, and answers another conversation.
        6 => store.emails.push(Email { message_id: other.thread_id.clone(), ..new(&store.emails[at].message_id) }),
        7 => store.emails[at].thread_id = other.message_id.clone(),
        8 => store.emails[at].account_id = 3 - store.emails[at].account_id,
        9 => store.emails[at].pinned = !store.emails[at].pinned,
        10 => store.emails[at].done = !store.emails[at].done,
        // Before the messages already here: all the ones after it are stored again.
        11 => store.emails.insert(at, new(&other.message_id)),
        12 => store.emails[at].snoozed_until = Some(DEADLINE),
        13 => store.emails[at].attachments.clear(),
        _ => store.emails[at].message_id = String::new(),
    }
}

/// The quote after its PDF was replaced: the same message, another file.
#[allow(dead_code)]
pub fn quote_with_another_pdf() -> Email {
    let mut quote = negotiation().remove(0);
    quote.attachments = vec![file(3_011, "PRV-418-rev2.pdf", 49_500, "Preventivo PRV-418, revisione 2. Totale 12.500 €.")];
    quote
}

/// The meeting of 5 March at its first or second transcript: the correction changes the figure.
pub fn meeting(revision: usize) -> MeetingDetail {
    let transcript = |version: &str, discount: &str| TranscriptVersion {
        id: version.into(),
        created_at: QUOTE_DAY + 2 * DAY + HOUR,
        language: "it".into(),
        segments: vec![
            TranscriptSegment {
                id: format!("{version}-1"),
                start_ms: 60_000,
                end_ms: 65_000,
                text: "Partiamo dal preventivo PRV-418 di 15.000 €.".into(),
                source: "microphone".into(),
                ..Default::default()
            },
            TranscriptSegment {
                id: format!("{version}-2"),
                start_ms: 125_000,
                end_ms: 131_000,
                text: format!("Per il preventivo PRV-418 proponiamo uno sconto di {discount} €."),
                source: "system".into(),
                ..Default::default()
            },
        ],
        complete: true,
        ..Default::default()
    };
    let mut detail = MeetingDetail::legacy(Meeting {
        id: 8_001,
        title: "Riunione cantiere".into(),
        date: QUOTE_DAY + 2 * DAY,
        duration_secs: 1_800,
        event_id: Some(7_001),
        ..Default::default()
    });
    let versions = [transcript("trascrizione-1", "2.000"), transcript("trascrizione-2", "2.500")];
    detail.active_transcript = Some(versions[revision - 1].id.clone());
    detail.transcripts = versions[..revision].to_vec();
    detail.revision = revision as u64;
    detail.summaries = vec![SummaryVersion {
        id: format!("sintesi-{revision}"),
        created_at: QUOTE_DAY + 2 * DAY + 2 * HOUR,
        transcript_version: detail.active_transcript.clone(),
        input_revision: revision as u64,
        language: "it".into(),
        model: "simulato".into(),
        summary: "Chiesto uno sconto sul preventivo.".into(),
        key_points: vec![],
        decisions: vec![],
        actions: vec![],
        complete: true,
    }];
    detail.active_summary = Some(format!("sintesi-{revision}"));
    detail
}
