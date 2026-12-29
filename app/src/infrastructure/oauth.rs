//! Google sign-in with OAuth 2.0 for desktop apps: the browser opens Google's page, Google returns
//! to a one-time local address, and the code is exchanged using PKCE. Qamille never sees the
//! Google password. Only the refresh token is stored, in the portable credential vault.

use crate::application::{
    AppError, AppResult,
    ports::{GoogleGrant, SecretStore, account_key},
};
use crate::model::Account;
use crate::secret;
use super::refused_sign_in;
use serde_json::Value;
use sha2::{Digest, Sha256};
use std::collections::HashMap;
use std::net::TcpListener;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, LazyLock, Mutex, MutexGuard, PoisonError};
use std::time::{Duration, Instant};

pub const AUTH_URL: &str = "https://accounts.google.com/o/oauth2/v2/auth";
pub const TOKEN_URL: &str = "https://oauth2.googleapis.com/token";
pub const USERINFO_URL: &str = "https://www.googleapis.com/oauth2/v3/userinfo";
/// The scopes each service needs. Google's page asks for all of them at once (`every_scope`), whichever service
/// the sign-in starts from; a service checks only its own.
pub const SCOPE: &str = "https://www.googleapis.com/auth/gmail.modify https://www.googleapis.com/auth/userinfo.email";
pub(super) const IMAP_SCOPE: &str = "https://mail.google.com/ https://www.googleapis.com/auth/userinfo.email";
pub const CALENDAR_SCOPE: &str = "https://www.googleapis.com/auth/userinfo.email https://www.googleapis.com/auth/calendar.calendarlist.readonly https://www.googleapis.com/auth/calendar.events https://www.googleapis.com/auth/calendar.freebusy";
pub const CONTACTS_SCOPE: &str = "https://www.googleapis.com/auth/userinfo.email https://www.googleapis.com/auth/contacts https://www.googleapis.com/auth/contacts.other.readonly";
pub const CONSOLE_URL: &str = "https://console.cloud.google.com/apis/credentials";
pub const CLIENT_SECRET_KEY: &str = "google-client-secret";
const WAIT_SECS: u64 = 300; // estimated
const REFRESH_MARGIN_SECS: u64 = 60; // estimated

/// The Google of the tests, when it takes the place of the real one in this process.
#[cfg(feature = "test-support")]
static TEST_GOOGLE: std::sync::OnceLock<String> = std::sync::OnceLock::new();

/// Every renewal and every Gmail API request of this process goes to `base` (`http://127.0.0.1:<port>`).
#[cfg(feature = "test-support")]
pub fn use_test_google(base: &str) {
    let _ = TEST_GOOGLE.set(base.trim_end_matches('/').to_owned());
}

/// An address of Google's, or the same path on the tests' one.
pub(super) fn google(url: &str) -> String {
    #[cfg(feature = "test-support")]
    if let Some(base) = TEST_GOOGLE.get() {
        return format!("{base}/{}", url.splitn(4, '/').nth(3).unwrap_or_default());
    }
    url.to_owned()
}

#[derive(Clone, Default, PartialEq)]
pub struct Tokens {
    pub access: String,
    pub refresh: String,
    pub expires_in: u64,
    /// The permissions Google really granted, which can be fewer than were asked for.
    pub scope: String,
}

/// The tokens are secrets: `Debug` shows only that they exist.
impl std::fmt::Debug for Tokens {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("Tokens")
            .field("access", &"<hidden>")
            .field("refresh", &"<hidden>")
            .field("expires_in", &self.expires_in)
            .field("scope", &self.scope)
            .finish()
    }
}

/// Google lets people untick single permissions, so a finished sign-in may hold less than was asked for.
/// A reply that lists nothing cannot be judged. The address permission is skipped because Google
/// may spell it `email`.
fn check_granted(requested: &str, granted: &str) -> Result<(), String> {
    if granted.trim().is_empty() {
        return Ok(());
    }
    let norm = |s: &str| s.trim_end_matches('/').to_string();
    let have: Vec<String> = granted.split_whitespace().map(norm).collect();
    let missing: Vec<&str> = requested
        .split_whitespace()
        .filter(|s| !s.ends_with("userinfo.email"))
        .filter(|s| !s.ends_with("/gmail.modify") || !super::providers::gmail::api::covers_mail(granted))
        .filter(|s| !have.contains(&norm(s)))
        .collect();
    if missing.is_empty() {
        return Ok(());
    }
    Err(if missing.iter().any(|s| s.ends_with("/gmail.modify") || s.starts_with("https://mail.google.com")) {
        "You didn't give Qamille access to Gmail. Try again and tick the Gmail box on Google's permissions page.".to_string()
    } else {
        "Google didn't grant every permission Qamille asked for. Try again and tick all the boxes on Google's permissions page.".to_string()
    })
}

fn every_scope(needed: &str) -> String {
    let mail = if needed == IMAP_SCOPE { IMAP_SCOPE } else { SCOPE };
    let mut scopes: Vec<&str> = Vec::new();
    for scope in [mail, CALENDAR_SCOPE, CONTACTS_SCOPE].into_iter().flat_map(str::split_whitespace) {
        if !scopes.contains(&scope) {
            scopes.push(scope);
        }
    }
    scopes.join(" ")
}

/// Whether Google says these permissions cover `needed`; a reply that lists none does not say it.
pub fn covers(granted: &str, needed: &str) -> bool {
    !granted.trim().is_empty() && check_granted(needed, granted).is_ok()
}

/// What a sign-in opened. An answer without a list means that everything asked for was granted (RFC 6749, 5.1).
fn grant(email: String, tokens: Tokens) -> GoogleGrant {
    let opens = |needed| check_granted(needed, &tokens.scope).is_ok();
    GoogleGrant { mail: opens(SCOPE), calendar: opens(CALENDAR_SCOPE), contacts: opens(CONTACTS_SCOPE), email, token: tokens.refresh }
}

