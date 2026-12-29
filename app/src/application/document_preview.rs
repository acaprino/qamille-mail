//! Read-only visual previews for mail attachments. The pages are rendered in the
//! WebView by the embedded ArtCraft WebAssembly engines; this service only hands over bytes.
use super::{AppError, AppResult, document_preview_ports::{content_type, visual_extension}, mail::MailService};

#[derive(Clone)]
pub struct DocumentPreviewService {
    mail: MailService,
}

impl DocumentPreviewService {
    pub fn new(mail: MailService) -> Self {
        Self { mail }
    }
    /// Name and raw bytes of any attachment, or of a document nested inside an attached message,
    /// for saving it to disk.
    pub fn file_to_save(
        &self,
        email_id: u64,
        attachment_id: u64,
        path: &[u32],
    ) -> AppResult<(String, Vec<u8>)> {
        let attachment = self.mail.attached_document(email_id, attachment_id, path)?;
        Ok((attachment.name, attachment.bytes))
    }
    /// Kind (`pdf`, `docx`, `xlsx`, `pptx`, `image`) and raw bytes of an attachment (`path` empty) or of a
    /// document nested inside an attached message (see `domain::attached_message`), by its name or, when
    /// that does not say it, by its first bytes. Other types answer `preview_unsupported`, and a file of 0 bytes
    /// `empty_file`, whatever its name.
    pub fn document_source(
        &self,
        email_id: u64,
        attachment_id: u64,
        path: &[u32],
    ) -> AppResult<(&'static str, Vec<u8>)> {
        let attachment = self.mail.shown_document(email_id, attachment_id, path)?;
        let kind = visual_extension(&attachment.name)
            .or_else(|| content_type(&attachment.bytes).map(|mime| if mime == "application/pdf" { "pdf" } else { "image" }));
        let Some(kind) = kind else {
            return Err(AppError::new(
                "preview_unsupported",
                "No visual preview is available for this file type.",
            ));
        };
        if attachment.bytes.len() as u64 > crate::rules::ATTACHMENT_CAP_BYTES {
            return Err(AppError::validation("File is larger than 25 MB."));
        }
        Ok((kind, attachment.bytes))
    }
}
