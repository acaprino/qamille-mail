//! Writes the summaries of the conversations in the background, for the accounts whose owner agreed, and
//! says where they suggest to look. Nothing here is needed by the list, by the words or by the vectors of
//! the messages: without a service, or without consent, they work as they do.
use super::{AppError, AppResult, ServiceContext, compute::EmbeddingItem, connectivity, mail::MailService, mailbox_ports::PAUSED, ports::*};
use crate::domain::{
    embedding::{Metric, Role, VectorSpace},
    emails::{Parts, SharedEmail},
    model::{Account, Email, Settings, Store},
    search::ParsedQuery,
    summary::{self, Generator, Source, Summary},
};
use chrono_tz::Tz;
use serde::Serialize;
use std::{
    collections::{HashMap, HashSet},
    sync::{Arc, Mutex, PoisonError},
};

/// The queue is made again at most so often while mail keeps coming, and vectors that failed are asked for again.
const REFRESH: i64 = 60;
/// After a request that failed, or a mailbox that did not answer, nothing is asked for so long, whatever the
/// conversation.
const PAUSE: i64 = 15 * 60;
/// How long a conversation waits after each request that failed. After the last one it waits for a change.
const RETRIES: [i64; 4] = [3_600, 6 * 3_600, 86_400, 3 * 86_400];
/// The conversations that a question reads because of their summaries, and the messages of each.
const SUGGESTED: usize = 2;
const PER_CONVERSATION: usize = 3;
/// The summaries that are checked at most before giving up.
const LOOKED_AT: usize = 12;
/// How far from the closest passage a summary may be, as for the passages (`rag::SCORE_WINDOW`).
const WINDOW: f32 = 0.12;
/// Summaries whose vector is made in one step.
const EMBEDDED: usize = 16;

pub const SERVICE_CHANGED: &str = "The AI service has changed. Check which one it is and choose again.";
const NO_REFERENCES: &str = "The service did not say which messages its summary comes from.";

/// How the summaries of one account stand.
#[derive(Clone, Debug, Serialize)]
pub struct SummaryStatus {
    pub account_id: u32,
    pub account: String,
    /// `off`, `needs_service`, `service_changed`, `paused`, `retrying`, `daily_limit`, `writing` or `ready`.
    pub state: &'static str,
    /// The one that would write them now.
    pub generator: Option<Generator>,
    /// The one that the person agreed to.
    pub agreed: Option<String>,
    pub ready: usize,
    pub waiting: usize,
    pub failed: usize,
    pub today: usize,
    pub notice: Option<String>,
    /// The conversations to summarise if it were turned on now.
    pub conversations: usize,
    /// What it costs at most: requests in a day, and characters sent with each.
    pub daily: usize,
    pub characters: usize,
}

/// The summary of the conversation of an open message.
#[derive(Clone, Debug, Serialize)]
pub struct ShownSummary {
    pub lines: Vec<ShownLine>,
    pub written_at: i64,
}
#[derive(Clone, Debug, Serialize)]
pub struct ShownLine {
    pub text: String,
    pub messages: Vec<ShownSource>,
}
#[derive(Clone, Debug, Serialize)]
pub struct ShownSource {
    pub id: u64,
    pub from_name: String,
    pub date: i64,
}

/// A question, as the summaries are compared with it.
pub struct Asked<'a> {
    pub query: &'a ParsedQuery,
    /// Its telling words.
    pub words: &'a [String],
    pub vector: Option<&'a (VectorSpace, Vec<f32>)>,
    /// How close the closest passage of the mail is.
    pub closest: Option<f32>,
}

#[derive(Clone)]
pub struct SummaryService {
    context: Arc<ServiceContext>,
    assistant: Arc<dyn AssistantGateway>,
    saved: Arc<dyn SummaryStore>,
    /// The version of the mail that the queues were made from, by whom they are for, and when.
    refreshed: Arc<Mutex<Option<(Option<i64>, String, i64)>>>,
    /// When the vectors of an account may be asked for again after a failure.
    vectors_at: Arc<Mutex<HashMap<u32, i64>>>,
}

/// The conversation of a message as it is now.
struct Current {
    members: Vec<SharedEmail>,
    sources: Vec<Source>,
    revision: String,
}
fn current(store: &Store, id: u64) -> AppResult<Option<Current>> {
    let Some(anchor) = store.emails.pick(&[id], Parts::Heads)?.pop() else { return Ok(None) };
    let members = summary::members(&store.emails, &anchor)?;
    let sources = summary::sources(&members);
    let revision = summary::revision(&sources);
    Ok((members.len() > 1).then_some(Current { members, sources, revision }))
}