fn base64url(bytes: &[u8]) -> String {
    const T: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
    let mut out = String::new();
    for c in bytes.chunks(3) {
        let n = (c[0] as u32) << 16 | (*c.get(1).unwrap_or(&0) as u32) << 8 | *c.get(2).unwrap_or(&0) as u32;
        out.push(T[(n >> 18) as usize & 63] as char);
        out.push(T[(n >> 12) as usize & 63] as char);
        if c.len() > 1 {
            out.push(T[(n >> 6) as usize & 63] as char);
        }
        if c.len() > 2 {
            out.push(T[n as usize & 63] as char);
        }
    }
    out
}

pub fn pkce_challenge(verifier: &str) -> String {
    base64url(&Sha256::digest(verifier.as_bytes()))
}

fn random_text() -> Result<String, String> {
    let mut b = [0u8; 32];
    getrandom::fill(&mut b).map_err(|e| e.to_string())?;
    Ok(base64url(&b))
}

pub(super) fn encode(s: &str) -> String {
    s.bytes()
        .map(|b| match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => (b as char).to_string(),
            _ => format!("%{b:02X}"),
        })
        .collect()
}

fn decode(s: &str) -> String {
    let b = s.as_bytes();
    let mut out = Vec::with_capacity(b.len());
    let mut i = 0;
    while i < b.len() {
        let hex = (b[i] == b'%').then(|| s.get(i + 1..i + 3).and_then(|h| u8::from_str_radix(h, 16).ok())).flatten();
        match (hex, b[i]) {
            (Some(v), _) => {
                out.push(v);
                i += 3;
            }
            (None, b'+') => {
                out.push(b' ');
                i += 1;
            }
            (None, c) => {
                out.push(c);
                i += 1;
            }
        }
    }
    String::from_utf8_lossy(&out).to_string()
}

/// `login_hint` makes Google's page start on that account instead of the browser's current one. Without it the person
/// chooses: asked only for the consent, Google goes on with the account that is already open.
pub fn auth_url(client_id: &str, redirect: &str, state: &str, challenge: &str, login_hint: &str) -> String {
    auth_url_for(client_id, redirect, state, challenge, login_hint, SCOPE)
}

fn auth_url_for(client_id: &str, redirect: &str, state: &str, challenge: &str, login_hint: &str, needed: &str) -> String {
    let prompt = match login_hint.trim() {
        "" => "select_account%20consent".to_string(),
        hint => format!("consent&login_hint={}", encode(hint)),
    };
    format!(
        "{AUTH_URL}?response_type=code&client_id={}&redirect_uri={}&scope={}&state={}&code_challenge={}&code_challenge_method=S256&access_type=offline&prompt={prompt}",
        encode(client_id),
        encode(redirect),
        encode(&every_scope(needed)),
        encode(state),
        encode(challenge)
    )
}

/// The query of a request line, as name/value pairs.
fn redirect_params(request_line: &str) -> Result<HashMap<String, String>, String> {
    let target = request_line.split_whitespace().nth(1).ok_or("Google's reply couldn't be read.")?;
    let query = target.split_once('?').map(|x| x.1).unwrap_or("");
    Ok(query.split('&').filter_map(|p| p.split_once('=')).map(|(k, v)| (k.to_string(), decode(v))).collect())
}

/// Reads Google's return request line. Answers with the code, or says why there is none.
pub fn parse_redirect(request_line: &str, state: &str) -> Result<String, String> {
    let params = redirect_params(request_line)?;
    if params.get("state").map(String::as_str) != Some(state) {
        return Err("The reply didn't match this sign-in, so it was ignored. Please try again.".into());
    }
    if let Some(e) = params.get("error") {
        return Err(if e == "access_denied" { "Sign-in was cancelled in the browser, or this address isn't a test user of your Google project.".to_string() } else { format!("Google said: {e}") });
    }
    params.get("code").filter(|c| !c.is_empty()).cloned().ok_or("Google's reply had no sign-in code.".into())
}

fn agent() -> ureq::Agent {
    ureq::Agent::config_builder().timeout_global(Some(Duration::from_secs(30))).tls_config(super::tls::system()).http_status_as_error(false).build().into()
}

/// What Google's refusal of a sign-in says (`invalid_grant`: the refresh token was revoked, or expired,
/// every 7 days for a project in Testing mode). `access_token` returns it as text, which the IMAP and
/// SMTP errors carry on; `provider_error` reads it back as the code `sign_in_expired`.
pub const SIGN_IN_EXPIRED: &str = "Google no longer accepts this sign-in. Please sign in with Google again. With a project in Testing mode this happens every 7 days.";

/// The error of a mail provider call whose failure travels as text: `sign_in_expired` when it carries
/// a refusal of the sign-in (`SIGN_IN_EXPIRED`, or the answer of the mail server after "IMAP login: "),
/// else `external`. The mail sync tells a sign-in to renew from a network error by this code.
pub fn provider_error(message: String) -> AppError {
    if message.contains(SIGN_IN_EXPIRED) || crate::application::connectivity::sign_in_refused(&message) {
        AppError::new("sign_in_expired", message)
    } else {
        AppError::external(message)
    }
}

fn parse_tokens(status: u16, v: &Value) -> Result<Tokens, String> {
    if status >= 400 || v["access_token"].as_str().is_none() {
        let code = v["error"].as_str().unwrap_or("unknown_error");
        let text = v["error_description"].as_str().unwrap_or("");
        return Err(match code {
            "invalid_grant" => SIGN_IN_EXPIRED.to_string(),
            "invalid_client" => "Google couldn't verify this version of Qamille. Contact the app developer.".to_string(),
            _ => format!("Google refused the sign-in: {code} {text}"),
        });
    }
    Ok(Tokens {
        access: v["access_token"].as_str().unwrap_or("").to_string(),
        refresh: v["refresh_token"].as_str().unwrap_or("").to_string(),
        expires_in: v["expires_in"].as_u64().unwrap_or(3600),
        scope: v["scope"].as_str().unwrap_or("").to_string(),
    })
}

