//! The rules the person makes from a message (specification of 27 December 2026, section 5): what they
//! ask for, what they would do to a message and what became of it. One evaluator (`outlook`) answers the
//! preview and the new mail. The provider is reached only by the confirmation queue (`application::undo`):
//! a decision that has to change a message owns a row of it (`RuleDecision::undo_id`).
use super::{
    emails::{Parts, SharedEmail, Unreadable, Which},
    indexing::VERSION,
    mail_identity::addresses,
    model::{Email, Store},
    pec::{self, PecKind},
    search::{Truth, normalized_contains, normalized_text},
    sync_merge::BATCH,
    undo::{UndoAction, UndoOperation, UndoStatus, project_message},
};
use serde::{Deserialize, Serialize};
use std::{
    collections::{HashMap, HashSet},
    hash::{DefaultHasher, Hash, Hasher},
};

pub const UNAVAILABLE: &str = "This version cannot read all rules. Rules are paused. Update Qamille to use them.";

/// How much earlier than a rule was switched on a message may have been received and still be new: the
/// clocks of the provider and of this computer differ. What was already here is left out by `after_id`.
const SLACK_SECS: i64 = 15 * 60;
/// Mail received earlier is never new, however long Qamille stayed closed.
const NEW_SECS: i64 = 60 * 86_400;
/// How long the decision about an arrival is kept: longer than its message can be new.
const KEEP_SECS: i64 = 90 * 86_400;
/// Messages of a mailbox that rules may have in the queue at once, whether they just arrived or are earlier mail.
/// Closing Qamille leaves only these few without an answer.
const RUNNING: usize = 5;
/// Up to so many messages with a decision are read one by one. For more, a glance at the whole mailbox costs less.
const FEW: usize = 4_000;
/// In place of the revision of the rule, which is never one of these two: the person stopped it. What the provider was
/// doing then, and what nobody saw the end of, is not asked again.
const STOPPED: u64 = 0;
/// The person takes the change back, also one that only later turns out to have happened.
const TAKEN_BACK: u64 = u64::MAX;

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq, Hash)]
#[serde(tag = "kind", rename_all = "snake_case", deny_unknown_fields)]
pub enum Condition {
    /// The exact address.
    From { value: String },
    /// The exact address, among the recipients and the copies.
    To { value: String },
    Subject { value: String },
    Attachment,
    AttachmentName { value: String },
}
impl Condition {
    fn value(&self) -> Option<&str> {
        match self {
            Self::From { value } | Self::To { value } | Self::Subject { value } | Self::AttachmentName { value } => Some(value.trim()),
            Self::Attachment => None,
        }
    }
    fn holds(&self, email: &Email, files_known: bool) -> Truth {
        let wanted = normalized_text(self.value().unwrap_or_default());
        let known = |holds: bool| if holds { Truth::True } else { Truth::False };
        match self {
            Self::From { .. } => known(mailbox(&email.from_addr) == wanted),
            Self::To { .. } => known(email.to.iter().chain(&email.cc).any(|address| mailbox(address) == wanted)),
            Self::Subject { .. } => known(normalized_contains(&email.subject, &wanted)),
            Self::Attachment => Truth::content(pec::files(email).next().is_some(), !files_known),
            Self::AttachmentName { .. } => {
                Truth::content(pec::files(email).any(|file| normalized_contains(&file.name, &wanted)), !files_known)
            }
        }
    }
}

