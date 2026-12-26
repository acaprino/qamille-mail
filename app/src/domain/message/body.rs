//! Read the alternatives in this envelope. Explicit HTML attachments
//! must never replace a message's body.
use super::Message;
use mail_parser::{MessagePart, PartKind};
use std::borrow::Cow;

fn named_alternative(part: MessagePart<'_>) -> bool {
    matches!(part.kind(), PartKind::Html)
        && part.attachment_name().is_some()
        && !part.content_disposition().is_some_and(|d| d.is_attachment())
        && part.parent().is_some_and(|p| p.is_content_type("multipart", "alternative"))
}

impl Message<'_> {
    /// A named page may be absent from the parser's list of alternatives.
    /// Only a genuine HTML part permits rendering the HTML version.
    pub(super) fn original_html(&self) -> Option<Cow<'_, str>> {
        let root = self.inner.root();
        if root.html_body().any(|p| matches!(p.kind(), PartKind::Html)) {
            let mut parts = root.html_bodies().filter(|s| !s.trim().is_empty());
            let first = parts.next()?;
            return Some(parts.fold(first, |mut body, next| {
                body.to_mut().push('\n');
                body.to_mut().push_str(&next);
                body
            }));
        }
        root.parts().find(|p| named_alternative(*p))?.text()
    }

    pub(super) fn bodies(&self) -> (String, String) {
        let html = self.original_html().map(Cow::into_owned).unwrap_or_default();
        let mut body = String::new();
        for part in self.inner.root().text_body() {
            let Some((text, _)) = part.text_checked() else { continue };
            if text.trim().is_empty() { continue; }
            if !body.is_empty() { body.push('\n'); }
            if matches!(part.kind(), PartKind::Html) {
                body.push_str(&mail_parser::html_to_text(&text));
            } else {
                body.push_str(&text);
            }
        }
        if body.trim().is_empty() && !html.is_empty() {
            body = crate::domain::text::html_to_text(&html);
        }
        (body, html)
    }
}
