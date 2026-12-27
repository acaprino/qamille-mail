//! The pause after a refused sign-in, the same for every provider (ADR-0015, INV-002). A provider locks a mailbox after too many
//! wrong passwords: Qamille tries the same credentials again by itself only an hour later, and by hand at once.
use crate::application::{AppError, AppResult, sync::credential_key};
use crate::model::{Account, now_ts};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::collections::BTreeMap;
use std::sync::{Mutex, PoisonError};

const PAUSE_SECONDS: i64 = 3600;
/// In the vault, beside the credentials they are about: a restart does not end the pause.
const KEPT: &str = "refused-sign-ins";

#[derive(Clone, Serialize, Deserialize)]
struct Refusal {
    at: i64,
    #[serde(default)]
    manual_only: bool,
    text: String,
}

/// Read instead of the vault when that could not be written, as on a full disk. It lasts until Qamille closes.
static UNSAVED: Mutex<Option<BTreeMap<String, Refusal>>> = Mutex::new(None);

/// New credentials have another name: they never wait for the old ones.
fn name(account: &Account) -> String {
    format!("{:x}", Sha256::digest(format!("{}\0{}", credential_key(account), account.password)))
}

/// The refusals of the last hour. One from the future does not count: the clock went back.
fn recent() -> BTreeMap<String, Refusal> {
    let unsaved = UNSAVED.lock().unwrap_or_else(PoisonError::into_inner).clone();
    let mut refusals = unsaved.unwrap_or_else(|| serde_json::from_str(&super::secret::get(KEPT)).unwrap_or_default());
    refusals.retain(|_, refusal| refusal.manual_only || (0..PAUSE_SECONDS).contains(&now_ts().saturating_sub(refusal.at)));
    refusals
}

/// One change at a time: when Qamille starts, every mailbox signs in together.
fn change(edit: impl FnOnce(&mut BTreeMap<String, Refusal>)) {
    static TURN: Mutex<()> = Mutex::new(());
    let _turn = TURN.lock().unwrap_or_else(PoisonError::into_inner);
    let mut refusals = recent();
    edit(&mut refusals);
    let saved = if refusals.is_empty() {
        super::secret::remove(KEPT)
    } else {
        serde_json::to_string(&refusals).map_err(|error| error.to_string()).and_then(|text| super::secret::set(KEPT, &text))
    };
    if let Err(error) = &saved {
        eprintln!("The pause after a refused sign-in was not saved: {error}");
    }
    *UNSAVED.lock().unwrap_or_else(PoisonError::into_inner) = saved.is_err().then_some(refusals);
}

/// What was said of these credentials when they were refused, while the pause lasts.
pub fn held(account: &Account) -> Option<String> {
    recent().remove(&name(account)).map(|refusal| refusal.text)
}

/// Runs a sign-in that nobody asked for by hand, unless the pause lasts. A refusal starts it.
pub fn attempt<T>(account: &Account, sign_in: impl FnOnce() -> AppResult<T>) -> AppResult<T> {
    if let Some(text) = held(account) {
        return Err(AppError::new("sign_in_expired", text));
    }
    sign_in().inspect_err(|error| {
        if error.code == "sign_in_expired" {
            record(account, error.message.clone());
        }
    })
}

/// These credentials were refused just now, and nobody asks again before the pause is over.
pub fn record(account: &Account, text: String) {
    let manual_only = account.is_pec()
        && !super::pec::catalog::for_host(&account.imap_host).retry_password();
    change(|refusals| {
        refusals.insert(name(account), Refusal { at: now_ts(), text, manual_only });
    });
}

/// Only an explicit SMTP authentication refusal starts a pause. In particular
/// a temporary delivery refusal or a bad recipient cannot lock out IMAP.
pub fn smtp(account: &Account, status: Option<u16>, text: impl FnOnce() -> String) {
    if status == Some(535) {
        record(account, text());
    }
}

/// The person signed in by hand with these credentials: they are good again.
pub fn forget(account: &Account) {
    if held(account).is_some() {
        change(|refusals| {
            refusals.remove(&name(account));
        });
    }
}
