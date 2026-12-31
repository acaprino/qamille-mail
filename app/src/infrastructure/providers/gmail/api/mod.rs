//! The one client of the Gmail API: sign-in, permissions, quotas, bandwidth and what to do after a refusal are here, and
//! nowhere else. A read is repeated, within limits; a write is asked once, because an answer that is lost does not say
//! that nothing happened. No error and no log line of this module names an address, a token or what was asked for.
//! The figures, the shapes and their sources are in docs/provider/gmail.md.
mod batch;
mod content;
mod gateway;
mod ledger;
mod mailbox;
mod method;
mod refusal;
mod sending;

pub use gateway::ApiGateway;
pub use ledger::Urgency;
pub use method::Method;
pub(crate) use method::covers_mail;
pub(super) use refusal::asks_to_wait;
pub(super) use sending::can_go_later;

use super::gmail_downloads::{Budget, Meter, PAUSED, UNAVAILABLE};
use crate::application::{AppError, AppResult};
use crate::infrastructure::oauth::{self, Access};
use crate::infrastructure::refused_sign_in;
use crate::model::{Account, Store};
use ledger::{Ledger, Payer, Turn};
use refusal::Refusal;
use serde_json::{Value, json};
use std::borrow::Cow;
use std::collections::HashMap;
use std::io::Read;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, PoisonError};
use std::time::Duration;
use ureq::unversioned::resolver::DefaultResolver;
use ureq::unversioned::transport::{ConnectionDetails, Connector, DefaultConnector, Transport};

const HOST: &str = "https://gmail.googleapis.com";
const MAILBOX: &str = "/gmail/v1/users/me";
const BATCH: &str = "/batch";
/// A message of 25 MB is a third larger in base64: this is twice as much.
const LARGEST: u64 = 72 * 1024 * 1024;
/// Google allows 100 parts and advises no more than 50: this is what the pilot begins with.
const LARGEST_BATCH: usize = 25;
/// After so many full batches without a refusal, the next is larger.
const GOOD_BATCHES: u32 = 4;

/// How long a name and a connection can take.
const OPENING: Duration = Duration::from_secs(15);

/// The time of day, and waiting for one: the tests move it.
pub trait Clock: Send + Sync {
    /// Milliseconds since 1970.
    fn now(&self) -> i64;
    /// Returns at `until`, or as soon as `cancelled` says so.
    fn wait(&self, until: i64, cancelled: &dyn Fn() -> bool);
}
struct SystemClock;
impl Clock for SystemClock {
    fn now(&self) -> i64 {
        chrono::Utc::now().timestamp_millis()
    }
    fn wait(&self, until: i64, cancelled: &dyn Fn() -> bool) {
        while !cancelled() {
            let left = until - self.now();
            if left <= 0 {
                break;
            }
            std::thread::sleep(Duration::from_millis(left.min(100) as u64));
        }
    }
}

/// For whom a request is, and how long it can wait.
#[derive(Clone, Copy)]
pub struct Call<'a> {
    pub account: &'a Account,
    urgency: Urgency,
    cancel: Option<&'a AtomicBool>,
    patience: Duration,
    history: bool,
}
impl<'a> Call<'a> {
    /// Somebody is waiting: no single pause may be longer than ten seconds.
    pub fn interactive(account: &'a Account) -> Self {
        Self { account, urgency: Urgency::Interactive, cancel: None, patience: Duration::from_secs(10), history: false }
    }
    /// Work that can wait for the next minute of the quota, and leaves half of it to who opens a message.
    pub fn background(account: &'a Account, cancel: &'a AtomicBool) -> Self {
        Self { account, urgency: Urgency::Background, cancel: Some(cancel), patience: Duration::from_secs(65), history: false }
    }
    /// The same, for who has other work behind it: rather than wait for the quota it ends with `gmail_api_paused`.
    pub fn spare(account: &'a Account) -> Self {
        Self { account, urgency: Urgency::Background, cancel: None, patience: Duration::from_secs(5), history: false }
    }
    /// The same request, that `cancel` stops.
    pub fn unless(self, cancel: &'a AtomicBool) -> Self {
        Self { cancel: Some(cancel), ..self }
    }
    /// The same request, for the mail of the past: it leaves a part of the bytes of a day to the new one.
    pub fn of_history(self, history: bool) -> Self {
        Self { history, ..self }
    }
    /// A person asked for something long: it can wait for the next minute of the quota.
    pub fn long(account: &'a Account) -> Self {
        Self { patience: Duration::from_secs(65), ..Self::interactive(account) }
    }
    /// How many times a read is asked again after a refusal that can pass.
    fn repeats(&self) -> u32 {
        if self.urgency == Urgency::Interactive { 2 } else { 4 }
    }
    fn cancelled(&self) -> bool {
        self.cancel.is_some_and(|cancel| cancel.load(Ordering::Relaxed))
    }
    fn go_on(&self) -> AppResult<()> {
        if self.cancelled() { Err(AppError::new("cancelled", "Operazione annullata.")) } else { Ok(()) }
    }
}

