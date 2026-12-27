use crate::runtime::{DesktopState, blocking};
use qamille::{
    application::{AppError, AppResult, ports::StoreRepository},
    infrastructure::portable_files,
    model::{Draft, Store},
};
use tauri::State;

#[tauri::command]
pub fn render_body(body: String, format: qamille::model::BodyFormat) -> String {
    qamille::richtext::convert_body(&body, format, qamille::model::BodyFormat::Html)
}

#[tauri::command]
pub async fn list_drafts(state: State<'_, DesktopState>) -> AppResult<Vec<Draft>> {
    let s = state.drafts.clone();
    blocking(move || s.list()).await
}
#[tauri::command]
pub async fn create_draft(
    state: State<'_, DesktopState>,
    account_id: Option<u32>,
    reply_to: Option<u64>,
    forward: bool,
) -> AppResult<Draft> {
    let s = state.drafts.clone();
    let mail = state.mail.clone();
    blocking(move || {
        let Some(source) = reply_to.filter(|_| forward) else {
            return s.create(account_id, reply_to, forward);
        };
        // A forward carries the files of the original, or says why it cannot.
        let root = Store::data_dir();
        let staged =
            portable_files::stage_draft_attachment_bytes(&root, mail.attachment_files(source)?)?;
        let created = s.create_with_attachments(account_id, reply_to, forward, staged.paths);
        let _ = portable_files::release_draft_attachment_imports(&root, staged.lease_id.as_slice());
        created
    })
    .await
}
#[tauri::command]
pub async fn save_draft(
    state: State<'_, DesktopState>,
    draft: Draft,
    import_lease_ids: Option<Vec<String>>,
    as_copy: Option<bool>,
) -> AppResult<Draft> {
    let s = state.drafts.clone();
    // The active engine's repository (Task 4.3): never a hardcoded JSON path.
    let repository = state.repository();
    blocking(move || {
        let saved = if as_copy.unwrap_or(false) { s.save_copy(draft)? } else { s.save(draft)? };
        // This snapshot committed. Later picker responses have different IDs and
        // stay protected while their own asynchronous save is still pending.
        let root = Store::data_dir();
        let _ = portable_files::release_draft_attachment_imports(
            &root,
            &import_lease_ids.unwrap_or_default(),
        );
        let _ = repository.reconcile_storage();
        Ok(saved)
    })
    .await
}

#[tauri::command]
pub async fn release_attachment_imports(
    state: State<'_, DesktopState>,
    import_lease_ids: Vec<String>,
) -> AppResult<()> {
    // The active engine's repository (Task 4.3): never a hardcoded JSON path.
    let repository = state.repository();
    blocking(move || {
        let root = Store::data_dir();
        portable_files::release_draft_attachment_imports(&root, &import_lease_ids)?;
        repository.reconcile_storage()
    })
    .await
}
#[tauri::command]
pub async fn discard_draft(
    state: State<'_, DesktopState>,
    id: u64,
    expected_revision: Option<i64>,
) -> AppResult<()> {
    let s = state.drafts.clone();
    blocking(move || match expected_revision {
        Some(revision) => s.discard_revision(id, revision),
        None => s.discard(id),
    })
    .await
}
#[tauri::command]
pub async fn send_draft(state: State<'_, DesktopState>, id: u64) -> AppResult<()> {
    let s = state.drafts.clone();
    blocking(move || s.send(id)).await
}
/// Messages dropped on the composer, each attached as its own `.eml` file
/// (the original message when the provider has it, as "Download .eml" does).
/// `existing` are the draft's current attachments: everything together must
/// stay within the size a draft can be sent with.
#[tauri::command]
pub async fn attach_mail_to_draft(
    state: State<'_, DesktopState>,
    ids: Vec<u64>,
    existing: Option<Vec<String>>,
) -> AppResult<portable_files::StagedAttachments> {
    const MAX_MESSAGES: usize = 50;
    let mut unique = Vec::with_capacity(ids.len());
    for id in ids {
        if !unique.contains(&id) {
            unique.push(id);
        }
    }
    if unique.is_empty() {
        return Err(AppError::validation("Select at least one message"));
    }
    if unique.len() > MAX_MESSAGES {
        return Err(AppError::validation("Attach at most 50 messages at a time"));
    }
    let mail = state.mail.clone();
    blocking(move || {
        let root = Store::data_dir();
        let budget =
            portable_files::draft_attachment_budget(&root, existing.as_deref().unwrap_or_default())?;
        let files = mail
            .export_eml_each(&unique, budget)?
            .into_iter()
            .map(|export| (export.filename.into(), export.bytes))
            .collect();
        portable_files::stage_draft_attachment_bytes(&root, files)
    })
    .await
}

