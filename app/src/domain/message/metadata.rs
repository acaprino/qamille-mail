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
    /// bytes in 76 characters followed by CRLF. Quoted printable varies.
    pub(crate) fn from_wire(octets: u32, base64: bool) -> Self {
        let n = u64::from(octets);
        Self::Estimate(if base64 { n * 57 / 78 } else { n })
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
    /// Parser ordinals are depth first. Each child starts a contiguous
    /// subtree. An attached message starts a new numbering of its own.
    pub fn section(self) -> Vec<u32> {
        if self.index == 0 {
            return vec![1];
        }
        let mut path = Vec::new();
        let mut parent = 0;
        while parent < self.index {
            let Some(children) = self.message.parts.get(parent).and_then(|part| part.sub_parts()) else {
                return Vec::new();
            };
            let n = children.partition_point(|&id| id as usize <= self.index);
            if n == 0 || children[n - 1] as usize <= parent {
                // Incomplete tree. Do not invent a section for a broken part.
                return Vec::new();
            }
            path.push(n as u32);
            parent = children[n - 1] as usize;
        }
        path
    }

    pub fn info(self) -> FileInfo {
        let mime = self.mime();
        FileInfo::new(
            self.section(), self.name_for(&mime), mime, self.content_id(),
            Size::Exact(self.bytes().len() as u64),
        )
    }
}