/// Whether two addresses open one mailbox: Google writes some of its own with either of two domains.
fn same_mailbox(left: &str, right: &str) -> bool {
    let whole = |address: &str| {
        let address = address.trim().to_lowercase();
        address.strip_suffix("@googlemail.com").map(|name| format!("{name}@gmail.com")).unwrap_or(address)
    };
    whole(left) == whole(right)
}

struct Request<'a> {
    method: Method,
    verb: &'static str,
    path: &'a str,
    /// Its type and its bytes.
    body: Option<(Cow<'static, str>, Vec<u8>)>,
    /// A read can be asked again, and its answer is of no use once the sign-in has changed.
    read: bool,
    /// What it costs, all its parts together.
    units: u32,
}

struct Answer {
    kind: String,
    body: Vec<u8>,
}
impl Answer {
    fn json(&self) -> AppResult<Value> {
        if self.body.is_empty() {
            return Ok(Value::Null);
        }
        serde_json::from_slice(&self.body).map_err(|_| AppError::external("Gmail sent an answer that cannot be read"))
    }
}

/// How a read goes on: which token was refused, and how many times it has waited.
#[derive(Default)]
struct Progress {
    rejected: Option<Access>,
    repeats: u32,
}

/// The size of the next batch of a mailbox, and how many went well since it last changed. Whoever holds it has the
/// one batch of that mailbox that may be on its way.
struct Batch {
    size: usize,
    good: u32,
}
impl Batch {
    fn went(&mut self, asked: usize, refusal: Option<&Refusal>) {
        match refusal {
            Some(Refusal::Limit { .. }) => *self = Self { size: (self.size / 2).max(1), good: 0 },
            // A batch that was not full says nothing of a larger one.
            None if asked == self.size => {
                self.good += 1;
                if self.good == GOOD_BATCHES {
                    *self = Self { size: (self.size + self.size.div_ceil(4)).min(LARGEST_BATCH), good: 0 };
                }
            }
            _ => {}
        }
    }
}

pub struct GmailApi {
    agent: ureq::Agent,
    clock: Arc<dyn Clock>,
    /// The data folder when it is not Qamille's own.
    root: Option<PathBuf>,
    batches: Mutex<HashMap<String, Arc<Mutex<Batch>>>>,
    shelf: content::Shelf,
}

impl Default for GmailApi {
    fn default() -> Self {
        let config = ureq::Agent::config_builder()
            .tls_config(crate::infrastructure::tls::system())
            .http_status_as_error(false)
            .max_redirects(0)
            .timeout_resolve(Some(OPENING))
            .timeout_connect(Some(OPENING))
            .build();
        Self {
            agent: ureq::Agent::with_parts(config, Opening(DefaultConnector::default()), DefaultResolver::default()),
            clock: Arc::new(SystemClock),
            root: None,
            batches: Mutex::default(),
            shelf: content::Shelf::default(),
        }
    }
}

impl GmailApi {
    /// Whether `account` can live on the Gmail API alone: Google's permissions cover reading, changing and sending, and
    /// the mailbox that answers is the one of the account. IMAP and SMTP are not touched.
    pub fn verify(&self, call: &Call) -> AppResult<()> {
        self.profile(call).map(drop)
    }
    fn profile(&self, call: &Call) -> AppResult<Value> {
        let profile = self.read(call, Method::Profile, "/profile")?;
        if !profile["emailAddress"].as_str().is_some_and(|address| same_mailbox(address, &call.account.email)) {
            return Err(AppError::new("gmail_account_mismatch", "Google opened a different mailbox from this account. Sign in again with the address of this account."));
        }
        Ok(profile)
    }