/// The address of `Name <address>`, or what there is when it stands alone.
fn bare(address: &str) -> &str {
    address.rsplit_once('<').map_or(address, |(_, rest)| rest.trim_end().trim_end_matches('>')).trim()
}
fn mailbox(address: &str) -> String {
    bare(&normalized_text(address)).to_owned()
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq, Hash)]
#[serde(tag = "kind", rename_all = "snake_case", deny_unknown_fields)]
pub enum RuleAction {
    Label { label: String },
    Seen,
    Archive,
}
impl RuleAction {
    /// The mail action (`domain::actions`) that does it.
    fn command(&self) -> (&'static str, Option<String>) {
        match self {
            Self::Label { label } => ("attachLabel", Some(label.clone())),
            Self::Seen => ("markAsSeen", None),
            Self::Archive => ("archive", None),
        }
    }
    fn inverse(&self) -> (&'static str, Option<String>) {
        match self {
            Self::Label { label } => ("detachLabel", Some(label.clone())),
            Self::Seen => ("markAsUnseen", None),
            Self::Archive => ("moveToInbox", None),
        }
    }
    /// Whether the message needs nothing more.
    fn done(&self, email: &Email) -> bool {
        match self {
            Self::Label { .. } | Self::Seen => self.shows(email),
            Self::Archive => email.folder != "Inbox",
        }
    }
    /// Whether the message is as the action left it, so that undoing it means something.
    fn shows(&self, email: &Email) -> bool {
        match self {
            Self::Label { label } => email.labels.iter().any(|kept| kept.eq_ignore_ascii_case(label)),
            Self::Seen => email.read,
            Self::Archive => email.folder == "Archive",
        }
    }
    /// Whether an action of the person is about the same thing.
    fn meets(&self, action: &str, value: Option<&str>) -> bool {
        match self {
            Self::Label { label } => matches!(action, "attachLabel" | "detachLabel") && value.is_some_and(|value| value.eq_ignore_ascii_case(label)),
            Self::Seen => matches!(action, "markAsSeen" | "markAsUnseen"),
            Self::Archive => matches!(action, "archive" | "markAsDone" | "moveToTrash" | "moveToInbox" | "moveToFolder" | "markAsSpam"),
        }
    }
    /// Whether the message has no more to be announced once it succeeded.
    fn quiets(&self) -> bool {
        matches!(self, Self::Seen | Self::Archive)
    }
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq, Hash)]
#[serde(deny_unknown_fields)]
pub struct Rule {
    #[serde(default)]
    pub id: u64,
    /// Moves at every change: an editor or a preview opened before another change is refused.
    #[serde(default)]
    pub revision: u64,
    /// The number of the mailbox, which is never given to another one.
    pub account_id: u32,
    /// Every condition, or at least one.
    pub all: bool,
    pub conditions: Vec<Condition>,
    pub action: RuleAction,
    #[serde(default)]
    pub enabled: bool,
    /// When it was last switched on or changed: only mail received since is new for it.
    #[serde(default)]
    pub activated_at: i64,
    /// The last id the store had given then: the messages already here are not new either.
    #[serde(default)]
    pub after_id: u64,
    /// The last id the store had given when the arrivals were last looked at. A message that is not newer, such
    /// as one the person moves into the Inbox, is no arrival.
    #[serde(default)]
    pub seen_id: u64,
}
impl Rule {
    /// The spaces around what the person wrote mean nothing, nor does the name beside an address or the comma after it.
    /// Several addresses, also those of two lines pasted here, stay as they are, to be refused (`problem`).
    pub fn trim(&mut self) {
        for condition in &mut self.conditions {
            match condition {
                Condition::From { value } | Condition::To { value } => {
                    // A name written without quotes may have a comma of its own.
                    let written: Vec<String> = addresses(value).into_iter().filter(|one| one.contains('@')).collect();
                    *value = match written.as_slice() {
                        [one] if one.matches('<').count() < 2 => bare(one).to_owned(),
                        _ => value.trim().to_owned(),
                    };
                }
                Condition::Subject { value } | Condition::AttachmentName { value } => *value = value.trim().to_owned(),
                Condition::Attachment => {}
            }
        }
    }
    /// Only the mail that comes from now on is new for it. `last_id`: the last id the store has given.
    pub fn begin(&mut self, last_id: u64) {
        self.after_id = last_id;
        self.seen_id = last_id;
    }
    /// The same request: conditions, mailbox and action, whatever its order and state.
    pub fn asks_the_same(&self, other: &Self) -> bool {
        self.account_id == other.account_id && self.all == other.all && self.conditions == other.conditions && self.action == other.action
    }
    /// Why it cannot act. `actions`: whether the provider lets Qamille act on this mailbox.
    pub fn problem(&self, store: &Store, actions: bool) -> Option<&'static str> {
        if store.account(self.account_id).is_none() {
            return Some("The mailbox of this rule is no longer connected. Choose another one.");
        }
        if self.conditions.is_empty() {
            return Some("Add at least one condition");
        }
        if self.conditions.iter().any(|condition| condition.value().is_some_and(str::is_empty)) {
            return Some("Complete every condition");
        }
        let mut written = self.conditions.iter().filter_map(|condition| match condition {
            Condition::From { value } | Condition::To { value } => Some(value.trim()),
            _ => None,
        });
        // Not «@example.com» either: it would be kept, and no message has that address.
        let whole = |address: &str| {
            !address.contains(|ch: char| ch.is_whitespace() || "<>,;".contains(ch))
                && address.rsplit_once('@').is_some_and(|(name, domain)| !matches!(name, "" | "*") && !domain.is_empty())
        };
        if !written.all(whole) {
            return Some("Write the whole address, such as name@example.com");
        }
        match &self.action {
            RuleAction::Label { label } if label.trim().is_empty() => Some("Choose a label"),
            // A label can stay on this computer.
            RuleAction::Seen | RuleAction::Archive if !actions => Some("This mailbox does not allow this action"),
            _ => None,
        }
    }
    fn matches(&self, email: &Email, files_known: bool) -> Truth {
        let conditions = self.conditions.iter().map(|condition| condition.holds(email, files_known));
        if self.conditions.is_empty() || email.account_id != self.account_id {
            Truth::False
        } else if self.all {
            conditions.fold(Truth::True, Truth::and)
        } else {
            conditions.fold(Truth::False, Truth::or)
        }
    }
}

/// What a rule would do to a message it matches, or may match.
#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq, Hash)]
#[serde(rename_all = "snake_case")]
pub enum Effect {
    Change,
    Already,
    /// Rules never touch it: a receipt, mail written here, the trash, the junk mail, a message gone from the server.
    Excluded,
    /// Something it depends on is not known on this computer.
    Unknown,
    /// A rule above it decides.
    Preempted,
}

fn left_out(email: &Email) -> bool {
    email.remote_deleted
        || email.local_sent
        || matches!(email.folder.as_str(), "Trash" | "Spam" | "Sent" | "Drafts")
        || email.pec.as_ref().is_some_and(|pec| pec.kind.is_receipt() || pec.kind == PecKind::Sent)
}

/// Whether the list of the files of a message can be trusted to be whole. `unknown`: the provider listed it
/// without its structure, or an earlier sync left it undecided for that and none said more since.
pub(super) fn files_known(email: &Email, unknown: bool) -> bool {
    let index = &email.search_index;
    // The index read the original and once left it marked `unknown`. One it set aside unread has no hash.
    let read = index.version == VERSION && !index.content_hash.is_empty() && index.content_hash == email.remote_content_hash;
    !email.remote_only || !email.attachments.is_empty() || !unknown || read
}