fn post_token(url: &str, form: &[(&str, &str)]) -> Result<Tokens, String> {
    let mut resp = agent().post(url).send_form(form.iter().copied()).map_err(|e| format!("Couldn't reach Google: {e}"))?;
    let status = resp.status().as_u16();
    let v: Value = resp.body_mut().read_json().map_err(|e| format!("Google's reply couldn't be read: {e}"))?;
    parse_tokens(status, &v)
}

pub fn exchange_code(url: &str, client_id: &str, client_secret: &str, code: &str, verifier: &str, redirect: &str) -> Result<Tokens, String> {
    post_token(
        url,
        &[("grant_type", "authorization_code"), ("client_id", client_id), ("client_secret", client_secret), ("code", code), ("code_verifier", verifier), ("redirect_uri", redirect)],
    )
}

pub fn refresh(url: &str, client_id: &str, client_secret: &str, refresh_token: &str) -> Result<Tokens, String> {
    post_token(url, &[("grant_type", "refresh_token"), ("client_id", client_id), ("client_secret", client_secret), ("refresh_token", refresh_token)])
}

fn user_email(access: &str) -> Result<String, String> {
    let mut resp = agent().get(USERINFO_URL).header("Authorization", format!("Bearer {access}")).call().map_err(|e| format!("Couldn't reach Google: {e}"))?;
    let v: Value = resp.body_mut().read_json().map_err(|e| e.to_string())?;
    v["email"].as_str().map(String::from).ok_or("Google didn't share the account's address.".into())
}

/// Waits for the browser return carrying this flow's state, with bounded local admission.
fn wait_for_code(listener: &TcpListener, state: &str, stopped: &dyn Fn() -> bool) -> Result<String, String> {
    use super::loopback_callback::{WaitError, page, wait};
    wait(listener, Duration::from_secs(WAIT_SECS), stopped, |line| {
        let params = redirect_params(line).ok()?;
        if params.get("state").map(String::as_str) != Some(state) {
            return None;
        }
        let result = parse_redirect(line, state);
        let text = if result.is_ok() { "You're signed in. You can close this tab and go back to Qamille." } else { "Sign-in didn't finish. Go back to Qamille to see why." };
        Some((result, page(text)))
    }).map_err(|error| match error {
        WaitError::Open(error) | WaitError::Accept(error) => error.to_string(),
        WaitError::Cancelled => "Sign-in stopped.".into(),
        WaitError::Timeout => "No answer from the browser after 5 minutes. Please try again.".into(),
    })?
}

/// The whole sign-in: browser, return, tokens, address. Google asks for every permission Qamille uses; the sign-in
/// fails only without those of `needed`, and the grant says what else it opened.
pub fn sign_in(client_id: &str, client_secret: &str, needed: &str, login_hint: &str) -> Result<GoogleGrant, String> {
    sign_in_opening(client_id, client_secret, needed, login_hint, &|url| open::that_detached(url))
}

/// The permission a service of `account` needs, without a new sign-in when a token already saved here covers it: the
/// one under `key`, or the mail's, which a sign-in for everything or another computer may have left. Otherwise Google
/// asks in the browser. The caller keeps the grant (`GoogleGrant::keep`).
pub fn permission(secrets: &dyn SecretStore, account: &Account, key: &str, needed: &str) -> AppResult<GoogleGrant> {
    let mut grant = permission_from(TOKEN_URL, secrets, account, key, needed, &|client_id, client_secret| sign_in(client_id, client_secret, needed, &account.email))?;
    // A calendar or contacts login with gmail.modify would replace the token that still opens IMAP.
    if account.remote.keep_folders {
        grant.mail = false;
    }
    Ok(grant)
}

/// [`permission`] with Google's address and the browser injected (tests).
fn permission_from(url: &str, secrets: &dyn SecretStore, account: &Account, key: &str, needed: &str, browser: &dyn Fn(&str, &str) -> Result<GoogleGrant, String>) -> AppResult<GoogleGrant> {
    if account.oauth_client_id.is_empty() {
        return Err(AppError::new("sign_in_required", "Use Google OAuth sign-in in Settings first"));
    }
    // A consent whose token could not be saved is not started; credentials of another Windows user count as none,
    // and saving the token sets them aside.
    secrets.check_writable()?;
    let client_id = &account.oauth_client_id;
    let client_secret = super::google_oauth_config::secret_for_client(client_id, &secrets.get_for_sign_in(CLIENT_SECRET_KEY)?);
    for saved in [key, &account_key(&account.email)].into_iter().filter_map(|key| secrets.get(key).ok()).filter(|saved| !saved.is_empty()) {
        if let Ok(tokens) = refresh(url, client_id, &client_secret, &saved)
            && covers(&tokens.scope, needed)
        {
            return Ok(grant(account.email.clone(), Tokens { refresh: saved, ..tokens }));
        }
    }
    let grant = browser(client_id, &client_secret).map_err(AppError::external)?;
    if !grant.email.eq_ignore_ascii_case(&account.email) {
        return Err(AppError::validation("The Google sign-in used a different email; no credentials were changed"));
    }
    Ok(grant)
}

fn with_sign_in_guard<T>(busy: &AtomicBool, action: impl FnOnce() -> Result<T, String>) -> Result<T, String> {
    busy.compare_exchange(false, true, Ordering::AcqRel, Ordering::Acquire)
        .map_err(|_| "Google sign-in is already in progress. Complete it in your browser.".to_string())?;
    struct Release<'a>(&'a AtomicBool);
    impl Drop for Release<'_> {
        fn drop(&mut self) { self.0.store(false, Ordering::Release); }
    }
    let _release = Release(busy);
    action()
}

