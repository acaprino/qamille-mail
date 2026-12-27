//! What a person may have forgotten, asked once before a message leaves: a promised file, the subject. It reads the
//! saved draft only and follows fixed rules, so the same draft always gives the same answer.
use super::model::{BodyFormat, Draft};
use super::outbox::SendWarning;
use super::richdoc::RichDoc;
use super::richtext;

/// The version of the two lists below. It goes up with every change to them, together with their examples in
/// `app/tests/send_review.rs` and in `docs/posta-uso-quotidiano.md`.
pub const EXPRESSIONS_VERSION: u32 = 1;

/// Words that promise a file. «allego» alone covers «ti allego» and «vi allego»; `FILE` is a file name.
const PROMISES: [&str; 8] = [
    // Italian
    "in allegato", "allego", "trovi allegato", "vedi <file>",
    // English
    "please find attached", "i ve attached", "see attached", "see <file>",
];
/// Words that say there is none: they silence their own sentence and no other.
const DENIALS: [&str; 6] = [
    // Italian
    "nessun allegato", "senza allegati", "non allego", "non ti allego", "non vi allego",
    // English
    "no attachments",
];
const FILE: &str = "<file>";
const FILE_EXTENSIONS: [&str; 5] = ["pdf", "docx", "xlsx", "pptx", "zip"];
const PICTURE_EXTENSIONS: [&str; 7] = ["png", "jpg", "jpeg", "gif", "webp", "bmp", "svg"];

/// Between two words that do not follow each other: a comma, an address, a hyphen.
const GAP: &str = "";
/// The marks the app writes before the subject of a message born from another one (`application::drafts`).
pub const REPLY_MARK: &str = "Re:";
pub const FORWARD_MARK: &str = "Fwd:";

/// Whether a reply has kept the subject of the message it answers, the marks before them aside.
pub fn same_subject(source: &str, reply: &str) -> bool {
    fn bare(subject: &str) -> &str {
        let mut subject = subject.trim();
        while let Some(mark) = [REPLY_MARK, FORWARD_MARK].into_iter()
            .find(|mark| subject.get(..mark.len()).is_some_and(|start| start.eq_ignore_ascii_case(mark))) {
            subject = subject[mark.len()..].trim_start();
        }
        subject
    }
    // The words shown for a message without a subject are nobody's subject.
    let source = if source == super::message::NO_SUBJECT { "" } else { source };
    bare(source) == bare(reply)
}

/// The warnings of every account, always in the same order.
pub fn warnings(draft: &Draft) -> Vec<SendWarning> {
    let mut warnings = Vec::new();
    if !has_file(draft) && promises_file(&authored(draft)) {
        warnings.push(SendWarning::MissingAttachment);
    }
    if missing_subject(draft) {
        warnings.push(SendWarning::MissingSubject);
    }
    warnings
}

/// A draft that comes from the provider keeps the pictures of its text among its files, and its text asks for them with
/// `cid:`: that many pictures are no file of their own, like a logo in the signature.
fn has_file(draft: &Draft) -> bool {
    if draft.format != BodyFormat::Html {
        return !draft.attachments.is_empty();
    }
    let body = draft.body.to_ascii_lowercase();
    let shown: std::collections::HashSet<&str> = body.split("src=").skip(1)
        .filter_map(|value| value.trim_start_matches(['"', '\'']).strip_prefix("cid:"))
        .filter_map(|value| value.split(['"', '\'', '>', ' ']).next())
        .collect();
    let pictures = draft.attachments.iter().filter(|file| {
        file.rsplit_once('.').is_some_and(|(_, extension)| PICTURE_EXTENSIONS.iter().any(|known| extension.eq_ignore_ascii_case(known)))
    });
    draft.attachments.len() > pictures.count().min(shown.len())
}

/// The automatic mark counts only in a reply or a forward, which keep their source or its text: in a message written
/// from nothing «Re:» is a word like any other.
fn missing_subject(draft: &Draft) -> bool {
    // Signs without a width are not white space for Unicode, but nobody sees them.
    let shown = draft.subject.replace(['\u{200b}', '\u{200c}', '\u{200d}', '\u{2060}', '\u{feff}'], "");
    let mut words = shown.split_whitespace();
    let Some(first) = words.next() else { return true };
    let mark = if draft.reply_to.is_some() {
        REPLY_MARK
    } else if !draft.quote.is_empty() {
        FORWARD_MARK
    } else {
        return false;
    };
    // The source can carry marks of its own: «Fwd: Re:».
    first.eq_ignore_ascii_case(mark)
        && words.all(|word| [REPLY_MARK, FORWARD_MARK].iter().any(|mark| word.eq_ignore_ascii_case(mark)))
}

