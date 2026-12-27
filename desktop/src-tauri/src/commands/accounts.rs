use crate::runtime::{DesktopState, blocking};
use qamille::application::{AppResult, accounts::{MailboxConnection, PecMailbox}};
use tauri::{Manager, State};
#[tauri::command]
pub async fn connect_google(
    window: tauri::WebviewWindow,
    state: State<'_, DesktopState>,
    login_hint: Option<String>,
) -> AppResult<MailboxConnection> {
    let s = state.accounts.clone();
    let result = blocking(move || s.connect_google(login_hint.as_deref().unwrap_or(""))).await;
    back_from_browser(&window);
    // A new or renewed mailbox goes to the other computers within seconds.
    state.sync.nudge();
    sync_connected(&state, &result);
    if result.is_ok() {
        // The same sign-in may open the contacts: they are here before the address book is.
        super::contacts::read_in_background(&state, window.app_handle());
    }
    result
}
/// Syncs a mailbox that signed in now, not when its watcher next retries (up to a minute) or, for a new
/// one, when the coordinator next looks for new accounts (`mail_sync.rs`).
fn sync_connected(state: &DesktopState, result: &AppResult<MailboxConnection>) {
    use qamille::application::account_worker::{Job, Priority};
    if let Ok(connection) = result {
        if let Ok(store) = state.context().read_shared() {
            let _ = state.workers.reconcile(&store.accounts);
        }
        let _ = state.workers.submit(connection.account_id, Priority::Sync, Job::Sync);
    }
}
/// A sign-in ended in the browser: flash the taskbar button once, without taking the focus
/// from the browser (audit F20, T19).
pub(crate) fn back_from_browser(window: &tauri::WebviewWindow) {
    if !window.is_focused().unwrap_or(true) {
        let _ = window.request_user_attention(Some(tauri::UserAttentionType::Informational));
    }
}
/// Ends a Google sign-in that is still waiting for the browser.
#[tauri::command]
pub fn cancel_google_sign_in(state: State<'_, DesktopState>) {
    state.accounts.cancel_google();
}
/// The Google page a sign-in waits on, so the person can open it when no browser window appeared.
#[tauri::command]
pub fn google_sign_in_page(state: State<'_, DesktopState>) -> Option<String> {
    state.accounts.google_sign_in_page()
}
#[tauri::command]
pub async fn connect_password(
    state: State<'_, DesktopState>,
    name: String,
    email: String,
    password: String,
) -> AppResult<MailboxConnection> {
    let s = state.accounts.clone();
    let result = blocking(move || s.connect_password(&name, &email, &password)).await;
    state.sync.nudge();
    sync_connected(&state, &result);
    result
}
/// Connects a certified mailbox (PEC). It stays on this computer: the synchronization does not
/// carry it, so there is nothing to nudge.
#[tauri::command]
pub async fn connect_pec(state: State<'_, DesktopState>, mailbox: PecMailbox) -> AppResult<MailboxConnection> {
    let s = state.accounts.clone();
    let result = blocking(move || s.connect_pec(mailbox)).await;
    sync_connected(&state, &result);
    result
}

#[tauri::command]
pub async fn get_account_storage(
    state: State<'_, DesktopState>,
    account_id: u32,
) -> AppResult<qamille::domain::storage::StorageUsage> {
    let service = state.storage.clone();
    blocking(move || service.get(account_id)).await
}

#[tauri::command]
pub async fn update_account_storage(
    state: State<'_, DesktopState>,
    account_id: u32,
    policy: qamille::domain::storage::AccountStoragePolicy,
    confirm_cleanup: bool,
) -> AppResult<qamille::domain::storage::StorageUsage> {
    let service = state.storage.clone();
    blocking(move || service.update(account_id, policy, confirm_cleanup)).await
}

#[tauri::command]
pub fn pec_catalog() -> Vec<qamille::infrastructure::pec::catalog::Entry> {
    qamille::infrastructure::pec::catalog::entries()
}