#[derive(serde::Deserialize)]
struct FileFrame {
    existing: Vec<String>,
    files: Vec<FramedFile>,
}
#[derive(serde::Deserialize)]
struct FramedFile {
    name: String,
    size: usize,
}
type NamedFiles = Vec<(std::ffi::OsString, Vec<u8>)>;

/// `[u32 LE metadata length][JSON {existing, files: [{name, size}]}][the bytes of the files]`,
/// as `fileFrame` in `lib/file-drop.ts` writes it.
fn decode_file_frame(frame: &[u8]) -> AppResult<(Vec<String>, NamedFiles)> {
    let damaged = || AppError::validation("The files did not arrive whole. Attach them again.");
    let (length, rest) = frame.split_first_chunk::<4>().ok_or_else(damaged)?;
    let (metadata, mut bytes) = rest
        .split_at_checked(u32::from_le_bytes(*length) as usize)
        .ok_or_else(damaged)?;
    let metadata: FileFrame = serde_json::from_slice(metadata)?;
    let mut files = NamedFiles::with_capacity(metadata.files.len());
    for file in metadata.files {
        let (content, rest) = bytes.split_at_checked(file.size).ok_or_else(damaged)?;
        files.push((file.name.into(), content.to_vec()));
        bytes = rest;
    }
    Ok((metadata.existing, files))
}

/// Files dropped on the composer or pasted into it: the page has their bytes, never their path.
#[tauri::command]
pub async fn attach_files_to_draft(
    request: tauri::ipc::Request<'_>,
) -> AppResult<portable_files::StagedAttachments> {
    use serde::Deserialize;
    use tauri::ipc::InvokeBody;
    let frame = match request.body() {
        InvokeBody::Raw(bytes) => bytes.clone(),
        // Tauri's fallback bridge, without the ipc: protocol, turns the bytes into a JSON list.
        InvokeBody::Json(list) => Vec::<u8>::deserialize(list)?,
    };
    blocking(move || {
        let (existing, files) = decode_file_frame(&frame)?;
        portable_files::stage_dropped_draft_attachments(&Store::data_dir(), files, &existing)
    })
    .await
}
#[tauri::command]
pub async fn pick_attachments(
    window: tauri::WebviewWindow,
    italian: Option<bool>,
    existing: Option<Vec<String>>,
) -> AppResult<portable_files::StagedAttachments> {
    // The dialog is owned by the calling window: modal to it, and never under it (tauri-native-desktop F1).
    let paths = rfd::AsyncFileDialog::new()
        .set_parent(&window)
        .set_title(if italian.unwrap_or(false) {
            "Allega file"
        } else {
            "Attach files"
        })
        .pick_files()
        .await
        .unwrap_or_default()
        .into_iter()
        .map(|p| p.path().to_path_buf())
        .collect::<Vec<_>>();
    blocking(move || {
        portable_files::stage_picked_draft_attachments(
            &Store::data_dir(),
            &paths,
            existing.as_deref().unwrap_or_default(),
        )
    })
    .await
}

#[cfg(test)]
mod tests {
    use super::decode_file_frame;
    use std::ffi::OsString;

    #[test]
    fn a_file_frame_gives_back_each_file_and_a_cut_one_is_refused() {
        let metadata =
            br#"{"existing":["a.eml"],"files":[{"name":"nota \u00e8.txt","size":2},{"name":"image.png","size":3}]}"#;
        let mut frame = (metadata.len() as u32).to_le_bytes().to_vec();
        frame.extend_from_slice(metadata);
        frame.extend_from_slice(b"12345");
        let (existing, files) = decode_file_frame(&frame).unwrap();
        assert_eq!(existing, ["a.eml"]);
        assert_eq!(files, [(OsString::from("nota \u{e8}.txt"), b"12".to_vec()), (OsString::from("image.png"), b"345".to_vec())]);
        for cut in [0, 3, 10, frame.len() - 1] {
            assert!(decode_file_frame(&frame[..cut]).is_err());
        }
    }
}

#[tauri::command]
pub async fn send_warnings(state: State<'_, DesktopState>, id: u64, revision: i64)
    -> AppResult<Vec<qamille::domain::outbox::SendWarning>> {
    let drafts = state.drafts.clone();
    blocking(move || drafts.send_warnings(id, revision)).await
}
