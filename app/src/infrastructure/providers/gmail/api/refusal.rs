//! Why Gmail did not do what it was asked, read from the forms Google documents (docs/provider/gmail.md). Google's own
//! sentence stays out of the errors and of the logs: it can name an address.
use crate::application::AppError;
use serde_json::Value;

/// What has had enough.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Limited {
    Mailbox,
    /// Only what the mailbox sends: it still reads.
    Sending,
    /// Every mailbox of the Google project.
    Project,
}

/// Times are milliseconds since 1970.
#[derive(Clone, Debug, PartialEq)]
pub enum Refusal {
    /// Of Qamille itself: nothing was asked, or the answer was left halfway.
    Own(AppError),
    /// The access token is not good.
    Token,
    Permission,
    /// The Gmail API is off in the Google project of the sign-in.
    Disabled,
    /// The administrator of the domain says no.
    Policy,
    /// Too much.
    Limit { of: Limited, daily: bool, until: Option<i64> },
    /// It may go by itself: a trouble of Google's, or no answer at all.
    Passing { until: Option<i64>, reason: String },
    Missing,
    Other { status: u16, reason: String },
}

/// `header` gives one by its lower-case name.
pub fn read(status: u16, header: impl Fn(&str) -> Option<String>, body: &[u8], now: i64) -> Refusal {
    let body: Value = serde_json::from_slice(body).unwrap_or(Value::Null);
    let error = &body["error"];
    let detail = error["details"].as_array().into_iter().flatten().find(|detail| detail["reason"].is_string());
    let reason = |value: &Value| value.as_str().unwrap_or_default().to_owned();
    let (old, new) = (reason(&error["errors"][0]["reason"]), reason(&detail.unwrap_or(&Value::Null)["reason"]));
    let message = error["message"].as_str().unwrap_or_default();
    let until = header("retry-after").and_then(|value| retry_after(&value, now)).into_iter().chain(retry_in(message)).max();
    let limited = status == 429
        || new == "RATE_LIMIT_EXCEEDED"
        || matches!(old.as_str(), "rateLimitExceeded" | "userRateLimitExceeded" | "dailyLimitExceeded" | "quotaExceeded");
    match status {
        401 => Refusal::Token,
        403 | 429 if limited => {
            // The newer form names the limit. In the older one every documented 429 is of the mailbox, and a 403 says whose it is.
            let quota = detail.and_then(|detail| detail["metadata"]["quota_limit"].as_str()).unwrap_or_default();
            let mailbox = if quota.is_empty() { status == 429 || old == "userRateLimitExceeded" } else { quota.contains("PerUser") };
            let of = match (mailbox, message.contains("(Mail sending)")) {
                (_, true) => Limited::Sending,
                (true, _) => Limited::Mailbox,
                _ => Limited::Project,
            };
            Refusal::Limit { of, daily: old == "dailyLimitExceeded", until }
        }
        403 if old == "domainPolicy" => Refusal::Policy,
        403 if new == "SERVICE_DISABLED" || old == "accessNotConfigured" => Refusal::Disabled,
        403 if new == "ACCESS_TOKEN_SCOPE_INSUFFICIENT" || matches!(old.as_str(), "insufficientPermissions" | "forbidden") => Refusal::Permission,
        404 => Refusal::Missing,
        500..=599 => Refusal::Passing { until, reason: format!("http status: {status}") },
        _ => {
            let known = [new, old, reason(&error["status"])].into_iter().find(|name| !name.is_empty()).unwrap_or_default();
            // A name, and never a sentence.
            Refusal::Other { status, reason: known.chars().filter(|c| c.is_ascii_alphanumeric() || *c == '_').take(40).collect() }
        }
    }
}

/// Seconds, or a date (RFC 9110, 10.2.3).
fn retry_after(value: &str, now: i64) -> Option<i64> {
    let value = value.trim();
    match value.parse::<u32>() {
        Ok(seconds) => Some(now + i64::from(seconds) * 1000),
        Err(_) => chrono::DateTime::parse_from_rfc2822(value).ok().map(|at| at.timestamp_millis()),
    }
}

/// "User-rate limit exceeded.  Retry after 2026-12-27T10:00:00.000Z": Google documents that a time is there, not its form.
fn retry_in(message: &str) -> Option<i64> {
    let (_, after) = message.split_once("Retry after ")?;
    let at = after.split_whitespace().next()?.trim_end_matches(['.', ')', ',']);
    chrono::DateTime::parse_from_rfc3339(at).ok().map(|at| at.timestamp_millis())
}

impl Refusal {
    /// The class of the trouble, for the log.
    pub fn class(&self) -> &'static str {
        match self {
            Self::Own(error) => error.code,
            Self::Token => "token",
            Self::Permission => "permission",
            Self::Disabled => "api_disabled",
            Self::Policy => "domain_policy",
            Self::Limit { of: Limited::Project, .. } => "project_limit",
            Self::Limit { of: Limited::Sending, .. } => "sending_limit",
            Self::Limit { .. } => "mailbox_limit",
            Self::Passing { .. } => "passing",
            Self::Missing => "missing",
            Self::Other { .. } => "refused",
        }
    }
    /// Which one of a batch says what to do next: the heaviest, and of two alike the one that asks to wait longer.
    pub fn weight(&self) -> (u8, Option<i64>) {
        match self {
            Self::Missing => (0, None),
            Self::Passing { until, .. } => (1, *until),
            Self::Limit { of, daily, until } => (2 + u8::from(*of == Limited::Project) + 2 * u8::from(*daily), *until),
            Self::Token => (6, None),
            _ => (7, None),
        }
    }
    pub fn error(&self, now: i64) -> AppError {
        match self {
            Self::Own(error) => error.clone(),
            Self::Token => AppError::new("sign_in_expired", crate::infrastructure::oauth::SIGN_IN_EXPIRED),
            Self::Permission => AppError::new("gmail_permission_missing", "Google did not give Qamille this permission on Gmail. Sign in with Google again and tick the Gmail box on the permissions page."),
            Self::Disabled => AppError::new("gmail_api_disabled", "Gmail API is off in the Google project of this sign-in. Enable it in the Google Cloud console and try again in a few minutes."),
            Self::Policy => AppError::new("gmail_domain_policy", "The administrator of this Google domain does not allow other apps on Gmail. Ask them to allow Qamille."),
            Self::Limit { of, until, .. } => paused(*of, until.unwrap_or(now) - now),
            Self::Passing { reason, .. } => AppError::external(reason.clone()),
            Self::Missing => AppError::new("not_found", "Gmail no longer has this item"),
            Self::Other { status, reason } => AppError::external(if reason.is_empty() { format!("http status: {status}") } else { format!("http status: {status} ({reason})") }),
        }
    }
}

/// Gmail, or its minute, asks to wait `wait` ms: longer than this request can.
pub fn paused(of: Limited, wait: i64) -> AppError {
    let what = match of {
        Limited::Mailbox => "the requests for this mailbox",
        Limited::Sending => "what this mailbox can send",
        Limited::Project => "the requests for every mailbox of this Google project",
    };
    let minutes = (wait.max(0) + 59_999) / 60_000;
    AppError::new("gmail_api_paused", format!("{LIMITS}{what}. Qamille can ask again in {} min.", minutes.max(1)))
}
const LIMITS: &str = "Gmail limits ";
/// Whether `text` is one of [`paused`]: the queue keeps only the words of an error.
pub fn asks_to_wait(text: &str) -> bool {
    text.starts_with(LIMITS)
}
