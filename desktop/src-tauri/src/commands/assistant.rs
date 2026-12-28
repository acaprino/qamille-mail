use crate::runtime::{DesktopState, blocking};
use qamille::application::{AppResult, assistant::{Answer, ConversationTurn}, summaries::{ShownSummary, SummaryStatus}};
use tauri::{AppHandle, Emitter, State};
#[tauri::command]
pub async fn summarize_mail(state: State<'_, DesktopState>, id: u64) -> AppResult<String> {
    let s = state.assistant.clone();
    blocking(move || s.summarize(id)).await
}
#[tauri::command]
pub async fn ask_assistant(
    state: State<'_, DesktopState>,
    question: String,
    history: Option<Vec<ConversationTurn>>,
) -> AppResult<Answer> {
    let s = state.assistant.clone();
    blocking(move || s.ask_with_history(&question, history.as_deref().unwrap_or_default())).await
}

#[tauri::command]
pub async fn summaries_status(state: State<'_, DesktopState>) -> AppResult<Vec<SummaryStatus>> {
    let s = state.summaries.clone();
    blocking(move || s.status()).await
}
/// `service`: the one that the person read on the page, `None` to turn the summaries of the account off.
#[tauri::command]
pub async fn configure_summaries(app: AppHandle, state: State<'_, DesktopState>, account_id: u32, service: Option<String>, paused: bool) -> AppResult<()> {
    let s = state.summaries.clone();
    blocking(move || s.configure(account_id, service, paused)).await?;
    // The open message stops showing what was just turned off.
    let _ = app.emit("summaries-changed", ());
    Ok(())
}
#[tauri::command]
pub async fn conversation_summary(state: State<'_, DesktopState>, id: u64) -> AppResult<Option<ShownSummary>> {
    let s = state.summaries.clone();
    blocking(move || s.of(id)).await
}

#[tauri::command]
pub async fn indexing_status(state: State<'_, DesktopState>) -> AppResult<Vec<qamille::domain::indexing::AccountIndexStatus>> {
    let service = state.indexer.clone();
    blocking(move || service.status()).await
}
#[tauri::command]
pub async fn configure_indexing(state: State<'_, DesktopState>, account_id: Option<u32>, enabled: bool, retry_partial: bool) -> AppResult<()> {
    let service = state.indexer.clone();
    blocking(move || service.configure(account_id, enabled, retry_partial)).await
}
// The model state comes from the compute server's `/health` (spec D3): off the main thread.
#[tauri::command]
pub async fn search_model_status(state: State<'_, DesktopState>) -> AppResult<qamille::application::ports::ModelInstallStatus> {
    let s = state.assistant.clone();
    blocking(move || Ok(s.install_status())).await
}

/// Settings → Compute (D7): the remote server's models, «Sign in again» after a `401`, the
/// warning of D4. Never a key.
#[tauri::command]
pub async fn compute_status() -> AppResult<qamille::infrastructure::compute_factory::ComputeStatus> {
    blocking(|| Ok(qamille::infrastructure::compute_factory::status())).await
}
/// D4 «Reindex»: every vector is made again with the model the server serves now.
#[tauri::command]
pub async fn search_reindex(state: State<'_, DesktopState>) -> AppResult<()> {
    crate::taskbar::reset_index();
    let service = state.indexer.clone();
    blocking(move || service.reindex_vectors()).await
}
