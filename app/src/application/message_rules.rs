//! The rules the person makes from a message (`domain::message_rule`): keeping them, showing what one would do,
//! applying it to earlier mail after a second confirmation, and taking a run back. New mail reaches them in
//! `MailService::sync_selected`, and every action goes through the confirmation queue (`UndoService`).
use super::{AppError, AppResult, ServiceContext, activity, events::AppEvent, undo::UndoService};
use crate::domain::{
    activity::{ActivityKind, ActivitySource, NewActivity, code},
    message_rule::{self, Announced, Candidate, DecisionState, Effect, Rule, RuleAction, RuleDecision, Tally},
    model::Store,
    undo::{has_pending, project, project_shared},
};
use serde::Serialize;
use std::{
    collections::BTreeMap,
    sync::{
        Arc, Mutex, PoisonError,
        atomic::{AtomicU64, Ordering},
    },
};

/// The rows of a page of the preview.
const PAGE: usize = 50;

#[derive(Serialize)]
pub struct RuleEntry {
    #[serde(flatten)]
    pub rule: Rule,
    /// Why it cannot act, until it is corrected.
    pub problem: Option<&'static str>,
    pub arrivals: Tally,
    /// Its applications to earlier mail.
    pub run: Option<Tally>,
}
/// What a rule would do now to the mail on this computer. Nothing is written or asked to a provider.
#[derive(Serialize, Clone, Debug, PartialEq, Eq)]
pub struct RulePreview {
    /// Names what the person saw (`RuleService::apply`); a newer preview takes its place.
    pub token: u64,
    pub change: usize,
    pub already: usize,
    pub excluded: usize,
    pub unknown: usize,
    pub preempted: usize,
}
#[derive(Serialize, Clone, Debug, PartialEq, Eq)]
pub struct PreviewRow {
    pub id: u64,
    pub from: String,
    pub subject: String,
    pub date: i64,
    pub folder: String,
    /// The rule that decides it instead.
    pub by: Option<u64>,
}

struct Preview {
    token: u64,
    rule: Rule,
    /// The rules as they were (`order_of`): another one changed may decide a message differently.
    rules: Vec<(u64, u64)>,
    candidates: Vec<Candidate>,
}