    /// Counts and pauses in `root`, with the time of `clock`.
    #[cfg(feature = "test-support")]
    pub fn for_test(root: &std::path::Path, clock: Arc<dyn Clock>) -> Self {
        Self { clock, root: Some(root.to_owned()), ..Self::default() }
    }

    /// Whether the permissions given include IMAP, which only the widest one opens.
    pub(super) fn opens_imap(&self, call: &Call) -> AppResult<bool> {
        Ok(method::covers_imap(self.access(call, Method::Profile, None)?.scope()))
    }

    /// Whether the sign-in gives a token, and its permissions cover `method`. Nothing is asked of Gmail.
    pub fn ready(&self, call: &Call, method: Method) -> AppResult<()> {
        self.access(call, method, None).map(drop)
    }

    /// `path` follows `/gmail/v1/users/me`, and holds only identifiers already checked.
    pub fn read(&self, call: &Call, method: Method, path: &str) -> AppResult<Value> {
        self.answer(call, method, path)?.json()
    }
    fn answer(&self, call: &Call, method: Method, path: &str) -> AppResult<Answer> {
        let request = Request { method, verb: "GET", path, body: None, read: true, units: method.units() };
        let mut progress = Progress::default();
        loop {
            let access = self.access(call, method, progress.rejected.as_ref())?;
            // Even metadata alone opens getProfile. Check the actual grant again after a 401.
            if method == Method::Profile && !method::covers_mail(access.scope()) {
                return Err(Refusal::Permission.error(0));
            }
            self.pay(call, &[method])?;
            match self.ask(call, &access, &request) {
                Ok(answer) => return Ok(answer),
                Err(refusal) => self.after(call, &mut progress, access, &refusal)?,
            }
        }
    }

    /// Waits for the turn of these requests, and spends their units. A write that has to follow another at once is
    /// paid with it.
    pub fn pay(&self, call: &Call, methods: &[Method]) -> AppResult<()> {
        self.turn(call, methods.iter().map(|method| method.units()).sum(), methods.iter().any(|method| method.sends()))
    }

    fn turn(&self, call: &Call, units: u32, sends: bool) -> AppResult<()> {
        let payer = Payer::of(call.account);
        loop {
            call.go_on()?;
            match self.ledger().take(&payer, units, sends, call.urgency, || self.clock.now()) {
                Ok(Turn::Now) => return Ok(()),
                Ok(Turn::Wait { until, of }) => self.wait(call, until, || refusal::paused(of, until - self.clock.now()))?,
                // Without its count, only what a person asked for goes on.
                Err(_) if call.urgency == Urgency::Interactive => {
                    eprintln!("Gmail API: the count of the requests is unavailable");
                    return Ok(());
                }
                Err(_) => return Err(AppError::new("gmail_api_paused", UNAVAILABLE)),
            }
        }
    }

    pub fn write(&self, call: &Call, method: Method, verb: &'static str, path: &str, body: Option<&Value>) -> AppResult<Value> {
        self.pay(call, &[method])?;
        self.write_paid(call, method, verb, path, body)
    }

    /// [`Self::write`] after [`Self::pay`].
    pub fn write_paid(&self, call: &Call, method: Method, verb: &'static str, path: &str, body: Option<&Value>) -> AppResult<Value> {
        let access = self.access(call, method, None)?;
        let body = body.map(|value| ("application/json".into(), value.to_string().into_bytes()));
        self.ask(call, &access, &Request { method, verb, path, body, read: false, units: method.units() })
            .map_err(|refusal| match refusal {
                // It was not done, and the next request will have a new token.
                Refusal::Token => {
                    oauth::forget_access_token(&call.account.email);
                    AppError::external("http status: 401")
                }
                refusal => refusal.error(self.clock.now()),
            })?
            .json()
    }

