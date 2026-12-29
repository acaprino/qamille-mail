//! A single validated grammar for desktop, native, semantic and MCP searches.
use super::{message_rule::files_known, pec, retrieval};
use crate::model::{Category, Email, Store};
use chrono::{Duration, NaiveDate, TimeZone, Utc};
use unicode_normalization::{UnicodeNormalization, is_nfc};

fn normalized(value: &str) -> String {
    if value.is_ascii() {
        value.to_ascii_lowercase()
    } else if is_nfc(value) {
        value.to_lowercase()
    } else {
        value.nfc().collect::<String>().to_lowercase()
    }
}

// Typography may vary between the keyboard and the sender. Keep exact account and address keys intact.
pub(crate) fn normalized_text(value: &str) -> String {
    let text = normalized(value);
    if !text.is_ascii() && text.contains(['’', '‘']) {
        text.replace(['’', '‘'], "'")
    } else {
        text
    }
}

/// The only characters beyond ASCII that become a plain letter when they are normalized: `i` and `k`.
const BECOME_PLAIN: [char; 2] = ['\u{130}', '\u{212a}'];

pub(super) fn normalized_contains(value: &str, needle: &str) -> bool {
    // ASCII has no composition boundaries, so a direct lowercase match is
    // already equivalent to normalized matching. Unicode still uses NFC.
    if value.is_ascii() {
        return value.contains(needle) || value.to_ascii_lowercase().contains(needle);
    }
    // To normalize a long text costs much more than to look at it as it is, and that is nearly always enough.
    // It has no `needle` when it lacks its plain letters.
    let lower = value.to_ascii_lowercase();
    let plain = needle.split(|c: char| !c.is_ascii_alphanumeric()).max_by_key(|run| run.len()).unwrap_or_default();
    if !lower.contains(plain) && !BECOME_PLAIN.iter().any(|c| value.contains(*c)) {
        return false;
    }
    // It has one that nothing changes when no mark (they begin at U+0300) can join its first or its last letter.
    let ends = |(at, found): (usize, &str)| lower.as_bytes().get(at + found.len()).is_none_or(|next| next.is_ascii());
    if needle.chars().next().is_none_or(|first| first < '\u{300}') && lower.match_indices(needle).any(ends) {
        return true;
    }
    normalized_text(value).contains(needle)
}

#[derive(Clone, Debug)]
enum Token {
    Atom {
        value: String,
        literal: bool,
        quoted: bool,
    },
    And,
    Or,
    Not,
    Open,
    Close,
}

fn lex(text: &str) -> Result<Vec<Token>, String> {
    if text.len() > 8192 {
        return Err("Search is too long (maximum 8192 bytes)".into());
    }
    let chars: Vec<char> = text.chars().collect();
    let mut i = 0;
    let mut output = Vec::new();
    while i < chars.len() {
        if chars[i].is_whitespace() {
            i += 1;
            continue;
        }
        match chars[i] {
            '(' => {
                output.push(Token::Open);
                i += 1;
                continue;
            }
            ')' => {
                output.push(Token::Close);
                i += 1;
                continue;
            }
            '-' => {
                // Only a hyphen attached to a term excludes it: in "12 - Rossi" it is punctuation.
                let end = chars[i..].iter().position(|c| *c != '-').map_or(chars.len(), |n| i + n);
                if chars.get(end).is_none_or(|c| c.is_whitespace() || *c == ')') {
                    i = end;
                } else {
                    output.push(Token::Not);
                    i += 1;
                }
                continue;
            }
            _ => {}
        }
        let literal = chars[i] == '"';
        let mut value = String::new();
        let mut in_quotes = false;
        let mut quoted = false;
        while i < chars.len() {
            let c = chars[i];
            if c == '"' {
                in_quotes = !in_quotes;
                quoted = true;
                i += 1;
                continue;
            }
            if c == '\\' && in_quotes && i + 1 < chars.len() && matches!(chars[i + 1], '"' | '\\') {
                value.push(chars[i + 1]);
                i += 2;
                continue;
            }
            if !in_quotes && (c.is_whitespace() || c == '(' || c == ')') {
                break;
            }
            value.push(c);
            i += 1;
        }
        if in_quotes {
            return Err("Close the quoted phrase with a double quote".into());
        }
        if value.is_empty() {
            return Err("Enter a word or a filter value".into());
        }
        output.push(if !quoted && value == "AND" {
            Token::And
        } else if !quoted && value == "OR" {
            Token::Or
        } else {
            Token::Atom {
                value,
                literal,
                quoted,
            }
        });
        if output.len() > 512 {
            return Err("Too many search terms".into());
        }
    }
    Ok(output)
}

/// Whether the search `text` looks in the folder `name`.
fn names_folder(text: &str, name: &str) -> bool {
    let named = |value: &str| normalized(value).split_once(':').is_some_and(|(op, folder)| matches!(op, "in" | "folder") && folder == name);
    lex(text).is_ok_and(|tokens| tokens.iter().any(|token| matches!(token, Token::Atom { value, literal: false, .. } if named(value))))
}

#[derive(Clone, Debug)]
enum Node {
    All,
    Atom(Atom),
    Not(Box<Node>),
    And(Box<Node>, Box<Node>),
    Or(Box<Node>, Box<Node>),
}

#[derive(Clone, Debug)]
enum Atom {
    Text(String, bool),
    Person(String, String),
    Subject(String),
    Body(String),
    Date {
        start: Option<i64>,
        end: Option<i64>,
    },
    Folder(String),
    Account(Vec<u32>),
    Has(String),
    State(String),
    Category(Category),
    Label(String),
    Filename(String),
    FileType(String),
}
impl Atom {
    fn asks_files(&self) -> bool {
        match self {
            Self::Filename(_) | Self::FileType(_) => true,
            Self::Has(kind) => kind != "reminder",
            _ => false,
        }
    }
}

/// Parsed once, then evaluated against every candidate message.
#[derive(Clone, Debug)]
pub struct ParsedQuery {
    root: Node,
    now: i64,
    pub timezone: String,
    pub locale: String,
    center: Option<NaiveDate>,
    names_day: bool,
    words: Vec<String>,
    /// Whether a condition can let a message of Trash or Spam in.
    opens_hidden: bool,
}

/// How the results of a search are ordered.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Order {
    Newest,
    Oldest,
    /// By the days from the date that the query is around.
    Nearest,
    /// By how well the words answer.
    Relevance,
}

struct Parser<'a> {
    tokens: Vec<Token>,
    pos: usize,
    store: &'a Store,
    now: i64,
    zone: String,
    locale: String,
    center: Option<NaiveDate>,
    names_day: bool,
    account_id: Option<u32>,
}