/// What the rule at `at` would do to `email`, with the active rules before it deciding first and the number of
/// the one that does; `None` when it does not match. The only evaluator: the preview and the new mail ask it.
fn outlook(rules: &[&Rule], at: usize, email: &Email, files_known: bool) -> Option<(Effect, Option<u64>)> {
    let own = rules[at].matches(email, files_known);
    if own == Truth::False {
        return None;
    }
    if left_out(email) {
        return (own == Truth::True).then_some((Effect::Excluded, None));
    }
    for earlier in &rules[..at] {
        match earlier.matches(email, files_known) {
            Truth::True => return Some((Effect::Preempted, Some(earlier.id))),
            Truth::Unknown => return Some((Effect::Unknown, Some(earlier.id))),
            Truth::False => {}
        }
    }
    let effect = match own {
        Truth::Unknown => Effect::Unknown,
        _ if rules[at].action.done(email) => Effect::Already,
        _ => Effect::Change,
    };
    Some((effect, None))
}

/// A message of the preview. `version` moves with everything the answer depends on.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Candidate {
    pub id: u64,
    pub version: u64,
    pub effect: Effect,
    pub by: Option<u64>,
}

/// The messages of this computer that `rule` matches or may match, newest first: all of them, or those `among` some.
/// `rule` stands where the kept one of its number is, or last; it is asked as if it were on.
pub fn candidates(store: &Store, rule: &Rule, among: Option<&[u64]>) -> Result<Vec<Candidate>, Unreadable> {
    let mut rules: Vec<&Rule> = store.rules.iter().filter(|kept| kept.id == rule.id || (kept.enabled && kept.account_id == rule.account_id)).collect();
    let at = rules.iter().position(|kept| kept.id == rule.id).unwrap_or(rules.len());
    rules.truncate(at);
    rules.push(rule);
    let asks_files = rules.iter().flat_map(|rule| &rule.conditions).any(|condition| matches!(condition, Condition::Attachment | Condition::AttachmentName { .. }));
    let waiting: HashSet<u64> = store.rule_decisions.iter().filter(|decision| decision.state == DecisionState::Waiting).map(|decision| decision.email_id).collect();
    let mut found: Vec<(i64, Candidate)> = Vec::new();
    let mut look = |email: &SharedEmail| {
        let known = files_known(email, email.attachments_unknown || waiting.contains(&email.id));
        if let Some((effect, by)) = outlook(&rules, at, email, known) {
            found.push((email.date, Candidate { id: email.id, version: version(email, asks_files.then_some(known)), effect, by }));
        }
    };
    match among {
        None => store.emails.visit(Some(rule.account_id), Which::All, Parts::Heads, look)?,
        Some(ids) => {
            for ids in ids.chunks(BATCH) {
                store.emails.pick(ids, Parts::Heads)?.iter().for_each(&mut look);
            }
        }
    }
    found.sort_by_key(|(date, candidate)| (std::cmp::Reverse(*date), std::cmp::Reverse(candidate.id)));
    Ok(found.into_iter().map(|(_, candidate)| candidate).collect())
}

/// `files_known` is `None` when no rule asks for the files: the index may read them between a preview and its answer.
fn version(email: &Email, files_known: Option<bool>) -> u64 {
    let mut hasher = DefaultHasher::new();
    (&email.folder, &email.from_addr, &email.to, &email.cc, &email.subject, &email.labels, email.read, files_known).hash(&mut hasher);
    if files_known.is_some() {
        for file in pec::files(email) {
            file.name.hash(&mut hasher);
        }
    }
    hasher.finish()
}

#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum DecisionState {
    /// An arrival no rule can decide yet: asked again at every sync. Its `at` is when it was received.
    Waiting,
    /// Decided, not in the queue yet (`feed`).
    Planned,
    Queued,
    /// The provider may have done it. The queue looks before it asks again while it has a row, else the next sync tells
    /// (`unseen`): Qamille closed, or could not save, while the provider was answering.
    Uncertain,
    Done,
    Already,
    Failed,
    Cancelled,
    /// The person takes the change back; not in the queue yet.
    UndoPlanned,
    Undoing,
    Undone,
}
impl DecisionState {
    fn over(self) -> bool {
        matches!(self, Self::Done | Self::Already | Self::Failed | Self::Cancelled | Self::Undone)
    }
    fn undoing(self) -> bool {
        matches!(self, Self::UndoPlanned | Self::Undoing)
    }
}

/// What a rule decided about one message, on its arrival (`run` 0) or in one application to earlier mail.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct RuleDecision {
    pub id: u64,
    pub account_id: u32,
    pub email_id: u64,
    pub run: u64,
    pub rule_id: u64,
    /// That of the rule when it decided, `STOPPED` or `TAKEN_BACK`.
    pub revision: u64,
    pub action: RuleAction,
    pub state: DecisionState,
    /// Its row of the confirmation queue, while there is one.
    pub undo_id: Option<u64>,
    /// The notification of the message waits for the outcome.
    pub held: bool,
    pub at: i64,
    /// Why it failed or waits.
    pub error: Option<String>,
}
impl RuleDecision {
    /// Nobody saw whether the provider did it, and the queue does not look: the next sync tells. The person may have
    /// stopped it meanwhile, and then the reason stays beside `Cancelled`.
    pub fn unseen(&self) -> bool {
        let stopped = self.state == DecisionState::Cancelled && self.revision == STOPPED && self.error.is_some();
        self.undo_id.is_none() && (self.state == DecisionState::Uncertain || stopped)
    }
    /// The change is being taken back, or will be if it turns out to have happened: switching the rule off does not stop
    /// that.
    pub fn taking_back(&self) -> bool {
        self.state.undoing() || (self.revision == TAKEN_BACK && matches!(self.state, DecisionState::Queued | DecisionState::Uncertain))
    }
    /// Stopped or taken back since the provider has it: should it not be done, it is not asked again.
    fn unwanted(&self) -> bool {
        self.revision == STOPPED || (self.revision == TAKEN_BACK && !self.state.undoing())
    }
    /// Whether it is one of those the person sees together: about the arrivals (`run` 0) or, whichever application did
    /// it, about earlier mail.
    pub fn of(&self, rule_id: u64, run: u64) -> bool {
        self.rule_id == rule_id && (self.run == 0) == (run == 0)
    }
    /// It ends here, with nothing left to do, to tell or to announce.
    fn close(&mut self, state: DecisionState, now_ms: i64) {
        self.state = state;
        self.undo_id = None;
        self.held = false;
        self.error = None;
        self.at = now_ms / 1000;
    }
}