/// One Google sign-in at a time, and a way for the app to stop it while it waits for the browser.
struct SignInControl {
    active: AtomicBool,
    cancel: AtomicBool,
}
impl SignInControl {
    const fn new() -> Self {
        Self { active: AtomicBool::new(false), cancel: AtomicBool::new(false) }
    }
    /// Runs `action` while holding the single sign-in slot. `action` gets the flag `cancel` raises.
    fn run<T>(&self, action: impl FnOnce(&AtomicBool) -> Result<T, String>) -> Result<T, String> {
        with_sign_in_guard(&self.active, || {
            self.cancel.store(false, Ordering::Release);
            action(&self.cancel)
        })
    }
    /// Stops the sign-in that is running; does nothing when none is, so it can't spoil the next one.
    fn cancel(&self) {
        if self.active.load(Ordering::Acquire) {
            self.cancel.store(true, Ordering::Release);
        }
    }
}
static SIGN_IN: SignInControl = SignInControl::new();

/// Stops the Google sign-in that is waiting for the browser, if there is one.
pub fn cancel_sign_in() {
    SIGN_IN.cancel();
}

/// The Google page of the sign-in that waits for the browser: the person can open it by hand
/// when no browser window appeared.
static SIGN_IN_PAGE: Mutex<Option<String>> = Mutex::new(None);

fn set_sign_in_page(page: Option<String>) {
    *SIGN_IN_PAGE.lock().unwrap_or_else(|poisoned| poisoned.into_inner()) = page;
}

/// The address of the Google page the running sign-in waits on, if one is waiting.
pub fn sign_in_page() -> Option<String> {
    SIGN_IN_PAGE.lock().unwrap_or_else(|poisoned| poisoned.into_inner()).clone()
}

/// [`sign_in`] with the browser launch injected (tests).
fn sign_in_opening(client_id: &str, client_secret: &str, needed: &str, login_hint: &str, open: &dyn Fn(&str) -> std::io::Result<()>) -> Result<GoogleGrant, String> {
    SIGN_IN.run(|cancelled| {
        let result = sign_in_flow(client_id, client_secret, &|| cancelled.load(Ordering::Acquire), needed, login_hint, open);
        set_sign_in_page(None);
        result
    })
}

// A synchronous Google call cannot be interrupted. Discard its result if cancelled during the wait.
fn sign_in_step<T>(stopped: &dyn Fn() -> bool, work: impl FnOnce() -> Result<T, String>) -> Result<T, String> {
    if stopped() { return Err("Sign-in stopped.".into()); }
    let result = work()?;
    if stopped() { return Err("Sign-in stopped.".into()); }
    Ok(result)
}

fn sign_in_flow(client_id: &str, client_secret: &str, stopped: &dyn Fn() -> bool, needed: &str, login_hint: &str, open: &dyn Fn(&str) -> std::io::Result<()>) -> Result<GoogleGrant, String> {
    let listener = TcpListener::bind("127.0.0.1:0").map_err(|e| e.to_string())?;
    let redirect = format!("http://127.0.0.1:{}", listener.local_addr().map_err(|e| e.to_string())?.port());
    let (state, verifier) = (random_text()?, random_text()?);
    let page = auth_url_for(client_id, &redirect, &state, &pkce_challenge(&verifier), login_hint, needed);
    set_sign_in_page(Some(page.clone()));
    // Detached: a launcher that never returns must not hold the sign-in before its wait, where
    // the timeout and "Cancel" work.
    open(&page).map_err(|e| format!("Couldn't open the browser: {e}"))?;
    let code = wait_for_code(&listener, &state, stopped)?;
    let tokens = sign_in_step(stopped, || exchange_code(TOKEN_URL, client_id, client_secret, &code, &verifier, &redirect))?;
    check_granted(needed, &tokens.scope)?;
    if tokens.refresh.is_empty() {
        return Err("Google didn't grant lasting access. Please try again.".into());
    }
    let email = sign_in_step(stopped, || user_email(&tokens.access))?;
    // A new authorization replaces the old one: an access token cached for this address belongs
    // to the previous refresh token.
    forget_access(&email);
    Ok(grant(email, tokens))
}

/// What a renewal gave: the token, the permissions Google lists for it, and the authorization it belongs to.
#[derive(Clone, PartialEq)]
pub struct Access {
    token: String,
    scope: String,
    authorization: u64,
    credential: [u8; 32],
}
impl Access {
    pub(super) fn token(&self) -> &str {
        &self.token
    }
    /// Empty when Google's answer lists none.
    pub(super) fn scope(&self) -> &str {
        &self.scope
    }
    /// False once the authorization it came from was replaced, removed or refused: what Google still answers to this
    /// token is no longer for the mailbox as it is now.
    pub(super) fn is_current(&self, email: &str) -> bool {
        accesses().ended.get(&address(email)).copied().unwrap_or_default() == self.authorization
    }
}
/// The token is a secret: `Debug` shows only that it exists.
impl std::fmt::Debug for Access {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("Access").field("token", &"<hidden>").field("scope", &self.scope).finish()
    }
}

/// When a renewal failed last, and why.
type Failed = Option<(Instant, String)>;

#[derive(Default)]
struct Accesses {
    /// The access tokens by lower-case address, until shortly before they run out.
    kept: HashMap<String, (Access, Instant)>,
    /// How many authorizations have ended, by lower-case address.
    ended: HashMap<String, u64>,
    /// By refresh token, held while one renews: whoever comes meanwhile waits and has the same answer.
    renewing: HashMap<[u8; 32], Arc<Mutex<Failed>>>,
}
static ACCESS_CACHE: LazyLock<Mutex<Accesses>> = LazyLock::new(Default::default);

fn accesses() -> MutexGuard<'static, Accesses> {
    ACCESS_CACHE.lock().unwrap_or_else(PoisonError::into_inner)
}
fn address(email: &str) -> String {
    email.trim().to_lowercase()
}

/// Drops the cached access token of `email`: the provider refused it, and the next one is renewed.
pub fn forget_access_token(email: &str) {
    accesses().kept.remove(&address(email));
}

/// A service was refused this access token: when it is the mail's ([`service_tokens`]), the next one is renewed.
pub fn forget_refused(token: &str) {
    accesses().kept.retain(|_, (access, _)| access.token != token);
}