impl Parser<'_> {
    fn or(&mut self, depth: usize) -> Result<Node, String> {
        let mut node = self.and(depth)?;
        while matches!(self.tokens.get(self.pos), Some(Token::Or)) {
            self.pos += 1;
            node = Node::Or(Box::new(node), Box::new(self.and(depth)?));
        }
        Ok(node)
    }
    fn and(&mut self, depth: usize) -> Result<Node, String> {
        let mut node = self.unary(depth)?;
        loop {
            if matches!(self.tokens.get(self.pos), Some(Token::And)) {
                self.pos += 1;
            } else if !matches!(
                self.tokens.get(self.pos),
                Some(Token::Atom { .. } | Token::Not | Token::Open)
            ) {
                break;
            }
            node = Node::And(Box::new(node), Box::new(self.unary(depth)?));
        }
        Ok(node)
    }
    fn unary(&mut self, depth: usize) -> Result<Node, String> {
        if depth > 32 {
            return Err("Search groups are nested too deeply".into());
        }
        let token = self
            .tokens
            .get(self.pos)
            .cloned()
            .ok_or("Enter a term after the operator")?;
        self.pos += 1;
        match token {
            Token::Not => Ok(Node::Not(Box::new(self.unary(depth + 1)?))),
            Token::Open => {
                let node = self.or(depth + 1)?;
                if !matches!(self.tokens.get(self.pos), Some(Token::Close)) {
                    return Err("Close the search group with )".into());
                }
                self.pos += 1;
                Ok(node)
            }
            Token::Atom {
                value,
                literal,
                quoted,
            } => self.atom(&value, literal, quoted).map(Node::Atom),
            _ => Err("Enter a term before this operator or parenthesis".into()),
        }
    }
    fn date(&mut self, text: &str) -> Result<NaiveDate, String> {
        let regional = if self.locale.to_lowercase().starts_with("en-us") {
            "%m/%d/%Y"
        } else {
            "%d/%m/%Y"
        };
        for format in ["%Y-%m-%d", "%Y/%m/%d", regional] {
            let parts: Vec<_> = text
                .split(if format.contains('-') { '-' } else { '/' })
                .collect();
            let year_index = if format.starts_with("%Y") { 0 } else { 2 };
            if parts.len() != 3
                || parts[year_index].len() != 4
                || !parts.iter().all(|s| s.chars().all(|c| c.is_ascii_digit()))
            {
                continue;
            }
            if let Ok(date) = NaiveDate::parse_from_str(text, format) {
                self.names_day = true;
                return Ok(date);
            }
        }
        Err(format!(
            "Invalid date «{text}». Use YYYY-MM-DD with a complete year"
        ))
    }
    fn start(&self, date: NaiveDate) -> Result<i64, String> {
        crate::domain::regional::day_start(date, &self.zone)
    }
    fn has_folder(&self, name: &str) -> bool {
        // One that a kept search looks in was there when it was kept, and may be empty now.
        let mut found = self.store.saved_searches.iter().any(|kept| names_folder(&kept.query, name));
        if !found {
            let read = self.store.emails.glances(None, |email| found |= normalized(email.folder) == name);
            self.store.emails.note(read);
        }
        found
    }
    fn atom(&mut self, raw: &str, literal: bool, quoted: bool) -> Result<Atom, String> {
        if literal || !raw.contains(':') {
            return Ok(Atom::Text(normalized_text(raw), quoted));
        }
        let text = normalized(raw);
        let (op, value) = text.split_once(':').unwrap();
        if value.is_empty() {
            return Err(format!("Enter a value after {op}:"));
        }
        match op {
            "from" | "to" | "cc" => {
                if value == "me" {
                    let names = self
                        .store
                        .accounts
                        .iter()
                        .filter(|a| self.account_id.is_none_or(|id| a.id == id))
                        .map(|a| normalized(&a.email))
                        .collect::<Vec<_>>()
                        .join("\n");
                    let names = format!("\n{names}");
                    Ok(Atom::Person(op.into(), names))
                } else {
                    Ok(Atom::Person(op.into(), value.into()))
                }
            }
            "subject" => Ok(Atom::Subject(value.replace(['’', '‘'], "'"))),
            "body" => Ok(Atom::Body(value.replace(['’', '‘'], "'"))),
            "filename" => Ok(Atom::Filename(value.replace(['’', '‘'], "'"))),
            "type" => {
                if !value
                    .chars()
                    .all(|c| c.is_ascii_alphanumeric() || matches!(c, '/' | '-' | '+' | '.'))
                {
                    return Err("Enter a file extension or MIME type".into());
                }
                let value = value.trim_start_matches('.');
                if value.is_empty() {
                    return Err("Enter a file extension or MIME type".into());
                }
                Ok(Atom::FileType(value.into()))
            }
            "before" | "after" | "on" => {
                let day = self.date(value)?;
                let start = self.start(day)?;
                let next = self.start(day.succ_opt().ok_or("Date is out of range")?)?;
                Ok(match op {
                    "before" => Atom::Date {
                        start: None,
                        end: Some(start),
                    },
                    "after" => Atom::Date {
                        start: Some(start),
                        end: None,
                    },
                    _ => Atom::Date {
                        start: Some(start),
                        end: Some(next),
                    },
                })
            }
            "between" => {
                let (from, until) = value
                    .split_once("..")
                    .ok_or("Use between:YYYY-MM-DD..YYYY-MM-DD")?;
                let from = self.date(from)?;
                let until = self.date(until)?;
                if from > until {
                    return Err("The start date is after the end date".into());
                }
                Ok(Atom::Date {
                    start: Some(self.start(from)?),
                    end: Some(self.start(until.succ_opt().ok_or("Date is out of range")?)?),
                })
            }
            "around" => {
                // A complete date may itself use slashes. Only split a radius if
                // the entire value is not already a valid date.
                let (date, radius) = if let Ok(date) = self.date(value) {
                    (date, 6i64)
                } else {
                    let (date, radius) = value
                        .rsplit_once('/')
                        .ok_or("Use around:YYYY-MM-DD or around:YYYY-MM-DD/6d")?;
                    let digits = radius.strip_suffix('d').ok_or_else(|| {
                        let corrected = if let Ok(days) = radius.parse::<u32>() {
                            Some(days)
                        } else {
                            let unit = radius.chars().last().unwrap_or(' ');
                            let multiplier = match unit {
                                'w' => 7,
                                'm' => 30,
                                'y' => 365,
                                _ => 0,
                            };
                            radius
                                .strip_suffix(unit)
                                .and_then(|digits| digits.parse::<u32>().ok())
                                .and_then(|n| n.checked_mul(multiplier))
                                .filter(|_| multiplier != 0)
                        };
                        match corrected.filter(|days| *days <= 365) {
                            Some(days) => format!("The radius must be in days. Use /{days}d"),
                            None => "The radius must be in days, for example /6d".into(),
                        }
                    })?;
                    let radius: i64 = digits
                        .parse()
                        .map_err(|_| "Enter a whole number of days from 0 to 365")?;
                    if !(0..=365).contains(&radius) {
                        return Err("The radius must be between 0 and 365 days".into());
                    }
                    (self.date(date)?, radius)
                };
                if self.center.is_none() {
                    self.center = Some(date);
                }
                let from = date
                    .checked_sub_signed(Duration::days(radius))
                    .ok_or("Date is out of range")?;
                let end = date
                    .checked_add_signed(Duration::days(radius + 1))
                    .ok_or("Date is out of range")?;
                Ok(Atom::Date {
                    start: Some(self.start(from)?),
                    end: Some(self.start(end)?),
                })
            }
            "newer_than" | "older_than" => {
                let unit = value
                    .chars()
                    .last()
                    .ok_or("Enter a duration, for example 7d")?;
                let digits = value.strip_suffix(unit).unwrap_or("");
                let count: i64 = digits.parse().map_err(
                    |_| "Invalid duration; use a positive whole number and d, w, m or y",
                )?;
                let multiplier = match unit {
                    'd' => 1,
                    'w' => 7,
                    'm' => 30,
                    'y' => 365,
                    _ => return Err("Duration unit must be d, w, m or y".into()),
                };
                if count < 0 {
                    return Err("Duration cannot be negative".into());
                }
                let span = count
                    .checked_mul(multiplier)
                    .and_then(|n| n.checked_mul(86_400))
                    .ok_or("Duration is too large")?;
                let threshold = self.now.checked_sub(span).ok_or("Duration is too large")?;
                Ok(if op == "newer_than" {
                    Atom::Date {
                        start: Some(threshold),
                        end: None,
                    }
                } else {
                    Atom::Date {
                        start: None,
                        end: Some(threshold),
                    }
                })
            }
            "has" => {
                if !matches!(
                    value,
                    "attachment" | "document" | "spreadsheet" | "presentation" | "reminder"
                ) {
                    return Err(format!("Unknown attachment filter «{value}»"));
                }
                Ok(Atom::Has(value.into()))
            }
            "is" => {
                if !matches!(
                    value,
                    "read"
                        | "unread"
                        | "starred"
                        | "pinned"
                        | "unreplied"
                        | "done"
                        | "task"
                        | "snoozed"
                ) {
                    return Err(format!("Unknown message state «{value}»"));
                }
                Ok(Atom::State(value.into()))
            }
            "category" => Category::from_key(value)
                .map(Atom::Category)
                .ok_or_else(|| format!("Unknown category «{value}»")),
            "label" | "tag" => Ok(Atom::Label(value.into())),
            "in" | "folder" => {
                if !matches!(
                    value,
                    "inbox"
                        | "sent"
                        | "archive"
                        | "spam"
                        | "trash"
                        | "anywhere"
                        | "tasks"
                        | "snoozed"
                ) && !self.has_folder(value)
                {
                    return Err(format!("Unknown folder «{value}»"));
                }
                Ok(Atom::Folder(value.into()))
            }
            "account" => {
                let ids: Vec<u32> = self
                    .store
                    .accounts
                    .iter()
                    .filter(|a| normalized(&a.email) == value || normalized(&a.name) == value)
                    .map(|a| a.id)
                    .collect();
                if ids.is_empty() {
                    return Err(format!("Unknown account «{value}»"));
                }
                Ok(Atom::Account(ids))
            }
            _ => Err(format!(
                "Unknown filter «{op}:». Put literal text in double quotes"
            )),
        }
    }
}

