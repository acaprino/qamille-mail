//! What a person, or a rule, does to the messages of a mailbox read by identity
//! (docs/specs/2026-12-27-gmail-api-design.md, 6). An action is a set of labels that a message has to have or not. They
//! are asked for only where they are missing, many messages at a time, and the action counts when the provider says that
//! the message is like that: an answer that was lost, or that names no message, is looked for in the changes since the
//! last look before anything is asked again. No message is ever deleted.
use super::MailService;
use crate::application::{
    AppError, AppResult, connectivity,
    events::AppEvent,
    mailbox_ports::{CHANGED_AT_ONCE, CURSOR_EXPIRED, MailboxSource, PAGE, Pace},
    message_rules, ports::MISSING_RULE_LABEL, scheduler,
};
use crate::domain::{
    actions,
    emails::{Parts, SharedEmail},
    message_rule,
    model::{Account, Email, Store},
    remote_sync::{self, RemoteState},
    undo::messages_waiting,
};
use std::collections::{BTreeMap, HashMap, HashSet};

/// The provider has not said yet whether it carried the change out. Asking again is safe: what it did is looked at first.
pub const UNCONFIRMED: &str = "change_unconfirmed";
/// Fewer messages than this are changed one by one: each answer says how its message is now.
const FEW: usize = 10;
/// After so many attempts, messages that the provider accepted to change and does not show changed are asked for one by one.
const TOGETHER: u32 = 2;

type Command = (String, Option<String>);

/// What has to happen to one message, and the rows of the queue that ask for it.
pub struct Act {
    pub email_id: u64,
    pub commands: Vec<Command>,
    pub pending_ids: Vec<u64>,
}
/// How the rows of the queue ended: those that ended alike are together.
pub type Ends = Vec<(Vec<u64>, AppResult<()>)>;

struct Step {
    act: Act,
    /// The identity of the message at its provider.
    id: u64,
    /// The labels it has to have or not, by name.
    wanted: Vec<(String, bool)>,
    /// `None` until it is over at the provider.
    end: Option<AppResult<()>>,
    /// Why the last request did not go through.
    trouble: Option<AppError>,
    /// The provider accepted the last request without saying how the message is.
    accepted: bool,
    /// Asked for by itself: the provider refused a request it was in with others.
    alone: bool,
    /// Asked for at least once, now or in an earlier attempt: the provider may have done it.
    tried: bool,
}
impl Step {
    fn is_of(&self, rows: &HashSet<u64>) -> bool {
        self.act.pending_ids.iter().any(|id| rows.contains(id))
    }
}

/// The labels to give and to take away, and the steps that need just those.
type Groups = BTreeMap<(Vec<String>, Vec<String>), Vec<usize>>;

/// The moment the actions are carried out at, for the dates in them.
struct Moment {
    now: i64,
    zone: String,
    locale: String,
    /// How many times some of these rows were tried before.
    attempts: u32,
}

fn message_gone() -> AppError {
    AppError::new("remote_message_deleted", "This message was deleted on the provider. Its cached local copy cannot be moved back to the server.")
}
/// Whether the commands need the message to be still at the provider.
fn brings_back(commands: &[Command]) -> bool {
    commands.iter().any(|(action, _)| matches!(action.as_str(), "moveToInbox" | "moveToFolder" | "markAsSpam"))
}
/// The provider refused this very request: another one can still go through.
fn refused(error: &AppError) -> bool {
    error.code == "not_found" || error.message.contains("http status: 4")
}
/// The answer did not come, or the provider was in trouble: nobody knows what happened.
fn lost(error: &AppError) -> bool {
    error.code == "external" && !refused(error)
}
fn unconfirmed() -> AppError {
    AppError::new(UNCONFIRMED, "The provider has not confirmed this change yet. Qamille checks it before asking again.")
}
/// What is said of a step that was not carried out.
fn verdict(error: AppError) -> AppError {
    // The queue already knows how to wait for a connection.
    if lost(&error) && !connectivity::is_retryable_connect_error(&error.message) { unconfirmed() } else { error }
}

