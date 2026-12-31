//! Italian certified mail (PEC): what a provider's envelope or receipt says, and which sent
//! message each receipt belongs to. Rules: DM 2 November 2005, technical annex (RFC 6109).
//!
//! A message is read by its headers and `daticert.xml`, never by its subject.
//! shortcut: the provider's S/MIME signature is not verified, so nothing here may be shown as
//! "verified"; add the check against AgID CA1 before the interface claims it.
use super::emails::{Parts, Which};
use super::mail_export::key;
use super::model::{Account, Attachment, Email, Store};
use super::message::{Message, file_name};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;

/// `Account::provider_id` of a certified mailbox.
pub const PROVIDER: &str = "pec";
/// The untouched message as the provider delivered it, kept beside its attachments: it is the proof.
pub const ORIGINAL_NAME: &str = "originale-pec.eml";
/// A second notice this long after acceptance is the final one (the rules place it between 22
/// and 24 hours, the first at 12); both carry the same header.
const FINAL_NOTICE_SECS: i64 = 20 * 3600;

impl Account {
    pub fn is_pec(&self) -> bool {
        self.resolved_provider_id() == PROVIDER
    }
}

#[derive(Serialize, Deserialize, Clone, Copy, Debug, Default, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum PecKind {
    /// In a certified mailbox, but without an envelope: a notice of the provider itself.
    #[default]
    Plain,
    /// `X-Trasporto: posta-certificata`.
    Certified,
    /// `X-Trasporto: errore`: ordinary mail the provider let in. Nothing in it is certified.
    Anomaly,
    /// Written by this mailbox.
    Sent,
    Accepted,
    Refused,
    /// Handover between providers; not normally delivered to a person.
    Relayed,
    Delivered,
    Undelivered,
    /// No delivery within 12 hours, or the final notice within 24.
    Late,
    VirusFound,
}

impl PecKind {
    pub fn is_receipt(self) -> bool {
        !matches!(self, Self::Plain | Self::Certified | Self::Anomaly | Self::Sent)
    }
    /// A receipt that only confirms: filed with its message instead of waiting in the inbox.
    pub fn is_confirmation(self) -> bool {
        matches!(self, Self::Accepted | Self::Relayed | Self::Delivered)
    }
}

#[derive(Serialize, Deserialize, Clone, Copy, Debug, Default, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum PecState {
    /// Handed to the provider; no receipt yet.
    #[default]
    Submitted,
    Accepted,
    /// An ordinary mailbox: accepted, and no certified delivery can follow.
    Ordinary,
    Late,
    Delivered,
    Undelivered,
    Refused,
}

#[derive(Serialize, Deserialize, Clone, Debug, Default, PartialEq, Eq)]
#[serde(default)]
pub struct PecRecipient {
    pub address: String,
    pub state: PecState,
    /// Certified time of `state`, in Unix seconds; 0 while unknown.
    pub at: i64,
}

/// What Qamille knows about one message of a certified mailbox.
#[derive(Serialize, Deserialize, Clone, Debug, Default, PartialEq, Eq)]
#[serde(default)]
pub struct PecInfo {
    pub kind: PecKind,
    /// The provider's identifier of the message (`identificativo`).
    pub identifier: String,
    /// The Message-ID the sender's program gave it (`X-Riferimento-Message-ID`, `msgid`).
    pub reference: String,
    /// Certified time, in Unix seconds; 0 when the provider states none.
    pub at: i64,
    /// The provider's own explanation of a refusal or a failed delivery.
    pub error: String,
    /// On an acceptance, the recipients with their type; on a delivery notice, the one it is
    /// about; on a sent message, the state of each (`link`).
    pub recipients: Vec<PecRecipient>,
}

pub struct Envelope {
    pub info: PecInfo,
    /// The message the sender wrote (`postacert.eml`), for `Certified` and `Anomaly`.
    pub inner: Option<Vec<u8>>,
}