/// What the author wrote. The signature and the quoted conversation are other fields of the draft; a draft that comes
/// from the provider has them in its body, where a quotation, a «-- » line or the heading of a forward tells them apart.
fn authored(draft: &Draft) -> String {
    let html = richtext::convert_body(&draft.body, draft.format, BodyFormat::Html);
    let mut text = String::new();
    for line in RichDoc::from_html(&without_quotations(&html)).text.lines().map(str::trim) {
        if line == "--" || starts_forwarded(line) {
            break;
        }
        if line.starts_with('>') {
            continue;
        }
        // Plain text can wrap in the middle of a sentence, which then goes on with a small letter.
        let wrapped = draft.format == BodyFormat::Plain && line.starts_with(char::is_lowercase);
        text.push(if wrapped { ' ' } else { '\n' });
        text.push_str(line);
    }
    text
}

/// «---------- Forwarded message ----------», «-----Messaggio originale-----». Another title between dashes is the author's.
fn starts_forwarded(line: &str) -> bool {
    line.starts_with("-----") && line.ends_with("-----") && matches!(
        line.trim_matches(['-', ' ']).to_lowercase().as_str(),
        "forwarded message" | "original message" | "messaggio inoltrato" | "messaggio originale"
    )
}

/// A quotation goes with all it holds, lists and headings too.
fn without_quotations(html: &str) -> String {
    let lower = html.to_ascii_lowercase();
    let (mut out, mut depth, mut from) = (String::with_capacity(html.len()), 0usize, 0);
    for (at, _) in lower.match_indices('<') {
        if lower[at..].starts_with("<blockquote") {
            if depth == 0 {
                out.push_str(&html[from..at]);
                from = at;
            }
            depth += 1;
        } else if depth > 0 && lower[at..].starts_with("</blockquote") {
            depth -= 1;
            if depth == 0 {
                // The closing tag stays: it ends the line.
                from = at;
            }
        }
    }
    // A quotation nobody closed hides nothing: the author can have written after it.
    out.push_str(&html[from..]);
    out
}

fn promises_file(text: &str) -> bool {
    sentences(text).iter().any(|sentence| says(sentence, &PROMISES) && !says(sentence, &DENIALS))
}

fn says(sentence: &[String], expressions: &[&str]) -> bool {
    expressions.iter().any(|expression| {
        let words: Vec<&str> = expression.split(' ').collect();
        sentence.windows(words.len()).any(|run| run.iter().zip(&words).all(|(said, word)| said == word))
    })
}

/// The text as sentences of lower case words, with `GAP` between words that do not follow each other. A line ends its
/// sentence even without a full stop.
fn sentences(text: &str) -> Vec<Vec<String>> {
    let mut all = Vec::new();
    for line in text.lines() {
        all.push(Vec::new());
        for piece in line.split_whitespace() {
            read_piece(piece, &mut all);
        }
    }
    all
}

/// One run of characters without spaces: a word, a file name or an address, with the punctuation around it.
fn read_piece(piece: &str, all: &mut Vec<Vec<String>>) {
    let wraps = |c: char| "\"'‘’“”«»`()[]*_".contains(c);
    let start = piece.find(char::is_alphanumeric).unwrap_or(piece.len());
    let core = piece[start..].trim_end_matches(|c: char| !c.is_alphanumeric());
    let after = if core.is_empty() { piece } else { &piece[start + core.len()..] };
    let sentence = all.last_mut().expect("a sentence is always open");
    if !piece[..start].chars().all(wraps) {
        sentence.push(GAP.into());
    }
    if names_file(core) {
        sentence.push(FILE.into());
    } else if is_address(core) {
        sentence.push(GAP.into());
    } else {
        for part in core.split(|c: char| !c.is_alphanumeric() && !matches!(c, '\'' | '’')) {
            // «I've» and «l'allego» are two words that follow each other.
            sentence.extend(part.split(['\'', '’']).filter(|word| !word.is_empty()).map(str::to_lowercase));
            sentence.push(GAP.into());
        }
        // What follows the last part is told by `after`.
        sentence.pop();
    }
    if !after.chars().all(wraps) {
        sentence.push(GAP.into());
    }
    if after.contains(['.', '!', '?', '…']) {
        all.push(Vec::new());
    }
}

fn names_file(word: &str) -> bool {
    !word.contains(['/', '\\', '@'])
        && word.rsplit_once('.').is_some_and(|(name, extension)| {
            !name.is_empty() && FILE_EXTENSIONS.iter().any(|known| extension.eq_ignore_ascii_case(known))
        })
}

/// A web or mail address, written out: its words belong to it. «fatto.Allego» is a missing space instead.
fn is_address(word: &str) -> bool {
    word.contains('@') || word.contains("://") || word.to_lowercase().starts_with("mailto:")
        || word.to_lowercase().starts_with("www.")
        || (word.contains('.') && !word.split('.').skip(1).any(|label| label.starts_with(char::is_uppercase)))
}