/// The authorization of an address has ended: its refresh token changed or was revoked, or the account was removed.
/// The access tokens it gave are no longer good, and what is still being answered to them is discarded.
pub fn forget_access(email: &str) {
    let key = address(email);
    let mut accesses = accesses();
    accesses.kept.remove(&key);
    *accesses.ended.entry(key).or_default() += 1;
}

pub const REVOKE_URL: &str = "https://oauth2.googleapis.com/revoke";

/// Asks Google to revoke a token (and every access derived from it). A token Google already does
/// not know counts as revoked. The token is never in the error; no redirect is followed.
pub fn revoke(url: &str, token: &str) -> Result<(), String> {
    const FAILED: &str = "Google did not revoke the access";
    let agent: ureq::Agent = ureq::Agent::config_builder().timeout_global(Some(Duration::from_secs(30))).tls_config(super::tls::system()).max_redirects(0).http_status_as_error(false).build().into();
    let mut response = agent.post(url).send_form([("token", token)]).map_err(|_| FAILED.to_string())?;
    match response.status().as_u16() {
        200 => Ok(()),
        400 => {
            let body: Value = response.body_mut().with_config().limit(1 << 16).read_json().unwrap_or(Value::Null);
            if body["error"] == "invalid_token" { Ok(()) } else { Err(FAILED.into()) }
        }
        _ => Err(FAILED.into()),
    }
}

/// A valid access token for an account, renewed when it is about to run out.
pub fn access_token(a: &Account) -> Result<String, String> {
    access(a, None).map(|access| access.token)
}

/// [`access_token`] with what it opens. `rejected` is a token the provider has just refused: it is renewed once, also
/// when several requests were refused together.
pub(super) fn access(a: &Account, rejected: Option<&Access>) -> Result<Access, String> {
    let key = address(&a.email);
    // A login probe can run beside the worker, before its new credential is committed to the vault.
    let credential: [u8; 32] = Sha256::new().chain_update(&a.oauth_client_id).chain_update([0]).chain_update(&a.password).finalize().into();
    let good = || {
        let accesses = accesses();
        accesses.kept.get(&key)
            .filter(|(access, until)| access.credential == credential && Instant::now() < *until && rejected.is_none_or(|refused| refused.token != access.token))
            .map(|(access, _)| access.clone())
    };
    if let Some(access) = good() {
        return Ok(access);
    }
    if a.password.is_empty() {
        return Err("Please sign in with Google again.".into());
    }
    let asked = Instant::now();
    let turn = accesses().renewing.entry(credential).or_default().clone();
    let mut failed = turn.lock().unwrap_or_else(PoisonError::into_inner);
    if let Some(access) = good() {
        return Ok(access);
    }
    if let Some((_, error)) = failed.as_ref().filter(|(at, _)| *at >= asked) {
        return Err(error.clone());
    }
    let authorization = accesses().ended.get(&key).copied().unwrap_or_default();
    let client_secret = super::google_oauth_config::secret_for_client(&a.oauth_client_id, &secret::get(CLIENT_SECRET_KEY));
    let tokens = refresh(&google(TOKEN_URL), &a.oauth_client_id, &client_secret, &a.password).inspect_err(|error| {
        *failed = Some((Instant::now(), error.clone()));
        // The permission is gone, and with it the answers that are still on their way.
        if error == SIGN_IN_EXPIRED && accesses().ended.get(&key).copied().unwrap_or_default() == authorization {
            forget_access(&key);
        }
    })?;
    let until = Instant::now() + Duration::from_secs(tokens.expires_in.saturating_sub(REFRESH_MARGIN_SECS));
    let access = Access { token: tokens.access, scope: tokens.scope, authorization, credential };
    // A sign-in that ended during the renewal has already emptied this place: nothing of it goes back there.
    if access.is_current(&key) {
        accesses().kept.insert(key, (access.clone(), until));
    }
    Ok(access)
}

/// Access to a Google service of `account` with its `own` refresh token or, when that is missing, refused or opens less,
/// with the mail's (`account.password`): a mailbox that comes from another computer brings only that one, and a new
/// sign-in there renews only that one. `None` when neither gives the permission. Nothing is copied from one to the other.
pub fn service_tokens(account: &Account, client_secret: &str, own: &str, needed: &str) -> Result<Option<Tokens>, String> {
    // Given to the application this account used before: here it is no token at all.
    let foreign = |error: &str| error.contains("unauthorized_client");
    let given = if own.is_empty() {
        Ok(None)
    } else {
        match refresh(&google(TOKEN_URL), &account.oauth_client_id, client_secret, own) {
            Err(error) if foreign(&error) => Ok(None),
            answer => answer.map(Some),
        }
    };
    let settled = match &given {
        Ok(Some(tokens)) => tokens.scope.trim().is_empty() || covers(&tokens.scope, needed),
        Ok(None) => false,
        Err(error) => error != SIGN_IN_EXPIRED,
    };
    if settled || account.password.is_empty() || account.password == own {
        return given;
    }
    // The mail's pause after a refusal holds here too: a dead sign-in is not tried at every reading.
    let mail = match refused_sign_in::held(account) {
        Some(text) if text == SIGN_IN_EXPIRED => Err(text),
        _ => access(account, None).inspect_err(|error| {
            if error == SIGN_IN_EXPIRED {
                refused_sign_in::record(account, error.clone());
            }
        }),
    };
    match mail {
        Ok(mail) if covers(&mail.scope, needed) => {
            let expires_in = accesses().kept.get(&address(&account.email)).map_or(0, |(_, until)| until.saturating_duration_since(Instant::now()).as_secs());
            Ok(Some(Tokens { access: mail.token, refresh: String::new(), expires_in, scope: mail.scope }))
        }
        // Ended, or without an answer: nobody can say that the permission was never given.
        Err(error) if !foreign(&error) && !matches!(given, Ok(Some(_))) => Err(error),
        _ => given,
    }
}

