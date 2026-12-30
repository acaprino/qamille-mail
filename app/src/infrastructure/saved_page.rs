//! The page a downloaded message opens with (`Email::page`): with it and the files beside it, the message shows its
//! formatting and its pictures without its server.
use crate::{
    application::{AppError, AppResult, ports::PICTURES_AT_ONCE},
    domain::{attached_message, message::Message},
    model::{Attachment, Email},
};
use std::{borrow::Cow, fs, path::Path};

/// Saves the page of the message `raw`, already read into `email`. `None`: the disk refused it.
pub(super) fn save(raw: &[u8], email: &Email, dir: &Path) -> Option<Attachment> {
    if email.body_html.is_empty() {
        return Some(Attachment::default());
    }
    // One that would not open the same way is kept whole.
    let page = Message::parse(raw)
        .map(|message| message.without_files())
        .filter(|page| Message::parse(page).is_some_and(|read| {
            read.files().count() == email.attachments.len() && read.envelope(0, 0).body_html == email.body_html
        }))
        .map_or(Cow::Borrowed(raw), Cow::Owned);
    let path = dir.join(format!("{}page-{}-{}", super::mail_cache::PREFIX, email.account_id, email.remote_content_hash));
    fs::create_dir_all(dir).and_then(|()| fs::write(&path, &page)).ok()?;
    Some(Attachment { size: page.len() as u64, path: Some(path.to_string_lossy().into_owned()), ..Default::default() })
}

fn file(email: &Email) -> Option<&String> {
    email.page.as_ref()?.path.as_ref()
}

fn unreadable() -> AppError {
    AppError::storage("The downloaded message could not be read")
}

/// `email` with the formatted text of its page. `None` without a page, or when reading it takes more than `max_bytes`.
pub(super) fn read(email: &Email, max_bytes: usize) -> AppResult<Option<Email>> {
    let Some(path) = file(email) else { return Ok(None) };
    // The page, its decoded parts and the text made from it are in memory together.
    if fs::metadata(path)?.len() > max_bytes as u64 / 4 {
        return Ok(None);
    }
    let raw = fs::read(path)?;
    let body_html = Message::parse(&raw).ok_or_else(unreadable)?.envelope(0, 0).body_html;
    Ok(Some(Email { body_html, ..email.clone() }))
}

/// See `attached_message::pictures`. `None` without a page.
pub(super) fn pictures(email: &Email, ids: &[String]) -> AppResult<Option<Vec<(String, Vec<u8>)>>> {
    let Some(path) = file(email) else { return Ok(None) };
    let raw = fs::read(path)?;
    let message = Message::parse(&raw).ok_or_else(unreadable)?;
    let saved = |place: usize| fs::read(email.attachments.get(place)?.path.as_ref()?).ok();
    Ok(Some(attached_message::pictures_of(&message, ids, PICTURES_AT_ONCE, |place, _| saved(place))))
}