impl MailService {
    /// Carries out these actions on different messages of one mailbox, and says how each one ended. What the provider
    /// did is saved here in one transaction, with the rows of the queue it takes away.
    pub(crate) fn act_together(&self, account_id: u32, acts: Vec<Act>) -> Ends {
        let mut failed: Vec<(Vec<u64>, AppError)> = Vec::new();
        let (mut claims, mut steps) = (Vec::new(), Vec::new());
        for act in acts {
            match self.claim(act.email_id) {
                Ok(claim) => {
                    claims.push(claim);
                    steps.push(Step { act, id: 0, wanted: Vec::new(), end: None, trouble: None, accepted: false, alone: false, tried: false });
                }
                Err(error) => failed.push((act.pending_ids, error)),
            }
        }
        let mut ends = Ends::new();
        match self.plan_together(account_id, &mut steps) {
            Err(error) => failed.extend(steps.into_iter().map(|step| (step.act.pending_ids, error.clone()))),
            Ok(moment) => {
                if let Err(error) = self.carry_out(account_id, &moment, &mut steps) {
                    steps.iter_mut().for_each(|step| step.trouble = Some(error.clone()));
                }
                let mut done = Vec::new();
                for step in steps {
                    match step.end {
                        Some(Ok(())) => done.push(step),
                        Some(Err(error)) => failed.push((step.act.pending_ids, error)),
                        None => failed.push((step.act.pending_ids, step.trouble.map_or_else(unconfirmed, verdict))),
                    }
                }
                if !done.is_empty() {
                    let ids: Vec<u64> = done.iter().flat_map(|step| &step.act.pending_ids).copied().collect();
                    let asked = done.iter().any(|step| !step.wanted.is_empty());
                    let kept = self.keep(account_id, &done, &moment);
                    // The provider did it: the next attempt finds it done, and writes it here.
                    ends.push((ids, kept.map_err(|error| if asked { AppError::new(UNCONFIRMED, error.message) } else { error })));
                }
            }
        }
        for (ids, error) in failed {
            match ends.iter_mut().find(|(_, end)| end.as_ref().is_err_and(|known| *known == error)) {
                Some((alike, _)) => alike.extend(ids),
                None => ends.push((ids, Err(error))),
            }
        }
        ends
    }

    /// Brings the messages to be as the actions want them, and leaves in each step how it ended.
    fn carry_out(&self, account_id: u32, moment: &Moment, steps: &mut [Step]) -> AppResult<()> {
        if steps.iter().all(|step| step.end.is_some()) {
            return Ok(());
        }
        let (account, _) = self.opened(account_id)?;
        let source = self.source(&account)?;
        if moment.attempts > 0 {
            self.confirm(source, account_id, steps)?;
        }
        let mut left = usize::MAX;
        let mut idle = false;
        loop {
            self.name_labels(source, account_id, steps)?;
            let groups = self.missing(account_id, steps)?;
            let still: usize = groups.values().map(Vec::len).sum();
            // A second time without a step forward is enough: the queue comes back later.
            if still == 0 || (still >= left && std::mem::replace(&mut idle, true)) {
                break;
            }
            left = still;
            let halted = self.ask(source, &account, steps, groups)?;
            let confirmed = self.confirm(source, account_id, steps);
            if confirmed.is_err() || halted.is_some_and(|error| !lost(&error)) {
                break;
            }
            // Accepted, and not in the changes yet: they are late, or it was not carried out. Many wait for the next
            // attempt, which looks at the changes first; a few, or those of a later attempt, are asked for by themselves.
            let late = steps.iter().filter(|step| step.end.is_none() && step.accepted).count();
            let wait = late >= FEW && moment.attempts < TOGETHER;
            for step in steps.iter_mut().filter(|step| step.end.is_none() && step.accepted) {
                step.alone = true;
                step.end = wait.then(|| Err(unconfirmed()));
            }
        }
        Ok(())
    }