fn agreed(account: &Account) -> Option<&str> {
    account.search_index.summaries.service.as_deref().filter(|_| summary::may_have_summaries(account))
}
/// Whether `generator` may be sent the conversations of the account now.
fn may_write(store: &Store, account: u32, generator: &Generator) -> bool {
    store.account(account).is_some_and(|own| agreed(own) == Some(&generator.service) && !own.search_index.summaries.paused)
}
/// Whether a message could not be read because its mailbox does not answer: probably no other one could be, and
/// nothing is wrong with this conversation.
fn no_mailbox(error: &AppError) -> bool {
    matches!(error.code, "sign_in_required" | "sign_in_expired" | PAUSED)
        || error.is_vault()
        || connectivity::sign_in_refused(&error.message)
        || connectivity::is_retryable_connect_error(&error.message)
        || connectivity::is_lost_answer(&error.message)
}

impl SummaryService {
    pub fn new(context: Arc<ServiceContext>, assistant: Arc<dyn AssistantGateway>, saved: Arc<dyn SummaryStore>) -> Self {
        Self { context, assistant, saved, refreshed: Arc::default(), vectors_at: Arc::default() }
    }

    fn generator(&self, store: &Store) -> AppResult<(Settings, Option<Generator>)> {
        let settings = self.context.settings(store)?;
        let generator = self.assistant.generator(&settings);
        Ok((settings, generator))
    }

    pub fn status(&self) -> AppResult<Vec<SummaryStatus>> {
        let store = self.context.repository.read_pinned()?;
        let now = self.context.clock.now();
        let (_, generator) = self.generator(&store)?;
        store
            .accounts
            .iter()
            .filter(|account| summary::may_have_summaries(account))
            .map(|account| {
                let agreed = agreed(account).map(str::to_owned);
                let progress = if agreed.is_some() { self.saved.progress(account.id, summary::day(now))? } else { SummaryProgress::default() };
                let state = match (&agreed, &generator) {
                    (None, _) => "off",
                    (_, None) => "needs_service",
                    (Some(agreed), Some(generator)) if *agreed != generator.service => "service_changed",
                    _ if account.search_index.summaries.paused => "paused",
                    _ if progress.waiting == 0 => "ready",
                    _ if progress.today >= summary::DAILY => "daily_limit",
                    _ if progress.retry_at > now => "retrying",
                    _ => "writing",
                };
                Ok(SummaryStatus {
                    account_id: account.id,
                    account: account.email.clone(),
                    state,
                    generator: generator.clone(),
                    conversations: if agreed.is_some() { 0 } else { summary::wanted(&store.emails, account.id, now)?.len() },
                    agreed,
                    ready: progress.ready,
                    waiting: progress.waiting,
                    failed: progress.failed,
                    today: progress.today,
                    notice: progress.notice,
                    daily: summary::DAILY,
                    characters: summary::CHARACTERS,
                })
            })
            .collect()
    }

    /// Turns the summaries of an account on for `service`, the one that the person saw, or off. Off, nothing
    /// shows them any more from this moment, and they are deleted.
    pub fn configure(&self, account_id: u32, service: Option<String>, paused: bool) -> AppResult<()> {
        let store = self.context.read_shared()?;
        let account = store.account(account_id).filter(|account| summary::may_have_summaries(account)).ok_or_else(|| AppError::missing("Account"))?;
        if let Some(service) = &service
            && agreed(account) != Some(service)
            && self.generator(&store)?.1.map(|generator| generator.service).as_ref() != Some(service)
        {
            return Err(AppError::validation(SERVICE_CHANGED));
        }
        let off = service.is_none();
        self.context.update(|store| {
            let account = store.accounts.iter_mut().find(|account| account.id == account_id).ok_or_else(|| AppError::missing("Account"))?;
            account.search_index.summaries = summary::SummaryConsent { service, paused: paused && !off };
            Ok(())
        })?;
        *self.refreshed.lock().unwrap_or_else(PoisonError::into_inner) = None;
        if off && let Err(error) = self.saved.remove(account_id) {
            // Nobody reads them without the consent, and the next step deletes them.
            eprintln!("The summaries of an account will be deleted later: {}", error.code);
        }
        Ok(())
    }