fn bounds(node: &Node) -> Result<(Option<i64>, Option<i64>), String> {
    match node {
        Node::Atom(Atom::Date { start, end }) => Ok((*start, *end)),
        Node::And(a, b) => {
            let (a_start, a_end) = bounds(a)?;
            let (b_start, b_end) = bounds(b)?;
            let start = match (a_start, b_start) {
                (Some(a), Some(b)) => Some(a.max(b)),
                (a, b) => a.or(b),
            };
            let end = match (a_end, b_end) {
                (Some(a), Some(b)) => Some(a.min(b)),
                (a, b) => a.or(b),
            };
            if start.zip(end).is_some_and(|(s, e)| s >= e) {
                return Err("These date periods do not overlap".into());
            }
            Ok((start, end))
        }
        Node::Or(a, b) => {
            bounds(a)?;
            bounds(b)?;
            Ok((None, None))
        }
        _ => Ok((None, None)),
    }
}

fn collect_words(node: &Node, semantic: bool, negative: bool, output: &mut Vec<String>) {
    match node {
        Node::Atom(Atom::Text(text, quoted)) if !negative && (!semantic || !quoted) => {
            output.push(text.clone())
        }
        Node::And(a, b) | Node::Or(a, b) => {
            collect_words(a, semantic, negative, output);
            collect_words(b, semantic, negative, output);
        }
        Node::Not(n) => collect_words(n, semantic, !negative, output),
        _ => {}
    }
}

/// The texts that a word index can be asked for, each with whether only the body counts.
fn collect_phrases(node: &Node, output: &mut Vec<(bool, String)>) {
    match node {
        Node::Atom(Atom::Text(text, _)) => output.push((false, text.clone())),
        Node::Atom(Atom::Body(text)) => output.push((true, text.clone())),
        Node::Not(node) => collect_phrases(node, output),
        Node::And(a, b) | Node::Or(a, b) => {
            collect_phrases(a, output);
            collect_phrases(b, output);
        }
        _ => {}
    }
}

/// `anywhere`, `trash` and `spam`, unless excluded.
fn opens_hidden(node: &Node) -> bool {
    match node {
        Node::Atom(Atom::Folder(name)) => matches!(name.as_str(), "anywhere" | "trash" | "spam"),
        Node::And(a, b) | Node::Or(a, b) => opens_hidden(a) || opens_hidden(b),
        _ => false,
    }
}
/// A message that only a query that names its folder finds.
fn is_hidden(email: &Email) -> bool {
    ["trash", "spam"].iter().any(|folder| email.folder.eq_ignore_ascii_case(folder))
}