    /// `names` of the headers of many messages, with their labels and dates: `each` has them one by one as they come, by
    /// their place in `ids`, and `None` for one Gmail no longer has. They travel in batches that shrink when Google
    /// refuses and grow back slowly, one at a time. What `each` had before an error is good.
    pub fn headers(&self, call: &Call, ids: &[String], names: &[&str], each: &mut dyn FnMut(usize, Option<Value>)) -> AppResult<()> {
        if !ids.iter().all(|id| !id.is_empty() && id.bytes().all(|b| b.is_ascii_hexdigit())) {
            return Err(AppError::validation("Invalid Gmail message identifier"));
        }
        let names: String = names.iter().map(|name| format!("&metadataHeaders={name}")).collect();
        let flight = {
            let mut batches = self.batches.lock().unwrap_or_else(PoisonError::into_inner);
            let start = || Arc::new(Mutex::new(Batch { size: LARGEST_BATCH, good: 0 }));
            batches.entry(Payer::of(call.account).mailbox().to_owned()).or_insert_with(start).clone()
        };
        let flight = || flight.lock().unwrap_or_else(PoisonError::into_inner);
        let mut waiting: Vec<usize> = (0..ids.len()).collect();
        let mut progress = Progress::default();
        while !waiting.is_empty() {
            let access = self.access(call, Method::Headers, progress.rejected.as_ref())?;
            let size = flight().size.min(waiting.len());
            let units = Method::Headers.units() * size as u32;
            self.turn(call, units, false)?;
            let paths: Vec<String> = waiting[..size].iter().map(|&index| format!("{MAILBOX}/messages/{}?format=metadata{names}", ids[index])).collect();
            let request = Request { method: Method::Headers, verb: "POST", path: BATCH, body: Some((batch::CONTENT_TYPE.into(), batch::encode(&paths))), read: true, units };
            let mut batch = flight();
            let refusal = match self.ask(call, &access, &request) {
                Ok(answer) => {
                    let (found, refusal) = self.parts(call, &answer, size)?;
                    // A successful neighbour does not give a refused part another renewal or retry.
                    if refusal.is_none() {
                        progress = Progress::default();
                    }
                    let came: Vec<usize> = found.iter().map(|(at, _)| waiting[*at]).collect();
                    for (at, message) in found {
                        each(waiting[at], message);
                    }
                    waiting.retain(|index| !came.contains(index));
                    refusal
                }
                Err(refusal) => Some(refusal),
            };
            batch.went(size, refusal.as_ref());
            drop(batch);
            if let Some(refusal) = refusal {
                self.after(call, &mut progress, access, &refusal)?;
            }
        }
        Ok(())
    }

    /// What came of the `asked` parts of a batch, by their place in it. What is left to do is said by the heaviest
    /// refusal; a part that did not come back is asked again too.
    fn parts(&self, call: &Call, answer: &Answer, asked: usize) -> AppResult<(Vec<(usize, Option<Value>)>, Option<Refusal>)> {
        let parts = batch::decode(&answer.kind, &answer.body).ok_or_else(|| AppError::external("Gmail sent an answer that cannot be read"))?;
        let mut found: Vec<(usize, Option<Value>)> = Vec::new();
        let mut refusal: Option<Refusal> = None;
        for part in parts {
            if part.index >= asked || found.iter().any(|(at, _)| *at == part.index) {
                continue;
            }
            if part.status == 200 {
                // One cut short does not read as JSON, and is asked again.
                found.extend(serde_json::from_slice(&part.body).ok().map(|message| (part.index, Some(message))));
                continue;
            }
            match refusal::read(part.status, |name| part.header(name), &part.body, self.clock.now()) {
                Refusal::Missing => found.push((part.index, None)),
                one => {
                    // A project pause can end before a mailbox pause in the same batch.
                    let one = self.held(call, one);
                    if refusal.as_ref().is_none_or(|heaviest| heaviest.weight() < one.weight()) {
                        refusal = Some(one);
                    }
                }
            }
        }
        let left_out = (found.len() < asked).then(|| Refusal::Passing { until: None, reason: "Gmail left out part of its answer".into() });
        Ok((found, refusal.or(left_out)))
    }

