use super::{
    AppError, AppResult, ServiceContext,
    ports::{AssistantGateway, SearchGateway, SearchHit},
};
use crate::domain::{calendar::local_times, emails::Parts, glance::mark};
use chrono::TimeZone;
use chrono_tz::Tz;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::BTreeMap;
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

const CALENDAR_WORDS: [&str; 18] = [
    "agenda", "calendar", "calendario", "appuntamento", "appuntamenti", "appointment", "appointments",
    "event", "events", "evento", "eventi", "schedule",
    "riunione", "riunioni", "meeting", "meetings", "impegno", "impegni",
];

pub(crate) fn title_in_question(question: &[String], title: &str) -> bool {
    let title = normalized_words(title);
    !title.is_empty() && question.windows(title.len()).any(|phrase| phrase == title.as_slice())
}

/// Only a question about appointments may include calendar data. For a named event, use that event;
/// otherwise include the titles and dates of the next two weeks. Notes require a named event.
/// `dates` reads a file to say which events are whole days (`local_times`): only such a question asks for it.
pub(crate) fn calendar_context(events: &[crate::model::Event], dates: impl FnOnce() -> BTreeMap<u64, Value>, question: &str, now: i64, zone: Tz) -> String {
    let words = normalized_words(question);
    let question = question.to_lowercase();
    let named_any = |names: &[&str]| words.iter().any(|word| names.contains(&word.as_str()));
    // A day asked about without any calendar word.
    let day_asked = ["cosa ho oggi", "cosa ho domani", "che cosa ho oggi", "che cosa ho domani",
        "what do i have today", "what do i have tomorrow"].iter().any(|prefix| question.trim_start().starts_with(*prefix));
    if !day_asked && !named_any(&CALENDAR_WORDS) { return String::new(); }
    // An event mentioned by title in an email request is still mail context. Only a
    // request explicitly combining both sources may bring that event into the prompt.
    if words.iter().any(|word| is_mail_word(word))
        && !["email and calendar", "emails and calendar", "mail and calendar", "calendar and mail",
            "calendar and email", "posta e calendario", "email e calendario", "calendario e posta",
            "calendario e mail", "calendario e email"].iter().any(|sources| question.contains(*sources))
    {
        return String::new();
    }
    let dates = dates();
    let mut upcoming: Vec<_> = events.iter()
        .map(|event| (event, local_times(event, dates.get(&event.id), zone.name())))
        .filter(|(_, (_, end, _))| *end >= now).collect();
    // An event called just «Riunione» is not named by a question about meetings.
    let named = |event: &crate::model::Event| title_in_question(&words, &event.title)
        && normalized_words(&event.title).iter().any(|word| !CALENDAR_WORDS.contains(&word.as_str()));
    let has_named_event = upcoming.iter().any(|(event, _)| named(event));
    let wants_notes = named_any(&["notes", "note", "appunti"]);
    // A transcript or minutes belong to a meeting that is over.
    let overview = !wants_notes && !named_any(&["transcript", "transcripts", "trascrizione", "trascrizioni", "verbale", "verbali"]);
    if !has_named_event && !overview { return String::new(); }
    upcoming.retain(|(event, (start, ..))| if has_named_event { named(event) } else {
        *start < now.saturating_add(14 * 86_400)
    });
    upcoming.sort_by_key(|(event, (start, ..))| (*start, event.id));
    let mut context = String::new();
    for (event, (start, _, all_day)) in upcoming.into_iter().take(30) {
        let title: String = event.title.chars().take(180).collect();
        let when = if all_day { day(start, zone) } else { written(start, zone) };
        context.push_str(&format!("Event {title} on {when}\n"));
        if has_named_event && wants_notes {
            context.extend(event.notes.chars().take(500));
            context.push('\n');
        }
    }
    context
}

/// An instant in the time zone of Settings, as the pages show it: the computer may be in another one.
fn written(at: i64, zone: Tz) -> String {
    zone.timestamp_opt(at, 0).single().map(|at| at.format("%a %d %b %Y, %H:%M").to_string()).unwrap_or_default()
}

/// A whole day says its date and no hour: with «00:00» the model would say midnight.
fn day(at: i64, zone: Tz) -> String {
    zone.timestamp_opt(at, 0).single().map(|at| at.format("%a %d %b %Y, all day").to_string()).unwrap_or_default()
}