fn person_matches(value: &str, name: &str, address: &str) -> bool {
    let address = normalized(address);
    // Draft recipients can be stored as `Name <address>`; compare the mailbox.
    let mailbox = address
        .rsplit_once('<')
        .map(|(_, a)| a.trim_end_matches('>').trim())
        .unwrap_or(address.trim());
    if value.contains('\n') {
        return value
            .lines()
            .filter(|v| !v.is_empty())
            .any(|v| mailbox == v);
    }
    if let Some(domain) = value.strip_prefix('@') {
        return mailbox.rsplit_once('@').is_some_and(|(_, d)| d == domain);
    }
    if value.contains('@') {
        return mailbox == value;
    }
    normalized(name).contains(value) || mailbox.split('@').next().unwrap_or("").contains(value)
}

fn text_metadata_matches(email: &Email, text: &str) -> bool {
    [&email.subject, &email.from_name, &email.from_addr]
        .iter()
        .any(|field| normalized_contains(field, text))
        || email
            .to
            .iter()
            .chain(&email.cc)
            .chain(&email.labels)
            .any(|field| normalized_contains(field, text))
        || pec::files(email)
            .any(|attachment| normalized_contains(&attachment.name, text))
}

fn atom_matches(atom: &Atom, email: &Email, now: i64, semantic: bool, negative: bool) -> bool {
    match atom {
        Atom::Text(text, quoted) => {
            if semantic && !quoted && !negative {
                return true;
            }
            text_metadata_matches(email, text)
                || normalized_contains(&email.body, text)
                || pec::files(email).any(|a| {
                    a.inline_text.as_ref()
                        .is_some_and(|t| normalized_contains(&t, text))
                })
                // Under an exclusion, unreadable content cannot establish
                // absence. Treat it as a possible match so NOT excludes it.
                || (negative && pec::files(email).any(|a| {
                    a.inline_text.as_ref().is_none_or(|t| t.trim().is_empty())
                }))
        }
        Atom::Person(field, value) => match field.as_str() {
            "from" => person_matches(value, &email.from_name, &email.from_addr),
            "to" => email.to.iter().any(|a| person_matches(value, "", a)),
            _ => email.cc.iter().any(|a| person_matches(value, "", a)),
        },
        Atom::Subject(value) => normalized_contains(&email.subject, value),
        Atom::Body(value) => normalized_contains(&email.body, value),
        Atom::Date { start, end } => {
            !email.date_missing
                && start.is_none_or(|t| email.date >= t)
                && end.is_none_or(|t| email.date < t)
        }
        Atom::Folder(value) => match value.as_str() {
            "anywhere" => true,
            "tasks" => email.is_task(),
            "snoozed" => email.is_snoozed(now),
            "sent" => super::conversation::View::Folder("Sent").holds(email, now),
            _ => normalized(&email.folder) == *value,
        },
        Atom::Account(ids) => ids.contains(&email.account_id),
        Atom::Has(value) => match value.as_str() {
            "attachment" => pec::files(email).next().is_some(),
            "reminder" => email.reminder_at.is_some(),
            "document" => pec::files(email).any(|a| {
                ["pdf", "docx", "doc", "txt"].contains(
                    &a.name
                        .rsplit('.')
                        .next()
                        .unwrap_or("")
                        .to_lowercase()
                        .as_str(),
                )
            }),
            "spreadsheet" => pec::files(email).any(|a| {
                ["xlsx", "xls", "csv"].contains(
                    &a.name
                        .rsplit('.')
                        .next()
                        .unwrap_or("")
                        .to_lowercase()
                        .as_str(),
                )
            }),
            "presentation" => pec::files(email).any(|a| {
                ["pptx", "ppt", "key"].contains(
                    &a.name
                        .rsplit('.')
                        .next()
                        .unwrap_or("")
                        .to_lowercase()
                        .as_str(),
                )
            }),
            _ => false,
        },
        Atom::State(value) => match value.as_str() {
            "read" => email.read,
            "unread" => !email.read,
            "starred" => email.starred,
            "pinned" => email.pinned,
            "unreplied" => !email.replied,
            "done" => email.done,
            "task" => email.is_task(),
            "snoozed" => email.is_snoozed(now),
            _ => false,
        },
        Atom::Category(value) => email.category == *value,
        Atom::Label(value) => email.labels.iter().any(|l| normalized(l) == *value),
        Atom::Filename(value) => pec::files(email)
            .any(|a| normalized_contains(&a.name, value)),
        Atom::FileType(value) => pec::files(email).any(|a| {
            normalized(&a.mime) == *value
                || a.name
                    .rsplit('.')
                    .next()
                    .is_some_and(|ext| normalized(ext) == *value)
                || match value.as_str() {
                    "pdf" => a.mime.eq_ignore_ascii_case("application/pdf"),
                    "image" => a.mime.starts_with("image/"),
                    "audio" => a.mime.starts_with("audio/"),
                    "video" => a.mime.starts_with("video/"),
                    _ => false,
                }
        }),
    }
}

/// Return both truth and a positive folder grant from the same satisfied branch.
/// This prevents `subject:x OR in:trash` from exposing unrelated spam.
fn evaluate(node: &Node, email: &Email, now: i64, semantic: bool, negative: bool) -> (bool, bool) {
    evaluate_as(node, email, now, semantic, negative, Trust::Nothing)
}

/// What the provider's search has already decided, in its own polarity; every
/// other predicate is checked on the metadata.
#[derive(Clone, Copy, PartialEq, Eq)]
enum Trust {
    Nothing,
    /// Text and body: this computer may not have them.
    Content,
    /// The provider searched the whole expression: it also knows recipient names and files, and
    /// matches words without accents. Folder, state and labels can have changed here.
    Sent,
}

fn evaluate_as(node: &Node, email: &Email, now: i64, semantic: bool, negative: bool, trust: Trust) -> (bool, bool) {
    match node {
        Node::All => (true, false),
        Node::Atom(Atom::Text(..) | Atom::Body(_)) if trust != Trust::Nothing => (!negative, false),
        Node::Atom(Atom::Subject(_) | Atom::Person(..) | Atom::Filename(_) | Atom::FileType(_)) if trust == Trust::Sent => (!negative, false),
        // The other kinds of file mean something else to the provider.
        Node::Atom(Atom::Has(kind)) if trust == Trust::Sent && kind == "attachment" && !files_known(email, email.attachments_unknown) => (!negative, false),
        Node::Atom(atom) => {
            let matches = atom_matches(atom, email, now, semantic, negative);
            let scope = !negative
                && matches
                && matches!(atom, Atom::Folder(v) if matches!(v.as_str(), "anywhere" | "trash" | "spam"));
            (matches, scope)
        }
        Node::Not(n) => (!evaluate_as(n, email, now, semantic, !negative, trust).0, false),
        Node::And(a, b) => {
            let a = evaluate_as(a, email, now, semantic, negative, trust);
            if !a.0 {
                return (false, false);
            }
            let b = evaluate_as(b, email, now, semantic, negative, trust);
            (b.0, b.0 && (a.1 || b.1))
        }
        Node::Or(a, b) => {
            let a = evaluate_as(a, email, now, semantic, negative, trust);
            if a.0 && (a.1 || !is_hidden(email)) {
                return a;
            }
            let b = evaluate_as(b, email, now, semantic, negative, trust);
            (a.0 || b.0, (a.0 && a.1) || (b.0 && b.1))
        }
    }
}