    /// Checks the actions on the messages as they are here, and says what each of them needs of the provider.
    fn plan_together(&self, account_id: u32, steps: &mut [Step]) -> AppResult<Moment> {
        let store = self.context.repository.read_pinned()?;
        let regional = self.context.clock.regional(&store.settings);
        let ids: HashSet<u64> = steps.iter().flat_map(|step| &step.act.pending_ids).copied().collect();
        let attempts = store.undo_actions.iter().filter(|row| ids.contains(&row.id)).map(|row| row.attempts).max().unwrap_or(0);
        let moment = Moment { now: self.context.clock.now(), zone: regional.time_zone, locale: regional.locale, attempts };
        let rows = messages(&store, steps)?;
        let unwanted = message_rule::unwanted(&store);
        let tried: HashSet<u64> = store.undo_actions.iter().filter(|row| row.attempts > 0).map(|row| row.id).collect();
        for step in steps {
            // An attempt that was made may have gone through: it is looked at also for a rule that was stopped since.
            step.tried = step.is_of(&tried);
            if !step.tried && step.is_of(&unwanted) {
                step.end = Some(Err(message_rules::no_longer_wanted()));
                continue;
            }
            let commands = &step.act.commands;
            let Some(row) = rows.get(&step.act.email_id).filter(|row| row.account_id == account_id) else {
                step.end = Some(Err(AppError::missing("Message")));
                continue;
            };
            // The commands touch this message alone: they are tried on a store that holds nothing else.
            let mut scratch = Store { emails: vec![Email::clone(row)].into(), ..Default::default() };
            let wrong = commands.iter().find_map(|command| moment.apply(&mut scratch, row.id, command).err());
            step.wanted = remote_sync::wanted(row, commands, store.settings.push_labels);
            step.end = match row.remote_global_id {
                _ if wrong.is_some() => wrong.map(Err),
                _ if row.remote_deleted => Some(if brings_back(commands) { Err(message_gone()) } else { Ok(()) }),
                _ if step.wanted.is_empty() => Some(Ok(())),
                None => Some(Err(AppError::new("identity_unverified", "Qamille does not know yet which message of Gmail this is. Synchronize the account and try again."))),
                Some(id) => {
                    step.id = id;
                    None
                }
            };
        }
        Ok(moment)
    }

    /// Read the catalogue again before creating a label. Only a person may ask for a new one.
    fn name_labels(&self, source: &dyn MailboxSource, account_id: u32, steps: &mut [Step]) -> AppResult<()> {
        for _ in 0..3 {
            let (account, seen) = self.opened(account_id)?;
            let mut new: Vec<String> = Vec::new();
            for (name, _) in steps.iter().filter(|step| step.end.is_none()).flat_map(|step| &step.wanted).filter(|(_, on)| *on) {
                if account.remote.label_id(name).is_none() && !new.contains(name) {
                    new.push(name.clone());
                }
            }
            if new.is_empty() && !account.remote.labels.is_empty() {
                return Ok(());
            }
            let mut labels = source.labels(&account)?;
            let rules = message_rule::rows(&seen);
            for name in new {
                if remote_sync::named(&labels, &name).is_some() {
                    continue;
                }
                let wanted = (name, true);
                let by_person = steps.iter().any(|step| step.end.is_none() && step.wanted.contains(&wanted) && !step.is_of(&rules));
                let created = if by_person { source.add_label(&account, &wanted.0) } else { Err(AppError::validation(MISSING_RULE_LABEL)) };
                match created {
                    Ok(label) => labels.push(label),
                    // Of this label alone: the other actions go on.
                    Err(error) if refused(&error) || error.code == "validation" => {
                        for step in steps.iter_mut().filter(|step| step.end.is_none() && step.wanted.contains(&wanted)) {
                            step.end = Some(Err(error.clone()));
                        }
                    }
                    Err(error) => return Err(error),
                }
            }
            let now = self.context.clock.now();
            if self.write_mailbox(&account, &seen, |writing| writing.name(labels, now))?.is_some() {
                return Ok(());
            }
        }
        Err(AppError::new(UNCONFIRMED, "The mailbox is being synchronized. Try again in a moment."))
    }