/// How the decisions of a rule about its arrivals, or about earlier mail, ended so far. `run`: 0, or the last application.
#[derive(Serialize, Clone, Debug, Default, PartialEq, Eq)]
pub struct Tally {
    pub run: u64,
    pub total: usize,
    pub done: usize,
    /// Of those done, the ones the rule did before the person gave it another action.
    pub former: usize,
    pub already: usize,
    /// Still to do: planned, in the queue, or waiting for the sync that says how it ended.
    pub pending: usize,
    pub failed: usize,
    pub cancelled: usize,
    pub undone: usize,
    /// The last reason of a failure or of a wait.
    pub error: Option<String>,
}

pub fn tally(store: &Store, rule_id: u64, run: u64) -> Tally {
    let mut tally = Tally { run, ..Default::default() };
    let action = store.rules.iter().find(|rule| rule.id == rule_id).map(|rule| &rule.action);
    for decision in store.rule_decisions.iter().filter(|decision| decision.of(rule_id, run)) {
        use DecisionState::*;
        *match decision.state {
            Waiting => continue,
            Planned | Queued | Uncertain | UndoPlanned | Undoing => &mut tally.pending,
            Done => &mut tally.done,
            Already => &mut tally.already,
            Failed => &mut tally.failed,
            Cancelled => &mut tally.cancelled,
            Undone => &mut tally.undone,
        } += 1;
        tally.total += 1;
        tally.former += usize::from(decision.state == Done && Some(&decision.action) != action);
        if decision.error.is_some() {
            tally.error.clone_from(&decision.error);
        }
    }
    tally
}
/// The last application of a rule to earlier mail.
pub fn last_run(store: &Store, rule_id: u64) -> Option<u64> {
    store.rule_decisions.iter().filter(|decision| decision.rule_id == rule_id && decision.run != 0).map(|decision| decision.run).max()
}

/// The rows of the queue that belong to a rule: they never show as actions of the person, and a message
/// stays as it is until they succeed.
pub fn rows(store: &Store) -> HashSet<u64> {
    store.rule_decisions.iter().filter_map(|decision| decision.undo_id).collect()
}
/// Those of them that are not to be asked, or asked again.
pub fn unwanted(store: &Store) -> HashSet<u64> {
    store.rule_decisions.iter().filter(|decision| decision.unwanted()).filter_map(|decision| decision.undo_id).collect()
}

fn enqueue(store: &mut Store, index: usize, now_ms: i64) {
    let undo_id = store.new_id();
    let decision = &mut store.rule_decisions[index];
    let undoing = decision.state.undoing();
    let (action, value) = if undoing { decision.action.inverse() } else { decision.action.command() };
    decision.state = if undoing { DecisionState::Undoing } else { DecisionState::Queued };
    decision.undo_id = Some(undo_id);
    decision.error = None;
    let email_id = decision.email_id;
    let subject = store.email(email_id).map(|email| email.subject.clone()).unwrap_or_default();
    store.undo_actions.push(UndoAction {
        id: undo_id,
        operation: UndoOperation::Mail { email_id, action: action.into(), value },
        subject,
        // No undo window: the person's «Undo» of a rule is an action of its own (`take_back`).
        created_at_ms: now_ms,
        expires_at_ms: now_ms,
        status: UndoStatus::Pending,
        error: None,
        retry_at_ms: None,
        attempts: 0,
    });
}

/// How a decision ends without touching the message, seen as `email` is now.
fn moot(decision: &RuleDecision, email: Option<&Email>) -> Option<DecisionState> {
    let Some(email) = email else {
        return Some(DecisionState::Cancelled);
    };
    if decision.state.undoing() {
        // Moved elsewhere since. A copy that does not show the change is no reason: the answer may have been lost, and to
        // undo what did not happen changes nothing.
        let elsewhere = email.remote_deleted || !matches!(email.folder.as_str(), "Archive" | "Inbox");
        return (decision.action == RuleAction::Archive && elsewhere).then_some(DecisionState::Undone);
    }
    if left_out(email) {
        return Some(DecisionState::Cancelled);
    }
    decision.action.done(email).then_some(DecisionState::Already)
}

/// These messages without their texts, to look at them. One that cannot be read is as good as gone here, and
/// then nothing of this change is saved (`Emails::note`).
fn heads(store: &Store, ids: &[u64]) -> HashMap<u64, SharedEmail> {
    store.emails.note(store.emails.pick(ids, Parts::Heads)).into_iter().map(|email| (email.id, email)).collect()
}