/// Reads the provider's envelope or receipt; `None` for a message without one.
pub fn open(raw: &[u8]) -> Option<Envelope> {
    let message = Message::parse(raw)?;
    let header = |name: &'static str| message.header(name).map(|v| v.trim().to_lowercase());
    let kind = match header("X-Ricevuta").as_deref() {
        Some("accettazione") => PecKind::Accepted,
        Some("non-accettazione") => PecKind::Refused,
        Some("presa-in-carico") => PecKind::Relayed,
        Some("avvenuta-consegna") => PecKind::Delivered,
        Some("errore-consegna") => PecKind::Undelivered,
        Some("preavviso-errore-consegna") => PecKind::Late,
        Some("rilevazione-virus") => PecKind::VirusFound,
        _ => match header("X-Trasporto").as_deref() {
            Some("posta-certificata") => PecKind::Certified,
            Some("errore") => PecKind::Anomaly,
            _ => return None,
        },
    };
    // Found by name or type, never by position: the order is free and providers add parts.
    // `certdata.xml` is the name RFC 6109 gives to the same file.
    let xml = message.named(&["daticert.xml", "certdata.xml"])
        .map(|part| String::from_utf8_lossy(&part.text_bytes()).into_owned())
        .unwrap_or_default();
    let mut info = certification(&xml, kind);
    if info.reference.is_empty() {
        info.reference = message.header("X-Riferimento-Message-ID").map(key).unwrap_or_default().to_string();
    }
    let inner = matches!(kind, PecKind::Certified | PecKind::Anomaly)
        .then(|| {
            message.named(&["postacert.eml"])
                .or_else(|| message.embedded_message())
                .map(|part| part.bytes().into_owned())
        })
        .flatten()
        .filter(|bytes| !bytes.is_empty());
    Some(Envelope { info, inner })
}

fn certification(xml: &str, kind: PecKind) -> PecInfo {
    let xml = without_comments(xml);
    let at = elements(&xml, "data").next().and_then(|(attributes, content)| {
        let zone = attribute(attributes, "zona").unwrap_or_else(|| "+0100".into());
        let (day, hour) = (first(content, "giorno"), first(content, "ora"));
        chrono::DateTime::parse_from_str(&format!("{day} {hour} {zone}"), "%d/%m/%Y %H:%M:%S %z").ok()
    });
    let at = at.map_or(0, |time| time.timestamp());
    let listed = || {
        elements(&xml, "destinatari").map(move |(attributes, content)| PecRecipient {
            address: unescape(content),
            state: match attribute(attributes, "tipo") {
                Some(kind) if kind.eq_ignore_ascii_case("esterno") => PecState::Ordinary,
                _ => PecState::Accepted,
            },
            at,
        })
    };
    let recipients = match kind {
        PecKind::Accepted => listed().collect(),
        PecKind::Delivered | PecKind::Undelivered | PecKind::Late => {
            let state = match kind {
                PecKind::Delivered => PecState::Delivered,
                PecKind::Undelivered => PecState::Undelivered,
                _ => PecState::Late,
            };
            let about: Vec<_> = elements(&xml, "consegna").map(|(_, content)| unescape(content)).filter(|a| !a.is_empty()).collect();
            let everyone: Vec<_> = listed().map(|r| r.address).collect();
            // Without the recipient it is about, a notice speaks for one only when there is one.
            let about = if about.is_empty() && everyone.len() == 1 { everyone } else { about };
            about.into_iter().map(|address| PecRecipient { address, state, at }).collect()
        }
        _ => Vec::new(),
    };
    let mut error = first(&xml, "errore-esteso");
    if error.is_empty() {
        error = elements(&xml, "postacert").next().and_then(|(attributes, _)| attribute(attributes, "errore"))
            .filter(|value| !value.eq_ignore_ascii_case("nessuno")).unwrap_or_default();
    }
    PecInfo {
        kind,
        identifier: key(&first(&xml, "identificativo")).to_string(),
        reference: key(&first(&xml, "msgid")).to_string(),
        at,
        error,
        recipients,
    }
}