    /// What is still to ask for. A message that is as wanted is over, and so is one that is gone.
    fn missing(&self, account_id: u32, steps: &mut [Step]) -> AppResult<Groups> {
        let store = self.context.repository.read_pinned()?;
        let remote = &store.account(account_id).ok_or_else(|| AppError::missing("Account"))?.remote;
        let rows = messages(&store, steps)?;
        let mut groups = Groups::new();
        for (at, step) in steps.iter_mut().enumerate().filter(|(_, step)| step.end.is_none()) {
            let Some(row) = rows.get(&step.act.email_id) else {
                step.end = Some(Err(AppError::missing("Message")));
                continue;
            };
            if row.remote_deleted {
                step.end = Some(if brings_back(&step.act.commands) { Err(message_gone()) } else { Ok(()) });
                continue;
            }
            // A refusal can remove a stale id from the catalogue. Let name_labels decide before claiming success.
            if step.wanted.iter().any(|(name, on)| *on && remote.label_id(name).is_none()) {
                continue;
            }
            let known = row.remote_generation == remote.generation && !remote.cursor.is_empty();
            let left = remote.missing(known.then_some(&row.remote_labels[..]), &step.wanted);
            if left.0.is_empty() && left.1.is_empty() {
                step.end = Some(Ok(()));
            } else {
                groups.entry(left).or_default().push(at);
            }
        }
        Ok(groups)
    }

    /// Asks for all of it once. Answers why it stopped before the end, when it did.
    fn ask(&self, source: &dyn MailboxSource, account: &Account, steps: &mut [Step], groups: Groups) -> AppResult<Option<AppError>> {
        let seen = self.context.repository.read_pinned()?;
        let remote = seen.account(account.id).ok_or_else(|| AppError::missing("Account"))?.remote.clone();
        let account = &Account { remote, ..account.clone() };
        let rows = messages(&seen, steps)?;
        let mut halted: Option<AppError> = None;
        let mut stale = false;
        let mut states: HashMap<u64, RemoteState> = HashMap::new();
        for step in steps.iter_mut() {
            (step.trouble, step.accepted) = (None, false);
        }
        for ((on, off), members) in groups {
            let (alone, together): (Vec<usize>, Vec<usize>) = members.into_iter().partition(|at| steps[*at].alone);
            let lots = alone.chunks(1).chain(together.chunks(CHANGED_AT_ONCE).flat_map(|lot| lot.chunks(if lot.len() < FEW { 1 } else { lot.len() })));
            for lot in lots {
                // The person can stop a rule while the messages before these are on their way: it is asked for nothing more.
                let unwanted = match self.context.read_shared() {
                    Ok(store) => message_rule::unwanted(&store),
                    Err(error) => {
                        halted.get_or_insert(error);
                        HashSet::new()
                    }
                };
                let (stopped, wanted): (Vec<usize>, Vec<usize>) = lot.iter().copied().partition(|at| steps[*at].is_of(&unwanted));
                for at in stopped {
                    steps[at].end = Some(Err(if steps[at].tried { unconfirmed() } else { message_rules::no_longer_wanted() }));
                }
                if wanted.is_empty() {
                    continue;
                }
                let lot = &wanted[..];
                lot.iter().for_each(|at| steps[*at].tried |= halted.is_none());
                let answer = match &halted {
                    Some(error) => Err(error.clone()),
                    None if lot.len() == 1 => source.change(account, steps[lot[0]].id, &on, &off).map(|labels| {
                        let step = &mut steps[lot[0]];
                        // Nothing else will say more than this answer.
                        if account.remote.missing(Some(&labels), &step.wanted) != Default::default() {
                            step.end = Some(Err(AppError::external("The provider accepted this change and did not carry it out")));
                        }
                        states.insert(step.act.email_id, RemoteState { id: step.id, thread: String::new(), labels });
                    }),
                    None => {
                        let ids: Vec<u64> = lot.iter().map(|at| steps[*at].id).collect();
                        source.change_all(account, &ids, &on, &off, Pace::Now)
                    }
                };
                match answer {
                    Ok(()) if lot.len() == 1 => {}
                    Ok(()) => {
                        for at in lot {
                            // Nothing was asked about how it was, and the changes do not say it of a row the inventory has
                            // not reached: all of the labels were given and taken away, and the inventory reads them.
                            let unread = rows.get(&steps[*at].act.email_id).is_some_and(|row| row.remote_generation != account.remote.generation);
                            steps[*at].accepted = true;
                            steps[*at].end = unread.then_some(Ok(()));
                        }
                    }
                    Err(error) => {
                        stale |= refused(&error);
                        for at in lot {
                            steps[*at].alone |= refused(&error);
                            steps[*at].trouble = Some(error.clone());
                        }
                        if !refused(&error) {
                            halted = Some(error);
                        }
                    }
                }
            }
        }
        // A label may have been deleted elsewhere: the names are read again.
        let labels = if stale && halted.is_none() { source.labels(account).ok() } else { None };
        let now = self.context.clock.now();
        // Not written when somebody else wrote meanwhile: what they read may be newer than these answers.
        self.write_mailbox(account, &seen, |writing| {
            if let Some(labels) = labels {
                writing.name(labels, now)?;
            }
            writing.place(&states)
        })?;
        Ok(halted)
    }