/// What IMAP and SMTP sign-in with OAuth send to Google.
pub fn xoauth2_string(user: &str, token: &str) -> String {
    format!("user={user}\x01auth=Bearer {token}\x01\x01")
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::{Read, Write};

    #[test]
    fn pkce_matches_the_standard_example() {
        // RFC 7636 appendix B.
        assert_eq!(pkce_challenge("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk"), "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM");
    }

    #[test]
    fn sign_in_address_asks_once_for_mail_calendar_and_contacts() {
        let u = auth_url("id.apps", "http://127.0.0.1:5000", "st", "ch", "");
        assert!(u.starts_with("https://accounts.google.com/o/oauth2/v2/auth?"));
        assert!(u.contains("client_id=id.apps"));
        assert!(u.contains("redirect_uri=http%3A%2F%2F127.0.0.1%3A5000"));
        let asked = every_scope(SCOPE);
        for scope in [SCOPE, CALENDAR_SCOPE, CONTACTS_SCOPE].into_iter().flat_map(str::split_whitespace) {
            assert_eq!(asked.split(' ').filter(|one| *one == scope).count(), 1, "{scope}");
        }
        assert!(u.contains(&format!("scope={}&", encode(&asked))));
        assert!(u.contains("access_type=offline"));
        assert!(u.contains("code_challenge=ch&code_challenge_method=S256"));
    }

    #[test]
    fn the_browser_is_told_which_account_to_use() {
        let u = auth_url("id.apps", "http://127.0.0.1:5000", "st", "ch", " ada@example.com ");
        assert!(u.ends_with("&prompt=consent&login_hint=ada%40example.com"), "{u}");
        // Nobody named an account: the person chooses, even when the browser has one open already.
        let u = auth_url("id.apps", "http://127.0.0.1:5000", "st", "ch", "  ");
        assert!(u.ends_with("&prompt=select_account%20consent"), "{u}");
    }

    #[test]
    fn return_address_is_checked() {
        assert_eq!(parse_redirect("GET /?state=abc&code=4%2F0Ax&scope=x HTTP/1.1", "abc").unwrap(), "4/0Ax");
        assert!(parse_redirect("GET /?state=other&code=x HTTP/1.1", "abc").unwrap_err().contains("didn't match"));
        assert!(parse_redirect("GET /?state=abc&error=access_denied HTTP/1.1", "abc").unwrap_err().contains("cancelled"));
    }

    #[test]
    fn the_permissions_google_granted_are_kept() {
        let t = parse_tokens(200, &serde_json::json!({"access_token":"AT","refresh_token":"RT","scope":"https://www.googleapis.com/auth/userinfo.email openid"})).unwrap();
        assert_eq!(t.scope, "https://www.googleapis.com/auth/userinfo.email openid");
    }

    #[test]
    fn a_sign_in_without_the_gmail_box_is_refused_with_the_reason() {
        let e = check_granted(SCOPE, "https://www.googleapis.com/auth/userinfo.email").unwrap_err();
        assert!(e.contains("Gmail") && e.contains("tick"), "{e}");
    }

    #[test]
    fn new_logins_request_only_modify_for_mail_and_still_accept_the_old_grant() {
        let modify = "https://www.googleapis.com/auth/gmail.modify";
        assert!(every_scope(SCOPE).split_whitespace().any(|scope| scope == modify));
        assert!(!every_scope(SCOPE).contains("mail.google.com"));
        assert!(!every_scope(CALENDAR_SCOPE).contains("mail.google.com"));
        assert!(every_scope(IMAP_SCOPE).contains("https://mail.google.com/"));
        assert!(!every_scope(IMAP_SCOPE).contains(modify));
        assert!(covers(modify, SCOPE));
        assert!(covers("https://mail.google.com/", SCOPE));
        assert!(!covers(modify, "https://mail.google.com/"));
        assert!(!covers("https://www.googleapis.com/auth/gmail.readonly", SCOPE));
    }

    #[test]
    fn a_full_sign_in_passes_however_google_spells_the_scopes() {
        assert!(check_granted(SCOPE, "https://mail.google.com/ https://www.googleapis.com/auth/userinfo.email").is_ok());
        assert!(check_granted(SCOPE, "email https://mail.google.com").is_ok(), "the short name for the address permission must not count as missing");
    }

    #[test]
    fn a_reply_that_lists_no_permissions_cannot_be_judged() {
        assert!(check_granted(SCOPE, "").is_ok());
    }

    #[test]
    fn any_other_missing_permission_is_named_generically() {
        let e = check_granted(CALENDAR_SCOPE, "https://www.googleapis.com/auth/userinfo.email").unwrap_err();
        assert!(e.contains("every permission") && !e.contains("Gmail"), "{e}");
    }

    #[test]
    fn token_errors_say_what_to_do() {
        let e = parse_tokens(400, &serde_json::json!({"error": "invalid_grant"})).unwrap_err();
        assert!(e.contains("sign in with Google again"));
        // The refusal keeps its code through the text of an IMAP or SMTP error.
        assert_eq!(provider_error(format!("IMAP login: {e}")).code, "sign_in_expired");
        assert_eq!(provider_error(e).code, "sign_in_expired");
        assert_eq!(provider_error("IMAP connect: timed out".into()).code, "external");
        assert!(parse_tokens(401, &serde_json::json!({"error": "invalid_client"})).unwrap_err().contains("Contact the app developer"));
    }

    /// A one-request stand-in for Google's token address.
    fn fake_token_server(reply: &'static str) -> (String, std::thread::JoinHandle<String>) {
        let l = TcpListener::bind("127.0.0.1:0").unwrap();
        let url = format!("http://127.0.0.1:{}/token", l.local_addr().unwrap().port());
        let h = std::thread::spawn(move || {
            let (mut s, _) = l.accept().unwrap();
            let mut got = Vec::new();
            let mut buf = [0u8; 2048];
            loop {
                let n = s.read(&mut buf).unwrap();
                got.extend_from_slice(&buf[..n]);
                let t = String::from_utf8_lossy(&got).to_string();
                if let Some(p) = t.find("\r\n\r\n") {
                    let len: usize = t.lines().find_map(|l| l.to_lowercase().strip_prefix("content-length: ").map(|v| v.trim().parse().unwrap())).unwrap_or(0);
                    if got.len() >= p + 4 + len {
                        break;
                    }
                }
            }
            write!(s, "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{reply}", reply.len()).unwrap();
            String::from_utf8_lossy(&got).to_string()
        });
        (url, h)
    }

    #[test]
    fn code_is_exchanged_with_its_proof() {
        let (url, h) = fake_token_server(r#"{"access_token":"AT","refresh_token":"RT","expires_in":3599}"#);
        let t = exchange_code(&url, "cid", "sec", "the/code", "verif", "http://127.0.0.1:9").unwrap();
        assert_eq!(t, Tokens { access: "AT".into(), refresh: "RT".into(), expires_in: 3599, scope: String::new() });
        let sent = h.join().unwrap();
        assert!(sent.contains("grant_type=authorization_code"));
        assert!(sent.contains("code_verifier=verif"));
        assert!(sent.contains("client_secret=sec"));
    }

    #[test]
    fn the_waiting_google_page_can_be_read_until_the_sign_in_ends() {
        let seen = Mutex::new(None);
        let result = sign_in_opening("cid", "sec", CALENDAR_SCOPE, "ada@example.com", &|url| {
            *seen.lock().unwrap() = sign_in_page();
            assert!(url.starts_with(AUTH_URL) && url.contains("login_hint=ada%40example.com"));
            Err(std::io::Error::other("no browser"))
        });
        assert_eq!(result.err().unwrap(), "Couldn't open the browser: no browser");
        assert!(seen.lock().unwrap().as_deref().is_some_and(|page| page.starts_with(AUTH_URL)), "the page is readable while the browser opens");
        assert_eq!(sign_in_page(), None, "an ended sign-in leaves no page behind");
    }

    #[derive(Default)]
    struct Saved(Mutex<HashMap<String, String>>);
    impl SecretStore for Saved {
        fn get(&self, key: &str) -> AppResult<String> {
            Ok(self.0.lock().unwrap().get(key).cloned().unwrap_or_default())
        }
        fn set(&self, key: &str, value: &str) -> AppResult<()> {
            self.0.lock().unwrap().insert(key.into(), value.into());
            Ok(())
        }
    }

    #[test]
    fn a_grant_is_kept_for_every_service_it_opens_and_only_for_those() {
        let saved = Saved::default();
        saved.set("contacts:7", "old").unwrap();
        let tokens = Tokens { refresh: "RT".into(), scope: format!("{SCOPE} {CALENDAR_SCOPE}"), ..Default::default() };
        grant("Ada@example.com".into(), tokens).keep(&saved, 7).unwrap();
        let read = |key: &str| saved.get(key).unwrap();
        assert_eq!([read("gmail:ada@example.com"), read("calendar:7"), read("contacts:7")], ["RT", "RT", "old"], "the box of the contacts was left empty");
    }

    #[test]
    fn a_permission_already_given_opens_no_browser() {
        let saved = Saved::default();
        saved.set("gmail:ada@example.com", "MAIL").unwrap();
        let account = Account { id: 7, email: "ada@example.com".into(), oauth_client_id: "cid".into(), ..Default::default() };
        let (url, google) = fake_token_server(r#"{"access_token":"AT","expires_in":3599,"scope":"https://mail.google.com/ https://www.googleapis.com/auth/calendar.calendarlist.readonly https://www.googleapis.com/auth/calendar.events https://www.googleapis.com/auth/calendar.freebusy"}"#);
        let grant = permission_from(&url, &saved, &account, "calendar:7", CALENDAR_SCOPE, &|_, _| panic!("Google was asked again")).unwrap();
        assert!(google.join().unwrap().contains("refresh_token=MAIL"));
        assert!(grant.token == "MAIL" && grant.calendar && !grant.contacts);
    }

    #[test]
    fn a_missing_permission_is_asked_in_the_browser_for_the_same_address() {
        let saved = Saved::default();
        saved.set("gmail:ada@example.com", "MAIL").unwrap();
        let account = Account { id: 7, email: "ada@example.com".into(), oauth_client_id: "cid".into(), ..Default::default() };
        for (email, accepted) in [("Ada@example.com", true), ("other@example.com", false)] {
            let (url, google) = fake_token_server(r#"{"access_token":"AT","expires_in":3599,"scope":"https://mail.google.com/"}"#);
            let result = permission_from(&url, &saved, &account, "calendar:7", CALENDAR_SCOPE, &|_, _| Ok(GoogleGrant { email: email.into(), token: "NEW".into(), calendar: true, ..Default::default() }));
            google.join().unwrap();
            assert_eq!(result.is_ok(), accepted, "{email}");
        }
    }

    #[test]
    fn browser_return_reaches_the_app() {
        let l = TcpListener::bind("127.0.0.1:0").unwrap();
        let port = l.local_addr().unwrap().port();
        let browser = std::thread::spawn(move || {
            let mut icon = std::net::TcpStream::connect(("127.0.0.1", port)).unwrap();
            icon.write_all(b"GET /favicon.ico HTTP/1.1\r\n\r\n").unwrap();
            let mut s = std::net::TcpStream::connect(("127.0.0.1", port)).unwrap();
            s.write_all(b"GET /?state=abc&code=C1 HTTP/1.1\r\nHost: x\r\n\r\n").unwrap();
            let mut page = String::new();
            s.read_to_string(&mut page).unwrap();
            page
        });
        assert_eq!(wait_for_code(&l, "abc", &|| false).unwrap(), "C1");
        assert!(browser.join().unwrap().contains("signed in"));
    }

    #[test]
    fn a_stalled_or_endless_connection_does_not_hold_up_the_real_return() {
        let l = TcpListener::bind("127.0.0.1:0").unwrap();
        let port = l.local_addr().unwrap().port();
        let browser = std::thread::spawn(move || {
            // Silent: never sends a byte.
            let _silent = std::net::TcpStream::connect(("127.0.0.1", port)).unwrap();
            // Endless: more than the limit with no end of line.
            let mut endless = std::net::TcpStream::connect(("127.0.0.1", port)).unwrap();
            let _ = endless.write_all(&vec![b'a'; 32 * 1024]);
            let started = Instant::now();
            let mut real = std::net::TcpStream::connect(("127.0.0.1", port)).unwrap();
            real.write_all(b"GET /?state=abc&code=C1 HTTP/1.1\r\n\r\n").unwrap();
            let mut page = String::new();
            real.read_to_string(&mut page).unwrap();
            (started.elapsed(), page)
        });
        assert_eq!(wait_for_code(&l, "abc", &|| false).unwrap(), "C1");
        let (elapsed, page) = browser.join().unwrap();
        assert!(page.contains("signed in"), "{page}");
        assert!(elapsed < Duration::from_secs(3), "the stalled connections held the return for {elapsed:?}");
    }

    #[test]
    fn tokens_never_show_in_debug() {
        let t = Tokens { access: "ACCESS-SECRET".into(), refresh: "REFRESH-SECRET".into(), expires_in: 5, scope: "mail".into() };
        let shown = format!("{t:?} {t:#?}");
        assert!(!shown.contains("SECRET"), "{shown}");
        assert!(shown.contains("Tokens"));
    }

    #[test]
    fn a_cached_access_token_can_be_forgotten() {
        let email = "Cache.Test@Example.com";
        let access = Access { token: "AT".into(), scope: String::new(), authorization: 0, credential: Sha256::digest([0]).into() };
        accesses().kept.insert(email.to_lowercase(), (access.clone(), Instant::now() + Duration::from_secs(600)));
        let account = Account { email: email.into(), ..Default::default() };
        assert!(access_token(&Account { oauth_client_id: "another-client".into(), ..account.clone() }).is_err());
        assert_eq!(access_token(&account).unwrap(), "AT");
        forget_access_token(" cache.test@example.com ");
        // Nothing cached and no refresh token to renew it with.
        assert!(access_token(&account).is_err());
        assert!(access.is_current(email), "a refused token does not end the authorization");
        forget_access(email);
        assert!(!access.is_current(email));
        assert!(!format!("{access:?}").contains("AT"));
    }

    #[test]
    fn stopping_ends_the_wait() {
        let l = TcpListener::bind("127.0.0.1:0").unwrap();
        assert!(wait_for_code(&l, "abc", &|| true).unwrap_err().contains("stopped"));
    }

    #[test]
    fn a_stray_request_does_not_end_the_wait() {
        let l = TcpListener::bind("127.0.0.1:0").unwrap();
        let port = l.local_addr().unwrap().port();
        let browser = std::thread::spawn(move || {
            let mut stray = std::net::TcpStream::connect(("127.0.0.1", port)).unwrap();
            stray.write_all(b"GET /?state=someone-else&code=X HTTP/1.1

Host: x



").unwrap();
            let mut stray_page = String::new();
            stray.read_to_string(&mut stray_page).unwrap();
            let mut real = std::net::TcpStream::connect(("127.0.0.1", port)).unwrap();
            real.write_all(b"GET /?state=abc&code=C1 HTTP/1.1

Host: x



").unwrap();
            let mut page = String::new();
            real.read_to_string(&mut page).unwrap();
            (stray_page, page)
        });
        assert_eq!(wait_for_code(&l, "abc", &|| false).unwrap(), "C1");
        let (stray_page, page) = browser.join().unwrap();
        assert!(!stray_page.contains("signed in"), "{stray_page}");
        assert!(page.contains("signed in"), "{page}");
    }

    #[test]
    fn cancelling_stops_a_sign_in_that_is_waiting_for_the_browser() {
        let control = SignInControl::new();
        let l = TcpListener::bind("127.0.0.1:0").unwrap();
        let result = std::thread::scope(|scope| {
            let waiting = scope.spawn(|| control.run(|cancelled| wait_for_code(&l, "abc", &|| cancelled.load(Ordering::Relaxed))));
            while !control.active.load(Ordering::Acquire) {
                std::thread::sleep(Duration::from_millis(5));
            }
            control.cancel();
            waiting.join().unwrap()
        });
        assert!(result.unwrap_err().contains("stopped"));
        assert!(!control.active.load(Ordering::Acquire), "the lock is free for the next sign-in");
    }

    #[test]
    fn cancelling_during_token_exchange_discards_the_response_and_skips_profile_lookup() {
        let control = SignInControl::new();
        let result: Result<(), String> = control.run(|flag| {
            let stopped = || flag.load(Ordering::Acquire);
            sign_in_step(&stopped, || {
                control.cancel();
                Ok("token")
            })?;
            panic!("profile lookup must not start")
        });
        assert_eq!(result.unwrap_err(), "Sign-in stopped.");
    }

    #[test]
    fn a_cancel_with_nothing_running_does_not_spoil_the_next_sign_in() {
        let control = SignInControl::new();
        control.cancel();
        let cancelled = control.run(|cancelled| Ok::<bool, String>(cancelled.load(Ordering::Relaxed))).unwrap();
        assert!(!cancelled);
    }

    #[test]
    fn concurrent_sign_in_is_rejected_and_guard_releases_after_failure() {
        let busy = AtomicBool::new(false);
        let error = with_sign_in_guard(&busy, || {
            let second: Result<(), String> = with_sign_in_guard(&busy, || panic!("second sign-in must not start"));
            assert_eq!(second.unwrap_err(), "Google sign-in is already in progress. Complete it in your browser.");
            Err::<(), _>("cancelled".into())
        }).unwrap_err();
        assert_eq!(error, "cancelled");
        assert!(with_sign_in_guard(&busy, || Ok(())).is_ok());
    }

    /// Talks to Google: run by hand with `cargo test google_rejects -- --ignored`.
    #[test]
    #[ignore]
    fn google_rejects_an_unknown_client() {
        let e = refresh(TOKEN_URL, "not-a-client.apps.googleusercontent.com", "x", "y").unwrap_err();
        println!("{e}");
        assert!(e.contains("Contact the app developer") || e.contains("refused"), "{e}");
    }
}