#[derive(Clone)]
pub struct RuleService {
    context: Arc<ServiceContext>,
    undo: UndoService,
    preview: Arc<Mutex<Option<Preview>>>,
    /// The last token given: no two previews share one, or the page would show the messages of the older one.
    tokens: Arc<AtomicU64>,
}
impl RuleService {
    pub fn new(context: Arc<ServiceContext>, undo: UndoService) -> Self {
        Self { context, undo, preview: Arc::default(), tokens: Arc::default() }
    }
    pub fn list(&self) -> AppResult<Vec<RuleEntry>> {
        let store = self.context.read_shared()?;
        if store.rules_unavailable {
            return Err(AppError::storage(message_rule::UNAVAILABLE));
        }
        Ok(store
            .rules
            .iter()
            .map(|rule| RuleEntry {
                rule: rule.clone(),
                problem: self.problem(&store, rule),
                arrivals: message_rule::tally(&store, rule.id, 0),
                run: message_rule::last_run(&store, rule.id).map(|run| message_rule::tally(&store, rule.id, run)),
            })
            .collect())
    }
    fn problem(&self, store: &Store, rule: &Rule) -> Option<&'static str> {
        // A mailbox with no provider keeps everything on this computer.
        let actions = store.account(rule.account_id).is_some_and(|account| {
            let provider = self.context.mail.capabilities(account);
            provider.remote_actions || !provider.sync
        });
        rule.problem(store, actions)
    }
    fn check(&self, store: &Store, rule: &Rule) -> AppResult<()> {
        if store.rules_unavailable {
            return Err(AppError::storage(message_rule::UNAVAILABLE));
        }
        self.problem(store, rule).map_or(Ok(()), |problem| Err(AppError::validation(problem)))
    }
    /// Keeps a new rule (`id` 0), on, or a change of one. Either acts on the mail received from now on.
    pub fn save(&self, mut rule: Rule) -> AppResult<Rule> {
        rule.trim();
        self.change(|store, now_ms| {
            self.check(store, &rule)?;
            if let RuleAction::Label { label } = &rule.action {
                if !store.all_labels().contains(label) {
                    return Err(AppError::validation("Choose a label that exists"));
                }
            }
            if rule.id == 0 {
                rule.id = store.new_id();
                rule.revision = 0;
                rule.enabled = true;
                activate(&mut rule, store.next_id, now_ms);
                store.rules.push(rule.clone());
                return Ok((rule, Vec::new()));
            }
            let at = place(store, rule.id, rule.revision)?;
            if store.rules[at].asks_the_same(&rule) {
                return Ok((store.rules[at].clone(), Vec::new()));
            }
            let announced = halt(store, rule.id, now_ms);
            message_rule::give_up(store, rule.id, now_ms);
            rule.enabled = store.rules[at].enabled;
            activate(&mut rule, store.next_id, now_ms);
            store.rules[at] = rule.clone();
            Ok((rule, announced))
        })
    }
    /// Off, it starts nothing more. On again, it does not go back to the mail received meanwhile.
    pub fn enable(&self, id: u64, revision: u64, enabled: bool) -> AppResult<Rule> {
        self.change(|store, now_ms| {
            let at = place(store, id, revision)?;
            let mut rule = store.rules[at].clone();
            if rule.enabled == enabled {
                return Ok((rule, Vec::new()));
            }
            if enabled {
                self.check(store, &rule)?;
            }
            let announced = halt(store, id, now_ms);
            rule.enabled = enabled;
            activate(&mut rule, store.next_id, now_ms);
            store.rules[at] = rule.clone();
            Ok((rule, announced))
        })
    }
    /// The messages it changed stay as they are.
    pub fn delete(&self, id: u64, revision: u64) -> AppResult<()> {
        self.change(|store, now_ms| {
            let at = place(store, id, revision)?;
            let announced = halt(store, id, now_ms);
            store.rules.remove(at);
            Ok(((), announced))
        })
    }
    /// The first active rule that matches a message decides it: `ids` are all of them, in their new order.
    pub fn order(&self, ids: &[u64]) -> AppResult<()> {
        self.change(|store, _| {
            let place = |rule: &Rule| ids.iter().position(|id| *id == rule.id);
            if ids.len() != store.rules.len() || store.rules.iter().any(|rule| place(rule).is_none()) {
                return Err(rules_changed());
            }
            store.rules.sort_by_key(place);
            Ok(((), Vec::new()))
        })
    }

    pub fn preview(&self, mut rule: Rule) -> AppResult<RulePreview> {
        rule.trim();
        let store = project_shared(self.context.read_shared()?);
        self.check(&store, &rule)?;
        let candidates = message_rule::candidates(&store, &rule, None)?;
        let count = |effect| candidates.iter().filter(|candidate| candidate.effect == effect).count();
        let shown = RulePreview {
            token: self.tokens.fetch_add(1, Ordering::Relaxed) + 1,
            change: count(Effect::Change),
            already: count(Effect::Already),
            excluded: count(Effect::Excluded),
            unknown: count(Effect::Unknown),
            preempted: count(Effect::Preempted),
        };
        let preview = Preview { token: shown.token, rule, rules: order_of(&store), candidates };
        *self.preview.lock().unwrap_or_else(PoisonError::into_inner) = Some(preview);
        Ok(shown)
    }
    /// The messages of the preview with one effect, newest first, from `offset`: `PAGE` at a time.
    pub fn preview_rows(&self, token: u64, effect: Effect, offset: usize) -> AppResult<Vec<PreviewRow>> {
        let page: Vec<Candidate> = {
            let kept = self.preview.lock().unwrap_or_else(PoisonError::into_inner);
            let preview = kept.as_ref().filter(|preview| preview.token == token).ok_or_else(preview_changed)?;
            preview.candidates.iter().filter(|candidate| candidate.effect == effect).skip(offset).take(PAGE).cloned().collect()
        };
        let store = self.context.read_shared()?;
        Ok(page
            .into_iter()
            .filter_map(|candidate| {
                let email = store.email(candidate.id)?;
                Some(PreviewRow {
                    id: email.id,
                    from: if email.from_name.trim().is_empty() { email.from_addr.clone() } else { email.from_name.clone() },
                    subject: email.subject.clone(),
                    date: email.date,
                    folder: email.folder.clone(),
                    by: candidate.by,
                })
            })
            .collect())
    }
    /// The second confirmation: applies the rule, kept meanwhile, to the messages of the preview it would change,
    /// and to no other. Answers how many. Any difference from what the person saw asks for a new preview.
    pub fn apply(&self, token: u64) -> AppResult<usize> {
        let preview = {
            let mut kept = self.preview.lock().unwrap_or_else(PoisonError::into_inner);
            kept.take_if(|preview| preview.token == token).ok_or_else(preview_changed)?
        };
        let rule = &preview.rule;
        let ready = |store: &Store| -> AppResult<Rule> {
            if order_of(store) != preview.rules || !store.rules.iter().any(|kept| kept.id == rule.id && kept.asks_the_same(rule)) {
                return Err(preview_changed());
            }
            let kept = self.runnable(store, rule.id)?;
            if busy(store, rule.id) {
                return Err(AppError::validation("This rule is still being applied. Wait for it to finish, or stop it."));
            }
            Ok(kept)
        };
        // The whole mailbox is looked at before the write: a large one takes most of a second, in which nobody else could
        // write. The write looks again at the messages to change.
        let view = project_shared(self.context.read_shared()?);
        ready(&view)?;
        if message_rule::candidates(&view, rule, None)? != preview.candidates {
            return Err(preview_changed());
        }
        let confirmed: Vec<Candidate> = preview.candidates.iter().filter(|candidate| candidate.effect == Effect::Change).cloned().collect();
        let ids: Vec<u64> = confirmed.iter().map(|candidate| candidate.id).collect();
        self.change(|store, now_ms| {
            let kept = ready(store)?;
            let view = has_pending(store).then(|| project(store.clone()));
            if message_rule::candidates(view.as_ref().unwrap_or(store), rule, Some(&ids))? != confirmed {
                return Err(preview_changed());
            }
            message_rule::start(store, &kept, &ids, now_ms);
            Ok(((), Vec::new()))
        })?;
        self.log(code::RULE_RUN, rule.account_id, ids.len());
        Ok(ids.len())
    }
    /// Tries the failures again: `run` 0 is the mail that arrived, any other the earlier mail (`RuleDecision::of`).
    pub fn retry(&self, id: u64, run: u64) -> AppResult<()> {
        self.change(|store, now_ms| {
            let rule = self.runnable(store, id)?;
            message_rule::retry(store, &rule, run, now_ms);
            Ok(((), Vec::new()))
        })
    }
    /// Leaves alone the messages it had not reached yet.
    pub fn stop(&self, id: u64, run: u64) -> AppResult<()> {
        self.change(|store, now_ms| {
            Ok(((), message_rule::stop(store, now_ms, |decision| decision.of(id, run))))
        })
    }
    /// Takes back what the rule changed, in every application to earlier mail when `run` is not 0, where the message is
    /// still as the rule left it, and stops the rest. Answers how many messages.
    pub fn take_back(&self, id: u64, run: u64) -> AppResult<usize> {
        let (count, account_id) = self.change(|store, now_ms| {
            let announced = message_rule::take_back(store, id, run, now_ms);
            let undoing: Vec<&RuleDecision> = store.rule_decisions.iter()
                .filter(|decision| decision.of(id, run) && decision.taking_back()).collect();
            Ok(((undoing.len(), undoing.first().map(|decision| decision.account_id)), announced))
        })?;
        if let Some(account_id) = account_id {
            self.log(code::RULE_UNDO, account_id, count);
        }
        Ok(count)
    }

    /// The kept rule, when it can act.
    fn runnable(&self, store: &Store, id: u64) -> AppResult<Rule> {
        let rule = store.rules.iter().find(|rule| rule.id == id).cloned().ok_or_else(|| AppError::missing("Rule"))?;
        if !rule.enabled {
            return Err(AppError::validation("Turn the rule on first"));
        }
        self.check(store, &rule)?;
        Ok(rule)
    }
    /// A change of the rules or of what they still have to do: the queue looks at it again, and the
    /// notifications that waited for it leave.
    fn change<T>(&self, operation: impl FnOnce(&mut Store, i64) -> AppResult<(T, Announced)>) -> AppResult<T> {
        let now_ms = self.context.clock.now_ms();
        let value = self.context.update_with_events(|store| {
            if store.rules_unavailable {
                return Err(AppError::storage(message_rule::UNAVAILABLE));
            }
            let (value, announced) = operation(store, now_ms)?;
            let mut events = announce(announced);
            events.push(AppEvent::RulesChanged);
            Ok((value, events))
        })?;
        self.undo.wake();
        Ok(value)
    }
    fn log(&self, code: &str, account_id: u32, count: usize) {
        activity::record(&self.context, NewActivity {
            kind: ActivityKind::Action,
            code: code.into(),
            source: ActivitySource::User,
            account_id: Some(account_id),
            count: Some(u32::try_from(count).unwrap_or(u32::MAX)),
            ..Default::default()
        });
    }
}

