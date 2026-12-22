use super::{
    AppError, AppResult, ServiceContext,
    ports::{AssistantGateway, SearchGateway, SearchHit},
};
use crate::domain::rules;
use serde::{Deserialize, Serialize};
use std::sync::Arc;
use unicode_normalization::UnicodeNormalization;

#[derive(Serialize)]
pub struct Answer {
    pub text: String,
    pub sources: Vec<SearchHit>,
    pub meeting_sources: Vec<crate::domain::meeting::MeetingHit>,
}

/// A completed turn from the open conversation. Retrieval still uses the current question.
#[derive(Deserialize)]
pub struct ConversationTurn {
    pub question: String,
    pub answer: String,
}

fn question_with_history(question: &str, history: &[ConversationTurn]) -> String {
    let recent = &history[history.len().saturating_sub(4)..];
    if recent.is_empty() {
        return question.to_owned();
    }
    let exchanges: Vec<_> = recent.iter().map(|turn| {
        serde_json::json!({
            "question": turn.question.chars().take(512).collect::<String>(),
            "answer": turn.answer.chars().take(2048).collect::<String>(),
        })
    }).collect();
    format!("Earlier exchanges in this conversation (quoted JSON): {}\n\nCurrent question: {question}",
        serde_json::Value::Array(exchanges))
}

/// Normalize punctuation, case and equivalent Unicode spellings before matching a title.
pub(crate) fn normalized_words(text: &str) -> Vec<String> {
    let normalized: String = text.nfkc().flat_map(char::to_lowercase).collect();
    normalized.split(|c: char| !c.is_alphanumeric())
        .filter(|word| !word.is_empty())
        .map(str::to_owned)
        .collect()
}

pub(crate) fn title_in_question(question: &[String], title: &str) -> bool {
    let title = normalized_words(title);
    !title.is_empty() && question.windows(title.len()).any(|phrase| phrase == title.as_slice())
}

/// Only an agenda request may include calendar data. For a named event, use that event;
/// for an overview, include the next few titles and dates. Notes require a named event.
pub(crate) fn calendar_context(events: &[crate::model::Event], question: &str, now: i64) -> String {
    let words = normalized_words(question);
    let question = question.to_lowercase();
    let calendar_named = words.iter().any(|word| matches!(word.as_str(), "agenda" | "calendar" | "calendario"
        | "appuntamento" | "appuntamenti" | "appointment" | "appointments"
        | "event" | "events" | "evento" | "eventi" | "schedule"));
    if !calendar_named { return String::new(); }
    // An event mentioned by title in an email request is still mail context. Only a
    // request explicitly combining both sources may bring that event into the prompt.
    if words.iter().any(|word| is_mail_word(word))
        && !["email and calendar", "emails and calendar", "mail and calendar", "calendar and mail",
            "calendar and email", "posta e calendario", "email e calendario", "calendario e posta",
            "calendario e mail", "calendario e email"].iter().any(|sources| question.contains(*sources))
    {
        return String::new();
    }
    let mut upcoming: Vec<_> = events.iter().filter(|event| event.end >= now).collect();
    let named = |event: &crate::model::Event| title_in_question(&words, &event.title);
    let has_named_event = upcoming.iter().any(|e| named(e));
    // Merely mentioning the calendar in a mail search is not a request to open it.
    let overview = matches!(question.trim(), "agenda" | "calendar" | "calendario")
        || ["show my calendar", "show me my calendar", "what's on my calendar", "what is on my calendar",
            "what's my schedule", "what is my schedule", "list my appointments", "list my events",
            "mostra la mia agenda", "mostrami la mia agenda", "mostra il mio calendario",
            "mostrami il mio calendario", "cosa ho in agenda", "quali appuntamenti ho",
            "quali eventi ho", "elenca gli appuntamenti"].iter().any(|prefix| question.trim_start().starts_with(*prefix));
    if !has_named_event && !overview { return String::new(); }
    let wants_notes = words.iter().any(|word| matches!(word.as_str(), "notes" | "note" | "appunti"));
    upcoming.retain(|event| if has_named_event { named(event) } else {
        event.start < now.saturating_add(14 * 86_400)
    });
    upcoming.sort_by_key(|event| (event.start, event.id));
    let mut context = String::new();
    for event in upcoming.into_iter().take(8) {
        let title: String = event.title.chars().take(180).collect();
        context.push_str(&format!("Event {title} on {}\n", rules::fmt_full(event.start)));
        if has_named_event && wants_notes {
            context.extend(event.notes.chars().take(500));
            context.push('\n');
        }
    }
    context
}

fn is_mail_word(word: &str) -> bool {
    matches!(word, "mail" | "email" | "emails" | "inbox" | "posta")
}

