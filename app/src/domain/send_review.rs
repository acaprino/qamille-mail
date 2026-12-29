//! What a person may have forgotten, asked once before a message leaves: a promised file, the subject. It reads the
//! saved draft only and follows fixed rules, so the same draft always gives the same answer.
use super::model::{BodyFormat, Draft};
use super::outbox::SendWarning;
use super::richdoc::RichDoc;
use super::richtext;

/// The version of the lists below. It goes up with every change to them, together with their examples in
/// `app/tests/send_review.rs` and in `docs/posta-uso-quotidiano.md`.
pub const EXPRESSIONS_VERSION: u32 = 4;

/// What the author does with a file, or says that the reader finds. In an expression `a|b` is either word, a word in
/// capitals one of its `group`, `..` up to four words, `*` up to four `FILLERS`, `^` the start of a sentence or what
/// follows a comma, and `FILE` a file name.
const DEEDS: [&str; 11] = [
    // Italian
    "allego|alleghiamo", "si allega|allegano", "ho|abbiamo allegato", "in allegato TROVI", "ALLEGATO TROVI",
    "TROVI .. ALLEGATO", "ti|vi|le|te|ve INVIO .. ALLEGATO", "ti|vi|le|te|ve INVIO * <file>",
    // English
    "i|we attach|attached", "i|we have|ve attached|enclosed", "i|we am|m|are|re attaching",
];
/// Other words that promise a file, and only its sender says them.
const PROMISES: [&str; 4] = [
    // Italian
    "in allegato IL", "ALLEGATO alla presente", "^ ALLEGATO IL",
    // English
    "^ attached|enclosed is|are|you|please|the|a|my|our",
];
/// Words that promise a file unless they speak of one that somebody else sends (`OF_OTHERS`).
const LIKELY_PROMISES: [&str; 11] = [
    // Italian
    "in allegato", "INVIO .. ALLEGATO", "VEDI|vedere|vedasi * ALLEGATO", "è|sono ALLEGATO", "come da .. ALLEGATO",
    "VEDI * <file>",
    // English
    "find .. attached|enclosed", "see attached|enclosed", "is|are attached|enclosed", "see * <file>",
    "here is|are|s * <file>",
];
/// «Fammi sapere se la bozza in allegato va bene»: the question is about the file, not whether there is one.
const ABOUT_THE_FILE: &str = "se IL .. in allegato";
/// In that expression they ask whether there is one, or whether to send it so: «se lo vuoi in allegato».
const WHETHER: &str = "è sono era erano hai ha avete vuoi vuole volete preferisci preferisce preferite metto mettiamo metti \
    mette mettete mettere spedisco spedisci spedisce mando mandiamo mandare invio inviamo inviare arriva arrivano";
/// So do these, but only right after «se le»: in «se le foto inviate in allegato vanno bene» they speak of the files.
const WHETHER_YOU: &str = "spedite mandate inviate";
/// Asks to look at the file, unless it is the author alone who does: «I have read the attached file», not «can we review
/// the attached budget».
const LOOK_AT_IT: &str = "see|review|check|open|read the attached|enclosed";
const AUTHOR: &str = "i we";
/// Words between the author and that verb.
const AUXILIARIES: &str = "have ve had will ll shall did am m are re was were going to try tried trying managed able \
    unable just already also now still only finally carefully quickly briefly certainly gladly";
/// And after «I» alone: «we need to review the attached budget» can be about the reader too.
const OF_ONE: &str = "can could do must should would d like need want hope";
/// They say there is none when they stand in a promise or in the four words before it.
const DENIALS: &str = "non né nessun nessuno nessuna senza no not t cannot never nothing without";
/// They say that it is not there yet, or not for sure, in the same places.
const CONDITIONS: &str = "se if";
/// They say who has the file, in the same places.
const OF_OTHERS: &str = "grazie ricevuto ricevuta ricevuti ricevute manca mancano mancava mancavano dimenticato mandami \
    inviami mandarmi inviarmi rimandami rimandarmi mandi invii thanks thank received missing forgot send";
/// What stands before one of these, or before a `GAP`, is another matter.
const TURNS: &str = "e ed ma però and but please kindly";
/// Words between a denial and the verb it belongs to.
const PRONOUNS: &str = "mi ti si ci vi lo la li le l gli ne te ce ve glie gliel glielo gliela glieli gliele gliene";
/// Words between «vedi» or «here is» and the file.
const FILLERS: &str = "il lo la l i gli le un una mio nostro questo file documento documenti pdf the a an my our this document";