/// Only the mail received from now on is new for the rule.
fn activate(rule: &mut Rule, last_id: u64, now_ms: i64) {
    rule.revision += 1;
    rule.activated_at = now_ms / 1000;
    rule.begin(last_id);
}
/// The rules in their order, each with its revision.
fn order_of(store: &Store) -> Vec<(u64, u64)> {
    store.rules.iter().map(|rule| (rule.id, rule.revision)).collect()
}
/// Stops what a rule had still to start; what is being taken back goes on.
fn halt(store: &mut Store, id: u64, now_ms: i64) -> Announced {
    message_rule::stop(store, now_ms, |decision| decision.rule_id == id && !decision.taking_back())
}
fn busy(store: &Store, id: u64) -> bool {
    message_rule::last_run(store, id).is_some_and(|run| message_rule::tally(store, id, run).pending > 0)
}
fn place(store: &Store, id: u64, revision: u64) -> AppResult<usize> {
    let at = store.rules.iter().position(|rule| rule.id == id).ok_or_else(|| AppError::missing("Rule"))?;
    if store.rules[at].revision == revision { Ok(at) } else { Err(rules_changed()) }
}
fn rules_changed() -> AppError {
    AppError::new("revision_conflict", "The rules changed. Reopen them before changing them.")
}
fn preview_changed() -> AppError {
    AppError::new("rule_preview_changed", "The messages or the rules changed after this preview. Look at the new one and confirm again.")
}

