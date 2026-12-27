//! Only fields consumed by the mail adapters are retained.
use super::syntax::{self, AttributeValue as Value, BodyStructure, MessageSection, SectionPath};
use std::borrow::Cow;

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Flag { Seen, Flagged, Answered }

#[derive(Debug)]
pub struct Fetch {
    pub uid: Option<u32>,
    pub size: Option<u32>,
    flags: Vec<Flag>,
    pub(super) attributes: Vec<Value<'static>>,
}
impl Fetch {
    pub(super) fn new(values: Vec<Value<'_>>) -> Self {
        let mut result = Self { uid: None, size: None, flags: Vec::new(), attributes: Vec::new() };
        for value in values {
            match value {
                Value::Uid(uid) => result.uid = Some(uid),
                Value::Rfc822Size(size) => result.size = Some(size),
                Value::Flags(flags) => {
                    for flag in flags {
                        match flag.to_ascii_lowercase().as_str() {
                            "\\seen" => result.flags.push(Flag::Seen),
                            "\\flagged" => result.flags.push(Flag::Flagged),
                            "\\answered" => result.flags.push(Flag::Answered),
                            _ => {}
                        }
                    }
                }
                field => result.attributes.push(field.into_owned()),
            }
        }
        result
    }
    pub fn flags(&self) -> &[Flag] { &self.flags }
    pub fn header(&self) -> Option<&[u8]> {
        self.attributes.iter().find_map(|value| match value {
            Value::Rfc822Header(data) |
            Value::BodySection { section: Some(SectionPath::Full(MessageSection::Header)), data, .. } => data.as_deref(),
            _ => None,
        })
    }
    pub fn body(&self) -> Option<&[u8]> {
        self.attributes.iter().find_map(|value| match value {
            Value::Rfc822(data) | Value::BodySection { section: None, data, .. } => data.as_deref(),
            _ => None,
        })
    }
    pub fn section(&self, wanted: &SectionPath) -> Option<&[u8]> {
        self.attributes.iter().find_map(|value| match value {
            Value::BodySection { section: Some(path), data, .. } if path == wanted => data.as_deref(),
            _ => None,
        })
    }
    pub fn bodystructure(&self) -> Option<&BodyStructure<'_>> {
        self.attributes.iter().find_map(|value| match value {
            Value::BodyStructure(body) => Some(body),
            _ => None,
        })
    }
    pub fn internal_date(&self) -> Option<chrono::DateTime<chrono::FixedOffset>> {
        self.attributes.iter().find_map(|value| match value {
            Value::InternalDate(date) => chrono::DateTime::parse_from_str(date.trim(), "%e-%b-%Y %H:%M:%S %z").ok(),
            _ => None,
        })
    }
}

#[derive(Debug)]
pub enum NameAttribute {
    NoSelect,
    Standard(&'static str),
    Custom(Cow<'static, str>),
}
#[derive(Debug)]
pub struct Name {
    name: String,
    delimiter: Option<String>,
    attributes: Vec<NameAttribute>,
}
impl Name {
    pub(super) fn new(data: syntax::MailboxListData<'_>) -> Self {
        use syntax::NameAttribute as A;
        use NameAttribute::{Custom, NoSelect};
        let attributes = data.name_attributes.into_iter().filter_map(|attr| Some(match attr {
            A::NoSelect => NoSelect,
            A::NoInferiors => NameAttribute::Standard("\\NoInferiors"),
            A::Marked => NameAttribute::Standard("\\Marked"),
            A::Unmarked => NameAttribute::Standard("\\Unmarked"),
            A::All => Custom("\\All".into()),
            A::Archive => Custom("\\Archive".into()),
            A::Drafts => Custom("\\Drafts".into()),
            A::Flagged => Custom("\\Flagged".into()),
            A::Junk => Custom("\\Junk".into()),
            A::Sent => Custom("\\Sent".into()),
            A::Trash => Custom("\\Trash".into()),
            A::Extension(value) => Custom(value.into_owned().into()),
            _ => return None,
        })).collect();
        Self { name: data.name.into_owned(), delimiter: data.delimiter.map(Cow::into_owned), attributes }
    }
    pub fn name(&self) -> &str { &self.name }
    pub fn delimiter(&self) -> Option<&str> { self.delimiter.as_deref() }
    pub fn attributes(&self) -> &[NameAttribute] { &self.attributes }
}

pub struct Capabilities(pub(super) Vec<String>);
impl Capabilities {
    pub fn values(&self) -> &[String] { &self.0 }
    pub fn has_str(&self, wanted: &str) -> bool {
        self.0.iter().any(|value| value.eq_ignore_ascii_case(wanted))
    }
}