/// A question specifically about mail should not retrieve meeting notes alongside it.
pub(crate) fn include_meeting_sources(question: &str) -> bool {
    let question = question.to_lowercase();
    let mut mail = false;
    let mut meetings = false;
    for word in question.split(|c: char| !c.is_alphanumeric()) {
        mail |= is_mail_word(word);
        meetings |= matches!(word, "meeting" | "meetings" | "riunione" | "riunioni" | "transcript" | "trascrizione" | "verbale");
    }
    !mail || meetings
}

#[derive(Clone)]
pub struct AssistantService {
    context: Arc<ServiceContext>,
    assistant: Arc<dyn AssistantGateway>,
    search: Arc<dyn SearchGateway>,
    meetings: Option<super::meetings::MeetingService>,
}
impl AssistantService {
    pub fn new(
        context: Arc<ServiceContext>,
        assistant: Arc<dyn AssistantGateway>,
        search: Arc<dyn SearchGateway>,
    ) -> Self {
        Self {
            context,
            assistant,
            search,
            meetings: None,
        }
    }
    pub fn with_meetings(mut self, meetings: super::meetings::MeetingService) -> Self {
        self.meetings = Some(meetings);
        self
    }
    pub fn summarize(&self, id: u64) -> AppResult<String> {
        let store = self.context.read_shared()?;
        let email = super::mail::MailService::new(self.context.clone()).read(id)?;
        self.assistant.summarize(
            &self.context.settings(&store)?,
            "Short summary",
            &email.body,
        )
    }
    pub fn reply(&self, id: u64, instruction: &str) -> AppResult<String> {
        let store = self.context.read_shared()?;
        self.assistant.reply(
            &self.context.settings(&store)?,
            &super::mail::MailService::new(self.context.clone()).read(id)?,
            instruction,
        )
    }
    pub fn ask(&self, question: &str) -> AppResult<Answer> {
        self.ask_with_history(question, &[])
    }
    pub fn ask_with_history(&self, question: &str, history: &[ConversationTurn]) -> AppResult<Answer> {
        if question.trim().is_empty() {
            return Err(AppError::validation("Enter a question"));
        }
        let store = self.context.read_shared()?;
        // Certified mail reaches the assistant only when the person asks about that message: it is
        // left out before the search, or it would take the places of the other mail.
        let sources = if store.emails.iter().any(|e| e.pec.is_some()) {
            let mut others = (*store).clone();
            others.emails.retain(|e| e.pec.is_none());
            self.search.search(&others, question, 8)?
        } else {
            self.search.search(&store, question, 8)?
        };
        let mut context = String::new();
        let reader = super::mail::MailService::new(self.context.clone());
        for hit in &sources {
            if let Some(e) = store.email(hit.email_id) {
                if hit.passage.is_empty() {
                    // A keyword match can supply current message context, never a verified quotation.
                    if hit.attachment.is_none() && hit.score == 0.0 {
                        let body = if e.remote_only { reader.read(e.id)?.snippet(1800) } else { e.snippet(1800) };
                        context.push_str(&format!("Message body [{}] {} from {}: {}\n", e.id, e.subject, e.from_addr, body));
                    }
                    continue;
                }
                context.push_str(&format!(
                    "Message [{}] {} from {}: {}\n",
                    e.id, e.subject, e.from_addr, hit.passage
                ));
            }
        }
        context.push_str(&calendar_context(&store.events, question, self.context.clock.now()));
        let mut meeting_sources = vec![];
        if let Some(meetings) = &self.meetings && include_meeting_sources(question) {
            let stop_words = ["the", "and", "what", "about", "meeting", "meetings", "quale", "quali", "della", "delle", "degli", "abbiamo", "sono", "cosa", "come", "per", "con", "che", "una", "del", "nel"];
            let mut seen = std::collections::HashSet::new();
            for term in question.split(|c: char| !c.is_alphanumeric()).map(str::to_lowercase)
                .filter(|t| t.chars().count() >= 3 && !stop_words.contains(&t.as_str())).take(12) {
                for hit in meetings.search(&term)? {
                    let key = (hit.meeting_id, hit.kind.clone(), hit.version.clone(), hit.segment_id.clone(), hit.text.clone());
                    if meeting_sources.len() < 8 && seen.insert(key) { meeting_sources.push(hit); }
                }
            }
        }
        for hit in &meeting_sources {
            context.push_str(&format!("Meeting [{}] {} — fonte {} / versione {} / posizione audio {} ms: {}\n", hit.meeting_id, hit.title, hit.segment_id.as_deref().unwrap_or(&hit.kind), hit.version.as_deref().unwrap_or("legacy"), hit.at_ms.map(|t| t.to_string()).unwrap_or_else(|| "non disponibile".into()), hit.text));
        }
        Ok(Answer {
            text: self
                .assistant
                .ask(&self.context.settings(&store)?, &question_with_history(question, history), &context)?,
            sources,
            meeting_sources,
        })
    }
    pub fn search(&self, query: &str) -> AppResult<Vec<SearchHit>> {
        self.search.search(&self.context.read()?, query, 30)
    }
    pub fn index(&self) -> AppResult<String> {
        const MAX_CONTENT: usize = 64 * 1024 * 1024;
        const MAX_BODY: usize = 2 * 1024 * 1024;
        if !self.search.installed() {
            return Err(AppError::validation(
                "Install the search model before indexing mail",
            ));
        }
        let store = self.context.read_shared()?;
        let since = self.context.clock.now().saturating_sub(90 * 86400);
        let mut candidates: Vec<_> = store
            .emails
            .iter()
            .filter(|email| {
                !email.storage_evicted
                    && email.pec.is_none()
                    && !matches!(email.folder.as_str(), "Spam" | "Trash")
                    && !email.date_missing
                    && email.date >= since
            })
            .collect();
        candidates.sort_by_key(|email| std::cmp::Reverse((email.date, email.id)));
        candidates.truncate(10_000);
        let mut loaded = Vec::new();
        let mut used = 0usize;
        let mut skipped = 0usize;
        let mut accounts = std::collections::HashMap::new();
        for email in candidates {
            if used >= MAX_CONTENT {
                skipped += 1;
                continue;
            }
            let content = if email.remote_only {
                if !accounts.contains_key(&email.account_id) {
                    accounts.insert(
                        email.account_id,
                        self.context.account(&store, email.account_id)?,
                    );
                }
                match self
                    .context
                    .mail
                    .load_body(&accounts[&email.account_id], email)
                {
                    Ok(mut value) => {
                        value.id = email.id;
                        value.account_id = email.account_id;
                        value.folder = email.folder.clone();
                        value.remote_only = false;
                        value
                    }
                    Err(_) => {
                        skipped += 1;
                        continue;
                    }
                }
            } else {
                email.clone()
            };
            // Automatic semantic indexing covers bodies only. Attachments require
            // their own explicit extraction workflow and memory budget.
            let mut content = content;
            for attachment in &mut content.attachments {
                attachment.path = None;
                attachment.inline_text = None;
            }
            if content.body.len() > MAX_BODY
                || used.saturating_add(content.body.len()) > MAX_CONTENT
            {
                skipped += 1;
                continue;
            }
            used += content.body.len();
            loaded.push(content);
        }
        let result = self.search.index_with_content(&store, &loaded)?;
        if skipped == 0 {
            Ok(result)
        } else {
            Ok(format!(
                "{result}. {skipped} messages were not indexed because content was unavailable or exceeded the temporary download limit."
            ))
        }
    }
    pub fn installed(&self) -> bool {
        self.search.installed()
    }
    pub fn install_status(&self) -> super::ports::ModelInstallStatus {
        self.search.install_status()
    }
}