/// The person stopped the rule, or takes its change back, while this action waited for its turn: nothing is sent.
pub(super) fn no_longer_wanted() -> AppError {
    AppError::new("rule_stopped", "The rule no longer asks for this action")
}

/// The notifications that waited for a rule, one for each mailbox.
pub(super) fn announce(messages: Announced) -> Vec<AppEvent> {
    let mut mailboxes: BTreeMap<u32, Vec<u64>> = BTreeMap::new();
    for (account_id, id) in messages {
        mailboxes.entry(account_id).or_default().push(id);
    }
    mailboxes.into_iter().map(|(account_id, ids)| AppEvent::MailArrived { account_id, ids }).collect()
}

/// The activity log: a row for each new message a rule changed, and the failures. An application to earlier mail
/// is one row, written when it is confirmed (`RuleService::apply`).
pub(super) fn record(context: &ServiceContext, decisions: &[RuleDecision]) {
    for decision in decisions {
        let entry = NewActivity {
            account_id: Some(decision.account_id),
            subject: context.read_shared().ok().and_then(|store| store.email(decision.email_id).map(|email| email.subject.clone())),
            ref_kind: Some("email".into()),
            ref_id: Some(decision.email_id),
            ..Default::default()
        };
        match decision.state {
            DecisionState::Done if decision.run == 0 && decision.error.is_none() => {
                let code = match decision.action {
                    RuleAction::Label { .. } => code::RULE_LABEL,
                    RuleAction::Seen => code::RULE_SEEN,
                    RuleAction::Archive => code::RULE_ARCHIVE,
                };
                activity::record(context, NewActivity { code: code.into(), ..entry });
            }
            DecisionState::Failed => {
                activity::record_failure(context, NewActivity {
                    kind: ActivityKind::Error,
                    code: code::RULE_FAILED.into(),
                    detail: decision.error.clone(),
                    ..entry
                }, code::RULE_RUN);
            }
            _ => {}
        }
    }
}
