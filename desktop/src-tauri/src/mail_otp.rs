//! Recognizes verification codes in the subject and decoded text of a new message.

use regex::Regex;
use std::sync::LazyLock;

const LABEL: &str = concat!(
    r"(?i:\b(?:otp(?:[ -]code)?|",
    r"(?:one[ -]time(?:\s+(?:security|verification))?|verification|security|confirmation|authentication|password\s+reset|2fa|mfa|sign[ -]?in|log[ -]?in)\s+(?:code|password|passcode|pin)|",
    r"codice\s+(?:otp|monouso|(?:di|per (?:l['’])?)\s*(?:verifica|sicurezza|conferma|autenticazione|accesso|recupero della password)))\b)",
);
// Match complete tokens before validating their shape. The spaced forms precede
// the single token, so the first group of a displayed number isn't copied alone.
const CODE: &str = concat!(
    r"\b([0-9]{4}\p{Zs}[0-9]{4}|[0-9]{3}\p{Zs}[0-9]{3}|",
    r"[0-9]{2}(?:\p{Zs}[0-9]{2}){1,3}|[0-9](?:\p{Zs}[0-9]){3,7}|",
    r"[A-Za-z0-9]+(?:[-_][A-Za-z0-9]+)*)\b",
);
const ENTER: &str = r"(?i:\b(?:enter|type|use|inserisci|digita|usa)\s+)";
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
    Regex::new(&format!(r"{LABEL}{qualifier}(?i:\s*(?:(?:is|è)\b\s*)?[:–—-]?\s*){CODE}"))
        .expect("OTP after its label")
});
static BEFORE_LABEL: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(&format!(r"{CODE}(?i:\s*(?:[:–—-]\s*)?(?:(?:is|as|è)\s+)?(?:your(?:\s+[\p{{L}}0-9.-]+){{0,2}}\s+|il\s+(?:tuo\s+|suo\s+)?)?){LABEL}"))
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

pub fn is_reply_or_forward(subject: &str) -> bool {
    subject.split_once(':').is_some_and(|(prefix, _)| {
        ["re", "fw", "fwd", "r", "rif", "i", "inoltro"]
            .iter().any(|tag| prefix.trim().eq_ignore_ascii_case(tag))
    })
}

/// Remove display separators from numeric codes. In mixed codes the case and
/// separators are significant. Google displays a `G-` before its six digits.
fn normalize(token: &str, google: bool) -> Option<String> {
    if google && let Some(digits) = token.strip_prefix("G-")
        && digits.len() == 6
        && digits.bytes().all(|byte| byte.is_ascii_digit())
    {
        return Some(digits.to_owned());
    }

    let groups: Vec<_> = token.split(|ch: char| ch == '-' || ch.is_whitespace()).collect();
    let digits = token.bytes().filter(u8::is_ascii_digit).count();
    if groups.iter().all(|group| group.bytes().all(|byte| byte.is_ascii_digit())) {
        return ((4..=8).contains(&digits) && groups.iter().all(|group| group.len() == groups[0].len()))
            .then(|| groups.concat());
    }
    let letters = token.bytes().filter(u8::is_ascii_alphabetic).count();
    (digits > 0 && letters > 0 && (4..=12).contains(&(digits + letters))).then(|| token.to_owned())
}

/// A date, hyphenated reference, URL or decimal must not supply a fragment.
fn attached(mut chars: impl Iterator<Item = char>) -> bool {
    match chars.next() {
        Some('@' | '/' | '_' | '#') => true,
        Some('.' | '-' | ',' | ':') => chars.next().is_some_and(|ch| ch.is_ascii_alphanumeric()),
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
                let Some(token) = matched.get(1) else { continue };
                if (code_first && attached(text[..token.start()].chars().rev()))
                    || attached(text[token.end()..].chars())
                {
                    continue;
                }
                if let Some(code) = normalize(token.as_str(), google) && !record(code) {
                    return None;
                }
            }
        }
    }
    let introduced = STANDALONE_INTRO.is_match(&body)
        && (VERIFICATION_MESSAGE.is_match(subject) || VERIFICATION_MESSAGE.is_match(&body));
    if LABEL_ONLY.is_match(subject) || introduced {
        for line in body.lines() {
            if let Some(code) = CODE_LINE.captures(line.trim())
                .and_then(|matched| matched.get(1))
                .and_then(|token| normalize(token.as_str(), google))
                && !record(code)
            {
                return None;
            }
        }
    }
    found
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn mailbox_examples_offer_only_the_expected_copy_action() {
        let corpus = include_str!("../../tests/fixtures/mail-otp.jsonl");
        let mut ids = std::collections::HashSet::new();
        let mut failures = Vec::new();
        for line in corpus.lines() {
            let example: serde_json::Value = serde_json::from_str(line).expect("valid example JSON");
            let id = example["id"].as_str().expect("example id");
            assert!(ids.insert(id.to_owned()), "duplicate example: {id}");
            let subject = example["subject"].as_str().expect("email subject");
            let body = example["body"].as_str().expect("decoded email text");
            let expected = example.get("expected").expect("expected action");
            assert!(expected.is_null() || expected.is_string(), "{id}: invalid expectation");
            let actual = find(subject, body);
            if actual.as_deref() != expected.as_str() {
                failures.push(format!("{id}: expected {expected}, got {actual:?}"));
            }
        }
        assert!(ids.len() >= 100, "expected at least 100 email examples");
        assert!(failures.is_empty(), "{}", failures.join("\n"));
    }

    #[test]
    fn reads_codes_in_subjects_and_decoded_bodies() {
        for (subject, body, expected) in [
            ("Your verification code is: 012345", "", "012345"),
            ("OTP:012345", "", "012345"),
            ("Conferma l'accesso", "Il tuo codice di verifica è\n123 456", "123456"),
            ("Sign in", "123-456 is your one-time password.", "123456"),
            ("002315 is your Facebook confirmation code", "", "002315"),
            ("Google verification code", "G-002315 is your Google verification code.", "002315"),
            ("Sign in", "012345 è il tuo codice per l’accesso.", "012345"),
            ("Your one-time code", "Hello\n\n0023\n\nThanks", "0023"),
            ("Accesso", "Codice OTP: AH39D6. Scade fra 10 minuti.", "AH39D6"),
            ("OTP: 910273", "Your verification code is 910273.", "910273"),
        ] {
            assert_eq!(find(subject, body).as_deref(), Some(expected), "{subject:?}, {body:?}");
        }
    }

    #[test]
    fn rejects_unrelated_ambiguous_and_quoted_numbers() {
        for (subject, body) in [
            ("Order #123456", "Invoice number 234567."),
            ("Your verification code", "The code expires in 10 minutes. Order 123456."),
            ("Security code", "The security code expires at 12:45."),
            ("OTP: 123456789", ""),
            ("OTP: 123456-3210", ""),
            ("OTP: 2026-12-09", ""),
            ("Case #ABC-123456 is your verification code", ""),
            ("OTP: 123456@example.test", ""),
            ("OTP: ABCDEF", ""),
            ("OTP: 123456", "Your verification code is 654321."),
            ("Sign in", "OTP: 123456\nOTP: 654321"),
            ("Re: OTP: 123456", ""),
            ("I: Codice OTP 123456", ""),
            ("Hello", "Nothing new\n> OTP: 123456"),
            ("Hello", "Nothing new\n--- Forwarded message ---\nOTP: 123456"),
        ] {
            assert_eq!(find(subject, body), None, "{subject:?}, {body:?}");
        }
    }
}
