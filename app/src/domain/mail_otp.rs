//! Recognizes verification codes in the subject and decoded text of a new message.

use regex::Regex;
use std::sync::LazyLock;

const LABEL: &str = concat!(
    r"(?i:\b(?:otp(?:[ -]code)?|",
    r"(?:one[ -]time(?:\s+(?:security|verification))?|verification|security|confirmation|authentication|password\s+reset|2fa|mfa|two[ -]factor(?:\s+authentication)?|sign[ -]?in|log[ -]?in)\s+(?:code|password|passcode|pin)|",
    r"codice\s+(?:otp|2fa|mfa|monouso|(?:di|per (?:l['’])?)\s*(?:verifica|sicurezza|conferma|autenticazione|accesso|recupero della password)))\b)",
);
// Match complete tokens before validating their shape. The spaced forms precede
// the single token, so the first group of a displayed code isn't copied alone.
const CODE: &str = concat!(
    r"(?P<value>\b(?:[A-Z0-9]{4}\p{Zs}[A-Z0-9]{4}|[A-Z0-9]{3}\p{Zs}[A-Z0-9]{3}|",
    r"[A-Z0-9]{2}(?:\p{Zs}[A-Z0-9]{2}){1,3}|[A-Z0-9](?:\p{Zs}[A-Z0-9]){3,7})\b|",
    r"[\p{L}\p{M}\p{N}\p{S}_!*%&?@#-]+)",
);
const ENTER: &str = r"(?i:\b(?P<cue>enter|type|use|inserisci|digita|usa)\s+)";
const PURPOSE: &str = concat!(
    r"(?i:\b(?:(?:sign|log)\s+in|reset\s+(?:your|the)\s+password|",
    r"(?:verify|confirm)\s+(?:your|this)\s+(?:identity|email(?:\s+address)?)|",
    r"approve\s+(?:this|the|your)\s+(?:transfer|payment)|",
    r"accedere|reimpostare\s+la\s+password|",
    r"(?:confermare|verificare)\s+(?:la\s+tua\s+identità|il\s+tuo\s+indirizzo(?:\s+di\s+posta|\s+email))|",
    r"autorizzare\s+(?:questo|il)\s+(?:bonifico|pagamento))\b)",
);
static LABEL_ONLY: LazyLock<Regex> = LazyLock::new(|| Regex::new(LABEL).expect("OTP label"));
static AFTER_LABEL: LazyLock<Regex> = LazyLock::new(|| {
    let qualifier = concat!(
        r"(?i:(?:\s+for\s+(?:your|the)\s+(?:(?:first|second|new|other)\s+)?(?:device|browser|tab|session)\b|",
        r"\s+per\s+(?:il|la)\s+(?:(?:primo|secondo|prima|seconda|altro|altra)\s+)?(?:dispositivo|browser|scheda|sessione)\b)?)",
    );
    // A value explicitly assigned to a label can also be a word. Merely
    // following the label (as in "verification code expired") is weaker.
    let separator = r"(?i:(?P<cue>\s+(?:is|è)\b\s*[:–—]?|\s*[:–—]|\s*\n)|\s*-?)\s*";
    Regex::new(&format!(r"{LABEL}{qualifier}{separator}{CODE}"))
        .expect("OTP after its label")
});
static BEFORE_LABEL: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(&format!(r"{CODE}(?i:(?:\s*[:–—-]\s*|\s+)(?:(?P<cue>is|as|è)\s+)?(?:your(?:\s+[\p{{L}}0-9.-]+){{0,2}}\s+|il\s+(?:tuo\s+|suo\s+)?)?){LABEL}"))
        .expect("OTP before its label")
});
static CODE_LINE: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(&format!(r"^{CODE}$")).expect("OTP on its own line")
});
static ENTER_TO_VERIFY: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(&format!(r"{ENTER}{CODE}(?i:\s+(?:(?:in the app|nell['’]app)\s+)?(?:to|per)\s+){PURPOSE}"))
        .expect("OTP in an instruction to verify")
});
static VERIFY_THEN_ENTER: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(&format!(r"{PURPOSE}\s*,\s*{ENTER}{CODE}"))
        .expect("OTP after a verification purpose")
});
static STANDALONE_INTRO: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(concat!(
        r"(?i:\b(?:enter the (?:six digits|number) below|",
        r"inserisci (?:le sei cifre|il numero) qui sotto)\b)",
    )).expect("OTP introduced on its own line")
});
static VERIFICATION_MESSAGE: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(concat!(
        r"(?i:\b(?:signing in|sign\s+in|verify\s+(?:your|this)\s+email\s+address|",
        r"schermata\s+di\s+accesso|conferma\s+il\s+tuo\s+indirizzo\s+email|",
        r"confermare\s+il\s+tuo\s+indirizzo\s+di\s+posta)\b)",
    )).expect("verification context for a standalone OTP")
});
static EXAMPLE: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(&format!(r#"(?i:\b(?:sample|example|esempio)\s+(?:of\s+|di\s+)?[«“"']?\s*){LABEL}"#))
        .expect("an example OTP")
});
static PROMOTION: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"(?i:\b(?:discounts?|coupons?|vouchers?|scont[oi]|promozion[ei])\b)")
        .expect("a promotional subject")
});
static PROMOTION_ACTION: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"(?i:\bcheckout\b[^.!?\n]{0,75}\b(?:save|discount|sconto)\b)")
        .expect("a code redeemed for a discount")
});
static GOOGLE_LABEL: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"(?i:\b(?:google(?:'s)?\s+verification\s+code|codice\s+di\s+verifica\s+google)\b)")
        .expect("Google's verification code")
});
// "Here is your verification code" introduces a value, and "your code is
// expired" only reports its status. Neither supplies a value of its own.
static PROSE: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(concat!(
        r"(?i)^(?:here|this|that|it|below|the|your|hello|thanks|otp|2fa|mfa|password|passkey|sso|",
        r"expired|invalid|valid|disabled|unavailable|pending|sent|missing|",
        r"ecco|quest[oa]|ciao|grazie|scadut[oa]|errat[oa]|valid[oa]|disabilitat[oa]|inviat[oa]|mancante)$",
    )).expect("words around a code")
});
static UUID: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"(?i)^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$").expect("request ID")
});