    /// The summary of the conversation of a message, if it still says what the messages say.
    pub fn of(&self, id: u64) -> AppResult<Option<ShownSummary>> {
        let store = self.context.repository.read_pinned()?;
        let Some(current) = current(&store, id)? else { return Ok(None) };
        let account = current.members[0].account_id;
        if !store.account(account).is_some_and(|account| agreed(account).is_some()) {
            return Ok(None);
        }
        let Some(summary) = self.saved.summary(account, &current.revision)? else { return Ok(None) };
        let source = |id: &u64| {
            let email = current.members.iter().find(|email| email.id == *id)?;
            Some(ShownSource { id: *id, from_name: if email.from_name.is_empty() { email.from_addr.clone() } else { email.from_name.clone() }, date: email.date })
        };
        let lines = summary.lines.iter().map(|line| ShownLine { text: line.text.clone(), messages: line.messages.iter().filter_map(source).collect() }).collect();
        Ok(Some(ShownSummary { lines, written_at: summary.written_at }))
    }

    /// Does one thing, if there is one to do: one summary at most.
    pub fn step(&self) -> AppResult<bool> {
        let store = self.context.repository.read_pinned()?;
        for account in self.saved.accounts()? {
            if !store.account(account).is_some_and(|own| agreed(own).is_some()) {
                self.saved.remove(account)?;
            }
        }
        let agreed: Vec<u32> = store.accounts.iter().filter(|account| agreed(account).is_some()).map(|account| account.id).collect();
        if agreed.is_empty() {
            return Ok(false);
        }
        let (settings, generator) = self.generator(&store)?;
        let now = self.context.clock.now();
        let writing: Vec<u32> = agreed.iter().copied().filter(|id| generator.as_ref().is_some_and(|generator| may_write(&store, *id, generator))).collect();
        self.refresh(&store, &agreed, &writing, generator.as_ref(), now)?;
        drop(store);
        let Some(generator) = generator else { return Ok(false) };
        for account in writing {
            if let Some(job) = self.saved.next(account, now, summary::DAILY)? {
                self.write(account, &job, &generator, &settings)?;
                return Ok(true);
            }
            if self.embed(account)? {
                return Ok(true);
            }
        }
        Ok(false)
    }

    /// Lets go what is about messages of the `agreed` accounts that are no longer there or say something else,
    /// and puts in the queues of the `writing` ones the conversations without a summary of what they say now.
    fn refresh(&self, store: &Store, agreed: &[u32], writing: &[u32], generator: Option<&Generator>, now: i64) -> AppResult<()> {
        let version = self.context.repository.version()?;
        let writer = format!("{agreed:?}{writing:?}{generator:?}");
        {
            let refreshed = self.refreshed.lock().unwrap_or_else(PoisonError::into_inner);
            // A time that is not there yet is of before the clock was put back.
            if let Some((of, by, at)) = &*refreshed
                && *by == writer
                && ((*at..at + REFRESH).contains(&now) || (version.is_some() && *of == version && (*at..at + summary::QUIET).contains(&now)))
            {
                return Ok(());
            }
        }
        for account in agreed {
            let saved = self.saved.sources(*account)?;
            let ids: Vec<u64> = saved.iter().flat_map(|(_, sources)| sources.iter().map(|source| source.email)).collect::<HashSet<_>>().into_iter().collect();
            let there: HashSet<(u64, String)> = summary::there(&store.emails, &ids)?.into_iter().map(|source| (source.email, source.revision)).collect();
            let gone: Vec<String> = saved
                .into_iter()
                .filter(|(_, sources)| sources.iter().any(|source| !there.contains(&(source.email, source.revision.clone()))))
                .map(|(revision, _)| revision)
                .collect();
            self.saved.forget(*account, &gone, summary::KEPT)?;
            let Some(generator) = generator.filter(|_| writing.contains(account)) else { continue };
            let done = self.saved.revisions(*account, &generator.id())?;
            let mut jobs = Vec::new();
            for wanted in summary::wanted(&store.emails, *account, now)? {
                if let Some(current) = current(store, wanted.email)?
                    && !done.contains(&current.revision)
                {
                    // The sender chose the date: one in the future is not waited for.
                    let due = now.max(wanted.date.min(now) + summary::QUIET);
                    jobs.push(SummaryJob { email: wanted.email, revision: current.revision, date: wanted.date, due, attempts: 0 });
                }
            }
            self.saved.queue(*account, &generator.id(), &jobs)?;
        }
        *self.refreshed.lock().unwrap_or_else(PoisonError::into_inner) = Some((version, writer, now));
        Ok(())
    }