/// Each term of the top AND was sent on its own, so each is trusted on its own: a term
/// the provider could not be told in full (`is:task OR to:anna`) is checked here.
fn evaluate_server(node: &Node, email: &Email, now: i64) -> (bool, bool) {
    if let Node::And(a, b) = node {
        let a = evaluate_server(a, email, now);
        let b = evaluate_server(b, email, now);
        return (a.0 && b.0, a.0 && b.0 && (a.1 || b.1));
    }
    let trust = if super::search_remote::fully_translated(&part(node)) { Trust::Sent } else { Trust::Content };
    evaluate_as(node, email, now, false, false, trust)
}

/// What is known of a condition: a text or a file that is not here is unknown, never absent.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(super) enum Truth {
    False,
    Unknown,
    True,
}
impl Truth {
    pub(super) fn not(self) -> Self {
        match self {
            Self::False => Self::True,
            Self::Unknown => Self::Unknown,
            Self::True => Self::False,
        }
    }
    pub(super) fn and(self, other: Self) -> Self {
        match (self, other) {
            (Self::False, _) | (_, Self::False) => Self::False,
            (Self::True, Self::True) => Self::True,
            _ => Self::Unknown,
        }
    }
    pub(super) fn or(self, other: Self) -> Self {
        match (self, other) {
            (Self::True, _) | (_, Self::True) => Self::True,
            (Self::False, Self::False) => Self::False,
            _ => Self::Unknown,
        }
    }
    pub(super) fn content(matched: bool, partial: bool) -> Self {
        if matched {
            Self::True
        } else if partial {
            Self::Unknown
        } else {
            Self::False
        }
    }
}