/// The words a name in capitals stands for; any other word stands for itself.
fn group(word: &str) -> &str {
    match word {
        "ALLEGATO" => "allegato|allegata|allegati|allegate",
        "TROVI" => "trovi|trova|trovate|troverai|troverà|troverete",
        "INVIO" => "mando|invio|giro|inoltro|trasmetto",
        "VEDI" => "vedi|veda|vedete|ecco",
        "IL" => "il|lo|la|l|i|gli|le|un|una",
        word => word,
    }
}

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

/// The warnings of every account that the draft alone tells, always in the same order.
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
    let has = |words: &[String], lists: &[&str]| words.iter().any(|word| lists.iter().any(|list| in_list(list, word)));
    // Right before the verb: the «non» of «non potendo venire ti allego la delega» belongs to another one.
    let denied = |before: &[String]| {
        let mut words = before.iter().rev().skip_while(|word| in_list(PRONOUNS, word));
        let Some(last) = words.next() else { return false };
        // «Domani ti allego», but the meeting in «per la riunione di domani ti allego» is tomorrow.
        in_list(DENIALS, last) || (last == "domani" && words.next().is_none_or(|word| !matches!(word.as_str(), "di" | "per")))
    };
    sentences(text).iter().any(|sentence| {
        says(sentence, &DEEDS, |near, at| denied(&near[..at]) || has(&near[at..], &[DENIALS]) || has(near, &[CONDITIONS]))
            || says(sentence, &PROMISES, |near, at| {
                has(near, &[DENIALS, CONDITIONS]) || near[..at].last().is_some_and(|word| word == "ricevuto")
            })
            || says(sentence, &LIKELY_PROMISES, |near, _| has(near, &[DENIALS, CONDITIONS, OF_OTHERS]))
            || says(sentence, &[ABOUT_THE_FILE], |near, at| {
                has(&near[at..], &[DENIALS, OF_OTHERS, WHETHER]) || in_list(WHETHER_YOU, &near[at + 2])
            })
            || says(sentence, &[LOOK_AT_IT], |near, at| {
                let before = &near[..at];
                let author = before.iter().rposition(|word| in_list(AUTHOR, word)).is_some_and(|who| {
                    let one = before[who] == "i";
                    (one || who == 0) && before[who + 1..].iter().all(|word| in_list(AUXILIARIES, word) || (one && in_list(OF_ONE, word)))
                });
                author || has(near, &[DENIALS, CONDITIONS, OF_OTHERS])
            })
    })
}

/// Whether the sentence has one of the expressions and `silenced` lets it count. That reads the expression with up to
/// four words before it, and where it starts among them.
fn says(sentence: &[String], expressions: &[&str], silenced: impl Fn(&[String], usize) -> bool) -> bool {
    expressions.iter().any(|expression| {
        let first = expression.strip_prefix("^ ");
        let words: Vec<&str> = first.unwrap_or(expression).split(' ').collect();
        (0..sentence.len()).filter(|&at| first.is_none() || at == 0 || sentence[at - 1] == GAP).any(|at| {
            matched(&sentence[at..], &words).is_some_and(|length| {
                let before = sentence[..at].iter().rev().take(4).take_while(|word| *word != GAP && !in_list(TURNS, word)).count();
                !silenced(&sentence[at - before..at + length], before)
            })
        })
    })
}

/// How many words the expression takes from the start of `said`, when they are its words.
fn matched(said: &[String], expression: &[&str]) -> Option<usize> {
    let Some((first, rest)) = expression.split_first() else { return Some(0) };
    if let ".." | "*" = *first {
        let skipped = said.iter().take(4).take_while(|word| *word != GAP && (*first == ".." || in_list(FILLERS, word))).count();
        return (0..=skipped).find_map(|skip| Some(skip + matched(&said[skip..], rest)?));
    }
    let word = said.first()?;
    first.split('|').any(|one| group(one).split('|').any(|one| one == word))
        .then(|| matched(&said[1..], rest))?
        .map(|length| length + 1)
}

fn in_list(list: &str, word: &str) -> bool {
    list.split(' ').any(|one| one == word)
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