    /// The token, renewed once when `rejected`, after checking that the permissions Google gave cover `method`.
    fn access(&self, call: &Call, method: Method, rejected: Option<&Access>) -> AppResult<Access> {
        call.go_on()?;
        if call.account.oauth_client_id.is_empty() {
            return Err(AppError::new("sign_in_required", "Reconnect using Google OAuth to synchronize cloud drafts"));
        }
        // Before the move, drafts, labels and aliases share the OAuth refusal, but IMAP alone can be disabled.
        let legacy = !call.account.by_identity() && method != Method::Profile;
        if legacy && refused_sign_in::held(call.account).as_deref() == Some(oauth::SIGN_IN_EXPIRED) {
            return Err(Refusal::Token.error(0));
        }
        let access = oauth::access(call.account, rejected).map_err(|message| {
            if legacy && message == oauth::SIGN_IN_EXPIRED {
                refused_sign_in::record(call.account, message.clone());
            }
            oauth::provider_error(message)
        })?;
        if method.allowed_by(access.scope()) { Ok(access) } else { Err(Refusal::Permission.error(0)) }
    }

    /// One request, already paid. A pause that Google asks for is written down before anything else can go out.
    fn ask(&self, call: &Call, access: &Access, request: &Request) -> Result<Answer, Refusal> {
        let started = std::time::Instant::now();
        let answer = self.send(call, access, request);
        let ended = answer.as_ref().map_or_else(Refusal::class, |_| "done");
        self.ledger().note(&Payer::of(call.account), request.method.name(), ended, request.units, started.elapsed().as_millis() as i64, self.clock.now());
        if request.read && !access.is_current(&call.account.email) {
            return Err(Refusal::Own(Refusal::Token.error(0)));
        }
        answer.map_err(|refusal| {
            eprintln!("Gmail API {}: {} after {} ms", request.method.name(), refusal.class(), started.elapsed().as_millis());
            self.held(call, refusal)
        })
    }

    /// Keep a 503 with Retry-After distinct from a quota refusal: a write may already have succeeded.
    fn held(&self, call: &Call, mut refusal: Refusal) -> Refusal {
        let (of, daily, until) = match &mut refusal {
            Refusal::Limit { of, daily, until } => (*of, *daily, until),
            Refusal::Passing { until, .. } if until.is_some() => (refusal::Limited::Mailbox, false, until),
            _ => return refusal,
        };
        let now = self.clock.now();
        let end = self.ledger().pause(&Payer::of(call.account), of, daily, *until, now).unwrap_or_else(|_| {
            eprintln!("Gmail API: a pause could not be saved");
            until.unwrap_or(now + ledger::backoff(1))
        });
        *until = Some(end);
        refusal
    }

    fn send(&self, call: &Call, access: &Access, request: &Request) -> Result<Answer, Refusal> {
        let paused = |text: String| Refusal::Own(AppError::new("gmail_api_paused", text));
        let unasked = |_| Refusal::Own(AppError::external("Invalid Gmail request"));
        let budget = Budget::for_api(self.file(), &call.account.email, call.history);
        let background = call.urgency == Urgency::Background;
        if background {
            budget.reserve(1).map_err(paused)?;
        }
        let place = if request.path == BATCH || request.path.starts_with(sending::UPLOAD) { "" } else { MAILBOX };
        let builder = ureq::http::Request::builder()
            .method(request.verb)
            .uri(oauth::google(&format!("{HOST}{place}{}", request.path)))
            .header("Authorization", format!("Bearer {}", access.token()));
        let time = Some(request.method.time());
        let response = match &request.body {
            Some((kind, bytes)) => {
                let sends = request.method.sends();
                let request = builder.header("Content-Type", kind.as_ref()).body(bytes.as_slice()).map_err(unasked)?;
                let request = self.agent.configure_request(request).timeout_global(time);
                // On a connection that Google has just closed nobody could tell whether the message left.
                let request = if sends { request.max_idle_age(Duration::ZERO) } else { request };
                self.agent.run(request.build())
            }
            None => {
                let request = builder.body(()).map_err(unasked)?;
                self.agent.run(self.agent.configure_request(request).timeout_global(time).build())
            }
        };
        let response = response.map_err(|error| unanswered(&error))?;
        let (head, body) = response.into_parts();
        let head_bytes: usize = head.headers.iter().map(|(name, value)| name.as_str().len() + value.len() + 4).sum();
        let mut body = body.into_with_config().limit(LARGEST).reader();
        let mut bytes = Vec::new();
        // What has arrived is counted also when the rest does not come.
        let read = if background {
            budget.spend(head_bytes as u64).map_err(paused)?;
            Meter::new(body, budget).read_to_end(&mut bytes)
        } else {
            let read = body.read_to_end(&mut bytes);
            budget.record((head_bytes + bytes.len()) as u64);
            read
        };
        read.map_err(|error| match error.to_string() {
            text if text == PAUSED || text == UNAVAILABLE => paused(text),
            _ => unanswered(&ureq::Error::from(error)),
        })?;
        let header = |name: &str| head.headers.get(name).and_then(|value| value.to_str().ok()).map(str::to_owned);
        if head.status.is_success() {
            Ok(Answer { kind: header("content-type").unwrap_or_default(), body: bytes })
        } else {
            Err(refusal::read(head.status.as_u16(), header, &bytes, self.clock.now()))
        }
    }