    /// Looks at the provider for what became of the messages that are not as wanted yet: the changes since the last look
    /// tell it for all of them at once. One the provider does not know is asked for by itself, to say that it is gone.
    fn confirm(&self, source: &dyn MailboxSource, account_id: u32, steps: &mut [Step]) -> AppResult<()> {
        if self.missing(account_id, steps)?.is_empty() {
            return Ok(());
        }
        for _ in 0..3 {
            let (account, seen) = self.opened(account_id)?;
            match self.catch_up(source, &account, &seen) {
                Ok(true) => break,
                Ok(false) => {}
                // The next look reads the mailbox again: until then only the answer to each request tells.
                Err(error) if error.code == CURSOR_EXPIRED => break,
                Err(error) => return Err(error),
            }
        }
        self.missing(account_id, steps)?;
        let doubtful: Vec<u64> = steps
            .iter()
            .filter(|step| step.end.is_none() && step.trouble.as_ref().is_some_and(|error| error.code == "not_found"))
            .map(|step| step.id)
            .take(FEW)
            .collect();
        if !doubtful.is_empty() {
            let (account, seen) = self.opened(account_id)?;
            let headers = source.headers(&account, &doubtful, "", Pace::Now);
            self.write_mailbox(&account, &seen, |writing| writing.enter(headers.found, false).map(drop))?;
            headers.error.map_or(Ok(()), Err)?;
            self.missing(account_id, steps)?;
        }
        Ok(())
    }