// `daticert.xml` is a flat file of a fixed vocabulary: a reader of its elements is enough, and
// having no DTD or entity support it cannot be made to open anything.

fn without_comments(xml: &str) -> String {
    let mut output = String::with_capacity(xml.len());
    let mut rest = xml;
    while let Some(start) = rest.find("<!--") {
        output.push_str(&rest[..start]);
        let Some(end) = rest[start..].find("-->") else { return output };
        rest = &rest[start + end + 3..];
    }
    output.push_str(rest);
    output
}

/// Attributes and content of each `<name>` element, in order.
fn elements<'a>(xml: &'a str, name: &'a str) -> impl Iterator<Item = (&'a str, &'a str)> + 'a {
    let mut rest = xml;
    std::iter::from_fn(move || {
        loop {
            let start = rest.find('<')?;
            rest = &rest[start + 1..];
            let Some(after) = rest.strip_prefix(name).filter(|after| after.starts_with(|c: char| c.is_whitespace() || c == '>' || c == '/')) else { continue };
            let end = after.find('>')?;
            let attributes = &after[..end];
            let content = &after[end + 1..];
            if attributes.ends_with('/') {
                rest = content;
                return Some((attributes, ""));
            }
            let close = content.find(&format!("</{name}"))?;
            rest = &content[close..];
            return Some((attributes, &content[..close]));
        }
    })
}

fn first(xml: &str, name: &str) -> String {
    elements(xml, name).next().map(|(_, content)| unescape(content)).unwrap_or_default()
}

fn attribute(attributes: &str, name: &str) -> Option<String> {
    let mut rest = attributes;
    while let Some((before, after)) = rest.split_once('=') {
        let after = after.trim_start();
        let quote = after.chars().next().filter(|c| matches!(c, '"' | '\''))?;
        let (value, next) = after[1..].split_once(quote)?;
        if before.trim() == name {
            return Some(unescape(value));
        }
        rest = next;
    }
    None
}

fn unescape(text: &str) -> String {
    let text = text.trim();
    let text = text.strip_prefix("<![CDATA[").and_then(|t| t.strip_suffix("]]>")).unwrap_or(text).trim();
    let mut output = String::with_capacity(text.len());
    let mut rest = text;
    while let Some(start) = rest.find('&') {
        output.push_str(&rest[..start]);
        rest = &rest[start..];
        let decoded = rest.find(';').and_then(|end| {
            let name = &rest[1..end];
            let value = match name {
                "lt" => '<',
                "gt" => '>',
                "amp" => '&',
                "quot" => '"',
                "apos" => '\'',
                _ => {
                    let digits = name.strip_prefix('#')?;
                    let code = match digits.strip_prefix('x') {
                        Some(hex) => u32::from_str_radix(hex, 16),
                        None => digits.parse(),
                    };
                    char::from_u32(code.ok()?)?
                }
            };
            Some((value, end + 1))
        });
        let (value, used) = decoded.unwrap_or(('&', 1));
        output.push(value);
        rest = &rest[used..];
    }
    output.push_str(rest);
    output
}

/// The stored original of a message, when it has one.
pub fn original(email: &Email) -> Option<&Attachment> {
    original_at(email).map(|at| &email.attachments[at])
}

pub fn original_at(email: &Email) -> Option<usize> {
    email.pec.as_ref()?;
    email.attachments.iter().rposition(|a| a.name == ORIGINAL_NAME && a.mime == "message/rfc822")
}

/// The files the sender attached: neither the stored original nor a repeated calendar is one of them.
pub fn files(email: &Email) -> impl Iterator<Item = &Attachment> {
    let original = original_at(email);
    email.attachments.iter().enumerate()
        .filter(move |(at, file)| Some(*at) != original && !repeats_calendar(file, &email.attachments))
        .map(|(_, file)| file)
}