    /// One request to the service. Its answer is kept only if the person still agrees and the conversation
    /// still says what it said.
    fn write(&self, account: u32, job: &SummaryJob, generator: &Generator, settings: &Settings) -> AppResult<()> {
        let now = self.context.clock.now();
        let later = |reason: &str| {
            let retry = RETRIES.get(job.attempts as usize).map(|wait| now + wait);
            self.saved.failed(account, &job.revision, retry, reason)
        };
        let store = self.context.repository.read_pinned()?;
        let before = match current(&store, job.email)? {
            // One that changed since is in the queue again, or will be, and waits to be quiet.
            Some(current) if current.revision == job.revision && may_write(&store, account, generator) => current,
            _ => return self.saved.drop_job(account, &job.revision),
        };
        let zone = self.context.clock.regional(&store.settings).time_zone.parse::<Tz>().unwrap_or(chrono_tz::UTC);
        let written = |email: &Email| super::assistant::written(email.date, zone);
        let room = summary::CHARACTERS.min(self.assistant.room(settings));
        let read = summary::read_from(&before.members, written, room);
        let messages = match self.texts(store, &before.members[read..]) {
            Ok(messages) => messages,
            Err(error) if no_mailbox(&error) => {
                // It can also be one message that never arrives: the other conversations go before this one.
                self.saved.postpone(account, &job.revision, now + RETRIES[0], &error.message)?;
                return self.saved.pause(account, now + PAUSE, &error.message);
            }
            Err(error) => return later(&error.message),
        };
        let text = summary::conversation_text(&messages, written, room);
        self.saved.asked(account, summary::day(now))?;
        let answer = match self.assistant.summarize(settings, summary::KIND, &text) {
            Ok(answer) => answer,
            Err(error) => {
                self.saved.pause(account, now + PAUSE, &error.message)?;
                return later(&error.message);
            }
        };
        let Some(lines) = summary::lines(&answer, &before.sources[read..]) else { return later(NO_REFERENCES) };
        let mut written = Summary {
            revision: before.revision,
            generator: generator.id(),
            lines,
            sources: before.sources,
            date: before.members.last().map_or(job.date, |email| email.date),
            written_at: self.context.clock.now(),
            vector: None,
        };
        // Without one the summary is still found by its words, and `embed` tries again.
        written.vector = self.vectors(account, &[&written]).ok().and_then(|(space, mut vectors)| Some((space, vectors.pop()?)));
        let store = self.context.repository.read_pinned()?;
        let same = current(&store, job.email)?.is_some_and(|now| now.revision == written.revision);
        if !same || !may_write(&store, account, generator) || self.generator(&store)?.1.as_ref() != Some(generator) {
            return self.saved.drop_job(account, &job.revision);
        }
        self.saved.publish(account, &written)
    }

    /// The messages with their texts. The ones that are not on this computer are read from the provider, when `store`
    /// is no longer kept.
    fn texts(&self, store: Arc<Store>, members: &[SharedEmail]) -> AppResult<Vec<Email>> {
        let here: Vec<u64> = members.iter().filter(|email| !email.remote_only).map(|email| email.id).collect();
        let mut here: HashMap<u64, Email> = store.emails.pick(&here, Parts::Whole)?.into_iter().map(|email| (email.id, email.into())).collect();
        drop(store);
        let reader = MailService::new(self.context.clone());
        members.iter().map(|email| here.remove(&email.id).map_or_else(|| reader.read(email.id), Ok)).collect()
    }

    /// The vectors of some summaries of an account whose mail is indexed, in the space of the service of this moment.
    fn vectors(&self, account: u32, summaries: &[&Summary]) -> AppResult<(VectorSpace, Vec<Vec<f32>>)> {
        if !self.context.repository.read_pinned()?.account(account).is_some_and(|own| own.search_index.enabled) {
            return Err(AppError::new("index_paused", "Indexing paused"));
        }
        let compute = self.context.compute_now();
        let profile = compute.embedding_profile()?;
        let texts: Vec<String> = summaries.iter().map(|summary| cut(summary.text(), profile.input_bytes)).collect();
        let items: Vec<EmbeddingItem> = texts.iter().map(|text| EmbeddingItem { title: "", text }).collect();
        let mut vectors = Vec::with_capacity(items.len());
        for batch in items.chunks(profile.batch.max(1)) {
            vectors.extend(compute.embed(&profile, Role::Document, batch)?);
        }
        Ok((profile.space, vectors))
    }

