//! The pause after a refused sign-in, the same for every provider (ADR-0015, INV-002).
use crate::application::AppResult;
use crate::model::Account;

/// What the server said when it refused these credentials, while the pause lasts.
pub fn held(_account: &Account) -> Option<String> {
    todo!()
}

/// Runs a sign-in that the person did not ask for by hand, unless the pause lasts. A refusal starts it.
pub fn attempt<T>(_account: &Account, _sign_in: impl FnOnce() -> AppResult<T>) -> AppResult<T> {
    todo!()
}

/// The person signed in by hand with these credentials: they work again.
pub fn forget(_account: &Account) {
    todo!()
}
