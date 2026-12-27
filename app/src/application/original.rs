//! The panel that shows the original of a message: one at a time, read for the message asked and kept in memory only while
//! the panel is open. Nothing here is written, sent, marked as read or put in an error or a log.
use super::{AppError, AppResult, mail::MailService};
use crate::domain::{
    attached_message, mail_export,
    original::{self, Found, Page, Source},
};
use crate::model::Email;
use std::sync::{Arc, Mutex, MutexGuard};

#[derive(Clone)]
pub struct OriginalService {
    mail: MailService,
    panel: Arc<Mutex<Panel>>,
}
#[derive(Default)]
struct Panel {
    open: Option<Open>,
    /// The last one closed: its request to read can arrive after it.
    closed: String,
}
struct Open {
    /// The name the panel gave itself: what arrives for one that is gone finds another here, or none.
    token: String,
    /// Empty while the original is being read.
    ready: Option<Ready>,
}
struct Ready {
    row: Email,
    raw: Arc<Vec<u8>>,
    sources: Vec<Source>,
    /// The last message read inside the original, and its bytes.
    inner: Option<(usize, Arc<Vec<u8>>)>,
}

fn closed() -> AppError {
    AppError::new("original_closed", "The original is no longer open")
}

impl OriginalService {
    pub fn new(mail: MailService) -> Self {
        Self { mail, panel: Arc::default() }
    }
    fn panel(&self) -> MutexGuard<'_, Panel> {
        self.panel.lock().unwrap_or_else(|poisoned| poisoned.into_inner())
    }
    /// Reads the original of a message, from this computer or from its provider, and says which messages it holds.
    /// `original_missing`: there is none, and only a copy can be rebuilt.
    pub fn open(&self, id: u64, token: &str) -> AppResult<Vec<Source>> {
        {
            let mut panel = self.panel();
            if panel.closed == token {
                return Err(closed());
            }
            panel.open = Some(Open { token: token.into(), ready: None });
        }
        let read = self.mail.original(id).and_then(|(row, raw)| {
            self.mail.still_original(&row)?;
            let sources = original::sources(&raw);
            Ok(Ready { row, raw: Arc::new(raw), sources, inner: None })
        });
        let mut panel = self.panel();
        let Some(open) = panel.open.as_mut().filter(|open| open.token == token) else { return Err(closed()) };
        match read {
            Ok(ready) => Ok(open.ready.insert(ready).sources.clone()),
            Err(error) => {
                panel.open = None;
                Err(error)
            }
        }
    }
    /// Frees what was read, also when it is still arriving or not asked for yet. It waits for a message that is being
    /// decoded: never on the thread of the window.
    pub fn close(&self, token: &str) {
        let mut panel = self.panel();
        panel.closed = token.into();
        panel.open.take_if(|open| open.token == token);
    }
    /// The bytes of one of the messages, while the row they were read for is still the same.
    fn bytes(&self, token: &str, index: usize) -> AppResult<(Arc<Vec<u8>>, String)> {
        let mut panel = self.panel();
        let ready = panel.open.as_mut().filter(|open| open.token == token).and_then(|open| open.ready.as_mut()).ok_or_else(closed)?;
        if let Err(error) = self.mail.still_original(&ready.row) {
            panel.open = None;
            return Err(error);
        }
        let source = ready.sources.get(index).ok_or_else(closed)?;
        if source.path.is_empty() {
            return Ok((ready.raw.clone(), mail_export::filename(&ready.row.subject, ready.row.id, "eml")));
        }
        let bytes = match &ready.inner {
            Some((at, bytes)) if *at == index => bytes.clone(),
            _ => Arc::new(attached_message::nested(&ready.raw, &source.path).map_err(AppError::validation)?.1),
        };
        ready.inner = Some((index, bytes.clone()));
        // The sender chose the name: saved as `offerta.pdf`, a message would open in the wrong program.
        let ending = if source.name.to_ascii_lowercase().ends_with(".eml") { "" } else { ".eml" };
        Ok((bytes, format!("{}{ending}", source.name)))
    }
    pub fn page(&self, token: &str, source: usize, headers: bool, page: usize) -> AppResult<Page> {
        let (bytes, _) = self.bytes(token, source)?;
        Ok(original::page(part(&bytes, headers), page))
    }
    pub fn find(&self, token: &str, source: usize, headers: bool, text: &str, page: usize, from: usize) -> AppResult<Option<Found>> {
        let (bytes, _) = self.bytes(token, source)?;
        Ok(original::find(part(&bytes, headers), text, page, from))
    }
    /// The bytes to save, as they travelled, and the name to propose for them.
    pub fn file(&self, token: &str, source: usize) -> AppResult<(Arc<Vec<u8>>, String)> {
        self.bytes(token, source)
    }
}

fn part(bytes: &[u8], headers: bool) -> &[u8] {
    if headers { original::headers(bytes) } else { bytes }
}