    /// What a read does after a refusal: a new token once, a wait a few times, or the end.
    fn after(&self, call: &Call, progress: &mut Progress, access: Access, refusal: &Refusal) -> AppResult<()> {
        let over = || refusal.error(self.clock.now());
        match refusal {
            Refusal::Token if progress.rejected.is_none() => {
                progress.rejected = Some(access);
                return Ok(());
            }
            // Google refuses a token it has just given: this sign-in is over, for whoever is still waiting too.
            Refusal::Token => {
                oauth::forget_access(&call.account.email);
                if !call.account.by_identity() {
                    refused_sign_in::record(call.account, oauth::SIGN_IN_EXPIRED.into());
                }
                return Err(over());
            }
            Refusal::Limit { .. } | Refusal::Passing { .. } if progress.repeats < call.repeats() => progress.repeats += 1,
            _ => return Err(over()),
        }
        match refusal {
            Refusal::Passing { until, .. } => {
                let now = self.clock.now();
                self.wait(call, until.unwrap_or(now).max(now + ledger::backoff(progress.repeats)), over)
            }
            // The pause is in the ledger: whoever pays next waits for it.
            _ => Ok(()),
        }
    }

    fn wait(&self, call: &Call, until: i64, too_long: impl FnOnce() -> AppError) -> AppResult<()> {
        if until - self.clock.now() > call.patience.as_millis() as i64 {
            return Err(too_long());
        }
        self.clock.wait(until, &|| call.cancelled());
        call.go_on()
    }

    /// How this mailbox goes: what it asked of Google and how it ended, the bytes, the pauses, and how much of it is
    /// here. Numbers only, for the owner of the mailbox (`--provider-report`).
    pub(super) fn report(&self, account: &Account) -> AppResult<Value> {
        let (payer, now) = (Payer::of(account), self.clock.now());
        let (asked, pauses) = self.ledger().report(&payer, now).map_err(|_| AppError::storage("The count of the requests is unavailable"))?;
        let remote = &account.remote;
        Ok(json!({
            "transport": account.transport(),
            "asked": asked,
            "pauses": pauses,
            "bytes_of_a_day": Budget::for_api(self.file(), &account.email, false).used().map_err(|_| AppError::storage("The count of the bytes is unavailable"))?,
            "generation": remote.generation,
            "looked_at": remote.looked_at,
            "waiting": remote.waiting.len(),
            "inventory": {"read": remote.inventory.done, "complete": remote.inventory.complete, "unverified": remote.inventory.unverified},
        }))
    }

    fn file(&self) -> PathBuf {
        self.root.clone().unwrap_or_else(Store::data_dir).join("gmail-api.sqlite3")
    }
    fn ledger(&self) -> Ledger {
        Ledger(self.file())
    }
}

/// The words of the network error, without the address it was for.
fn unanswered(error: &ureq::Error) -> Refusal {
    match error {
        ureq::Error::BadUri(_) => Refusal::Own(AppError::external("Invalid Gmail request")),
        ureq::Error::BodyExceedsLimit(_) => Refusal::Own(AppError::external("Gmail sent an answer that is too large")),
        ureq::Error::Other(opening) if opening.is::<NeverOpened>() => Refusal::Passing { until: None, reason: format!("{NEVER_OPENED}{opening}") },
        error if never_opened(error) => Refusal::Passing { until: None, reason: format!("{NEVER_OPENED}{error}") },
        error => Refusal::Passing { until: None, reason: error.to_string() },
    }
}