/// The instant a question is asked, so that «today» and «yesterday» mean something to the model.
fn asked_at(now: i64, zone: Tz) -> String {
    let offset = zone.timestamp_opt(now, 0).single().map(|at| at.format("%:z").to_string()).unwrap_or_default();
    format!("Current local date and time: {} (UTC{offset})", written(now, zone))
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
    /// The start and end each event was given: `Event` keeps only the instants, and a whole day is its dates.
    event_dates: fn() -> BTreeMap<u64, Value>,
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
            event_dates: BTreeMap::new,
        }
    }
    pub fn with_meetings(mut self, meetings: super::meetings::MeetingService) -> Self {
        self.meetings = Some(meetings);
        self
    }
    pub fn with_event_dates(mut self, dates: fn() -> BTreeMap<u64, Value>) -> Self {
        self.event_dates = dates;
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
        let others = store.accounts.iter().any(|account| account.is_pec()).then(|| {
            let mut others = (*store).clone();
            let ordinary: Vec<u32> = others.accounts.iter().filter(|account| !account.is_pec()).map(|account| account.id).collect();
            others.emails.restrict(&ordinary);
            others
        });
        let searched = others.as_ref().unwrap_or(&store);
        let mut sources = self.search.search(searched, question, 8)?;
        if sources.is_empty() && let Some(any) = any_word(question) {
            // Without the meaning index a search wants every word, and no message holds a whole question.
            sources = self.search.search(searched, &any, 8)?;
        }
        let zone = self.context.clock.regional(&store.settings).time_zone.parse::<Tz>().unwrap_or(chrono_tz::UTC);
        let mut context = String::new();
        let reader = super::mail::MailService::new(self.context.clone());
        for hit in &sources {
            if let Some(e) = store.email(hit.email_id) {
                let date = if e.date_missing { String::new() } else { format!(" on {}", written(e.date, zone)) };
                if hit.passage.is_empty() {
                    // A keyword match can supply current message context, never a verified quotation.
                    if hit.attachment.is_none() && hit.score == 0.0 {
                        // A message that cannot be read any more (deleted meanwhile, no network) leaves the others their answer.
                        let downloaded = if e.remote_only { reader.read(e.id).ok() } else { None };
                        let body = downloaded.as_ref().unwrap_or(e).snippet(1800);
                        context.push_str(&format!("Message body [{}] {} from {}{date}: {}\n", e.id, e.subject, e.from_addr, body));
                    }
                    continue;
                }
                context.push_str(&format!(
                    "Message [{}] {} from {}{date}: {}\n",
                    e.id, e.subject, e.from_addr, hit.passage
                ));
            }
        }
        let now = self.context.clock.now();
        context.push_str(&calendar_context(&store.events, self.event_dates, question, now, zone));
        let mut meeting_sources = vec![];
        if let Some(meetings) = &self.meetings && include_meeting_sources(question) {
            let mut seen = std::collections::HashSet::new();
            for term in telling_words(question) {
                for hit in meetings.search(&term)? {
                    let key = (hit.meeting_id, hit.kind.clone(), hit.version.clone(), hit.segment_id.clone(), hit.text.clone());
                    if meeting_sources.len() < 8 && seen.insert(key) { meeting_sources.push(hit); }
                }
            }
        }
        for hit in &meeting_sources {
            context.push_str(&format!("Meeting [{}] {} — fonte {} / versione {} / posizione audio {} ms: {}\n", hit.meeting_id, hit.title, hit.segment_id.as_deref().unwrap_or(&hit.kind), hit.version.as_deref().unwrap_or("legacy"), hit.at_ms.map(|t| t.to_string()).unwrap_or_else(|| "non disponibile".into()), hit.text));
        }
        // Beside the question, not in the context: that is quoted mail, and the built-in rules show it to the person.
        let asked = format!("{}\n\n{}", question_with_history(question, history), asked_at(now, zone));
        Ok(Answer {
            text: self
                .assistant
                .ask(&self.context.settings(&store)?, &asked, &context)?,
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
        let mut candidates = Vec::new();
        store.emails.glances(None, |email| {
            if email.is_live() && !email.has(mark::EVICTED | mark::CERTIFIED | mark::DATE_MISSING) && email.date >= since {
                candidates.push((email.date, email.id));
            }
        })?;
        candidates.sort_unstable_by(|a, b| b.cmp(a));
        candidates.truncate(10_000);
        let mut loaded = Vec::new();
        let mut used = 0usize;
        let mut skipped = 0usize;
        let mut accounts = std::collections::HashMap::new();
        for (_, id) in candidates {
            if used >= MAX_CONTENT {
                skipped += 1;
                continue;
            }
            let Some(email) = store.emails.pick(&[id], Parts::Whole)?.pop() else { continue };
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
                    .load_body(&accounts[&email.account_id], &email)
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
                email.into()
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

/// The words of a question that say what it is about, at most twelve.
fn telling_words(question: &str) -> Vec<String> {
    const STOP_WORDS: [&str; 41] = [
        "the", "and", "what", "about", "meeting", "meetings", "have", "today", "tomorrow", "who", "when", "does", "did",
        "say", "says", "quale", "quali", "quando", "della", "delle", "degli", "dello", "dei", "abbiamo", "sono", "cosa",
        "come", "per", "con", "che", "chi", "una", "del", "nel", "nella", "dice", "detto", "scritto", "oggi", "domani", "mail",
    ];
    question.split(|c: char| !c.is_alphanumeric()).map(str::to_lowercase)
        .filter(|t| t.chars().count() >= 3 && !STOP_WORDS.contains(&t.as_str())).take(12).collect()
}
/// The search for messages that hold any of those words, the closest first.
fn any_word(question: &str) -> Option<String> {
    let words = telling_words(question);
    (!words.is_empty()).then(|| words.join(" OR "))
}

#[cfg(test)]
mod calendar_privacy_tests {
    use super::*;
    use crate::model::Event;

    fn calendar_context(events: &[Event], question: &str, now: i64) -> String {
        super::calendar_context(events, BTreeMap::new, question, now, chrono_tz::UTC)
    }

    #[test]
    fn the_model_reads_every_time_in_the_zone_of_settings() {
        let rome = chrono_tz::Europe::Rome;
        // 22 December 2026, 23:30 UTC: already the next day in Rome. In July Rome is two hours ahead.
        assert_eq!(asked_at(1_797_982_200, rome), "Current local date and time: Wed 23 Dec 2026, 00:30 (UTC+01:00)");
        assert_eq!(asked_at(1_782_907_200, rome), "Current local date and time: Wed 01 Jul 2026, 14:00 (UTC+02:00)");
        let events = [Event { title: "Geometra".into(), start: 1_797_982_200, end: 1_797_985_800, ..Default::default() }];
        let context = super::calendar_context(&events, BTreeMap::new, "Che impegni ho domani?", 1_797_900_000, rome);
        assert_eq!(context, "Event Geometra on Wed 23 Dec 2026, 00:30\n");
    }
    #[test]
    fn a_whole_day_keeps_its_date_in_every_time_zone() {
        // Saved in Rome: the 25th of October 2026, a day of 25 hours.
        let events = [Event { id: 7, title: "Fiera".into(), start: 1_792_879_200, end: 1_792_969_200, ..Default::default() }];
        let dates = || BTreeMap::from([(7, serde_json::json!({"start": {"date": "2026-10-25"}, "end": {"date": "2026-10-26"}}))]);
        for zone in [chrono_tz::America::New_York, chrono_tz::Asia::Tokyo, chrono_tz::Europe::Rome] {
            let context = super::calendar_context(&events, dates, "Che impegni ho domani?", 1_792_800_000, zone);
            assert_eq!(context, "Event Fiera on Sun 25 Oct 2026, all day\n", "{zone}");
        }
    }
    #[test]
    fn a_whole_question_becomes_a_search_for_any_of_its_words() {
        assert_eq!(super::any_word("Che cosa dice Bruno della scrivania?").as_deref(), Some("bruno OR scrivania"));
        assert_eq!(super::any_word("Che cosa?"), None);
    }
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
    fn ordinary_questions_about_appointments_get_the_coming_events() {
        let events = [
            Event { title: "Riunione".into(), start: 50, end: 51, ..Default::default() },
            Event { title: "Geometra".into(), notes: "reserved".into(), start: 52, end: 53, ..Default::default() },
        ];
        for question in ["Che riunioni ho domani?", "Quali sono i miei prossimi appuntamenti?", "Che impegni ho oggi?",
            "Quando è la riunione?", "Which meetings do I have tomorrow?", "Che cosa ho oggi?", "What do I have today?"] {
            let context = calendar_context(&events, question, 42);
            assert!(context.contains("Riunione") && context.contains("Geometra"), "{question}");
            assert!(!context.contains("reserved"), "{question}");
        }
        for question in ["Che cosa dice il verbale della riunione?", "Gli appunti della riunione", "Che cosa ho comprato?",
            "Che cosa ho oggi nella posta?"] {
            assert!(calendar_context(&events, question, 42).is_empty(), "{question}");
        }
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
        assert_eq!(calendar_context(&events, "Quali meeting ho in programma?", 42), agenda);
        assert_eq!(calendar_context(&events, "What meetings are coming up?", 42), agenda);
        assert!(agenda.contains("Clinic") && agenda.contains("Budget review"));
        assert!(!agenda.contains("sensitive") && !agenda.contains("forecast"));
        let named = calendar_context(&events, "Calendar notes for Budget review?", 42);
        assert!(named.contains("forecast"));
        assert!(!named.contains("Clinic") && !named.contains("sensitive"));
    }
}