pub fn is_reply_or_forward(subject: &str) -> bool {
    subject.split_once(':').is_some_and(|(prefix, _)| {
        ["re", "fw", "fwd", "r", "rif", "i", "inoltro"]
            .iter().any(|tag| prefix.trim().eq_ignore_ascii_case(tag))
    })
}

/// A clear instruction identifies the value independently of its alphabet.
/// For a loose match, keep requiring the shape of a conventional code.
fn normalize(token: &str, google: bool, explicit: bool) -> Option<String> {
    if google && let Some(digits) = token.strip_prefix("G-")
        && digits.len() == 6
        && digits.bytes().all(|byte| byte.is_ascii_digit())
    {
        return Some(digits.to_owned());
    }

    let groups: Vec<_> = token.split(|ch: char| ch == '-' || ch.is_whitespace()).collect();
    let digits = token.bytes().filter(u8::is_ascii_digit).count();
    if groups.iter().all(|group| !group.is_empty() && group.bytes().all(|byte| byte.is_ascii_digit())) {
        // Strip numeric display separators only for equal-sized groups. Dates
        // and phone numbers must not become codes.
        return ((explicit || (4..=8).contains(&digits)) && groups.iter().all(|group| group.len() == groups[0].len()))
            .then(|| groups.concat());
    }
    if explicit {
        // A mask or horizontal rule (e.g. "******") supplies no value.
        if !token.chars().any(char::is_alphanumeric) {
            let first = token.chars().next()?;
            if token.chars().count() < 3 || token.chars().all(|ch| ch == first) {
                return None;
            }
        }
        return (!PROSE.is_match(token) && !UUID.is_match(token)).then(|| token.to_owned());
    }
    let letters = token.bytes().filter(u8::is_ascii_alphabetic).count();
    (digits > 0 && letters > 0 && (4..=12).contains(&(digits + letters))).then(|| token.to_owned())
}