    /// Applies the actions here, takes their rows out of the queue and shows what the provider says of their messages.
    fn keep(&self, account_id: u32, done: &[Step], moment: &Moment) -> AppResult<()> {
        let lock = self.account_lock(account_id);
        let _guard = lock.lock().map_err(|_| AppError::storage("Mail operation lock failed"))?;
        let now_ms = self.context.clock.now_ms();
        let pending: Vec<u64> = done.iter().flat_map(|step| &step.act.pending_ids).copied().collect();
        let ruled = self.context.update_with_events(|store| {
            let over: HashSet<u64> = pending.iter().copied().collect();
            let mut events: Vec<AppEvent> = store.undo_actions.iter().filter(|row| over.contains(&row.id)).map(|row| AppEvent::UndoRemoved { id: row.id }).collect();
            store.undo_actions.retain(|row| !over.contains(&row.id));
            // Another action of the person on the same message is still to come: what is here stays newer.
            let held = messages_waiting(store);
            let mut remote = store.account(account_id).ok_or_else(|| AppError::missing("Account"))?.remote.clone();
            let ids: Vec<u64> = done.iter().map(|step| step.act.email_id).collect();
            let mut before: HashMap<u64, Email> = HashMap::new();
            store.emails.change_each(&ids, |row| {
                before.insert(row.id, Email { folder: row.folder.clone(), labels: row.labels.clone(), ..Default::default() });
            });
            let mut shown = HashSet::new();
            let pushed = store.settings.push_labels;
            for step in done {
                let id = step.act.email_id;
                // Gone from here meanwhile: there is nothing left to change.
                let Some(mut was) = before.remove(&id) else { continue };
                for command in &step.act.commands {
                    moment.apply(store, id, command)?;
                }
                let Some(row) = store.emails.by_id_mut(id) else { continue };
                if row.folder != was.folder {
                    remote_sync::forget_place(row);
                }
                if step.wanted.is_empty() || row.remote_deleted || row.remote_generation != remote.generation || held.contains(&id) {
                    continue;
                }
                // It says how the message is now, but for the labels when those of the person stay on this computer.
                (was.read, was.starred) = (row.read, row.starred);
                was.folder.clone_from(&row.folder);
                if pushed {
                    was.labels.clone_from(&row.labels);
                }
                let state = RemoteState { id: step.id, thread: String::new(), labels: row.remote_labels.clone() };
                remote.place(row, &state, Some(&was), false);
                shown.insert(step.id);
            }
            remote.waiting.retain(|waiting| !waiting.known || !shown.contains(&waiting.id));
            if let Some(own) = store.accounts.iter_mut().find(|own| own.id == account_id) {
                own.remote = remote;
            }
            events.extend([AppEvent::EmailChanged { account_id, ids }, AppEvent::CountsChanged { account_id }]);
            let (ruled, _) = message_rule::settle(store, &pending, message_rule::Outcome::Applied, now_ms);
            if !ruled.is_empty() {
                events.push(AppEvent::RulesChanged);
            }
            Ok((ruled, events))
        })?;
        message_rules::record(&self.context, &ruled);
        // As for every other mailbox: these are deadlines of the scheduler.
        if done.iter().flat_map(|step| &step.act.commands).any(|(action, _)| matches!(action.as_str(), "snooze" | "unsnooze" | "changeReminder" | "clearReminder")) {
            scheduler::note_schedule_change();
        }
        Ok(())
    }

    /// The person asked to mark as read what is older than `before` in the Inbox: the provider finds those messages, also
    /// the ones that are not listed here yet, and the next look brings what it did.
    pub(super) fn read_before(&self, source: &dyn MailboxSource, account: &Account, seen: &Store, before: i64) -> AppResult<bool> {
        let Some(unread) = account.remote.label_id(remote_sync::UNREAD).map(str::to_owned) else { return Ok(false) };
        let mut ids: Vec<u64> = Vec::new();
        let mut place = String::new();
        loop {
            let page = source.search(account, &format!("in:inbox is:unread before:{before}"), false, &place, PAGE)?;
            ids.extend(page.messages.iter().map(|(id, _)| *id));
            place = page.next;
            if place.is_empty() {
                break;
            }
        }
        for ids in ids.chunks(CHANGED_AT_ONCE) {
            source.change_all(account, ids, &[], std::slice::from_ref(&unread), Pace::Spare)?;
        }
        self.write_mailbox(account, seen, |writing| {
            writing.account.history.mark_read_before = None;
            Ok(())
        })?;
        Ok(true)
    }
}

impl Moment {
    fn apply(&self, store: &mut Store, id: u64, (action, value): &Command) -> AppResult<()> {
        actions::apply_at(store, id, action, value.as_deref(), self.now, &self.zone, &self.locale).map(drop).map_err(AppError::validation)
    }
}

/// The messages of the steps, without their texts.
fn messages(store: &Store, steps: &[Step]) -> AppResult<HashMap<u64, SharedEmail>> {
    let ids: Vec<u64> = steps.iter().map(|step| step.act.email_id).collect();
    let mut found = HashMap::with_capacity(ids.len());
    for ids in ids.chunks(crate::domain::sync_merge::BATCH) {
        found.extend(store.emails.pick(ids, Parts::Heads)?.into_iter().map(|row| (row.id, row)));
    }
    Ok(found)
}