/// Puts the next messages of the rules in the queue, those that arrived first. Each mailbox has its own room: one that
/// cannot be reached does not hold the others. Answers whether there is any.
fn feed(store: &mut Store, now_ms: i64) -> bool {
    let mut running: HashMap<u32, usize> = HashMap::new();
    for decision in store.rule_decisions.iter().filter(|decision| decision.undo_id.is_some()) {
        *running.entry(decision.account_id).or_default() += 1;
    }
    let planned = |decision: &RuleDecision| matches!(decision.state, DecisionState::Planned | DecisionState::UndoPlanned);
    let mut next: Vec<usize> = store
        .rule_decisions
        .iter()
        .enumerate()
        .filter(|(_, decision)| planned(decision) && running.get(&decision.account_id).is_none_or(|count| *count < RUNNING))
        .map(|(index, _)| index)
        .collect();
    next.sort_by_key(|index| {
        let decision = &store.rule_decisions[*index];
        decision.run != 0 || decision.state.undoing()
    });
    let mut fed = false;
    for index in next {
        let decision = &store.rule_decisions[index];
        let running = running.entry(decision.account_id).or_default();
        if *running >= RUNNING {
            continue;
        }
        let email = heads(store, &[decision.email_id]).remove(&decision.email_id);
        if let Some(state) = moot(decision, email.as_deref()) {
            // Whoever moved or read it knows of it.
            store.rule_decisions[index].close(state, now_ms);
            continue;
        }
        *running += 1;
        enqueue(store, index, now_ms);
        fed = true;
    }
    fed
}

/// The person acts on a message: what a rule had still to do to the same part of it, or to take back there, is dropped,
/// whatever the action leaves behind. Answers whether anything was.
pub fn give_way(store: &mut Store, email_id: u64, action: &str, value: Option<&str>, now_ms: i64) -> bool {
    let meets = |decision: &RuleDecision| {
        // «Done» reads the message too: it is not to become unread again.
        let read = decision.taking_back() && decision.action == RuleAction::Seen && action == "markAsDone";
        decision.email_id == email_id && (read || decision.action.meets(action, value))
    };
    let mut dropped = Vec::new();
    let mut any = false;
    for decision in store.rule_decisions.iter_mut().filter(|decision| meets(decision)) {
        match decision.state {
            // Just what that rule may ask for: the next look finds it done, or asks the rule after it.
            DecisionState::Waiting if decision.action.command().0 == action => continue,
            DecisionState::Waiting | DecisionState::Planned | DecisionState::UndoPlanned => {}
            DecisionState::Uncertain | DecisionState::Cancelled if decision.unseen() => {}
            DecisionState::Queued | DecisionState::Uncertain | DecisionState::Undoing => {
                let waits = |id: &u64| store.undo_actions.iter().any(|action| action.id == *id && action.status == UndoStatus::Pending);
                let Some(undo_id) = decision.undo_id.filter(waits) else {
                    decision.revision = STOPPED;
                    // Whoever acts on it knows of it.
                    decision.held = false;
                    continue;
                };
                dropped.push(undo_id);
            }
            _ => continue,
        }
        decision.close(if decision.state.undoing() { DecisionState::Undone } else { DecisionState::Cancelled }, now_ms);
        any = true;
    }
    store.undo_actions.retain(|action| !dropped.contains(&action.id));
    if any {
        feed(store, now_ms);
    }
    any
}

/// Before the queue takes the rows of a message: those of a rule that the message, as the person's own
/// actions leave it, no longer needs are dropped. An action of the person always comes before a rule. Answers
/// whether any was.
pub fn drop_moot(store: &mut Store, email_id: u64, now_ms: i64) -> bool {
    let rules = rows(store);
    let about = |action: &UndoAction| matches!(action.operation, UndoOperation::Mail { email_id: id, .. } if id == email_id);
    if !store.undo_actions.iter().any(|action| about(action) && rules.contains(&action.id)) {
        return false;
    }
    let view = project_message(store, email_id);
    let mut dropped = Vec::new();
    for decision in &mut store.rule_decisions {
        let Some(undo_id) = decision.undo_id.filter(|_| decision.email_id == email_id) else { continue };
        if !store.undo_actions.iter().any(|action| action.id == undo_id && action.status == UndoStatus::Pending) {
            continue;
        }
        if let Some(state) = moot(decision, view.email(email_id)) {
            dropped.push(undo_id);
            decision.close(state, now_ms);
        }
    }
    if dropped.is_empty() {
        return false;
    }
    store.undo_actions.retain(|action| !dropped.contains(&action.id));
    feed(store, now_ms);
    true
}