impl ParsedQuery {
    pub fn parse(store: &Store, text: &str, now: i64) -> Result<Self, String> {
        Self::parse_scoped(store, text, now, None)
    }
    pub fn parse_scoped(
        store: &Store,
        text: &str,
        now: i64,
        account_id: Option<u32>,
    ) -> Result<Self, String> {
        let zone = if store.settings.time_zone.is_empty() { "UTC" } else { store.settings.time_zone.as_str() };
        let locale = if store.settings.locale.is_empty() { "en-US" } else { store.settings.locale.as_str() };
        Self::parse_regional(store, text, now, account_id, zone, locale)
    }
    /// Parses with the time zone and locale the caller resolved (the system ones when the
    /// settings leave them empty), without copying the store to put them in.
    pub fn parse_regional(
        store: &Store,
        text: &str,
        now: i64,
        account_id: Option<u32>,
        zone: &str,
        locale: &str,
    ) -> Result<Self, String> {
        let zone = if zone.is_empty() { "UTC".to_string() } else { zone.to_string() };
        let locale = if locale.is_empty() { "en-US".to_string() } else { locale.to_string() };
        let mut parser = Parser {
            tokens: lex(text)?,
            pos: 0,
            store,
            now,
            zone: zone.clone(),
            locale: locale.clone(),
            center: None,
            names_day: false,
            account_id,
        };
        let root = if parser.tokens.is_empty() {
            Node::All
        } else {
            parser.or(0)?
        };
        if parser.pos != parser.tokens.len() {
            return Err("Unexpected closing parenthesis".into());
        }
        bounds(&root)?;
        let root = prioritize_metadata(root);
        let mut words = Vec::new();
        collect_words(&root, false, false, &mut words);
        Ok(Self {
            opens_hidden: opens_hidden(&root),
            root,
            now,
            timezone: zone,
            locale,
            center: parser.center,
            names_day: parser.names_day,
            words,
        })
    }
    pub fn matches(&self, email: &Email, _store: &Store) -> bool {
        self.match_mode(email, false)
    }
    pub fn semantic_matches(&self, email: &Email, _store: &Store) -> bool {
        self.match_mode(email, true)
    }
    /// Indexed token/phrase predicates share the exact same Boolean and folder
    /// rules as source searches. The caller supplies an index, never source text.
    pub fn indexed_matches(
        &self,
        email: &Email,
        semantic: bool,
        lookup: &dyn Fn(Option<&str>, &str) -> bool,
    ) -> bool {
        self.verdict(email, semantic, lookup, email.search_index.partial) == Truth::True
    }
    /// What is known of `email` before its texts are looked at: `False` when a filter or an excluded
    /// word leaves it out. The words that a vector stands for are taken as found.
    pub(super) fn outline(&self, email: &Email) -> Truth {
        self.verdict(email, true, &|_, _| false, true)
    }
    /// Whether the filters let `email` in, whatever its words are.
    pub fn may_answer(&self, email: &Email) -> bool {
        match self.outline(email) {
            Truth::True => true,
            Truth::Unknown => !self.waits_for_files(email),
            Truth::False => false,
        }
    }
    /// Whether a condition asks for the files of `email`, and nobody has read yet which ones it has.
    pub(super) fn waits_for_files(&self, email: &Email) -> bool {
        fn asks(node: &Node) -> bool {
            match node {
                Node::All => false,
                Node::Atom(atom) => atom.asks_files(),
                Node::Not(node) => asks(node),
                Node::And(a, b) | Node::Or(a, b) => asks(a) || asks(b),
            }
        }
        !files_known(email, email.attachments_unknown) && asks(&self.root)
    }
    /// With `unknown_content`, text absent from headers, cache and `lookup` is
    /// unknown rather than absent: it can neither satisfy nor exclude a match.
    /// So is a file that the message may have (`files_known`).
    pub(super) fn verdict(
        &self,
        email: &Email,
        semantic: bool,
        lookup: &dyn Fn(Option<&str>, &str) -> bool,
        unknown_content: bool,
    ) -> Truth {
        fn visit(
            node: &Node,
            email: &Email,
            now: i64,
            semantic: bool,
            negative: bool,
            lookup: &dyn Fn(Option<&str>, &str) -> bool,
            unknown: bool,
        ) -> (Truth, bool) {
            match node {
                Node::All => (Truth::True, false),
                Node::Atom(atom) => {
                    let truth = match atom {
                        Atom::Text(_, quoted) if semantic && !quoted && !negative => Truth::True,
                        Atom::Text(text, _) => {
                            // Metadata remains known after source eviction and may
                            // change without changing the MIME hash (e.g. labels).
                            let metadata = text_metadata_matches(email, text);
                            let cached_source = !email.remote_only
                                && (normalized_contains(&email.body, text)
                                    || pec::files(email).any(|attachment| {
                                        attachment
                                            .inline_text
                                            .as_ref()
                                            .is_some_and(|body| normalized_contains(body, text))
                                    }));
                            Truth::content(
                                metadata || cached_source || lookup(None, text),
                                unknown,
                            )
                        }
                        Atom::Body(text) => Truth::content(
                            lookup(Some("body"), text)
                                || (!email.remote_only && normalized_contains(&email.body, text)),
                            unknown,
                        ),
                        _ => Truth::content(
                            atom_matches(atom, email, now, semantic, negative),
                            atom.asks_files() && !files_known(email, email.attachments_unknown),
                        ),
                    };
                    (
                        truth,
                        truth == Truth::True
                            && !negative
                            && matches!(atom, Atom::Folder(value) if matches!(value.as_str(), "anywhere" | "trash" | "spam")),
                    )
                }
                Node::Not(node) => (
                    visit(node, email, now, semantic, !negative, lookup, unknown).0.not(),
                    false,
                ),
                Node::And(a, b) => {
                    let a = visit(a, email, now, semantic, negative, lookup, unknown);
                    if a.0 == Truth::False {
                        return (Truth::False, false);
                    }
                    let b = visit(b, email, now, semantic, negative, lookup, unknown);
                    let truth = a.0.and(b.0);
                    (truth, truth == Truth::True && (a.1 || b.1))
                }
                Node::Or(a, b) => {
                    let a = visit(a, email, now, semantic, negative, lookup, unknown);
                    if a.0 == Truth::True && (a.1 || !is_hidden(email)) {
                        return a;
                    }
                    let b = visit(b, email, now, semantic, negative, lookup, unknown);
                    (
                        a.0.or(b.0),
                        (a.0 == Truth::True && a.1) || (b.0 == Truth::True && b.1),
                    )
                }
            }
        }
        let hidden = is_hidden(email);
        if hidden && !self.opens_hidden {
            return Truth::False;
        }
        // An incomplete index can prove presence but cannot prove absence.
        // Preserve Unknown inside its branch so known OR/AND predicates still
        // determine the result, rather than rejecting the entire expression.
        let (matched, scope) = visit(&self.root, email, self.now, semantic, false, lookup, unknown_content);
        match matched {
            // The branch that names the folder can still hold, if it waits for a text or a file.
            Truth::True if hidden && !scope => {
                if unknown_content && self.needs_content() || self.waits_for_files(email) { Truth::Unknown } else { Truth::False }
            }
            known => known,
        }
    }
    fn match_mode(&self, email: &Email, semantic: bool) -> bool {
        // A missing body is unknown, not an empty string, and so are files not read yet:
        // a negative predicate must not become true after cache eviction. Headers (sender,
        // recipients, subject, labels) stay known and still prove presence.
        if email.remote_only {
            return self.verdict(email, semantic, &|_, _| false, true) == Truth::True;
        }
        let (matched, scope) = evaluate(&self.root, email, self.now, semantic, false);
        matched && (!is_hidden(email) || scope)
    }
    /// Filters a result of the provider's search (`search_remote`): what the
    /// provider matched is trusted, the rest is checked on the metadata.
    pub fn server_result_matches(&self, email: &Email) -> bool {
        let (matched, scope) = evaluate_server(&self.root, email, self.now);
        matched && (!is_hidden(email) || scope)
    }
    /// The texts that a word index can be asked for, each once, with whether only the body counts.
    pub fn phrases(&self) -> Vec<(bool, String)> {
        let mut phrases = Vec::new();
        collect_phrases(&self.root, &mut phrases);
        phrases.sort_unstable();
        phrases.dedup();
        phrases
    }
    /// The order that `sort` names. By default the words decide, then the date the query is around.
    pub fn order(&self, sort: &str) -> Order {
        match sort {
            "newest" | "date" => Order::Newest,
            "oldest" => Order::Oldest,
            "nearest" | "closest" => Order::Nearest,
            _ if !self.words.is_empty() => Order::Relevance,
            "" if self.center.is_some() => Order::Nearest,
            _ => Order::Newest,
        }
    }
    pub fn words(&self) -> Vec<String> {
        self.words.clone()
    }
    pub fn semantic_words(&self) -> String {
        let mut words = Vec::new();
        collect_words(&self.root, true, false, &mut words);
        words.join(" ")
    }
    /// The same filters around any of `words` instead of all the free words. `None` when there are no words,
    /// or the query has no free ones beside its filters because it says itself how they combine.
    pub fn any_of(&self, words: &[String]) -> Option<Self> {
        fn terms<'a>(node: &'a Node, output: &mut Vec<&'a Node>) {
            match node {
                Node::And(a, b) => {
                    terms(a, output);
                    terms(b, output);
                }
                other => output.push(other),
            }
        }
        let mut all = Vec::new();
        terms(&self.root, &mut all);
        let filters: Vec<&Node> = all.iter().copied().filter(|node| !matches!(node, Node::Atom(Atom::Text(_, false)))).collect();
        if filters.len() == all.len() {
            return None;
        }
        let any = words
            .iter()
            .map(|word| Node::Atom(Atom::Text(normalized(word), false)))
            .reduce(|a, b| Node::Or(Box::new(a), Box::new(b)))?;
        let root = filters.into_iter().rev().fold(any, |rest, filter| Node::And(Box::new(filter.clone()), Box::new(rest)));
        let mut words = Vec::new();
        collect_words(&root, false, false, &mut words);
        Some(Self { root, words, ..self.clone() })
    }
    /// Whether the text itself sets a day of the calendar.
    pub fn names_day(&self) -> bool {
        self.names_day
    }
    /// Whether the text itself chooses the mailboxes.
    pub fn names_account(&self) -> bool {
        fn names(node: &Node) -> bool {
            match node {
                Node::Atom(Atom::Account(_)) => true,
                Node::Not(n) => names(n),
                Node::And(a, b) | Node::Or(a, b) => names(a) || names(b),
                _ => false,
            }
        }
        names(&self.root)
    }
    /// Whether complete body availability is needed to rule out a candidate.
    pub fn needs_content(&self) -> bool {
        needs_content(&self.root, false)
    }
    /// Whether there is nothing but words to find: the headers leave no message out, and nearly every text
    /// has to be looked at.
    pub(super) fn only_words(&self) -> bool {
        fn only(node: &Node) -> bool {
            match node {
                Node::Atom(Atom::Text(..) | Atom::Body(_)) => true,
                Node::And(a, b) | Node::Or(a, b) => only(a) && only(b),
                _ => false,
            }
        }
        only(&self.root)
    }
    /// Free text can match attachment contents, including under an exclusion.
    pub fn needs_attachment_content(&self) -> bool {
        needs_content(&self.root, true)
    }
    pub fn range(&self) -> Option<(i64, i64)> {
        let (a, b) = bounds(&self.root).ok()?;
        a.zip(b)
    }
    pub fn around_center(&self) -> Option<i64> {
        self.center
            .and_then(|d| crate::domain::regional::day_start(d, &self.timezone).ok())
    }
    fn distance(&self, timestamp: i64) -> i64 {
        let Some(center) = self.center else {
            return 0;
        };
        let Ok(zone) = self.timezone.parse::<chrono_tz::Tz>() else {
            return 0;
        };
        Utc.timestamp_opt(timestamp, 0)
            .single()
            .map(|t| {
                (t.with_timezone(&zone).date_naive() - center)
                    .num_days()
                    .abs()
            })
            .unwrap_or(i64::MAX)
    }
    pub fn date_distance(&self, timestamp: i64) -> i64 {
        self.distance(timestamp)
    }
}