/// Whether `file` is a calendar with an invented name and the same size as a named one: an invitation from Google
/// carries its calendar twice. In doubt both are shown.
fn repeats_calendar(file: &Attachment, files: &[Attachment]) -> bool {
    const CALENDAR: &str = "text/calendar";
    if file.size == 0 || !file.mime.eq_ignore_ascii_case(CALENDAR) {
        return false;
    }
    let invented = file_name(None, CALENDAR);
    let is_calendar = |other: &Attachment| {
        ["application/ics", CALENDAR].iter().any(|mime| other.mime.eq_ignore_ascii_case(mime)) || other.name.to_ascii_lowercase().ends_with(".ics")
    };
    file.name == invented && files.iter().any(|other| other.name != invented && other.size == file.size && is_calendar(other))
}

/// The message as the person sees it. Whoever forwards, exports or saves it starts from the whole one.
pub fn without_repeated_calendars(mut email: Email) -> Email {
    let shown: Vec<Attachment> = email.attachments.iter().filter(|file| !repeats_calendar(file, &email.attachments)).cloned().collect();
    email.attachments = shown;
    email
}

pub fn attachment_count(email: &Email) -> usize {
    files(email).count()
}

fn kind_of(email: &Email) -> Option<PecKind> {
    email.pec.as_ref().map(|pec| pec.kind)
}

fn bare(address: &str) -> &str {
    let address = address.trim();
    address.rsplit_once('<').map_or(address, |(_, rest)| rest.trim_end_matches('>')).trim()
}

/// Attaches the receipts of one certified mailbox to the messages they are about, and the
/// answers to the messages they answer. Computed from the stored rows alone, so repeating it
/// changes nothing. Returns the ids of the rows it changed.
pub fn link(store: &mut Store, account_id: u32) -> Vec<u64> {
    // Without their texts: the headers say it all.
    let rows = store.emails.select(Some(account_id), Which::All, Parts::Heads, |_| true);
    let mut rows = store.emails.note(rows);
    let mut touched = Vec::new();
    // A message sent from here is one before its copy comes back from the provider.
    for email in rows.iter_mut().filter(|e| e.local_sent && e.pec.is_none()) {
        email.pec = Some(Box::new(PecInfo { kind: PecKind::Sent, ..Default::default() }));
        touched.push(email.id);
    }
    let sent: HashMap<String, usize> = rows.iter().enumerate()
        .filter(|(_, e)| kind_of(e) == Some(PecKind::Sent) && !key(&e.message_id).is_empty())
        .map(|(index, e)| (key(&e.message_id).to_string(), index))
        .collect();
    let mut receipts: HashMap<usize, Vec<usize>> = HashMap::new();
    for (index, email) in rows.iter().enumerate() {
        let Some(pec) = email.pec.as_ref().filter(|pec| pec.kind.is_receipt()) else { continue };
        if let Some(&owner) = sent.get(key(&pec.reference)) {
            receipts.entry(owner).or_default().push(index);
        }
    }
    // The provider's identifier replaces ours in what the recipient gets, so answers cite it.
    let mut identifiers: HashMap<String, usize> = HashMap::new();
    for &owner in sent.values() {
        let mut found = receipts.remove(&owner).unwrap_or_default();
        found.sort_by_key(|&index| {
            let email = &rows[index];
            (email.pec.as_ref().map_or(0, |pec| pec.at), email.id)
        });
        let state = delivery(&rows[owner], found.iter().filter_map(|&index| rows[index].pec.as_deref()));
        if !state.identifier.is_empty() {
            identifiers.insert(state.identifier.clone(), owner);
        }
        if rows[owner].pec.as_deref() != Some(&state) {
            rows[owner].pec = Some(Box::new(state));
            touched.push(rows[owner].id);
        }
        let email = &rows[owner];
        let (thread, parent) = (email.thread_id.clone(), key(&email.message_id).to_string());
        for index in found {
            let email = &rows[index];
            if email.in_reply_to == parent && email.thread_id == thread {
                continue;
            }
            let email = &mut rows[index];
            email.thread_id.clone_from(&thread);
            email.in_reply_to.clone_from(&parent);
            // Once, when it is first recognized: a person who moves it back keeps it there.
            if email.folder == "Inbox" && kind_of(email).is_some_and(PecKind::is_confirmation) {
                email.folder = "Archive".into();
                email.read = true;
            }
            touched.push(email.id);
        }
    }
    let answers: Vec<_> = rows.iter().enumerate()
        .filter(|(_, e)| !kind_of(e).is_some_and(PecKind::is_receipt))
        .filter_map(|(index, e)| Some((index, *identifiers.get(key(&e.in_reply_to))?)))
        .collect();
    for (index, owner) in answers {
        let (thread, parent) = (rows[owner].thread_id.clone(), key(&rows[owner].message_id).to_string());
        let email = &mut rows[index];
        email.thread_id = thread;
        email.in_reply_to = parent;
        touched.push(email.id);
    }
    touched.sort_unstable();
    touched.dedup();
    for row in rows.iter().filter(|row| touched.binary_search(&row.id).is_ok()) {
        let Some(email) = store.emails.by_id_mut(row.id) else { continue };
        email.pec.clone_from(&row.pec);
        email.thread_id.clone_from(&row.thread_id);
        email.in_reply_to.clone_from(&row.in_reply_to);
        email.folder.clone_from(&row.folder);
        email.read = row.read;
    }
    touched
}