/// How the queue ended the rows of one message.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Outcome<'a> {
    Applied,
    /// The provider refused: not tried again by itself.
    Failed(&'a str),
    /// Nothing was sent: the queue tries again, with the reason when there is one worth telling.
    Retrying(Option<&'a str>),
    /// The provider may have done it: the queue looks at the message before it asks again.
    Unconfirmed(&'a str),
    /// Nothing says whether the provider did it.
    Uncertain(&'a str),
}
/// The messages whose notification waited for a rule and is due now, each with its mailbox.
pub type Announced = Vec<(u32, u64)>;
/// Records the outcome of the rows `ids` that belong to a rule, and answers the decisions it changed.
/// The rows leave the queue here, but for those the queue tries again. When they were `Applied` the messages have to be
/// already as the action leaves them.
pub fn settle(store: &mut Store, ids: &[u64], outcome: Outcome, now_ms: i64) -> (Vec<RuleDecision>, Announced) {
    let mut settled = Vec::new();
    let mut announced = Vec::new();
    let mut unwell = Vec::new();
    let mut over = Vec::new();
    for decision in &mut store.rule_decisions {
        if !decision.undo_id.is_some_and(|id| ids.contains(&id)) {
            continue;
        }
        let undoing = decision.state == DecisionState::Undoing;
        let taken_back = decision.revision == TAKEN_BACK;
        let again = matches!(outcome, Outcome::Retrying(_) | Outcome::Unconfirmed(_)) && !decision.unwanted();
        // An attempt before this one may have gone through, whatever became of this one.
        let doubtful = decision.state == DecisionState::Uncertain && matches!(outcome, Outcome::Retrying(_));
        let nobody_saw = if decision.revision == STOPPED { DecisionState::Cancelled } else { DecisionState::Uncertain };
        let (state, error) = match outcome {
            Outcome::Applied if undoing => (DecisionState::Undone, None),
            Outcome::Applied => (if taken_back { DecisionState::UndoPlanned } else { DecisionState::Done }, None),
            Outcome::Retrying(text) if again => (decision.state, text),
            Outcome::Unconfirmed(text) if again => (if undoing { decision.state } else { DecisionState::Uncertain }, Some(text)),
            Outcome::Retrying(text) if doubtful => (nobody_saw, text),
            Outcome::Retrying(_) => (if undoing { DecisionState::Done } else { DecisionState::Cancelled }, None),
            // The change may still be there, and can be taken back again: `take_back` looks at the message first.
            Outcome::Failed(text) | Outcome::Uncertain(text) | Outcome::Unconfirmed(text) if undoing => (DecisionState::Done, Some(text)),
            Outcome::Failed(_) if decision.unwanted() => (DecisionState::Cancelled, None),
            Outcome::Failed(text) => (DecisionState::Failed, Some(text)),
            Outcome::Uncertain(text) | Outcome::Unconfirmed(text) => (nobody_saw, Some(text)),
        };
        match outcome {
            Outcome::Applied => decision.held = false,
            // Only its turn to wait for: nothing went wrong. Stopped meanwhile, it is announced by itself.
            Outcome::Retrying(None) => {
                if !again && std::mem::take(&mut decision.held) {
                    announced.push((decision.account_id, decision.email_id));
                }
            }
            _ => unwell.push(decision.account_id),
        }
        decision.state = state;
        // To wait for its turn says nothing new of an answer that never came.
        let reason = decision.error.take().filter(|_| doubtful);
        decision.error = error.map(str::to_owned).or(reason);
        if !again {
            over.extend(decision.undo_id.take());
            decision.at = now_ms / 1000;
        }
        settled.push(decision.clone());
    }
    // Mail whose rule did not succeed is announced: at once, not at the end of the attempts, and with the rest that
    // waits in the same mailbox, which is likely to end alike. One notification, not one for each.
    for decision in store.rule_decisions.iter_mut().filter(|decision| decision.held && unwell.contains(&decision.account_id)) {
        decision.held = false;
        announced.push((decision.account_id, decision.email_id));
    }
    if !settled.is_empty() {
        store.undo_actions.retain(|action| !over.contains(&action.id));
        feed(store, now_ms);
    }
    (settled, announced)
}

/// Stops what `chosen` still has to start, and leaves the room to the others; what the provider is already doing
/// ends by itself, and is not tried again. What the queue has taken and not sent yet ends when its turn comes
/// (`unwanted`). Answers the messages to announce now.
pub fn stop(store: &mut Store, now_ms: i64, chosen: impl Fn(&RuleDecision) -> bool) -> Announced {
    let waiting: HashSet<u64> = store.undo_actions.iter().filter(|action| action.status == UndoStatus::Pending).map(|action| action.id).collect();
    let mut dropped = Vec::new();
    let mut announced = Vec::new();
    for decision in store.rule_decisions.iter_mut().filter(|decision| chosen(decision)) {
        let state = match decision.state {
            DecisionState::Planned | DecisionState::Queued | DecisionState::Uncertain => DecisionState::Cancelled,
            DecisionState::UndoPlanned | DecisionState::Undoing => DecisionState::Done,
            _ => continue,
        };
        decision.revision = STOPPED;
        if let Some(undo_id) = decision.undo_id {
            if !waiting.contains(&undo_id) {
                continue;
            }
            dropped.push(undo_id);
        }
        if decision.held {
            announced.push((decision.account_id, decision.email_id));
        }
        // The next sync still says what became of one whose end nobody saw (`reconcile`): the queue no longer looks.
        let unseen = decision.error.take().filter(|_| decision.state == DecisionState::Uncertain);
        decision.close(state, now_ms);
        decision.error = unseen;
    }
    store.undo_actions.retain(|action| !dropped.contains(&action.id));
    feed(store, now_ms);
    announced
}

/// The rule asks for something else now: what it did not manage before is not tried again.
pub fn give_up(store: &mut Store, rule_id: u64, now_ms: i64) {
    for decision in store.rule_decisions.iter_mut().filter(|decision| decision.rule_id == rule_id && decision.state == DecisionState::Failed) {
        decision.close(DecisionState::Cancelled, now_ms);
    }
}

/// Applies `rule` to the earlier messages the person confirmed and answers the number of the run.
pub fn start(store: &mut Store, rule: &Rule, messages: &[u64], now_ms: i64) -> u64 {
    // What the applications before this one changed can still be taken back, with what this one changes.
    let again: HashSet<u64> = messages.iter().copied().collect();
    let superseded = |decision: &RuleDecision| decision.state != DecisionState::Done || (decision.action == rule.action && again.contains(&decision.email_id));
    store.rule_decisions.retain(|decision| decision.rule_id != rule.id || decision.run == 0 || !decision.state.over() || !superseded(decision));
    let run = store.new_id();
    for &email_id in messages {
        let id = store.new_id();
        store.rule_decisions.push(RuleDecision {
            id,
            account_id: rule.account_id,
            email_id,
            run,
            rule_id: rule.id,
            revision: rule.revision,
            action: rule.action.clone(),
            state: DecisionState::Planned,
            undo_id: None,
            held: false,
            at: now_ms / 1000,
            error: None,
        });
    }
    feed(store, now_ms);
    run
}
/// Tries the failures again (`RuleDecision::of`). What succeeded is not repeated.
pub fn retry(store: &mut Store, rule: &Rule, run: u64, now_ms: i64) {
    for decision in &mut store.rule_decisions {
        if decision.of(rule.id, run) && decision.state == DecisionState::Failed {
            decision.state = DecisionState::Planned;
            decision.revision = rule.revision;
        }
    }
    feed(store, now_ms);
}
/// Takes back what the rule changed (`RuleDecision::of`) and still shows, and stops what it had not started.
pub fn take_back(store: &mut Store, rule_id: u64, run: u64, now_ms: i64) -> Announced {
    let of_run = |decision: &RuleDecision| decision.of(rule_id, run);
    let announced = stop(store, now_ms, of_run);
    // What the provider is doing, and what nobody saw the end of, is taken back when it turns out done.
    for decision in store.rule_decisions.iter_mut().filter(|decision| of_run(decision)) {
        if decision.unseen() {
            decision.state = DecisionState::Uncertain;
        } else if decision.undo_id.is_none() {
            continue;
        }
        decision.revision = TAKEN_BACK;
    }
    let changed = |at: &usize| of_run(&store.rule_decisions[*at]) && store.rule_decisions[*at].state == DecisionState::Done;
    let changed: Vec<usize> = (0..store.rule_decisions.len()).filter(changed).collect();
    // Here, and not when its turn comes: the person is told how many there are.
    for some in changed.chunks(BATCH) {
        let ids: Vec<u64> = some.iter().map(|at| store.rule_decisions[*at].email_id).collect();
        let emails = heads(store, &ids);
        for at in some {
            let decision = &mut store.rule_decisions[*at];
            let shown = emails.get(&decision.email_id).is_some_and(|email| decision.action.shows(email));
            decision.state = if shown { DecisionState::UndoPlanned } else { DecisionState::Undone };
            decision.revision = TAKEN_BACK;
        }
    }
    feed(store, now_ms);
    announced
}

/// Whether the next sync of a mailbox is to say how something ended (`reconcile`): the page of the rules changes with it.
pub fn unseen(store: &Store, account_id: u32) -> bool {
    store.rule_decisions.iter().any(|decision| decision.account_id == account_id && decision.unseen())
}

/// After the first sync of a mailbox: what it brought in was already there, and is new for no rule.
pub fn imported(store: &mut Store, account_id: u32) {
    let last_id = store.next_id;
    for rule in store.rules.iter_mut().filter(|rule| rule.account_id == account_id) {
        rule.begin(last_id);
    }
}

/// The messages written so far are earlier mail that a list brought in: none of them is an arrival.
pub fn passed_over(store: &mut Store, account_id: u32) {
    let last_id = store.next_id;
    for rule in store.rules.iter_mut().filter(|rule| rule.account_id == account_id) {
        rule.seen_id = rule.seen_id.max(last_id);
    }
}

/// A message of the Inbox as a sync listed it.
pub struct Listed {
    pub id: u64,
    /// When the provider received it.
    pub received: i64,
    /// A sync on this computer after which the provider says it arrived.
    pub new_since: Option<i64>,
    /// Without its structure (`Email::attachments_unknown`).
    pub files_unknown: bool,
}

/// After a sync wrote its messages: decides the new ones of the Inbox, once each, whoever wrote them here.
/// `listed` are the messages the provider listed there. `arrived` are those a
/// notification is about to announce: one that a rule may archive or mark read leaves it and waits for the
/// outcome. Without a queue in this process (`queue` false) the messages are noted for the one that has it.
/// Answers whether the queue has something new to do.
pub fn receive(store: &mut Store, account_id: u32, listed: &[Listed], arrived: &mut Vec<u64>, queue: bool, now_ms: i64) -> bool {
    let now = now_ms / 1000;
    tidy(store, account_id, now);
    if queue {
        reconcile(store, account_id);
    }
    let listed: HashMap<u64, &Listed> = listed.iter().map(|row| (row.id, row)).collect();
    let rules: Vec<Rule> = store.rules.iter().filter(|rule| rule.enabled && rule.account_id == account_id).cloned().collect();
    let waiting: HashMap<u64, usize> = store
        .rule_decisions
        .iter()
        .enumerate()
        .filter(|(_, decision)| decision.account_id == account_id && decision.state == DecisionState::Waiting)
        .map(|(index, decision)| (decision.email_id, index))
        .collect();
    if rules.is_empty() && waiting.is_empty() {
        return queue && feed(store, now_ms);
    }
    // Every id given since the last look, of whatever it is: the messages of this mailbox are among them.
    let last_id = store.next_id;
    let seen_id = rules.iter().map(|rule| rule.seen_id).min().unwrap_or(last_id);
    let mut ids: Vec<u64> = waiting.keys().copied().chain(seen_id.saturating_add(1)..=last_id).collect();
    ids.sort_unstable();
    ids.dedup();
    let mut decided = Vec::new();
    for ids in ids.chunks(BATCH) {
        for email in store.emails.note(store.emails.pick(ids, Parts::Heads)) {
            if email.account_id != account_id || email.folder != "Inbox" {
                continue;
            }
            let (at, new_since) = match (waiting.get(&email.id), listed.get(&email.id)) {
                (Some(index), _) => (store.rule_decisions[*index].at, None),
                (None, Some(row)) => (row.received, row.new_since),
                // A message that the history or the search index wrote has no moment of receipt.
                (None, None) => (email.date, None),
            };
            if at < now - NEW_SECS {
                continue;
            }
            // Only the provider's clock gets the slack. Keep that same cutoff if the decision waits for files.
            let at = new_since.map_or(at, |since| at.max(since.saturating_sub(SLACK_SECS)));
            let known = files_known(&email, listed.get(&email.id).is_none_or(|row| row.files_unknown));
            let fit: Vec<&Rule> = rules.iter().filter(|rule| rule.after_id < email.id && at >= rule.activated_at - SLACK_SECS).collect();
            let first = (0..fit.len()).find_map(|index| outlook(&fit, index, &email, known).map(|(effect, _)| (fit[index].clone(), effect)));
            if let Some((rule, effect)) = first.filter(|(_, effect)| *effect != Effect::Excluded) {
                decided.push((email.id, at, rule, effect));
            }
        }
    }
    for rule in store.rules.iter_mut().filter(|rule| rule.account_id == account_id) {
        rule.seen_id = rule.seen_id.max(last_id);
    }
    // Moved, or no longer matched, while it waited: there is nothing left to decide.
    let still: HashSet<u64> = decided.iter().map(|(email_id, ..)| *email_id).collect();
    store.rule_decisions.retain(|decision| {
        decision.account_id != account_id || decision.state != DecisionState::Waiting || still.contains(&decision.email_id)
    });
    for (email_id, at, rule, effect) in decided {
        let state = match effect {
            Effect::Unknown => DecisionState::Waiting,
            _ if !queue => DecisionState::Waiting,
            Effect::Already => DecisionState::Already,
            _ => DecisionState::Planned,
        };
        let held = state == DecisionState::Planned && rule.action.quiets() && arrived.contains(&email_id);
        if held {
            arrived.retain(|id| *id != email_id);
        }
        let waited = waiting.contains_key(&email_id).then(|| {
            store.rule_decisions.iter().position(|decision| decision.email_id == email_id && decision.state == DecisionState::Waiting)
        });
        let index = waited.flatten().unwrap_or(store.rule_decisions.len());
        let id = store.rule_decisions.get(index).map(|decision| decision.id).unwrap_or_else(|| store.new_id());
        let decision = RuleDecision {
            id,
            account_id,
            email_id,
            run: 0,
            rule_id: rule.id,
            revision: rule.revision,
            action: rule.action,
            state,
            undo_id: None,
            held,
            at: if state == DecisionState::Waiting { at } else { now },
            error: None,
        };
        match store.rule_decisions.get_mut(index) {
            Some(kept) => *kept = decision,
            None => store.rule_decisions.push(decision),
        }
    }
    queue && feed(store, now_ms)
}

/// An action whose end nobody saw: the message as the sync left it says whether it happened. One that did not is
/// asked again, unless the rule was stopped, switched off or changed meanwhile. One the person takes back is undone
/// whatever the message shows: a sync lists the newest ones, and the copy of an older one can be behind.
fn reconcile(store: &mut Store, account_id: u32) {
    // An older Qamille, which does not know the rules, carried out the row as one of the person.
    for decision in &mut store.rule_decisions {
        if decision.undo_id.is_some_and(|id| !store.undo_actions.iter().any(|action| action.id == id)) {
            decision.undo_id = None;
            decision.state = if decision.state.undoing() { DecisionState::Done } else { DecisionState::Uncertain };
        }
    }
    for index in 0..store.rule_decisions.len() {
        let decision = &store.rule_decisions[index];
        if decision.account_id != account_id || !decision.unseen() {
            continue;
        }
        let Some(email) = heads(store, &[decision.email_id]).remove(&decision.email_id) else { continue };
        let asks = |rule: &Rule| rule.id == decision.rule_id && rule.enabled && rule.revision == decision.revision;
        let state = if decision.revision == TAKEN_BACK {
            DecisionState::UndoPlanned
        } else if decision.action.done(&email) {
            DecisionState::Done
        } else if decision.state == DecisionState::Uncertain && store.rules.iter().any(asks) {
            // The same label, read mark or archiving asked twice changes nothing more. Whether this sync listed the message
            // says nothing: the list of the Inbox holds the newest ones only.
            DecisionState::Planned
        } else {
            DecisionState::Cancelled
        };
        let decision = &mut store.rule_decisions[index];
        decision.state = state;
        decision.error = None;
    }
}

/// Drops the decisions of the messages this computer no longer has, with their rows of the queue, those about
/// arrivals too old to be new again, and the applications of a rule that is gone.
fn tidy(store: &mut Store, account_id: u32, now: i64) {
    let decided: HashSet<u64> = store.rule_decisions.iter().filter(|decision| decision.account_id == account_id).map(|decision| decision.email_id).collect();
    let mut here = HashSet::new();
    if decided.len() <= FEW {
        let decided: Vec<u64> = decided.into_iter().collect();
        for ids in decided.chunks(BATCH) {
            here.extend(heads(store, ids).into_keys());
        }
    } else {
        let all = store.emails.glances(Some(account_id), |email| {
            here.insert(email.id);
        });
        store.emails.note(all);
    }
    let mut dropped = Vec::new();
    store.rule_decisions.retain(|decision| {
        let spent = decision.state.over()
            && if decision.run == 0 { decision.at < now - KEEP_SECS } else { !store.rules.iter().any(|rule| rule.id == decision.rule_id) };
        let keep = decision.account_id != account_id || (here.contains(&decision.email_id) && !spent);
        if !keep {
            dropped.extend(decision.undo_id);
        }
        keep
    });
    store.undo_actions.retain(|action| action.status == UndoStatus::Committing || !dropped.contains(&action.id));
}