/// A date, hyphenated reference, URL or decimal must not supply a fragment.
fn attached(mut chars: impl Iterator<Item = char>) -> bool {
    match chars.next() {
        Some('@' | '/' | '_' | '#') => true,
        Some('.' | '-' | ',' | ':') => chars.next().is_some_and(|ch| ch.is_alphanumeric() || ch == '/'),
        _ => false,
    }
}

fn unquoted_body(body: &str) -> String {
    // Codes are near the top. Do not scan quoted replies or forwarded mail.
    body.lines().take(80).take_while(|line| {
        let line = line.trim().trim_matches('-').trim().to_lowercase();
        !(line.starts_with("forwarded message")
            || line.starts_with("original message")
            || line.starts_with("messaggio inoltrato")
            || line.starts_with("messaggio originale")
            || (line.starts_with("on ") && line.ends_with(" wrote:"))
            || (line.starts_with("il giorno ") && line.ends_with(" ha scritto:")))
    }).filter(|line| !line.trim_start().starts_with('>'))
        .collect::<Vec<_>>().join("\n")
}

/// Returns exactly one unambiguous code. A plainly identified subject can also
/// qualify a standalone code in the body (common in HTML-only messages).
pub fn find(subject: &str, body: &str) -> Option<String> {
    if is_reply_or_forward(subject) || PROMOTION.is_match(subject) {
        return None;
    }
    let body = unquoted_body(body);
    if EXAMPLE.is_match(subject) || EXAMPLE.is_match(&body) || PROMOTION_ACTION.is_match(&body) {
        return None;
    }
    let google = GOOGLE_LABEL.is_match(subject) || GOOGLE_LABEL.is_match(&body);
    let mut found = None;
    let mut record = |code: String| {
        if found.as_ref().is_some_and(|previous| previous != &code) {
            return false;
        }
        found = Some(code);
        true
    };
    for text in [subject, &body] {
        for (pattern, code_first) in [
            (&*AFTER_LABEL, false),
            (&*BEFORE_LABEL, true),
            (&*ENTER_TO_VERIFY, false),
            (&*VERIFY_THEN_ENTER, false),
        ] {
            for matched in pattern.captures_iter(text) {
                let Some(token) = matched.name("value") else { continue };
                if (code_first && (token.as_str().starts_with('#') || attached(text[..token.start()].chars().rev())))
                    || attached(text[token.end()..].chars())
                {
                    continue;
                }
                // In "is in the app" the first word of the sentence is not
                // a value. A line/sentence end or a following instruction
                // ("enter … to sign in") also delimits a plain word.
                let rest = text[token.end()..].trim_start_matches([' ', '\t', '\r']);
                let delimited = matched.get(0).is_some_and(|m| m.end() > token.end())
                    || rest.is_empty() || rest.starts_with(['\n', '.', ',', ';']);
                let explicit = matched.name("cue").is_some()
                    && (delimited || token.as_str().chars().skip(1).any(char::is_uppercase));
                if let Some(code) = normalize(token.as_str(), google, explicit) && !record(code) {
                    return None;
                }
            }
        }
    }
    let introduced = STANDALONE_INTRO.is_match(&body)
        && (VERIFICATION_MESSAGE.is_match(subject) || VERIFICATION_MESSAGE.is_match(&body));
    let labeled = LABEL_ONLY.is_match(subject);
    if labeled || introduced {
        let only_value = body.trim();
        for line in body.lines() {
            let value = line.trim();
            let isolated = labeled && (value == only_value || value.chars().all(char::is_uppercase));
            if CODE_LINE.is_match(value)
                && let Some(code) = normalize(value, google, isolated)
                && !record(code)
            {
                return None;
            }
        }
    }
    found
}