/// The state of a sent message and of each recipient, from its receipts in time order.
fn delivery<'a>(sent: &Email, receipts: impl Iterator<Item = &'a PecInfo>) -> PecInfo {
    let mut state = PecInfo { kind: PecKind::Sent, reference: key(&sent.message_id).to_string(), ..Default::default() };
    for address in sent.to.iter().chain(&sent.cc).map(|a| bare(a)) {
        if !address.is_empty() && !state.recipients.iter().any(|r| r.address.eq_ignore_ascii_case(address)) {
            state.recipients.push(PecRecipient { address: address.into(), ..Default::default() });
        }
    }
    // A notice of delay says why; once every recipient has the message it is old news.
    let mut only_late = false;
    for receipt in receipts {
        if state.identifier.is_empty() {
            state.identifier.clone_from(&receipt.identifier);
        }
        if !receipt.error.is_empty() {
            state.error.clone_from(&receipt.error);
            only_late = receipt.kind == PecKind::Late;
        }
        if receipt.kind == PecKind::Accepted {
            state.at = receipt.at;
        }
        if receipt.kind == PecKind::Refused {
            for recipient in &mut state.recipients {
                (recipient.state, recipient.at) = (PecState::Refused, receipt.at);
            }
        }
        for news in &receipt.recipients {
            let Some(recipient) = state.recipients.iter_mut().find(|r| r.address.eq_ignore_ascii_case(bare(&news.address))) else { continue };
            // Delivery is final, whatever notice was written before or arrives after it. An
            // acceptance only opens the story: providers' clocks may place it after a delivery.
            let newer = match news.state {
                PecState::Delivered => true,
                PecState::Accepted | PecState::Ordinary => recipient.state == PecState::Submitted,
                _ => !matches!(recipient.state, PecState::Delivered | PecState::Undelivered),
            };
            if !newer {
                continue;
            }
            let accepted = if state.at > 0 { state.at } else { sent.date };
            let last = news.state == PecState::Late && news.at - accepted >= FINAL_NOTICE_SECS;
            recipient.state = if last { PecState::Undelivered } else { news.state };
            recipient.at = news.at;
        }
    }
    if only_late && !state.recipients.iter().any(|r| matches!(r.state, PecState::Late | PecState::Undelivered)) {
        state.error.clear();
    }
    state
}
