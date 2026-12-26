//! The notices that the background work leaves in the page (docs/aspetto-nativo.md, rule 28): a scheduled
//! message that could not leave, an error of one of its threads. They reach the main window as
//! `background-notice`, in the words of Rust, which the page translates (`src/lib/backend-text.ts`).
//!
//! A notice waits until the page has asked for them (`take_background_notices`, which the page calls once
//! its `background-notice` listener is in); from then on each one goes to the page at once, until a new
//! page starts loading (`page_started`: a reload, a crash), whose notices wait again for its own take. It
//! is what `launch_args.rs` does with a mail link, but of the links only the latest counts, of the notices
//! every one.

use std::sync::Mutex;
use tauri::{AppHandle, Emitter};

static INBOX: Mutex<Inbox> = Mutex::new(Inbox { asked: false, waiting: Vec::new() });

/// Says `text` to the person in the main window, now or when its page asks.
pub fn say(app: &AppHandle, text: impl Into<String>) {
    let now = INBOX.lock().unwrap_or_else(|e| e.into_inner()).arrive(text.into());
    if let Some(text) = now {
        let _ = app.emit_to("main", "background-notice", text);
    }
}

/// A page starts loading in the main window (`recovery::page_load`): until it asks, notices wait for it,
/// since the listener of the page before has gone with it.
pub fn page_started() {
    INBOX.lock().unwrap_or_else(|e| e.into_inner()).page_started();
}

/// The page asks once, when its `background-notice` listener is in (`installBackgroundNotices` in
/// `src/lib/background-notices.ts`): what was said before. Only the main window's page.
#[tauri::command]
pub fn take_background_notices(window: tauri::Window) -> Vec<String> {
    if window.label() != "main" {
        return Vec::new();
    }
    INBOX.lock().unwrap_or_else(|e| e.into_inner()).take()
}

/// What waits for the page: every notice, in order, until the page has asked; after that nothing waits,
/// until a new page starts loading.
#[derive(Debug, Default)]
struct Inbox {
    asked: bool,
    waiting: Vec<String>,
}

impl Inbox {
    /// A notice arrives: the one to send to the page now, or `None` when it waits. The same words
    /// wait once.
    fn arrive(&mut self, text: String) -> Option<String> {
        if self.asked {
            return Some(text);
        }
        if !self.waiting.contains(&text) {
            self.waiting.push(text);
        }
        None
    }

    /// The page asks: what waits, and from now on every notice goes straight to it.
    fn take(&mut self) -> Vec<String> {
        self.asked = true;
        std::mem::take(&mut self.waiting)
    }

    /// A new page starts loading: it has not asked yet, so notices wait for it again. What already waits
    /// stays (the first load starts before the page asks).
    fn page_started(&mut self) {
        self.asked = false;
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_notice_waits_for_the_page_and_then_goes_straight() {
        let mut inbox = Inbox::default();
        for text in ["one", "two", "one"] {
            assert_eq!(inbox.arrive(text.into()), None);
        }
        assert_eq!(inbox.take(), ["one", "two"], "in order, the same words once");
        assert_eq!(inbox.arrive("three".into()), Some("three".into()));
        inbox.page_started();
        assert_eq!(inbox.arrive("four".into()), None, "a page that loads again asks again");
        assert_eq!(inbox.take(), ["four"]);
    }
}