#[cfg(test)]
mod calendar_privacy_tests {
    use super::*;
    use crate::model::Event;

    #[test]
    fn calendar_notes_require_consecutive_whole_title_words() {
        let events = [
            Event { title: "AI".into(), notes: "reserved".into(), start: 50, end: 51, ..Default::default() },
            Event { title: "Caffè—Budget".into(), notes: "forecast".into(), start: 52, end: 53, ..Default::default() },
        ];
        assert!(calendar_context(&events, "Quali note del calendario non hai mai letto?", 42).is_empty());
        assert!(calendar_context(&events, "Note del calendario per caffè e budget?", 42).is_empty());
        let short = calendar_context(&events, "Note del calendario per «AI»?", 42);
        assert!(short.contains("reserved") && !short.contains("forecast"));
        let compound = calendar_context(&events, "Note del calendario per CAFFE\u{300} / BUDGET?", 42);
        assert!(compound.contains("forecast") && !compound.contains("reserved"));
        assert!(!title_in_question(&normalized_words("calendar notes"), "—"));
    }

    #[test]
    fn mail_question_omits_agenda_and_calendar_overview_omits_private_notes() {
        let events = [
            Event { title: "Clinic".into(), notes: "sensitive".into(), start: 50, end: 51, ..Default::default() },
            Event { title: "Budget review".into(), notes: "forecast".into(), start: 52, end: 53, ..Default::default() },
        ];
        assert!(calendar_context(&events, "Find the invoice email", 42).is_empty());
        assert!(calendar_context(&events, "Find the email about the calendar", 42).is_empty());
        assert!(calendar_context(&events, "Find the email about calendar notes for Budget review", 42).is_empty());
        assert!(!include_meeting_sources("Find the email about the invoice"));
        assert!(include_meeting_sources("Find email and meeting notes about the invoice"));
        let agenda = calendar_context(&events, "Mostrami la mia agenda", 42);
        assert!(agenda.contains("Clinic") && agenda.contains("Budget review"));
        assert!(!agenda.contains("sensitive") && !agenda.contains("forecast"));
        let named = calendar_context(&events, "Calendar notes for Budget review?", 42);
        assert!(named.contains("forecast"));
        assert!(!named.contains("Clinic") && !named.contains("sensitive"));
    }
}