/// How the text of a request that never left begins: `connectivity` knows it, and the queue asks again.
const NEVER_OPENED: &str = "connection error: ";
/// Whether the error alone says that there was no connection yet: the name is looked for before `Opening` begins.
/// Google has seen nothing. What can also happen later is not here.
fn never_opened(error: &ureq::Error) -> bool {
    match error {
        ureq::Error::HostNotFound | ureq::Error::ConnectionFailed => true,
        ureq::Error::Timeout(of) => matches!(of, ureq::Timeout::Resolve | ureq::Timeout::Connect),
        // The names Windows and Linux do not find.
        ureq::Error::Io(error) => {
            error.kind() == std::io::ErrorKind::ConnectionRefused
                || error.raw_os_error().is_some_and(|code| cfg!(windows) && (11001..=11004).contains(&code))
                || error.to_string().starts_with("failed to lookup address")
        }
        _ => false,
    }
}

/// The connector of ureq, which marks what goes wrong before the connection is open (TCP, proxy and TLS). The request is
/// written only after that: Google has seen nothing, whatever code a firewall or a VPN gives the refusal.
#[derive(Debug)]
struct Opening(DefaultConnector);
impl Connector for Opening {
    type Out = Box<dyn Transport>;
    fn connect(&self, details: &ConnectionDetails, chained: Option<()>) -> Result<Option<Self::Out>, ureq::Error> {
        self.0.connect(details, chained).map_err(never_open)
    }
}
#[derive(Debug)]
struct NeverOpened(ureq::Error);
impl std::fmt::Display for NeverOpened {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "{}", self.0)
    }
}
impl std::error::Error for NeverOpened {}
fn never_open(error: ureq::Error) -> ureq::Error {
    ureq::Error::Other(Box::new(NeverOpened(error)))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::application::connectivity::is_retryable_connect_error;
    use std::io::{Error, ErrorKind};

    #[test]
    fn the_two_domains_of_google_are_one_mailbox() {
        for (left, right) in [("Alba@gmail.com", " alba@googlemail.com"), ("alba@googlemail.com", "alba@GMAIL.com"), ("alba@example.invalid", "alba@example.invalid")] {
            assert!(same_mailbox(left, right), "{left} {right}");
        }
        for (left, right) in [("alba@gmail.com", "bruno@googlemail.com"), ("alba@example.invalid", "alba@gmail.com"), ("alba@notgooglemail.com", "alba@gmail.com")] {
            assert!(!same_mailbox(left, right), "{left} {right}");
        }
    }

    #[test]
    fn only_a_request_that_never_left_is_said_to_be_so() {
        let text = |error: ureq::Error| unanswered(&error).error(0).message;
        let unknown = Error::other("failed to lookup address information: Temporary failure in name resolution");
        for error in [ureq::Error::HostNotFound, ureq::Error::ConnectionFailed, ureq::Error::Timeout(ureq::Timeout::Connect), Error::from(ErrorKind::ConnectionRefused).into(), unknown.into()] {
            let text = text(error);
            assert!(is_retryable_connect_error(&text), "{text}");
        }
        for error in [ureq::Error::Timeout(ureq::Timeout::Global), Error::from(ErrorKind::ConnectionReset).into(), Error::from(ErrorKind::UnexpectedEof).into()] {
            let text = text(error);
            assert!(!is_retryable_connect_error(&text), "{text}");
        }
        // Refused by a firewall, no address, no route to the network or to the host, cut in the handshake: the phase
        // decides, because the same codes can come after the message was written.
        for code in [10013, 10049, 10051, 10065, 10054] {
            let refused = || ureq::Error::from(Error::from_raw_os_error(code));
            let (opening, later) = (text(never_open(refused())), text(refused()));
            assert!(is_retryable_connect_error(&opening), "{opening}");
            assert!(!later.starts_with(NEVER_OPENED), "{later}");
        }
    }
}
