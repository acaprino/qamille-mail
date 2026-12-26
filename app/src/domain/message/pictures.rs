//! Inline images belong to the HTML version of a message.
use lettre::message::{Attachment, MultiPart, SinglePart, header::ContentType};

/// Also used to omit our inline images from the sent-copy fingerprint.
pub(super) const PICTURE_ID: &str = "qamille-picture-";

struct Picture {
    id: String,
    name: String,
    mime: ContentType,
    bytes: Vec<u8>,
}

/// The picture of an attribute value such as `data:image/png;base64,...`.
fn embedded_picture(value: &str) -> Option<Picture> {
    use sha2::{Digest, Sha256};
    let (mime, data) = value.strip_prefix("data:")?.split_once(";base64,")?;
    let kind = mime.strip_prefix("image/")?.split(['+', ';']).next()?;
    let bytes = super::decode_web_base64(data)?;
    Some(Picture {
        id: format!("{PICTURE_ID}{:x}@qamille.local", Sha256::digest(&bytes)),
        name: format!("image.{kind}"),
        mime: ContentType::parse(mime).ok()?,
        bytes,
    })
}

/// The HTML with every embedded picture replaced by a `cid:` address, and the pictures, each once.
fn detach_pictures(html: &str) -> (String, Vec<Picture>) {
    const START: &str = "data:image/";
    let mut text = String::new();
    let mut pictures = Vec::new();
    let mut seen = std::collections::HashSet::new();
    let mut rest = html;
    while let Some(at) = rest.find(START) {
        let (before, value) = rest.split_at(at);
        text.push_str(before);
        let quote = before.chars().next_back().filter(|c| matches!(c, '"' | '\''));
        let value = quote
            .filter(|_| before[..before.len() - 1].ends_with("src=") && before.rfind('<') > before.rfind('>'))
            .and_then(|quote| value.split_once(quote))
            .map(|(value, _)| value);
        match value.and_then(|value| Some((value.len(), embedded_picture(value)?))) {
            Some((length, picture)) => {
                text.push_str("cid:");
                text.push_str(&picture.id);
                if seen.insert(picture.id.clone()) {
                    pictures.push(picture);
                }
                rest = &rest[at + length..];
            }
            None => {
                text.push_str(START);
                rest = &rest[at + START.len()..];
            }
        }
    }
    text.push_str(rest);
    (text, pictures)
}

/// Drafts keep their editable data URLs. For delivery each unique image
/// travels once, related to the HTML version only.
pub(super) fn alternative(plain: String, html: &str, detach: bool) -> MultiPart {
    if !detach {
        return MultiPart::alternative_plain_html(plain, html.to_owned());
    }
    let (html, pictures) = detach_pictures(html);
    if pictures.is_empty() {
        return MultiPart::alternative_plain_html(plain, html);
    }
    let mut related = MultiPart::related().singlepart(SinglePart::html(html));
    for picture in pictures {
        let inline = Attachment::new_inline_with_name(picture.id, picture.name);
        related = related.singlepart(inline.body(picture.bytes, picture.mime));
    }
    MultiPart::alternative().singlepart(SinglePart::plain(plain)).multipart(related)
}