    /// Makes the vectors of the summaries that have none in the space of the service of this moment.
    fn embed(&self, account: u32) -> AppResult<bool> {
        let now = self.context.clock.now();
        if self.vectors_at.lock().unwrap_or_else(PoisonError::into_inner).get(&account).is_some_and(|at| (now + 1..=now + REFRESH).contains(at)) {
            return Ok(false);
        }
        let Ok(profile) = self.context.compute_now().embedding_profile() else { return Ok(false) };
        let waiting = self.saved.without_vector(account, &profile.space, EMBEDDED)?;
        if waiting.is_empty() {
            return Ok(false);
        }
        // The words of a summary find it meanwhile.
        let Ok((space, vectors)) = self.vectors(account, &waiting.iter().collect::<Vec<_>>()) else {
            self.vectors_at.lock().unwrap_or_else(PoisonError::into_inner).insert(account, now + REFRESH);
            return Ok(false);
        };
        for (summary, vector) in waiting.iter().zip(vectors) {
            self.saved.set_vector(account, &summary.revision, &space, &vector)?;
        }
        Ok(true)
    }

    /// Messages of `store` that the summaries closest to a question name. A summary counts only when all its
    /// messages are there, say the same and pass the filters of the question: otherwise it could tell something
    /// that was left out.
    pub fn suggested(&self, store: &Store, asked: &Asked) -> AppResult<Vec<u64>> {
        let mut close: Vec<(f32, Summary)> = Vec::new();
        for account in store.accounts.iter().filter(|account| agreed(account).is_some()) {
            self.saved.each(account.id, &mut |summary| {
                if let Some(score) = closeness(&summary, asked) {
                    close.push((score, summary));
                }
            })?;
        }
        close.sort_by(|(a, one), (b, other)| b.total_cmp(a).then(other.date.cmp(&one.date)));
        let mut suggested = Vec::new();
        let mut conversations = 0;
        for (_, summary) in close.into_iter().take(LOOKED_AT) {
            if conversations == SUGGESTED {
                break;
            }
            let Some(first) = summary.sources.first() else { continue };
            let Some(current) = current(store, first.email)? else { continue };
            if current.revision == summary.revision && current.members.iter().all(|email| asked.query.may_answer(email)) {
                conversations += 1;
                suggested.extend(named(&summary, asked.words));
            }
        }
        Ok(suggested)
    }
}

/// At most `bytes` of `text`, whole characters.
fn cut(mut text: String, bytes: usize) -> String {
    text.truncate(text.floor_char_boundary(bytes));
    text
}

/// How close a summary is to a question, from 0 to 2: by meaning when both have a vector of the same space,
/// else by the words of the question that it holds. `None` when it is not about it.
fn closeness(summary: &Summary, asked: &Asked) -> Option<f32> {
    if let (Some((space, question)), Some((own, vector))) = (asked.vector, &summary.vector)
        && space == own
    {
        let score = space.score(question, vector);
        let far = space.metric == Metric::Cosine && asked.closest.is_some_and(|closest| score < closest - WINDOW);
        return (!far).then_some(score);
    }
    let text = super::assistant::normalized_words(&summary.text());
    let held = asked.words.iter().filter(|word| text.contains(word)).count();
    (held > 0 && held * 2 >= asked.words.len()).then_some(held as f32 / asked.words.len() as f32)
}

/// The messages of the lines that hold most words of the question: they are the evidence to read.
fn named(summary: &Summary, words: &[String]) -> Vec<u64> {
    let mut lines: Vec<(usize, &summary::Line)> = summary
        .lines
        .iter()
        .map(|line| {
            let text = super::assistant::normalized_words(&line.text);
            (words.iter().filter(|word| text.contains(word)).count(), line)
        })
        .collect();
    lines.sort_by_key(|(held, _)| std::cmp::Reverse(*held));
    let mut seen = HashSet::new();
    lines.iter().flat_map(|(_, line)| line.messages.iter().copied()).filter(|id| seen.insert(*id)).take(PER_CONVERSATION).collect()
}
