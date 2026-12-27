//! The rules made from a message (`application::message_rules`).
use crate::runtime::{DesktopState, blocking};
use qamille::{
    application::{
        AppResult,
        message_rules::{PreviewRow, RuleEntry, RulePreview},
    },
    domain::message_rule::{Effect, Rule},
};
use tauri::State;

#[tauri::command]
pub async fn list_rules(state: State<'_, DesktopState>) -> AppResult<Vec<RuleEntry>> {
    let s = state.rules.clone();
    blocking(move || s.list()).await
}
#[tauri::command]
pub async fn save_rule(state: State<'_, DesktopState>, rule: Rule) -> AppResult<Rule> {
    let s = state.rules.clone();
    blocking(move || s.save(rule)).await
}
#[tauri::command]
pub async fn enable_rule(state: State<'_, DesktopState>, id: u64, revision: u64, enabled: bool) -> AppResult<Rule> {
    let s = state.rules.clone();
    blocking(move || s.enable(id, revision, enabled)).await
}
#[tauri::command]
pub async fn delete_rule(state: State<'_, DesktopState>, id: u64, revision: u64) -> AppResult<()> {
    let s = state.rules.clone();
    blocking(move || s.delete(id, revision)).await
}
#[tauri::command]
pub async fn order_rules(state: State<'_, DesktopState>, ids: Vec<u64>) -> AppResult<()> {
    let s = state.rules.clone();
    blocking(move || s.order(&ids)).await
}
#[tauri::command]
pub async fn preview_rule(state: State<'_, DesktopState>, rule: Rule) -> AppResult<RulePreview> {
    let s = state.rules.clone();
    blocking(move || s.preview(rule)).await
}
#[tauri::command]
pub async fn preview_rule_rows(state: State<'_, DesktopState>, token: u64, effect: Effect, offset: usize) -> AppResult<Vec<PreviewRow>> {
    let s = state.rules.clone();
    blocking(move || s.preview_rows(token, effect, offset)).await
}
#[tauri::command]
pub async fn apply_rule(state: State<'_, DesktopState>, token: u64) -> AppResult<usize> {
    let s = state.rules.clone();
    blocking(move || s.apply(token)).await
}
#[tauri::command]
pub async fn retry_rule(state: State<'_, DesktopState>, id: u64, run: u64) -> AppResult<()> {
    let s = state.rules.clone();
    blocking(move || s.retry(id, run)).await
}
#[tauri::command]
pub async fn stop_rule(state: State<'_, DesktopState>, id: u64, run: u64) -> AppResult<()> {
    let s = state.rules.clone();
    blocking(move || s.stop(id, run)).await
}
#[tauri::command]
pub async fn undo_rule(state: State<'_, DesktopState>, id: u64, run: u64) -> AppResult<usize> {
    let s = state.rules.clone();
    blocking(move || s.take_back(id, run)).await
}
