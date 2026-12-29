//! Shared file descriptors for a complete message and a server's listing.
//! A section belongs to the source that numbered it. Never persist it as a file ID.
use super::{Part, is_message};
use crate::model::Attachment;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Size {
    Estimate(u64),
    Exact(u64),
}

impl Size {
    pub fn bytes(self) -> u64 {
        match self {
            Self::Estimate(n) | Self::Exact(n) => n,
        }
    }

    /// The server counts transport bytes. A usual base64 line encodes 57
    /// bytes in 76 characters followed by CRLF, and fewer than 4 characters
    /// hold none: an empty file may travel as one CRLF. Quoted printable varies.
    pub(crate) fn from_wire(octets: u32, base64: bool) -> Self {
        let n = u64::from(octets);
        Self::Estimate(if !base64 { n } else if n < 4 { 0 } else { n * 57 / 78 })
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum FileRole {
    InlinePicture,
    AttachedMessage,
    Attachment,
}

#[derive(Debug, PartialEq, Eq)]
pub struct FileInfo {
    pub section: Vec<u32>,
    pub name: String,
    pub mime: String,
    pub content_id: Option<String>,
    pub role: FileRole,
    pub size: Size,
}

impl FileInfo {
    pub(crate) fn new(
        section: Vec<u32>,
        name: String,
        mime: String,
        content_id: Option<&str>,
        size: Size,
    ) -> Self {
        let content_id = content_id.map(|id| id.trim().trim_matches(['<', '>']))
            .filter(|id| !id.is_empty()).map(str::to_owned);
        let role = if is_message(&name, &mime) {
            FileRole::AttachedMessage
        } else if mime.starts_with("image/") && content_id.is_some() {
            FileRole::InlinePicture
        } else {
            FileRole::Attachment
        };
        Self { section, name, mime, content_id, role, size }
    }

    pub(crate) fn attachment(self, id: u64) -> Attachment {
        Attachment {
            id,
            name: self.name,
            mime: self.mime,
            size: self.size.bytes(),
            ..Default::default()
        }
    }
}

impl Part<'_> {
    /// IMAP numbers direct children starting at one. The root of a
    /// single-part message is section 1. Never count descendants of an EML.
    pub fn section(self) -> Vec<u32> {
        let mut path = Vec::new();
        let mut child = self.part;
        while let Some(parent) = child.parent() {
            let Some(pos) = parent.children().position(|p| p.id() == child.id()) else {
                return Vec::new();
            };
            path.push(pos as u32 + 1);
            child = parent;
        }
        if path.is_empty() { path.push(1); }
        path.reverse();
        path
    }

    pub fn info(self) -> FileInfo {
        self.descriptor(self.section())
    }

    pub(super) fn descriptor(self, section: Vec<u32>) -> FileInfo {
        let mime = self.mime();
        FileInfo::new(
            section, self.name_for(&mime), mime, self.content_id(),
            Size::Exact(self.bytes().len() as u64),
        )
    }
}