/// A read-only view of the parsed tree, for translations to other search
/// languages (the Gmail search of `search_remote`). `Node` and `Atom` stay private.
#[derive(Clone, Debug, PartialEq)]
pub enum QueryPart<'a> {
    All,
    Text { value: &'a str, exact: bool },
    /// `value` is `None` for `from:me`, `to:me`, `cc:me` (the user's own accounts).
    Person { field: &'a str, value: Option<&'a str> },
    Subject(&'a str),
    Body(&'a str),
    Date { start: Option<i64>, end: Option<i64> },
    Folder(&'a str),
    Label(&'a str),
    Has(&'a str),
    Filename(&'a str),
    FileType(&'a str),
    State(&'a str),
    /// A predicate that only exists on this computer (`category:`, `account:`).
    Local,
    Not(Box<QueryPart<'a>>),
    And(Box<QueryPart<'a>>, Box<QueryPart<'a>>),
    Or(Box<QueryPart<'a>>, Box<QueryPart<'a>>),
}

fn part(node: &Node) -> QueryPart<'_> {
    match node {
        Node::All => QueryPart::All,
        Node::Not(n) => QueryPart::Not(Box::new(part(n))),
        Node::And(a, b) => QueryPart::And(Box::new(part(a)), Box::new(part(b))),
        Node::Or(a, b) => QueryPart::Or(Box::new(part(a)), Box::new(part(b))),
        Node::Atom(atom) => match atom {
            Atom::Text(value, exact) => QueryPart::Text { value, exact: *exact },
            Atom::Person(field, value) => QueryPart::Person {
                field,
                value: (!value.starts_with('\n')).then_some(value.as_str()),
            },
            Atom::Subject(v) => QueryPart::Subject(v),
            Atom::Body(v) => QueryPart::Body(v),
            Atom::Date { start, end } => QueryPart::Date { start: *start, end: *end },
            Atom::Folder(v) => QueryPart::Folder(v),
            Atom::Label(v) => QueryPart::Label(v),
            Atom::Has(v) => QueryPart::Has(v),
            Atom::Filename(v) => QueryPart::Filename(v),
            Atom::FileType(v) => QueryPart::FileType(v),
            Atom::State(v) => QueryPart::State(v),
            Atom::Category(_) | Atom::Account(_) => QueryPart::Local,
        },
    }
}

fn top_accounts(node: &Node, output: &mut Option<Vec<u32>>) {
    match node {
        Node::And(a, b) => {
            top_accounts(a, output);
            top_accounts(b, output);
        }
        Node::Atom(Atom::Account(ids)) => {
            *output = Some(match output.take() {
                Some(previous) => previous.into_iter().filter(|id| ids.contains(id)).collect(),
                None => ids.clone(),
            });
        }
        _ => {}
    }
}

impl ParsedQuery {
    /// The tree as a read-only view.
    pub fn tree(&self) -> QueryPart<'_> {
        part(&self.root)
    }
    /// The accounts an `account:` filter at the top level allows; `None` means all.
    pub fn accounts(&self) -> Option<Vec<u32>> {
        let mut output = None;
        top_accounts(&self.root, &mut output);
        output
    }
}

/// AND is commutative: evaluate inexpensive metadata before content scans.
fn prioritize_metadata(node: Node) -> Node {
    match node {
        Node::And(a, b) => {
            let a = prioritize_metadata(*a);
            let b = prioritize_metadata(*b);
            if needs_content(&a, false) && !needs_content(&b, false) {
                Node::And(Box::new(b), Box::new(a))
            } else {
                Node::And(Box::new(a), Box::new(b))
            }
        }
        Node::Or(a, b) => Node::Or(
            Box::new(prioritize_metadata(*a)),
            Box::new(prioritize_metadata(*b)),
        ),
        Node::Not(node) => Node::Not(Box::new(prioritize_metadata(*node))),
        other => other,
    }
}

fn needs_content(node: &Node, attachments_only: bool) -> bool {
    match node {
        Node::Atom(Atom::Text(..)) => true,
        Node::Atom(Atom::Body(_)) => !attachments_only,
        Node::Not(n) => needs_content(n, attachments_only),
        Node::And(a, b) | Node::Or(a, b) => {
            needs_content(a, attachments_only) || needs_content(b, attachments_only)
        }
        _ => false,
    }
}

/// The messages of `store` that answer `text`, looked for in the texts that they carry. All filtering,
/// including the selected account, precedes ranking and pagination.
pub fn execute(
    store: &Store,
    text: &str,
    account_id: Option<u32>,
    now: i64,
    sort: &str,
) -> Result<Vec<u64>, String> {
    let query = ParsedQuery::parse_scoped(store, text, now, account_id)?;
    let search = retrieval::Search { store, query: &query, account: account_id, words: &Default::default(), text: &|_| None };
    let found = search.run(query.order(sort), false).map_err(|error| error.0)?;
    Ok(found.matches.into_iter().map(|found| found.id).collect())
}

#[cfg(test)]
mod indexed_match_tests {
    use super::*;
    use crate::model::Attachment;

    fn fixture() -> (Store, Email) {
        let mut store = Store::default();
        store.settings.time_zone = "UTC".into();
        store.settings.locale = "en-US".into();
        let email = Email {
            subject: "urgent invoice".into(),
            from_addr: "alice@example.com".into(),
            folder: "Inbox".into(),
            remote_only: true,
            ..Default::default()
        };
        (store, email)
    }

    fn indexed(store: &Store, email: &Email, query: &str, semantic: bool) -> bool {
        ParsedQuery::parse(store, query, 0)
            .unwrap()
            .indexed_matches(email, semantic, &|_, text| text == "needle")
    }

    #[test]
    fn a_text_is_decided_without_normalizing_it_only_when_that_changes_nothing() {
        for c in '\u{80}'..=char::MAX {
            let plain = normalized_text(&c.to_string()).contains(|c: char| c.is_ascii_alphanumeric());
            assert_eq!(plain, BECOME_PLAIN.contains(&c), "{c:?}");
        }
        let texts = [
            "Città di Cefalù", "Citta\u{300} vecchia", "L’Aquila è qui", "20 \u{212a}m", "\u{130}stanbul è", "PERCHÉ no", "Perche\u{301}",
            "perche\u{301} e perche", "di più", "PIÙ", "piu\u{300}", "più\u{323}", "e\u{301}", "è", "",
        ];
        let needles = [
            "città", "citta", "l'aquila", "aquila", "20 km", "km", "i\u{307}stanbul", "stanbul", "perché", "perche", "perch", "più", "piu", "pi",
            "è", "' è", "'", "\u{301}", "e", "manca", "",
        ];
        for text in texts {
            for needle in needles {
                assert_eq!(normalized_contains(text, needle), normalized_text(text).contains(needle), "{text:?} {needle:?}");
            }
        }
    }

    #[test]
    fn online_mail_uses_current_labels_in_positive_and_negative_text_queries() {
        let (store, mut email) = fixture();
        email.labels = vec!["projectz".into()];
        assert!(indexed(&store, &email, "projectz", false));
        assert!(indexed(&store, &email, "\"projectz\"", false));
        assert!(!indexed(&store, &email, "-projectz", false));
        assert!(!indexed(&store, &email, "-projectz", true));
        assert!(indexed(&store, &email, "-cancelled", false));
        // A label edit changes metadata without rebuilding the MIME index.
        email.labels.clear();
        assert!(!indexed(&store, &email, "projectz", false));
        assert!(indexed(&store, &email, "-projectz", false));
        assert!(indexed(&store, &email, "invoice", false));
    }

    #[test]
    fn partial_content_does_not_cancel_a_known_true_or_branch() {
        let (store, mut email) = fixture();
        email.search_index.partial = true;
        for remote_only in [true, false] {
            email.remote_only = remote_only;
            assert!(indexed(
                &store,
                &email,
                "subject:urgent OR (needle -cancelled)",
                false
            ));
            assert!(indexed(
                &store,
                &email,
                "(needle -cancelled) OR subject:urgent",
                false
            ));
            assert!(indexed(
                &store,
                &email,
                "subject:urgent OR -body:cancelled",
                false
            ));
            assert!(!indexed(
                &store,
                &email,
                "subject:other AND -body:cancelled",
                false
            ));
        }
        // Negating a branch proved false by its metadata is also definite.
        // This grammar spells negation with '-', not the literal word NOT.
        assert!(indexed(
            &store,
            &email,
            "-(cancelled AND from:bob@example.com)",
            false
        ));
    }

    #[test]
    fn missing_partial_content_cannot_prove_absence() {
        let (store, mut email) = fixture();
        email.search_index.partial = true;
        assert!(!indexed(&store, &email, "needle -cancelled", false));
        assert!(!indexed(&store, &email, "needle -cancelled", true));
        assert!(!indexed(&store, &email, "-cancelled", false));
        assert!(!indexed(&store, &email, "-body:cancelled", false));
        assert!(!indexed(&store, &email, "-(-cancelled)", false));
        assert!(indexed(&store, &email, "needle", false));
        email.labels = vec!["cancelled".into()];
        assert!(!indexed(&store, &email, "-cancelled", false));
    }

    #[test]
    fn semantic_concepts_still_use_vectors_but_exact_phrases_require_presence() {
        let (store, mut email) = fixture();
        email.search_index.partial = true;
        assert!(indexed(&store, &email, "travel", true));
        assert!(!indexed(&store, &email, "travel", false));
        assert!(!indexed(&store, &email, "\"travel\"", true));
        assert!(!indexed(&store, &email, "\"travel\"", false));
        assert!(indexed(&store, &email, "\"needle\"", true));
    }

    #[test]
    fn unknown_branches_do_not_grant_hidden_folder_access() {
        let (store, mut email) = fixture();
        email.search_index.partial = true;
        email.folder = "Spam".into();
        assert!(!indexed(
            &store,
            &email,
            "subject:urgent OR in:trash",
            false
        ));
        assert!(!indexed(
            &store,
            &email,
            "subject:urgent OR -cancelled",
            false
        ));
        assert!(!indexed(&store, &email, "in:spam AND -cancelled", false));
        assert!(indexed(&store, &email, "in:spam OR -cancelled", false));
        assert!(indexed(&store, &email, "-cancelled OR in:spam", false));
        assert!(indexed(
            &store,
            &email,
            "subject:urgent AND in:anywhere",
            false
        ));
        email.folder = "Trash".into();
        assert!(!indexed(&store, &email, "subject:urgent OR in:spam", false));
        assert!(indexed(&store, &email, "-cancelled OR in:trash", false));
    }

    #[test]
    fn files_not_read_yet_leave_a_condition_open() {
        let (store, mut email) = fixture();
        email.attachments_unknown = true;
        let known = |email: &Email, text: &str| ParsedQuery::parse(&store, text, 0).unwrap().outline(email);
        for text in ["type:pdf", "-type:pdf", "filename:needle", "has:attachment", "from:alice@example.com -has:document"] {
            assert_eq!(known(&email, text), Truth::Unknown, "{text}");
        }
        assert_eq!(known(&email, "from:bob@example.com type:pdf"), Truth::False);
        assert_eq!(known(&email, "from:alice@example.com OR type:pdf"), Truth::True);
        assert_eq!(known(&email, "has:reminder"), Truth::False);
        email.folder = "Trash".into();
        assert_eq!(known(&email, "subject:urgent OR (in:trash type:pdf)"), Truth::Unknown, "the branch that opens the bin can still hold");
    }

    #[test]
    fn cached_source_remains_searchable_without_inventing_unknown_attachment_matches() {
        let (store, mut email) = fixture();
        email.remote_only = false;
        email.body = "cached full body".into();
        email.attachments.push(Attachment {
            name: "report.pdf".into(),
            ..Default::default()
        });
        assert!(indexed(&store, &email, "\"cached full body\"", false));
        assert!(indexed(&store, &email, "body:cached", false));
        assert!(indexed(&store, &email, "-cancelled", false));
        assert!(
            ParsedQuery::parse(&store, "\"cached full body\"", 0)
                .unwrap()
                .matches(&email, &store)
        );
    }
}
